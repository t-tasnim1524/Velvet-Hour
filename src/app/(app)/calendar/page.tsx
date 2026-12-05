import React from 'react';
import { requireCouplePageContext } from '@/lib/couple-context';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { CalendarClient } from '@/components/calendar/CalendarClient';
import type { SharedCalendarEvent } from '@/types/database';

export default async function CalendarPage() {
  const ctx = await requireCouplePageContext();
  const supabase = await createServerSupabaseClient();

  const [{ data: eventsData, error }, { data: prefData }] = await Promise.all([
    supabase
      .from('shared_calendar_events')
      .select('*')
      .eq('couple_space_id', ctx.space.id)
      .order('starts_at', { ascending: true }),
    supabase
      .from('live_moment_preferences')
      .select('user_id, timezone')
      .eq('couple_space_id', ctx.space.id),
  ]);

  const myPref = ((prefData as Array<{ user_id: string; timezone: string }>) ?? []).find(
    (p) => p.user_id === ctx.userId
  );
  const partnerPref = (
    (prefData as Array<{ user_id: string; timezone: string }>) ?? []
  ).find((p) => p.user_id !== ctx.userId);

  return (
    <CalendarClient
      spaceId={ctx.space.id}
      userId={ctx.userId}
      myRole={ctx.membership.role}
      partner1Name={ctx.space.partner1_name}
      partner2Name={ctx.space.partner2_name}
      initialViewerTimezone={myPref?.timezone ?? null}
      partnerSavedTimezone={partnerPref?.timezone ?? null}
      initialEvents={(eventsData as SharedCalendarEvent[]) ?? []}
      migrationPending={Boolean(error)}
    />
  );
}
