import React from 'react';
import { requireCoupleContext } from '@/lib/couple-context';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { OurSpaceClient } from '@/components/our-space/OurSpaceClient';
import type { CoupleInvitation } from '@/types/database';

export default async function OurSpacePage() {
  const ctx = await requireCoupleContext();
  const supabase = await createServerSupabaseClient();
  const spaceId = ctx.space.id;

  const [
    { data: invData },
    { count: memoriesCount },
    { count: lettersCount },
    { count: locationsCount },
    { count: datePlansCount },
    { count: quizzesCount },
  ] = await Promise.all([
    supabase
      .from('couple_invitations')
      .select(
        'id, couple_space_id, invited_by, invite_code, status, expires_at, accepted_by, accepted_at, created_at, updated_at'
      )
      .eq('couple_space_id', spaceId)
      .eq('status', 'pending')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from('memories')
      .select('id', { count: 'exact', head: true })
      .eq('couple_space_id', spaceId),
    supabase
      .from('letters')
      .select('id', { count: 'exact', head: true })
      .eq('couple_space_id', spaceId),
    supabase
      .from('journey_locations')
      .select('id', { count: 'exact', head: true })
      .eq('couple_space_id', spaceId),
    supabase
      .from('date_plans')
      .select('id', { count: 'exact', head: true })
      .eq('couple_space_id', spaceId),
    supabase
      .from('quizzes')
      .select('id', { count: 'exact', head: true })
      .eq('couple_space_id', spaceId),
  ]);

  return (
    <OurSpaceClient
      initialSpace={ctx.space}
      partnerConnected={Boolean(ctx.partnerMember)}
      initialInvitation={(invData as CoupleInvitation | null) ?? null}
      counts={{
        memories: memoriesCount ?? 0,
        letters: lettersCount ?? 0,
        locations: locationsCount ?? 0,
        datePlans: datePlansCount ?? 0,
        quizzes: quizzesCount ?? 0,
      }}
    />
  );
}
