'use client';

import React from 'react';
import { ErrorState } from '@/components/ui/States';

export default function AppErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="py-12 max-w-2xl mx-auto">
      <ErrorState
        message={
          error.message ||
          'Something interrupted loading your Couple Space. Please try again.'
        }
        onRetry={() => reset()}
      />
    </div>
  );
}
