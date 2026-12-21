'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Activity,
  Server,
  Terminal,
  Settings,
  Radio,
  Sun,
  Moon,
  Bookmark,
  ShieldAlert,
  Bot,
  LogOut,
  LogIn,
} from 'lucide-react';
import { useObservatory } from '../../context/ObservatoryContext';
import { useAuth } from '../../context/AuthContext';
import Button from '../ui/Button';

/**
 * Top Navigation Bar
 * Brand identity, core route navigation, auth controls, live polling toggle, and theme switcher.
 */
export default function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAuth();
  const {
    isSimulating,
    toggleSimulation,
    telemetryStatus,
    meta,
    theme,
    toggleTheme,
  } = useObservatory();

  const navLinks = [
    { href: '/', label: 'Overview', icon: Terminal },
    { href: '/dashboard', label: 'Dashboard', icon: Activity },
    { href: '/watchlist', label: 'Watchlist', icon: Bookmark },
    { href: '/advisories', label: 'Advisories', icon: ShieldAlert },
    { href: '/chat', label: 'AI Chat', icon: Bot },
    { href: '/status', label: 'Status', icon: Server },
    { href: '/settings', label: 'Settings', icon: Settings },
  ];

  const handleLogout = async () => {
    await logout();
    router.replace('/');
  };

  const statusColor =
    !isSimulating
      ? 'bg-[var(--subtle-text)]'
      : telemetryStatus === 'live'
      ? 'bg-emerald-500 animate-pulse'
      : telemetryStatus === 'offline'
      ? 'bg-red-500'
      : 'bg-amber-500';

  const statusText = !isSimulating
    ? 'Paused'
    : telemetryStatus === 'live'
    ? 'Live'
    : telemetryStatus === 'stale'
    ? 'Stale'
    : telemetryStatus === 'snapshot'
    ? 'Snapshot'
    : telemetryStatus === 'offline'
    ? 'Offline'
    : 'Connecting';

  const userLabel = user?.isGuest
    ? 'Guest'
    : user?.displayName || user?.email?.split('@')[0] || 'Operator';

  return (
    <header className="h-14 bg-[var(--card-bg)] border-b-2 border-[var(--border-color)] px-2.5 sm:px-4 md:px-5 flex items-center justify-between gap-2 select-none shrink-0 z-30 shadow-[0_2px_0_var(--shadow-color)]">
      {/* Left: Brand & Telemetry Indicator */}
      <div className="flex items-center gap-2 min-w-0 shrink-0">
        <Link href="/" className="flex items-center gap-2 group shrink-0">
          <div className="w-7 h-7 rounded-lg border-2 border-[var(--border-color)] bg-[var(--accent-orange)] flex items-center justify-center text-white font-black shadow-[2px_2px_0_var(--shadow-color)] group-hover:scale-105 transition-transform">
            <Radio className="w-4 h-4" />
          </div>
          <span className="hidden xl:inline font-extrabold text-[var(--foreground)] tracking-wider text-xs uppercase font-mono">
            OBSERVATORY
          </span>
        </Link>

        <div
          className="hidden 2xl:flex items-center gap-1.5 text-xs font-semibold pl-1"
          title={meta?.scan_time ? `Last scan: ${meta.scan_time}` : 'Telemetry status'}
        >
          <span className={`w-2 h-2 rounded-full ${statusColor}`} />
          <span className="font-mono text-[11px] text-[var(--muted-text)]">{statusText}</span>
        </div>
      </div>

      {/* Center: Route Navigation */}
      <nav
        className="flex items-center gap-0.5 sm:gap-1 overflow-x-auto no-scrollbar"
        aria-label="Main Navigation"
      >
        {navLinks.map((link) => {
          const isActive =
            link.href === '/' ? pathname === '/' : pathname?.startsWith(link.href);
          const Icon = link.icon;
          return (
            <Link
              key={link.href}
              href={link.href}
              title={link.label}
              className={`flex items-center gap-1.5 px-2 lg:px-2.5 py-1.5 rounded-full text-[11px] font-bold transition-all shrink-0 ${
                isActive
                  ? 'bg-[#111822] text-white border-2 border-[var(--border-color)] shadow-[2px_2px_0_var(--accent-orange)]'
                  : 'text-[var(--foreground)] hover:bg-[var(--surface-subtle)] border-2 border-transparent'
              }`}
            >
              <Icon className="w-3.5 h-3.5 text-[var(--accent-orange)] shrink-0" />
              <span className="hidden lg:inline">{link.label}</span>
            </Link>
          );
        })}
      </nav>

      {/* Right: Theme Toggle, Sampling Control & Auth */}
      <div className="flex items-center gap-1.5 shrink-0">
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
          variant={isSimulating ? 'secondary' : 'primary'}
          size="sm"
          onClick={toggleSimulation}
          className="text-[11px] px-2.5"
          title={isSimulating ? 'Pause live polling' : 'Resume live polling'}
        >
          <Activity
            className={`w-3.5 h-3.5 ${
              isSimulating ? 'text-[var(--accent-orange)]' : 'text-white'
            }`}
          />
          <span className="hidden xl:inline">{isSimulating ? 'Pause' : 'Resume'}</span>
        </Button>

        {user ? (
          <div className="flex items-center gap-1.5 pl-1">
            <span
              title={user.isGuest ? 'Guest Testing Session' : user.email || userLabel}
              className="hidden sm:inline-flex items-center gap-1.5 max-w-[120px] px-2.5 py-1 rounded-full border-2 border-[var(--border-color)] bg-[var(--surface-subtle)] text-[10px] font-mono font-bold truncate"
            >
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  user.isGuest ? 'bg-amber-500' : 'bg-emerald-500'
                }`}
              />
              <span className="truncate">{userLabel}</span>
            </span>
            <Button
              variant="secondary"
              size="icon"
              onClick={handleLogout}
              aria-label="Sign out"
              title="Sign out"
              className="w-8 h-8"
            >
              <LogOut className="w-3.5 h-3.5 text-[var(--status-danger)]" />
            </Button>
          </div>
        ) : (
          <Link href="/login">
            <Button variant="primary" size="sm" className="text-[11px] px-2.5" icon={LogIn}>
              <span className="hidden sm:inline">Sign In</span>
            </Button>
          </Link>
        )}
      </div>
    </header>
  );
}
