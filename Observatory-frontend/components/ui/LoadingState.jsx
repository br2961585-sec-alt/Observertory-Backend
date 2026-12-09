'use client';

import { Activity } from 'lucide-react';
import { cn } from '../../lib/utils';

/**
 * Reusable Neo-Brutalist Loading / Synchronizing State Component
 */
export default function LoadingState({
  message = 'CONNECTING TELEMETRY STREAM...',
  subtext = 'Polling active system processes & directory state...',
  className = '',
  inline = false,
}) {
  if (inline) {
    return (
      <div className={cn('inline-flex items-center gap-2 font-mono text-xs text-[var(--foreground)]', className)}>
        <span className="w-2.5 h-2.5 rounded-full bg-[var(--accent-orange)] animate-ping" />
        <span className="font-bold">{message}</span>
      </div>
    );
  }

  return (
    <div
      className={cn(
        'w-full py-12 px-6 flex flex-col items-center justify-center text-center bg-[var(--card-bg)] border-2 border-[var(--border-color)] rounded-2xl shadow-[4px_4px_0px_var(--shadow-color)]',
        className
      )}
    >
      <div className="relative w-14 h-14 rounded-2xl border-2 border-[var(--border-color)] bg-[var(--accent-orange)] text-white flex items-center justify-center mb-4 shadow-[3px_3px_0px_var(--shadow-color)] animate-bounce">
        <Activity className="w-7 h-7" />
        <span className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-[var(--foreground)] border-2 border-[var(--card-bg)] animate-ping" />
      </div>

      <div className="space-y-1">
        <h4 className="font-mono font-black text-sm tracking-widest text-[var(--foreground)] uppercase">
          {message}
        </h4>
        {subtext && (
          <p className="text-xs font-mono text-[var(--subtle-text)] max-w-sm">
            {subtext}
          </p>
        )}
      </div>

      <div className="mt-5 w-48 bg-[var(--surface-subtle)] h-2.5 rounded-full border-2 border-[var(--border-color)] overflow-hidden p-0.5">
        <div className="bg-[var(--accent-orange)] h-full rounded-full animate-pulse w-3/4" />
      </div>
    </div>
  );
}
