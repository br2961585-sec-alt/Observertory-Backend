'use client';

import Link from 'next/link';
import {
  Activity,
  Layers,
  Cpu,
  FolderTree,
  ArrowRight,
  Sliders,
} from 'lucide-react';
import Navbar from '../components/layout/Navbar';
import Button from '../components/ui/Button';
import Card from '../components/ui/Card';
import Badge from '../components/ui/Badge';
import { useObservatory } from '../context/ObservatoryContext';

export default function LandingPage() {
  const { apps, system } = useObservatory();

  const tiers = [
    {
      ring: 'RING 01',
      name: 'Windows Core',
      path: 'C:\\Windows\\System32',
      desc: 'System runtime services, kernel binaries, and host security daemons.',
      tag: 'CORE',
    },
    {
      ring: 'RING 02',
      name: 'Drive Space',
      path: 'C:\\Program Files',
      desc: 'System-wide installed applications, browsers, and shared runtime suites.',
      tag: 'SYSTEM',
    },
    {
      ring: 'RING 03',
      name: 'User Space',
      path: 'C:\\Users\\<User>\\AppData',
      desc: 'Per-user desktop applications, editors, communication clients, and web runtimes.',
      tag: 'APPDATA',
    },
    {
      ring: 'RING 04',
      name: 'User Storage',
      path: 'C:\\Users\\<User>',
      desc: 'Personal workspace folders, documents, media directories, and downloads.',
      tag: 'LOCAL',
    },
  ];

  const capabilities = [
    {
      title: 'Radial Directory Topology',
      icon: Layers,
      desc: 'Organize active applications by installation tier in an interactive concentric view with proportional sector sizing.',
    },
    {
      title: 'Process & Hardware Inspection',
      icon: Activity,
      desc: 'Inspect running PIDs, binary paths, resource usage, and hardware permission interfaces from a unified panel.',
    },
    {
      title: 'Layer Isolation & Filtering',
      icon: Sliders,
      desc: 'Filter live processes by name or directory tier, toggle concentric rings, and drill into full process diagnostics.',
    },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[var(--background)] text-[var(--foreground)] antialiased">
      <Navbar />

      {/* Hero Section */}
      <section className="relative dot-grid border-b-2 border-[var(--border-color)] py-14 md:py-22 px-4 sm:px-6 lg:px-8 overflow-hidden">
        <div className="max-w-4xl mx-auto text-center space-y-6">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border-2 border-[var(--border-color)] bg-[var(--card-bg)] shadow-[2px_2px_0px_var(--shadow-color)]">
            <span className="w-2.5 h-2.5 rounded-full bg-[var(--accent-orange)] animate-pulse" />
            <span className="text-xs font-mono font-bold tracking-wider text-[var(--foreground)] uppercase">
              Windows System Telemetry
            </span>
          </div>

          <h1 className="text-3xl sm:text-5xl md:text-6xl font-extrabold tracking-tight text-[var(--foreground)] uppercase leading-[1.08]">
            Spatial Telemetry <span className="text-[var(--accent-orange)]">Workspace</span>
            <br />
            For Local Systems
          </h1>

          <p className="max-w-2xl mx-auto text-sm sm:text-base text-[var(--muted-text)] leading-relaxed font-medium">
            <strong className="text-[var(--foreground)]">Observatory</strong> maps active processes
            and filesystem paths into a structured radial view — pairing directory hierarchy with
            live application diagnostics.
          </p>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Link href="/dashboard">
              <Button variant="primary" size="lg" className="text-xs md:text-sm">
                Open Dashboard <ArrowRight className="w-4 h-4 ml-1" />
              </Button>
            </Link>

            <Link href="/status">
              <Button variant="secondary" size="lg" className="text-xs md:text-sm">
                System Status
              </Button>
            </Link>
          </div>

          {/* Live Summary Strip */}
          <div className="pt-6 flex flex-wrap items-center justify-center gap-3 sm:gap-5 text-xs font-mono font-bold text-[var(--muted-text)]">
            <span className="flex items-center gap-1.5">
              <Cpu className="w-4 h-4 text-[var(--accent-orange)]" /> {apps.length} TRACKED APPS
            </span>
            <span className="text-[var(--border-color)]">/</span>
            <span className="flex items-center gap-1.5">
              <FolderTree className="w-4 h-4 text-[var(--accent-orange)]" /> 4 DIRECTORY RINGS
            </span>
            <span className="text-[var(--border-color)]">/</span>
            <span className="flex items-center gap-1.5">
              <Activity className="w-4 h-4 text-[var(--accent-orange)]" /> {system?.os || 'Windows Host'}
            </span>
          </div>
        </div>
      </section>

      {/* Concentric Tiers Section */}
      <section className="py-14 px-4 sm:px-6 lg:px-8 max-w-6xl mx-auto w-full space-y-7">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b-2 border-[var(--border-color)] pb-4">
          <div>
            <div className="text-xs font-mono font-bold text-[var(--accent-orange)] uppercase tracking-widest">
              Filesystem Hierarchy
            </div>
            <h2 className="text-xl sm:text-2xl font-extrabold uppercase text-[var(--foreground)] tracking-wide mt-1">
              4-Tier Directory Structure
            </h2>
          </div>
          <Badge variant="dark" size="md">
            4 CONCENTRIC RINGS
          </Badge>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {tiers.map((tier) => (
            <Card
              key={tier.ring}
              className="flex flex-col justify-between hover:-translate-y-0.5 transition-transform"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-mono font-black bg-[#111822] text-white px-2 py-0.5 rounded border border-[var(--border-color)]">
                    {tier.ring}
                  </span>
                  <span className="text-[10px] font-mono font-bold text-[var(--accent-orange)]">
                    {tier.tag}
                  </span>
                </div>

                <h3 className="font-extrabold text-sm text-[var(--foreground)] uppercase tracking-wide">
                  {tier.name}
                </h3>

                <p className="text-xs text-[var(--muted-text)] leading-relaxed">
                  {tier.desc}
                </p>
              </div>

              <div className="mt-4 pt-3 border-t-2 border-[var(--border-subtle)] text-[11px] font-mono font-bold text-[var(--subtle-text)] truncate">
                {tier.path}
              </div>
            </Card>
          ))}
        </div>
      </section>

      {/* Capabilities Grid */}
      <section className="bg-[var(--card-bg)] border-y-2 border-[var(--border-color)] py-14 px-4 sm:px-6 lg:px-8">
        <div className="max-w-6xl mx-auto space-y-8">
          <div className="text-center space-y-2 max-w-xl mx-auto">
            <span className="text-xs font-mono font-bold text-[var(--accent-orange)] uppercase tracking-widest">
              Core Capabilities
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold uppercase text-[var(--foreground)] tracking-tight">
              Focused System Visibility
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {capabilities.map((cap) => (
              <Card key={cap.title} title={cap.title} icon={cap.icon}>
                <p className="text-xs text-[var(--muted-text)] leading-relaxed">
                  {cap.desc}
                </p>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="mt-auto border-t-2 border-[var(--border-color)] bg-[var(--card-bg)] py-6 px-4 sm:px-6 lg:px-8">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs font-mono font-bold text-[var(--muted-text)]">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-[var(--accent-orange)]" />
            <span className="text-[var(--foreground)]">OBSERVATORY</span>
            <span>· Local System Telemetry</span>
          </div>

          <div className="flex items-center gap-5">
            <Link href="/dashboard" className="text-[var(--foreground)] hover:text-[var(--accent-orange)] underline">
              Dashboard
            </Link>
            <Link href="/status" className="text-[var(--foreground)] hover:text-[var(--accent-orange)] underline">
              Status
            </Link>
            <Link href="/settings" className="text-[var(--foreground)] hover:text-[var(--accent-orange)] underline">
              Settings
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
