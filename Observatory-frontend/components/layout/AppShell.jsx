'use client';

import Navbar from './Navbar';

/**
 * Standard Application Shell Layout
 * Coordinates Navbar, Sidebar, central visualization stage, and inspector drawer.
 */
export default function AppShell({
  children,
  sidebar,
  inspector,
  className = '',
}) {
  return (
    <div className="min-h-screen md:h-screen flex flex-col md:overflow-hidden text-sm bg-[var(--background)] text-[var(--foreground)]">
      {/* Top Navigation */}
      <Navbar />

      {/* Main Responsive Workspace */}
      <div className={`flex-1 flex flex-col md:flex-row md:overflow-hidden relative ${className}`}>
        {/* Left Telemetry Sidebar Slot */}
        {sidebar}

        {/* Central Stage / Visualization Canvas Slot */}
        <main className="flex-1 min-h-[460px] md:min-h-0 relative overflow-hidden flex flex-col justify-center items-center">
          {children}
        </main>

        {/* Right Detail Inspector Slot */}
        {inspector}
      </div>
    </div>
  );
}
