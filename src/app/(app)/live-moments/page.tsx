import React, { Suspense } from 'react';
import {
  getSignedUrlForPath,
  requireCouplePageContext,
} from '@/lib/couple-context';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { LoadingState } from '@/components/ui/States';
import { LiveMomentsClient } from '@/components/live-moments/LiveMomentsClient';
import type {
  CoupleMember,
  LiveMoment,
  LiveMomentPreference,
  LiveMomentPrompt,
} from '@/types/database';

export const dynamic = 'force-dynamic';

export default async function LiveMomentsPage() {
  const ctx = await requireCouplePageContext();
  const supabase = await createServerSupabaseClient();

  const [
    { data: momentsData },
    { data: promptsData },
    { data: prefsData },
    { data: membersData },
  ] = await Promise.all([
    supabase
      .from('live_moments')
      .select('*')
      .eq('couple_space_id', ctx.space.id)
      .order('created_at', { ascending: false })
      .limit(60),
    supabase
      .from('live_moment_prompts')
      .select('*')
      .eq('couple_space_id', ctx.space.id)
      .order('hour_slot', { ascending: false })
      .limit(48),
    supabase
      .from('live_moment_preferences')
      .select('*')
      .eq('couple_space_id', ctx.space.id),
    supabase
      .from('couple_members')
      .select('*')
      .eq('couple_space_id', ctx.space.id),
  ]);

  const initialMoments: LiveMoment[] = await Promise.all(
    ((momentsData as LiveMoment[]) ?? []).map(async (moment) => {
      const signed = await getSignedUrlForPath(
        'live-moments',
        moment.storage_path
      );
      return {
        ...moment,
        signed_url: signed ?? undefined,
      };
    })
  );

  const members = (membersData as CoupleMember[]) ?? [];
  const partnerMember =
    members.find((m) => m.user_id !== ctx.userId) ?? null;
  const isP1 = ctx.membership.role === 'partner_1';
  const currentUserName =
    ctx.userFullName ||
    (isP1 ? ctx.space.partner1_name : ctx.space.partner2_name) ||
    'You';
  const partnerName =
    (isP1 ? ctx.space.partner2_name : ctx.space.partner1_name) || 'Alinur';

  return (
    <Suspense fallback={<LoadingState label="Opening Live Moments..." />}>
      <LiveMomentsClient
        spaceId={ctx.space.id}
        currentUserId={ctx.userId}
        currentUserName={currentUserName}
        partnerUserId={partnerMember?.user_id ?? null}
        partnerName={partnerName}
        initialMoments={initialMoments}
        initialPrompts={(promptsData as LiveMomentPrompt[]) ?? []}
        initialPreferences={(prefsData as LiveMomentPreference[]) ?? []}
      />
    </Suspense>
  );
}
