import { EMPTY_KONDISI_BENGKEL } from '../../../core/utils/monitoringHelpers';
import type { StudentStageDraft, WithdrawalSharedDraft, WorkshopStageDraft } from '../types';

export const PETUGAS_CACHE_KEY = 'hubin_petugas_cache';
export const PETUGAS_DUDI_CACHE_KEY = 'hubin_petugas_dudi_cache';
export const NOTICE_ACK_KEY = 'hubin_petugas_notice_ack';
export const PORTAL_PROGRESS_TAB_KEY = 'hubin_petugas_progress_tab';
export const DRAFT_SESSION_PREFIX = 'hubin_portal_drafts_v2_';
export const LEGACY_LOCAL_KEYS = [
  'hubin_monitoring_drafts_v1',
  'hubin_monitoring_workshop_drafts_v1',
  'hubin_monitoring_delivery_drafts_v1',
];
export const PORTAL_SESSION_TTL_MS = 24 * 60 * 60 * 1000;

export interface StoredPetugasDudiCache {
  petugasId: string;
  petugasNama: string;
  dudi: any;
  selectedStudentIndex: number;
  activeStageNum?: number;
  timestamp: number;
}

export interface StoredDudiDraftCache {
  timestamp: number;
  draftsByKey?: Record<string, StudentStageDraft>;
  workshopDraftsByStage?: Record<number, WorkshopStageDraft>;
  withdrawalDraft?: WithdrawalSharedDraft;
  batchSelectedKeysByStage?: Record<number, string[]>;
  deliveryTtdByKey?: Record<string, string>;
  deliveryCatatan?: string;
  deliveryContactConfirmed?: boolean;
  deliverySelectedKeys?: string[];
}

export function buildDraftSessionKey(petugasId: string, dudi: any): string {
  const safeTeacher = String(petugasId || 'anon').replace(/[^a-zA-Z0-9_-]/g, '_');
  const rawDudi = String(dudi?.id || dudi?.nama || 'dudi').trim().toLowerCase();
  const safeDudi = rawDudi.replace(/[^a-z0-9_-]/g, '_').slice(0, 64);
  return `${DRAFT_SESSION_PREFIX}${safeTeacher}__${safeDudi}`;
}

export function clearAllPortalDraftSessionKeys(): void {
  if (typeof window === 'undefined') return;
  const clearFromStorage = (storage: Storage) => {
    const keysToRemove: string[] = [];
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (k && k.startsWith(DRAFT_SESSION_PREFIX)) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => storage.removeItem(k));
  };
  try {
    clearFromStorage(window.sessionStorage);
    clearFromStorage(window.localStorage);
  } catch {
    // ignore storage errors
  }
}

export function hasUnsavedStudentDraftContent(d?: Partial<StudentStageDraft> | null): boolean {
  if (!d) return false;
  return Boolean(
    (Number(d.sakit) || 0) > 0 ||
      (Number(d.izin) || 0) > 0 ||
      (Number(d.alpha) || 0) > 0 ||
      d.bukuLaporan ||
      d.aktivitasDp ||
      d.aktivitasMt ||
      d.aktivitasKrt ||
      d.jurnalStatus ||
      d.sertifikatStatus ||
      d.ttdSiswa ||
      d.nilaiPklMuncul !== null ||
      (d.catatanPerkembangan && d.catatanPerkembangan.trim().length > 0)
  );
}

export function purgeLegacyMonitoringLocalStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    LEGACY_LOCAL_KEYS.forEach((k) => window.localStorage.removeItem(k));
  } catch {
    // ignore storage access errors
  }
}

export function readPortalSessionJson<T>(key: string): T | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(key) || window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed === 'object' &&
      typeof parsed.timestamp === 'number' &&
      Date.now() - parsed.timestamp > PORTAL_SESSION_TTL_MS
    ) {
      window.sessionStorage.removeItem(key);
      window.localStorage.removeItem(key);
      return null;
    }
    try {
      if (!window.sessionStorage.getItem(key)) {
        window.sessionStorage.setItem(key, raw);
      }
    } catch {
      // ignore sessionStorage sync error
    }
    return parsed as T;
  } catch {
    return null;
  }
}

export function writePortalSessionJson(key: string, value: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    const serialized = JSON.stringify(value);
    window.sessionStorage.setItem(key, serialized);
    window.localStorage.setItem(key, serialized);
  } catch {
    // ignore storage quota errors
  }
}

export function removePortalSessionKey(key: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(key);
    window.localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

export function normalizeWorkshopDraft(raw?: Partial<WorkshopStageDraft> | null): WorkshopStageDraft {
  const rawComp = Array.isArray(raw?.kompetensiList) ? raw!.kompetensiList : [];
  const paddedComp =
    rawComp.length >= 2 ? [...rawComp] : [...rawComp, ...Array(2 - rawComp.length).fill('')];
  return {
    kompetensiList: paddedComp,
    kondisiBengkel: raw?.kondisiBengkel
      ? { ...EMPTY_KONDISI_BENGKEL, ...raw.kondisiBengkel }
      : { ...EMPTY_KONDISI_BENGKEL },
  };
}

export function hasFilledWorkshopData(w?: WorkshopStageDraft | null): boolean {
  if (!w) return false;
  const hasComp = w.kompetensiList.some((k) => k.trim().length > 0);
  const kb = w.kondisiBengkel;
  const hasBengkel = Boolean(
    kb.volumePekerjaan || kb.relevansiPekerjaan || kb.kenyamanan || kb.kelayakan
  );
  return hasComp || hasBengkel;
}

export function hasFilledWithdrawalData(w?: Partial<WithdrawalSharedDraft> | null): boolean {
  if (!w) return false;
  return Boolean(w.serahTerimaConfirmed || w.rekomendasiKemitraan);
}
