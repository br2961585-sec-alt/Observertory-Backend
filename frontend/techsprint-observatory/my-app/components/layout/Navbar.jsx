'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Activity, Server, Terminal, Settings, Radio, Sun, Moon } from 'lucide-react';
import { useObservatory } from '../../context/ObservatoryContext';
import Button from '../ui/Button';

/**
 * Top Navigation Bar
 * Displays live collector/control status, route links, theme switcher, and polling control.
 */
export default function Navbar() {
  const pathname = usePathname();
  const {
    telemetryStatus,
    controlCapabilities,
    isPolling,
    togglePolling,
    theme,
    toggleTheme,
  } = useObservatory();

  const navLinks = [
    { href: '/', label: 'Overview', icon: Terminal },
    { href: '/dashboard', label: 'Dashboard', icon: Activity },
    { href: '/status', label: 'Status', icon: Server },
    { href: '/settings', label: 'Settings', icon: Settings },
  ];

  const statusPresentation = (() => {
    if (!isPolling) {
      return { label: 'Paused', dotClass: 'bg-[var(--subtle-text)]' };
    }
    switch (telemetryStatus) {
      case 'live':
        return {
          label: controlCapabilities.control_enabled ? 'Live · Controls' : 'Live · Read-Only',
          dotClass: 'bg-emerald-500 animate-pulse',
        };
      case 'stale':
        return { label: 'Stale', dotClass: 'bg-amber-500' };
      case 'snapshot':
        return { label: 'Snapshot', dotClass: 'bg-amber-400' };
      case 'offline':
        return { label: 'Offline', dotClass: 'bg-red-500' };
      default:
        return { label: 'Connecting', dotClass: 'bg-[var(--accent-orange)] animate-pulse' };
    }
  })();

  return (
    <header className="h-14 bg-[var(--card-bg)] border-b-2 border-[var(--border-color)] px-3 sm:px-4 md:px-6 flex items-center justify-between gap-2 select-none shrink-0 z-30 shadow-[0_2px_0_var(--shadow-color)]">
      {/* Left: Brand & Telemetry Status */}
      <div className="flex items-center gap-2.5 min-w-0">
        <Link href="/" className="flex items-center gap-2 group shrink-0">
          <div className="w-7 h-7 rounded-lg border-2 border-[var(--border-color)] bg-[var(--accent-orange)] flex items-center justify-center text-white font-black shadow-[2px_2px_0_var(--shadow-color)] group-hover:scale-105 transition-transform">
            <Radio className="w-4 h-4" />
          </div>
          <span className="hidden sm:inline font-extrabold text-[var(--foreground)] tracking-wider text-xs md:text-sm uppercase font-mono">
            OBSERVATORY
          </span>
        </Link>

        <div className="hidden md:block h-5 w-[2px] bg-[var(--border-subtle)]" />

        <div
          className="hidden lg:flex items-center gap-1.5 text-xs font-semibold"
          title={`Collector: ${telemetryStatus} | Control server: ${controlCapabilities.control_enabled ? 'active' : 'offline'}`}
        >
          <span className={`w-2 h-2 rounded-full ${statusPresentation.dotClass}`} />
          <span className="font-mono text-[11px] text-[var(--muted-text)]">
            {statusPresentation.label}
          </span>
        </div>
      </div>

      {/* Center: Route Navigation */}
      <nav className="flex items-center gap-1 sm:gap-1.5" aria-label="Main Navigation">
        {navLinks.map((link) => {
          const isActive =
            link.href === '/' ? pathname === '/' : pathname?.startsWith(link.href);
          const Icon = link.icon;
          return (
            <Link
              key={link.href}
              href={link.href}
              title={link.label}
              className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-full text-xs font-bold transition-all ${
                isActive
                  ? 'bg-[#111822] text-white border-2 border-[var(--border-color)] shadow-[2px_2px_0_var(--accent-orange)]'
                  : 'text-[var(--foreground)] hover:bg-[var(--surface-subtle)] border-2 border-transparent'
              }`}
            >
              <Icon className="w-3.5 h-3.5 text-[var(--accent-orange)] shrink-0" />
              <span className="hidden md:inline">{link.label}</span>
            </Link>
          );
        })}
      </nav>

      {/* Right: Theme Toggle & Polling Control */}
      <div className="flex items-center gap-2 shrink-0">
        <Button
          variant="secondary"
          size="icon"
          onClick={toggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
          className="w-8 h-8"
        >
          {theme === 'dark' ? (
            <Sun className="w-3.5 h-3.5 text-[var(--accent-orange)]" />
          ) : (
            <Moon className="w-3.5 h-3.5 text-[var(--foreground)]" />
          )}
        </Button>

        <Button
          variant={isPolling ? 'secondary' : 'primary'}
          size="sm"
          onClick={togglePolling}
          className="text-[11px]"
          title={isPolling ? 'Pause telemetry polling' : 'Resume telemetry polling'}
        >
          <Activity
            className={`w-3.5 h-3.5 ${
              isPolling ? 'text-[var(--accent-orange)]' : 'text-white'
            }`}
          />
          <span className="hidden sm:inline">{isPolling ? 'Pause' : 'Resume'}</span>
        </Button>
      </div>
    </header>
  );
}
