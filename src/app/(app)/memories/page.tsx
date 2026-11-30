import React from 'react';
import {
  getSignedUrlForPath,
  requireCouplePageContext,
} from '@/lib/couple-context';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { MemoryBookClient } from '@/components/memories/MemoryBookClient';
import type { Memory, MemoryPhoto } from '@/types/database';

export default async function MemoriesPage() {
  const ctx = await requireCouplePageContext();
  const supabase = await createServerSupabaseClient();

  const { data } = await supabase
    .from('memories')
    .select('*, memory_photos(*)')
    .eq('couple_space_id', ctx.space.id)
    .order('memory_date', { ascending: false });

  const initialMemories: Memory[] = await Promise.all(
    ((data as Array<Memory & { memory_photos?: MemoryPhoto[] }>) ?? []).map(
      async (m) => {
        const sortedPhotos = [...(m.memory_photos ?? [])].sort(
          (a, b) => a.sort_order - b.sort_order
        );
        const signedPhotos = await Promise.all(
          sortedPhotos.map(async (p) => {
            const url = await getSignedUrlForPath(
              'memory-photos',
              p.storage_path
            );
            return { ...p, signed_url: url ?? undefined };
          })
        );
        return { ...m, photos: signedPhotos };
      }
    )
  );

  return (
    <MemoryBookClient
      spaceId={ctx.space.id}
      userId={ctx.userId}
      initialMemories={initialMemories}
    />
  );
}
