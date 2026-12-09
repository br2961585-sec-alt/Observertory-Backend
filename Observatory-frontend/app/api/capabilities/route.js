import { NextResponse } from 'next/server';
import { probeControlServer } from '../../../lib/backendBridge';

export async function GET() {
  const server = await probeControlServer();
  if (!server) {
    return NextResponse.json(
      {
        control_enabled: false,
        token: null,
        can_terminate: false,
        can_toggle_permissions: false,
      },
      {
        status: 200,
        headers: { 'Cache-Control': 'no-store, max-age=0' },
      }
    );
  }

  return NextResponse.json(server.caps, {
    status: 200,
    headers: { 'Cache-Control': 'no-store, max-age=0' },
  });
}
