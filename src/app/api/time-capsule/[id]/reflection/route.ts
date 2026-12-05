import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { timeCapsuleReflectionSchema } from '@/lib/validation';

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
      .select('couple_space_id, role')
      .eq('user_id', user.id)
      .maybeSingle();

    if (!membership) {
      return NextResponse.json({ error: 'No couple space' }, { status: 403 });
    }

    const body = await request.json();
    const parsed = timeCapsuleReflectionSchema.safeParse({
      reflection: body.reflection ?? '',
    });

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message || 'Invalid reflection note.',
        },
        { status: 400 }
      );
    }

    const field =
      membership.role === 'partner_1'
        ? 'partner1_reflection'
        : 'partner2_reflection';

    const { data: updated, error } = await supabase
      .from('time_capsules')
      .update({ [field]: parsed.data.reflection })
      .eq('id', id)
      .eq('couple_space_id', membership.couple_space_id)
      .select(
        'id, couple_space_id, created_by, title, occasion, envelope_theme, unlock_at, author_timezone, unlock_notified_at, opened_by_partner1_at, opened_by_partner2_at, partner1_reflection, partner2_reflection, created_at, updated_at'
      )
      .single();

    if (error || !updated) {
      if (error?.message.includes('TIME_CAPSULE_LOCKED')) {
        return NextResponse.json(
          { error: 'Reflections can only be added once unlocked.' },
          { status: 403 }
        );
      }
      return NextResponse.json(
        { error: error?.message || 'Unable to save reflection.' },
        { status: 400 }
      );
    }

    return NextResponse.json({ capsule: updated });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : 'Unable to save reflection.',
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

    const { error } = await supabase
      .from('time_capsules')
      .delete()
      .eq('id', id)
      .eq('created_by', user.id);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ deleted: true });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Unable to delete Time Capsule.',
      },
      { status: 500 }
    );
  }
}
