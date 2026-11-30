import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  VOICE_MAX_DURATION_SECONDS,
  VOICE_MAX_FILE_BYTES,
  extractFileExtension,
  formatAudioTime,
  normalizeWaveformPeaks,
  resolveVoiceMimeType,
  validateVoiceAudioFile,
} from '@/lib/voice-config';
import {
  voiceRecordingSchema,
  voiceUploadInitSchema,
} from '@/lib/validation';

const mockSupabaseState = vi.hoisted(() => ({
  user: null as { id: string } | null,
  membership: null as { couple_space_id: string } | null,
  signedUpload: {
    signedUrl: 'https://example.supabase.co/storage/v1/object/upload/sign/voice-recordings/space-1/song.m4a?token=abc',
    token: 'tok-123',
  } as { signedUrl: string; token: string } | null,
  signedUploadError: null as { message: string } | null,
  listedObjects: [] as Array<{ name: string }>,
  rpcResult: null as unknown,
  rpcError: null as { message: string } | null,
  recordingsList: [] as Array<Record<string, unknown>>,
  existingRecording: null as {
    id: string;
    couple_space_id: string;
    uploaded_by: string;
    storage_path: string;
  } | null,
  deleteError: null as { message: string } | null,
  removedPaths: [] as string[],
}));

vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: vi.fn(async () => ({
    auth: {
      getUser: vi.fn(async () => ({
        data: { user: mockSupabaseState.user },
        error: null,
      })),
    },
    from: vi.fn((table: string) => {
      if (table === 'couple_members') {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              maybeSingle: vi.fn(async () => ({
                data: mockSupabaseState.membership,
                error: null,
              })),
            })),
          })),
        };
      }
      if (table === 'voice_recordings') {
        return {
          select: vi.fn((cols: string) => {
            if (cols.includes('uploaded_by')) {
              return {
                eq: vi.fn(() => ({
                  maybeSingle: vi.fn(async () => ({
                    data: mockSupabaseState.existingRecording,
                    error: null,
                  })),
                })),
              };
            }
            return {
              eq: vi.fn(() => ({
                order: vi.fn(async () => ({
                  data: mockSupabaseState.recordingsList,
                  error: null,
                })),
              })),
            };
          }),
          delete: vi.fn(() => ({
            eq: vi.fn(() => ({
              eq: vi.fn(async () => ({
                error: mockSupabaseState.deleteError,
              })),
            })),
          })),
        };
      }
      throw new Error(`Unexpected table ${table}`);
    }),
    storage: {
      from: vi.fn(() => ({
        createSignedUploadUrl: vi.fn(async () => ({
          data: mockSupabaseState.signedUpload,
          error: mockSupabaseState.signedUploadError,
        })),
        createSignedUrl: vi.fn(async (path: string) => ({
          data: { signedUrl: `https://signed.example.com/${path}` },
          error: null,
        })),
        list: vi.fn(async () => ({
          data: mockSupabaseState.listedObjects,
          error: null,
        })),
        remove: vi.fn(async (paths: string[]) => {
          mockSupabaseState.removedPaths.push(...paths);
          return { data: [], error: null };
        }),
      })),
    },
    rpc: vi.fn(async () => ({
      data: mockSupabaseState.rpcResult,
      error: mockSupabaseState.rpcError,
    })),
  })),
}));

import { POST as initUploadPost } from '@/app/api/voice-recordings/upload-url/route';
import {
  GET as listRecordingsGet,
  POST as publishRecordingPost,
} from '@/app/api/voice-recordings/route';
import { DELETE as deleteRecording } from '@/app/api/voice-recordings/[id]/route';

const SPACE_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_SPACE_ID = '22222222-2222-4222-8222-222222222222';
const USER_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const USER_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const REC_ID = '99999999-9999-4999-8999-999999999999';

describe('Your Voice audio validation & helpers', () => {
  it('resolves desktop and mobile MIME types including missing Android/iOS MIME types', () => {
    expect(resolveVoiceMimeType({ type: 'audio/mpeg', name: 'song.mp3' })).toBe(
      'audio/mpeg'
    );
    expect(
      resolveVoiceMimeType({ type: 'audio/x-m4a', name: 'memo.m4a' })
    ).toBe('audio/x-m4a');
    expect(resolveVoiceMimeType({ type: '', name: 'iphone_memo.m4a' })).toBe(
      'audio/mp4'
    );
    expect(
      resolveVoiceMimeType({
        type: 'application/octet-stream',
        name: 'android_song.aac',
      })
    ).toBe('audio/aac');
    expect(resolveVoiceMimeType({ type: 'audio/mp4; codecs=mp4a', name: 'v.m4a' })).toBe(
      'audio/mp4'
    );
    expect(resolveVoiceMimeType({ type: 'image/jpeg', name: 'photo.jpg' })).toBeNull();
    expect(
      resolveVoiceMimeType({ type: 'application/octet-stream', name: 'payload.exe' })
    ).toBeNull();
  });

  it('rejects empty, oversized, and non-audio files cleanly', () => {
    expect(
      validateVoiceAudioFile({ type: 'audio/wav', size: 0, name: 'empty.wav' })
    ).toEqual({
      valid: false,
      error: 'Selected audio file is empty.',
    });

    expect(
      validateVoiceAudioFile({
        type: 'audio/mpeg',
        size: VOICE_MAX_FILE_BYTES + 1,
        name: 'huge.mp3',
      }).valid
    ).toBe(false);

    expect(
      validateVoiceAudioFile({
        type: 'video/mp4',
        size: 1024 * 500,
        name: 'video.mp4',
      }).valid
    ).toBe(false);

    expect(
      validateVoiceAudioFile({
        type: 'audio/webm',
        size: 2_500_000,
        name: 'night-song.webm',
      })
    ).toEqual({ valid: true, resolvedMime: 'audio/webm' });
  });

  it('formats audio durations and normalizes waveform peaks safely', () => {
    expect(extractFileExtension('Voice.Note.M4A')).toBe('m4a');
    expect(formatAudioTime(0)).toBe('0:00');
    expect(formatAudioTime(65)).toBe('1:05');
    expect(formatAudioTime(-4)).toBe('0:00');

    const fallback = normalizeWaveformPeaks(null, 40);
    expect(fallback).toHaveLength(40);
    expect(fallback.every((p) => p >= 0.12 && p <= 1)).toBe(true);

    const resampled = normalizeWaveformPeaks([0.01, 0.5, 2.4, 0.8], 8);
    expect(resampled).toHaveLength(8);
    expect(resampled[0]).toBe(0.12);
    expect(resampled.every((p) => p >= 0.12 && p <= 1)).toBe(true);
  });

  it('enforces voice Zod schemas including duration limit', () => {
    expect(
      voiceUploadInitSchema.safeParse({
        fileName: 'lullaby.m4a',
        mimeType: '',
        fileSizeBytes: 1_500_000,
      }).success
    ).toBe(true);

    expect(
      voiceRecordingSchema.safeParse({
        title: '   ',
        message: 'For Alinur',
        storagePath: `${SPACE_ID}/song.m4a`,
        mimeType: 'audio/mp4',
        fileSizeBytes: 1_500_000,
        durationSeconds: 185,
      }).success
    ).toBe(false);

    expect(
      voiceRecordingSchema.safeParse({
        title: 'Long Opera',
        message: '',
        storagePath: `${SPACE_ID}/opera.mp3`,
        mimeType: 'audio/mpeg',
        fileSizeBytes: 5_000_000,
        durationSeconds: VOICE_MAX_DURATION_SECONDS + 1,
      }).success
    ).toBe(false);
  });
});

describe('Your Voice API route security & upload flows', () => {
  beforeEach(() => {
    mockSupabaseState.user = { id: USER_A };
    mockSupabaseState.membership = { couple_space_id: SPACE_ID };
    mockSupabaseState.signedUploadError = null;
    mockSupabaseState.listedObjects = [{ name: 'abc-song.m4a' }];
    mockSupabaseState.rpcError = null;
    mockSupabaseState.recordingsList = [];
    mockSupabaseState.existingRecording = null;
    mockSupabaseState.deleteError = null;
    mockSupabaseState.removedPaths = [];
    mockSupabaseState.rpcResult = {
      recording: {
        id: REC_ID,
        couple_space_id: SPACE_ID,
        uploaded_by: USER_A,
        title: 'Midnight Song',
        message: 'Just for you',
        storage_path: `${SPACE_ID}/abc-song.m4a`,
        mime_type: 'audio/mp4',
        file_size_bytes: 1200000,
        duration_seconds: 112,
        waveform_peaks: [0.3, 0.7],
        client_upload_id: 'upload-uuid-1234',
        created_at: '2026-11-30T12:00:00Z',
        updated_at: '2026-11-30T12:00:00Z',
      },
      duplicate: false,
      notified: true,
    };
  });

  it('rejects unauthenticated and non-member requests to /upload-url', async () => {
    mockSupabaseState.user = null;
    const unauthRes = await initUploadPost(
      new Request('http://localhost/api/voice-recordings/upload-url', {
        method: 'POST',
        body: JSON.stringify({
          fileName: 'memo.m4a',
          mimeType: 'audio/mp4',
          fileSizeBytes: 50000,
        }),
      })
    );
    expect(unauthRes.status).toBe(401);

    mockSupabaseState.user = { id: USER_A };
    mockSupabaseState.membership = null;
    const noSpaceRes = await initUploadPost(
      new Request('http://localhost/api/voice-recordings/upload-url', {
        method: 'POST',
        body: JSON.stringify({
          fileName: 'memo.m4a',
          mimeType: 'audio/mp4',
          fileSizeBytes: 50000,
        }),
      })
    );
    expect(noSpaceRes.status).toBe(403);
  });

  it('returns signed upload metadata for mobile M4A files even with empty MIME type', async () => {
    const res = await initUploadPost(
      new Request('http://localhost/api/voice-recordings/upload-url', {
        method: 'POST',
        body: JSON.stringify({
          fileName: 'Voice Recording 001.m4a',
          mimeType: '',
          fileSizeBytes: 1_250_000,
        }),
      })
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.resolvedMime).toBe('audio/mp4');
    expect(json.storagePath).toMatch(new RegExp(`^${SPACE_ID}/.+\\.m4a$`));
    expect(json.signedUrl).toContain('voice-recordings');
    expect(json.clientUploadId).toBeTruthy();
  });

  it('blocks cross-space storage paths and missing storage objects when publishing', async () => {
    const crossSpaceRes = await publishRecordingPost(
      new Request('http://localhost/api/voice-recordings', {
        method: 'POST',
        body: JSON.stringify({
          title: 'Sneaky Track',
          storagePath: `${OTHER_SPACE_ID}/abc-song.m4a`,
          mimeType: 'audio/mp4',
          fileSizeBytes: 1200000,
          durationSeconds: 90,
          clientUploadId: 'upload-uuid-1234',
        }),
      })
    );
    expect(crossSpaceRes.status).toBe(403);

    mockSupabaseState.listedObjects = [];
    const missingFileRes = await publishRecordingPost(
      new Request('http://localhost/api/voice-recordings', {
        method: 'POST',
        body: JSON.stringify({
          title: 'Ghost Track',
          storagePath: `${SPACE_ID}/abc-song.m4a`,
          mimeType: 'audio/mp4',
          fileSizeBytes: 1200000,
          durationSeconds: 90,
          clientUploadId: 'upload-uuid-1234',
        }),
      })
    );
    expect(missingFileRes.status).toBe(400);
  });

  it('publishes verified upload, handles retry idempotently, and signs collection GET', async () => {
    const postRes = await publishRecordingPost(
      new Request('http://localhost/api/voice-recordings', {
        method: 'POST',
        body: JSON.stringify({
          title: 'Midnight Song',
          message: 'Just for you',
          storagePath: `${SPACE_ID}/abc-song.m4a`,
          mimeType: 'audio/mp4',
          fileSizeBytes: 1200000,
          durationSeconds: 112,
          waveformPeaks: [0.3, 0.7],
          clientUploadId: 'upload-uuid-1234',
        }),
      })
    );
    expect(postRes.status).toBe(201);
    const createdJson = await postRes.json();
    expect(createdJson.notified).toBe(true);
    expect(createdJson.duplicate).toBe(false);
    expect(createdJson.recording.signed_url).toContain('signed.example.com');

    // Retry with same clientUploadId returns 200 duplicate=true without re-notifying
    mockSupabaseState.rpcResult = {
      ...(mockSupabaseState.rpcResult as Record<string, unknown>),
      duplicate: true,
      notified: false,
    };
    const retryRes = await publishRecordingPost(
      new Request('http://localhost/api/voice-recordings', {
        method: 'POST',
        body: JSON.stringify({
          title: 'Midnight Song',
          message: 'Just for you',
          storagePath: `${SPACE_ID}/abc-song.m4a`,
          mimeType: 'audio/mp4',
          fileSizeBytes: 1200000,
          durationSeconds: 112,
          waveformPeaks: [0.3, 0.7],
          clientUploadId: 'upload-uuid-1234',
        }),
      })
    );
    expect(retryRes.status).toBe(200);
    const retryJson = await retryRes.json();
    expect(retryJson.duplicate).toBe(true);
    expect(retryJson.notified).toBe(false);

    mockSupabaseState.recordingsList = [createdJson.recording];
    const getRes = await listRecordingsGet();
    expect(getRes.status).toBe(200);
    const getJson = await getRes.json();
    expect(getJson.recordings).toHaveLength(1);
    expect(getJson.recordings[0].signed_url).toContain(
      `${SPACE_ID}/abc-song.m4a`
    );
  });

  it('enforces owner-only delete and removes private audio object', async () => {
    mockSupabaseState.existingRecording = {
      id: REC_ID,
      couple_space_id: SPACE_ID,
      uploaded_by: USER_B,
      storage_path: `${SPACE_ID}/partner-song.m4a`,
    };

    const nonOwnerDelete = await deleteRecording(
      new Request(`http://localhost/api/voice-recordings/${REC_ID}`, {
        method: 'DELETE',
      }),
      { params: Promise.resolve({ id: REC_ID }) }
    );
    expect(nonOwnerDelete.status).toBe(403);

    mockSupabaseState.existingRecording.uploaded_by = USER_A;
    const ownerDelete = await deleteRecording(
      new Request(`http://localhost/api/voice-recordings/${REC_ID}`, {
        method: 'DELETE',
      }),
      { params: Promise.resolve({ id: REC_ID }) }
    );
    expect(ownerDelete.status).toBe(200);
    expect(mockSupabaseState.removedPaths).toEqual([
      `${SPACE_ID}/partner-song.m4a`,
    ]);
  });
});
