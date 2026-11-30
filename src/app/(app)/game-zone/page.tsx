import React from 'react';
import { requireCoupleContext } from '@/lib/couple-context';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { GameZoneClient } from '@/components/game-zone/GameZoneClient';
import type { CoupleParticipantContext } from '@/lib/game-zone/catalog';
import type { GameInvitation, GameMatch, GameRoom } from '@/types/database';

export default async function GameZonePage() {
  const ctx = await requireCoupleContext();
  const isPartner1 = ctx.membership.role === 'partner_1';

  const participants: CoupleParticipantContext = {
    coupleSpaceId: ctx.space.id,
    selfUserId: ctx.userId,
    selfName: isPartner1 ? ctx.space.partner1_name : ctx.space.partner2_name,
    selfAvatarUrl: isPartner1
      ? ctx.space.partner1_avatar_url
      : ctx.space.partner2_avatar_url,
    selfRole: ctx.membership.role,
    partnerUserId: ctx.partnerMember?.user_id ?? null,
    partnerName: isPartner1
      ? ctx.space.partner2_name
      : ctx.space.partner1_name,
    partnerAvatarUrl: isPartner1
      ? ctx.space.partner2_avatar_url
      : ctx.space.partner1_avatar_url,
  };

  let initialRooms: GameRoom[] = [];
  let initialInvitations: GameInvitation[] = [];
  let initialRecentMatches: GameMatch[] = [];
  let schemaReady = true;
  let initialError: string | null = null;

  try {
    const supabase = await createServerSupabaseClient();
    const [
      { data: roomsData, error: roomsErr },
      { data: invitesData, error: invitesErr },
      { data: matchesData, error: matchesErr },
    ] = await Promise.all([
      supabase
        .from('game_rooms')
        .select('*')
        .eq('couple_space_id', ctx.space.id)
        .in('status', ['waiting', 'ready', 'playing'])
        .order('created_at', { ascending: false })
        .limit(12),
      supabase
        .from('game_invitations')
        .select('*')
        .eq('couple_space_id', ctx.space.id)
        .eq('status', 'pending')
        .order('created_at', { ascending: false })
        .limit(12),
      supabase
        .from('game_matches')
        .select('*')
        .eq('couple_space_id', ctx.space.id)
        .eq('status', 'completed')
        .order('completed_at', { ascending: false })
        .limit(12),
    ]);

    const firstError = roomsErr ?? invitesErr ?? matchesErr;
    if (firstError) {
      const msg = firstError.message.toLowerCase();
      if (
        msg.includes('does not exist') ||
        msg.includes('could not find the table') ||
        firstError.code === '42P01'
      ) {
        schemaReady = false;
      } else {
        initialError = firstError.message;
      }
    } else {
      const now = Date.now();
      initialRooms = (roomsData as GameRoom[] | null) ?? [];
      initialInvitations = ((invitesData as GameInvitation[] | null) ?? []).filter(
        (inv) => new Date(inv.expires_at).getTime() > now
      );
      initialRecentMatches = (matchesData as GameMatch[] | null) ?? [];
    }
  } catch (err) {
    initialError =
      err instanceof Error ? err.message : 'Unable to load Game Zone state.';
  }

  return (
    <GameZoneClient
      participants={participants}
      partnerConnected={Boolean(ctx.partnerMember)}
      initialRooms={initialRooms}
      initialInvitations={initialInvitations}
      initialRecentMatches={initialRecentMatches}
      schemaReady={schemaReady}
      initialError={initialError}
    />
  );
}
