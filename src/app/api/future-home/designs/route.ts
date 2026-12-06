import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import {
  getCoupleNotificationTargets,
  sendCoupleNotifications,
} from '@/lib/notifications';
import { dreamHomeProjectCreateSchema } from '@/lib/validation';

export async function GET() {
  try {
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
    const [
      { data: projects, error: projErr },
      { data: comments },
      { data: votes },
    ] = await Promise.all([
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

    if (projErr) {
      return NextResponse.json({ error: projErr.message }, { status: 400 });
    }

    return NextResponse.json({
      projects: projects ?? [],
      comments: comments ?? [],
      votes: votes ?? [],
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : 'Unable to fetch home designs.',
      },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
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
      return NextResponse.json(
        { error: 'Join a Couple Space before creating home designs.' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const parsed = dreamHomeProjectCreateSchema.safeParse({
      title: body.title,
      templateKey: body.templateKey ?? 'paris-apartment',
      styleKey: body.styleKey ?? 'Classic European',
      rooms: body.rooms,
      isFavorite: body.isFavorite ?? false,
      isActive: body.isActive ?? true,
    });

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message || 'Invalid Dream Home design payload.',
        },
        { status: 400 }
      );
    }

    const spaceId = membership.couple_space_id;

    if (parsed.data.isActive) {
      await supabase
        .from('future_home_projects')
        .update({ is_active: false })
        .eq('couple_space_id', spaceId)
        .eq('is_active', true);
    }

    const { data: inserted, error: insertErr } = await supabase
      .from('future_home_projects')
      .insert({
        couple_space_id: spaceId,
        created_by: user.id,
        title: parsed.data.title,
        template_key: parsed.data.templateKey,
        style_key: parsed.data.styleKey,
        rooms: parsed.data.rooms,
        is_favorite: parsed.data.isFavorite,
        is_active: parsed.data.isActive,
      })
      .select('*')
      .single();

    if (insertErr || !inserted) {
      return NextResponse.json(
        { error: insertErr?.message || 'Unable to save Dream Home design.' },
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
        type: 'future_home_design',
        title: `${targets.senderName} created a Dream Home design 🏡`,
        body: `“${inserted.title}” (${inserted.style_key})`,
        link: '/future-home',
        pushTag: `future-home-design-${inserted.id}`,
      });
    }

    return NextResponse.json({ project: inserted }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Unable to create Dream Home design.',
      },
      { status: 500 }
    );
  }
}
