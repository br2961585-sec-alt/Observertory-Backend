import { NextResponse } from 'next/server';
import fs from 'fs';
import { resolveBackendPaths } from '../../../lib/backendResolver';
import { normalizeCollectorPayload } from '../../../lib/telemetryContract';

const STALE_THRESHOLD_S = 5;
const OFFLINE_THRESHOLD_S = 15;

export async function GET() {
  const { collectorPath } = resolveBackendPaths();

  let rawText;
  try {
    rawText = fs.readFileSync(collectorPath, 'utf8');
  } catch {
    return NextResponse.json(
      {
        freshness: 'offline',
        error: 'collector_unavailable',
        message: 'collector.json could not be read from the backend directory.',
      },
      { status: 503, headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  }

  try {
    const parsed = JSON.parse(rawText);
    const ts = parsed.meta?.timestamp ?? parsed.timestamp ?? 0;
    const ageSeconds = ts ? Math.max(0, Date.now() / 1000 - Number(ts)) : Infinity;

    const freshness =
      ageSeconds <= STALE_THRESHOLD_S
        ? 'live'
        : ageSeconds <= OFFLINE_THRESHOLD_S
        ? 'stale'
        : 'snapshot';

    const normalized = normalizeCollectorPayload(
      { ...parsed, freshness },
      { rewriteIconUrls: true }
    );

    return NextResponse.json(normalized, {
      headers: {
        'Cache-Control': 'no-store, max-age=0',
      },
    });
  } catch {
    return NextResponse.json(
      {
        freshness: 'offline',
        error: 'collector_malformed',
        message: 'collector.json contains invalid or incomplete telemetry data.',
      },
      { status: 503, headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  }
}
