'use client';

import { cn } from '../../lib/utils';

/**
 * Reusable Neo-Brutalist Status Badge Component
 * Monospace typography with crisp high-contrast border tags and optional pulse indicators.
 */
export default function Badge({
  children,
  variant = 'neutral', // 'critical' | 'high' | 'medium' | 'low' | 'optimal' | 'system' | 'dark' | 'neutral'
  size = 'md', // 'sm' | 'md'
  pulse = false,
  className = '',
  icon: Icon,
}) {
  const sizeStyles = {
    sm: 'text-[10px] px-2 py-0.5 gap-1',
    md: 'text-xs px-2.5 py-1 gap-1.5',
  };

  const variantStyles = {
    critical:
      'bg-red-500 text-white border-2 border-[var(--border-color)] shadow-[1px_1px_0px_var(--shadow-color)]',
    high:
      'bg-[var(--accent-orange)] text-white border-2 border-[var(--border-color)] shadow-[1px_1px_0px_var(--shadow-color)]',
    medium:
      'bg-amber-400 text-[#111111] border-2 border-[var(--border-color)] shadow-[1px_1px_0px_var(--shadow-color)]',
    low:
      'bg-emerald-400 text-[#111111] border-2 border-[var(--border-color)] shadow-[1px_1px_0px_var(--shadow-color)]',
    optimal:
      'bg-emerald-500 text-white border-2 border-[var(--border-color)] shadow-[1px_1px_0px_var(--shadow-color)]',
    system:
      'bg-blue-500 text-white border-2 border-[var(--border-color)] shadow-[1px_1px_0px_var(--shadow-color)]',
    dark: 'bg-[#111822] text-white border-2 border-[var(--border-color)]',
    neutral:
      'bg-[var(--surface-subtle)] text-[var(--foreground)] border-2 border-[var(--border-color)]',
  };

  const pulseColors = {
    critical: 'bg-white',
    high: 'bg-white',
    medium: 'bg-[#111111]',
    low: 'bg-[#111111]',
    optimal: 'bg-white',
    system: 'bg-white',
    dark: 'bg-[var(--accent-orange)]',
    neutral: 'bg-[var(--accent-orange)]',
  };

  return (
    <span
      className={cn(
        'inline-flex items-center justify-center font-mono font-bold uppercase rounded-full tracking-wider select-none shrink-0',
        sizeStyles[size],
        variantStyles[variant] || variantStyles.neutral,
        className
      )}
    >
      {pulse && (
        <span
          className={cn(
            'w-2 h-2 rounded-full animate-ping shrink-0',
            pulseColors[variant] || 'bg-[var(--accent-orange)]'
          )}
        />
      )}
      {Icon && <Icon className="w-3 h-3" />}
      {children}
    </span>
  );
}
