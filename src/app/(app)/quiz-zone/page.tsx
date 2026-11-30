import React from 'react';
import { requireCouplePageContext } from '@/lib/couple-context';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { QuizZoneClient } from '@/components/quiz-zone/QuizZoneClient';
import type { CoupleMember, Quiz, QuizSession } from '@/types/database';

export default async function QuizZonePage() {
  const ctx = await requireCouplePageContext();
  const supabase = await createServerSupabaseClient();

  const [{ data: qData }, { data: sData }, { data: mData }] = await Promise.all([
    supabase
      .from('quizzes')
      .select('*, quiz_questions(*, quiz_options(*))')
      .eq('couple_space_id', ctx.space.id)
      .order('created_at', { ascending: false }),
    supabase
      .from('quiz_sessions')
      .select('*')
      .eq('couple_space_id', ctx.space.id)
      .order('created_at', { ascending: false }),
    supabase
      .from('couple_members')
      .select('*')
      .eq('couple_space_id', ctx.space.id),
  ]);

  const initialQuizzes: Quiz[] = (
    (qData as Array<
      Quiz & {
        quiz_questions?: Array<{
          id: string;
          quiz_id: string;
          couple_space_id: string;
          question_text: string;
          sort_order: number;
          created_at: string;
          updated_at: string;
          quiz_options?: Array<{
            id: string;
            question_id: string;
            couple_space_id: string;
            option_text: string;
            is_correct: boolean;
            sort_order: number;
            created_at: string;
            updated_at: string;
          }>;
        }>;
      }
    >) ?? []
  ).map((qz) => ({
    ...qz,
    questions: [...(qz.quiz_questions ?? [])]
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((q) => ({
        ...q,
        options: [...(q.quiz_options ?? [])].sort(
          (a, b) => a.sort_order - b.sort_order
        ),
      })),
  }));

  return (
    <QuizZoneClient
      space={ctx.space}
      userId={ctx.userId}
      members={(mData as CoupleMember[]) ?? []}
      initialQuizzes={initialQuizzes}
      initialSessions={(sData as QuizSession[]) ?? []}
    />
  );
}
