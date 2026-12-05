import type { SupabaseClient } from '@supabase/supabase-js';
import { isWebPushConfigured, sendWebPushToUser } from '@/lib/web-push';

export interface CoupleRemindersReport {
  calendarApproachingNotified: number;
  timeCapsulesUnlockedNotified: number;
}

export async function dispatchCoupleFeatureReminders(
  adminClient: SupabaseClient,
  now: Date = new Date()
): Promise<CoupleRemindersReport> {
  const nowIso = now.toISOString();
  const horizonIso = new Date(now.getTime() + 2 * 60 * 60 * 1000).toISOString();

  let calendarApproachingNotified = 0;
  let timeCapsulesUnlockedNotified = 0;

  try {
    // 1. Approaching Shared Calendar events (within next 2 hours)
    const { data: dueEvents } = await adminClient
      .from('shared_calendar_events')
      .select('id, couple_space_id, title, category, starts_at')
      .is('approaching_notified_at', null)
      .gt('starts_at', nowIso)
      .lte('starts_at', horizonIso)
      .limit(50);

    for (const ev of (dueEvents as Array<{
      id: string;
      couple_space_id: string;
      title: string;
      category: string;
    }>) ?? []) {
      const { data: claimed } = await adminClient
        .from('shared_calendar_events')
        .update({ approaching_notified_at: nowIso })
        .eq('id', ev.id)
        .is('approaching_notified_at', null)
        .select('id')
        .maybeSingle();

      if (!claimed) continue;

      const { data: members } = await adminClient
        .from('couple_members')
        .select('user_id')
        .eq('couple_space_id', ev.couple_space_id);

      const recipientIds = ((members as Array<{ user_id: string }>) ?? []).map(
        (m) => m.user_id
      );
      if (recipientIds.length === 0) continue;

      await adminClient.from('user_notifications').insert(
        recipientIds.map((uid) => ({
          user_id: uid,
          couple_space_id: ev.couple_space_id,
          type: 'calendar_approaching',
          title: 'Upcoming Shared Event 📅',
          body: `${ev.title} (${ev.category}) starts soon.`,
          link: '/calendar',
        }))
      );

      if (isWebPushConfigured()) {
        await Promise.all(
          recipientIds.map((uid) =>
            sendWebPushToUser(adminClient, uid, {
              title: 'Upcoming Shared Event 📅',
              body: `${ev.title} (${ev.category}) starts soon.`,
              url: '/calendar',
              tag: `calendar-approaching-${ev.id}`,
            })
          )
        );
      }
      calendarApproachingNotified += 1;
    }
  } catch {
    // Non-fatal if migration 0009 is not yet applied or mocked without calendar table
  }

  try {
    // 2. Time Capsules whose unlock_at has arrived
    const { data: dueCapsules } = await adminClient
      .from('time_capsules')
      .select('id, couple_space_id, title, occasion')
      .is('unlock_notified_at', null)
      .lte('unlock_at', nowIso)
      .limit(50);

    for (const cap of (dueCapsules as Array<{
      id: string;
      couple_space_id: string;
      title: string;
      occasion: string;
    }>) ?? []) {
      const { data: claimed } = await adminClient
        .from('time_capsules')
        .update({ unlock_notified_at: nowIso })
        .eq('id', cap.id)
        .is('unlock_notified_at', null)
        .select('id')
        .maybeSingle();

      if (!claimed) continue;

      const { data: members } = await adminClient
        .from('couple_members')
        .select('user_id')
        .eq('couple_space_id', cap.couple_space_id);

      const recipientIds = ((members as Array<{ user_id: string }>) ?? []).map(
        (m) => m.user_id
      );
      if (recipientIds.length === 0) continue;

      await adminClient.from('user_notifications').insert(
        recipientIds.map((uid) => ({
          user_id: uid,
          couple_space_id: cap.couple_space_id,
          type: 'time_capsule_unlocked',
          title: 'Time Capsule Unlocked ✨',
          body: `“${cap.title}” (${cap.occasion}) is ready to read together.`,
          link: '/time-capsule',
        }))
      );

      if (isWebPushConfigured()) {
        await Promise.all(
          recipientIds.map((uid) =>
            sendWebPushToUser(adminClient, uid, {
              title: 'Time Capsule Unlocked ✨',
              body: `“${cap.title}” (${cap.occasion}) is ready to read together.`,
              url: '/time-capsule',
              tag: `capsule-unlocked-${cap.id}`,
            })
          )
        );
      }
      timeCapsulesUnlockedNotified += 1;
    }
  } catch {
    // Non-fatal if migration 0009 is not yet applied or mocked without time_capsules table
  }

  return {
    calendarApproachingNotified,
    timeCapsulesUnlockedNotified,
  };
}
