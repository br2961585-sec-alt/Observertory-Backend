import { NextResponse } from 'next/server';
import { fetchIconAsset } from '../../../../lib/backendBridge';

export async function GET(_request, context) {
  try {
    const params = await context.params;
    const segments = Array.isArray(params?.path) ? params.path : [];
    const result = await fetchIconAsset(segments);

    if (result.status === 200 && result.buffer) {
      return new NextResponse(result.buffer, {
        status: 200,
        headers: {
          'Content-Type': result.contentType || 'image/png',
          'Cache-Control': 'public, max-age=300, stale-while-revalidate=60',
        },
      });
    }

    if (result.status === 400) {
      return NextResponse.json({ ok: false, message: 'Invalid icon path.' }, { status: 400 });
    }

    return NextResponse.json({ ok: false, message: 'Icon not found.' }, { status: 404 });
  } catch {
    return NextResponse.json({ ok: false, message: 'Icon unavailable.' }, { status: 404 });
  }
}
