'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import { auth, googleProvider, isFirebaseConfigured } from '../lib/firebase';

const AuthContext = createContext(null);
const GUEST_STORAGE_KEY = 'observatory-guest-session';
export const GUEST_UID = 'guest';

function createGuestUser() {
  return {
    uid: GUEST_UID,
    displayName: 'Guest Operator',
    email: '',
    isAnonymous: true,
    isGuest: true,
  };
}

function hasSavedGuestSession() {
  if (typeof window === 'undefined') return false;
  try {
    return window.sessionStorage.getItem(GUEST_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function saveGuestSession(active) {
  if (typeof window === 'undefined') return;
  try {
    if (active) {
      window.sessionStorage.setItem(GUEST_STORAGE_KEY, '1');
    } else {
      window.sessionStorage.removeItem(GUEST_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota / privacy mode restrictions
  }
}

function formatAuthError(err) {
  const code = err?.code || '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists.';
    case 'auth/weak-password':
      return 'Password should be at least 6 characters long.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in popup was closed before completing.';
    case 'auth/popup-blocked':
      return 'Sign-in popup was blocked by your browser. Please allow popups and try again.';
    case 'auth/unauthorized-domain':
      return 'This domain is not authorized in Firebase Auth. Add it under Authentication → Settings → Authorized domains.';
    case 'auth/operation-not-allowed':
      return 'This sign-in provider is not enabled yet in Firebase Console → Authentication → Sign-in method.';
    case 'auth/network-request-failed':
      return 'Network error while contacting Firebase. Check your connection.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    default:
      return err?.message || 'Authentication failed. Please try again.';
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState('');

  useEffect(() => {
    if (!isFirebaseConfigured || !auth) {
      const timer = window.setTimeout(() => {
        setUser(hasSavedGuestSession() ? createGuestUser() : null);
        setLoading(false);
      }, 0);
      return () => window.clearTimeout(timer);
    }

    const unsubscribe = onAuthStateChanged(
      auth,
      (firebaseUser) => {
        if (firebaseUser) {
          saveGuestSession(false);
          setUser(firebaseUser);
        } else {
          setUser(hasSavedGuestSession() ? createGuestUser() : null);
        }
        setLoading(false);
      },
      () => {
        setUser(hasSavedGuestSession() ? createGuestUser() : null);
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, []);

  const clearError = useCallback(() => setAuthError(''), []);

  const ensureAuthReady = useCallback(() => {
    if (!isFirebaseConfigured || !auth) {
      const msg =
        'Firebase is not configured. Add NEXT_PUBLIC_FIREBASE_* values to Observatory-frontend/.env.local.';
      setAuthError(msg);
      throw new Error(msg);
    }
  }, []);

  const signInWithEmail = useCallback(
    async (email, password) => {
      ensureAuthReady();
      setAuthError('');
      try {
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
        saveGuestSession(false);
        return cred.user;
      } catch (err) {
        const msg = formatAuthError(err);
        setAuthError(msg);
        throw new Error(msg);
      }
    },
    [ensureAuthReady]
  );

  const signUpWithEmail = useCallback(
    async (email, password, displayName = '') => {
      ensureAuthReady();
      setAuthError('');
      try {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        const cleanName = displayName.trim();
        if (cleanName) {
          await updateProfile(cred.user, { displayName: cleanName });
          await cred.user.reload();
          setUser(auth.currentUser || cred.user);
        }
        saveGuestSession(false);
        return cred.user;
      } catch (err) {
        const msg = formatAuthError(err);
        setAuthError(msg);
        throw new Error(msg);
      }
    },
    [ensureAuthReady]
  );

  const signInWithGoogle = useCallback(async () => {
    ensureAuthReady();
    setAuthError('');
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      saveGuestSession(false);
      return cred.user;
    } catch (err) {
      const msg = formatAuthError(err);
      setAuthError(msg);
      throw new Error(msg);
    }
  }, [ensureAuthReady]);

  const signInAsGuest = useCallback(() => {
    setAuthError('');
    saveGuestSession(true);
    const guestUser = createGuestUser();
    setUser(guestUser);
    setLoading(false);
    return guestUser;
  }, []);

  const logout = useCallback(async () => {
    setAuthError('');
    saveGuestSession(false);
    setUser(null);
    if (auth?.currentUser) {
      await signOut(auth);
    }
  }, []);

  const getIdToken = useCallback(async () => {
    if (!auth?.currentUser) return '';
    return auth.currentUser.getIdToken();
  }, []);

  const value = {
    user,
    loading,
    authError,
    isFirebaseConfigured,
    isGuest: Boolean(user?.isGuest),
    clearError,
    signInWithEmail,
    signUpWithEmail,
    signInWithGoogle,
    signInAsGuest,
    logout,
    getIdToken,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
