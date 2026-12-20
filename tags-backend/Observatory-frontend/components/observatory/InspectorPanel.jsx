'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  X,
  Square,
  Layers,
  ExternalLink,
  Mic,
  Video,
  MapPin,
  FolderOpen,
  Shield,
  BookmarkPlus,
  Bot,
} from 'lucide-react';
import { useObservatory } from '../../context/ObservatoryContext';
import { useAuth } from '../../context/AuthContext';
import { buildAppEventLogs } from '../../lib/telemetryAdapter';
import { createWatchlistItem } from '../../lib/rtdbService';
import Button from '../ui/Button';
import Badge from '../ui/Badge';
import LogStream from './LogStream';

function resolveEffectivePerm(capData, fallback) {
  if (capData?.permission && capData.permission !== 'Unknown') {
    return capData.permission;
  }
  if (fallback && fallback !== 'Unknown') {
    return fallback;
  }
  return 'Allow';
}

function InspectorIcon({ iconUrl }) {
  const [failed, setFailed] = useState(false);

  if (iconUrl && !failed) {
    return (
      <div className="w-9 h-9 rounded-xl bg-[#0f172a] border-2 border-[var(--border-color)] shadow-[2px_2px_0_var(--shadow-color)] flex items-center justify-center shrink-0 overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={iconUrl}
          alt=""
          className="w-5 h-5 object-contain"
          onError={() => setFailed(true)}
        />
      </div>
    );
  }

  return (
    <div className="w-9 h-9 rounded-xl bg-[var(--accent-orange)] text-white border-2 border-[var(--border-color)] shadow-[2px_2px_0_var(--shadow-color)] flex items-center justify-center shrink-0">
      <Layers className="w-4 h-4" />
    </div>
  );
}

/**
 * Inspector Panel Component
 * Sliding drawer displaying real V2 telemetry, ConsentStore/WASAPI hardware permissions,
 * file reach events, and live End Task + Permission controls via acquired.py --serve.
 */
export default function InspectorPanel() {
  const { user } = useAuth();
  const {
    selectedNode,
    isInspectorOpen,
    clearSelectedNode,
    nonpackagedPermissions,
    controlCaps,
    terminateProcesses,
    toggleAppPermission,
    openPrivacySettings,
  } = useObservatory();

  const [actionState, setActionState] = useState({
    nodeId: null,
    busy: false,
    message: '',
    isError: false,
    confirmCap: null,
  });

  if (!isInspectorOpen || !selectedNode) return null;

  const isSameNode = actionState.nodeId === selectedNode.id;
  const activeFeedback = isSameNode ? actionState : { busy: false, message: '', confirmCap: null };

  const pidList = selectedNode.pids || [];
  const pidCount = pidList.length;
  const eventLogs = buildAppEventLogs(selectedNode);

  const handlePinWatchlist = async () => {
    if (!user?.uid || activeFeedback.busy) return;
    setActionState({
      nodeId: selectedNode.id,
      busy: true,
      message: 'Saving to Watchlist...',
      isError: false,
      confirmCap: null,
    });
    try {
      await createWatchlistItem(user.uid, {
        appName: selectedNode.app_name,
        processName: selectedNode.process_name || '',
        cveId: '',
        riskLevel: selectedNode.hasLiveSensor
          ? 'high'
          : selectedNode.fileReach
          ? 'medium'
          : selectedNode.ring >= 4
          ? 'medium'
          : 'low',
        status: 'monitoring',
        ring: selectedNode.ring || 0,
        notes: `Pinned from Sunburst Inspector.\nPath: ${selectedNode.path || 'N/A'}\nSector: ${
          selectedNode.sectorName || ''
        }`,
        source: 'inspector',
      });
      setActionState({
        nodeId: selectedNode.id,
        busy: false,
        message: `Saved "${selectedNode.app_name}" to your Watchlist.`,
        isError: false,
        confirmCap: null,
      });
    } catch (err) {
      setActionState({
        nodeId: selectedNode.id,
        busy: false,
        message: err?.message || 'Failed to save to Watchlist.',
        isError: true,
        confirmCap: null,
      });
    }
  };

  const handleTerminate = async () => {
    if (!pidCount || activeFeedback.busy) return;
    setActionState({
      nodeId: selectedNode.id,
      busy: true,
      message: 'Ending process tree...',
      isError: false,
      confirmCap: null,
    });
    const { data } = await terminateProcesses(pidList);
    setActionState({
      nodeId: selectedNode.id,
      busy: false,
      message: data?.message || (data?.ok ? 'Process terminated.' : 'Failed to terminate.'),
      isError: !data?.ok,
      confirmCap: null,
    });
  };

  const handlePermissionToggle = async (capKey, nextState, confirmNonpackaged = false) => {
    if (activeFeedback.busy) return;
    setActionState({
      nodeId: selectedNode.id,
      busy: true,
      message: 'Updating Windows permission...',
      isError: false,
      confirmCap: null,
    });
    const { status, data } = await toggleAppPermission({
      capability: capKey,
      state: nextState,
      packageFamilyName: selectedNode.packageFamilyName || '',
      confirmNonpackaged,
    });

    if (status === 409 && data?.requires_scope_confirm) {
      setActionState({
        nodeId: selectedNode.id,
        busy: false,
        message: data.message,
        isError: false,
        confirmCap: { cap: capKey, next: nextState },
      });
      return;
    }

    setActionState({
      nodeId: selectedNode.id,
      busy: false,
      message: data?.message || (data?.ok ? 'Permission updated.' : 'Failed to update permission.'),
      isError: !data?.ok,
      confirmCap: null,
    });
  };

  const capabilities = [
    {
      key: 'webcam',
      label: 'Camera',
      icon: Video,
      active: selectedNode.camActive,
      data: selectedNode.webcam,
      fallback: nonpackagedPermissions?.webcam,
    },
    {
      key: 'microphone',
      label: 'Microphone',
      icon: Mic,
      active: selectedNode.micActive,
      data: selectedNode.microphone,
      fallback: nonpackagedPermissions?.microphone,
    },
    {
      key: 'location',
      label: 'Location',
      icon: MapPin,
      active: selectedNode.locationActive,
      data: selectedNode.location,
      fallback: nonpackagedPermissions?.location,
    },
  ];

  const locationKeys = Array.from(
    new Set(
      (selectedNode.spatial?.location_keys || selectedNode.spatial?.sector_path || []).filter(Boolean)
    )
  ).slice(0, 6);

  return (
    <aside className="fixed inset-y-0 right-0 w-full sm:w-[420px] md:static md:w-[380px] lg:w-[420px] xl:w-[450px] bg-[var(--card-bg)] border-l-2 border-[var(--border-color)] flex flex-col justify-between shrink-0 z-40 md:z-30 shadow-[-3px_0px_0px_var(--shadow-color)] overflow-hidden">
      {/* Inspector Header */}
      <div className="h-16 bg-[var(--card-bg)] border-b-2 border-[var(--border-color)] px-4 sm:px-5 flex items-center justify-between gap-2 shrink-0 select-none">
        <div className="flex items-center gap-3 min-w-0">
          <InspectorIcon key={selectedNode.iconUrl || selectedNode.id} iconUrl={selectedNode.iconUrl} />
          <div className="min-w-0">
            <div className="font-extrabold text-[var(--foreground)] text-xs sm:text-sm truncate uppercase tracking-wide">
              {selectedNode.app_name}
            </div>
            <div className="text-[10px] font-mono text-[var(--subtle-text)] truncate">
              {selectedNode.process_name || 'Process'} ·{' '}
              {selectedNode.isRunning
                ? `PID ${selectedNode.pid || '—'}${pidCount > 1 ? ` (${pidCount} PIDs)` : ''}`
                : 'STOPPED'}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <Link href={`/details/${selectedNode.slug}`} title="Open full process profile">
            <Button variant="secondary" size="icon" className="w-8 h-8">
              <ExternalLink className="w-3.5 h-3.5 text-[var(--accent-orange)]" />
            </Button>
          </Link>

          <Button
            variant="danger"
            size="icon"
            onClick={handleTerminate}
            disabled={
              !controlCaps.control_enabled ||
              selectedNode.isProtectedCore ||
              !pidCount ||
              activeFeedback.busy
            }
            title={
              selectedNode.isProtectedCore
                ? 'Protected OS Core process'
                : controlCaps.control_enabled
                ? `End Task (${pidCount} PIDs)`
                : 'Start acquired.py --serve to enable End Task'
            }
            className="w-8 h-8"
          >
            <Square className="w-3.5 h-3.5" />
          </Button>

          <div className="h-5 w-[2px] bg-[var(--border-subtle)] mx-0.5" />

          <button
            type="button"
            onClick={clearSelectedNode}
            className="p-1.5 rounded-full border-2 border-[var(--border-color)] text-[var(--foreground)] hover:bg-[#111822] hover:text-white transition cursor-pointer"
            aria-label="Close inspector panel"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Inspector Body */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 bg-[var(--background)] dot-grid">
        {/* Status & Spatial Attributes */}
        <div className="nothing-card p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-black text-[var(--foreground)] uppercase tracking-wider">
              Spatial &amp; Process Identity
            </span>
            <Badge
              variant={
                selectedNode.hasLiveSensor
                  ? 'critical'
                  : selectedNode.fileReach
                  ? 'high'
                  : selectedNode.isRunning
                  ? 'optimal'
                  : 'neutral'
              }
              size="sm"
              pulse={selectedNode.hasLiveSensor}
            >
              {selectedNode.hasLiveSensor
                ? 'SENSOR LIVE'
                : selectedNode.fileReach
                ? 'FILE REACH'
                : selectedNode.isRunning
                ? 'RUNNING'
                : 'HISTORICAL'}
            </Badge>
          </div>

          <div className="space-y-2 text-xs font-mono">
            <div className="flex justify-between gap-2">
              <span className="text-[var(--subtle-text)] shrink-0">Ring / Tier:</span>
              <span className="text-[var(--foreground)] font-bold text-right truncate">
                Ring {selectedNode.ring} · {selectedNode.zone}
              </span>
            </div>

            <div className="flex justify-between gap-2">
              <span className="text-[var(--subtle-text)] shrink-0">Sector:</span>
              <span className="text-[var(--foreground)] font-bold text-right truncate">
                {selectedNode.sectorName}
              </span>
            </div>

            <div className="flex justify-between gap-2">
              <span className="text-[var(--subtle-text)] shrink-0">Integrity:</span>
              <span className="text-[var(--foreground)] font-bold">
                {selectedNode.integrityLevel}
              </span>
            </div>

            <div className="flex justify-between gap-2">
              <span className="text-[var(--subtle-text)] shrink-0">PIDs:</span>
              <span className="text-[var(--foreground)] font-bold text-right break-all">
                {pidCount ? pidList.join(', ') : 'None active'}
              </span>
            </div>

            <div className="pt-1 border-t border-[var(--border-subtle)]">
              <div className="text-[10px] text-[var(--subtle-text)] uppercase mb-1">
                Launch Path
              </div>
              <div className="text-[11px] text-[var(--foreground)] break-all">
                {selectedNode.path || 'No executable path'}
              </div>
            </div>

            {locationKeys.length > 0 && (
              <div className="flex flex-wrap gap-1 pt-1">
                {locationKeys.map((k) => (
                  <span
                    key={k}
                    className="px-2 py-0.5 rounded bg-[var(--surface-subtle)] border border-[var(--border-subtle)] text-[10px] text-[var(--muted-text)]"
                  >
                    {k}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Hardware & Location Permissions + Controls */}
        <div className="nothing-card p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-black text-[var(--foreground)] uppercase tracking-wider flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5 text-[var(--accent-orange)]" />
              Permissions &amp; Controls
            </span>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[var(--surface-subtle)] border border-[var(--border-subtle)] text-[var(--muted-text)]">
              {selectedNode.perAppPermissionsSupported ? 'Store Per-App' : 'Desktop Win32'}
            </span>
          </div>

          <div className="space-y-2">
            {capabilities.map((cap) => {
              const Icon = cap.icon;
              const rawPerm = resolveEffectivePerm(cap.data, cap.fallback);
              const isDenied = rawPerm === 'Deny';
              const nextState = isDenied ? 'Allow' : 'Deny';

              return (
                <div
                  key={cap.key}
                  className="p-2.5 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-subtle)] flex items-center justify-between gap-2 font-mono text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 font-bold text-[var(--foreground)]">
                      <Icon className="w-3.5 h-3.5 text-[var(--accent-orange)] shrink-0" />
                      <span>{cap.label}</span>
                      <Badge
                        variant={cap.active ? 'critical' : isDenied ? 'medium' : 'optimal'}
                        size="sm"
                      >
                        {cap.active ? 'LIVE' : rawPerm}
                      </Badge>
                    </div>
                    {cap.data?.last_start && (
                      <div className="text-[10px] text-[var(--subtle-text)] mt-0.5 truncate">
                        Last: {cap.data.last_start}
                        {cap.data?.device ? ` · ${cap.data.device}` : ''}
                      </div>
                    )}
                  </div>

                  <Button
                    variant={isDenied ? 'secondary' : 'danger'}
                    size="sm"
                    disabled={!controlCaps.control_enabled || activeFeedback.busy}
                    onClick={() => handlePermissionToggle(cap.key, nextState, false)}
                    className="text-[10px] px-2.5 py-1 shrink-0"
                  >
                    {isDenied ? 'Enable' : 'Disable'}
                  </Button>
                </div>
              );
            })}
          </div>

          {activeFeedback.confirmCap && (
            <div className="p-3 rounded-xl border-2 border-amber-500/60 bg-amber-500/10 text-[11px] font-mono space-y-2">
              <p className="text-[var(--foreground)]">{activeFeedback.message}</p>
              <div className="flex items-center gap-2">
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() =>
                    handlePermissionToggle(
                      activeFeedback.confirmCap.cap,
                      activeFeedback.confirmCap.next,
                      true
                    )
                  }
                >
                  Apply Desktop-Wide
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => openPrivacySettings(activeFeedback.confirmCap.cap)}
                >
                  Windows Settings
                </Button>
              </div>
            </div>
          )}

          {activeFeedback.message && !activeFeedback.confirmCap && (
            <div
              className={`p-2.5 rounded-xl border text-[11px] font-mono ${
                activeFeedback.isError
                  ? 'border-red-500/40 bg-red-500/10 text-[var(--status-danger)]'
                  : 'border-emerald-500/40 bg-emerald-500/10 text-[var(--status-optimal)]'
              }`}
            >
              {activeFeedback.message}
            </div>
          )}

          {!controlCaps.control_enabled && (
            <div className="p-2.5 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-subtle)] text-[10.5px] font-mono text-[var(--subtle-text)]">
              Run <code className="text-[var(--foreground)]">python acquired.py 1.5 --serve</code>{' '}
              to enable live End Task and permission toggles.
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="secondary"
              size="sm"
              className="w-full"
              onClick={handlePinWatchlist}
              disabled={!user?.uid || activeFeedback.busy}
              icon={BookmarkPlus}
            >
              Watchlist
            </Button>
            <Link
              href={`/chat?prompt=${encodeURIComponent(
                `Explain whether "${selectedNode.app_name}" (${
                  selectedNode.process_name || 'process'
                }) in Ring ${selectedNode.ring} poses any privacy risk and what I should check.`
              )}`}
              className="w-full"
            >
              <Button variant="secondary" size="sm" className="w-full" icon={Bot}>
                Ask AI
              </Button>
            </Link>
          </div>

          <Button
            variant="danger"
            size="sm"
            className="w-full"
            onClick={handleTerminate}
            disabled={
              !controlCaps.control_enabled ||
              selectedNode.isProtectedCore ||
              !pidCount ||
              activeFeedback.busy
            }
          >
            <Square className="w-3.5 h-3.5" />
            {selectedNode.isProtectedCore
              ? 'Protected OS Core'
              : `End Task (${pidCount} ${pidCount === 1 ? 'PID' : 'PIDs'})`}
          </Button>
        </div>

        {/* File Reach Summary */}
        <div className="nothing-card p-4 space-y-2 text-xs font-mono">
          <div className="font-black text-[var(--foreground)] uppercase tracking-wider flex items-center gap-1.5">
            <FolderOpen className="w-3.5 h-3.5 text-[#a855f7]" /> Personal Folder Reach
          </div>
          {selectedNode.fileReach ? (
            <div className="text-[var(--foreground)]">
              Touched:{' '}
              <strong>{(selectedNode.file_reach.folders_touched || []).join(', ')}</strong>
            </div>
          ) : (
            <div className="text-[var(--subtle-text)]">
              No personal folder modifications observed in active session.
            </div>
          )}
        </div>

        {/* Real Sensor & File Event Stream */}
        <LogStream
          logs={eventLogs}
          title={`Telemetry Events [${selectedNode.app_name}]`}
          emptyMessage="No file reach or sensor history events for this process."
        />
      </div>

      {/* Footer Bar */}
      <div className="h-10 bg-[var(--card-bg)] border-t-2 border-[var(--border-color)] px-5 flex items-center justify-between text-[11px] font-mono font-bold text-[var(--foreground)] shrink-0 select-none">
        <span>
          {selectedNode.ringTitle} ·{' '}
          <span className="text-[var(--accent-orange)]">
            {selectedNode.isRunning
              ? `${pidCount} Active PID${pidCount === 1 ? '' : 's'}`
              : 'Stopped'}
          </span>
        </span>
        <Link
          href={`/details/${selectedNode.slug}`}
          className="inline-flex items-center gap-1 text-[var(--accent-orange)] hover:underline"
        >
          Full Profile <ExternalLink className="w-3 h-3" />
        </Link>
      </div>
    </aside>
  );
}
