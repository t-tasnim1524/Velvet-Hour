import React, { Suspense } from 'react';
import {
  getSignedUrlForPath,
  requireCouplePageContext,
} from '@/lib/couple-context';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import type { VoiceRecording } from '@/types/database';
import { YourVoiceClient } from '@/components/your-voice/YourVoiceClient';
import { LoadingState } from '@/components/ui/States';

export const dynamic = 'force-dynamic';

export default async function YourVoicePage() {
  const ctx = await requireCouplePageContext();
  const supabase = await createServerSupabaseClient();

  const { data } = await supabase
    .from('voice_recordings')
    .select('*')
    .eq('couple_space_id', ctx.space.id)
    .order('created_at', { ascending: false });

  const rawRecordings = (data ?? []) as VoiceRecording[];

  const initialRecordings = await Promise.all(
    rawRecordings.map(async (rec) => {
      const signedUrl = await getSignedUrlForPath(
        'voice-recordings',
        rec.storage_path
      );
      return {
        ...rec,
        signed_url: signedUrl ?? undefined,
      };
    })
  );

  const isCreator = ctx.space.created_by === ctx.userId;
  const currentUserName =
    ctx.userFullName ||
    (isCreator ? ctx.space.partner1_name : ctx.space.partner2_name) ||
    'You';
  const partnerName =
    (isCreator ? ctx.space.partner2_name : ctx.space.partner1_name) ||
    'Alinur';

  return (
    <Suspense fallback={<LoadingState label="Opening your voice vault..." />}>
      <YourVoiceClient
        space={ctx.space}
        currentUserId={ctx.userId}
        currentUserName={currentUserName}
        partnerName={partnerName}
        initialRecordings={initialRecordings}
      />
    </Suspense>
  );
}
