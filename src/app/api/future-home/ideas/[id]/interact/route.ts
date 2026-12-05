import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import {
  getCoupleNotificationTargets,
  sendCoupleNotifications,
} from '@/lib/notifications';
import {
  FUTURE_HOME_REACTIONS,
  futureHomeCommentSchema,
} from '@/lib/validation';
import type { FutureHomeReactionEmoji } from '@/types/database';

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: ideaId } = await context.params;
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { data: idea } = await supabase
      .from('future_home_ideas')
      .select('id, couple_space_id, title')
      .eq('id', ideaId)
      .maybeSingle();

    if (!idea) {
      return NextResponse.json({ error: 'Idea not found.' }, { status: 404 });
    }

    const body = await request.json();
    const action = body.action as string;

    if (action === 'comment') {
      const parsed = futureHomeCommentSchema.safeParse({ body: body.body });
      if (!parsed.success) {
        return NextResponse.json(
          {
            error:
              parsed.error.issues[0]?.message || 'Comment cannot be empty.',
          },
          { status: 400 }
        );
      }

      const { data: comment, error } = await supabase
        .from('future_home_idea_comments')
        .insert({
          idea_id: idea.id,
          couple_space_id: idea.couple_space_id,
          user_id: user.id,
          body: parsed.data.body,
        })
        .select('*')
        .single();

      if (error || !comment) {
        return NextResponse.json(
          { error: error?.message || 'Unable to post comment.' },
          { status: 400 }
        );
      }

      const targets = await getCoupleNotificationTargets(
        supabase,
        idea.couple_space_id,
        user.id
      );
      if (targets.partnerId) {
        await sendCoupleNotifications({
          supabase,
          spaceId: idea.couple_space_id,
          recipientUserIds: [targets.partnerId],
          type: 'future_home_comment',
          title: `${targets.senderName} commented on "${idea.title}" 💬`,
          body: parsed.data.body.slice(0, 140),
          link: '/future-home',
          pushTag: `future-home-comment-${comment.id}`,
        });
      }

      return NextResponse.json({ comment }, { status: 201 });
    }

    if (action === 'delete_comment') {
      const commentId = String(body.commentId || '');
      if (!commentId) {
        return NextResponse.json(
          { error: 'Missing commentId.' },
          { status: 400 }
        );
      }
      const { error } = await supabase
        .from('future_home_idea_comments')
        .delete()
        .eq('id', commentId)
        .eq('idea_id', idea.id)
        .eq('user_id', user.id);

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 400 });
      }
      return NextResponse.json({ deletedCommentId: commentId });
    }

    if (action === 'toggle_reaction') {
      const emoji = body.emoji as FutureHomeReactionEmoji;
      if (!FUTURE_HOME_REACTIONS.includes(emoji)) {
        return NextResponse.json({ error: 'Invalid emoji.' }, { status: 400 });
      }

      const { data: existing } = await supabase
        .from('future_home_idea_reactions')
        .select('id')
        .eq('idea_id', idea.id)
        .eq('user_id', user.id)
        .eq('emoji', emoji)
        .maybeSingle();

      if (existing) {
        await supabase
          .from('future_home_idea_reactions')
          .delete()
          .eq('id', existing.id);
        return NextResponse.json({ removedId: existing.id });
      }

      const { data: inserted, error } = await supabase
        .from('future_home_idea_reactions')
        .insert({
          idea_id: idea.id,
          couple_space_id: idea.couple_space_id,
          user_id: user.id,
          emoji,
        })
        .select('*')
        .single();

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 400 });
      }
      return NextResponse.json({ reaction: inserted }, { status: 201 });
    }

    if (action === 'toggle_favorite') {
      const { data: existing } = await supabase
        .from('future_home_favorites')
        .select('id')
        .eq('idea_id', idea.id)
        .eq('user_id', user.id)
        .maybeSingle();

      if (existing) {
        await supabase
          .from('future_home_favorites')
          .delete()
          .eq('id', existing.id);
        return NextResponse.json({ favorited: false, removedId: existing.id });
      }

      const { data: inserted, error } = await supabase
        .from('future_home_favorites')
        .insert({
          idea_id: idea.id,
          couple_space_id: idea.couple_space_id,
          user_id: user.id,
        })
        .select('*')
        .single();

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 400 });
      }
      return NextResponse.json(
        { favorited: true, favorite: inserted },
        { status: 201 }
      );
    }

    return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Unable to update Future Home interaction.',
      },
      { status: 500 }
    );
  }
}
