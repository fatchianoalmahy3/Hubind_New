import React from 'react';
import {
  Dudi,
  Monitoring,
  Pengajuan,
  RaportCriteriaConfig,
  Siswa,
} from '../../core/types/schema';
import {
  formatIndonesianDate,
  formatIndonesianDayRange,
  formatIndonesianLeaveDateDisplay,
} from '../../core/utils/dateHelpers';
import {
  parseGradesFromMonitoringRow,
  toSafeScore,
} from '../../core/utils/monitoringHelpers';
import { formatNisVisual, stripNisSymbols } from '../../core/utils/nisHelpers';
import {
  accumulateMonitoringAttendance,
  buildDigitalRaportVerifyUrl,
  buildOfficialQrSignaturePayload,
} from '../../core/utils/raportCriteriaHelpers';
import { getCanonicalNisDigits } from '../../core/utils/relationHelpers';
import { normalizeMetodeTtdDudiValue } from '../../core/portal/portalRaportVerification';
import { QrCodeSvg } from '../QrCodeSvg';
import {
  buildOfficialDocumentId,
  OfficialDocumentFooter,
} from '../OfficialDocumentFooter';
import { LembarPenilaianKurmerSheet } from '../DocumentPrintTemplates';
import { type DudiSignatureRenderMode, RaportPklSheet } from '../RaportPklSheet';
import { resolveMapsLink } from './documentHubConfig';

export type QuickDocType =
  | 'pengajuan'
  | 'permohonan_dudi'
  | 'perizinan'
  | 'pengantaran'
  | 'monitoring'
  | 'penarikan'
  | 'nilai'
  | 'raport'
  | 'blangko';

export interface QuickDocRenderOptions {
  activeYear: string;
  documentDate: string;
  customNomorSurat: string;
  includeKop: boolean;
  includeQrCode: boolean;
  isOverprintOnly: boolean;
  dudiList: Dudi[];
  pengajuanList: Pengajuan[];
  siswaByNis: Map<string, Siswa>;
  kepalaSekolah: string;
  monitoringList?: Monitoring[];
  raportCriteria?: RaportCriteriaConfig;
  dudiSignatureMode?: DudiSignatureRenderMode;
}

const HubindIzinKop: React.FC = () => (
  <div className="border-b-[3px] border-double border-[#1b2a6b] pb-2.5 mb-5 text-center select-none print-avoid-break">
    <div
      className="font-sans font-extrabold text-[34pt] leading-none tracking-[-0.03em] text-[#081038]"
      aria-label="hubind"
    >
      hubind
    </div>
    <div className="font-sans text-[10pt] font-medium text-[#1e293b] tracking-[0.01em] mt-1">
      Hubungan Industri SMKS PGRI 2 Ponorogo
    </div>
  </div>
);

function getPerizinanReasonSegment(statusIzinOrtu: unknown): React.ReactNode {
  const raw = String(statusIzinOrtu || '').trim();
  const norm = raw.toLowerCase();
  if (norm.includes('surat dokter') || /\(sd\)/.test(norm) || norm === 'sd') {
    return (
      <>
        Dikarenakan siswa tersebut <b>SAKIT</b> sesuai surat keterangan dokter. Mohon untuk nama
        siswa tersebut diatas diberikan <b>IZIN</b> tidak masuk PKL pada :
      </>
    );
  }
  if (norm.includes('dispensasi') || /\(id\)/.test(norm) || norm === 'id') {
    return (
      <>
        Dikarenakan siswa tersebut mendapatkan <b>IZIN DISPENSASI</b> resmi dari sekolah. Mohon
        untuk nama siswa tersebut diatas diberikan <b>IZIN</b> tidak masuk PKL pada :
      </>
    );
  }
  if (norm.includes('sakit') || /\(so\)/.test(norm) || norm === 'so') {
    return (
      <>
        Dikarenakan siswa tersebut <b>SAKIT</b> dan orang tua sudah mengizinkan ke sekolah. Mohon
        untuk nama siswa tersebut diatas diberikan <b>IZIN</b> tidak masuk PKL pada :
      </>
    );
  }
  return (
    <>
      Dikarenakan siswa tersebut berhalangan hadir (<b>IZIN</b>) dengan persetujuan orang tua/wali.
      Mohon untuk nama siswa tersebut diatas diberikan <b>IZIN</b> tidak masuk PKL pada :
    </>
  );
}

function resolveDudiCityLabel(
  student: any,
  matchedDudi: Dudi | undefined,
  dudiAddress: string
): string {
  const explicitCity = String(
    student.wilayahKota || student.Wilayah_Kota || matchedDudi?.wilayahKota || ''
  ).trim();
  if (explicitCity && explicitCity !== '-') return explicitCity;

  if (dudiAddress && dudiAddress !== '-') {
    const parts = dudiAddress
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);
    const last = parts[parts.length - 1];
    if (last && last.length >= 3 && !/^\d+$/.test(last)) {
      return last;
    }
  }
  return 'Tempat';
}

function resolveDudiSignName(
  student: any,
  dudiName: string,
  dudiList: Dudi[]
): string {
  const normDudi = String(dudiName || '').trim().toLowerCase();
  const dudiId = String(student.idDudi || student.ID_DUDI || '').trim();
  const matchedDudi = dudiList.find(
    (d) =>
      (dudiId && d.id === dudiId) ||
      (normDudi && normDudi !== '-' && d.namaDudi.trim().toLowerCase() === normDudi)
  );
  return (
    String(
      student.namaPemimpin ||
        student.Nama_Pemimpin ||
        student.namaPic ||
        student.Nama_PIC ||
        matchedDudi?.namaPic ||
        matchedDudi?.namaPemimpin ||
        ''
    ).trim() || '................................................'
  );
}

export const QuickDocPreviewContent: React.FC<{
  docType: QuickDocType;
  student: any;
  options: QuickDocRenderOptions;
}> = ({ docType, student, options }) => {
  const {
    activeYear,
    documentDate,
    customNomorSurat,
    includeKop,
    includeQrCode,
    isOverprintOnly,
    dudiList,
    pengajuanList,
    siswaByNis,
    kepalaSekolah,
    monitoringList = [],
    raportCriteria,
    dudiSignatureMode = 'auto',
  } = options;

  const rawNis = student.nis || student.NIS || '';
  const canonicalNisKey = getCanonicalNisDigits(rawNis);
  const matchedSiswa = canonicalNisKey ? siswaByNis.get(canonicalNisKey) : undefined;
  const studentName =
    matchedSiswa?.nama || student.nama || student.namaSiswa || student.nama_siswa || '-';
  const studentNis = formatNisVisual(matchedSiswa?.nis || rawNis);
  const studentNisn = matchedSiswa?.nisn || student.nisn || student.NISN || '-';
  const studentNik = matchedSiswa?.nik || student.nik || student.NIK || '-';
  const studentJurusan = matchedSiswa?.jurusan || student.jurusan || student.Jurusan || '-';
  const studentKelas = matchedSiswa?.kelas || student.kelas || student.Kelas || '-';
  const dudiName =
    student.dudiTujuan ||
    student.namaDudi ||
    student.nama_dudi ||
    student.DUDI_Tujuan ||
    student.Nama_DUDI ||
    '-';
  const matchedDudiObj = dudiList.find(
    (d) =>
      (student.idDudi && d.id === student.idDudi) ||
      (dudiName && dudiName !== '-' && d.namaDudi.trim().toLowerCase() === dudiName.trim().toLowerCase())
  );
  const matchedPengajuanObj = pengajuanList.find((p) => {
    const pDigits = getCanonicalNisDigits(p.nis);
    if (!canonicalNisKey || pDigits !== canonicalNisKey) return false;
    const st = String(p.statusHubin || '').trim().toLowerCase();
    return st !== 'batal' && st !== 'ditolak';
  });
  const dudiAddress =
    (student.alamatDudi && student.alamatDudi !== '-' ? student.alamatDudi : '') ||
    (student.alamat && student.alamat !== '-' ? student.alamat : '') ||
    (student.alamat_dudi && student.alamat_dudi !== '-' ? student.alamat_dudi : '') ||
    (student.Alamat_DUDI && student.Alamat_DUDI !== '-' ? student.Alamat_DUDI : '') ||
    (matchedDudiObj?.alamat ? `${matchedDudiObj.alamat}${matchedDudiObj.wilayahKota ? `, ${matchedDudiObj.wilayahKota}` : ''}` : '') ||
    '-';

  const mapsUrl = resolveMapsLink(
    student.linkMaps || student.Link_Maps || student.link_maps,
    student.idDudi || student.ID_DUDI,
    dudiName,
    dudiList,
    pengajuanList
  );
  const signName = resolveDudiSignName(student, dudiName, dudiList);
  const metodeTtdDudi = normalizeMetodeTtdDudiValue(
    matchedDudiObj?.metodeTtdDudi ?? student.metodeTtdDudi ?? student.Metode_TTD_DUDI
  );
  const resolvedPlacementId = String(
    student.idPenempatan || student.ID_Penempatan || student.id || ''
  ).trim();
  const verifyUrl = buildDigitalRaportVerifyUrl({
    nis: rawNis,
    idPenempatan: resolvedPlacementId,
  });
  const useQrForDudi =
    dudiSignatureMode === 'qr' ||
    (dudiSignatureMode !== 'wet' && metodeTtdDudi === 'QR Code Digital');

  if (docType === 'pengajuan') {
    return (
      <div className="flex-1 flex flex-col justify-between font-serif text-black text-[12pt] leading-[1.35]">
        <div className="space-y-4">
        <div className="text-center font-bold uppercase underline text-[13pt] tracking-wide">
          LEMBAR PERMOHONAN REKOMENDASI PRAKERIN
        </div>
        <div className="text-center text-[12pt] text-black">
          Tahun Ajaran {activeYear}
        </div>

        <p className="text-justify text-[12pt] mt-4">
          Berdasarkan data pendaftaran melalui Portal Pokja Hubin, bersama ini diterangkan bahwa peserta didik berikut mengajukan permohonan rekomendasi penempatan Praktik Kerja Industri (Prakerin):
        </p>

        <table className="w-full text-[12pt] font-serif border-collapse my-3">
          <tbody>
            <tr className="border-b border-slate-300">
              <td className="py-1.5 font-bold w-48">Nama Peserta Didik</td>
              <td className="py-1.5 font-bold text-black">: {studentName}</td>
            </tr>
            <tr className="border-b border-slate-300">
              <td className="py-1.5 font-bold">NIS / NIK</td>
              <td className="py-1.5 tabular-nums">: {studentNis} / {studentNik}</td>
            </tr>
            <tr className="border-b border-slate-300">
              <td className="py-1.5 font-bold">Kompetensi Keahlian</td>
              <td className="py-1.5">: {studentJurusan}</td>
            </tr>
            <tr className="border-b border-slate-300">
              <td className="py-1.5 font-bold">Kelas / Wali Kelas</td>
              <td className="py-1.5">: {studentKelas} {student.waliKelas ? `/ ${student.waliKelas}` : ''}</td>
            </tr>
            <tr className="border-b border-slate-300">
              <td className="py-1.5 font-bold">Mitra DUDI yang Dituju</td>
              <td className="py-1.5 font-bold text-blue-900">: {dudiName}</td>
            </tr>
            <tr className="border-b border-slate-300">
              <td className="py-1.5 font-bold">Alamat DUDI</td>
              <td className="py-1.5">: {dudiAddress}</td>
            </tr>
          </tbody>
        </table>

        <div className="border border-black rounded-lg p-3.5 bg-slate-50 font-serif text-[12pt] mt-4">
          <div className="font-bold text-black mb-2">
            KEPUTUSAN KETUA KOMPETENSI KEAHLIAN (KAKOMLI):
          </div>
          <div className="flex items-center gap-6 mb-2">
            <span className="font-bold text-black">[ &nbsp; ] DISETUJUI</span>
            <span className="font-bold text-black">[ &nbsp; ] DITOLAK</span>
          </div>
          <div className="text-[11pt] text-black">
            Catatan Kakomli: {student.catatanKakomli || '...............................................................'}
          </div>
        </div>

        <div className="grid grid-cols-3 items-stretch gap-4 mt-8 font-serif text-[12pt] print-avoid-break">
          <div className="flex flex-col items-center text-center">
            <div>Mengetahui Tempat PKL,</div>
            <div className="font-bold">Pimpinan / Pembimbing DUDI</div>
            <div className="h-[88px] shrink-0 flex items-center justify-center py-1">
              {useQrForDudi ? <QrCodeSvg value={verifyUrl} size={60} /> : null}
            </div>
            <div className="mt-auto">
              <div className="font-bold underline">{signName}</div>
              <div className="text-[10.5pt] text-black">{dudiName}</div>
            </div>
          </div>

          <div className="flex items-center justify-center">
            {includeQrCode ? (
              <QrCodeSvg
                value={mapsUrl}
                size={76}
                label="QR Lokasi Maps"
                emptyText="Link Maps belum diisi"
              />
            ) : null}
          </div>

          <div className="flex flex-col items-center text-center">
            <div>Ponorogo, {documentDate}</div>
            <div className="font-bold">Ketua Kompetensi Keahlian,</div>
            <div className="h-[88px] shrink-0" />
            <div className="mt-auto">
              <div className="font-bold underline">................................................</div>
              <div className="text-[10.5pt] text-black">NIP. ..................................</div>
            </div>
          </div>
        </div>
        </div>

        <OfficialDocumentFooter
          documentId={buildOfficialDocumentId('AJU', activeYear, rawNis, studentName, dudiName)}
          leftContent={
            <span className="font-bold uppercase">
              {studentName} - {studentKelas}
            </span>
          }
          className="mt-auto pt-4"
        />
      </div>
    );
  }

  if (docType === 'perizinan') {
    const rawStart =
      student.tanggalMulaiIzin ||
      student.Tgl_Mulai_Izin ||
      student.tanggal_mulai_izin ||
      '';
    const rawEnd =
      student.tanggalSelesaiIzin ||
      student.Tgl_Selesai_Izin ||
      student.tanggal_selesai_izin ||
      '';
    const rawRentang = String(
      student.rentangTanggal || student.Rentang_Tanggal || ''
    ).trim();
    const hariDisplay = formatIndonesianDayRange(rawStart, rawEnd, '-');
    const tanggalDisplay = formatIndonesianLeaveDateDisplay(
      rawStart,
      rawEnd,
      rawRentang && rawRentang !== '-' ? rawRentang : documentDate
    );
    const cityLabel = resolveDudiCityLabel(student, matchedDudiObj, dudiAddress);
    const cleanAlamatBaris =
      String(
        (student.alamatDudi && student.alamatDudi !== '-' ? student.alamatDudi : '') ||
          (matchedDudiObj?.alamat && matchedDudiObj.alamat !== '-' ? matchedDudiObj.alamat : '') ||
          (dudiAddress !== '-' ? dudiAddress : '')
      ).trim() || '-';
    const nomorSuratIzin =
      String(student.noSuratPermohonan || student.No_Surat_Permohonan || '').trim() ||
      customNomorSurat;

    return (
      <div className="flex-1 flex flex-col justify-between font-serif text-[12pt] leading-[1.4] text-black">
        <div>
        {includeKop && !isOverprintOnly && <HubindIzinKop />}

        <div className="flex justify-between items-start gap-6 text-[11.5pt]">
          <table className="border-collapse">
            <tbody>
              <tr>
                <td className="pr-3 py-0.5 align-top">Nomor</td>
                <td className="pr-2 py-0.5 align-top">:</td>
                <td className="py-0.5 align-top">{nomorSuratIzin}</td>
              </tr>
              <tr>
                <td className="pr-3 py-0.5 align-top">Lamp.</td>
                <td className="pr-2 py-0.5 align-top">:</td>
                <td className="py-0.5 align-top">-</td>
              </tr>
              <tr>
                <td className="pr-3 py-0.5 align-top">Perihal</td>
                <td className="pr-2 py-0.5 align-top">:</td>
                <td className="py-0.5 align-top font-bold italic underline">
                  Permohonan Izin
                </td>
              </tr>
            </tbody>
          </table>
          <div className="shrink-0 pt-0.5">Ponorogo, {documentDate}</div>
        </div>

        <div className="mt-5 text-[11.5pt] leading-[1.4]">
          <div>Kepada Yth. Bapak / Ibu</div>
          <div className="flex items-start mt-0.5">
            <div className="w-[145px] shrink-0">Pimpinan / Direktur</div>
            <div className="flex-1 min-w-0">
              <div className="font-bold">{dudiName}</div>
              {cleanAlamatBaris !== '-' && (
                <div className="text-[11pt]">{cleanAlamatBaris}</div>
              )}
            </div>
          </div>
          <div className="flex items-start mt-0.5">
            <div className="w-[145px] shrink-0 text-right pr-6">Di</div>
            <div className="font-bold">{cityLabel}</div>
          </div>
        </div>

        <div className="mt-7 text-[11.5pt] leading-[1.45]">
          <p className="mb-2">Dengan ini kami menerangkan peserta didik kami bernama :</p>

          <table className="w-full border-collapse border border-black text-[11.5pt] my-2">
            <thead>
              <tr>
                <th className="border border-black py-1 px-2 w-14 text-center font-bold uppercase">
                  NO
                </th>
                <th className="border border-black py-1 px-3 text-center font-bold uppercase">
                  NAMA
                </th>
                <th className="border border-black py-1 px-3 w-36 text-center font-bold uppercase">
                  KELAS
                </th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="border border-black py-1 px-2 text-center">1</td>
                <td className="border border-black py-1 px-3 font-bold uppercase">
                  {studentName}
                </td>
                <td className="border border-black py-1 px-3 text-center uppercase">
                  {studentKelas}
                </td>
              </tr>
            </tbody>
          </table>

          <p className="mt-2">
            Yang sedang melaksanakan Praktek Kerja Lapangan (PKL) di perusahaan Bapak/Ibu
            Pimpinan. {getPerizinanReasonSegment(student.statusIzinOrtu)}
          </p>

          <table className="border-collapse mt-2 text-[11.5pt]">
            <tbody>
              <tr>
                <td className="w-[120px] py-0.5 font-bold align-top">Hari</td>
                <td className="pr-2 py-0.5 font-bold align-top">:</td>
                <td className="py-0.5 font-bold align-top">{hariDisplay}</td>
              </tr>
              <tr>
                <td className="w-[120px] py-0.5 font-bold align-top">Tanggal</td>
                <td className="pr-2 py-0.5 font-bold align-top">:</td>
                <td className="py-0.5 font-bold align-top">{tanggalDisplay}</td>
              </tr>
            </tbody>
          </table>

          <p className="mt-5">Demikian atas kerjasamanya kami ucapkan terima kasih</p>
        </div>

        <div className="flex justify-end mt-10 text-[11.5pt] print-avoid-break">
          <div className="text-center min-w-[235px]">
            <div>Waka Hubungan Industri</div>
            <div>SMK PGRI 2 Ponorogo</div>
            <div className="py-2 flex items-center justify-center">
              <QrCodeSvg
                value={buildOfficialQrSignaturePayload({
                  nis: rawNis,
                  idPenempatan: resolvedPlacementId,
                  docTitle: 'SURAT PERIZINAN PKL',
                  nomorSurat: nomorSuratIzin,
                  signerName: 'Herni Hardianto, S.Kom',
                  signerTitle: 'Waka Hubungan Industri',
                  dudiName,
                })}
                size={72}
                label="Ditandatangani secara elektronik"
              />
            </div>
            <div className="font-bold underline">Herni Hardianto. S. Kom</div>
          </div>
        </div>

        </div>

        {!isOverprintOnly && (
          <OfficialDocumentFooter
            documentId={buildOfficialDocumentId('IZIN', activeYear, nomorSuratIzin, rawNis, tanggalDisplay)}
            leftContent={
              <span className="font-bold uppercase">
                {studentName} - {studentKelas}
              </span>
            }
            className="mt-auto pt-6"
          />
        )}
      </div>
    );
  }

  if (docType === 'permohonan_dudi') {
    return (
      <div className="flex-1 flex flex-col justify-between font-serif text-black text-[12pt] leading-[1.35]">
        <div className="space-y-4">
        <div className="flex justify-between gap-4 font-serif text-[12pt]">
          <div>
            <div>Nomor : {customNomorSurat}</div>
            <div>Lamp. : 1 (satu) Berkas</div>
            <div>Perihal : <b>Permohonan Penempatan Praktik Kerja Industri (Prakerin)</b></div>
          </div>
          <div className="shrink-0">Ponorogo, {documentDate}</div>
        </div>

        <div className="font-serif text-[12pt] mt-4">
          Kepada Yth.<br />
          <b>Pimpinan / HRD {dudiName}</b><br />
          {dudiAddress !== '-' ? dudiAddress : 'Di Tempat'}
        </div>

        <p className="text-justify text-[12pt] mt-4">
          Dengan hormat,<br />
          Dalam rangka memenuhi tuntutan kurikulum Sekolah Menengah Kejuruan serta meningkatkan keselarasan antara kompetensi peserta didik dengan kebutuhan Dunia Usaha dan Dunia Industri (DUDI), kami memohon kesediaan Bapak/Ibu untuk berkenan menerima peserta didik kami melaksanakan Praktik Kerja Industri (Prakerin) di institusi/perusahaan yang Bapak/Ibu pimpin.
        </p>

        <table className="w-full text-[12pt] font-serif border border-black border-collapse my-2">
          <thead className="bg-slate-100">
            <tr>
              <th className="p-1.5 border border-black w-10 text-center">No</th>
              <th className="p-1.5 border border-black text-left">Nama Siswa</th>
              <th className="p-1.5 border border-black text-center w-32">NIS</th>
              <th className="p-1.5 border border-black text-left">Kompetensi Keahlian</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="p-1.5 border border-black text-center">1</td>
              <td className="p-1.5 border border-black font-bold">{studentName}</td>
              <td className="p-1.5 border border-black text-center tabular-nums">{studentNis}</td>
              <td className="p-1.5 border border-black">{studentJurusan}</td>
            </tr>
          </tbody>
        </table>

        <p className="text-justify text-[12pt]">
          Demikian permohonan ini kami sampaikan. Atas perhatian, kerjasama, dan bimbingan yang Bapak/Ibu berikan, kami sampaikan terima kasih.
        </p>

        <div className="flex justify-end mt-8 font-serif text-[12pt] print-avoid-break">
          <div className="text-center">
            <div>Kepala SMK PGRI 2 Ponorogo,</div>
            <div className="h-16" />
            <div className="font-bold underline">{kepalaSekolah || '................................................'}</div>
            <div className="text-[10.5pt] text-black">NIP. ..................................</div>
          </div>
        </div>

        </div>

        <OfficialDocumentFooter
          documentId={buildOfficialDocumentId('MOHON', activeYear, customNomorSurat, rawNis, dudiName)}
          docCode={`No : ${customNomorSurat}`}
          className="mt-auto pt-4"
        />
      </div>
    );
  }

  if (docType === 'monitoring') {
    const stageDescriptions = [
      { title: 'Tahap 1: Pengantaran Siswa', desc: 'Serah terima siswa resmi dengan pimpinan/pembimbing bengkel DUDI & briefing K3.', color: 'text-blue-900' },
      { title: 'Tahap 2: Monitoring 1', desc: 'Pengecekan adaptasi lingkungan kerja, Absensi (S/I/A), dan kedisiplinan harian.', color: 'text-indigo-900' },
      { title: 'Tahap 3: Monitoring 2', desc: 'Evaluasi perkembangan kompetensi kerja dan absensi S/I/A bulan berjalan.', color: 'text-violet-900' },
      { title: 'Tahap 4: Monitoring 3', desc: 'Monitoring teknis lanjutan, penanganan kendala lapangan, dan rekap absensi.', color: 'text-purple-900' },
      {
        title: 'Tahap 5: Monitoring 4 (Cek Pengambilan Nilai PKL)',
        desc: `Input 4 kategori nilai (K3LH, Softskills, Hardskills, Alur Bisnis Dunia Kerja) · No. Seri Blangko: ${student.noSeriBlangko || '(Belum Dialokasikan)'}`,
        color: 'text-amber-900',
        highlight: true,
      },
      { title: 'Tahap 6: Monitoring 5', desc: 'Pemantapan persiapan akhir PKL & susulan input nilai jika belum muncul di Mon 4.', color: 'text-orange-900' },
      { title: 'Tahap 7: Monitoring 6', desc: 'Finalisasi kelengkapan absensi, nilai industri, dan validasi blangko sertifikat.', color: 'text-cyan-900' },
      { title: 'Tahap 8: Penarikan Siswa', desc: 'Penjemputan resmi siswa purnatugas prakerin dan penyerahan cinderamata kemitraan sekolah.', color: 'text-emerald-900' },
    ];

    return (
      <div className="flex-1 flex flex-col justify-between font-serif text-black text-[12pt] leading-[1.35]">
        <div className="space-y-4">
        <div className="text-center font-bold uppercase underline text-[13pt] tracking-wide">
          INSTRUMEN MONITORING 8 TAHAP
        </div>
        <div className="text-center text-[12pt] text-black">
          Pokja Hubungan Industri SMK PGRI 2 Ponorogo
        </div>

        <div className="grid grid-cols-2 gap-2 text-[12pt] font-serif bg-slate-50 p-2.5 rounded-lg border border-black">
          <div><b>DUDI:</b> {dudiName}</div>
          <div><b>Guru Pendamping:</b> {student.guruPendamping || '-'}</div>
          <div><b>Peserta:</b> {studentName} ({studentKelas})</div>
          <div><b>Tahun Ajaran:</b> {activeYear}</div>
        </div>

        <div className="space-y-2.5 font-serif text-[12pt] mt-3">
          {stageDescriptions.map((st) => (
            <div
              key={st.title}
              className={
                st.highlight
                  ? 'border-2 border-amber-400 bg-amber-50/50 p-2.5 rounded-lg'
                  : 'border border-slate-400 p-2 rounded-lg'
              }
            >
              <div className={`font-bold ${st.color}`}>{st.title}</div>
              <div className="text-[11pt] text-black">
                {st.desc}
              </div>
            </div>
          ))}
        </div>
        </div>

        <OfficialDocumentFooter
          documentId={buildOfficialDocumentId('MON8', activeYear, rawNis, studentName, dudiName)}
          leftContent={
            <span className="font-bold uppercase">
              {studentName} - {studentKelas}
            </span>
          }
          className="mt-auto pt-4"
        />
      </div>
    );
  }

  if (docType === 'nilai') {
    const k3lhVal = student.nilaiK3lh ?? student.Nilai_K3LH ?? '';
    const softskillVal = student.nilaiSoftskill ?? student.Nilai_Softskills ?? student.Nilai_Softskill ?? '';
    const teknisVal =
      student.nilaiKompetensiTeknis ?? student.Nilai_Hardskills ?? student.Nilai_Kompetensi_Teknis ?? '';
    const alurBisnisVal =
      student.nilaiAlurBisnis ?? student.Nilai_Alur_Bisnis_Dunia_Kerja ?? student.Nilai_Alur_Bisnis ?? '';
    const rataRataVal =
      student.nilaiRataRata ??
      student.Nilai_rata_rata ??
      student.Nilai_Rata_Rata ??
      student.nilaiDudi ??
      student.Nilai_DUDI ??
      student.nilaiAkhir ??
      student.Nilai_Akhir ??
      '';

    const hasNumericGrade =
      String(k3lhVal).trim() !== '' &&
      String(k3lhVal).trim() !== '-' &&
      Number(k3lhVal) > 0;

    if (!hasNumericGrade) {
      const normDudi = String(dudiName || '').trim().toLowerCase();
      const dudiId = String(student.idDudi || student.ID_DUDI || '').trim();
      const matchedDudi = dudiList.find(
        (d) =>
          (dudiId && d.id === dudiId) ||
          (normDudi && normDudi !== '-' && d.namaDudi.trim().toLowerCase() === normDudi)
      );
      const pembimbingDudi = String(
        student.namaPic ||
          student.Nama_PIC ||
          matchedDudi?.namaPic ||
          matchedDudi?.namaPemimpin ||
          student.namaPemimpin ||
          student.Nama_Pemimpin ||
          ''
      ).trim();

      return (
        <LembarPenilaianKurmerSheet
          namaSiswa={studentName}
          jurusan={studentJurusan}
          kelas={studentKelas}
          namaDudi={dudiName}
          namaPembimbingDudi={pembimbingDudi}
        />
      );
    }

    const scoreRows = [
      { no: 1, title: 'K3LH', desc: 'Keselamatan, Kesehatan Kerja, Penggunaan APD & Kebersihan Area', val: k3lhVal },
      { no: 2, title: 'Softskills', desc: 'Etos Kerja, Kedisiplinan, Komunikasi & Kerjasama Tim', val: softskillVal },
      { no: 3, title: 'Hardskills', desc: 'Kompetensi Teknis Kejuruan, Kualitas Hasil Kerja & Kesesuaian SOP', val: teknisVal },
      { no: 4, title: 'Alur Bisnis Dunia Kerja', desc: 'Pemahaman Proses Operasional Industri & Budaya Kerja DUDI', val: alurBisnisVal },
    ];

    return (
      <div className="flex-1 flex flex-col justify-between font-serif text-black text-[12pt] leading-[1.35]">
        <div className="space-y-4">
        <div className="text-center font-bold uppercase underline text-[13pt] tracking-wide">
          LEMBAR PENILAIAN PRAKTIK KERJA INDUSTRI (DUDI)
        </div>
        <div className="text-center text-[12pt] text-black">
          Peserta: {studentName} ({studentNis}) · {dudiName}
        </div>

        <table className="w-full text-[12pt] font-serif border-collapse border border-black my-3">
          <thead className="bg-slate-100">
            <tr>
              <th className="border border-black p-2 w-10 text-center">No</th>
              <th className="border border-black p-2 text-left">Kategori Penilaian DUDI (Bobot Sama 25%)</th>
              <th className="border border-black p-2 w-28 text-center">Nilai DUDI</th>
            </tr>
          </thead>
          <tbody>
            {scoreRows.map((row) => (
              <tr key={row.no}>
                <td className="border border-black p-2 text-center">{row.no}</td>
                <td className="border border-black p-2">
                  <div className="font-bold">{row.title}</div>
                  <div className="text-[10.5pt] text-black">{row.desc}</div>
                </td>
                <td className="border border-black p-2 text-center font-bold tabular-nums">{row.val}</td>
              </tr>
            ))}
            <tr className="bg-slate-50 font-bold">
              <td colSpan={2} className="border border-black p-2 text-right">
                RATA-RATA NILAI DUDI ({student.predikat || '-'}):
              </td>
              <td className="border border-black p-2 text-center text-blue-800 tabular-nums text-[12pt]">
                {rataRataVal}
              </td>
            </tr>
          </tbody>
        </table>

        <div className="flex justify-between items-stretch gap-8 px-4 mt-10 font-serif text-[12pt] print-avoid-break">
          <div className="flex flex-col items-start justify-end">
            {useQrForDudi ? (
              <div className="h-[78px]" />
            ) : (
              <div className="mt-auto">
                <div className="text-black italic text-[11pt]">Cap Stempel DUDI</div>
                <div className="w-24 h-24 border border-dashed border-black rounded-full flex items-center justify-center text-[10pt] text-black">
                  STEMPEL
                </div>
              </div>
            )}
          </div>
          <div className="min-w-[230px] flex flex-col items-center text-center">
            <div>Ponorogo, {documentDate}</div>
            <div className="font-bold mt-1">Pembimbing / Kepala Industri,</div>
            <div className="h-[78px] shrink-0 flex items-center justify-center py-1">
              {useQrForDudi ? <QrCodeSvg value={verifyUrl} size={64} /> : null}
            </div>
            <div className="mt-auto">
              <div className="font-bold underline">{signName}</div>
              <div className="text-[10.5pt] text-black">{dudiName}</div>
            </div>
          </div>
        </div>
        </div>

        <OfficialDocumentFooter
          documentId={buildOfficialDocumentId('NILAI', activeYear, resolvedPlacementId || rawNis, studentName, dudiName)}
          leftContent={
            <span className="font-bold uppercase">
              {studentName} - {studentKelas}
            </span>
          }
          className="mt-auto pt-4"
        />
      </div>
    );
  }

  if (docType === 'pengantaran') {
    const guruName = student.guruPendamping || student.Guru_Pendamping || '-';
    const tglBerangkat = formatIndonesianDate(
      student.tanggalBerangkat || student.Tanggal_Berangkat,
      documentDate
    );
    const tglTarik = formatIndonesianDate(
      student.tanggalRencanaTarik || student.Tanggal_Rencana_Tarik,
      '-'
    );
    return (
      <div className="flex-1 flex flex-col justify-between font-serif text-black text-[12pt] leading-[1.35]">
        <div className="space-y-4">
        <div className="flex justify-between gap-4 font-serif text-[12pt]">
          <div>
            <div>Nomor : {customNomorSurat}</div>
            <div>Perihal : <b>Berita Acara &amp; Pengantaran Peserta PKL</b></div>
          </div>
          <div className="shrink-0">Ponorogo, {documentDate}</div>
        </div>

        <div className="font-serif text-[12pt] mt-3">
          Kepada Yth.<br />
          <b>Pimpinan / Pembimbing Industri {dudiName}</b><br />
          {dudiAddress !== '-' ? dudiAddress : 'Di Tempat'}
        </div>

        <p className="text-justify text-[12pt] mt-3">
          Dengan hormat,<br />
          Menindaklanjuti persetujuan penerimaan Praktik Kerja Industri (Prakerin) Tahun Ajaran {activeYear}, bersama ini kami menyerahkan peserta didik SMK PGRI 2 Ponorogo untuk melaksanakan Prakerin di instansi/perusahaan yang Bapak/Ibu pimpin dengan Guru Pendamping <b>{guruName}</b>:
        </p>

        <table className="w-full text-[12pt] font-serif border border-black border-collapse my-2">
          <thead className="bg-slate-100">
            <tr>
              <th className="p-1.5 border border-black text-left">Nama Peserta</th>
              <th className="p-1.5 border border-black text-center">NIS</th>
              <th className="p-1.5 border border-black text-center">Tgl Berangkat</th>
              <th className="p-1.5 border border-black text-center">Rencana Penarikan</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="p-1.5 border border-black font-bold">{studentName}</td>
              <td className="p-1.5 border border-black text-center tabular-nums">{studentNis}</td>
              <td className="p-1.5 border border-black text-center">{tglBerangkat}</td>
              <td className="p-1.5 border border-black text-center">{tglTarik}</td>
            </tr>
          </tbody>
        </table>

        <p className="text-justify text-[12pt]">
          Mohon bimbingan dan pengawasan dari pihak DUDI selama pelaksanaan PKL berlangsung. Atas kerjasama yang baik kami ucapkan terima kasih.
        </p>

        <div className="grid grid-cols-3 items-stretch gap-4 mt-10 font-serif text-[12pt] print-avoid-break">
          <div className="flex flex-col items-center text-center">
            <div>Diterima Oleh,</div>
            <div className="font-bold">Pimpinan / Pembimbing DUDI</div>
            <div className="h-[88px] shrink-0 flex items-center justify-center py-1">
              {useQrForDudi ? <QrCodeSvg value={verifyUrl} size={60} /> : null}
            </div>
            <div className="mt-auto">
              <div className="font-bold underline">{signName}</div>
              <div className="text-[10.5pt] text-black">{dudiName}</div>
            </div>
          </div>

          <div className="flex items-center justify-center">
            {includeQrCode ? (
              <QrCodeSvg
                value={mapsUrl}
                size={74}
                label="QR Lokasi Maps"
                emptyText="Link Maps belum diisi"
              />
            ) : null}
          </div>

          <div className="flex flex-col items-center text-center">
            <div className="invisible">Yang Menyerahkan,</div>
            <div className="font-bold">Guru Pendamping Sekolah,</div>
            <div className="h-[88px] shrink-0" />
            <div className="mt-auto">
              <div className="font-bold underline">{guruName !== '-' ? guruName : '................................................'}</div>
              <div className="text-[10.5pt] text-black">SMK PGRI 2 Ponorogo</div>
            </div>
          </div>
        </div>
        </div>

        <OfficialDocumentFooter
          documentId={buildOfficialDocumentId('ANTAR', activeYear, customNomorSurat, resolvedPlacementId || rawNis, dudiName)}
          leftContent={
            <span className="font-bold uppercase">
              {studentName} - {studentKelas}
            </span>
          }
          className="mt-auto pt-4"
        />
      </div>
    );
  }

  if (docType === 'penarikan') {
    const guruName = student.guruPendamping || student.Guru_Pendamping || '-';
    const tglTarik = formatIndonesianDate(
      student.tanggalRencanaTarik || student.Tanggal_Rencana_Tarik,
      documentDate
    );
    return (
      <div className="flex-1 flex flex-col justify-between font-serif text-black text-[12pt] leading-[1.35]">
        <div className="space-y-4">
        <div className="flex justify-between gap-4 font-serif text-[12pt]">
          <div>
            <div>Nomor : {customNomorSurat}</div>
            <div>Perihal : <b>Penarikan &amp; Ucapan Terima Kasih PKL</b></div>
          </div>
          <div className="shrink-0">Ponorogo, {documentDate}</div>
        </div>

        <div className="font-serif text-[12pt] mt-3">
          Kepada Yth.<br />
          <b>Pimpinan / Pembimbing Industri {dudiName}</b><br />
          {dudiAddress !== '-' ? dudiAddress : 'Di Tempat'}
        </div>

        <p className="text-justify text-[12pt] mt-3">
          Dengan hormat,<br />
          Sehubungan dengan telah berakhirnya masa Praktik Kerja Industri (Prakerin) Tahun Ajaran {activeYear} pada tanggal <b>{tglTarik}</b>, bersama ini kami menugaskan Guru Pendamping <b>{guruName}</b> untuk melaksanakan penarikan kembali peserta didik berikut:
        </p>

        <table className="w-full text-[12pt] font-serif border border-black border-collapse my-2">
          <thead className="bg-slate-100">
            <tr>
              <th className="p-1.5 border border-black w-10 text-center">No</th>
              <th className="p-1.5 border border-black text-left">Nama Siswa</th>
              <th className="p-1.5 border border-black text-center">NIS</th>
              <th className="p-1.5 border border-black text-left">Tempat PKL</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="p-1.5 border border-black text-center">1</td>
              <td className="p-1.5 border border-black font-bold">{studentName}</td>
              <td className="p-1.5 border border-black text-center tabular-nums">{studentNis}</td>
              <td className="p-1.5 border border-black">{dudiName}</td>
            </tr>
          </tbody>
        </table>

        <p className="text-justify text-[12pt]">
          Kami menyampaikan terima kasih yang sebesar-besarnya atas ilmu, pembinaan disiplin, serta kerjasama kemitraan yang telah terjalin dengan SMK PGRI 2 Ponorogo.
        </p>

        <div className="grid grid-cols-3 items-stretch gap-4 mt-10 font-serif text-[12pt] print-avoid-break">
          <div className="flex flex-col items-center text-center">
            <div>Diserahkan Kembali Oleh,</div>
            <div className="font-bold">Pimpinan / Pembimbing DUDI</div>
            <div className="h-[88px] shrink-0 flex items-center justify-center py-1">
              {useQrForDudi ? <QrCodeSvg value={verifyUrl} size={60} /> : null}
            </div>
            <div className="mt-auto">
              <div className="font-bold underline">{signName}</div>
              <div className="text-[10.5pt] text-black">{dudiName}</div>
            </div>
          </div>

          <div className="flex items-center justify-center">
            {includeQrCode ? (
              <QrCodeSvg
                value={mapsUrl}
                size={74}
                label="QR Lokasi Maps"
                emptyText="Link Maps belum diisi"
              />
            ) : null}
          </div>

          <div className="flex flex-col items-center text-center">
            <div>a.n. Kepala Sekolah,</div>
            <div className="font-bold">Waka Hubungan Industri</div>
            <div className="h-[88px] shrink-0 flex items-center justify-center py-1">
              <QrCodeSvg
                value={buildOfficialQrSignaturePayload({
                  nis: rawNis,
                  idPenempatan: resolvedPlacementId,
                  docTitle: 'PENARIKAN PKL',
                  nomorSurat: customNomorSurat,
                  signerName: 'Herni Hardianto, S.Kom',
                  signerTitle: 'Waka Hubungan Industri',
                  dudiName,
                })}
                size={60}
                label="Ditandatangani secara elektronik"
              />
            </div>
            <div className="mt-auto">
              <div className="font-bold underline">Herni Hardianto. S. Kom</div>
              <div className="text-[10.5pt] text-black">SMK PGRI 2 Ponorogo</div>
            </div>
          </div>
        </div>
        </div>

        <OfficialDocumentFooter
          documentId={buildOfficialDocumentId('TARIK', activeYear, customNomorSurat, resolvedPlacementId || rawNis, dudiName)}
          leftContent={
            <span className="font-bold uppercase">
              {studentName} - {studentKelas}
            </span>
          }
          className="mt-auto pt-4"
        />
      </div>
    );
  }

  if (docType === 'raport') {
    let nilaiK3lh =
      toSafeScore(student.nilaiK3lh ?? student.Nilai_K3LH ?? student.nilai_k3lh) ?? 0;
    let nilaiSoftskill =
      toSafeScore(
        student.nilaiSoftskill ??
          student.Nilai_Softskills ??
          student.Nilai_Softskill ??
          student.nilai_softskill
      ) ?? 0;
    let nilaiKompetensiTeknis =
      toSafeScore(
        student.nilaiKompetensiTeknis ??
          student.Nilai_Hardskills ??
          student.Nilai_Kompetensi_Teknis ??
          student.nilai_kompetensi_teknis
      ) ?? 0;
    let nilaiAlurBisnis =
      toSafeScore(
        student.nilaiAlurBisnis ??
          student.Nilai_Alur_Bisnis_Dunia_Kerja ??
          student.Nilai_Alur_Bisnis ??
          student.nilai_alur_bisnis
      ) ?? 0;

    if (
      nilaiK3lh <= 0 ||
      nilaiSoftskill <= 0 ||
      nilaiKompetensiTeknis <= 0 ||
      nilaiAlurBisnis <= 0
    ) {
      const targetDigits = stripNisSymbols(rawNis);
      const studentMonRows = (monitoringList || []).filter((m: any) => {
        const mDigits = stripNisSymbols(m.nis ?? m.NIS);
        const mPlt = String(m.idPenempatan ?? m.ID_Penempatan ?? '').trim();
        return (
          (targetDigits && mDigits && mDigits === targetDigits) ||
          (resolvedPlacementId &&
            mPlt &&
            mPlt.toLowerCase() === resolvedPlacementId.toLowerCase())
        );
      });
      for (let i = studentMonRows.length - 1; i >= 0; i--) {
        const parsed = parseGradesFromMonitoringRow(studentMonRows[i]);
        if (parsed) {
          if (nilaiK3lh <= 0) nilaiK3lh = parsed.k3lh ?? 0;
          if (nilaiSoftskill <= 0) nilaiSoftskill = parsed.softskill ?? 0;
          if (nilaiKompetensiTeknis <= 0) nilaiKompetensiTeknis = parsed.teknis ?? 0;
          if (nilaiAlurBisnis <= 0) nilaiAlurBisnis = parsed.alurBisnis ?? 0;
          break;
        }
      }
    }

    const attendance = accumulateMonitoringAttendance(
      rawNis,
      resolvedPlacementId,
      monitoringList || []
    );

    const namaInstruktur =
      String(
        matchedDudiObj?.namaPic ||
          student.namaPic ||
          student.Nama_PIC ||
          matchedDudiObj?.namaPemimpin ||
          student.namaPemimpin ||
          student.Nama_Pemimpin ||
          ''
      ).trim() || undefined;

    const tanggalMulai =
      student.tanggalBerangkat ||
      student.Tanggal_Berangkat ||
      matchedPengajuanObj?.tanggalBerangkat ||
      '-';
    const tanggalSelesai =
      student.tanggalRencanaTarik ||
      student.Tanggal_Rencana_Tarik ||
      (matchedPengajuanObj as any)?.tanggalSelesaiRencana ||
      '-';
    const tanggalTerbit =
      student.tanggalTerbit || student.Tgl_Terbit || documentDate || '-';

    return (
      <RaportPklSheet
        activeYear={activeYear}
        idPenempatan={resolvedPlacementId}
        nis={rawNis}
        nisn={studentNisn}
        namaSiswa={studentName}
        kelas={studentKelas}
        jurusan={studentJurusan}
        namaDudi={dudiName}
        tanggalMulai={tanggalMulai}
        tanggalSelesai={tanggalSelesai}
        namaInstruktur={namaInstruktur}
        namaPemimpinDudi={matchedDudiObj?.namaPemimpin || student.namaPemimpin}
        namaPembimbing={
          student.guruPendamping ||
          student.Guru_Pendamping ||
          matchedDudiObj?.guruPendamping ||
          '-'
        }
        nilaiSoftskill={nilaiSoftskill}
        nilaiK3lh={nilaiK3lh}
        nilaiKompetensiTeknis={nilaiKompetensiTeknis}
        nilaiAlurBisnis={nilaiAlurBisnis}
        attendance={attendance}
        tanggalTerbit={tanggalTerbit}
        metodeTtdDudi={metodeTtdDudi}
        signatureModeOverride={dudiSignatureMode}
        raportCriteria={raportCriteria}
      />
    );
  }

  return (
    <div
      className={`flex-1 flex flex-col justify-between p-6 rounded-xl relative font-serif text-black text-[12pt] leading-[1.35] print-avoid-break ${
        isOverprintOnly ? 'bg-transparent' : 'border-4 border-amber-300 bg-amber-50/20'
      }`}
    >
      <div className="space-y-4">
      <div className="flex justify-between items-center text-[11pt] font-serif font-bold text-amber-900 border-b border-amber-200 pb-2">
        <span>BLANGKO SERTIFIKAT RESMI</span>
        <span className="bg-amber-100 text-amber-900 px-3 py-1 rounded border border-amber-300 tabular-nums">
          NO. SERI: {student.noSeriBlangko || '(Belum Diisi)'}
        </span>
      </div>

      <div className="text-center py-4">
        <div className="text-[20pt] font-serif font-bold text-black tracking-wider">
          SERTIFIKAT PRAKERIN
        </div>
        <div className="text-[12pt] font-serif text-black mt-1">
          Nomor: 421.5 / {studentNis} / SERT.PKL / {new Date().getFullYear()}
        </div>
      </div>

      <div className="text-center text-[12pt] font-serif text-black">
        Diberikan kepada:
      </div>

      <div className="text-center text-[18pt] font-bold font-serif underline text-blue-900 my-2">
        {studentName}
      </div>

      <div className="text-center text-[12pt] font-serif text-black leading-relaxed max-w-lg mx-auto">
        Telah menyelesaikan Praktik Kerja Industri (Prakerin) di <b>{dudiName}</b> dengan Rata-rata Nilai DUDI:{' '}
        <b className="text-emerald-700 text-[13pt]">
          {student.nilaiRataRata ??
            student.Nilai_rata_rata ??
            student.Nilai_Rata_Rata ??
            student.nilaiDudi ??
            student.Nilai_DUDI ??
            student.nilaiAkhir ??
            '-'}
        </b>{' '}
        (Predikat: <b>{student.predikat || '-'}</b>).
        <div className="mt-2 pt-2 border-t border-amber-200/70 text-[11pt] text-black grid grid-cols-2 sm:grid-cols-4 gap-1.5 font-serif tabular-nums">
          <span>K3LH: <b>{student.nilaiK3lh ?? student.Nilai_K3LH ?? '-'}</b></span>
          <span>Softskills: <b>{student.nilaiSoftskill ?? student.Nilai_Softskills ?? student.Nilai_Softskill ?? '-'}</b></span>
          <span>Hardskills: <b>{student.nilaiKompetensiTeknis ?? student.Nilai_Hardskills ?? student.Nilai_Kompetensi_Teknis ?? '-'}</b></span>
          <span>Alur Bisnis: <b>{student.nilaiAlurBisnis ?? student.Nilai_Alur_Bisnis_Dunia_Kerja ?? student.Nilai_Alur_Bisnis ?? '-'}</b></span>
        </div>
      </div>

      <div className="grid grid-cols-2 items-stretch gap-8 pt-10 font-serif text-[12pt] print-avoid-break">
        <div className="flex flex-col items-center text-center">
          <div>Pimpinan / Pembimbing Dunia Industri,</div>
          <div className="h-[92px] shrink-0 flex items-center justify-center py-1">
            {useQrForDudi ? <QrCodeSvg value={verifyUrl} size={62} /> : null}
          </div>
          <div className="mt-auto">
            <div className="font-bold underline">{signName}</div>
            <div className="text-[10.5pt] text-black">{dudiName}</div>
          </div>
        </div>
        <div className="flex flex-col items-center text-center">
          <div>Kepala SMK PGRI 2 Ponorogo,</div>
          <div className="h-[92px] shrink-0" />
          <div className="mt-auto">
            <div className="font-bold underline">{kepalaSekolah || '................................................'}</div>
            <div className="text-[10.5pt] text-black">NIP. ..................................</div>
          </div>
        </div>
      </div>
      </div>

      {!isOverprintOnly && (
        <OfficialDocumentFooter
          documentId={buildOfficialDocumentId('SERT', activeYear, student.noSeriBlangko || resolvedPlacementId || rawNis, studentName)}
          leftContent={
            <span className="font-bold uppercase">
              {studentName} - {studentKelas}
            </span>
          }
          compact
          className="mt-auto pt-4"
        />
      )}
    </div>
  );
};
