-- =============================================================================
-- Migration 0009: Velvet Hour Couple Experience Expansion
-- 1. Virtual Touch (`virtual_touches` + rate-limited `send_virtual_touch` RPC)
-- 2. A Day in My Life (`daily_life_entries` — fixed 3 daily prompts, local date & TZ)
-- 3. Our Shared Calendar (`shared_calendar_events` — timezone/DST-safe + reminders)
-- 4. Our Future Home (`future_home_ideas`, `future_home_idea_comments`,
--    `future_home_idea_reactions`, `future_home_favorites`, `future_home_wishlist`,
--    private `future-home-images` storage bucket + RLS)
-- 5. Time Capsule (`time_capsules` — locked `message` column + `open_time_capsule`
--    & `tick_time_capsule_unlocks` RPCs)
--
-- IMPORTANT: Requires migrations 0001–0008_long_distance_features_final.sql.
-- Do NOT execute automatically against Supabase without explicit user approval.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 0. ENSURE TIMEZONE VALIDATION HELPER EXISTS
-- -----------------------------------------------------------------------------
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

-- -----------------------------------------------------------------------------
-- 1. VIRTUAL TOUCH
-- -----------------------------------------------------------------------------

create table if not exists public.virtual_touches (
  id uuid primary key default gen_random_uuid(),
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  touch_type text not null check (touch_type in ('heartbeat', 'pulse')),
  duration_ms int not null default 300 check (duration_ms between 100 and 15000),
  message text not null default '' check (char_length(message) <= 200),
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_virtual_touches_space_created
  on public.virtual_touches(couple_space_id, created_at desc);

create index if not exists idx_virtual_touches_sender_created
  on public.virtual_touches(sender_id, created_at desc);

alter table public.virtual_touches enable row level security;

drop policy if exists "virtual_touches_select_member" on public.virtual_touches;
create policy "virtual_touches_select_member" on public.virtual_touches
  for select to authenticated
  using (public.is_couple_member(couple_space_id));

drop policy if exists "virtual_touches_delete_sender" on public.virtual_touches;
create policy "virtual_touches_delete_sender" on public.virtual_touches
  for delete to authenticated
  using (
    public.is_couple_member(couple_space_id)
    and sender_id = auth.uid()
  );

-- Inserts go strictly through `send_virtual_touch()` so DB rate limiting cannot be bypassed.
revoke all on public.virtual_touches from public, anon, authenticated;
grant select, delete on public.virtual_touches to authenticated;

create or replace function public.send_virtual_touch(
  p_touch_type text,
  p_duration_ms int default 300,
  p_message text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_user_id uuid := auth.uid();
  v_space_id uuid;
  v_role text;
  v_space record;
  v_partner_id uuid;
  v_last_touch timestamptz;
  v_recent_count int;
  v_clean_type text := lower(trim(coalesce(p_touch_type, '')));
  v_clean_duration int := least(15000, greatest(100, coalesce(p_duration_ms, 300)));
  v_clean_message text := trim(coalesce(p_message, ''));
  v_sender_label text;
  v_inserted public.virtual_touches%rowtype;
  v_notified boolean := false;
  v_recent_notif boolean := false;
  v_notif_title text;
  v_notif_body text;
begin
  if v_user_id is null then
    raise exception 'UNAUTHORIZED';
  end if;

  if v_clean_type not in ('heartbeat', 'pulse') then
    raise exception 'INVALID_TOUCH_TYPE';
  end if;

  if char_length(v_clean_message) > 200 then
    raise exception 'MESSAGE_TOO_LONG';
  end if;

  select cm.couple_space_id, cm.role
  into v_space_id, v_role
  from public.couple_members cm
  where cm.user_id = v_user_id;

  if v_space_id is null then
    raise exception 'NO_COUPLE_SPACE';
  end if;

  -- Serialize rapid double-taps per sender to enforce cooldown reliably
  perform 1 from public.profiles where id = v_user_id for update;

  select max(vt.created_at)
  into v_last_touch
  from public.virtual_touches vt
  where vt.sender_id = v_user_id;

  if v_last_touch is not null and v_last_touch > (timezone('utc', now()) - interval '2 seconds') then
    raise exception 'RATE_LIMITED_COOLDOWN';
  end if;

  select count(*)
  into v_recent_count
  from public.virtual_touches vt
  where vt.sender_id = v_user_id
    and vt.created_at > (timezone('utc', now()) - interval '60 seconds');

  if v_recent_count >= 20 then
    raise exception 'RATE_LIMITED_BURST';
  end if;

  insert into public.virtual_touches (
    couple_space_id,
    sender_id,
    touch_type,
    duration_ms,
    message
  )
  values (
    v_space_id,
    v_user_id,
    v_clean_type,
    v_clean_duration,
    v_clean_message
  )
  returning * into v_inserted;

  select * into v_space from public.couple_spaces where id = v_space_id;
  v_sender_label := case
    when v_role = 'partner_1' then coalesce(nullif(trim(v_space.partner1_name), ''), 'Your partner')
    else coalesce(nullif(trim(v_space.partner2_name), ''), 'Your partner')
  end;

  select cm.user_id into v_partner_id
  from public.couple_members cm
  where cm.couple_space_id = v_space_id
    and cm.user_id <> v_user_id
  limit 1;

  if v_partner_id is not null then
    -- Debounce persistent notifications to avoid flooding during rapid taps
    select exists (
      select 1
      from public.user_notifications n
      where n.user_id = v_partner_id
        and n.couple_space_id = v_space_id
        and n.type = 'virtual_touch'
        and n.created_at > (timezone('utc', now()) - interval '60 seconds')
    )
    into v_recent_notif;

    if not v_recent_notif then
      v_notif_title := case
        when v_clean_type = 'pulse' then v_sender_label || ' sent a warm heart pulse ❤️'
        else v_sender_label || ' is thinking about you ❤️'
      end;
      v_notif_body := case
        when v_clean_message <> '' then '“' || v_clean_message || '”'
        when v_clean_type = 'pulse' then 'Held the heart just for you (' || round(v_clean_duration / 1000.0, 1)::text || 's).'
        else 'Tap back to feel connected across the distance.'
      end;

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
        v_space_id,
        'virtual_touch',
        v_notif_title,
        v_notif_body,
        '/virtual-touch'
      );
      v_notified := true;
    end if;
  end if;

  return jsonb_build_object(
    'touch', to_jsonb(v_inserted),
    'notified', v_notified,
    'partner_id', v_partner_id,
    'sender_label', v_sender_label
  );
end;
$$;

revoke all on function public.send_virtual_touch(text, int, text) from public, anon;
grant execute on function public.send_virtual_touch(text, int, text) to authenticated;

-- -----------------------------------------------------------------------------
-- 2. A DAY IN MY LIFE (EXACTLY THREE DAILY OPTIONS)
-- -----------------------------------------------------------------------------

create table if not exists public.daily_life_entries (
  id uuid primary key default gen_random_uuid(),
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  entry_date date not null,
  author_timezone text not null check (char_length(trim(author_timezone)) between 1 and 100),
  best_thing text not null default '' check (char_length(best_thing) <= 3000),
  worst_thing text not null default '' check (char_length(worst_thing) <= 3000),
  wanted_to_tell text not null default '' check (char_length(wanted_to_tell) <= 3000),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (couple_space_id, user_id, entry_date),
  check (
    char_length(trim(best_thing)) > 0
    or char_length(trim(worst_thing)) > 0
    or char_length(trim(wanted_to_tell)) > 0
  )
);

create index if not exists idx_daily_life_entries_space_date
  on public.daily_life_entries(couple_space_id, entry_date desc, updated_at desc);

create or replace function public.enforce_daily_life_entry_timezone()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if not public.is_valid_iana_timezone(new.author_timezone) then
    raise exception 'INVALID_TIMEZONE: %', coalesce(new.author_timezone, '<null>');
  end if;
  return new;
end;
$$;

revoke all on function public.enforce_daily_life_entry_timezone() from public, anon, authenticated;

drop trigger if exists trg_daily_life_validate_timezone on public.daily_life_entries;
create trigger trg_daily_life_validate_timezone
  before insert or update on public.daily_life_entries
  for each row execute function public.enforce_daily_life_entry_timezone();

drop trigger if exists trg_daily_life_updated_at on public.daily_life_entries;
create trigger trg_daily_life_updated_at
  before update on public.daily_life_entries
  for each row execute function public.set_updated_at();

alter table public.daily_life_entries enable row level security;

drop policy if exists "daily_life_select_member" on public.daily_life_entries;
create policy "daily_life_select_member" on public.daily_life_entries
  for select to authenticated
  using (public.is_couple_member(couple_space_id));

drop policy if exists "daily_life_insert_self" on public.daily_life_entries;
create policy "daily_life_insert_self" on public.daily_life_entries
  for insert to authenticated
  with check (
    public.is_couple_member(couple_space_id)
    and user_id = auth.uid()
  );

drop policy if exists "daily_life_update_self" on public.daily_life_entries;
create policy "daily_life_update_self" on public.daily_life_entries
  for update to authenticated
  using (
    public.is_couple_member(couple_space_id)
    and user_id = auth.uid()
  )
  with check (
    public.is_couple_member(couple_space_id)
    and user_id = auth.uid()
  );

drop policy if exists "daily_life_delete_self" on public.daily_life_entries;
create policy "daily_life_delete_self" on public.daily_life_entries
  for delete to authenticated
  using (
    public.is_couple_member(couple_space_id)
    and user_id = auth.uid()
  );

revoke all on public.daily_life_entries from public, anon, authenticated;
grant select, insert, delete on public.daily_life_entries to authenticated;
grant update (
  entry_date,
  author_timezone,
  best_thing,
  worst_thing,
  wanted_to_tell
) on public.daily_life_entries to authenticated;

-- -----------------------------------------------------------------------------
-- 3. OUR SHARED CALENDAR (TIMEZONE & AUTO-DST SAFE)
-- -----------------------------------------------------------------------------

create table if not exists public.shared_calendar_events (
  id uuid primary key default gen_random_uuid(),
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 160),
  category text not null check (category in (
    'Video Call',
    'Special Day',
    'Birthday',
    'Date Night',
    'Travel',
    'Personal Reminder'
  )),
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at >= starts_at),
  creator_timezone text not null check (char_length(trim(creator_timezone)) between 1 and 100),
  description text not null default '' check (char_length(description) <= 3000),
  location text not null default '' check (char_length(location) <= 200),
  approaching_notified_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_shared_calendar_space_starts
  on public.shared_calendar_events(couple_space_id, starts_at asc);

create or replace function public.enforce_calendar_event_timezone()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if not public.is_valid_iana_timezone(new.creator_timezone) then
    raise exception 'INVALID_TIMEZONE: %', coalesce(new.creator_timezone, '<null>');
  end if;
  return new;
end;
$$;

revoke all on function public.enforce_calendar_event_timezone() from public, anon, authenticated;

drop trigger if exists trg_shared_calendar_validate_timezone on public.shared_calendar_events;
create trigger trg_shared_calendar_validate_timezone
  before insert or update on public.shared_calendar_events
  for each row execute function public.enforce_calendar_event_timezone();

drop trigger if exists trg_shared_calendar_updated_at on public.shared_calendar_events;
create trigger trg_shared_calendar_updated_at
  before update on public.shared_calendar_events
  for each row execute function public.set_updated_at();

alter table public.shared_calendar_events enable row level security;

drop policy if exists "shared_calendar_select_member" on public.shared_calendar_events;
create policy "shared_calendar_select_member" on public.shared_calendar_events
  for select to authenticated
  using (public.is_couple_member(couple_space_id));

drop policy if exists "shared_calendar_insert_creator" on public.shared_calendar_events;
create policy "shared_calendar_insert_creator" on public.shared_calendar_events
  for insert to authenticated
  with check (
    public.is_couple_member(couple_space_id)
    and created_by = auth.uid()
  );

drop policy if exists "shared_calendar_update_creator" on public.shared_calendar_events;
create policy "shared_calendar_update_creator" on public.shared_calendar_events
  for update to authenticated
  using (
    public.is_couple_member(couple_space_id)
    and created_by = auth.uid()
  )
  with check (
    public.is_couple_member(couple_space_id)
    and created_by = auth.uid()
  );

drop policy if exists "shared_calendar_delete_creator" on public.shared_calendar_events;
create policy "shared_calendar_delete_creator" on public.shared_calendar_events
  for delete to authenticated
  using (
    public.is_couple_member(couple_space_id)
    and created_by = auth.uid()
  );

revoke all on public.shared_calendar_events from public, anon, authenticated;
grant select, insert, delete on public.shared_calendar_events to authenticated;
grant update (
  title,
  category,
  starts_at,
  ends_at,
  creator_timezone,
  description,
  location
) on public.shared_calendar_events to authenticated;

-- Idempotent approaching-event notifier for both partners in the caller's Couple Space
create or replace function public.tick_calendar_event_reminders()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_user_id uuid := auth.uid();
  v_space_id uuid;
  v_now timestamptz := timezone('utc', now());
  v_ev record;
  v_claimed uuid;
  v_member record;
  v_notified_events jsonb := '[]'::jsonb;
begin
  if v_user_id is null then
    raise exception 'UNAUTHORIZED';
  end if;

  select cm.couple_space_id into v_space_id
  from public.couple_members cm
  where cm.user_id = v_user_id;

  if v_space_id is null then
    return jsonb_build_object('notifiedCount', 0, 'events', '[]'::jsonb);
  end if;

  for v_ev in
    select *
    from public.shared_calendar_events e
    where e.couple_space_id = v_space_id
      and e.approaching_notified_at is null
      and e.starts_at > v_now
      and e.starts_at <= (v_now + interval '2 hours')
  loop
    update public.shared_calendar_events
    set approaching_notified_at = v_now
    where id = v_ev.id
      and approaching_notified_at is null
    returning id into v_claimed;

    if v_claimed is not null then
      for v_member in
        select cm.user_id
        from public.couple_members cm
        where cm.couple_space_id = v_space_id
      loop
        insert into public.user_notifications (
          user_id,
          couple_space_id,
          type,
          title,
          body,
          link
        )
        values (
          v_member.user_id,
          v_space_id,
          'calendar_approaching',
          'Upcoming Shared Event 📅',
          v_ev.title || ' (' || v_ev.category || ') starts soon.',
          '/calendar'
        );
      end loop;

      v_notified_events := v_notified_events || jsonb_build_array(
        jsonb_build_object(
          'id', v_ev.id,
          'title', v_ev.title,
          'category', v_ev.category,
          'starts_at', v_ev.starts_at
        )
      );
    end if;
  end loop;

  return jsonb_build_object(
    'notifiedCount', jsonb_array_length(v_notified_events),
    'events', v_notified_events
  );
end;
$$;

revoke all on function public.tick_calendar_event_reminders() from public, anon;
grant execute on function public.tick_calendar_event_reminders() to authenticated;

-- -----------------------------------------------------------------------------
-- 4. OUR FUTURE HOME (IDEAS, COMMENTS, REACTIONS, FAVORITES, WISHLIST & STORAGE)
-- -----------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'future-home-images',
  'future-home-images',
  false,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'image/heic']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "velvet_future_home_storage_select" on storage.objects;
create policy "velvet_future_home_storage_select" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'future-home-images'
    and position('..' in name) = 0
    and position('\' in name) = 0
    and position('?' in name) = 0
    and position(chr(10) in name) = 0
    and position(chr(13) in name) = 0
    and left(name, 1) <> '/'
    and array_length(string_to_array(name, '/'), 1) = 2
    and public.can_access_storage_path(bucket_id, name)
  );

drop policy if exists "velvet_future_home_storage_insert" on storage.objects;
create policy "velvet_future_home_storage_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'future-home-images'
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

drop policy if exists "velvet_future_home_storage_update" on storage.objects;
create policy "velvet_future_home_storage_update" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'future-home-images'
    and coalesce(nullif(owner_id, ''), owner::text) = auth.uid()::text
    and position('..' in name) = 0
    and position('\' in name) = 0
    and position('?' in name) = 0
    and position(chr(10) in name) = 0
    and position(chr(13) in name) = 0
    and left(name, 1) <> '/'
    and array_length(string_to_array(name, '/'), 1) = 2
    and split_part(name, '/', 2) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp|heic)$'
    and public.can_access_storage_path(bucket_id, name)
  )
  with check (
    bucket_id = 'future-home-images'
    and coalesce(nullif(owner_id, ''), owner::text) = auth.uid()::text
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

drop policy if exists "velvet_future_home_storage_delete" on storage.objects;
create policy "velvet_future_home_storage_delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'future-home-images'
    and coalesce(nullif(owner_id, ''), owner::text) = auth.uid()::text
    and position('..' in name) = 0
    and position('\' in name) = 0
    and position('?' in name) = 0
    and public.can_access_storage_path(bucket_id, name)
  );

create table if not exists public.future_home_ideas (
  id uuid primary key default gen_random_uuid(),
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete cascade,
  section text not null check (section in (
    'Dream House Exterior',
    'Living Room',
    'Bedroom',
    'Kitchen',
    'Bathroom',
    'Garden & Balcony',
    'Dream Location',
    'Special Features'
  )),
  title text not null check (char_length(trim(title)) between 1 and 160),
  description text not null default '' check (char_length(description) <= 3000),
  personal_notes text not null default '' check (char_length(personal_notes) <= 2000),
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
      and split_part(image_path, '/', 2) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp|heic)$'
    )
  ),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_future_home_ideas_space_section
  on public.future_home_ideas(couple_space_id, section, created_at desc);

-- Verify uploaded photo in `future-home-images` exists and is owned by `auth.uid()`
create or replace function public.enforce_future_home_image_ownership()
returns trigger
language plpgsql
security definer
set search_path = public, storage, pg_catalog
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if new.image_path is null then
    return new;
  end if;

  if tg_op = 'UPDATE' and new.image_path is not distinct from old.image_path then
    return new;
  end if;

  if v_user_id is null then
    raise exception 'UNAUTHORIZED';
  end if;

  if split_part(new.image_path, '/', 1) <> new.couple_space_id::text then
    raise exception 'FORBIDDEN_STORAGE_PATH';
  end if;

  if not exists (
    select 1
    from storage.objects obj
    where obj.bucket_id = 'future-home-images'
      and obj.name = new.image_path
      and coalesce(nullif(obj.owner_id, ''), obj.owner::text) = v_user_id::text
  ) then
    raise exception 'FORBIDDEN_STORAGE_OBJECT';
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_future_home_image_ownership() from public, anon, authenticated;

drop trigger if exists trg_future_home_ideas_image_owner on public.future_home_ideas;
create trigger trg_future_home_ideas_image_owner
  before insert or update on public.future_home_ideas
  for each row execute function public.enforce_future_home_image_ownership();

drop trigger if exists trg_future_home_ideas_updated_at on public.future_home_ideas;
create trigger trg_future_home_ideas_updated_at
  before update on public.future_home_ideas
  for each row execute function public.set_updated_at();

alter table public.future_home_ideas enable row level security;

drop policy if exists "future_home_ideas_select_member" on public.future_home_ideas;
create policy "future_home_ideas_select_member" on public.future_home_ideas
  for select to authenticated
  using (public.is_couple_member(couple_space_id));

drop policy if exists "future_home_ideas_insert_creator" on public.future_home_ideas;
create policy "future_home_ideas_insert_creator" on public.future_home_ideas
  for insert to authenticated
  with check (
    public.is_couple_member(couple_space_id)
    and created_by = auth.uid()
  );

drop policy if exists "future_home_ideas_update_creator" on public.future_home_ideas;
create policy "future_home_ideas_update_creator" on public.future_home_ideas
  for update to authenticated
  using (
    public.is_couple_member(couple_space_id)
    and created_by = auth.uid()
  )
  with check (
    public.is_couple_member(couple_space_id)
    and created_by = auth.uid()
  );

drop policy if exists "future_home_ideas_delete_creator" on public.future_home_ideas;
create policy "future_home_ideas_delete_creator" on public.future_home_ideas
  for delete to authenticated
  using (
    public.is_couple_member(couple_space_id)
    and created_by = auth.uid()
  );

revoke all on public.future_home_ideas from public, anon, authenticated;
grant select, insert, delete on public.future_home_ideas to authenticated;
grant update (
  section,
  title,
  description,
  personal_notes,
  image_path
) on public.future_home_ideas to authenticated;

-- Comments on Future Home Ideas
create table if not exists public.future_home_idea_comments (
  id uuid primary key default gen_random_uuid(),
  idea_id uuid not null references public.future_home_ideas(id) on delete cascade,
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 1500),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_future_home_comments_idea
  on public.future_home_idea_comments(idea_id, created_at asc);

create or replace function public.enforce_future_home_child_space()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_idea_space uuid;
begin
  select i.couple_space_id into v_idea_space
  from public.future_home_ideas i
  where i.id = new.idea_id;

  if v_idea_space is null then
    raise exception 'IDEA_NOT_FOUND';
  end if;

  if v_idea_space <> new.couple_space_id then
    raise exception 'TENANT_MISMATCH';
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_future_home_child_space() from public, anon, authenticated;

drop trigger if exists trg_future_home_comments_space on public.future_home_idea_comments;
create trigger trg_future_home_comments_space
  before insert or update on public.future_home_idea_comments
  for each row execute function public.enforce_future_home_child_space();

drop trigger if exists trg_future_home_comments_updated_at on public.future_home_idea_comments;
create trigger trg_future_home_comments_updated_at
  before update on public.future_home_idea_comments
  for each row execute function public.set_updated_at();

alter table public.future_home_idea_comments enable row level security;

drop policy if exists "future_home_comments_select_member" on public.future_home_idea_comments;
create policy "future_home_comments_select_member" on public.future_home_idea_comments
  for select to authenticated
  using (public.is_couple_member(couple_space_id));

drop policy if exists "future_home_comments_insert_self" on public.future_home_idea_comments;
create policy "future_home_comments_insert_self" on public.future_home_idea_comments
  for insert to authenticated
  with check (
    public.is_couple_member(couple_space_id)
    and user_id = auth.uid()
  );

drop policy if exists "future_home_comments_delete_self" on public.future_home_idea_comments;
create policy "future_home_comments_delete_self" on public.future_home_idea_comments
  for delete to authenticated
  using (
    public.is_couple_member(couple_space_id)
    and user_id = auth.uid()
  );

revoke all on public.future_home_idea_comments from public, anon, authenticated;
grant select, insert, delete on public.future_home_idea_comments to authenticated;

-- Reactions on Future Home Ideas
create table if not exists public.future_home_idea_reactions (
  id uuid primary key default gen_random_uuid(),
  idea_id uuid not null references public.future_home_ideas(id) on delete cascade,
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  emoji text not null check (emoji in ('❤️', '🏡', '✨', '🔥', '🥰', '💭')),
  created_at timestamptz not null default timezone('utc', now()),
  unique (idea_id, user_id, emoji)
);

create index if not exists idx_future_home_reactions_idea
  on public.future_home_idea_reactions(idea_id);

drop trigger if exists trg_future_home_reactions_space on public.future_home_idea_reactions;
create trigger trg_future_home_reactions_space
  before insert or update on public.future_home_idea_reactions
  for each row execute function public.enforce_future_home_child_space();

alter table public.future_home_idea_reactions enable row level security;

drop policy if exists "future_home_reactions_select_member" on public.future_home_idea_reactions;
create policy "future_home_reactions_select_member" on public.future_home_idea_reactions
  for select to authenticated
  using (public.is_couple_member(couple_space_id));

drop policy if exists "future_home_reactions_insert_self" on public.future_home_idea_reactions;
create policy "future_home_reactions_insert_self" on public.future_home_idea_reactions
  for insert to authenticated
  with check (
    public.is_couple_member(couple_space_id)
    and user_id = auth.uid()
  );

drop policy if exists "future_home_reactions_delete_self" on public.future_home_idea_reactions;
create policy "future_home_reactions_delete_self" on public.future_home_idea_reactions
  for delete to authenticated
  using (
    public.is_couple_member(couple_space_id)
    and user_id = auth.uid()
  );

revoke all on public.future_home_idea_reactions from public, anon, authenticated;
grant select, insert, delete on public.future_home_idea_reactions to authenticated;

-- Favorites / Saved Ideas
create table if not exists public.future_home_favorites (
  id uuid primary key default gen_random_uuid(),
  idea_id uuid not null references public.future_home_ideas(id) on delete cascade,
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default timezone('utc', now()),
  unique (idea_id, user_id)
);

create index if not exists idx_future_home_favorites_space_user
  on public.future_home_favorites(couple_space_id, user_id);

drop trigger if exists trg_future_home_favorites_space on public.future_home_favorites;
create trigger trg_future_home_favorites_space
  before insert or update on public.future_home_favorites
  for each row execute function public.enforce_future_home_child_space();

alter table public.future_home_favorites enable row level security;

drop policy if exists "future_home_favorites_select_member" on public.future_home_favorites;
create policy "future_home_favorites_select_member" on public.future_home_favorites
  for select to authenticated
  using (public.is_couple_member(couple_space_id));

drop policy if exists "future_home_favorites_insert_self" on public.future_home_favorites;
create policy "future_home_favorites_insert_self" on public.future_home_favorites
  for insert to authenticated
  with check (
    public.is_couple_member(couple_space_id)
    and user_id = auth.uid()
  );

drop policy if exists "future_home_favorites_delete_self" on public.future_home_favorites;
create policy "future_home_favorites_delete_self" on public.future_home_favorites
  for delete to authenticated
  using (
    public.is_couple_member(couple_space_id)
    and user_id = auth.uid()
  );

revoke all on public.future_home_favorites from public, anon, authenticated;
grant select, insert, delete on public.future_home_favorites to authenticated;

-- Shared Wishlist
create table if not exists public.future_home_wishlist (
  id uuid primary key default gen_random_uuid(),
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 180),
  section text not null default 'Special Features' check (section in (
    'Dream House Exterior',
    'Living Room',
    'Bedroom',
    'Kitchen',
    'Bathroom',
    'Garden & Balcony',
    'Dream Location',
    'Special Features'
  )),
  notes text not null default '' check (char_length(notes) <= 1000),
  status text not null default 'dreaming' check (status in ('dreaming', 'planned', 'completed')),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_future_home_wishlist_space
  on public.future_home_wishlist(couple_space_id, created_at desc);

drop trigger if exists trg_future_home_wishlist_updated_at on public.future_home_wishlist;
create trigger trg_future_home_wishlist_updated_at
  before update on public.future_home_wishlist
  for each row execute function public.set_updated_at();

alter table public.future_home_wishlist enable row level security;

drop policy if exists "future_home_wishlist_select_member" on public.future_home_wishlist;
create policy "future_home_wishlist_select_member" on public.future_home_wishlist
  for select to authenticated
  using (public.is_couple_member(couple_space_id));

drop policy if exists "future_home_wishlist_insert_creator" on public.future_home_wishlist;
create policy "future_home_wishlist_insert_creator" on public.future_home_wishlist
  for insert to authenticated
  with check (
    public.is_couple_member(couple_space_id)
    and created_by = auth.uid()
  );

drop policy if exists "future_home_wishlist_update_member" on public.future_home_wishlist;
create policy "future_home_wishlist_update_member" on public.future_home_wishlist
  for update to authenticated
  using (public.is_couple_member(couple_space_id))
  with check (public.is_couple_member(couple_space_id));

drop policy if exists "future_home_wishlist_delete_creator" on public.future_home_wishlist;
create policy "future_home_wishlist_delete_creator" on public.future_home_wishlist
  for delete to authenticated
  using (
    public.is_couple_member(couple_space_id)
    and created_by = auth.uid()
  );

revoke all on public.future_home_wishlist from public, anon, authenticated;
grant select, insert, delete on public.future_home_wishlist to authenticated;
grant update (title, section, notes, status) on public.future_home_wishlist to authenticated;

-- -----------------------------------------------------------------------------
-- 5. TIME CAPSULE (STRICT DATE LOCK UNTIL UNLOCK + SHARED READING TOGETHER)
-- -----------------------------------------------------------------------------

create table if not exists public.time_capsules (
  id uuid primary key default gen_random_uuid(),
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 160),
  occasion text not null default 'Future Keepsake' check (char_length(trim(occasion)) between 1 and 100),
  envelope_theme text not null default '#4A080C' check (envelope_theme ~ '^#[0-9A-Fa-f]{6}$'),
  message text not null check (char_length(trim(message)) between 1 and 20000),
  unlock_at timestamptz not null,
  author_timezone text not null check (char_length(trim(author_timezone)) between 1 and 100),
  unlock_notified_at timestamptz,
  opened_by_partner1_at timestamptz,
  opened_by_partner2_at timestamptz,
  partner1_reflection text not null default '' check (char_length(partner1_reflection) <= 2000),
  partner2_reflection text not null default '' check (char_length(partner2_reflection) <= 2000),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_time_capsules_space_unlock
  on public.time_capsules(couple_space_id, unlock_at asc);

create or replace function public.enforce_time_capsule_insert()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if not public.is_valid_iana_timezone(new.author_timezone) then
    raise exception 'INVALID_TIMEZONE: %', coalesce(new.author_timezone, '<null>');
  end if;

  if new.unlock_at <= timezone('utc', now()) then
    raise exception 'UNLOCK_DATE_MUST_BE_FUTURE';
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_time_capsule_insert() from public, anon, authenticated;

drop trigger if exists trg_time_capsules_validate_insert on public.time_capsules;
create trigger trg_time_capsules_validate_insert
  before insert on public.time_capsules
  for each row execute function public.enforce_time_capsule_insert();

create or replace function public.enforce_time_capsule_reflection_update()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_user_id uuid := auth.uid();
  v_role text;
begin
  if current_user in ('postgres', 'supabase_admin') or v_user_id is null then
    return new;
  end if;

  if old.unlock_at > timezone('utc', now()) then
    raise exception 'TIME_CAPSULE_LOCKED';
  end if;

  if new.id is distinct from old.id
     or new.couple_space_id is distinct from old.couple_space_id
     or new.created_by is distinct from old.created_by
     or new.title is distinct from old.title
     or new.occasion is distinct from old.occasion
     or new.envelope_theme is distinct from old.envelope_theme
     or new.message is distinct from old.message
     or new.unlock_at is distinct from old.unlock_at
     or new.author_timezone is distinct from old.author_timezone
     or new.created_at is distinct from old.created_at then
    raise exception 'TIME_CAPSULE_IMMUTABLE_FIELDS';
  end if;

  select cm.role into v_role
  from public.couple_members cm
  where cm.couple_space_id = old.couple_space_id
    and cm.user_id = v_user_id;

  if v_role = 'partner_1' then
    if new.partner2_reflection is distinct from old.partner2_reflection then
      raise exception 'PARTNER1_CANNOT_MODIFY_PARTNER2_REFLECTION';
    end if;
  elsif v_role = 'partner_2' then
    if new.partner1_reflection is distinct from old.partner1_reflection then
      raise exception 'PARTNER2_CANNOT_MODIFY_PARTNER1_REFLECTION';
    end if;
  else
    raise exception 'FORBIDDEN';
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_time_capsule_reflection_update() from public, anon, authenticated;

drop trigger if exists trg_time_capsules_reflection_update on public.time_capsules;
create trigger trg_time_capsules_reflection_update
  before update on public.time_capsules
  for each row execute function public.enforce_time_capsule_reflection_update();

drop trigger if exists trg_time_capsules_updated_at on public.time_capsules;
create trigger trg_time_capsules_updated_at
  before update on public.time_capsules
  for each row execute function public.set_updated_at();

alter table public.time_capsules enable row level security;

drop policy if exists "time_capsules_select_member" on public.time_capsules;
create policy "time_capsules_select_member" on public.time_capsules
  for select to authenticated
  using (public.is_couple_member(couple_space_id));

drop policy if exists "time_capsules_insert_creator" on public.time_capsules;
create policy "time_capsules_insert_creator" on public.time_capsules
  for insert to authenticated
  with check (
    public.is_couple_member(couple_space_id)
    and created_by = auth.uid()
  );

drop policy if exists "time_capsules_update_member" on public.time_capsules;
create policy "time_capsules_update_member" on public.time_capsules
  for update to authenticated
  using (public.is_couple_member(couple_space_id))
  with check (public.is_couple_member(couple_space_id));

drop policy if exists "time_capsules_delete_creator" on public.time_capsules;
create policy "time_capsules_delete_creator" on public.time_capsules
  for delete to authenticated
  using (
    public.is_couple_member(couple_space_id)
    and created_by = auth.uid()
  );

-- CRITICAL SECURITY CONTROL:
-- Protect `message` from direct SELECT (even by the creator) until `unlock_at` arrives via `open_time_capsule()`.
revoke all on public.time_capsules from public, anon, authenticated;
grant select (
  id,
  couple_space_id,
  created_by,
  title,
  occasion,
  envelope_theme,
  unlock_at,
  author_timezone,
  unlock_notified_at,
  opened_by_partner1_at,
  opened_by_partner2_at,
  partner1_reflection,
  partner2_reflection,
  created_at,
  updated_at
) on public.time_capsules to authenticated;
grant insert (
  couple_space_id,
  created_by,
  title,
  occasion,
  envelope_theme,
  message,
  unlock_at,
  author_timezone
) on public.time_capsules to authenticated;
grant update (
  partner1_reflection,
  partner2_reflection
) on public.time_capsules to authenticated;
grant delete on public.time_capsules to authenticated;

-- Strict date-locked reader RPC (inaccessible until unlock_at <= now())
create or replace function public.open_time_capsule(p_capsule_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_user_id uuid := auth.uid();
  v_capsule public.time_capsules%rowtype;
  v_role text;
  v_now timestamptz := timezone('utc', now());
  v_member record;
  v_newly_notified boolean := false;
begin
  if v_user_id is null then
    raise exception 'UNAUTHORIZED';
  end if;

  select * into v_capsule
  from public.time_capsules
  where id = p_capsule_id
  for update;

  if not found then
    raise exception 'TIME_CAPSULE_NOT_FOUND';
  end if;

  select cm.role into v_role
  from public.couple_members cm
  where cm.couple_space_id = v_capsule.couple_space_id
    and cm.user_id = v_user_id;

  if v_role is null then
    raise exception 'FORBIDDEN';
  end if;

  if v_capsule.unlock_at > v_now then
    raise exception 'TIME_CAPSULE_LOCKED';
  end if;

  -- Send unlock notification to both partners once if not yet sent
  if v_capsule.unlock_notified_at is null then
    v_newly_notified := true;
    for v_member in
      select cm.user_id
      from public.couple_members cm
      where cm.couple_space_id = v_capsule.couple_space_id
    loop
      insert into public.user_notifications (
        user_id,
        couple_space_id,
        type,
        title,
        body,
        link
      )
      values (
        v_member.user_id,
        v_capsule.couple_space_id,
        'time_capsule_unlocked',
        'Time Capsule Unlocked ✨',
        '“' || v_capsule.title || '” (' || v_capsule.occasion || ') is ready to read together.',
        '/time-capsule'
      );
    end loop;
  end if;

  update public.time_capsules
  set unlock_notified_at = coalesce(unlock_notified_at, v_now),
      opened_by_partner1_at = case
        when v_role = 'partner_1' then coalesce(opened_by_partner1_at, v_now)
        else opened_by_partner1_at
      end,
      opened_by_partner2_at = case
        when v_role = 'partner_2' then coalesce(opened_by_partner2_at, v_now)
        else opened_by_partner2_at
      end
  where id = p_capsule_id
  returning * into v_capsule;

  return jsonb_build_object(
    'capsule', to_jsonb(v_capsule),
    'newly_notified', v_newly_notified
  );
end;
$$;

revoke all on function public.open_time_capsule(uuid) from public, anon;
grant execute on function public.open_time_capsule(uuid) to authenticated;

-- Idempotent unlock checker so both partners are notified as soon as unlock_at arrives
create or replace function public.tick_time_capsule_unlocks()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_user_id uuid := auth.uid();
  v_space_id uuid;
  v_now timestamptz := timezone('utc', now());
  v_cap record;
  v_claimed uuid;
  v_member record;
  v_unlocked jsonb := '[]'::jsonb;
begin
  if v_user_id is null then
    raise exception 'UNAUTHORIZED';
  end if;

  select cm.couple_space_id into v_space_id
  from public.couple_members cm
  where cm.user_id = v_user_id;

  if v_space_id is null then
    return jsonb_build_object('unlockedCount', 0, 'capsules', '[]'::jsonb);
  end if;

  for v_cap in
    select id, title, occasion, unlock_at
    from public.time_capsules tc
    where tc.couple_space_id = v_space_id
      and tc.unlock_notified_at is null
      and tc.unlock_at <= v_now
  loop
    update public.time_capsules
    set unlock_notified_at = v_now
    where id = v_cap.id
      and unlock_notified_at is null
    returning id into v_claimed;

    if v_claimed is not null then
      for v_member in
        select cm.user_id
        from public.couple_members cm
        where cm.couple_space_id = v_space_id
      loop
        insert into public.user_notifications (
          user_id,
          couple_space_id,
          type,
          title,
          body,
          link
        )
        values (
          v_member.user_id,
          v_space_id,
          'time_capsule_unlocked',
          'Time Capsule Unlocked ✨',
          '“' || v_cap.title || '” (' || v_cap.occasion || ') is ready to read together.',
          '/time-capsule'
        );
      end loop;

      v_unlocked := v_unlocked || jsonb_build_array(
        jsonb_build_object(
          'id', v_cap.id,
          'title', v_cap.title,
          'occasion', v_cap.occasion,
          'unlock_at', v_cap.unlock_at
        )
      );
    end if;
  end loop;

  return jsonb_build_object(
    'unlockedCount', jsonb_array_length(v_unlocked),
    'capsules', v_unlocked
  );
end;
$$;

revoke all on function public.tick_time_capsule_unlocks() from public, anon;
grant execute on function public.tick_time_capsule_unlocks() to authenticated;

-- -----------------------------------------------------------------------------
-- 6. SUPABASE REALTIME PUBLICATION FOR ALL NEW TABLES
-- -----------------------------------------------------------------------------

do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'virtual_touches',
    'daily_life_entries',
    'shared_calendar_events',
    'future_home_ideas',
    'future_home_idea_comments',
    'future_home_idea_reactions',
    'future_home_favorites',
    'future_home_wishlist',
    'time_capsules'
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
