import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import {
  getCoupleNotificationTargets,
  sendCoupleNotifications,
} from '@/lib/notifications';
import {
  formatEventInTimezone,
  isValidIanaTimezone,
  zonedDateTimeToUtcIso,
} from '@/lib/timezone';
import { calendarEventSchema } from '@/lib/validation';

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
      .from('shared_calendar_events')
      .select('*')
      .eq('couple_space_id', membership.couple_space_id)
      .order('starts_at', { ascending: true });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ events: data ?? [] });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Unable to load Shared Calendar events.',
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
        { error: 'Join a Couple Space before creating calendar events.' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const parsed = calendarEventSchema.safeParse({
      title: body.title,
      category: body.category,
      eventDate: body.eventDate,
      startTime: body.startTime,
      endTime: body.endTime,
      creatorTimezone: body.creatorTimezone,
      description: body.description ?? '',
      location: body.location ?? '',
    });

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message || 'Invalid calendar event input.',
        },
        { status: 400 }
      );
    }

    if (!isValidIanaTimezone(parsed.data.creatorTimezone)) {
      return NextResponse.json(
        { error: 'Please select a valid IANA timezone.' },
        { status: 400 }
      );
    }

    let startsAtIso: string;
    let endsAtIso: string;
    try {
      startsAtIso = zonedDateTimeToUtcIso(
        parsed.data.eventDate,
        parsed.data.startTime,
        parsed.data.creatorTimezone
      );
      endsAtIso = zonedDateTimeToUtcIso(
        parsed.data.eventDate,
        parsed.data.endTime,
        parsed.data.creatorTimezone
      );
    } catch (err) {
      return NextResponse.json(
        {
          error:
            err instanceof Error
              ? err.message
              : 'Invalid event date or time.',
        },
        { status: 400 }
      );
    }

    if (new Date(endsAtIso).getTime() < new Date(startsAtIso).getTime()) {
      return NextResponse.json(
        { error: 'End time must be after or equal to start time.' },
        { status: 400 }
      );
    }

    const { data: inserted, error: insertErr } = await supabase
      .from('shared_calendar_events')
      .insert({
        couple_space_id: membership.couple_space_id,
        created_by: user.id,
        title: parsed.data.title,
        category: parsed.data.category,
        starts_at: startsAtIso,
        ends_at: endsAtIso,
        creator_timezone: parsed.data.creatorTimezone,
        description: parsed.data.description,
        location: parsed.data.location,
      })
      .select('*')
      .single();

    if (insertErr || !inserted) {
      return NextResponse.json(
        { error: insertErr?.message || 'Could not create shared event.' },
        { status: 400 }
      );
    }

    const targets = await getCoupleNotificationTargets(
      supabase,
      membership.couple_space_id,
      user.id
    );
    const dhaka = formatEventInTimezone(startsAtIso, 'Asia/Dhaka');
    const malta = formatEventInTimezone(startsAtIso, 'Europe/Malta');

    await sendCoupleNotifications({
      supabase,
      spaceId: membership.couple_space_id,
      recipientUserIds: targets.memberIds,
      type: 'calendar_event_created',
      title: `${targets.senderName} added "${inserted.title}" 📅`,
      body: `${inserted.category} • Dhaka: ${dhaka.shortDateLabel} ${dhaka.timeLabel} | Malta: ${malta.shortDateLabel} ${malta.timeLabel}`,
      link: '/calendar',
      pushTag: `calendar-created-${inserted.id}`,
    });

    return NextResponse.json({ event: inserted }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Unable to create Shared Calendar event.',
      },
      { status: 500 }
    );
  }
}
