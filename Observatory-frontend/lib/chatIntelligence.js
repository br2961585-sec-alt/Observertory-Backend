import { fetchCveAdvisories } from './advisoriesApi.js';

const NVD_API_BASE = 'https://services.nvd.nist.gov/rest/json/cves/2.0';
const CVE_ID_REGEX = /\bCVE-\d{4}-\d{4,7}\b/gi;

const VULNERABILITY_INTENT_KEYWORDS = [
  'cve',
  'cves',
  'vulnerability',
  'vulnerabilities',
  'vuln',
  'vulns',
  'exploit',
  'exploits',
  'cvss',
  'advisory',
  'advisories',
  'patch',
  'patches',
  'patching',
  'remediate',
  'remediation',
  'mitigate',
  'mitigation',
  'hardening',
  'harden',
  'fix',
  'fixes',
  'zero-day',
  'zero day',
  'rce',
  'privilege escalation',
  'malware',
  'ransomware',
  'security risk',
  'threat',
  'threats',
  'attack',
  'breach',
  'outdated',
  'update',
  'updates',
  'security flaw',
  'security flaws',
];

const KNOWN_SOFTWARE_KEYWORDS = [
  'windows',
  'chrome',
  'edge',
  'firefox',
  'brave',
  'opera',
  'safari',
  'python',
  'node.js',
  'nodejs',
  'openssl',
  'vs code',
  'vscode',
  'discord',
  'slack',
  'zoom',
  'teams',
  'vlc',
  '7-zip',
  'winrar',
  'git',
  'docker',
  'java',
  'adobe',
  'acrobat',
  'office',
  'outlook',
  'powershell',
  'curl',
  'ssh',
  'openssh',
  'nginx',
  'apache',
  'postgres',
  'mysql',
  'mongodb',
  'redis',
  'electron',
  'spotify',
  'steam',
  'obs',
  'notepad++',
  'wireshark',
];

const GENERIC_APP_TOKENS = new Set([
  'host',
  'service',
  'system',
  'windows',
  'runtime',
  'helper',
  'updater',
  'update',
  'process',
  'app',
  'desktop',
  'client',
  'server',
  'manager',
  'worker',
  'broker',
  'agent',
  'microsoft',
  'google',
  'common',
  'background',
  'shell',
]);

/**
 * Extract unique, normalized uppercase CVE IDs from arbitrary text.
 */
export function extractCveIds(text, limit = 3) {
  const matches = String(text || '').match(CVE_ID_REGEX) || [];
  const seen = new Set();
  const result = [];
  for (const raw of matches) {
    const id = raw.toUpperCase();
    if (!seen.has(id)) {
      seen.add(id);
      result.push(id);
      if (result.length >= limit) break;
    }
  }
  return result;
}

function normalizeToken(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/\.exe$/i, '')
    .replace(/[^a-z0-9.+-]+/g, ' ')
    .trim();
}

function escapeRegExp(value) {
  return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsWholeTerm(text, term) {
  const clean = String(term || '').trim();
  if (!clean) return false;
  const pattern = new RegExp(`(?<![a-z0-9])${escapeRegExp(clean)}(?![a-z0-9])`, 'i');
  return pattern.test(String(text || ''));
}

function findMentionedLocalApps(text, appNames = []) {
  const input = String(text || '');
  const matched = [];
  const seen = new Set();

  for (const rawName of appNames) {
    const clean = String(rawName || '').trim();
    if (!clean) continue;
    const base = normalizeToken(clean);
    const firstWord = base.split(/\s+/)[0] || '';
    const candidate = firstWord.length >= 4 && !GENERIC_APP_TOKENS.has(firstWord) ? firstWord : base;
    if (candidate.length < 4 || GENERIC_APP_TOKENS.has(candidate)) continue;
    if (containsWholeTerm(input, candidate) && !seen.has(clean)) {
      seen.add(clean);
      matched.push(clean);
      if (matched.length >= 4) break;
    }
  }

  return matched;
}

/**
 * Determine whether the user's message warrants a live NIST NVD CVE 2.0 lookup
 * and derive the cleanest query parameters.
 */
export function detectVulnerabilityIntent(prompt, { history = [], appNames = [], watchlist = [] } = {}) {
  const text = String(prompt || '').trim();

  const promptCves = extractCveIds(text, 3);
  const recentAssistantText = history
    .slice(-4)
    .map((m) => String(m?.content || ''))
    .join(' ');
  const contextCves = promptCves.length ? promptCves : extractCveIds(recentAssistantText, 2);

  const hasVulnKeyword = VULNERABILITY_INTENT_KEYWORDS.some((kw) => containsWholeTerm(text, kw));
  const mentionedKnown = KNOWN_SOFTWARE_KEYWORDS.filter((kw) => containsWholeTerm(text, kw));
  const mentionedLocalApps = findMentionedLocalApps(text, appNames);
  const watchlistCves = (Array.isArray(watchlist) ? watchlist : [])
    .map((w) => String(w?.cveId || '').trim().toUpperCase())
    .filter((id) => /^CVE-\d{4}-\d{4,7}$/.test(id));

  // Explicit CVE ID in the latest prompt always triggers a live lookup.
  if (promptCves.length > 0) {
    return {
      shouldFetch: true,
      mode: 'cve_id',
      cveIds: promptCves,
      keyword: '',
      mentionedLocalApps,
      watchlistCves,
    };
  }

  if (!hasVulnKeyword) {
    return {
      shouldFetch: false,
      mode: 'none',
      cveIds: [],
      keyword: '',
      mentionedLocalApps,
      watchlistCves,
    };
  }

  // Follow-up about a CVE already mentioned in the last few messages (e.g. "how do I fix it?").
  if (
    contextCves.length > 0 &&
    /\b(it|this|that|them|fix|remediate|mitigate|patch|severity|risk|exploit|safe)\b/i.test(text) &&
    mentionedKnown.length === 0 &&
    mentionedLocalApps.length === 0
  ) {
    return {
      shouldFetch: true,
      mode: 'cve_id',
      cveIds: contextCves.slice(0, 2),
      keyword: '',
      mentionedLocalApps,
      watchlistCves,
    };
  }

  // Explicit software keyword or running app named in a vulnerability question.
  if (mentionedKnown.length > 0) {
    const rawKw = mentionedKnown[0];
    const keyword =
      rawKw === 'nodejs' ? 'Node.js' : rawKw === 'vscode' ? 'VS Code' : rawKw;
    return {
      shouldFetch: true,
      mode: 'keyword',
      cveIds: [],
      keyword,
      mentionedLocalApps,
      watchlistCves,
    };
  }

  if (mentionedLocalApps.length > 0) {
    const cleaned = mentionedLocalApps[0].replace(/\.exe$/i, '').split(/\s+/)[0];
    return {
      shouldFetch: true,
      mode: 'keyword',
      cveIds: [],
      keyword: cleaned,
      mentionedLocalApps,
      watchlistCves,
    };
  }

  // If the user asks about their watchlist vulnerabilities and has tracked CVE IDs, fetch them.
  if (/\bwatchlist\b/i.test(text) && watchlistCves.length > 0) {
    return {
      shouldFetch: true,
      mode: 'cve_id',
      cveIds: Array.from(new Set(watchlistCves)).slice(0, 2),
      keyword: '',
      mentionedLocalApps,
      watchlistCves,
    };
  }

  // Broad vulnerability question falls back to Windows advisories.
  return {
    shouldFetch: true,
    mode: 'keyword',
    cveIds: [],
    keyword: 'Windows',
    mentionedLocalApps,
    watchlistCves,
  };
}

function extractCvss(metrics) {
  if (!metrics || typeof metrics !== 'object') {
    return { score: null, severity: 'UNKNOWN' };
  }
  const v31 = metrics.cvssMetricV31?.[0]?.cvssData;
  if (v31) {
    return {
      score: typeof v31.baseScore === 'number' ? v31.baseScore : null,
      severity: String(v31.baseSeverity || 'UNKNOWN').toUpperCase(),
    };
  }
  const v30 = metrics.cvssMetricV30?.[0]?.cvssData;
  if (v30) {
    return {
      score: typeof v30.baseScore === 'number' ? v30.baseScore : null,
      severity: String(v30.baseSeverity || 'UNKNOWN').toUpperCase(),
    };
  }
  const v2 = metrics.cvssMetricV2?.[0];
  if (v2?.cvssData) {
    return {
      score: typeof v2.cvssData.baseScore === 'number' ? v2.cvssData.baseScore : null,
      severity: String(v2.baseSeverity || 'UNKNOWN').toUpperCase(),
    };
  }
  return { score: null, severity: 'UNKNOWN' };
}

function normalizeCveRecord(entry) {
  const cve = entry?.cve;
  if (!cve?.id) return null;

  const descriptions = Array.isArray(cve.descriptions) ? cve.descriptions : [];
  const enDesc =
    descriptions.find((d) => d.lang === 'en')?.value ||
    descriptions[0]?.value ||
    'No description provided.';
  const { score, severity } = extractCvss(cve.metrics);
  const refs = Array.isArray(cve.references) ? cve.references : [];

  return {
    id: cve.id,
    description: enDesc,
    published: cve.published || '',
    lastModified: cve.lastModified || '',
    severity,
    score,
    source: cve.sourceIdentifier || 'NVD',
    vulnStatus: cve.vulnStatus || 'Unknown',
    referenceUrl: refs[0]?.url || `https://nvd.nist.gov/vuln/detail/${cve.id}`,
  };
}

async function fetchCveById(cveId, signal) {
  const url = `${NVD_API_BASE}?cveId=${encodeURIComponent(cveId)}`;
  const res = await fetch(url, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal,
    cache: 'no-store',
  });
  if (res.status === 429 || res.status === 403) {
    const err = new Error('NVD rate limit reached');
    err.status = res.status;
    throw err;
  }
  if (!res.ok) {
    const err = new Error(`NVD HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  const json = await res.json();
  const list = Array.isArray(json?.vulnerabilities) ? json.vulnerabilities : [];
  return list.map(normalizeCveRecord).filter(Boolean);
}

function annotateLocalMatches(items, appNames = [], watchlist = []) {
  const watchlistIds = new Set(
    (Array.isArray(watchlist) ? watchlist : [])
      .map((w) => String(w?.cveId || '').trim().toUpperCase())
      .filter(Boolean)
  );

  return items.map((item) => {
    const matchedApps = findMentionedLocalApps(item.description, appNames);
    return {
      ...item,
      matchedApps,
      inWatchlist: watchlistIds.has(String(item.id || '').toUpperCase()),
    };
  });
}

/**
 * Retrieve live NIST NVD CVE 2.0 context for the chatbot with a strict timeout.
 * Never throws; always returns a structured object safe to pass into prompts.
 */
export async function lookupLiveCveContext({
  prompt,
  history = [],
  appNames = [],
  watchlist = [],
  timeoutMs = 4500,
} = {}) {
  const intent = detectVulnerabilityIntent(prompt, { history, appNames, watchlist });
  if (!intent.shouldFetch) {
    return {
      status: 'skipped',
      query: '',
      mode: 'none',
      items: [],
      matchedLocalApps: intent.mentionedLocalApps,
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    let rawItems = [];
    let queryLabel = '';

    if (intent.mode === 'cve_id') {
      queryLabel = intent.cveIds.join(', ');
      const results = await Promise.all(
        intent.cveIds.slice(0, 2).map((id) => fetchCveById(id, controller.signal).catch(() => []))
      );
      const seen = new Set();
      for (const batch of results) {
        for (const item of batch) {
          if (!seen.has(item.id)) {
            seen.add(item.id);
            rawItems.push(item);
          }
        }
      }
    } else {
      queryLabel = intent.keyword;
      const data = await fetchCveAdvisories({
        keyword: intent.keyword,
        resultsPerPage: 5,
        signal: controller.signal,
      });
      rawItems = Array.isArray(data?.items) ? data.items : [];
    }

    const enriched = annotateLocalMatches(rawItems, appNames, watchlist);
    return {
      status: enriched.length > 0 ? 'ok' : 'empty',
      query: queryLabel,
      mode: intent.mode,
      items: enriched.slice(0, 5),
      matchedLocalApps: Array.from(
        new Set([
          ...intent.mentionedLocalApps,
          ...enriched.flatMap((i) => i.matchedApps || []),
        ])
      ).slice(0, 6),
    };
  } catch (err) {
    const msg = String(err?.message || '').toLowerCase();
    const isRateLimit = err?.status === 429 || err?.status === 403 || msg.includes('rate limit');
    return {
      status: isRateLimit ? 'rate_limited' : 'offline',
      query: intent.mode === 'cve_id' ? intent.cveIds.join(', ') : intent.keyword,
      mode: intent.mode,
      items: [],
      matchedLocalApps: intent.mentionedLocalApps,
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Compress older conversation turns into a compact deterministic memory digest
 * so long threads keep earlier CVEs, apps, and user intent without dropping context.
 */
export function buildConversationMemoryDigest(messages = [], keepRecent = 12) {
  if (!Array.isArray(messages) || messages.length <= keepRecent) {
    return {
      digest: '',
      recentMessages: Array.isArray(messages) ? messages : [],
      olderCount: 0,
    };
  }

  const splitIndex = Math.max(0, messages.length - keepRecent);
  const older = messages.slice(0, splitIndex);
  const recentMessages = messages.slice(splitIndex);

  const olderUserTopics = older
    .filter((m) => m?.role === 'user')
    .slice(-5)
    .map((m) => String(m.content || '').replace(/\s+/g, ' ').trim().slice(0, 120))
    .filter(Boolean);

  const allOlderText = older.map((m) => String(m?.content || '')).join(' ');
  const mentionedCves = extractCveIds(allOlderText, 6);
  const mentionedApps = KNOWN_SOFTWARE_KEYWORDS.filter((kw) =>
    containsWholeTerm(allOlderText, kw)
  ).slice(0, 6);

  const lines = [
    `Earlier in this conversation (${older.length} older messages summarized):`,
    olderUserTopics.length
      ? `- Previous user questions: ${olderUserTopics.map((q) => `"${q}"`).join('; ')}`
      : '',
    mentionedCves.length ? `- Previously discussed CVEs: ${mentionedCves.join(', ')}` : '',
    mentionedApps.length ? `- Software previously discussed: ${mentionedApps.join(', ')}` : '',
  ].filter(Boolean);

  return {
    digest: lines.join('\n'),
    recentMessages,
    olderCount: older.length,
  };
}
