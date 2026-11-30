'use client';

import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  maxWidthClass?: string;
  children: React.ReactNode;
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  maxWidthClass = 'max-w-2xl',
  children,
}: ModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          className={`fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 overflow-y-auto ${
            open ? 'pointer-events-auto' : 'pointer-events-none'
          }`}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.08 } }}
            onClick={open ? onClose : undefined}
            className="fixed inset-0 bg-dark-wine/75"
          />
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.99, transition: { duration: 0.08 } }}
            transition={{ duration: 0.11, ease: [0.2, 0, 0, 1] }}
            className={`relative z-10 w-full ${maxWidthClass} max-h-[90vh] overflow-y-auto rounded-xl bg-surface-container border border-champagne/45 p-6 sm:p-8 shadow-2xl shadow-deep-burgundy/25 text-on-surface`}
          >
            {(title || subtitle) && (
              <div className="flex items-start justify-between gap-4 pb-4 mb-5 border-b border-outline-variant/60">
                <div>
                  {subtitle && (
                    <p className="font-quote italic text-quote-md text-rose-accent">
                      {subtitle}
                    </p>
                  )}
                  {title && (
                    <h2 className="font-headline text-headline-md text-heading">
                      {title}
                    </h2>
                  )}
                </div>
                <button
                  type="button"
                  aria-label="Close modal"
                  onClick={onClose}
                  className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-surface-container-low border border-champagne/45 text-heading hover:bg-muted-teal hover:text-warm-ivory hover:border-muted-teal active:scale-95 transition-colors duration-150 touch-manipulation shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
