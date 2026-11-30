import React from 'react';
import {
  getSignedUrlForPath,
  requireCouplePageContext,
} from '@/lib/couple-context';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { JourneyClient } from '@/components/journey/JourneyClient';
import type { JourneyLocation, JourneyMilestone } from '@/types/database';

export default async function JourneyPage() {
  const ctx = await requireCouplePageContext();
  const supabase = await createServerSupabaseClient();

  const [{ data: locs }, { data: miles }] = await Promise.all([
    supabase
      .from('journey_locations')
      .select('*')
      .eq('couple_space_id', ctx.space.id)
      .order('visit_date', { ascending: false }),
    supabase
      .from('journey_milestones')
      .select('*')
      .eq('couple_space_id', ctx.space.id)
      .order('milestone_date', { ascending: true }),
  ]);

  const initialLocations: JourneyLocation[] = await Promise.all(
    ((locs as JourneyLocation[]) ?? []).map(async (loc) => {
      const paths = Array.isArray(loc.photo_paths) ? loc.photo_paths : [];
      const signed = await Promise.all(
        paths.map((p) => getSignedUrlForPath('memory-photos', p))
      );
      return {
        ...loc,
        signed_photos: signed.filter((u): u is string => Boolean(u)),
      };
    })
  );

  return (
    <JourneyClient
      spaceId={ctx.space.id}
      userId={ctx.userId}
      initialLocations={initialLocations}
      initialMilestones={(miles as JourneyMilestone[]) ?? []}
    />
  );
}
