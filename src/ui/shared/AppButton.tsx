import React from 'react';
import { Loader2 } from 'lucide-react';

export type AppButtonVariant =
  | 'primary'
  | 'secondary'
  | 'success'
  | 'indigo'
  | 'danger'
  | 'dark'
  | 'blueSoft'
  | 'emeraldSoft'
  | 'amberSoft'
  | 'roseSoft';

export type AppButtonSize = 'md' | 'sm';

const VARIANT_CLASSES: Record<AppButtonVariant, string> = {
  primary:
    'bg-[#1D4ED8] hover:bg-[#1E40AF] text-white border border-transparent focus-visible:ring-[#1D4ED8]/40',
  secondary:
    'bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 focus-visible:ring-[#1D4ED8]/40',
  success:
    'bg-emerald-700 hover:bg-emerald-800 text-white border border-transparent focus-visible:ring-emerald-600/40',
  indigo:
    'bg-[#0D2645] hover:bg-[#13355F] text-white border border-transparent focus-visible:ring-[#0D2645]/40',
  danger:
    'bg-rose-700 hover:bg-rose-800 text-white border border-transparent focus-visible:ring-rose-600/40',
  dark:
    'bg-[#0D2645] hover:bg-[#13355F] text-white border border-transparent focus-visible:ring-[#0D2645]/40',
  blueSoft:
    'bg-blue-50/80 hover:bg-blue-100/80 text-[#1D4ED8] border border-blue-200 focus-visible:ring-[#1D4ED8]/40',
  emeraldSoft:
    'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 focus-visible:ring-emerald-600/40',
  amberSoft:
    'bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 focus-visible:ring-amber-600/40',
  roseSoft:
    'bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 focus-visible:ring-rose-600/40',
};

export function getAppButtonClass({
  variant = 'secondary',
  size = 'md',
  iconOnlyOnMobile = false,
  iconOnly = false,
  active = false,
  className = '',
}: {
  variant?: AppButtonVariant;
  size?: AppButtonSize;
  iconOnlyOnMobile?: boolean;
  iconOnly?: boolean;
  active?: boolean;
  className?: string;
} = {}): string {
  const heightCls = size === 'sm' ? 'h-8' : 'h-9';
  const paddingCls = iconOnly
    ? size === 'sm'
      ? 'w-8 px-0'
      : 'w-9 px-0'
    : iconOnlyOnMobile
    ? size === 'sm'
      ? 'w-8 px-0 sm:w-auto sm:px-3'
      : 'w-9 px-0 sm:w-auto sm:px-3.5'
    : size === 'sm'
    ? 'px-3'
    : 'px-3.5';

  const variantCls = active
    ? variant === 'secondary'
      ? 'bg-slate-100 border border-slate-300 text-[#0D2645] focus-visible:ring-[#1D4ED8]/40'
      : 'bg-blue-50/80 border border-[#1D4ED8]/40 text-[#1D4ED8] focus-visible:ring-[#1D4ED8]/40'
    : VARIANT_CLASSES[variant];

  return [
    'relative text-xs font-semibold rounded-lg transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer tabular-nums disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2',
    heightCls,
    paddingCls,
    variantCls,
    className,
  ]
    .filter(Boolean)
    .join(' ');
}

export interface AppButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: AppButtonVariant;
  size?: AppButtonSize;
  icon?: React.ComponentType<{ className?: string }>;
  iconClassName?: string;
  trailingIcon?: React.ReactNode;
  loading?: boolean;
  loadingLabel?: string;
  iconOnlyOnMobile?: boolean;
  iconOnly?: boolean;
  active?: boolean;
  badge?: string | number;
  spinIconWhenLoading?: boolean;
}

export const AppButton: React.FC<AppButtonProps> = ({
  variant = 'secondary',
  size = 'md',
  icon: Icon,
  iconClassName = '',
  trailingIcon,
  loading = false,
  loadingLabel,
  iconOnlyOnMobile = false,
  iconOnly = false,
  active = false,
  badge,
  spinIconWhenLoading = false,
  disabled,
  className = '',
  children,
  title,
  type = 'button',
  ...rest
}) => {
  const computedCls = getAppButtonClass({
    variant,
    size,
    iconOnlyOnMobile,
    iconOnly,
    active,
    className,
  });

  const iconSizing = iconOnlyOnMobile ? 'w-4 h-4 sm:w-3.5 sm:h-3.5' : 'w-3.5 h-3.5';

  const renderIcon = () => {
    if (loading && !spinIconWhenLoading) {
      return <Loader2 className={`${iconSizing} animate-spin shrink-0`} />;
    }
    if (!Icon) return null;
    return (
      <Icon
        className={`${iconSizing} shrink-0 ${
          loading && spinIconWhenLoading ? 'animate-spin' : ''
        } ${iconClassName}`}
      />
    );
  };

  const labelContent = loading && loadingLabel ? loadingLabel : children;

  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={computedCls}
      title={title}
      {...rest}
    >
      {renderIcon()}
      {!iconOnly && labelContent !== undefined && labelContent !== null && (
        <span className={iconOnlyOnMobile ? 'hidden sm:inline' : undefined}>{labelContent}</span>
      )}
      {badge !== undefined && badge !== null && badge !== '' && (
        <span
          className={
            iconOnlyOnMobile
              ? 'sm:ml-0.5 max-sm:absolute max-sm:-top-1.5 max-sm:-right-1.5 px-1.5 py-0.5 rounded bg-[#1D4ED8] text-white text-[10px] sm:text-[11px] font-bold leading-none tabular-nums'
              : 'ml-0.5 px-1.5 py-0.5 rounded bg-black/10 text-[11px] font-bold leading-none tabular-nums'
          }
        >
          {badge}
        </span>
      )}
      {trailingIcon}
    </button>
  );
};
