import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpenCheck,
  Check,
  Globe,
  Layers,
  RotateCcw,
  Save,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import { GoogleSheetClient } from '../core/GoogleSheetClient';
import { ToastManager } from '../core/ToastManager';
import {
  DEFAULT_RAPORT_CRITERIA,
  type Jurusan,
  type RaportCriteriaConfig,
  type RaportCriteriaTemplateSet,
  type RaportScoreBand,
  type RaportTpCriterion,
  type UserRole,
} from '../core/types/schema';
import { generateJurusanCode, resolveJurusanDisplayName } from '../core/utils/autoIdHelpers';
import {
  getRaportBandLabel,
  normalizeRaportCriteria,
  RAPORT_TP_DEFINITIONS,
  type RaportTpKey,
} from '../core/utils/raportCriteriaHelpers';
import { JurusanService } from '../services/JurusanService';
import { AppleConfirmModal } from './AppleConfirmModal';
import { CrudLoadingOverlay, TopProgressBar } from './CrudProgressFeedback';

interface RaportCriteriaModalProps {
  isOpen: boolean;
  onClose: () => void;
  userRole: UserRole;
  onUpdated?: () => void;
}

const SCORE_BANDS: RaportScoreBand[] = ['sb', 'bsh', 'mb', 'bb'];
const ALLOWED_POJKA_HUBIND_ROLES: UserRole[] = ['SuperAdmin', 'Hubin', 'Pokja'];
const TOKEN_HINTS = [
  { token: '{jurusan}', desc: 'Nama Kompetensi Keahlian' },
  { token: '{dudi}', desc: 'Nama Mitra DUDI' },
  { token: '{nama}', desc: 'Nama Peserta Didik' },
  { token: '{rata_rata}', desc: 'Skor Rata-rata PKL' },
  { token: '{predikat}', desc: 'Predikat Nilai' },
];

export const RaportCriteriaModal: React.FC<RaportCriteriaModalProps> = ({
  isOpen,
  onClose,
  userRole,
  onUpdated,
}) => {
  const isAllowed = ALLOWED_POJKA_HUBIND_ROLES.includes(userRole);
  const client = GoogleSheetClient.getInstance();

  const [draft, setDraft] = useState<RaportCriteriaConfig>(() =>
    normalizeRaportCriteria(client.getRaportCriteria())
  );
  const [jurusanList, setJurusanList] = useState<Jurusan[]>([]);
  const [scopeTab, setScopeTab] = useState<'global' | 'jurusan'>('global');
  const [selectedJurusanCode, setSelectedJurusanCode] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [pendingConfirm, setPendingConfirm] = useState<'save' | 'reset' | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setDraft(normalizeRaportCriteria(client.getRaportCriteria()));
    setScopeTab('global');
    setPendingConfirm(null);

    JurusanService.getInstance()
      .getAll()
      .then((rows) => {
        setJurusanList(rows);
        if (rows.length > 0) {
          const firstCode = (rows[0].kode || generateJurusanCode(rows[0].nama) || '')
            .trim()
            .toUpperCase();
          if (firstCode) {
            setSelectedJurusanCode((prev) => prev || firstCode);
          }
        }
      })
      .catch(() => {});
  }, [isOpen]);

  const jurusanOptions = useMemo(() => {
    const map = new Map<string, { code: string; name: string }>();
    for (const j of jurusanList) {
      const code = (j.kode || generateJurusanCode(j.nama) || '').trim().toUpperCase();
      if (!code) continue;
      if (!map.has(code)) {
        map.set(code, {
          code,
          name: j.nama || resolveJurusanDisplayName(code) || code,
        });
      }
    }
    if (draft.perJurusan) {
      for (const code of Object.keys(draft.perJurusan)) {
        const clean = code.trim().toUpperCase();
        if (clean && !map.has(clean)) {
          map.set(clean, {
            code: clean,
            name: resolveJurusanDisplayName(clean) || clean,
          });
        }
      }
    }
    return Array.from(map.values()).sort((a, b) => a.code.localeCompare(b.code));
  }, [jurusanList, draft.perJurusan]);

  useEffect(() => {
    if (scopeTab === 'jurusan' && !selectedJurusanCode && jurusanOptions.length > 0) {
      setSelectedJurusanCode(jurusanOptions[0].code);
    }
  }, [scopeTab, selectedJurusanCode, jurusanOptions]);

  if (!isOpen) return null;

  if (!isAllowed) {
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
        onClick={onClose}
      >
        <div
          className="bg-white rounded-2xl border border-rose-200 max-w-md w-full p-6 space-y-4 shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center gap-3 text-rose-700">
            <ShieldAlert className="w-6 h-6 shrink-0" />
            <h3 className="text-sm font-bold">Akses Terbatas — Pokja Hubind</h3>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            Pengaturan Kriteria Deskripsi Raport PKL hanya dapat diakses dan diubah oleh Pokja Hubind (SuperAdmin, Hubin, atau Pokja).
          </p>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              Tutup
            </button>
          </div>
        </div>
      </div>
    );
  }

  const activeJurusanOverride: Partial<RaportCriteriaTemplateSet> | undefined =
    scopeTab === 'jurusan' && selectedJurusanCode
      ? draft.perJurusan?.[selectedJurusanCode]
      : undefined;

  const updateGlobalTpField = (
    tpKey: RaportTpKey,
    field: keyof RaportTpCriterion,
    value: string
  ) => {
    setDraft((prev) => ({
      ...prev,
      [tpKey]: {
        ...prev[tpKey],
        [field]: value,
      },
    }));
  };

  const updateJurusanTpField = (
    jurCode: string,
    tpKey: RaportTpKey,
    field: keyof RaportTpCriterion,
    value: string
  ) => {
    setDraft((prev) => {
      const currentOverrides = prev.perJurusan || {};
      const existingJur = currentOverrides[jurCode] || {};
      const baseTp = existingJur[tpKey] || { ...prev[tpKey] };
      return {
        ...prev,
        perJurusan: {
          ...currentOverrides,
          [jurCode]: {
            ...existingJur,
            [tpKey]: {
              ...baseTp,
              [field]: value,
            },
          },
        },
      };
    });
  };

  const handleClearJurusanOverride = (jurCode: string) => {
    setDraft((prev) => {
      const nextOverrides = { ...(prev.perJurusan || {}) };
      delete nextOverrides[jurCode];
      return {
        ...prev,
        perJurusan: nextOverrides,
      };
    });
  };

  const handleResetDefault = () => {
    if (scopeTab === 'jurusan' && selectedJurusanCode) {
      handleClearJurusanOverride(selectedJurusanCode);
      ToastManager.getInstance().show(
        `Override ${selectedJurusanCode} Dihapus`,
        'info',
        'Jurusan ini sekarang mengikuti standar deskripsi global.'
      );
      return;
    }
    setDraft(normalizeRaportCriteria(DEFAULT_RAPORT_CRITERIA));
    ToastManager.getInstance().show(
      'Reset ke Standar Sekolah',
      'info',
      'Draft kriteria global dikembalikan ke bawaan SMK PGRI 2 Ponorogo. Klik Simpan untuk menerapkan.'
    );
  };

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const normalized = normalizeRaportCriteria(draft);
      const ok = await client.updateRaportCriteria(normalized);
      if (ok) {
        onUpdated?.();
        onClose();
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/65 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="relative bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-5xl max-h-[93vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/80 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#0D2645] text-white flex items-center justify-center shrink-0">
              <BookOpenCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm sm:text-base font-bold text-[#0D2645]">
                  Kriteria Deskripsi Raport PKL
                </h2>
                <span className="px-2 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-[10.5px] font-bold text-blue-700">
                  Khusus Pokja Hubind
                </span>
              </div>
              <p className="text-[11.5px] text-slate-500 truncate">
                Atur kalimat deskripsi otomatis berdasarkan rentang skor (TP1–TP4), catatan raport, serta variasi per jurusan.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Tutup pengaturan kriteria raport"
            className="w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center cursor-pointer shrink-0 disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <TopProgressBar
          active={saving}
          label="Menyimpan kriteria deskripsi raport ke Cloud Server"
        />

        {/* Scope Tabs & Token Reference */}
        <div className="px-5 py-3 border-b border-slate-200 bg-white flex flex-col lg:flex-row lg:items-center justify-between gap-3 shrink-0">
          <div className="inline-flex p-1 rounded-xl bg-slate-100 border border-slate-200 self-start">
            <button
              type="button"
              onClick={() => setScopeTab('global')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                scopeTab === 'global'
                  ? 'bg-white text-blue-700 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              <span>Standar Global (Semua Jurusan)</span>
            </button>
            <button
              type="button"
              onClick={() => setScopeTab('jurusan')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                scopeTab === 'jurusan'
                  ? 'bg-white text-indigo-700 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>
                Khusus Per Jurusan ({Object.keys(draft.perJurusan || {}).length})
              </span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
            <span className="font-semibold text-slate-700 inline-flex items-center gap-1 mr-1">
              <Sparkles className="w-3 h-3 text-amber-500" />
              Token otomatis:
            </span>
            {TOKEN_HINTS.map((item) => (
              <span
                key={item.token}
                title={item.desc}
                className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 font-mono text-[10.5px] text-slate-700"
              >
                {item.token}
              </span>
            ))}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5 bg-slate-50/50">
          {scopeTab === 'jurusan' && (
            <div className="bg-indigo-50/70 border border-indigo-200 rounded-2xl p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <label className="block text-xs font-bold text-indigo-950 mb-1">
                    Pilih Kompetensi Keahlian untuk Disesuaikan:
                  </label>
                  <select
                    value={selectedJurusanCode}
                    onChange={(e) => setSelectedJurusanCode(e.target.value)}
                    className="w-full sm:w-80 px-3 py-2 rounded-xl bg-white border border-indigo-300 text-xs font-bold text-slate-800"
                  >
                    {jurusanOptions.map((opt) => {
                      const hasCustom = Boolean(draft.perJurusan?.[opt.code]);
                      return (
                        <option key={opt.code} value={opt.code}>
                          {opt.code} — {opt.name} {hasCustom ? '(Kustom Aktif)' : '(Ikuti Global)'}
                        </option>
                      );
                    })}
                  </select>
                </div>

                {selectedJurusanCode && activeJurusanOverride ? (
                  <button
                    type="button"
                    onClick={() => handleClearJurusanOverride(selectedJurusanCode)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-semibold cursor-pointer self-start sm:self-end"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Hapus Kustom {selectedJurusanCode}</span>
                  </button>
                ) : (
                  <div className="text-[11px] text-indigo-800 max-w-md leading-relaxed">
                    Saat ini jurusan <b>{selectedJurusanCode || '-'}</b> mengikuti deskripsi global. Mengubah teks di bawah ini akan membuat aturan khusus untuk jurusan tersebut.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 4 Tujuan Pembelajaran Cards */}
          <div className="space-y-4">
            {RAPORT_TP_DEFINITIONS.map((tpMeta, idx) => {
              const globalTp = draft[tpMeta.key];
              const overrideTp =
                scopeTab === 'jurusan' && selectedJurusanCode
                  ? activeJurusanOverride?.[tpMeta.key]
                  : undefined;
              const currentTp = overrideTp || globalTp;

              return (
                <div
                  key={tpMeta.key}
                  className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded-md bg-[#0D2645] text-white text-[10.5px] font-bold">
                          TP {idx + 1}
                        </span>
                        <h3 className="text-xs sm:text-sm font-bold text-slate-900">
                          {tpMeta.shortLabel}
                        </h3>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">{tpMeta.officialLabel}</p>
                    </div>

                    {scopeTab === 'jurusan' && (
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10.5px] font-semibold border ${
                          overrideTp
                            ? 'bg-indigo-50 border-indigo-200 text-indigo-700'
                            : 'bg-slate-100 border-slate-200 text-slate-600'
                        }`}
                      >
                        {overrideTp ? (
                          <>
                            <Check className="w-3 h-3" /> Kustom {selectedJurusanCode}
                          </>
                        ) : (
                          'Mengikuti Global'
                        )}
                      </span>
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Judul Tujuan Pembelajaran (Label Internal Kriteria):
                    </label>
                    <input
                      type="text"
                      value={currentTp.title}
                      onChange={(e) => {
                        if (scopeTab === 'jurusan' && selectedJurusanCode) {
                          updateJurusanTpField(selectedJurusanCode, tpMeta.key, 'title', e.target.value);
                        } else {
                          updateGlobalTpField(tpMeta.key, 'title', e.target.value);
                        }
                      }}
                      className="w-full px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                    />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {SCORE_BANDS.map((band) => (
                      <div key={band} className="space-y-1">
                        <label className="block text-[11px] font-bold text-slate-700">
                          Skor {getRaportBandLabel(band)}
                        </label>
                        <textarea
                          rows={3}
                          value={currentTp[band]}
                          onChange={(e) => {
                            if (scopeTab === 'jurusan' && selectedJurusanCode) {
                              updateJurusanTpField(
                                selectedJurusanCode,
                                tpMeta.key,
                                band,
                                e.target.value
                              );
                            } else {
                              updateGlobalTpField(tpMeta.key, band, e.target.value);
                            }
                          }}
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs text-slate-800 leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Catatan Raport Template */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs space-y-2">
            <label className="block text-xs font-bold text-slate-900">
              Template Kotak &ldquo;Catatan :&rdquo; pada Raport PKL
              {scopeTab === 'jurusan' && selectedJurusanCode ? ` (${selectedJurusanCode})` : ''}
            </label>
            <textarea
              rows={3}
              value={
                scopeTab === 'jurusan' && selectedJurusanCode
                  ? activeJurusanOverride?.catatanTemplate ?? draft.catatanTemplate ?? ''
                  : draft.catatanTemplate ?? ''
              }
              onChange={(e) => {
                const val = e.target.value;
                if (scopeTab === 'jurusan' && selectedJurusanCode) {
                  setDraft((prev) => {
                    const currentOverrides = prev.perJurusan || {};
                    const existingJur = currentOverrides[selectedJurusanCode] || {};
                    return {
                      ...prev,
                      perJurusan: {
                        ...currentOverrides,
                        [selectedJurusanCode]: {
                          ...existingJur,
                          catatanTemplate: val,
                        },
                      },
                    };
                  });
                } else {
                  setDraft((prev) => ({
                    ...prev,
                    catatanTemplate: val,
                  }));
                }
              }}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs text-slate-800 leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            />
            <div className="flex items-start gap-1.5 text-[11px] text-slate-500">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
              <span>
                Token <code className="font-mono text-slate-700">{'{jurusan}'}</code> otomatis menampilkan nama lengkap kompetensi keahlian siswa saat raport dicetak atau diverifikasi melalui QR.
              </span>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50/80 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setPendingConfirm('reset')}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>
              {scopeTab === 'jurusan' && selectedJurusanCode
                ? `Reset ${selectedJurusanCode} ke Global`
                : 'Reset Default Sekolah'}
            </span>
          </button>

          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer disabled:opacity-50"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={() => setPendingConfirm('save')}
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Menyimpan...' : 'Simpan Kriteria Raport'}</span>
            </button>
          </div>
        </div>

        <CrudLoadingOverlay
          visible={saving}
          title="Menyimpan Kriteria Deskripsi Raport..."
          subtitle="Perubahan standar deskripsi TP1–TP4 sedang disinkronkan ke Cloud Server."
        />
      </div>

      <AppleConfirmModal
        isOpen={Boolean(pendingConfirm)}
        onClose={() => !saving && setPendingConfirm(null)}
        onConfirm={() => {
          if (pendingConfirm === 'reset') {
            handleResetDefault();
            setPendingConfirm(null);
            return;
          }
          if (pendingConfirm === 'save') {
            void handleSave().finally(() => setPendingConfirm(null));
          }
        }}
        title={
          pendingConfirm === 'reset'
            ? scopeTab === 'jurusan' && selectedJurusanCode
              ? `Reset Kustomisasi ${selectedJurusanCode} ke Global?`
              : 'Reset Kriteria Global ke Standar Sekolah?'
            : 'Simpan Kriteria Deskripsi Raport ke Cloud Server?'
        }
        description={
          pendingConfirm === 'reset'
            ? scopeTab === 'jurusan' && selectedJurusanCode
              ? `Aturan khusus jurusan ${selectedJurusanCode} akan dihapus dari draft dan mengikuti deskripsi global.`
              : 'Seluruh draft deskripsi TP1–TP4 global akan dikembalikan ke bawaan standar SMK PGRI 2 Ponorogo.'
            : 'Standar deskripsi TP1–TP4 dan catatan raport akan disimpan ke Cloud Server dan otomatis dipakai saat cetak raport & verifikasi QR.'
        }
        sheetName="Konfigurasi_Workspace"
        confirmText={pendingConfirm === 'reset' ? 'Ya, Reset Draft' : 'Ya, Simpan Kriteria'}
        variant={pendingConfirm === 'reset' ? 'danger' : 'primary'}
        loading={saving}
      />
    </div>
  );
};
