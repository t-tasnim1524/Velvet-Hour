import React from 'react';
import {
  getSignedUrlForPath,
  requireCouplePageContext,
} from '@/lib/couple-context';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { DreamMapClient } from '@/components/dream-map/DreamMapClient';
import type { DreamDestination } from '@/types/database';

export const dynamic = 'force-dynamic';

export default async function DreamMapPage() {
  const ctx = await requireCouplePageContext();
  const supabase = await createServerSupabaseClient();

  const { data } = await supabase
    .from('dream_destinations')
    .select('*')
    .eq('couple_space_id', ctx.space.id)
    .order('created_at', { ascending: false });

  const initialDestinations: DreamDestination[] = await Promise.all(
    ((data as DreamDestination[]) ?? []).map(async (dest) => {
      const signed = dest.image_path
        ? await getSignedUrlForPath(
            'dream-destination-images',
            dest.image_path
          )
        : null;
      return {
        ...dest,
        signed_image_url: signed ?? undefined,
      };
    })
  );

  return (
    <DreamMapClient
      spaceId={ctx.space.id}
      userId={ctx.userId}
      initialDestinations={initialDestinations}
    />
  );
}
