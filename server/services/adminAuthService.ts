import crypto from 'crypto';
import type { Request } from 'express';
import { pickField } from '../../src/core/utils/rowFieldHelpers';
import { firebaseCfg, isServerlessRuntime, isServerSuperAdminEmail } from '../config/runtimeConfig';
import {
  type AdminSessionPayload,
  type AuthenticatedAdmin,
  PortalConfigError,
  type ServerAdminAccountRecord,
} from '../types';
import { fetchWithRetry } from '../utils/httpHelpers';
import { fetchLiveSheetViaGas } from './sheetsTransport';

export const ROLE_TITLE_MAP: Record<string, string> = {
  SuperAdmin: 'Super Administrator Sistem & Server',
  Hubin: 'Koordinator Pokja Hubin & Kerjasama DUDI',
  Kepsek: 'Kepala Sekolah SMK PGRI 2 Ponorogo',
  Waka: 'Wakil Kepala Sekolah Bidang Hubin',
  Pokja: 'Tim Pokja Hubin & Pendamping PKL',
  Kakomli: 'Ketua Konsentrasi Keahlian (Kakomli)',
};

const DEFAULT_ADMIN_SEED = [
  {
    id: 'AKN-SUPERADMIN',
    username: 'superadmin',
    passwordHash:
      'scrypt$superadmin_scrypt_2026$22101a429cd212c10cfd958e3a20f001cc9a663d1ea15ed8113885f3123c65e5',
    role: 'SuperAdmin',
    namaLengkap: 'Super Admin Sistem',
    jabatan: ROLE_TITLE_MAP.SuperAdmin,
  },
  {
    id: 'AKN-HUBIN',
    username: 'hubin',
    passwordHash:
      'scrypt$hubin_scrypt_2026$51554b6e27e32d0fbbd86ffaecf7480d771a054977776927949cfdbfe08f6d59',
    role: 'Hubin',
    namaLengkap: 'Admin Pokja Hubin',
    jabatan: ROLE_TITLE_MAP.Hubin,
  },
  {
    id: 'AKN-KEPSEK',
    username: 'kepsek',
    passwordHash:
      'scrypt$kepsek_scrypt_2026$9c000b011675a50af38950058b64d84e9689303d280d569b9f3c4639f57b7c3f',
    role: 'Kepsek',
    namaLengkap: 'Kepala Sekolah',
    jabatan: ROLE_TITLE_MAP.Kepsek,
  },
  {
    id: 'AKN-WAKA',
    username: 'waka',
    passwordHash:
      'scrypt$waka_scrypt_2026$b8dd167367c8dbfcb73a943b1ab0b19dd846e83f70d5551f30ce4800a1c0fa36',
    role: 'Waka',
    namaLengkap: 'Waka Bidang Hubin',
    jabatan: ROLE_TITLE_MAP.Waka,
  },
  {
    id: 'AKN-POKJA',
    username: 'pokja',
    passwordHash:
      'scrypt$pokja_scrypt_2026$e60059b899a46fd71f325a078a5fd85896a20ffae7a60b1048742c16c123b1cf',
    role: 'Pokja',
    namaLengkap: 'Staf Pokja Hubin',
    jabatan: ROLE_TITLE_MAP.Pokja,
  },
  {
    id: 'AKN-KAKOMLI',
    username: 'kakomli',
    passwordHash:
      'scrypt$kakomli_scrypt_2026$98146e59cc0f786798f5c15bd4bfe6b331f67b7bf8c0512d59752119a1a92530',
    role: 'Kakomli',
    namaLengkap: 'Ketua Kompetensi Keahlian',
    jabatan: ROLE_TITLE_MAP.Kakomli,
  },
];

export const ADMIN_SESSION_COOKIE_NAME = 'hubin_session';
const SAFE_HTTP_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const FIRESTORE_ALLOWED_ADMIN_ROLES = new Set(['Hubin', 'Kepsek', 'Waka', 'Pokja', 'Kakomli']);

let cachedFallbackSecret: string | null = null;
let warnedMissingSessionSecret = false;

function getSessionSecret(): string {
  const configured = String(process.env.SESSION_SECRET || '').trim();
  if (configured.length >= 16) {
    return configured;
  }
  if (!cachedFallbackSecret) {
    const seedParts = [
      firebaseCfg.projectId,
      firebaseCfg.apiKey,
      process.env.GOOGLE_SERVICE_ACCOUNT_JSON,
      process.env.GAS_SERVICE_ACCOUNT_EMAIL,
      process.env.GAS_WEBAPP_URL,
      process.env.ADMIN_SESSION_SALT,
      'hubin-smk-pgri2-ponorogo-session-key-v1',
    ]
      .map((v) => String(v || '').trim())
      .filter(Boolean);

    if (!warnedMissingSessionSecret && (isServerlessRuntime || process.env.NODE_ENV === 'production')) {
      warnedMissingSessionSecret = true;
      console.warn(
        '[Auth] SESSION_SECRET belum disetel atau < 16 karakter. Menggunakan kunci HMAC deterministik berbasis konfigurasi workspace.'
      );
    }

    cachedFallbackSecret = crypto
      .createHash('sha256')
      .update(seedParts.join('::'))
      .digest('hex');
  }
  return cachedFallbackSecret;
}

export function hashPasswordServer(plainPassword: string, customSalt?: string): string {
  const salt = customSalt || crypto.randomBytes(16).toString('hex');
  const digest = crypto.scryptSync(plainPassword, salt, 32).toString('hex');
  return `scrypt$${salt}$${digest}`;
}

export function verifyPasswordServer(plainPassword: string, storedHash: string): boolean {
  const trimmed = String(storedHash || '').trim();
  if (!trimmed || !plainPassword) return false;

  if (trimmed.startsWith('scrypt$')) {
    const parts = trimmed.split('$');
    if (parts.length !== 3) return false;
    const [, salt, expectedHex] = parts;
    if (!salt || !expectedHex) return false;
    try {
      const actualBuf = crypto.scryptSync(plainPassword, salt, 32);
      const expectedBuf = Buffer.from(expectedHex, 'hex');
      return actualBuf.length === expectedBuf.length && crypto.timingSafeEqual(actualBuf, expectedBuf);
    } catch {
      return false;
    }
  }

  if (trimmed.startsWith('sha256$')) {
    const parts = trimmed.split('$');
    if (parts.length !== 3) return false;
    const [, salt, expectedHex] = parts;
    const actualHex = crypto.createHash('sha256').update(`${salt}:${plainPassword}`).digest('hex');
    const a = Buffer.from(actualHex, 'utf8');
    const b = Buffer.from(expectedHex, 'utf8');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }

  return false;
}

export function signAdminSessionToken(payload: Omit<AdminSessionPayload, 'exp'>): string {
  const full: AdminSessionPayload = {
    ...payload,
    exp: Date.now() + 24 * 60 * 60 * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(full), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `hb1.${encoded}.${sig}`;
}

export function verifyAdminSessionToken(token: string): AdminSessionPayload | null {
  if (!token.startsWith('hb1.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const decoded = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as AdminSessionPayload;
    if (!decoded?.username || !decoded?.exp || Date.now() > decoded.exp) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

export function buildAdminSessionCookieHeader(req: Request, token: string, maxAgeSeconds = 86400): string {
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const isHttps = Boolean(req.secure || forwardedProto === 'https');
  const cookieAttrs = [
    `${ADMIN_SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`,
    isHttps ? 'SameSite=None; Secure; Partitioned' : 'SameSite=Lax',
  ];
  return cookieAttrs.join('; ');
}

function extractCookieToken(req: Request): string | null {
  const rawCookie = String(req.headers.cookie || '');
  if (!rawCookie) return null;
  const pairs = rawCookie.split(';');
  for (const pair of pairs) {
    const eqIdx = pair.indexOf('=');
    if (eqIdx <= 0) continue;
    const name = pair.slice(0, eqIdx).trim();
    if (name === ADMIN_SESSION_COOKIE_NAME) {
      const val = pair.slice(eqIdx + 1).trim();
      try {
        return decodeURIComponent(val);
      } catch {
        return val;
      }
    }
  }
  return null;
}

function assertCsrfForCookieMutation(req: Request): void {
  if (SAFE_HTTP_METHODS.has(String(req.method || 'GET').toUpperCase())) {
    return;
  }
  const requestedWith = String(req.headers['x-requested-with'] || '').trim().toLowerCase();
  if (requestedWith === 'hubin-spa') {
    return;
  }

  const hostHeader = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const originHeader = String(req.headers.origin || req.headers.referer || '').trim();
  if (hostHeader && originHeader) {
    try {
      const originHost = new URL(originHeader).host.toLowerCase();
      if (originHost === hostHeader) {
        return;
      }
    } catch {
      // fall through
    }
  }

  throw new PortalConfigError(
    'CSRF_VALIDATION_FAILED',
    'Permintaan perubahan data ditolak karena header keamanan asal tidak valid.',
    403
  );
}

export function buildDefaultAdminRecords(): ServerAdminAccountRecord[] {
  const nowIso = new Date().toISOString();
  return DEFAULT_ADMIN_SEED.map((d) => ({
    id: d.id,
    username: d.username,
    passwordHash: d.passwordHash,
    role: d.role,
    namaLengkap: d.namaLengkap,
    jabatan: d.jabatan,
    status: 'Aktif',
    updatedAt: nowIso,
    isDefaultSeed: true,
  }));
}

function normalizeAccountRecord(raw: any, idx: number): ServerAdminAccountRecord | null {
  const username = pickField(raw, 'Username', 'username').toLowerCase();
  if (!username) return null;
  const validRoles = ['SuperAdmin', 'Hubin', 'Kepsek', 'Waka', 'Pokja', 'Kakomli'];
  const rawRole = pickField(raw, 'Role', 'role') || 'Pokja';
  const role = validRoles.includes(rawRole) ? rawRole : 'Pokja';
  const rawStatus = pickField(raw, 'Status', 'status').toLowerCase();
  return {
    id: pickField(raw, 'ID', 'id') || `AKN-${idx + 1}`,
    username,
    passwordHash: pickField(raw, 'Password_Hash', 'passwordHash', 'password_hash'),
    role,
    namaLengkap: pickField(raw, 'Nama_Lengkap', 'namaLengkap', 'nama') || username,
    jabatan: pickField(raw, 'Jabatan', 'jabatan') || ROLE_TITLE_MAP[role] || role,
    status: rawStatus === 'nonaktif' ? 'Nonaktif' : 'Aktif',
    updatedAt: pickField(raw, 'Updated_At', 'updatedAt'),
    isDefaultSeed: false,
  };
}

export async function fetchMasterAkunFromGasOrDefaults(forceRefresh = false): Promise<{
  accounts: ServerAdminAccountRecord[];
  syncedToSheet: boolean;
}> {
  try {
    const { rows } = await fetchLiveSheetViaGas('Master_Akun', forceRefresh);
    const parsed = rows
      .map((r, i) => normalizeAccountRecord(r, i))
      .filter((a): a is NonNullable<ReturnType<typeof normalizeAccountRecord>> => a !== null);

    if (parsed.length > 0) {
      return { accounts: parsed, syncedToSheet: true };
    }
  } catch (err: any) {
    const msg = String(err?.message || '').toLowerCase();
    const isFallbackable =
      msg.includes('tidak ditemukan') ||
      msg.includes('not found') ||
      err?.code === 'GAS_NOT_CONFIGURED' ||
      err?.code === 'SPREADSHEET_NOT_CONFIGURED';
    if (!isFallbackable) {
      console.warn('[Master_Akun] GAS read fallback to defaults:', err?.message);
    }
  }

  return { accounts: buildDefaultAdminRecords(), syncedToSheet: false };
}

const VERIFIED_ADMIN_TOKEN_TTL_MS = 120_000;
const verifiedAdminTokenCache = new Map<string, { admin: AuthenticatedAdmin; expiresAt: number }>();
const inFlightAdminTokenChecks = new Map<string, Promise<AuthenticatedAdmin>>();

function hashBearerToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export async function requireAdminAuth(req: Request): Promise<AuthenticatedAdmin> {
  const authHeader = String(req.headers.authorization || '');
  const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
  const bearerToken = bearerMatch?.[1]?.trim() || '';
  const cookieToken = !bearerToken ? extractCookieToken(req) || '' : '';

  const token = bearerToken || cookieToken;
  if (!token) {
    throw new PortalConfigError(
      'UNAUTHORIZED',
      'Sesi login pengelola tidak ditemukan. Silakan masuk kembali.',
      401
    );
  }

  if (!bearerToken && cookieToken) {
    assertCsrfForCookieMutation(req);
  }

  const localSession = verifyAdminSessionToken(token);
  if (localSession) {
    return {
      id: localSession.id,
      username: localSession.username,
      role: localSession.role,
      name: localSession.name,
    };
  }

  if (!firebaseCfg.apiKey || !firebaseCfg.projectId) {
    throw new PortalConfigError('UNAUTHORIZED', 'Token sesi tidak valid atau kedaluwarsa.', 401);
  }

  const tokenHash = hashBearerToken(token);
  const cached = verifiedAdminTokenCache.get(tokenHash);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.admin;
  }

  const inflight = inFlightAdminTokenChecks.get(tokenHash);
  if (inflight) {
    return inflight;
  }

  const verifyPromise = (async (): Promise<AuthenticatedAdmin> => {
    let lookupRes: globalThis.Response;
    try {
      lookupRes = await fetchWithRetry(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseCfg.apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken: token }),
        },
        { timeoutMs: 18_000, retries: 2, retryOnTimeout: true, baseDelayMs: 300 }
      );
    } catch (err: any) {
      if (err instanceof PortalConfigError) throw err;
      throw new PortalConfigError(
        'GOOGLE_AUTH_UNAVAILABLE',
        'Layanan autentikasi Google sedang mengalami gangguan sementara. Silakan coba lagi.',
        503
      );
    }

    if (!lookupRes.ok) {
      await lookupRes.text().catch(() => '');
      if (lookupRes.status >= 500 || lookupRes.status === 429) {
        throw new PortalConfigError(
          'GOOGLE_AUTH_UNAVAILABLE',
          'Layanan autentikasi Google sedang mengalami gangguan sementara. Silakan coba lagi.',
          503
        );
      }
      throw new PortalConfigError('UNAUTHORIZED', 'Sesi login telah berakhir. Silakan masuk ulang.', 401);
    }

    const lookupJson = await lookupRes.json();
    const fbUser = lookupJson?.users?.[0];
    const uid = String(fbUser?.localId || '');
    const email = String(fbUser?.email || '');
    const emailVerified = Boolean(fbUser?.emailVerified);

    if (!uid || !emailVerified) {
      throw new PortalConfigError('FORBIDDEN', 'Akun tidak terverifikasi.', 403);
    }

    let resolvedAdmin: AuthenticatedAdmin;
    if (isServerSuperAdminEmail(email)) {
      resolvedAdmin = { id: uid, username: email, role: 'SuperAdmin', name: fbUser?.displayName || email };
    } else {
      const adminDocUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
        firebaseCfg.projectId
      )}/databases/${encodeURIComponent(firebaseCfg.firestoreDatabaseId)}/documents/admins/${encodeURIComponent(uid)}`;

      let adminRes: globalThis.Response;
      try {
        adminRes = await fetchWithRetry(
          adminDocUrl,
          {
            headers: {
              Authorization: `Bearer ${token}`,
              Accept: 'application/json',
            },
          },
          { timeoutMs: 18_000, retries: 2, retryOnTimeout: true, baseDelayMs: 300 }
        );
      } catch (err: any) {
        if (err instanceof PortalConfigError) throw err;
        throw new PortalConfigError(
          'FIRESTORE_UNAVAILABLE',
          'Layanan verifikasi admin Cloud sedang mengalami gangguan sementara. Silakan coba lagi.',
          503
        );
      }

      if (!adminRes.ok) {
        await adminRes.text().catch(() => '');
        if (adminRes.status >= 500 || adminRes.status === 429) {
          throw new PortalConfigError(
            'FIRESTORE_UNAVAILABLE',
            'Layanan verifikasi admin Cloud sedang mengalami gangguan sementara. Silakan coba lagi.',
            503
          );
        }
        throw new PortalConfigError(
          'FORBIDDEN',
          `Akun (${email}) tidak terdaftar sebagai Admin Hubin terotorisasi.`,
          403
        );
      }

      const adminDoc = await adminRes.json().catch(() => ({}));
      const docRole = String(adminDoc?.fields?.role?.stringValue || '').trim();
      const resolvedRole = FIRESTORE_ALLOWED_ADMIN_ROLES.has(docRole) ? docRole : 'Pokja';
      const resolvedName =
        String(adminDoc?.fields?.name?.stringValue || '').trim() ||
        fbUser?.displayName ||
        email;

      resolvedAdmin = { id: uid, username: email, role: resolvedRole, name: resolvedName };
    }

    if (verifiedAdminTokenCache.size >= 200) {
      const firstKey = verifiedAdminTokenCache.keys().next().value;
      if (firstKey) verifiedAdminTokenCache.delete(firstKey);
    }
    verifiedAdminTokenCache.set(tokenHash, {
      admin: resolvedAdmin,
      expiresAt: Date.now() + VERIFIED_ADMIN_TOKEN_TTL_MS,
    });
    return resolvedAdmin;
  })();

  inFlightAdminTokenChecks.set(tokenHash, verifyPromise);
  try {
    return await verifyPromise;
  } finally {
    if (inFlightAdminTokenChecks.get(tokenHash) === verifyPromise) {
      inFlightAdminTokenChecks.delete(tokenHash);
    }
  }
}
