import type { SupabaseClient } from '@supabase/supabase-js';
import {
  evaluatePartnerReminderState,
  getUtcHourSlot,
} from '@/lib/timezone';
import {
  isWebPushConfigured,
  sendWebPushToSubscriptions,
  type StoredPushSubscription,
  type WebPushPayload,
} from '@/lib/web-push';
import type { LiveMomentPreference } from '@/types/database';

const PUSH_CLAIM_LEASE_MS = 2 * 60 * 1000;

interface PromptDeliveryRow {
  id: string;
  user_id: string;
  status: 'pending' | 'completed' | 'missed';
  in_app_notified_at: string | null;
  push_claimed_at: string | null;
  push_sent_at: string | null;
}

const PROMPT_SELECT_COLS =
  'id, user_id, status, in_app_notified_at, push_claimed_at, push_sent_at';

export interface HourlyDispatchReport {
  hourSlot: string;
  evaluatedUsers: number;
  remindersCreated: number;
  skippedQuietHours: number;
  skippedPausedOrDisabled: number;
  skippedAlreadyCompletedOrPending: number;
  pushAttempted: number;
  pushDelivered: number;
  expiredSubscriptionsRemoved: number;
  pushFailed: number;
}

export interface DispatcherOptions {
  now?: Date;
  sendPushToUser?: (
    userId: string,
    subscriptions: StoredPushSubscription[],
    payload: WebPushPayload
  ) => Promise<{
    attempted: number;
    delivered: number;
    expiredRemoved: number;
    failed: number;
  }>;
}

export async function dispatchHourlyLiveMomentReminders(
  adminClient: SupabaseClient,
  options: DispatcherOptions = {}
): Promise<HourlyDispatchReport> {
  const now = options.now ?? new Date();
  const hourSlot = getUtcHourSlot(now);

  // Expire older unfulfilled pending prompts across past hour slots
  await adminClient
    .from('live_moment_prompts')
    .update({ status: 'missed' })
    .eq('status', 'pending')
    .lt('hour_slot', hourSlot);

  const { data: prefsData, error: prefsErr } = await adminClient
    .from('live_moment_preferences')
    .select('*')
    .eq('is_enabled', true);

  if (prefsErr) {
    throw new Error(
      `Failed to load Live Moments preferences: ${prefsErr.message}`
    );
  }

  const prefs = (prefsData as LiveMomentPreference[]) ?? [];
  if (prefs.length === 0) {
    return {
      hourSlot,
      evaluatedUsers: 0,
      remindersCreated: 0,
      skippedQuietHours: 0,
      skippedPausedOrDisabled: 0,
      skippedAlreadyCompletedOrPending: 0,
      pushAttempted: 0,
      pushDelivered: 0,
      expiredSubscriptionsRemoved: 0,
      pushFailed: 0,
    };
  }

  const userIds = prefs.map((p) => p.user_id);

  const [{ data: momentsInSlot }, { data: promptsInSlot }, { data: subsData }] =
    await Promise.all([
      adminClient
        .from('live_moments')
        .select('id, uploaded_by')
        .eq('hour_slot', hourSlot)
        .in('uploaded_by', userIds),
      adminClient
        .from('live_moment_prompts')
        .select(PROMPT_SELECT_COLS)
        .eq('hour_slot', hourSlot)
        .in('user_id', userIds),
      adminClient
        .from('push_subscriptions')
        .select('id, user_id, endpoint, p256dh, auth')
        .in('user_id', userIds),
    ]);

  const completedUsers = new Map<string, string>();
  for (const m of (momentsInSlot as Array<{ id: string; uploaded_by: string }>) ??
    []) {
    completedUsers.set(m.uploaded_by, m.id);
  }

  const existingPrompts = new Map<string, PromptDeliveryRow>();
  for (const pr of (promptsInSlot as PromptDeliveryRow[]) ?? []) {
    existingPrompts.set(pr.user_id, pr);
  }

  const subsByUser = new Map<string, StoredPushSubscription[]>();
  for (const sub of (subsData as StoredPushSubscription[]) ?? []) {
    const arr = subsByUser.get(sub.user_id) ?? [];
    arr.push(sub);
    subsByUser.set(sub.user_id, arr);
  }

  const report: HourlyDispatchReport = {
    hourSlot,
    evaluatedUsers: prefs.length,
    remindersCreated: 0,
    skippedQuietHours: 0,
    skippedPausedOrDisabled: 0,
    skippedAlreadyCompletedOrPending: 0,
    pushAttempted: 0,
    pushDelivered: 0,
    expiredSubscriptionsRemoved: 0,
    pushFailed: 0,
  };

  const nowIso = now.toISOString();
  const staleLeaseCutoff = new Date(
    now.getTime() - PUSH_CLAIM_LEASE_MS
  ).toISOString();

  for (const pref of prefs) {
    const completedMomentId = completedUsers.get(pref.user_id) ?? null;
    const existingPrompt = existingPrompts.get(pref.user_id) ?? null;
    const promptStatus = completedMomentId
      ? 'completed'
      : existingPrompt?.status ?? null;

    const evaluation = evaluatePartnerReminderState(pref, promptStatus, now);

    if (evaluation.status === 'disabled' || evaluation.status === 'paused') {
      report.skippedPausedOrDisabled += 1;
      continue;
    }

    if (evaluation.status === 'quiet_hours') {
      report.skippedQuietHours += 1;
      continue;
    }

    if (
      evaluation.status === 'completed' ||
      (existingPrompt && existingPrompt.status !== 'pending')
    ) {
      report.skippedAlreadyCompletedOrPending += 1;
      continue;
    }

    let promptRow: PromptDeliveryRow | null = existingPrompt;
    if (!promptRow) {
      const { data: insertedPrompt, error: insertPromptErr } = await adminClient
        .from('live_moment_prompts')
        .upsert(
          {
            couple_space_id: pref.couple_space_id,
            user_id: pref.user_id,
            hour_slot: hourSlot,
            partner_timezone: evaluation.localInfo.timezone,
            partner_local_hour: evaluation.localInfo.hour24,
            status: 'pending',
          },
          { onConflict: 'user_id,hour_slot', ignoreDuplicates: true }
        )
        .select(PROMPT_SELECT_COLS)
        .maybeSingle();

      if (insertPromptErr) {
        report.skippedAlreadyCompletedOrPending += 1;
        continue;
      }

      if (insertedPrompt) {
        promptRow = insertedPrompt as PromptDeliveryRow;
      } else {
        const { data: racedPrompt } = await adminClient
          .from('live_moment_prompts')
          .select(PROMPT_SELECT_COLS)
          .eq('user_id', pref.user_id)
          .eq('hour_slot', hourSlot)
          .maybeSingle();
        promptRow = (racedPrompt as PromptDeliveryRow | null) ?? null;
      }
    }

    if (!promptRow || promptRow.status !== 'pending') {
      report.skippedAlreadyCompletedOrPending += 1;
      continue;
    }

    let actedOnPrompt = false;

    if (!promptRow.in_app_notified_at) {
      const { data: claimedInApp, error: claimInAppErr } = await adminClient
        .from('live_moment_prompts')
        .update({ in_app_notified_at: nowIso })
        .eq('id', promptRow.id)
        .eq('status', 'pending')
        .is('in_app_notified_at', null)
        .select('id')
        .maybeSingle();

      if (!claimInAppErr && claimedInApp) {
        const { error: notifErr } = await adminClient
          .from('user_notifications')
          .insert({
            user_id: pref.user_id,
            couple_space_id: pref.couple_space_id,
            type: 'live_moment_reminder',
            title: 'Hourly Live Moment 📸',
            body: `Share a small real-life snapshot of your ${evaluation.localInfo.formattedTime} hour.`,
            link: '/live-moments?capture=1',
          });

        if (notifErr) {
          await adminClient
            .from('live_moment_prompts')
            .update({ in_app_notified_at: null })
            .eq('id', promptRow.id)
            .eq('in_app_notified_at', nowIso);
        } else {
          report.remindersCreated += 1;
          actedOnPrompt = true;
        }
      }
    }

    const userSubs = subsByUser.get(pref.user_id) ?? [];
    const canSendPush =
      Boolean(options.sendPushToUser) || isWebPushConfigured();

    if (!promptRow.push_sent_at && userSubs.length > 0 && canSendPush) {
      const { data: claimedPush, error: claimPushErr } = await adminClient
        .from('live_moment_prompts')
        .update({ push_claimed_at: nowIso })
        .eq('id', promptRow.id)
        .eq('status', 'pending')
        .is('push_sent_at', null)
        .or(`push_claimed_at.is.null,push_claimed_at.lt.${staleLeaseCutoff}`)
        .select('id')
        .maybeSingle();

      if (!claimPushErr && claimedPush) {
        actedOnPrompt = true;
        const pushPayload: WebPushPayload = {
          title: 'Velvet Hour — Live Moment 📸',
          body: `It's ${evaluation.localInfo.formattedTime} in ${evaluation.localInfo.cityLabel}. Capture this hour for your partner.`,
          url: '/live-moments?capture=1',
          tag: `live-moment-${hourSlot}`,
        };

        try {
          const pushResult = options.sendPushToUser
            ? await options.sendPushToUser(pref.user_id, userSubs, pushPayload)
            : await sendWebPushToSubscriptions(
                adminClient,
                userSubs,
                pushPayload
              );

          report.pushAttempted += pushResult.attempted;
          report.pushDelivered += pushResult.delivered;
          report.expiredSubscriptionsRemoved += pushResult.expiredRemoved;
          report.pushFailed += pushResult.failed;

          if (pushResult.delivered > 0) {
            await adminClient
              .from('live_moment_prompts')
              .update({ push_sent_at: nowIso })
              .eq('id', promptRow.id);
          } else {
            await adminClient
              .from('live_moment_prompts')
              .update({ push_claimed_at: null })
              .eq('id', promptRow.id)
              .eq('push_claimed_at', nowIso)
              .is('push_sent_at', null);
          }
        } catch {
          report.pushFailed += userSubs.length;
          await adminClient
            .from('live_moment_prompts')
            .update({ push_claimed_at: null })
            .eq('id', promptRow.id)
            .eq('push_claimed_at', nowIso)
            .is('push_sent_at', null);
        }
      }
    }

    if (!actedOnPrompt) {
      report.skippedAlreadyCompletedOrPending += 1;
    }
  }

  return report;
}
