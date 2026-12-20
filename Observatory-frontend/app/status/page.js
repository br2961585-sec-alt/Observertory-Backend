'use client';

import Link from 'next/link';
import {
  Server,
  ShieldCheck,
  Activity,
  Layers,
  FolderTree,
} from 'lucide-react';
import ProtectedRoute from '../../components/auth/ProtectedRoute';
import Navbar from '../../components/layout/Navbar';
import Card from '../../components/ui/Card';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import Table from '../../components/ui/Table';
import { useObservatory } from '../../context/ObservatoryContext';

/**
 * Host & Runtime Status Page (/status)
 * Displays real collector.json v2.0.0 diagnostics, skeleton tiers,
 * ConsentStore/location status, and recent personal folder events.
 */
function StatusPageContent() {
  const {
    meta,
    skeleton,
    fileSummary,
    locationStatus,
    nonpackagedPermissions,
    telemetryStatus,
    isSimulating,
    controlCaps,
    hostInfo,
  } = useObservatory();

  const recentEvents = Array.isArray(fileSummary?.recent_events)
    ? fileSummary.recent_events
    : [];

  const eventColumns = [
    { key: 'timestamp', label: 'Time' },
    { key: 'app_name', label: 'Application' },
    { key: 'folder', label: 'Folder', align: 'center' },
    { key: 'action', label: 'Action', align: 'center' },
    { key: 'filename', label: 'File' },
  ];

  const monitoredFolders = Array.isArray(fileSummary?.monitored_folders)
    ? fileSummary.monitored_folders
    : [];

  return (
    <div className="min-h-screen flex flex-col bg-[var(--background)] text-[var(--foreground)]">
      <Navbar />

      <main className="flex-1 max-w-5xl w-full mx-auto p-4 sm:p-6 md:p-8 space-y-6">
        {/* Status Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b-2 border-[var(--border-color)] pb-4">
          <div>
            <div className="text-xs font-mono font-bold text-[var(--accent-orange)] uppercase tracking-widest">
              Collector Diagnostics
            </div>
            <h1 className="text-2xl font-black uppercase tracking-wide text-[var(--foreground)] mt-0.5">
              Host &amp; Telemetry Status
            </h1>
          </div>

          <div className="flex items-center gap-2">
            <Link href="/dashboard">
              <Button variant="primary" size="sm">
                Open Dashboard
              </Button>
            </Link>
            <Link href="/settings">
              <Button variant="secondary" size="sm">
                Settings
              </Button>
            </Link>
          </div>
        </div>

        {/* Host Environment Warnings */}
        {hostInfo?.snapshotMismatch && (
          <div className="p-3.5 rounded-xl border-2 border-amber-500/60 bg-amber-500/10 text-xs font-mono text-[var(--foreground)]">
            <strong>Archived Snapshot Detected:</strong> Current data on disk was captured on user{' '}
            <strong>{hostInfo.snapshotUser}</strong>, while this host is signed in as{' '}
            <strong>{hostInfo.localUser}</strong> ({hostInfo.hostname}). Start{' '}
            <code>Observatory-frontend\start_full_dashboard.bat</code> or{' '}
            <code>python acquired.py 1.5 --serve</code> to collect live data for this PC.
          </div>
        )}

        {telemetryStatus === 'offline' && (
          <div className="p-3.5 rounded-xl border-2 border-[var(--border-color)] bg-[var(--surface-tinted)] text-xs font-mono text-[var(--foreground)]">
            <strong>Collector Offline:</strong> Start <code>Observatory-frontend\start_full_dashboard.bat</code>{' '}
            or run <code>python acquired.py 1.5 --serve</code> on Windows 10/11 to begin streaming telemetry.
          </div>
        )}

        {/* Collector Summary Card */}
        <Card variant="elevated">
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-5">
            <div className="flex items-center gap-4 min-w-0">
              <div className="w-14 h-14 rounded-2xl border-2 border-[var(--border-color)] bg-[#111822] text-white flex items-center justify-center shrink-0 shadow-[3px_3px_0px_var(--accent-orange)]">
                <Server className="w-6 h-6 text-[var(--accent-orange)]" />
              </div>
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg sm:text-xl font-extrabold uppercase text-[var(--foreground)]">
                    {meta?.active_user
                      ? hostInfo?.snapshotMismatch
                        ? `SNAPSHOT // ${meta.active_user}`
                        : `USER // ${meta.active_user}`
                      : hostInfo?.localUser
                      ? `HOST // ${hostInfo.localUser}`
                      : 'LOCAL WINDOWS HOST'}
                  </h2>
                  <Badge
                    variant={telemetryStatus === 'live' && isSimulating ? 'optimal' : 'medium'}
                    size="sm"
                    pulse={telemetryStatus === 'live' && isSimulating}
                  >
                    {isSimulating ? telemetryStatus.toUpperCase() : 'PAUSED'}
                  </Badge>
                  <Badge variant={controlCaps.control_enabled ? 'optimal' : 'neutral'} size="sm">
                    {controlCaps.control_enabled ? 'CONTROL API READY' : 'READ-ONLY SNAPSHOT'}
                  </Badge>
                </div>
                <p className="text-xs font-mono text-[var(--muted-text)]">
                  Collector v{meta?.version || '2.0.0'} · Interval{' '}
                  {meta?.refresh_interval_sec ?? 1.5}s
                  {hostInfo?.hostname ? ` · ${hostInfo.hostname}` : ''}
                </p>
                <div className="text-[11px] font-mono text-[var(--subtle-text)] truncate">
                  Last Scan: {meta?.scan_time || 'Waiting for snapshot...'}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-6 border-t-2 md:border-t-0 md:border-l-2 border-[var(--border-subtle)] pt-3 md:pt-0 md:pl-6 font-mono text-xs shrink-0">
              <div>
                <div className="text-[10px] text-[var(--subtle-text)] uppercase">Running</div>
                <div className="font-extrabold text-[var(--foreground)]">
                  {meta?.running_apps_count ?? 0}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[var(--subtle-text)] uppercase">Tracked</div>
                <div className="font-extrabold text-[var(--accent-orange)]">
                  {meta?.total_apps_tracked ?? 0}
                </div>
              </div>
            </div>
          </div>
        </Card>

        {/* Three Real Telemetry Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <Card title="Sensor & File Summary" icon={Layers}>
            <div className="space-y-2 text-xs font-mono">
              <div className="flex justify-between">
                <span className="text-[var(--subtle-text)]">Mic / Cam Active:</span>
                <span className="font-bold text-[#ff0055]">
                  {meta?.active_hardware_count ?? 0}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--subtle-text)]">Location Active:</span>
                <span className="font-bold text-[var(--status-danger)]">
                  {meta?.active_location_count ?? 0}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--subtle-text)]">Apps Touching Files:</span>
                <span className="font-bold text-[#a855f7]">
                  {meta?.apps_with_file_reach ?? 0}
                </span>
              </div>
            </div>
          </Card>

          <Card title="4-Tier Disk Skeleton" icon={FolderTree}>
            <div className="space-y-2 text-xs font-mono">
              <div className="flex justify-between">
                <span className="text-[var(--subtle-text)]">Ring 1 Windows:</span>
                <span className="font-bold text-[var(--foreground)]">
                  {(skeleton?.ring1_windows || []).length}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--subtle-text)]">Ring 2 Drives/Programs:</span>
                <span className="font-bold text-[var(--foreground)]">
                  {(skeleton?.ring2_drive || []).length}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--subtle-text)]">Ring 3 Profiles:</span>
                <span className="font-bold text-[var(--foreground)]">
                  {(skeleton?.ring3_users || []).length}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--subtle-text)]">Ring 4 Subdirs:</span>
                <span className="font-bold text-[var(--foreground)]">
                  {(skeleton?.ring4_active_user?.subdirectories || []).length}
                </span>
              </div>
            </div>
          </Card>

          <Card title="Desktop & Location Scope" icon={ShieldCheck}>
            <div className="space-y-2 text-xs font-mono">
              <div className="flex justify-between gap-2">
                <span className="text-[var(--subtle-text)]">Microphone (Win32):</span>
                <span className="font-bold text-[var(--foreground)]">
                  {nonpackagedPermissions?.microphone || 'Unknown'}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[var(--subtle-text)]">Webcam (Win32):</span>
                <span className="font-bold text-[var(--foreground)]">
                  {nonpackagedPermissions?.webcam || 'Unknown'}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[var(--subtle-text)]">Location (Win32):</span>
                <span className="font-bold text-[var(--foreground)]">
                  {nonpackagedPermissions?.location || 'Unknown'}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[var(--subtle-text)]">lfsvc Service:</span>
                <span className="font-bold text-[var(--status-optimal)]">
                  {locationStatus?.service_state || 'Unknown'}
                </span>
              </div>
            </div>
          </Card>
        </div>

        {/* Monitored Personal Folders */}
        <Card title="Monitored Personal Folders" icon={FolderTree}>
          {monitoredFolders.length === 0 ? (
            <p className="text-xs font-mono text-[var(--subtle-text)]">
              No monitored folders reported yet.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-mono">
              {monitoredFolders.map((folder) => (
                <div
                  key={folder}
                  className="p-2.5 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-subtle)] text-[var(--foreground)] truncate"
                >
                  {folder}
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Recent File Reach Events Table */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="font-extrabold text-sm uppercase tracking-wide text-[var(--foreground)] flex items-center gap-2">
              <Activity className="w-4 h-4 text-[var(--accent-orange)]" /> Recent Personal File
              Activity
            </h3>
            <Badge variant="neutral" size="sm">
              {recentEvents.length} Events
            </Badge>
          </div>

          <Table
            columns={eventColumns}
            data={recentEvents}
            emptyMessage="No recent creations or modifications detected in monitored personal folders."
          />
        </div>
      </main>
    </div>
  );
}

export default function StatusPage() {
  return (
    <ProtectedRoute>
      <StatusPageContent />
    </ProtectedRoute>
  );
}
