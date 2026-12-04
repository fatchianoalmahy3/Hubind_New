export type UserRole = 'SuperAdmin' | 'Hubin' | 'Kepsek' | 'Waka' | 'Pokja' | 'Kakomli' | 'GuruPendamping' | 'Siswa';

export const MONITORING_STAGES = [
  { num: 1, value: '1. Pengantaran', shortLabel: 'Pengantaran', label: '1. Pengantaran' },
  { num: 2, value: '2. Monitoring 1', shortLabel: 'Mon 1', label: '2. Monitoring 1' },
  { num: 3, value: '3. Monitoring 2', shortLabel: 'Mon 2', label: '3. Monitoring 2' },
  { num: 4, value: '4. Monitoring 3', shortLabel: 'Mon 3', label: '4. Monitoring 3' },
  { num: 5, value: '5. Monitoring 4', shortLabel: 'Mon 4 · Nilai', label: '5. Monitoring 4' },
  { num: 6, value: '6. Monitoring 5', shortLabel: 'Mon 5', label: '6. Monitoring 5' },
  { num: 7, value: '7. Monitoring 6', shortLabel: 'Mon 6', label: '7. Monitoring 6' },
  { num: 8, value: '8. Penarikan', shortLabel: 'Penarikan', label: '8. Penarikan' },
] as const;

export type MonitoringTahapValue =
  | (typeof MONITORING_STAGES)[number]['value']
  | '4. Monitoring 3 (Cek Nilai PKL)'
  | '4. Monitoring 3 (Nilai & Sertifikat)'
  | '5. Penarikan'
  | '6. Penarikan';

export interface JurusanStagePolicy {
  enabledStages: number[];
  gradeStage?: number;
}

export interface MonitoringStageControl {
  requireSequential: boolean;
  unlockedStages: number[];
  lockedReason?: string;
  requireIssuedLetter?: boolean;
  requireStudentSignature?: boolean;
  gradeStage?: number;
  perJurusan?: Record<string, JurusanStagePolicy>;
}

export const DEFAULT_MONITORING_STAGE_CONTROL: MonitoringStageControl = {
  requireSequential: true,
  unlockedStages: [1, 2, 3, 4, 5, 6, 7, 8],
  lockedReason: '',
  requireIssuedLetter: true,
  requireStudentSignature: false,
  gradeStage: 5,
  perJurusan: {},
};

export interface Siswa {
  id: string;
  nis: string;
  nisn?: string;
  nik: string;
  nama: string;
  jenisKelamin: 'Laki-laki' | 'Perempuan';
  idJurusan?: string;
  jurusan: string;
  kelas: string;
  noHpSiswa: string;
  alamatDomisili?: string;
  namaOrtuWali?: string;
  noOrtuWali?: string;
  statusPKL: 'Belum Daftar' | 'Diajukan' | 'Diterima DUDI' | 'Sedang PKL' | 'Selesai PKL';
  fotoUrl?: string;
}

export interface Jurusan {
  id: string;
  kode: string; // DKV, RPL, TAB, TBKR, TKR, TKJ, TPM, TPL, TSM
  nama: string;
  idKakomli?: string;
  namaKakomli: string;
  nipKakomli?: string;
  kontakWA: string;
  kuotaSiswa: number;
  totalTerdaftar: number;
}

export interface Kelas {
  id: string;
  namaKelas: string; // misal: XI TKR 1, XI RPL 2
  idJurusan?: string;
  jurusan: string;
  tingkat: string;
  waliKelas: string;
  kontakWalas: string;
  jumlahSiswa: number;
}

export type MetodeTtdDudi = 'Stempel Basah' | 'QR Code Digital';

export interface Dudi {
  id: string;
  namaDudi: string;
  bidangKeahlian: string;
  alamat: string;
  wilayahKota: string;
  namaPemimpin?: string;
  namaPic: string;
  kontakPic: string;
  noTelpDudi?: string;
  linkMaps?: string;
  idGuruPendamping?: string;
  guruPendamping?: string;
  hariKerja?: string;
  jamKerja?: string;
  kuotaMaksimal: number;
  terisi: number;
  statusKerjasama: 'MoU Aktif' | 'Proses Perpanjangan' | 'Mitra Baru';
  metodeTtdDudi?: MetodeTtdDudi;
}

export interface Guru {
  id: string;
  nip?: string;
  nama: string;
  kontakWA: string;
  email?: string;
  peranUtama: 'Hubin' | 'Kakomli' | 'Wali Kelas' | 'Guru Pendamping';
  jumlahBimbingan: number;
  pin?: string;
}

export interface Pengajuan {
  id: string;
  noPengajuan: string;
  timestamp: string;
  nis: string;
  namaSiswa: string;
  jurusan: string;
  kelas: string;
  idDudi?: string;
  dudiTujuan: string;
  alamatDudi: string;
  bidangPekerjaan: string;
  namaPemimpin?: string;
  namaPic?: string;
  noTelpDudi?: string;
  hariKerja?: string;
  jamKerja?: string;
  linkMaps?: string;
  noWa: string;
  alamatDomisili?: string;
  namaOrtuWali?: string;
  noOrtuWali?: string;
  noSuratPermohonan?: string;
  tanggalKirimSurat?: string;
  statusBalasanDudi?: 'Belum Dikirim' | 'Menunggu Balasan' | 'Diterima DUDI' | 'Ditolak DUDI';
  tanggalBalasan?: string;
  linkSuratPdf?: string;
  statusKakomli: 'Pending' | 'Disetujui' | 'Ditolak';
  catatanKakomli?: string;
  statusHubin: 'Menunggu ACC Kakomli' | 'Siap Diberangkatkan' | 'Terjadwal' | 'Batal';
  idGuruPendamping?: string;
  guruPendamping?: string;
  tanggalBerangkat?: string;
}

export type PerizinanIzinOption =
  | 'Sakit di izinkan Orangtua (SO)'
  | 'Surat Dokter (SD)'
  | 'Izin (I)'
  | 'Izin dispensasi (ID)';

export interface PerizinanPKL {
  id: string;
  noPerizinan: string;
  noPengajuan?: string;
  nis: string;
  namaSiswa: string;
  jurusan: string;
  kelas: string;
  namaOrtuWali: string;
  noOrtuWali?: string;
  statusIzinOrtu: PerizinanIzinOption | '';
  tanggalMulaiIzin?: string;
  tanggalSelesaiIzin?: string;
  rentangTanggal?: string;
  noSuratPermohonan?: string;
  idDudi?: string;
  dudiTujuan: string;
  alamatDudi?: string;
  tanggalKirimSurat?: string;
  statusBalasanDudi?: 'Belum Dikirim' | 'Menunggu Balasan' | 'Diterima DUDI' | 'Ditolak DUDI';
  tanggalBalasan?: string;
  catatanPerizinan?: string;
  linkBuktiBalasan?: string;
  linkSuratPdf?: string;
}

export interface PenempatanPKL {
  id: string;
  idPenempatan: string;
  nis: string;
  namaSiswa: string;
  idDudi: string;
  namaDudi: string;
  idGuruPendamping: string;
  guruPendamping: string;
  tanggalBerangkat: string;
  tanggalRencanaTarik: string;
  statusPenempatan: 'Terjadwal' | 'Sedang Berjalan' | 'Selesai PKL' | 'Pindah DUDI' | 'Dibatalkan';
  catatanPenempatan?: string;
  nilaiK3lh?: number;
  nilaiSoftskill?: number;
  nilaiKompetensiTeknis?: number;
  nilaiAlurBisnis?: number;
  nilaiRataRata?: number;
  predikat?: 'Sangat Baik (A)' | 'Baik (B)' | 'Cukup (C)' | 'Kurang (D)';
  noSeriBlangko?: string;
  statusBlangko?: 'Tersedia' | 'Dialokasikan' | 'Tervalidasi DUDI' | 'Tercetak & Terbit' | 'Rusak / Batal';
  statusRaport?: 'Belum Diproses' | 'Siap Cetak' | 'Sudah Diterbitkan';
  tanggalTerbit?: string;
}

export type BukuLaporanStatus = 'BLM' | 'SDH' | 'TDK';

export type AktivitasSikapRating = 'Kurang' | 'Cukup' | 'Baik';

export type KondisiBengkelRating = 'Baik' | 'Cukup' | 'Kurang';

export interface KondisiBengkelCheck {
  volumePekerjaan: KondisiBengkelRating | '';
  relevansiPekerjaan: KondisiBengkelRating | '';
  kenyamanan: KondisiBengkelRating | '';
  kelayakan: KondisiBengkelRating | '';
}

export interface Monitoring {
  id: string;
  idPenempatan: string;
  nis: string;
  namaSiswa: string;
  idDudi?: string;
  dudiTujuan: string;
  alamatDudi: string;
  daftarSiswa?: string;
  jurusan: string;
  idGuruPendamping?: string;
  guruPendamping: string;
  tahap: MonitoringTahapValue | string;
  tanggalKunjungan: string;
  sakit?: number;
  izin?: number;
  alpha?: number;
  bukuLaporan?: BukuLaporanStatus | string;
  aktivitasDp?: AktivitasSikapRating | string;
  aktivitasMt?: AktivitasSikapRating | string;
  aktivitasKrt?: AktivitasSikapRating | string;
  kompetensiDidapat?: string;
  kondisiBengkel?: string;
  ttdSiswa?: string;
  nilaiPklMuncul?: boolean;
  nilaiK3lh?: number;
  nilaiSoftskill?: number;
  nilaiKompetensiTeknis?: number;
  nilaiAlurBisnis?: number;
  nilaiRataRata?: number;
  catatanKunjungan: string;
  fotoBuktiUrl?: string;
  nilaiDudiTerkumpul?: boolean;
  blangkoSertifikatBawa?: boolean;
  statusTahap: 'Belum Terlaksana' | 'Terlaksana' | 'Tervalidasi Kakomli' | 'Tervalidasi Hubin';
  verifikasiKakomli?: string;
  verifikasiHubin?: string;
}

export interface Sertifikat {
  id: string;
  idPenempatan?: string;
  nis: string;
  nisn?: string;
  namaSiswa: string;
  jurusan: string;
  kelas: string;
  idDudi?: string;
  dudiTujuan: string;
  namaPic?: string;
  metodeTtdDudi?: MetodeTtdDudi;
  nilaiK3lh: number;
  nilaiSoftskill: number;
  nilaiKompetensiTeknis: number;
  nilaiAlurBisnis: number;
  nilaiRataRata: number;
  predikat: 'Sangat Baik (A)' | 'Baik (B)' | 'Cukup (C)' | 'Kurang (D)';
  noSeriBlangko: string;
  statusBlangko: 'Tersedia' | 'Dialokasikan' | 'Tervalidasi DUDI' | 'Tercetak & Terbit' | 'Rusak / Batal';
  statusRaport: 'Belum Diproses' | 'Siap Cetak' | 'Sudah Diterbitkan';
  tanggalTerbit?: string;
}

export interface LogPenerbitanSurat {
  id: string;
  idTerbit?: string;
  idDudi: string;
  namaDudi: string;
  tahap: number;
  namaTahap: string;
  statusTerbit: 'Sudah Terbit' | 'Dibatalkan' | string;
  jenisDokumen?: string;
  nomorSurat?: string;
  tanggalTerbit?: string;
  diterbitkanOleh?: string;
  idGuruPendamping?: string;
  guruPendamping?: string;
  linkPdf?: string;
  updatedAt?: string;
}

export interface IssuedStageDetail {
  tahap: number;
  statusTerbit: string;
  jenisDokumen?: string;
  nomorSurat?: string;
  tanggalTerbit?: string;
  diterbitkanOleh?: string;
  linkPdf?: string;
}

export type PenarikanKemitraanRating = 'Bersedia' | 'Evaluasi' | 'Tidak Bersedia';
export type PenarikanJurnalStatus = 'Sudah Disahkan' | 'Belum Lengkap';
export type PenarikanSertifikatStatus = 'Sudah Diterima' | 'Diproses Sekolah' | 'Belum Ada';

export interface PenarikanMetaData {
  serahTerimaConfirmed?: boolean;
  rekomendasiKemitraan?: PenarikanKemitraanRating | '';
  jurnalStatus?: PenarikanJurnalStatus | '';
  sertifikatStatus?: PenarikanSertifikatStatus | '';
}

export type RaportScoreBand = 'sb' | 'bsh' | 'mb' | 'bb';

export interface RaportTpCriterion {
  title: string;
  sb: string;
  bsh: string;
  mb: string;
  bb: string;
}

export interface RaportCriteriaTemplateSet {
  tp1: RaportTpCriterion;
  tp2: RaportTpCriterion;
  tp3: RaportTpCriterion;
  tp4: RaportTpCriterion;
  catatanTemplate?: string;
}

export interface RaportCriteriaConfig extends RaportCriteriaTemplateSet {
  perJurusan?: Record<string, Partial<RaportCriteriaTemplateSet>>;
}

export const DEFAULT_RAPORT_CRITERIA: RaportCriteriaConfig = {
  tp1: {
    title: 'Menerapkan soft skills yang dibutuhkan dalam dunia kerja (tempat PKL)',
    sb: 'Sangat baik dalam menerapkan etika kerja, kedisiplinan, komunikasi profesional, inisiatif tinggi, serta kolaborasi tim di {dudi} ({jurusan}).',
    bsh: 'Sudah baik dan mampu menerapkan etika kerja, kedisiplinan, tanggung jawab, serta kerja sama tim selama melaksanakan PKL di {dudi}.',
    mb: 'Cukup mampu menerapkan sikap kerja, kedisiplinan, dan komunikasi di lingkungan kerja {dudi}, namun masih perlu meningkatkan konsistensi inisiatif.',
    bb: 'Perlu bimbingan intensif dalam penerapan disiplin waktu, etika komunikasi, dan tanggung jawab soft skills di lingkungan dunia kerja.',
  },
  tp2: {
    title: 'Menerapkan norma, POS dan K3LH yang ada pada dunia kerja (tempat PKL)',
    sb: 'Sangat baik dan konsisten mematuhi seluruh norma kerja, Prosedur Operasional Standar (POS), serta prosedur Keselamatan dan Kesehatan Kerja (K3LH) bidang {jurusan}.',
    bsh: 'Baik dalam mematuhi tata tertib, Prosedur Operasional Standar (POS), penggunaan APD, dan penerapan K3LH di lingkungan kerja {dudi}.',
    mb: 'Cukup memahami dan mematuhi POS serta prinsip K3LH di tempat PKL, namun masih memerlukan pengawasan berkala.',
    bb: 'Perlu pendampingan ketat dalam memahami dan menerapkan Prosedur Operasional Standar (POS) serta keselamatan kerja (K3LH).',
  },
  tp3: {
    title: 'Menerapkan kompetensi teknis yang sudah dipelajari di sekolah dan atau baru dipelajari pada dunia kerja (tempat PKL)',
    sb: 'Sangat kompeten dan terampil menerapkan serta mengembangkan kompetensi teknis keahlian {jurusan} secara mandiri dan presisi sesuai standar industri di {dudi}.',
    bsh: 'Mampu menerapkan kompetensi teknis keahlian {jurusan} dengan baik serta cepat beradaptasi terhadap perangkat dan proses kerja baru di {dudi}.',
    mb: 'Cukup mampu melaksanakan tugas teknis keahlian {jurusan} dengan arahan instruktur, namun masih perlu latihan untuk meningkatkan ketelitian.',
    bb: 'Perlu bimbingan teknis berkelanjutan dalam menguasai keterampilan dasar dan praktik kerja kompetensi keahlian {jurusan}.',
  },
  tp4: {
    title: 'Memahami alur bisnis dunia kerja tempat PKL',
    sb: 'Sangat memahami alur proses bisnis, manajemen pelayanan/produksi, standar mutu, serta budaya industri pada bidang {jurusan} di {dudi}.',
    bsh: 'Mampu memahami alur kerja, struktur layanan, dan tahapan operasional bisnis yang berjalan di {dudi} secara baik.',
    mb: 'Cukup memahami gambaran umum alur operasional dan aktivitas usaha di {dudi}, namun perlu memperdalam keterkaitan antar unit kerja.',
    bb: 'Perlu pembekalan dan pengenalan lebih lanjut mengenai alur kerja, proses bisnis, dan standar layanan dunia kerja.',
  },
  catatanTemplate:
    'Peserta didik telah menyelesaikan Praktik Kerja Lapangan (PKL) Kompetensi Keahlian {jurusan} di {dudi} dengan capaian predikat {predikat} (rata-rata {rata_rata}).',
  perJurusan: {},
};



