import * as webpush from 'web-push';
import type { SupabaseClient } from '@supabase/supabase-js';

export interface WebPushPayload {
  title: string;
  body: string;
  url: string;
  tag?: string;
}

export interface StoredPushSubscription {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface PushDeliverySummary {
  attempted: number;
  delivered: number;
  expiredRemoved: number;
  failed: number;
}

export function isWebPushConfigured(): boolean {
  if (typeof window !== 'undefined') return false;
  return Boolean(
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() &&
      process.env.VAPID_PRIVATE_KEY?.trim() &&
      process.env.VAPID_SUBJECT?.trim()
  );
}

function getVapidConfig(): {
  subject: string;
  publicKey: string;
  privateKey: string;
} | null {
  if (typeof window !== 'undefined') {
    throw new Error('Server-only Web Push cannot run in browser context.');
  }
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  const subject = process.env.VAPID_SUBJECT?.trim();
  if (!publicKey || !privateKey || !subject) {
    return null;
  }
  return { subject, publicKey, privateKey };
}

export function isExpiredSubscriptionError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const statusCode =
    'statusCode' in err ? Number((err as { statusCode?: unknown }).statusCode) : NaN;
  return statusCode === 404 || statusCode === 410;
}

export async function sendWebPushToSubscriptions(
  adminClient: SupabaseClient,
  subscriptions: StoredPushSubscription[],
  payload: WebPushPayload,
  sendNotificationFn: typeof webpush.sendNotification = webpush.sendNotification
): Promise<PushDeliverySummary> {
  if (typeof window !== 'undefined') {
    throw new Error('Web Push delivery is strictly server-side.');
  }

  const vapid = getVapidConfig();
  if (!vapid || subscriptions.length === 0) {
    return { attempted: 0, delivered: 0, expiredRemoved: 0, failed: 0 };
  }

  webpush.setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);

  let delivered = 0;
  let failed = 0;
  const expiredIds: string[] = [];
  const serializedPayload = JSON.stringify(payload);

  await Promise.all(
    subscriptions.map(async (sub) => {
      try {
        await sendNotificationFn(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.p256dh,
              auth: sub.auth,
            },
          },
          serializedPayload,
          { TTL: 3600 }
        );
        delivered += 1;
      } catch (err) {
        if (isExpiredSubscriptionError(err)) {
          expiredIds.push(sub.id);
        } else {
          failed += 1;
        }
      }
    })
  );

  if (expiredIds.length > 0) {
    await adminClient
      .from('push_subscriptions')
      .delete()
      .in('id', expiredIds);
  }

  return {
    attempted: subscriptions.length,
    delivered,
    expiredRemoved: expiredIds.length,
    failed,
  };
}

export async function sendWebPushToUser(
  adminClient: SupabaseClient,
  userId: string,
  payload: WebPushPayload,
  sendNotificationFn?: typeof webpush.sendNotification
): Promise<PushDeliverySummary> {
  const { data, error } = await adminClient
    .from('push_subscriptions')
    .select('id, user_id, endpoint, p256dh, auth')
    .eq('user_id', userId);

  if (error || !data || data.length === 0) {
    return { attempted: 0, delivered: 0, expiredRemoved: 0, failed: 0 };
  }

  return sendWebPushToSubscriptions(
    adminClient,
    data as StoredPushSubscription[],
    payload,
    sendNotificationFn
  );
}
