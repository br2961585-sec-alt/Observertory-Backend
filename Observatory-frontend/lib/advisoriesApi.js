const NVD_API_BASE = 'https://services.nvd.nist.gov/rest/json/cves/2.0';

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

function normalizeCveItem(entry) {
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

/**
 * Fetch public vulnerability advisories from the NIST NVD CVE 2.0 REST API.
 */
export async function fetchCveAdvisories({
  keyword = '',
  resultsPerPage = 12,
  signal,
} = {}) {
  const params = new URLSearchParams();
  params.set('resultsPerPage', String(Math.min(Math.max(resultsPerPage, 1), 25)));
  const trimmed = String(keyword || '').trim();
  if (trimmed) {
    params.set('keywordSearch', trimmed);
  }

  const url = `${NVD_API_BASE}?${params.toString()}`;
  const res = await fetch(url, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal,
    cache: 'no-store',
  });

  if (res.status === 429 || res.status === 403) {
    throw new Error(
      'NVD public API rate limit reached. Wait a few seconds and try again.'
    );
  }
  if (!res.ok) {
    throw new Error(`NVD public API returned HTTP ${res.status}.`);
  }

  const json = await res.json();
  const rawList = Array.isArray(json?.vulnerabilities) ? json.vulnerabilities : [];
  const items = rawList.map(normalizeCveItem).filter(Boolean);

  return {
    items,
    totalResults: Number(json?.totalResults) || items.length,
    timestamp: json?.timestamp || new Date().toISOString(),
  };
}
