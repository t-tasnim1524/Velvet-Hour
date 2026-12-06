import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { dreamHomeProjectUpdateSchema } from '@/lib/validation';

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

    const { data: membership } = await supabase
      .from('couple_members')
      .select('couple_space_id')
      .eq('user_id', user.id)
      .maybeSingle();

    if (!membership) {
      return NextResponse.json({ error: 'No couple space' }, { status: 403 });
    }

    const { data: existing } = await supabase
      .from('future_home_projects')
      .select('id, couple_space_id')
      .eq('id', id)
      .eq('couple_space_id', membership.couple_space_id)
      .maybeSingle();

    if (!existing) {
      return NextResponse.json({ error: 'Design not found.' }, { status: 404 });
    }

    const body = await request.json();
    const parsed = dreamHomeProjectUpdateSchema.safeParse({
      title: body.title,
      templateKey: body.templateKey,
      styleKey: body.styleKey,
      rooms: body.rooms,
      isFavorite: body.isFavorite,
      isActive: body.isActive,
    });

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message || 'Invalid Dream Home update payload.',
        },
        { status: 400 }
      );
    }

    const patch: Record<string, unknown> = {};
    if (parsed.data.title !== undefined) patch.title = parsed.data.title;
    if (parsed.data.templateKey !== undefined) {
      patch.template_key = parsed.data.templateKey;
    }
    if (parsed.data.styleKey !== undefined) patch.style_key = parsed.data.styleKey;
    if (parsed.data.rooms !== undefined) patch.rooms = parsed.data.rooms;
    if (parsed.data.isFavorite !== undefined) {
      patch.is_favorite = parsed.data.isFavorite;
    }
    if (parsed.data.isActive !== undefined) {
      patch.is_active = parsed.data.isActive;
      if (parsed.data.isActive) {
        await supabase
          .from('future_home_projects')
          .update({ is_active: false })
          .eq('couple_space_id', membership.couple_space_id)
          .neq('id', id);
      }
    }

    const { data: updated, error } = await supabase
      .from('future_home_projects')
      .update(patch)
      .eq('id', id)
      .eq('couple_space_id', membership.couple_space_id)
      .select('*')
      .single();

    if (error || !updated) {
      return NextResponse.json(
        { error: error?.message || 'Unable to update Dream Home design.' },
        { status: 400 }
      );
    }

    return NextResponse.json({ project: updated });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Unable to update Dream Home design.',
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

    const { data: membership } = await supabase
      .from('couple_members')
      .select('couple_space_id')
      .eq('user_id', user.id)
      .maybeSingle();

    if (!membership) {
      return NextResponse.json({ error: 'No couple space' }, { status: 403 });
    }

    const { error } = await supabase
      .from('future_home_projects')
      .delete()
      .eq('id', id)
      .eq('couple_space_id', membership.couple_space_id);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Unable to delete Dream Home design.',
      },
      { status: 500 }
    );
  }
}
