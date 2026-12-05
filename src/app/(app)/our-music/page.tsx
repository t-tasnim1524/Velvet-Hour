import React, { Suspense } from 'react';
import { requireCouplePageContext } from '@/lib/couple-context';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { LoadingState } from '@/components/ui/States';
import { OurMusicClient } from '@/components/our-music/OurMusicClient';
import type { SharedSong } from '@/types/database';

export const dynamic = 'force-dynamic';

export default async function OurMusicPage() {
  const ctx = await requireCouplePageContext();
  const supabase = await createServerSupabaseClient();

  const { data } = await supabase
    .from('shared_songs')
    .select('*')
    .eq('couple_space_id', ctx.space.id)
    .order('created_at', { ascending: false });

  const isP1 = ctx.membership.role === 'partner_1';
  const currentUserName =
    ctx.userFullName ||
    (isP1 ? ctx.space.partner1_name : ctx.space.partner2_name) ||
    'You';
  const partnerName =
    (isP1 ? ctx.space.partner2_name : ctx.space.partner1_name) || 'Alinur';

  return (
    <Suspense fallback={<LoadingState label="Opening Our Music..." />}>
      <OurMusicClient
        spaceId={ctx.space.id}
        currentUserId={ctx.userId}
        currentRole={ctx.membership.role}
        currentUserName={currentUserName}
        partnerName={partnerName}
        initialSongs={(data as SharedSong[]) ?? []}
      />
    </Suspense>
  );
}
