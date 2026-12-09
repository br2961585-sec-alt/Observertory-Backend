'use client';

import { Terminal } from 'lucide-react';
import { useObservatory } from '../../context/ObservatoryContext';

/**
 * Left Sidebar Layout Component
 * Houses System Pulse metrics, search filtering, and active process lists.
 */
export default function Sidebar({ children, className = '' }) {
  const { isSimulating, system } = useObservatory();

  return (
    <aside
      className={`w-full md:w-[320px] lg:w-[350px] xl:w-[370px] bg-[var(--card-bg)] border-b-2 md:border-b-0 md:border-r-2 border-[var(--border-color)] p-4 md:p-5 flex flex-col justify-between shrink-0 z-20 md:overflow-hidden ${className}`}
    >
      {/* Scrollable Main Sidebar Content */}
      <div className="space-y-5 md:overflow-y-auto md:pr-1 flex-1">
        {children}
      </div>

      {/* Footer Status Bar */}
      <div className="pt-3.5 mt-4 border-t-2 border-[var(--border-subtle)] flex items-center justify-between text-xs text-[var(--foreground)] font-mono font-bold select-none shrink-0">
        <span className="flex items-center gap-1.5">
          <Terminal className="w-3.5 h-3.5 text-[var(--accent-orange)]" />
          <span>ENGINE:</span>
          <strong className={isSimulating ? 'text-[var(--accent-orange)]' : 'text-[var(--subtle-text)]'}>
            {isSimulating ? 'ONLINE' : 'PAUSED'}
          </strong>
        </span>
        <span className="text-[var(--subtle-text)] truncate max-w-[140px]">
          {system?.hostname || 'LOCAL HOST'}
        </span>
      </div>
    </aside>
  );
}
