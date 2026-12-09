'use client';

import { useState, useEffect } from 'react';
import { Cpu, HardDrive, Zap, Activity } from 'lucide-react';
import { useObservatory } from '../../context/ObservatoryContext';

/**
 * System Pulse Component
 * Live system metrics: CPU load, memory allocation, and throughput velocity.
 */
export default function SystemPulse() {
  const { system, isSimulating } = useObservatory();

  const [liveCpu, setLiveCpu] = useState(system?.cpuUsage || 28);
  const [liveQueue, setLiveQueue] = useState(system?.queueVelocity || 184);

  useEffect(() => {
    if (!isSimulating) return;

    const interval = setInterval(() => {
      setLiveCpu((prev) => {
        const delta = (Math.random() - 0.48) * 3;
        const next = Math.max(14, Math.min(88, prev + delta));
        return +next.toFixed(1);
      });

      setLiveQueue((prev) => {
        const delta = Math.floor((Math.random() - 0.48) * 8);
        return Math.max(120, Math.min(290, prev + delta));
      });
    }, 1800);

    return () => clearInterval(interval);
  }, [isSimulating]);

  const usedRam = system?.usedRam || 8.4;
  const totalRam = system?.totalRam || 16.0;
  const ramPercent = Math.round((usedRam / totalRam) * 100);

  return (
    <div className="space-y-2 select-none">
      <div className="text-xs font-black text-[var(--foreground)] uppercase tracking-wider flex items-center justify-between">
        <span className="flex items-center gap-1.5">
          <Activity className="w-3.5 h-3.5 text-[var(--accent-orange)]" />
          <span>System Pulse</span>
        </span>
        <span
          className={`font-mono text-[10px] font-bold ${
            isSimulating ? 'text-[var(--accent-orange)]' : 'text-[var(--subtle-text)]'
          }`}
        >
          {isSimulating ? 'LIVE' : 'PAUSED'}
        </span>
      </div>

      <div className="nothing-card p-4 space-y-3.5">
        {/* CPU Load Gauge */}
        <div>
          <div className="flex justify-between text-xs mb-1.5 font-mono font-bold">
            <span className="text-[var(--foreground)] flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5 text-[var(--accent-orange)]" /> CPU Load
            </span>
            <span className="text-[var(--accent-orange)]">{liveCpu}%</span>
          </div>
          <div className="w-full bg-[var(--surface-subtle)] h-2.5 rounded-full border-2 border-[var(--border-color)] overflow-hidden p-0.5">
            <div
              className="bg-[var(--accent-orange)] h-full rounded-full transition-all duration-700 ease-out"
              style={{ width: `${liveCpu}%` }}
            />
          </div>
        </div>

        {/* RAM Footprint */}
        <div>
          <div className="flex justify-between text-xs mb-1.5 font-mono font-bold">
            <span className="text-[var(--foreground)] flex items-center gap-1.5">
              <HardDrive className="w-3.5 h-3.5 text-[var(--muted-text)]" /> Memory
            </span>
            <span className="text-[var(--foreground)]">
              {usedRam} / {totalRam} GB
            </span>
          </div>
          <div className="w-full bg-[var(--surface-subtle)] h-2.5 rounded-full border-2 border-[var(--border-color)] overflow-hidden p-0.5">
            <div
              className="bg-[var(--foreground)] h-full rounded-full transition-all duration-700 ease-out"
              style={{ width: `${ramPercent}%` }}
            />
          </div>
        </div>

        {/* Throughput Velocity */}
        <div className="pt-2.5 flex justify-between items-center text-xs border-t-2 border-[var(--border-subtle)] font-mono font-bold">
          <span className="flex items-center gap-1 text-[var(--subtle-text)]">
            <Zap className="w-3.5 h-3.5 text-[var(--accent-orange)]" /> Throughput
          </span>
          <span className="bg-[var(--accent-orange)] text-white px-2.5 py-0.5 rounded-full text-[10px] tracking-wider">
            {liveQueue} ops/s
          </span>
        </div>
      </div>
    </div>
  );
}
