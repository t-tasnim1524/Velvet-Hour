import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { generateVAPIDKeys } from 'web-push';
import { dispatchHourlyLiveMomentReminders } from '@/lib/live-moments/dispatcher';
import {
  isExpiredSubscriptionError,
  sendWebPushToSubscriptions,
  type StoredPushSubscription,
} from '@/lib/web-push';

const dispatchMockState = vi.hoisted(() => ({
  cronAdminClient: null as unknown as SupabaseClient,
  authUser: null as { id: string } | null,
  savedSubscriptions: [] as Array<Record<string, unknown>>,
}));

vi.mock('@/lib/supabase/server', () => ({
  createAdminSupabaseClient: vi.fn(() => dispatchMockState.cronAdminClient),
  createServerSupabaseClient: vi.fn(async () => ({
    auth: {
      getUser: vi.fn(async () => ({
        data: { user: dispatchMockState.authUser },
        error: null,
      })),
    },
    from: vi.fn((table: string) => {
      if (table === 'couple_members') {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              maybeSingle: vi.fn(async () => ({
                data: { couple_space_id: 'space-1' },
                error: null,
              })),
            })),
          })),
        };
      }
      if (table === 'push_subscriptions') {
        return {
          upsert: vi.fn(async (payload: Record<string, unknown>) => {
            dispatchMockState.savedSubscriptions.push(payload);
            return { error: null };
          }),
          select: vi.fn(() => ({
            eq: vi.fn(async () => ({ count: 0, error: null })),
          })),
          delete: vi.fn(() => ({
            eq: vi.fn(() => ({
              eq: vi.fn(async () => ({ error: null })),
            })),
          })),
        };
      }
      if (table === 'live_moment_preferences') {
        return {
          update: vi.fn(() => ({
            eq: vi.fn(async () => ({ error: null })),
          })),
        };
      }
      throw new Error(`Unexpected table ${table}`);
    }),
  })),
}));

import {
  GET as dispatchGet,
  POST as dispatchPost,
} from '@/app/api/live-moments/dispatch/route';
import { POST as pushSubscribePost } from '@/app/api/live-moments/push-subscribe/route';

interface MockPromptRecord {
  id: string;
  user_id: string;
  hour_slot: string;
  status: 'pending' | 'completed' | 'missed';
  in_app_notified_at: string | null;
  push_claimed_at: string | null;
  push_sent_at: string | null;
}

interface MockAdminSeed {
  preferences: Array<Record<string, unknown>>;
  momentsInSlot?: Array<{ id: string; uploaded_by: string }>;
  promptsInSlot?: Array<Partial<MockPromptRecord> & { user_id: string; status: 'pending' | 'completed' | 'missed' }>;
  subscriptions?: StoredPushSubscription[];
  simulateConcurrentClaimUsers?: Set<string>;
}

function createFakeAdminClient(seed: MockAdminSeed) {
  const insertedPrompts: Array<Record<string, unknown>> = [];
  const insertedNotifications: Array<Record<string, unknown>> = [];
  const deletedSubscriptionIds: string[] = [];

  const promptRows = new Map<string, MockPromptRecord>();
  for (const initial of seed.promptsInSlot ?? []) {
    const row: MockPromptRecord = {
      id: initial.id ?? `prompt-${initial.user_id}`,
      user_id: initial.user_id,
      hour_slot: initial.hour_slot ?? '2026-01-15T12',
      status: initial.status,
      in_app_notified_at: initial.in_app_notified_at ?? null,
      push_claimed_at: initial.push_claimed_at ?? null,
      push_sent_at: initial.push_sent_at ?? null,
    };
    promptRows.set(row.user_id, row);
  }

  function makeUpdateChain(patch: Record<string, unknown>) {
    const filters: Array<(row: MockPromptRecord) => boolean> = [];

    const applyMatching = (): MockPromptRecord | null => {
      for (const row of promptRows.values()) {
        if (filters.every((fn) => fn(row))) {
          Object.assign(row, patch);
          return { ...row };
        }
      }
      return null;
    };

    let applied = false;
    let updatedRow: MockPromptRecord | null = null;
    const ensureApplied = () => {
      if (!applied) {
        applied = true;
        updatedRow = applyMatching();
      }
      return updatedRow;
    };

    const chain = {
      eq(col: string, val: unknown) {
        filters.push((row) => (row as unknown as Record<string, unknown>)[col] === val);
        return chain;
      },
      lt(col: string, val: string) {
        filters.push((row) => String((row as unknown as Record<string, unknown>)[col]) < val);
        return chain;
      },
      is(col: string, val: unknown) {
        filters.push((row) => (row as unknown as Record<string, unknown>)[col] === val);
        return chain;
      },
      or(expr: string) {
        // Supports: push_claimed_at.is.null,push_claimed_at.lt.<iso>
        const parts = expr.split(',');
        filters.push((row) =>
          parts.some((p) => {
            if (p === 'push_claimed_at.is.null') return row.push_claimed_at === null;
            if (p.startsWith('push_claimed_at.lt.')) {
              const cutoff = p.slice('push_claimed_at.lt.'.length);
              return row.push_claimed_at !== null && row.push_claimed_at < cutoff;
            }
            return false;
          })
        );
        return chain;
      },
      select() {
        return {
          maybeSingle: async () => ({ data: ensureApplied(), error: null }),
        };
      },
      then(onFulfilled: (value: { error: null }) => unknown) {
        ensureApplied();
        return Promise.resolve({ error: null }).then(onFulfilled);
      },
    };
    return chain;
  }

  const client = {
    from: vi.fn((table: string) => {
      if (table === 'live_moment_prompts') {
        return {
          update: vi.fn((patch: Record<string, unknown>) => makeUpdateChain(patch)),
          select: vi.fn(() => {
            const filters: Array<(row: MockPromptRecord) => boolean> = [];
            const selectChain = {
              eq(col: string, val: unknown) {
                filters.push((row) => (row as unknown as Record<string, unknown>)[col] === val);
                return selectChain;
              },
              in: async (_col: string, ids: string[]) => ({
                data: Array.from(promptRows.values())
                  .filter((r) => ids.includes(r.user_id))
                  .map((r) => ({ ...r })),
                error: null,
              }),
              maybeSingle: async () => {
                const match = Array.from(promptRows.values()).find((row) =>
                  filters.every((fn) => fn(row))
                );
                return { data: match ? { ...match } : null, error: null };
              },
            };
            return selectChain;
          }),
          upsert: vi.fn((row: Record<string, unknown>) => ({
            select: vi.fn(() => ({
              maybeSingle: vi.fn(async () => {
                const uid = String(row.user_id);
                if (seed.simulateConcurrentClaimUsers?.has(uid)) {
                  if (!promptRows.has(uid)) {
                    promptRows.set(uid, {
                      id: `prompt-${uid}`,
                      user_id: uid,
                      hour_slot: String(row.hour_slot),
                      status: 'pending',
                      in_app_notified_at: new Date().toISOString(),
                      push_claimed_at: null,
                      push_sent_at: new Date().toISOString(),
                    });
                  }
                  return { data: null, error: null };
                }
                if (promptRows.has(uid)) {
                  return { data: null, error: null };
                }
                const created: MockPromptRecord = {
                  id: `prompt-${uid}`,
                  user_id: uid,
                  hour_slot: String(row.hour_slot),
                  status: 'pending',
                  in_app_notified_at: null,
                  push_claimed_at: null,
                  push_sent_at: null,
                };
                promptRows.set(uid, created);
                insertedPrompts.push(row);
                return { data: { ...created }, error: null };
              }),
            })),
          })),
        };
      }

      if (table === 'live_moment_preferences') {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(async () => ({
              data: seed.preferences,
              error: null,
            })),
          })),
        };
      }

      if (table === 'live_moments') {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              in: vi.fn(async () => ({
                data: seed.momentsInSlot ?? [],
                error: null,
              })),
            })),
          })),
        };
      }

      if (table === 'push_subscriptions') {
        return {
          select: vi.fn(() => ({
            in: vi.fn(async () => ({
              data: seed.subscriptions ?? [],
              error: null,
            })),
          })),
          delete: vi.fn(() => ({
            in: vi.fn(async (_col: string, ids: string[]) => {
              deletedSubscriptionIds.push(...ids);
              return { error: null };
            }),
          })),
        };
      }

      if (table === 'user_notifications') {
        return {
          insert: vi.fn(async (row: Record<string, unknown>) => {
            insertedNotifications.push(row);
            return { error: null };
          }),
        };
      }

      throw new Error(`Unexpected admin table ${table}`);
    }),
  } as unknown as SupabaseClient;

  return {
    client,
    insertedPrompts,
    insertedNotifications,
    deletedSubscriptionIds,
    promptRows,
  };
}

describe('Server-side Live Moments hourly scheduler & Web Push', () => {
  const originalEnv = { ...process.env };
  const testVapid = generateVAPIDKeys();

  beforeEach(() => {
    process.env = {
      ...originalEnv,
      CRON_SECRET: 'super-secret-cron-token',
      NEXT_PUBLIC_VAPID_PUBLIC_KEY: testVapid.publicKey,
      VAPID_PRIVATE_KEY: testVapid.privateKey,
      VAPID_SUBJECT: 'mailto:test@example.com',
    };
    dispatchMockState.authUser = { id: 'tasnim-id' };
    dispatchMockState.savedSubscriptions = [];
  });

  afterEach(() => {
    process.env = originalEnv;
    vi.restoreAllMocks();
  });

  it('notifies Malta while keeping Dhaka silent at 1:00 AM Dhaka (winter CET)', async () => {
    // 2026-01-15T19:00:00Z -> Dhaka = 01:00 AM (quiet), Malta = 20:00 PM (awake)
    const { client, insertedNotifications } = createFakeAdminClient({
      preferences: [
        {
          user_id: 'tasnim-id',
          couple_space_id: 'space-1',
          is_enabled: true,
          is_paused: false,
          timezone: 'Asia/Dhaka',
          quiet_start_hour: 1,
          quiet_end_hour: 8,
          push_enabled: true,
        },
        {
          user_id: 'alinur-id',
          couple_space_id: 'space-1',
          is_enabled: true,
          is_paused: false,
          timezone: 'Europe/Malta',
          quiet_start_hour: 1,
          quiet_end_hour: 8,
          push_enabled: true,
        },
      ],
      subscriptions: [
        {
          id: 'sub-tasnim',
          user_id: 'tasnim-id',
          endpoint: 'https://push.example/tasnim',
          p256dh: 'p1',
          auth: 'a1',
        },
        {
          id: 'sub-alinur',
          user_id: 'alinur-id',
          endpoint: 'https://push.example/alinur',
          p256dh: 'p2',
          auth: 'a2',
        },
      ],
    });

    const pushedTo: string[] = [];
    const report = await dispatchHourlyLiveMomentReminders(client, {
      now: new Date('2026-01-15T19:00:00Z'),
      sendPushToUser: async (userId, subs) => {
        pushedTo.push(userId);
        return {
          attempted: subs.length,
          delivered: subs.length,
          expiredRemoved: 0,
          failed: 0,
        };
      },
    });

    expect(report.remindersCreated).toBe(1);
    expect(report.skippedQuietHours).toBe(1);
    expect(insertedNotifications).toHaveLength(1);
    expect(insertedNotifications[0].user_id).toBe('alinur-id');
    expect(pushedTo).toEqual(['alinur-id']);
  });

  it('handles Malta Daylight Saving Time (winter 00:00 awake vs summer 01:00 quiet)', async () => {
    const maltaOnlyPref = [
      {
        user_id: 'alinur-id',
        couple_space_id: 'space-1',
        is_enabled: true,
        is_paused: false,
        timezone: 'Europe/Malta',
        quiet_start_hour: 1,
        quiet_end_hour: 8,
        push_enabled: false,
      },
    ];

    const winterDb = createFakeAdminClient({ preferences: maltaOnlyPref });
    const winterReport = await dispatchHourlyLiveMomentReminders(
      winterDb.client,
      { now: new Date('2026-01-15T23:00:00Z') } // 00:00 CET -> awake!
    );
    expect(winterReport.remindersCreated).toBe(1);
    expect(winterReport.skippedQuietHours).toBe(0);

    const summerDb = createFakeAdminClient({ preferences: maltaOnlyPref });
    const summerReport = await dispatchHourlyLiveMomentReminders(
      summerDb.client,
      { now: new Date('2026-07-15T23:00:00Z') } // 01:00 CEST -> quiet!
    );
    expect(summerReport.remindersCreated).toBe(0);
    expect(summerReport.skippedQuietHours).toBe(1);
  });

  it('prevents duplicate reminders when rerun or claimed concurrently while website is open', async () => {
    const db = createFakeAdminClient({
      preferences: [
        {
          user_id: 'tasnim-id',
          couple_space_id: 'space-1',
          is_enabled: true,
          is_paused: false,
          timezone: 'Asia/Dhaka',
          quiet_start_hour: 1,
          quiet_end_hour: 8,
          push_enabled: true,
        },
        {
          user_id: 'alinur-id',
          couple_space_id: 'space-1',
          is_enabled: true,
          is_paused: false,
          timezone: 'Europe/Malta',
          quiet_start_hour: 1,
          quiet_end_hour: 8,
          push_enabled: true,
        },
      ],
      simulateConcurrentClaimUsers: new Set(['tasnim-id']),
    });

    // At 12:00 UTC -> Dhaka 18:00, Malta 13:00 (both awake)
    const first = await dispatchHourlyLiveMomentReminders(db.client, {
      now: new Date('2026-01-15T12:00:00Z'),
    });
    expect(first.remindersCreated).toBe(1); // Only Alinur; Tasnim was claimed concurrently

    const second = await dispatchHourlyLiveMomentReminders(db.client, {
      now: new Date('2026-01-15T12:00:00Z'),
    });
    expect(second.remindersCreated).toBe(0); // Alinur already claimed in first run
    expect(db.insertedNotifications).toHaveLength(1);
  });

  it('deletes expired (410/404) push subscriptions while preserving valid and transient (500) devices', async () => {
    expect(isExpiredSubscriptionError({ statusCode: 410 })).toBe(true);
    expect(isExpiredSubscriptionError({ statusCode: 404 })).toBe(true);
    expect(isExpiredSubscriptionError({ statusCode: 500 })).toBe(false);

    const db = createFakeAdminClient({ preferences: [] });
    const subs: StoredPushSubscription[] = [
      {
        id: 'sub-gone',
        user_id: 'tasnim-id',
        endpoint: 'https://push.example/expired',
        p256dh: 'k1',
        auth: 'a1',
      },
      {
        id: 'sub-ok',
        user_id: 'tasnim-id',
        endpoint: 'https://push.example/valid',
        p256dh: 'k2',
        auth: 'a2',
      },
      {
        id: 'sub-temp-err',
        user_id: 'tasnim-id',
        endpoint: 'https://push.example/temp500',
        p256dh: 'k3',
        auth: 'a3',
      },
    ];

    const summary = await sendWebPushToSubscriptions(
      db.client,
      subs,
      {
        title: 'Velvet Hour — Live Moment 📸',
        body: 'Capture this hour!',
        url: '/live-moments?capture=1',
      },
      (async (subscription: { endpoint: string }) => {
        if (subscription.endpoint.endsWith('/expired')) {
          throw { statusCode: 410 };
        }
        if (subscription.endpoint.endsWith('/temp500')) {
          throw { statusCode: 500 };
        }
        return { statusCode: 201, body: '', headers: {} };
      }) as never
    );

    expect(summary).toEqual({
      attempted: 3,
      delivered: 1,
      expiredRemoved: 1,
      failed: 1,
    });
    expect(db.deletedSubscriptionIds).toEqual(['sub-gone']);
  });

  it('rejects unauthorized requests to /api/live-moments/dispatch and accepts CRON_SECRET', async () => {
    const badRes = await dispatchGet(
      new Request('http://localhost/api/live-moments/dispatch', {
        headers: { authorization: 'Bearer wrong-token' },
      })
    );
    expect(badRes.status).toBe(401);

    const noAuthRes = await dispatchPost(
      new Request('http://localhost/api/live-moments/dispatch', {
        method: 'POST',
      })
    );
    expect(noAuthRes.status).toBe(401);

    delete process.env.CRON_SECRET;
    const unconfiguredRes = await dispatchGet(
      new Request('http://localhost/api/live-moments/dispatch', {
        headers: { authorization: 'Bearer anything' },
      })
    );
    expect(unconfiguredRes.status).toBe(503);

    process.env.CRON_SECRET = 'super-secret-cron-token';
    const { client } = createFakeAdminClient({ preferences: [] });
    dispatchMockState.cronAdminClient = client;

    const okRes = await dispatchGet(
      new Request('http://localhost/api/live-moments/dispatch', {
        headers: { authorization: 'Bearer super-secret-cron-token' },
      })
    );
    expect(okRes.status).toBe(200);
    const json = await okRes.json();
    expect(json.ok).toBe(true);
    expect(json.report.evaluatedUsers).toBe(0);
  });

  it('binds push_subscriptions strictly to authenticated user_id regardless of body fields', async () => {
    dispatchMockState.authUser = { id: 'tasnim-id' };
    const res = await pushSubscribePost(
      new Request('http://localhost/api/live-moments/push-subscribe', {
        method: 'POST',
        body: JSON.stringify({
          userId: 'alinur-id', // attempt to spoof partner user_id must be ignored
          endpoint: 'https://fcm.googleapis.com/fcm/send/abc123',
          p256dh: 'key-p256dh',
          auth: 'key-auth',
        }),
      })
    );
    expect(res.status).toBe(200);
    expect(dispatchMockState.savedSubscriptions[0].user_id).toBe('tasnim-id');
  });

  it('delivers Web Push once without duplicating in-app notification when tick already created a pending prompt', async () => {
    const db = createFakeAdminClient({
      preferences: [
        {
          user_id: 'tasnim-id',
          couple_space_id: 'space-1',
          is_enabled: true,
          is_paused: false,
          timezone: 'Asia/Dhaka',
          quiet_start_hour: 1,
          quiet_end_hour: 8,
          push_enabled: true,
        },
      ],
      promptsInSlot: [
        {
          id: 'prompt-from-tick',
          user_id: 'tasnim-id',
          hour_slot: '2026-01-15T12',
          status: 'pending',
          in_app_notified_at: '2026-01-15T12:00:05.000Z',
          push_claimed_at: null,
          push_sent_at: null,
        },
      ],
      subscriptions: [
        {
          id: 'sub-tasnim-phone',
          user_id: 'tasnim-id',
          endpoint: 'https://push.example/tasnim-phone',
          p256dh: 'k1',
          auth: 'a1',
        },
      ],
    });

    const pushedUserIds: string[] = [];
    const first = await dispatchHourlyLiveMomentReminders(db.client, {
      now: new Date('2026-01-15T12:01:00Z'),
      sendPushToUser: async (userId, subs) => {
        pushedUserIds.push(userId);
        return {
          attempted: subs.length,
          delivered: subs.length,
          expiredRemoved: 0,
          failed: 0,
        };
      },
    });

    expect(first.remindersCreated).toBe(0);
    expect(first.pushDelivered).toBe(1);
    expect(pushedUserIds).toEqual(['tasnim-id']);
    expect(db.insertedNotifications).toHaveLength(0);
    expect(db.promptRows.get('tasnim-id')?.push_sent_at).not.toBeNull();

    // Second run: both in-app and Web Push already delivered -> must skip both
    const second = await dispatchHourlyLiveMomentReminders(db.client, {
      now: new Date('2026-01-15T12:05:00Z'),
      sendPushToUser: async (userId, subs) => {
        pushedUserIds.push(userId);
        return {
          attempted: subs.length,
          delivered: subs.length,
          expiredRemoved: 0,
          failed: 0,
        };
      },
    });

    expect(second.remindersCreated).toBe(0);
    expect(second.pushAttempted).toBe(0);
    expect(second.skippedAlreadyCompletedOrPending).toBe(1);
    expect(pushedUserIds).toEqual(['tasnim-id']);
  });

  it('keeps Web Push retryable after transient failure without duplicating in-app notifications', async () => {
    const db = createFakeAdminClient({
      preferences: [
        {
          user_id: 'alinur-id',
          couple_space_id: 'space-1',
          is_enabled: true,
          is_paused: false,
          timezone: 'Europe/Malta',
          quiet_start_hour: 1,
          quiet_end_hour: 8,
          push_enabled: true,
        },
      ],
      subscriptions: [
        {
          id: 'sub-alinur',
          user_id: 'alinur-id',
          endpoint: 'https://push.example/alinur',
          p256dh: 'k2',
          auth: 'a2',
        },
      ],
    });

    // Run 1 (website closed): in-app created once, push fails transiently (500)
    const run1 = await dispatchHourlyLiveMomentReminders(db.client, {
      now: new Date('2026-01-15T12:00:00Z'),
      sendPushToUser: async (userId, subs) => {
        void userId;
        return {
          attempted: subs.length,
          delivered: 0,
          expiredRemoved: 0,
          failed: subs.length,
        };
      },
    });

    expect(run1.remindersCreated).toBe(1);
    expect(run1.pushFailed).toBe(1);
    expect(run1.pushDelivered).toBe(0);
    expect(db.insertedNotifications).toHaveLength(1);
    expect(db.promptRows.get('alinur-id')?.push_sent_at).toBeNull();
    expect(db.promptRows.get('alinur-id')?.push_claimed_at).toBeNull();

    // Run 2 (retry): must NOT duplicate in-app notification, MUST retry push and succeed
    const run2 = await dispatchHourlyLiveMomentReminders(db.client, {
      now: new Date('2026-01-15T12:01:00Z'),
      sendPushToUser: async (userId, subs) => {
        void userId;
        return {
          attempted: subs.length,
          delivered: subs.length,
          expiredRemoved: 0,
          failed: 0,
        };
      },
    });

    expect(run2.remindersCreated).toBe(0);
    expect(run2.pushDelivered).toBe(1);
    expect(db.insertedNotifications).toHaveLength(1);
    expect(db.promptRows.get('alinur-id')?.push_sent_at).not.toBeNull();

    // Run 3 (subsequent run): nothing left to send
    const run3 = await dispatchHourlyLiveMomentReminders(db.client, {
      now: new Date('2026-01-15T12:02:00Z'),
      sendPushToUser: async () => {
        throw new Error('Should not attempt duplicate push after delivery');
      },
    });

    expect(run3.remindersCreated).toBe(0);
    expect(run3.pushAttempted).toBe(0);
    expect(run3.skippedAlreadyCompletedOrPending).toBe(1);
  });

  it('prevents double delivery when two dispatch runs execute concurrently', async () => {
    const db = createFakeAdminClient({
      preferences: [
        {
          user_id: 'tasnim-id',
          couple_space_id: 'space-1',
          is_enabled: true,
          is_paused: false,
          timezone: 'Asia/Dhaka',
          quiet_start_hour: 1,
          quiet_end_hour: 8,
          push_enabled: true,
        },
      ],
      subscriptions: [
        {
          id: 'sub-tasnim',
          user_id: 'tasnim-id',
          endpoint: 'https://push.example/tasnim',
          p256dh: 'k1',
          auth: 'a1',
        },
      ],
    });

    let pushCount = 0;
    const [r1, r2] = await Promise.all([
      dispatchHourlyLiveMomentReminders(db.client, {
        now: new Date('2026-01-15T12:00:00Z'),
        sendPushToUser: async (_uid, subs) => {
          pushCount += 1;
          return { attempted: subs.length, delivered: subs.length, expiredRemoved: 0, failed: 0 };
        },
      }),
      dispatchHourlyLiveMomentReminders(db.client, {
        now: new Date('2026-01-15T12:00:00Z'),
        sendPushToUser: async (_uid, subs) => {
          pushCount += 1;
          return { attempted: subs.length, delivered: subs.length, expiredRemoved: 0, failed: 0 };
        },
      }),
    ]);

    expect(r1.remindersCreated + r2.remindersCreated).toBe(1);
    expect(r1.pushDelivered + r2.pushDelivered).toBe(1);
    expect(pushCount).toBe(1);
    expect(db.insertedNotifications).toHaveLength(1);
  });
});
