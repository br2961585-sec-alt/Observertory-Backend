import { NextResponse } from 'next/server';
import { probeControlServer, getHostEnvironment } from '../../../lib/backendBridge';

export async function GET() {
  const server = await probeControlServer();
  if (!server) {
    return NextResponse.json(
      {
        control_enabled: false,
        token: null,
        can_terminate: false,
        can_toggle_permissions: false,
        host: getHostEnvironment(null, 'offline'),
      },
      {
        status: 200,
        headers: { 'Cache-Control': 'no-store, max-age=0' },
      }
    );
  }

  let port = null;
  try {
    port = Number(new URL(server.baseUrl).port) || null;
  } catch {
    port = null;
  }

  return NextResponse.json(
    {
      ...server.caps,
      port,
      host: getHostEnvironment(null, 'live'),
    },
    {
      status: 200,
      headers: { 'Cache-Control': 'no-store, max-age=0' },
    }
  );
}
