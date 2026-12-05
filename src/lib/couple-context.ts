import { cache } from 'react';
import { redirect } from 'next/navigation';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import type {
  CoupleMember,
  CoupleSpace,
  Profile,
  UserNotification,
} from '@/types/database';

export interface AuthenticatedCoupleContext {
  userId: string;
  email: string;
  profile: Profile;
  membership: CoupleMember;
  space: CoupleSpace;
  partnerMember: CoupleMember | null;
  unopenedLettersCount: number;
  unreadNotifications: UserNotification[];
}

export interface CouplePageContext {
  userId: string;
  email: string;
  userFullName: string;
  membership: CoupleMember;
  space: CoupleSpace;
}

export const getSignedUrlForPath = cache(async function getSignedUrlForPath(
  bucket:
    | 'profile-images'
    | 'memory-photos'
    | 'letter-images'
    | 'letter-audio'
    | 'voice-recordings'
    | 'dream-destination-images'
    | 'live-moments'
    | 'future-home-images',
  path: string | null | undefined,
  expiresIn = 3600
): Promise<string | null> {
  if (!path) return null;
  if (path.startsWith('http://') || path.startsWith('https://')) {
    return path;
  }
  const supabase = await createServerSupabaseClient();
  const { data } = await supabase.storage
    .from(bucket)
    .createSignedUrl(path, expiresIn);
  return data?.signedUrl ?? null;
});

/**
 * Lightweight page-level auth & Couple Space context for leaf routes that do not
 * need signed partner avatar URLs or notification counts (already loaded by AppShell).
 */
export const requireCouplePageContext = cache(
  async function requireCouplePageContext(): Promise<CouplePageContext> {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      redirect('/login');
    }

    const { data: membershipRow, error: membershipError } = await supabase
      .from('couple_members')
      .select('*, couple_spaces(*)')
      .eq('user_id', user.id)
      .maybeSingle();

    if (membershipError) {
      throw new Error(
        `Unable to verify your Couple Space membership: ${membershipError.message}`
      );
    }

    if (!membershipRow) {
      redirect('/onboarding');
    }

    const rawRow = membershipRow as CoupleMember & {
      couple_spaces?: CoupleSpace | null;
    };
    const space = rawRow.couple_spaces;
    if (!space) {
      redirect('/onboarding');
    }

    const membership: CoupleMember = {
      id: rawRow.id,
      couple_space_id: rawRow.couple_space_id,
      user_id: rawRow.user_id,
      role: rawRow.role,
      joined_at: rawRow.joined_at,
      created_at: rawRow.created_at,
      updated_at: rawRow.updated_at,
    };

    return {
      userId: user.id,
      email: user.email ?? '',
      userFullName: String(user.user_metadata?.full_name || ''),
      membership,
      space,
    };
  }
);

export const requireCoupleContext = cache(async function requireCoupleContext(): Promise<AuthenticatedCoupleContext> {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    redirect('/login');
  }

  const { data: membership, error: membershipError } = await supabase
    .from('couple_members')
    .select('*')
    .eq('user_id', user.id)
    .maybeSingle();

  if (membershipError) {
    throw new Error(
      `Unable to verify your Couple Space membership: ${membershipError.message}`
    );
  }

  if (!membership) {
    redirect('/onboarding');
  }

  const [
    { data: profile },
    { data: space, error: spaceError },
    { data: members },
    { count },
    { data: notifications },
  ] = await Promise.all([
    supabase
      .from('profiles')
      .select(
        'id, full_name, avatar_url, notification_preferences, created_at, updated_at'
      )
      .eq('id', user.id)
      .maybeSingle(),
    supabase
      .from('couple_spaces')
      .select('*')
      .eq('id', membership.couple_space_id)
      .maybeSingle(),
    supabase
      .from('couple_members')
      .select('*')
      .eq('couple_space_id', membership.couple_space_id),
    supabase
      .from('letters')
      .select('id', { count: 'exact', head: true })
      .eq('couple_space_id', membership.couple_space_id)
      .eq('is_opened', false),
    supabase
      .from('user_notifications')
      .select('*')
      .eq('user_id', user.id)
      .eq('is_read', false)
      .order('created_at', { ascending: false })
      .limit(10),
  ]);

  if (spaceError) {
    throw new Error(
      `Unable to load your Couple Space details: ${spaceError.message}`
    );
  }

  if (!space) {
    redirect('/onboarding');
  }

  const [p1Avatar, p2Avatar] = await Promise.all([
    getSignedUrlForPath('profile-images', space.partner1_avatar_url),
    getSignedUrlForPath('profile-images', space.partner2_avatar_url),
  ]);

  const hydratedSpace: CoupleSpace = {
    ...space,
    partner1_avatar_url: p1Avatar ?? space.partner1_avatar_url,
    partner2_avatar_url: p2Avatar ?? space.partner2_avatar_url,
  };

  const partnerMember =
    (members as CoupleMember[] | null)?.find((m) => m.user_id !== user.id) ??
    null;

  const resolvedProfile: Profile = profile
    ? {
        ...(profile as Omit<Profile, 'email'>),
        email: user.email ?? '',
      }
    : {
        id: user.id,
        full_name: '',
        email: user.email ?? '',
        avatar_url: null,
        notification_preferences: {
          memories: true,
          letters: true,
          date_night: true,
          quizzes: true,
        },
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

  return {
    userId: user.id,
    email: user.email ?? '',
    profile: resolvedProfile,
    membership: membership as CoupleMember,
    space: hydratedSpace,
    partnerMember,
    unopenedLettersCount: count ?? 0,
    unreadNotifications: (notifications as UserNotification[]) ?? [],
  };
});
