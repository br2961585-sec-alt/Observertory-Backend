'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  Layers,
  Cpu,
  Activity,
  Check,
  Eye,
  EyeOff,
  Sun,
  Moon,
  Monitor,
} from 'lucide-react';
import Navbar from '../../components/layout/Navbar';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Dropdown from '../../components/ui/Dropdown';
import { useObservatory } from '../../context/ObservatoryContext';
import { RING_CONFIG } from '../../lib/telemetryContract';

export default function SettingsPage() {
  const {
    meta,
    skeleton,
    telemetryStatus,
    controlCapabilities,
    visibleLayers,
    toggleLayer,
    isPolling,
    togglePolling,
    samplingIntervalMs,
    setSamplingIntervalMs,
    resetPreferences,
    theme,
    themeSource,
    setTheme,
    resetThemeToSystem,
  } = useObservatory();

  const [statusMessage, setStatusMessage] = useState('');

  const samplingOptions = [
    { value: '500', label: '500ms (High Frequency)' },
    { value: '1500', label: '1500ms (Matches Backend Default)' },
    { value: '3000', label: '3000ms (Balanced)' },
    { value: '5000', label: '5000ms (Low Overhead)' },
  ];

  const handleResetDefaults = () => {
    resetPreferences();
    setStatusMessage('Preferences restored to defaults (all rings visible, 1500ms cadence).');
    setTimeout(() => setStatusMessage(''), 3000);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[var(--background)] text-[var(--foreground)]">
      <Navbar />

      <main className="flex-1 max-w-5xl w-full mx-auto p-4 sm:p-6 md:p-8 space-y-6">
        {/* Settings Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b-2 border-[var(--border-color)] pb-4">
          <div>
            <div className="text-xs font-mono font-bold text-[var(--accent-orange)] uppercase tracking-widest">
              Configuration
            </div>
            <h1 className="text-2xl font-black uppercase tracking-wide text-[var(--foreground)] mt-0.5">
              Workspace &amp; Telemetry Settings
            </h1>
          </div>

          <div className="flex items-center gap-2">
            <Link href="/dashboard">
              <Button variant="primary" size="sm">
                Open Dashboard
              </Button>
            </Link>

            <Button variant="secondary" size="sm" onClick={handleResetDefaults}>
              Reset Defaults
            </Button>
          </div>
        </div>

        <p className="text-xs font-mono text-[var(--muted-text)]">
          Theme, ring visibility, and refresh cadence save automatically in browser storage.
        </p>

        {statusMessage && (
          <div className="p-3 rounded-xl border-2 border-[var(--border-color)] bg-[var(--surface-tinted)] text-[var(--foreground)] font-mono text-xs font-bold flex items-center gap-2 shadow-[2px_2px_0px_var(--shadow-color)]">
            <Check className="w-4 h-4 text-[var(--accent-orange)]" /> {statusMessage}
          </div>
        )}

        {/* Appearance / Theme Card */}
        <Card
          title="Appearance & Theme"
          subtitle={`Active: ${theme.toUpperCase()} (${themeSource === 'system' ? 'Following OS preference' : 'Saved preference'})`}
          icon={theme === 'dark' ? Moon : Sun}
        >
          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant={theme === 'light' && themeSource === 'user' ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => setTheme('light')}
              icon={Sun}
            >
              Light Mode
            </Button>
            <Button
              variant={theme === 'dark' && themeSource === 'user' ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => setTheme('dark')}
              icon={Moon}
            >
              Dark Mode
            </Button>
            <Button
              variant={themeSource === 'system' ? 'dark' : 'outline'}
              size="sm"
              onClick={resetThemeToSystem}
              icon={Monitor}
            >
              Match System
            </Button>
          </div>
        </Card>

        {/* Layer Visibility Toggles */}
        <Card title="Directory Ring Visibility" icon={Layers}>
          <p className="text-xs text-[var(--muted-text)] font-mono mb-4">
            Toggle visibility of the four concentric directory tiers across the dashboard and process list.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {RING_CONFIG.map((layer) => {
              const isVisible = visibleLayers.includes(layer.id);
              return (
                <button
                  type="button"
                  key={layer.id}
                  onClick={() => toggleLayer(layer.id)}
                  className={`w-full text-left p-3.5 rounded-xl border-2 border-[var(--border-color)] flex items-center justify-between cursor-pointer transition-all select-none ${
                    isVisible
                      ? 'bg-[var(--card-bg)] shadow-[3px_3px_0px_var(--shadow-color)]'
                      : 'bg-[var(--surface-muted)] opacity-60 shadow-none'
                  }`}
                >
                  <div className="space-y-0.5 min-w-0 pr-2">
                    <div className="font-extrabold text-xs text-[var(--foreground)] uppercase truncate">
                      Ring {layer.id}: {layer.title}
                    </div>
                    <div className="text-[10px] font-mono text-[var(--subtle-text)] truncate">
                      {layer.path}
                    </div>
                  </div>

                  <div className="shrink-0">
                    {isVisible ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold bg-[#111822] text-white px-2.5 py-0.5 rounded-full border border-[var(--border-color)]">
                        <Eye className="w-3 h-3 text-[var(--accent-orange)]" /> ACTIVE
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold bg-[var(--surface-subtle)] text-[var(--muted-text)] px-2.5 py-0.5 rounded-full border border-[var(--border-color)]">
                        <EyeOff className="w-3 h-3" /> HIDDEN
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </Card>

        {/* Telemetry Controls & Backend Connection Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <Card title="Telemetry Polling" icon={Activity}>
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="font-bold text-xs text-[var(--foreground)]">Auto-Refresh Polling</div>
                  <div className="text-[11px] font-mono text-[var(--subtle-text)]">
                    Polls /api/telemetry at selected cadence
                  </div>
                </div>
                <Button
                  variant={isPolling ? 'primary' : 'secondary'}
                  size="sm"
                  onClick={togglePolling}
                >
                  {isPolling ? 'LIVE' : 'PAUSED'}
                </Button>
              </div>

              <Dropdown
                label="Frontend Refresh Cadence"
                options={samplingOptions}
                value={String(samplingIntervalMs)}
                onChange={(e) => setSamplingIntervalMs(Number(e.target.value) || 1500)}
              />
            </div>
          </Card>

          <Card title="Backend Collector & Control Bridge" icon={Cpu}>
            <div className="space-y-2.5 text-xs font-mono">
              <div className="flex justify-between gap-2 border-b border-[var(--border-subtle)] pb-1.5">
                <span className="text-[var(--subtle-text)]">Collector State:</span>
                <span className="font-bold text-[var(--foreground)] uppercase">{telemetryStatus}</span>
              </div>
              <div className="flex justify-between gap-2 border-b border-[var(--border-subtle)] pb-1.5">
                <span className="text-[var(--subtle-text)]">Active Windows User:</span>
                <span className="font-bold text-[var(--foreground)]">{meta?.active_user || 'Unknown'}</span>
              </div>
              <div className="flex justify-between gap-2 border-b border-[var(--border-subtle)] pb-1.5">
                <span className="text-[var(--subtle-text)]">Collector Version:</span>
                <span className="font-bold text-[var(--accent-orange)]">v{meta?.version || '2.0.0'}</span>
              </div>
              <div className="flex justify-between gap-2 border-b border-[var(--border-subtle)] pb-1.5">
                <span className="text-[var(--subtle-text)]">Control Server (--serve):</span>
                <span className="font-bold text-[var(--foreground)]">
                  {controlCapabilities.control_enabled
                    ? `Enabled (127.0.0.1:${controlCapabilities.port})`
                    : 'Offline / Read-only'}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[var(--subtle-text)]">Active User Subdirs:</span>
                <span className="font-bold text-[var(--foreground)] truncate max-w-[200px]">
                  {skeleton?.ring4_active_user?.subdirectories?.join(', ') || 'None'}
                </span>
              </div>
            </div>
          </Card>
        </div>
      </main>
    </div>
  );
}
