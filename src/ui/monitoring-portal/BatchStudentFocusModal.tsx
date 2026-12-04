import React, { useEffect, useState } from 'react';
import {
  Award,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  FileCheck2,
  Lock,
  MessageSquarePlus,
  Mic,
  MicOff,
  Minus,
  Pencil,
  Plus,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  MonitoringStageControl,
  PenarikanJurnalStatus,
  PenarikanSertifikatStatus,
} from '../../core/types/schema';
import {
  calculateEqualWeightedAverage,
  formatRangePair,
  getPredikatFromScore,
  getPreviousEnabledStage,
  getStageValueByNumber,
  normalizeMonitoringVerificationStatus,
  resolveMonitoringStagePolicy,
} from '../../core/utils/monitoringHelpers';
import { formatNisVisual } from '../../core/utils/nisHelpers';
import { appendVoiceTranscript } from '../../hooks/useVoiceDictation';
import { Format0701InspectionSection } from './Format0701InspectionSection';
import { SignaturePadInput } from './SignaturePadInput';
import { TeacherGradeWizardModal } from './TeacherGradeWizardModal';
import {
  CATATAN_QUICK_PRESETS,
  DEFAULT_DRAFT,
  PENARIKAN_CATATAN_PRESETS,
  getStudentKey,
  type GradeScoresDraft,
  type StudentStageDraft,
} from './types';

const JURNAL_OPTIONS: Array<{ value: PenarikanJurnalStatus; label: string }> = [
  { value: 'Sudah Disahkan', label: 'Sudah Disahkan' },
  { value: 'Belum Lengkap', label: 'Belum Lengkap' },
];

const SERTIFIKAT_OPTIONS: Array<{ value: PenarikanSertifikatStatus; label: string }> = [
  { value: 'Sudah Diterima', label: 'Sudah Diterima' },
  { value: 'Diproses Sekolah', label: 'Diproses Sekolah' },
  { value: 'Belum Ada', label: 'Belum Ada' },
];

interface BatchStudentFocusModalProps {
  isOpen: boolean;
  dudiStudents: any[];
  activeStudentKey: string | null;
  activeStageNum: number;
  stageControl: MonitoringStageControl;
  issuedStages: number[];
  draftsByKey: Record<string, StudentStageDraft>;
  batchSelectedKeys: string[];
  editUnlockedKeys: Record<string, boolean>;
  gradeEditDrafts: Record<string, GradeScoresDraft>;
  editingGradeByStudent: Record<string, boolean>;
  savingGradeEdit: boolean;
  selectedDudi: any;
  dudiPemimpin: string;
  dudiPic: string;
  dudiTelp: string;
  dudiHariMulai: string;
  dudiHariSelesai: string;
  dudiJamMulai: string;
  dudiJamSelesai: string;
  onVerifiedDudiPic: (nextPic: string) => void;
  onClose: () => void;
  onChangeFocusStudent: (stuKey: string) => void;
  onToggleBatchStudent: (stuKey: string) => void;
  onUpdateStudentDraft: (stuKey: string, patch: Partial<StudentStageDraft>) => void;
  onApplyStudentStandard: (stuKey: string) => void;
  onRequestUnlockStudentEdit: (stu: any, idx: number) => void;
  onStartEditGrade: (stu: any, stuKey: string) => void;
  onCancelEditGrade: (stuKey: string) => void;
  onUpdateGradeEditDraft: (
    stuKey: string,
    base: GradeScoresDraft,
    patch: Partial<GradeScoresDraft>
  ) => void;
  onSaveEditedGrades: (
    stu: any,
    idx: number,
    stuKey: string,
    overrideScores?: GradeScoresDraft
  ) => Promise<void> | void;
  voiceSupported: boolean;
  voiceActiveFieldId: string | null;
  voiceInterimText: string;
  voiceError: string;
  onToggleVoice: (fieldId: string, onFinal: (spoken: string) => void) => void;
}

export const BatchStudentFocusModal: React.FC<BatchStudentFocusModalProps> = ({
  isOpen,
  dudiStudents,
  activeStudentKey,
  activeStageNum,
  stageControl,
  issuedStages,
  draftsByKey,
  batchSelectedKeys,
  editUnlockedKeys,
  gradeEditDrafts,
  editingGradeByStudent: _editingGradeByStudent,
  savingGradeEdit,
  selectedDudi,
  dudiPemimpin,
  dudiPic,
  dudiTelp,
  dudiHariMulai,
  dudiHariSelesai,
  dudiJamMulai,
  dudiJamSelesai,
  onVerifiedDudiPic,
  onClose,
  onChangeFocusStudent,
  onToggleBatchStudent,
  onUpdateStudentDraft,
  onApplyStudentStandard,
  onRequestUnlockStudentEdit,
  onStartEditGrade,
  onCancelEditGrade: _onCancelEditGrade,
  onUpdateGradeEditDraft: _onUpdateGradeEditDraft,
  onSaveEditedGrades,
  voiceSupported,
  voiceActiveFieldId,
  voiceInterimText,
  voiceError,
  onToggleVoice,
}) => {
  const [showCatatanEditor, setShowCatatanEditor] = useState(false);
  const [gradeWizardMode, setGradeWizardMode] = useState<'initial' | 'edit' | null>(null);

  const currentIndex = activeStudentKey
    ? dudiStudents.findIndex((s, i) => getStudentKey(s, i) === activeStudentKey)
    : -1;
  const stu = currentIndex >= 0 ? dudiStudents[currentIndex] : null;
  const stuKey = stu && activeStudentKey ? activeStudentKey : '';
  const draft: StudentStageDraft =
    (stuKey && draftsByKey[`${stuKey}::${activeStageNum}`]) || DEFAULT_DRAFT;

  useEffect(() => {
    if (!isOpen || !stuKey) {
      setGradeWizardMode(null);
      return;
    }
    const hasNote = Boolean(draft.catatanPerkembangan && draft.catatanPerkembangan.trim().length > 0);
    setShowCatatanEditor(hasNote || voiceActiveFieldId === `catatan_${stuKey}`);
    setGradeWizardMode(null);
  }, [isOpen, stuKey, activeStageNum]);

  if (!isOpen || !stu || !stuKey) return null;

  const stuPolicy = stu.stagePolicy || resolveMonitoringStagePolicy(stageControl, stu.jurusan);
  const isEnabled = stuPolicy.enabledStages.includes(activeStageNum);
  const isGlobalUnlocked = isEnabled && stuPolicy.unlockedStages.includes(activeStageNum);
  const isLetterIssued =
    stageControl.requireIssuedLetter === false || issuedStages.includes(activeStageNum);
  const prevStage = getPreviousEnabledStage(stuPolicy.enabledStages, activeStageNum);
  const completedArr: number[] = Array.isArray(stu.completedStages) ? stu.completedStages : [];
  const isSequentialLocked =
    isGlobalUnlocked &&
    isLetterIssued &&
    stageControl.requireSequential &&
    prevStage !== null &&
    !completedArr.includes(prevStage);
  const isCompleted = completedArr.includes(activeStageNum);
  const isEditUnlocked = Boolean(editUnlockedKeys[`${stuKey}::${activeStageNum}`]);
  const isEditable =
    isGlobalUnlocked && isLetterIssued && !isSequentialLocked && (!isCompleted || isEditUnlocked);
  const isReadOnlyStudent = !isEditable;
  const isChecked = isEditable && batchSelectedKeys.includes(stuKey);

  const stageLog = stu.stageLogs?.[activeStageNum];
  const normStatus = isCompleted
    ? normalizeMonitoringVerificationStatus(stageLog?.status)
    : 'Belum Terlaksana';

  const isWithdrawalStage = activeStageNum === 8;
  const alreadyHasGrade = Boolean(stu.hasSubmittedGrades);
  const canInputGradeThisStage =
    !alreadyHasGrade && (isWithdrawalStage || activeStageNum >= stuPolicy.gradeStage);
  const showGradeInputs =
    canInputGradeThisStage && (isWithdrawalStage || draft.nilaiPklMuncul === true);
  const rataRataNilai = calculateEqualWeightedAverage(
    draft.nilaiK3lh,
    draft.nilaiSoftskill,
    draft.nilaiKompetensiTeknis,
    draft.nilaiAlurBisnis
  );
  const predikatNilai = getPredikatFromScore(rataRataNilai);

  const baseEditDraft: GradeScoresDraft = gradeEditDrafts[stuKey] || {
    nilaiK3lh: Number(stu.submittedGradeSummary?.k3lh ?? 0) || 0,
    nilaiSoftskill: Number(stu.submittedGradeSummary?.softskill ?? 0) || 0,
    nilaiKompetensiTeknis: Number(stu.submittedGradeSummary?.teknis ?? 0) || 0,
    nilaiAlurBisnis: Number(stu.submittedGradeSummary?.alurBisnis ?? 0) || 0,
  };

  const needsWithdrawalBerkas =
    isWithdrawalStage && (!draft.jurnalStatus || !draft.sertifikatStatus);
  const needsChecklist = isWithdrawalStage
    ? needsWithdrawalBerkas
    : !draft.bukuLaporan || !draft.aktivitasDp || !draft.aktivitasMt || !draft.aktivitasKrt;
  const needsTtd =
    stageControl.requireStudentSignature === true &&
    (!draft.ttdSiswa || !draft.ttdSiswa.startsWith('svgpath:'));
  const needsGradeDecision =
    !isWithdrawalStage &&
    activeStageNum === stuPolicy.gradeStage &&
    !alreadyHasGrade &&
    draft.nilaiPklMuncul === null;
  const needsGradeScores =
    canInputGradeThisStage &&
    (isWithdrawalStage || draft.nilaiPklMuncul === true) &&
    [
      draft.nilaiK3lh,
      draft.nilaiSoftskill,
      draft.nilaiKompetensiTeknis,
      draft.nilaiAlurBisnis,
    ].some((v) => !Number.isFinite(v) || v < 1 || v > 100);
  const isStudentReady =
    isEditable && !needsChecklist && !needsTtd && !needsGradeDecision && !needsGradeScores;

  const prevKey =
    currentIndex > 0 ? getStudentKey(dudiStudents[currentIndex - 1], currentIndex - 1) : null;
  const nextKey =
    currentIndex < dudiStudents.length - 1
      ? getStudentKey(dudiStudents[currentIndex + 1], currentIndex + 1)
      : null;

  return (
    <div
      className="fixed inset-0 z-[75] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Detail Monitoring ${stu.nama}`}
        className="bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg max-h-[92dvh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-3.5 py-2.5 sm:px-4 sm:py-3 border-b border-slate-200 bg-slate-50 flex items-start justify-between gap-2 shrink-0">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-200/80 text-slate-700 tabular-nums">
                {currentIndex + 1}/{dudiStudents.length}
              </span>
              <span className="text-[10px] font-bold text-blue-700">
                {getStageValueByNumber(activeStageNum)}
              </span>
              {isStudentReady ? (
                <span className="px-1.5 py-0.5 rounded bg-emerald-100 border border-emerald-200 text-[10px] font-bold text-emerald-800">
                  Siap Simpan
                </span>
              ) : isCompleted && !isEditUnlocked ? (
                <span className="px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[10px] font-bold text-emerald-700">
                  {normStatus === 'Tervalidasi Hubin' ? 'Tervalidasi Hubin' : 'Tersimpan'}
                </span>
              ) : isEditUnlocked ? (
                <span className="px-1.5 py-0.5 rounded bg-blue-100 border border-blue-200 text-[10px] font-bold text-blue-800">
                  Mode Edit
                </span>
              ) : isEditable ? (
                <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-[10px] font-bold text-amber-800">
                  Belum Lengkap
                </span>
              ) : (
                <span className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-[10px] font-semibold text-slate-600 inline-flex items-center gap-1">
                  <Lock className="w-2.5 h-2.5" />
                  <span>Terkunci</span>
                </span>
              )}
            </div>
            <h4 className="text-sm font-bold text-slate-900 truncate mt-0.5">{stu.nama}</h4>
            <p className="text-[11px] text-slate-500 font-mono tabular-nums truncate">
              NIS: {formatNisVisual(stu.nis)} · {stu.kelas}
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {isEditable && (
              <label className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isChecked}
                  onChange={() => onToggleBatchStudent(stuKey)}
                  className="rounded text-blue-600 focus:ring-blue-500 w-3.5 h-3.5 cursor-pointer"
                />
                <span>Ikut Simpan</span>
              </label>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup form siswa"
              className="min-w-[34px] min-h-[34px] rounded-full hover:bg-slate-200/80 flex items-center justify-center text-slate-500 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="p-3.5 sm:p-4 overflow-y-auto flex-1 space-y-3 bg-slate-50/50">
          {isReadOnlyStudent && (
            <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-amber-900">
              <span className="font-semibold">
                {isCompleted && isGlobalUnlocked && isLetterIssued
                  ? 'Data siswa pada tahap ini sudah tersimpan (Baca-Saja).'
                  : !isGlobalUnlocked
                  ? 'Tahap dikunci Admin (Baca-Saja).'
                  : !isLetterIssued
                  ? 'Surat tahap ini belum terbit (Baca-Saja).'
                  : `Selesaikan Tahap ${prevStage ?? activeStageNum - 1} terlebih dahulu.`}
              </span>
              {isCompleted && !isEditUnlocked && isGlobalUnlocked && isLetterIssued && (
                <button
                  type="button"
                  onClick={() => onRequestUnlockStudentEdit(stu, currentIndex)}
                  className="px-2.5 py-1 rounded-lg bg-white border border-blue-300 text-blue-700 font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                >
                  <Pencil className="w-3 h-3" />
                  <span>Edit Data</span>
                </button>
              )}
            </div>
          )}

          {isWithdrawalStage ? (
            <>
              {/* Kelengkapan Berkas Akhir PKL (Stage 8 Penarikan) */}
              <div className="p-3 bg-white border border-slate-200 rounded-xl space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                    <FileCheck2 className="w-4 h-4 text-blue-600 shrink-0" />
                    <span>Kelengkapan Berkas Akhir PKL *</span>
                  </div>
                  {!isReadOnlyStudent && (
                    <button
                      type="button"
                      onClick={() => onApplyStudentStandard(stuKey)}
                      className="min-h-[30px] px-2.5 py-1 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <Sparkles className="w-3 h-3 shrink-0" />
                      <span>Lengkap Semua</span>
                    </button>
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold text-slate-700">
                    1. Buku Jurnal / Laporan PKL
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {JURNAL_OPTIONS.map((opt) => {
                      const isSelected = draft.jurnalStatus === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          disabled={isReadOnlyStudent}
                          onClick={() => onUpdateStudentDraft(stuKey, { jurnalStatus: opt.value })}
                          className={`min-h-[38px] px-2.5 py-1.5 rounded-xl border text-xs font-bold transition-all cursor-pointer disabled:opacity-50 ${
                            isSelected
                              ? opt.value === 'Sudah Disahkan'
                                ? 'border-emerald-600 bg-emerald-600 text-white'
                                : 'border-amber-500 bg-amber-500 text-white'
                              : 'border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold text-slate-700">
                    2. Sertifikat / Surat Keterangan PKL
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                    {SERTIFIKAT_OPTIONS.map((opt) => {
                      const isSelected = draft.sertifikatStatus === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          disabled={isReadOnlyStudent}
                          onClick={() =>
                            onUpdateStudentDraft(stuKey, { sertifikatStatus: opt.value })
                          }
                          className={`min-h-[38px] px-2.5 py-1.5 rounded-xl border text-xs font-bold transition-all cursor-pointer disabled:opacity-50 ${
                            isSelected
                              ? opt.value === 'Sudah Diterima'
                                ? 'border-emerald-600 bg-emerald-600 text-white'
                                : opt.value === 'Diproses Sekolah'
                                ? 'border-blue-600 bg-blue-600 text-white'
                                : 'border-slate-700 bg-slate-700 text-white'
                              : 'border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {stageControl.requireStudentSignature === true && (
                <div className="p-3 bg-white border border-slate-200 rounded-xl">
                  <SignaturePadInput
                    value={draft.ttdSiswa}
                    studentName={stu.nama}
                    disabled={isReadOnlyStudent}
                    onChange={(nextSvg) => onUpdateStudentDraft(stuKey, { ttdSiswa: nextSvg })}
                  />
                </div>
              )}
            </>
          ) : (
            <>
              {/* Compact 3-Col Single-Row Absensi (Sakit, Izin, Alpha) */}
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                  <ClipboardCheck className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                  <span>Absensi (Hari)</span>
                </div>
                <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                  {(
                    [
                      { key: 'sakit', label: 'Sakit', accent: 'text-amber-700' },
                      { key: 'izin', label: 'Izin', accent: 'text-blue-700' },
                      { key: 'alpha', label: 'Alpha', accent: 'text-rose-700' },
                    ] as const
                  ).map((item) => {
                    const val = draft[item.key];
                    return (
                      <div
                        key={item.key}
                        className="p-2 bg-white border border-slate-200 rounded-xl space-y-1"
                      >
                        <div className={`text-[11px] font-bold text-center ${item.accent}`}>
                          {item.label}
                        </div>
                        <div className="flex items-center justify-between gap-1">
                          <button
                            type="button"
                            disabled={isReadOnlyStudent}
                            aria-label={`Kurangi ${item.label} ${stu.nama}`}
                            onClick={() =>
                              onUpdateStudentDraft(stuKey, {
                                [item.key]: Math.max(0, val - 1),
                              })
                            }
                            className="w-8 h-8 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 flex items-center justify-center cursor-pointer disabled:opacity-50 shrink-0"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <input
                            type="number"
                            inputMode="numeric"
                            min={0}
                            max={90}
                            disabled={isReadOnlyStudent}
                            aria-label={`${item.label} ${stu.nama}`}
                            value={val}
                            onChange={(e) => {
                              const parsed = Math.max(
                                0,
                                Math.min(90, Math.round(Number(e.target.value) || 0))
                              );
                              onUpdateStudentDraft(stuKey, { [item.key]: parsed });
                            }}
                            className="w-full min-w-0 h-8 text-center font-mono tabular-nums text-xs font-bold text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-100 disabled:text-slate-500"
                          />
                          <button
                            type="button"
                            disabled={isReadOnlyStudent}
                            aria-label={`Tambah ${item.label} ${stu.nama}`}
                            onClick={() =>
                              onUpdateStudentDraft(stuKey, {
                                [item.key]: Math.min(90, val + 1),
                              })
                            }
                            className="w-8 h-8 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 flex items-center justify-center cursor-pointer disabled:opacity-50 shrink-0"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {stageControl.requireStudentSignature === true && (
                  <SignaturePadInput
                    value={draft.ttdSiswa}
                    studentName={stu.nama}
                    disabled={isReadOnlyStudent}
                    onChange={(nextSvg) => onUpdateStudentDraft(stuKey, { ttdSiswa: nextSvg })}
                  />
                )}
              </div>

              {/* Ceklist Buku Laporan & Sikap */}
              <Format0701InspectionSection
                bukuLaporan={draft.bukuLaporan}
                aktivitasDp={draft.aktivitasDp}
                aktivitasMt={draft.aktivitasMt}
                aktivitasKrt={draft.aktivitasKrt}
                disabled={isReadOnlyStudent}
                onApplyStandardAll={() => onApplyStudentStandard(stuKey)}
                onChangeBukuLaporan={(val) => onUpdateStudentDraft(stuKey, { bukuLaporan: val })}
                onChangeAktivitas={(field, val) => onUpdateStudentDraft(stuKey, { [field]: val })}
              />
            </>
          )}

          {/* Nilai PKL (2-Step Wizard: Konfirmasi DUDI & Instruktur -> Input Nilai) */}
          {alreadyHasGrade ? (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl space-y-2 text-xs text-emerald-900">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-bold text-emerald-900">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Nilai PKL Tersimpan</span>
                </div>
                <div className="flex items-center gap-2">
                  {stu.submittedGradeSummary?.rataRata ? (
                    <span className="font-mono tabular-nums font-bold text-emerald-800">
                      Rata-rata: {stu.submittedGradeSummary.rataRata}
                    </span>
                  ) : null}
                  {!isReadOnlyStudent && (
                    <button
                      type="button"
                      onClick={() => {
                        onStartEditGrade(stu, stuKey);
                        setGradeWizardMode('edit');
                      }}
                      className="min-h-[30px] px-2.5 py-1 rounded-lg bg-white border border-emerald-300 hover:bg-emerald-100 text-emerald-800 font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>Edit Nilai</span>
                    </button>
                  )}
                </div>
              </div>

              {stu.submittedGradeSummary?.k3lh !== null &&
                stu.submittedGradeSummary?.k3lh !== undefined && (
                  <div className="grid grid-cols-4 gap-1.5 font-mono tabular-nums text-[11px]">
                    <div className="p-1.5 bg-white/80 rounded-lg border border-emerald-200/70">
                      <span className="text-slate-500 block font-sans text-[10px]">K3LH</span>
                      <b>{stu.submittedGradeSummary.k3lh}</b>
                    </div>
                    <div className="p-1.5 bg-white/80 rounded-lg border border-emerald-200/70">
                      <span className="text-slate-500 block font-sans text-[10px]">Softskills</span>
                      <b>{stu.submittedGradeSummary.softskill}</b>
                    </div>
                    <div className="p-1.5 bg-white/80 rounded-lg border border-emerald-200/70">
                      <span className="text-slate-500 block font-sans text-[10px]">Hardskills</span>
                      <b>{stu.submittedGradeSummary.teknis}</b>
                    </div>
                    <div className="p-1.5 bg-white/80 rounded-lg border border-emerald-200/70">
                      <span className="text-slate-500 block font-sans text-[10px]">Alur Bisnis</span>
                      <b>{stu.submittedGradeSummary.alurBisnis}</b>
                    </div>
                  </div>
                )}
            </div>
          ) : (
            canInputGradeThisStage && (
              <div className="p-3 bg-white border border-slate-200 rounded-xl space-y-2.5">
                {isWithdrawalStage ? (
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                      <Award className="w-4 h-4 text-blue-600 shrink-0" />
                      <span>Nilai Final PKL (Wajib Diisi Sebelum Penarikan) *</span>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Konfirmasi Nama DUDI &amp; Pembimbing DUDI terlebih dahulu, lalu lengkapi keempat komponen nilai PKL (1–100).
                    </p>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                      <Award className="w-4 h-4 text-blue-600 shrink-0" />
                      <span>Apakah nilai PKL sudah muncul?</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 pt-0.5">
                      <button
                        type="button"
                        disabled={isReadOnlyStudent}
                        onClick={() => onUpdateStudentDraft(stuKey, { nilaiPklMuncul: false })}
                        className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-bold transition-all cursor-pointer disabled:opacity-50 ${
                          draft.nilaiPklMuncul === false
                            ? 'border-slate-800 bg-slate-800 text-white'
                            : 'border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        Belum Muncul
                      </button>
                      <button
                        type="button"
                        disabled={isReadOnlyStudent}
                        onClick={() => {
                          onUpdateStudentDraft(stuKey, { nilaiPklMuncul: true });
                          setGradeWizardMode('initial');
                        }}
                        className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-bold transition-all cursor-pointer disabled:opacity-50 ${
                          draft.nilaiPklMuncul === true
                            ? 'border-blue-600 bg-blue-600 text-white'
                            : 'border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        Ya, Sudah Muncul
                      </button>
                    </div>
                  </div>
                )}

                {showGradeInputs && (
                  <div className="p-2.5 rounded-xl border border-blue-200 bg-blue-50/60 space-y-2">
                    {!needsGradeScores ? (
                      <>
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-bold text-blue-950">
                            Rata-rata: {rataRataNilai} ({predikatNilai})
                          </span>
                          {!isReadOnlyStudent && (
                            <button
                              type="button"
                              onClick={() => setGradeWizardMode('initial')}
                              className="px-2.5 py-1 rounded-lg bg-white border border-blue-300 hover:bg-blue-100 text-blue-700 font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" />
                              <span>Ubah Nilai</span>
                            </button>
                          )}
                        </div>
                        <div className="grid grid-cols-4 gap-1.5 font-mono tabular-nums text-[11px]">
                          <div className="p-1.5 bg-white rounded-lg border border-blue-200/70">
                            <span className="text-slate-500 block font-sans text-[10px]">K3LH</span>
                            <b>{draft.nilaiK3lh}</b>
                          </div>
                          <div className="p-1.5 bg-white rounded-lg border border-blue-200/70">
                            <span className="text-slate-500 block font-sans text-[10px]">Softskills</span>
                            <b>{draft.nilaiSoftskill}</b>
                          </div>
                          <div className="p-1.5 bg-white rounded-lg border border-blue-200/70">
                            <span className="text-slate-500 block font-sans text-[10px]">Hardskills</span>
                            <b>{draft.nilaiKompetensiTeknis}</b>
                          </div>
                          <div className="p-1.5 bg-white rounded-lg border border-blue-200/70">
                            <span className="text-slate-500 block font-sans text-[10px]">Alur Bisnis</span>
                            <b>{draft.nilaiAlurBisnis}</b>
                          </div>
                        </div>
                      </>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-blue-900">
                          Klik tombol di samping untuk verifikasi instruktur &amp; isi 4 nilai PKL.
                        </span>
                        {!isReadOnlyStudent && (
                          <button
                            type="button"
                            onClick={() => setGradeWizardMode('initial')}
                            className="min-h-[34px] px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Award className="w-3.5 h-3.5" />
                            <span>Input Nilai PKL</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )
          )}

          {/* Collapsible Catatan Siswa (Opsional) */}
          {!showCatatanEditor ? (
            <button
              type="button"
              onClick={() => setShowCatatanEditor(true)}
              className="w-full min-h-[38px] px-3 py-2 rounded-xl border border-dashed border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-600 inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <MessageSquarePlus className="w-3.5 h-3.5 text-blue-600" />
              <span>
                {isReadOnlyStudent
                  ? 'Tidak Ada Catatan Siswa'
                  : 'Tambah Catatan / Dikte Suara (Opsional)'}
              </span>
            </button>
          ) : (
            <div className="p-3 bg-white border border-slate-200 rounded-xl space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-700">
                  Catatan Siswa (Opsional)
                </label>
                {!isReadOnlyStudent && (
                  <button
                    type="button"
                    onClick={() =>
                      onToggleVoice(`catatan_${stuKey}`, (spoken) =>
                        onUpdateStudentDraft(stuKey, {
                          catatanPerkembangan: appendVoiceTranscript(
                            draft.catatanPerkembangan,
                            spoken
                          ),
                        })
                      )
                    }
                    title={
                      voiceSupported
                        ? 'Dikte catatan dengan suara Bahasa Indonesia'
                        : 'Browser tidak mendukung dikte suara'
                    }
                    className={`min-h-[30px] px-2.5 py-1 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                      voiceActiveFieldId === `catatan_${stuKey}`
                        ? 'border-rose-500 bg-rose-600 text-white animate-pulse'
                        : 'border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700'
                    }`}
                  >
                    {voiceActiveFieldId === `catatan_${stuKey}` ? (
                      <>
                        <MicOff className="w-3 h-3" />
                        <span>Stop Dikte</span>
                      </>
                    ) : (
                      <>
                        <Mic className="w-3 h-3" />
                        <span>Dikte Suara</span>
                      </>
                    )}
                  </button>
                )}
              </div>

              {voiceActiveFieldId === `catatan_${stuKey}` && (
                <p className="text-[11px] font-medium text-rose-700 flex items-center gap-1.5 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5">
                  <span className="w-2 h-2 rounded-full bg-rose-600 animate-ping shrink-0" />
                  <span>
                    {voiceInterimText
                      ? `Mendengarkan: "${voiceInterimText}"`
                      : 'Silakan ucapkan catatan siswa...'}
                  </span>
                </p>
              )}

              {voiceActiveFieldId === `catatan_${stuKey}` && voiceError && (
                <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                  {voiceError}
                </p>
              )}

              <textarea
                rows={2}
                disabled={isReadOnlyStudent}
                value={draft.catatanPerkembangan}
                onChange={(e) =>
                  onUpdateStudentDraft(stuKey, { catatanPerkembangan: e.target.value })
                }
                placeholder="Catatan kondisi siswa atau kendala lapangan (opsional)..."
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white disabled:bg-slate-100 disabled:text-slate-500"
              />

              {!isReadOnlyStudent && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {(isWithdrawalStage ? PENARIKAN_CATATAN_PRESETS : CATATAN_QUICK_PRESETS).map(
                    (preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() =>
                          onUpdateStudentDraft(stuKey, {
                            catatanPerkembangan: appendVoiceTranscript(
                              draft.catatanPerkembangan,
                              preset
                            ),
                          })
                        }
                        className="px-2 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[10px] font-medium text-slate-700 cursor-pointer text-left"
                      >
                        + {preset}
                      </button>
                    )
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Sticky Modal Footer: Prev / Next Student + Done */}
        <div className="px-3.5 py-2.5 sm:px-4 sm:py-3 border-t border-slate-200 bg-white flex items-center justify-between gap-2 pb-[max(0.65rem,env(safe-area-inset-bottom))] shrink-0">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={!prevKey}
              onClick={() => prevKey && onChangeFocusStudent(prevKey)}
              className="min-h-[38px] px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-semibold text-xs inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <ChevronLeft className="w-4 h-4" />
              <span className="hidden sm:inline">Sebelumnya</span>
            </button>
            <button
              type="button"
              disabled={!nextKey}
              onClick={() => nextKey && onChangeFocusStudent(nextKey)}
              className="min-h-[38px] px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-semibold text-xs inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <span>Berikutnya</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] px-4 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs cursor-pointer"
          >
            Selesai
          </button>
        </div>
      </div>

      <TeacherGradeWizardModal
        isOpen={Boolean(gradeWizardMode)}
        mode={gradeWizardMode || 'initial'}
        studentName={stu.nama}
        studentNis={stu.nis}
        studentKelas={stu.kelas || '-'}
        dudiId={selectedDudi?.id || ''}
        dudiNama={selectedDudi?.nama || '-'}
        dudiAlamat={selectedDudi?.alamat || ''}
        dudiPemimpin={dudiPemimpin}
        dudiPic={dudiPic}
        dudiTelp={dudiTelp}
        dudiHariKerja={formatRangePair(dudiHariMulai, dudiHariSelesai)}
        dudiJamKerja={formatRangePair(dudiJamMulai, dudiJamSelesai)}
        initialScores={
          gradeWizardMode === 'edit'
            ? baseEditDraft
            : {
                nilaiK3lh: draft.nilaiK3lh,
                nilaiSoftskill: draft.nilaiSoftskill,
                nilaiKompetensiTeknis: draft.nilaiKompetensiTeknis,
                nilaiAlurBisnis: draft.nilaiAlurBisnis,
              }
        }
        saving={savingGradeEdit}
        onClose={() => setGradeWizardMode(null)}
        onVerifiedDudiPic={onVerifiedDudiPic}
        onSubmitScores={async (submittedScores) => {
          if (gradeWizardMode === 'edit') {
            await onSaveEditedGrades(stu, currentIndex, stuKey, submittedScores);
            setGradeWizardMode(null);
            return;
          }
          onUpdateStudentDraft(stuKey, {
            ...(isWithdrawalStage ? {} : { nilaiPklMuncul: true }),
            nilaiK3lh: submittedScores.nilaiK3lh,
            nilaiSoftskill: submittedScores.nilaiSoftskill,
            nilaiKompetensiTeknis: submittedScores.nilaiKompetensiTeknis,
            nilaiAlurBisnis: submittedScores.nilaiAlurBisnis,
          });
          setGradeWizardMode(null);
        }}
      />
    </div>
  );
};
