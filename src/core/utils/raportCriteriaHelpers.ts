import {
  DEFAULT_RAPORT_CRITERIA,
  type RaportCriteriaConfig,
  type RaportCriteriaTemplateSet,
  type RaportScoreBand,
  type RaportTpCriterion,
} from '../types/schema';
import { generateJurusanCode, resolveJurusanDisplayName } from './autoIdHelpers';
import { stripNisSymbols } from './nisHelpers';

export type RaportTpKey = 'tp1' | 'tp2' | 'tp3' | 'tp4';

export interface RaportTpDescriptorMeta {
  key: RaportTpKey;
  scoreField: 'nilaiSoftskill' | 'nilaiK3lh' | 'nilaiKompetensiTeknis' | 'nilaiAlurBisnis';
  shortLabel: string;
  officialLabel: string;
}

export const RAPORT_TP_DEFINITIONS: RaportTpDescriptorMeta[] = [
  {
    key: 'tp1',
    scoreField: 'nilaiSoftskill',
    shortLabel: 'Soft Skills',
    officialLabel: 'Menerapkan soft skills yang dibutuhkan dalam dunia kerja (tempat PKL)',
  },
  {
    key: 'tp2',
    scoreField: 'nilaiK3lh',
    shortLabel: 'Norma, POS & K3LH',
    officialLabel: 'Menerapkan norma, POS dan K3LH yang ada pada dunia kerja (tempat PKL)',
  },
  {
    key: 'tp3',
    scoreField: 'nilaiKompetensiTeknis',
    shortLabel: 'Kompetensi Teknis (Hard Skills)',
    officialLabel:
      'Menerapkan kompetensi teknis yang sudah dipelajari di sekolah dan atau baru dipelajari pada dunia kerja (tempat PKL)',
  },
  {
    key: 'tp4',
    scoreField: 'nilaiAlurBisnis',
    shortLabel: 'Alur Bisnis Dunia Kerja',
    officialLabel: 'Memahami alur bisnis dunia kerja tempat PKL',
  },
];

export function getRaportScoreBand(score: number): RaportScoreBand {
  const num = Number(score || 0);
  if (num >= 91) return 'sb';
  if (num >= 81) return 'bsh';
  if (num >= 71) return 'mb';
  return 'bb';
}

export function getRaportBandLabel(band: RaportScoreBand): string {
  switch (band) {
    case 'sb':
      return '91–100 (Sangat Baik)';
    case 'bsh':
      return '81–90 (Baik)';
    case 'mb':
      return '71–80 (Cukup)';
    case 'bb':
      return '0–70 (Perlu Bimbingan)';
  }
}

export function normalizeRaportCriteria(raw: unknown): RaportCriteriaConfig {
  const sanitizeTp = (input: any, fallback: RaportTpCriterion): RaportTpCriterion => {
    const obj = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
    const clampStr = (v: unknown, def: string, maxLen: number) => {
      const s = String(v ?? '').trim();
      return (s || def).slice(0, maxLen);
    };
    return {
      title: clampStr(obj.title, fallback.title, 220),
      sb: clampStr(obj.sb, fallback.sb, 500),
      bsh: clampStr(obj.bsh, fallback.bsh, 500),
      mb: clampStr(obj.mb, fallback.mb, 500),
      bb: clampStr(obj.bb, fallback.bb, 500),
    };
  };

  if (!raw || typeof raw !== 'object') {
    return {
      ...DEFAULT_RAPORT_CRITERIA,
      tp1: { ...DEFAULT_RAPORT_CRITERIA.tp1 },
      tp2: { ...DEFAULT_RAPORT_CRITERIA.tp2 },
      tp3: { ...DEFAULT_RAPORT_CRITERIA.tp3 },
      tp4: { ...DEFAULT_RAPORT_CRITERIA.tp4 },
      perJurusan: {},
    };
  }

  const obj = raw as Record<string, unknown>;
  const perJurusan: Record<string, Partial<RaportCriteriaTemplateSet>> = {};
  if (obj.perJurusan && typeof obj.perJurusan === 'object' && !Array.isArray(obj.perJurusan)) {
    const entries = Object.entries(obj.perJurusan as Record<string, unknown>).slice(0, 30);
    for (const [rawCode, rawVal] of entries) {
      const cleanCode = String(rawCode || '')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9_-]/g, '')
        .slice(0, 20);
      if (!cleanCode || !rawVal || typeof rawVal !== 'object') continue;
      const valObj = rawVal as Record<string, unknown>;
      const patch: Partial<RaportCriteriaTemplateSet> = {};
      if (valObj.tp1 && typeof valObj.tp1 === 'object') {
        patch.tp1 = sanitizeTp(valObj.tp1, DEFAULT_RAPORT_CRITERIA.tp1);
      }
      if (valObj.tp2 && typeof valObj.tp2 === 'object') {
        patch.tp2 = sanitizeTp(valObj.tp2, DEFAULT_RAPORT_CRITERIA.tp2);
      }
      if (valObj.tp3 && typeof valObj.tp3 === 'object') {
        patch.tp3 = sanitizeTp(valObj.tp3, DEFAULT_RAPORT_CRITERIA.tp3);
      }
      if (valObj.tp4 && typeof valObj.tp4 === 'object') {
        patch.tp4 = sanitizeTp(valObj.tp4, DEFAULT_RAPORT_CRITERIA.tp4);
      }
      if (typeof valObj.catatanTemplate === 'string' && valObj.catatanTemplate.trim()) {
        patch.catatanTemplate = valObj.catatanTemplate.trim().slice(0, 600);
      }
      if (Object.keys(patch).length > 0) {
        perJurusan[cleanCode] = patch;
      }
    }
  }

  const catatanRaw = String(obj.catatanTemplate ?? '').trim();
  return {
    tp1: sanitizeTp(obj.tp1, DEFAULT_RAPORT_CRITERIA.tp1),
    tp2: sanitizeTp(obj.tp2, DEFAULT_RAPORT_CRITERIA.tp2),
    tp3: sanitizeTp(obj.tp3, DEFAULT_RAPORT_CRITERIA.tp3),
    tp4: sanitizeTp(obj.tp4, DEFAULT_RAPORT_CRITERIA.tp4),
    catatanTemplate: (catatanRaw || DEFAULT_RAPORT_CRITERIA.catatanTemplate || '').slice(0, 600),
    perJurusan,
  };
}

function interpolateJurusanTokens(
  template: string,
  params: { jurusan?: string; dudi?: string; nama?: string; predikat?: string; avg?: number }
): string {
  const jurDisplay = params.jurusan ? resolveJurusanDisplayName(params.jurusan) || params.jurusan : 'Program Keahlian Terkait';
  return String(template || '')
    .replace(/\{jurusan\}/gi, jurDisplay)
    .replace(/\{dudi\}/gi, params.dudi || 'Tempat PKL')
    .replace(/\{nama\}/gi, params.nama || 'Peserta Didik')
    .replace(/\{predikat\}/gi, params.predikat || '-')
    .replace(/\{rata_rata\}/gi, params.avg !== undefined ? String(params.avg) : '-');
}

export function resolveRaportTpDescription(
  criteria: RaportCriteriaConfig | undefined,
  tpKey: RaportTpKey,
  score: number,
  jurusan?: string,
  dudi?: string
): string {
  const normalized = normalizeRaportCriteria(criteria);
  const jurCode = jurusan ? generateJurusanCode(jurusan).toUpperCase() : '';
  const overrideSet = jurCode && normalized.perJurusan ? normalized.perJurusan[jurCode] : undefined;
  const criterion = overrideSet?.[tpKey] || normalized[tpKey];
  const band = getRaportScoreBand(score);
  const rawTemplate = criterion[band] || DEFAULT_RAPORT_CRITERIA[tpKey][band];
  return interpolateJurusanTokens(rawTemplate, { jurusan, dudi });
}

export function resolveRaportCatatan(
  criteria: RaportCriteriaConfig | undefined,
  params: {
    namaSiswa?: string;
    dudiNama?: string;
    jurusan?: string;
    avg?: number;
    predikat?: string;
  }
): string {
  const normalized = normalizeRaportCriteria(criteria);
  const jurCode = params.jurusan ? generateJurusanCode(params.jurusan).toUpperCase() : '';
  const overrideCatatan =
    jurCode && normalized.perJurusan ? normalized.perJurusan[jurCode]?.catatanTemplate : undefined;
  const template =
    overrideCatatan ||
    normalized.catatanTemplate ||
    DEFAULT_RAPORT_CRITERIA.catatanTemplate ||
    '';
  return interpolateJurusanTokens(template, {
    jurusan: params.jurusan,
    dudi: params.dudiNama,
    nama: params.namaSiswa,
    predikat: params.predikat,
    avg: params.avg,
  });
}

export interface MonitoringAttendanceSummary {
  sakit: number;
  izin: number;
  alphaRaw: number;
  alphaConverted: number;
  recordCount: number;
}

/**
 * Akumulasi rekap kehadiran PKL siswa langsung dari tabel Monitoring_5_Tahap.
 * Ketentuan resmi sekolah: total Alpha dikonversi (alpha / 2) dan jika koma dibulatkan ke atas (Math.ceil).
 */
export function accumulateMonitoringAttendance(
  nis: unknown,
  idPenempatan: unknown,
  monitoringRows: Array<Record<string, any>>
): MonitoringAttendanceSummary {
  const targetNisDigits = stripNisSymbols(nis);
  const targetPlacement = String(idPenempatan ?? '').trim().toLowerCase();

  let sakit = 0;
  let izin = 0;
  let alphaRaw = 0;
  let recordCount = 0;

  if (!Array.isArray(monitoringRows) || (!targetNisDigits && !targetPlacement)) {
    return { sakit: 0, izin: 0, alphaRaw: 0, alphaConverted: 0, recordCount: 0 };
  }

  for (const row of monitoringRows) {
    if (!row || typeof row !== 'object') continue;
    const rowNisDigits = stripNisSymbols(row.nis ?? row.NIS);
    const rowPlacement = String(row.idPenempatan ?? row.ID_Penempatan ?? '').trim().toLowerCase();

    const matchesNis = Boolean(targetNisDigits && rowNisDigits && rowNisDigits === targetNisDigits);
    const matchesPlacement = Boolean(targetPlacement && rowPlacement && rowPlacement === targetPlacement);
    if (!matchesNis && !matchesPlacement) continue;

    const s = Math.max(0, Number(row.sakit ?? row.Sakit ?? 0) || 0);
    const i = Math.max(0, Number(row.izin ?? row.Izin ?? 0) || 0);
    const a = Math.max(0, Number(row.alpha ?? row.Alpha ?? 0) || 0);

    sakit += s;
    izin += i;
    alphaRaw += a;
    recordCount += 1;
  }

  return {
    sakit,
    izin,
    alphaRaw,
    alphaConverted: alphaRaw > 0 ? Math.ceil(alphaRaw / 2) : 0,
    recordCount,
  };
}

export function buildDigitalRaportVerifyUrl(params: {
  nis?: unknown;
  idPenempatan?: unknown;
  ref?: unknown;
  signer?: unknown;
}): string {
  const cleanNis = stripNisSymbols(params.nis) || String(params.nis ?? '').trim();
  const cleanId = String(params.idPenempatan ?? '').trim();
  const cleanRef = String(params.ref ?? '').trim();
  const cleanSigner = String(params.signer ?? '').trim();
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://hubind.smkpgri2ponorogo.sch.id';
  const qs = new URLSearchParams();
  qs.set('verify', 'raport');
  if (cleanNis) qs.set('nis', cleanNis);
  if (cleanId) qs.set('id', cleanId);
  if (cleanRef) qs.set('ref', cleanRef);
  if (cleanSigner) qs.set('signer', cleanSigner);
  return `${origin}/?${qs.toString()}`;
}

export function buildOfficialQrSignaturePayload(params: {
  nis?: unknown;
  idPenempatan?: unknown;
  docTitle: string;
  nomorSurat?: unknown;
  signerName?: unknown;
  signerTitle?: unknown;
  dudiName?: unknown;
}): string {
  const cleanNis = stripNisSymbols(params.nis) || String(params.nis ?? '').trim();
  const cleanId = String(params.idPenempatan ?? '').trim();
  const cleanNo = String(params.nomorSurat ?? '').trim();
  const cleanSigner = String(params.signerName ?? '').trim();
  if (cleanNis || cleanId) {
    return buildDigitalRaportVerifyUrl({
      nis: cleanNis,
      idPenempatan: cleanId,
      ref: cleanNo || undefined,
      signer: cleanSigner || params.signerTitle || undefined,
    });
  }
  const parts = [
    'SAH DIGITAL',
    'SMK PGRI 2 PONOROGO',
    params.docTitle,
    cleanNo && cleanNo !== '-' ? `NO:${cleanNo}` : '',
    params.dudiName && String(params.dudiName).trim() !== '-' ? String(params.dudiName).trim() : '',
    params.signerTitle ? String(params.signerTitle).trim() : '',
    cleanSigner && !/^\.+$/.test(cleanSigner) ? cleanSigner : '',
  ].filter(Boolean);
  return parts.join(' | ');
}

