import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import {
  getCoupleNotificationTargets,
  sendCoupleNotifications,
} from '@/lib/notifications';

export async function POST() {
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
      return NextResponse.json({ calendarNotified: 0, capsulesUnlocked: 0 });
    }

    const [{ data: calData }, { data: capData }] = await Promise.all([
      supabase.rpc('tick_calendar_event_reminders'),
      supabase.rpc('tick_time_capsule_unlocks'),
    ]);

    const calEvents =
      ((calData as { events?: Array<{ id: string; title: string; category: string }> })
        ?.events) ?? [];
    const capUnlocked =
      ((capData as { capsules?: Array<{ id: string; title: string; occasion: string }> })
        ?.capsules) ?? [];

    if (calEvents.length > 0 || capUnlocked.length > 0) {
      const targets = await getCoupleNotificationTargets(
        supabase,
        membership.couple_space_id,
        user.id
      );

      for (const ev of calEvents) {
        await sendCoupleNotifications({
          supabase,
          spaceId: membership.couple_space_id,
          recipientUserIds: targets.memberIds,
          type: 'calendar_approaching',
          title: 'Upcoming Shared Event 📅',
          body: `${ev.title} (${ev.category}) starts soon.`,
          link: '/calendar',
          pushTag: `calendar-approaching-${ev.id}`,
          skipDbInsert: true,
        });
      }

      for (const cap of capUnlocked) {
        await sendCoupleNotifications({
          supabase,
          spaceId: membership.couple_space_id,
          recipientUserIds: targets.memberIds,
          type: 'time_capsule_unlocked',
          title: 'Time Capsule Unlocked ✨',
          body: `“${cap.title}” (${cap.occasion}) is ready to read together.`,
          link: '/time-capsule',
          pushTag: `capsule-unlocked-${cap.id}`,
          skipDbInsert: true,
        });
      }
    }

    return NextResponse.json({
      calendarNotified: calEvents.length,
      capsulesUnlocked: capUnlocked.length,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Unable to process couple reminders.',
      },
      { status: 500 }
    );
  }
}
