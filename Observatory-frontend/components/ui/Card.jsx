'use client';

import { cn } from '../../lib/utils';

/**
 * Reusable Neo-Brutalist Card Component
 * Supports customizable header, status badge, action triggers, and dot-grid styling.
 */
export default function Card({
  children,
  title,
  subtitle,
  badge,
  headerAction,
  icon: Icon,
  variant = 'default', // 'default' | 'elevated' | 'dotgrid' | 'tinted'
  className = '',
  onClick,
  ...props
}) {
  const variantStyles = {
    default:
      'bg-[var(--card-bg)] border-2 border-[var(--border-color)] rounded-2xl shadow-[4px_4px_0px_var(--shadow-color)]',
    elevated:
      'bg-[var(--card-bg)] border-2 border-[var(--border-color)] rounded-2xl shadow-[6px_6px_0px_var(--shadow-color)]',
    dotgrid:
      'bg-[var(--card-bg)] dot-grid border-2 border-[var(--border-color)] rounded-2xl shadow-[4px_4px_0px_var(--shadow-color)]',
    tinted:
      'bg-[var(--surface-tinted)] border-2 border-[var(--accent-orange)] rounded-2xl shadow-[4px_4px_0px_var(--shadow-color)]',
  };

  const isClickable = Boolean(onClick);

  return (
    <div
      onClick={onClick}
      className={cn(
        variantStyles[variant],
        'p-5 transition-all',
        isClickable &&
          'cursor-pointer hover:-translate-y-0.5 hover:shadow-[5px_5px_0px_var(--accent-orange)] active:translate-x-[2px] active:translate-y-[2px]',
        className
      )}
      {...props}
    >
      {(title || subtitle || badge || headerAction || Icon) && (
        <div className="flex items-start justify-between gap-3 mb-4 pb-3 border-b-2 border-[var(--border-subtle)]">
          <div className="flex items-center gap-2.5 min-w-0">
            {Icon && (
              <div className="w-8 h-8 rounded-lg border-2 border-[var(--border-color)] bg-[var(--accent-orange)] text-white flex items-center justify-center shrink-0 shadow-[2px_2px_0px_var(--shadow-color)]">
                <Icon className="w-4 h-4" />
              </div>
            )}
            <div className="min-w-0">
              {title && (
                <h3 className="font-extrabold text-[var(--foreground)] text-sm tracking-wide uppercase truncate">
                  {title}
                </h3>
              )}
              {subtitle && (
                <p className="text-xs text-[var(--subtle-text)] font-mono mt-0.5 truncate">
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {badge && <div>{badge}</div>}
            {headerAction && <div>{headerAction}</div>}
          </div>
        </div>
      )}

      {children}
    </div>
  );
}
