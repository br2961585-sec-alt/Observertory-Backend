'use client';

import { useMemo } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowLeft,
  Layers,
  FileCode,
  Lock,
  FolderOpen,
} from 'lucide-react';
import Navbar from '../../../components/layout/Navbar';
import Card from '../../../components/ui/Card';
import Badge from '../../../components/ui/Badge';
import Button from '../../../components/ui/Button';
import EmptyState from '../../../components/ui/EmptyState';
import LoadingState from '../../../components/ui/LoadingState';
import AppControlSection from '../../../components/observatory/AppControlSection';
import LogStream from '../../../components/observatory/LogStream';
import { useObservatory } from '../../../context/ObservatoryContext';

export default function DetailsPage() {
  const params = useParams();
  const rawId = decodeURIComponent(String(params?.id || ''));
  const { apps, telemetryStatus } = useObservatory();

  const targetApp = useMemo(() => {
    return (
      apps.find((a) => a.slug === rawId || a.id === rawId) || null
    );
  }, [apps, rawId]);

  const pids = targetApp?.pids || [];
  const ring = targetApp?.spatial?.effective_ring || targetApp?.spatial?.ring || 2;

  return (
    <div className="min-h-screen flex flex-col bg-[var(--background)] text-[var(--foreground)]">
      <Navbar />

      <main className="flex-1 max-w-6xl w-full mx-auto p-4 sm:p-6 md:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b-2 border-[var(--border-color)] pb-4">
          <div className="flex flex-wrap items-center gap-3">
            <Link href="/dashboard">
              <Button variant="secondary" size="sm" className="gap-1.5">
                <ArrowLeft className="w-3.5 h-3.5" /> Back to Dashboard
              </Button>
            </Link>
            <div className="hidden sm:block h-4 w-[2px] bg-[var(--border-subtle)]" />
            <div className="font-mono text-xs font-bold text-[var(--muted-text)]">
              PROCESS DETAIL /{' '}
              <span className="text-[var(--foreground)]">{targetApp?.app_name || rawId}</span>
            </div>
          </div>
        </div>

        {telemetryStatus === 'loading' && !targetApp ? (
          <LoadingState message="Loading application telemetry..." />
        ) : !targetApp ? (
          <EmptyState
            title="Application Not Found"
            description={`No tracked entry matched "${rawId}" in the current collector snapshot.`}
          />
        ) : (
          <>
            {/* Process Header Banner */}
            <Card variant="elevated">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-center gap-3.5 min-w-0">
                  {targetApp.icon ? (
                    <Image
                      src={targetApp.icon}
                      alt=""
                      width={48}
                      height={48}
                      unoptimized
                      className="w-12 h-12 rounded-2xl border-2 border-[var(--border-color)] object-cover bg-[var(--surface-subtle)] shrink-0"
                    />
                  ) : (
                    <div className="w-12 h-12 rounded-2xl border-2 border-[var(--border-color)] bg-[var(--accent-orange)] text-white flex items-center justify-center shrink-0 shadow-[3px_3px_0px_var(--shadow-color)]">
                      <Layers className="w-6 h-6" />
                    </div>
                  )}

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h1 className="text-xl sm:text-2xl font-black uppercase tracking-wide text-[var(--foreground)] truncate">
                        {targetApp.app_name}
                      </h1>
                      <Badge variant={targetApp.is_running ? 'optimal' : 'neutral'} size="sm">
                        {targetApp.is_running ? 'RUNNING' : 'STOPPED'}
                      </Badge>
                      {targetApp.is_protected && (
                        <Badge variant="dark" size="sm" icon={Lock}>
                          PROTECTED CORE
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs font-mono text-[var(--muted-text)] mt-1">
                      {targetApp.process_name || 'Unknown binary'} ·{' '}
                      {targetApp.primary_pid ? `PID ${targetApp.primary_pid}` : 'No active PID'} ·
                      Ring {ring} ({targetApp.spatial?.zone})
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-4 sm:gap-6 font-mono text-xs border-t-2 md:border-t-0 md:border-l-2 border-[var(--border-subtle)] pt-3 md:pt-0 md:pl-6 shrink-0">
                  <div>
                    <div className="text-[10px] text-[var(--subtle-text)] uppercase">PIDs</div>
                    <div className="text-base font-extrabold text-[var(--accent-orange)]">
                      {pids.length}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[var(--subtle-text)] uppercase">Integrity</div>
                    <div className="text-base font-extrabold text-[var(--foreground)]">
                      {targetApp.integrity_level}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[var(--subtle-text)] uppercase">Scope</div>
                    <div className="text-base font-extrabold text-[var(--foreground)]">
                      {targetApp.per_app_permissions_supported ? 'Store' : 'Win32'}
                    </div>
                  </div>
                </div>
              </div>
            </Card>

            {/* Attributes, File Reach & Controls Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
              <div className="space-y-6">
                <Card title="Binary & Spatial Attributes" icon={FileCode}>
                  <div className="space-y-2.5 text-xs font-mono">
                    <div className="flex justify-between gap-3 border-b border-[var(--border-subtle)] pb-2">
                      <span className="text-[var(--subtle-text)] shrink-0">Executable Path:</span>
                      <span className="text-[var(--foreground)] text-right break-all font-bold">
                        {targetApp.exe_path || targetApp.path || 'Unavailable'}
                      </span>
                    </div>
                    <div className="flex justify-between gap-3 border-b border-[var(--border-subtle)] pb-2">
                      <span className="text-[var(--subtle-text)] shrink-0">Sector Path:</span>
                      <span className="text-[var(--foreground)] font-bold truncate">
                        {targetApp.spatial?.sector_path?.join(' / ') || 'Unavailable'}
                      </span>
                    </div>
                    <div className="flex justify-between gap-3 border-b border-[var(--border-subtle)] pb-2">
                      <span className="text-[var(--subtle-text)] shrink-0">Package Family:</span>
                      <span className="text-[var(--foreground)] font-bold truncate">
                        {targetApp.package_family_name || 'None (Classic Desktop)'}
                      </span>
                    </div>
                    <div className="flex justify-between gap-3 border-b border-[var(--border-subtle)] pb-2">
                      <span className="text-[var(--subtle-text)] shrink-0">Runtime Class:</span>
                      <span className="text-[var(--foreground)] font-bold">
                        {targetApp.spatial?.is_pwa ? 'PWA Runtime' : 'Native Binary'}
                      </span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span className="text-[var(--subtle-text)] shrink-0">All PIDs:</span>
                      <span className="text-[var(--foreground)] font-bold text-right">
                        {pids.length > 0 ? pids.join(', ') : 'None active'}
                      </span>
                    </div>
                  </div>
                </Card>

                <Card title="Personal Folder Reach" icon={FolderOpen}>
                  <div className="space-y-2.5 text-xs font-mono">
                    <div className="flex justify-between items-center border-b border-[var(--border-subtle)] pb-2">
                      <span className="text-[var(--subtle-text)]">File Reach Signal:</span>
                      <Badge
                        variant={targetApp.file_reach?.has_access ? 'high' : 'neutral'}
                        size="sm"
                      >
                        {targetApp.file_reach?.has_access ? 'ACTIVE ACCESS' : 'NONE OBSERVED'}
                      </Badge>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span className="text-[var(--subtle-text)] shrink-0">Folders Touched:</span>
                      <span className="text-[var(--foreground)] font-bold text-right break-words">
                        {targetApp.file_reach?.folders_touched?.length > 0
                          ? targetApp.file_reach.folders_touched.join(', ')
                          : 'None recorded'}
                      </span>
                    </div>
                  </div>
                </Card>
              </div>

              {/* Interactive Controls & Permissions */}
              <AppControlSection app={targetApp} layout="grid" />
            </div>

            {/* Real File Reach Events */}
            <LogStream
              events={targetApp.file_reach?.recent_files || []}
              title={`File Reach Events [${targetApp.app_name}]`}
            />
          </>
        )}
      </main>
    </div>
  );
}
