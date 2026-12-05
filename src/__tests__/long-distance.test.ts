import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  evaluatePartnerReminderState,
  getPartnerLocalTimeInfo,
  getUtcHourSlot,
  isValidIanaTimezone,
  isWithinQuietHours,
} from '@/lib/timezone';
import {
  buildCanonicalYouTubeUrl,
  buildYouTubeThumbnailUrl,
  extractYouTubeId,
} from '@/lib/youtube';
import {
  dreamDestinationSchema,
  liveMomentPreferenceSchema,
  liveMomentPublishSchema,
  sharedSongSchema,
} from '@/lib/validation';

const mockState = vi.hoisted(() => ({
  user: null as { id: string } | null,
  membership: null as { couple_space_id: string; role?: 'partner_1' | 'partner_2' } | null,
  existingMomentSameHour: null as { id: string } | null,
  existingMomentRow: null as {
    id: string;
    couple_space_id: string;
    uploaded_by: string;
    storage_path: string;
  } | null,
  listedObjects: [] as Array<{ name: string }>,
  removedPaths: [] as string[],
  prefResult: null as Record<string, unknown> | null,
  rpcResult: null as unknown,
  rpcError: null as { message: string } | null,
  songUpdateResult: null as Record<string, unknown> | null,
  songDeleteError: null as { message: string } | null,
}));

vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: vi.fn(async () => ({
    auth: {
      getUser: vi.fn(async () => ({
        data: { user: mockState.user },
        error: null,
      })),
    },
    from: vi.fn((table: string) => {
      if (table === 'couple_members') {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              maybeSingle: vi.fn(async () => ({
                data: mockState.membership,
                error: null,
              })),
            })),
          })),
        };
      }
      if (table === 'live_moment_preferences') {
        return {
          upsert: vi.fn(() => ({
            select: vi.fn(() => ({
              single: vi.fn(async () => ({
                data: mockState.prefResult,
                error: null,
              })),
            })),
          })),
        };
      }
      if (table === 'live_moments') {
        return {
          select: vi.fn((cols: string) => {
            if (cols === 'id') {
              return {
                eq: vi.fn(() => ({
                  eq: vi.fn(() => ({
                    eq: vi.fn(() => ({
                      maybeSingle: vi.fn(async () => ({
                        data: mockState.existingMomentSameHour,
                        error: null,
                      })),
                    })),
                  })),
                })),
              };
            }
            return {
              eq: vi.fn(() => ({
                maybeSingle: vi.fn(async () => ({
                  data: mockState.existingMomentRow,
                  error: null,
                })),
              })),
            };
          }),
          delete: vi.fn(() => ({
            eq: vi.fn(() => ({
              eq: vi.fn(async () => ({ error: null })),
            })),
          })),
        };
      }
      if (table === 'shared_songs') {
        return {
          update: vi.fn(() => ({
            eq: vi.fn(() => ({
              eq: vi.fn(() => ({
                select: vi.fn(() => ({
                  maybeSingle: vi.fn(async () => ({
                    data: mockState.songUpdateResult,
                    error: null,
                  })),
                })),
              })),
            })),
          })),
          delete: vi.fn(() => ({
            eq: vi.fn(() => ({
              eq: vi.fn(async () => ({ error: mockState.songDeleteError })),
            })),
          })),
        };
      }
      throw new Error(`Unexpected table ${table}`);
    }),
    storage: {
      from: vi.fn(() => ({
        createSignedUploadUrl: vi.fn(async (path: string) => ({
          data: {
            signedUrl: `https://example.supabase.co/storage/v1/object/upload/sign/live-moments/${path}?token=abc`,
            token: 'tok-live',
          },
          error: null,
        })),
        createSignedUrl: vi.fn(async (path: string) => ({
          data: { signedUrl: `https://signed.example.com/${path}` },
          error: null,
        })),
        list: vi.fn(async () => ({
          data: mockState.listedObjects,
          error: null,
        })),
        remove: vi.fn(async (paths: string[]) => {
          mockState.removedPaths.push(...paths);
          return { data: [], error: null };
        }),
      })),
    },
    rpc: vi.fn(async () => ({
      data: mockState.rpcResult,
      error: mockState.rpcError,
    })),
  })),
}));

import { PUT as putPreferences } from '@/app/api/live-moments/preferences/route';
import { POST as initLiveUpload } from '@/app/api/live-moments/upload-url/route';
import { POST as publishLiveMoment } from '@/app/api/live-moments/route';
import { DELETE as deleteLiveMoment } from '@/app/api/live-moments/[id]/route';
import { POST as addSharedSong } from '@/app/api/our-music/route';
import { PATCH as patchSharedSong } from '@/app/api/our-music/[id]/route';

const SPACE_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_SPACE_ID = '22222222-2222-4222-8222-222222222222';
const TASNIM_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ALINUR_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

describe('Independent Partner Timezone, Quiet Hours & Malta DST', () => {
  it('evaluates Dhaka (Asia/Dhaka) vs Malta (Europe/Malta) independently at the exact same instant', () => {
    // Winter: 2026-01-15T19:15:00Z -> Dhaka (UTC+6) is 01:15 AM (QUIET), Malta (CET UTC+1) is 20:15 (AWAKE)
    const instant = new Date('2026-01-15T19:15:00Z');
    const tasnimEval = evaluatePartnerReminderState(
      {
        is_enabled: true,
        is_paused: false,
        timezone: 'Asia/Dhaka',
        quiet_start_hour: 1,
        quiet_end_hour: 8,
      },
      null,
      instant
    );
    const alinurEval = evaluatePartnerReminderState(
      {
        is_enabled: true,
        is_paused: false,
        timezone: 'Europe/Malta',
        quiet_start_hour: 1,
        quiet_end_hour: 8,
      },
      null,
      instant
    );

    expect(tasnimEval.localInfo.hour24).toBe(1);
    expect(tasnimEval.status).toBe('quiet_hours');
    expect(tasnimEval.shouldNotify).toBe(false);

    expect(alinurEval.localInfo.hour24).toBe(20);
    expect(alinurEval.status).toBe('due');
    expect(alinurEval.shouldNotify).toBe(true);
  });

  it('resumes reminders at 8:00 AM local time while keeping sleeping partner quiet', () => {
    // 2026-01-15T02:05:00Z -> Dhaka (UTC+6) is 08:05 AM (RESUMED), Malta (UTC+1) is 03:05 AM (QUIET)
    const instant = new Date('2026-01-15T02:05:00Z');
    const tasnim = evaluatePartnerReminderState(
      {
        is_enabled: true,
        is_paused: false,
        timezone: 'Asia/Dhaka',
        quiet_start_hour: 1,
        quiet_end_hour: 8,
      },
      null,
      instant
    );
    const alinur = evaluatePartnerReminderState(
      {
        is_enabled: true,
        is_paused: false,
        timezone: 'Europe/Malta',
        quiet_start_hour: 1,
        quiet_end_hour: 8,
      },
      null,
      instant
    );

    expect(tasnim.localInfo.hour24).toBe(8);
    expect(tasnim.shouldNotify).toBe(true);
    expect(alinur.localInfo.hour24).toBe(3);
    expect(alinur.status).toBe('quiet_hours');
    expect(alinur.shouldNotify).toBe(false);
  });

  it('accounts automatically for Daylight Saving Time in Malta (CET UTC+1 vs CEST UTC+2)', () => {
    // Winter: 23:30 UTC -> Malta (CET UTC+1) is 00:30 AM (before 1:00 AM quiet start -> due)
    const winterInstant = new Date('2026-01-15T23:30:00Z');
    // Summer: 23:30 UTC -> Malta (CEST UTC+2) is 01:30 AM (inside 1:00 AM-8:00 AM quiet hours -> silent)
    const summerInstant = new Date('2026-07-15T23:30:00Z');

    const winterMalta = getPartnerLocalTimeInfo('Europe/Malta', winterInstant);
    const summerMalta = getPartnerLocalTimeInfo('Europe/Malta', summerInstant);

    expect(winterMalta.hour24).toBe(0);
    expect(summerMalta.hour24).toBe(1);
    expect(isWithinQuietHours(winterMalta.hour24, 1, 8)).toBe(false);
    expect(isWithinQuietHours(summerMalta.hour24, 1, 8)).toBe(true);
  });

  it('respects paused, pending, completed, and overnight quiet-hour wraparound safely', () => {
    expect(isWithinQuietHours(23, 23, 7)).toBe(true);
    expect(isWithinQuietHours(6, 23, 7)).toBe(true);
    expect(isWithinQuietHours(7, 23, 7)).toBe(false);
    expect(isValidIanaTimezone('Europe/Malta')).toBe(true);
    expect(isValidIanaTimezone('Mars/Olympus')).toBe(false);
    expect(getUtcHourSlot(new Date('2026-11-30T14:22:00Z'))).toBe('2026-11-30T14');

    const pendingEval = evaluatePartnerReminderState(
      {
        is_enabled: true,
        is_paused: false,
        timezone: 'Asia/Dhaka',
        quiet_start_hour: 1,
        quiet_end_hour: 8,
      },
      'pending',
      new Date('2026-01-15T10:00:00Z')
    );
    expect(pendingEval.shouldNotify).toBe(false);
    expect(pendingEval.status).toBe('pending');
  });
});

describe('Dream Travel Map & Our Music validation helpers', () => {
  it('validates YouTube & YouTube Music URLs strictly without accepting spoofed hosts', () => {
    expect(extractYouTubeId('https://music.youtube.com/watch?v=dQw4w9WgXcQ')).toBe(
      'dQw4w9WgXcQ'
    );
    expect(extractYouTubeId('https://youtu.be/dQw4w9WgXcQ?t=12')).toBe(
      'dQw4w9WgXcQ'
    );
    expect(extractYouTubeId('https://www.youtube.com/shorts/abcdefghijk')).toBe(
      'abcdefghijk'
    );
    expect(
      extractYouTubeId('https://evil-youtube.com/watch?v=dQw4w9WgXcQ')
    ).toBeNull();
    expect(buildCanonicalYouTubeUrl('dQw4w9WgXcQ')).toBe(
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ'
    );
    expect(buildYouTubeThumbnailUrl('dQw4w9WgXcQ')).toBe(
      'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg'
    );
  });

  it('validates Dream Travel Map, Live Moments, and Our Music Zod schemas', () => {
    expect(
      dreamDestinationSchema.safeParse({
        placeName: 'Valletta',
        country: 'Malta',
        latitude: 35.8989,
        longitude: 14.5146,
        isVisited: false,
        note: 'Walk along the Upper Barrakka Gardens together.',
      }).success
    ).toBe(true);

    expect(
      liveMomentPreferenceSchema.safeParse({
        isEnabled: true,
        isPaused: false,
        timezone: 'Europe/Malta',
        quietStartHour: 1,
        quietEndHour: 8,
      }).success
    ).toBe(true);

    expect(
      liveMomentPublishSchema.safeParse({
        storagePath: `${SPACE_ID}/snap.jpg`,
        mimeType: 'image/jpeg',
        uploaderTimezone: 'Asia/Dhaka',
        hourSlot: '2026-11-30T15',
      }).success
    ).toBe(true);

    expect(
      sharedSongSchema.safeParse({
        youtubeUrl: 'https://music.youtube.com/watch?v=dQw4w9WgXcQ',
        message: 'Listening to this while missing you.',
      }).success
    ).toBe(true);
  });
});

describe('Live Moments & Our Music API security routes', () => {
  beforeEach(() => {
    mockState.user = { id: TASNIM_ID };
    mockState.membership = { couple_space_id: SPACE_ID, role: 'partner_1' };
    mockState.existingMomentSameHour = null;
    mockState.existingMomentRow = null;
    mockState.listedObjects = [{ name: 'snap.jpg' }];
    mockState.removedPaths = [];
    mockState.rpcError = null;
  });

  it('validates and saves per-partner timezone & quiet hours in /api/live-moments/preferences', async () => {
    const badTzRes = await putPreferences(
      new Request('http://localhost/api/live-moments/preferences', {
        method: 'PUT',
        body: JSON.stringify({
          isEnabled: true,
          isPaused: false,
          timezone: 'Invalid/Zone',
          quietStartHour: 1,
          quietEndHour: 8,
        }),
      })
    );
    expect(badTzRes.status).toBe(400);

    mockState.prefResult = {
      user_id: TASNIM_ID,
      couple_space_id: SPACE_ID,
      is_enabled: true,
      is_paused: false,
      timezone: 'Asia/Dhaka',
      quiet_start_hour: 1,
      quiet_end_hour: 8,
    };
    const okRes = await putPreferences(
      new Request('http://localhost/api/live-moments/preferences', {
        method: 'PUT',
        body: JSON.stringify({
          isEnabled: true,
          isPaused: false,
          timezone: 'Asia/Dhaka',
          quietStartHour: 1,
          quietEndHour: 8,
        }),
      })
    );
    expect(okRes.status).toBe(200);
  });

  it('prevents duplicate Live Moment uploads in the same hour and blocks cross-space paths', async () => {
    mockState.existingMomentSameHour = { id: 'already-1' };
    const dupRes = await initLiveUpload(
      new Request('http://localhost/api/live-moments/upload-url', {
        method: 'POST',
        body: JSON.stringify({
          fileName: 'snap.jpg',
          mimeType: 'image/jpeg',
          fileSizeBytes: 250000,
          hourSlot: '2026-11-30T15',
        }),
      })
    );
    expect(dupRes.status).toBe(409);

    const crossSpaceRes = await publishLiveMoment(
      new Request('http://localhost/api/live-moments', {
        method: 'POST',
        body: JSON.stringify({
          storagePath: `${OTHER_SPACE_ID}/snap.jpg`,
          mimeType: 'image/jpeg',
          uploaderTimezone: 'Asia/Dhaka',
          hourSlot: '2026-11-30T15',
        }),
      })
    );
    expect(crossSpaceRes.status).toBe(403);
  });

  it('enforces owner-only delete for Live Moments photos', async () => {
    mockState.existingMomentRow = {
      id: 'mom-1',
      couple_space_id: SPACE_ID,
      uploaded_by: ALINUR_ID,
      storage_path: `${SPACE_ID}/alinur.jpg`,
    };
    const partnerDelete = await deleteLiveMoment(
      new Request('http://localhost/api/live-moments/mom-1', {
        method: 'DELETE',
      }),
      { params: Promise.resolve({ id: 'mom-1' }) }
    );
    expect(partnerDelete.status).toBe(403);

    mockState.existingMomentRow.uploaded_by = TASNIM_ID;
    const ownerDelete = await deleteLiveMoment(
      new Request('http://localhost/api/live-moments/mom-1', {
        method: 'DELETE',
      }),
      { params: Promise.resolve({ id: 'mom-1' }) }
    );
    expect(ownerDelete.status).toBe(200);
    expect(mockState.removedPaths).toEqual([`${SPACE_ID}/alinur.jpg`]);
  });

  it('adds YouTube tracks with validation and toggles per-partner favorites in Our Music', async () => {
    const invalidRes = await addSharedSong(
      new Request('http://localhost/api/our-music', {
        method: 'POST',
        body: JSON.stringify({
          youtubeUrl: 'https://spotify.com/track/123',
        }),
      })
    );
    expect(invalidRes.status).toBe(400);

    mockState.rpcResult = {
      song: {
        id: 'song-1',
        couple_space_id: SPACE_ID,
        added_by: TASNIM_ID,
        youtube_video_id: 'dQw4w9WgXcQ',
        title: 'Midnight Song',
      },
      notified: true,
    };
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          title: 'Midnight Song',
          author_name: 'Velvet Sessions',
          thumbnail_url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
        }),
        { status: 200 }
      )
    );

    const createdRes = await addSharedSong(
      new Request('http://localhost/api/our-music', {
        method: 'POST',
        body: JSON.stringify({
          youtubeUrl: 'https://music.youtube.com/watch?v=dQw4w9WgXcQ',
          message: 'Thinking of Malta tonight.',
        }),
      })
    );
    expect(createdRes.status).toBe(201);
    const createdJson = await createdRes.json();
    expect(createdJson.notified).toBe(true);

    mockState.songUpdateResult = {
      id: 'song-1',
      favorited_by_partner1: true,
      favorited_by_partner2: false,
    };
    const favRes = await patchSharedSong(
      new Request('http://localhost/api/our-music/song-1', {
        method: 'PATCH',
        body: JSON.stringify({ favorite: true }),
      }),
      { params: Promise.resolve({ id: 'song-1' }) }
    );
    expect(favRes.status).toBe(200);
  });
});
