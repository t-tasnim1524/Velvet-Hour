import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import {
  getCoupleNotificationTargets,
  sendCoupleNotifications,
} from '@/lib/notifications';
import { futureHomeWishlistSchema } from '@/lib/validation';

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
      return NextResponse.json({ error: 'No couple space' }, { status: 403 });
    }

    const body = await request.json();
    const parsed = futureHomeWishlistSchema.safeParse({
      title: body.title,
      section: body.section,
      notes: body.notes ?? '',
      status: body.status ?? 'dreaming',
    });

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message || 'Invalid wishlist item input.',
        },
        { status: 400 }
      );
    }

    const { data: inserted, error } = await supabase
      .from('future_home_wishlist')
      .insert({
        couple_space_id: membership.couple_space_id,
        created_by: user.id,
        title: parsed.data.title,
        section: parsed.data.section,
        notes: parsed.data.notes,
        status: parsed.data.status,
      })
      .select('*')
      .single();

    if (error || !inserted) {
      return NextResponse.json(
        { error: error?.message || 'Unable to save wishlist item.' },
        { status: 400 }
      );
    }

    const targets = await getCoupleNotificationTargets(
      supabase,
      membership.couple_space_id,
      user.id
    );
    if (targets.partnerId) {
      await sendCoupleNotifications({
        supabase,
        spaceId: membership.couple_space_id,
        recipientUserIds: [targets.partnerId],
        type: 'future_home_wishlist',
        title: `${targets.senderName} added to Our Future Home Wishlist ✨`,
        body: `${inserted.section}: “${inserted.title}”`,
        link: '/future-home?tab=wishlist',
        pushTag: `future-home-wishlist-${inserted.id}`,
      });
    }

    return NextResponse.json({ item: inserted }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Unable to save wishlist item.',
      },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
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

    const body = await request.json();
    const id = String(body.id || '');
    const status = body.status as 'dreaming' | 'planned' | 'completed';

    if (!id || !['dreaming', 'planned', 'completed'].includes(status)) {
      return NextResponse.json(
        { error: 'Valid wishlist id and status are required.' },
        { status: 400 }
      );
    }

    const { data: updated, error } = await supabase
      .from('future_home_wishlist')
      .update({ status })
      .eq('id', id)
      .eq('couple_space_id', membership.couple_space_id)
      .select('*')
      .single();

    if (error || !updated) {
      return NextResponse.json(
        { error: error?.message || 'Unable to update wishlist item.' },
        { status: 400 }
      );
    }

    return NextResponse.json({ item: updated });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Unable to update wishlist item.',
      },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const id = String(body.id || '');
    if (!id) {
      return NextResponse.json({ error: 'Missing id.' }, { status: 400 });
    }

    const { error } = await supabase
      .from('future_home_wishlist')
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
            : 'Unable to delete wishlist item.',
      },
      { status: 500 }
    );
  }
}
