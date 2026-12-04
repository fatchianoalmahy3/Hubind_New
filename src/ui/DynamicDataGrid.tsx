import React, { useState, useRef, useEffect, useMemo } from 'react';
import { FieldConfig, SortState } from '../core/types/metadata';
import {
  ChevronUp,
  ChevronDown,
  ChevronsUpDown,
  Edit2,
  Trash2,
  CheckCircle2,
  XCircle,
  FileText,
  Image as ImageIcon,
  MoreVertical,
  Loader2,
  MessageCircle,
} from 'lucide-react';
import {
  formatIndonesianDate,
  getWibCalendarParts,
  isIsoTimestampString,
} from '../core/utils/dateHelpers';
import { formatNisInsideText, formatNisVisual } from '../core/utils/nisHelpers';
import {
  formatPhoneDisplay,
  getWhatsAppHref,
  isPhoneFieldKey,
} from '../core/utils/autoIdHelpers';
import { PaginationBar } from './PaginationBar';

function extractSemanticTextColor(badgeColor?: string): string {
  if (!badgeColor) return 'text-slate-700';
  if (badgeColor.includes('emerald')) return 'text-emerald-700';
  if (badgeColor.includes('rose')) return 'text-rose-700';
  if (badgeColor.includes('amber') || badgeColor.includes('orange')) return 'text-amber-700';
  if (badgeColor.includes('blue') || badgeColor.includes('sky') || badgeColor.includes('indigo')) {
    return 'text-[#1D4ED8]';
  }
  return 'text-[#0D2645]';
}

export interface CustomRowAction {
  name: string;
  label: string;
  icon?: any;
  color?: string;
}

interface DynamicDataGridProps<T = any> {
  fields: FieldConfig<T>[];
  data: T[];
  total: number;
  loading: boolean;
  revalidating?: boolean;
  page: number;
  pageSize: number;
  onPageChange: (p: number) => void;
  onPageSizeChange: (s: number) => void;
  sort: SortState;
  onSort: (colKey: string) => void;
  selectedIds: string[];
  onToggleSelectRow: (id: string) => void;
  onToggleSelectAll: () => void;
  onEdit: (row: T) => void;
  onDelete: (row: T) => void;
  onCustomAction?: (actionName: string, row: T) => void;
  customRowActions?: CustomRowAction[];
  readOnly?: boolean;
  viewMode?: 'table' | 'card';
  onViewModeChange?: (mode: 'table' | 'card') => void;
  visibleColumnKeys?: string[];
}

interface RowActionsProps<T> {
  row: T;
  customRowActions: CustomRowAction[];
  onCustomAction?: (actionName: string, row: T) => void;
  onEdit: (row: T) => void;
  onDelete: (row: T) => void;
  readOnly?: boolean;
  openUpward?: boolean;
  variant?: 'table' | 'card';
}

function RowActions<T>({
  row,
  customRowActions,
  onCustomAction,
  onEdit,
  onDelete,
  readOnly = false,
  openUpward = false,
  variant = 'table',
}: RowActionsProps<T>) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [menuOpen]);

  const primaryActions = customRowActions.slice(0, 2);
  const secondaryActions = customRowActions.slice(2);
  const isCard = variant === 'card';
  const rowIdText = String((row as any)?.id ?? '');

  if (isCard) {
    return (
      <div className="w-full flex items-center justify-between gap-2 relative" ref={menuRef}>
        <div className="min-w-0 flex-1 flex flex-wrap items-center gap-1.5">
          {primaryActions.length > 0 ? (
            primaryActions.map((act) => {
              const Icon = act.icon;
              return (
                <button
                  key={act.name}
                  type="button"
                  onClick={() => onCustomAction && onCustomAction(act.name, row)}
                  className={`h-8 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap max-w-full transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 ${
                    act.color || 'text-slate-700'
                  }`}
                  title={act.label}
                >
                  {Icon && <Icon className="w-3.5 h-3.5 shrink-0" />}
                  <span className="truncate">{act.label}</span>
                </button>
              );
            })
          ) : (
            <span className="font-mono text-[11px] text-slate-400 tabular-nums truncate">
              ID: {rowIdText}
            </span>
          )}
        </div>

        {!readOnly && (
          <div className="inline-flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => onEdit(row)}
              className="w-8 h-8 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-blue-700 hover:bg-blue-50 hover:border-blue-200 inline-flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
              title="Edit Data"
              aria-label="Edit Data"
            >
              <Edit2 className="w-3.5 h-3.5" />
            </button>

            {customRowActions.length === 0 ? (
              <button
                type="button"
                onClick={() => onDelete(row)}
                className="w-8 h-8 rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-rose-700 hover:bg-rose-50 hover:border-rose-200 inline-flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/40"
                title="Hapus Data"
                aria-label="Hapus Data"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setMenuOpen((prev) => !prev)}
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                className={`w-8 h-8 rounded-lg border inline-flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 ${
                  menuOpen
                    ? 'bg-slate-200 border-slate-300 text-slate-900'
                    : 'bg-white border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                }`}
                title="Aksi Lainnya"
                aria-label="Aksi Lainnya"
              >
                <MoreVertical className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        {readOnly && secondaryActions.length > 0 && (
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            className={`w-8 h-8 rounded-lg border inline-flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 ${
              menuOpen
                ? 'bg-slate-200 border-slate-300 text-slate-900'
                : 'bg-white border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-100'
            }`}
            title="Aksi Lainnya"
            aria-label="Aksi Lainnya"
          >
            <MoreVertical className="w-3.5 h-3.5" />
          </button>
        )}

        {menuOpen && (
          <div
            role="menu"
            className={`absolute right-0 w-52 bg-white rounded-xl border border-slate-200 shadow-lg py-1.5 z-30 text-left ${
              openUpward ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
            }`}
          >
            {secondaryActions.map((act) => {
              const Icon = act.icon;
              return (
                <button
                  key={act.name}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onCustomAction && onCustomAction(act.name, row);
                  }}
                  className="w-full min-h-9 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 cursor-pointer"
                >
                  {Icon && <Icon className={`w-4 h-4 shrink-0 ${act.color || 'text-slate-500'}`} />}
                  <span className="truncate">{act.label}</span>
                </button>
              );
            })}

            {!readOnly && secondaryActions.length > 0 && <div className="my-1 border-t border-slate-100" />}

            {!readOnly && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onDelete(row);
                }}
                className="w-full min-h-9 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 flex items-center gap-2.5 cursor-pointer"
              >
                <Trash2 className="w-4 h-4 text-rose-600 shrink-0" />
                <span>Hapus Data</span>
              </button>
            )}
          </div>
        )}
      </div>
    );
  }

  // Table Mode: If no custom workflow actions, render clean proportional 32x32px Edit | Delete (or Read-Only label)
  if (customRowActions.length === 0) {
    if (readOnly) {
      return <span className="text-[11px] font-medium text-slate-400">Lihat saja</span>;
    }
    return (
      <div className="inline-flex items-center justify-end gap-1">
        <button
          type="button"
          onClick={() => onEdit(row)}
          className="w-8 h-8 rounded-lg text-slate-600 hover:text-blue-700 hover:bg-blue-50 inline-flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
          title="Edit Data"
          aria-label="Edit Data"
        >
          <Edit2 className="w-3.5 h-3.5" />
        </button>
        <span className="w-px h-4 bg-slate-200" aria-hidden="true" />
        <button
          type="button"
          onClick={() => onDelete(row)}
          className="w-8 h-8 rounded-lg text-slate-500 hover:text-rose-700 hover:bg-rose-50 inline-flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/40"
          title="Hapus Data"
          aria-label="Hapus Data"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  // Table Mode with custom actions: expose primary inline action + Edit + Overflow menu (uniform h-8 height)
  return (
    <div className="inline-flex items-center justify-end gap-1.5 relative" ref={menuRef}>
      {primaryActions.map((act) => {
        const Icon = act.icon;
        return (
          <button
            key={act.name}
            type="button"
            onClick={() => onCustomAction && onCustomAction(act.name, row)}
            className={`h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 ${
              act.color || 'text-slate-700'
            }`}
            title={act.label}
          >
            {Icon && <Icon className="w-3.5 h-3.5 shrink-0" />}
            <span className="hidden xl:inline">{act.label}</span>
          </button>
        );
      })}

      {!readOnly && (
        <button
          type="button"
          onClick={() => onEdit(row)}
          className="w-8 h-8 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-blue-700 hover:bg-blue-50 hover:border-blue-200 inline-flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
          title="Edit Data"
          aria-label="Edit Data"
        >
          <Edit2 className="w-3.5 h-3.5" />
        </button>
      )}

      {(!readOnly || secondaryActions.length > 0) && (
        <button
          type="button"
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-expanded={menuOpen}
          aria-haspopup="menu"
          className={`w-8 h-8 rounded-lg border inline-flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 ${
            menuOpen
              ? 'bg-slate-200 border-slate-300 text-slate-900'
              : 'bg-white border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-100'
          }`}
          title="Aksi Lainnya"
          aria-label="Aksi Lainnya"
        >
          <MoreVertical className="w-3.5 h-3.5" />
        </button>
      )}

      {menuOpen && (
        <div
          role="menu"
          className={`absolute right-0 w-52 bg-white rounded-xl border border-slate-200 shadow-lg py-1.5 z-30 text-left ${
            openUpward ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
          }`}
        >
          {secondaryActions.map((act) => {
            const Icon = act.icon;
            return (
              <button
                key={act.name}
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onCustomAction && onCustomAction(act.name, row);
                }}
                className="w-full min-h-9 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 cursor-pointer"
              >
                {Icon && <Icon className={`w-4 h-4 shrink-0 ${act.color || 'text-slate-500'}`} />}
                <span className="truncate">{act.label}</span>
              </button>
            );
          })}

          {!readOnly && secondaryActions.length > 0 && <div className="my-1 border-t border-slate-100" />}

          {!readOnly && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                onDelete(row);
              }}
              className="w-full min-h-9 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 flex items-center gap-2.5 cursor-pointer"
            >
              <Trash2 className="w-4 h-4 text-rose-600 shrink-0" />
              <span>Hapus Data</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function renderGridCellContent<T>(field: FieldConfig<T>, row: T): React.ReactNode {
  const val = (row as any)[field.key];

  if (field.renderCell) {
    return field.renderCell(val, row);
  }

  if (field.type === 'image') {
    return val ? (
      <img
        src={val}
        alt="Thumbnail"
        referrerPolicy="no-referrer"
        className="w-9 h-9 rounded-lg object-cover border border-slate-200"
      />
    ) : (
      <div className="w-9 h-9 rounded-lg bg-slate-100 flex items-center justify-center text-slate-400 border border-slate-200">
        <ImageIcon className="w-4 h-4" />
      </div>
    );
  }

  if (field.type === 'boolean') {
    return val ? (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> Ya
      </span>
    ) : (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
        <XCircle className="w-3.5 h-3.5 shrink-0 text-slate-400" /> Belum
      </span>
    );
  }

  if (field.type === 'select' && field.options) {
    const opt = field.options.find((o) => String(o.value) === String(val));
    if (opt?.badgeColor) {
      return (
        <span
          className={`inline-flex items-center text-xs font-semibold whitespace-nowrap ${extractSemanticTextColor(
            opt.badgeColor
          )}`}
        >
          {opt.label || val}
        </span>
      );
    }
  }

  if (field.type === 'date' && val) {
    return (
      <span className="text-xs font-medium text-slate-700 whitespace-nowrap">
        {formatIndonesianDate(val)}
      </span>
    );
  }

  if (field.key === 'timestamp' && val) {
    const rawTs = String(val).trim();
    if (isIsoTimestampString(rawTs)) {
      const datePart = formatIndonesianDate(rawTs);
      const parts = getWibCalendarParts(new Date(rawTs));
      const hasTime = !(parts.hour === '00' && parts.minute === '00' && parts.second === '00');
      return (
        <span className="text-xs text-slate-700 whitespace-nowrap">
          {hasTime ? `${datePart}, ${parts.hour}:${parts.minute} WIB` : datePart}
        </span>
      );
    }
    const spaceTsMatch = rawTs.match(/^(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2})(?::\d{2})?$/);
    if (spaceTsMatch) {
      return (
        <span className="text-xs text-slate-700 whitespace-nowrap">
          {formatIndonesianDate(spaceTsMatch[1])}, {spaceTsMatch[2]} WIB
        </span>
      );
    }
  }

  if (field.key === 'nis' && val !== null && val !== undefined && val !== '') {
    return (
      <span className="font-mono text-xs font-semibold text-slate-800 tabular-nums whitespace-nowrap">
        {formatNisVisual(val)}
      </span>
    );
  }

  if (field.key === 'daftarSiswa' && val !== null && val !== undefined && val !== '') {
    return <span className="text-slate-700 text-[13px]">{formatNisInsideText(val)}</span>;
  }

  if (isPhoneFieldKey(String(field.key)) && val !== null && val !== undefined && val !== '') {
    const displayPhone = formatPhoneDisplay(val);
    const waHref = getWhatsAppHref(val);
    if (waHref) {
      return (
        <a
          href={waHref}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          title={`Chat WhatsApp ke ${displayPhone}`}
          className="inline-flex items-center gap-1.5 max-w-full font-mono text-xs font-semibold text-emerald-700 hover:text-emerald-900 hover:underline decoration-emerald-500/70 underline-offset-2 whitespace-nowrap transition-colors"
        >
          <MessageCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          <span className="truncate">{displayPhone}</span>
        </a>
      );
    }
    return (
      <span className="font-mono text-xs text-slate-700 whitespace-nowrap">
        {displayPhone}
      </span>
    );
  }

  if (typeof val === 'number') {
    return <span className="font-semibold text-slate-800 tabular-nums">{val.toLocaleString('id-ID')}</span>;
  }

  return (
    <span className="text-slate-700 text-[13px]">
      {val !== null && val !== undefined && val !== '' ? String(val) : '-'}
    </span>
  );
}

function getRowStatusText(row: any): string | null {
  const candidate =
    row.statusKakomli ||
    row.status ||
    row.statusPenempatan ||
    row.statusKerjasama ||
    row.tahap ||
    null;
  return candidate ? String(candidate) : null;
}

interface DataGridItemProps<T extends { id: string }> {
  row: T;
  tableColumns: FieldConfig<T>[];
  isSelected: boolean;
  openUpward: boolean;
  customRowActions: CustomRowAction[];
  readOnly: boolean;
  onToggleSelectRow: (id: string) => void;
  onCustomAction?: (actionName: string, row: T) => void;
  onEdit: (row: T) => void;
  onDelete: (row: T) => void;
}

const DataGridTableRow = React.memo(function DataGridTableRow<T extends { id: string }>({
  row,
  tableColumns,
  isSelected,
  openUpward,
  customRowActions,
  readOnly,
  onToggleSelectRow,
  onCustomAction,
  onEdit,
  onDelete,
}: DataGridItemProps<T>) {
  return (
    <tr
      className={`hover:bg-slate-50/90 transition-colors ${
        isSelected ? 'bg-blue-50/50' : 'bg-white'
      }`}
    >
      <td className="py-3 px-3.5 text-center align-middle">
        <input
          type="checkbox"
          checked={isSelected}
          onChange={() => onToggleSelectRow(row.id)}
          aria-label={`Pilih baris ${row.id}`}
          className="rounded text-blue-600 focus:ring-blue-500 border-slate-300 w-4 h-4 cursor-pointer"
        />
      </td>

      {tableColumns.map((col) => (
        <td key={String(col.key)} className="py-3 px-3.5 text-slate-700 align-middle">
          {renderGridCellContent(col, row)}
        </td>
      ))}

      <td className="py-2.5 px-3.5 text-right align-middle whitespace-nowrap">
        <RowActions
          row={row}
          customRowActions={customRowActions}
          onCustomAction={onCustomAction}
          onEdit={onEdit}
          onDelete={onDelete}
          readOnly={readOnly}
          openUpward={openUpward}
        />
      </td>
    </tr>
  );
}) as <T extends { id: string }>(props: DataGridItemProps<T>) => React.ReactElement;

const DataGridCardItem = React.memo(function DataGridCardItem<T extends { id: string }>({
  row,
  tableColumns,
  isSelected,
  customRowActions,
  readOnly,
  onToggleSelectRow,
  onCustomAction,
  onEdit,
  onDelete,
}: Omit<DataGridItemProps<T>, 'openUpward'>) {
  const primaryField = tableColumns[0];
  const secondaryField = tableColumns[1];
  const otherFields = tableColumns.slice(2);
  const realStatus = getRowStatusText(row);

  return (
    <div
      className={`p-4 rounded-xl border transition-colors flex flex-col justify-between ${
        isSelected
          ? 'bg-blue-50/40 border-[#1D4ED8] ring-1 ring-[#1D4ED8]/20'
          : 'bg-white border-slate-200 hover:border-slate-300'
      }`}
    >
      <div>
        <div className="flex items-start justify-between gap-2.5 border-b border-slate-100 pb-3 mb-3">
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <input
              type="checkbox"
              checked={isSelected}
              onChange={() => onToggleSelectRow(row.id)}
              aria-label={`Pilih baris ${row.id}`}
              className="mt-0.5 rounded text-[#1D4ED8] focus:ring-[#1D4ED8] border-slate-300 w-4 h-4 cursor-pointer shrink-0"
            />
            <div className="min-w-0 flex-1">
              <span className="text-[11px] font-medium text-slate-400 block truncate">
                {primaryField?.label}
              </span>
              <div className="text-xs font-bold text-[#0D2645] truncate mt-0.5">
                {primaryField ? renderGridCellContent(primaryField, row) : row.id}
              </div>
            </div>
          </div>

          {realStatus && (
            <span
              className="text-[11px] font-semibold text-[#0D2645] truncate max-w-[135px] shrink-0 text-right"
              title={realStatus}
            >
              {realStatus}
            </span>
          )}
        </div>

        {secondaryField && (
          <div className="mb-3">
            <span className="text-[11px] font-medium text-slate-400 block">
              {secondaryField.label}
            </span>
            <div className="text-sm font-bold text-slate-900 mt-0.5">
              {renderGridCellContent(secondaryField, row)}
            </div>
          </div>
        )}

        {otherFields.length > 0 && (
          <div className="grid grid-cols-2 gap-2.5 text-xs pt-2 border-t border-slate-100">
            {otherFields.map((col) => (
              <div key={String(col.key)} className="space-y-0.5 min-w-0">
                <span className="text-[11px] font-medium text-slate-400 block truncate">
                  {col.label}
                </span>
                <div className="text-slate-700 truncate font-medium text-xs">
                  {renderGridCellContent(col, row)}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="pt-3 mt-3 border-t border-slate-100 space-y-2">
        {customRowActions.length > 0 && primaryField?.key !== 'id' && (
          <div className="text-[11px] font-mono text-slate-400 tabular-nums truncate">
            ID: {row.id}
          </div>
        )}
        <RowActions
          row={row}
          customRowActions={customRowActions}
          onCustomAction={onCustomAction}
          onEdit={onEdit}
          onDelete={onDelete}
          readOnly={readOnly}
          openUpward={true}
          variant="card"
        />
      </div>
    </div>
  );
}) as <T extends { id: string }>(props: Omit<DataGridItemProps<T>, 'openUpward'>) => React.ReactElement;

export function DynamicDataGrid<T extends { id: string }>({
  fields,
  data,
  total,
  loading,
  revalidating = false,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange,
  sort,
  onSort,
  selectedIds,
  onToggleSelectRow,
  onToggleSelectAll,
  onEdit,
  onDelete,
  onCustomAction,
  customRowActions = [],
  readOnly = false,
  viewMode = 'card',
  visibleColumnKeys,
}: DynamicDataGridProps<T>) {
  const tableColumns = useMemo(() => {
    if (visibleColumnKeys && visibleColumnKeys.length > 0) {
      const visibleSet = new Set(visibleColumnKeys);
      const selected = fields.filter((f) => visibleSet.has(String(f.key)));
      if (selected.length > 0) return selected;
    }
    return fields.filter((f) => f.isTableColumn);
  }, [fields, visibleColumnKeys]);

  const selectedIdSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const isAllSelected = data.length > 0 && selectedIds.length === data.length;
  const [slowLoad, setSlowLoad] = useState(false);

  useEffect(() => {
    if (!loading) {
      setSlowLoad(false);
      return;
    }
    const timer = window.setTimeout(() => setSlowLoad(true), 2500);
    return () => window.clearTimeout(timer);
  }, [loading]);

  const skeletonWidths = ['w-20', 'w-40', 'w-28', 'w-32', 'w-24'];

  const showProgressSweep = loading || revalidating;
  const loadingMessage = slowLoad
    ? 'Sedang mengambil data terbaru dari Cloud Server, mohon tunggu...'
    : 'Memuat data dari Cloud Server...';

  if (viewMode === 'card') {
    return (
      <div className="flex flex-col gap-3">
        {showProgressSweep && (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div
              className="progress-sweep-track"
              role="progressbar"
              aria-label="Memuat atau menyinkronkan data dari Cloud Server"
            >
              <div className="progress-sweep-bar" />
            </div>
          </div>
        )}

        <div className="min-h-[300px]">
          {loading ? (
            <div className="space-y-3.5" aria-busy="true" aria-live="polite">
              <div className="px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl flex items-center gap-2.5 text-xs font-medium text-slate-600">
                <Loader2 className="w-4 h-4 animate-spin text-[#1D4ED8] shrink-0" />
                <span>{loadingMessage}</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <div key={idx} className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                      <div className="h-4 skeleton-shimmer rounded w-2/5" />
                      <div className="h-5 skeleton-shimmer rounded w-14" />
                    </div>
                    <div className="h-5 skeleton-shimmer rounded w-4/5" />
                    <div className="grid grid-cols-2 gap-2.5 pt-2">
                      <div className="h-3.5 skeleton-shimmer rounded w-full" />
                      <div className="h-3.5 skeleton-shimmer rounded w-5/6" />
                      <div className="h-3.5 skeleton-shimmer rounded w-4/5" />
                      <div className="h-3.5 skeleton-shimmer rounded w-full" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : data.length === 0 ? (
            <div className="p-12 text-center text-slate-500 bg-white rounded-xl border border-slate-200">
              <FileText className="w-10 h-10 text-slate-300 mx-auto mb-2" />
              <div className="text-sm font-semibold text-slate-800">Tidak ada data ditemukan</div>
              <div className="text-xs text-slate-500 mt-1">
                Coba sesuaikan kata kunci pencarian atau ubah filter data Anda.
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {data.map((row, idx) => (
                <DataGridCardItem
                  key={`${row.id || 'row'}_${idx}`}
                  row={row}
                  tableColumns={tableColumns}
                  isSelected={selectedIdSet.has(row.id)}
                  customRowActions={customRowActions}
                  readOnly={readOnly}
                  onToggleSelectRow={onToggleSelectRow}
                  onCustomAction={onCustomAction}
                  onEdit={onEdit}
                  onDelete={onDelete}
                />
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <PaginationBar
            page={page}
            pageSize={pageSize}
            total={total}
            onPageChange={onPageChange}
            onPageSizeChange={onPageSizeChange}
            itemLabel="data"
          />
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
      {showProgressSweep && (
        <div
          className="progress-sweep-track"
          role="progressbar"
          aria-label="Memuat atau menyinkronkan data dari Cloud Server"
        >
          <div className="progress-sweep-bar" />
        </div>
      )}

      {/* Table responsive wrapper */}
      <div className="overflow-x-auto min-h-[340px]">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
              <th className="py-3 px-3.5 w-11 text-center">
                  <input
                    type="checkbox"
                    checked={isAllSelected}
                    onChange={onToggleSelectAll}
                    aria-label="Pilih semua baris di halaman ini"
                    className="rounded text-blue-600 focus:ring-blue-500 border-slate-300 w-4 h-4 cursor-pointer"
                  />
                </th>

                {tableColumns.map((col) => {
                  const isSortable = col.isSortable !== false;
                  const isCurrentSort = sort.column === col.key;

                  return (
                    <th
                      key={String(col.key)}
                      onClick={() => isSortable && onSort(String(col.key))}
                      className={`py-3 px-3.5 select-none whitespace-nowrap ${
                        isSortable ? 'cursor-pointer hover:bg-slate-100/80 hover:text-slate-800 transition-colors' : ''
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        <span>{col.label}</span>
                        {isSortable && (
                          <span className="text-slate-400">
                            {isCurrentSort ? (
                              sort.direction === 'asc' ? (
                                <ChevronUp className="w-3.5 h-3.5 text-blue-600" />
                              ) : (
                                <ChevronDown className="w-3.5 h-3.5 text-blue-600" />
                              )
                            ) : (
                              <ChevronsUpDown className="w-3.5 h-3.5 opacity-40" />
                            )}
                          </span>
                        )}
                      </div>
                    </th>
                  );
                })}

                <th className="py-3 px-3.5 text-right whitespace-nowrap w-auto">Aksi</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <>
                  <tr className="bg-blue-50/40">
                    <td colSpan={tableColumns.length + 2} className="py-2.5 px-4">
                      <div className="flex items-center gap-2.5 text-xs font-medium text-slate-600" aria-live="polite">
                        <Loader2 className="w-4 h-4 animate-spin text-blue-600 shrink-0" />
                        <span>{loadingMessage}</span>
                      </div>
                    </td>
                  </tr>
                  {Array.from({ length: 5 }).map((_, rIdx) => (
                    <tr key={rIdx} className="bg-white">
                      <td className="py-3.5 px-3.5 text-center">
                        <div className="w-4 h-4 skeleton-shimmer rounded mx-auto" />
                      </td>
                      {tableColumns.map((col, cIdx) => (
                        <td key={String(col.key)} className="py-3.5 px-3.5">
                          <div
                            className={`h-4 skeleton-shimmer rounded ${
                              skeletonWidths[(rIdx + cIdx) % skeletonWidths.length]
                            }`}
                          />
                        </td>
                      ))}
                      <td className="py-3.5 px-3.5 text-right">
                        <div className="h-8 skeleton-shimmer rounded-lg w-20 ml-auto" />
                      </td>
                    </tr>
                  ))}
                </>
              ) : data.length === 0 ? (
                <tr>
                  <td colSpan={tableColumns.length + 2} className="p-12 text-center text-slate-500">
                    <FileText className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                    <div className="text-sm font-semibold text-slate-800">Tidak ada data ditemukan</div>
                    <div className="text-xs text-slate-500 mt-1">
                      Coba sesuaikan kata kunci pencarian atau ubah filter data Anda.
                    </div>
                  </td>
                </tr>
              ) : (
                data.map((row, idx) => (
                  <DataGridTableRow
                    key={`${row.id || 'row'}_${idx}`}
                    row={row}
                    tableColumns={tableColumns}
                    isSelected={selectedIdSet.has(row.id)}
                    openUpward={data.length >= 4 && idx >= data.length - 2}
                    customRowActions={customRowActions}
                    readOnly={readOnly}
                    onToggleSelectRow={onToggleSelectRow}
                    onCustomAction={onCustomAction}
                    onEdit={onEdit}
                    onDelete={onDelete}
                  />
                ))
              )}
            </tbody>
          </table>
      </div>
      {/* Ergonomic Pagination Bar */}
      <PaginationBar
        page={page}
        pageSize={pageSize}
        total={total}
        onPageChange={onPageChange}
        onPageSizeChange={onPageSizeChange}
        itemLabel="data"
      />
    </div>
  );
}
