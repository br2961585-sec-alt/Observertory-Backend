'use client';

import { useMemo } from 'react';
import { Activity } from 'lucide-react';

/**
 * Telemetry Load Chart Component
 * Pure SVG sparkline visualizer showing recent process activity samples.
 */
export default function TelemetryChart({ currentLoad = 34, history = [] }) {
  const points = useMemo(() => {
    if (history.length > 0) return history;
    const base = Number(currentLoad) || 25;
    const pts = [];
    for (let i = 0; i < 16; i++) {
      const variance = Math.sin(i * 1.4) * 10 + Math.cos(i * 0.7) * 6;
      pts.push(Math.max(5, Math.min(95, base + variance)));
    }
    pts[pts.length - 1] = base;
    return pts;
  }, [currentLoad, history]);

  const width = 360;
  const height = 90;
  const padding = 10;

  const maxVal = 100;
  const minVal = 0;

  const coords = points.map((val, idx) => {
    const x = padding + (idx / (points.length - 1)) * (width - 2 * padding);
    const y =
      height -
      padding -
      ((val - minVal) / (maxVal - minVal)) * (height - 2 * padding);
    return { x, y, val };
  });

  const pathD = coords.reduce(
    (acc, pt, idx) => (idx === 0 ? `M ${pt.x} ${pt.y}` : `${acc} L ${pt.x} ${pt.y}`),
    ''
  );

  const areaD = `${pathD} L ${coords[coords.length - 1].x} ${height - padding} L ${coords[0].x} ${height - padding} Z`;

  return (
    <div className="w-full space-y-2 select-none">
      <div className="flex justify-between items-center text-xs font-bold text-[var(--foreground)]">
        <span className="flex items-center gap-1.5 font-mono text-[11px] uppercase">
          <Activity className="w-3.5 h-3.5 text-[var(--accent-orange)]" /> Activity Trace
        </span>
        <span className="font-mono text-[10px] bg-[var(--surface-subtle)] text-[var(--foreground)] px-2 py-0.5 rounded border border-[var(--border-color)]">
          {currentLoad}% LOAD
        </span>
      </div>

      <div className="h-24 w-full bg-[var(--surface-subtle)] rounded-xl border-2 border-[var(--border-color)] p-2 relative overflow-hidden shadow-[2px_2px_0px_var(--shadow-color)]">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-full overflow-visible">
          <defs>
            <linearGradient id="chart-grad" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="var(--accent-orange)" stopOpacity="0.38" />
              <stop offset="100%" stopColor="var(--accent-orange)" stopOpacity="0.0" />
            </linearGradient>
          </defs>

          <line
            x1={padding}
            y1={height / 2}
            x2={width - padding}
            y2={height / 2}
            stroke="var(--canvas-ring-stroke)"
            strokeWidth="0.8"
            strokeDasharray="3 3"
          />

          <path d={areaD} fill="url(#chart-grad)" />

          <path
            d={pathD}
            fill="none"
            stroke="var(--accent-orange)"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {coords.map((pt, idx) => (
            <circle
              key={idx}
              cx={pt.x}
              cy={pt.y}
              r={idx === coords.length - 1 ? 3.5 : 2}
              fill={
                idx === coords.length - 1
                  ? 'var(--accent-orange)'
                  : 'var(--foreground)'
              }
              stroke="var(--card-bg)"
              strokeWidth="1"
            />
          ))}
        </svg>
      </div>
    </div>
  );
}
