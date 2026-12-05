import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';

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

    const body = await request.json();
    const endpoint = typeof body.endpoint === 'string' ? body.endpoint.trim() : '';
    const p256dh = typeof body.p256dh === 'string' ? body.p256dh.trim() : '';
    const auth = typeof body.auth === 'string' ? body.auth.trim() : '';
    const userAgent =
      typeof body.userAgent === 'string' ? body.userAgent.slice(0, 300) : '';

    if (!endpoint.startsWith('https://') || !p256dh || !auth) {
      return NextResponse.json(
        { error: 'Invalid Web Push subscription payload.' },
        { status: 400 }
      );
    }

    const { error } = await supabase.from('push_subscriptions').upsert(
      {
        user_id: user.id,
        couple_space_id: membership?.couple_space_id ?? null,
        endpoint,
        p256dh,
        auth,
        user_agent: userAgent,
      },
      { onConflict: 'endpoint' }
    );

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    await supabase
      .from('live_moment_preferences')
      .update({ push_enabled: true })
      .eq('user_id', user.id);

    return NextResponse.json({ subscribed: true });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Failed to save Web Push subscription.',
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

    const body = await request.json().catch(() => ({}));
    const endpoint = typeof body.endpoint === 'string' ? body.endpoint.trim() : '';

    let query = supabase
      .from('push_subscriptions')
      .delete()
      .eq('user_id', user.id);

    if (endpoint) {
      query = query.eq('endpoint', endpoint);
    }

    const { error } = await query;
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    const { count } = await supabase
      .from('push_subscriptions')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id);

    if ((count ?? 0) === 0) {
      await supabase
        .from('live_moment_preferences')
        .update({ push_enabled: false })
        .eq('user_id', user.id);
    }

    return NextResponse.json({ unsubscribed: true });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Failed to remove Web Push subscription.',
      },
      { status: 500 }
    );
  }
}
