import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

const STALE_THRESHOLD_S = 5;
const OFFLINE_THRESHOLD_S = 15;

function resolveCollectorPath() {
  if (process.env.OBSERVATORY_COLLECTOR_PATH) {
    return process.env.OBSERVATORY_COLLECTOR_PATH;
  }

  const candidates = [
    path.join(process.cwd(), 'observatory-backend', 'collector.json'),
    path.join(process.cwd(), 'observatory-backend-backup', 'collector.json'),
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  return candidates[0];
}

export async function GET() {
  const collectorPath = resolveCollectorPath();

  try {
    const raw = fs.readFileSync(collectorPath, 'utf8');
    const data = JSON.parse(raw);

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
      },
      {
        headers: {
          'Cache-Control': 'no-store, max-age=0',
        },
      }
    );
  } catch {
    return NextResponse.json(
      {
        freshness: 'offline',
        error: 'collector_unavailable',
      },
      { status: 503 }
    );
  }
}
