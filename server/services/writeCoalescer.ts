import crypto from 'node:crypto';
import { getFirestoreWorkspaceConfig } from '../config/runtimeConfig';
import { PortalConfigError } from '../types';
import { writeLiveSheetViaGas } from './gasHttpTransport';
import {
  drainRedisQueueBatch,
  enqueueRedisQueueItem,
  getSharedJsonKey,
  isSharedRedisConfigured,
  releaseRedisLock,
  setSharedJsonKey,
  tryAcquireRedisLock,
} from './redisSharedLayer';
import { extractRecordId } from './sheets/sheetsWriteKeyMapping';

export interface CoalescedWriteResult {
  verified: boolean;
  savedId?: string;
  sheetRowNumber?: number;
  savedAt: string;
  coalescedCount?: number;
}

type CoalesceRowAction = 'CREATE' | 'UPDATE';

interface CoalescedReceiptPayload extends CoalescedWriteResult {
  errorMessage?: string;
  errorCode?: string;
  statusCode?: number;
}

interface LocalQueueItem {
  payload: Record<string, any>;
  resolve: (result: CoalescedWriteResult) => void;
  reject: (err: unknown) => void;
}

interface LocalSheetQueue {
  items: LocalQueueItem[];
  timer: ReturnType<typeof setTimeout> | null;
  flushing: boolean;
}

const LOCAL_COALESCE_WINDOW_MS = 180;
const REDIS_COALESCE_WINDOW_MS = 260;
const MAX_BATCH_SIZE = 20;
const REDIS_WAIT_BUDGET_MS = 9_500;
const PACER_MIN_INTERVAL_MS = 320;
const PACER_MAX_WAIT_MS = 1_800;

const localQueues = new Map<string, LocalSheetQueue>();
const localLastFlushBySpreadsheet = new Map<string, number>();

function buildDirectId(rowPayload: Record<string, any>): string | undefined {
  const id = extractRecordId(rowPayload);
  return id || undefined;
}

async function resolveTargetSpreadsheetId(explicitId?: string): Promise<string> {
  if (explicitId) return explicitId;
  const cfg = await getFirestoreWorkspaceConfig(false).catch(() => null);
  return String(cfg?.spreadsheetId || '').trim();
}

/**
 * Global rate pacer so concurrent bursts from 200+ users flush in measured intervals
 * without triggering Google Apps Script / Sheets API 429 bursts.
 */
export async function paceGasFlush(spreadsheetId: string): Promise<void> {
  if (!spreadsheetId) return;
  const now = Date.now();
  const prevLocal = localLastFlushBySpreadsheet.get(spreadsheetId) || 0;
  let waitMs = Math.max(0, prevLocal + PACER_MIN_INTERVAL_MS - now);

  if (isSharedRedisConfigured()) {
    const pacerKey = `hubin:pacer:last:${spreadsheetId}`;
    const shared = await getSharedJsonKey<{ ts: number }>(pacerKey);
    if (shared && typeof shared.ts === 'number') {
      const sharedWait = Math.max(0, shared.ts + PACER_MIN_INTERVAL_MS - now);
      if (sharedWait > waitMs) waitMs = sharedWait;
    }
    const clampedWait = Math.min(waitMs, PACER_MAX_WAIT_MS);
    const nextStamp = now + clampedWait;
    localLastFlushBySpreadsheet.set(spreadsheetId, nextStamp);
    void setSharedJsonKey(pacerKey, { ts: nextStamp }, 10);
    if (clampedWait > 0) {
      await new Promise((r) => setTimeout(r, clampedWait));
    }
    return;
  }

  const clampedWait = Math.min(waitMs, PACER_MAX_WAIT_MS);
  localLastFlushBySpreadsheet.set(spreadsheetId, now + clampedWait);
  if (clampedWait > 0) {
    await new Promise((r) => setTimeout(r, clampedWait));
  }
}

function mergeUpdateBatch<T extends { payload: Record<string, any> }>(
  entries: T[]
): Array<{ mergedPayload: Record<string, any>; rowId: string; members: T[] }> {
  const grouped = new Map<string, { mergedPayload: Record<string, any>; rowId: string; members: T[] }>();
  entries.forEach((entry, idx) => {
    const rowId = buildDirectId(entry.payload) || `__row_${idx}_${entry.payload?._sheetRowNumber || ''}`;
    const existing = grouped.get(rowId);
    if (existing) {
      existing.mergedPayload = {
        ...existing.mergedPayload,
        ...entry.payload,
        ...(entry.payload._sheetRowNumber
          ? { _sheetRowNumber: entry.payload._sheetRowNumber }
          : existing.mergedPayload._sheetRowNumber
          ? { _sheetRowNumber: existing.mergedPayload._sheetRowNumber }
          : {}),
      };
      existing.members.push(entry);
    } else {
      grouped.set(rowId, {
        mergedPayload: { ...entry.payload },
        rowId,
        members: [entry],
      });
    }
  });
  return Array.from(grouped.values());
}

async function flushLocalQueue(
  queueKey: string,
  spreadsheetId: string,
  sheetName: string,
  action: CoalesceRowAction
): Promise<void> {
  const bucket = localQueues.get(queueKey);
  if (!bucket || bucket.flushing) return;
  if (bucket.timer) {
    clearTimeout(bucket.timer);
    bucket.timer = null;
  }
  if (bucket.items.length === 0) {
    localQueues.delete(queueKey);
    return;
  }

  bucket.flushing = true;
  const batch = bucket.items.splice(0, MAX_BATCH_SIZE);

  try {
    await paceGasFlush(spreadsheetId);

    if (action === 'CREATE') {
      if (batch.length === 1) {
        const receipt = await writeLiveSheetViaGas(sheetName, 'CREATE', batch[0].payload);
        batch[0].resolve({ ...receipt, coalescedCount: 1 });
      } else {
        const receipt = await writeLiveSheetViaGas(
          sheetName,
          'IMPORT',
          batch.map((b) => b.payload)
        );
        batch.forEach((item, idx) => {
          const itemRow =
            typeof receipt.sheetRowNumber === 'number' && receipt.sheetRowNumber >= 2
              ? receipt.sheetRowNumber + idx
              : undefined;
          item.resolve({
            verified: receipt.verified,
            savedId: buildDirectId(item.payload) || receipt.savedId,
            sheetRowNumber: itemRow,
            savedAt: receipt.savedAt,
            coalescedCount: batch.length,
          });
        });
      }
    } else {
      const mergedGroups = mergeUpdateBatch(batch);
      if (mergedGroups.length === 1) {
        const only = mergedGroups[0];
        const receipt = await writeLiveSheetViaGas(sheetName, 'UPDATE', only.mergedPayload);
        only.members.forEach((member) =>
          member.resolve({
            ...receipt,
            savedId: buildDirectId(only.mergedPayload) || receipt.savedId,
            coalescedCount: batch.length,
          })
        );
      } else {
        const updatedRows = mergedGroups.map((g) => g.mergedPayload);
        const receipt = await writeLiveSheetViaGas(sheetName, 'BULK_UPDATE', {
          ids: mergedGroups.map((g) => buildDirectId(g.mergedPayload) || g.rowId),
          updatedRows,
        });
        mergedGroups.forEach((grp) => {
          grp.members.forEach((member) => {
            member.resolve({
              verified: receipt.verified,
              savedId: buildDirectId(grp.mergedPayload) || receipt.savedId,
              sheetRowNumber:
                typeof grp.mergedPayload._sheetRowNumber === 'number'
                  ? grp.mergedPayload._sheetRowNumber
                  : receipt.sheetRowNumber,
              savedAt: receipt.savedAt,
              coalescedCount: batch.length,
            });
          });
        });
      }
    }
  } catch (err) {
    batch.forEach((item) => item.reject(err));
  } finally {
    bucket.flushing = false;
    if (bucket.items.length > 0) {
      bucket.timer = setTimeout(() => {
        void flushLocalQueue(queueKey, spreadsheetId, sheetName, action);
      }, 25);
    } else {
      localQueues.delete(queueKey);
    }
  }
}

function enqueueLocalCoalescedWrite(
  spreadsheetId: string,
  sheetName: string,
  action: CoalesceRowAction,
  rowPayload: Record<string, any>
): Promise<CoalescedWriteResult> {
  const queueKey = `${spreadsheetId}::${sheetName}::${action}`;
  let bucket = localQueues.get(queueKey);
  if (!bucket) {
    bucket = { items: [], timer: null, flushing: false };
    localQueues.set(queueKey, bucket);
  }

  return new Promise<CoalescedWriteResult>((resolve, reject) => {
    bucket!.items.push({ payload: rowPayload, resolve, reject });
    if (bucket!.items.length >= 15 && !bucket!.flushing) {
      void flushLocalQueue(queueKey, spreadsheetId, sheetName, action);
      return;
    }
    if (!bucket!.timer && !bucket!.flushing) {
      bucket!.timer = setTimeout(() => {
        void flushLocalQueue(queueKey, spreadsheetId, sheetName, action);
      }, LOCAL_COALESCE_WINDOW_MS);
    }
  });
}

function receiptToResultOrThrow(receipt: CoalescedReceiptPayload): CoalescedWriteResult {
  if (receipt.errorMessage) {
    throw new PortalConfigError(
      (receipt.errorCode as any) || 'GAS_WRITE_FAILED',
      receipt.errorMessage,
      receipt.statusCode || 502
    );
  }
  return {
    verified: receipt.verified,
    savedId: receipt.savedId,
    sheetRowNumber: receipt.sheetRowNumber,
    savedAt: receipt.savedAt,
    coalescedCount: receipt.coalescedCount,
  };
}

async function enqueueRedisCoalescedWrite(
  spreadsheetId: string,
  sheetName: string,
  action: CoalesceRowAction,
  rowPayload: Record<string, any>
): Promise<CoalescedWriteResult | null> {
  const itemId = crypto.randomUUID();
  const queueKey = `hubin:coalesce:q:${spreadsheetId}:${sheetName}:${action}`;
  const lockKey = `hubin:coalesce:lock:${spreadsheetId}:${sheetName}:${action}`;
  const buildReceiptKey = (id: string) =>
    `hubin:coalesce:rcpt:${spreadsheetId}:${sheetName}:${action}:${id}`;

  const qLen = await enqueueRedisQueueItem(
    queueKey,
    JSON.stringify({ itemId, payload: rowPayload, enqueuedAt: Date.now() }),
    60
  );
  if (!qLen) {
    return null;
  }

  const deadline = Date.now() + REDIS_WAIT_BUDGET_MS;
  while (Date.now() < deadline) {
    const existingReceipt = await getSharedJsonKey<CoalescedReceiptPayload>(buildReceiptKey(itemId));
    if (existingReceipt) {
      return receiptToResultOrThrow(existingReceipt);
    }

    const acquired = await tryAcquireRedisLock(lockKey, itemId, 16_000);
    if (acquired) {
      let ownResult: CoalescedWriteResult | null = null;
      let ownError: unknown = null;
      try {
        const preDrainReceipt = await getSharedJsonKey<CoalescedReceiptPayload>(buildReceiptKey(itemId));
        if (preDrainReceipt) {
          return receiptToResultOrThrow(preDrainReceipt);
        }

        await new Promise((r) => setTimeout(r, REDIS_COALESCE_WINDOW_MS));
        const rawBatch = await drainRedisQueueBatch(queueKey, MAX_BATCH_SIZE);
        const parsedBatch: Array<{ itemId: string; payload: Record<string, any> }> = [];
        for (const raw of rawBatch) {
          try {
            const parsed = JSON.parse(raw);
            if (parsed?.itemId && parsed?.payload) {
              parsedBatch.push({ itemId: String(parsed.itemId), payload: parsed.payload });
            }
          } catch {
            // ignore corrupt queue item
          }
        }

        if (parsedBatch.length > 0) {
          try {
            await paceGasFlush(spreadsheetId);

            if (action === 'CREATE') {
              const receipt =
                parsedBatch.length === 1
                  ? await writeLiveSheetViaGas(sheetName, 'CREATE', parsedBatch[0].payload)
                  : await writeLiveSheetViaGas(
                      sheetName,
                      'IMPORT',
                      parsedBatch.map((b) => b.payload)
                    );

              await Promise.allSettled(
                parsedBatch.map(async (entry, idx) => {
                  const itemRow =
                    typeof receipt.sheetRowNumber === 'number' && receipt.sheetRowNumber >= 2
                      ? receipt.sheetRowNumber + idx
                      : undefined;
                  const entryResult: CoalescedReceiptPayload = {
                    verified: receipt.verified,
                    savedId: buildDirectId(entry.payload) || receipt.savedId,
                    sheetRowNumber: itemRow,
                    savedAt: receipt.savedAt,
                    coalescedCount: parsedBatch.length,
                  };
                  if (entry.itemId === itemId) {
                    ownResult = entryResult;
                  } else {
                    await setSharedJsonKey(buildReceiptKey(entry.itemId), entryResult, 60);
                  }
                })
              );
            } else {
              const mergedGroups = mergeUpdateBatch(parsedBatch);
              const receipt =
                mergedGroups.length === 1
                  ? await writeLiveSheetViaGas(sheetName, 'UPDATE', mergedGroups[0].mergedPayload)
                  : await writeLiveSheetViaGas(sheetName, 'BULK_UPDATE', {
                      ids: mergedGroups.map((g) => buildDirectId(g.mergedPayload) || g.rowId),
                      updatedRows: mergedGroups.map((g) => g.mergedPayload),
                    });

              await Promise.allSettled(
                mergedGroups.flatMap((grp) =>
                  grp.members.map(async (entry) => {
                    const entryResult: CoalescedReceiptPayload = {
                      verified: receipt.verified,
                      savedId: buildDirectId(grp.mergedPayload) || receipt.savedId,
                      sheetRowNumber:
                        typeof grp.mergedPayload._sheetRowNumber === 'number'
                          ? grp.mergedPayload._sheetRowNumber
                          : receipt.sheetRowNumber,
                      savedAt: receipt.savedAt,
                      coalescedCount: parsedBatch.length,
                    };
                    if (entry.itemId === itemId) {
                      ownResult = entryResult;
                    } else {
                      await setSharedJsonKey(buildReceiptKey(entry.itemId), entryResult, 60);
                    }
                  })
                )
              );
            }
          } catch (writeErr: any) {
            const errPayload: CoalescedReceiptPayload = {
              verified: false,
              savedAt: new Date().toISOString(),
              errorMessage: writeErr?.message || `Gagal menulis ke Cloud Server [${sheetName}].`,
              errorCode: writeErr?.code || 'GAS_WRITE_FAILED',
              statusCode: writeErr?.statusCode || 502,
            };
            await Promise.allSettled(
              parsedBatch
                .filter((entry) => entry.itemId !== itemId)
                .map((entry) => setSharedJsonKey(buildReceiptKey(entry.itemId), errPayload, 60))
            );
            if (parsedBatch.some((entry) => entry.itemId === itemId)) {
              ownError = writeErr;
            }
          }
        }
      } finally {
        await releaseRedisLock(lockKey, itemId);
      }

      if (ownError) {
        throw ownError;
      }
      if (ownResult) {
        return ownResult;
      }
    }

    await new Promise((r) => setTimeout(r, 180));
  }

  const lateReceipt = await getSharedJsonKey<CoalescedReceiptPayload>(buildReceiptKey(itemId));
  if (lateReceipt) {
    return receiptToResultOrThrow(lateReceipt);
  }
  return null;
}

export async function coalescedCreateSheetRow(
  spreadsheetId: string | undefined,
  sheetName: string,
  rowPayload: Record<string, any>
): Promise<CoalescedWriteResult> {
  const resolvedId = await resolveTargetSpreadsheetId(spreadsheetId);
  if (!resolvedId) {
    const direct = await writeLiveSheetViaGas(sheetName, 'CREATE', rowPayload);
    return { ...direct, coalescedCount: 1 };
  }

  if (isSharedRedisConfigured()) {
    const redisResult = await enqueueRedisCoalescedWrite(resolvedId, sheetName, 'CREATE', rowPayload);
    if (redisResult) {
      return redisResult;
    }
  }

  return enqueueLocalCoalescedWrite(resolvedId, sheetName, 'CREATE', rowPayload);
}

export async function coalescedUpdateSheetRow(
  spreadsheetId: string | undefined,
  sheetName: string,
  rowPayload: Record<string, any>
): Promise<CoalescedWriteResult> {
  const resolvedId = await resolveTargetSpreadsheetId(spreadsheetId);
  if (!resolvedId) {
    const direct = await writeLiveSheetViaGas(sheetName, 'UPDATE', rowPayload);
    return { ...direct, coalescedCount: 1 };
  }

  if (isSharedRedisConfigured()) {
    const redisResult = await enqueueRedisCoalescedWrite(resolvedId, sheetName, 'UPDATE', rowPayload);
    if (redisResult) {
      return redisResult;
    }
  }

  return enqueueLocalCoalescedWrite(resolvedId, sheetName, 'UPDATE', rowPayload);
}

export async function pacedBatchWriteSheet(
  spreadsheetId: string | undefined,
  sheetName: string,
  action: 'IMPORT' | 'BULK_UPDATE',
  payload: any
): Promise<CoalescedWriteResult> {
  const resolvedId = await resolveTargetSpreadsheetId(spreadsheetId);
  await paceGasFlush(resolvedId);
  const receipt = await writeLiveSheetViaGas(sheetName, action, payload);
  return {
    ...receipt,
    coalescedCount: Array.isArray(payload)
      ? payload.length
      : Array.isArray(payload?.updatedRows)
      ? payload.updatedRows.length
      : 1,
  };
}
