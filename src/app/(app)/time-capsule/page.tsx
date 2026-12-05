import React from 'react';
import { requireCouplePageContext } from '@/lib/couple-context';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { TimeCapsuleClient } from '@/components/time-capsule/TimeCapsuleClient';
import type { TimeCapsuleMetadata } from '@/types/database';

const CAPSULE_METADATA_COLS =
  'id, couple_space_id, created_by, title, occasion, envelope_theme, unlock_at, author_timezone, unlock_notified_at, opened_by_partner1_at, opened_by_partner2_at, partner1_reflection, partner2_reflection, created_at, updated_at';

export default async function TimeCapsulePage() {
  const ctx = await requireCouplePageContext();
  const supabase = await createServerSupabaseClient();

  const [{ data: capsulesData, error }, { data: prefData }] = await Promise.all([
    supabase
      .from('time_capsules')
      .select(CAPSULE_METADATA_COLS)
      .eq('couple_space_id', ctx.space.id)
      .order('unlock_at', { ascending: true }),
    supabase
      .from('live_moment_preferences')
      .select('timezone')
      .eq('user_id', ctx.userId)
      .maybeSingle(),
  ]);

  return (
    <TimeCapsuleClient
      spaceId={ctx.space.id}
      userId={ctx.userId}
      myRole={ctx.membership.role}
      partner1Name={ctx.space.partner1_name}
      partner2Name={ctx.space.partner2_name}
      relationshipStartDate={ctx.space.relationship_start_date}
      savedTimezone={prefData?.timezone ?? null}
      initialCapsules={(capsulesData as TimeCapsuleMetadata[]) ?? []}
      migrationPending={Boolean(error)}
    />
  );
}
