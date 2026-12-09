import { NextResponse } from 'next/server';
import { getSanitizedCapabilities } from '../../../../lib/controlBridge';

export async function GET() {
  const caps = await getSanitizedCapabilities();
  return NextResponse.json(caps, {
    headers: {
      'Cache-Control': 'no-store, max-age=0',
    },
  });
}
