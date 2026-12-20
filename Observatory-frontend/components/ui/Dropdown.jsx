'use client';

import { ChevronDown } from 'lucide-react';
import { cn } from '../../lib/utils';

/**
 * Reusable Neo-Brutalist Select / Dropdown Component
 */
export default function Dropdown({
  label,
  options = [], // Array of { value, label } or strings
  value,
  onChange,
  error,
  helperText,
  disabled = false,
  required = false,
  className = '',
  id,
  name,
  ...props
}) {
  const selectId = id || (label ? label.toLowerCase().replace(/\s+/g, '-') : undefined);
  const selectName = name || selectId;

  return (
    <div className="w-full space-y-1.5">
      {label && (
        <label
          htmlFor={selectId}
          className="block text-xs font-mono font-bold text-[var(--foreground)] uppercase tracking-wider"
        >
          {label} {required && <span className="text-[var(--accent-orange)]">*</span>}
        </label>
      )}

      <div className="relative flex items-center">
        <select
          id={selectId}
          name={selectName}
          value={value}
          onChange={onChange}
          disabled={disabled}
          required={required}
          className={cn(
            'w-full bg-[var(--surface-subtle)] text-[var(--foreground)] text-xs font-mono font-bold py-2.5 pl-3.5 pr-10 rounded-xl border-2 border-[var(--border-color)] shadow-[2px_2px_0px_var(--shadow-color)] appearance-none cursor-pointer transition-all',
            'focus:outline-none focus:bg-[var(--card-bg)] focus:shadow-[3px_3px_0px_var(--accent-orange)]',
            'disabled:opacity-50 disabled:cursor-not-allowed',
            error && 'border-red-600 shadow-[2px_2px_0px_#dc2626]',
            className
          )}
          {...props}
        >
          {options.map((opt) => {
            const val = typeof opt === 'object' ? opt.value : opt;
            const lbl = typeof opt === 'object' ? opt.label : opt;
            return (
              <option key={val} value={val} className="bg-[var(--card-bg)] text-[var(--foreground)]">
                {lbl}
              </option>
            );
          })}
        </select>

        <div className="absolute right-3.5 pointer-events-none text-[var(--foreground)]">
          <ChevronDown className="w-4 h-4" />
        </div>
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
