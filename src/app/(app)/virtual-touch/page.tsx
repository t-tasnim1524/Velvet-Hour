import React from 'react';
import { requireCouplePageContext } from '@/lib/couple-context';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { VirtualTouchClient } from '@/components/virtual-touch/VirtualTouchClient';
import type { VirtualTouch } from '@/types/database';

export default async function VirtualTouchPage() {
  const ctx = await requireCouplePageContext();
  const supabase = await createServerSupabaseClient();

  const { data, error } = await supabase
    .from('virtual_touches')
    .select('*')
    .eq('couple_space_id', ctx.space.id)
    .order('created_at', { ascending: false })
    .limit(30);

  return (
    <VirtualTouchClient
      spaceId={ctx.space.id}
      userId={ctx.userId}
      myRole={ctx.membership.role}
      partner1Name={ctx.space.partner1_name}
      partner2Name={ctx.space.partner2_name}
      initialTouches={(data as VirtualTouch[]) ?? []}
      migrationPending={Boolean(error)}
    />
  );
}
