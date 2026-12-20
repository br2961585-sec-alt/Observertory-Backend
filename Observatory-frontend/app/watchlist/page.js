'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  BookmarkPlus,
  Plus,
  Search,
  Pencil,
  Trash2,
  ShieldAlert,
  CheckCircle2,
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
import WatchlistModal from '../../components/watchlist/WatchlistModal';
import { useAuth } from '../../context/AuthContext';
import {
  subscribeWatchlist,
  createWatchlistItem,
  updateWatchlistItem,
  deleteWatchlistItem,
} from '../../lib/rtdbService';

const RISK_BADGE_MAP = {
  critical: 'critical',
  high: 'high',
  medium: 'medium',
  low: 'low',
};

const STATUS_FILTERS = ['all', 'monitoring', 'reviewing', 'mitigated', 'trusted'];

function WatchlistContent() {
  const { user } = useAuth();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [dbError, setDbError] = useState('');
  const [feedback, setFeedback] = useState('');

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState(null);

  useEffect(() => {
    if (!user?.uid) return undefined;
    const unsubscribe = subscribeWatchlist(
      user.uid,
      (nextItems) => {
        setItems(nextItems);
        setLoading(false);
        setDbError('');
      },
      (err) => {
        setDbError(
          err?.code === 'PERMISSION_DENIED'
            ? 'Database permission denied. Publish Observatory-frontend/database.rules.json in Firebase Console → Realtime Database → Rules.'
            : err?.message || 'Failed to read watchlist from Firebase Realtime Database.'
        );
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [user?.uid]);

  const showToast = (msg) => {
    setFeedback(msg);
    window.setTimeout(() => setFeedback(''), 2800);
  };

  const handleOpenCreate = () => {
    setEditingItem(null);
    setModalOpen(true);
  };

  const handleOpenEdit = (item) => {
    setEditingItem(item);
    setModalOpen(true);
  };

  const handleSave = async (payload) => {
    if (!user?.uid) return;
    setSaving(true);
    setDbError('');
    try {
      if (editingItem?.id) {
        await updateWatchlistItem(user.uid, editingItem.id, payload);
        showToast(`Updated "${payload.appName}".`);
      } else {
        await createWatchlistItem(user.uid, payload);
        showToast(`Added "${payload.appName}" to your watchlist.`);
      }
      setModalOpen(false);
      setEditingItem(null);
    } catch (err) {
      setDbError(err?.message || 'Failed to save item.');
      throw err;
    } finally {
      setSaving(false);
    }
  };

  const handleQuickStatus = async (item, nextStatus) => {
    if (!user?.uid) return;
    setDbError('');
    try {
      await updateWatchlistItem(user.uid, item.id, { status: nextStatus });
      showToast(`Marked "${item.appName}" as ${nextStatus}.`);
    } catch (err) {
      setDbError(err?.message || 'Failed to update status.');
    }
  };

  const handleDelete = async (item) => {
    if (!user?.uid || deletingId) return;
    const confirmed = window.confirm(`Remove "${item.appName}" from your watchlist?`);
    if (!confirmed) return;

    setDeletingId(item.id);
    setDbError('');
    try {
      await deleteWatchlistItem(user.uid, item.id);
      showToast(`Deleted "${item.appName}".`);
    } catch (err) {
      setDbError(err?.message || 'Failed to delete watchlist item.');
    } finally {
      setDeletingId(null);
    }
  };

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (!q) return true;
      return (
        String(item.appName || '').toLowerCase().includes(q) ||
        String(item.processName || '').toLowerCase().includes(q) ||
        String(item.cveId || '').toLowerCase().includes(q) ||
        String(item.notes || '').toLowerCase().includes(q)
      );
    });
  }, [items, query, statusFilter]);

  const counts = useMemo(() => {
    return items.reduce(
      (acc, item) => {
        acc.total += 1;
        if (item.riskLevel === 'critical' || item.riskLevel === 'high') acc.high += 1;
        if (item.status === 'monitoring' || item.status === 'reviewing') acc.open += 1;
        if (item.status === 'mitigated' || item.status === 'trusted') acc.resolved += 1;
        return acc;
      },
      { total: 0, high: 0, open: 0, resolved: 0 }
    );
  }, [items]);

  return (
    <div className="min-h-screen flex flex-col bg-[var(--background)] text-[var(--foreground)]">
      <Navbar />

      <main className="flex-1 max-w-6xl w-full mx-auto p-4 sm:p-6 md:p-8 space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b-2 border-[var(--border-color)] pb-4">
          <div>
            <div className="text-xs font-mono font-bold text-[var(--accent-orange)] uppercase tracking-widest">
              Firebase Realtime Database · Per-User CRUD
            </div>
            <h1 className="text-2xl sm:text-3xl font-black uppercase tracking-wide mt-0.5">
              Security Watchlist
            </h1>
            <p className="text-xs font-mono text-[var(--muted-text)] mt-1">
              Track high-risk apps, CVE references, and privacy policies scoped to{' '}
              <span className="text-[var(--foreground)] font-bold">
                {user?.displayName || user?.email}
              </span>
              .
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <Link href="/advisories">
              <Button variant="secondary" size="sm">
                Browse CVEs
              </Button>
            </Link>
            <Button variant="primary" size="sm" icon={Plus} onClick={handleOpenCreate}>
              Add Entry
            </Button>
          </div>
        </div>

        {/* Summary Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
          {[
            { label: 'Total Tracked', value: counts.total, color: 'text-[var(--foreground)]' },
            { label: 'High / Critical', value: counts.high, color: 'text-[var(--status-danger)]' },
            { label: 'Open Review', value: counts.open, color: 'text-[var(--accent-orange)]' },
            { label: 'Mitigated / Trusted', value: counts.resolved, color: 'text-[var(--status-optimal)]' },
          ].map((stat) => (
            <div key={stat.label} className="nothing-card-sm p-3.5 font-mono">
              <div className="text-[10px] uppercase text-[var(--subtle-text)] font-bold">
                {stat.label}
              </div>
              <div className={`text-2xl font-black mt-1 ${stat.color}`}>{stat.value}</div>
            </div>
          ))}
        </div>

        {/* Feedback / Errors */}
        {feedback && (
          <div className="p-3 rounded-xl border-2 border-emerald-500/60 bg-emerald-500/10 text-xs font-mono font-bold text-[var(--status-optimal)] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{feedback}</span>
          </div>
        )}

        {dbError && (
          <div className="p-3.5 rounded-xl border-2 border-red-500/60 bg-red-500/10 text-xs font-mono text-[var(--status-danger)] flex items-start gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{dbError}</span>
          </div>
        )}

        {/* Filter Bar */}
        <div className="flex flex-col md:flex-row md:items-center gap-3">
          <div className="flex-1 max-w-md">
            <Input
              placeholder="Search app, executable, CVE, or notes..."
              icon={Search}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            {STATUS_FILTERS.map((st) => {
              const active = statusFilter === st;
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1.5 rounded-full text-[11px] font-mono font-bold uppercase border-2 border-[var(--border-color)] cursor-pointer transition ${
                    active
                      ? 'bg-[#111822] text-white shadow-[2px_2px_0px_var(--accent-orange)]'
                      : 'bg-[var(--card-bg)] text-[var(--muted-text)] hover:text-[var(--foreground)]'
                  }`}
                >
                  {st}
                </button>
              );
            })}
          </div>
        </div>

        {/* Content */}
        {loading ? (
          <LoadingState
            message="SYNCING WATCHLIST..."
            subtext="Connecting to Firebase Realtime Database..."
          />
        ) : filteredItems.length === 0 ? (
          <EmptyState
            icon={BookmarkPlus}
            title={items.length === 0 ? 'Your Watchlist Is Empty' : 'No Matching Entries'}
            description={
              items.length === 0
                ? 'Add an application manually, pin one from the Dashboard Inspector, or save a CVE from Advisories.'
                : 'Try adjusting your search query or status filter.'
            }
            actionLabel={items.length === 0 ? 'Create First Entry' : 'Clear Filters'}
            onAction={
              items.length === 0
                ? handleOpenCreate
                : () => {
                    setQuery('');
                    setStatusFilter('all');
                  }
            }
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredItems.map((item) => (
              <Card
                key={item.id}
                className="flex flex-col justify-between gap-4 hover:-translate-y-0.5 transition-transform"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-sm font-black uppercase tracking-wide truncate">
                        {item.appName}
                      </h3>
                      <div className="text-[11px] font-mono text-[var(--subtle-text)] truncate mt-0.5">
                        {item.processName || 'General Policy'}
                        {item.ring > 0 ? ` · Ring ${item.ring}` : ''}
                        {item.cveId ? ` · ${item.cveId}` : ''}
                      </div>
                    </div>
                    <Badge variant={RISK_BADGE_MAP[item.riskLevel] || 'neutral'} size="sm">
                      {item.riskLevel}
                    </Badge>
                  </div>

                  {item.notes ? (
                    <p className="text-xs font-mono text-[var(--muted-text)] leading-relaxed whitespace-pre-wrap break-words bg-[var(--surface-subtle)] border border-[var(--border-subtle)] rounded-xl p-3">
                      {item.notes}
                    </p>
                  ) : (
                    <p className="text-xs font-mono italic text-[var(--subtle-text)]">
                      No notes attached yet.
                    </p>
                  )}
                </div>

                <div className="pt-3 border-t-2 border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <Badge variant={item.status === 'mitigated' || item.status === 'trusted' ? 'optimal' : 'dark'} size="sm">
                      {item.status}
                    </Badge>
                    {item.status !== 'mitigated' && (
                      <button
                        type="button"
                        onClick={() => handleQuickStatus(item, 'mitigated')}
                        className="text-[10px] font-mono font-bold text-[var(--status-optimal)] hover:underline cursor-pointer px-1"
                      >
                        Mark mitigated
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <Link
                      href={`/chat?prompt=${encodeURIComponent(
                        `Analyze the privacy and security risk of "${item.appName}"${
                          item.cveId ? ` (${item.cveId})` : ''
                        } with status "${item.status}" and give actionable hardening steps.`
                      )}`}
                      title="Ask Observatory AI about this entry"
                    >
                      <Button variant="secondary" size="icon" className="w-8 h-8">
                        <MessageSquare className="w-3.5 h-3.5 text-[var(--accent-orange)]" />
                      </Button>
                    </Link>
                    <Button
                      variant="secondary"
                      size="icon"
                      className="w-8 h-8"
                      title="Edit entry"
                      onClick={() => handleOpenEdit(item)}
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </Button>
                    <Button
                      variant="danger"
                      size="icon"
                      className="w-8 h-8"
                      title="Delete entry"
                      disabled={deletingId === item.id}
                      onClick={() => handleDelete(item)}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </main>

      <WatchlistModal
        isOpen={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingItem(null);
        }}
        initialData={editingItem}
        onSave={handleSave}
        saving={saving}
      />
    </div>
  );
}

export default function WatchlistPage() {
  return (
    <ProtectedRoute>
      <WatchlistContent />
    </ProtectedRoute>
  );
}
