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
  const [loading, setLoading] = useState(Boolean(isFirebaseConfigured));
  const [authError, setAuthError] = useState('');

  useEffect(() => {
    if (!isFirebaseConfigured || !auth) {
      return undefined;
    }

    const unsubscribe = onAuthStateChanged(
      auth,
      (firebaseUser) => {
        setUser(firebaseUser || null);
        setLoading(false);
      },
      () => {
        setUser(null);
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
      return cred.user;
    } catch (err) {
      const msg = formatAuthError(err);
      setAuthError(msg);
      throw new Error(msg);
    }
  }, [ensureAuthReady]);

  const logout = useCallback(async () => {
    if (!auth) return;
    setAuthError('');
    await signOut(auth);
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
    clearError,
    signInWithEmail,
    signUpWithEmail,
    signInWithGoogle,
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
