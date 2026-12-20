import { NextResponse } from 'next/server';
import { ChatGoogleGenerativeAI } from '@langchain/google-genai';
import { AIMessage, HumanMessage, SystemMessage } from '@langchain/core/messages';
import { readCollectorSnapshot } from '../../../lib/backendBridge';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_HISTORY_MESSAGES = 20;
const MAX_MESSAGE_CHARS = 4000;

async function verifyFirebaseIdToken(request) {
  const authHeader = request.headers.get('authorization') || '';
  if (!authHeader.startsWith('Bearer ')) {
    return { ok: false, status: 401, error: 'Missing Authorization Bearer token. Please sign in.' };
  }
  const idToken = authHeader.slice(7).trim();
  if (!idToken) {
    return { ok: false, status: 401, error: 'Empty authentication token.' };
  }

  const firebaseApiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  if (!firebaseApiKey) {
    return {
      ok: false,
      status: 503,
      error: 'Firebase API key is not configured on the server.',
    };
  }

  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(
        firebaseApiKey
      )}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        cache: 'no-store',
      }
    );

    if (!res.ok) {
      return { ok: false, status: 401, error: 'Invalid or expired session. Please sign in again.' };
    }

    const data = await res.json();
    const user = data?.users?.[0];
    if (!user?.localId) {
      return { ok: false, status: 401, error: 'Unable to verify user identity.' };
    }

    return { ok: true, uid: user.localId, email: user.email || '' };
  } catch {
    return { ok: false, status: 503, error: 'Failed to verify authentication with Firebase.' };
  }
}

function buildTelemetryBrief(clientContext, fallbackSnapshot) {
  if (clientContext && typeof clientContext === 'object' && clientContext.meta) {
    const meta = clientContext.meta;
    const activeSensors = Array.isArray(clientContext.activeSensors)
      ? clientContext.activeSensors.slice(0, 12)
      : [];
    const fileReachApps = Array.isArray(clientContext.fileReachApps)
      ? clientContext.fileReachApps.slice(0, 12)
      : [];
    const sampleApps = Array.isArray(clientContext.sampleApps)
      ? clientContext.sampleApps.slice(0, 20)
      : [];
    const perms = clientContext.nonpackagedPermissions || {};
    const watchlist = Array.isArray(clientContext.watchlist)
      ? clientContext.watchlist.slice(0, 15)
      : [];

    return [
      `Active Windows user: ${meta.active_user || 'Unknown'}`,
      `Snapshot time: ${meta.scan_time || 'Unknown'} (version ${meta.version || '2.0.0'})`,
      `Tracked apps: ${meta.total_apps_tracked ?? 0} | Running apps: ${meta.running_apps_count ?? 0}`,
      `Active hardware (mic/cam) count: ${meta.active_hardware_count ?? 0} | Location active count: ${meta.active_location_count ?? 0} | Apps with file reach: ${meta.apps_with_file_reach ?? 0}`,
      `Desktop Win32 global permissions — Mic: ${perms.microphone || 'Unknown'}, Webcam: ${perms.webcam || 'Unknown'}, Location: ${perms.location || 'Unknown'}`,
      activeSensors.length
        ? `Apps currently using mic/cam/location: ${activeSensors.join(', ')}`
        : 'Apps currently using mic/cam/location: None detected in current snapshot.',
      fileReachApps.length
        ? `Apps touching personal folders: ${fileReachApps.join(', ')}`
        : 'Apps touching personal folders: None recorded in current snapshot.',
      sampleApps.length ? `Sample tracked running apps: ${sampleApps.join(', ')}` : '',
      watchlist.length
        ? `User Watchlist (${watchlist.length} shown): ${watchlist
            .map((w) => `${w.appName} [risk=${w.riskLevel}, status=${w.status}${w.cveId ? `, ${w.cveId}` : ''}]`)
            .join('; ')}`
        : 'User Watchlist: Empty.',
    ]
      .filter(Boolean)
      .join('\n');
  }

  if (fallbackSnapshot && Array.isArray(fallbackSnapshot.apps)) {
    const meta = fallbackSnapshot.meta || {};
    const perms = fallbackSnapshot.nonpackaged_permissions || {};
    const running = fallbackSnapshot.apps.filter((a) => a?.is_running !== false);
    const sensors = running
      .filter((a) => a?.microphone?.active || a?.webcam?.active || a?.location?.active)
      .slice(0, 12)
      .map((a) => a.app_name || a.process_name);
    const fileReach = running
      .filter((a) => a?.file_reach?.has_access)
      .slice(0, 12)
      .map((a) => a.app_name || a.process_name);

    return [
      `Active Windows user: ${meta.active_user || 'Unknown'}`,
      `Snapshot time: ${meta.scan_time || 'Unknown'}`,
      `Tracked apps: ${meta.total_apps_tracked ?? fallbackSnapshot.apps.length} | Running apps: ${running.length}`,
      `Desktop Win32 global permissions — Mic: ${perms.microphone || 'Unknown'}, Webcam: ${perms.webcam || 'Unknown'}, Location: ${perms.location || 'Unknown'}`,
      sensors.length
        ? `Apps currently using mic/cam/location: ${sensors.join(', ')}`
        : 'Apps currently using mic/cam/location: None detected.',
      fileReach.length
        ? `Apps touching personal folders: ${fileReach.join(', ')}`
        : 'Apps touching personal folders: None detected.',
      `Sample running apps: ${running
        .slice(0, 15)
        .map((a) => `${a.app_name || a.process_name} (R${a.spatial?.ring || 2})`)
        .join(', ')}`,
    ].join('\n');
  }

  return 'Live collector telemetry is currently offline / unavailable. Answer using Observatory product knowledge and clearly mention telemetry is offline.';
}

function buildSystemPrompt(telemetryBrief) {
  return `You are **Observatory AI**, the built-in Windows privacy, endpoint telemetry, and security assistant inside **Observatory** (Tech Sprint 2.0).

About Observatory:
- Observatory maps running Windows processes onto a 4-tier concentric sunburst radar powered by \`acquired.py\` (zero-dependency Python daemon) and \`assembly.js\` (spatial geometry engine):
  - **Ring 1 — Windows Core** (\`C:\\Windows\\\`): Core OS services, kernel pseudo-processes (System integrity, protected from End Task).
  - **Ring 2 — Drive Space** (\`C:\\Program Files\`, \`Program Files (x86)\`, \`ProgramData\`): Installed system-wide desktop software.
  - **Ring 3 — User Profiles** (\`C:\\Users\\<user>\\\`): User-level standalone tools and Public profile binaries.
  - **Ring 4 — User Subdirectories** (\`AppData\`, \`Downloads\`, etc.): AppData runtimes, portable apps, PWAs, and downloaded executables (higher triage priority).
- Telemetry sources: WASAPI eCapture (microphone), Windows ConsentStore (webcam, mic, location), \`lfsvc\` (location service), \`ReadDirectoryChangesW\` (personal folder reach: Pictures, Documents, Desktop, Downloads).
- Interactive features:
  - **Dashboard** (\`/dashboard\`): Botony D3 sunburst radar, process search/filters, Inspector drawer with End Task & permission toggles.
  - **Watchlist** (\`/watchlist\`): Per-user Firebase Realtime Database CRUD for tracking suspicious apps, CVE references, risk levels, and remediation notes.
  - **Advisories** (\`/advisories\`): Live NIST NVD CVE 2.0 public REST API search.
  - **Status** (\`/status\`) & **Settings** (\`/settings\`): Collector diagnostics, polling cadence, ring visibility, light/dark theme.

Current Host & User Telemetry Snapshot:
${telemetryBrief}

Instructions:
1. Give concise, accurate, practical answers tailored specifically to Observatory and Windows privacy/security.
2. Reference the telemetry snapshot above whenever asked about running apps, active mic/cam/location sensors, file reach, or the user's watchlist — and clearly state if a snapshot is offline or archived.
3. Never invent PIDs, CVEs, or sensor alerts that aren't in the provided context.
4. Keep responses crisp with short paragraphs and bullet points so they read cleanly inside the chat panel.
5. If a question is completely unrelated to Observatory, Windows security, privacy, CVEs, or endpoint telemetry, politely steer the user back to Observatory topics.`;
}

function extractTextContent(content) {
  if (typeof content === 'string') return content.trim();
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === 'string') return part;
        if (part && typeof part.text === 'string') return part.text;
        return '';
      })
      .join('')
      .trim();
  }
  return '';
}

export async function POST(request) {
  const apiKey = (process.env.GOOGLE_API_KEY || process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return NextResponse.json(
      {
        error:
          'Google Gemini API key is not configured. Add GOOGLE_API_KEY to Observatory-frontend/.env.local and restart the server.',
        code: 'MISSING_API_KEY',
      },
      { status: 503 }
    );
  }

  const authCheck = await verifyFirebaseIdToken(request);
  if (!authCheck.ok) {
    return NextResponse.json({ error: authCheck.error }, { status: authCheck.status });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const rawMessages = Array.isArray(body?.messages) ? body.messages : [];
  if (rawMessages.length === 0) {
    return NextResponse.json({ error: 'Please provide at least one message.' }, { status: 400 });
  }

  const trimmedHistory = rawMessages
    .slice(-MAX_HISTORY_MESSAGES)
    .map((msg) => ({
      role: msg?.role === 'assistant' ? 'assistant' : 'user',
      content: String(msg?.content || '').trim().slice(0, MAX_MESSAGE_CHARS),
    }))
    .filter((msg) => msg.content.length > 0);

  if (trimmedHistory.length === 0 || trimmedHistory[trimmedHistory.length - 1].role !== 'user') {
    return NextResponse.json(
      { error: 'The latest message must be a non-empty user message.' },
      { status: 400 }
    );
  }

  const fallbackSnapshot = body?.context?.meta ? null : await readCollectorSnapshot().catch(() => null);
  const telemetryBrief = buildTelemetryBrief(body?.context, fallbackSnapshot);
  const systemPrompt = buildSystemPrompt(telemetryBrief);
  const modelName = (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim();

  try {
    const model = new ChatGoogleGenerativeAI({
      apiKey,
      model: modelName,
      temperature: 0.3,
      maxOutputTokens: 1024,
    });

    const lcMessages = [
      new SystemMessage(systemPrompt),
      ...trimmedHistory.map((m) =>
        m.role === 'assistant' ? new AIMessage(m.content) : new HumanMessage(m.content)
      ),
    ];

    const response = await model.invoke(lcMessages);
    const reply = extractTextContent(response?.content);

    if (!reply) {
      return NextResponse.json(
        { error: 'Gemini returned an empty response. Please try rephrasing your question.' },
        { status: 502 }
      );
    }

    return NextResponse.json(
      {
        reply,
        model: modelName,
        timestamp: Date.now(),
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err) {
    const message = String(err?.message || '');
    const lower = message.toLowerCase();

    if (lower.includes('api key') || lower.includes('401') || lower.includes('unauthenticated')) {
      return NextResponse.json(
        {
          error: 'Google Gemini rejected the API key. Double-check GOOGLE_API_KEY in .env.local.',
          code: 'INVALID_API_KEY',
        },
        { status: 401 }
      );
    }
    if (
      err?.status === 403 ||
      lower.includes('free tier is not available') ||
      lower.includes('403') ||
      lower.includes('permission_denied')
    ) {
      return NextResponse.json(
        {
          error:
            'Gemini API returned 403: the free tier is not available for this Google project. Create a key in Google AI Studio with a personal Gmail account or enable billing on the project.',
          code: 'BILLING_OR_ACCESS_REQUIRED',
        },
        { status: 403 }
      );
    }
    if (err?.status === 404 || lower.includes('not found')) {
      return NextResponse.json(
        {
          error: `Gemini model "${modelName}" was not found. Update GEMINI_MODEL in .env.local.`,
          code: 'MODEL_NOT_FOUND',
        },
        { status: 404 }
      );
    }
    if (lower.includes('429') || lower.includes('quota') || lower.includes('resource_exhausted')) {
      return NextResponse.json(
        {
          error: 'Gemini API rate limit or quota reached. Wait a moment and retry.',
          code: 'RATE_LIMIT',
        },
        { status: 429 }
      );
    }

    return NextResponse.json(
      {
        error: 'Failed to generate a response from Gemini. Please try again.',
        code: 'LLM_ERROR',
      },
      { status: 500 }
    );
  }
}
