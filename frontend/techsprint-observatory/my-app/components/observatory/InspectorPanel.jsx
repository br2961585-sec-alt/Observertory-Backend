'use client';

import Image from 'next/image';
import Link from 'next/link';
import {
  X,
  Layers,
  ExternalLink,
  FolderOpen,
  Lock,
} from 'lucide-react';
import { useObservatory } from '../../context/ObservatoryContext';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import AppControlSection from './AppControlSection';
import LogStream from './LogStream';

/**
 * Inspector Panel Component (Stage 5: Node Details, Permissions & Protected Controls)
 */
export default function InspectorPanel() {
  const {
    selectedApp,
    isInspectorOpen,
    setIsInspectorOpen,
    fileSummary,
  } = useObservatory();

  if (!isInspectorOpen || !selectedApp) return null;

  const pids = selectedApp.pids || [];
  const ring = selectedApp.spatial?.effective_ring || selectedApp.spatial?.ring || 2;
  const appEvents = selectedApp.file_reach?.recent_files || [];
  const streamEvents = appEvents.length > 0 ? appEvents : fileSummary?.recent_events || [];

  return (
    <aside className="fixed inset-y-0 right-0 w-full sm:w-[420px] md:static md:w-[390px] lg:w-[440px] xl:w-[480px] bg-[var(--card-bg)] border-l-2 border-[var(--border-color)] flex flex-col justify-between shrink-0 z-40 md:z-30 shadow-[-3px_0px_0px_var(--shadow-color)] overflow-hidden">
      {/* Inspector Header */}
      <div className="h-16 bg-[var(--card-bg)] border-b-2 border-[var(--border-color)] px-4 sm:px-5 flex items-center justify-between gap-2 shrink-0 select-none">
        <div className="flex items-center gap-3 min-w-0">
          {selectedApp.icon ? (
            <Image
              src={selectedApp.icon}
              alt=""
              width={36}
              height={36}
              unoptimized
              className="w-9 h-9 rounded-xl border-2 border-[var(--border-color)] object-cover bg-[var(--surface-subtle)] shrink-0"
            />
          ) : (
            <div className="w-9 h-9 rounded-xl bg-[var(--accent-orange)] text-white border-2 border-[var(--border-color)] shadow-[2px_2px_0_var(--shadow-color)] flex items-center justify-center shrink-0">
              <Layers className="w-4 h-4" />
            </div>
          )}

          <div className="min-w-0">
            <div className="font-extrabold text-[var(--foreground)] text-xs sm:text-sm truncate uppercase tracking-wide flex items-center gap-1.5">
              <span className="truncate">{selectedApp.app_name}</span>
              {selectedApp.is_protected && (
                <Lock className="w-3.5 h-3.5 text-[var(--subtle-text)] shrink-0" />
              )}
            </div>
            <div className="text-[10px] font-mono text-[var(--subtle-text)] truncate">
              {selectedApp.process_name || 'Unknown'} ·{' '}
              {selectedApp.primary_pid ? `PID ${selectedApp.primary_pid}` : 'Historical'} · Ring{' '}
              {ring}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <Link href={`/details/${selectedApp.slug}`} title="Open full page details">
            <Button variant="secondary" size="icon" className="w-8 h-8">
              <ExternalLink className="w-3.5 h-3.5 text-[var(--accent-orange)]" />
            </Button>
          </Link>

          <button
            type="button"
            onClick={() => setIsInspectorOpen(false)}
            className="p-1.5 rounded-full border-2 border-[var(--border-color)] text-[var(--foreground)] hover:bg-[#111822] hover:text-white transition cursor-pointer"
            aria-label="Close inspector panel"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Inspector Body */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 bg-[var(--background)] dot-grid">
        {/* Process & Spatial Attributes */}
        <div className="nothing-card p-4 space-y-2.5 text-xs font-mono">
          <div className="text-xs font-black text-[var(--foreground)] uppercase tracking-wider mb-1">
            Process Telemetry
          </div>

          <div className="flex justify-between items-center">
            <span className="text-[var(--subtle-text)]">State:</span>
            <Badge variant={selectedApp.is_running ? 'optimal' : 'neutral'} size="sm">
              {selectedApp.is_running ? 'RUNNING' : 'TRACKED (STOPPED)'}
            </Badge>
          </div>

          <div className="flex justify-between gap-2">
            <span className="text-[var(--subtle-text)] shrink-0">Integrity Level:</span>
            <span className="font-bold text-[var(--foreground)]">{selectedApp.integrity_level}</span>
          </div>

          <div className="flex justify-between gap-2">
            <span className="text-[var(--subtle-text)] shrink-0">Permission Scope:</span>
            <span className="font-bold text-[var(--foreground)]">
              {selectedApp.per_app_permissions_supported ? 'Store (Per-App)' : 'Desktop Win32'}
            </span>
          </div>

          <div className="flex justify-between gap-2">
            <span className="text-[var(--subtle-text)] shrink-0">Zone:</span>
            <span className="font-bold text-[var(--foreground)] truncate">
              {selectedApp.spatial?.zone}
            </span>
          </div>

          <div className="flex justify-between gap-2">
            <span className="text-[var(--subtle-text)] shrink-0">PIDs ({pids.length}):</span>
            <span className="font-bold text-[var(--foreground)] text-right truncate">
              {pids.length > 0 ? pids.join(', ') : 'None active'}
            </span>
          </div>

          <div className="pt-2 border-t border-[var(--border-subtle)] space-y-1">
            <div className="text-[10px] text-[var(--subtle-text)] uppercase">Executable Path</div>
            <div className="text-[11px] text-[var(--foreground)] break-all">
              {selectedApp.exe_path || selectedApp.path || 'Unavailable'}
            </div>
          </div>
        </div>

        {/* Interactive Privacy Permissions & Protected Process Control */}
        <AppControlSection app={selectedApp} />

        {/* File Reach Indicator */}
        <div className="nothing-card p-4 space-y-2 text-xs font-mono">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-black text-[var(--foreground)] uppercase tracking-wider">
              <FolderOpen className="w-3.5 h-3.5 text-[var(--accent-orange)]" /> File Reach
            </span>
            <Badge
              variant={selectedApp.file_reach?.has_access ? 'high' : 'neutral'}
              size="sm"
            >
              {selectedApp.file_reach?.has_access ? 'ACTIVE ACCESS' : 'NONE OBSERVED'}
            </Badge>
          </div>
          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="text-[var(--subtle-text)] shrink-0">Personal Folders:</span>
            <span className="font-bold text-[var(--foreground)] text-right break-words">
              {selectedApp.file_reach?.has_access &&
              selectedApp.file_reach?.folders_touched?.length > 0
                ? selectedApp.file_reach.folders_touched.join(', ')
                : 'None'}
            </span>
          </div>
        </div>

        {/* File Reach Events */}
        <LogStream
          events={streamEvents}
          title={
            appEvents.length > 0
              ? `App File Activity [${selectedApp.app_name}]`
              : 'Host Recent File Events'
          }
        />
      </div>

      {/* Footer Bar */}
      <div className="h-9 bg-[var(--card-bg)] border-t-2 border-[var(--border-color)] px-5 flex items-center justify-between text-[11px] font-mono font-bold text-[var(--foreground)] shrink-0 select-none">
        <span>{selectedApp.spatial?.is_pwa ? 'PWA Runtime' : 'Native Binary'}</span>
        <span className="text-[var(--accent-orange)]">
          {selectedApp.is_protected ? 'Protected Core' : selectedApp.is_running ? 'Active' : 'Stopped'}
        </span>
      </div>
    </aside>
  );
}
