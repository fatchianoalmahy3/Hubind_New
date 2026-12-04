import React from 'react';

interface PageHeaderProps {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  badge?: React.ReactNode;
  icon?: React.ComponentType<{ className?: string }>;
  iconContainerClassName?: string;
  actions?: React.ReactNode;
  actionsLayout?: 'inline' | 'below';
  className?: string;
}

export const PageHeader: React.FC<PageHeaderProps> = ({
  title,
  subtitle,
  badge,
  icon: Icon,
  iconContainerClassName = 'w-9 h-9 rounded-lg bg-slate-50 border border-slate-200 text-[#0D2645] flex items-center justify-center shrink-0',
  actions,
  actionsLayout = 'inline',
  className = '',
}) => {
  const isStacked = actionsLayout === 'below';
  return (
    <div
      className={`flex flex-col ${
        isStacked ? 'gap-3' : 'xl:flex-row xl:items-end justify-between gap-3'
      } pb-3.5 border-b border-slate-200 ${className}`}
    >
      <div className="flex items-start gap-3 flex-1 min-w-0">
        {Icon && (
          <div className={iconContainerClassName}>
            <Icon className="w-4 h-4" />
          </div>
        )}
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-baseline gap-2">
            <h1 className="text-lg sm:text-xl font-bold text-[#0D2645] tracking-tight leading-snug">
              {title}
            </h1>
            {badge && (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 whitespace-nowrap">
                <span className="text-slate-300" aria-hidden="true">·</span>
                <span>{badge}</span>
              </span>
            )}
          </div>
          {subtitle && (
            <div className="text-xs text-slate-500 mt-1 leading-relaxed">{subtitle}</div>
          )}
        </div>
      </div>

      {actions && (
        <div
          className={`flex flex-wrap items-center gap-1.5 sm:gap-2 ${
            isStacked ? 'w-full pt-0.5' : 'self-start xl:self-auto shrink-0 xl:justify-end'
          }`}
        >
          {actions}
        </div>
      )}
    </div>
  );
};
