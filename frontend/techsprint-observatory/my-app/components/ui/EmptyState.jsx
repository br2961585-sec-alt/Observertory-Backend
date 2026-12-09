'use client';

import { SearchX } from 'lucide-react';
import { cn } from '../../lib/utils';
import Button from './Button';

/**
 * Reusable Neo-Brutalist Empty State Component
 */
export default function EmptyState({
  title = 'No Nodes Discovered',
  description = 'No active processes matched your current filter query.',
  icon: Icon = SearchX,
  actionLabel,
  onAction,
  className = '',
}) {
  return (
    <div
      className={cn(
        'w-full py-10 px-6 flex flex-col items-center justify-center text-center bg-[var(--card-bg)] dot-grid border-2 border-[var(--border-color)] rounded-2xl shadow-[4px_4px_0px_var(--shadow-color)]',
        className
      )}
    >
      <div className="w-12 h-12 rounded-2xl border-2 border-[var(--border-color)] bg-[var(--surface-subtle)] text-[var(--foreground)] flex items-center justify-center mb-3.5 shadow-[3px_3px_0px_var(--shadow-color)]">
        <Icon className="w-6 h-6 text-[var(--accent-orange)]" />
      </div>

      <div className="space-y-1.5 max-w-sm mb-4">
        <h4 className="font-extrabold text-sm text-[var(--foreground)] uppercase tracking-wider">
          {title}
        </h4>
        <p className="text-xs font-mono text-[var(--subtle-text)] leading-relaxed">
          {description}
        </p>
      </div>

      {actionLabel && onAction && (
        <Button variant="secondary" size="sm" onClick={onAction}>
          {actionLabel}
        </Button>
      )}
    </div>
  );
}
