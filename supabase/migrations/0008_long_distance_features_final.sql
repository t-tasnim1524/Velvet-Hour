-- =============================================================================
-- Migration 0008 (Final Security-Hardened): Velvet Hour Long-Distance Couple Features
-- 1. Dream Travel Map (`dream_destinations` + private `dream-destination-images`)
-- 2. Live Moments (`live_moment_preferences`, `live_moments`, `live_moment_prompts`,
--    `push_subscriptions`, private `live-moments` bucket + timezone-aware RPCs)
-- 3. Our Music (`shared_songs` + partner-scoped favorite enforcement + `add_shared_song` RPC)
--
-- Security Hardening Applied:
--   [1] Our Music: Partner-specific favorite authorization (`partner_1` -> only
--       `favorited_by_partner1`, `partner_2` -> only `favorited_by_partner2`) with
--       strict immutability for all other columns via BEFORE UPDATE trigger.
--   [2] Push Subscriptions: Per-user ownership (`user_id = auth.uid()`) AND couple
--       membership validation enforced on both INSERT and UPDATE while preserving upsert.
--   [3] Live Moments Storage: Enforces exact 2-segment `<couple_space_id>/<uuid>.<ext>`
--       path structure and verifies the object exists in `live-moments` and belongs to
--       `auth.uid()` via `storage.objects.owner_id` (with legacy `owner` fallback).
--   [4] Timezone Validation: Validates exact IANA timezone names against
--       `pg_catalog.pg_timezone_names` across preferences, prompts, moments, and RPCs
--       with NO silent fallback to UTC.
--   [5] Real Date/Hour `hour_slot` Validation: Enforces true Gregorian calendar dates
--       and 00–23 hours via immutable `is_valid_hour_slot()` (timezone-independent).
--   [6] Hardened RLS, column-level UPDATE grants, SECURITY DEFINER search_path, storage
--       policies, and function execute privileges.
--
-- IMPORTANT: Does NOT modify 0001–0007, original 0008, or 0008_fixed.
-- Do NOT execute automatically against Supabase without explicit user approval.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 0. SHARED VALIDATION HELPERS (IANA TIMEZONE & REAL HOUR_SLOT)
-- -----------------------------------------------------------------------------

-- Validate against PostgreSQL's IANA timezone registry (`pg_catalog.pg_timezone_names`).
-- Rejects nulls, empty strings, control characters, whitespace padding, internal tzdata aliases, and bogus zones.
create or replace function public.is_valid_iana_timezone(p_tz text)
returns boolean
language sql
stable
set search_path = public, pg_catalog
as $$
  select
    p_tz is not null
    and btrim(p_tz) = p_tz
    and position(chr(10) in p_tz) = 0
    and position(chr(13) in p_tz) = 0
    and char_length(p_tz) between 1 and 100
    and p_tz not in ('posixrules', 'localtime')
    and exists (
      select 1
      from pg_catalog.pg_timezone_names t
      where t.name = p_tz
    );
$$;

revoke all on function public.is_valid_iana_timezone(text) from public, anon;
grant execute on function public.is_valid_iana_timezone(text) to authenticated;

-- Validate `YYYY-MM-DDTHH24` as a real Gregorian date and integer hour 00..23.
-- Uses `::date` casting (session-timezone-independent and genuinely IMMUTABLE).
create or replace function public.is_valid_hour_slot(p_slot text)
returns boolean
language plpgsql
immutable
set search_path = public, pg_catalog
as $$
declare
  v_date_part text;
  v_parsed_date date;
begin
  if p_slot is null
     or position(chr(10) in p_slot) > 0
     or position(chr(13) in p_slot) > 0
     or p_slot !~ '^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])T([01][0-9]|2[0-3])$' then
    return false;
  end if;

  v_date_part := split_part(p_slot, 'T', 1);

  begin
    v_parsed_date := v_date_part::date;
  exception when others then
    return false;
  end;

  return to_char(v_parsed_date, 'YYYY-MM-DD') = v_date_part;
end;
$$;

revoke all on function public.is_valid_hour_slot(text) from public, anon;
grant execute on function public.is_valid_hour_slot(text) to authenticated;

-- -----------------------------------------------------------------------------
-- 1. DREAM TRAVEL MAP
-- -----------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'dream-destination-images',
  'dream-destination-images',
  false,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'image/heic']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create table if not exists public.dream_destinations (
  id uuid primary key default gen_random_uuid(),
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete cascade,
  place_name text not null check (char_length(trim(place_name)) between 1 and 140),
  country text not null check (char_length(trim(country)) between 1 and 100),
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  target_date date,
  is_visited boolean not null default false,
  visited_at date,
  note text not null default '' check (char_length(note) <= 2000),
  image_path text check (
    image_path is null
    or (
      position('..' in image_path) = 0
      and position('\' in image_path) = 0
      and position('?' in image_path) = 0
      and position(chr(10) in image_path) = 0
      and position(chr(13) in image_path) = 0
      and left(image_path, 1) <> '/'
      and array_length(string_to_array(image_path, '/'), 1) = 2
      and split_part(image_path, '/', 1) = couple_space_id::text
    )
  ),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_dream_destinations_space_created
  on public.dream_destinations(couple_space_id, created_at desc);

drop trigger if exists trg_dream_destinations_updated_at on public.dream_destinations;
create trigger trg_dream_destinations_updated_at
  before update on public.dream_destinations
  for each row execute function public.set_updated_at();

alter table public.dream_destinations enable row level security;

drop policy if exists "dream_destinations_select_member" on public.dream_destinations;
create policy "dream_destinations_select_member" on public.dream_destinations
  for select to authenticated
  using (public.is_couple_member(couple_space_id));

drop policy if exists "dream_destinations_insert_member" on public.dream_destinations;
create policy "dream_destinations_insert_member" on public.dream_destinations
  for insert to authenticated
  with check (
    public.is_couple_member(couple_space_id)
    and created_by = auth.uid()
  );

drop policy if exists "dream_destinations_update_member" on public.dream_destinations;
create policy "dream_destinations_update_member" on public.dream_destinations
  for update to authenticated
  using (public.is_couple_member(couple_space_id))
  with check (public.is_couple_member(couple_space_id));

drop policy if exists "dream_destinations_delete_member" on public.dream_destinations;
create policy "dream_destinations_delete_member" on public.dream_destinations
  for delete to authenticated
  using (public.is_couple_member(couple_space_id));

-- Keep immutable ownership/tenant columns (`id`, `couple_space_id`, `created_by`, `created_at`) unmodifiable
revoke all on public.dream_destinations from public, anon, authenticated;
grant select, insert, delete on public.dream_destinations to authenticated;
grant update (
  place_name,
  country,
  latitude,
  longitude,
  target_date,
  is_visited,
  visited_at,
  note,
  image_path
) on public.dream_destinations to authenticated;

drop policy if exists "velvet_dream_dest_storage_select" on storage.objects;
create policy "velvet_dream_dest_storage_select" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'dream-destination-images'
    and position('..' in name) = 0
    and position('\' in name) = 0
    and position('?' in name) = 0
    and public.can_access_storage_path(bucket_id, name)
  );

drop policy if exists "velvet_dream_dest_storage_insert" on storage.objects;
create policy "velvet_dream_dest_storage_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'dream-destination-images'
    and position('..' in name) = 0
    and position('\' in name) = 0
    and position('?' in name) = 0
    and position(chr(10) in name) = 0
    and position(chr(13) in name) = 0
    and left(name, 1) <> '/'
    and array_length(string_to_array(name, '/'), 1) = 2
    and public.can_access_storage_path(bucket_id, name)
  );

drop policy if exists "velvet_dream_dest_storage_update" on storage.objects;
create policy "velvet_dream_dest_storage_update" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'dream-destination-images'
    and position('..' in name) = 0
    and position('\' in name) = 0
    and position('?' in name) = 0
    and position(chr(10) in name) = 0
    and position(chr(13) in name) = 0
    and left(name, 1) <> '/'
    and array_length(string_to_array(name, '/'), 1) = 2
    and public.can_access_storage_path(bucket_id, name)
  )
  with check (
    bucket_id = 'dream-destination-images'
    and position('..' in name) = 0
    and position('\' in name) = 0
    and position('?' in name) = 0
    and position(chr(10) in name) = 0
    and position(chr(13) in name) = 0
    and left(name, 1) <> '/'
    and array_length(string_to_array(name, '/'), 1) = 2
    and public.can_access_storage_path(bucket_id, name)
  );

drop policy if exists "velvet_dream_dest_storage_delete" on storage.objects;
create policy "velvet_dream_dest_storage_delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'dream-destination-images'
    and position('..' in name) = 0
    and position('\' in name) = 0
    and position('?' in name) = 0
    and public.can_access_storage_path(bucket_id, name)
  );

-- -----------------------------------------------------------------------------
-- 2. LIVE MOMENTS (PER-PARTNER TIMEZONE, QUIET HOURS, CAMERA STORAGE, PROMPTS)
-- -----------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'live-moments',
  'live-moments',
  false,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'image/heic']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create table if not exists public.live_moment_preferences (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  is_enabled boolean not null default false,
  is_paused boolean not null default false,
  timezone text not null default 'Asia/Dhaka' check (char_length(trim(timezone)) between 1 and 100),
  quiet_start_hour smallint not null default 1 check (quiet_start_hour between 0 and 23),
  quiet_end_hour smallint not null default 8 check (quiet_end_hour between 0 and 23),
  push_enabled boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_live_moment_prefs_space
  on public.live_moment_preferences(couple_space_id);

create or replace function public.enforce_live_moment_preference_timezone()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if not public.is_valid_iana_timezone(new.timezone) then
    raise exception 'INVALID_TIMEZONE: %', coalesce(new.timezone, '<null>');
  end if;
  return new;
end;
$$;

revoke all on function public.enforce_live_moment_preference_timezone() from public, anon, authenticated;

drop trigger if exists trg_live_moment_prefs_validate_timezone on public.live_moment_preferences;
create trigger trg_live_moment_prefs_validate_timezone
  before insert or update on public.live_moment_preferences
  for each row execute function public.enforce_live_moment_preference_timezone();

drop trigger if exists trg_live_moment_prefs_updated_at on public.live_moment_preferences;
create trigger trg_live_moment_prefs_updated_at
  before update on public.live_moment_preferences
  for each row execute function public.set_updated_at();

alter table public.live_moment_preferences enable row level security;

drop policy if exists "live_moment_prefs_select_member" on public.live_moment_preferences;
create policy "live_moment_prefs_select_member" on public.live_moment_preferences
  for select to authenticated
  using (public.is_couple_member(couple_space_id));

drop policy if exists "live_moment_prefs_insert_self" on public.live_moment_preferences;
create policy "live_moment_prefs_insert_self" on public.live_moment_preferences
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and public.is_couple_member(couple_space_id)
  );

drop policy if exists "live_moment_prefs_update_self" on public.live_moment_preferences;
create policy "live_moment_prefs_update_self" on public.live_moment_preferences
  for update to authenticated
  using (
    user_id = auth.uid()
    and public.is_couple_member(couple_space_id)
  )
  with check (
    user_id = auth.uid()
    and public.is_couple_member(couple_space_id)
  );

drop policy if exists "live_moment_prefs_delete_self" on public.live_moment_preferences;
create policy "live_moment_prefs_delete_self" on public.live_moment_preferences
  for delete to authenticated
  using (
    user_id = auth.uid()
    and public.is_couple_member(couple_space_id)
  );

-- Restrict UPDATE to mutable schedule columns only (`user_id` & `couple_space_id` immutable)
revoke all on public.live_moment_preferences from public, anon, authenticated;
grant select, insert, delete on public.live_moment_preferences to authenticated;
grant update (
  is_enabled,
  is_paused,
  timezone,
  quiet_start_hour,
  quiet_end_hour,
  push_enabled
) on public.live_moment_preferences to authenticated;

create table if not exists public.live_moments (
  id uuid primary key default gen_random_uuid(),
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  uploaded_by uuid not null references public.profiles(id) on delete cascade,
  hour_slot text not null check (public.is_valid_hour_slot(hour_slot)),
  uploader_timezone text not null check (char_length(trim(uploader_timezone)) between 1 and 100),
  local_time_label text not null default '' check (char_length(local_time_label) <= 80),
  caption text not null default '' check (char_length(caption) <= 300),
  storage_path text not null unique,
  mime_type text not null default 'image/jpeg' check (mime_type in ('image/jpeg', 'image/png', 'image/webp', 'image/heic')),
  client_upload_id text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_live_moments_space_created
  on public.live_moments(couple_space_id, created_at desc);

create unique index if not exists idx_live_moments_partner_hour_unique
  on public.live_moments(couple_space_id, uploaded_by, hour_slot);

create unique index if not exists idx_live_moments_client_idempotency
  on public.live_moments(couple_space_id, uploaded_by, client_upload_id)
  where client_upload_id is not null;

create or replace function public.enforce_live_moment_timezone()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if not public.is_valid_iana_timezone(new.uploader_timezone) then
    raise exception 'INVALID_TIMEZONE: %', coalesce(new.uploader_timezone, '<null>');
  end if;
  return new;
end;
$$;

revoke all on function public.enforce_live_moment_timezone() from public, anon, authenticated;

drop trigger if exists trg_live_moments_validate_timezone on public.live_moments;
create trigger trg_live_moments_validate_timezone
  before insert or update on public.live_moments
  for each row execute function public.enforce_live_moment_timezone();

drop trigger if exists trg_live_moments_updated_at on public.live_moments;
create trigger trg_live_moments_updated_at
  before update on public.live_moments
  for each row execute function public.set_updated_at();

alter table public.live_moments enable row level security;

drop policy if exists "live_moments_select_member" on public.live_moments;
create policy "live_moments_select_member" on public.live_moments
  for select to authenticated
  using (public.is_couple_member(couple_space_id));

-- Even if an authenticated client bypasses `publish_live_moment()` and inserts directly,
-- require couple membership, uploader self-attribution, real date/hour `hour_slot`, valid IANA timezone,
-- exact `<couple_space_id>/<uuid>.<allowed-extension>` path, and `storage.objects` ownership by `auth.uid()`.
drop policy if exists "live_moments_insert_uploader" on public.live_moments;
create policy "live_moments_insert_uploader" on public.live_moments
  for insert to authenticated
  with check (
    public.is_couple_member(couple_space_id)
    and uploaded_by = auth.uid()
    and public.is_valid_hour_slot(hour_slot)
    and public.is_valid_iana_timezone(uploader_timezone)
    and position('..' in storage_path) = 0
    and position('\' in storage_path) = 0
    and position('?' in storage_path) = 0
    and position(chr(10) in storage_path) = 0
    and position(chr(13) in storage_path) = 0
    and left(storage_path, 1) <> '/'
    and array_length(string_to_array(storage_path, '/'), 1) = 2
    and split_part(storage_path, '/', 1) = couple_space_id::text
    and split_part(storage_path, '/', 2) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp|heic)$'
    and exists (
      select 1
      from storage.objects obj
      where obj.bucket_id = 'live-moments'
        and obj.name = storage_path
        and coalesce(nullif(obj.owner_id, ''), obj.owner::text) = auth.uid()::text
    )
  );

drop policy if exists "live_moments_delete_uploader" on public.live_moments;
create policy "live_moments_delete_uploader" on public.live_moments
  for delete to authenticated
  using (
    public.is_couple_member(couple_space_id)
    and uploaded_by = auth.uid()
  );

revoke all on public.live_moments from public, anon, authenticated;
grant select, insert, delete on public.live_moments to authenticated;

create table if not exists public.live_moment_prompts (
  id uuid primary key default gen_random_uuid(),
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  hour_slot text not null check (public.is_valid_hour_slot(hour_slot)),
  partner_timezone text not null check (char_length(trim(partner_timezone)) between 1 and 100),
  partner_local_hour smallint not null check (partner_local_hour between 0 and 23),
  status text not null default 'pending' check (status in ('pending', 'completed', 'missed')),
  completed_moment_id uuid references public.live_moments(id) on delete set null,
  notification_sent_at timestamptz not null default timezone('utc', now()),
  in_app_notified_at timestamptz,
  push_claimed_at timestamptz,
  push_sent_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (user_id, hour_slot)
);

create index if not exists idx_live_moment_prompts_space_slot
  on public.live_moment_prompts(couple_space_id, hour_slot desc);

create or replace function public.enforce_live_moment_prompt_timezone()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if not public.is_valid_iana_timezone(new.partner_timezone) then
    raise exception 'INVALID_TIMEZONE: %', coalesce(new.partner_timezone, '<null>');
  end if;
  return new;
end;
$$;

revoke all on function public.enforce_live_moment_prompt_timezone() from public, anon, authenticated;

drop trigger if exists trg_live_moment_prompts_validate_timezone on public.live_moment_prompts;
create trigger trg_live_moment_prompts_validate_timezone
  before insert or update on public.live_moment_prompts
  for each row execute function public.enforce_live_moment_prompt_timezone();

drop trigger if exists trg_live_moment_prompts_updated_at on public.live_moment_prompts;
create trigger trg_live_moment_prompts_updated_at
  before update on public.live_moment_prompts
  for each row execute function public.set_updated_at();

alter table public.live_moment_prompts enable row level security;

drop policy if exists "live_moment_prompts_select_member" on public.live_moment_prompts;
create policy "live_moment_prompts_select_member" on public.live_moment_prompts
  for select to authenticated
  using (public.is_couple_member(couple_space_id));

revoke all on public.live_moment_prompts from public, anon, authenticated;
grant select on public.live_moment_prompts to authenticated;

-- Private storage policies for `live-moments` (defined after live_moments table)
drop policy if exists "velvet_live_moments_storage_select" on storage.objects;
create policy "velvet_live_moments_storage_select" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'live-moments'
    and position('..' in name) = 0
    and position('\' in name) = 0
    and position('?' in name) = 0
    and public.can_access_storage_path(bucket_id, name)
  );

drop policy if exists "velvet_live_moments_storage_insert" on storage.objects;
create policy "velvet_live_moments_storage_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'live-moments'
    and position('..' in name) = 0
    and position('\' in name) = 0
    and position('?' in name) = 0
    and position(chr(10) in name) = 0
    and position(chr(13) in name) = 0
    and left(name, 1) <> '/'
    and array_length(string_to_array(name, '/'), 1) = 2
    and split_part(name, '/', 2) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp|heic)$'
    and public.can_access_storage_path(bucket_id, name)
  );

-- Disallow client-side UPDATE/overwrite on existing private live-moments objects
drop policy if exists "velvet_live_moments_storage_update" on storage.objects;

drop policy if exists "velvet_live_moments_storage_delete" on storage.objects;
create policy "velvet_live_moments_storage_delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'live-moments'
    and position('..' in name) = 0
    and position('\' in name) = 0
    and position('?' in name) = 0
    and public.can_access_storage_path(bucket_id, name)
    and (
      coalesce(nullif(owner_id, ''), owner::text) = auth.uid()::text
      or exists (
        select 1
        from public.live_moments lm
        where lm.storage_path = name
          and lm.uploaded_by = auth.uid()
      )
    )
    and not exists (
      select 1
      from public.live_moments lm
      where lm.storage_path = name
        and lm.uploaded_by <> auth.uid()
    )
  );

-- Web Push Subscription table (strictly per-user AND couple-membership validated)
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  couple_space_id uuid references public.couple_spaces(id) on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://'),
  p256dh text not null,
  auth text not null,
  user_agent text not null default '' check (char_length(user_agent) <= 300),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_push_subscriptions_user
  on public.push_subscriptions(user_id);

drop trigger if exists trg_push_subscriptions_updated_at on public.push_subscriptions;
create trigger trg_push_subscriptions_updated_at
  before update on public.push_subscriptions
  for each row execute function public.set_updated_at();

alter table public.push_subscriptions enable row level security;

drop policy if exists "push_subscriptions_own_all" on public.push_subscriptions;
drop policy if exists "push_subscriptions_select_own" on public.push_subscriptions;
drop policy if exists "push_subscriptions_insert_own" on public.push_subscriptions;
drop policy if exists "push_subscriptions_update_own" on public.push_subscriptions;
drop policy if exists "push_subscriptions_delete_own" on public.push_subscriptions;

create policy "push_subscriptions_select_own" on public.push_subscriptions
  for select to authenticated
  using (user_id = auth.uid());

create policy "push_subscriptions_insert_own" on public.push_subscriptions
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and (
      couple_space_id is null
      or public.is_couple_member(couple_space_id)
    )
  );

create policy "push_subscriptions_update_own" on public.push_subscriptions
  for update to authenticated
  using (
    user_id = auth.uid()
    and (
      couple_space_id is null
      or public.is_couple_member(couple_space_id)
    )
  )
  with check (
    user_id = auth.uid()
    and (
      couple_space_id is null
      or public.is_couple_member(couple_space_id)
    )
  );

create policy "push_subscriptions_delete_own" on public.push_subscriptions
  for delete to authenticated
  using (user_id = auth.uid());

revoke all on public.push_subscriptions from public, anon, authenticated;
grant select, insert, delete on public.push_subscriptions to authenticated;
-- `user_id` and `couple_space_id` remain included in UPDATE grant so PostgREST
-- `.upsert(..., { onConflict: 'endpoint' })` works; RLS enforces `user_id = auth.uid()`
-- and `is_couple_member(couple_space_id)` on both USING and WITH CHECK.
grant update (
  user_id,
  couple_space_id,
  endpoint,
  p256dh,
  auth,
  user_agent
) on public.push_subscriptions to authenticated;

-- Helper: quiet-hour window check in integer local hours [0..23]
create or replace function public.is_hour_in_quiet_window(
  p_local_hour smallint,
  p_quiet_start smallint,
  p_quiet_end smallint
)
returns boolean
language sql
immutable
set search_path = public, pg_catalog
as $$
  select case
    when p_quiet_start = p_quiet_end then false
    when p_quiet_start < p_quiet_end then (p_local_hour >= p_quiet_start and p_local_hour < p_quiet_end)
    else (p_local_hour >= p_quiet_start or p_local_hour < p_quiet_end)
  end;
$$;

revoke all on function public.is_hour_in_quiet_window(smallint, smallint, smallint) from public, anon;
grant execute on function public.is_hour_in_quiet_window(smallint, smallint, smallint) to authenticated;

-- Evaluate and issue at most ONE reminder for caller's current UTC hour based on caller's OWN timezone + quiet hours
create or replace function public.tick_my_live_moment_reminder()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_user_id uuid := auth.uid();
  v_membership record;
  v_pref public.live_moment_preferences%rowtype;
  v_now_utc timestamptz := now();
  v_hour_slot text := to_char(v_now_utc at time zone 'UTC', 'YYYY-MM-DD"T"HH24');
  v_local_ts timestamp;
  v_local_hour smallint;
  v_is_quiet boolean;
  v_prompt public.live_moment_prompts%rowtype;
  v_inserted boolean := false;
  v_existing_moment uuid;
begin
  if v_user_id is null then
    raise exception 'UNAUTHORIZED';
  end if;

  select * into v_membership
  from public.couple_members
  where user_id = v_user_id
  limit 1;

  if not found then
    raise exception 'NO_COUPLE_SPACE';
  end if;

  -- Mark only the caller's own past pending prompts as missed (never mutate partner's prompts)
  update public.live_moment_prompts
  set status = 'missed'
  where user_id = v_user_id
    and couple_space_id = v_membership.couple_space_id
    and status = 'pending'
    and hour_slot < v_hour_slot;

  select * into v_pref
  from public.live_moment_preferences
  where user_id = v_user_id;

  if not found then
    return jsonb_build_object(
      'status', 'unconfigured',
      'hour_slot', v_hour_slot,
      'notified', false
    );
  end if;

  -- Strictly validate stored IANA timezone (no silent fallback to UTC)
  if not public.is_valid_iana_timezone(v_pref.timezone) then
    raise exception 'INVALID_TIMEZONE: %', coalesce(v_pref.timezone, '<null>');
  end if;

  v_local_ts := v_now_utc at time zone v_pref.timezone;
  v_local_hour := extract(hour from v_local_ts)::smallint;

  if not v_pref.is_enabled then
    return jsonb_build_object(
      'status', 'disabled',
      'hour_slot', v_hour_slot,
      'local_hour', v_local_hour,
      'notified', false
    );
  end if;

  if v_pref.is_paused then
    return jsonb_build_object(
      'status', 'paused',
      'hour_slot', v_hour_slot,
      'local_hour', v_local_hour,
      'notified', false
    );
  end if;

  v_is_quiet := public.is_hour_in_quiet_window(
    v_local_hour,
    v_pref.quiet_start_hour,
    v_pref.quiet_end_hour
  );

  if v_is_quiet then
    return jsonb_build_object(
      'status', 'quiet_hours',
      'hour_slot', v_hour_slot,
      'local_hour', v_local_hour,
      'notified', false
    );
  end if;

  -- Check if caller already uploaded for this hour_slot
  select id into v_existing_moment
  from public.live_moments
  where couple_space_id = v_membership.couple_space_id
    and uploaded_by = v_user_id
    and hour_slot = v_hour_slot
  limit 1;

  insert into public.live_moment_prompts (
    couple_space_id,
    user_id,
    hour_slot,
    partner_timezone,
    partner_local_hour,
    status,
    completed_moment_id,
    in_app_notified_at
  )
  values (
    v_membership.couple_space_id,
    v_user_id,
    v_hour_slot,
    v_pref.timezone,
    v_local_hour,
    case when v_existing_moment is not null then 'completed' else 'pending' end,
    v_existing_moment,
    case when v_existing_moment is not null then null else timezone('utc', now()) end
  )
  on conflict (user_id, hour_slot) do nothing
  returning * into v_prompt;

  if found then
    v_inserted := true;
    if v_existing_moment is null then
      insert into public.user_notifications (
        user_id,
        couple_space_id,
        type,
        title,
        body,
        link
      )
      values (
        v_user_id,
        v_membership.couple_space_id,
        'live_moment_reminder',
        'Hourly Live Moment 📸',
        'Time to share a small real-life snapshot of this hour.',
        '/live-moments?capture=1'
      );
    end if;
  else
    select * into v_prompt
    from public.live_moment_prompts
    where user_id = v_user_id
      and hour_slot = v_hour_slot;
  end if;

  return jsonb_build_object(
    'status', v_prompt.status,
    'hour_slot', v_hour_slot,
    'local_hour', v_local_hour,
    'notified', (v_inserted and v_existing_moment is null),
    'prompt', to_jsonb(v_prompt)
  );
end;
$$;

revoke all on function public.tick_my_live_moment_reminder() from public, anon;
grant execute on function public.tick_my_live_moment_reminder() to authenticated;

-- Atomic Live Moment publish + verified storage ownership + strict IANA timezone + real date/hour validation
create or replace function public.publish_live_moment(
  p_storage_path text,
  p_mime_type text,
  p_uploader_timezone text,
  p_local_time_label text,
  p_caption text default '',
  p_hour_slot text default null,
  p_client_upload_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, storage, pg_catalog
as $$
declare
  v_user_id uuid := auth.uid();
  v_membership record;
  v_space record;
  v_partner_id uuid;
  v_uploader_name text;
  v_hour_slot text := coalesce(nullif(trim(coalesce(p_hour_slot, '')), ''), to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24'));
  v_clean_upload_id text := nullif(trim(coalesce(p_client_upload_id, '')), '');
  v_clean_mime text := lower(trim(coalesce(p_mime_type, 'image/jpeg')));
  v_clean_tz text := coalesce(p_uploader_timezone, '');
  v_clean_caption text := left(trim(coalesce(p_caption, '')), 300);
  v_clean_label text := left(trim(coalesce(p_local_time_label, '')), 80);
  v_owns_storage_object boolean := false;
  v_existing public.live_moments%rowtype;
  v_moment public.live_moments%rowtype;
  v_local_ts timestamp;
  v_local_hour smallint;
begin
  if v_user_id is null then
    raise exception 'UNAUTHORIZED';
  end if;

  if not public.is_valid_hour_slot(v_hour_slot) then
    raise exception 'INVALID_HOUR_SLOT: %', coalesce(v_hour_slot, '<null>');
  end if;

  if v_clean_mime not in ('image/jpeg', 'image/png', 'image/webp', 'image/heic') then
    raise exception 'INVALID_MIME_TYPE';
  end if;

  -- Strictly validate caller-supplied IANA timezone against pg_timezone_names (no silent fallback to UTC)
  if not public.is_valid_iana_timezone(v_clean_tz) then
    raise exception 'INVALID_TIMEZONE: %', coalesce(nullif(v_clean_tz, ''), '<empty>');
  end if;

  select * into v_membership
  from public.couple_members
  where user_id = v_user_id
  limit 1;

  if not found then
    raise exception 'NO_COUPLE_SPACE';
  end if;

  -- Enforce exact two-segment path `<couple_space_id>/<uuid>.<allowed-extension>`
  if coalesce(p_storage_path, '') = ''
     or position('..' in p_storage_path) > 0
     or position('\' in p_storage_path) > 0
     or position('?' in p_storage_path) > 0
     or position(chr(10) in p_storage_path) > 0
     or position(chr(13) in p_storage_path) > 0
     or left(p_storage_path, 1) = '/'
     or array_length(string_to_array(p_storage_path, '/'), 1) <> 2
     or split_part(p_storage_path, '/', 1) <> v_membership.couple_space_id::text
     or split_part(p_storage_path, '/', 2) !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp|heic)$' then
    raise exception 'FORBIDDEN_STORAGE_PATH';
  end if;

  -- Verify object actually exists in private `live-moments` bucket AND belongs to the authenticated uploader
  select exists (
    select 1
    from storage.objects obj
    where obj.bucket_id = 'live-moments'
      and obj.name = p_storage_path
      and coalesce(nullif(obj.owner_id, ''), obj.owner::text) = v_user_id::text
  ) into v_owns_storage_object;

  if not v_owns_storage_object then
    raise exception 'FORBIDDEN_STORAGE_OBJECT';
  end if;

  if v_clean_upload_id is not null then
    select * into v_existing
    from public.live_moments
    where couple_space_id = v_membership.couple_space_id
      and uploaded_by = v_user_id
      and client_upload_id = v_clean_upload_id
    limit 1;

    if found then
      return jsonb_build_object('moment', to_jsonb(v_existing), 'duplicate', true, 'notified', false);
    end if;
  end if;

  select * into v_existing
  from public.live_moments
  where couple_space_id = v_membership.couple_space_id
    and uploaded_by = v_user_id
    and hour_slot = v_hour_slot
  limit 1;

  if found then
    return jsonb_build_object('moment', to_jsonb(v_existing), 'duplicate', true, 'notified', false);
  end if;

  insert into public.live_moments (
    couple_space_id,
    uploaded_by,
    hour_slot,
    uploader_timezone,
    local_time_label,
    caption,
    storage_path,
    mime_type,
    client_upload_id
  )
  values (
    v_membership.couple_space_id,
    v_user_id,
    v_hour_slot,
    v_clean_tz,
    v_clean_label,
    v_clean_caption,
    p_storage_path,
    v_clean_mime,
    v_clean_upload_id
  )
  returning * into v_moment;

  v_local_ts := now() at time zone v_moment.uploader_timezone;
  v_local_hour := extract(hour from v_local_ts)::smallint;

  insert into public.live_moment_prompts (
    couple_space_id,
    user_id,
    hour_slot,
    partner_timezone,
    partner_local_hour,
    status,
    completed_moment_id
  )
  values (
    v_membership.couple_space_id,
    v_user_id,
    v_hour_slot,
    v_moment.uploader_timezone,
    v_local_hour,
    'completed',
    v_moment.id
  )
  on conflict (user_id, hour_slot) do update
    set status = 'completed',
        completed_moment_id = excluded.completed_moment_id;

  select user_id into v_partner_id
  from public.couple_members
  where couple_space_id = v_membership.couple_space_id
    and user_id <> v_user_id
  limit 1;

  if v_partner_id is not null then
    select partner1_name, partner2_name
    into v_space
    from public.couple_spaces
    where id = v_membership.couple_space_id;

    if found then
      v_uploader_name := case
        when v_membership.role = 'partner_1' then nullif(trim(coalesce(v_space.partner1_name, '')), '')
        else nullif(trim(coalesce(v_space.partner2_name, '')), '')
      end;
    end if;
    v_uploader_name := coalesce(v_uploader_name, 'Your partner');

    insert into public.user_notifications (
      user_id,
      couple_space_id,
      type,
      title,
      body,
      link
    )
    values (
      v_partner_id,
      v_membership.couple_space_id,
      'live_moment_shared',
      'New Live Moment 📸',
      v_uploader_name || ' just shared a snapshot of their hour.',
      '/live-moments'
    );
  end if;

  return jsonb_build_object(
    'moment', to_jsonb(v_moment),
    'duplicate', false,
    'notified', v_partner_id is not null
  );
end;
$$;

revoke all on function public.publish_live_moment(
  text, text, text, text, text, text, text
) from public, anon;
grant execute on function public.publish_live_moment(
  text, text, text, text, text, text, text
) to authenticated;

-- -----------------------------------------------------------------------------
-- 3. OUR MUSIC (YOUTUBE AUDIO SHARING + PARTNER-SCOPED FAVORITES)
-- -----------------------------------------------------------------------------

create table if not exists public.shared_songs (
  id uuid primary key default gen_random_uuid(),
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  added_by uuid not null references public.profiles(id) on delete cascade,
  youtube_url text not null check (youtube_url ~ '^https://www\.youtube\.com/watch\?v=[A-Za-z0-9_-]{11}$'),
  youtube_video_id text not null check (youtube_video_id ~ '^[A-Za-z0-9_-]{11}$'),
  title text not null check (char_length(trim(title)) between 1 and 160),
  channel_title text not null default '' check (char_length(channel_title) <= 120),
  thumbnail_url text not null check (thumbnail_url ~ '^https://i[1-4]?\.ytimg\.com/'),
  message text not null default '' check (char_length(message) <= 600),
  favorited_by_partner1 boolean not null default false,
  favorited_by_partner2 boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_shared_songs_space_created
  on public.shared_songs(couple_space_id, created_at desc);

-- Database-side partner-role enforcement on UPDATE:
-- `partner_1` may ONLY modify `favorited_by_partner1`;
-- `partner_2` may ONLY modify `favorited_by_partner2`;
-- ALL other columns (`id`, `couple_space_id`, `added_by`, `youtube_url`,
-- `youtube_video_id`, `title`, `channel_title`, `thumbnail_url`, `message`,
-- `created_at`) are strictly immutable.
create or replace function public.enforce_shared_song_favorite_owner()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_user_id uuid := auth.uid();
  v_role text;
begin
  if v_user_id is null then
    if coalesce(current_setting('request.jwt.claim.role', true), '') in ('anon', 'authenticated') then
      raise exception 'UNAUTHORIZED';
    end if;
    return new;
  end if;

  if new.id is distinct from old.id
     or new.couple_space_id is distinct from old.couple_space_id
     or new.added_by is distinct from old.added_by
     or new.youtube_url is distinct from old.youtube_url
     or new.youtube_video_id is distinct from old.youtube_video_id
     or new.title is distinct from old.title
     or new.channel_title is distinct from old.channel_title
     or new.thumbnail_url is distinct from old.thumbnail_url
     or new.message is distinct from old.message
     or new.created_at is distinct from old.created_at then
    raise exception 'SHARED_SONG_IMMUTABLE_FIELDS';
  end if;

  select cm.role into v_role
  from public.couple_members cm
  where cm.couple_space_id = old.couple_space_id
    and cm.user_id = v_user_id
  limit 1;

  if v_role is null then
    raise exception 'FORBIDDEN_COUPLE_MEMBER';
  end if;

  if v_role = 'partner_1' then
    if new.favorited_by_partner2 is distinct from old.favorited_by_partner2 then
      raise exception 'PARTNER1_CANNOT_MODIFY_PARTNER2_FAVORITE';
    end if;
  elsif v_role = 'partner_2' then
    if new.favorited_by_partner1 is distinct from old.favorited_by_partner1 then
      raise exception 'PARTNER2_CANNOT_MODIFY_PARTNER1_FAVORITE';
    end if;
  else
    raise exception 'INVALID_PARTNER_ROLE';
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_shared_song_favorite_owner() from public, anon, authenticated;

-- Fires before `trg_shared_songs_updated_at` alphabetically (`enforce...` < `updated...`)
drop trigger if exists trg_shared_songs_enforce_favorite_owner on public.shared_songs;
create trigger trg_shared_songs_enforce_favorite_owner
  before update on public.shared_songs
  for each row execute function public.enforce_shared_song_favorite_owner();

drop trigger if exists trg_shared_songs_updated_at on public.shared_songs;
create trigger trg_shared_songs_updated_at
  before update on public.shared_songs
  for each row execute function public.set_updated_at();

alter table public.shared_songs enable row level security;

drop policy if exists "shared_songs_select_member" on public.shared_songs;
create policy "shared_songs_select_member" on public.shared_songs
  for select to authenticated
  using (public.is_couple_member(couple_space_id));

drop policy if exists "shared_songs_insert_member" on public.shared_songs;
create policy "shared_songs_insert_member" on public.shared_songs
  for insert to authenticated
  with check (
    public.is_couple_member(couple_space_id)
    and added_by = auth.uid()
  );

drop policy if exists "shared_songs_update_member" on public.shared_songs;
create policy "shared_songs_update_member" on public.shared_songs
  for update to authenticated
  using (public.is_couple_member(couple_space_id))
  with check (public.is_couple_member(couple_space_id));

drop policy if exists "shared_songs_delete_member" on public.shared_songs;
create policy "shared_songs_delete_member" on public.shared_songs
  for delete to authenticated
  using (public.is_couple_member(couple_space_id));

-- Only allow per-partner favorite flags to be updated directly after creation
-- (paired with `trg_shared_songs_enforce_favorite_owner` for per-role enforcement)
revoke all on public.shared_songs from public, anon, authenticated;
grant select, insert, delete on public.shared_songs to authenticated;
grant update (favorited_by_partner1, favorited_by_partner2) on public.shared_songs to authenticated;

create or replace function public.add_shared_song(
  p_youtube_url text,
  p_youtube_video_id text,
  p_title text,
  p_channel_title text default '',
  p_thumbnail_url text default '',
  p_message text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_user_id uuid := auth.uid();
  v_membership record;
  v_space record;
  v_partner_id uuid;
  v_sender_name text;
  v_song public.shared_songs%rowtype;
  v_clean_title text := left(trim(coalesce(p_title, '')), 160);
  v_clean_channel text := left(trim(coalesce(p_channel_title, '')), 120);
  v_clean_message text := left(trim(coalesce(p_message, '')), 600);
  v_canonical_url text;
  v_safe_thumb text;
  v_raw_thumb text := trim(coalesce(p_thumbnail_url, ''));
begin
  if v_user_id is null then
    raise exception 'UNAUTHORIZED';
  end if;

  if p_youtube_video_id !~ '^[A-Za-z0-9_-]{11}$' then
    raise exception 'INVALID_YOUTUBE_ID';
  end if;

  if char_length(v_clean_title) < 1 then
    raise exception 'INVALID_TITLE';
  end if;

  select * into v_membership
  from public.couple_members
  where user_id = v_user_id
  limit 1;

  if not found then
    raise exception 'NO_COUPLE_SPACE';
  end if;

  -- Canonicalize YouTube URL & restrict thumbnails to YouTube CDN hosts only
  v_canonical_url := 'https://www.youtube.com/watch?v=' || p_youtube_video_id;
  v_safe_thumb := case
    when v_raw_thumb ~ '^https://i[1-4]?\.ytimg\.com/' then v_raw_thumb
    else 'https://i.ytimg.com/vi/' || p_youtube_video_id || '/hqdefault.jpg'
  end;

  insert into public.shared_songs (
    couple_space_id,
    added_by,
    youtube_url,
    youtube_video_id,
    title,
    channel_title,
    thumbnail_url,
    message
  )
  values (
    v_membership.couple_space_id,
    v_user_id,
    v_canonical_url,
    p_youtube_video_id,
    v_clean_title,
    v_clean_channel,
    v_safe_thumb,
    v_clean_message
  )
  returning * into v_song;

  select user_id into v_partner_id
  from public.couple_members
  where couple_space_id = v_membership.couple_space_id
    and user_id <> v_user_id
  limit 1;

  if v_partner_id is not null then
    select partner1_name, partner2_name
    into v_space
    from public.couple_spaces
    where id = v_membership.couple_space_id;

    if found then
      v_sender_name := case
        when v_membership.role = 'partner_1' then nullif(trim(coalesce(v_space.partner1_name, '')), '')
        else nullif(trim(coalesce(v_space.partner2_name, '')), '')
      end;
    end if;
    v_sender_name := coalesce(v_sender_name, 'Your partner');

    insert into public.user_notifications (
      user_id,
      couple_space_id,
      type,
      title,
      body,
      link
    )
    values (
      v_partner_id,
      v_membership.couple_space_id,
      'shared_song_added',
      'New song in Our Music 🎵',
      v_sender_name || ' added "' || v_clean_title || '" to your playlist.',
      '/our-music?song=' || v_song.id::text
    );
  end if;

  return jsonb_build_object(
    'song', to_jsonb(v_song),
    'notified', v_partner_id is not null
  );
end;
$$;

revoke all on function public.add_shared_song(
  text, text, text, text, text, text
) from public, anon;
grant execute on function public.add_shared_song(
  text, text, text, text, text, text
) to authenticated;

-- -----------------------------------------------------------------------------
-- 4. ENABLE SUPABASE REALTIME FOR NEW COLLABORATIVE TABLES
-- -----------------------------------------------------------------------------

do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'dream_destinations',
    'live_moment_preferences',
    'live_moments',
    'live_moment_prompts',
    'shared_songs'
  ]
  loop
    begin
      execute format('alter publication supabase_realtime add table public.%I;', tbl);
    exception when duplicate_object then
      null;
    end;
  end loop;
end;
$$;
