import { z } from 'zod';
import {
  VOICE_MAX_DURATION_SECONDS,
  VOICE_MAX_FILE_BYTES,
} from '@/lib/voice-config';

export const signUpSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Please enter your full name').max(80),
    email: z.string().trim().email('Please enter a valid email address'),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .max(72),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address'),
  password: z.string().min(1, 'Please enter your password'),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address'),
});

export const resetPasswordSchema = z
  .object({
    password: z.string().min(8, 'Password must be at least 8 characters').max(72),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export const onboardingSpaceSchema = z.object({
  partner1Name: z.string().trim().min(1, 'Your name is required').max(60),
  partner2Name: z.string().trim().min(1, "Your partner's name is required").max(60),
  relationshipStartDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Select a valid date'),
  theme: z.enum([
    'deep-burgundy',
    'wine-red',
    'dusty-rose',
    'champagne',
    'midnight-burgundy',
    'french-wine-butter',
    'sunlit-olive-yellow',
    'cherry-amour-blue',
    'mint-aubergine',
    'flame-saffron',
    'underwater-lotus',
    'flamingo-lagoon',
    'coastal-surf-coral',
    'coral-reef-abyss',
    'ocean-blossom',
    'luminous-poppies',
    'rosy-lagoon',
    'tulip-creamy-sand',
    'santorini-aegean',
    'amarillo-lavanda',
  ]),
});

export const memorySchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(120),
  caption: z.string().trim().max(200).default(''),
  description: z.string().trim().max(4000).default(''),
  memoryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Valid memory date is required'),
  location: z.string().trim().max(150).default(''),
});

export const letterSchema = z.object({
  title: z.string().trim().min(1, 'Envelope title is required').max(140),
  category: z.string().trim().min(1, 'Category is required').max(100),
  envelopeColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'Choose a valid color'),
  content: z.string().trim().min(1, 'Letter message cannot be empty').max(15000),
  unlockDate: z.string().nullable().optional(),
});

export const locationSchema = z.object({
  title: z.string().trim().min(1, 'Place name is required').max(140),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  visitDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Valid visit date is required'),
  story: z.string().trim().max(4000).default(''),
});

export const milestoneSchema = z.object({
  title: z.string().trim().min(1, 'Milestone title is required').max(140),
  category: z.enum([
    'First Meeting',
    'First Date',
    'First Trip',
    'Special Moments',
    'Anniversaries',
    'Custom Milestones',
  ]),
  milestoneDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Valid date is required'),
  description: z.string().trim().max(2000).default(''),
  locationId: z.string().uuid().nullable().optional(),
});

export const datePlanSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(140),
  description: z.string().trim().max(2000).default(''),
  scheduledAt: z.string().min(1, 'Date and time is required'),
});

export const quizBuilderSchema = z.object({
  title: z.string().trim().min(2, 'Quiz title is required').max(120),
  category: z.enum([
    'How Well Do You Know Me?',
    'Who Is More Likely To?',
    'This or That',
    'Our Favorite Things',
    'Custom Couple Quiz',
  ]),
  description: z.string().trim().max(500).default(''),
  questions: z
    .array(
      z.object({
        questionText: z.string().trim().min(2, 'Question text is required').max(300),
        options: z
          .array(
            z.object({
              optionText: z.string().trim().min(1, 'Option cannot be empty').max(150),
              isCorrect: z.boolean(),
            })
          )
          .min(2, 'At least 2 options required')
          .max(6),
      })
    )
    .min(1, 'Add at least 1 question')
    .max(25),
});

export const voiceUploadInitSchema = z.object({
  fileName: z.string().trim().min(1, 'File name is required').max(255),
  mimeType: z.string().trim().max(120).optional().default(''),
  fileSizeBytes: z
    .number()
    .int()
    .positive('Audio file cannot be empty')
    .max(
      VOICE_MAX_FILE_BYTES,
      `Audio file exceeds ${Math.round(VOICE_MAX_FILE_BYTES / (1024 * 1024))}MB limit`
    ),
});

export const voiceRecordingSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Please give this recording a title')
    .max(140, 'Title must be 140 characters or fewer'),
  message: z
    .string()
    .trim()
    .max(1000, 'Personal message must be 1000 characters or fewer')
    .default(''),
  storagePath: z.string().trim().min(3).max(512),
  mimeType: z.string().trim().min(1).max(120),
  fileSizeBytes: z
    .number()
    .int()
    .positive()
    .max(VOICE_MAX_FILE_BYTES),
  durationSeconds: z
    .number()
    .int()
    .min(0)
    .max(
      VOICE_MAX_DURATION_SECONDS,
      `Recording duration cannot exceed ${Math.round(VOICE_MAX_DURATION_SECONDS / 60)} minutes`
    ),
  waveformPeaks: z
    .array(z.number().min(0).max(1))
    .max(80)
    .optional()
    .default([]),
  clientUploadId: z.string().trim().min(8).max(100).optional(),
});

export const dreamDestinationSchema = z.object({
  placeName: z
    .string()
    .trim()
    .min(1, 'Place or city name is required')
    .max(140, 'Place name must be 140 characters or fewer'),
  country: z
    .string()
    .trim()
    .min(1, 'Country is required')
    .max(100, 'Country must be 100 characters or fewer'),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  targetDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter a valid date (YYYY-MM-DD)')
    .nullable()
    .optional(),
  visitedAt: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter a valid date (YYYY-MM-DD)')
    .nullable()
    .optional(),
  isVisited: z.boolean().default(false),
  note: z.string().trim().max(2000).default(''),
});

export const liveMomentPreferenceSchema = z.object({
  isEnabled: z.boolean(),
  isPaused: z.boolean(),
  timezone: z.string().trim().min(1).max(100),
  quietStartHour: z.number().int().min(0).max(23),
  quietEndHour: z.number().int().min(0).max(23),
  pushEnabled: z.boolean().optional(),
});

export const liveMomentPublishSchema = z.object({
  storagePath: z.string().trim().min(3).max(512),
  mimeType: z.string().trim().min(1).max(100),
  uploaderTimezone: z.string().trim().min(1).max(100),
  localTimeLabel: z.string().trim().max(80).default(''),
  caption: z.string().trim().max(300).default(''),
  hourSlot: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}T\d{2}$/, 'Invalid hourly slot')
    .optional(),
  clientUploadId: z.string().trim().min(8).max(100).optional(),
});

export const sharedSongSchema = z.object({
  youtubeUrl: z.string().trim().min(5, 'Paste a valid YouTube link').max(500),
  title: z.string().trim().max(160).optional().default(''),
  message: z.string().trim().max(600).default(''),
});

export const VIRTUAL_TOUCH_TYPES = ['heartbeat', 'pulse'] as const;

export const virtualTouchSchema = z.object({
  touchType: z.enum(VIRTUAL_TOUCH_TYPES),
  durationMs: z.number().int().min(100).max(15000).default(300),
  message: z.string().trim().max(200).optional().default(''),
});

export const dailyLifeEntrySchema = z
  .object({
    entryDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Valid local date is required'),
    authorTimezone: z.string().trim().min(1, 'Timezone is required').max(100),
    bestThing: z.string().trim().max(3000).optional().default(''),
    worstThing: z.string().trim().max(3000).optional().default(''),
    wantedToTell: z.string().trim().max(3000).optional().default(''),
  })
  .refine(
    (data) =>
      data.bestThing.length > 0 ||
      data.worstThing.length > 0 ||
      data.wantedToTell.length > 0,
    {
      message: 'Please answer at least one of the three prompts before saving.',
      path: ['bestThing'],
    }
  );

export const CALENDAR_CATEGORIES = [
  'Video Call',
  'Special Day',
  'Birthday',
  'Date Night',
  'Travel',
  'Personal Reminder',
] as const;

export const calendarEventSchema = z.object({
  title: z.string().trim().min(1, 'Event title is required').max(160),
  category: z.enum(CALENDAR_CATEGORIES),
  eventDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Select a valid event date'),
  startTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):([0-5]\d)$/, 'Enter a valid start time'),
  endTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):([0-5]\d)$/, 'Enter a valid end time'),
  creatorTimezone: z.string().trim().min(1, 'Timezone is required').max(100),
  description: z.string().trim().max(3000).optional().default(''),
  location: z.string().trim().max(200).optional().default(''),
});

export const FUTURE_HOME_SECTIONS = [
  'Dream House Exterior',
  'Living Room',
  'Bedroom',
  'Kitchen',
  'Bathroom',
  'Garden & Balcony',
  'Dream Location',
  'Special Features',
] as const;

export const FUTURE_HOME_REACTIONS = ['❤️', '🏡', '✨', '🔥', '🥰', '💭'] as const;

export const futureHomeIdeaSchema = z.object({
  section: z.enum(FUTURE_HOME_SECTIONS),
  title: z.string().trim().min(1, 'Idea title is required').max(160),
  description: z.string().trim().max(3000).optional().default(''),
  personalNotes: z.string().trim().max(2000).optional().default(''),
  imagePath: z.string().trim().max(512).nullable().optional(),
});

export const futureHomeCommentSchema = z.object({
  body: z
    .string()
    .trim()
    .min(1, 'Comment cannot be empty')
    .max(1500, 'Comment must be 1500 characters or fewer'),
});

export const futureHomeWishlistSchema = z.object({
  title: z.string().trim().min(1, 'Wishlist item title is required').max(180),
  section: z.enum(FUTURE_HOME_SECTIONS),
  notes: z.string().trim().max(1000).optional().default(''),
  status: z.enum(['dreaming', 'planned', 'completed']).optional().default('dreaming'),
});

export const timeCapsuleSchema = z.object({
  title: z.string().trim().min(1, 'Capsule title is required').max(160),
  occasion: z.string().trim().min(1, 'Occasion is required').max(100),
  envelopeTheme: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/, 'Choose a valid theme color')
    .default('#4A080C'),
  message: z
    .string()
    .trim()
    .min(1, 'Write your heartfelt message before sealing')
    .max(20000),
  unlockDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Select a future unlock date'),
  unlockTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):([0-5]\d)$/, 'Enter a valid unlock time')
    .default('09:00'),
  authorTimezone: z.string().trim().min(1, 'Timezone is required').max(100),
});

export const timeCapsuleReflectionSchema = z.object({
  reflection: z
    .string()
    .trim()
    .max(2000, 'Reflection must be 2000 characters or fewer'),
});

export const DREAM_HOME_STYLES_ENUM = [
  'Modern Minimalist',
  'Scandinavian',
  'Luxury Contemporary',
  'Cozy Cottage',
  'Japandi',
  'Classic European',
] as const;

export const DREAM_HOME_ROOM_TYPES_ENUM = [
  'Living Room',
  'Bedroom',
  'Kitchen',
  'Bathroom',
  'Dining Room',
  'Garden',
] as const;

export const dreamHomePlacedItemSchema = z.object({
  id: z.string().min(1).max(80),
  catalogId: z.string().min(1).max(60),
  label: z.string().trim().min(1).max(100),
  category: z.string().trim().min(1).max(60),
  x: z.number().finite().min(0).max(700),
  y: z.number().finite().min(0).max(500),
  width: z.number().finite().min(12).max(400),
  height: z.number().finite().min(12).max(320),
  rotation: z.number().finite().min(-360).max(360),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  zIndex: z.number().int().min(0).max(50).optional(),
});

export const dreamHomeRoomSchema = z.object({
  id: z.string().min(1).max(80),
  name: z.string().trim().min(1).max(80),
  type: z.enum(DREAM_HOME_ROOM_TYPES_ENUM),
  width: z.number().finite().min(320).max(800),
  height: z.number().finite().min(240).max(600),
  wallColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  wallpaper: z.enum([
    'smooth',
    'linen',
    'wainscoting',
    'botanical',
    'fluted-wood',
    'herringbone',
  ]),
  floorMaterial: z.enum([
    'warm-oak',
    'walnut-parquet',
    'travertine-stone',
    'terracotta-tile',
    'charcoal-slate',
    'garden-lawn',
    'boucle-carpet',
  ]),
  floorColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  lightingMood: z.enum(['daylight', 'golden-hour', 'candlelit']),
  floorX: z.number().int().min(0).max(10),
  floorY: z.number().int().min(0).max(10),
  items: z.array(dreamHomePlacedItemSchema).max(60),
});

export const dreamHomeProjectCreateSchema = z.object({
  title: z.string().trim().min(1, 'Design title is required').max(160),
  templateKey: z.string().trim().min(1).max(60).default('paris-apartment'),
  styleKey: z.enum(DREAM_HOME_STYLES_ENUM).default('Classic European'),
  rooms: z.array(dreamHomeRoomSchema).min(1).max(16),
  isFavorite: z.boolean().optional().default(false),
  isActive: z.boolean().optional().default(true),
});

export const dreamHomeProjectUpdateSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  templateKey: z.string().trim().min(1).max(60).optional(),
  styleKey: z.enum(DREAM_HOME_STYLES_ENUM).optional(),
  rooms: z.array(dreamHomeRoomSchema).min(1).max(16).optional(),
  isFavorite: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

export const dreamHomeCommentSchema = z.object({
  action: z.literal('comment'),
  roomId: z.string().max(80).nullable().optional(),
  body: z.string().trim().min(1, 'Write a note before posting').max(1500),
});

export const dreamHomeVoteSchema = z.object({
  action: z.literal('vote'),
  targetType: z.enum(['style', 'room', 'item', 'material']),
  targetId: z.string().trim().min(1).max(120),
  vote: z.union([z.literal(1), z.literal(-1)]),
});
