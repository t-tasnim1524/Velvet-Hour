import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  formatEventInTimezone,
  getLocalDateString,
  getTimeZoneOffsetMinutes,
  zonedDateTimeToUtcIso,
} from '@/lib/timezone';
import {
  CALENDAR_CATEGORIES,
  calendarEventSchema,
  dailyLifeEntrySchema,
  FUTURE_HOME_SECTIONS,
  futureHomeIdeaSchema,
  futureHomeWishlistSchema,
  timeCapsuleSchema,
  virtualTouchSchema,
} from '@/lib/validation';

const migration0009Path = join(
  process.cwd(),
  'supabase',
  'migrations',
  '0009_new_couple_features.sql'
);

describe('New couple features SQL migration 0009 contract checks', () => {
  const sql = readFileSync(migration0009Path, 'utf8');

  it('creates rate-limited Virtual Touch table and SECURITY DEFINER RPC', () => {
    expect(sql).toContain('create table if not exists public.virtual_touches');
    expect(sql).toContain('create or replace function public.send_virtual_touch');
    expect(sql).toContain('RATE_LIMITED_COOLDOWN');
    expect(sql).toContain('RATE_LIMITED_BURST');
    expect(sql).toContain('grant select, delete on public.virtual_touches to authenticated');
    expect(sql).toContain("grant execute on function public.send_virtual_touch(text, int, text) to authenticated");
  });

  it('enforces A Day in My Life exact 3 prompts, local date uniqueness, and IANA timezone trigger', () => {
    expect(sql).toContain('create table if not exists public.daily_life_entries');
    expect(sql).toContain('best_thing text not null default');
    expect(sql).toContain('worst_thing text not null default');
    expect(sql).toContain('wanted_to_tell text not null default');
    expect(sql).toContain('unique (couple_space_id, user_id, entry_date)');
    expect(sql).toContain('create trigger trg_daily_life_validate_timezone');
  });

  it('configures Our Shared Calendar categories, timezone trigger, and dual-partner approaching reminders', () => {
    expect(sql).toContain('create table if not exists public.shared_calendar_events');
    for (const cat of CALENDAR_CATEGORIES) {
      expect(sql).toContain(`'${cat}'`);
    }
    expect(sql).toContain('create trigger trg_shared_calendar_validate_timezone');
    expect(sql).toContain('create or replace function public.tick_calendar_event_reminders()');
    expect(sql).toContain('approaching_notified_at timestamptz');
  });

  it('protects Our Future Home private storage bucket and child-table tenant isolation', () => {
    expect(sql).toContain("'future-home-images'");
    expect(sql).toContain("public.is_couple_member(couple_space_id)");
    expect(sql).toContain('create or replace function public.enforce_future_home_image_ownership()');
    expect(sql).toContain('create or replace function public.enforce_future_home_child_space()');
    for (const sec of FUTURE_HOME_SECTIONS) {
      expect(sql).toContain(`'${sec}'`);
    }
  });

  it('keeps Time Capsule messages strictly sealed until unlock_at via column grant exclusion & RPC', () => {
    expect(sql).toContain('create table if not exists public.time_capsules');
    expect(sql).toContain('create or replace function public.open_time_capsule(p_capsule_id uuid)');
    expect(sql).toContain("raise exception 'TIME_CAPSULE_LOCKED'");
    expect(sql).toContain('create or replace function public.tick_time_capsule_unlocks()');
    // Direct select grant must omit `message`
    const selectGrantMatch = sql.match(
      /grant select \(([\s\S]*?)\) on public\.time_capsules to authenticated;/
    );
    expect(selectGrantMatch).not.toBeNull();
    expect(selectGrantMatch![1]).not.toContain('message');
  });

  it('adds all 9 new tables to supabase_realtime publication', () => {
    for (const tbl of [
      'virtual_touches',
      'daily_life_entries',
      'shared_calendar_events',
      'future_home_ideas',
      'future_home_idea_comments',
      'future_home_idea_reactions',
      'future_home_favorites',
      'future_home_wishlist',
      'time_capsules',
    ]) {
      expect(sql).toContain(`'${tbl}'`);
    }
  });
});

describe('Dhaka & Malta DST-aware timezone conversion helpers', () => {
  it('converts Asia/Dhaka winter and summer times accurately to Europe/Malta with Auto-DST', () => {
    // Winter: Jan 15 — Malta is CET (UTC+1, +60m), Dhaka is UTC+6 (+360m) -> 5h difference
    const winterInstant = zonedDateTimeToUtcIso(
      '2026-01-15',
      '21:00',
      'Asia/Dhaka'
    );
    expect(getTimeZoneOffsetMinutes('Asia/Dhaka', new Date(winterInstant))).toBe(360);
    expect(getTimeZoneOffsetMinutes('Europe/Malta', new Date(winterInstant))).toBe(60);
    const winterMalta = formatEventInTimezone(winterInstant, 'Europe/Malta');
    expect(winterMalta.timeLabel).toBe('4:00 PM');

    // Summer: Jul 15 — Malta is CEST (UTC+2, +120m), Dhaka is UTC+6 (+360m) -> 4h difference
    const summerInstant = zonedDateTimeToUtcIso(
      '2026-07-15',
      '21:00',
      'Asia/Dhaka'
    );
    expect(getTimeZoneOffsetMinutes('Europe/Malta', new Date(summerInstant))).toBe(120);
    const summerMalta = formatEventInTimezone(summerInstant, 'Europe/Malta');
    expect(summerMalta.timeLabel).toBe('5:00 PM');
  });

  it('rejects invalid IANA timezones cleanly without silent UTC fallback', () => {
    expect(() => getLocalDateString('Mars/Olympus')).toThrow();
    expect(() =>
      zonedDateTimeToUtcIso('2026-05-01', '12:00', 'Invalid/Zone')
    ).toThrow();
  });
});

describe('Feature validation schemas', () => {
  it('validates Virtual Touch heartbeat and pulse payloads', () => {
    expect(
      virtualTouchSchema.safeParse({
        touchType: 'heartbeat',
        durationMs: 300,
        message: 'Thinking of you ❤️',
      }).success
    ).toBe(true);
    expect(
      virtualTouchSchema.safeParse({ touchType: 'invalid', durationMs: 300 }).success
    ).toBe(false);
  });

  it('requires at least 1 of the 3 A Day in My Life answers and accepts partial entries', () => {
    expect(
      dailyLifeEntrySchema.safeParse({
        entryDate: '2026-12-05',
        authorTimezone: 'Asia/Dhaka',
        bestThing: 'Hearing your voice on our morning call.',
        worstThing: '',
        wantedToTell: '',
      }).success
    ).toBe(true);

    expect(
      dailyLifeEntrySchema.safeParse({
        entryDate: '2026-12-05',
        authorTimezone: 'Asia/Dhaka',
        bestThing: '   ',
        worstThing: '',
        wantedToTell: '',
      }).success
    ).toBe(false);
  });

  it('validates Calendar categories, Future Home sections/wishlist, and Time Capsule forms', () => {
    expect(
      calendarEventSchema.safeParse({
        title: 'Sunday Video Date',
        category: 'Video Call',
        eventDate: '2026-12-10',
        startTime: '20:30',
        endTime: '21:30',
        creatorTimezone: 'Europe/Malta',
      }).success
    ).toBe(true);

    expect(
      futureHomeIdeaSchema.safeParse({
        section: 'Garden & Balcony',
        title: 'Lanterns & olive tree balcony',
      }).success
    ).toBe(true);

    expect(
      futureHomeWishlistSchema.safeParse({
        title: 'Velvet reading armchair',
        section: 'Living Room',
        status: 'planned',
      }).success
    ).toBe(true);

    expect(
      timeCapsuleSchema.safeParse({
        title: 'For Our 3rd Anniversary',
        occasion: 'Next Anniversary',
        envelopeTheme: '#4A080C',
        message: 'Every mile was worth it.',
        unlockDate: '2027-03-08',
        unlockTime: '09:00',
        authorTimezone: 'Asia/Dhaka',
      }).success
    ).toBe(true);
  });
});
