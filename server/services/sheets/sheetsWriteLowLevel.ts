import { isFormulaManagedColumn } from '../../../src/core/types/sheetBlueprint';
import { fetchWithRetry, fetchWithTimeout } from '../../utils/httpHelpers';
import { registerMetadataCacheClearHook } from '../serverSheetCache';
import {
  SHEETS_API_TIMEOUT_MS,
  clearSheetsApiFallbackReason,
  colIndexToLetter,
  invalidateSheetsAccessTokenCache,
  recordSheetsApiFallbackReason,
} from '../sheetsApiV4Client';
import {
  extractHeaderLabelFromFormula,
  formatWriteCellValue,
  getNormalizedValue,
  quoteA1Sheet,
} from './sheetsWriteKeyMapping';

const sheetWriteSchemaCache = new Map<
  string,
  { headers: string[]; actualFormulaCol: boolean[]; managedFormulaCol: boolean[]; fetchedAt: number }
>();
const writeMutexChains = new Map<string, Promise<unknown>>();

registerMetadataCacheClearHook(() => {
  sheetWriteSchemaCache.clear();
});

export interface ValueRangeUpdate {
  range: string;
  values: Array<Array<string | number>>;
}

export function getNextAppendRowNonFormula(values: any[][], isFormulaCol: boolean[]): number {
  if (values.length <= 1) return 2;
  const cols = isFormulaCol.length;
  for (let r = values.length - 1; r >= 1; r--) {
    const row = values[r] || [];
    for (let c = 0; c < cols; c++) {
      if (!isFormulaCol[c] && String(row[c] ?? '').trim() !== '') {
        return r + 2;
      }
    }
  }
  return 2;
}

export function getNextRowInColA(values: any[][]): number {
  for (let r = values.length - 1; r >= 1; r--) {
    if (String(values[r]?.[0] ?? '').trim() !== '') {
      return r + 2;
    }
  }
  return 2;
}

export async function withSheetWriteLock<T>(lockKey: string, task: () => Promise<T>): Promise<T> {
  const prev = writeMutexChains.get(lockKey) || Promise.resolve();
  const next = prev.catch(() => undefined).then(task);
  const tracked = next
    .catch(() => undefined)
    .finally(() => {
      if (writeMutexChains.get(lockKey) === tracked) {
        writeMutexChains.delete(lockKey);
      }
    });
  writeMutexChains.set(lockKey, tracked);
  return next;
}

export async function getSheetWriteSchema(
  spreadsheetId: string,
  actualTab: string,
  requestedSheetName: string,
  token: string,
  respectActualFormulasOnly = false
): Promise<{ headers: string[]; isFormulaCol: boolean[] } | null> {
  const quoted = quoteA1Sheet(actualTab);
  const range11 = encodeURIComponent(`${quoted}!1:1`);
  const range12 = encodeURIComponent(`${quoted}!1:2`);

  const [resDisplay, resFormula] = await Promise.all([
    fetchWithRetry(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
        spreadsheetId
      )}/values/${range11}?valueRenderOption=UNFORMATTED_VALUE&majorDimension=ROWS`,
      {
        method: 'GET',
        headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
      },
      { timeoutMs: SHEETS_API_TIMEOUT_MS, initialTimeoutMs: 8_000, retries: 2, retryOnTimeout: true, baseDelayMs: 200 }
    ),
    fetchWithRetry(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
        spreadsheetId
      )}/values/${range12}?valueRenderOption=FORMULA&majorDimension=ROWS`,
      {
        method: 'GET',
        headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
      },
      { timeoutMs: SHEETS_API_TIMEOUT_MS, initialTimeoutMs: 8_000, retries: 2, retryOnTimeout: true, baseDelayMs: 200 }
    ),
  ]);

  if (resDisplay.status === 401 || resFormula.status === 401) {
    invalidateSheetsAccessTokenCache();
    return null;
  }
  if (!resFormula.ok) {
    return null;
  }

  const jsonFormula = await resFormula.json();
  const jsonDisplay = resDisplay.ok ? await resDisplay.json().catch(() => ({})) : {};
  const formulaRows: any[][] = Array.isArray(jsonFormula?.values) ? jsonFormula.values : [];
  const displayRows: any[][] = Array.isArray(jsonDisplay?.values) ? jsonDisplay.values : [];

  const rawHeaders = Array.isArray(formulaRows[0]) ? formulaRows[0] : [];
  const row2 = Array.isArray(formulaRows[1]) ? formulaRows[1] : [];
  const displayRow1 = Array.isArray(displayRows[0]) ? displayRows[0] : [];
  const colCount = Math.max(rawHeaders.length, displayRow1.length);

  if (colCount === 0) {
    return null;
  }

  const headers: string[] = [];
  const actualFormulaCol: boolean[] = [];

  for (let idx = 0; idx < colCount; idx++) {
    const f1 = String(rawHeaders[idx] ?? '').trim();
    const f2 = String(row2[idx] ?? '').trim();
    const u1 = String(displayRow1[idx] ?? '').trim();

    let resolvedHeader = u1 && !u1.startsWith('#') ? u1 : '';
    if (!resolvedHeader) {
      if (f1.startsWith('=')) {
        resolvedHeader = extractHeaderLabelFromFormula(f1) || f1;
      } else {
        resolvedHeader = f1;
      }
    }
    headers.push(resolvedHeader);

    // Detect single-column formulas (Row 1 or Row 2) AND horizontally spilled Row-1 array headers (f1 === '' && u1 !== '')
    const isDirectFormula = f1.startsWith('=') || f2.startsWith('=');
    const isSpilledRow1Header = f1 === '' && u1 !== '';
    actualFormulaCol.push(isDirectFormula || isSpilledRow1Header);
  }

  if (headers.every((h) => !h)) {
    return null;
  }

  const managedFormulaCol = headers.map(
    (header, idx) =>
      actualFormulaCol[idx] ||
      isFormulaManagedColumn(requestedSheetName, header) ||
      isFormulaManagedColumn(actualTab, header)
  );

  return {
    headers,
    isFormulaCol: respectActualFormulasOnly ? actualFormulaCol : managedFormulaCol,
  };
}

export async function readSheetValuesMatrix(
  spreadsheetId: string,
  actualTab: string,
  colCount: number,
  token: string
): Promise<any[][] | null> {
  const lastCol = colIndexToLetter(Math.max(0, colCount - 1));
  const range = encodeURIComponent(`${quoteA1Sheet(actualTab)}!A1:${lastCol}`);
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
    spreadsheetId
  )}/values/${range}?valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=SERIAL_NUMBER&majorDimension=ROWS`;

  const res = await fetchWithRetry(
    url,
    {
      method: 'GET',
      headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
    },
    { timeoutMs: SHEETS_API_TIMEOUT_MS, initialTimeoutMs: 8_500, retries: 2, retryOnTimeout: true, baseDelayMs: 200 }
  );

  if (res.status === 401) {
    invalidateSheetsAccessTokenCache();
    return null;
  }
  if (!res.ok) {
    return null;
  }
  const json = await res.json();
  return Array.isArray(json?.values) ? json.values : [];
}

export async function readSingleSheetRow(
  spreadsheetId: string,
  actualTab: string,
  sheetRowNum: number,
  colCount: number,
  token: string
): Promise<any[] | null> {
  if (!Number.isInteger(sheetRowNum) || sheetRowNum < 2) return null;
  const lastCol = colIndexToLetter(Math.max(0, colCount - 1));
  const range = encodeURIComponent(`${quoteA1Sheet(actualTab)}!A${sheetRowNum}:${lastCol}${sheetRowNum}`);
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
    spreadsheetId
  )}/values/${range}?valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=SERIAL_NUMBER&majorDimension=ROWS`;

  const res = await fetchWithRetry(
    url,
    {
      method: 'GET',
      headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
    },
    { timeoutMs: SHEETS_API_TIMEOUT_MS, initialTimeoutMs: 8_000, retries: 2, retryOnTimeout: true, baseDelayMs: 200 }
  );

  if (res.status === 401) {
    invalidateSheetsAccessTokenCache();
    recordSheetsApiFallbackReason('Token OAuth Service Account ditolak (HTTP 401).');
    return null;
  }
  if (!res.ok) {
    recordSheetsApiFallbackReason(`Baca 1 baris Sheets API gagal (HTTP ${res.status}).`);
    return null;
  }
  const json = await res.json();
  const rows: any[][] = Array.isArray(json?.values) ? json.values : [];
  return Array.isArray(rows[0]) ? rows[0] : [];
}

export async function batchUpdateValueRanges(
  spreadsheetId: string,
  data: ValueRangeUpdate[],
  token: string
): Promise<{ ok: true } | { fallback: true }> {
  if (data.length === 0) return { ok: true };

  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
    spreadsheetId
  )}/values:batchUpdate`;

  const MAX_RANGES_PER_CALL = 600;
  for (let offset = 0; offset < data.length; offset += MAX_RANGES_PER_CALL) {
    const chunk = data.slice(offset, offset + MAX_RANGES_PER_CALL);
    const res = await fetchWithRetry(
      url,
      {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          valueInputOption: 'RAW',
          data: chunk,
        }),
      },
      { timeoutMs: SHEETS_API_TIMEOUT_MS, initialTimeoutMs: 9_000, retries: 2, retryOnTimeout: true, baseDelayMs: 250 }
    );

    if (res.status === 401) {
      invalidateSheetsAccessTokenCache();
      recordSheetsApiFallbackReason('Token OAuth Service Account ditolak saat tulis (HTTP 401).');
      return { fallback: true };
    }
    if (res.status === 403 || res.status === 404) {
      recordSheetsApiFallbackReason(
        res.status === 403
          ? 'Spreadsheet belum di-share sebagai Editor ke email Service Account atau Google Sheets API belum aktif (HTTP 403).'
          : 'Spreadsheet tidak ditemukan untuk Service Account (HTTP 404).'
      );
      return { fallback: true };
    }
    if (!res.ok) {
      const errTxt = await res.text().catch(() => '');
      recordSheetsApiFallbackReason(`Sheets API batchUpdate HTTP ${res.status}`);
      console.warn(`[Sheets API v4 Write] batchUpdate HTTP ${res.status}: ${errTxt.slice(0, 140)}`);
      return { fallback: true };
    }
  }
  clearSheetsApiFallbackReason();
  return { ok: true };
}

export async function deleteRowsViaBatchUpdate(
  spreadsheetId: string,
  sheetId: number,
  zeroBasedRowIndices: number[],
  token: string
): Promise<{ ok: true } | { fallback: true }> {
  const uniqueDesc = Array.from(
    new Set(zeroBasedRowIndices.filter((idx) => Number.isInteger(idx) && idx >= 1))
  ).sort((a, b) => b - a);
  if (uniqueDesc.length === 0) return { ok: true };

  // Merge contiguous descending indices into single deleteDimension ranges
  const requests: Array<{
    deleteDimension: { range: { sheetId: number; dimension: 'ROWS'; startIndex: number; endIndex: number } };
  }> = [];
  let runEnd = uniqueDesc[0] + 1;
  let runStart = uniqueDesc[0];
  for (let i = 1; i < uniqueDesc.length; i++) {
    const idx = uniqueDesc[i];
    if (idx === runStart - 1) {
      runStart = idx;
    } else {
      requests.push({
        deleteDimension: {
          range: { sheetId, dimension: 'ROWS', startIndex: runStart, endIndex: runEnd },
        },
      });
      runEnd = idx + 1;
      runStart = idx;
    }
  }
  requests.push({
    deleteDimension: {
      range: { sheetId, dimension: 'ROWS', startIndex: runStart, endIndex: runEnd },
    },
  });

  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
    spreadsheetId
  )}:batchUpdate`;

  const res = await fetchWithRetry(
    url,
    {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ requests }),
    },
    { timeoutMs: SHEETS_API_TIMEOUT_MS, retries: 2, baseDelayMs: 250 }
  );

  if (res.status === 401) {
    invalidateSheetsAccessTokenCache();
    return { fallback: true };
  }
  if (res.status === 403 || res.status === 404) {
    return { fallback: true };
  }
  if (!res.ok) {
    const errTxt = await res.text().catch(() => '');
    console.warn(`[Sheets API v4 Delete] batchUpdate HTTP ${res.status}: ${errTxt.slice(0, 140)}`);
    return { fallback: true };
  }
  return { ok: true };
}

export async function atomicAppendColAReserveRows(
  spreadsheetId: string,
  actualTab: string,
  colAValues: Array<string | number>,
  token: string
): Promise<{ startRow: number } | null> {
  const range = encodeURIComponent(`${quoteA1Sheet(actualTab)}!A:A`);
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
    spreadsheetId
  )}/values/${range}:append?valueInputOption=RAW&insertDataOption=OVERWRITE`;

  // Retry only on 429 rate-limit before Google processes append
  for (let attempt = 0; attempt <= 2; attempt++) {
    const res = await fetchWithTimeout(
      url,
      {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          majorDimension: 'ROWS',
          values: colAValues.map((v) => [v]),
        }),
      },
      SHEETS_API_TIMEOUT_MS
    );

    if (res.status === 429 && attempt < 2) {
      await res.text().catch(() => '');
      const jitter = 250 + Math.floor(Math.random() * 500);
      await new Promise((r) => setTimeout(r, jitter));
      continue;
    }

    if (res.status === 401) {
      invalidateSheetsAccessTokenCache();
      return null;
    }
    if (!res.ok) {
      return null;
    }

    const json = await res.json();
    const updatedRange = String(json?.updates?.updatedRange || '');
    const m = updatedRange.match(/!A(\d+)(?::A(\d+))?$/);
    if (!m || !m[1]) return null;
    const startRow = Number(m[1]);
    return Number.isInteger(startRow) && startRow >= 2 ? { startRow } : null;
  }

  return null;
}

export function buildAppendRangesForMatrix(
  actualTab: string,
  startRow: number,
  matrix: Array<Array<string | number>>,
  isFormulaCol: boolean[],
  startCol = 0
): ValueRangeUpdate[] {
  const ranges: ValueRangeUpdate[] = [];
  const cols = isFormulaCol.length;
  const endRow = startRow + matrix.length - 1;
  const quotedTab = quoteA1Sheet(actualTab);

  let c = startCol;
  while (c < cols) {
    if (isFormulaCol[c]) {
      c++;
      continue;
    }
    const spanStart = c;
    while (c < cols && !isFormulaCol[c]) {
      c++;
    }
    const spanEnd = c - 1;
    const subMatrix = matrix.map((row) => row.slice(spanStart, spanEnd + 1));
    const startL = colIndexToLetter(spanStart);
    const endL = colIndexToLetter(spanEnd);
    ranges.push({
      range: `${quotedTab}!${startL}${startRow}:${endL}${endRow}`,
      values: subMatrix,
    });
  }

  return ranges;
}

export function buildPartialRowUpdateRanges(
  actualTab: string,
  sheetRow: number,
  headers: string[],
  isFormulaCol: boolean[],
  rowObj: Record<string, any>,
  sheetName?: string
): ValueRangeUpdate[] {
  const ranges: ValueRangeUpdate[] = [];
  const quotedTab = quoteA1Sheet(actualTab);
  const cols = headers.length;

  let c = 0;
  while (c < cols) {
    if (isFormulaCol[c]) {
      c++;
      continue;
    }
    const rawVal = getNormalizedValue(rowObj, headers[c], sheetName);
    if (rawVal === undefined) {
      c++;
      continue;
    }
    const spanStart = c;
    const spanValues: Array<string | number> = [];
    while (c < cols && !isFormulaCol[c]) {
      const nextVal = getNormalizedValue(rowObj, headers[c], sheetName);
      if (nextVal === undefined) break;
      spanValues.push(formatWriteCellValue(nextVal));
      c++;
    }
    const spanEnd = c - 1;
    const startL = colIndexToLetter(spanStart);
    const endL = colIndexToLetter(spanEnd);
    ranges.push({
      range:
        spanStart === spanEnd
          ? `${quotedTab}!${startL}${sheetRow}`
          : `${quotedTab}!${startL}${sheetRow}:${endL}${sheetRow}`,
      values: [spanValues],
    });
  }

  return ranges;
}
