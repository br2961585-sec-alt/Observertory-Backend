import { NextResponse } from 'next/server';
import { readCollectorEnvelope, getHostEnvironment } from '../../../lib/backendBridge';

const STALE_THRESHOLD_S = 5;
const OFFLINE_THRESHOLD_S = 15;

export async function GET() {
  const { data, source } = await readCollectorEnvelope();
  if (!data || !Array.isArray(data.apps)) {
    return NextResponse.json(
      {
        freshness: 'offline',
        error: 'collector_unavailable',
        source,
        host: getHostEnvironment(null, 'offline'),
      },
      {
        status: 503,
        headers: {
          'Cache-Control': 'no-store, max-age=0',
        },
      }
    );
  }

  const ts = data.meta?.timestamp ?? data.timestamp ?? 0;
  const ageSeconds = ts ? Math.abs(Date.now() / 1000 - ts) : Infinity;

  const freshness =
    ageSeconds <= STALE_THRESHOLD_S
      ? 'live'
      : ageSeconds <= OFFLINE_THRESHOLD_S
      ? 'stale'
      : 'snapshot';

  return NextResponse.json(
    {
      ...data,
      freshness,
      source,
      host: getHostEnvironment(data, freshness),
    },
    {
      headers: {
        'Cache-Control': 'no-store, max-age=0',
      },
    }
  );
}
