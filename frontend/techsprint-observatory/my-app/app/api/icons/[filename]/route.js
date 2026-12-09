import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { resolveBackendPaths } from '../../../../lib/backendResolver';

const SAFE_ICON_RE = /^[a-f0-9]{8,32}\.png$/i;

export async function GET(_request, context) {
  const params = await context.params;
  const filename = String(params?.filename || '').trim();

  if (!SAFE_ICON_RE.test(filename)) {
    return NextResponse.json({ error: 'Invalid icon name' }, { status: 400 });
  }

  const { iconsDir } = resolveBackendPaths();
  const resolvedIconsDir = path.resolve(iconsDir);
  const targetFile = path.resolve(resolvedIconsDir, filename);

  if (!targetFile.startsWith(resolvedIconsDir + path.sep)) {
    return NextResponse.json({ error: 'Invalid icon path' }, { status: 400 });
  }

  try {
    const bytes = fs.readFileSync(targetFile);
    return new NextResponse(bytes, {
      status: 200,
      headers: {
        'Content-Type': 'image/png',
        'Cache-Control': 'public, max-age=3600',
      },
    });
  } catch {
    return NextResponse.json({ error: 'Icon not found' }, { status: 404 });
  }
}
