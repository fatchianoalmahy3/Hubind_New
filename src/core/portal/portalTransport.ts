import { GoogleSheetClient } from '../GoogleSheetClient';
import { GoogleDriveSheetService } from '../GoogleDriveSheetService';
import { getDependentSheets } from '../types/sheetBlueprint';
import {
  buildAdminAuthHeaders,
  getAdminSessionToken,
} from '../auth/LocalAccountAuthService';
import {
  safeFetchJson,
  HtmlResponseError,
  isTimeoutError,
  normalizeGasUrl,
  validateGasDeployUrl,
  formatGasNetworkError,
  isNetworkFetchError,
  isBackendProxyUnavailableError,
} from '../utils/safeFetchJson';

const DIRECT_SHEET_CACHE_TTL_MS = 45_000;
const directSheetCache = new Map<string, { rows: any[]; fetchedAt: number }>();
const inFlightDirectReads = new Map<string, Promise<any[]>>();

export const INFRA_ERROR_CODES = new Set([
  'GAS_NOT_CONFIGURED',
  'GAS_INVALID_URL',
  'GAS_AUTH_REQUIRED',
  'SPREADSHEET_NOT_CONFIGURED',
]);

export function clearDirectSheetCache(): void {
  directSheetCache.clear();
}

export async function ensureHydratedConfig() {
  const client = GoogleSheetClient.getInstance();
  let cfg = client.getConfig();
  if (!cfg.isFirestoreHydrated || !cfg.spreadsheetId) {
    await client.initFromFirestore();
    cfg = client.getConfig();
  }
  return {
    ...cfg,
    gasDeployUrl: normalizeGasUrl(cfg.gasDeployUrl),
  };
}

function assertValidGasConfig(
  cfg: Awaited<ReturnType<typeof ensureHydratedConfig>>,
  missingGasMsg = 'Endpoint Google Apps Script belum dikonfigurasi oleh Admin Hubin.'
): string {
  if (!cfg.spreadsheetId) {
    throw new Error('Koneksi Database Cloud Server belum dikonfigurasi oleh Admin Hubin.');
  }
  const validation = validateGasDeployUrl(cfg.gasDeployUrl);
  if (!validation.valid) {
    throw new Error(validation.error || missingGasMsg);
  }
  return validation.normalizedUrl;
}

export async function fetchGasGet(
  sheetName: string,
  cfg: Awaited<ReturnType<typeof ensureHydratedConfig>>,
  forceRefresh = false
): Promise<any[]> {
  const gasUrl = assertValidGasConfig(cfg, 'Koneksi Cloud Server belum dikonfigurasi oleh Admin Hubin.');

  const sep = gasUrl.includes('?') ? '&' : '?';
  const freshSuffix = forceRefresh ? `&fresh=1&_ts=${Date.now()}` : '';
  const targetUrl = `${gasUrl}${sep}sheet=${encodeURIComponent(sheetName)}&year=${encodeURIComponent(
    cfg.activeYear
  )}&spreadsheetId=${encodeURIComponent(cfg.spreadsheetId)}${freshSuffix}`;

  try {
    const { ok, status, data: json } = await safeFetchJson(targetUrl, {
      method: 'GET',
      cache: 'no-store',
      redirect: 'follow',
      timeoutMs: 16_000,
    });
    if (!ok || json?.error) {
      throw new Error(json?.error || `Gagal membaca data dari Cloud Server (HTTP ${status}).`);
    }
    return Array.isArray(json?.data) ? json.data : Array.isArray(json) ? json : [];
  } catch (err: any) {
    if (err instanceof HtmlResponseError && err.isGoogleAuth) {
      throw new Error(
        'Akses layanan Cloud Server publik masih dibatasi. Silakan hubungi Admin Hubin untuk memeriksa pengaturan akses server.'
      );
    }
    if (isNetworkFetchError(err)) {
      throw new Error(formatGasNetworkError(err, gasUrl));
    }
    throw err;
  }
}

export interface GasWriteReceipt {
  verified: boolean;
  savedId?: string;
  sheetRowNumber?: number;
  savedAt: string;
}

export async function fetchGasPost(
  sheetName: string,
  action: 'CREATE' | 'UPDATE',
  payload: any,
  cfg: Awaited<ReturnType<typeof ensureHydratedConfig>>
): Promise<GasWriteReceipt> {
  const gasUrl = assertValidGasConfig(
    cfg,
    'Layanan Cloud Server untuk portal publik belum dikonfigurasi oleh Admin Hubin.'
  );
  const sheetSvc = GoogleDriveSheetService.getInstance();
  const preparedPayload = sheetSvc.stripFormulaManagedFields(
    sheetName,
    sheetSvc.prepareOutgoingRecord(sheetName, payload)
  );
  const rawId =
    preparedPayload?.id ||
    preparedPayload?.ID_Monitoring ||
    preparedPayload?.ID_Penempatan ||
    preparedPayload?.ID_Terbit ||
    '';
  const { cleanId } = GoogleDriveSheetService.stripSyntheticRowSuffix(rawId);

  try {
    // Use text/plain;charset=utf-8 to avoid browser CORS OPTIONS preflight against script.google.com
    const { ok, status, data: json } = await safeFetchJson(gasUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      redirect: 'follow',
      timeoutMs: 22_000,
      body: JSON.stringify({
        action,
        sheetName,
        year: cfg.activeYear,
        spreadsheetId: cfg.spreadsheetId,
        id: cleanId || rawId,
        sheetRowNumber: preparedPayload?._sheetRowNumber,
        data: preparedPayload,
        timestamp: new Date().toISOString(),
      }),
    });
    if (!ok || json?.error) {
      throw new Error(json?.error || `Gagal menyimpan data ke Cloud Server (HTTP ${status}).`);
    }
    return {
      verified: json?.verified !== false,
      savedId: typeof json?.savedId === 'string' ? json.savedId : String(cleanId || rawId || ''),
      sheetRowNumber:
        typeof json?.sheetRowNumber === 'number' && json.sheetRowNumber >= 2
          ? json.sheetRowNumber
          : undefined,
      savedAt: typeof json?.savedAt === 'string' && json.savedAt ? json.savedAt : new Date().toISOString(),
    };
  } catch (err: any) {
    if (err instanceof HtmlResponseError && err.isGoogleAuth) {
      throw new Error(
        'Akses layanan Cloud Server publik masih dibatasi. Silakan hubungi Admin Hubin untuk memeriksa pengaturan akses server.'
      );
    }
    if (isNetworkFetchError(err)) {
      throw new Error(formatGasNetworkError(err, gasUrl));
    }
    throw err;
  }
}

export async function readSheetDirect(
  sheetName: string,
  optional = false,
  forceRefresh = false
): Promise<any[]> {
  const cfg = await ensureHydratedConfig();
  const cacheKey = `${cfg.spreadsheetId}::${sheetName}`;
  const cached = directSheetCache.get(cacheKey);
  if (!forceRefresh && cached && Date.now() - cached.fetchedAt < DIRECT_SHEET_CACHE_TTL_MS) {
    return cached.rows;
  }

  if (!forceRefresh) {
    const existingFlight = inFlightDirectReads.get(cacheKey);
    if (existingFlight) {
      try {
        return await existingFlight;
      } catch (e) {
        if (optional) return [];
        throw e;
      }
    }
  }

  const readPromise = fetchGasGet(sheetName, cfg, forceRefresh).then((rows) => {
    directSheetCache.set(cacheKey, { rows, fetchedAt: Date.now() });
    return rows;
  });

  if (!forceRefresh) {
    inFlightDirectReads.set(cacheKey, readPromise);
  }

  try {
    return await readPromise;
  } catch (e) {
    if (optional) return [];
    throw e;
  } finally {
    if (inFlightDirectReads.get(cacheKey) === readPromise) {
      inFlightDirectReads.delete(cacheKey);
    }
  }
}

export async function readMasterSiswaDirect(): Promise<any[]> {
  try {
    const primary = await readSheetDirect('Master_Siswa_XI');
    if (primary.length > 0) return primary;
    const fallback = await readSheetDirect('Master_Siswa', true);
    return fallback.length > 0 ? fallback : primary;
  } catch (err: any) {
    const fallback = await readSheetDirect('Master_Siswa', true);
    if (fallback.length > 0) return fallback;
    throw err;
  }
}

export async function writeSheetDirect(
  sheetName: string,
  action: 'CREATE' | 'UPDATE',
  payload: any
): Promise<GasWriteReceipt> {
  const cfg = await ensureHydratedConfig();
  const receipt = await fetchGasPost(sheetName, action, payload, cfg);
  directSheetCache.delete(`${cfg.spreadsheetId}::${sheetName}`);
  const sheetClient = GoogleSheetClient.getInstance();
  sheetClient.invalidateClientSheetCache(sheetName);
  for (const dep of getDependentSheets(sheetName)) {
    directSheetCache.delete(`${cfg.spreadsheetId}::${dep}`);
    sheetClient.invalidateClientSheetCache(dep);
  }
  const token = await resolveAuthToken().catch(() => null);
  if (token) {
    await safeFetchJson(`/api/cache/invalidate?sheet=${encodeURIComponent(sheetName)}`, {
      method: 'POST',
      headers: buildAdminAuthHeaders(token),
      timeoutMs: 2_500,
    }).catch(() => {});
  }
  return receipt;
}

/**
 * Runs server endpoint first; switches to direct Firestore-configured GAS ONLY when:
 * 1) The hosting environment serves SPA index.html (HTTP 200 HTML) or 404/405 for /api/*, OR
 * 2) Backend /api/* reports missing/unconfigured Cloud Server settings.
 * Server busy (503/429) performs up to 3 measured jittered retries on /api/* and NEVER floods GAS directly.
 */
export async function callPublicEndpoint<T>(
  apiCall: () => Promise<{ ok: boolean; status: number; data: any }>,
  directClientCall: () => Promise<T>,
  options?: {
    maxBusyRetries?: number;
    onQueueRetry?: (attempt: number, maxRetries: number, delayMs: number) => void;
  }
): Promise<T> {
  const maxBusyRetries = options?.maxBusyRetries ?? 3;
  const backoffWindows = [1_100, 2_200, 3_400];

  for (let attempt = 0; attempt <= maxBusyRetries; attempt++) {
    try {
      const { ok, status, data } = await apiCall();
      if (ok && data?.success) {
        return data as T;
      }

      const errCode = String(data?.code || '');
      if (errCode === 'GAS_TIMEOUT' || status === 504) {
        throw new Error(
          data?.message ||
            'Koneksi ke Cloud Server melebihi batas waktu. Periksa koneksi internet atau coba beberapa saat lagi.'
        );
      }

      const isTransientBusy = errCode === 'SERVICE_BUSY' || status === 503 || status === 429;
      if (isTransientBusy) {
        if (attempt < maxBusyRetries) {
          const base = backoffWindows[Math.min(attempt, backoffWindows.length - 1)];
          const jitterMs = base + Math.floor(Math.random() * 800);
          options?.onQueueRetry?.(attempt + 1, maxBusyRetries, jitterMs);
          await new Promise((resolve) => setTimeout(resolve, jitterMs));
          continue;
        }
        throw new Error(
          data?.message ||
            'Antrean Cloud Server sedang penuh karena banyak akses bersamaan. Silakan coba kirim ulang beberapa detik lagi.'
        );
      }

      const isProxyRouteMissing =
        (status === 404 && errCode !== 'PETUGAS_NOT_FOUND') ||
        status === 405 ||
        errCode === 'API_ROUTE_NOT_FOUND';
      const isProxyConfigFallback = INFRA_ERROR_CODES.has(errCode) || isProxyRouteMissing;

      if (!isProxyConfigFallback) {
        throw new Error(data?.message || `Permintaan ditolak (HTTP ${status}).`);
      }

      return await directClientCall();
    } catch (err: any) {
      if (isTimeoutError(err)) {
        throw err;
      }
      if (isBackendProxyUnavailableError(err)) {
        return directClientCall();
      }
      throw err;
    }
  }
  throw new Error('Permintaan ke Cloud Server gagal diproses.');
}

export async function resolveAuthToken(): Promise<string | null> {
  const localTok = getAdminSessionToken();
  if (localTok && !localTok.startsWith('local_gas_')) {
    return localTok;
  }
  const { getFirebaseIdToken } = await import('../auth/GoogleAuthService');
  return getFirebaseIdToken();
}

export async function callAuthenticatedProxyWithGasAction<T extends { success: boolean }>(params: {
  proxyUrl: string;
  proxyTimeoutMs: number;
  proxyFailDefaultMsg: string;
  gasAction: string;
  gasTimeoutMs: number;
  payload: any;
  mapGasResult: (json: any, status: number, ok: boolean) => Promise<T>;
}): Promise<T> {
  const {
    proxyUrl,
    proxyTimeoutMs,
    proxyFailDefaultMsg,
    gasAction,
    gasTimeoutMs,
    payload,
    mapGasResult,
  } = params;

  try {
    const token = await resolveAuthToken();
    const headers = buildAdminAuthHeaders(token, { 'Content-Type': 'application/json' });
    const { ok, status, data } = await safeFetchJson(proxyUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      timeoutMs: proxyTimeoutMs,
    });
    if (ok && data?.success && data?.pdfUrl) {
      return data as T;
    }
    const errCode = String(data?.code || '');
    const isProxyMissing = status === 404 || status === 405 || errCode === 'API_ROUTE_NOT_FOUND';
    const isConfigFallback = INFRA_ERROR_CODES.has(errCode) || isProxyMissing;
    if (!isConfigFallback) {
      throw new Error(data?.message || `${proxyFailDefaultMsg} (HTTP ${status}).`);
    }
  } catch (err: any) {
    if (!isBackendProxyUnavailableError(err)) {
      throw err;
    }
  }

  const cfg = await ensureHydratedConfig();
  const gasUrl = assertValidGasConfig(cfg);
  const { ok, status, data: json } = await safeFetchJson(gasUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    redirect: 'follow',
    timeoutMs: gasTimeoutMs,
    body: JSON.stringify({
      action: gasAction,
      spreadsheetId: cfg.spreadsheetId,
      driveFolderUrl: cfg.driveFolderUrl,
      year: cfg.activeYear,
      data: payload,
      timestamp: new Date().toISOString(),
    }),
  });
  return mapGasResult(json, status, ok);
}
