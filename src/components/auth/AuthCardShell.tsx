import React from 'react';
import Link from 'next/link';
import { VelvetHourLogo } from '@/components/brand/VelvetHourLogo';
import { AmbientGlows } from '@/components/brand/AmbientGlows';

export function AuthCardShell({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <div className="min-h-screen flex flex-col justify-center items-center px-4 py-10 bg-surface relative overflow-x-hidden">
      <AmbientGlows />

      <div className="relative z-10 w-full max-w-md flex flex-col gap-6">
        <Link
          href="/"
          className="flex items-center justify-center gap-3 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-champagne rounded"
        >
          <VelvetHourLogo size={40} className="text-champagne shrink-0" />
          <div className="flex flex-col">
            <span className="font-headline text-headline-md text-heading leading-tight">
              Velvet Hour
            </span>
            <span className="font-quote italic text-body-sm text-rose-accent leading-tight">
              Every moment has a place in our story.
            </span>
          </div>
        </Link>

        <div className="rounded-xl bg-surface-container/95 backdrop-blur-md border border-champagne/45 p-6 sm:p-8 shadow-2xl shadow-deep-burgundy/10 flex flex-col gap-6">
          <div className="flex flex-col gap-1 text-center">
            <h1 className="font-display text-headline-lg-mobile sm:text-headline-lg text-heading">
              {title}
            </h1>
            <p className="font-quote italic text-quote-md text-gold-accent">
              {subtitle}
            </p>
          </div>

          {children}

          {footer && (
            <div className="pt-4 border-t border-outline-variant/60 text-center">
              {footer}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
