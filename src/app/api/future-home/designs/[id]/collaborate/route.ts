import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import {
  getCoupleNotificationTargets,
  sendCoupleNotifications,
} from '@/lib/notifications';
import { dreamHomeCommentSchema, dreamHomeVoteSchema } from '@/lib/validation';

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: projectId } = await context.params;
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { data: membership } = await supabase
      .from('couple_members')
      .select('couple_space_id')
      .eq('user_id', user.id)
      .maybeSingle();

    if (!membership) {
      return NextResponse.json({ error: 'No couple space' }, { status: 403 });
    }

    const spaceId = membership.couple_space_id;
    const { data: project } = await supabase
      .from('future_home_projects')
      .select('id, title, couple_space_id')
      .eq('id', projectId)
      .eq('couple_space_id', spaceId)
      .maybeSingle();

    if (!project) {
      return NextResponse.json({ error: 'Design not found.' }, { status: 404 });
    }

    const body = await request.json();

    if (body.action === 'comment') {
      const parsed = dreamHomeCommentSchema.safeParse({
        action: 'comment',
        roomId: body.roomId ?? null,
        body: body.body,
      });
      if (!parsed.success) {
        return NextResponse.json(
          { error: parsed.error.issues[0]?.message || 'Invalid comment.' },
          { status: 400 }
        );
      }

      const { data: comment, error } = await supabase
        .from('future_home_design_comments')
        .insert({
          project_id: projectId,
          couple_space_id: spaceId,
          room_id: parsed.data.roomId ?? null,
          user_id: user.id,
          body: parsed.data.body,
        })
        .select('*')
        .single();

      if (error || !comment) {
        return NextResponse.json(
          { error: error?.message || 'Could not post design comment.' },
          { status: 400 }
        );
      }

      const targets = await getCoupleNotificationTargets(
        supabase,
        spaceId,
        user.id
      );
      if (targets.partnerId) {
        await sendCoupleNotifications({
          supabase,
          spaceId,
          recipientUserIds: [targets.partnerId],
          type: 'future_home_comment',
          title: `${targets.senderName} suggested an edit in ${project.title} 💭`,
          body: parsed.data.body,
          link: '/future-home',
          pushTag: `future-home-design-comment-${comment.id}`,
        });
      }

      return NextResponse.json({ comment }, { status: 201 });
    }

    if (body.action === 'delete_comment') {
      const commentId = typeof body.commentId === 'string' ? body.commentId : '';
      if (!commentId) {
        return NextResponse.json({ error: 'Missing commentId.' }, { status: 400 });
      }
      const { error } = await supabase
        .from('future_home_design_comments')
        .delete()
        .eq('id', commentId)
        .eq('project_id', projectId)
        .eq('couple_space_id', spaceId)
        .eq('user_id', user.id);

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 400 });
      }
      return NextResponse.json({ ok: true });
    }

    if (body.action === 'vote') {
      const parsed = dreamHomeVoteSchema.safeParse({
        action: 'vote',
        targetType: body.targetType,
        targetId: body.targetId,
        vote: body.vote,
      });
      if (!parsed.success) {
        return NextResponse.json(
          { error: parsed.error.issues[0]?.message || 'Invalid vote payload.' },
          { status: 400 }
        );
      }

      const { data: existingVote } = await supabase
        .from('future_home_design_votes')
        .select('id, vote')
        .eq('project_id', projectId)
        .eq('couple_space_id', spaceId)
        .eq('target_type', parsed.data.targetType)
        .eq('target_id', parsed.data.targetId)
        .eq('user_id', user.id)
        .maybeSingle();

      if (existingVote && existingVote.vote === parsed.data.vote) {
        await supabase
          .from('future_home_design_votes')
          .delete()
          .eq('id', existingVote.id)
          .eq('user_id', user.id);
        return NextResponse.json({ removedId: existingVote.id });
      }

      if (existingVote) {
        const { data: updated, error } = await supabase
          .from('future_home_design_votes')
          .update({ vote: parsed.data.vote })
          .eq('id', existingVote.id)
          .eq('user_id', user.id)
          .select('*')
          .single();

        if (error || !updated) {
          return NextResponse.json(
            { error: error?.message || 'Unable to update vote.' },
            { status: 400 }
          );
        }
        return NextResponse.json({ voteRecord: updated });
      }

      const { data: inserted, error } = await supabase
        .from('future_home_design_votes')
        .insert({
          project_id: projectId,
          couple_space_id: spaceId,
          target_type: parsed.data.targetType,
          target_id: parsed.data.targetId,
          user_id: user.id,
          vote: parsed.data.vote,
        })
        .select('*')
        .single();

      if (error || !inserted) {
        return NextResponse.json(
          { error: error?.message || 'Unable to save vote.' },
          { status: 400 }
        );
      }
      return NextResponse.json({ voteRecord: inserted }, { status: 201 });
    }

    return NextResponse.json(
      { error: 'Unsupported collaboration action.' },
      { status: 400 }
    );
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : 'Unable to update design collaboration.',
      },
      { status: 500 }
    );
  }
}
