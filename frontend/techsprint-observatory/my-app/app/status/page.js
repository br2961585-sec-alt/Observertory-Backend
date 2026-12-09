'use client';

import Link from 'next/link';
import {
  Server,
  Cpu,
  HardDrive,
  ShieldCheck,
  Activity,
  Layers,
} from 'lucide-react';
import Navbar from '../../components/layout/Navbar';
import Card from '../../components/ui/Card';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import Table from '../../components/ui/Table';
import { useObservatory } from '../../context/ObservatoryContext';

/**
 * Host & Runtime Status Page (/status)
 * Displays host workstation telemetry summary, active directories, and protection state.
 */
export default function StatusPage() {
  const { system, apps, permissions, connections, protection, isSimulating } =
    useObservatory();

  const activeAppsCount = apps.filter((a) => a.status !== 'terminated').length;
  const elevatedAppsCount = apps.filter(
    (a) => a.riskLevel === 'high' || a.riskLevel === 'critical'
  ).length;

  const permissionColumns = [
    { key: 'name', label: 'Interface / Resource' },
    { key: 'type', label: 'Category', align: 'center' },
    {
      key: 'grantedTo',
      label: 'Apps Using',
      align: 'center',
      render: (val) => (
        <span className="font-mono font-bold text-[var(--foreground)]">
          {Array.isArray(val) ? val.length : 0}
        </span>
      ),
    },
    {
      key: 'status',
      label: 'State',
      align: 'center',
      render: (val) => (
        <Badge variant={val === 'active' ? 'optimal' : 'neutral'} size="sm">
          {(val || 'IDLE').toUpperCase()}
        </Badge>
      ),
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
              Host Diagnostics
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

        {/* Host Workstation Summary Card */}
        <Card variant="elevated">
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-5">
            <div className="flex items-center gap-4 min-w-0">
              <div className="w-14 h-14 rounded-2xl border-2 border-[var(--border-color)] bg-[#111822] text-white flex items-center justify-center shrink-0 shadow-[3px_3px_0px_var(--accent-orange)]">
                <Server className="w-6 h-6 text-[var(--accent-orange)]" />
              </div>
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg sm:text-xl font-extrabold uppercase text-[var(--foreground)]">
                    {system?.hostname || 'LOCAL-HOST'}
                  </h2>
                  <Badge variant={isSimulating ? 'optimal' : 'neutral'} size="sm" pulse={isSimulating}>
                    {isSimulating ? 'SAMPLING LIVE' : 'PAUSED'}
                  </Badge>
                </div>
                <p className="text-xs font-mono text-[var(--muted-text)]">
                  {system?.os} ({system?.architecture}) · Build {system?.kernel}
                </p>
                <div className="text-[11px] font-mono text-[var(--subtle-text)] truncate">
                  {system?.cpuModel}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-6 border-t-2 md:border-t-0 md:border-l-2 border-[var(--border-subtle)] pt-3 md:pt-0 md:pl-6 font-mono text-xs shrink-0">
              <div>
                <div className="text-[10px] text-[var(--subtle-text)] uppercase">Uptime</div>
                <div className="font-extrabold text-[var(--foreground)]">{system?.uptime}</div>
              </div>
              <div>
                <div className="text-[10px] text-[var(--subtle-text)] uppercase">Root</div>
                <div className="font-extrabold text-[var(--accent-orange)]">{system?.rootPath}</div>
              </div>
            </div>
          </div>
        </Card>

        {/* Three Summary Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <Card title="Compute & Memory" icon={Cpu}>
            <div className="space-y-2 text-xs font-mono">
              <div className="flex justify-between">
                <span className="text-[var(--subtle-text)]">CPU Usage:</span>
                <span className="font-bold text-[var(--accent-orange)]">{system?.cpuUsage}%</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--subtle-text)]">RAM Allocated:</span>
                <span className="font-bold text-[var(--foreground)]">
                  {system?.usedRam} / {system?.totalRam} GB
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--subtle-text)]">Throughput:</span>
                <span className="font-bold text-[var(--foreground)]">
                  {system?.queueVelocity} ops/s
                </span>
              </div>
            </div>
          </Card>

          <Card title="Tracked Workloads" icon={Layers}>
            <div className="space-y-2 text-xs font-mono">
              <div className="flex justify-between">
                <span className="text-[var(--subtle-text)]">Active Processes:</span>
                <span className="font-bold text-[var(--status-optimal)]">{activeAppsCount}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--subtle-text)]">Elevated Alerts:</span>
                <span className="font-bold text-[var(--accent-orange)]">{elevatedAppsCount}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--subtle-text)]">Network Endpoints:</span>
                <span className="font-bold text-[var(--foreground)]">{connections.length}</span>
              </div>
            </div>
          </Card>

          <Card title="Host Protection" icon={ShieldCheck}>
            <div className="space-y-2 text-xs font-mono">
              {protection.map((item) => (
                <div key={item.id} className="flex justify-between gap-2">
                  <span className="text-[var(--subtle-text)] truncate">{item.name}:</span>
                  <span className="font-bold text-[var(--status-optimal)] uppercase shrink-0">
                    {item.status}
                  </span>
                </div>
              ))}
            </div>
          </Card>
        </div>

        {/* Hardware & System Interfaces Table */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="font-extrabold text-sm uppercase tracking-wide text-[var(--foreground)] flex items-center gap-2">
              <Activity className="w-4 h-4 text-[var(--accent-orange)]" /> Monitored Hardware &amp; System Interfaces
            </h3>
            <Badge variant="neutral" size="sm">
              {permissions.length} Interfaces
            </Badge>
          </div>

          <Table
            columns={permissionColumns}
            data={permissions}
            emptyMessage="No hardware interfaces tracked."
          />
        </div>
      </main>
    </div>
  );
}
