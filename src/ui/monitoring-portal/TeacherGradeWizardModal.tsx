import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Award,
  Building2,
  CheckCircle2,
  Loader2,
  Save,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import { PublicPortalClient } from '../../core/PublicPortalClient';
import {
  calculateEqualWeightedAverage,
  getPredikatFromScore,
} from '../../core/utils/monitoringHelpers';
import { formatNisVisual } from '../../core/utils/nisHelpers';
import { GradeScoreEditorGrid } from './GradeScoreEditorGrid';
import type { GradeScoresDraft } from './types';

interface TeacherGradeWizardModalProps {
  isOpen: boolean;
  mode: 'initial' | 'edit';
  studentName: string;
  studentNis: string;
  studentKelas: string;
  dudiId: string;
  dudiNama: string;
  dudiAlamat?: string;
  dudiPemimpin?: string;
  dudiPic: string;
  dudiTelp?: string;
  dudiHariKerja?: string;
  dudiJamKerja?: string;
  initialScores: GradeScoresDraft;
  saving?: boolean;
  onClose: () => void;
  onVerifiedDudiPic: (nextPic: string) => void;
  onSubmitScores: (scores: GradeScoresDraft) => Promise<void> | void;
}

export const TeacherGradeWizardModal: React.FC<TeacherGradeWizardModalProps> = ({
  isOpen,
  mode,
  studentName,
  studentNis,
  studentKelas,
  dudiId,
  dudiNama,
  dudiAlamat,
  dudiPemimpin,
  dudiPic,
  dudiTelp,
  dudiHariKerja,
  dudiJamKerja,
  initialScores,
  saving = false,
  onClose,
  onVerifiedDudiPic,
  onSubmitScores,
}) => {
  const [step, setStep] = useState<1 | 2>(1);
  const [picInput, setPicInput] = useState('');
  const [spellingConfirmed, setSpellingConfirmed] = useState(false);
  const [confirmingDudi, setConfirmingDudi] = useState(false);
  const [wizardError, setWizardError] = useState('');
  const [scores, setScores] = useState<GradeScoresDraft>(initialScores);

  useEffect(() => {
    if (!isOpen) return;
    setStep(1);
    const cleanPic = String(dudiPic || '').trim();
    setPicInput(cleanPic && cleanPic !== '-' ? cleanPic : '');
    setSpellingConfirmed(false);
    setConfirmingDudi(false);
    setWizardError('');
    setScores({
      nilaiK3lh: Number(initialScores.nilaiK3lh || 0),
      nilaiSoftskill: Number(initialScores.nilaiSoftskill || 0),
      nilaiKompetensiTeknis: Number(initialScores.nilaiKompetensiTeknis || 0),
      nilaiAlurBisnis: Number(initialScores.nilaiAlurBisnis || 0),
    });
  }, [isOpen, studentNis, mode]);

  if (!isOpen) return null;

  const rataRata = calculateEqualWeightedAverage(
    scores.nilaiK3lh,
    scores.nilaiSoftskill,
    scores.nilaiKompetensiTeknis,
    scores.nilaiAlurBisnis
  );
  const predikat = getPredikatFromScore(rataRata);

  const handleConfirmStep1 = async () => {
    const cleanPic = picInput.trim();
    if (!cleanPic || cleanPic === '-') {
      setWizardError('Nama Pembimbing / Instruktur DUDI wajib diisi terlebih dahulu.');
      return;
    }
    if (!spellingConfirmed) {
      setWizardError(
        'Centang konfirmasi kebenaran Nama DUDI dan ejaan Nama Pembimbing DUDI sebelum melanjutkan.'
      );
      return;
    }

    setWizardError('');
    const currentNormalizedPic = String(dudiPic || '').trim();
    const picChangedOrMissing =
      !currentNormalizedPic || currentNormalizedPic === '-' || cleanPic !== currentNormalizedPic;

    if (picChangedOrMissing) {
      setConfirmingDudi(true);
      try {
        await PublicPortalClient.saveDudiContactVerification({
          dudi_id: dudiId,
          nama_dudi: dudiNama,
          alamat_dudi: dudiAlamat,
          nama_pemimpin: dudiPemimpin,
          nama_pic: cleanPic,
          no_telp_dudi: dudiTelp,
          hari_kerja: dudiHariKerja,
          jam_kerja: dudiJamKerja,
          spelling_confirmed: true,
          pic_only: true,
        });
      } catch (err: any) {
        setWizardError(
          err?.message || 'Gagal menyimpan pembaruan Nama Pembimbing DUDI ke Cloud Server.'
        );
        setConfirmingDudi(false);
        return;
      }
      setConfirmingDudi(false);
    }

    onVerifiedDudiPic(cleanPic);
    setStep(2);
  };

  const handleFinishStep2 = async () => {
    const scoreValues = [
      scores.nilaiK3lh,
      scores.nilaiSoftskill,
      scores.nilaiKompetensiTeknis,
      scores.nilaiAlurBisnis,
    ];
    if (scoreValues.some((v) => !Number.isFinite(v) || v < 1 || v > 100)) {
      setWizardError('Keempat komponen nilai PKL wajib diisi dengan angka antara 1 sampai 100.');
      return;
    }
    setWizardError('');
    await onSubmitScores(scores);
  };

  const busy = confirmingDudi || saving;

  return (
    <div
      className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/70 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={() => {
        if (!busy) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Wizard Input Nilai PKL ${studentName}`}
        className="bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl border border-slate-200 w-full max-w-xl max-h-[92dvh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-100 text-blue-800 text-[10px] font-bold">
                <Award className="w-3 h-3" />
                <span>{mode === 'edit' ? 'Edit Nilai PKL' : 'Input Nilai PKL'}</span>
              </span>
              <span className="text-[11px] font-bold text-slate-600">
                Langkah {step} dari 2
              </span>
            </div>
            <h4 className="text-sm font-bold text-slate-900 truncate mt-1">{studentName}</h4>
            <p className="text-[11px] text-slate-500 font-mono tabular-nums truncate">
              NIS: {formatNisVisual(studentNis)} · {studentKelas}
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Tutup wizard nilai"
            className="min-w-[34px] min-h-[34px] rounded-full hover:bg-slate-200/80 flex items-center justify-center text-slate-500 cursor-pointer disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Step Indicator */}
        <div className="px-4 py-2 bg-white border-b border-slate-100 grid grid-cols-2 gap-2 shrink-0 text-[11px] font-bold">
          <div
            className={`px-2.5 py-1.5 rounded-lg border flex items-center gap-1.5 ${
              step === 1
                ? 'border-blue-600 bg-blue-50 text-blue-800'
                : 'border-emerald-200 bg-emerald-50 text-emerald-800'
            }`}
          >
            <span
              className={`w-4 h-4 rounded-full flex items-center justify-center text-[10px] shrink-0 ${
                step === 1 ? 'bg-blue-600 text-white' : 'bg-emerald-600 text-white'
              }`}
            >
              {step === 1 ? '1' : '✓'}
            </span>
            <span className="truncate">Verifikasi DUDI &amp; Instruktur</span>
          </div>
          <div
            className={`px-2.5 py-1.5 rounded-lg border flex items-center gap-1.5 ${
              step === 2
                ? 'border-blue-600 bg-blue-50 text-blue-800'
                : 'border-slate-200 bg-slate-50 text-slate-500'
            }`}
          >
            <span
              className={`w-4 h-4 rounded-full flex items-center justify-center text-[10px] shrink-0 ${
                step === 2 ? 'bg-blue-600 text-white' : 'bg-slate-300 text-slate-700'
              }`}
            >
              2
            </span>
            <span className="truncate">Input 4 Nilai PKL</span>
          </div>
        </div>

        {/* Body */}
        <div className="p-4 overflow-y-auto flex-1 space-y-3.5 bg-slate-50/40">
          {step === 1 ? (
            <div className="space-y-3.5 animate-in fade-in duration-150">
              <div className="p-3 rounded-xl bg-blue-50/80 border border-blue-200 text-xs text-blue-950 flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <div className="font-bold">Konfirmasi Data Penandatangan Raport &amp; Sertifikat</div>
                  <p className="text-[11px] text-blue-800 leading-relaxed">
                    Pastikan Nama DUDI dan ejaan lengkap Nama Pembimbing / Instruktur DUDI (termasuk gelar jika ada) sudah benar sebelum mengisi nilai.
                  </p>
                </div>
              </div>

              <div className="p-3.5 bg-white border border-slate-200 rounded-xl space-y-3">
                <div>
                  <label className="text-[11px] font-bold text-slate-600 flex items-center gap-1.5 mb-1">
                    <Building2 className="w-3.5 h-3.5 text-slate-500" />
                    <span>Nama DUDI / Tempat PKL</span>
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={dudiNama || '-'}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-100 text-xs font-bold text-slate-800"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5 mb-1">
                    <UserCheck className="w-3.5 h-3.5 text-blue-600" />
                    <span>Nama Pembimbing / Instruktur DUDI *</span>
                  </label>
                  <input
                    type="text"
                    disabled={busy}
                    value={picInput}
                    onChange={(e) => {
                      setPicInput(e.target.value);
                      setWizardError('');
                    }}
                    placeholder="Contoh: Bpk. Hendra Kusuma, S.T."
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-100"
                  />
                  <p className="text-[10px] text-slate-500 mt-1">
                    Nama ini otomatis tersimpan ke Master DUDI dan dicetak sebagai Nama Instruktur pada Raport PKL.
                  </p>
                </div>

                <label className="flex items-start gap-2.5 p-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={spellingConfirmed}
                    disabled={busy}
                    onChange={(e) => {
                      setSpellingConfirmed(e.target.checked);
                      setWizardError('');
                    }}
                    className="mt-0.5 w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer shrink-0"
                  />
                  <span className="text-[11px] font-semibold text-emerald-950 leading-snug">
                    Saya memastikan Nama DUDI dan ejaan Nama Pembimbing / Instruktur DUDI di atas sudah benar dan valid untuk cetak Raport &amp; Sertifikat.
                  </span>
                </label>
              </div>
            </div>
          ) : (
            <div className="space-y-3 animate-in fade-in duration-150">
              <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-2 text-[11px] text-emerald-900">
                <div className="min-w-0">
                  <div className="font-bold truncate flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>DUDI: {dudiNama}</span>
                  </div>
                  <div className="text-emerald-800 truncate pl-4.5">
                    Instruktur: <b>{picInput.trim()}</b>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setWizardError('');
                    setStep(1);
                  }}
                  className="px-2 py-1 rounded-lg bg-white border border-emerald-300 text-emerald-800 font-bold text-[10px] hover:bg-emerald-100 cursor-pointer shrink-0"
                >
                  Ubah Instruktur
                </button>
              </div>

              <div className="p-3 bg-white border border-slate-200 rounded-xl">
                <GradeScoreEditorGrid
                  variant={mode === 'edit' ? 'edit' : 'initial'}
                  scores={scores}
                  rataRata={rataRata}
                  predikat={predikat}
                  disabled={busy}
                  onChange={(patch) => {
                    setWizardError('');
                    setScores((prev) => ({ ...prev, ...patch }));
                  }}
                />
              </div>
            </div>
          )}

          {wizardError && (
            <div
              role="alert"
              className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800 flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{wizardError}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-3 border-t border-slate-200 bg-white flex items-center justify-between gap-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] shrink-0">
          {step === 1 ? (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={onClose}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-semibold text-xs cursor-pointer disabled:opacity-40"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleConfirmStep1()}
                className="min-h-[38px] px-4 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {confirmingDudi ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Menyimpan Instruktur...</span>
                  </>
                ) : (
                  <>
                    <span>Konfirmasi &amp; Lanjut Nilai</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </>
                )}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setWizardError('');
                  setStep(1);
                }}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Kembali</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleFinishStep2()}
                className="min-h-[38px] px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {saving ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Menyimpan Nilai...</span>
                  </>
                ) : (
                  <>
                    <Save className="w-3.5 h-3.5" />
                    <span>{mode === 'edit' ? 'Simpan Perubahan Nilai' : 'Terapkan Nilai'}</span>
                  </>
                )}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
