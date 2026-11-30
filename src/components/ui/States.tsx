import React from 'react';
import { Sparkles, AlertTriangle } from 'lucide-react';

export function LoadingState({ label = 'Gathering your moments...' }: { label?: string }) {
  return (
    <div className="rounded-xl bg-surface-container/90 border border-champagne/35 p-10 flex flex-col items-center justify-center text-center gap-3 shadow-sm">
      <div className="w-10 h-10 rounded-full border-2 border-champagne/35 border-t-champagne animate-spin" />
      <p className="font-quote italic text-quote-md text-gold-accent">{label}</p>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="rounded-xl bg-surface-container/85 backdrop-blur-md border border-champagne/35 p-10 flex flex-col items-center justify-center text-center gap-4 shadow-sm">
      <div className="w-14 h-14 rounded-full bg-velvet-red/40 border border-champagne/45 flex items-center justify-center text-champagne">
        {icon ?? <Sparkles className="w-6 h-6" />}
      </div>
      <div className="flex flex-col gap-1 max-w-md">
        <h3 className="font-headline text-headline-md text-heading">
          {title}
        </h3>
        <p className="font-body text-body-md text-on-surface-variant">
          {description}
        </p>
      </div>
      {action && <div className="pt-2">{action}</div>}
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="rounded-xl bg-error/10 border border-error/35 p-6 flex flex-col sm:flex-row items-center justify-between gap-4">
      <div className="flex items-center gap-3">
        <AlertTriangle className="w-5 h-5 text-error shrink-0" />
        <p className="font-body text-body-md text-on-surface">{message}</p>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="rounded-full bg-surface-container border border-champagne/45 px-4 py-1.5 font-label text-label-md text-heading hover:border-champagne"
        >
          Try Again
        </button>
      )}
    </div>
  );
}
