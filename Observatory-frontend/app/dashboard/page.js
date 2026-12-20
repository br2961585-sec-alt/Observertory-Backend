'use client';

import ProtectedRoute from '../../components/auth/ProtectedRoute';
import AppShell from '../../components/layout/AppShell';
import Sidebar from '../../components/layout/Sidebar';
import SystemPulse from '../../components/observatory/SystemPulse';
import ProcessList from '../../components/observatory/ProcessList';
import SolarCanvas from '../../components/observatory/SolarCanvas';
import InspectorPanel from '../../components/observatory/InspectorPanel';

/**
 * Main Observatory Dashboard Page (/dashboard)
 * Coordinates the left telemetry sidebar, the radial sunburst visualizer, and the inspector drawer.
 */
export default function DashboardPage() {
  return (
    <ProtectedRoute>
      <AppShell
        sidebar={
          <Sidebar>
            <SystemPulse />
            <ProcessList />
          </Sidebar>
        }
        inspector={<InspectorPanel />}
      >
        <SolarCanvas />
      </AppShell>
    </ProtectedRoute>
  );
}
