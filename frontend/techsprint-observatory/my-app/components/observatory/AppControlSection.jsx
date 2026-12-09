'use client';

import { useState } from 'react';
import {
  Mic,
  Video,
  MapPin,
  Lock,
  ShieldAlert,
  Power,
  Settings,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  ExternalLink,
} from 'lucide-react';
import { useObservatory } from '../../context/ObservatoryContext';
import Badge from '../ui/Badge';
import Button from '../ui/Button';

const CAPABILITY_DEFS = [
  {
    key: 'webcam',
    label: 'Camera',
    icon: Video,
    description: 'Windows ConsentStore camera permission',
  },
  {
    key: 'microphone',
    label: 'Microphone',
    icon: Mic,
    description: 'Windows ConsentStore & WASAPI capture',
  },
  {
    key: 'location',
    label: 'Location',
    icon: MapPin,
    description: 'Windows geolocation capability',
  },
];

function classifyCapabilityBadge(effectivePermission, isActive) {
  if (isActive) {
    return { variant: 'critical', label: 'LIVE', pulse: true };
  }
  if (effectivePermission === 'Deny') {
    return { variant: 'high', label: 'Denied', pulse: false };
  }
  if (effectivePermission === 'Allow') {
    return { variant: 'optimal', label: 'Allowed', pulse: false };
  }
  if (effectivePermission === 'Prompt') {
    return { variant: 'medium', label: 'Prompt', pulse: false };
  }
  return { variant: 'neutral', label: 'Unknown', pulse: false };
}

/**
 * Shared Stage 5 Controls & Privacy Permissions Component.
 * Used in both InspectorPanel and /details/[id] with consistent protection,
 * NonPackaged scope confirmation, partial outcome reporting, and live refresh.
 */
export default function AppControlSection({ app, layout = 'stacked' }) {
  const {
    controlCapabilities,
    nonpackagedPermissions,
    terminateProcess,
    setCapabilityPermission,
    openWindowsPrivacySettings,
  } = useObservatory();

  const [busyAction, setBusyAction] = useState(null); // string | null
  const [confirmEndTaskAppId, setConfirmEndTaskAppId] = useState(null);
  const [includeChildren, setIncludeChildren] = useState(true);
  const [nonPackagedConfirm, setNonPackagedConfirm] = useState(null); // { appId, capability, nextState, message }
  const [outcomeBanner, setOutcomeBanner] = useState(null); // { appId, tone, message, details }

  if (!app) return null;

  const pids = Array.isArray(app.pids) ? app.pids : [];
  const ring = app.spatial?.effective_ring || app.spatial?.ring || 2;
  const isProtected = Boolean(app.is_protected || (ring === 1 && app.integrity_level === 'System'));
  const isStoreApp = Boolean(app.per_app_permissions_supported && app.package_family_name);

  const controlsAvailable = Boolean(controlCapabilities?.control_enabled);
  const canTerminate = Boolean(controlsAvailable && controlCapabilities?.can_terminate);
  const canTogglePerms = Boolean(controlsAvailable && controlCapabilities?.can_toggle_permissions);

  const activeEndConfirm = confirmEndTaskAppId === app.id;
  const activeScopeConfirm = nonPackagedConfirm?.appId === app.id ? nonPackagedConfirm : null;
  const activeOutcome = outcomeBanner?.appId === app.id ? outcomeBanner : null;

  const isBusy = Boolean(busyAction);

  const handlePermissionToggle = async (capability, nextState, confirmNonPackaged = false) => {
    if (!canTogglePerms || isBusy) return;
    setBusyAction(`perm:${capability}`);
    setOutcomeBanner(null);

    try {
      const { status, data } = await setCapabilityPermission({
        capability,
        state: nextState,
        packageFamilyName: isStoreApp ? app.package_family_name : '',
        confirmNonPackaged,
      });

      if (status === 409 && data?.requires_scope_confirm) {
        setNonPackagedConfirm({
          appId: app.id,
          capability,
          nextState,
          message:
            data.message ||
            `Windows applies ${capability} consent across all classic desktop (NonPackaged) applications together.`,
        });
        return;
      }

      setNonPackagedConfirm(null);
      setOutcomeBanner({
        appId: app.id,
        tone: data?.ok ? 'success' : 'error',
        message:
          data?.message ||
          (data?.ok ? `Updated ${capability} permission to ${nextState}.` : 'Permission update failed.'),
        details: null,
      });
    } catch {
      setNonPackagedConfirm(null);
      setOutcomeBanner({
        appId: app.id,
        tone: 'error',
        message: 'Network or bridge error while updating permission.',
        details: null,
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleOpenSettings = async (capability) => {
    if (!controlsAvailable || isBusy) return;
    setBusyAction(`settings:${capability}`);
    try {
      const { status, data } = await openWindowsPrivacySettings(capability);
      if (status >= 400 || !data?.ok) {
        setOutcomeBanner({
          appId: app.id,
          tone: 'error',
          message: data?.message || 'Unable to launch Windows Privacy Settings.',
          details: null,
        });
      } else {
        setOutcomeBanner({
          appId: app.id,
          tone: 'success',
          message: data?.message || `Opened Windows Privacy Settings (${capability}).`,
          details: null,
        });
      }
    } catch {
      setOutcomeBanner({
        appId: app.id,
        tone: 'error',
        message: 'Failed to invoke Windows Privacy Settings bridge.',
        details: null,
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmTerminate = async () => {
    if (!canTerminate || isProtected || pids.length === 0 || isBusy) return;
    setBusyAction('terminate');
    setOutcomeBanner(null);

    try {
      const { data } = await terminateProcess(pids, includeChildren);
      const terminated = data?.terminated_pids || [];
      const denied = data?.access_denied_pids || [];
      const protectedPids = data?.protected_pids || [];
      const notRunning = data?.not_running_pids || [];

      const hasPartialFailure =
        Boolean(data?.ok) && (denied.length > 0 || protectedPids.length > 0);
      const tone = hasPartialFailure ? 'partial' : data?.ok ? 'success' : 'error';

      setConfirmEndTaskAppId(null);
      setOutcomeBanner({
        appId: app.id,
        tone,
        message: data?.message || (data?.ok ? 'Process terminated.' : 'Termination failed.'),
        details: {
          terminated,
          denied,
          protectedPids,
          notRunning,
        },
      });
    } catch {
      setConfirmEndTaskAppId(null);
      setOutcomeBanner({
        appId: app.id,
        tone: 'error',
        message: 'Network or bridge error while requesting process termination.',
        details: null,
      });
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Control Offline Banner */}
      {!controlsAvailable && (
        <div className="p-3 rounded-xl border-2 border-[var(--border-color)] bg-[var(--surface-subtle)] text-[11px] font-mono text-[var(--muted-text)] flex items-start gap-2.5">
          <ShieldAlert className="w-4 h-4 text-[var(--accent-orange)] shrink-0 mt-0.5" />
          <div>
            <div className="font-bold text-[var(--foreground)] uppercase">
              Read-Only Telemetry Mode
            </div>
            <p className="mt-0.5 leading-relaxed">
              Control server (`acquired.py --serve`) is offline. Start it via{' '}
              <span className="font-bold text-[var(--foreground)]">start_observatory.bat</span> to
              enable End Task and Windows ConsentStore toggles.
            </p>
          </div>
        </div>
      )}

      {/* Privacy & Sensor Permissions */}
      <div className="nothing-card p-4 space-y-3 text-xs font-mono">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-black text-[var(--foreground)] uppercase tracking-wider">
            Privacy Permissions &amp; Sensors
          </div>
          <Badge variant={isStoreApp ? 'system' : 'neutral'} size="sm">
            {isStoreApp ? 'Store (Per-App)' : 'Desktop Win32 (Global)'}
          </Badge>
        </div>

        <p className="text-[11px] text-[var(--subtle-text)] leading-relaxed">
          {isStoreApp
            ? `Scoped strictly to MSIX/Store package "${app.package_family_name}".`
            : 'Classic Win32 binary: Windows ConsentStore applies camera, microphone, and location toggles across all NonPackaged desktop apps together.'}
        </p>

        <div className={layout === 'grid' ? 'grid grid-cols-1 gap-2.5' : 'space-y-2.5'}>
          {CAPABILITY_DEFS.map(({ key, label, icon: CapIcon }) => {
            const capData = app[key] || {};
            const appPerm =
              capData.permission && capData.permission !== 'Unknown' ? capData.permission : '';
            const fallbackPerm =
              !isStoreApp && nonpackagedPermissions?.[key] && nonpackagedPermissions[key] !== 'Unknown'
                ? nonpackagedPermissions[key]
                : '';
            const effectivePerm = appPerm || fallbackPerm || 'Unknown';
            const badge = classifyCapabilityBadge(effectivePerm, Boolean(capData.active));
            const nextState = effectivePerm === 'Allow' ? 'Deny' : 'Allow';

            const metaLines = [];
            if (capData.active && key === 'microphone' && capData.device) {
              metaLines.push(`Device: ${capData.device}`);
            }
            if (capData.last_start) {
              metaLines.push(`Last active: ${capData.last_start}`);
            }
            if (key === 'location' && capData.source) {
              metaLines.push(capData.source);
            }
            if (!appPerm && fallbackPerm) {
              metaLines.push('Inherited from Desktop (NonPackaged) policy');
            }

            return (
              <div
                key={key}
                className="p-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] flex flex-col gap-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <CapIcon className="w-3.5 h-3.5 text-[var(--foreground)] shrink-0" />
                    <span className="font-bold text-[var(--foreground)]">{label}</span>
                    <Badge variant={badge.variant} size="sm" pulse={badge.pulse}>
                      {badge.label}
                    </Badge>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <Button
                      size="sm"
                      variant={nextState === 'Deny' ? 'outline' : 'primary'}
                      disabled={!canTogglePerms || isBusy}
                      onClick={() => handlePermissionToggle(key, nextState, false)}
                      title={
                        canTogglePerms
                          ? `${nextState === 'Deny' ? 'Deny' : 'Allow'} ${label.toLowerCase()} permission`
                          : 'Requires acquired.py --serve'
                      }
                    >
                      {busyAction === `perm:${key}`
                        ? 'Saving...'
                        : nextState === 'Deny'
                        ? 'Block'
                        : 'Allow'}
                    </Button>

                    <button
                      type="button"
                      disabled={!controlsAvailable || isBusy}
                      onClick={() => handleOpenSettings(key)}
                      title={`Open Windows ${label} Privacy Settings`}
                      aria-label={`Open Windows ${label} Privacy Settings`}
                      className="p-1.5 rounded-full border-2 border-[var(--border-color)] bg-[var(--card-bg)] text-[var(--foreground)] hover:bg-[var(--background)] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition"
                    >
                      <Settings className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {metaLines.length > 0 && (
                  <div className="text-[10px] text-[var(--subtle-text)] break-words">
                    {metaLines.join(' · ')}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* NonPackaged Desktop-Wide Confirmation (HTTP 409) */}
        {activeScopeConfirm && (
          <div className="p-3 rounded-xl border-2 border-amber-500 bg-amber-500/10 space-y-2.5 text-[11px]">
            <div className="flex items-start gap-2 text-[var(--status-warn)] font-bold">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>Desktop-Wide Permission Confirmation Required</span>
            </div>
            <p className="text-[var(--foreground)] leading-relaxed">{activeScopeConfirm.message}</p>
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <Button
                size="sm"
                variant="danger"
                disabled={isBusy}
                onClick={() =>
                  handlePermissionToggle(
                    activeScopeConfirm.capability,
                    activeScopeConfirm.nextState,
                    true
                  )
                }
              >
                {busyAction === `perm:${activeScopeConfirm.capability}`
                  ? 'Applying...'
                  : `Apply Desktop-Wide (${activeScopeConfirm.nextState})`}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={isBusy}
                icon={ExternalLink}
                onClick={() => handleOpenSettings(activeScopeConfirm.capability)}
              >
                Win Settings
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={isBusy}
                onClick={() => setNonPackagedConfirm(null)}
              >
                Cancel
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Process Termination Control */}
      <div className="nothing-card p-4 space-y-3 text-xs font-mono">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-black text-[var(--foreground)] uppercase tracking-wider">
            Process Control
          </span>
          <span className="text-[11px] text-[var(--subtle-text)]">
            {pids.length > 0 ? `${pids.length} active PID${pids.length > 1 ? 's' : ''}` : 'Stopped'}
          </span>
        </div>

        {isProtected ? (
          <div className="p-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] flex items-start gap-2.5">
            <Lock className="w-4 h-4 text-[var(--subtle-text)] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-bold text-[var(--foreground)]">Protected Windows Core Process</div>
              <p className="text-[11px] text-[var(--subtle-text)] leading-relaxed">
                System-integrity binaries, kernel pseudo-processes, and core OS services cannot be
                terminated through Observatory.
              </p>
            </div>
          </div>
        ) : !app.is_running || pids.length === 0 ? (
          <div className="text-[11px] text-[var(--subtle-text)]">
            This entry is currently tracked without active running PIDs.
          </div>
        ) : !activeEndConfirm ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] text-[var(--subtle-text)]">
              PIDs: <span className="text-[var(--foreground)] font-bold">{pids.join(', ')}</span>
            </p>
            <Button
              size="sm"
              variant="danger"
              icon={Power}
              disabled={!canTerminate || isBusy}
              onClick={() => {
                setOutcomeBanner(null);
                setConfirmEndTaskAppId(app.id);
              }}
            >
              End Task ({pids.length} {pids.length === 1 ? 'PID' : 'PIDs'})
            </Button>
          </div>
        ) : (
          <div className="p-3 rounded-xl border-2 border-red-500 bg-red-500/10 space-y-2.5">
            <div className="font-bold text-[var(--status-danger)] flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              Confirm Termination of {app.app_name}
            </div>
            <p className="text-[11px] text-[var(--foreground)] leading-relaxed">
              This will immediately terminate{' '}
              <span className="font-bold">{app.process_name || app.app_name}</span> (PIDs:{' '}
              {pids.join(', ')}). Unsaved work inside the app may be lost.
            </p>

            <label className="flex items-center gap-2 text-[11px] text-[var(--foreground)] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeChildren}
                onChange={(e) => setIncludeChildren(e.target.checked)}
                className="accent-[var(--accent-orange)] w-3.5 h-3.5"
              />
              Include child processes (Task Manager tree)
            </label>

            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <Button
                size="sm"
                variant="danger"
                disabled={!canTerminate || isBusy}
                onClick={handleConfirmTerminate}
              >
                {busyAction === 'terminate' ? 'Terminating...' : 'Confirm End Task'}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={isBusy}
                onClick={() => setConfirmEndTaskAppId(null)}
              >
                Cancel
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Action Outcome / Partial Failure Feedback */}
      {activeOutcome && (
        <div
          role="status"
          className={`p-3 rounded-xl border-2 text-xs font-mono space-y-2 ${
            activeOutcome.tone === 'success'
              ? 'border-emerald-500 bg-emerald-500/10 text-[var(--foreground)]'
              : activeOutcome.tone === 'partial'
              ? 'border-amber-500 bg-amber-500/10 text-[var(--foreground)]'
              : 'border-red-500 bg-red-500/10 text-[var(--foreground)]'
          }`}
        >
          <div className="flex items-start gap-2 font-bold">
            {activeOutcome.tone === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
            ) : activeOutcome.tone === 'partial' ? (
              <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
            ) : (
              <XCircle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
            )}
            <span>{activeOutcome.message}</span>
          </div>

          {activeOutcome.details && (
            <div className="flex flex-wrap gap-1.5 text-[10px]">
              {activeOutcome.details.terminated.length > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/40">
                  Ended: {activeOutcome.details.terminated.join(', ')}
                </span>
              )}
              {activeOutcome.details.denied.length > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-red-500/20 border border-red-500/40">
                  Access Denied (Admin needed): {activeOutcome.details.denied.join(', ')}
                </span>
              )}
              {activeOutcome.details.protectedPids.length > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/40">
                  Protected: {activeOutcome.details.protectedPids.join(', ')}
                </span>
              )}
              {activeOutcome.details.notRunning.length > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-slate-500/20 border border-slate-500/40">
                  Already Exited: {activeOutcome.details.notRunning.join(', ')}
                </span>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
