import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import {
  getCoupleNotificationTargets,
  sendCoupleNotifications,
} from '@/lib/notifications';
import { isValidIanaTimezone } from '@/lib/timezone';
import { dailyLifeEntrySchema } from '@/lib/validation';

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
      .from('daily_life_entries')
      .select('*')
      .eq('couple_space_id', membership.couple_space_id)
      .order('entry_date', { ascending: false })
      .order('updated_at', { ascending: false })
      .limit(90);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ entries: data ?? [] });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Unable to load A Day in My Life entries.',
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
        { error: 'Join a Couple Space before sharing your day.' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const parsed = dailyLifeEntrySchema.safeParse({
      entryDate: body.entryDate,
      authorTimezone: body.authorTimezone,
      bestThing: body.bestThing ?? '',
      worstThing: body.worstThing ?? '',
      wantedToTell: body.wantedToTell ?? '',
    });

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            'Please fill in at least one of the three prompts.',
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

    const { data: existing } = await supabase
      .from('daily_life_entries')
      .select('id')
      .eq('couple_space_id', membership.couple_space_id)
      .eq('user_id', user.id)
      .eq('entry_date', parsed.data.entryDate)
      .maybeSingle();

    const { data: saved, error: upsertErr } = await supabase
      .from('daily_life_entries')
      .upsert(
        {
          couple_space_id: membership.couple_space_id,
          user_id: user.id,
          entry_date: parsed.data.entryDate,
          author_timezone: parsed.data.authorTimezone,
          best_thing: parsed.data.bestThing,
          worst_thing: parsed.data.worstThing,
          wanted_to_tell: parsed.data.wantedToTell,
        },
        { onConflict: 'couple_space_id,user_id,entry_date' }
      )
      .select('*')
      .single();

    if (upsertErr || !saved) {
      return NextResponse.json(
        { error: upsertErr?.message || 'Could not save your daily entry.' },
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
        type: 'daily_life',
        title: existing
          ? `${targets.senderName} updated A Day in My Life`
          : `${targets.senderName} shared A Day in My Life`,
        body: `Read their reflection for ${parsed.data.entryDate}.`,
        link: `/day-in-my-life?date=${parsed.data.entryDate}`,
        pushTag: `daily-life-${saved.id}`,
      });
    }

    return NextResponse.json(
      { entry: saved, updated: Boolean(existing) },
      { status: existing ? 200 : 201 }
    );
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Unable to save daily journal entry.',
      },
      { status: 500 }
    );
  }
}
