import React from 'react';
import { requireCouplePageContext } from '@/lib/couple-context';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { DateNightClient } from '@/components/date-night/DateNightClient';
import type {
  DateChecklistItem,
  DateIdea,
  DatePlan,
  DateRoom,
} from '@/types/database';

export default async function DateNightPage() {
  const ctx = await requireCouplePageContext();
  const supabase = await createServerSupabaseClient();

  const [{ data: rooms }, { data: ideas }, { data: plans }] = await Promise.all([
    supabase
      .from('date_rooms')
      .select('*')
      .eq('couple_space_id', ctx.space.id)
      .order('created_at', { ascending: false })
      .limit(10),
    supabase
      .from('date_ideas')
      .select('*')
      .eq('couple_space_id', ctx.space.id)
      .order('created_at', { ascending: true }),
    supabase
      .from('date_plans')
      .select('*, date_checklist_items(*)')
      .eq('couple_space_id', ctx.space.id)
      .order('scheduled_at', { ascending: true }),
  ]);

  const isP1 = ctx.membership.role === 'partner_1';
  const userName = isP1 ? ctx.space.partner1_name : ctx.space.partner2_name;
  const partnerName = isP1 ? ctx.space.partner2_name : ctx.space.partner1_name;

  const normalizedPlans: DatePlan[] = (
    (plans as Array<
      DatePlan & { date_checklist_items?: DateChecklistItem[] }
    >) ?? []
  ).map((p) => ({
    ...p,
    checklist_items: [...(p.date_checklist_items ?? [])].sort(
      (a, b) => a.sort_order - b.sort_order
    ),
  }));

  return (
    <DateNightClient
      spaceId={ctx.space.id}
      userId={ctx.userId}
      userName={userName}
      partnerName={partnerName}
      initialRooms={(rooms as DateRoom[]) ?? []}
      initialIdeas={(ideas as DateIdea[]) ?? []}
      initialPlans={normalizedPlans}
    />
  );
}
