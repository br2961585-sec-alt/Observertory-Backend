'use client';

import Link from 'next/link';
import {
  Server,
  ShieldCheck,
  Activity,
  Layers,
  FolderOpen,
} from 'lucide-react';
import Navbar from '../../components/layout/Navbar';
import Card from '../../components/ui/Card';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import Table from '../../components/ui/Table';
import EmptyState from '../../components/ui/EmptyState';
import { useObservatory } from '../../context/ObservatoryContext';

/**
 * Host & Daemon Status Page (/status)
 * Backed solely by real V2 collector telemetry and server capability discovery.
 */
export default function StatusPage() {
  const {
    meta,
    skeleton,
    fileSummary,
    locationStatus,
    nonpackagedPermissions,
    apps,
    telemetryStatus,
    telemetryError,
    controlCapabilities,
    isPolling,
    refreshTelemetry,
  } = useObservatory();

  const ringCounts = apps.reduce(
    (acc, app) => {
      if (!app.is_running) return acc;
      const r = app.spatial?.effective_ring || app.spatial?.ring || 2;
      acc[r] = (acc[r] || 0) + 1;
      return acc;
    },
    { 1: 0, 2: 0, 3: 0, 4: 0 }
  );

  const folderRows = (fileSummary?.monitored_folders || []).map((folderLabel, idx) => {
    const category = String(folderLabel).split(' (')[0];
    return {
      id: idx,
      category,
      path: folderLabel,
      events: fileSummary?.folder_counts?.[category] ?? 0,
    };
  });

  const folderColumns = [
    { key: 'category', label: 'Folder Category' },
    { key: 'path', label: 'Monitored Windows Path' },
    {
      key: 'events',
      label: 'Recorded Events',
      align: 'right',
      render: (val) => <span className="font-mono font-bold">{val}</span>,
    },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[var(--background)] text-[var(--foreground)]">
      <Navbar />

      <main className="flex-1 max-w-5xl w-full mx-auto p-4 sm:p-6 md:p-8 space-y-6">
        {/* Status Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b-2 border-[var(--border-color)] pb-4">
          <div>
            <div className="text-xs font-mono font-bold text-[var(--accent-orange)] uppercase tracking-widest">
              Host &amp; Collector Diagnostics
            </div>
            <h1 className="text-2xl font-black uppercase tracking-wide text-[var(--foreground)] mt-0.5">
              System &amp; Runtime Status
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

        {telemetryStatus === 'offline' && !meta ? (
          <EmptyState
            title="Collector Unavailable"
            description={
              telemetryError ||
              'Start the backend daemon (acquired.py 1.5 --serve) or ensure collector.json exists.'
            }
            actionLabel="Retry Connection"
            onAction={refreshTelemetry}
          />
        ) : (
          <>
            {/* Host Session & Collector Summary Card */}
            <Card variant="elevated">
              <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-5">
                <div className="flex items-center gap-4 min-w-0">
                  <div className="w-14 h-14 rounded-2xl border-2 border-[var(--border-color)] bg-[#111822] text-white flex items-center justify-center shrink-0 shadow-[3px_3px_0px_var(--accent-orange)]">
                    <Server className="w-6 h-6 text-[var(--accent-orange)]" />
                  </div>
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg sm:text-xl font-extrabold uppercase text-[var(--foreground)]">
                        User: {meta?.active_user || 'Unknown'}
                      </h2>
                      <Badge
                        variant={telemetryStatus === 'live' ? 'optimal' : telemetryStatus === 'offline' ? 'critical' : 'medium'}
                        size="sm"
                        pulse={isPolling && telemetryStatus === 'live'}
                      >
                        {telemetryStatus.toUpperCase()}
                      </Badge>
                      <Badge
                        variant={controlCapabilities.control_enabled ? 'optimal' : 'neutral'}
                        size="sm"
                      >
                        {controlCapabilities.control_enabled
                          ? `CONTROL PORT ${controlCapabilities.port || 'ACTIVE'}`
                          : 'READ-ONLY'}
                      </Badge>
                    </div>
                    <p className="text-xs font-mono text-[var(--muted-text)]">
                      Collector v{meta?.version || '2.0.0'} · Last scan {meta?.scan_time || 'Unknown'}
                    </p>
                    <div className="text-[11px] font-mono text-[var(--subtle-text)] truncate">
                      Drives: {skeleton?.ring2_drive?.join(', ') || 'None reported'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-6 border-t-2 md:border-t-0 md:border-l-2 border-[var(--border-subtle)] pt-3 md:pt-0 md:pl-6 font-mono text-xs shrink-0">
                  <div>
                    <div className="text-[10px] text-[var(--subtle-text)] uppercase">Interval</div>
                    <div className="font-extrabold text-[var(--foreground)]">
                      {meta?.refresh_interval_sec ?? 1.5}s
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[var(--subtle-text)] uppercase">Icons Cached</div>
                    <div className="font-extrabold text-[var(--accent-orange)]">
                      {apps.filter((a) => Boolean(a.icon)).length}
                    </div>
                  </div>
                </div>
              </div>
            </Card>

            {/* Three Real Telemetry Cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <Card title="Ring Distribution" icon={Layers}>
                <div className="space-y-2 text-xs font-mono">
                  <div className="flex justify-between">
                    <span className="text-[var(--subtle-text)]">R1 Windows Core:</span>
                    <span className="font-bold text-[var(--foreground)]">{ringCounts[1]} running</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--subtle-text)]">R2 Drive Space:</span>
                    <span className="font-bold text-[var(--foreground)]">{ringCounts[2]} running</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--subtle-text)]">R3 User Profiles:</span>
                    <span className="font-bold text-[var(--foreground)]">{ringCounts[3]} running</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--subtle-text)]">R4 User Subdirs:</span>
                    <span className="font-bold text-[var(--foreground)]">{ringCounts[4]} running</span>
                  </div>
                </div>
              </Card>

              <Card title="Privacy Signals" icon={Activity}>
                <div className="space-y-2 text-xs font-mono">
                  <div className="flex justify-between">
                    <span className="text-[var(--subtle-text)]">Running / Tracked:</span>
                    <span className="font-bold text-[var(--foreground)]">
                      {meta?.running_apps_count ?? 0} / {meta?.total_apps_tracked ?? 0}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--subtle-text)]">Active Mic / Cam:</span>
                    <span className="font-bold text-[var(--accent-orange)]">
                      {meta?.active_hardware_count ?? 0}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--subtle-text)]">Active Location:</span>
                    <span className="font-bold text-[var(--accent-orange)]">
                      {meta?.active_location_count ?? 0}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--subtle-text)]">File Reach Apps:</span>
                    <span className="font-bold text-[var(--foreground)]">
                      {meta?.apps_with_file_reach ?? 0}
                    </span>
                  </div>
                </div>
              </Card>

              <Card title="Windows Consent & Location" icon={ShieldCheck}>
                <div className="space-y-2 text-xs font-mono">
                  <div className="flex justify-between">
                    <span className="text-[var(--subtle-text)]">Desktop Mic:</span>
                    <span className="font-bold text-[var(--foreground)]">
                      {nonpackagedPermissions?.microphone || 'Unknown'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--subtle-text)]">Desktop Webcam:</span>
                    <span className="font-bold text-[var(--foreground)]">
                      {nonpackagedPermissions?.webcam || 'Unknown'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--subtle-text)]">Desktop Location:</span>
                    <span className="font-bold text-[var(--foreground)]">
                      {nonpackagedPermissions?.location || 'Unknown'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--subtle-text)]">lfsvc Service:</span>
                    <span className="font-bold text-[var(--status-optimal)]">
                      {locationStatus?.service_state || 'Unknown'}
                    </span>
                  </div>
                </div>
              </Card>
            </div>

            {/* Monitored Personal Folders Table */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="font-extrabold text-sm uppercase tracking-wide text-[var(--foreground)] flex items-center gap-2">
                  <FolderOpen className="w-4 h-4 text-[var(--accent-orange)]" /> Monitored Personal Folders
                </h3>
                <Badge variant="neutral" size="sm">
                  {folderRows.length} Paths
                </Badge>
              </div>

              <Table
                columns={folderColumns}
                data={folderRows}
                emptyMessage="No personal folders listed in collector skeleton."
              />
            </div>
          </>
        )}
      </main>
    </div>
  );
}
