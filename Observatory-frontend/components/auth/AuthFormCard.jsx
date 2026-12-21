'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Mail, Lock, User, Radio, AlertTriangle, ArrowRight, UserCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import Navbar from '../layout/Navbar';
import Card from '../ui/Card';
import Input from '../ui/Input';
import Button from '../ui/Button';
import Badge from '../ui/Badge';

function GoogleGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.3 0 6.08-1.09 8.11-2.96l-3.88-3.05c-1.1.74-2.51 1.18-4.23 1.18-3.26 0-6.02-2.2-7-5.16H1.01v3.14C3.05 21.2 7.24 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5 14.01c-.25-.74-.39-1.54-.39-2.36 0-.82.14-1.62.39-2.36V6.15H1.01C.37 7.43 0 8.88 0 11.65s.37 4.22 1.01 5.5l3.99-3.14z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.24 0 3.05 2.8 1.01 6.86L5 10c.98-2.96 3.74-5.25 7-5.25z"
      />
    </svg>
  );
}

function safeNextPath(raw) {
  if (!raw || typeof raw !== 'string') return '/dashboard';
  if (!raw.startsWith('/') || raw.startsWith('//')) return '/dashboard';
  return raw;
}

function AuthFormInner({ mode = 'login' }) {
  const isRegister = mode === 'register';
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = safeNextPath(searchParams.get('next'));

  const {
    user,
    loading,
    authError,
    isFirebaseConfigured,
    clearError,
    signInWithEmail,
    signUpWithEmail,
    signInWithGoogle,
    signInAsGuest,
  } = useAuth();

  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [localError, setLocalError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    clearError();
  }, [clearError, mode]);

  useEffect(() => {
    if (!loading && user) {
      router.replace(nextPath);
    }
  }, [loading, user, router, nextPath]);

  const activeError = localError || authError;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLocalError('');
    clearError();

    if (!email.trim() || !password) {
      setLocalError('Please enter both your email and password.');
      return;
    }

    if (isRegister) {
      if (password.length < 6) {
        setLocalError('Password must be at least 6 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setLocalError('Passwords do not match.');
        return;
      }
    }

    setSubmitting(true);
    try {
      if (isRegister) {
        await signUpWithEmail(email, password, displayName);
      } else {
        await signInWithEmail(email, password);
      }
      router.replace(nextPath);
    } catch {
      // Error surfaced via authError
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setLocalError('');
    clearError();
    setSubmitting(true);
    try {
      await signInWithGoogle();
      router.replace(nextPath);
    } catch {
      // Error surfaced via authError
    } finally {
      setSubmitting(false);
    }
  };

  const handleGuestSignIn = () => {
    setLocalError('');
    clearError();
    signInAsGuest();
    router.replace(nextPath);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[var(--background)] text-[var(--foreground)]">
      <Navbar />

      <main className="flex-1 dot-grid flex items-center justify-center p-4 sm:p-6 md:p-10">
        <div className="w-full max-w-md space-y-5">
          <div className="text-center space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border-2 border-[var(--border-color)] bg-[var(--card-bg)] shadow-[2px_2px_0px_var(--shadow-color)]">
              <Radio className="w-3.5 h-3.5 text-[var(--accent-orange)]" />
              <span className="text-[11px] font-mono font-bold uppercase tracking-wider">
                Observatory // Access Gate
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black uppercase tracking-tight">
              {isRegister ? 'Create Account' : 'Sign In'}
            </h1>
            <p className="text-xs font-mono text-[var(--muted-text)]">
              {isRegister
                ? 'Provision your per-user watchlist, advisories, and AI chat workspace.'
                : 'Authenticate to open your sunburst dashboard, watchlist, and AI assistant.'}
            </p>
          </div>

          <Card
            variant="elevated"
            title={isRegister ? 'Register Operator' : 'Operator Sign In'}
            subtitle="Firebase Authentication · Email & Google"
            badge={
              <Badge variant="dark" size="sm">
                V2.0
              </Badge>
            }
          >
            {!isFirebaseConfigured && (
              <div className="mb-4 p-3 rounded-xl border-2 border-amber-500/60 bg-amber-500/10 text-[11px] font-mono flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                <span>
                  Firebase environment variables are missing. Add{' '}
                  <code>NEXT_PUBLIC_FIREBASE_*</code> keys to{' '}
                  <code>Observatory-frontend/.env.local</code> and restart the dev server.
                </span>
              </div>
            )}

            {activeError && (
              <div className="mb-4 p-3 rounded-xl border-2 border-red-500/60 bg-red-500/10 text-xs font-mono text-[var(--status-danger)] flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{activeError}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {isRegister && (
                <Input
                  label="Display Name"
                  placeholder="Jeevan Almelkar"
                  icon={User}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  disabled={submitting}
                  autoComplete="name"
                />
              )}

              <Input
                label="Email Address"
                type="email"
                placeholder="operator@observatory.dev"
                icon={Mail}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={submitting}
                required
                autoComplete="email"
              />

              <Input
                label="Password"
                type="password"
                placeholder="••••••••"
                icon={Lock}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={submitting}
                required
                autoComplete={isRegister ? 'new-password' : 'current-password'}
                helperText={isRegister ? 'Minimum 6 characters.' : undefined}
              />

              {isRegister && (
                <Input
                  label="Confirm Password"
                  type="password"
                  placeholder="••••••••"
                  icon={Lock}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  disabled={submitting}
                  required
                  autoComplete="new-password"
                />
              )}

              <Button
                type="submit"
                variant="primary"
                size="lg"
                disabled={submitting || !isFirebaseConfigured}
                className="w-full"
              >
                {submitting
                  ? isRegister
                    ? 'Creating Account...'
                    : 'Signing In...'
                  : isRegister
                  ? 'Create Account'
                  : 'Sign In'}
                {!submitting && <ArrowRight className="w-4 h-4" />}
              </Button>
            </form>

            <div className="my-5 flex items-center gap-3">
              <div className="flex-1 h-[2px] bg-[var(--border-subtle)]" />
              <span className="text-[10px] font-mono font-bold uppercase text-[var(--subtle-text)]">
                OR
              </span>
              <div className="flex-1 h-[2px] bg-[var(--border-subtle)]" />
            </div>

            <Button
              type="button"
              variant="secondary"
              size="lg"
              disabled={submitting || !isFirebaseConfigured}
              onClick={handleGoogleSignIn}
              className="w-full"
            >
              <GoogleGlyph />
              Continue with Google
            </Button>

            <div className="mt-3 space-y-1.5">
              <Button
                type="button"
                variant="secondary"
                size="lg"
                disabled={submitting}
                onClick={handleGuestSignIn}
                icon={UserCheck}
                className="w-full border-dashed"
              >
                Continue as Guest (Testing Mode)
              </Button>
              <p className="text-[10px] font-mono text-center text-[var(--subtle-text)]">
                No credentials required — test Dashboard, Sunburst Radar, Details, Advisories &amp; local Watchlist.
              </p>
            </div>

            <div className="mt-5 pt-4 border-t-2 border-[var(--border-subtle)] text-center text-xs font-mono text-[var(--muted-text)]">
              {isRegister ? (
                <>
                  Already have an account?{' '}
                  <Link
                    href={`/login${nextPath !== '/dashboard' ? `?next=${encodeURIComponent(nextPath)}` : ''}`}
                    className="font-bold text-[var(--accent-orange)] hover:underline"
                  >
                    Sign in
                  </Link>
                </>
              ) : (
                <>
                  Need an account?{' '}
                  <Link
                    href={`/register${nextPath !== '/dashboard' ? `?next=${encodeURIComponent(nextPath)}` : ''}`}
                    className="font-bold text-[var(--accent-orange)] hover:underline"
                  >
                    Create one
                  </Link>
                </>
              )}
            </div>
          </Card>
        </div>
      </main>
    </div>
  );
}

export default function AuthFormCard({ mode = 'login' }) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[var(--background)] font-mono text-xs text-[var(--muted-text)]">
          Loading authentication...
        </div>
      }
    >
      <AuthFormInner mode={mode} />
    </Suspense>
  );
}
