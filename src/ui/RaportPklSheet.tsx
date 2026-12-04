import React from 'react';
import type { MetodeTtdDudi, RaportCriteriaConfig } from '../core/types/schema';
import { resolveJurusanDisplayName } from '../core/utils/autoIdHelpers';
import { formatIndonesianDate } from '../core/utils/dateHelpers';
import { calculateEqualWeightedAverage, getPredikatFromScore } from '../core/utils/monitoringHelpers';
import {
  buildDigitalRaportVerifyUrl,
  RAPORT_TP_DEFINITIONS,
  resolveRaportCatatan,
  resolveRaportTpDescription,
  type MonitoringAttendanceSummary,
} from '../core/utils/raportCriteriaHelpers';
import { QrCodeSvg } from './QrCodeSvg';
import {
  buildOfficialDocumentId,
  OfficialDocumentFooter,
} from './OfficialDocumentFooter';

export type DudiSignatureRenderMode = 'auto' | 'qr' | 'wet';

export interface RaportPklSheetProps {
  activeYear: string;
  idPenempatan?: string;
  nis?: string;
  nisn?: string;
  namaSiswa: string;
  kelas: string;
  jurusan: string;
  namaDudi: string;
  tanggalMulai?: string;
  tanggalSelesai?: string;
  namaInstruktur?: string;
  namaPemimpinDudi?: string;
  namaPembimbing?: string;
  nilaiSoftskill: number;
  nilaiK3lh: number;
  nilaiKompetensiTeknis: number;
  nilaiAlurBisnis: number;
  attendance: MonitoringAttendanceSummary;
  tanggalTerbit?: string;
  metodeTtdDudi?: MetodeTtdDudi;
  signatureModeOverride?: DudiSignatureRenderMode;
  raportCriteria?: RaportCriteriaConfig;
}

export const RaportPklSheet: React.FC<RaportPklSheetProps> = ({
  activeYear,
  idPenempatan,
  nis,
  nisn,
  namaSiswa,
  kelas,
  jurusan,
  namaDudi,
  tanggalMulai,
  tanggalSelesai,
  namaInstruktur,
  namaPemimpinDudi,
  namaPembimbing,
  nilaiSoftskill,
  nilaiK3lh,
  nilaiKompetensiTeknis,
  nilaiAlurBisnis,
  attendance,
  tanggalTerbit,
  metodeTtdDudi = 'QR Code Digital',
  signatureModeOverride = 'auto',
  raportCriteria,
}) => {
  const jurDisplay = resolveJurusanDisplayName(jurusan) || jurusan || '-';
  const scoresByField = {
    nilaiSoftskill: Number(nilaiSoftskill || 0),
    nilaiK3lh: Number(nilaiK3lh || 0),
    nilaiKompetensiTeknis: Number(nilaiKompetensiTeknis || 0),
    nilaiAlurBisnis: Number(nilaiAlurBisnis || 0),
  };

  const avg = calculateEqualWeightedAverage(
    scoresByField.nilaiK3lh,
    scoresByField.nilaiSoftskill,
    scoresByField.nilaiKompetensiTeknis,
    scoresByField.nilaiAlurBisnis
  );
  const predikat = getPredikatFromScore(avg);

  const catatanText = resolveRaportCatatan(raportCriteria, {
    namaSiswa,
    dudiNama: namaDudi,
    jurusan: jurDisplay,
    avg,
    predikat,
  });

  const tglMulaiDisplay =
    tanggalMulai && tanggalMulai !== '-' ? formatIndonesianDate(tanggalMulai, tanggalMulai) : '-';
  const tglSelesaiDisplay =
    tanggalSelesai && tanggalSelesai !== '-'
      ? formatIndonesianDate(tanggalSelesai, tanggalSelesai)
      : '-';
  const tglCetakDisplay =
    tanggalTerbit && tanggalTerbit !== '-' ? formatIndonesianDate(tanggalTerbit, tanggalTerbit) : '-';

  const instrukturDisplay =
    (namaInstruktur && namaInstruktur !== '-' ? namaInstruktur : '') ||
    (namaPemimpinDudi && namaPemimpinDudi !== '-' ? namaPemimpinDudi : '') ||
    '.........................................';

  const useQrDudi =
    signatureModeOverride === 'qr' ||
    (signatureModeOverride === 'auto' && metodeTtdDudi === 'QR Code Digital');

  const verifyUrl = buildDigitalRaportVerifyUrl({ nis, idPenempatan });

  const formatAttendanceDays = (days: number): string => (days > 0 ? String(days) : '-');

  const documentId = buildOfficialDocumentId(
    'RAPORT',
    activeYear,
    idPenempatan || nis,
    namaSiswa,
    namaDudi
  );

  return (
    <table className="hubin-doc-shell font-serif text-black text-[10.5pt] leading-[1.32]">
      <tbody>
        <tr>
          <td>
            <div className="space-y-3">
              {/* Top repeating banner matching official Raport PDF (red text) */}
              <div className="text-[7.5pt] text-red-700 tracking-wide overflow-hidden whitespace-nowrap border-b border-red-300 pb-0.5 select-none">
                SMK PGRI 2 Ponorogo · SMK PGRI 2 Ponorogo · SMK PGRI 2 Ponorogo · SMK PGRI 2 Ponorogo · SMK PGRI 2 Ponorogo · SMK PGRI 2 Ponorogo
              </div>

        {/* Title Header */}
        <div className="text-center leading-tight pt-0.5 pb-1">
          <div className="text-[12pt] font-bold uppercase tracking-[0.08em]">RAPORT</div>
          <div className="text-[13pt] font-bold uppercase tracking-wide">
            SMK PGRI 2 PONOROGO
          </div>
          <div className="text-[11pt] font-bold mt-0.5">Tahun Ajaran {activeYear}</div>
        </div>

        {/* Student & Placement Identity Rows */}
        <table className="w-full text-[10pt] border-collapse leading-[1.35]">
          <tbody>
            <tr>
              <td className="w-40 py-[1px] align-top">Nama Peserta Didik</td>
              <td className="w-4 py-[1px] align-top">:</td>
              <td className="py-[1px] font-bold uppercase">{namaSiswa || '-'}</td>
            </tr>
            <tr>
              <td className="py-[1px] align-top">NISN</td>
              <td className="py-[1px] align-top">:</td>
              <td className="py-[1px] tabular-nums">{nisn && nisn !== '-' ? nisn : '-'}</td>
            </tr>
            <tr>
              <td className="py-[1px] align-top">Kelas</td>
              <td className="py-[1px] align-top">:</td>
              <td className="py-[1px]">{kelas || '-'}</td>
            </tr>
            <tr>
              <td className="py-[1px] align-top">Program Keahlian</td>
              <td className="py-[1px] align-top">:</td>
              <td className="py-[1px]">{jurDisplay}</td>
            </tr>
            <tr>
              <td className="py-[1px] align-top">Tempat PKL</td>
              <td className="py-[1px] align-top">:</td>
              <td className="py-[1px] font-bold">{namaDudi || '-'}</td>
            </tr>
            <tr>
              <td className="py-[1px] align-top">Tanggal PKL</td>
              <td className="py-[1px] align-top">:</td>
              <td className="py-[1px]">
                <span>Mulai : {tglMulaiDisplay}</span>
                <span className="inline-block ml-6">Selesai : {tglSelesaiDisplay}</span>
              </td>
            </tr>
            <tr>
              <td className="py-[1px] align-top">Nama Instruktur</td>
              <td className="py-[1px] align-top">:</td>
              <td className="py-[1px]">{instrukturDisplay}</td>
            </tr>
            <tr>
              <td className="py-[1px] align-top">Nama Pembimbing</td>
              <td className="py-[1px] align-top">:</td>
              <td className="py-[1px]">
                {namaPembimbing && namaPembimbing !== '-'
                  ? namaPembimbing
                  : '.........................................'}
              </td>
            </tr>
          </tbody>
        </table>

        {/* 3-Column Grade & Competency Description Table with Faint Centered School Crest Watermark */}
        <div className="relative mt-2">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-[0.09] z-0"
          >
            <img
              src="/assets/logo-smk-pgri2.png"
              alt=""
              className="w-56 h-56 object-contain"
              referrerPolicy="no-referrer"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
          </div>

          <table className="relative z-10 w-full border-collapse border border-black text-[9.5pt] leading-[1.35]">
            <thead>
              <tr className="bg-slate-100/90">
                <th className="border border-black px-2 py-1.5 text-center font-bold w-[31%]">
                  Tujuan Pembelajaran
                </th>
                <th className="border border-black px-2 py-1.5 text-center font-bold w-[8%]">
                  Skor
                </th>
                <th className="border border-black px-2 py-1.5 text-center font-bold w-[61%]">
                  Deskripsi
                </th>
              </tr>
            </thead>
            <tbody>
              {RAPORT_TP_DEFINITIONS.map((tp) => {
                const scoreVal = scoresByField[tp.scoreField];
                const desc = resolveRaportTpDescription(
                  raportCriteria,
                  tp.key,
                  scoreVal,
                  jurDisplay,
                  namaDudi
                );
                return (
                  <tr key={tp.key}>
                    <td className="border border-black px-2 py-2 align-top">
                      {tp.officialLabel}
                    </td>
                    <td className="border border-black px-1.5 py-2 text-center align-top font-bold tabular-nums">
                      {scoreVal > 0 ? scoreVal : '-'}
                    </td>
                    <td className="border border-black px-2 py-2 align-top text-justify">
                      {desc}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Catatan Box */}
        <div className="border border-black px-2.5 py-2 text-[9.5pt] leading-[1.35] print-avoid-break">
          <div className="font-bold">Catatan :</div>
          <div className="mt-0.5 text-justify">{catatanText}</div>
        </div>

        {/* Kehadiran Box (Akumulasi langsung dari Monitoring_5_Tahap; 2 Alpha = 1 dibulatkan ke atas) */}
        <div className="pt-0.5 print-avoid-break">
          <table className="w-[340px] max-w-full border-collapse border border-black text-[9.5pt]">
            <thead>
              <tr>
                <th
                  colSpan={2}
                  className="border border-black px-2 py-1 text-left font-bold bg-slate-50"
                >
                  Kehadiran :
                </th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="border border-black px-2 py-0.5 w-44">Sakit</td>
                <td className="border border-black px-2 py-0.5">
                  <div className="flex items-center justify-between tabular-nums">
                    <span>{formatAttendanceDays(attendance.sakit)}</span>
                    <span>Hari</span>
                  </div>
                </td>
              </tr>
              <tr>
                <td className="border border-black px-2 py-0.5">Ijin</td>
                <td className="border border-black px-2 py-0.5">
                  <div className="flex items-center justify-between tabular-nums">
                    <span>{formatAttendanceDays(attendance.izin)}</span>
                    <span>Hari</span>
                  </div>
                </td>
              </tr>
              <tr>
                <td className="border border-black px-2 py-0.5">Tanpa Keterangan</td>
                <td className="border border-black px-2 py-0.5">
                  <div className="flex items-center justify-between tabular-nums">
                    <span>{formatAttendanceDays(attendance.alphaConverted)}</span>
                    <span>Hari</span>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Signatures — positioned left & right with centered text inside each block and equal height slot */}
        <div className="flex justify-between items-stretch gap-8 px-4 pt-3 text-[10pt] leading-[1.3] print-avoid-break">
          <div className="min-w-[205px] flex flex-col items-center text-center">
            <div className="invisible">Ponorogo, {tglCetakDisplay}</div>
            <div>Guru Pembimbing,</div>
            <div className="h-[78px] shrink-0" />
            <div className="font-bold underline mt-auto">
              {namaPembimbing && namaPembimbing !== '-'
                ? namaPembimbing
                : '.........................................'}
            </div>
          </div>

          <div className="min-w-[215px] flex flex-col items-center text-center">
            <div>
              Ponorogo,{' '}
              {tglCetakDisplay !== '-'
                ? tglCetakDisplay
                : '..................................'}
            </div>
            <div>Pembimbing Dunia Kerja,</div>
            <div className="h-[78px] shrink-0 flex items-center justify-center">
              {useQrDudi ? <QrCodeSvg value={verifyUrl} size={62} /> : null}
            </div>
            <div className="font-bold underline mt-auto">{instrukturDisplay}</div>
          </div>
        </div>
            </div>
          </td>
        </tr>
      </tbody>
      <tfoot>
        <tr>
          <td>
            <OfficialDocumentFooter
              documentId={documentId}
              leftContent={
                <span className="font-bold uppercase">
                  {namaSiswa || '-'} - {kelas || '-'}
                </span>
              }
              className="pt-3"
            />
          </td>
        </tr>
      </tfoot>
    </table>
  );
};
