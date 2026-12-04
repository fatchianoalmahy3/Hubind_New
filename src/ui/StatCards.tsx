import React from 'react';
import { FilterState, StatCardConfig } from '../core/types/metadata';
import * as Icons from 'lucide-react';

interface StatCardsProps {
  configs: StatCardConfig[];
  data: any[];
  loading?: boolean;
  activeFilter?: FilterState;
  onCardClick?: (card: StatCardConfig) => void;
}

function isStatFilterActive(
  statFilter: StatCardConfig['statFilter'],
  activeFilter?: FilterState
): boolean {
  if (!statFilter || !activeFilter) return false;
  const current = activeFilter[statFilter.key];
  if (current === undefined || current === null || current === '') return false;
  if (Array.isArray(statFilter.value)) {
    if (!Array.isArray(current) || current.length !== statFilter.value.length) return false;
    return statFilter.value.every(
      (v, i) => String(current[i]).toLowerCase() === String(v).toLowerCase()
    );
  }
  if (Array.isArray(current)) return false;
  return String(current).toLowerCase() === String(statFilter.value).toLowerCase();
}

export const StatCards: React.FC<StatCardsProps> = ({
  configs,
  data,
  loading = false,
  activeFilter,
  onCardClick,
}) => {
  const getIcon = (iconName: string) => {
    const IconComponent = (Icons as any)[iconName] || Icons.Activity;
    return <IconComponent className="w-4 h-4" />;
  };

  const getVariantStyles = (variant: StatCardConfig['variant'] = 'primary') => {
    switch (variant) {
      case 'success':
        return {
          icon: 'text-emerald-600',
          change: 'text-emerald-700',
        };
      case 'warning':
        return {
          icon: 'text-amber-600',
          change: 'text-amber-700',
        };
      case 'danger':
        return {
          icon: 'text-rose-600',
          change: 'text-rose-700',
        };
      case 'info':
        return {
          icon: 'text-[#1D4ED8]',
          change: 'text-slate-600',
        };
      case 'primary':
      default:
        return {
          icon: 'text-[#0D2645]',
          change: 'text-slate-500',
        };
    }
  };

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
      {configs.map((card, idx) => {
        let val: any = 0;
        if (!loading) {
          try {
            val = card.computedValue ? card.computedValue(data) : 0;
          } catch (e) {
            console.warn(`[StatCards] Error calculating ${card.title}:`, e);
            val = 0;
          }
        }
        const styles = getVariantStyles(card.variant);
        const isActive = isStatFilterActive(card.statFilter, activeFilter);
        const isClickable = Boolean(card.statFilter && onCardClick);

        if (isClickable) {
          return (
            <button
              key={idx}
              type="button"
              onClick={() => onCardClick?.(card)}
              title={isActive ? `Hapus filter ${card.title}` : `Saring: ${card.title}`}
              className={`text-left rounded-xl p-3 sm:p-4 flex flex-col justify-between gap-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]/40 border ${
                isActive
                  ? 'bg-blue-50/40 border-[#1D4ED8] ring-1 ring-[#1D4ED8]/20'
                  : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50/50'
              }`}
            >
              <div className="flex items-start justify-between gap-2 w-full">
                <span className="text-[11px] sm:text-xs font-medium text-slate-600 leading-snug">
                  {card.title}
                </span>
                <span className={`shrink-0 ${styles.icon}`} aria-hidden="true">
                  {getIcon(card.icon)}
                </span>
              </div>
              <div className="w-full">
                {loading ? (
                  <div className="h-7 w-16 rounded-md skeleton-shimmer" aria-label={`Memuat ${card.title}`} />
                ) : (
                  <div className="flex items-baseline justify-between gap-2">
                    <div className="text-xl sm:text-2xl font-bold text-[#0D2645] tracking-tight tabular-nums leading-none">
                      {typeof val === 'number' ? val.toLocaleString('id-ID') : val}
                    </div>
                    {isActive && (
                      <span className="text-[11px] font-semibold text-[#1D4ED8] shrink-0">
                        Aktif · Lepas
                      </span>
                    )}
                  </div>
                )}
                {card.change && (
                  <p className={`mt-1 sm:mt-1.5 text-[10px] sm:text-[11px] font-medium leading-snug ${styles.change}`}>
                    {card.change}
                  </p>
                )}
              </div>
            </button>
          );
        }

        return (
          <div
            key={idx}
            className="bg-white border border-slate-200 rounded-xl p-3 sm:p-4 flex flex-col justify-between gap-2"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-[11px] sm:text-xs font-medium text-slate-600 leading-snug">
                {card.title}
              </span>
              <span className={`shrink-0 ${styles.icon}`} aria-hidden="true">
                {getIcon(card.icon)}
              </span>
            </div>
            <div>
              {loading ? (
                <div className="h-7 w-16 rounded-md skeleton-shimmer" aria-label={`Memuat ${card.title}`} />
              ) : (
                <div className="text-xl sm:text-2xl font-bold text-[#0D2645] tracking-tight tabular-nums leading-none">
                  {typeof val === 'number' ? val.toLocaleString('id-ID') : val}
                </div>
              )}
              {card.change && (
                <p className={`mt-1 sm:mt-1.5 text-[10px] sm:text-[11px] font-medium leading-snug ${styles.change}`}>
                  {card.change}
                </p>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};
