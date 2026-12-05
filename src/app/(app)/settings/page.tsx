import React from 'react';
import { requireCoupleContext } from '@/lib/couple-context';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { SettingsClient } from '@/components/settings/SettingsClient';
import type { LiveMomentPreference } from '@/types/database';

export default async function SettingsPage() {
  const ctx = await requireCoupleContext();
  const supabase = await createServerSupabaseClient();

  const { data: liveMomentPref } = await supabase
    .from('live_moment_preferences')
    .select('*')
    .eq('user_id', ctx.userId)
    .maybeSingle();

  return (
    <SettingsClient
      profile={ctx.profile}
      space={ctx.space}
      partnerConnected={Boolean(ctx.partnerMember)}
      initialLiveMomentPref={(liveMomentPref as LiveMomentPreference) ?? null}
    />
  );
}
