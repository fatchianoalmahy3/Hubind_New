import React, { useEffect, useRef, useState } from 'react';
import { Columns, Check, RotateCcw } from 'lucide-react';
import { AppButton } from './shared';

export interface ColumnPickerOption {
  key: string;
  label: string;
  isDefault: boolean;
}

interface ColumnPickerPopoverProps {
  columns: ColumnPickerOption[];
  visibleKeys: string[];
  onChangeVisibleKeys: (nextKeys: string[]) => void;
  onResetDefault: () => void;
}

export const ColumnPickerPopover: React.FC<ColumnPickerPopoverProps> = ({
  columns,
  visibleKeys,
  onChangeVisibleKeys,
  onResetDefault,
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  if (columns.length === 0) return null;

  const visibleSet = new Set(visibleKeys);
  const visibleCount = columns.filter((c) => visibleSet.has(c.key)).length;
  const isDefaultState =
    columns.filter((c) => c.isDefault).length === visibleCount &&
    columns.every((c) => (c.isDefault ? visibleSet.has(c.key) : !visibleSet.has(c.key)));

  const toggleColumn = (key: string) => {
    const nextSet = new Set(visibleSet);
    if (nextSet.has(key)) {
      if (nextSet.size <= 1) return; // keep at least 1 visible column
      nextSet.delete(key);
    } else {
      nextSet.add(key);
    }
    const ordered = columns.map((c) => c.key).filter((k) => nextSet.has(k));
    onChangeVisibleKeys(ordered);
  };

  const selectAllColumns = () => {
    onChangeVisibleKeys(columns.map((c) => c.key));
  };

  return (
    <div className="relative shrink-0" ref={containerRef}>
      <AppButton
        variant="secondary"
        active={open || !isDefaultState}
        icon={Columns}
        iconClassName={open || !isDefaultState ? 'text-[#1D4ED8]' : 'text-slate-500'}
        iconOnlyOnMobile
        badge={!isDefaultState ? visibleCount : undefined}
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="dialog"
        title={`Pilih Kolom Tabel (${visibleCount}/${columns.length})`}
        aria-label={`Pilih Kolom Tabel (${visibleCount}/${columns.length})`}
      >
        Kolom
      </AppButton>

      {open && (
        <div
          role="dialog"
          aria-label="Pengaturan Kolom Tabel"
          className="absolute right-0 mt-1.5 w-72 bg-white rounded-xl border border-slate-200 shadow-lg z-30 overflow-hidden"
        >
          <div className="px-3.5 py-2.5 border-b border-slate-100 flex items-center justify-between gap-2 bg-slate-50/70">
            <div className="min-w-0">
              <div className="text-xs font-bold text-[#0D2645] truncate">
                Kolom Tampil ({visibleCount}/{columns.length})
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={selectAllColumns}
                className="text-[11px] font-semibold text-[#1D4ED8] hover:underline px-1.5 py-0.5 rounded cursor-pointer"
              >
                Semua
              </button>
              <span className="text-slate-300">|</span>
              <button
                type="button"
                onClick={onResetDefault}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 hover:text-[#0D2645] px-1.5 py-0.5 rounded cursor-pointer"
                title="Kembalikan kolom bawaan"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset</span>
              </button>
            </div>
          </div>

          <div className="max-h-72 overflow-y-auto p-1.5 divide-y divide-slate-50">
            {columns.map((col) => {
              const checked = visibleSet.has(col.key);
              const isLastChecked = checked && visibleCount <= 1;
              return (
                <button
                  key={col.key}
                  type="button"
                  onClick={() => toggleColumn(col.key)}
                  disabled={isLastChecked}
                  className={`w-full px-2.5 py-2 rounded-lg text-left text-xs flex items-center justify-between gap-2.5 transition-colors ${
                    isLastChecked
                      ? 'opacity-60 cursor-not-allowed'
                      : 'hover:bg-slate-50 cursor-pointer'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                        checked
                          ? 'bg-[#1D4ED8] border-[#1D4ED8] text-white'
                          : 'bg-white border-slate-300 text-transparent'
                      }`}
                    >
                      <Check className="w-3 h-3 stroke-[2.5]" />
                    </span>
                    <span
                      className={`truncate ${
                        checked ? 'font-medium text-slate-800' : 'text-slate-500'
                      }`}
                    >
                      {col.label}
                    </span>
                  </div>
                  {col.isDefault && (
                    <span className="text-[10px] font-medium text-slate-400 shrink-0">
                      Default
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
