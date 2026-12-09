'use client';

import { Activity, Cpu, ShieldAlert, FolderOpen } from 'lucide-react';
import { useObservatory } from '../../context/ObservatoryContext';

/**
 * System Pulse Component
 * Live collector summary grounded in V2 collector.json v2.0.0 telemetry.
 */
export default function SystemPulse() {
  const {
    meta,
    fileSummary,
    nonpackagedPermissions,
    telemetryStatus,
    isSimulating,
  } = useObservatory();

  const runningApps = meta?.running_apps_count ?? 0;
  const totalTracked = meta?.total_apps_tracked ?? 0;
  const activeHardware = meta?.active_hardware_count ?? 0;
  const activeLocation = meta?.active_location_count ?? 0;
  const fileReachApps = meta?.apps_with_file_reach ?? 0;

  const runningPercent =
    totalTracked > 0 ? Math.min(100, Math.round((runningApps / totalTracked) * 100)) : 0;

  const folderCounts = fileSummary?.folder_counts || {};
  const totalFolderEvents = Object.values(folderCounts).reduce(
    (sum, n) => sum + (Number(n) || 0),
    0
  );

  const badgeLabel = !isSimulating
    ? 'PAUSED'
    : String(telemetryStatus || 'connecting').toUpperCase();

  return (
    <div className="space-y-2 select-none">
      <div className="text-xs font-black text-[var(--foreground)] uppercase tracking-wider flex items-center justify-between">
        <span className="flex items-center gap-1.5">
          <Activity className="w-3.5 h-3.5 text-[var(--accent-orange)]" />
          <span>Telemetry Pulse</span>
        </span>
        <span
          className={`font-mono text-[10px] font-bold ${
            telemetryStatus === 'live' && isSimulating
              ? 'text-[var(--status-optimal)]'
              : telemetryStatus === 'offline'
              ? 'text-[var(--status-danger)]'
              : 'text-[var(--accent-orange)]'
          }`}
        >
          {badgeLabel}
        </span>
      </div>

      <div className="nothing-card p-4 space-y-3.5">
        {/* Running vs Tracked Applications */}
        <div>
          <div className="flex justify-between text-xs mb-1.5 font-mono font-bold">
            <span className="text-[var(--foreground)] flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5 text-[var(--accent-orange)]" /> Running Apps
            </span>
            <span className="text-[var(--foreground)]">
              <strong className="text-[var(--accent-orange)]">{runningApps}</strong> / {totalTracked}
            </span>
          </div>
          <div className="w-full bg-[var(--surface-subtle)] h-2.5 rounded-full border-2 border-[var(--border-color)] overflow-hidden p-0.5">
            <div
              className="bg-[var(--accent-orange)] h-full rounded-full transition-all duration-500 ease-out"
              style={{ width: `${runningPercent}%` }}
            />
          </div>
        </div>

        {/* Live Sensor & File Reach Summary */}
        <div className="grid grid-cols-3 gap-2 text-center font-mono">
          <div className="p-2 rounded-lg bg-[var(--surface-subtle)] border border-[var(--border-subtle)]">
            <div className="text-[9px] text-[var(--subtle-text)] uppercase">Mic / Cam</div>
            <div
              className={`text-sm font-black mt-0.5 ${
                activeHardware > 0 ? 'text-[#ff0055]' : 'text-[var(--foreground)]'
              }`}
            >
              {activeHardware}
            </div>
          </div>
          <div className="p-2 rounded-lg bg-[var(--surface-subtle)] border border-[var(--border-subtle)]">
            <div className="text-[9px] text-[var(--subtle-text)] uppercase">Location</div>
            <div
              className={`text-sm font-black mt-0.5 ${
                activeLocation > 0 ? 'text-[var(--status-danger)]' : 'text-[var(--foreground)]'
              }`}
            >
              {activeLocation}
            </div>
          </div>
          <div className="p-2 rounded-lg bg-[var(--surface-subtle)] border border-[var(--border-subtle)]">
            <div className="text-[9px] text-[var(--subtle-text)] uppercase">File Reach</div>
            <div
              className={`text-sm font-black mt-0.5 ${
                fileReachApps > 0 ? 'text-[#a855f7]' : 'text-[var(--foreground)]'
              }`}
            >
              {fileReachApps}
            </div>
          </div>
        </div>

        {/* Desktop NonPackaged Defaults + File Events */}
        <div className="pt-2.5 space-y-1.5 border-t-2 border-[var(--border-subtle)] text-[10px] font-mono">
          <div className="flex items-center justify-between text-[var(--muted-text)]">
            <span className="flex items-center gap-1 font-bold">
              <ShieldAlert className="w-3 h-3 text-[var(--accent-orange)]" /> Desktop Scope
            </span>
            <span className="font-bold text-[var(--foreground)]">
              Mic:{nonpackagedPermissions?.microphone || '—'} · Cam:
              {nonpackagedPermissions?.webcam || '—'} · Loc:
              {nonpackagedPermissions?.location || '—'}
            </span>
          </div>
          <div className="flex items-center justify-between text-[var(--subtle-text)]">
            <span className="flex items-center gap-1">
              <FolderOpen className="w-3 h-3" /> Personal Folders
            </span>
            <span>{totalFolderEvents} recent events</span>
          </div>
        </div>
      </div>
    </div>
  );
}
