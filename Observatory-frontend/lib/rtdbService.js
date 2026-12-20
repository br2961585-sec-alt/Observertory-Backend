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
// WATCHLIST CRUD — users/{uid}/watchlist/{itemId}
// =========================================================================

export function subscribeWatchlist(uid, onData, onError) {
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
  const database = ensureDb(uid);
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

  const listRef = ref(database, `users/${uid}/watchlist`);
  const newRef = push(listRef);
  await set(newRef, record);
  return { id: newRef.key, ...record };
}

export async function updateWatchlistItem(uid, itemId, updates) {
  const database = ensureDb(uid);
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

  const itemRef = ref(database, `users/${uid}/watchlist/${itemId}`);
  await update(itemRef, patch);
  return patch;
}

export async function deleteWatchlistItem(uid, itemId) {
  const database = ensureDb(uid);
  if (!itemId) {
    throw new Error('Missing watchlist item ID.');
  }
  const itemRef = ref(database, `users/${uid}/watchlist/${itemId}`);
  await remove(itemRef);
}

// =========================================================================
// CHAT THREADS & MESSAGES CRUD — users/{uid}/chats/{threadId}
// =========================================================================

export function subscribeChatThreads(uid, onData, onError) {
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
  const database = ensureDb(uid);
  const now = Date.now();
  const thread = {
    title: sanitizeString(title, 120) || 'New Observatory Chat',
    createdAt: now,
    updatedAt: now,
  };
  const newRef = push(ref(database, `users/${uid}/chats`));
  await set(newRef, thread);
  return { id: newRef.key, ...thread, messageCount: 0 };
}

export async function updateChatThreadTitle(uid, threadId, title) {
  const database = ensureDb(uid);
  const cleanTitle = sanitizeString(title, 120);
  if (!cleanTitle) {
    throw new Error('Chat title cannot be empty.');
  }
  await update(ref(database, `users/${uid}/chats/${threadId}`), {
    title: cleanTitle,
    updatedAt: Date.now(),
  });
}

export async function appendChatMessage(uid, threadId, { role, content, model = '' }) {
  const database = ensureDb(uid);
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

  const msgRef = push(ref(database, `users/${uid}/chats/${threadId}/messages`));
  await set(msgRef, message);
  await update(ref(database, `users/${uid}/chats/${threadId}`), {
    updatedAt: now,
  });

  return { id: msgRef.key, ...message };
}

export async function deleteChatThread(uid, threadId) {
  const database = ensureDb(uid);
  await remove(ref(database, `users/${uid}/chats/${threadId}`));
}

export async function deleteChatMessage(uid, threadId, messageId) {
  const database = ensureDb(uid);
  await remove(ref(database, `users/${uid}/chats/${threadId}/messages/${messageId}`));
}

export async function fetchWatchlistSnapshot(uid) {
  const database = ensureDb(uid);
  const snap = await get(ref(database, `users/${uid}/watchlist`));
  const val = snap.val();
  if (!val || typeof val !== 'object') return [];
  return Object.entries(val).map(([id, item]) => ({ id, ...item }));
}
