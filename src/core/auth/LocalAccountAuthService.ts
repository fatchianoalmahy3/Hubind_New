import { UserRole } from '../types/schema';
import { GoogleSheetClient } from '../GoogleSheetClient';
import {
  safeFetchJson,
  isBackendProxyUnavailableError,
  validateGasDeployUrl,
} from '../utils/safeFetchJson';

export const ADMIN_SESSION_STORAGE_KEY = 'hubin_admin_session_v1';
export const COOKIE_SESSION_MARKER = '__cookie_session__';
export const MASTER_AKUN_SHEET_NAME = 'Master_Akun';
export const MASTER_AKUN_HEADERS = [
  'ID',
  'Username',
  'Password_Hash',
  'Role',
  'Nama_Lengkap',
  'Jabatan',
  'Status',
  'Updated_At',
];

export type ManagedAdminRole = Extract<
  UserRole,
  'SuperAdmin' | 'Hubin' | 'Kepsek' | 'Waka' | 'Pokja' | 'Kakomli'
>;

export interface AdminAccountRecord {
  id: string;
  username: string;
  passwordHash: string;
  role: ManagedAdminRole;
  namaLengkap: string;
  jabatan: string;
  status: 'Aktif' | 'Nonaktif';
  updatedAt: string;
  isDefaultSeed?: boolean;
}

export interface AdminSessionUser {
  id: string;
  username: string;
  role: UserRole;
  name: string;
  title: string;
  email: string;
  identifier: string;
  canManageSpreadsheet: boolean;
}

export interface StoredAdminSession {
  user: AdminSessionUser;
  authMode: 'cookie' | 'gas';
  token?: string;
  expiresAt: number;
}

export const ROLE_TITLE_MAP: Record<ManagedAdminRole, string> = {
  SuperAdmin: 'Super Administrator Sistem & Server',
  Hubin: 'Koordinator Pokja Hubin & Kerjasama DUDI',
  Kepsek: 'Kepala Sekolah SMK PGRI 2 Ponorogo',
  Waka: 'Wakil Kepala Sekolah Bidang Hubin',
  Pokja: 'Tim Pokja Hubin & Pendamping PKL',
  Kakomli: 'Ketua Konsentrasi Keahlian (Kakomli)',
};

async function sha256HexBrowser(input: string): Promise<string> {
  const encoded = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function hashPassword(plainPassword: string, customSalt?: string): Promise<string> {
  const salt =
    customSalt ||
    Array.from(crypto.getRandomValues(new Uint8Array(12)))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  const hex = await sha256HexBrowser(`${salt}:${plainPassword}`);
  return `sha256$${salt}$${hex}`;
}

export function buildAdminAuthHeaders(
  token: string | null | undefined,
  extraHeaders: Record<string, string> = {}
): Record<string, string> {
  const headers: Record<string, string> = { ...extraHeaders };
  if (token && token !== COOKIE_SESSION_MARKER && !token.startsWith('local_gas_')) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

function normalizeAccountRow(raw: Record<string, any>, idx: number): AdminAccountRecord | null {
  const username = String(raw.Username || raw.username || '').trim().toLowerCase();
  if (!username) return null;

  const rawRole = String(raw.Role || raw.role || 'Pokja').trim();
  const validRoles = ['SuperAdmin', 'Hubin', 'Kepsek', 'Waka', 'Pokja', 'Kakomli'] as const;
  const role = (validRoles.includes(rawRole as any) ? rawRole : 'Pokja') as AdminAccountRecord['role'];

  const rawStatus = String(raw.Status || raw.status || 'Aktif').trim().toLowerCase();
  const status: 'Aktif' | 'Nonaktif' = rawStatus === 'nonaktif' ? 'Nonaktif' : 'Aktif';

  return {
    id: String(raw.ID || raw.id || `AKN-${idx + 1}`).trim(),
    username,
    passwordHash: String(raw.Password_Hash || raw.passwordHash || raw.password_hash || '').trim(),
    role,
    namaLengkap: String(raw.Nama_Lengkap || raw.namaLengkap || raw.nama || username).trim(),
    jabatan: String(raw.Jabatan || raw.jabatan || ROLE_TITLE_MAP[role]).trim(),
    status,
    updatedAt: String(raw.Updated_At || raw.updatedAt || '').trim(),
  };
}

export function getStoredAdminSession(): StoredAdminSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw =
      window.sessionStorage.getItem(ADMIN_SESSION_STORAGE_KEY) ||
      window.localStorage.getItem(ADMIN_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredAdminSession>;
    if (!parsed?.user?.username || !parsed?.expiresAt || Date.now() > parsed.expiresAt) {
      window.sessionStorage.removeItem(ADMIN_SESSION_STORAGE_KEY);
      window.localStorage.removeItem(ADMIN_SESSION_STORAGE_KEY);
      return null;
    }
    return {
      user: parsed.user,
      authMode: parsed.authMode === 'gas' ? 'gas' : 'cookie',
      token: typeof parsed.token === 'string' && parsed.token ? parsed.token : undefined,
      expiresAt: parsed.expiresAt,
    };
  } catch {
    return null;
  }
}

export function saveAdminSession(session: StoredAdminSession): void {
  if (typeof window === 'undefined') return;
  try {
    const safeSession: StoredAdminSession = {
      user: session.user,
      authMode: session.authMode,
      ...(session.token ? { token: session.token } : {}),
      expiresAt: session.expiresAt,
    };
    const serialized = JSON.stringify(safeSession);
    window.sessionStorage.setItem(ADMIN_SESSION_STORAGE_KEY, serialized);
    window.localStorage.setItem(ADMIN_SESSION_STORAGE_KEY, serialized);
  } catch {
    // ignore storage errors
  }
}

export function clearAdminSession(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(ADMIN_SESSION_STORAGE_KEY);
    window.localStorage.removeItem(ADMIN_SESSION_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function getAdminSessionToken(): string | null {
  const session = getStoredAdminSession();
  if (!session) return null;
  if (session.token && !session.token.startsWith('local_gas_')) {
    return session.token;
  }
  return session.authMode === 'cookie' ? COOKIE_SESSION_MARKER : null;
}

async function fetchMasterAkunDirectViaGas(): Promise<{
  accounts: AdminAccountRecord[];
  sheetExists: boolean;
}> {
  const client = GoogleSheetClient.getInstance();
  let cfg = client.getConfig();
  if (!cfg.isFirestoreHydrated) {
    await client.initFromFirestore();
    cfg = client.getConfig();
  }

  if (!cfg.spreadsheetId || !cfg.gasDeployUrl) {
    return { accounts: [], sheetExists: false };
  }

  const validation = validateGasDeployUrl(cfg.gasDeployUrl);
  if (!validation.valid) {
    return { accounts: [], sheetExists: false };
  }

  const gasUrl = validation.normalizedUrl;
  const sep = gasUrl.includes('?') ? '&' : '?';
  const targetUrl = `${gasUrl}${sep}sheet=${encodeURIComponent(
    MASTER_AKUN_SHEET_NAME
  )}&year=${encodeURIComponent(cfg.activeYear)}&spreadsheetId=${encodeURIComponent(
    cfg.spreadsheetId
  )}`;

  const { ok, data: json } = await safeFetchJson(targetUrl, {
    method: 'GET',
    redirect: 'follow',
  });

  if (!ok || json?.error) {
    const errMsg = String(json?.error || '');
    if (errMsg.toLowerCase().includes('tidak ditemukan') || errMsg.toLowerCase().includes('not found')) {
      return { accounts: [], sheetExists: false };
    }
    throw new Error(errMsg || 'Gagal membaca data akun dari Cloud Server.');
  }

  const rawRows: any[] = Array.isArray(json?.data) ? json.data : [];
  const normalized = rawRows
    .map((r, i) => normalizeAccountRow(r, i))
    .filter((a): a is AdminAccountRecord => a !== null);

  return {
    accounts: normalized,
    sheetExists: !json?.missingSheet,
  };
}

export const LocalAccountAuthService = {
  async loginWithUsernamePassword(
    usernameInput: string,
    passwordInput: string
  ): Promise<StoredAdminSession> {
    const cleanUsername = usernameInput.trim().toLowerCase();
    const cleanPassword = passwordInput;

    if (!cleanUsername || !cleanPassword) {
      throw new Error('Username dan Password wajib diisi.');
    }

    // 1. Primary authentication via backend proxy (scrypt/sha256 verify + HttpOnly cookie session)
    try {
      const { ok, status, data } = await safeFetchJson('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: cleanUsername,
          password: cleanPassword,
        }),
      });

      if (ok && data?.success && data?.user) {
        const session: StoredAdminSession = {
          user: data.user,
          authMode: 'cookie',
          token: typeof data.sessionToken === 'string' ? data.sessionToken : undefined,
          expiresAt: Date.now() + 24 * 60 * 60 * 1000,
        };
        saveAdminSession(session);
        return session;
      }

      if (status === 400 || status === 401 || status === 403 || status === 429) {
        throw new Error(data?.message || 'Username atau Password salah.');
      }
    } catch (err: any) {
      if (!isBackendProxyUnavailableError(err)) {
        throw err;
      }
    }

    // 2. Static SPA fallback: verify credentials inside GAS Web App without downloading Master_Akun hashes
    const client = GoogleSheetClient.getInstance();
    let cfg = client.getConfig();
    if (!cfg.isFirestoreHydrated) {
      await client.initFromFirestore();
      cfg = client.getConfig();
    }
    const validation = validateGasDeployUrl(cfg.gasDeployUrl);
    if (!validation.valid || !cfg.spreadsheetId) {
      throw new Error('Layanan autentikasi server tidak tersedia atau belum dikonfigurasi.');
    }

    const { ok, data: gasJson } = await safeFetchJson(validation.normalizedUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      redirect: 'follow',
      timeoutMs: 18_000,
      body: JSON.stringify({
        action: 'VERIFY_ADMIN_LOGIN',
        spreadsheetId: cfg.spreadsheetId,
        year: cfg.activeYear,
        username: cleanUsername,
        password: cleanPassword,
      }),
    });

    if (!ok || !gasJson?.success || !gasJson?.user) {
      throw new Error(gasJson?.error || 'Username atau Password tidak sesuai.');
    }

    const session: StoredAdminSession = {
      user: gasJson.user,
      authMode: 'gas',
      expiresAt: Date.now() + 24 * 60 * 60 * 1000,
    };
    saveAdminSession(session);
    return session;
  },

  async verifyBackendSession(): Promise<{ valid: boolean; user: AdminSessionUser | null }> {
    const stored = getStoredAdminSession();
    if (!stored) {
      return { valid: false, user: null };
    }
    if (stored.authMode !== 'cookie') {
      return { valid: true, user: stored.user };
    }

    try {
      const token = getAdminSessionToken();
      const { ok, status, data } = await safeFetchJson('/api/admin/session', {
        method: 'GET',
        headers: buildAdminAuthHeaders(token, { Accept: 'application/json' }),
        timeoutMs: 10_000,
      });
      if (ok && data?.success && data?.user) {
        saveAdminSession({
          user: data.user,
          authMode: 'cookie',
          token:
            typeof data.sessionToken === 'string' && data.sessionToken
              ? data.sessionToken
              : stored.token,
          expiresAt: stored.expiresAt,
        });
        return { valid: true, user: data.user };
      }
      if (status === 401 || status === 403) {
        clearAdminSession();
        return { valid: false, user: null };
      }
    } catch (err: any) {
      if (!isBackendProxyUnavailableError(err)) {
        return { valid: true, user: stored.user };
      }
    }
    return { valid: true, user: stored.user };
  },

  async logoutBackendSession(): Promise<void> {
    clearAdminSession();
    try {
      await safeFetchJson('/api/admin/logout', {
        method: 'POST',
        timeoutMs: 4_000,
      });
    } catch {
      // ignore if proxy unavailable
    }
  },

  async fetchAccounts(): Promise<{ accounts: AdminAccountRecord[]; syncedToSheet: boolean }> {
    const token = getAdminSessionToken();
    if (token) {
      try {
        const { ok, data } = await safeFetchJson('/api/admin/accounts', {
          method: 'GET',
          headers: buildAdminAuthHeaders(token, { Accept: 'application/json' }),
        });
        if (ok && data?.success && Array.isArray(data.accounts)) {
          return {
            accounts: data.accounts,
            syncedToSheet: Boolean(data.syncedToSheet),
          };
        }
      } catch (err: any) {
        if (!isBackendProxyUnavailableError(err)) {
          throw err;
        }
      }
    }

    try {
      const direct = await fetchMasterAkunDirectViaGas();
      return {
        accounts: direct.accounts.map((a) => ({ ...a, passwordHash: '' })),
        syncedToSheet: direct.sheetExists && direct.accounts.length > 0,
      };
    } catch {
      return { accounts: [], syncedToSheet: false };
    }
  },

  async saveAccount(params: {
    id?: string;
    username: string;
    newPassword?: string;
    role: AdminAccountRecord['role'];
    namaLengkap: string;
    jabatan?: string;
    status: 'Aktif' | 'Nonaktif';
  }): Promise<{ accounts: AdminAccountRecord[]; updatedAccount?: AdminAccountRecord; syncedToSheet: boolean }> {
    const cleanUsername = params.username.trim().toLowerCase();
    if (!cleanUsername || !/^[a-z0-9._-]{3,32}$/.test(cleanUsername)) {
      throw new Error(
        'Username harus 3–32 karakter (hanya huruf kecil, angka, titik, garis bawah, atau tanda hubung).'
      );
    }

    if (params.newPassword && params.newPassword.trim().length > 0 && params.newPassword.trim().length < 6) {
      throw new Error('Password baru minimal 6 karakter.');
    }

    const token = getAdminSessionToken();
    if (token) {
      try {
        const { ok, status, data } = await safeFetchJson('/api/admin/accounts', {
          method: 'POST',
          headers: buildAdminAuthHeaders(token, { 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            op: 'UPSERT',
            id: params.id,
            username: cleanUsername,
            newPassword: params.newPassword?.trim() || '',
            role: params.role,
            namaLengkap: params.namaLengkap.trim() || cleanUsername,
            jabatan: (params.jabatan || '').trim() || ROLE_TITLE_MAP[params.role],
            status: params.status,
          }),
        });

        if (ok && data?.success && Array.isArray(data.accounts)) {
          const updatedAccount = data.accounts.find(
            (a: AdminAccountRecord) =>
              (params.id && a.id === params.id) || a.username === cleanUsername
          );
          if (updatedAccount) {
            this.refreshStoredSessionIfSelf(updatedAccount);
          }
          return {
            accounts: data.accounts,
            updatedAccount,
            syncedToSheet: Boolean(data.syncedToSheet),
          };
        }

        if (status >= 400 && status < 500 && status !== 404 && data?.message) {
          throw new Error(data.message);
        }
        if (data?.message && status < 500 && !String(data.message).includes('Failed to fetch')) {
          throw new Error(data.message);
        }
      } catch (err: any) {
        if (!isBackendProxyUnavailableError(err)) {
          throw err;
        }
      }
    }

    // Static SPA fallback via GAS direct sync
    const direct = await fetchMasterAkunDirectViaGas();
    const workingList: AdminAccountRecord[] = direct.accounts.map((a) => ({ ...a }));
    const existingIdx = workingList.findIndex(
      (a) => (params.id && a.id === params.id) || a.username === cleanUsername
    );

    const duplicate = workingList.find(
      (a, idx) => a.username === cleanUsername && idx !== existingIdx
    );
    if (duplicate) {
      throw new Error(`Username "${cleanUsername}" sudah digunakan oleh akun lain.`);
    }

    let passwordHash = '';
    if (params.newPassword && params.newPassword.trim().length > 0) {
      passwordHash = await hashPassword(params.newPassword.trim());
    } else if (existingIdx !== -1) {
      passwordHash = workingList[existingIdx].passwordHash || '';
    } else {
      throw new Error('Password wajib diisi untuk akun baru.');
    }

    const nowIso = new Date().toISOString();
    const record: AdminAccountRecord = {
      id:
        params.id ||
        (existingIdx !== -1
          ? workingList[existingIdx].id
          : `AKN-${Date.now().toString(36).toUpperCase()}`),
      username: cleanUsername,
      passwordHash,
      role: params.role,
      namaLengkap: params.namaLengkap.trim() || cleanUsername,
      jabatan: (params.jabatan || '').trim() || ROLE_TITLE_MAP[params.role],
      status: params.status,
      updatedAt: nowIso,
      isDefaultSeed: false,
    };

    if (existingIdx !== -1) {
      workingList[existingIdx] = record;
    } else {
      workingList.push(record);
    }

    await this.syncAccountsDirectToGas(workingList);
    this.refreshStoredSessionIfSelf(record);

    return {
      accounts: workingList.map((a) => ({ ...a, passwordHash: '' })),
      updatedAccount: { ...record, passwordHash: '' },
      syncedToSheet: true,
    };
  },

  async deleteAccount(accountId: string): Promise<AdminAccountRecord[]> {
    const token = getAdminSessionToken();
    if (token) {
      try {
        const { ok, status, data } = await safeFetchJson('/api/admin/accounts', {
          method: 'POST',
          headers: buildAdminAuthHeaders(token, { 'Content-Type': 'application/json' }),
          body: JSON.stringify({ op: 'DELETE', id: accountId }),
        });

        if (ok && data?.success && Array.isArray(data.accounts)) {
          return data.accounts;
        }
        if (status >= 400 && status < 500 && status !== 404 && data?.message) {
          throw new Error(data.message);
        }
        if (data?.message && status < 500 && !String(data.message).includes('Failed to fetch')) {
          throw new Error(data.message);
        }
      } catch (err: any) {
        if (!isBackendProxyUnavailableError(err)) {
          throw err;
        }
      }
    }

    const direct = await fetchMasterAkunDirectViaGas();
    const currentList = direct.accounts;
    const target = currentList.find((a) => a.id === accountId);
    if (!target) return currentList.map((a) => ({ ...a, passwordHash: '' }));

    const remainingSuperAdmin = currentList.filter(
      (a) => a.id !== accountId && a.role === 'SuperAdmin' && a.status === 'Aktif'
    );
    if (target.role === 'SuperAdmin' && remainingSuperAdmin.length === 0) {
      throw new Error('Minimal harus ada 1 akun SuperAdmin aktif agar sistem tetap bisa dikelola.');
    }

    const updated = currentList.filter((a) => a.id !== accountId);
    await this.syncAccountsDirectToGas(updated);
    return updated.map((a) => ({ ...a, passwordHash: '' }));
  },

  async bootstrapDefaultAccountsToSheet(): Promise<AdminAccountRecord[]> {
    const token = getAdminSessionToken();
    if (!token) {
      throw new Error('Inisialisasi akun hanya dapat dijalankan saat terhubung ke Backend Server.');
    }

    const { ok, status, data } = await safeFetchJson('/api/admin/accounts', {
      method: 'POST',
      headers: buildAdminAuthHeaders(token, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ op: 'BOOTSTRAP' }),
    });

    if (ok && data?.success && Array.isArray(data.accounts)) {
      return data.accounts;
    }
    throw new Error(data?.message || `Gagal menginisialisasi akun ke server (HTTP ${status}).`);
  },

  refreshStoredSessionIfSelf(
    record: Pick<AdminAccountRecord, 'id' | 'username' | 'role' | 'namaLengkap' | 'jabatan'>
  ): void {
    const currentSession = getStoredAdminSession();
    if (currentSession && currentSession.user.id === record.id) {
      saveAdminSession({
        ...currentSession,
        user: {
          ...currentSession.user,
          username: record.username,
          identifier: record.username,
          name: record.namaLengkap,
          title: record.jabatan || ROLE_TITLE_MAP[record.role],
          role: record.role,
          canManageSpreadsheet: record.role === 'SuperAdmin',
        },
      });
    }
  },

  async syncAccountsDirectToGas(accounts: AdminAccountRecord[]): Promise<void> {
    const rowsPayload = accounts.map((a) => ({
      id: a.id,
      ID: a.id,
      Username: a.username,
      Password_Hash: a.passwordHash,
      Role: a.role,
      Nama_Lengkap: a.namaLengkap,
      Jabatan: a.jabatan,
      Status: a.status,
      Updated_At: a.updatedAt || new Date().toISOString(),
    }));

    const client = GoogleSheetClient.getInstance();
    const res = await client.syncSheetFull(MASTER_AKUN_SHEET_NAME, rowsPayload);
    if (!res.success) {
      throw new Error(res.message || 'Gagal menyimpan data akun ke Cloud Server.');
    }
  },
};
