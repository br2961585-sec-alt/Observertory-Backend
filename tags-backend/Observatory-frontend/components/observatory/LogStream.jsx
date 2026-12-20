'use client';

import { Terminal } from 'lucide-react';

/**
 * Terminal Log Stream Component
 * Monospace stream console for real file-reach and hardware sensor events.
 */
export default function LogStream({
  logs = [],
  title = 'Telemetry Event Stream',
  emptyMessage = 'No recent telemetry events recorded.',
}) {
  const getLogStyle = (line) => {
    if (line.includes('ALERT') || line.includes('ERROR') || line.includes('SIGTERM')) {
      return 'text-[var(--status-danger)] font-bold';
    }
    if (line.includes('WARN')) {
      return 'text-[var(--status-warn)] font-semibold';
    }
    if (line.includes('EXEC') || line.includes('STREAM')) {
      return 'text-[var(--accent-orange)] font-semibold';
    }
    return 'text-[var(--foreground)]';
  };

  return (
    <div className="w-full nothing-card flex flex-col h-56 overflow-hidden">
      {/* Terminal Title Bar */}
      <div className="bg-[#111822] px-4 py-2 text-white border-b-2 border-[var(--border-color)] flex justify-between items-center text-xs font-mono font-bold select-none shrink-0 gap-2">
        <span className="flex items-center gap-1.5 truncate">
          <Terminal className="w-3.5 h-3.5 text-[var(--accent-orange)] shrink-0" />
          <span className="truncate">{title}</span>
        </span>
        <span className="text-[10px] text-slate-400 shrink-0">LIVE LOG</span>
      </div>

      {/* Log Feed Body */}
      <div className="flex-1 p-3.5 overflow-y-auto font-mono text-[11px] space-y-1.5 bg-[var(--card-bg)] select-text">
        {logs.length === 0 ? (
          <div className="text-[var(--subtle-text)] italic py-4 text-center">
            {emptyMessage}
          </div>
        ) : (
          logs.map((log, idx) => (
            <div key={idx} className={`leading-relaxed break-words ${getLogStyle(log)}`}>
              {log}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
