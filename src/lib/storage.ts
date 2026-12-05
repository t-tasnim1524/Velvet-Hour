import {
  VOICE_ALLOWED_MIME_TYPES,
  VOICE_MAX_FILE_BYTES,
  validateVoiceAudioFile,
} from '@/lib/voice-config';

export type BucketName =
  | 'profile-images'
  | 'memory-photos'
  | 'letter-images'
  | 'letter-audio'
  | 'voice-recordings'
  | 'dream-destination-images'
  | 'live-moments'
  | 'future-home-images';

const BUCKET_RULES: Record<
  BucketName,
  { maxBytes: number; allowedMimeTypes: string[] }
> = {
  'profile-images': {
    maxBytes: 5 * 1024 * 1024,
    allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
  },
  'memory-photos': {
    maxBytes: 10 * 1024 * 1024,
    allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/heic'],
  },
  'dream-destination-images': {
    maxBytes: 10 * 1024 * 1024,
    allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/heic'],
  },
  'live-moments': {
    maxBytes: 10 * 1024 * 1024,
    allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/heic'],
  },
  'future-home-images': {
    maxBytes: 10 * 1024 * 1024,
    allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/heic'],
  },
  'letter-images': {
    maxBytes: 10 * 1024 * 1024,
    allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
  },
  'letter-audio': {
    maxBytes: 15 * 1024 * 1024,
    allowedMimeTypes: [
      'audio/webm',
      'audio/ogg',
      'audio/mpeg',
      'audio/mp3',
      'audio/mp4',
      'audio/wav',
      'audio/x-wav',
    ],
  },
  'voice-recordings': {
    maxBytes: VOICE_MAX_FILE_BYTES,
    allowedMimeTypes: [...VOICE_ALLOWED_MIME_TYPES],
  },
};

export function validateUploadFile(
  bucket: BucketName,
  file: { type: string; size: number; name: string }
): { valid: true } | { valid: false; error: string } {
  if (bucket === 'voice-recordings') {
    const voiceCheck = validateVoiceAudioFile(file);
    return voiceCheck.valid ? { valid: true } : voiceCheck;
  }

  const rules = BUCKET_RULES[bucket];
  if (!rules) {
    return { valid: false, error: 'Unsupported storage bucket.' };
  }

  const normalizedType = file.type.split(';')[0].trim().toLowerCase();
  if (!rules.allowedMimeTypes.includes(normalizedType)) {
    return {
      valid: false,
      error: `Unsupported file type (${normalizedType || 'unknown'}).`,
    };
  }

  if (file.size <= 0 || file.size > rules.maxBytes) {
    const maxMb = Math.round(rules.maxBytes / (1024 * 1024));
    return {
      valid: false,
      error: `File must be smaller than ${maxMb}MB.`,
    };
  }

  return { valid: true };
}

export function buildSafeStoragePath(
  prefix: string,
  originalName: string,
  mimeType?: string
): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '');
  const extFromName = originalName.includes('.')
    ? originalName.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '')
    : '';
  const extFromMime = mimeType
    ? mimeType.split('/')[1]?.split(';')[0]?.replace(/[^a-z0-9]/g, '')
    : '';
  const ext = extFromName || extFromMime || 'bin';
  const uuid =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return `${cleanPrefix}/${uuid}.${ext}`;
}
