'use client';

import { useEffect } from 'react';
import { X } from 'lucide-react';
import { cn } from '../../lib/utils';
import Button from './Button';

/**
 * Reusable Neo-Brutalist Modal / Dialog Overlay
 */
export default function Modal({
  isOpen,
  onClose,
  title,
  subtitle,
  children,
  maxWidth = 'max-w-lg', // 'max-w-sm' | 'max-w-md' | 'max-w-lg' | 'max-w-xl' | 'max-w-2xl'
  className = '',
  footer,
}) {
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose?.();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/70 backdrop-blur-xs transition-opacity"
        onClick={onClose}
      />

      {/* Modal Dialog Content */}
      <div
        role="dialog"
        aria-modal="true"
        className={cn(
          'relative w-full bg-[var(--card-bg)] border-2 border-[var(--border-color)] rounded-2xl shadow-[6px_6px_0px_var(--shadow-color)] overflow-hidden z-10 animate-in fade-in zoom-in-95 duration-150',
          maxWidth,
          className
        )}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b-2 border-[var(--border-color)] flex items-center justify-between bg-[var(--surface-subtle)]">
          <div>
            {title && (
              <h2 className="font-extrabold text-[var(--foreground)] text-base tracking-wider uppercase">
                {title}
              </h2>
            )}
            {subtitle && (
              <p className="text-xs font-mono text-[var(--subtle-text)] mt-0.5">{subtitle}</p>
            )}
          </div>

          <Button
            variant="secondary"
            size="icon"
            onClick={onClose}
            aria-label="Close dialog"
            className="w-8 h-8 rounded-full"
          >
            <X className="w-4 h-4" />
          </Button>
        </div>

        {/* Body */}
        <div className="p-6 max-h-[75vh] overflow-y-auto">{children}</div>

        {/* Optional Footer */}
        {footer && (
          <div className="px-6 py-3.5 border-t-2 border-[var(--border-color)] bg-[var(--surface-subtle)] flex items-center justify-end gap-2.5">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
