import React from 'react';
import { CheckCheck, CheckCircle2, Clock, Lock, ShieldAlert } from 'lucide-react';
import { formatIndonesianDate } from '../../core/utils/dateHelpers';
import {
  StageLogEntry,
  formatBukuLaporanLabel,
  getStageValueByNumber,
  parseVerificationStepValue,
} from '../../core/utils/monitoringHelpers';
import { AppButton, ModalShell } from '../shared';
import {
  ConfirmModalState,
  InspectTarget,
  StudentMatrixRow,
  VerificationStatus,
  normalizeVerificationStatus,
} from './types';

interface RecapStageInspectModalProps {
  inspectTarget: InspectTarget | null;
  savingId: string | null;
  canVerifyKakomli: boolean;
  canVerifyHubin: boolean;
  isSuperAdmin: boolean;
  isStrictHubinWaitingKakomli: boolean;
  onClose: () => void;
  onUpdateSingleVerification: (
    student: StudentMatrixRow,
    log: StageLogEntry,
    nextStatus: VerificationStatus,
    opts?: { isBypass?: boolean }
  ) => Promise<void>;
  onConfirmSuperAdminBypassSingle: (student: StudentMatrixRow, log: StageLogEntry) => void;
  onOpenConfirmModal: (modal: ConfirmModalState) => void;
}

export const RecapStageInspectModal: React.FC<RecapStageInspectModalProps> = ({
  inspectTarget,
  savingId,
  canVerifyKakomli,
  canVerifyHubin,
  isSuperAdmin,
  isStrictHubinWaitingKakomli,
  onClose,
  onUpdateSingleVerification,
  onConfirmSuperAdminBypassSingle,
  onOpenConfirmModal,
}) => {
  if (!inspectTarget) return null;

  const isSaving = savingId === inspectTarget.log.monitoringId;
  const currentStatus = normalizeVerificationStatus(inspectTarget.log.status);
  const kakomliRecord = parseVerificationStepValue(inspectTarget.log.verifikasiKakomli);
  const hubinRecord = parseVerificationStepValue(inspectTarget.log.verifikasiHubin);
  const isStep1Done = currentStatus !== 'Belum Terlaksana';
  const isStep2Done =
    currentStatus === 'Tervalidasi Kakomli' ||
    currentStatus === 'Tervalidasi Hubin' ||
    Boolean(kakomliRecord);
  const isStep3Done = currentStatus === 'Tervalidasi Hubin' || Boolean(hubinRecord);

  const footerContent = (
    <>
      <AppButton variant="secondary" disabled={isSaving} onClick={onClose}>
        Tutup
      </AppButton>

      {canVerifyKakomli && currentStatus === 'Terlaksana' && (
        <AppButton
          variant="indigo"
          icon={CheckCircle2}
          loading={isSaving}
          loadingLabel="Menyimpan..."
          onClick={() =>
            onOpenConfirmModal({
              isOpen: true,
              title: 'Verifikasi Kakomli?',
              description: `Status ${getStageValueByNumber(
                inspectTarget.log.stageNum
              )} untuk ${inspectTarget.student.namaSiswa} (${
                inspectTarget.student.kelas
              }) di ${inspectTarget.student.namaDudi} akan diverifikasi menjadi Tervalidasi Kakomli.`,
              confirmText: 'Ya, Verifikasi Kakomli',
              variant: 'primary',
              onConfirm: async () => {
                await onUpdateSingleVerification(
                  inspectTarget.student,
                  inspectTarget.log,
                  'Tervalidasi Kakomli'
                );
              },
            })
          }
        >
          Verifikasi Kakomli
        </AppButton>
      )}

      {isSuperAdmin && currentStatus === 'Terlaksana' && (
        <AppButton
          variant="amberSoft"
          icon={ShieldAlert}
          iconClassName="text-amber-600"
          disabled={isSaving}
          onClick={() =>
            onConfirmSuperAdminBypassSingle(inspectTarget.student, inspectTarget.log)
          }
        >
          Bypass Kakomli &amp; Validasi Hubin
        </AppButton>
      )}

      {canVerifyHubin && currentStatus === 'Tervalidasi Kakomli' && (
        <AppButton
          variant="success"
          icon={CheckCheck}
          loading={isSaving}
          loadingLabel="Menyimpan..."
          onClick={() =>
            onOpenConfirmModal({
              isOpen: true,
              title: 'Validasi Hubin?',
              description: `Status ${getStageValueByNumber(
                inspectTarget.log.stageNum
              )} untuk ${inspectTarget.student.namaSiswa} (${
                inspectTarget.student.kelas
              }) di ${inspectTarget.student.namaDudi} akan divalidasi menjadi Tervalidasi Hubin.`,
              confirmText: 'Ya, Validasi Hubin',
              variant: 'success',
              onConfirm: async () => {
                await onUpdateSingleVerification(
                  inspectTarget.student,
                  inspectTarget.log,
                  'Tervalidasi Hubin'
                );
              },
            })
          }
        >
          Verifikasi Hubin
        </AppButton>
      )}

      {isStrictHubinWaitingKakomli && currentStatus === 'Terlaksana' && (
        <span className="text-[11px] font-medium text-amber-800 inline-flex items-center gap-1 mr-auto">
          <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
          <span>Menunggu ACC Kakomli sebelum validasi Hubin.</span>
        </span>
      )}
    </>
  );

  return (
    <ModalShell
      isOpen={Boolean(inspectTarget)}
      onClose={onClose}
      title={inspectTarget.student.namaSiswa}
      subtitle={`${getStageValueByNumber(inspectTarget.log.stageNum)} · ${
        inspectTarget.student.kelas
      } · ${inspectTarget.student.namaDudi}`}
      maxWidthClass="max-w-lg"
      loading={isSaving}
      progressLabel="Menyimpan verifikasi monitoring ke Cloud Server"
      overlayTone="emerald"
      overlayTitle="Menyimpan Verifikasi ke Cloud Server..."
      overlaySubtitle="Mohon tunggu sejenak hingga status verifikasi diperbarui."
      closeAriaLabel="Tutup detail monitoring"
      bodyClassName="p-5 overflow-y-auto space-y-3.5 text-xs"
      footer={footerContent}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl border border-slate-200 bg-slate-50/70">
        <div>
          <div className="text-[11px] text-slate-500">Status Verifikasi Tahap Ini</div>
          <div className="font-bold text-slate-900 mt-0.5">{currentStatus}</div>
        </div>
        <div className="text-right">
          <div className="text-[11px] text-slate-500">Tanggal Kunjungan</div>
          <div className="font-semibold text-slate-800 mt-0.5">
            {inspectTarget.log.tanggal ? formatIndonesianDate(inspectTarget.log.tanggal) : '-'}
          </div>
        </div>
      </div>

      {/* Jejak Verifikasi Per Step */}
      <div className="p-3 rounded-xl border border-slate-200 space-y-2.5 bg-white">
        <div className="text-[11px] font-bold text-slate-700">Jejak Verifikasi Per Step</div>
        <div className="grid grid-cols-1 gap-2">
          <div className="flex items-start gap-2.5">
            <CheckCircle2
              className={`w-4 h-4 shrink-0 mt-0.5 ${
                isStep1Done ? 'text-blue-600' : 'text-slate-300'
              }`}
            />
            <div className="min-w-0 flex-1">
              <div className="font-semibold text-slate-900">1. Pelaksanaan Guru Pendamping</div>
              <div className="text-[11px] text-slate-500">
                {isStep1Done
                  ? `Terlaksana · ${inspectTarget.student.guruPendamping || '-'}${
                      inspectTarget.log.tanggal
                        ? ` · ${formatIndonesianDate(inspectTarget.log.tanggal)}`
                        : ''
                    }`
                  : 'Belum diisi oleh guru pendamping'}
              </div>
            </div>
          </div>

          <div className="flex items-start gap-2.5">
            {kakomliRecord?.state === 'BYPASS' ? (
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
            ) : isStep2Done ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-indigo-600" />
            ) : (
              <Clock className="w-4 h-4 shrink-0 mt-0.5 text-slate-300" />
            )}
            <div className="min-w-0 flex-1">
              <div className="font-semibold text-slate-900">2. Verifikasi Kakomli</div>
              <div className="text-[11px] text-slate-500">
                {kakomliRecord
                  ? `${kakomliRecord.statusLabel} · ${kakomliRecord.actor}${
                      kakomliRecord.timestamp ? ` · ${kakomliRecord.timestamp} WIB` : ''
                    }`
                  : isStep2Done
                  ? 'Disetujui Kakomli (riwayat sebelum pembaruan kolom per-step)'
                  : 'Menunggu ACC Kakomli'}
              </div>
            </div>
          </div>

          <div className="flex items-start gap-2.5">
            {isStep3Done ? (
              <CheckCheck className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
            ) : (
              <Clock className="w-4 h-4 shrink-0 mt-0.5 text-slate-300" />
            )}
            <div className="min-w-0 flex-1">
              <div className="font-semibold text-slate-900">3. Validasi Hubin / Waka</div>
              <div className="text-[11px] text-slate-500">
                {hubinRecord
                  ? `${hubinRecord.statusLabel} · ${hubinRecord.actor}${
                      hubinRecord.timestamp ? ` · ${hubinRecord.timestamp} WIB` : ''
                    }`
                  : isStep3Done
                  ? 'Tervalidasi Hubin (riwayat sebelum pembaruan kolom per-step)'
                  : 'Menunggu validasi Hubin / Waka'}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <div className="p-3 rounded-xl border border-slate-200">
          <div className="text-[11px] text-slate-500">Absensi Tahap Ini (S / I / A)</div>
          <div className="font-mono font-bold text-slate-900 mt-0.5 tabular-nums">
            {inspectTarget.log.sakit} / {inspectTarget.log.izin} / {inspectTarget.log.alpha}
          </div>
          <div className="text-[10px] text-slate-500 mt-1 tabular-nums">
            Total Akumulasi:{' '}
            <b>
              {inspectTarget.student.sakit}/{inspectTarget.student.izin}/
              {inspectTarget.student.alpha}
            </b>
            {(inspectTarget.student.perizinanSakit > 0 ||
              inspectTarget.student.perizinanIzin > 0) &&
              ` (termasuk Izin S+${inspectTarget.student.perizinanSakit}, I+${inspectTarget.student.perizinanIzin})`}
          </div>
        </div>
        <div className="p-3 rounded-xl border border-slate-200">
          <div className="text-[11px] text-slate-500">Buku Laporan</div>
          <div className="font-bold text-slate-900 mt-0.5">
            {formatBukuLaporanLabel(inspectTarget.log.bukuLaporan)}
          </div>
        </div>
      </div>

      <div className="p-3 rounded-xl border border-slate-200 space-y-1">
        <div className="text-[11px] text-slate-500">Aktivitas &amp; Sikap Siswa</div>
        <div className="font-semibold text-slate-800">
          Disiplin: {inspectTarget.log.aktivitasDp || '-'} · Motivasi:{' '}
          {inspectTarget.log.aktivitasMt || '-'} · Kreativitas:{' '}
          {inspectTarget.log.aktivitasKrt || '-'}
        </div>
      </div>

      {inspectTarget.log.kompetensiList.length > 0 && (
        <div className="p-3 rounded-xl border border-slate-200 space-y-1">
          <div className="text-[11px] text-slate-500">Kompetensi Didapat</div>
          <ul className="list-decimal pl-4 space-y-0.5 text-slate-800">
            {inspectTarget.log.kompetensiList.map((k, idx) => (
              <li key={idx}>{k}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="p-3 rounded-xl border border-slate-200 space-y-1">
        <div className="text-[11px] text-slate-500">Catatan Kunjungan Guru</div>
        <p className="text-slate-800 leading-relaxed whitespace-pre-wrap">
          {inspectTarget.log.catatan || 'Tidak ada catatan tambahan.'}
        </p>
      </div>
    </ModalShell>
  );
};
