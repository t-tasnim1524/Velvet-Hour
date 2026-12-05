import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import {
  getCoupleNotificationTargets,
  sendCoupleNotifications,
} from '@/lib/notifications';
import { isValidIanaTimezone, zonedDateTimeToUtcIso } from '@/lib/timezone';
import { timeCapsuleSchema } from '@/lib/validation';

const CAPSULE_METADATA_COLS =
  'id, couple_space_id, created_by, title, occasion, envelope_theme, unlock_at, author_timezone, unlock_notified_at, opened_by_partner1_at, opened_by_partner2_at, partner1_reflection, partner2_reflection, created_at, updated_at';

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

    // Never select locked `message` column directly in list responses
    const { data, error } = await supabase
      .from('time_capsules')
      .select(CAPSULE_METADATA_COLS)
      .eq('couple_space_id', membership.couple_space_id)
      .order('unlock_at', { ascending: true });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ capsules: data ?? [] });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Unable to load Time Capsules.',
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
        { error: 'Join a Couple Space before sealing a Time Capsule.' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const parsed = timeCapsuleSchema.safeParse({
      title: body.title,
      occasion: body.occasion || 'Future Keepsake',
      envelopeTheme: body.envelopeTheme || '#4A080C',
      message: body.message,
      unlockDate: body.unlockDate,
      unlockTime: body.unlockTime || '09:00',
      authorTimezone: body.authorTimezone,
    });

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message || 'Invalid Time Capsule data.',
        },
        { status: 400 }
      );
    }

    if (!isValidIanaTimezone(parsed.data.authorTimezone)) {
      return NextResponse.json(
        { error: 'Please select a valid IANA timezone.' },
        { status: 400 }
      );
    }

    let unlockAtIso: string;
    try {
      unlockAtIso = zonedDateTimeToUtcIso(
        parsed.data.unlockDate,
        parsed.data.unlockTime,
        parsed.data.authorTimezone
      );
    } catch (err) {
      return NextResponse.json(
        {
          error:
            err instanceof Error ? err.message : 'Invalid future unlock date.',
        },
        { status: 400 }
      );
    }

    if (new Date(unlockAtIso).getTime() <= Date.now() + 60_000) {
      return NextResponse.json(
        {
          error:
            'Please choose a future unlock date and time so the capsule can stay locked.',
        },
        { status: 400 }
      );
    }

    const { data: inserted, error: insertErr } = await supabase
      .from('time_capsules')
      .insert({
        couple_space_id: membership.couple_space_id,
        created_by: user.id,
        title: parsed.data.title,
        occasion: parsed.data.occasion,
        envelope_theme: parsed.data.envelopeTheme,
        message: parsed.data.message,
        unlock_at: unlockAtIso,
        author_timezone: parsed.data.authorTimezone,
      })
      .select(CAPSULE_METADATA_COLS)
      .single();

    if (insertErr || !inserted) {
      return NextResponse.json(
        { error: insertErr?.message || 'Could not seal Time Capsule.' },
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
        type: 'time_capsule_sealed',
        title: `${targets.senderName} sealed a Time Capsule 🔒`,
        body: `“${inserted.title}” will remain locked until ${parsed.data.unlockDate}.`,
        link: '/time-capsule',
        pushTag: `capsule-sealed-${inserted.id}`,
      });
    }

    return NextResponse.json({ capsule: inserted }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Unable to seal Time Capsule.',
      },
      { status: 500 }
    );
  }
}
