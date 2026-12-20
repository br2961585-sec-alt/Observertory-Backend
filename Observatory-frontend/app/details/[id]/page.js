'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowLeft,
  Layers,
  FileCode,
  Shield,
  Square,
  Mic,
  Video,
  MapPin,
  BookmarkPlus,
  Bot,
} from 'lucide-react';
import ProtectedRoute from '../../../components/auth/ProtectedRoute';
import Navbar from '../../../components/layout/Navbar';
import Card from '../../../components/ui/Card';
import Badge from '../../../components/ui/Badge';
import Button from '../../../components/ui/Button';
import Table from '../../../components/ui/Table';
import EmptyState from '../../../components/ui/EmptyState';
import LoadingState from '../../../components/ui/LoadingState';
import LogStream from '../../../components/observatory/LogStream';
import { useObservatory } from '../../../context/ObservatoryContext';
import { useAuth } from '../../../context/AuthContext';
import { buildAppEventLogs } from '../../../lib/telemetryAdapter';
import { createWatchlistItem } from '../../../lib/rtdbService';

function resolvePerm(capData, fallback) {
  if (capData?.permission && capData.permission !== 'Unknown') return capData.permission;
  if (fallback && fallback !== 'Unknown') return fallback;
  return 'Allow';
}

function DetailAppIcon({ iconUrl }) {
  const [failed, setFailed] = useState(false);

  if (iconUrl && !failed) {
    return (
      <div className="w-12 h-12 rounded-2xl border-2 border-[var(--border-color)] bg-[#0f172a] flex items-center justify-center shrink-0 shadow-[3px_3px_0px_var(--shadow-color)] overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={iconUrl}
          alt=""
          className="w-7 h-7 object-contain"
          onError={() => setFailed(true)}
        />
      </div>
    );
  }

  return (
    <div className="w-12 h-12 rounded-2xl border-2 border-[var(--border-color)] bg-[var(--accent-orange)] text-white flex items-center justify-center shrink-0 shadow-[3px_3px_0px_var(--shadow-color)]">
      <Layers className="w-6 h-6" />
    </div>
  );
}

function DetailsPageContent() {
  const params = useParams();
  const rawId = typeof params?.id === 'string' ? decodeURIComponent(params.id) : '';
  const { user } = useAuth();

  const {
    apps,
    telemetry,
    nonpackagedPermissions,
    controlCaps,
    terminateProcesses,
    toggleAppPermission,
    openPrivacySettings,
  } = useObservatory();

  const [actionMsg, setActionMsg] = useState('');
  const [actionErr, setActionErr] = useState(false);
  const [confirmCap, setConfirmCap] = useState(null);
  const [busy, setBusy] = useState(false);

  const targetApp = useMemo(() => {
    if (!rawId) return null;
    const lowered = rawId.toLowerCase();
    return (
      apps.find((a) => a.id === rawId || a.id === lowered) ||
      apps.find((a) => a.app_name.toLowerCase() === lowered) ||
      null
    );
  }, [apps, rawId]);

  const fileColumns = [
    { key: 'time', label: 'Time' },
    { key: 'folder', label: 'Folder', align: 'center' },
    { key: 'action', label: 'Action', align: 'center' },
    { key: 'filename', label: 'Filename' },
  ];

  const handleTerminate = async () => {
    if (!targetApp || !targetApp.pids.length || busy) return;
    setBusy(true);
    setConfirmCap(null);
    setActionMsg('Terminating processes...');
    setActionErr(false);
    const { data } = await terminateProcesses(targetApp.pids);
    setBusy(false);
    setActionMsg(data?.message || (data?.ok ? 'Terminated.' : 'Failed to terminate.'));
    setActionErr(!data?.ok);
  };

  const handlePinToWatchlist = async () => {
    if (!targetApp || !user?.uid || busy) return;
    setBusy(true);
    setActionErr(false);
    try {
      await createWatchlistItem(user.uid, {
        appName: targetApp.app_name,
        processName: targetApp.process_name || '',
        cveId: '',
        riskLevel: targetApp.hasLiveSensor
          ? 'high'
          : targetApp.fileReach
          ? 'medium'
          : targetApp.ring >= 4
          ? 'medium'
          : 'low',
        status: 'monitoring',
        ring: targetApp.ring || 0,
        notes: `Pinned from Process Detail.\nPath: ${targetApp.path || 'N/A'}\nZone: ${
          targetApp.zone || ''
        }`,
        source: 'details',
      });
      setActionMsg(`Added "${targetApp.app_name}" to your Watchlist.`);
    } catch (err) {
      setActionErr(true);
      setActionMsg(err?.message || 'Could not add to Watchlist.');
    } finally {
      setBusy(false);
    }
  };

  const handleTogglePerm = async (capKey, nextState, confirmNp = false) => {
    if (!targetApp || busy) return;
    setBusy(true);
    setConfirmCap(null);
    setActionMsg('Updating Windows permission...');
    setActionErr(false);
    const { status, data } = await toggleAppPermission({
      capability: capKey,
      state: nextState,
      packageFamilyName: targetApp.packageFamilyName || '',
      confirmNonpackaged: confirmNp,
    });
    setBusy(false);

    if (status === 409 && data?.requires_scope_confirm) {
      setConfirmCap({ cap: capKey, next: nextState });
      setActionMsg(data.message);
      setActionErr(false);
      return;
    }

    setActionMsg(data?.message || (data?.ok ? 'Permission updated.' : 'Failed to update.'));
    setActionErr(!data?.ok);
  };

  if (!telemetry) {
    return (
      <div className="min-h-screen flex flex-col bg-[var(--background)] text-[var(--foreground)]">
        <Navbar />
        <main className="flex-1 max-w-5xl w-full mx-auto p-6">
          <LoadingState message="Loading live telemetry from collector..." />
        </main>
      </div>
    );
  }

  if (!targetApp) {
    return (
      <div className="min-h-screen flex flex-col bg-[var(--background)] text-[var(--foreground)]">
        <Navbar />
        <main className="flex-1 max-w-4xl w-full mx-auto p-6 space-y-4">
          <Link href="/dashboard">
            <Button variant="secondary" size="sm">
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Dashboard
            </Button>
          </Link>
          <EmptyState
            title="Application Not Found"
            description={`No tracked or running application matching "${rawId}" is in the current telemetry snapshot.`}
          />
        </main>
      </div>
    );
  }

  const eventLogs = buildAppEventLogs(targetApp);
  const recentFiles = Array.isArray(targetApp.file_reach?.recent_files)
    ? targetApp.file_reach.recent_files
    : [];

  const capList = [
    {
      key: 'webcam',
      label: 'Camera',
      icon: Video,
      active: targetApp.camActive,
      data: targetApp.webcam,
      fallback: nonpackagedPermissions?.webcam,
    },
    {
      key: 'microphone',
      label: 'Microphone',
      icon: Mic,
      active: targetApp.micActive,
      data: targetApp.microphone,
      fallback: nonpackagedPermissions?.microphone,
    },
    {
      key: 'location',
      label: 'Location',
      icon: MapPin,
      active: targetApp.locationActive,
      data: targetApp.location,
      fallback: nonpackagedPermissions?.location,
    },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[var(--background)] text-[var(--foreground)]">
      <Navbar />

      <main className="flex-1 max-w-6xl w-full mx-auto p-4 sm:p-6 md:p-8 space-y-6">
        {/* Navigation Breadcrumb & Actions */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b-2 border-[var(--border-color)] pb-4">
          <div className="flex flex-wrap items-center gap-3">
            <Link href="/dashboard">
              <Button variant="secondary" size="sm" className="gap-1.5">
                <ArrowLeft className="w-3.5 h-3.5" /> Back to Dashboard
              </Button>
            </Link>
            <div className="hidden sm:block h-4 w-[2px] bg-[var(--border-subtle)]" />
            <div className="font-mono text-xs font-bold text-[var(--muted-text)]">
              PROCESS DETAIL / <span className="text-[var(--foreground)]">{targetApp.app_name}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={busy || !user?.uid}
              onClick={handlePinToWatchlist}
              icon={BookmarkPlus}
            >
              Watchlist
            </Button>
            <Link
              href={`/chat?prompt=${encodeURIComponent(
                `Review the privacy and security posture of "${targetApp.app_name}" (${
                  targetApp.process_name || 'process'
                }) running in Ring ${targetApp.ring} (${targetApp.zone}) at ${
                  targetApp.path || 'unknown path'
                }.`
              )}`}
            >
              <Button variant="secondary" size="sm" icon={Bot}>
                Ask AI
              </Button>
            </Link>
            <Button
              variant="danger"
              size="sm"
              disabled={
                !controlCaps.control_enabled ||
                targetApp.isProtectedCore ||
                !targetApp.pids.length ||
                busy
              }
              onClick={handleTerminate}
            >
              <Square className="w-3.5 h-3.5" />
              {targetApp.isProtectedCore
                ? 'Protected OS Core'
                : `End Task (${targetApp.pids.length} PIDs)`}
            </Button>
          </div>
        </div>

        {/* Process Header Banner */}
        <Card variant="elevated">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <DetailAppIcon key={targetApp.iconUrl || targetApp.id} iconUrl={targetApp.iconUrl} />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl sm:text-2xl font-black uppercase tracking-wide text-[var(--foreground)] truncate">
                    {targetApp.app_name}
                  </h1>
                  <Badge
                    variant={
                      targetApp.hasLiveSensor
                        ? 'critical'
                        : targetApp.isRunning
                        ? 'optimal'
                        : 'neutral'
                    }
                    size="sm"
                    pulse={targetApp.hasLiveSensor}
                  >
                    {targetApp.hasLiveSensor
                      ? 'SENSOR LIVE'
                      : targetApp.isRunning
                      ? 'RUNNING'
                      : 'STOPPED'}
                  </Badge>
                  <Badge variant="dark" size="sm">
                    {targetApp.integrityLevel}
                  </Badge>
                </div>
                <p className="text-xs font-mono text-[var(--muted-text)] mt-1">
                  {targetApp.process_name || 'Binary'} · Primary PID{' '}
                  <strong className="text-[var(--foreground)]">{targetApp.pid || '—'}</strong> ·
                  Ring {targetApp.ring} ({targetApp.zone})
                </p>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-4 sm:gap-6 font-mono text-xs border-t-2 md:border-t-0 md:border-l-2 border-[var(--border-subtle)] pt-3 md:pt-0 md:pl-6 shrink-0">
              <div>
                <div className="text-[10px] text-[var(--subtle-text)] uppercase">PIDs</div>
                <div className="text-base font-extrabold text-[var(--accent-orange)]">
                  {targetApp.pids.length}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[var(--subtle-text)] uppercase">Sector</div>
                <div className="text-sm font-extrabold text-[var(--foreground)] truncate max-w-[110px]">
                  {targetApp.sectorName}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[var(--subtle-text)] uppercase">Scope</div>
                <div className="text-sm font-extrabold text-[var(--foreground)]">
                  {targetApp.perAppPermissionsSupported ? 'Store' : 'Win32'}
                </div>
              </div>
            </div>
          </div>
        </Card>

        {/* Binary Attributes + Interactive Permissions */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <Card title="Binary & Spatial Attributes" icon={FileCode}>
            <div className="space-y-2.5 text-xs font-mono">
              <div className="flex justify-between gap-3 border-b border-[var(--border-subtle)] pb-2">
                <span className="text-[var(--subtle-text)] shrink-0">Executable Path:</span>
                <span className="text-[var(--foreground)] break-all text-right font-bold">
                  {targetApp.path || 'Unavailable'}
                </span>
              </div>
              <div className="flex justify-between gap-3 border-b border-[var(--border-subtle)] pb-2">
                <span className="text-[var(--subtle-text)] shrink-0">Active PIDs:</span>
                <span className="text-[var(--foreground)] font-bold text-right break-all">
                  {targetApp.pids.length ? targetApp.pids.join(', ') : 'None active'}
                </span>
              </div>
              <div className="flex justify-between gap-3 border-b border-[var(--border-subtle)] pb-2">
                <span className="text-[var(--subtle-text)] shrink-0">Sector Path:</span>
                <span className="text-[var(--foreground)] font-bold text-right">
                  {(targetApp.spatial?.sector_path || []).join(' / ') || targetApp.sectorName}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-[var(--subtle-text)] shrink-0">Package Family:</span>
                <span className="text-[var(--foreground)] font-bold truncate max-w-[240px]">
                  {targetApp.packageFamilyName || 'Desktop NonPackaged'}
                </span>
              </div>
            </div>
          </Card>

          <Card title="Privacy Permissions & Controls" icon={Shield}>
            <div className="space-y-2.5 font-mono text-xs">
              {capList.map((cap) => {
                const Icon = cap.icon;
                const rawPerm = resolvePerm(cap.data, cap.fallback);
                const isDenied = rawPerm === 'Deny';
                const nextState = isDenied ? 'Allow' : 'Deny';
                return (
                  <div
                    key={cap.key}
                    className="p-2.5 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-subtle)] flex items-center justify-between gap-2"
                  >
                    <div>
                      <div className="flex items-center gap-1.5 font-bold text-[var(--foreground)]">
                        <Icon className="w-3.5 h-3.5 text-[var(--accent-orange)]" />
                        <span>{cap.label}</span>
                        <Badge
                          variant={cap.active ? 'critical' : isDenied ? 'medium' : 'optimal'}
                          size="sm"
                        >
                          {cap.active ? 'LIVE' : rawPerm}
                        </Badge>
                      </div>
                      {cap.data?.last_start && (
                        <div className="text-[10px] text-[var(--subtle-text)] mt-0.5">
                          Last used: {cap.data.last_start}
                        </div>
                      )}
                    </div>

                    <Button
                      variant={isDenied ? 'secondary' : 'danger'}
                      size="sm"
                      disabled={!controlCaps.control_enabled || busy}
                      onClick={() => handleTogglePerm(cap.key, nextState, false)}
                    >
                      {isDenied ? 'Enable' : 'Disable'}
                    </Button>
                  </div>
                );
              })}

              {confirmCap && (
                <div className="p-3 rounded-xl border border-amber-500/50 bg-amber-500/10 space-y-2 text-[11px]">
                  <p>{actionMsg}</p>
                  <div className="flex gap-2">
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => handleTogglePerm(confirmCap.cap, confirmCap.next, true)}
                    >
                      Apply Desktop-Wide
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => openPrivacySettings(confirmCap.cap)}
                    >
                      Windows Settings
                    </Button>
                  </div>
                </div>
              )}

              {actionMsg && !confirmCap && (
                <div
                  className={`p-2 rounded-lg text-[11px] ${
                    actionErr ? 'text-[var(--status-danger)]' : 'text-[var(--status-optimal)]'
                  }`}
                >
                  {actionMsg}
                </div>
              )}
            </div>
          </Card>
        </div>

        {/* File Reach Table */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="font-extrabold text-sm uppercase tracking-wide text-[var(--foreground)]">
              Personal Folder Reach Events
            </h3>
            <span className="font-mono text-xs text-[var(--subtle-text)]">
              {recentFiles.length} Recorded
            </span>
          </div>

          <Table
            columns={fileColumns}
            data={recentFiles}
            emptyMessage="No personal folder access recorded for this application."
          />
        </div>

        {/* Output Stream */}
        <LogStream
          logs={eventLogs}
          title={`Telemetry Events [${targetApp.app_name}]`}
          emptyMessage="No recent sensor or file-reach events for this application."
        />
      </main>
    </div>
  );
}

export default function DetailsPage() {
  return (
    <ProtectedRoute>
      <DetailsPageContent />
    </ProtectedRoute>
  );
}
