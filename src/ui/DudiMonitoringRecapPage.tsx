import React, { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  Check,
  Filter,
  GraduationCap,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { AdminSessionUser } from '../core/auth/LocalAccountAuthService';
import { GoogleSheetClient } from '../core/GoogleSheetClient';
import {
  DEFAULT_MONITORING_STAGE_CONTROL,
  Dudi,
  Guru,
  Jurusan,
  Kelas,
  MONITORING_STAGES,
  Monitoring,
  MonitoringStageControl,
  PenempatanPKL,
  PerizinanPKL,
  Sertifikat,
  Siswa,
  UserRole,
} from '../core/types/schema';
import { ToastManager } from '../core/ToastManager';
import {
  StageLogEntry,
  buildPerStepVerificationUpdate,
  getStageValueByNumber,
} from '../core/utils/monitoringHelpers';
import {
  matchAnyJurusanItem,
  matchJurusanItem,
  resolveKakomliJurusans,
} from '../core/utils/jurusanHelpers';
import { DudiService } from '../services/DudiService';
import { GuruService } from '../services/GuruService';
import { JurusanService } from '../services/JurusanService';
import { KelasService } from '../services/KelasService';
import { MonitoringService } from '../services/MonitoringService';
import { PerizinanService } from '../services/PerizinanService';
import { SertifikatService } from '../services/SertifikatService';
import { SiswaPklService } from '../services/SiswaPklService';
import { SiswaService } from '../services/SiswaService';
import { AppleConfirmModal } from './AppleConfirmModal';
import { TopProgressBar } from './CrudProgressFeedback';
import { AppButton, PageHeader } from './shared';
import { RecapGroupGridView } from './dudi-monitoring-recap/RecapGroupGridView';
import { RecapMatrixTableView } from './dudi-monitoring-recap/RecapMatrixTableView';
import { RecapStageInspectModal } from './dudi-monitoring-recap/RecapStageInspectModal';
import {
  buildRecapGroups,
  computeOverviewMetrics,
  computeStageStats,
  filterRecapGroups,
} from './dudi-monitoring-recap/recapBuilders';
import {
  ConfirmModalState,
  InspectTarget,
  RecapGroup,
  RecapViewMode,
  StatusFilterType,
  StudentMatrixRow,
  VerificationStatus,
  normalizeVerificationStatus,
} from './dudi-monitoring-recap/types';

interface DudiMonitoringRecapPageProps {
  userRole: UserRole;
  currentUser: AdminSessionUser | null;
  refreshSignal?: number;
}

export const DudiMonitoringRecapPage: React.FC<DudiMonitoringRecapPageProps> = ({
  userRole,
  currentUser,
  refreshSignal = 0,
}) => {
  const [loading, setLoading] = useState(true);
  const [revalidating, setRevalidating] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [batchSaving, setBatchSaving] = useState(false);

  const [dudiList, setDudiList] = useState<Dudi[]>([]);
  const [penempatanList, setPenempatanList] = useState<PenempatanPKL[]>([]);
  const [siswaList, setSiswaList] = useState<Siswa[]>([]);
  const [jurusanList, setJurusanList] = useState<Jurusan[]>([]);
  const [kelasList, setKelasList] = useState<Kelas[]>([]);
  const [guruList, setGuruList] = useState<Guru[]>([]);
  const [monitoringList, setMonitoringList] = useState<Monitoring[]>([]);
  const [perizinanList, setPerizinanList] = useState<PerizinanPKL[]>([]);
  const [sertifikatList, setSertifikatList] = useState<Sertifikat[]>([]);
  const [stageControl, setStageControl] = useState<MonitoringStageControl>(
    DEFAULT_MONITORING_STAGE_CONTROL
  );

  const [viewMode, setViewMode] = useState<RecapViewMode>('DUDI');
  const [search, setSearch] = useState('');
  const [selectedJurusanKey, setSelectedJurusanKey] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<StatusFilterType>('ALL');
  const [isFilterModalOpen, setIsFilterModalOpen] = useState(false);
  const [stagedJurusanKey, setStagedJurusanKey] = useState<string>('ALL');
  const [stagedStatusFilter, setStagedStatusFilter] = useState<StatusFilterType>('ALL');
  const [selectedGroupKey, setSelectedGroupKey] = useState<string | null>(null);
  const [selectedStageNum, setSelectedStageNum] = useState<number>(1);
  const [inspectTarget, setInspectTarget] = useState<InspectTarget | null>(null);
  const [confirmModal, setConfirmModal] = useState<ConfirmModalState>({
    isOpen: false,
    title: '',
    description: '',
    confirmText: 'Verifikasi',
    variant: 'success',
    onConfirm: async () => {},
  });
  const [confirmLoading, setConfirmLoading] = useState(false);

  const isKakomliRole = userRole === 'Kakomli';
  const isSuperAdmin = userRole === 'SuperAdmin';
  const canVerifyKakomli = isKakomliRole || isSuperAdmin;
  const canVerifyHubin = userRole === 'Waka' || userRole === 'Hubin' || isSuperAdmin;
  const isStrictHubinWaitingKakomli = canVerifyHubin && !isSuperAdmin;
  const actorDisplayName =
    String(currentUser?.name || currentUser?.username || userRole || 'Pengelola').trim();

  const applyAllCachedRepositoriesSync = useCallback(() => {
    const sheetClient = GoogleSheetClient.getInstance();
    const dSvc = DudiService.getInstance();
    const pSvc = SiswaPklService.getInstance();
    const sSvc = SiswaService.getInstance();
    const jSvc = JurusanService.getInstance();
    const kSvc = KelasService.getInstance();
    const gSvc = GuruService.getInstance();
    const mSvc = MonitoringService.getInstance();
    const iznSvc = PerizinanService.getInstance();
    const cSvc = SertifikatService.getInstance();

    const svcs = [dSvc, pSvc, sSvc, jSvc, kSvc, gSvc, mSvc, iznSvc, cSvc];
    svcs.forEach((svc) => svc.tryHydrateSync());

    const readRows = <RowT extends { id: string }>(svc: {
      hasHydratedData: () => boolean;
      querySync: (
        filter: Record<string, any>,
        sort: { column: null; direction: 'asc' },
        page: number,
        pageSize: number,
        search: string
      ) => { data: RowT[]; filteredData?: RowT[] };
    }): RowT[] | null => {
      if (!svc.hasHydratedData()) return null;
      const res = svc.querySync({}, { column: null, direction: 'asc' }, 1, Number.MAX_SAFE_INTEGER, '');
      return res.filteredData || res.data;
    };

    const dRows = readRows(dSvc);
    const pRows = readRows(pSvc);
    const sRows = readRows(sSvc);
    const jRows = readRows(jSvc);
    const kRows = readRows(kSvc);
    const gRows = readRows(gSvc);
    const mRows = readRows(mSvc);
    const iznRows = readRows(iznSvc);
    const cRows = readRows(cSvc);

    if (dRows) setDudiList(dRows);
    if (pRows) setPenempatanList(pRows);
    if (sRows) setSiswaList(sRows);
    if (jRows) setJurusanList(jRows);
    if (kRows) setKelasList(kRows);
    if (gRows) setGuruList(gRows);
    if (mRows) setMonitoringList(mRows);
    if (iznRows) setPerizinanList(iznRows);
    if (cRows) setSertifikatList(cRows);
    setStageControl(sheetClient.getMonitoringStageControl());

    return Boolean(pRows && mRows);
  }, []);

  const loadAllData = useCallback(async (forceReload = false) => {
    const hasWarmCache = !forceReload && applyAllCachedRepositoriesSync();
    if (forceReload) setRevalidating(true);
    else if (!hasWarmCache) setLoading(true);

    try {
      const sheetClient = GoogleSheetClient.getInstance();
      const dSvc = DudiService.getInstance();
      const pSvc = SiswaPklService.getInstance();
      const sSvc = SiswaService.getInstance();
      const jSvc = JurusanService.getInstance();
      const kSvc = KelasService.getInstance();
      const gSvc = GuruService.getInstance();
      const mSvc = MonitoringService.getInstance();
      const iznSvc = PerizinanService.getInstance();
      const cSvc = SertifikatService.getInstance();

      if (forceReload) {
        await Promise.all([
          sheetClient.initFromFirestore().catch(() => {}),
          dSvc.reloadFromSpreadsheet().catch(() => []),
          pSvc.reloadFromSpreadsheet().catch(() => []),
          sSvc.reloadFromSpreadsheet().catch(() => []),
          jSvc.reloadFromSpreadsheet().catch(() => []),
          kSvc.reloadFromSpreadsheet().catch(() => []),
          gSvc.reloadFromSpreadsheet().catch(() => []),
          mSvc.reloadFromSpreadsheet().catch(() => []),
          iznSvc.reloadFromSpreadsheet().catch(() => []),
          cSvc.reloadFromSpreadsheet().catch(() => []),
        ]);
      } else {
        await sheetClient.initFromFirestore().catch(() => {});
      }

      const [dRows, pRows, sRows, jRows, kRows, gRows, mRows, iznRows, cRows] = await Promise.all([
        dSvc.getAll(),
        pSvc.getAll(),
        sSvc.getAll(),
        jSvc.getAll(),
        kSvc.getAll().catch(() => [] as Kelas[]),
        gSvc.getAll().catch(() => [] as Guru[]),
        mSvc.getAll(),
        iznSvc.getAll().catch(() => [] as PerizinanPKL[]),
        cSvc.getAll(),
      ]);

      setDudiList(dRows);
      setPenempatanList(pRows);
      setSiswaList(sRows);
      setJurusanList(jRows);
      setKelasList(kRows);
      setGuruList(gRows);
      setMonitoringList(mRows);
      setPerizinanList(iznRows);
      setSertifikatList(cRows);
      setStageControl(sheetClient.getMonitoringStageControl());
    } catch (err: any) {
      ToastManager.getInstance().show(
        'Gagal Memuat Rekap Monitoring',
        'error',
        err?.message || 'Periksa koneksi Cloud Server lalu segarkan kembali.'
      );
    } finally {
      setLoading(false);
      setRevalidating(false);
    }
  }, [applyAllCachedRepositoriesSync]);

  useEffect(() => {
    loadAllData(false);
  }, [loadAllData, refreshSignal]);

  // Live background sync when Phase-2 bootstrap or SWR cache revalidation updates any monitoring repository
  useEffect(() => {
    const client = GoogleSheetClient.getInstance();
    const syncLater = () => {
      applyAllCachedRepositoriesSync();
    };
    const unsubs = [
      DudiService.getInstance().onDataUpdated((meta) => {
        if (!meta?.revalidatingOnly) syncLater();
      }),
      SiswaPklService.getInstance().onDataUpdated((meta) => {
        if (!meta?.revalidatingOnly) syncLater();
      }),
      SiswaService.getInstance().onDataUpdated((meta) => {
        if (!meta?.revalidatingOnly) syncLater();
      }),
      JurusanService.getInstance().onDataUpdated((meta) => {
        if (!meta?.revalidatingOnly) syncLater();
      }),
      KelasService.getInstance().onDataUpdated((meta) => {
        if (!meta?.revalidatingOnly) syncLater();
      }),
      GuruService.getInstance().onDataUpdated((meta) => {
        if (!meta?.revalidatingOnly) syncLater();
      }),
      MonitoringService.getInstance().onDataUpdated((meta) => {
        if (!meta?.revalidatingOnly) syncLater();
      }),
      PerizinanService.getInstance().onDataUpdated((meta) => {
        if (!meta?.revalidatingOnly) syncLater();
      }),
      SertifikatService.getInstance().onDataUpdated((meta) => {
        if (!meta?.revalidatingOnly) syncLater();
      }),
      client.addChangeListener(() => {
        setStageControl(client.getMonitoringStageControl());
      }),
      client.onBootstrapUpdated((tables) => {
        if (
          tables.includes('Monitoring_5_Tahap') ||
          tables.includes('data_plotting') ||
          tables.includes('Plotting_Pemberangkatan') ||
          tables.includes('Master_DUDI')
        ) {
          void loadAllData(false);
        }
      }),
    ];
    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [applyAllCachedRepositoriesSync, loadAllData]);

  // Auto-resolve ALL Jurusans managed by the logged-in Kakomli
  const matchedKakomliJurusans = useMemo(() => {
    if (!isKakomliRole) return [];
    return resolveKakomliJurusans(currentUser, jurusanList, guruList);
  }, [isKakomliRole, currentUser, jurusanList, guruList]);

  useEffect(() => {
    if (isKakomliRole) {
      if (matchedKakomliJurusans.length === 1) {
        const singleKey = matchedKakomliJurusans[0].kode || matchedKakomliJurusans[0].id;
        if (selectedJurusanKey !== singleKey) {
          setSelectedJurusanKey(singleKey);
        }
      } else if (matchedKakomliJurusans.length >= 2) {
        const validAssigned = matchedKakomliJurusans.some(
          (j) => (j.kode || j.id) === selectedJurusanKey
        );
        if (selectedJurusanKey !== 'ALL_ASSIGNED' && !validAssigned) {
          setSelectedJurusanKey('ALL_ASSIGNED');
        }
      } else if (selectedJurusanKey === 'ALL_ASSIGNED') {
        setSelectedJurusanKey('ALL');
      } else if (
        selectedJurusanKey !== 'ALL' &&
        !jurusanList.some((j) => (j.kode || j.id) === selectedJurusanKey)
      ) {
        setSelectedJurusanKey('ALL');
      }
    } else if (!isKakomliRole && selectedJurusanKey !== 'ALL') {
      const exists = jurusanList.some(
        (j) => j.kode === selectedJurusanKey || j.id === selectedJurusanKey
      );
      if (!exists) setSelectedJurusanKey('ALL');
    }
  }, [isKakomliRole, matchedKakomliJurusans, jurusanList, selectedJurusanKey]);

  const activeJurusanObj = useMemo(() => {
    if (selectedJurusanKey === 'ALL' || selectedJurusanKey === 'ALL_ASSIGNED') return null;
    const pool =
      isKakomliRole && matchedKakomliJurusans.length > 0 ? matchedKakomliJurusans : jurusanList;
    return (
      pool.find((j) => j.kode === selectedJurusanKey || j.id === selectedJurusanKey) || null
    );
  }, [isKakomliRole, matchedKakomliJurusans, jurusanList, selectedJurusanKey]);

  const matchesActiveJurusanFilter = useCallback(
    (resolvedJurusan: string) => {
      if (
        isKakomliRole &&
        matchedKakomliJurusans.length > 0 &&
        selectedJurusanKey === 'ALL_ASSIGNED'
      ) {
        return matchAnyJurusanItem(resolvedJurusan, matchedKakomliJurusans);
      }
      if (activeJurusanObj) {
        return matchJurusanItem(resolvedJurusan, activeJurusanObj);
      }
      return true;
    },
    [isKakomliRole, matchedKakomliJurusans, selectedJurusanKey, activeJurusanObj]
  );

  // Build Student Matrix Rows & Group by DUDI AND Kelas
  const { dudiGroups, kelasGroups } = useMemo(
    () =>
      buildRecapGroups({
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
      }),
    [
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
    ]
  );

  const activeModeGroups = viewMode === 'DUDI' ? dudiGroups : kelasGroups;
  const deferredSearch = useDeferredValue(search);

  const filteredGroups = useMemo(
    () => filterRecapGroups(activeModeGroups, deferredSearch, statusFilter),
    [activeModeGroups, deferredSearch, statusFilter]
  );

  const activeGroup = useMemo(() => {
    if (!selectedGroupKey) return null;
    return activeModeGroups.find((g) => g.key === selectedGroupKey) || null;
  }, [activeModeGroups, selectedGroupKey]);

  const overviewMetrics = useMemo(
    () => computeOverviewMetrics(filteredGroups),
    [filteredGroups]
  );

  // Auto-select latest stage waiting for verification when opening a DUDI or Kelas
  const handleSelectGroup = (group: RecapGroup) => {
    setSelectedGroupKey(group.key);
    const stagesDesc = [...MONITORING_STAGES].reverse();

    for (const st of stagesDesc) {
      const hasPendingKakomli = group.students.some((s) => {
        const l = s.stageLogs[st.num];
        return l?.monitoringId && normalizeVerificationStatus(l.status) === 'Terlaksana';
      });
      const hasPendingHubin = group.students.some((s) => {
        const l = s.stageLogs[st.num];
        return (
          l?.monitoringId &&
          normalizeVerificationStatus(l.status) === 'Tervalidasi Kakomli'
        );
      });
      if (isKakomliRole && hasPendingKakomli) {
        setSelectedStageNum(st.num);
        return;
      }
      if (canVerifyHubin && !isSuperAdmin && hasPendingHubin) {
        setSelectedStageNum(st.num);
        return;
      }
      if (isSuperAdmin && (hasPendingHubin || hasPendingKakomli)) {
        setSelectedStageNum(st.num);
        return;
      }
    }

    for (const st of stagesDesc) {
      const hasUnverified = group.students.some((s) => {
        const l = s.stageLogs[st.num];
        const status = normalizeVerificationStatus(l?.status);
        return (
          l?.monitoringId &&
          (status === 'Terlaksana' || status === 'Tervalidasi Kakomli')
        );
      });
      if (hasUnverified) {
        setSelectedStageNum(st.num);
        return;
      }
    }

    setSelectedStageNum(Math.max(1, group.highestStage || 1));
  };

  // Persist single-row status & per-step audit update to Cloud Server
  const handleUpdateSingleVerification = async (
    student: StudentMatrixRow,
    log: StageLogEntry,
    nextStatus: VerificationStatus,
    opts?: { isBypass?: boolean }
  ) => {
    if (!log.monitoringId) {
      ToastManager.getInstance().show(
        'Data Monitoring Belum Tersimpan',
        'error',
        `Tahap ${log.stageNum} untuk ${student.namaSiswa} belum memiliki ID monitoring di Cloud Server.`
      );
      return;
    }

    setSavingId(log.monitoringId);
    const toastId = ToastManager.getInstance().show(
      'Menyimpan Verifikasi...',
      'pending',
      `${student.namaSiswa} · ${getStageValueByNumber(log.stageNum)}`
    );

    try {
      const monSvc = MonitoringService.getInstance();
      const stepPatch = buildPerStepVerificationUpdate({
        nextStatus,
        actorName: actorDisplayName,
        currentStatus: log.status,
        existingKakomli: log.verifikasiKakomli,
        existingHubin: log.verifikasiHubin,
        isSuperAdminBypass: opts?.isBypass,
      });
      const updated = await monSvc.update(log.monitoringId, stepPatch);
      if (!updated) {
        throw new Error(
          `Baris monitoring (${log.monitoringId}) belum ditemukan di cache lokal. Klik Segarkan Data lalu coba lagi.`
        );
      }

      const refreshed = await monSvc.getAll();
      setMonitoringList(refreshed);

      setInspectTarget((prev) =>
        prev && prev.log.monitoringId === log.monitoringId
          ? {
              ...prev,
              log: {
                ...prev.log,
                status: nextStatus,
                ...(stepPatch.verifikasiKakomli !== undefined
                  ? { verifikasiKakomli: stepPatch.verifikasiKakomli }
                  : {}),
                ...(stepPatch.verifikasiHubin !== undefined
                  ? { verifikasiHubin: stepPatch.verifikasiHubin }
                  : {}),
              },
            }
          : prev
      );

      ToastManager.getInstance().update(
        toastId,
        'Verifikasi Tersimpan',
        'success',
        `${student.namaSiswa} (${getStageValueByNumber(log.stageNum)}) berstatus ${nextStatus}.`
      );
    } catch (err: any) {
      ToastManager.getInstance().update(
        toastId,
        'Gagal Menyimpan Verifikasi',
        'error',
        err?.message || 'Periksa koneksi Cloud Server dan coba lagi.'
      );
    } finally {
      setSavingId(null);
    }
  };

  // Persist batch verification via single BULK_UPDATE request
  const handleBatchVerify = async (
    targets: Array<{ student: StudentMatrixRow; log: StageLogEntry }>,
    nextStatus: VerificationStatus,
    opts?: { isBypass?: boolean }
  ) => {
    const validTargets = targets.filter((item) => Boolean(item.log.monitoringId));
    if (validTargets.length === 0) return;
    setBatchSaving(true);
    const toastId = ToastManager.getInstance().show(
      `Memverifikasi ${validTargets.length} Siswa...`,
      'pending',
      `Menyimpan status ${nextStatus} ke Cloud Server`
    );

    try {
      const monSvc = MonitoringService.getInstance();
      const patches = validTargets.map((item) => ({
        id: item.log.monitoringId!,
        updates: buildPerStepVerificationUpdate({
          nextStatus,
          actorName: actorDisplayName,
          currentStatus: item.log.status,
          existingKakomli: item.log.verifikasiKakomli,
          existingHubin: item.log.verifikasiHubin,
          isSuperAdminBypass: opts?.isBypass,
        }) as Partial<Monitoring>,
      }));
      const done = await monSvc.bulkUpdateMany(patches);
      if (done === 0) {
        throw new Error('Tidak ada baris monitoring yang cocok untuk diperbarui. Klik Segarkan Data lalu ulangi.');
      }

      const refreshed = await monSvc.getAll();
      setMonitoringList(refreshed);

      ToastManager.getInstance().update(
        toastId,
        'Verifikasi Massal Berhasil',
        'success',
        `${done} siswa pada ${getStageValueByNumber(selectedStageNum)} diperbarui ke ${nextStatus}.`
      );
    } catch (err: any) {
      ToastManager.getInstance().update(
        toastId,
        'Sebagian / Gagal Verifikasi',
        'error',
        err?.message || 'Terjadi kendala saat menyimpan ke Cloud Server.'
      );
      await loadAllData(true);
    } finally {
      setBatchSaving(false);
    }
  };

  // Stage-level eligible targets in active DUDI / Kelas
  const stageStats = useMemo(
    () => computeStageStats(activeGroup, selectedStageNum),
    [activeGroup, selectedStageNum]
  );

  const hubinEligibleTargets = useMemo(() => stageStats.kakomliTargets, [stageStats]);

  // Helper to prompt SuperAdmin explicit confirmation before bypassing Kakomli ACC
  const confirmSuperAdminBypassSingle = (student: StudentMatrixRow, log: StageLogEntry) => {
    setConfirmModal({
      isOpen: true,
      title: 'Bypass Verifikasi Kakomli (SuperAdmin)?',
      description: `Data ${getStageValueByNumber(log.stageNum)} untuk ${student.namaSiswa} saat ini masih menunggu ACC Kakomli. Sebagai SuperAdmin, Anda akan langsung memvalidasinya menjadi Tervalidasi Hubin tanpa menunggu Kakomli.`,
      confirmText: 'Bypass & Validasi Final',
      variant: 'danger',
      onConfirm: async () => {
        await handleUpdateSingleVerification(student, log, 'Tervalidasi Hubin', {
          isBypass: true,
        });
      },
    });
  };

  const isSingleKakomliJurusan = isKakomliRole && matchedKakomliJurusans.length === 1;
  const defaultJurusanKey = isSingleKakomliJurusan
    ? matchedKakomliJurusans[0].kode || matchedKakomliJurusans[0].id
    : isKakomliRole && matchedKakomliJurusans.length >= 2
    ? 'ALL_ASSIGNED'
    : 'ALL';

  const activeFilterCount =
    (statusFilter !== 'ALL' ? 1 : 0) +
    (!isSingleKakomliJurusan && selectedJurusanKey !== defaultJurusanKey ? 1 : 0);
  const hasActiveSearchOrFilter = activeFilterCount > 0 || search.trim() !== '';

  const openRecapFilterModal = () => {
    setStagedJurusanKey(selectedJurusanKey);
    setStagedStatusFilter(statusFilter);
    setIsFilterModalOpen(true);
  };

  const handleResetRecapFilters = () => {
    setSelectedJurusanKey(defaultJurusanKey);
    setStatusFilter('ALL');
    setSearch('');
    setSelectedGroupKey(null);
  };

  const singleKakomliSuffix = isSingleKakomliJurusan
    ? ` Jurusan: ${matchedKakomliJurusans[0].kode} — ${matchedKakomliJurusans[0].nama}.`
    : '';

  const headerSubtitle = isKakomliRole
    ? `Verifikasi tahap monitoring terlaksana sesuai kebijakan jurusan (${
        viewMode === 'DUDI' ? 'dikelompokkan per mitra DUDI' : 'dikelompokkan per rombel kelas'
      }).${singleKakomliSuffix}`
    : isStrictHubinWaitingKakomli
    ? 'Validasi Hubin hanya terbuka setelah tahap disetujui (ACC) oleh Kakomli masing-masing jurusan.'
    : isSuperAdmin
    ? 'Pantau progres monitoring per DUDI maupun per Kelas, kelola validasi berjenjang, atau lakukan bypass Kakomli bila diperlukan.'
    : 'Ringkasan status pelaksanaan & verifikasi monitoring PKL per DUDI dan per Kelas.';

  return (
    <div className="space-y-4">
      <PageHeader
        title={`Rekap & Verifikasi Monitoring ${viewMode === 'DUDI' ? 'Per DUDI' : 'Per Kelas'}`}
        subtitle={headerSubtitle}
        actions={
          <>
            {/* View Mode Segmented Switch: Per DUDI vs Per Kelas (h-9 uniform) */}
            <div
              className="h-9 inline-flex items-center p-0.5 rounded-lg bg-slate-100 border border-slate-200"
              role="tablist"
              aria-label="Mode Pengelompokan Rekap"
            >
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'DUDI'}
                onClick={() => {
                  setViewMode('DUDI');
                  setSelectedGroupKey(null);
                }}
                className={`h-full px-3 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
                  viewMode === 'DUDI'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Building2 className="w-3.5 h-3.5" />
                <span>Per DUDI</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'KELAS'}
                onClick={() => {
                  setViewMode('KELAS');
                  setSelectedGroupKey(null);
                }}
                className={`h-full px-3 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
                  viewMode === 'KELAS'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <GraduationCap className="w-3.5 h-3.5" />
                <span>Per Kelas</span>
              </button>
            </div>

            {isSuperAdmin && (
              <AppButton
                variant="secondary"
                icon={RefreshCw}
                iconClassName={loading || revalidating ? 'text-blue-600' : 'text-slate-500'}
                loading={loading || revalidating}
                loadingLabel="Menyegarkan..."
                spinIconWhenLoading
                disabled={batchSaving}
                iconOnlyOnMobile
                onClick={() => loadAllData(true)}
                title="Segarkan Data Rekap"
                aria-label="Segarkan Data"
              >
                Segarkan Data
              </AppButton>
            )}
          </>
        }
      />

      <TopProgressBar
        active={loading || revalidating || batchSaving || Boolean(savingId)}
        label="Menyinkronkan rekap monitoring dengan Cloud Server"
        className="rounded-full"
      />

      {/* Clean Search + Consolidated Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-2.5 sm:p-3 flex items-center gap-2">
        {!activeGroup ? (
          <>
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={
                  viewMode === 'DUDI'
                    ? 'Cari DUDI, pembimbing, atau nama/NIS siswa...'
                    : 'Cari kelas, wali kelas, DUDI, atau nama/NIS siswa...'
                }
                className="w-full h-9 pl-9 pr-8 bg-slate-50 border border-slate-200 rounded-lg text-xs sm:text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/25 focus:border-[#1D4ED8] focus:bg-white transition-colors placeholder:text-slate-400"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Bersihkan pencarian"
                  className="w-7 h-7 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 absolute right-1 top-1/2 -translate-y-1/2 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {hasActiveSearchOrFilter && (
              <AppButton
                variant="roseSoft"
                icon={RotateCcw}
                iconOnlyOnMobile
                onClick={handleResetRecapFilters}
                title="Reset pencarian dan semua filter"
                aria-label="Reset filter"
              >
                Reset
              </AppButton>
            )}

            <AppButton
              variant="secondary"
              active={activeFilterCount > 0}
              icon={Filter}
              iconOnlyOnMobile
              badge={activeFilterCount > 0 ? activeFilterCount : undefined}
              onClick={openRecapFilterModal}
              title="Filter Jurusan & Status Verifikasi"
              aria-label="Filter Data"
            >
              Filter
            </AppButton>
          </>
        ) : (
          <div className="flex-1 flex items-center justify-between gap-2">
            <AppButton
              variant="secondary"
              icon={ArrowLeft}
              className="bg-slate-50 hover:bg-slate-100 font-bold text-slate-800"
              onClick={() => setSelectedGroupKey(null)}
            >
              Kembali ke Daftar {viewMode === 'DUDI' ? 'DUDI' : 'Kelas'}
            </AppButton>
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-slate-500 hidden sm:inline">
                Menampilkan {activeGroup.students.length} siswa
                {viewMode === 'KELAS' && activeGroup.unplottedCount > 0
                  ? ` (${activeGroup.plottedCount} terplot · ${activeGroup.unplottedCount} belum terplot)`
                  : ''}
              </span>
              <AppButton
                variant="secondary"
                active={activeFilterCount > 0}
                icon={Filter}
                iconOnlyOnMobile
                badge={activeFilterCount > 0 ? activeFilterCount : undefined}
                onClick={openRecapFilterModal}
                title="Filter Jurusan & Status Verifikasi"
                aria-label="Filter Data"
              >
                Filter
              </AppButton>
            </div>
          </div>
        )}
      </div>

      {/* Loading State */}
      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 flex flex-col items-center justify-center gap-2.5 text-xs text-slate-500">
          <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
          <span>Memuat rekap monitoring dari Cloud Server...</span>
        </div>
      ) : !activeGroup ? (
        <RecapGroupGridView
          viewMode={viewMode}
          filteredGroups={filteredGroups}
          overviewMetrics={overviewMetrics}
          isKakomliRole={isKakomliRole}
          isStrictHubinWaitingKakomli={isStrictHubinWaitingKakomli}
          isSuperAdmin={isSuperAdmin}
          filterResetKey={`${viewMode}::${selectedJurusanKey}::${deferredSearch}::${statusFilter}`}
          onSelectGroup={handleSelectGroup}
        />
      ) : (
        <RecapMatrixTableView
          activeGroup={activeGroup}
          viewMode={viewMode}
          selectedStageNum={selectedStageNum}
          stageStats={stageStats}
          hubinEligibleTargets={hubinEligibleTargets}
          canVerifyKakomli={canVerifyKakomli}
          canVerifyHubin={canVerifyHubin}
          isSuperAdmin={isSuperAdmin}
          isStrictHubinWaitingKakomli={isStrictHubinWaitingKakomli}
          savingId={savingId}
          batchSaving={batchSaving}
          onSelectStageNum={setSelectedStageNum}
          onInspectTarget={setInspectTarget}
          onUpdateSingleVerification={handleUpdateSingleVerification}
          onBatchVerify={handleBatchVerify}
          onConfirmSuperAdminBypassSingle={confirmSuperAdminBypassSingle}
          onOpenConfirmModal={setConfirmModal}
        />
      )}

      <RecapStageInspectModal
        inspectTarget={inspectTarget}
        savingId={savingId}
        canVerifyKakomli={canVerifyKakomli}
        canVerifyHubin={canVerifyHubin}
        isSuperAdmin={isSuperAdmin}
        isStrictHubinWaitingKakomli={isStrictHubinWaitingKakomli}
        onClose={() => setInspectTarget(null)}
        onUpdateSingleVerification={handleUpdateSingleVerification}
        onConfirmSuperAdminBypassSingle={confirmSuperAdminBypassSingle}
        onOpenConfirmModal={setConfirmModal}
      />

      {/* Consolidated Filter Modal */}
      {isFilterModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[2px]"
          onClick={() => setIsFilterModalOpen(false)}
        >
          <div
            className="bg-white rounded-xl shadow-xl w-full max-w-md overflow-hidden border border-slate-200 flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 bg-blue-50 border border-blue-200 rounded-lg text-blue-600 flex items-center justify-center shrink-0">
                  <Filter className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900">Filter Rekap Monitoring</h3>
                  <p className="text-xs text-slate-500">
                    Saring berdasarkan kompetensi keahlian &amp; status verifikasi
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsFilterModalOpen(false)}
                className="w-8 h-8 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/80 flex items-center justify-center cursor-pointer"
                aria-label="Tutup modal filter"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Kompetensi Keahlian / Jurusan
                </label>
                {isSingleKakomliJurusan ? (
                  <div className="h-10 px-3 rounded-lg bg-indigo-50 border border-indigo-200 text-xs font-semibold text-indigo-900 flex items-center justify-between gap-2">
                    <span className="truncate">
                      {matchedKakomliJurusans[0].kode} — {matchedKakomliJurusans[0].nama}
                    </span>
                    <ShieldCheck className="w-4 h-4 text-indigo-600 shrink-0" />
                  </div>
                ) : isKakomliRole && matchedKakomliJurusans.length >= 2 ? (
                  <select
                    value={stagedJurusanKey}
                    onChange={(e) => setStagedJurusanKey(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                  >
                    <option value="ALL_ASSIGNED">
                      Semua Jurusan Ampuan ({matchedKakomliJurusans.length}:{' '}
                      {matchedKakomliJurusans.map((j) => j.kode || j.nama).join(', ')})
                    </option>
                    {matchedKakomliJurusans.map((j) => (
                      <option key={j.id} value={j.kode || j.id}>
                        {j.kode} — {j.nama}
                      </option>
                    ))}
                  </select>
                ) : (
                  <select
                    value={stagedJurusanKey}
                    onChange={(e) => setStagedJurusanKey(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                  >
                    <option value="ALL">Semua Kompetensi Keahlian</option>
                    {jurusanList.map((j) => (
                      <option key={j.id} value={j.kode || j.id}>
                        {j.kode} — {j.nama}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Status Verifikasi Monitoring
                </label>
                <select
                  value={stagedStatusFilter}
                  onChange={(e) => setStagedStatusFilter(e.target.value as StatusFilterType)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                >
                  <option value="ALL">Semua Status</option>
                  <option value="PENDING_KAKOMLI">Menunggu Verifikasi Kakomli</option>
                  <option value="PENDING_HUBIN">Menunggu Verifikasi Hubin / Waka</option>
                  <option value="ALL_VERIFIED">Terverifikasi Lengkap (Kakomli &amp; Hubin)</option>
                </select>
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setStagedJurusanKey(defaultJurusanKey);
                  setStagedStatusFilter('ALL');
                  setSelectedJurusanKey(defaultJurusanKey);
                  setStatusFilter('ALL');
                  setSelectedGroupKey(null);
                  setIsFilterModalOpen(false);
                }}
                className="h-9 inline-flex items-center gap-1.5 px-3 text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 rounded-lg transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Filter</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsFilterModalOpen(false)}
                  className="h-9 px-4 border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  Tutup
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (stagedJurusanKey !== selectedJurusanKey) {
                      setSelectedGroupKey(null);
                    }
                    setSelectedJurusanKey(stagedJurusanKey);
                    setStatusFilter(stagedStatusFilter);
                    setIsFilterModalOpen(false);
                  }}
                  className="h-9 inline-flex items-center gap-1.5 px-5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>Terapkan Filter</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal */}
      <AppleConfirmModal
        isOpen={confirmModal.isOpen}
        loading={confirmLoading || batchSaving}
        onClose={() =>
          !confirmLoading &&
          !batchSaving &&
          setConfirmModal((prev) => ({ ...prev, isOpen: false }))
        }
        onConfirm={async () => {
          if (confirmLoading) return;
          setConfirmLoading(true);
          try {
            await confirmModal.onConfirm();
            setConfirmModal((prev) => ({ ...prev, isOpen: false }));
          } finally {
            setConfirmLoading(false);
          }
        }}
        title={confirmModal.title}
        description={confirmModal.description}
        sheetName="Monitoring_5_Tahap"
        variant={confirmModal.variant}
        confirmText={confirmModal.confirmText}
      />
    </div>
  );
};
