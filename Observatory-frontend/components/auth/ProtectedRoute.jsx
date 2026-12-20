'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '../../context/AuthContext';
import LoadingState from '../ui/LoadingState';

/**
 * Client-side route guard that redirects unauthenticated users to /login.
 */
export default function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (!loading && !user) {
      const next = pathname && pathname !== '/login' ? `?next=${encodeURIComponent(pathname)}` : '';
      router.replace(`/login${next}`);
    }
  }, [loading, user, router, pathname]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-[var(--background)] dot-grid">
        <div className="max-w-md w-full">
          <LoadingState
            message="VERIFYING SESSION..."
            subtext="Checking Firebase authentication state..."
          />
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-[var(--background)] dot-grid">
        <div className="max-w-md w-full">
          <LoadingState
            message="REDIRECTING TO SIGN IN..."
            subtext="Authentication required for this Observatory workspace."
          />
        </div>
      </div>
    );
  }

  return children;
}
