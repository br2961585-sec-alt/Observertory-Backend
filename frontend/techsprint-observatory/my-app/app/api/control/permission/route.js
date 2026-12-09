import { NextResponse } from 'next/server';
import { forwardControlPost, verifyLoopbackRequest } from '../../../../lib/controlBridge';

export async function POST(request) {
  if (!verifyLoopbackRequest(request)) {
    return NextResponse.json(
      { ok: false, message: 'Cross-origin control requests are rejected.' },
      { status: 403 }
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, message: 'Invalid JSON payload.' }, { status: 400 });
  }

  const result = await forwardControlPost('/api/permission', {
    capability: String(body?.capability || ''),
    state: String(body?.state || ''),
    package_family_name: String(body?.package_family_name || ''),
    confirm_nonpackaged: Boolean(body?.confirm_nonpackaged),
  });

  return NextResponse.json(result.data, { status: result.status });
}
