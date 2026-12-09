'use client';

import {
  Search,
  Globe,
  Video,
  Code,
  MessageSquare,
  Music,
  PlaySquare,
  Terminal,
  AlertTriangle,
} from 'lucide-react';
import { useObservatory } from '../../context/ObservatoryContext';
import { formatBytes } from '../../lib/utils';
import Input from '../ui/Input';
import EmptyState from '../ui/EmptyState';

const iconMap = {
  Globe,
  Video,
  Code,
  MessageSquare,
  Music,
  PlaySquare,
  Terminal,
};

/**
 * Process List Component
 * Searchable, ring-aware active process cards for the sidebar.
 */
export default function ProcessList() {
  const {
    filteredApps,
    visibleLayers,
    selectedNode,
    selectNode,
    filterQuery,
    setFilterQuery,
  } = useObservatory();

  const visibleApps = filteredApps.filter((app) =>
    visibleLayers.includes(app.layer)
  );

  return (
    <div className="space-y-3">
      {/* Search Input */}
      <div>
        <div className="text-xs font-black text-[var(--foreground)] uppercase tracking-wider mb-1.5 flex items-center justify-between">
          <span>Active Processes</span>
          <span className="font-mono text-[10px] text-[var(--accent-orange)]">
            {visibleApps.length} TRACKED
          </span>
        </div>
        <Input
          placeholder="Filter name, PID, path..."
          value={filterQuery}
          onChange={(e) => setFilterQuery(e.target.value)}
          icon={Search}
          className="text-xs py-2"
        />
      </div>

      {/* App List Container */}
      <div className="space-y-2">
        {visibleApps.length === 0 ? (
          <EmptyState
            title="No Processes"
            description="No active process matches the filter or enabled rings."
            actionLabel={filterQuery ? 'Clear Filter' : undefined}
            onAction={filterQuery ? () => setFilterQuery('') : undefined}
            className="py-6"
          />
        ) : (
          visibleApps.map((app) => {
            const isSelected = selectedNode?.id === app.id;
            const Icon = iconMap[app.icon] || Terminal;
            const isCritical =
              app.riskLevel === 'high' || app.riskLevel === 'critical';
            const isTerminated = app.status === 'terminated';

            return (
              <div
                key={app.id}
                onClick={() => selectNode(app)}
                className={`nothing-card-sm p-3 transition-all cursor-pointer select-none ${
                  isSelected
                    ? 'bg-[var(--surface-tinted)] border-2 border-[var(--accent-orange)] shadow-[3px_3px_0px_var(--accent-orange)]'
                    : 'hover:bg-[var(--surface-subtle)] hover:translate-x-0.5'
                } ${isTerminated ? 'opacity-65' : ''}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-7 h-7 rounded-lg border-2 border-[var(--border-color)] flex items-center justify-center shrink-0 ${
                        isCritical
                          ? 'bg-red-500 text-white'
                          : 'bg-[var(--accent-orange)] text-white'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[var(--foreground)] truncate">
                        {app.name}
                      </div>
                      <div className="text-[10px] font-mono text-[var(--subtle-text)]">
                        PID {app.pid} · Ring {app.layer}
                      </div>
                    </div>
                  </div>

                  <div className="text-right shrink-0 font-mono">
                    <div className="text-xs font-bold text-[var(--accent-orange)]">
                      {isTerminated ? '0%' : `${app.cpu}%`}
                    </div>
                    <div className="text-[10px] text-[var(--subtle-text)]">
                      {formatBytes(app.ram)}
                    </div>
                  </div>
                </div>

                {/* Path Tag */}
                <div className="mt-2 pt-1.5 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2 text-[10px] font-mono text-[var(--subtle-text)]">
                  <span className="truncate">{app.directoryTier || app.path}</span>
                  {isCritical && (
                    <span className="text-[var(--status-danger)] font-bold flex items-center gap-0.5 shrink-0">
                      <AlertTriangle className="w-3 h-3" /> ELEVATED
                    </span>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
