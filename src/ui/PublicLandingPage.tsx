import React, { useEffect, useRef, useState } from 'react';
import {
  FileText,
  UserCheck,
  Lock,
  ArrowRight,
  ChevronRight,
  AlertCircle,
  MapPin,
  Mail,
  Award,
  Search,
  QrCode,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import { PublicPortalClient } from '../core/PublicPortalClient';
import type { CertificateSearchMatch } from '../core/portal/portalRaportVerification';
import { formatNisVisual } from '../core/utils/nisHelpers';

interface PublicLandingPageProps {
  onOpenLogin: () => void;
  onOpenPengajuan: () => void;
  onOpenMonitoring: () => void;
  onOpenCertificateVerify: (
    nis: string,
    idPenempatan?: string,
    tab?: 'raport' | 'sertifikat'
  ) => void;
  currentUser?: any;
  onGoToDashboard?: () => void;
  activeYear?: string;
}

export const PublicLandingPage: React.FC<PublicLandingPageProps> = ({
  onOpenLogin,
  onOpenPengajuan,
  onOpenMonitoring,
  onOpenCertificateVerify,
  currentUser,
  onGoToDashboard,
  activeYear,
}) => {
  const [liveYear, setLiveYear] = useState<string>(activeYear || '2026/2027');
  const [isPortalConfigured, setIsPortalConfigured] = useState<boolean>(true);

  const [certQuery, setCertQuery] = useState('');
  const [certSearching, setCertSearching] = useState(false);
  const [certHasSearched, setCertHasSearched] = useState(false);
  const [certError, setCertError] = useState<string | null>(null);
  const [certResults, setCertResults] = useState<CertificateSearchMatch[]>([]);
  const qrFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (activeYear) {
      setLiveYear(activeYear);
    }
  }, [activeYear]);

  useEffect(() => {
    let active = true;
    PublicPortalClient.getConfigSummary()
      .then((data) => {
        if (!active || !data) return;
        if (data.activeYear) setLiveYear(data.activeYear);
        setIsPortalConfigured(Boolean(data.isConfigured && data.hasGasUrl));
      })
      .catch(() => {
        // Keep current fallback display silently
      });

    const prewarm = () => {
      if (!active) return;
      PublicPortalClient.prefetchPublicPortal('student');
      PublicPortalClient.prefetchPublicPortal('teacher');
      void import('./StudentApplicationWizard');
      void import('./TeacherMonitoringPortal');
      void import('./LoginModal');
    };

    const win = typeof window !== 'undefined' ? (window as any) : null;
    if (win && typeof win.requestIdleCallback === 'function') {
      const idleId = win.requestIdleCallback(prewarm, { timeout: 600 });
      return () => {
        active = false;
        if (typeof win.cancelIdleCallback === 'function') {
          win.cancelIdleCallback(idleId);
        }
      };
    }

    const timer = setTimeout(prewarm, 150);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, []);

  const handlePrefetchStudentPortal = () => {
    PublicPortalClient.prefetchPublicPortal('student');
    void import('./StudentApplicationWizard');
  };

  const handlePrefetchTeacherPortal = () => {
    PublicPortalClient.prefetchPublicPortal('teacher');
    void import('./TeacherMonitoringPortal');
  };

  const executeCertificateSearch = async (rawInput: string) => {
    const cleanQ = rawInput.trim();
    if (cleanQ.length < 2) {
      setCertError(
        'Masukkan minimal 2 karakter berupa NIS, Nama Siswa, No. Seri Blangko, No. Surat, atau tautan QR.'
      );
      setCertResults([]);
      setCertHasSearched(false);
      return;
    }

    setCertSearching(true);
    setCertError(null);
    try {
      const res = await PublicPortalClient.searchCertificateVerification(cleanQ);
      setCertHasSearched(true);
      setCertResults(Array.isArray(res?.results) ? res.results : []);
      if (!res?.success && res?.message) {
        setCertError(res.message);
      }
    } catch (err: any) {
      setCertHasSearched(true);
      setCertResults([]);
      setCertError(
        err?.message || 'Gagal memeriksa data sertifikat di Cloud Server. Coba lagi sebentar.'
      );
    } finally {
      setCertSearching(false);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void executeCertificateSearch(certQuery);
  };

  const handleQrImageSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const Detector =
      typeof window !== 'undefined' ? (window as any).BarcodeDetector : undefined;
    if (!Detector) {
      setCertError(
        'Browser ini belum mendukung pemindaian QR dari gambar secara langsung. Silakan pindai QR lewat kamera HP lalu tempel tautannya di kolom pencarian.'
      );
      return;
    }

    try {
      setCertError(null);
      const detector = new Detector({ formats: ['qr_code'] });
      const bitmap = await createImageBitmap(file);
      const codes = await detector.detect(bitmap);
      if (typeof bitmap.close === 'function') bitmap.close();
      const rawValue = String(codes?.[0]?.rawValue || '').trim();
      if (!rawValue) {
        setCertError('QR Code tidak terbaca dari gambar tersebut. Pastikan gambar tajam dan jelas.');
        return;
      }
      setCertQuery(rawValue);
      await executeCertificateSearch(rawValue);
    } catch {
      setCertError('Gagal membaca gambar QR Code. Pastikan file berupa gambar QR yang jelas.');
    }
  };

  const scrollToCekSertifikat = () => {
    const el = document.getElementById('cek-sertifikat');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="min-h-[100dvh] bg-slate-50/70 flex flex-col font-sans text-slate-800 selection:bg-[#1D4ED8] selection:text-white overflow-x-hidden">
      {/* Clean Institutional Top Bar */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200 w-full">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0 shrink-0">
            <img
              src="/assets/logo-hubind.png"
              alt="Logo Hubind SMK PGRI 2 Ponorogo"
              className="w-8 h-8 rounded-lg object-cover shrink-0 bg-[#0D2645]"
            />
            <span className="text-[15px] sm:text-base font-bold tracking-tight text-[#0D2645] whitespace-nowrap">
              Hubind Sterida
            </span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={scrollToCekSertifikat}
              className="h-9 px-3 text-xs font-semibold text-slate-700 hover:text-[#0D2645] bg-slate-100 hover:bg-slate-200/80 rounded-lg transition-colors hidden sm:inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Award className="w-3.5 h-3.5 text-[#1D4ED8]" />
              <span>Cek Sertifikat</span>
            </button>
            {currentUser ? (
              <button
                type="button"
                onClick={onGoToDashboard}
                className="h-9 px-3.5 text-xs font-semibold text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <span>Dashboard</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenLogin}
                className="h-9 px-4 text-xs font-semibold text-white bg-[#0D2645] rounded-lg hover:bg-[#163862] transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Lock className="w-3.5 h-3.5 text-blue-200" />
                <span>Login</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Institutional Portal Section */}
      <main className="flex-1 flex items-center py-10 sm:py-14 px-4 sm:px-6">
        <section className="max-w-5xl mx-auto w-full space-y-8 sm:space-y-9">
          <div className="max-w-3xl space-y-3.5">
            <p className="text-[11px] sm:text-xs font-semibold tracking-wider text-[#0D2645] uppercase">
              SMK PGRI 2 Ponorogo &middot; Pokja Hubin &middot; TA{' '}
              <span className="tabular-nums font-bold">{liveYear}</span>
            </p>

            <h1 className="text-[28px] sm:text-4xl lg:text-[44px] font-extrabold text-slate-900 tracking-tight leading-[1.12] [text-wrap:balance]">
              Portal Layanan Praktek Kerja Lapangan
            </h1>

            <p className="text-sm sm:text-[15px] text-slate-600 leading-relaxed max-w-2xl">
              Layanan resmi pengajuan penempatan PKL peserta didik, pelaporan monitoring industri guru pendamping, dan verifikasi keaslian sertifikat PKL.
            </p>

            {!isPortalConfigured && (
              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 inline-flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>Layanan Cloud Server publik sedang disiapkan oleh Admin Hubin.</span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
            {/* Portal 1: Pengajuan Siswa */}
            <div
              onMouseEnter={handlePrefetchStudentPortal}
              onTouchStart={handlePrefetchStudentPortal}
              className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-6 hover:border-[#1D4ED8]/60 transition-colors"
            >
              <div className="space-y-2.5">
                <span className="inline-flex items-center gap-2 text-xs font-semibold text-[#1D4ED8]">
                  <FileText className="w-4 h-4 shrink-0" />
                  <span>Peserta Didik</span>
                </span>
                <h2 className="text-lg font-bold text-slate-900 leading-snug">
                  Pengajuan PKL Mandiri
                </h2>
                <p className="text-xs sm:text-[13px] text-slate-600 leading-relaxed">
                  Verifikasi biodata siswa melalui NIS dan ajukan pilihan mitra DUDI aktif tahun ajaran{' '}
                  <span className="tabular-nums font-medium">{liveYear}</span>.
                </p>
              </div>

              <button
                type="button"
                onClick={onOpenPengajuan}
                onFocus={handlePrefetchStudentPortal}
                className="w-full h-10 px-4 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white font-semibold text-xs sm:text-[13px] transition-colors inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
              >
                <span>Ajukan PKL Mandiri</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>
            </div>

            {/* Portal 2: Monitoring Petugas */}
            <div
              onMouseEnter={handlePrefetchTeacherPortal}
              onTouchStart={handlePrefetchTeacherPortal}
              className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-6 hover:border-[#0D2645]/60 transition-colors"
            >
              <div className="space-y-2.5">
                <span className="inline-flex items-center gap-2 text-xs font-semibold text-[#0D2645]">
                  <UserCheck className="w-4 h-4 shrink-0" />
                  <span>Guru Pendamping</span>
                </span>
                <h2 className="text-lg font-bold text-slate-900 leading-snug">
                  Monitoring DUDI &amp; Penilaian
                </h2>
                <p className="text-xs sm:text-[13px] text-slate-600 leading-relaxed">
                  Catat kehadiran, perkembangan bimbingan di DUDI binaan, dan input nilai PKL siswa.
                </p>
              </div>

              <button
                type="button"
                onClick={onOpenMonitoring}
                onFocus={handlePrefetchTeacherPortal}
                className="w-full h-10 px-4 rounded-lg bg-[#0D2645] hover:bg-[#163862] text-white font-semibold text-xs sm:text-[13px] transition-colors inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
              >
                <span>Buka Portal Monitoring</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>
            </div>
          </div>

          {/* Portal 3: Cek Keaslian Sertifikat & Raport PKL */}
          <div
            id="cek-sertifikat"
            className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="space-y-1">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>Verifikasi Publik Resmi</span>
                </span>
                <h2 className="text-base sm:text-lg font-bold text-slate-900 leading-snug">
                  Cek Keaslian Sertifikat &amp; Raport PKL
                </h2>
                <p className="text-xs text-slate-600">
                  Masukkan NIS, Nama Siswa, No. Seri Blangko, No. Surat, atau pindai QR Code dokumen untuk memeriksa keaslian data PKL dari Cloud Server.
                </p>
              </div>
            </div>

            <form
              onSubmit={handleSearchSubmit}
              className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5"
            >
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={certQuery}
                  onChange={(e) => setCertQuery(e.target.value)}
                  placeholder="Cari NIS, Nama Siswa, No. Surat, No. Seri Blangko, atau tautan QR..."
                  className="w-full h-10 pl-9 pr-3 rounded-lg border border-slate-300 bg-white text-xs sm:text-[13px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/15"
                />
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <input
                  ref={qrFileInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleQrImageSelected}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => qrFileInputRef.current?.click()}
                  disabled={certSearching}
                  title="Pilih foto/gambar QR Code untuk dipindai"
                  className="h-10 px-3.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50"
                >
                  <QrCode className="w-4 h-4 text-[#0D2645] shrink-0" />
                  <span>Scan QR</span>
                </button>

                <button
                  type="submit"
                  disabled={certSearching}
                  className="h-10 px-4 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-60"
                >
                  {certSearching ? (
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  ) : (
                    <Award className="w-4 h-4 shrink-0" />
                  )}
                  <span>{certSearching ? 'Mencari...' : 'Cek Sertifikat'}</span>
                </button>
              </div>
            </form>

            {certError && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{certError}</span>
              </div>
            )}

            {certHasSearched && !certError && certResults.length === 0 && (
              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600">
                Data sertifikat atau raport PKL dengan kata kunci{' '}
                <b className="text-slate-800">&ldquo;{certQuery}&rdquo;</b> tidak ditemukan di Cloud Server.
              </div>
            )}

            {certResults.length > 0 && (
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg overflow-hidden">
                {certResults.map((item, idx) => (
                  <div
                    key={`${item.idPenempatan || item.nis}_${idx}`}
                    className="p-3.5 sm:px-4 bg-white hover:bg-slate-50/70 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                        <span className="text-sm font-bold text-slate-900 uppercase">
                          {item.namaSiswa}
                        </span>
                        <span className="text-xs text-slate-500 tabular-nums">
                          NIS {formatNisVisual(item.nis)}
                        </span>
                        <span className="text-xs text-slate-500">· {item.kelas}</span>
                      </div>
                      <div className="text-xs text-slate-600 truncate">
                        {item.namaDudi}
                        {item.noSeriBlangko ? ` · Seri: ${item.noSeriBlangko}` : ''}
                        {item.nomorSurat ? ` · No. Surat: ${item.nomorSurat}` : ''}
                      </div>
                      <div className="text-[11px] text-slate-500 tabular-nums">
                        Nilai Akhir PKL:{' '}
                        <b className="text-emerald-700">
                          {item.rataRata > 0 ? `${item.rataRata} (${item.predikat})` : 'Dalam Proses'}
                        </b>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          onOpenCertificateVerify(item.nis, item.idPenempatan, 'sertifikat')
                        }
                        className="h-8 px-3 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <Award className="w-3.5 h-3.5 shrink-0" />
                        <span>Lihat Sertifikat</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onOpenCertificateVerify(item.nis, item.idPenempatan, 'raport')
                        }
                        className="h-8 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <FileText className="w-3.5 h-3.5 shrink-0" />
                        <span>Raport</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </main>

      {/* Quiet Institutional Footer */}
      <footer
        id="kontak"
        className="mt-auto bg-[#0D2645] text-slate-300 pt-6 pb-[calc(1.75rem+env(safe-area-inset-bottom,0px))] sm:py-7 px-4 sm:px-6 border-t border-[#163862]"
      >
        <div className="max-w-5xl mx-auto flex flex-col md:flex-row items-start md:items-center justify-between gap-4 text-xs">
          <div className="space-y-1.5">
            <div className="font-bold text-white text-xs sm:text-sm">
              SMK PGRI 2 Ponorogo &middot; Pokja Hubungan Industri (Hubin)
            </div>
            <p className="flex items-start gap-1.5 leading-relaxed text-[11px] sm:text-xs text-slate-300">
              <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
              <span>
                Jl. Soekarno - Hatta No. 94, Kertosari, Kec. Babadan, Kabupaten Ponorogo, Jawa Timur 63491
              </span>
            </p>
            <p className="flex items-center gap-1.5 text-[11px] sm:text-xs text-slate-300">
              <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span>hubin@smkpgri2ponorogo.sch.id</span>
            </p>
          </div>

          <div className="pt-3 md:pt-0 border-t border-white/10 md:border-t-0 w-full md:w-auto flex items-center justify-between md:justify-end gap-4 shrink-0">
            {currentUser ? (
              <button
                type="button"
                onClick={onGoToDashboard}
                className="text-blue-300 font-semibold hover:text-white hover:underline cursor-pointer whitespace-nowrap"
              >
                Dashboard
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenLogin}
                className="text-slate-200 font-semibold hover:text-white inline-flex items-center gap-1.5 cursor-pointer py-1 whitespace-nowrap"
              >
                <Lock className="w-3.5 h-3.5 text-blue-300" />
                <span>Login</span>
              </button>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
};

