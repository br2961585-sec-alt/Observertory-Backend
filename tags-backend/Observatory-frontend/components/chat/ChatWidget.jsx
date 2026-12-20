'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Bot } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

/**
 * Floating quick-jump button to the Observatory AI Chatbot from authenticated pages.
 */
export default function ChatWidget() {
  const pathname = usePathname();
  const { user } = useAuth();

  if (!user) return null;
  if (
    pathname?.startsWith('/chat') ||
    pathname?.startsWith('/login') ||
    pathname?.startsWith('/register')
  ) {
    return null;
  }

  return (
    <Link
      href="/chat"
      title="Open Observatory AI Chatbot"
      aria-label="Open Observatory AI Chatbot"
      className="fixed bottom-5 right-5 z-30 inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-[var(--accent-orange)] text-white border-2 border-[var(--border-color)] shadow-[3px_3px_0px_var(--shadow-color)] hover:bg-[var(--accent-orange-hover)] hover:-translate-y-0.5 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all font-mono text-xs font-extrabold uppercase tracking-wider"
    >
      <Bot className="w-4 h-4" />
      <span className="hidden sm:inline">Ask AI</span>
    </Link>
  );
}
