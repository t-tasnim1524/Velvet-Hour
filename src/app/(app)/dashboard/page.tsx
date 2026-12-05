import React from 'react';
import {
  getSignedUrlForPath,
  requireCoupleContext,
} from '@/lib/couple-context';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import {
  DashboardClient,
  type DashboardActivityItem,
} from '@/components/dashboard/DashboardClient';
import type {
  DateIdea,
  JourneyLocation,
  JourneyMilestone,
  LetterMetadata,
  Memory,
  MemoryPhoto,
  QuizSession,
  SharedCalendarEvent,
} from '@/types/database';

export default async function DashboardPage() {
  const ctx = await requireCoupleContext();
  const supabase = await createServerSupabaseClient();
  const spaceId = ctx.space.id;

  const [
    { data: memoriesData, count: memoryCount },
    { data: lettersData },
    { data: locationsData, count: locationsCount },
    { data: milestoneData },
    { data: ideaData },
    { data: quizSessionData },
    { data: upcomingEventsData },
  ] = await Promise.all([
    supabase
      .from('memories')
      .select('*, memory_photos(*)', { count: 'exact' })
      .eq('couple_space_id', spaceId)
      .order('memory_date', { ascending: false })
      .limit(2),
    supabase
      .from('letters')
      .select(
        'id, couple_space_id, created_by, title, category, envelope_color, unlock_date, is_opened, opened_at, opened_by, created_at, updated_at'
      )
      .eq('couple_space_id', spaceId)
      .order('created_at', { ascending: false }),
    supabase
      .from('journey_locations')
      .select('*', { count: 'exact' })
      .eq('couple_space_id', spaceId)
      .order('visit_date', { ascending: false })
      .limit(2),
    supabase
      .from('journey_milestones')
      .select('*')
      .eq('couple_space_id', spaceId)
      .order('milestone_date', { ascending: false })
      .limit(1),
    supabase
      .from('date_ideas')
      .select('*')
      .eq('couple_space_id', spaceId)
      .order('is_favorite', { ascending: false })
      .limit(1),
    supabase
      .from('quiz_sessions')
      .select('*, quizzes(title)')
      .eq('couple_space_id', spaceId)
      .eq('status', 'completed')
      .order('completed_at', { ascending: false })
      .limit(1),
    supabase
      .from('shared_calendar_events')
      .select('*')
      .eq('couple_space_id', spaceId)
      .gte('ends_at', new Date().toISOString())
      .order('starts_at', { ascending: true })
      .limit(3),
  ]);

  // Sign thumbnails for recent memories
  const recentMemories: Memory[] = await Promise.all(
    ((memoriesData as Array<Memory & { memory_photos?: MemoryPhoto[] }>) ?? []).map(
      async (m) => {
        const photos = m.memory_photos ?? [];
        const firstPhoto = photos[0];
        const signed = firstPhoto
          ? await getSignedUrlForPath('memory-photos', firstPhoto.storage_path)
          : null;
        return {
          ...m,
          photos: firstPhoto
            ? [{ ...firstPhoto, signed_url: signed ?? undefined }]
            : [],
        };
      }
    )
  );

  const letters = (lettersData as LetterMetadata[]) ?? [];
  const now = new Date();
  const unopenedLetters = letters.filter((l) => !l.is_opened);
  const lockedLetters = letters.filter(
    (l) => l.unlock_date && new Date(l.unlock_date) > now
  );
  const nextUnlockedLetter =
    unopenedLetters.find(
      (l) => !l.unlock_date || new Date(l.unlock_date) <= now
    ) ?? null;

  const latestQuizRaw = quizSessionData?.[0] as
    | (QuizSession & { quizzes?: { title?: string } })
    | undefined;

  // Build real recent activities feed
  const activities: DashboardActivityItem[] = [];
  for (const m of recentMemories) {
    activities.push({
      id: `mem-${m.id}`,
      kind: 'memory',
      label: `Added memory “${m.title}”`,
      timestamp: m.created_at,
    });
  }
  for (const l of letters.slice(0, 2)) {
    activities.push({
      id: `let-${l.id}`,
      kind: 'letter',
      label: `Sealed letter “${l.title}”`,
      timestamp: l.created_at,
    });
  }
  if (latestQuizRaw) {
    activities.push({
      id: `quiz-${latestQuizRaw.id}`,
      kind: 'quiz',
      label: `Completed “${latestQuizRaw.quizzes?.title || 'Couple Quiz'}” (${latestQuizRaw.compatibility_percentage}%)`,
      timestamp: latestQuizRaw.completed_at || latestQuizRaw.created_at,
    });
  }
  const latestLoc = (locationsData as JourneyLocation[] | null)?.[0];
  if (latestLoc) {
    activities.push({
      id: `loc-${latestLoc.id}`,
      kind: 'journey',
      label: `Pinned “${latestLoc.title}” on Our Journey`,
      timestamp: latestLoc.created_at,
    });
  }
  activities.sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
  );

  return (
    <DashboardClient
      initialData={{
        space: ctx.space,
        partnerConnected: Boolean(ctx.partnerMember),
        memoryCount: memoryCount ?? 0,
        recentMemories,
        unopenedLettersCount: unopenedLetters.length,
        lockedLettersCount: lockedLetters.length,
        nextUnlockedLetter,
        locationsCount: locationsCount ?? 0,
        recentLocations: (locationsData as JourneyLocation[]) ?? [],
        latestMilestone:
          ((milestoneData as JourneyMilestone[] | null)?.[0]) ?? null,
        latestIdea: ((ideaData as DateIdea[] | null)?.[0]) ?? null,
        latestCompletedQuiz: latestQuizRaw ?? null,
        latestQuizTitle: latestQuizRaw?.quizzes?.title ?? null,
        activities: activities.slice(0, 5),
        upcomingEvents: (upcomingEventsData as SharedCalendarEvent[]) ?? [],
      }}
    />
  );
}
