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

  if (!Array.isArray(body?.pids)) {
    return NextResponse.json({ ok: false, message: "Expected 'pids' array." }, { status: 400 });
  }

  const result = await forwardControlPost('/api/terminate', {
    pids: body.pids,
    include_children: body.include_children !== false,
  });

  return NextResponse.json(result.data, { status: result.status });
}
