import React from 'react';
import { requireCoupleContext } from '@/lib/couple-context';
import { SettingsClient } from '@/components/settings/SettingsClient';

export default async function SettingsPage() {
  const ctx = await requireCoupleContext();

  return (
    <SettingsClient
      profile={ctx.profile}
      space={ctx.space}
      partnerConnected={Boolean(ctx.partnerMember)}
    />
  );
}
