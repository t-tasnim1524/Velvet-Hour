import React from 'react';
import { LoadingState } from '@/components/ui/States';

export default function AppSectionLoading() {
  return (
    <div className="py-12">
      <LoadingState label="Opening your shared sanctuary..." />
    </div>
  );
}
