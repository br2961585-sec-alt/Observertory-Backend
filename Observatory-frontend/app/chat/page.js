'use client';

import { useCallback, useEffect, useMemo, useRef, useState, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  Bot,
  Send,
  Plus,
  Trash2,
  Pencil,
  Check,
  X,
  MessageSquare,
  Sparkles,
  AlertTriangle,
  Copy,
  CheckCheck,
  PanelLeftOpen,
  PanelLeftClose,
  ShieldAlert,
  ExternalLink,
  BookmarkPlus,
  CheckCircle2,
  RefreshCw,
} from 'lucide-react';
import ProtectedRoute from '../../components/auth/ProtectedRoute';
import Navbar from '../../components/layout/Navbar';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';
import LoadingState from '../../components/ui/LoadingState';
import ChatMessageContent from '../../components/chat/ChatMessageContent';
import { useAuth } from '../../context/AuthContext';
import { useObservatory } from '../../context/ObservatoryContext';
import {
  subscribeChatThreads,
  subscribeChatMessages,
  createChatThread,
  updateChatThreadTitle,
  appendChatMessage,
  deleteChatThread,
  fetchWatchlistSnapshot,
  createWatchlistItem,
} from '../../lib/rtdbService';

const SEVERITY_VARIANT = {
  CRITICAL: 'critical',
  HIGH: 'high',
  MEDIUM: 'medium',
  LOW: 'low',
  UNKNOWN: 'neutral',
};

function mapSeverityToRisk(severity) {
  const lower = String(severity || '').toLowerCase();
  if (['critical', 'high', 'medium', 'low'].includes(lower)) return lower;
  return 'medium';
}

const STARTER_PROMPTS = [
  'Which apps are currently using my microphone, camera, or location?',
  'Check recent Windows CVEs and give me actionable remediation steps.',
  'Summarize my current Watchlist and suggest concrete hardening steps.',
  'Explain the 4 concentric rings in Observatory and which ring needs closest review.',
];

function deriveThreadTitle(prompt) {
  const cleaned = String(prompt || '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'New Observatory Chat';
  return cleaned.length > 42 ? `${cleaned.slice(0, 42)}…` : cleaned;
}

function ChatWorkspaceInner() {
  const { user, getIdToken } = useAuth();
  const { meta, apps, nonpackagedPermissions, telemetryStatus } = useObservatory();
  const searchParams = useSearchParams();
  const initialPromptParam = searchParams.get('prompt') || '';

  const [threads, setThreads] = useState([]);
  const [threadsLoading, setThreadsLoading] = useState(true);
  const [activeThreadId, setActiveThreadId] = useState(null);
  const [messagesState, setMessagesState] = useState({ threadId: null, items: [] });

  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [dbError, setDbError] = useState('');
  const [copiedId, setCopiedId] = useState('');

  const [editingThreadId, setEditingThreadId] = useState(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [assistantMetaByMsgId, setAssistantMetaByMsgId] = useState({});
  const [lastContextMeta, setLastContextMeta] = useState(null);
  const [failedRequest, setFailedRequest] = useState(null);
  const [savingCveId, setSavingCveId] = useState('');
  const [savedCveIds, setSavedCveIds] = useState(() => new Set());
  const [toast, setToast] = useState('');

  const bottomRef = useRef(null);
  const didSeedPromptRef = useRef(false);

  useEffect(() => {
    if (initialPromptParam && !didSeedPromptRef.current) {
      didSeedPromptRef.current = true;
      setInput(initialPromptParam);
    }
  }, [initialPromptParam]);

  // Subscribe to per-user chat threads
  useEffect(() => {
    if (!user?.uid) return undefined;
    const unsub = subscribeChatThreads(
      user.uid,
      (nextThreads) => {
        setThreads(nextThreads);
        setThreadsLoading(false);
        setDbError('');
        setActiveThreadId((current) => {
          if (current && nextThreads.some((t) => t.id === current)) return current;
          return nextThreads[0]?.id || null;
        });
      },
      (err) => {
        setDbError(
          err?.code === 'PERMISSION_DENIED'
            ? 'Database permission denied. Publish Observatory-frontend/database.rules.json in Firebase Console → Realtime Database → Rules.'
            : err?.message || 'Unable to sync chat history with Firebase Realtime Database.'
        );
        setThreadsLoading(false);
      }
    );
    return () => unsub();
  }, [user?.uid]);

  const uid = user?.uid || '';
  const messages = useMemo(
    () => (activeThreadId && messagesState.threadId === activeThreadId ? messagesState.items : []),
    [activeThreadId, messagesState]
  );
  const messagesLoading = Boolean(activeThreadId) && messagesState.threadId !== activeThreadId;

  // Subscribe to messages for the active thread
  useEffect(() => {
    if (!uid || !activeThreadId) {
      return undefined;
    }
    const unsub = subscribeChatMessages(
      uid,
      activeThreadId,
      (nextMessages) => {
        setMessagesState({ threadId: activeThreadId, items: nextMessages });
      },
      (err) => {
        setDbError(err?.message || 'Failed to load messages for this chat.');
        setMessagesState({ threadId: activeThreadId, items: [] });
      }
    );
    return () => unsub();
  }, [uid, activeThreadId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, sending]);

  const buildLiveContext = useCallback(async () => {
    let watchlist = [];
    if (uid) {
      try {
        watchlist = await fetchWatchlistSnapshot(uid);
      } catch {
        watchlist = [];
      }
    }

    const runningApps = apps.filter((a) => a.isRunning);
    const ringCounts = { 1: 0, 2: 0, 3: 0, 4: 0 };
    runningApps.forEach((a) => {
      if (ringCounts[a.ring] !== undefined) ringCounts[a.ring] += 1;
    });

    const priorityScore = (app) =>
      (app.hasLiveSensor ? 100 : 0) + (app.fileReach ? 40 : 0) + (app.ring === 4 ? 20 : app.ring * 2);

    const trackedApps = [...runningApps]
      .sort((a, b) => priorityScore(b) - priorityScore(a))
      .slice(0, 20)
      .map((a) => ({
        appName: a.app_name,
        processName: a.process_name || '',
        ring: a.ring,
        integrityLevel: a.integrityLevel || 'Unknown',
        micActive: Boolean(a.micActive),
        camActive: Boolean(a.camActive),
        locationActive: Boolean(a.locationActive),
        fileReach: Boolean(a.fileReach),
        isProtectedCore: Boolean(a.isProtectedCore),
      }));

    const activeSensors = apps
      .filter((a) => a.hasLiveSensor)
      .slice(0, 15)
      .map((a) => {
        const flags = [
          a.micActive ? 'mic' : '',
          a.camActive ? 'cam' : '',
          a.locationActive ? 'location' : '',
        ].filter(Boolean);
        return `${a.app_name} (${flags.join('+')}, R${a.ring})`;
      });

    const fileReachApps = apps
      .filter((a) => a.fileReach)
      .slice(0, 15)
      .map((a) => `${a.app_name} (${(a.file_reach?.folders_touched || []).join('/')})`);

    const sampleApps = runningApps
      .slice(0, 25)
      .map((a) => `${a.app_name} (R${a.ring})`);

    return {
      meta: meta || null,
      nonpackagedPermissions: nonpackagedPermissions || null,
      ringCounts,
      trackedApps,
      activeSensors,
      fileReachApps,
      sampleApps,
      watchlist: watchlist.slice(0, 15).map((w) => ({
        appName: w.appName,
        processName: w.processName || '',
        ring: w.ring || 0,
        riskLevel: w.riskLevel,
        status: w.status,
        cveId: w.cveId || '',
        notes: w.notes || '',
      })),
    };
  }, [uid, apps, meta, nonpackagedPermissions]);

  const handleNewChat = async () => {
    if (!user?.uid) return;
    setError('');
    try {
      const created = await createChatThread(user.uid, 'New Observatory Chat');
      setActiveThreadId(created.id);
      setSidebarOpen(false);
    } catch (err) {
      setDbError(err?.message || 'Failed to create new chat.');
    }
  };

  const handleRenameSubmit = async (threadId) => {
    if (!user?.uid || !editingTitle.trim()) {
      setEditingThreadId(null);
      return;
    }
    try {
      await updateChatThreadTitle(user.uid, threadId, editingTitle.trim());
    } catch (err) {
      setDbError(err?.message || 'Could not rename chat.');
    } finally {
      setEditingThreadId(null);
    }
  };

  const handleDeleteThread = async (thread) => {
    if (!user?.uid) return;
    const ok = window.confirm(`Delete chat "${thread.title}" and all its messages?`);
    if (!ok) return;
    try {
      await deleteChatThread(user.uid, thread.id);
      if (activeThreadId === thread.id) {
        setActiveThreadId(null);
      }
    } catch (err) {
      setDbError(err?.message || 'Failed to delete chat.');
    }
  };

  const handleSend = async (promptOverride, options = {}) => {
    const isRetry = Boolean(options?.isRetry);
    const content = String(promptOverride ?? input).trim();
    if (!content || sending || !user?.uid) return;

    if (user?.isGuest) {
      setError('Guest mode cannot call Gemini AI Chat. Sign in with a Firebase account to use AI Chat.');
      return;
    }

    setError('');
    setFailedRequest(null);
    if (!isRetry) {
      setInput('');
    }
    setSending(true);

    let threadId = options?.threadId || activeThreadId;
    const isFreshThread = !threadId || messages.length === 0;

    try {
      // Ensure a persistent RTDB thread exists
      if (!threadId) {
        const created = await createChatThread(user.uid, deriveThreadTitle(content));
        threadId = created.id;
        setActiveThreadId(threadId);
      } else if (isFreshThread && !isRetry) {
        updateChatThreadTitle(user.uid, threadId, deriveThreadTitle(content)).catch(() => {});
      }

      // Persist user message to Firebase RTDB (skip on retry so we don't duplicate it)
      if (!isRetry) {
        await appendChatMessage(user.uid, threadId, { role: 'user', content });
      }

      // Send extended conversation history (server compresses older turns into memory digest)
      const priorWindow = isRetry
        ? messages.slice(-36)
        : [...messages.slice(-35), { role: 'user', content }];
      const historyPayload = priorWindow.map((m) => ({ role: m.role, content: m.content }));

      const [idToken, context] = await Promise.all([getIdToken(), buildLiveContext()]);

      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          messages: historyPayload,
          context,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || `Chatbot API returned HTTP ${res.status}.`);
        setFailedRequest({ content, threadId });
        return;
      }

      if (data?.contextMeta) {
        setLastContextMeta(data.contextMeta);
      }

      // Persist assistant response to Firebase RTDB
      const savedMsg = await appendChatMessage(user.uid, threadId, {
        role: 'assistant',
        content: data.reply,
        model: data.model || 'gemini',
      });

      if (
        savedMsg?.id &&
        ((Array.isArray(data?.cveReferences) && data.cveReferences.length > 0) ||
          data?.contextMeta)
      ) {
        setAssistantMetaByMsgId((prev) => ({
          ...prev,
          [savedMsg.id]: {
            contextMeta: data.contextMeta || null,
            cveReferences: Array.isArray(data.cveReferences) ? data.cveReferences : [],
          },
        }));
      }
    } catch (err) {
      setError(err?.message || 'Failed to send message. Please try again.');
      setFailedRequest({ content, threadId });
    } finally {
      setSending(false);
    }
  };

  const handleSaveCveToWatchlist = async (cve) => {
    if (!user?.uid || !cve?.id || savingCveId) return;
    setSavingCveId(cve.id);
    setError('');
    try {
      const hostTag = cve.matchedApps?.length ? cve.matchedApps[0] : 'Advisory';
      await createWatchlistItem(user.uid, {
        appName: `${hostTag} · ${cve.id}`,
        processName: '',
        cveId: cve.id,
        riskLevel: mapSeverityToRisk(cve.severity),
        status: 'monitoring',
        ring: 0,
        notes: `${String(cve.description || '').slice(0, 600)}\n\nSource: ${cve.referenceUrl}`,
        source: 'ai-chat',
      });
      setSavedCveIds((prev) => new Set(prev).add(cve.id));
      setToast(`Saved ${cve.id} to your Watchlist.`);
      window.setTimeout(() => setToast(''), 2800);
    } catch (err) {
      setError(err?.message || 'Failed to save CVE to Watchlist.');
    } finally {
      setSavingCveId('');
    }
  };

  const handleCopy = async (id, text) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(''), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const activeThread = threads.find((t) => t.id === activeThreadId) || null;

  return (
    <div className="min-h-screen md:h-screen flex flex-col md:overflow-hidden bg-[var(--background)] text-[var(--foreground)]">
      <Navbar />

      <div className="flex-1 flex relative md:overflow-hidden">
        {/* Mobile Thread Drawer Backdrop */}
        {sidebarOpen && (
          <div
            className="fixed inset-0 bg-black/60 z-30 md:hidden"
            onClick={() => setSidebarOpen(false)}
          />
        )}

        {/* Thread Sidebar */}
        <aside
          className={`fixed inset-y-14 left-0 w-72 bg-[var(--card-bg)] border-r-2 border-[var(--border-color)] flex flex-col z-40 transition-transform md:static md:translate-x-0 md:z-20 md:w-72 lg:w-80 shrink-0 ${
            sidebarOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          <div className="p-4 border-b-2 border-[var(--border-color)] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <MessageSquare className="w-4 h-4 text-[var(--accent-orange)] shrink-0" />
              <span className="text-xs font-black uppercase tracking-wider truncate">
                Chat History
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <Button variant="primary" size="sm" icon={Plus} onClick={handleNewChat}>
                New
              </Button>
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                className="md:hidden p-1.5 rounded-full border-2 border-[var(--border-color)] cursor-pointer"
                aria-label="Close history"
              >
                <PanelLeftClose className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-2">
            {threadsLoading ? (
              <div className="p-4 text-center font-mono text-[11px] text-[var(--subtle-text)]">
                Syncing history...
              </div>
            ) : threads.length === 0 ? (
              <div className="p-4 text-center rounded-xl border-2 border-dashed border-[var(--border-subtle)] text-[11px] font-mono text-[var(--subtle-text)]">
                No saved conversations yet. Send a message to start one.
              </div>
            ) : (
              threads.map((thread) => {
                const isActive = thread.id === activeThreadId;
                const isEditing = editingThreadId === thread.id;
                return (
                  <div
                    key={thread.id}
                    className={`rounded-xl border-2 p-2.5 transition-all ${
                      isActive
                        ? 'bg-[var(--surface-tinted)] border-[var(--accent-orange)] shadow-[2px_2px_0px_var(--accent-orange)]'
                        : 'bg-[var(--surface-subtle)] border-[var(--border-color)] hover:bg-[var(--card-bg)]'
                    }`}
                  >
                    {isEditing ? (
                      <div className="flex items-center gap-1">
                        <input
                          value={editingTitle}
                          onChange={(e) => setEditingTitle(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleRenameSubmit(thread.id);
                            if (e.key === 'Escape') setEditingThreadId(null);
                          }}
                          maxLength={120}
                          autoFocus
                          className="flex-1 min-w-0 bg-[var(--card-bg)] text-xs font-mono px-2 py-1 rounded border border-[var(--border-color)] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => handleRenameSubmit(thread.id)}
                          className="p-1 text-[var(--status-optimal)] cursor-pointer"
                          aria-label="Save title"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingThreadId(null)}
                          className="p-1 text-[var(--subtle-text)] cursor-pointer"
                          aria-label="Cancel rename"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveThreadId(thread.id);
                            setSidebarOpen(false);
                          }}
                          className="text-left flex-1 min-w-0 cursor-pointer"
                        >
                          <div className="text-xs font-bold truncate text-[var(--foreground)]">
                            {thread.title}
                          </div>
                          <div className="text-[10px] font-mono text-[var(--subtle-text)] mt-0.5">
                            {thread.messageCount} {thread.messageCount === 1 ? 'msg' : 'msgs'}
                          </div>
                        </button>

                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingThreadId(thread.id);
                              setEditingTitle(thread.title);
                            }}
                            className="p-1 rounded hover:bg-[var(--surface-muted)] text-[var(--muted-text)] cursor-pointer"
                            title="Rename chat"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteThread(thread)}
                            className="p-1 rounded hover:bg-red-500/15 text-[var(--status-danger)] cursor-pointer"
                            title="Delete chat"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          <div className="p-3.5 border-t-2 border-[var(--border-subtle)] text-[10px] font-mono text-[var(--subtle-text)] space-y-1">
            <div className="flex items-center justify-between">
              <span>ENGINE</span>
              <span className="font-bold text-[var(--foreground)]">Gemini + LangChain</span>
            </div>
            <div className="flex items-center justify-between">
              <span>STORAGE</span>
              <span className="font-bold text-[var(--status-optimal)]">RTDB Per-User</span>
            </div>
          </div>
        </aside>

        {/* Main Chat Area */}
        <main className="flex-1 flex flex-col min-w-0 dot-grid md:overflow-hidden">
          {/* Chat Header */}
          <div className="h-14 bg-[var(--card-bg)] border-b-2 border-[var(--border-color)] px-4 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                className="md:hidden p-1.5 rounded-lg border-2 border-[var(--border-color)] bg-[var(--surface-subtle)] cursor-pointer"
                aria-label="Open chat history"
              >
                <PanelLeftOpen className="w-4 h-4" />
              </button>
              <div className="w-8 h-8 rounded-lg border-2 border-[var(--border-color)] bg-[var(--accent-orange)] text-white flex items-center justify-center shrink-0 shadow-[2px_2px_0px_var(--shadow-color)]">
                <Bot className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h1 className="text-xs sm:text-sm font-black uppercase tracking-wide truncate">
                  {activeThread?.title || 'Observatory AI Assistant'}
                </h1>
                <div className="text-[10px] font-mono text-[var(--subtle-text)] truncate">
                  Context: {meta?.running_apps_count ?? 0} running apps · Telemetry{' '}
                  {telemetryStatus.toUpperCase()}
                </div>
              </div>
            </div>

            <Badge variant="dark" size="sm" icon={Sparkles}>
              Gemini
            </Badge>
          </div>

          {/* Grounding Context Strip */}
          <div className="px-4 py-2 bg-[var(--surface-subtle)] border-b-2 border-[var(--border-subtle)] flex flex-wrap items-center gap-1.5 text-[10px] font-mono shrink-0">
            <span className="px-2 py-0.5 rounded-full border border-[var(--border-color)] bg-[var(--card-bg)] text-[var(--foreground)] font-bold">
              {meta?.running_apps_count ?? 0} Running
            </span>
            <span className="px-2 py-0.5 rounded-full border border-[var(--border-color)] bg-[var(--card-bg)] text-[var(--muted-text)]">
              R4:{' '}
              <strong className="text-[var(--foreground)]">
                {apps.filter((a) => a.isRunning && a.ring === 4).length}
              </strong>
            </span>
            <span className="px-2 py-0.5 rounded-full border border-[var(--border-color)] bg-[var(--card-bg)] text-[var(--muted-text)] inline-flex items-center gap-1">
              <ShieldAlert className="w-3 h-3 text-[var(--accent-orange)]" />
              Live NVD CVE Grounding
            </span>
            {lastContextMeta?.memoryDigestUsed && (
              <span className="px-2 py-0.5 rounded-full border border-[var(--border-color)] bg-[var(--surface-tinted)] text-[var(--accent-orange)] font-bold">
                Memory Digest ({lastContextMeta.olderMessagesSummarized} older turns)
              </span>
            )}
            {lastContextMeta?.cveStatus === 'ok' && lastContextMeta.liveCvesCount > 0 && (
              <span className="px-2 py-0.5 rounded-full border border-emerald-500/60 bg-emerald-500/10 text-[var(--status-optimal)] font-bold">
                {lastContextMeta.liveCvesCount} CVE{lastContextMeta.liveCvesCount === 1 ? '' : 's'} attached
              </span>
            )}
            {lastContextMeta?.cveStatus === 'rate_limited' && (
              <span className="px-2 py-0.5 rounded-full border border-amber-500/60 bg-amber-500/10 text-amber-600 dark:text-amber-400 font-bold">
                NVD Rate Limited
              </span>
            )}
          </div>

          {user?.isGuest && (
            <div className="px-4 py-2 bg-amber-500/10 border-b-2 border-amber-500/40 text-xs font-mono flex flex-wrap items-center justify-between gap-2 shrink-0">
              <span className="text-amber-700 dark:text-amber-300">
                <strong>Guest Testing Mode:</strong> Live Gemini AI chat requires a signed-in Firebase account. Dashboard, Sunburst Radar, Details, Advisories &amp; local Watchlist work without sign-in.
              </span>
              <Link
                href="/login?next=/chat"
                className="font-bold text-[var(--accent-orange)] hover:underline shrink-0"
              >
                Sign In →
              </Link>
            </div>
          )}

          {/* Toast */}
          {toast && (
            <div className="mx-4 mt-3 p-2.5 rounded-xl border-2 border-emerald-500/60 bg-emerald-500/10 text-xs font-mono font-bold text-[var(--status-optimal)] flex items-center gap-2 shrink-0">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{toast}</span>
            </div>
          )}

          {/* DB Warning */}
          {dbError && (
            <div className="mx-4 mt-3 p-3 rounded-xl border-2 border-amber-500/60 bg-amber-500/10 text-xs font-mono flex items-start gap-2 shrink-0">
              <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
              <span>{dbError}</span>
            </div>
          )}

          {/* Message Feed */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
            {messagesLoading ? (
              <LoadingState
                message="LOADING CONVERSATION..."
                subtext="Reading thread history from Firebase Realtime Database..."
              />
            ) : messages.length === 0 ? (
              <div className="max-w-2xl mx-auto py-8 space-y-6">
                <div className="text-center space-y-2.5">
                  <div className="w-14 h-14 mx-auto rounded-2xl border-2 border-[var(--border-color)] bg-[#111822] text-[var(--accent-orange)] flex items-center justify-center shadow-[4px_4px_0px_var(--accent-orange)]">
                    <Bot className="w-7 h-7" />
                  </div>
                  <h2 className="text-xl sm:text-2xl font-black uppercase tracking-tight">
                    Ask Observatory AI
                  </h2>
                  <p className="text-xs font-mono text-[var(--muted-text)] max-w-md mx-auto">
                    Grounded in your live Windows telemetry snapshot, 4-tier sunburst hierarchy,
                    and personal security watchlist. Powered by Google Gemini &amp; LangChain.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {STARTER_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => handleSend(prompt)}
                      disabled={sending}
                      className="text-left p-3.5 rounded-2xl bg-[var(--card-bg)] border-2 border-[var(--border-color)] shadow-[3px_3px_0px_var(--shadow-color)] hover:border-[var(--accent-orange)] hover:shadow-[3px_3px_0px_var(--accent-orange)] hover:-translate-y-0.5 transition-all cursor-pointer disabled:opacity-50"
                    >
                      <div className="text-[10px] font-mono font-bold text-[var(--accent-orange)] uppercase mb-1 flex items-center gap-1">
                        <Sparkles className="w-3 h-3" /> Quick Prompt
                      </div>
                      <div className="text-xs font-semibold leading-snug">{prompt}</div>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="max-w-3xl mx-auto space-y-4">
                {messages.map((msg) => {
                  const isUser = msg.role === 'user';
                  const msgMeta = !isUser ? assistantMetaByMsgId[msg.id] : null;
                  const cveRefs = msgMeta?.cveReferences || [];
                  return (
                    <div
                      key={msg.id}
                      className={`flex gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}
                    >
                      {!isUser && (
                        <div className="w-8 h-8 rounded-xl border-2 border-[var(--border-color)] bg-[#111822] text-[var(--accent-orange)] flex items-center justify-center shrink-0 mt-0.5 shadow-[2px_2px_0px_var(--shadow-color)]">
                          <Bot className="w-4 h-4" />
                        </div>
                      )}

                      <div
                        className={`max-w-[85%] sm:max-w-[78%] rounded-2xl border-2 border-[var(--border-color)] p-3.5 sm:p-4 shadow-[3px_3px_0px_var(--shadow-color)] ${
                          isUser
                            ? 'bg-[var(--accent-orange)] text-white'
                            : 'bg-[var(--card-bg)] text-[var(--foreground)]'
                        }`}
                      >
                        {isUser ? (
                          <p className="text-xs sm:text-[13px] font-medium whitespace-pre-wrap break-words leading-relaxed">
                            {msg.content}
                          </p>
                        ) : (
                          <>
                            <ChatMessageContent content={msg.content} />
                            {cveRefs.length > 0 && (
                              <div className="mt-3 pt-2.5 border-t-2 border-[var(--border-subtle)] space-y-2">
                                <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--muted-text)] flex items-center gap-1">
                                  <ShieldAlert className="w-3 h-3 text-[var(--accent-orange)]" />
                                  Referenced NVD Advisories
                                </div>
                                <div className="grid grid-cols-1 gap-2">
                                  {cveRefs.map((cve) => {
                                    const isSaved =
                                      Boolean(cve.inWatchlist) || savedCveIds.has(cve.id);
                                    return (
                                      <div
                                        key={cve.id}
                                        className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-subtle)] p-2.5 flex flex-wrap items-center justify-between gap-2"
                                      >
                                        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                                          <a
                                            href={cve.referenceUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="font-mono text-[11px] font-black text-[var(--accent-orange)] hover:underline inline-flex items-center gap-1"
                                          >
                                            {cve.id}
                                            <ExternalLink className="w-2.5 h-2.5" />
                                          </a>
                                          <Badge
                                            variant={SEVERITY_VARIANT[cve.severity] || 'neutral'}
                                            size="sm"
                                          >
                                            {cve.severity}
                                            {cve.score !== null ? ` ${cve.score.toFixed(1)}` : ''}
                                          </Badge>
                                          {cve.matchedApps?.length > 0 && (
                                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--card-bg)] border border-[var(--border-subtle)] text-[var(--foreground)]">
                                              Host match: {cve.matchedApps.slice(0, 2).join(', ')}
                                            </span>
                                          )}
                                        </div>
                                        <button
                                          type="button"
                                          disabled={isSaved || savingCveId === cve.id}
                                          onClick={() => handleSaveCveToWatchlist(cve)}
                                          className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-mono font-bold border border-[var(--border-color)] cursor-pointer transition disabled:opacity-60 disabled:cursor-default ${
                                            isSaved
                                              ? 'bg-[#111822] text-emerald-400'
                                              : 'bg-[var(--card-bg)] text-[var(--foreground)] hover:bg-[var(--accent-orange)] hover:text-white'
                                          }`}
                                        >
                                          {isSaved ? (
                                            <>
                                              <CheckCircle2 className="w-3 h-3" /> Tracked
                                            </>
                                          ) : (
                                            <>
                                              <BookmarkPlus className="w-3 h-3" />
                                              {savingCveId === cve.id ? 'Saving...' : 'Watchlist'}
                                            </>
                                          )}
                                        </button>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            )}
                          </>
                        )}

                        <div
                          className={`mt-2 pt-1.5 border-t flex items-center justify-between gap-3 text-[10px] font-mono ${
                            isUser
                              ? 'border-white/25 text-white/80'
                              : 'border-[var(--border-subtle)] text-[var(--subtle-text)]'
                          }`}
                        >
                          <span>
                            {isUser ? 'YOU' : msg.model ? msg.model.toUpperCase() : 'OBSERVATORY AI'}
                            {msg.createdAt
                              ? ` · ${new Date(msg.createdAt).toLocaleTimeString([], {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}`
                              : ''}
                          </span>
                          {!isUser && (
                            <button
                              type="button"
                              onClick={() => handleCopy(msg.id, msg.content)}
                              className="inline-flex items-center gap-1 hover:text-[var(--accent-orange)] cursor-pointer"
                              title="Copy response"
                            >
                              {copiedId === msg.id ? (
                                <>
                                  <CheckCheck className="w-3 h-3 text-[var(--status-optimal)]" /> Copied
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3" /> Copy
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}

                {sending && (
                  <div className="flex gap-3 justify-start">
                    <div className="w-8 h-8 rounded-xl border-2 border-[var(--border-color)] bg-[#111822] text-[var(--accent-orange)] flex items-center justify-center shrink-0 shadow-[2px_2px_0px_var(--shadow-color)]">
                      <Bot className="w-4 h-4 animate-pulse" />
                    </div>
                    <div className="rounded-2xl border-2 border-[var(--border-color)] bg-[var(--card-bg)] px-4 py-3 shadow-[3px_3px_0px_var(--shadow-color)] flex items-center gap-2 font-mono text-xs text-[var(--muted-text)]">
                      <span className="w-2 h-2 rounded-full bg-[var(--accent-orange)] animate-ping" />
                      Analyzing telemetry &amp; generating answer...
                    </div>
                  </div>
                )}
              </div>
            )}

            <div ref={bottomRef} />
          </div>

          {/* API Error Banner */}
          {error && (
            <div className="mx-4 mb-2 p-3 rounded-xl border-2 border-red-500/60 bg-red-500/10 text-xs font-mono text-[var(--status-danger)] flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="flex items-start gap-2 min-w-0 flex-1">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {failedRequest && (
                  <button
                    type="button"
                    disabled={sending}
                    onClick={() =>
                      handleSend(failedRequest.content, {
                        isRetry: true,
                        threadId: failedRequest.threadId,
                      })
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-[var(--status-danger)] bg-[var(--card-bg)] text-[var(--status-danger)] font-bold hover:opacity-85 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className="w-3 h-3" /> Retry
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setFailedRequest(null);
                  }}
                  className="cursor-pointer hover:opacity-75"
                  aria-label="Dismiss error"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* Composer */}
          <div className="p-3 sm:p-4 bg-[var(--card-bg)] border-t-2 border-[var(--border-color)] shrink-0">
            <div className="max-w-3xl mx-auto flex items-end gap-2.5">
              <textarea
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                disabled={sending}
                maxLength={4000}
                placeholder="Ask about running apps, sensors, rings, permissions, or CVEs... (Enter to send)"
                className="flex-1 min-h-[44px] max-h-36 bg-[var(--surface-subtle)] text-[var(--foreground)] placeholder:text-[var(--subtle-text)] text-xs sm:text-sm font-medium px-4 py-2.5 rounded-2xl border-2 border-[var(--border-color)] shadow-[2px_2px_0px_var(--shadow-color)] focus:outline-none focus:bg-[var(--card-bg)] focus:shadow-[3px_3px_0px_var(--accent-orange)] resize-none disabled:opacity-50"
              />
              <Button
                variant="primary"
                size="md"
                onClick={() => handleSend()}
                disabled={sending || !input.trim()}
                className="h-[44px] px-5 shrink-0"
                icon={Send}
              >
                <span className="hidden sm:inline">{sending ? 'Sending' : 'Send'}</span>
              </Button>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}

export default function ChatPage() {
  return (
    <ProtectedRoute>
      <Suspense
        fallback={
          <div className="min-h-screen flex items-center justify-center bg-[var(--background)] p-6">
            <LoadingState message="BOOTING OBSERVATORY AI..." />
          </div>
        }
      >
        <ChatWorkspaceInner />
      </Suspense>
    </ProtectedRoute>
  );
}
