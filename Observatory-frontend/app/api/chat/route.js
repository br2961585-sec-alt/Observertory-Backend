import { NextResponse } from 'next/server';
import { ChatGoogleGenerativeAI } from '@langchain/google-genai';
import { AIMessage, HumanMessage } from '@langchain/core/messages';
import { ChatPromptTemplate, MessagesPlaceholder } from '@langchain/core/prompts';
import { readCollectorSnapshot } from '../../../lib/backendBridge';
import {
  buildConversationMemoryDigest,
  lookupLiveCveContext,
} from '../../../lib/chatIntelligence';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_TOTAL_HISTORY = 36;
const RECENT_VERBATIM_WINDOW = 12;
const MAX_MESSAGE_CHARS = 4000;
const AUTH_TIMEOUT_MS = 5000;

const CHAT_PROMPT_TEMPLATE = ChatPromptTemplate.fromMessages([
  ['system', '{system_context}'],
  new MessagesPlaceholder('history'),
  ['human', '{question}'],
]);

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

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AUTH_TIMEOUT_MS);

  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(
        firebaseApiKey
      )}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        signal: controller.signal,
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
  } catch (err) {
    const timedOut = err?.name === 'AbortError';
    return {
      ok: false,
      status: 503,
      error: timedOut
        ? 'Firebase authentication verification timed out. Please retry.'
        : 'Failed to verify authentication with Firebase.',
    };
  } finally {
    clearTimeout(timer);
  }
}

function extractTrackedAppNames(clientContext, fallbackSnapshot) {
  const names = new Set();

  if (clientContext && typeof clientContext === 'object') {
    if (Array.isArray(clientContext.trackedApps)) {
      clientContext.trackedApps.forEach((app) => {
        if (app?.appName) names.add(String(app.appName));
      });
    }
    if (Array.isArray(clientContext.sampleApps)) {
      clientContext.sampleApps.forEach((entry) => {
        const cleaned = String(entry || '').replace(/\s*\(R\d+\)\s*$/i, '').trim();
        if (cleaned) names.add(cleaned);
      });
    }
    if (Array.isArray(clientContext.watchlist)) {
      clientContext.watchlist.forEach((w) => {
        if (w?.appName) names.add(String(w.appName));
        if (w?.processName) names.add(String(w.processName));
      });
    }
  }

  if (fallbackSnapshot && Array.isArray(fallbackSnapshot.apps)) {
    fallbackSnapshot.apps
      .filter((a) => a?.is_running !== false)
      .slice(0, 60)
      .forEach((a) => {
        const name = a?.app_name || a?.process_name;
        if (name) names.add(String(name));
      });
  }

  return Array.from(names).slice(0, 80);
}

function formatWatchlistEntries(watchlist) {
  if (!Array.isArray(watchlist) || watchlist.length === 0) {
    return 'User Watchlist: Empty.';
  }
  const lines = watchlist.slice(0, 15).map((w) => {
    const parts = [
      w.appName || 'Unnamed',
      `risk=${w.riskLevel || 'medium'}`,
      `status=${w.status || 'monitoring'}`,
    ];
    if (w.ring) parts.push(`R${w.ring}`);
    if (w.processName) parts.push(`proc=${w.processName}`);
    if (w.cveId) parts.push(`CVE=${w.cveId}`);
    if (w.notes) {
      const compactNote = String(w.notes).replace(/\s+/g, ' ').trim().slice(0, 160);
      if (compactNote) parts.push(`note="${compactNote}"`);
    }
    return `  - ${parts.join(' | ')}`;
  });
  return `User Watchlist (${watchlist.length} item${watchlist.length === 1 ? '' : 's'} shown):\n${lines.join('\n')}`;
}

function buildTelemetryBrief(clientContext, fallbackSnapshot) {
  if (clientContext && typeof clientContext === 'object' && clientContext.meta) {
    const meta = clientContext.meta;
    const activeSensors = Array.isArray(clientContext.activeSensors)
      ? clientContext.activeSensors.slice(0, 15)
      : [];
    const fileReachApps = Array.isArray(clientContext.fileReachApps)
      ? clientContext.fileReachApps.slice(0, 15)
      : [];
    const sampleApps = Array.isArray(clientContext.sampleApps)
      ? clientContext.sampleApps.slice(0, 25)
      : [];
    const ringCounts = clientContext.ringCounts || {};
    const trackedApps = Array.isArray(clientContext.trackedApps)
      ? clientContext.trackedApps.slice(0, 20)
      : [];
    const perms = clientContext.nonpackagedPermissions || {};
    const watchlist = Array.isArray(clientContext.watchlist)
      ? clientContext.watchlist.slice(0, 15)
      : [];

    const ringSummary =
      Object.keys(ringCounts).length > 0
        ? `Ring distribution — R1 Core: ${ringCounts[1] ?? 0}, R2 Drive Space: ${
            ringCounts[2] ?? 0
          }, R3 User Profiles: ${ringCounts[3] ?? 0}, R4 User Subdirs: ${ringCounts[4] ?? 0}`
        : '';

    const appDetails = trackedApps.length
      ? `Notable running app details:\n${trackedApps
          .map((a) => {
            const flags = [];
            if (a.micActive) flags.push('MIC_LIVE');
            if (a.camActive) flags.push('CAM_LIVE');
            if (a.locationActive) flags.push('LOC_LIVE');
            if (a.fileReach) flags.push('FILE_REACH');
            if (a.isProtectedCore) flags.push('PROTECTED_CORE');
            return `  - ${a.appName} (R${a.ring ?? '?'}, integrity=${
              a.integrityLevel || 'Unknown'
            }${a.processName ? `, proc=${a.processName}` : ''}${
              flags.length ? `, flags=[${flags.join(',')}]` : ''
            })`;
          })
          .join('\n')}`
      : sampleApps.length
      ? `Sample tracked running apps: ${sampleApps.join(', ')}`
      : '';

    return {
      runningAppsCount: Number(meta.running_apps_count ?? 0),
      watchlistCount: watchlist.length,
      text: [
        `Active Windows user: ${meta.active_user || 'Unknown'}`,
        `Snapshot time: ${meta.scan_time || 'Unknown'} (version ${meta.version || '2.0.0'})`,
        `Tracked apps: ${meta.total_apps_tracked ?? 0} | Running apps: ${meta.running_apps_count ?? 0}`,
        ringSummary,
        `Active hardware (mic/cam) count: ${meta.active_hardware_count ?? 0} | Location active count: ${
          meta.active_location_count ?? 0
        } | Apps with file reach: ${meta.apps_with_file_reach ?? 0}`,
        `Desktop Win32 global permissions — Mic: ${perms.microphone || 'Unknown'}, Webcam: ${
          perms.webcam || 'Unknown'
        }, Location: ${perms.location || 'Unknown'}`,
        activeSensors.length
          ? `Apps currently using mic/cam/location: ${activeSensors.join(', ')}`
          : 'Apps currently using mic/cam/location: None detected in current snapshot.',
        fileReachApps.length
          ? `Apps touching personal folders: ${fileReachApps.join(', ')}`
          : 'Apps touching personal folders: None recorded in current snapshot.',
        appDetails,
        formatWatchlistEntries(watchlist),
      ]
        .filter(Boolean)
        .join('\n'),
    };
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
    const watchlist = Array.isArray(clientContext?.watchlist) ? clientContext.watchlist : [];

    return {
      runningAppsCount: running.length,
      watchlistCount: watchlist.length,
      text: [
        `Active Windows user: ${meta.active_user || 'Unknown'}`,
        `Snapshot time: ${meta.scan_time || 'Unknown'}`,
        `Tracked apps: ${meta.total_apps_tracked ?? fallbackSnapshot.apps.length} | Running apps: ${running.length}`,
        `Desktop Win32 global permissions — Mic: ${perms.microphone || 'Unknown'}, Webcam: ${
          perms.webcam || 'Unknown'
        }, Location: ${perms.location || 'Unknown'}`,
        sensors.length
          ? `Apps currently using mic/cam/location: ${sensors.join(', ')}`
          : 'Apps currently using mic/cam/location: None detected.',
        fileReach.length
          ? `Apps touching personal folders: ${fileReach.join(', ')}`
          : 'Apps touching personal folders: None detected.',
        `Sample running apps: ${running
          .slice(0, 20)
          .map((a) => `${a.app_name || a.process_name} (R${a.spatial?.ring || 2})`)
          .join(', ')}`,
        formatWatchlistEntries(watchlist),
      ].join('\n'),
    };
  }

  const watchlist = Array.isArray(clientContext?.watchlist) ? clientContext.watchlist : [];
  return {
    runningAppsCount: 0,
    watchlistCount: watchlist.length,
    text: [
      'Live collector telemetry is currently offline / unavailable. Answer using Observatory product knowledge and clearly state that telemetry is offline.',
      formatWatchlistEntries(watchlist),
    ].join('\n'),
  };
}

function buildCveBrief(cveContext) {
  if (!cveContext || cveContext.status === 'skipped') {
    return 'No live NVD CVE query was triggered for this turn.';
  }
  if (cveContext.status === 'rate_limited') {
    return `Live NIST NVD lookup for "${cveContext.query}" hit a temporary rate limit. Be transparent that live CVE records could not be retrieved right now and avoid inventing CVSS scores.`;
  }
  if (cveContext.status === 'offline') {
    return `Live NIST NVD lookup for "${cveContext.query}" failed or timed out. Answer using general security principles without inventing specific CVE details.`;
  }
  if (cveContext.status === 'empty' || !cveContext.items?.length) {
    return `Live NIST NVD lookup for "${cveContext.query}" returned 0 matching records. Mention this clearly.`;
  }

  const lines = cveContext.items.map((item) => {
    const cvss = item.score !== null ? `CVSS ${item.score.toFixed(1)}` : 'CVSS N/A';
    const matchInfo = item.matchedApps?.length
      ? ` | Possible match on this host: ${item.matchedApps.join(', ')}`
      : '';
    const wlInfo = item.inWatchlist ? ' | ALREADY IN USER WATCHLIST' : '';
    const desc = String(item.description || '').replace(/\s+/g, ' ').trim().slice(0, 320);
    return `  - ${item.id} [${item.severity}, ${cvss}, status=${item.vulnStatus}${matchInfo}${wlInfo}]: ${desc} (ref: ${item.referenceUrl})`;
  });

  return `Live NIST NVD CVE 2.0 Lookup (query: "${cveContext.query}"):\n${lines.join('\n')}`;
}

function buildSystemPrompt({ telemetryText, cveText, memoryDigest }) {
  return [
    `You are **Observatory AI**, the built-in Windows privacy, endpoint telemetry, and vulnerability remediation assistant inside **Observatory** (Tech Sprint 2.0).`,
    '',
    'About Observatory:',
    '- Observatory maps running Windows processes onto a 4-tier concentric sunburst radar powered by `acquired.py` (zero-dependency Python daemon) and `assembly.js` (spatial geometry engine):',
    '  - **Ring 1 — Windows Core** (`C:\\Windows\\`): Core OS services and kernel pseudo-processes (System integrity — NEVER recommend terminating Protected Core Ring 1 processes).',
    '  - **Ring 2 — Drive Space** (`C:\\Program Files`, `Program Files (x86)`, `ProgramData`): Installed system-wide desktop software.',
    '  - **Ring 3 — User Profiles** (`C:\\Users\\<user>\\`): User-level standalone tools and Public profile binaries.',
    '  - **Ring 4 — User Subdirectories** (`AppData`, `Downloads`, etc.): AppData runtimes, portable apps, PWAs, and downloaded executables (highest triage priority).',
    '- Telemetry sources: WASAPI eCapture (microphone), Windows ConsentStore (webcam, mic, location), `lfsvc` (location service), `ReadDirectoryChangesW` (personal folder reach: Pictures, Documents, Desktop, Downloads).',
    '- App routes: **Dashboard** (`/dashboard`), **Watchlist** (`/watchlist` — per-user Firebase RTDB CRUD), **Advisories** (`/advisories` — live NIST NVD CVE 2.0 API), **Details** (`/details/[id]`), **Status** (`/status`), **Settings** (`/settings`).',
    '',
    'Current Host & User Telemetry Snapshot:',
    telemetryText,
    '',
    'Live Vulnerability Intelligence (NIST NVD CVE 2.0):',
    cveText,
    memoryDigest ? `\nConversation Memory Digest:\n${memoryDigest}` : '',
    '',
    'Response Rules:',
    '1. Ground every answer in the telemetry snapshot, watchlist, conversation memory, and NVD CVE records above. Clearly note when telemetry is offline or an NVD lookup failed/rate-limited.',
    '2. NEVER invent CVE IDs, CVSS scores, PIDs, executable paths, or sensor alerts that are absent from the provided context.',
    '3. When discussing CVEs, vulnerabilities, or suspicious apps, organize remediation into clear, actionable steps:',
    '   - **Impact & Host Exposure**: Which CVE/severity applies and whether any running app or watchlist item matches.',
    '   - **Immediate Containment**: Safe Observatory action (revoke Mic/Cam/Location permission, terminate only non-protected Ring 2–4 processes, or inspect `/details/[id]`).',
    '   - **Patch & Verification**: Concrete update/hardening steps (Windows Update, vendor updater, `winget`, or configuration hardening) and recommend tracking unresolved CVEs in `/watchlist`.',
    '4. Never suggest terminating Ring 1 `PROTECTED_CORE` / System-integrity OS processes.',
    '5. Keep answers concise, crisp, and formatted with short headings, bullet points, and brief fenced code blocks where helpful.',
    '6. If a question is completely unrelated to Observatory, Windows security, privacy, CVEs, or endpoint telemetry, politely steer the user back to Observatory topics.',
  ]
    .filter((line) => line !== undefined)
    .join('\n');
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

  const cleanedHistory = rawMessages
    .slice(-MAX_TOTAL_HISTORY)
    .map((msg) => ({
      role: msg?.role === 'assistant' ? 'assistant' : 'user',
      content: String(msg?.content || '').trim().slice(0, MAX_MESSAGE_CHARS),
    }))
    .filter((msg) => msg.content.length > 0);

  if (cleanedHistory.length === 0 || cleanedHistory[cleanedHistory.length - 1].role !== 'user') {
    return NextResponse.json(
      { error: 'The latest message must be a non-empty user message.' },
      { status: 400 }
    );
  }

  const latestUserMessage = cleanedHistory[cleanedHistory.length - 1].content;
  const priorMessages = cleanedHistory.slice(0, -1);

  const fallbackSnapshot = body?.context?.meta
    ? null
    : await readCollectorSnapshot().catch(() => null);

  const appNames = extractTrackedAppNames(body?.context, fallbackSnapshot);
  const watchlist = Array.isArray(body?.context?.watchlist) ? body.context.watchlist : [];

  // Compress older turns into a deterministic memory digest while keeping the latest window verbatim
  const { digest: memoryDigest, recentMessages, olderCount } = buildConversationMemoryDigest(
    priorMessages,
    RECENT_VERBATIM_WINDOW
  );

  // Fetch live NVD CVE 2.0 intelligence when relevant to the user's question
  const cveContext = await lookupLiveCveContext({
    prompt: latestUserMessage,
    history: priorMessages,
    appNames,
    watchlist,
  });

  const telemetry = buildTelemetryBrief(body?.context, fallbackSnapshot);
  const cveText = buildCveBrief(cveContext);
  const systemContext = buildSystemPrompt({
    telemetryText: telemetry.text,
    cveText,
    memoryDigest,
  });

  const modelName = (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim();

  try {
    const model = new ChatGoogleGenerativeAI({
      apiKey,
      model: modelName,
      temperature: 0.25,
      maxOutputTokens: 1536,
    });

    const chain = CHAT_PROMPT_TEMPLATE.pipe(model);
    const lcHistory = recentMessages.map((m) =>
      m.role === 'assistant' ? new AIMessage(m.content) : new HumanMessage(m.content)
    );

    const response = await chain.invoke({
      system_context: systemContext,
      history: lcHistory,
      question: latestUserMessage,
    });

    const reply = extractTextContent(response?.content);

    if (!reply) {
      return NextResponse.json(
        { error: 'Gemini returned an empty response. Please try rephrasing your question.' },
        { status: 502 }
      );
    }

    const cveReferences = (cveContext.items || []).map((item) => ({
      id: item.id,
      severity: item.severity,
      score: item.score,
      vulnStatus: item.vulnStatus,
      referenceUrl: item.referenceUrl,
      description: String(item.description || '').slice(0, 320),
      matchedApps: item.matchedApps || [],
      inWatchlist: Boolean(item.inWatchlist),
    }));

    return NextResponse.json(
      {
        reply,
        model: modelName,
        timestamp: Date.now(),
        contextMeta: {
          liveCvesCount: cveReferences.length,
          cveStatus: cveContext.status,
          cveQuery: cveContext.query || '',
          matchedLocalApps: cveContext.matchedLocalApps || [],
          watchlistCount: telemetry.watchlistCount,
          runningAppsCount: telemetry.runningAppsCount,
          memoryDigestUsed: olderCount > 0,
          olderMessagesSummarized: olderCount,
        },
        cveReferences,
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
