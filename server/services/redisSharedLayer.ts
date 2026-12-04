import { getDependentSheets } from '../../src/core/types/sheetBlueprint';

const REDIS_TIMEOUT_MS = 1_500;
const MAX_REDIS_SHEET_PAYLOAD_BYTES = 850_000;

interface RedisConfig {
  url: string;
  token: string;
}

function getRedisConfig(): RedisConfig | null {
  const rawUrl = String(
    process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || ''
  )
    .trim()
    .replace(/\/+$/, '');
  const rawToken = String(
    process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || ''
  ).trim();

  if (!rawUrl || !rawToken || !rawUrl.startsWith('https://')) {
    return null;
  }
  return { url: rawUrl, token: rawToken };
}

export function isSharedRedisConfigured(): boolean {
  return getRedisConfig() !== null;
}

async function redisCommand<T = any>(args: Array<string | number>): Promise<T | null> {
  const cfg = getRedisConfig();
  if (!cfg) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REDIS_TIMEOUT_MS);
  try {
    const res = await fetch(cfg.url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(args),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const json: any = await res.json().catch(() => null);
    if (!json || json.error) return null;
    return json.result as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function redisPipeline(
  commands: Array<Array<string | number>>
): Promise<Array<{ result?: any; error?: string }> | null> {
  if (commands.length === 0) return [];
  const cfg = getRedisConfig();
  if (!cfg) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REDIS_TIMEOUT_MS);
  try {
    const res = await fetch(`${cfg.url}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(commands),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const json = await res.json().catch(() => null);
    return Array.isArray(json) ? json : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function buildSheetCacheKey(spreadsheetId: string, sheetName: string): string {
  return `hubin:sheet:${spreadsheetId}:${sheetName}`;
}

export async function getSharedSheetCache(
  spreadsheetId: string,
  sheetName: string
): Promise<{ data: any[]; fetchedAt: number } | null> {
  if (!spreadsheetId || !sheetName || !isSharedRedisConfigured()) return null;
  const raw = await redisCommand<string>(['GET', buildSheetCacheKey(spreadsheetId, sheetName)]);
  if (!raw || typeof raw !== 'string') return null;
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed?.data) && typeof parsed?.fetchedAt === 'number') {
      return { data: parsed.data, fetchedAt: parsed.fetchedAt };
    }
  } catch {
    // ignore malformed entry
  }
  return null;
}

export async function getSharedBatchSheetCache(
  spreadsheetId: string,
  sheetNames: string[]
): Promise<Record<string, { data: any[]; fetchedAt: number }>> {
  const result: Record<string, { data: any[]; fetchedAt: number }> = {};
  if (!spreadsheetId || sheetNames.length === 0 || !isSharedRedisConfigured()) {
    return result;
  }
  const keys = sheetNames.map((n) => buildSheetCacheKey(spreadsheetId, n));
  const rawValues = await redisCommand<Array<string | null>>(['MGET', ...keys]);
  if (!Array.isArray(rawValues)) return result;

  for (let i = 0; i < sheetNames.length; i += 1) {
    const raw = rawValues[i];
    if (!raw || typeof raw !== 'string') continue;
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed?.data) && typeof parsed?.fetchedAt === 'number') {
        result[sheetNames[i]] = { data: parsed.data, fetchedAt: parsed.fetchedAt };
      }
    } catch {
      // skip
    }
  }
  return result;
}

export async function setSharedSheetCache(
  spreadsheetId: string,
  sheetName: string,
  data: any[],
  ttlSec = 60
): Promise<boolean> {
  if (!spreadsheetId || !sheetName || !isSharedRedisConfigured()) return false;
  try {
    const serialized = JSON.stringify({ data, fetchedAt: Date.now() });
    if (Buffer.byteLength(serialized, 'utf8') > MAX_REDIS_SHEET_PAYLOAD_BYTES) {
      return false;
    }
    const res = await redisCommand<string>([
      'SET',
      buildSheetCacheKey(spreadsheetId, sheetName),
      serialized,
      'EX',
      Math.max(10, Math.floor(ttlSec)),
    ]);
    return res === 'OK';
  } catch {
    return false;
  }
}

export async function invalidateSharedSheetCache(
  spreadsheetId: string,
  sheetNames: string[]
): Promise<void> {
  if (!spreadsheetId || sheetNames.length === 0 || !isSharedRedisConfigured()) return;

  const expanded = new Set<string>();
  for (const name of sheetNames) {
    if (!name) continue;
    expanded.add(name);
    if (name === 'Master_Siswa_XI' || name === 'Master_Siswa') {
      expanded.add('Master_Siswa_XI');
      expanded.add('Master_Siswa');
    }
    if (
      name === 'data_plotting' ||
      name === 'Plotting_Pemberangkatan' ||
      name === 'Nilai_Dan_Sertifikat'
    ) {
      expanded.add('data_plotting');
      expanded.add('Plotting_Pemberangkatan');
      expanded.add('Nilai_Dan_Sertifikat');
    }
    for (const dep of getDependentSheets(name)) {
      expanded.add(dep);
    }
  }

  const keys = Array.from(expanded).map((n) => buildSheetCacheKey(spreadsheetId, n));
  if (keys.length === 0) return;
  await redisCommand(['DEL', ...keys]);
}

export async function getSharedWriteSchema<T>(schemaKey: string): Promise<T | null> {
  if (!schemaKey || !isSharedRedisConfigured()) return null;
  const raw = await redisCommand<string>(['GET', `hubin:schema:${schemaKey}`]);
  if (!raw || typeof raw !== 'string') return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function setSharedWriteSchema<T>(
  schemaKey: string,
  schema: T,
  ttlSec = 300
): Promise<void> {
  if (!schemaKey || !isSharedRedisConfigured()) return;
  try {
    await redisCommand([
      'SET',
      `hubin:schema:${schemaKey}`,
      JSON.stringify(schema),
      'EX',
      Math.max(30, Math.floor(ttlSec)),
    ]);
  } catch {
    // non-fatal
  }
}

export async function invalidateSharedWriteSchema(
  spreadsheetId?: string,
  actualTab?: string
): Promise<void> {
  if (!isSharedRedisConfigured() || !spreadsheetId) return;
  const pattern = actualTab
    ? `hubin:schema:${spreadsheetId}::${actualTab}::*`
    : `hubin:schema:${spreadsheetId}::*`;
  const scanRes = await redisCommand<[string, string[]]>(['SCAN', '0', 'MATCH', pattern, 'COUNT', '100']);
  const keys = Array.isArray(scanRes?.[1]) ? scanRes[1] : [];
  if (keys.length > 0) {
    await redisCommand(['DEL', ...keys]);
  }
}

export async function incrementSharedRateLimit(
  namespace: string,
  identifier: string,
  maxAttempts: number,
  windowMs: number
): Promise<{ allowed: boolean; retryAfterSec: number } | null> {
  if (!isSharedRedisConfigured()) return null;
  const key = `hubin:rl:${namespace}:${identifier}`;
  const pipe = await redisPipeline([
    ['INCR', key],
    ['PTTL', key],
  ]);
  if (!pipe || pipe.length < 2) return null;

  const count = Number(pipe[0]?.result || 0);
  let pttl = Number(pipe[1]?.result ?? -1);
  if (!Number.isFinite(count) || count <= 0) return null;

  if (pttl < 0) {
    await redisCommand(['PEXPIRE', key, Math.max(1000, Math.floor(windowMs))]);
    pttl = windowMs;
  }

  if (count > maxAttempts) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil(pttl / 1000)),
    };
  }
  return { allowed: true, retryAfterSec: 0 };
}

export async function resetSharedRateLimit(namespace: string, identifier: string): Promise<void> {
  if (!isSharedRedisConfigured()) return;
  await redisCommand(['DEL', `hubin:rl:${namespace}:${identifier}`]);
}

export async function getSharedIdempotency<T>(scope: string, key: string): Promise<T | null> {
  if (!scope || !key || !isSharedRedisConfigured()) return null;
  const raw = await redisCommand<string>(['GET', `hubin:idem:${scope}:${key}`]);
  if (!raw || typeof raw !== 'string') return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function setSharedIdempotency<T>(
  scope: string,
  key: string,
  value: T,
  ttlSec = 180
): Promise<void> {
  if (!scope || !key || !isSharedRedisConfigured()) return;
  try {
    await redisCommand([
      'SET',
      `hubin:idem:${scope}:${key}`,
      JSON.stringify(value),
      'EX',
      Math.max(15, Math.floor(ttlSec)),
    ]);
  } catch {
    // non-fatal
  }
}

export async function getSharedJsonKey<T>(key: string): Promise<T | null> {
  if (!key || !isSharedRedisConfigured()) return null;
  const raw = await redisCommand<string>(['GET', key]);
  if (!raw || typeof raw !== 'string') return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function setSharedJsonKey<T>(key: string, value: T, ttlSec = 60): Promise<boolean> {
  if (!key || !isSharedRedisConfigured()) return false;
  try {
    const res = await redisCommand<string>([
      'SET',
      key,
      JSON.stringify(value),
      'EX',
      Math.max(5, Math.floor(ttlSec)),
    ]);
    return res === 'OK';
  } catch {
    return false;
  }
}

export async function enqueueRedisQueueItem(
  queueKey: string,
  itemJson: string,
  ttlSec = 60
): Promise<number | null> {
  if (!queueKey || !isSharedRedisConfigured()) return null;
  const pipe = await redisPipeline([
    ['RPUSH', queueKey, itemJson],
    ['EXPIRE', queueKey, Math.max(15, Math.floor(ttlSec))],
  ]);
  if (!pipe) return null;
  const len = Number(pipe[0]?.result ?? 0);
  return Number.isFinite(len) && len > 0 ? len : null;
}

export async function drainRedisQueueBatch(queueKey: string, maxItems = 20): Promise<string[]> {
  if (!queueKey || !isSharedRedisConfigured()) return [];
  const count = Math.max(1, Math.floor(maxItems));
  const pipe = await redisPipeline([
    ['LRANGE', queueKey, 0, count - 1],
    ['LTRIM', queueKey, count, -1],
  ]);
  if (!pipe) return [];
  const rawList = pipe[0]?.result;
  return Array.isArray(rawList) ? rawList.filter((v): v is string => typeof v === 'string') : [];
}

export async function tryAcquireRedisLock(
  lockKey: string,
  ownerToken: string,
  ttlMs = 15_000
): Promise<boolean> {
  if (!lockKey || !ownerToken || !isSharedRedisConfigured()) return false;
  const res = await redisCommand<string>([
    'SET',
    lockKey,
    ownerToken,
    'PX',
    Math.max(1000, Math.floor(ttlMs)),
    'NX',
  ]);
  return res === 'OK';
}

export async function releaseRedisLock(lockKey: string, ownerToken: string): Promise<void> {
  if (!lockKey || !ownerToken || !isSharedRedisConfigured()) return;
  const lua =
    'if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) else return 0 end';
  const evalRes = await redisCommand<number>(['EVAL', lua, '1', lockKey, ownerToken]);
  if (evalRes === null) {
    const current = await redisCommand<string>(['GET', lockKey]);
    if (current === ownerToken) {
      await redisCommand(['DEL', lockKey]);
    }
  }
}
