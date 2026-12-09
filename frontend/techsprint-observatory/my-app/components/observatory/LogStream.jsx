'use client';

import { Terminal } from 'lucide-react';

/**
 * File Activity Stream Component
 * Displays real ReadDirectoryChangesW / Restart Manager personal folder events.
 */
export default function LogStream({ events = [], title = 'File Reach Stream' }) {
  return (
    <div className="w-full nothing-card flex flex-col h-56 overflow-hidden">
      <div className="bg-[#111822] px-4 py-2 text-white border-b-2 border-[var(--border-color)] flex justify-between items-center text-xs font-mono font-bold select-none shrink-0 gap-2">
        <span className="flex items-center gap-1.5 truncate">
          <Terminal className="w-3.5 h-3.5 text-[var(--accent-orange)] shrink-0" />
          <span className="truncate">{title}</span>
        </span>
        <span className="text-[10px] text-slate-400 shrink-0">
          {events.length} EVENTS
        </span>
      </div>

      <div className="flex-1 p-3.5 overflow-y-auto font-mono text-[11px] space-y-1.5 bg-[var(--card-bg)] select-text">
        {events.length === 0 ? (
          <div className="h-full flex items-center justify-center text-center text-[var(--subtle-text)] text-xs">
            No personal folder access events recorded for this selection.
          </div>
        ) : (
          events.map((ev, idx) => (
            <div key={idx} className="leading-relaxed break-words text-[var(--foreground)]">
              <span className="text-[var(--subtle-text)]">[{ev.time || ev.timestamp || '--:--:--'}]</span>{' '}
              <span className="text-[var(--accent-orange)] font-bold uppercase">
                {ev.action || 'EVENT'}
              </span>{' '}
              <span>{ev.folder ? `${ev.folder}/` : ''}{ev.filename || ev.filepath || ''}</span>
              {ev.app_name ? (
                <span className="text-[var(--subtle-text)]"> ({ev.app_name})</span>
              ) : null}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
