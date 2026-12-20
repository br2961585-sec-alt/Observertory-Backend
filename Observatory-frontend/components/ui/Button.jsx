'use client';

import { cn } from '../../lib/utils';

/**
 * Reusable Neo-Brutalist Button Component
 * Supports multiple tactile variants and sizes with active press offset.
 */
export default function Button({
  children,
  variant = 'primary', // 'primary' | 'secondary' | 'dark' | 'outline' | 'danger' | 'ghost'
  size = 'md', // 'sm' | 'md' | 'lg' | 'icon'
  className = '',
  disabled = false,
  onClick,
  type = 'button',
  icon: Icon,
  ...props
}) {
  const baseStyles =
    'inline-flex items-center justify-center font-bold transition-all select-none cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed disabled:pointer-events-none';

  const sizeStyles = {
    sm: 'px-3 py-1.5 text-xs gap-1.5 rounded-full',
    md: 'px-4 py-2 text-xs gap-2 rounded-full',
    lg: 'px-6 py-2.5 text-sm gap-2.5 rounded-full',
    icon: 'p-2 text-xs rounded-full',
  };

  const variantStyles = {
    primary:
      'bg-[var(--accent-orange)] text-white border-2 border-[var(--border-color)] shadow-[2px_2px_0px_var(--shadow-color)] hover:bg-[var(--accent-orange-hover)] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none',
    secondary:
      'bg-[var(--card-bg)] text-[var(--foreground)] border-2 border-[var(--border-color)] shadow-[2px_2px_0px_var(--shadow-color)] hover:bg-[var(--surface-subtle)] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none',
    dark:
      'bg-[#111822] text-white border-2 border-[var(--border-color)] shadow-[2px_2px_0px_var(--accent-orange)] hover:bg-[#1e293b] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none',
    outline:
      'bg-transparent text-[var(--foreground)] border-2 border-[var(--border-color)] shadow-[2px_2px_0px_var(--shadow-color)] hover:bg-[var(--card-bg)] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none',
    danger:
      'bg-red-600 text-white border-2 border-[var(--border-color)] shadow-[2px_2px_0px_var(--shadow-color)] hover:bg-red-700 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none',
    ghost:
      'bg-transparent text-[var(--foreground)] border border-transparent hover:border-[var(--border-color)] hover:bg-[var(--surface-subtle)]',
  };

  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      className={cn(baseStyles, sizeStyles[size], variantStyles[variant], className)}
      {...props}
    >
      {Icon && <Icon className={size === 'sm' ? 'w-3.5 h-3.5' : 'w-4 h-4'} />}
      {children}
    </button>
  );
}
