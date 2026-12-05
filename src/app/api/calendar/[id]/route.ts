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
      .from('shared_calendar_events')
      .select('id, couple_space_id, created_by')
      .eq('id', id)
      .maybeSingle();

    if (!existing) {
      return NextResponse.json({ error: 'Event not found.' }, { status: 404 });
    }
    if (existing.created_by !== user.id) {
      return NextResponse.json(
        { error: 'Only the partner who created this event can edit it.' },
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

    const { data: updated, error: updateErr } = await supabase
      .from('shared_calendar_events')
      .update({
        title: parsed.data.title,
        category: parsed.data.category,
        starts_at: startsAtIso,
        ends_at: endsAtIso,
        creator_timezone: parsed.data.creatorTimezone,
        description: parsed.data.description,
        location: parsed.data.location,
      })
      .eq('id', id)
      .eq('created_by', user.id)
      .select('*')
      .single();

    if (updateErr || !updated) {
      return NextResponse.json(
        { error: updateErr?.message || 'Unable to update event.' },
        { status: 400 }
      );
    }

    const targets = await getCoupleNotificationTargets(
      supabase,
      existing.couple_space_id,
      user.id
    );
    const dhaka = formatEventInTimezone(startsAtIso, 'Asia/Dhaka');
    const malta = formatEventInTimezone(startsAtIso, 'Europe/Malta');

    await sendCoupleNotifications({
      supabase,
      spaceId: existing.couple_space_id,
      recipientUserIds: targets.memberIds,
      type: 'calendar_event_updated',
      title: `${targets.senderName} updated "${updated.title}" 📅`,
      body: `${updated.category} • Dhaka: ${dhaka.shortDateLabel} ${dhaka.timeLabel} | Malta: ${malta.shortDateLabel} ${malta.timeLabel}`,
      link: '/calendar',
      pushTag: `calendar-updated-${updated.id}`,
    });

    return NextResponse.json({ event: updated });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Unable to update calendar event.',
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
      .from('shared_calendar_events')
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
            : 'Unable to delete calendar event.',
      },
      { status: 500 }
    );
  }
}
