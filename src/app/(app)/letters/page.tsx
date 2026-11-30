import React from 'react';
import { requireCouplePageContext } from '@/lib/couple-context';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { LettersClient } from '@/components/letters/LettersClient';
import type { LetterMetadata } from '@/types/database';

export default async function LettersPage() {
  const ctx = await requireCouplePageContext();
  const supabase = await createServerSupabaseClient();

  const { data } = await supabase
    .from('letters')
    .select(
      'id, couple_space_id, created_by, title, category, envelope_color, unlock_date, is_opened, opened_at, opened_by, created_at, updated_at'
    )
    .eq('couple_space_id', ctx.space.id)
    .order('created_at', { ascending: false });

  return (
    <LettersClient
      spaceId={ctx.space.id}
      userId={ctx.userId}
      initialLetters={(data as LetterMetadata[]) ?? []}
    />
  );
}
