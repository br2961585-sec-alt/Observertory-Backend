'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  X,
  RotateCw,
  Square,
  Play,
  Pause,
  Layers,
  FileCode,
  ExternalLink,
} from 'lucide-react';
import { useObservatory } from '../../context/ObservatoryContext';
import { formatBytes } from '../../lib/utils';
import Button from '../ui/Button';
import Badge from '../ui/Badge';
import TelemetryChart from './TelemetryChart';
import LogStream from './LogStream';

/**
 * Inspector Panel Component
 * Sliding drawer providing process diagnostics, terminal logs, and controls.
 */
export default function InspectorPanel() {
  const {
    apps,
    selectedNode,
    isInspectorOpen,
    setIsInspectorOpen,
    terminateApp,
    restartApp,
    updateAppRisk,
  } = useObservatory();

  const [isPaused, setIsPaused] = useState(false);

  if (!isInspectorOpen || !selectedNode) return null;

  const isTerminated = selectedNode.status === 'terminated';
  const isCritical =
    selectedNode.riskLevel === 'high' || selectedNode.riskLevel === 'critical';
  const hasDetailRoute = apps.some((a) => a.id === selectedNode.id);

  const handleTogglePause = () => {
    setIsPaused((prev) => !prev);
  };

  const handleTerminate = () => {
    if (selectedNode.id) {
      terminateApp(selectedNode.id);
    }
  };

  const handleRestart = () => {
    if (selectedNode.id) {
      restartApp(selectedNode.id);
      setIsPaused(false);
    }
  };

  const handleToggleRisk = () => {
    const nextRisk = selectedNode.riskLevel === 'high' ? 'low' : 'high';
    updateAppRisk(selectedNode.id, nextRisk);
  };

  return (
    <aside className="fixed inset-y-0 right-0 w-full sm:w-[420px] md:static md:w-[390px] lg:w-[440px] xl:w-[480px] bg-[var(--card-bg)] border-l-2 border-[var(--border-color)] flex flex-col justify-between shrink-0 z-40 md:z-30 shadow-[-3px_0px_0px_var(--shadow-color)] overflow-hidden">
      {/* Inspector Header */}
      <div className="h-16 bg-[var(--card-bg)] border-b-2 border-[var(--border-color)] px-4 sm:px-5 flex items-center justify-between gap-2 shrink-0 select-none">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[var(--accent-orange)] text-white border-2 border-[var(--border-color)] shadow-[2px_2px_0_var(--shadow-color)] flex items-center justify-center shrink-0">
            <Layers className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="font-extrabold text-[var(--foreground)] text-xs sm:text-sm truncate uppercase tracking-wide">
              {selectedNode.name || 'Inspected Node'}
            </div>
            <div className="text-[10px] font-mono text-[var(--subtle-text)] truncate">
              PID {selectedNode.pid || 'SYS'} · {isTerminated ? 'TERMINATED' : isPaused ? 'PAUSED' : 'RUNNING'}
            </div>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-1.5 shrink-0">
          {hasDetailRoute && (
            <Link href={`/details/${selectedNode.id}`} title="Open full page view">
              <Button variant="secondary" size="icon" className="w-8 h-8">
                <ExternalLink className="w-3.5 h-3.5 text-[var(--accent-orange)]" />
              </Button>
            </Link>
          )}

          <Button
            variant="secondary"
            size="icon"
            onClick={handleTogglePause}
            disabled={isTerminated}
            title={isPaused ? 'Resume process' : 'Pause process'}
            className="w-8 h-8"
          >
            {isPaused ? (
              <Play className="w-3.5 h-3.5 text-[var(--status-optimal)]" />
            ) : (
              <Pause className="w-3.5 h-3.5" />
            )}
          </Button>

          <Button
            variant="secondary"
            size="icon"
            onClick={handleRestart}
            title="Restart process"
            className="w-8 h-8"
          >
            <RotateCw className="w-3.5 h-3.5 text-[var(--accent-orange)]" />
          </Button>

          <Button
            variant="danger"
            size="icon"
            onClick={handleTerminate}
            disabled={isTerminated}
            title="Terminate process"
            className="w-8 h-8"
          >
            <Square className="w-3.5 h-3.5" />
          </Button>

          <div className="h-5 w-[2px] bg-[var(--border-subtle)] mx-0.5" />

          <button
            type="button"
            onClick={() => setIsInspectorOpen(false)}
            className="p-1.5 rounded-full border-2 border-[var(--border-color)] text-[var(--foreground)] hover:bg-[#111822] hover:text-white transition cursor-pointer"
            aria-label="Close inspector panel"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Inspector Body */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 bg-[var(--background)] dot-grid">
        {/* Telemetry Chart */}
        <div className="nothing-card p-4 space-y-2">
          <TelemetryChart
            currentLoad={isTerminated ? 0 : isPaused ? 1.2 : selectedNode.cpu || 24}
          />
        </div>

        {/* Process Attributes Card */}
        <div className="nothing-card p-4 space-y-3">
          <div className="text-xs font-black text-[var(--foreground)] uppercase tracking-wider flex items-center justify-between">
            <span>Process Attributes</span>
            <button
              type="button"
              onClick={handleToggleRisk}
              className="text-[10px] font-mono text-[var(--accent-orange)] underline font-bold hover:text-[var(--foreground)] cursor-pointer"
            >
              Toggle Classification
            </button>
          </div>

          <div className="space-y-2 text-xs font-mono font-bold">
            <div className="flex justify-between items-center">
              <span className="text-[var(--subtle-text)]">Classification:</span>
              <Badge variant={isCritical ? 'critical' : 'optimal'} size="sm">
                {selectedNode.riskLevel?.toUpperCase() || 'OPTIMAL'}
              </Badge>
            </div>

            <div className="flex justify-between gap-2">
              <span className="text-[var(--subtle-text)] shrink-0">Directory Tier:</span>
              <span className="text-[var(--foreground)] truncate">
                {selectedNode.directoryTier || 'System Root'}
              </span>
            </div>

            <div className="flex justify-between gap-2">
              <span className="text-[var(--subtle-text)] shrink-0">Binary Path:</span>
              <span className="text-[var(--foreground)] truncate">
                {selectedNode.path || 'C:\\Windows\\System32'}
              </span>
            </div>

            <div className="flex justify-between">
              <span className="text-[var(--subtle-text)]">Memory Footprint:</span>
              <span className="text-[var(--accent-orange)]">
                {formatBytes(selectedNode.ram || selectedNode.sizeMB || 320)}
              </span>
            </div>

            <div className="flex justify-between">
              <span className="text-[var(--subtle-text)]">Active Sockets:</span>
              <span className="text-[var(--foreground)]">
                {selectedNode.connections?.length || 1} Outbound
              </span>
            </div>
          </div>
        </div>

        {/* Terminal Log Console */}
        <LogStream
          logs={selectedNode.logs || []}
          title={`Output Stream [PID ${selectedNode.pid || 7000}]`}
        />

        {/* Input Arguments / Payload */}
        {selectedNode.payload && (
          <div className="nothing-card p-4 space-y-2">
            <div className="text-xs font-black text-[var(--foreground)] uppercase tracking-wider flex items-center gap-1.5">
              <FileCode className="w-3.5 h-3.5 text-[var(--accent-orange)]" />
              <span>Runtime Metadata</span>
            </div>
            <div className="bg-[var(--surface-subtle)] p-3 rounded-xl border-2 border-[var(--border-color)] font-mono text-[11px] text-[var(--foreground)] overflow-x-auto">
              <pre>{selectedNode.payload}</pre>
            </div>
          </div>
        )}
      </div>

      {/* Footer Bar */}
      <div className="h-9 bg-[var(--card-bg)] border-t-2 border-[var(--border-color)] px-5 flex items-center justify-between text-[11px] font-mono font-bold text-[var(--foreground)] shrink-0 select-none">
        <span>Peak: {formatBytes(selectedNode.ram ? selectedNode.ram * 1.2 : 512)}</span>
        <span className="text-[var(--accent-orange)]">
          {isTerminated ? 'Halted' : 'Active Session'}
        </span>
      </div>
    </aside>
  );
}
