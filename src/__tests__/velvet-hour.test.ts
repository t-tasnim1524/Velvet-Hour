import { describe, expect, it } from 'vitest';
import {
  calculateRelationshipStats,
  formatOrdinal,
} from '@/lib/date-utils';
import {
  letterSchema,
  memorySchema,
  onboardingSpaceSchema,
  signUpSchema,
} from '@/lib/validation';
import { buildSafeStoragePath, validateUploadFile } from '@/lib/storage';
import { extractYouTubeId } from '@/lib/youtube';
import { getThemeConfig } from '@/lib/themes';

describe('Relationship stats calculations', () => {
  it('computes days, years, months, and next anniversary accurately', () => {
    const ref = new Date(2026, 10, 29); // Nov 29, 2026
    const stats = calculateRelationshipStats('2023-10-14', ref);

    expect(stats.years).toBe(3);
    expect(stats.months).toBe(1);
    expect(stats.remainingDays).toBe(15);
    expect(stats.totalDays).toBeGreaterThan(1100);
    expect(stats.nextAnniversaryNumber).toBe(4);
    expect(stats.startYear).toBe(2023);
  });

  it('formats ordinals properly', () => {
    expect(formatOrdinal(1)).toBe('1st');
    expect(formatOrdinal(2)).toBe('2nd');
    expect(formatOrdinal(3)).toBe('3rd');
    expect(formatOrdinal(4)).toBe('4th');
    expect(formatOrdinal(11)).toBe('11th');
    expect(formatOrdinal(21)).toBe('21st');
  });
});

describe('Validation schemas', () => {
  it('rejects mismatched signup passwords', () => {
    const res = signUpSchema.safeParse({
      fullName: 'Ariana Vance',
      email: 'ariana@example.com',
      password: 'password123',
      confirmPassword: 'differentpassword',
    });
    expect(res.success).toBe(false);
  });

  it('accepts valid couple space onboarding input', () => {
    const res = onboardingSpaceSchema.safeParse({
      partner1Name: 'Ariana',
      partner2Name: 'Julian',
      relationshipStartDate: '2024-02-14',
      theme: 'deep-burgundy',
    });
    expect(res.success).toBe(true);
  });

  it('validates memory and letter payloads', () => {
    expect(
      memorySchema.safeParse({
        title: 'Rainy Espresso',
        caption: 'Evening walk',
        description: 'Under one umbrella.',
        memoryDate: '2025-11-12',
        location: 'Paris',
      }).success
    ).toBe(true);

    expect(
      letterSchema.safeParse({
        title: 'Open when you miss me',
        category: 'Open when you miss me',
        envelopeColor: '#741F36',
        content: 'Look at the moon tonight.',
        unlockDate: null,
      }).success
    ).toBe(true);
  });
});

describe('Storage security helpers', () => {
  it('rejects disallowed MIME types and oversized files', () => {
    expect(
      validateUploadFile('profile-images', {
        name: 'script.exe',
        type: 'application/x-msdownload',
        size: 1024,
      }).valid
    ).toBe(false);

    expect(
      validateUploadFile('profile-images', {
        name: 'huge.png',
        type: 'image/png',
        size: 8 * 1024 * 1024,
      }).valid
    ).toBe(false);

    expect(
      validateUploadFile('letter-audio', {
        name: 'voice.webm',
        type: 'audio/webm;codecs=opus',
        size: 1024 * 500,
      }).valid
    ).toBe(true);
  });

  it('builds sanitized storage paths scoped under prefix', () => {
    const path = buildSafeStoragePath(
      'space-123',
      '../../evil name.png',
      'image/png'
    );
    expect(path.startsWith('space-123/')).toBe(true);
    expect(path.endsWith('.png')).toBe(true);
    expect(path.includes('..')).toBe(false);
  });
});

describe('YouTube URL parser & Theme resolver', () => {
  it('extracts 11-char IDs from standard, short, and embed URLs', () => {
    expect(
      extractYouTubeId('https://www.youtube.com/watch?v=dQw4w9WgXcQ')
    ).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeId('https://youtu.be/dQw4w9WgXcQ?t=42')).toBe(
      'dQw4w9WgXcQ'
    );
    expect(extractYouTubeId('https://example.com/not-youtube')).toBeNull();
  });

  it('falls back safely to deep-burgundy for unknown theme ids', () => {
    expect(getThemeConfig('unknown-theme').id).toBe('deep-burgundy');
    expect(getThemeConfig('champagne').id).toBe('champagne');
  });
});
