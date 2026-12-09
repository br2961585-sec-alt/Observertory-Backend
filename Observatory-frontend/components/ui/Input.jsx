'use client';

import { cn } from '../../lib/utils';

/**
 * Reusable Neo-Brutalist Input Component
 * Monospace typography, optional left/right icon slots, label, and validation states.
 */
export default function Input({
  label,
  helperText,
  error,
  icon: Icon,
  rightElement,
  mono = false,
  className = '',
  id,
  name,
  type = 'text',
  placeholder,
  value,
  onChange,
  disabled = false,
  required = false,
  ...props
}) {
  const inputId = id || (label ? label.toLowerCase().replace(/\s+/g, '-') : undefined);
  const inputName = name || inputId;

  return (
    <div className="w-full space-y-1.5">
      {label && (
        <label
          htmlFor={inputId}
          className="block text-xs font-mono font-bold text-[var(--foreground)] uppercase tracking-wider"
        >
          {label} {required && <span className="text-[var(--accent-orange)]">*</span>}
        </label>
      )}

      <div className="relative flex items-center">
        {Icon && (
          <div className="absolute left-3.5 text-[var(--muted-text)] pointer-events-none">
            <Icon className="w-4 h-4" />
          </div>
        )}

        <input
          id={inputId}
          name={inputName}
          type={type}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          disabled={disabled}
          required={required}
          className={cn(
            'w-full bg-[var(--surface-subtle)] text-[var(--foreground)] placeholder:text-[var(--subtle-text)] text-xs font-medium py-2.5 px-3.5 rounded-xl border-2 border-[var(--border-color)] shadow-[2px_2px_0px_var(--shadow-color)] transition-all',
            'focus:outline-none focus:bg-[var(--card-bg)] focus:shadow-[3px_3px_0px_var(--accent-orange)]',
            'disabled:opacity-50 disabled:cursor-not-allowed',
            Icon && 'pl-10',
            rightElement && 'pr-10',
            mono && 'font-mono text-xs',
            error && 'border-red-600 shadow-[2px_2px_0px_#dc2626] focus:shadow-[3px_3px_0px_#dc2626]',
            className
          )}
          {...props}
        />

        {rightElement && (
          <div className="absolute right-3 text-[var(--foreground)]">
            {rightElement}
          </div>
        )}
      </div>

      {error ? (
        <p className="text-[11px] font-mono font-bold text-[var(--status-danger)] flex items-center gap-1">
          <span>!</span> {error}
        </p>
      ) : helperText ? (
        <p className="text-[11px] font-mono text-[var(--subtle-text)]">{helperText}</p>
      ) : null}
    </div>
  );
}
