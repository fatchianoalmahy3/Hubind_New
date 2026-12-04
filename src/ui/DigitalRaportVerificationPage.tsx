import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Award,
  Building2,
  CheckCircle2,
  FileText,
  Printer,
  RefreshCw,
  ShieldCheck,
  User,
} from 'lucide-react';
import { PublicPortalClient } from '../core/PublicPortalClient';
import type { DigitalRaportVerificationData } from '../core/portal/portalRaportVerification';
import { formatIndonesianDate } from '../core/utils/dateHelpers';
import { formatNisVisual } from '../core/utils/nisHelpers';
import { buildDigitalRaportVerifyUrl } from '../core/utils/raportCriteriaHelpers';
import { PrintPortal } from './PrintPortal';
import { QrCodeSvg } from './QrCodeSvg';
import {
  buildOfficialDocumentId,
  OfficialDocumentFooter,
} from './OfficialDocumentFooter';
import { RaportPklSheet } from './RaportPklSheet';
import { PreviewZoomMode, ResizablePaperPreview } from './ResizablePaperPreview';

interface DigitalRaportVerificationPageProps {
  initialNis?: string;
  initialId?: string;
  initialTab?: 'raport' | 'sertifikat';
  onBackToLanding?: () => void;
}

const DigitalCertificateSheet: React.FC<{
  data: DigitalRaportVerificationData;
  verifyUrl: string;
}> = ({ data, verifyUrl }) => {
  const certYear =
    data.tanggalTerbit && /^\d{4}/.test(data.tanggalTerbit)
      ? data.tanggalTerbit.slice(0, 4)
      : String(new Date().getFullYear());
  const nisVisual = formatNisVisual(data.nis);
  const tglMulai =
    data.tanggalMulai && data.tanggalMulai !== '-'
      ? formatIndonesianDate(data.tanggalMulai, data.tanggalMulai)
      : '-';
  const tglSelesai =
    data.tanggalSelesai && data.tanggalSelesai !== '-'
      ? formatIndonesianDate(data.tanggalSelesai, data.tanggalSelesai)
      : '-';
  const tglTerbit =
    data.tanggalTerbit && data.tanggalTerbit !== '-'
      ? formatIndonesianDate(data.tanggalTerbit, data.tanggalTerbit)
      : 'Ponorogo';
  const dudiSigner =
    (data.namaInstruktur && data.namaInstruktur !== '-' ? data.namaInstruktur : '') ||
    (data.namaPemimpin && data.namaPemimpin !== '-' ? data.namaPemimpin : '') ||
    'Pembimbing DUDI';

  return (
    <div className="flex-1 flex flex-col justify-between p-6 rounded-xl relative font-serif text-black text-[12pt] leading-[1.35] border-4 border-amber-300 bg-amber-50/20 print-avoid-break">
      <div className="space-y-4">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-[0.06] z-0"
      >
        <img
          src="/assets/logo-smk-pgri2.png"
          alt=""
          className="w-60 h-60 object-contain"
          referrerPolicy="no-referrer"
          onError={(e) => {
            e.currentTarget.style.display = 'none';
          }}
        />
      </div>

      <div className="relative z-10 flex flex-wrap justify-between items-center gap-2 text-[11pt] font-serif font-bold text-amber-900 border-b border-amber-200 pb-2">
        <span>SERTIFIKAT DIGITAL PRAKERIN · SMK PGRI 2 PONOROGO</span>
        <span className="bg-amber-100 text-amber-900 px-3 py-1 rounded border border-amber-300 tabular-nums">
          NO. SERI: {data.noSeriBlangko || '(Dalam Proses)'}
        </span>
      </div>

      <div className="relative z-10 text-center py-3">
        <div className="text-[20pt] font-serif font-bold text-black tracking-wider">
          SERTIFIKAT PRAKERIN
        </div>
        <div className="text-[11.5pt] font-serif text-black mt-1">
          Nomor: 421.5 / {nisVisual} / SERT.PKL / {certYear}
        </div>
      </div>

      <div className="relative z-10 text-center text-[11.5pt] font-serif text-black">
        Diberikan kepada:
      </div>

      <div className="relative z-10 text-center space-y-1">
        <div className="text-[18pt] font-bold font-serif underline text-blue-900 uppercase">
          {data.namaSiswa}
        </div>
        <div className="text-[10.5pt] text-black tabular-nums">
          NIS: {nisVisual} · NISN: {data.nisn && data.nisn !== '-' ? data.nisn : '-'} · Kelas:{' '}
          {data.kelas} · {data.jurusan}
        </div>
      </div>

      <div className="relative z-10 text-center text-[11.5pt] font-serif text-black leading-relaxed max-w-xl mx-auto">
        Telah menyelesaikan Praktik Kerja Industri (Prakerin) di <b>{data.namaDudi}</b>{' '}
        {tglMulai !== '-' || tglSelesai !== '-' ? (
          <span>
            ({tglMulai} s.d. {tglSelesai}){' '}
          </span>
        ) : null}
        dengan Rata-rata Nilai DUDI:{' '}
        <b className="text-emerald-700 text-[13pt] tabular-nums">
          {data.rataRata > 0 ? data.rataRata : '-'}
        </b>{' '}
        (Predikat: <b>{data.predikat || '-'}</b>).
        <div className="mt-3 pt-2.5 border-t border-amber-200/80 text-[10.5pt] text-black grid grid-cols-2 sm:grid-cols-4 gap-2 font-serif tabular-nums">
          <span>
            K3LH: <b>{data.nilaiK3lh > 0 ? data.nilaiK3lh : '-'}</b>
          </span>
          <span>
            Softskills: <b>{data.nilaiSoftskill > 0 ? data.nilaiSoftskill : '-'}</b>
          </span>
          <span>
            Hardskills: <b>{data.nilaiKompetensiTeknis > 0 ? data.nilaiKompetensiTeknis : '-'}</b>
          </span>
          <span>
            Alur Bisnis: <b>{data.nilaiAlurBisnis > 0 ? data.nilaiAlurBisnis : '-'}</b>
          </span>
        </div>
      </div>

      <div className="relative z-10 grid grid-cols-3 items-stretch gap-4 pt-8 font-serif text-[11pt] print-avoid-break">
        <div className="flex flex-col items-center text-center">
          <div className="invisible">Ponorogo, {tglTerbit}</div>
          <div>Pembimbing / Pimpinan DUDI,</div>
          <div className="h-[80px] shrink-0 flex items-center justify-center py-1">
            <QrCodeSvg value={verifyUrl} size={64} />
          </div>
          <div className="mt-auto">
            <div className="font-bold underline">{dudiSigner}</div>
            <div className="text-[10pt] text-black">{data.namaDudi}</div>
          </div>
        </div>

        <div className="flex items-center justify-center">
          <div className="inline-flex flex-col items-center gap-1 px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 font-sans text-[8.5pt]">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <span className="font-bold">Dokumen Terverifikasi</span>
            <span>TA {data.activeYear}</span>
          </div>
        </div>

        <div className="flex flex-col items-center text-center">
          <div>
            Ponorogo,{' '}
            {tglTerbit !== 'Ponorogo' && tglTerbit !== '-'
              ? tglTerbit
              : '..................................'}
          </div>
          <div>Kepala SMK PGRI 2 Ponorogo,</div>
          <div className="h-[92px] shrink-0" />
          <div className="mt-auto">
            <div className="font-bold underline">
              {data.kepalaSekolah || '................................................'}
            </div>
            <div className="text-[10pt] text-black">SMK PGRI 2 Ponorogo</div>
          </div>
        </div>
      </div>
      </div>

      <OfficialDocumentFooter
        documentId={buildOfficialDocumentId('SERT', data.activeYear, data.noSeriBlangko || data.idPenempatan || data.nis, data.namaSiswa)}
        leftContent={
          <span className="font-bold uppercase">
            {data.namaSiswa} - {data.kelas}
          </span>
        }
        compact
        className="relative z-10 mt-auto pt-4"
      />
    </div>
  );
};

export const DigitalRaportVerificationPage: React.FC<DigitalRaportVerificationPageProps> = ({
  initialNis,
  initialId,
  initialTab,
  onBackToLanding,
}) => {
  const queryParams = useMemo(() => {
    if (typeof window === 'undefined') {
      return { nis: initialNis || '', id: initialId || '', tab: initialTab };
    }
    const qs = new URLSearchParams(window.location.search);
    const qsTab = qs.get('tab');
    return {
      nis: initialNis || qs.get('nis') || '',
      id: initialId || qs.get('id') || '',
      tab:
        initialTab ||
        (qsTab === 'sertifikat' ? 'sertifikat' : qsTab === 'raport' ? 'raport' : undefined),
    };
  }, [initialNis, initialId, initialTab]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<DigitalRaportVerificationData | null>(null);
  const [activeTab, setActiveTab] = useState<'raport' | 'sertifikat'>(
    queryParams.tab || 'raport'
  );
  const [zoomMode, setZoomMode] = useState<PreviewZoomMode>('auto');

  useEffect(() => {
    if (queryParams.tab) {
      setActiveTab(queryParams.tab);
    }
  }, [queryParams.tab]);

  const handleGoHome = () => {
    if (onBackToLanding) {
      onBackToLanding();
      return;
    }
    if (typeof window !== 'undefined') {
      window.location.href = '/';
    }
  };

  const fetchVerification = async () => {
    setLoading(true);
    setError(null);
    try {
      if (!queryParams.nis && !queryParams.id) {
        setData(null);
        setError('Parameter verifikasi (NIS atau ID Penempatan) tidak ditemukan pada tautan QR.');
        return;
      }
      const res = await PublicPortalClient.verifyDigitalRaport({
        nis: queryParams.nis,
        id: queryParams.id,
      });
      if (!res?.success || !res?.found || !res?.data) {
        setData(null);
        setError(res?.message || 'Data Raport & Sertifikat Digital siswa tidak ditemukan.');
        return;
      }
      setData(res.data);
    } catch (err: any) {
      setData(null);
      setError(err?.message || 'Gagal memuat verifikasi digital dari Cloud Server.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchVerification();
  }, [queryParams.nis, queryParams.id]);

  const verifyUrl = useMemo(
    () =>
      buildDigitalRaportVerifyUrl({
        nis: data?.nis || queryParams.nis,
        idPenempatan: data?.idPenempatan || queryParams.id,
      }),
    [data?.nis, data?.idPenempatan, queryParams.nis, queryParams.id]
  );

  const renderRaportElement = (record: DigitalRaportVerificationData) => (
    <RaportPklSheet
      activeYear={record.activeYear}
      idPenempatan={record.idPenempatan}
      nis={record.nis}
      nisn={record.nisn}
      namaSiswa={record.namaSiswa}
      kelas={record.kelas}
      jurusan={record.jurusan}
      namaDudi={record.namaDudi}
      tanggalMulai={record.tanggalMulai}
      tanggalSelesai={record.tanggalSelesai}
      namaInstruktur={record.namaInstruktur}
      namaPemimpinDudi={record.namaPemimpin}
      namaPembimbing={record.guruPembimbing}
      nilaiSoftskill={record.nilaiSoftskill}
      nilaiK3lh={record.nilaiK3lh}
      nilaiKompetensiTeknis={record.nilaiKompetensiTeknis}
      nilaiAlurBisnis={record.nilaiAlurBisnis}
      attendance={record.attendance}
      tanggalTerbit={record.tanggalTerbit}
      metodeTtdDudi={record.metodeTtdDudi}
      signatureModeOverride="qr"
      raportCriteria={record.raportCriteria}
    />
  );

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 flex flex-col">
      {/* Top Verification Bar */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30 no-print">
        <div className="max-w-5xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/assets/logo-smk-pgri2.png"
              alt="Logo SMK PGRI 2 Ponorogo"
              className="w-9 h-9 object-contain shrink-0"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                <h1 className="text-sm font-bold text-[#0D2645] truncate">
                  Verifikasi Raport &amp; Sertifikat Digital PKL
                </h1>
              </div>
              <p className="text-[11px] text-slate-500 truncate">
                Terverifikasi Pokja Hubin · SMK PGRI 2 Ponorogo
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleGoHome}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Kembali ke Beranda</span>
            </button>

            {data && (
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-xs font-bold text-white shadow-xs cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Cetak / Simpan PDF</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-3 sm:px-5 py-5 space-y-4 no-print">
        {loading ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-10 flex flex-col items-center justify-center gap-3 text-center shadow-xs">
            <RefreshCw className="w-7 h-7 animate-spin text-blue-600" />
            <div className="text-sm font-bold text-slate-800">
              Memverifikasi Keaslian Raport &amp; Sertifikat Digital...
            </div>
            <p className="text-xs text-slate-500 max-w-md">
              Mengambil data nilai resmi, rekap kehadiran, dan pengesahan DUDI langsung dari Cloud Server Pokja Hubin.
            </p>
          </div>
        ) : error || !data ? (
          <div className="bg-white rounded-2xl border border-rose-200 p-8 text-center space-y-3 shadow-xs">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mx-auto">
              <AlertCircle className="w-6 h-6" />
            </div>
            <h2 className="text-base font-bold text-slate-900">Dokumen Tidak Terverifikasi</h2>
            <p className="text-xs text-slate-600 max-w-md mx-auto leading-relaxed">
              {error || 'Data Raport dan Sertifikat Digital tidak ditemukan.'}
            </p>
            <div className="pt-2 flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => void fetchVerification()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Coba Muat Ulang</span>
              </button>
              <button
                type="button"
                onClick={handleGoHome}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                <span>Kembali ke Beranda</span>
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Verified Identity Summary Banner */}
            <div className="bg-white rounded-2xl border border-emerald-200/90 p-4 sm:p-5 shadow-xs space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
                    <CheckCircle2 className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-emerald-700 uppercase tracking-wide">
                      Kredensial Digital Sah · Tahun Ajaran {data.activeYear}
                    </div>
                    <h2 className="text-base sm:text-lg font-extrabold text-slate-900 uppercase">
                      {data.namaSiswa}
                    </h2>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 mt-0.5">
                      <span className="inline-flex items-center gap-1">
                        <User className="w-3.5 h-3.5 text-slate-400" />
                        NIS {formatNisVisual(data.nis)} · NISN {data.nisn || '-'} · {data.kelas}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Building2 className="w-3.5 h-3.5 text-slate-400" />
                        {data.namaDudi}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3 self-start sm:self-center">
                  <div className="text-right">
                    <div className="text-[11px] text-slate-500">Rata-rata Nilai PKL</div>
                    <div className="text-lg font-extrabold text-blue-700 tabular-nums">
                      {data.rataRata > 0 ? data.rataRata : '-'}{' '}
                      <span className="text-xs font-semibold text-slate-600">
                        ({data.predikat || '-'})
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Document Tab Switcher */}
              <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex p-1 rounded-xl bg-slate-100 border border-slate-200">
                  <button
                    type="button"
                    onClick={() => setActiveTab('raport')}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      activeTab === 'raport'
                        ? 'bg-white text-blue-700 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>Raport PKL</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('sertifikat')}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      activeTab === 'sertifikat'
                        ? 'bg-white text-amber-700 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Award className="w-3.5 h-3.5" />
                    <span>Sertifikat PKL</span>
                  </button>
                </div>

                <div className="text-[11px] text-slate-500">
                  Instruktur DUDI: <b className="text-slate-700">{data.namaInstruktur}</b>
                </div>
              </div>
            </div>

            {/* Paper Preview */}
            <div className="bg-slate-200/70 rounded-2xl p-2 sm:p-5 border border-slate-200 flex justify-center">
              <ResizablePaperPreview
                paperSize="A4"
                zoomMode={zoomMode}
                onChangeZoomMode={setZoomMode}
                sheetClassName="font-serif text-slate-900 leading-[1.35] text-[12pt]"
              >
                {activeTab === 'raport' ? (
                  renderRaportElement(data)
                ) : (
                  <DigitalCertificateSheet data={data} verifyUrl={verifyUrl} />
                )}
              </ResizablePaperPreview>
            </div>
          </>
        )}
      </main>

      {data && (
        <PrintPortal paperSize="A4">
          <div className="print-sheet font-serif text-slate-900 leading-[1.35] text-[12pt]">
            {activeTab === 'raport' ? (
              renderRaportElement(data)
            ) : (
              <DigitalCertificateSheet data={data} verifyUrl={verifyUrl} />
            )}
          </div>
        </PrintPortal>
      )}
    </div>
  );
};
