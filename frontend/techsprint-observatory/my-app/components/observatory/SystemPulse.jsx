'use client';

import { Activity, Mic, MapPin, FolderOpen, Layers } from 'lucide-react';
import { useObservatory } from '../../context/ObservatoryContext';

/**
 * System Pulse Component
 * Displays genuine V2 telemetry summary metrics without simulated CPU/RAM gauges.
 */
export default function SystemPulse() {
  const { meta, locationStatus, telemetryStatus, isPolling } = useObservatory();

  const runningCount = meta?.running_apps_count ?? '--';
  const totalCount = meta?.total_apps_tracked ?? '--';
  const activeHw = meta?.active_hardware_count ?? 0;
  const activeLoc = meta?.active_location_count ?? 0;
  const fileReach = meta?.apps_with_file_reach ?? 0;

  return (
    <div className="space-y-2 select-none">
      <div className="text-xs font-black text-[var(--foreground)] uppercase tracking-wider flex items-center justify-between">
        <span className="flex items-center gap-1.5">
          <Activity className="w-3.5 h-3.5 text-[var(--accent-orange)]" />
          <span>System Pulse</span>
        </span>
        <span
          className={`font-mono text-[10px] font-bold uppercase ${
            telemetryStatus === 'offline'
              ? 'text-[var(--status-danger)]'
              : isPolling && telemetryStatus === 'live'
              ? 'text-[var(--status-optimal)]'
              : 'text-[var(--accent-orange)]'
          }`}
        >
          {!isPolling ? 'PAUSED' : telemetryStatus}
        </span>
      </div>

      <div className="nothing-card p-3.5 space-y-3">
        <div className="grid grid-cols-2 gap-2.5 text-xs font-mono">
          <div className="p-2 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-subtle)]">
            <div className="text-[10px] text-[var(--subtle-text)] flex items-center gap-1 uppercase">
              <Layers className="w-3 h-3 text-[var(--accent-orange)]" /> Running
            </div>
            <div className="text-sm font-black text-[var(--foreground)] mt-0.5">
              {runningCount} <span className="text-[10px] text-[var(--subtle-text)]">/ {totalCount}</span>
            </div>
          </div>

          <div className="p-2 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-subtle)]">
            <div className="text-[10px] text-[var(--subtle-text)] flex items-center gap-1 uppercase">
              <Mic className="w-3 h-3 text-[var(--accent-orange)]" /> Mic / Cam
            </div>
            <div className="text-sm font-black text-[var(--foreground)] mt-0.5">
              {meta ? activeHw : '--'}{' '}
              <span className="text-[10px] text-[var(--subtle-text)]">live</span>
            </div>
          </div>

          <div className="p-2 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-subtle)]">
            <div className="text-[10px] text-[var(--subtle-text)] flex items-center gap-1 uppercase">
              <MapPin className="w-3 h-3 text-[var(--accent-orange)]" /> Location
            </div>
            <div className="text-sm font-black text-[var(--foreground)] mt-0.5">
              {meta ? activeLoc : '--'}{' '}
              <span className="text-[10px] text-[var(--subtle-text)]">
                {locationStatus?.service_state || ''}
              </span>
            </div>
          </div>

          <div className="p-2 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-subtle)]">
            <div className="text-[10px] text-[var(--subtle-text)] flex items-center gap-1 uppercase">
              <FolderOpen className="w-3 h-3 text-[var(--accent-orange)]" /> File Reach
            </div>
            <div className="text-sm font-black text-[var(--foreground)] mt-0.5">
              {meta ? fileReach : '--'}{' '}
              <span className="text-[10px] text-[var(--subtle-text)]">apps</span>
            </div>
          </div>
        </div>

        <div className="pt-2 border-t border-[var(--border-subtle)] flex justify-between items-center text-[10px] font-mono text-[var(--subtle-text)]">
          <span>LAST SCAN</span>
          <span className="font-bold text-[var(--foreground)]">
            {meta?.scan_time || 'Unavailable'}
          </span>
        </div>
      </div>
    </div>
  );
}
