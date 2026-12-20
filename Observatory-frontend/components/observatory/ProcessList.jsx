'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, Terminal, Mic, Video, MapPin, FolderOpen } from 'lucide-react';
import { useObservatory } from '../../context/ObservatoryContext';
import Input from '../ui/Input';
import EmptyState from '../ui/EmptyState';

const FILTER_TABS = [
  { id: 'running', label: 'Running' },
  { id: 'sensors', label: 'Sensors' },
  { id: 'file_reach', label: 'Files' },
  { id: 'all', label: 'All' },
];

const RING_COLORS = {
  1: '#33506e',
  2: '#3d7ea6',
  3: '#6d5bb0',
  4: '#2f8f7c',
};

function appPriorityScore(app) {
  let score = 0;
  if (app.micActive || app.camActive) score += 1000;
  if (app.locationActive) score += 800;
  if (app.fileReach) score += 600;
  if (app.isRunning) score += 200;
  if (app.ring >= 2) score += app.ring * 20;
  if (app.iconUrl) score += 15;
  return score;
}

function AppAvatar({ app }) {
  const [failed, setFailed] = useState(false);

  if (app.iconUrl && !failed) {
    return (
      <div className="w-7 h-7 rounded-lg border-2 border-[var(--border-color)] bg-[#0f172a] overflow-hidden flex items-center justify-center shrink-0">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={app.iconUrl}
          alt=""
          className="w-4 h-4 object-contain"
          onError={() => setFailed(true)}
        />
      </div>
    );
  }

  const bgColor =
    app.micActive || app.camActive
      ? '#ff0055'
      : app.locationActive
      ? '#dc2626'
      : app.fileReach
      ? '#a855f7'
      : RING_COLORS[app.ring] || '#3d7ea6';

  return (
    <div
      className="w-7 h-7 rounded-lg border-2 border-[var(--border-color)] flex items-center justify-center shrink-0 text-white"
      style={{ backgroundColor: bgColor }}
    >
      <Terminal className="w-3.5 h-3.5" />
    </div>
  );
}

/**
 * Process List Component
 * Priority-sorted, searchable, ring-aware live application list synced
 * bidirectionally with the Botony sunburst radar.
 */
export default function ProcessList() {
  const {
    filteredApps,
    telemetry,
    telemetryStatus,
    selectedNodeId,
    selectNode,
    filterQuery,
    setFilterQuery,
    privacyFilter,
    setPrivacyFilter,
  } = useObservatory();

  const cardRefs = useRef(new Map());

  const sortedApps = useMemo(() => {
    return [...filteredApps].sort((a, b) => {
      const scoreDiff = appPriorityScore(b) - appPriorityScore(a);
      if (scoreDiff !== 0) return scoreDiff;
      return a.app_name.localeCompare(b.app_name, undefined, { sensitivity: 'base' });
    });
  }, [filteredApps]);

  useEffect(() => {
    if (!selectedNodeId) return;
    const el = cardRefs.current.get(selectedNodeId);
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [selectedNodeId]);

  return (
    <div className="space-y-3">
      {/* Search + Filter Chips */}
      <div>
        <div className="text-xs font-black text-[var(--foreground)] uppercase tracking-wider mb-1.5 flex items-center justify-between">
          <span>Applications</span>
          <span className="font-mono text-[10px] text-[var(--accent-orange)]">
            {sortedApps.length} SHOWN
          </span>
        </div>

        <Input
          id="process-filter-input"
          name="process-filter"
          placeholder="Filter app, PID, path..."
          value={filterQuery}
          onChange={(e) => setFilterQuery(e.target.value)}
          icon={Search}
          className="text-xs py-2"
        />

        <div className="mt-2 flex items-center gap-1.5 flex-wrap">
          {FILTER_TABS.map((tab) => {
            const active = privacyFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setPrivacyFilter(tab.id)}
                className={`px-2.5 py-1 rounded-full text-[10px] font-mono font-bold border border-[var(--border-color)] cursor-pointer transition ${
                  active
                    ? 'bg-[#111822] text-white shadow-[1px_1px_0px_var(--accent-orange)]'
                    : 'bg-[var(--surface-subtle)] text-[var(--muted-text)] hover:text-[var(--foreground)]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* App List Container */}
      <div className="space-y-2">
        {sortedApps.length === 0 ? (
          <EmptyState
            title={!telemetry && telemetryStatus === 'offline' ? 'Waiting for Collector' : 'No Applications'}
            description={
              !telemetry && telemetryStatus === 'offline'
                ? 'Start the backend via start_full_dashboard.bat (or python acquired.py 1.5 --serve) to stream live Windows apps.'
                : 'No tracked process matches the active filter or enabled rings.'
            }
            actionLabel={filterQuery || privacyFilter !== 'running' ? 'Reset Filters' : undefined}
            onAction={
              filterQuery || privacyFilter !== 'running'
                ? () => {
                    setFilterQuery('');
                    setPrivacyFilter('running');
                  }
                : undefined
            }
            className="py-6"
          />
        ) : (
          sortedApps.map((app) => {
            const isSelected = selectedNodeId === app.id;
            const pidCount = app.pids.length;

            return (
              <div
                key={app.id}
                ref={(node) => {
                  if (node) cardRefs.current.set(app.id, node);
                  else cardRefs.current.delete(app.id);
                }}
                onClick={() => selectNode(app)}
                className={`nothing-card-sm p-3 transition-all cursor-pointer select-none ${
                  isSelected
                    ? 'bg-[var(--surface-tinted)] border-2 border-[var(--accent-orange)] shadow-[3px_3px_0px_var(--accent-orange)]'
                    : 'hover:bg-[var(--surface-subtle)] hover:translate-x-0.5'
                } ${!app.isRunning ? 'opacity-65' : ''}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <AppAvatar app={app} />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[var(--foreground)] truncate">
                        {app.app_name}
                      </div>
                      <div className="text-[10px] font-mono text-[var(--subtle-text)] truncate">
                        {app.isRunning
                          ? `PID ${app.pid || '—'}${pidCount > 1 ? ` (+${pidCount - 1})` : ''}`
                          : 'Stopped history'}{' '}
                        · R{app.ring}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {app.micActive && (
                      <span
                        title="Microphone active"
                        className="p-1 rounded bg-[#ff0055]/15 text-[#ff0055] border border-[#ff0055]/30"
                      >
                        <Mic className="w-3 h-3" />
                      </span>
                    )}
                    {app.camActive && (
                      <span
                        title="Camera active"
                        className="p-1 rounded bg-[#ff0055]/15 text-[#ff0055] border border-[#ff0055]/30"
                      >
                        <Video className="w-3 h-3" />
                      </span>
                    )}
                    {app.locationActive && (
                      <span
                        title="Location active"
                        className="p-1 rounded bg-red-500/15 text-red-500 border border-red-500/30"
                      >
                        <MapPin className="w-3 h-3" />
                      </span>
                    )}
                    {app.fileReach && (
                      <span
                        title="Touching personal files"
                        className="p-1 rounded bg-purple-500/15 text-purple-400 border border-purple-500/30"
                      >
                        <FolderOpen className="w-3 h-3" />
                      </span>
                    )}
                  </div>
                </div>

                <div className="mt-2 pt-1.5 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2 text-[10px] font-mono text-[var(--subtle-text)]">
                  <span className="truncate">{app.directoryTier}</span>
                  <span className="shrink-0 uppercase font-bold text-[var(--muted-text)]">
                    {app.integrityLevel !== 'Unknown' ? app.integrityLevel : ''}
                  </span>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
