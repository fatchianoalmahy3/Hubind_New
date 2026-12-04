import {
  Dudi,
  Jurusan,
  Kelas,
  Monitoring,
  MonitoringStageControl,
  PenempatanPKL,
  PerizinanPKL,
  Sertifikat,
  Siswa,
} from '../../core/types/schema';
import {
  StageLogEntry,
  buildMonitoringLookupIndex,
  buildPerizinanAttendanceIndex,
  buildStudentMonitoringSummary,
  getPerizinanAttendanceForStudent,
  resolveMonitoringStagePolicy,
} from '../../core/utils/monitoringHelpers';
import { stripNisSymbols } from '../../core/utils/nisHelpers';
import {
  isActivePlacementStatus,
  isExcludedFromDudiListStatus,
  normalizeRelationText,
} from '../../core/utils/relationHelpers';
import {
  RecapGroup,
  StatusFilterType,
  StudentMatrixRow,
  normalizeVerificationStatus,
} from './types';

export interface BuildRecapGroupsParams {
  dudiList: Dudi[];
  penempatanList: PenempatanPKL[];
  siswaList: Siswa[];
  kelasList: Kelas[];
  jurusanList: Jurusan[];
  monitoringList: Monitoring[];
  perizinanList: PerizinanPKL[];
  sertifikatList: Sertifikat[];
  stageControl: MonitoringStageControl;
  matchesActiveJurusanFilter: (resolvedJurusan: string) => boolean;
}

export function buildRecapGroups({
  dudiList,
  penempatanList,
  siswaList,
  kelasList,
  jurusanList,
  monitoringList,
  perizinanList,
  sertifikatList,
  stageControl,
  matchesActiveJurusanFilter,
}: BuildRecapGroupsParams): { dudiGroups: RecapGroup[]; kelasGroups: RecapGroup[] } {
  const siswaByNis = new Map<string, Siswa>();
  for (const s of siswaList) {
    const clean = stripNisSymbols(s.nis);
    if (clean) siswaByNis.set(clean, s);
    if (s.nis) siswaByNis.set(String(s.nis).trim(), s);
  }

  const dudiById = new Map<string, Dudi>();
  const dudiByNormName = new Map<string, Dudi>();
  for (const d of dudiList) {
    if (d.id) dudiById.set(d.id, d);
    const normName = normalizeRelationText(d.namaDudi);
    if (normName) dudiByNormName.set(normName, d);
  }

  const kelasMetaByNorm = new Map<string, Kelas>();
  for (const k of kelasList) {
    const normK = normalizeRelationText(k.namaKelas);
    if (normK) kelasMetaByNorm.set(normK, k);
  }

  const monitoringIndex = buildMonitoringLookupIndex(monitoringList, sertifikatList);
  const perizinanIndex = buildPerizinanAttendanceIndex(perizinanList);

  const buildAttendanceStats = (nis: string, stageLogs: Record<number, StageLogEntry>) => {
    let monSakit = 0;
    let monIzin = 0;
    let alpha = 0;
    Object.values(stageLogs).forEach((log) => {
      monSakit += Number(log.sakit || 0);
      monIzin += Number(log.izin || 0);
      alpha += Number(log.alpha || 0);
    });
    const izn = getPerizinanAttendanceForStudent(perizinanIndex, nis);
    return {
      sakit: monSakit + izn.sakitDays,
      izin: monIzin + izn.izinDays,
      alpha,
      perizinanSakit: izn.sakitDays,
      perizinanIzin: izn.izinDays,
      dispensasiDays: izn.dispensasiDays,
    };
  };

  const activePlacements = penempatanList.filter(
    (p) => !isExcludedFromDudiListStatus(p.statusPenempatan)
  );

  const activePlacementByNis = new Map<string, PenempatanPKL>();
  const sortedPlacements = [...activePlacements].sort((a, b) => {
    const aActive = isActivePlacementStatus(a.statusPenempatan) ? 0 : 1;
    const bActive = isActivePlacementStatus(b.statusPenempatan) ? 0 : 1;
    return aActive - bActive;
  });
  for (const p of sortedPlacements) {
    const clean = stripNisSymbols(p.nis);
    if (clean && !activePlacementByNis.has(clean)) activePlacementByNis.set(clean, p);
    const raw = String(p.nis || '').trim();
    if (raw && !activePlacementByNis.has(raw)) activePlacementByNis.set(raw, p);
  }

  const accumulateRowCounts = (group: RecapGroup, studentRow: StudentMatrixRow) => {
    group.students.push(studentRow);
    if (studentRow.isPlotted) group.plottedCount += 1;
    else group.unplottedCount += 1;

    if (
      studentRow.jurusan &&
      studentRow.jurusan !== '-' &&
      !group.jurusanList.includes(studentRow.jurusan)
    ) {
      group.jurusanList.push(studentRow.jurusan);
    }
    if (studentRow.highestStage > group.highestStage) {
      group.highestStage = studentRow.highestStage;
    }

    for (const stNum of studentRow.completedStages) {
      const log = studentRow.stageLogs[stNum];
      if (!log || !log.monitoringId) continue;
      const stStatus = normalizeVerificationStatus(log.status);
      group.totalLogs += 1;
      if (stStatus === 'Terlaksana') {
        group.pendingKakomliCount += 1;
      } else if (stStatus === 'Tervalidasi Kakomli') {
        group.pendingHubinCount += 1;
      } else if (stStatus === 'Tervalidasi Hubin') {
        group.verifiedHubinCount += 1;
      }
    }
  };

  // 1. DUDI Groups (from active placements)
  const dudiMap = new Map<string, RecapGroup>();
  const seenPlacementIdsInKelas = new Set<string>();

  for (const p of activePlacements) {
    const cleanNis = stripNisSymbols(p.nis);
    const matchedSiswa =
      (cleanNis && siswaByNis.get(cleanNis)) || siswaByNis.get(String(p.nis || '').trim());
    const matchedMon =
      (cleanNis && monitoringIndex.monitoringByNisDigits.get(cleanNis)?.[0]) ||
      (p.idPenempatan && monitoringIndex.monitoringByPlacement.get(p.idPenempatan)?.[0]) ||
      undefined;
    const resolvedJurusan = matchedSiswa?.jurusan || matchedMon?.jurusan || '-';
    const resolvedKelas = matchedSiswa?.kelas || '-';

    if (!matchesActiveJurusanFilter(resolvedJurusan)) continue;

    const dudiObj =
      (p.idDudi && dudiById.get(p.idDudi)) ||
      dudiByNormName.get(normalizeRelationText(p.namaDudi));
    const dudiKey = normalizeRelationText(p.namaDudi) || p.idDudi || p.id;
    const dudiName = dudiObj?.namaDudi || p.namaDudi || 'Mitra DUDI';

    const summary = buildStudentMonitoringSummary(
      {
        nis: p.nis,
        nama: p.namaSiswa,
        idPenempatan: p.idPenempatan,
        dudi_name: dudiName,
      },
      monitoringList,
      sertifikatList,
      monitoringIndex
    );

    const highestStage =
      summary.completedStages.length > 0
        ? summary.completedStages[summary.completedStages.length - 1]
        : 0;

    const attendanceStats = buildAttendanceStats(p.nis, summary.stageLogs);
    const studentRow: StudentMatrixRow = {
      placementId: p.idPenempatan || p.id,
      nis: p.nis,
      namaSiswa: p.namaSiswa,
      kelas: resolvedKelas,
      jurusan: resolvedJurusan,
      namaDudi: dudiName,
      idDudi: dudiObj?.id || p.idDudi || '',
      guruPendamping: p.guruPendamping || dudiObj?.guruPendamping || '-',
      isPlotted: true,
      stagePolicy: resolveMonitoringStagePolicy(stageControl, resolvedJurusan, jurusanList),
      stageLogs: summary.stageLogs,
      completedStages: summary.completedStages,
      highestStage,
      hasGrade: summary.hasSubmittedGrades,
      rataRataNilai: summary.submittedGradeSummary?.rataRata ?? null,
      ...attendanceStats,
    };

    let group = dudiMap.get(dudiKey);
    if (!group) {
      group = {
        key: dudiKey,
        mode: 'DUDI',
        title: dudiName,
        subtitle: dudiObj?.alamat || dudiObj?.wilayahKota || '-',
        secondaryLabel: `Pembimbing: ${p.guruPendamping || dudiObj?.guruPendamping || '-'}`,
        jurusanList: [],
        students: [],
        plottedCount: 0,
        unplottedCount: 0,
        totalLogs: 0,
        pendingKakomliCount: 0,
        pendingHubinCount: 0,
        verifiedHubinCount: 0,
        highestStage: 0,
      };
      dudiMap.set(dudiKey, group);
    }

    accumulateRowCounts(group, studentRow);
  }

  // 2. Kelas Groups (from Master_Siswa_XI + fallback active placements not in Master_Siswa_XI)
  const kelasMap = new Map<string, RecapGroup>();

  const pushToKelasGroup = (studentRow: StudentMatrixRow) => {
    const kelasLabel = String(studentRow.kelas || '').trim() || 'Tanpa Kelas';
    const kelasKey = normalizeRelationText(kelasLabel) || 'tanpa_kelas';
    const kelasMeta = kelasMetaByNorm.get(kelasKey);

    let group = kelasMap.get(kelasKey);
    if (!group) {
      group = {
        key: kelasKey,
        mode: 'KELAS',
        title: kelasMeta?.namaKelas || kelasLabel,
        subtitle: kelasMeta?.waliKelas
          ? `Wali Kelas: ${kelasMeta.waliKelas}`
          : studentRow.jurusan && studentRow.jurusan !== '-'
          ? `Jurusan: ${studentRow.jurusan}`
          : 'Rombel Kelas XI',
        secondaryLabel: kelasMeta?.jurusan
          ? `Kompetensi: ${kelasMeta.jurusan}`
          : studentRow.jurusan && studentRow.jurusan !== '-'
          ? `Kompetensi: ${studentRow.jurusan}`
          : 'Kelas PKL',
        jurusanList: [],
        students: [],
        plottedCount: 0,
        unplottedCount: 0,
        totalLogs: 0,
        pendingKakomliCount: 0,
        pendingHubinCount: 0,
        verifiedHubinCount: 0,
        highestStage: 0,
      };
      kelasMap.set(kelasKey, group);
    }
    accumulateRowCounts(group, studentRow);
  };

  for (const s of siswaList) {
    const cleanNis = stripNisSymbols(s.nis);
    const p =
      (cleanNis && activePlacementByNis.get(cleanNis)) ||
      activePlacementByNis.get(String(s.nis || '').trim());
    if (p) seenPlacementIdsInKelas.add(p.idPenempatan || p.id);

    const resolvedJurusan = s.jurusan || '-';
    if (!matchesActiveJurusanFilter(resolvedJurusan)) continue;

    const dudiObj = p
      ? (p.idDudi && dudiById.get(p.idDudi)) ||
        dudiByNormName.get(normalizeRelationText(p.namaDudi))
      : undefined;
    const dudiName = p ? dudiObj?.namaDudi || p.namaDudi || 'Mitra DUDI' : 'Belum Terplotting';

    const summary = buildStudentMonitoringSummary(
      {
        nis: s.nis,
        nama: s.nama,
        idPenempatan: p?.idPenempatan,
        dudi_name: p ? dudiName : undefined,
      },
      monitoringList,
      sertifikatList,
      monitoringIndex
    );

    const highestStage =
      summary.completedStages.length > 0
        ? summary.completedStages[summary.completedStages.length - 1]
        : 0;

    const attendanceStats = buildAttendanceStats(s.nis, summary.stageLogs);
    pushToKelasGroup({
      placementId: p?.idPenempatan || p?.id || `siswa_${s.id || cleanNis || s.nama}`,
      nis: s.nis,
      namaSiswa: s.nama,
      kelas: s.kelas || 'Tanpa Kelas',
      jurusan: resolvedJurusan,
      namaDudi: dudiName,
      idDudi: dudiObj?.id || p?.idDudi || '',
      guruPendamping: p?.guruPendamping || dudiObj?.guruPendamping || '-',
      isPlotted: Boolean(p),
      stagePolicy: resolveMonitoringStagePolicy(stageControl, resolvedJurusan, jurusanList),
      stageLogs: summary.stageLogs,
      completedStages: summary.completedStages,
      highestStage,
      hasGrade: summary.hasSubmittedGrades,
      rataRataNilai: summary.submittedGradeSummary?.rataRata ?? null,
      ...attendanceStats,
    });
  }

  for (const p of activePlacements) {
    if (seenPlacementIdsInKelas.has(p.idPenempatan || p.id)) continue;
    const cleanNis = stripNisSymbols(p.nis);
    const matchedMon =
      (cleanNis && monitoringIndex.monitoringByNisDigits.get(cleanNis)?.[0]) ||
      (p.idPenempatan && monitoringIndex.monitoringByPlacement.get(p.idPenempatan)?.[0]) ||
      undefined;
    const resolvedJurusan = matchedMon?.jurusan || '-';
    if (!matchesActiveJurusanFilter(resolvedJurusan)) continue;

    const dudiObj =
      (p.idDudi && dudiById.get(p.idDudi)) ||
      dudiByNormName.get(normalizeRelationText(p.namaDudi));
    const dudiName = dudiObj?.namaDudi || p.namaDudi || 'Mitra DUDI';

    const summary = buildStudentMonitoringSummary(
      {
        nis: p.nis,
        nama: p.namaSiswa,
        idPenempatan: p.idPenempatan,
        dudi_name: dudiName,
      },
      monitoringList,
      sertifikatList,
      monitoringIndex
    );
    const highestStage =
      summary.completedStages.length > 0
        ? summary.completedStages[summary.completedStages.length - 1]
        : 0;

    const attendanceStats = buildAttendanceStats(p.nis, summary.stageLogs);
    pushToKelasGroup({
      placementId: p.idPenempatan || p.id,
      nis: p.nis,
      namaSiswa: p.namaSiswa,
      kelas: 'Tanpa Kelas',
      jurusan: resolvedJurusan,
      namaDudi: dudiName,
      idDudi: dudiObj?.id || p.idDudi || '',
      guruPendamping: p.guruPendamping || dudiObj?.guruPendamping || '-',
      isPlotted: true,
      stagePolicy: resolveMonitoringStagePolicy(stageControl, resolvedJurusan, jurusanList),
      stageLogs: summary.stageLogs,
      completedStages: summary.completedStages,
      highestStage,
      hasGrade: summary.hasSubmittedGrades,
      rataRataNilai: summary.submittedGradeSummary?.rataRata ?? null,
      ...attendanceStats,
    });
  }

  const sortedKelasGroups = Array.from(kelasMap.values()).map((g) => ({
    ...g,
    students: [...g.students].sort((a, b) => a.namaSiswa.localeCompare(b.namaSiswa, 'id')),
  }));
  sortedKelasGroups.sort((a, b) => a.title.localeCompare(b.title, 'id', { numeric: true }));

  return {
    dudiGroups: Array.from(dudiMap.values()).sort((a, b) => a.title.localeCompare(b.title, 'id')),
    kelasGroups: sortedKelasGroups,
  };
}

export function filterRecapGroups(
  activeModeGroups: RecapGroup[],
  deferredSearch: string,
  statusFilter: StatusFilterType
): RecapGroup[] {
  const q = deferredSearch.trim().toLowerCase();
  const qDigits = !/[a-z]/i.test(deferredSearch) ? stripNisSymbols(deferredSearch) : '';
  return activeModeGroups.filter((g) => {
    if (statusFilter === 'PENDING_KAKOMLI' && g.pendingKakomliCount === 0) return false;
    if (statusFilter === 'PENDING_HUBIN' && g.pendingHubinCount === 0) return false;
    if (
      statusFilter === 'ALL_VERIFIED' &&
      (g.totalLogs === 0 || g.pendingKakomliCount > 0 || g.pendingHubinCount > 0)
    ) {
      return false;
    }
    if (!q && qDigits.length < 3) return true;
    if (
      q &&
      (g.title.toLowerCase().includes(q) ||
        g.subtitle.toLowerCase().includes(q) ||
        g.secondaryLabel.toLowerCase().includes(q))
    ) {
      return true;
    }
    return g.students.some(
      (s) =>
        (q &&
          (s.namaSiswa.toLowerCase().includes(q) ||
            s.nis.toLowerCase().includes(q) ||
            s.kelas.toLowerCase().includes(q) ||
            s.namaDudi.toLowerCase().includes(q))) ||
        (qDigits.length >= 3 && stripNisSymbols(s.nis).includes(qDigits))
    );
  });
}

export function computeOverviewMetrics(filteredGroups: RecapGroup[]) {
  let totalStudents = 0;
  let plottedStudents = 0;
  let pendingKakomli = 0;
  let pendingHubin = 0;
  let verifiedHubin = 0;
  for (const g of filteredGroups) {
    totalStudents += g.students.length;
    plottedStudents += g.plottedCount;
    pendingKakomli += g.pendingKakomliCount;
    pendingHubin += g.pendingHubinCount;
    verifiedHubin += g.verifiedHubinCount;
  }
  return {
    totalGroups: filteredGroups.length,
    totalStudents,
    plottedStudents,
    pendingKakomli,
    pendingHubin,
    verifiedHubin,
  };
}

export function computeStageStats(activeGroup: RecapGroup | null, selectedStageNum: number) {
  if (!activeGroup) {
    return {
      disabledCount: 0,
      notFilled: 0,
      terlaksanaTargets: [] as Array<{ student: StudentMatrixRow; log: StageLogEntry }>,
      kakomliTargets: [] as Array<{ student: StudentMatrixRow; log: StageLogEntry }>,
      hubinTargets: [] as Array<{ student: StudentMatrixRow; log: StageLogEntry }>,
    };
  }

  let disabledCount = 0;
  let notFilled = 0;
  const terlaksanaTargets: Array<{ student: StudentMatrixRow; log: StageLogEntry }> = [];
  const kakomliTargets: Array<{ student: StudentMatrixRow; log: StageLogEntry }> = [];
  const hubinTargets: Array<{ student: StudentMatrixRow; log: StageLogEntry }> = [];

  for (const student of activeGroup.students) {
    const log = student.stageLogs[selectedStageNum];
    const isStageEnabled = student.stagePolicy.enabledStages.includes(selectedStageNum);
    if (!log || !log.monitoringId) {
      if (!isStageEnabled) disabledCount += 1;
      else notFilled += 1;
      continue;
    }
    const st = normalizeVerificationStatus(log.status);
    if (st === 'Belum Terlaksana') {
      if (!isStageEnabled) disabledCount += 1;
      else notFilled += 1;
    } else if (st === 'Terlaksana') {
      terlaksanaTargets.push({ student, log });
    } else if (st === 'Tervalidasi Kakomli') {
      kakomliTargets.push({ student, log });
    } else if (st === 'Tervalidasi Hubin') {
      hubinTargets.push({ student, log });
    }
  }

  return { disabledCount, notFilled, terlaksanaTargets, kakomliTargets, hubinTargets };
}
