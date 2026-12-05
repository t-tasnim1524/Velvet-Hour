import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import {
  getCoupleNotificationTargets,
  sendCoupleNotifications,
} from '@/lib/notifications';
import { futureHomeIdeaSchema } from '@/lib/validation';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { data: existing } = await supabase
      .from('future_home_ideas')
      .select('id, couple_space_id, created_by, image_path')
      .eq('id', id)
      .maybeSingle();

    if (!existing) {
      return NextResponse.json({ error: 'Idea not found.' }, { status: 404 });
    }
    if (existing.created_by !== user.id) {
      return NextResponse.json(
        { error: 'Only the creator can edit this idea.' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const parsed = futureHomeIdeaSchema.safeParse({
      section: body.section,
      title: body.title,
      description: body.description ?? '',
      personalNotes: body.personalNotes ?? '',
      imagePath: body.imagePath === undefined ? existing.image_path : body.imagePath,
    });

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: parsed.error.issues[0]?.message || 'Invalid idea input.',
        },
        { status: 400 }
      );
    }

    const nextImagePath = parsed.data.imagePath ?? null;
    if (nextImagePath && nextImagePath !== existing.image_path) {
      const prefix = `${existing.couple_space_id}/`;
      if (!nextImagePath.startsWith(prefix) || nextImagePath.includes('..')) {
        return NextResponse.json(
          { error: 'Forbidden storage path.' },
          { status: 403 }
        );
      }
      const fileName = nextImagePath.slice(prefix.length);
      const { data: listed } = await supabase.storage
        .from('future-home-images')
        .list(existing.couple_space_id, { limit: 1, search: fileName });

      if (!listed || !listed.some((item) => item.name === fileName)) {
        return NextResponse.json(
          { error: 'Inspiration photo could not be verified in private storage.' },
          { status: 400 }
        );
      }
    }

    const { data: updated, error: updateErr } = await supabase
      .from('future_home_ideas')
      .update({
        section: parsed.data.section,
        title: parsed.data.title,
        description: parsed.data.description,
        personal_notes: parsed.data.personalNotes,
        image_path: nextImagePath,
      })
      .eq('id', id)
      .eq('created_by', user.id)
      .select('*')
      .single();

    if (updateErr || !updated) {
      return NextResponse.json(
        { error: updateErr?.message || 'Unable to update idea.' },
        { status: 400 }
      );
    }

    let signedUrl: string | null = null;
    if (updated.image_path) {
      const { data: signed } = await supabase.storage
        .from('future-home-images')
        .createSignedUrl(updated.image_path, 3600);
      signedUrl = signed?.signedUrl ?? null;
    }

    if (nextImagePath && nextImagePath !== existing.image_path) {
      const targets = await getCoupleNotificationTargets(
        supabase,
        existing.couple_space_id,
        user.id
      );
      if (targets.partnerId) {
        await sendCoupleNotifications({
          supabase,
          spaceId: existing.couple_space_id,
          recipientUserIds: [targets.partnerId],
          type: 'future_home_photo',
          title: `${targets.senderName} added an inspiration photo 📸`,
          body: `${updated.section}: “${updated.title}”`,
          link: '/future-home',
          pushTag: `future-home-photo-${updated.id}`,
        });
      }
    }

    return NextResponse.json({
      idea: { ...updated, signed_image_url: signedUrl },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : 'Unable to update idea.',
      },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { data: existing } = await supabase
      .from('future_home_ideas')
      .select('id, created_by, image_path')
      .eq('id', id)
      .maybeSingle();

    if (!existing || existing.created_by !== user.id) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { error } = await supabase
      .from('future_home_ideas')
      .delete()
      .eq('id', id)
      .eq('created_by', user.id);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    if (existing.image_path) {
      await supabase.storage
        .from('future-home-images')
        .remove([existing.image_path]);
    }

    return NextResponse.json({ deleted: true });
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : 'Unable to delete idea.',
      },
      { status: 500 }
    );
  }
}
