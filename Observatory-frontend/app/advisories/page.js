'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Search,
  ShieldAlert,
  ExternalLink,
  RefreshCw,
  BookmarkPlus,
  CheckCircle2,
  AlertTriangle,
  MessageSquare,
} from 'lucide-react';
import ProtectedRoute from '../../components/auth/ProtectedRoute';
import Navbar from '../../components/layout/Navbar';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';
import Input from '../../components/ui/Input';
import LoadingState from '../../components/ui/LoadingState';
import EmptyState from '../../components/ui/EmptyState';
import { useAuth } from '../../context/AuthContext';
import { useObservatory } from '../../context/ObservatoryContext';
import { fetchCveAdvisories } from '../../lib/advisoriesApi';
import { createWatchlistItem } from '../../lib/rtdbService';

const SEVERITY_VARIANT = {
  CRITICAL: 'critical',
  HIGH: 'high',
  MEDIUM: 'medium',
  LOW: 'low',
  UNKNOWN: 'neutral',
};

const DEFAULT_KEYWORDS = ['Windows', 'Chrome', 'Edge', 'Python', 'Node.js', 'VS Code'];

function mapSeverityToRisk(severity) {
  const lower = String(severity || '').toLowerCase();
  if (['critical', 'high', 'medium', 'low'].includes(lower)) return lower;
  return 'medium';
}

function formatDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

function AdvisoriesContent() {
  const { user } = useAuth();
  const { apps } = useObservatory();

  const [inputQuery, setInputQuery] = useState('Windows');
  const [activeQuery, setActiveQuery] = useState('Windows');
  const [advisories, setAdvisories] = useState([]);
  const [totalResults, setTotalResults] = useState(0);
  const [lastUpdated, setLastUpdated] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [savingId, setSavingId] = useState('');
  const [savedIds, setSavedIds] = useState(() => new Set());
  const [toast, setToast] = useState('');
  const abortRef = useRef(null);

  const quickKeywords = useMemo(() => {
    const derived = new Set(DEFAULT_KEYWORDS);
    apps
      .filter((a) => a.isRunning && a.ring === 2 && a.app_name)
      .slice(0, 4)
      .forEach((a) => {
        const cleaned = a.app_name.replace(/\.exe$/i, '').split(/\s+/)[0];
        if (cleaned && cleaned.length >= 3 && cleaned.length <= 18) {
          derived.add(cleaned);
        }
      });
    return Array.from(derived).slice(0, 8);
  }, [apps]);

  const loadAdvisories = useCallback(async (keyword) => {
    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError('');
    try {
      const data = await fetchCveAdvisories({
        keyword,
        resultsPerPage: 12,
        signal: controller.signal,
      });
      setAdvisories(data.items);
      setTotalResults(data.totalResults);
      setLastUpdated(data.timestamp);
    } catch (err) {
      if (err?.name === 'AbortError') return;
      setAdvisories([]);
      setError(err?.message || 'Unable to reach NIST NVD CVE API.');
    } finally {
      if (abortRef.current === controller) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    abortRef.current?.abort();
    abortRef.current = controller;

    fetchCveAdvisories({
      keyword: activeQuery,
      resultsPerPage: 12,
      signal: controller.signal,
    })
      .then((data) => {
        if (abortRef.current !== controller) return;
        setAdvisories(data.items);
        setTotalResults(data.totalResults);
        setLastUpdated(data.timestamp);
        setError('');
        setLoading(false);
      })
      .catch((err) => {
        if (err?.name === 'AbortError' || abortRef.current !== controller) return;
        setAdvisories([]);
        setError(err?.message || 'Unable to reach NIST NVD CVE API.');
        setLoading(false);
      });

    return () => {
      controller.abort();
    };
  }, [activeQuery]);

  const handleSearch = (e) => {
    e.preventDefault();
    const cleaned = inputQuery.trim();
    setLoading(true);
    setError('');
    if (cleaned === activeQuery) {
      loadAdvisories(cleaned);
    } else {
      setActiveQuery(cleaned);
    }
  };

  const handleChipClick = (kw) => {
    if (kw === activeQuery) {
      loadAdvisories(kw);
      return;
    }
    setLoading(true);
    setError('');
    setInputQuery(kw);
    setActiveQuery(kw);
  };

  const handleSaveToWatchlist = async (item) => {
    if (!user?.uid || savingId) return;
    setSavingId(item.id);
    setError('');
    try {
      await createWatchlistItem(user.uid, {
        appName: `${activeQuery || 'Advisory'} · ${item.id}`,
        processName: '',
        cveId: item.id,
        riskLevel: mapSeverityToRisk(item.severity),
        status: 'monitoring',
        ring: 0,
        notes: `${item.description.slice(0, 600)}\n\nSource: ${item.referenceUrl}`,
        source: 'nvd-api',
      });
      setSavedIds((prev) => new Set(prev).add(item.id));
      setToast(`Saved ${item.id} to your Watchlist.`);
      window.setTimeout(() => setToast(''), 2800);
    } catch (err) {
      setError(err?.message || 'Failed to save CVE to Watchlist.');
    } finally {
      setSavingId('');
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[var(--background)] text-[var(--foreground)]">
      <Navbar />

      <main className="flex-1 max-w-6xl w-full mx-auto p-4 sm:p-6 md:p-8 space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b-2 border-[var(--border-color)] pb-4">
          <div>
            <div className="text-xs font-mono font-bold text-[var(--accent-orange)] uppercase tracking-widest">
              Public REST API · NIST NVD CVE 2.0
            </div>
            <h1 className="text-2xl sm:text-3xl font-black uppercase tracking-wide mt-0.5">
              Security Advisories
            </h1>
            <p className="text-xs font-mono text-[var(--muted-text)] mt-1">
              Live vulnerability intelligence fetched directly from{' '}
              <code>services.nvd.nist.gov</code> for your Windows apps and runtimes.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              variant="secondary"
              size="sm"
              icon={RefreshCw}
              disabled={loading}
              onClick={() => loadAdvisories(activeQuery)}
            >
              Refresh
            </Button>
            <Link href="/watchlist">
              <Button variant="primary" size="sm">
                View Watchlist
              </Button>
            </Link>
          </div>
        </div>

        {/* Search & Quick Chips */}
        <div className="space-y-3">
          <form onSubmit={handleSearch} className="flex flex-col sm:flex-row gap-2.5 max-w-2xl">
            <div className="flex-1">
              <Input
                placeholder="Search CVEs (e.g. Chrome, Windows, OpenSSL, nonexistent-app-xyz)..."
                icon={Search}
                value={inputQuery}
                onChange={(e) => setInputQuery(e.target.value)}
              />
            </div>
            <Button type="submit" variant="dark" size="md" disabled={loading}>
              Search CVEs
            </Button>
          </form>

          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[10px] font-mono font-bold uppercase text-[var(--subtle-text)] mr-1">
              Quick Filter:
            </span>
            {quickKeywords.map((kw) => {
              const active = activeQuery.toLowerCase() === kw.toLowerCase();
              return (
                <button
                  key={kw}
                  type="button"
                  onClick={() => handleChipClick(kw)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-mono font-bold border border-[var(--border-color)] cursor-pointer transition ${
                    active
                      ? 'bg-[var(--accent-orange)] text-white shadow-[1px_1px_0px_var(--shadow-color)]'
                      : 'bg-[var(--card-bg)] text-[var(--muted-text)] hover:text-[var(--foreground)]'
                  }`}
                >
                  {kw}
                </button>
              );
            })}
          </div>
        </div>

        {toast && (
          <div className="p-3 rounded-xl border-2 border-emerald-500/60 bg-emerald-500/10 text-xs font-mono font-bold text-[var(--status-optimal)] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{toast}</span>
          </div>
        )}

        {/* Loading State */}
        {loading && (
          <LoadingState
            message={`QUERYING NVD FOR "${activeQuery || 'ALL'}"...`}
            subtext="Fetching live vulnerability records from NIST NVD CVE 2.0 API..."
          />
        )}

        {/* Error State */}
        {!loading && error && (
          <Card variant="tinted" className="space-y-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-[var(--status-danger)] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h3 className="font-extrabold text-sm uppercase">
                  Could Not Load Advisories
                </h3>
                <p className="text-xs font-mono text-[var(--muted-text)]">{error}</p>
              </div>
            </div>
            <div>
              <Button
                variant="primary"
                size="sm"
                icon={RefreshCw}
                onClick={() => loadAdvisories(activeQuery)}
              >
                Retry Request
              </Button>
            </div>
          </Card>
        )}

        {/* Empty State */}
        {!loading && !error && advisories.length === 0 && (
          <EmptyState
            icon={ShieldAlert}
            title="No Advisories Found"
            description={`NIST NVD returned 0 vulnerabilities matching "${activeQuery}". Try a broader software name like "Windows" or "Chrome".`}
            actionLabel="Reset to Windows"
            onAction={() => handleChipClick('Windows')}
          />
        )}

        {/* Results */}
        {!loading && !error && advisories.length > 0 && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-[var(--muted-text)]">
              <span>
                Showing <strong className="text-[var(--foreground)]">{advisories.length}</strong> of{' '}
                <strong className="text-[var(--foreground)]">
                  {totalResults.toLocaleString()}
                </strong>{' '}
                matches for <strong className="text-[var(--accent-orange)]">{activeQuery || 'Latest'}</strong>
              </span>
              <span>Updated: {formatDate(lastUpdated)}</span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {advisories.map((item) => {
                const isSaved = savedIds.has(item.id);
                return (
                  <Card key={item.id} className="flex flex-col justify-between gap-4">
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-mono font-black text-sm text-[var(--foreground)]">
                            {item.id}
                          </div>
                          <div className="text-[10px] font-mono text-[var(--subtle-text)] mt-0.5">
                            Published {formatDate(item.published)} · {item.vulnStatus}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {item.score !== null && (
                            <span className="font-mono text-[10px] font-black px-2 py-0.5 rounded-full border border-[var(--border-color)] bg-[var(--surface-subtle)]">
                              CVSS {item.score.toFixed(1)}
                            </span>
                          )}
                          <Badge variant={SEVERITY_VARIANT[item.severity] || 'neutral'} size="sm">
                            {item.severity}
                          </Badge>
                        </div>
                      </div>

                      <p className="text-xs text-[var(--muted-text)] leading-relaxed line-clamp-4">
                        {item.description}
                      </p>
                    </div>

                    <div className="pt-3 border-t-2 border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2">
                      <a
                        href={item.referenceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-mono font-bold text-[var(--accent-orange)] hover:underline"
                      >
                        Advisory <ExternalLink className="w-3 h-3" />
                      </a>

                      <div className="flex items-center gap-1.5">
                        <Link
                          href={`/chat?prompt=${encodeURIComponent(
                            `Explain ${item.id} (${item.severity}${
                              item.score ? `, CVSS ${item.score}` : ''
                            }) in simple terms and how to protect a Windows PC from it. Summary: ${item.description.slice(
                              0,
                              300
                            )}`
                          )}`}
                        >
                          <Button variant="secondary" size="sm" icon={MessageSquare}>
                            Ask AI
                          </Button>
                        </Link>
                        <Button
                          variant={isSaved ? 'dark' : 'primary'}
                          size="sm"
                          icon={isSaved ? CheckCircle2 : BookmarkPlus}
                          disabled={isSaved || savingId === item.id}
                          onClick={() => handleSaveToWatchlist(item)}
                        >
                          {isSaved ? 'Saved' : savingId === item.id ? 'Saving...' : 'Watchlist'}
                        </Button>
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

export default function AdvisoriesPage() {
  return (
    <ProtectedRoute>
      <AdvisoriesContent />
    </ProtectedRoute>
  );
}
