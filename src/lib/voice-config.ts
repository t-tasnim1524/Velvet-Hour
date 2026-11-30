const envMaxMb = Number(process.env.NEXT_PUBLIC_VOICE_MAX_MB);
const envMaxMinutes = Number(process.env.NEXT_PUBLIC_VOICE_MAX_MINUTES);

export const VOICE_MAX_FILE_MB =
  Number.isFinite(envMaxMb) && envMaxMb >= 5 && envMaxMb <= 50
    ? Math.floor(envMaxMb)
    : 50;

export const VOICE_MAX_FILE_BYTES = VOICE_MAX_FILE_MB * 1024 * 1024;

export const VOICE_MAX_DURATION_MINUTES =
  Number.isFinite(envMaxMinutes) && envMaxMinutes >= 1 && envMaxMinutes <= 30
    ? Math.floor(envMaxMinutes)
    : 20;

export const VOICE_MAX_DURATION_SECONDS = VOICE_MAX_DURATION_MINUTES * 60;

export const VOICE_ALLOWED_MIME_TYPES = [
  'audio/mpeg',
  'audio/mp3',
  'audio/mp4',
  'audio/x-m4a',
  'audio/m4a',
  'audio/aac',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/webm',
  'audio/ogg',
  'audio/flac',
  'audio/x-flac',
  'audio/3gpp',
  'audio/amr',
] as const;

export const VOICE_ALLOWED_EXTENSIONS = [
  'mp3',
  'm4a',
  'aac',
  'wav',
  'webm',
  'ogg',
  'opus',
  'flac',
  '3gp',
  'amr',
] as const;

export const VOICE_INPUT_ACCEPT =
  'audio/*,.mp3,.m4a,.aac,.wav,.ogg,.flac,.webm,.3gp,.amr';

const EXT_TO_MIME: Record<string, string> = {
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  wav: 'audio/wav',
  webm: 'audio/webm',
  ogg: 'audio/ogg',
  opus: 'audio/ogg',
  flac: 'audio/flac',
  '3gp': 'audio/3gpp',
  amr: 'audio/amr',
};

export function extractFileExtension(filename: string): string {
  if (!filename.includes('.')) return '';
  return filename.split('.').pop()?.trim().toLowerCase() ?? '';
}

export function resolveVoiceMimeType(file: {
  type?: string | null;
  name: string;
}): string | null {
  const normalized = (file.type ?? '').split(';')[0].trim().toLowerCase();
  if (
    normalized &&
    (VOICE_ALLOWED_MIME_TYPES as readonly string[]).includes(normalized)
  ) {
    return normalized;
  }

  // Mobile pickers (Android file manager / iOS Voice Memos share) sometimes omit MIME type
  // or send `application/octet-stream`. Fall back strictly to verified audio extensions.
  if (
    !normalized ||
    normalized === 'application/octet-stream' ||
    normalized === 'binary/octet-stream'
  ) {
    const ext = extractFileExtension(file.name);
    if (ext && ext in EXT_TO_MIME) {
      return EXT_TO_MIME[ext];
    }
  }

  return null;
}

export function validateVoiceAudioFile(file: {
  type?: string | null;
  size: number;
  name: string;
}): { valid: true; resolvedMime: string } | { valid: false; error: string } {
  const resolvedMime = resolveVoiceMimeType(file);
  if (!resolvedMime) {
    return {
      valid: false,
      error:
        'Unsupported audio format. Please choose MP3, M4A, AAC, WAV, OGG, FLAC, or WebM audio.',
    };
  }

  if (!Number.isFinite(file.size) || file.size <= 0) {
    return {
      valid: false,
      error: 'Selected audio file is empty.',
    };
  }

  if (file.size > VOICE_MAX_FILE_BYTES) {
    return {
      valid: false,
      error: `Recording must be smaller than ${VOICE_MAX_FILE_MB}MB.`,
    };
  }

  return { valid: true, resolvedMime };
}

export function formatAudioTime(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return '0:00';
  const rounded = Math.floor(totalSeconds);
  const mins = Math.floor(rounded / 60);
  const secs = rounded % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function normalizeWaveformPeaks(
  raw: unknown,
  barCount = 40
): number[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return Array.from({ length: barCount }, (_, idx) => {
      const wave = 0.35 + 0.45 * Math.abs(Math.sin(idx * 0.55));
      return Number(wave.toFixed(2));
    });
  }

  const nums = raw
    .map((v) => Number(v))
    .filter((v) => Number.isFinite(v))
    .map((v) => Math.max(0.12, Math.min(1, v)));

  if (nums.length === 0) {
    return normalizeWaveformPeaks([], barCount);
  }

  if (nums.length === barCount) return nums;

  return Array.from({ length: barCount }, (_, i) => {
    const start = Math.floor((i * nums.length) / barCount);
    const end = Math.max(start + 1, Math.floor(((i + 1) * nums.length) / barCount));
    let sum = 0;
    for (let j = start; j < end; j++) {
      sum += nums[j] ?? 0.35;
    }
    return Number((sum / (end - start)).toFixed(2));
  });
}
