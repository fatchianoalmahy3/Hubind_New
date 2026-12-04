import type { MetodeTtdDudi, RaportCriteriaConfig } from '../types/schema';
import { resolveJurusanDisplayName } from '../utils/autoIdHelpers';
import {
  calculateEqualWeightedAverage,
  getPredikatFromScore,
  parseGradesFromMonitoringRow,
  toSafeScore,
} from '../utils/monitoringHelpers';
import { stripNisSymbols } from '../utils/nisHelpers';
import {
  accumulateMonitoringAttendance,
  normalizeRaportCriteria,
  type MonitoringAttendanceSummary,
} from '../utils/raportCriteriaHelpers';
import { normalizeStr, pickField } from '../utils/rowFieldHelpers';

export interface DigitalRaportVerificationData {
  idPenempatan: string;
  nis: string;
  nisn: string;
  namaSiswa: string;
  kelas: string;
  jurusan: string;
  namaDudi: string;
  alamatDudi: string;
  namaPemimpin: string;
  namaInstruktur: string;
  metodeTtdDudi: MetodeTtdDudi;
  guruPembimbing: string;
  tanggalMulai: string;
  tanggalSelesai: string;
  nilaiSoftskill: number;
  nilaiK3lh: number;
  nilaiKompetensiTeknis: number;
  nilaiAlurBisnis: number;
  rataRata: number;
  predikat: string;
  attendance: MonitoringAttendanceSummary;
  noSeriBlangko: string;
  tanggalTerbit: string;
  activeYear: string;
  kepalaSekolah: string;
  raportCriteria: RaportCriteriaConfig;
}

export interface CertificateSearchMatch {
  idPenempatan: string;
  nis: string;
  nisn: string;
  namaSiswa: string;
  kelas: string;
  jurusan: string;
  namaDudi: string;
  noSeriBlangko: string;
  noPengajuan: string;
  nomorSurat: string;
  tanggalTerbit: string;
  rataRata: number;
  predikat: string;
  hasCertificate: boolean;
  hasGrades: boolean;
}

export function normalizeMetodeTtdDudiValue(raw: unknown): MetodeTtdDudi {
  const norm = normalizeStr(raw);
  if (
    norm.includes('stempel') ||
    norm.includes('basah') ||
    norm.includes('fisik') ||
    norm.includes('wet')
  ) {
    return 'Stempel Basah';
  }
  return 'QR Code Digital';
}

export function buildDigitalRaportVerificationData(params: {
  nis?: string;
  id?: string;
  plottingRows: any[];
  siswaRows: any[];
  dudiRows: any[];
  monitoringRows: any[];
  jurusanRows?: any[];
  guruRows?: any[];
  pengajuanRows?: any[];
  activeYear: string;
  raportCriteria?: RaportCriteriaConfig;
}): DigitalRaportVerificationData | null {
  const searchNisDigits = stripNisSymbols(params.nis);
  const searchNisRaw = String(params.nis || '').trim();
  const searchId = String(params.id || '').trim();

  if (!searchNisDigits && !searchNisRaw && !searchId) {
    return null;
  }

  const matchedPlt = (params.plottingRows || []).find((row: any) => {
    const rowId = pickField(row, 'ID_Penempatan', 'idPenempatan', 'id');
    if (searchId && rowId && rowId.toLowerCase() === searchId.toLowerCase()) {
      return true;
    }
    const rowNis = pickField(row, 'NIS', 'nis');
    const rowNisDigits = stripNisSymbols(rowNis);
    if (searchNisDigits && rowNisDigits && rowNisDigits === searchNisDigits) {
      return true;
    }
    return Boolean(searchNisRaw && rowNis && rowNis.toLowerCase() === searchNisRaw.toLowerCase());
  });

  const resolvedNis =
    stripNisSymbols(pickField(matchedPlt || {}, 'NIS', 'nis')) ||
    searchNisDigits ||
    searchNisRaw;
  const resolvedIdPenempatan =
    pickField(matchedPlt || {}, 'ID_Penempatan', 'idPenempatan', 'id') || searchId;

  const matchedSiswa = (params.siswaRows || []).find((s: any) => {
    const sNis = pickField(s, 'NIS', 'nis');
    const sDigits = stripNisSymbols(sNis);
    return (
      (resolvedNis && sDigits && sDigits === stripNisSymbols(resolvedNis)) ||
      (searchNisRaw && sNis.toLowerCase() === searchNisRaw.toLowerCase())
    );
  });

  if (!matchedPlt && !matchedSiswa) {
    return null;
  }

  const dudiId = pickField(matchedPlt || {}, 'ID_DUDI', 'idDudi');
  const dudiNameRaw = pickField(matchedPlt || {}, 'Nama_DUDI', 'namaDudi');
  const dudiNameNorm = normalizeStr(dudiNameRaw);

  const matchedDudi = (params.dudiRows || []).find((d: any) => {
    const id = pickField(d, 'ID', 'id');
    const nama = normalizeStr(pickField(d, 'Nama_DUDI', 'namaDudi'));
    return (dudiId && id === dudiId) || (dudiNameNorm && nama === dudiNameNorm);
  });

  const matchedPengajuan = (params.pengajuanRows || []).find((req: any) => {
    const rNisDigits = stripNisSymbols(pickField(req, 'NIS', 'nis'));
    if (resolvedNis && rNisDigits !== stripNisSymbols(resolvedNis)) return false;
    const rStat = normalizeStr(pickField(req, 'Status_Hubin', 'statusHubin'));
    return rStat !== 'batal' && rStat !== 'ditolak';
  });

  const rawJurusanCodeOrName =
    pickField(matchedSiswa || {}, 'ID_Jurusan', 'jurusan', 'Jurusan') ||
    pickField(matchedPlt || {}, 'Jurusan', 'jurusan') ||
    pickField(matchedPengajuan || {}, 'Jurusan', 'jurusan');

  const matchedJurusanRow = (params.jurusanRows || []).find((j: any) => {
    const jId = pickField(j, 'ID', 'id');
    const jKode = normalizeStr(pickField(j, 'Kode_Jurusan', 'kode', 'Kode'));
    const jNama = normalizeStr(pickField(j, 'Nama_Jurusan', 'nama', 'Nama'));
    const targetNorm = normalizeStr(rawJurusanCodeOrName);
    return (
      (rawJurusanCodeOrName && jId === rawJurusanCodeOrName) ||
      (targetNorm && (jKode === targetNorm || jNama === targetNorm))
    );
  });

  const resolvedJurusanDisplay =
    pickField(matchedJurusanRow || {}, 'Nama_Jurusan', 'nama', 'Nama') ||
    resolveJurusanDisplayName(rawJurusanCodeOrName) ||
    rawJurusanCodeOrName ||
    '-';

  let nilaiK3lh =
    toSafeScore(
      matchedPlt?.nilaiK3lh ?? matchedPlt?.Nilai_K3LH ?? matchedPlt?.nilai_k3lh
    ) ?? 0;
  let nilaiSoftskill =
    toSafeScore(
      matchedPlt?.nilaiSoftskill ??
        matchedPlt?.Nilai_Softskills ??
        matchedPlt?.Nilai_Softskill ??
        matchedPlt?.nilai_softskill
    ) ?? 0;
  let nilaiKompetensiTeknis =
    toSafeScore(
      matchedPlt?.nilaiKompetensiTeknis ??
        matchedPlt?.Nilai_Hardskills ??
        matchedPlt?.Nilai_Kompetensi_Teknis ??
        matchedPlt?.nilai_kompetensi_teknis
    ) ?? 0;
  let nilaiAlurBisnis =
    toSafeScore(
      matchedPlt?.nilaiAlurBisnis ??
        matchedPlt?.Nilai_Alur_Bisnis_Dunia_Kerja ??
        matchedPlt?.Nilai_Alur_Bisnis ??
        matchedPlt?.nilai_alur_bisnis
    ) ?? 0;

  // Fallback to latest Monitoring_5_Tahap grade record if data_plotting formula columns are empty
  const studentMonitoringRows = (params.monitoringRows || []).filter((m: any) => {
    const mNis = stripNisSymbols(pickField(m, 'NIS', 'nis'));
    const mPlt = pickField(m, 'ID_Penempatan', 'idPenempatan');
    return (
      (resolvedNis && mNis && mNis === stripNisSymbols(resolvedNis)) ||
      (resolvedIdPenempatan && mPlt && mPlt.toLowerCase() === resolvedIdPenempatan.toLowerCase())
    );
  });

  if (
    nilaiK3lh <= 0 ||
    nilaiSoftskill <= 0 ||
    nilaiKompetensiTeknis <= 0 ||
    nilaiAlurBisnis <= 0
  ) {
    for (let i = studentMonitoringRows.length - 1; i >= 0; i--) {
      const parsed = parseGradesFromMonitoringRow(studentMonitoringRows[i]);
      if (parsed) {
        if (nilaiK3lh <= 0) nilaiK3lh = parsed.k3lh ?? 0;
        if (nilaiSoftskill <= 0) nilaiSoftskill = parsed.softskill ?? 0;
        if (nilaiKompetensiTeknis <= 0) nilaiKompetensiTeknis = parsed.teknis ?? 0;
        if (nilaiAlurBisnis <= 0) nilaiAlurBisnis = parsed.alurBisnis ?? 0;
        break;
      }
    }
  }

  const rawAvg = Number(
    matchedPlt?.nilaiRataRata ??
      matchedPlt?.Nilai_rata_rata ??
      matchedPlt?.Nilai_Rata_Rata ??
      matchedPlt?.nilaiDudi ??
      matchedPlt?.Nilai_DUDI ??
      matchedPlt?.nilaiAkhir ??
      0
  );
  const rataRata =
    rawAvg > 0
      ? Math.round(rawAvg * 100) / 100
      : calculateEqualWeightedAverage(
          nilaiK3lh,
          nilaiSoftskill,
          nilaiKompetensiTeknis,
          nilaiAlurBisnis
        );

  const predikat =
    pickField(matchedPlt || {}, 'Predikat', 'predikat') || getPredikatFromScore(rataRata);

  const attendance = accumulateMonitoringAttendance(
    resolvedNis,
    resolvedIdPenempatan,
    params.monitoringRows || []
  );

  const kepalaRow = (params.guruRows || []).find((g: any) =>
    normalizeStr(pickField(g, 'Peran_Utama', 'peranUtama', 'Peran', 'peran')).includes('kepala')
  );

  return {
    idPenempatan: resolvedIdPenempatan,
    nis: resolvedNis || '-',
    nisn:
      pickField(matchedSiswa || {}, 'NISN', 'nisn') ||
      pickField(matchedPlt || {}, 'NISN', 'nisn') ||
      '-',
    namaSiswa:
      pickField(matchedSiswa || {}, 'Nama_Lengkap', 'namaLengkap', 'nama') ||
      pickField(matchedPlt || {}, 'Nama_Siswa', 'namaSiswa') ||
      'Peserta Didik',
    kelas:
      pickField(matchedSiswa || {}, 'Kelas', 'kelas') ||
      pickField(matchedPlt || {}, 'Kelas', 'kelas') ||
      '-',
    jurusan: resolvedJurusanDisplay,
    namaDudi:
      pickField(matchedDudi || {}, 'Nama_DUDI', 'namaDudi') ||
      dudiNameRaw ||
      pickField(matchedPengajuan || {}, 'DUDI_Tujuan', 'dudiTujuan') ||
      '-',
    alamatDudi:
      pickField(matchedDudi || {}, 'Alamat', 'alamat') ||
      pickField(matchedPengajuan || {}, 'Alamat_DUDI', 'alamatDudi') ||
      '-',
    namaPemimpin: pickField(matchedDudi || {}, 'Nama_Pemimpin', 'namaPemimpin') || '',
    namaInstruktur:
      pickField(matchedDudi || {}, 'Nama_PIC', 'namaPic') ||
      pickField(matchedPlt || {}, 'Nama_PIC', 'namaPic') ||
      pickField(matchedDudi || {}, 'Nama_Pemimpin', 'namaPemimpin') ||
      '-',
    metodeTtdDudi: normalizeMetodeTtdDudiValue(
      pickField(matchedDudi || {}, 'Metode_TTD_DUDI', 'metodeTtdDudi')
    ),
    guruPembimbing:
      pickField(matchedPlt || {}, 'Guru_Pendamping', 'guruPendamping') ||
      pickField(matchedDudi || {}, 'Guru_Pendamping', 'guruPendamping') ||
      '-',
    tanggalMulai:
      pickField(matchedPlt || {}, 'Tanggal_Berangkat', 'tanggalBerangkat') ||
      pickField(matchedPengajuan || {}, 'Tgl_Berangkat', 'tanggalBerangkat') ||
      '-',
    tanggalSelesai:
      pickField(matchedPlt || {}, 'Tanggal_Rencana_Tarik', 'tanggalRencanaTarik') ||
      pickField(matchedPengajuan || {}, 'Tgl_Selesai_Rencana', 'tanggalSelesaiRencana') ||
      '-',
    nilaiSoftskill,
    nilaiK3lh,
    nilaiKompetensiTeknis,
    nilaiAlurBisnis,
    rataRata,
    predikat,
    attendance,
    noSeriBlangko: pickField(matchedPlt || {}, 'No_Seri_Blangko', 'noSeriBlangko') || '',
    tanggalTerbit: pickField(matchedPlt || {}, 'Tgl_Terbit', 'tanggalTerbit') || '',
    activeYear: params.activeYear || '2026/2027',
    kepalaSekolah: kepalaRow
      ? pickField(kepalaRow, 'Nama_Lengkap', 'Nama_Guru', 'namaGuru', 'nama')
      : '',
    raportCriteria: normalizeRaportCriteria(params.raportCriteria),
  };
}

function parseCertificateSearchInput(rawQuery: string): {
  textLower: string;
  digits: string;
  qrNis: string;
  qrId: string;
  qrRef: string;
} {
  const trimmed = String(rawQuery || '').trim();
  let qrNis = '';
  let qrId = '';
  let qrRef = '';

  if (trimmed.includes('verify=') || trimmed.includes('nis=') || trimmed.includes('id=')) {
    try {
      const urlObj = trimmed.startsWith('http')
        ? new URL(trimmed)
        : new URL(trimmed.startsWith('?') ? `https://hubin.local/${trimmed}` : `https://hubin.local/?${trimmed}`);
      qrNis = stripNisSymbols(urlObj.searchParams.get('nis') || '') || String(urlObj.searchParams.get('nis') || '').trim();
      qrId = String(urlObj.searchParams.get('id') || '').trim();
      qrRef = String(urlObj.searchParams.get('ref') || '').trim();
    } catch {
      const nisMatch = trimmed.match(/[?&]nis=([^&\s]+)/i);
      const idMatch = trimmed.match(/[?&]id=([^&\s]+)/i);
      const refMatch = trimmed.match(/[?&]ref=([^&\s]+)/i);
      if (nisMatch) qrNis = stripNisSymbols(decodeURIComponent(nisMatch[1])) || decodeURIComponent(nisMatch[1]).trim();
      if (idMatch) qrId = decodeURIComponent(idMatch[1]).trim();
      if (refMatch) qrRef = decodeURIComponent(refMatch[1]).trim();
    }
  } else if (trimmed.toUpperCase().includes('SAH DIGITAL') && trimmed.includes('|')) {
    const noMatch = trimmed.match(/\bNO:([^|]+)/i);
    if (noMatch) qrRef = noMatch[1].trim();
  }

  return {
    textLower: trimmed.toLowerCase(),
    digits: stripNisSymbols(trimmed),
    qrNis,
    qrId,
    qrRef: qrRef.toLowerCase(),
  };
}

export function searchCertificateVerificationRecords(params: {
  query: string;
  plottingRows: any[];
  siswaRows: any[];
  dudiRows: any[];
  monitoringRows: any[];
  jurusanRows?: any[];
  pengajuanRows?: any[];
  logSuratRows?: any[];
}): CertificateSearchMatch[] {
  const parsed = parseCertificateSearchInput(params.query);
  if (!parsed.textLower && !parsed.digits && !parsed.qrNis && !parsed.qrId && !parsed.qrRef) {
    return [];
  }

  const siswaByNis = new Map<string, any>();
  for (const s of params.siswaRows || []) {
    const rawNis = pickField(s, 'NIS', 'nis');
    const digits = stripNisSymbols(rawNis);
    if (digits) siswaByNis.set(digits, s);
    if (rawNis) siswaByNis.set(rawNis.toLowerCase(), s);
  }

  const dudiById = new Map<string, any>();
  const dudiByNormName = new Map<string, any>();
  for (const d of params.dudiRows || []) {
    const id = pickField(d, 'ID', 'id');
    const nama = normalizeStr(pickField(d, 'Nama_DUDI', 'namaDudi'));
    if (id) dudiById.set(id, d);
    if (nama) dudiByNormName.set(nama, d);
  }

  const jurusanByCodeOrId = new Map<string, string>();
  for (const j of params.jurusanRows || []) {
    const nama = pickField(j, 'Nama_Jurusan', 'nama', 'Nama');
    const id = pickField(j, 'ID', 'id');
    const kode = normalizeStr(pickField(j, 'Kode_Jurusan', 'kode', 'Kode'));
    if (nama && id) jurusanByCodeOrId.set(id.toLowerCase(), nama);
    if (nama && kode) jurusanByCodeOrId.set(kode, nama);
  }

  // Index letter numbers by NIS and DUDI
  const suratByNisDigits = new Map<string, string[]>();
  const pengajuanByNisDigits = new Map<string, { noPengajuan: string; noSurat: string }>();
  for (const req of params.pengajuanRows || []) {
    const rNis = stripNisSymbols(pickField(req, 'NIS', 'nis'));
    if (!rNis) continue;
    const noPengajuan = pickField(req, 'No_Pengajuan', 'noPengajuan', 'id');
    const noSurat = pickField(req, 'No_Surat_Permohonan', 'noSuratPermohonan');
    const existing = pengajuanByNisDigits.get(rNis);
    if (!existing || noSurat) {
      pengajuanByNisDigits.set(rNis, {
        noPengajuan: noPengajuan || existing?.noPengajuan || '',
        noSurat: noSurat || existing?.noSurat || '',
      });
    }
    if (noSurat) {
      const list = suratByNisDigits.get(rNis) || [];
      list.push(noSurat);
      suratByNisDigits.set(rNis, list);
    }
  }

  const suratByDudiKey = new Map<string, string[]>();
  for (const log of params.logSuratRows || []) {
    const nomorSurat = pickField(log, 'Nomor_Surat', 'nomorSurat');
    if (!nomorSurat) continue;
    const logDudiId = pickField(log, 'ID_DUDI', 'idDudi');
    const logDudiNama = normalizeStr(pickField(log, 'Nama_DUDI', 'namaDudi'));
    if (logDudiId) {
      const list = suratByDudiKey.get(logDudiId.toLowerCase()) || [];
      list.push(nomorSurat);
      suratByDudiKey.set(logDudiId.toLowerCase(), list);
    }
    if (logDudiNama) {
      const list = suratByDudiKey.get(logDudiNama) || [];
      list.push(nomorSurat);
      suratByDudiKey.set(logDudiNama, list);
    }
  }

  // Latest grades by NIS / placement for fallback when formula columns haven't evaluated
  const latestMonGradeByKey = new Map<string, number>();
  for (const m of params.monitoringRows || []) {
    const parsedGrades = parseGradesFromMonitoringRow(m);
    if (!parsedGrades) continue;
    const avg = calculateEqualWeightedAverage(
      parsedGrades.k3lh ?? 0,
      parsedGrades.softskill ?? 0,
      parsedGrades.teknis ?? 0,
      parsedGrades.alurBisnis ?? 0
    );
    if (avg <= 0) continue;
    const mNis = stripNisSymbols(pickField(m, 'NIS', 'nis'));
    const mPlt = pickField(m, 'ID_Penempatan', 'idPenempatan');
    if (mNis) latestMonGradeByKey.set(mNis, avg);
    if (mPlt) latestMonGradeByKey.set(mPlt.toLowerCase(), avg);
  }

  const results: CertificateSearchMatch[] = [];
  const seenKeys = new Set<string>();

  const tryPushMatch = (candidate: CertificateSearchMatch, extraTokens: string[]) => {
    const dedupKey = candidate.idPenempatan
      ? `plt:${candidate.idPenempatan.toLowerCase()}`
      : `nis:${stripNisSymbols(candidate.nis) || candidate.nis.toLowerCase()}`;
    if (seenKeys.has(dedupKey)) return;

    const nisDigits = stripNisSymbols(candidate.nis);
    const nisnDigits = stripNisSymbols(candidate.nisn);

    // 1. Direct QR URL/Payload match
    if (parsed.qrNis || parsed.qrId || parsed.qrRef) {
      const qrMatched =
        (parsed.qrId && candidate.idPenempatan && candidate.idPenempatan.toLowerCase() === parsed.qrId.toLowerCase()) ||
        (parsed.qrNis && nisDigits && nisDigits === stripNisSymbols(parsed.qrNis)) ||
        (parsed.qrRef &&
          extraTokens.some((tok) => tok && tok.toLowerCase().includes(parsed.qrRef)));
      if (!qrMatched) return;
      seenKeys.add(dedupKey);
      results.push(candidate);
      return;
    }

    // 2. General search across NIS, NISN, Nama, No Seri Blangko, No Surat, No Pengajuan, ID Penempatan, DUDI
    const haystack = [
      candidate.nis,
      nisDigits,
      candidate.nisn,
      nisnDigits,
      candidate.namaSiswa,
      candidate.idPenempatan,
      candidate.noSeriBlangko,
      candidate.noPengajuan,
      candidate.nomorSurat,
      candidate.namaDudi,
      `421.5 / ${candidate.nis} / sert.pkl`,
      ...extraTokens,
    ]
      .filter(Boolean)
      .map((v) => String(v).toLowerCase());

    const queryLower = parsed.textLower;
    const queryDigits = parsed.digits;
    const matched =
      (queryLower && haystack.some((h) => h.includes(queryLower))) ||
      (queryDigits &&
        queryDigits.length >= 3 &&
        ((nisDigits && nisDigits.includes(queryDigits)) ||
          (nisnDigits && nisnDigits.includes(queryDigits)) ||
          haystack.some((h) => h.replace(/\D/g, '').includes(queryDigits))));

    if (!matched) return;
    seenKeys.add(dedupKey);
    results.push(candidate);
  };

  for (const row of params.plottingRows || []) {
    const statusPlt = normalizeStr(pickField(row, 'Status_Penempatan', 'statusPenempatan'));
    if (statusPlt === 'dibatalkan' || statusPlt === 'batal') continue;

    const rawNis = pickField(row, 'NIS', 'nis');
    const nisDigits = stripNisSymbols(rawNis);
    const idPenempatan = pickField(row, 'ID_Penempatan', 'idPenempatan', 'id');
    const siswa = (nisDigits ? siswaByNis.get(nisDigits) : undefined) || siswaByNis.get(rawNis.toLowerCase());

    const dudiId = pickField(row, 'ID_DUDI', 'idDudi');
    const dudiNamaRaw = pickField(row, 'Nama_DUDI', 'namaDudi');
    const dudi =
      (dudiId ? dudiById.get(dudiId) : undefined) ||
      (dudiNamaRaw ? dudiByNormName.get(normalizeStr(dudiNamaRaw)) : undefined);
    const namaDudi = pickField(dudi || {}, 'Nama_DUDI', 'namaDudi') || dudiNamaRaw || '-';

    const rawJur =
      pickField(siswa || {}, 'ID_Jurusan', 'jurusan', 'Jurusan') ||
      pickField(row, 'Jurusan', 'jurusan');
    const jurusan =
      jurusanByCodeOrId.get(rawJur.toLowerCase()) ||
      resolveJurusanDisplayName(rawJur) ||
      rawJur ||
      '-';

    const rawAvg = Number(
      row.nilaiRataRata ??
        row.Nilai_rata_rata ??
        row.Nilai_Rata_Rata ??
        row.nilaiDudi ??
        row.Nilai_DUDI ??
        row.nilaiAkhir ??
        0
    );
    const fallbackAvg =
      (idPenempatan ? latestMonGradeByKey.get(idPenempatan.toLowerCase()) : undefined) ||
      (nisDigits ? latestMonGradeByKey.get(nisDigits) : undefined) ||
      0;
    const rataRata = rawAvg > 0 ? Math.round(rawAvg * 100) / 100 : fallbackAvg;
    const predikat = pickField(row, 'Predikat', 'predikat') || (rataRata > 0 ? getPredikatFromScore(rataRata) : '-');
    const noSeriBlangko = pickField(row, 'No_Seri_Blangko', 'noSeriBlangko');
    const tanggalTerbit = pickField(row, 'Tgl_Terbit', 'tanggalTerbit');

    const reqInfo = nisDigits ? pengajuanByNisDigits.get(nisDigits) : undefined;
    const logSurats = [
      ...(reqInfo?.noSurat ? [reqInfo.noSurat] : []),
      ...(nisDigits ? suratByNisDigits.get(nisDigits) || [] : []),
      ...(dudiId ? suratByDudiKey.get(dudiId.toLowerCase()) || [] : []),
      ...(namaDudi && namaDudi !== '-' ? suratByDudiKey.get(normalizeStr(namaDudi)) || [] : []),
    ];

    tryPushMatch(
      {
        idPenempatan,
        nis: nisDigits || rawNis || '-',
        nisn: pickField(siswa || {}, 'NISN', 'nisn') || pickField(row, 'NISN', 'nisn') || '-',
        namaSiswa:
          pickField(siswa || {}, 'Nama_Lengkap', 'namaLengkap', 'nama') ||
          pickField(row, 'Nama_Siswa', 'namaSiswa') ||
          'Peserta Didik',
        kelas: pickField(siswa || {}, 'Kelas', 'kelas') || pickField(row, 'Kelas', 'kelas') || '-',
        jurusan,
        namaDudi,
        noSeriBlangko,
        noPengajuan: reqInfo?.noPengajuan || '',
        nomorSurat: logSurats[0] || '',
        tanggalTerbit,
        rataRata,
        predikat,
        hasCertificate: Boolean(noSeriBlangko || rataRata > 0),
        hasGrades: rataRata > 0,
      },
      logSurats
    );

    if (results.length >= 15) break;
  }

  return results;
}
