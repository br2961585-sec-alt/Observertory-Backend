'use client';

import Image from 'next/image';
import {
  Search,
  Terminal,
  Mic,
  Video,
  MapPin,
  FolderOpen,
  Lock,
} from 'lucide-react';
import { useObservatory } from '../../context/ObservatoryContext';
import Input from '../ui/Input';
import EmptyState from '../ui/EmptyState';
import LoadingState from '../ui/LoadingState';

/**
 * Process List Component
 * Real-time searchable application list backed by V2 collector.json.
 */
export default function ProcessList() {
  const {
    filteredApps,
    telemetryStatus,
    selectedApp,
    selectApp,
    filterQuery,
    setFilterQuery,
    runningOnly,
    setRunningOnly,
    accessFilter,
    setAccessFilter,
  } = useObservatory();

  return (
    <div className="space-y-3">
      <div>
        <div className="text-xs font-black text-[var(--foreground)] uppercase tracking-wider mb-1.5 flex items-center justify-between">
          <span>Applications</span>
          <span className="font-mono text-[10px] text-[var(--accent-orange)]">
            {filteredApps.length} SHOWN
          </span>
        </div>

        <Input
          placeholder="Filter app, process, PID, path..."
          value={filterQuery}
          onChange={(e) => setFilterQuery(e.target.value)}
          icon={Search}
          className="text-xs py-2"
        />

        {/* Quick Filter Strip */}
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px] font-mono">
          <button
            type="button"
            onClick={() => setRunningOnly(!runningOnly)}
            className={`px-2 py-0.5 rounded-full border cursor-pointer transition ${
              runningOnly
                ? 'bg-[#111822] text-white border-[var(--border-color)]'
                : 'bg-[var(--surface-subtle)] text-[var(--muted-text)] border-[var(--border-subtle)]'
            }`}
          >
            {runningOnly ? 'Running Only' : 'All Tracked'}
          </button>

          {['all', 'hardware', 'location', 'files'].map((mode) => (
            <button
              type="button"
              key={mode}
              onClick={() => setAccessFilter(mode)}
              className={`px-2 py-0.5 rounded-full border uppercase cursor-pointer transition ${
                accessFilter === mode
                  ? 'bg-[var(--accent-orange)] text-white border-[var(--border-color)]'
                  : 'bg-[var(--surface-subtle)] text-[var(--muted-text)] border-[var(--border-subtle)]'
              }`}
            >
              {mode}
            </button>
          ))}
        </div>
      </div>

      {/* App List Container */}
      <div className="space-y-2">
        {telemetryStatus === 'loading' && filteredApps.length === 0 ? (
          <LoadingState
            inline
            message="Loading collector snapshot..."
            className="py-4 justify-center w-full"
          />
        ) : filteredApps.length === 0 ? (
          <EmptyState
            title="No Matching Apps"
            description="No tracked application matches your search or filters."
            actionLabel={
              filterQuery || accessFilter !== 'all' || runningOnly ? 'Reset Filters' : undefined
            }
            onAction={() => {
              setFilterQuery('');
              setAccessFilter('all');
              setRunningOnly(false);
            }}
            className="py-6"
          />
        ) : (
          filteredApps.map((app) => {
            const isSelected = selectedApp?.id === app.id;
            const ring = app.spatial?.effective_ring || app.spatial?.ring || 2;
            const pidCount = app.pids?.length || 0;

            return (
              <button
                type="button"
                key={app.id}
                onClick={() => selectApp(app)}
                className={`w-full text-left nothing-card-sm p-2.5 transition-all cursor-pointer select-none focus-visible:outline-2 focus-visible:outline-[var(--accent-orange)] ${
                  isSelected
                    ? 'bg-[var(--surface-tinted)] border-2 border-[var(--accent-orange)] shadow-[3px_3px_0px_var(--accent-orange)]'
                    : 'hover:bg-[var(--surface-subtle)] hover:translate-x-0.5'
                } ${!app.is_running ? 'opacity-65' : ''}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {app.icon ? (
                      <Image
                        src={app.icon}
                        alt=""
                        width={28}
                        height={28}
                        unoptimized
                        className="w-7 h-7 rounded-lg border border-[var(--border-color)] object-cover bg-[var(--surface-subtle)] shrink-0"
                      />
                    ) : (
                      <div className="w-7 h-7 rounded-lg border border-[var(--border-color)] bg-[var(--surface-subtle)] text-[var(--foreground)] flex items-center justify-center shrink-0">
                        <Terminal className="w-3.5 h-3.5" />
                      </div>
                    )}

                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[var(--foreground)] truncate flex items-center gap-1">
                        <span className="truncate">{app.app_name}</span>
                        {app.is_protected && (
                          <span title="Protected Windows Core process" className="inline-flex shrink-0">
                            <Lock className="w-3 h-3 text-[var(--subtle-text)]" />
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] font-mono text-[var(--subtle-text)] truncate">
                        {app.primary_pid ? `PID ${app.primary_pid}` : 'Inactive'}
                        {pidCount > 1 ? ` (+${pidCount - 1})` : ''} · R{ring}
                      </div>
                    </div>
                  </div>

                  {/* Real Privacy Signal Badges */}
                  <div className="flex items-center gap-1 shrink-0">
                    {app.microphone?.active && (
                      <span title="Microphone live" className="inline-flex">
                        <Mic className="w-3.5 h-3.5 text-red-500" />
                      </span>
                    )}
                    {app.webcam?.active && (
                      <span title="Webcam live" className="inline-flex">
                        <Video className="w-3.5 h-3.5 text-red-500" />
                      </span>
                    )}
                    {app.location?.active && (
                      <span title="Location live" className="inline-flex">
                        <MapPin className="w-3.5 h-3.5 text-red-600" />
                      </span>
                    )}
                    {app.file_reach?.has_access && (
                      <span title="Touching personal folders" className="inline-flex">
                        <FolderOpen className="w-3.5 h-3.5 text-purple-500" />
                      </span>
                    )}
                  </div>
                </div>

                <div className="mt-1.5 pt-1.5 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2 text-[10px] font-mono text-[var(--subtle-text)]">
                  <span className="truncate">{app.spatial?.zone || 'Drive Space'}</span>
                  <span className="shrink-0">
                    {app.per_app_permissions_supported ? 'Store' : 'Win32'}
                  </span>
                </div>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
