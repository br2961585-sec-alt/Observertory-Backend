import {
  ref,
  push,
  set,
  update,
  remove,
  onValue,
  get,
} from 'firebase/database';
import { db } from './firebase';

const GUEST_UID = 'guest';
const GUEST_WATCHLIST_KEY = 'observatory-guest-watchlist';
const GUEST_CHATS_KEY = 'observatory-guest-chats';
const GUEST_WATCHLIST_EVENT = 'observatory-guest-watchlist-change';
const GUEST_CHATS_EVENT = 'observatory-guest-chats-change';

function isGuestUid(uid) {
  return uid === GUEST_UID;
}

function readGuestStore(key, fallback) {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function writeGuestStore(key, eventName, value) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    window.dispatchEvent(new CustomEvent(eventName));
  } catch {
    // Ignore storage quota errors in guest mode
  }
}

function genGuestId(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function ensureDb(uid) {
  if (!db) {
    throw new Error(
      'Firebase Realtime Database is not initialized. Check NEXT_PUBLIC_FIREBASE_* env vars.'
    );
  }
  if (!uid) {
    throw new Error('You must be signed in to access your data.');
  }
  return db;
}

const VALID_RISKS = new Set(['low', 'medium', 'high', 'critical']);
const VALID_STATUSES = new Set(['monitoring', 'reviewing', 'mitigated', 'trusted']);

function sanitizeString(value, maxLen) {
  return String(value ?? '').trim().slice(0, maxLen);
}

function sanitizeRisk(value) {
  const lower = String(value ?? '').toLowerCase();
  return VALID_RISKS.has(lower) ? lower : 'medium';
}

function sanitizeStatus(value) {
  const lower = String(value ?? '').toLowerCase();
  return VALID_STATUSES.has(lower) ? lower : 'monitoring';
}

function sanitizeRing(value) {
  const num = Number(value);
  if (Number.isFinite(num) && num >= 0 && num <= 4) return Math.round(num);
  return 0;
}

// =========================================================================
// WATCHLIST CRUD — users/{uid}/watchlist/{itemId} (or localStorage for Guest)
// =========================================================================

export function subscribeWatchlist(uid, onData, onError) {
  if (isGuestUid(uid)) {
    const emit = () => {
      const val = readGuestStore(GUEST_WATCHLIST_KEY, {});
      const items = Object.entries(val)
        .map(([id, item]) => ({ id, ...item }))
        .sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0));
      onData(items);
    };
    const timer = window.setTimeout(emit, 0);
    const onChange = () => emit();
    window.addEventListener(GUEST_WATCHLIST_EVENT, onChange);
    window.addEventListener('storage', onChange);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(GUEST_WATCHLIST_EVENT, onChange);
      window.removeEventListener('storage', onChange);
    };
  }

  let database;
  try {
    database = ensureDb(uid);
  } catch (err) {
    onError?.(err);
    return () => {};
  }

  const listRef = ref(database, `users/${uid}/watchlist`);
  return onValue(
    listRef,
    (snapshot) => {
      const val = snapshot.val();
      if (!val || typeof val !== 'object') {
        onData([]);
        return;
      }
      const items = Object.entries(val)
        .map(([id, item]) => ({
          id,
          ...item,
        }))
        .sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0));
      onData(items);
    },
    (err) => {
      onError?.(err);
    }
  );
}

export async function createWatchlistItem(uid, payload) {
  const now = Date.now();
  const appName = sanitizeString(payload.appName, 160);
  if (!appName) {
    throw new Error('Application name is required.');
  }

  const record = {
    appName,
    processName: sanitizeString(payload.processName, 160),
    cveId: sanitizeString(payload.cveId, 64),
    riskLevel: sanitizeRisk(payload.riskLevel),
    status: sanitizeStatus(payload.status),
    ring: sanitizeRing(payload.ring),
    notes: sanitizeString(payload.notes, 2000),
    source: sanitizeString(payload.source || 'manual', 40),
    createdAt: now,
    updatedAt: now,
  };

  if (isGuestUid(uid)) {
    const store = readGuestStore(GUEST_WATCHLIST_KEY, {});
    const id = genGuestId('wl');
    store[id] = record;
    writeGuestStore(GUEST_WATCHLIST_KEY, GUEST_WATCHLIST_EVENT, store);
    return { id, ...record };
  }

  const database = ensureDb(uid);
  const listRef = ref(database, `users/${uid}/watchlist`);
  const newRef = push(listRef);
  await set(newRef, record);
  return { id: newRef.key, ...record };
}

export async function updateWatchlistItem(uid, itemId, updates) {
  if (!itemId) {
    throw new Error('Missing watchlist item ID.');
  }

  const patch = { updatedAt: Date.now() };
  if (updates.appName !== undefined) {
    const clean = sanitizeString(updates.appName, 160);
    if (!clean) throw new Error('Application name cannot be empty.');
    patch.appName = clean;
  }
  if (updates.processName !== undefined) {
    patch.processName = sanitizeString(updates.processName, 160);
  }
  if (updates.cveId !== undefined) {
    patch.cveId = sanitizeString(updates.cveId, 64);
  }
  if (updates.riskLevel !== undefined) {
    patch.riskLevel = sanitizeRisk(updates.riskLevel);
  }
  if (updates.status !== undefined) {
    patch.status = sanitizeStatus(updates.status);
  }
  if (updates.ring !== undefined) {
    patch.ring = sanitizeRing(updates.ring);
  }
  if (updates.notes !== undefined) {
    patch.notes = sanitizeString(updates.notes, 2000);
  }

  if (isGuestUid(uid)) {
    const store = readGuestStore(GUEST_WATCHLIST_KEY, {});
    if (store[itemId]) {
      store[itemId] = { ...store[itemId], ...patch };
      writeGuestStore(GUEST_WATCHLIST_KEY, GUEST_WATCHLIST_EVENT, store);
    }
    return patch;
  }

  const database = ensureDb(uid);
  const itemRef = ref(database, `users/${uid}/watchlist/${itemId}`);
  await update(itemRef, patch);
  return patch;
}

export async function deleteWatchlistItem(uid, itemId) {
  if (!itemId) {
    throw new Error('Missing watchlist item ID.');
  }
  if (isGuestUid(uid)) {
    const store = readGuestStore(GUEST_WATCHLIST_KEY, {});
    delete store[itemId];
    writeGuestStore(GUEST_WATCHLIST_KEY, GUEST_WATCHLIST_EVENT, store);
    return;
  }

  const database = ensureDb(uid);
  const itemRef = ref(database, `users/${uid}/watchlist/${itemId}`);
  await remove(itemRef);
}

// =========================================================================
// CHAT THREADS & MESSAGES CRUD — users/{uid}/chats/{threadId}
// =========================================================================

export function subscribeChatThreads(uid, onData, onError) {
  if (isGuestUid(uid)) {
    const emit = () => {
      const val = readGuestStore(GUEST_CHATS_KEY, {});
      const threads = Object.entries(val)
        .map(([id, data]) => {
          const messageMap =
            data?.messages && typeof data.messages === 'object' ? data.messages : {};
          return {
            id,
            title: data?.title || 'Untitled Chat',
            createdAt: Number(data?.createdAt) || 0,
            updatedAt: Number(data?.updatedAt) || 0,
            messageCount: Object.keys(messageMap).length,
          };
        })
        .sort((a, b) => b.updatedAt - a.updatedAt);
      onData(threads);
    };
    const timer = window.setTimeout(emit, 0);
    const onChange = () => emit();
    window.addEventListener(GUEST_CHATS_EVENT, onChange);
    window.addEventListener('storage', onChange);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(GUEST_CHATS_EVENT, onChange);
      window.removeEventListener('storage', onChange);
    };
  }

  let database;
  try {
    database = ensureDb(uid);
  } catch (err) {
    onError?.(err);
    return () => {};
  }

  const threadsRef = ref(database, `users/${uid}/chats`);
  return onValue(
    threadsRef,
    (snapshot) => {
      const val = snapshot.val();
      if (!val || typeof val !== 'object') {
        onData([]);
        return;
      }
      const threads = Object.entries(val)
        .map(([id, data]) => {
          const messageMap =
            data?.messages && typeof data.messages === 'object' ? data.messages : {};
          const messageCount = Object.keys(messageMap).length;
          return {
            id,
            title: data?.title || 'Untitled Chat',
            createdAt: Number(data?.createdAt) || 0,
            updatedAt: Number(data?.updatedAt) || 0,
            messageCount,
          };
        })
        .sort((a, b) => b.updatedAt - a.updatedAt);
      onData(threads);
    },
    (err) => {
      onError?.(err);
    }
  );
}

export function subscribeChatMessages(uid, threadId, onData, onError) {
  if (isGuestUid(uid)) {
    const emit = () => {
      if (!threadId) {
        onData([]);
        return;
      }
      const store = readGuestStore(GUEST_CHATS_KEY, {});
      const messageMap = store[threadId]?.messages || {};
      const messages = Object.entries(messageMap)
        .map(([id, msg]) => ({
          id,
          role: msg?.role === 'assistant' ? 'assistant' : 'user',
          content: String(msg?.content || ''),
          model: msg?.model || '',
          createdAt: Number(msg?.createdAt) || 0,
        }))
        .sort((a, b) => a.createdAt - b.createdAt);
      onData(messages);
    };
    const timer = window.setTimeout(emit, 0);
    const onChange = () => emit();
    window.addEventListener(GUEST_CHATS_EVENT, onChange);
    window.addEventListener('storage', onChange);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(GUEST_CHATS_EVENT, onChange);
      window.removeEventListener('storage', onChange);
    };
  }

  let database;
  try {
    database = ensureDb(uid);
  } catch (err) {
    onError?.(err);
    return () => {};
  }

  if (!threadId) {
    onData([]);
    return () => {};
  }

  const messagesRef = ref(database, `users/${uid}/chats/${threadId}/messages`);
  return onValue(
    messagesRef,
    (snapshot) => {
      const val = snapshot.val();
      if (!val || typeof val !== 'object') {
        onData([]);
        return;
      }
      const messages = Object.entries(val)
        .map(([id, msg]) => ({
          id,
          role: msg?.role === 'assistant' ? 'assistant' : 'user',
          content: String(msg?.content || ''),
          model: msg?.model || '',
          createdAt: Number(msg?.createdAt) || 0,
        }))
        .sort((a, b) => a.createdAt - b.createdAt);
      onData(messages);
    },
    (err) => {
      onError?.(err);
    }
  );
}

export async function createChatThread(uid, title = 'New Observatory Chat') {
  const now = Date.now();
  const thread = {
    title: sanitizeString(title, 120) || 'New Observatory Chat',
    createdAt: now,
    updatedAt: now,
  };

  if (isGuestUid(uid)) {
    const store = readGuestStore(GUEST_CHATS_KEY, {});
    const id = genGuestId('chat');
    store[id] = { ...thread, messages: {} };
    writeGuestStore(GUEST_CHATS_KEY, GUEST_CHATS_EVENT, store);
    return { id, ...thread, messageCount: 0 };
  }

  const database = ensureDb(uid);
  const newRef = push(ref(database, `users/${uid}/chats`));
  await set(newRef, thread);
  return { id: newRef.key, ...thread, messageCount: 0 };
}

export async function updateChatThreadTitle(uid, threadId, title) {
  const cleanTitle = sanitizeString(title, 120);
  if (!cleanTitle) {
    throw new Error('Chat title cannot be empty.');
  }

  if (isGuestUid(uid)) {
    const store = readGuestStore(GUEST_CHATS_KEY, {});
    if (store[threadId]) {
      store[threadId].title = cleanTitle;
      store[threadId].updatedAt = Date.now();
      writeGuestStore(GUEST_CHATS_KEY, GUEST_CHATS_EVENT, store);
    }
    return;
  }

  const database = ensureDb(uid);
  await update(ref(database, `users/${uid}/chats/${threadId}`), {
    title: cleanTitle,
    updatedAt: Date.now(),
  });
}

export async function appendChatMessage(uid, threadId, { role, content, model = '' }) {
  const now = Date.now();
  const cleanContent = sanitizeString(content, 16000);
  if (!cleanContent) {
    throw new Error('Message content cannot be empty.');
  }

  const message = {
    role: role === 'assistant' ? 'assistant' : 'user',
    content: cleanContent,
    createdAt: now,
  };
  if (model) {
    message.model = sanitizeString(model, 80);
  }

  if (isGuestUid(uid)) {
    const store = readGuestStore(GUEST_CHATS_KEY, {});
    const id = genGuestId('msg');
    if (store[threadId]) {
      store[threadId].messages = store[threadId].messages || {};
      store[threadId].messages[id] = message;
      store[threadId].updatedAt = now;
      writeGuestStore(GUEST_CHATS_KEY, GUEST_CHATS_EVENT, store);
    }
    return { id, ...message };
  }

  const database = ensureDb(uid);
  const msgRef = push(ref(database, `users/${uid}/chats/${threadId}/messages`));
  await set(msgRef, message);
  await update(ref(database, `users/${uid}/chats/${threadId}`), {
    updatedAt: now,
  });

  return { id: msgRef.key, ...message };
}

export async function deleteChatThread(uid, threadId) {
  if (isGuestUid(uid)) {
    const store = readGuestStore(GUEST_CHATS_KEY, {});
    delete store[threadId];
    writeGuestStore(GUEST_CHATS_KEY, GUEST_CHATS_EVENT, store);
    return;
  }
  const database = ensureDb(uid);
  await remove(ref(database, `users/${uid}/chats/${threadId}`));
}

export async function deleteChatMessage(uid, threadId, messageId) {
  if (isGuestUid(uid)) {
    const store = readGuestStore(GUEST_CHATS_KEY, {});
    if (store[threadId]?.messages) {
      delete store[threadId].messages[messageId];
      writeGuestStore(GUEST_CHATS_KEY, GUEST_CHATS_EVENT, store);
    }
    return;
  }
  const database = ensureDb(uid);
  await remove(ref(database, `users/${uid}/chats/${threadId}/messages/${messageId}`));
}

export async function fetchWatchlistSnapshot(uid) {
  if (isGuestUid(uid)) {
    const val = readGuestStore(GUEST_WATCHLIST_KEY, {});
    return Object.entries(val).map(([id, item]) => ({ id, ...item }));
  }
  const database = ensureDb(uid);
  const snap = await get(ref(database, `users/${uid}/watchlist`));
  const val = snap.val();
  if (!val || typeof val !== 'object') return [];
  return Object.entries(val).map(([id, item]) => ({ id, ...item }));
}
