'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowLeft,
  Layers,
  Radio,
  FileCode,
  Activity,
  RotateCw,
  Square,
} from 'lucide-react';
import Navbar from '../../../components/layout/Navbar';
import Card from '../../../components/ui/Card';
import Badge from '../../../components/ui/Badge';
import Button from '../../../components/ui/Button';
import Table from '../../../components/ui/Table';
import TelemetryChart from '../../../components/observatory/TelemetryChart';
import LogStream from '../../../components/observatory/LogStream';
import { useObservatory } from '../../../context/ObservatoryContext';
import { formatBytes } from '../../../lib/utils';

export default function DetailsPage() {
  const params = useParams();
  const rawId = params?.id;
  const { apps, connections, terminateApp, restartApp } = useObservatory();

  const targetApp = useMemo(() => {
    return apps.find((a) => a.id === rawId) || apps[0];
  }, [apps, rawId]);

  const boundConnections = useMemo(() => {
    return connections.filter((c) => c.sourceApp === targetApp?.id);
  }, [connections, targetApp]);

  const isCritical =
    targetApp?.riskLevel === 'high' || targetApp?.riskLevel === 'critical';
  const isTerminated = targetApp?.status === 'terminated';

  const socketColumns = [
    { key: 'name', label: 'Remote Endpoint' },
    { key: 'ip', label: 'Target IP', align: 'center' },
    { key: 'port', label: 'Port', align: 'center' },
    { key: 'protocol', label: 'Proto', align: 'center' },
    { key: 'dataIn', label: 'Data In', align: 'right' },
    { key: 'dataOut', label: 'Data Out', align: 'right' },
    {
      key: 'status',
      label: 'State',
      align: 'center',
      render: (val) => (
        <Badge variant={val === 'active' ? 'optimal' : 'neutral'} size="sm">
          {val || 'ACTIVE'}
        </Badge>
      ),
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
              PROCESS DETAIL / <span className="text-[var(--foreground)]">{targetApp?.name}</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => restartApp(targetApp?.id)}
            >
              <RotateCw className="w-3.5 h-3.5 text-[var(--accent-orange)]" /> Restart
            </Button>

            <Button
              variant="danger"
              size="sm"
              disabled={isTerminated}
              onClick={() => terminateApp(targetApp?.id)}
            >
              <Square className="w-3.5 h-3.5" /> Terminate
            </Button>
          </div>
        </div>

        {/* Process Header Banner */}
        <Card variant="elevated">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-12 h-12 rounded-2xl border-2 border-[var(--border-color)] bg-[var(--accent-orange)] text-white flex items-center justify-center shrink-0 shadow-[3px_3px_0px_var(--shadow-color)]">
                <Layers className="w-6 h-6" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl sm:text-2xl font-black uppercase tracking-wide text-[var(--foreground)] truncate">
                    {targetApp?.name}
                  </h1>
                  <Badge variant={isCritical ? 'critical' : 'optimal'} size="sm">
                    {targetApp?.riskLevel?.toUpperCase() || 'OPTIMAL'}
                  </Badge>
                  <Badge variant={isTerminated ? 'critical' : 'dark'} size="sm">
                    {isTerminated ? 'TERMINATED' : 'RUNNING'}
                  </Badge>
                </div>
                <p className="text-xs font-mono text-[var(--muted-text)] mt-1">
                  PID <strong className="text-[var(--foreground)]">{targetApp?.pid}</strong> ·{' '}
                  {targetApp?.publisher} · Ring {targetApp?.layer}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-4 sm:gap-6 font-mono text-xs border-t-2 md:border-t-0 md:border-l-2 border-[var(--border-subtle)] pt-3 md:pt-0 md:pl-6 shrink-0">
              <div>
                <div className="text-[10px] text-[var(--subtle-text)] uppercase">CPU Load</div>
                <div className="text-base font-extrabold text-[var(--accent-orange)]">
                  {isTerminated ? '0.0%' : `${targetApp?.cpu}%`}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[var(--subtle-text)] uppercase">Memory</div>
                <div className="text-base font-extrabold text-[var(--foreground)]">
                  {formatBytes(targetApp?.ram)}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[var(--subtle-text)] uppercase">Footprint</div>
                <div className="text-base font-extrabold text-[var(--foreground)]">
                  {formatBytes(targetApp?.sizeMB)}
                </div>
              </div>
            </div>
          </div>
        </Card>

        {/* Binary & Telemetry Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <Card title="Binary & Path Attributes" icon={FileCode}>
            <div className="space-y-2.5 text-xs font-mono">
              <div className="flex justify-between gap-3 border-b border-[var(--border-subtle)] pb-2">
                <span className="text-[var(--subtle-text)] shrink-0">Executable Path:</span>
                <span className="text-[var(--foreground)] truncate font-bold">
                  {targetApp?.path}
                </span>
              </div>
              <div className="flex justify-between gap-3 border-b border-[var(--border-subtle)] pb-2">
                <span className="text-[var(--subtle-text)] shrink-0">Directory Tier:</span>
                <span className="text-[var(--foreground)] font-bold truncate">
                  {targetApp?.directoryTier}
                </span>
              </div>
              <div className="flex justify-between gap-3 border-b border-[var(--border-subtle)] pb-2">
                <span className="text-[var(--subtle-text)] shrink-0">Publisher:</span>
                <span className="text-[var(--foreground)] font-bold truncate">
                  {targetApp?.publisher || 'Unknown'}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-[var(--subtle-text)] shrink-0">Hardware Interfaces:</span>
                <span className="text-[var(--accent-orange)] font-bold">
                  {targetApp?.permissions?.length || 0} Hooked
                </span>
              </div>
            </div>
          </Card>

          <Card title="Activity Telemetry" icon={Activity}>
            <TelemetryChart currentLoad={isTerminated ? 0 : targetApp?.cpu || 20} />
          </Card>
        </div>

        {/* Network Endpoints Table */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="font-extrabold text-sm uppercase tracking-wide text-[var(--foreground)] flex items-center gap-2">
              <Radio className="w-4 h-4 text-[var(--accent-orange)]" /> Bound Endpoints
            </h3>
            <span className="font-mono text-xs text-[var(--subtle-text)]">
              {boundConnections.length} Active
            </span>
          </div>

          <Table
            columns={socketColumns}
            data={boundConnections}
            emptyMessage="No outbound endpoints bound to this PID."
          />
        </div>

        {/* Output Stream */}
        <LogStream
          logs={targetApp?.logs || []}
          title={`Output Stream [${targetApp?.name}]`}
        />
      </main>
    </div>
  );
}
