import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildSafeStoragePath } from '@/lib/storage';
import { isValidIanaTimezone } from '@/lib/timezone';

const finalSqlPath = join(
  process.cwd(),
  'supabase',
  'migrations',
  '0008_long_distance_features_final.sql'
);
const fixedSqlPath = join(
  process.cwd(),
  'supabase',
  'migrations',
  '0008_long_distance_features_fixed.sql'
);
const origSqlPath = join(
  process.cwd(),
  'supabase',
  'migrations',
  '0008_long_distance_features.sql'
);

describe('Migration 0008 security hardening contract checks', () => {
  const finalSql = readFileSync(finalSqlPath, 'utf8');
  const fixedSql = readFileSync(fixedSqlPath, 'utf8');
  const origSql = readFileSync(origSqlPath, 'utf8');

  it('keeps both original 0008 and 0008_fixed untouched', () => {
    expect(origSql).not.toContain('enforce_shared_song_favorite_owner');
    expect(origSql).not.toContain('FORBIDDEN_STORAGE_OBJECT');
    expect(origSql).not.toContain('pg_catalog.pg_timezone_names');
    expect(fixedSql).not.toContain('is_valid_hour_slot');
  });

  it('enforces partner-specific favorite authorization and full non-favorite immutability on shared_songs', () => {
    expect(finalSql).toContain('create or replace function public.enforce_shared_song_favorite_owner()');
    expect(finalSql).toContain('before update on public.shared_songs');
    expect(finalSql).toContain("if v_role = 'partner_1' then");
    expect(finalSql).toContain('PARTNER1_CANNOT_MODIFY_PARTNER2_FAVORITE');
    expect(finalSql).toContain("elsif v_role = 'partner_2' then");
    expect(finalSql).toContain('PARTNER2_CANNOT_MODIFY_PARTNER1_FAVORITE');
    expect(finalSql).toContain('new.created_at is distinct from old.created_at');
    expect(finalSql).toContain('SHARED_SONG_IMMUTABLE_FIELDS');
  });

  it('enforces couple membership alongside per-user ownership on push_subscriptions INSERT and UPDATE', () => {
    expect(finalSql).toContain('create policy "push_subscriptions_insert_own" on public.push_subscriptions');
    expect(finalSql).toContain('create policy "push_subscriptions_update_own" on public.push_subscriptions');
    expect(finalSql).toContain('public.is_couple_member(couple_space_id)');
    expect(finalSql).toContain('grant update (\n  user_id,\n  couple_space_id,');
  });

  it('enforces storage.objects ownership and exact <couple_space_id>/<uuid>.<ext> path compatible with buildSafeStoragePath()', () => {
    const sampleSpaceId = '550e8400-e29b-41d4-a716-446655440000';
    const generatedPath = buildSafeStoragePath(
      sampleSpaceId,
      'live-moment.jpg',
      'image/jpeg'
    );
    const segments = generatedPath.split('/');
    expect(segments).toHaveLength(2);
    expect(segments[0]).toBe(sampleSpaceId);
    expect(segments[1]).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp|heic)$/i
    );

    expect(finalSql).toContain('set search_path = public, storage, pg_catalog');
    expect(finalSql).toContain("array_length(string_to_array(p_storage_path, '/'), 1) <> 2");
    expect(finalSql).toContain(
      "split_part(p_storage_path, '/', 2) !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.(jpg|jpeg|png|webp|heic)$'"
    );
    expect(finalSql).toContain('from storage.objects obj');
    expect(finalSql).toContain("where obj.bucket_id = 'live-moments'");
    expect(finalSql).toContain("coalesce(nullif(obj.owner_id, ''), obj.owner::text) = v_user_id::text");
    expect(finalSql).toContain("raise exception 'FORBIDDEN_STORAGE_OBJECT'");
    expect(finalSql).toContain('create policy "live_moments_insert_uploader" on public.live_moments');
  });

  it('validates IANA timezones against pg_catalog.pg_timezone_names with zero silent UTC fallbacks', () => {
    expect(isValidIanaTimezone('Asia/Dhaka')).toBe(true);
    expect(isValidIanaTimezone('Europe/Malta')).toBe(true);
    expect(isValidIanaTimezone('Invalid/Zone')).toBe(false);

    expect(finalSql).toContain('create or replace function public.is_valid_iana_timezone(p_tz text)');
    expect(finalSql).toContain('from pg_catalog.pg_timezone_names t');
    expect(finalSql).toContain('create trigger trg_live_moment_prefs_validate_timezone');
    expect(finalSql).toContain('create trigger trg_live_moments_validate_timezone');
    expect(finalSql).toContain('create trigger trg_live_moment_prompts_validate_timezone');
    expect(finalSql).not.toMatch(/at time zone 'UTC'.*\n\s*end;/);
    expect(finalSql).toContain("raise exception 'INVALID_TIMEZONE:");
  });

  it('validates hour_slot as a real Gregorian date and 00..23 hour', () => {
    expect(finalSql).toContain('create or replace function public.is_valid_hour_slot(p_slot text)');
    expect(finalSql).toContain('v_parsed_date := v_date_part::date;');
    expect(finalSql).toContain("to_char(v_parsed_date, 'YYYY-MM-DD') = v_date_part");
    expect(finalSql).toContain('check (public.is_valid_hour_slot(hour_slot))');
    expect(finalSql).toContain('if not public.is_valid_hour_slot(v_hour_slot) then');
  });

  it('preserves Live Moments prompt idempotency columns & notification logic', () => {
    expect(finalSql).toContain('in_app_notified_at timestamptz');
    expect(finalSql).toContain('push_claimed_at timestamptz');
    expect(finalSql).toContain('push_sent_at timestamptz');
    expect(finalSql).toContain('tick_my_live_moment_reminder()');
    expect(finalSql).toContain('on conflict (user_id, hour_slot) do nothing');
  });
});
