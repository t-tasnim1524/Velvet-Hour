import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { isValidIanaTimezone } from '@/lib/timezone';
import { liveMomentPreferenceSchema } from '@/lib/validation';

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

    const { data, error } = await supabase
      .from('live_moment_preferences')
      .select('*')
      .eq('couple_space_id', membership.couple_space_id);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ preferences: data ?? [] });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Unable to fetch Live Moments preferences.',
      },
      { status: 500 }
    );
  }
}

export async function PUT(request: Request) {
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
    const parsed = liveMomentPreferenceSchema.safeParse({
      isEnabled: Boolean(body.isEnabled),
      isPaused: Boolean(body.isPaused),
      timezone: body.timezone,
      quietStartHour: Number(body.quietStartHour),
      quietEndHour: Number(body.quietEndHour),
      pushEnabled:
        typeof body.pushEnabled === 'boolean' ? body.pushEnabled : undefined,
    });

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            'Invalid Live Moments schedule settings.',
        },
        { status: 400 }
      );
    }

    if (!isValidIanaTimezone(parsed.data.timezone)) {
      return NextResponse.json(
        { error: 'Please select a valid IANA timezone (e.g. Asia/Dhaka or Europe/Malta).' },
        { status: 400 }
      );
    }

    const payload = {
      user_id: user.id,
      couple_space_id: membership.couple_space_id,
      is_enabled: parsed.data.isEnabled,
      is_paused: parsed.data.isPaused,
      timezone: parsed.data.timezone.trim(),
      quiet_start_hour: parsed.data.quietStartHour,
      quiet_end_hour: parsed.data.quietEndHour,
      ...(parsed.data.pushEnabled !== undefined
        ? { push_enabled: parsed.data.pushEnabled }
        : {}),
    };

    const { data, error } = await supabase
      .from('live_moment_preferences')
      .upsert(payload, { onConflict: 'user_id' })
      .select('*')
      .single();

    if (error || !data) {
      return NextResponse.json(
        { error: error?.message || 'Could not save Live Moments settings.' },
        { status: 400 }
      );
    }

    return NextResponse.json({ preference: data });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Unable to save Live Moments settings.',
      },
      { status: 500 }
    );
  }
}
