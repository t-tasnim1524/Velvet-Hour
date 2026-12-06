import React from 'react';
import {
  getSignedUrlForPath,
  requireCouplePageContext,
} from '@/lib/couple-context';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { FutureHomeClient } from '@/components/future-home/FutureHomeClient';
import type {
  FutureHomeDesignComment,
  FutureHomeDesignProject,
  FutureHomeDesignVote,
  FutureHomeFavorite,
  FutureHomeIdea,
  FutureHomeIdeaComment,
  FutureHomeIdeaReaction,
  FutureHomeWishlistItem,
} from '@/types/database';

export default async function FutureHomePage() {
  const ctx = await requireCouplePageContext();
  const supabase = await createServerSupabaseClient();
  const spaceId = ctx.space.id;

  const [
    { data: ideasData, error: ideasError },
    { data: commentsData },
    { data: reactionsData },
    { data: favoritesData },
    { data: wishlistData },
    { data: designsData, error: designsError },
    { data: designCommentsData },
    { data: designVotesData },
  ] = await Promise.all([
    supabase
      .from('future_home_ideas')
      .select('*')
      .eq('couple_space_id', spaceId)
      .order('created_at', { ascending: false }),
    supabase
      .from('future_home_idea_comments')
      .select('*')
      .eq('couple_space_id', spaceId)
      .order('created_at', { ascending: true }),
    supabase
      .from('future_home_idea_reactions')
      .select('*')
      .eq('couple_space_id', spaceId),
    supabase
      .from('future_home_favorites')
      .select('*')
      .eq('couple_space_id', spaceId),
    supabase
      .from('future_home_wishlist')
      .select('*')
      .eq('couple_space_id', spaceId)
      .order('created_at', { ascending: false }),
    supabase
      .from('future_home_projects')
      .select('*')
      .eq('couple_space_id', spaceId)
      .order('updated_at', { ascending: false }),
    supabase
      .from('future_home_design_comments')
      .select('*')
      .eq('couple_space_id', spaceId)
      .order('created_at', { ascending: true }),
    supabase
      .from('future_home_design_votes')
      .select('*')
      .eq('couple_space_id', spaceId),
  ]);

  const rawIdeas = (ideasData as FutureHomeIdea[]) ?? [];
  const comments = (commentsData as FutureHomeIdeaComment[]) ?? [];
  const reactions = (reactionsData as FutureHomeIdeaReaction[]) ?? [];
  const favorites = (favoritesData as FutureHomeFavorite[]) ?? [];

  const hydratedIdeas: FutureHomeIdea[] = await Promise.all(
    rawIdeas.map(async (idea) => {
      const signedUrl = idea.image_path
        ? await getSignedUrlForPath('future-home-images', idea.image_path)
        : null;
      return {
        ...idea,
        signed_image_url: signedUrl,
        comments: comments.filter((c) => c.idea_id === idea.id),
        reactions: reactions.filter((r) => r.idea_id === idea.id),
        favorites: favorites.filter((f) => f.idea_id === idea.id),
      };
    })
  );

  return (
    <FutureHomeClient
      spaceId={spaceId}
      userId={ctx.userId}
      myRole={ctx.membership.role}
      partner1Name={ctx.space.partner1_name}
      partner2Name={ctx.space.partner2_name}
      initialIdeas={hydratedIdeas}
      initialWishlist={(wishlistData as FutureHomeWishlistItem[]) ?? []}
      initialDesigns={(designsData as FutureHomeDesignProject[]) ?? []}
      initialDesignComments={(designCommentsData as FutureHomeDesignComment[]) ?? []}
      initialDesignVotes={(designVotesData as FutureHomeDesignVote[]) ?? []}
      migrationPending={Boolean(ideasError)}
      designerMigrationPending={Boolean(designsError)}
    />
  );
}
