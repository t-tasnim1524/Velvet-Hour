import React from 'react';
import { requireCouplePageContext } from '@/lib/couple-context';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { DayInMyLifeClient } from '@/components/day-in-my-life/DayInMyLifeClient';
import type { DailyLifeEntry } from '@/types/database';

export default async function DayInMyLifePage() {
  const ctx = await requireCouplePageContext();
  const supabase = await createServerSupabaseClient();

  const [{ data: entriesData, error }, { data: prefData }] = await Promise.all([
    supabase
      .from('daily_life_entries')
      .select('*')
      .eq('couple_space_id', ctx.space.id)
      .order('entry_date', { ascending: false })
      .order('updated_at', { ascending: false })
      .limit(90),
    supabase
      .from('live_moment_preferences')
      .select('timezone')
      .eq('user_id', ctx.userId)
      .maybeSingle(),
  ]);

  return (
    <DayInMyLifeClient
      spaceId={ctx.space.id}
      userId={ctx.userId}
      myRole={ctx.membership.role}
      partner1Name={ctx.space.partner1_name}
      partner2Name={ctx.space.partner2_name}
      savedTimezone={prefData?.timezone ?? null}
      initialEntries={(entriesData as DailyLifeEntry[]) ?? []}
      migrationPending={Boolean(error)}
    />
  );
}
