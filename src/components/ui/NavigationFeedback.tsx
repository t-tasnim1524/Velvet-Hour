'use client';

import React, { Suspense, useEffect, useRef, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';

function RouteSettledObserver({ onSettled }: { onSettled: () => void }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const searchKey = searchParams.toString();

  useEffect(() => {
    onSettled();
  }, [pathname, searchKey, onSettled]);

  return null;
}

export function NavigationFeedback() {
  const [navigating, setNavigating] = useState(false);
  const pendingElRef = useRef<HTMLElement | null>(null);
  const safetyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearPending = React.useCallback(() => {
    setNavigating(false);
    if (pendingElRef.current) {
      pendingElRef.current.removeAttribute('data-nav-pending');
      pendingElRef.current = null;
    }
    if (safetyTimerRef.current) {
      clearTimeout(safetyTimerRef.current);
      safetyTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    function handleDocumentClick(e: MouseEvent) {
      if (e.defaultPrevented || e.button !== 0) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;

      const target = e.target as HTMLElement | null;
      const anchor = target?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!anchor) return;
      if (anchor.target === '_blank' || anchor.hasAttribute('download')) return;

      const rawHref = anchor.getAttribute('href') || '';
      if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('mailto:')) {
        return;
      }

      try {
        const nextUrl = new URL(anchor.href, window.location.href);
        if (nextUrl.origin !== window.location.origin) return;
        if (
          nextUrl.pathname === window.location.pathname &&
          nextUrl.search === window.location.search
        ) {
          return;
        }
      } catch {
        return;
      }

      if (pendingElRef.current && pendingElRef.current !== anchor) {
        pendingElRef.current.removeAttribute('data-nav-pending');
      }
      anchor.setAttribute('data-nav-pending', 'true');
      pendingElRef.current = anchor;
      setNavigating(true);

      if (safetyTimerRef.current) clearTimeout(safetyTimerRef.current);
      safetyTimerRef.current = setTimeout(clearPending, 8000);
    }

    document.addEventListener('click', handleDocumentClick, {
      capture: true,
      passive: true,
    });
    return () => {
      document.removeEventListener('click', handleDocumentClick, {
        capture: true,
      });
      if (safetyTimerRef.current) clearTimeout(safetyTimerRef.current);
    };
  }, [clearPending]);

  return (
    <>
      <Suspense fallback={null}>
        <RouteSettledObserver onSettled={clearPending} />
      </Suspense>
      {navigating && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed top-0 left-0 right-0 z-[120] h-[2.5px] bg-champagne/25 overflow-hidden"
        >
          <div className="h-full w-1/2 bg-gradient-to-r from-champagne via-soft-ivory to-champagne animate-pulse rounded-r-full" />
        </div>
      )}
    </>
  );
}
