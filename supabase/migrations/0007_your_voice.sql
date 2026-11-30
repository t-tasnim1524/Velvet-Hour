-- =============================================================================
-- Migration 0007: Velvet Hour "Your Voice" — Private Couple Voice Recordings
-- Private Storage Bucket, Metadata Table, Strict RLS, Least-Privilege Grants,
-- Idempotent Publish + Single Partner Notification RPC, and Realtime Sync.
--
-- IMPORTANT: Does NOT alter migrations 0001–0006.
-- Do NOT execute automatically against Supabase without review.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Private Storage Bucket (`voice-recordings`)
-- -----------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'voice-recordings',
  'voice-recordings',
  false,
  52428800,
  array[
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
    'audio/amr'
  ]
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- -----------------------------------------------------------------------------
-- 2. Metadata Table (`public.voice_recordings`)
-- -----------------------------------------------------------------------------

create table if not exists public.voice_recordings (
  id uuid primary key default gen_random_uuid(),
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  uploaded_by uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 140),
  message text not null default '' check (char_length(message) <= 1000),
  storage_path text not null unique,
  mime_type text not null,
  file_size_bytes bigint not null check (file_size_bytes > 0 and file_size_bytes <= 52428800),
  duration_seconds integer not null default 0 check (duration_seconds >= 0 and duration_seconds <= 1800),
  waveform_peaks jsonb not null default '[]'::jsonb check (jsonb_typeof(waveform_peaks) = 'array'),
  client_upload_id text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_voice_recordings_space_created
  on public.voice_recordings(couple_space_id, created_at desc);

create unique index if not exists idx_voice_recordings_idempotency
  on public.voice_recordings(couple_space_id, uploaded_by, client_upload_id)
  where client_upload_id is not null;

drop trigger if exists trg_voice_recordings_updated_at on public.voice_recordings;
create trigger trg_voice_recordings_updated_at
  before update on public.voice_recordings
  for each row execute function public.set_updated_at();

-- Storage object policies strictly scoped to Couple Space members for `voice-recordings`
-- Defined after public.voice_recordings exists so storage delete policy resolves cleanly.
drop policy if exists "velvet_voice_storage_select" on storage.objects;
create policy "velvet_voice_storage_select" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'voice-recordings'
    and public.can_access_storage_path(bucket_id, name)
  );

drop policy if exists "velvet_voice_storage_insert" on storage.objects;
create policy "velvet_voice_storage_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'voice-recordings'
    and public.can_access_storage_path(bucket_id, name)
  );

drop policy if exists "velvet_voice_storage_delete" on storage.objects;
create policy "velvet_voice_storage_delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'voice-recordings'
    and public.can_access_storage_path(bucket_id, name)
    and not exists (
      select 1
      from public.voice_recordings vr
      where vr.storage_path = name
        and vr.uploaded_by <> auth.uid()
    )
  );

-- -----------------------------------------------------------------------------
-- 3. Row Level Security & Least-Privilege Grants
-- -----------------------------------------------------------------------------

alter table public.voice_recordings enable row level security;

drop policy if exists "voice_recordings_select_member" on public.voice_recordings;
create policy "voice_recordings_select_member" on public.voice_recordings
  for select using (public.is_couple_member(couple_space_id));

drop policy if exists "voice_recordings_insert_uploader" on public.voice_recordings;
create policy "voice_recordings_insert_uploader" on public.voice_recordings
  for insert with check (
    public.is_couple_member(couple_space_id)
    and uploaded_by = auth.uid()
  );

drop policy if exists "voice_recordings_delete_uploader" on public.voice_recordings;
create policy "voice_recordings_delete_uploader" on public.voice_recordings
  for delete using (
    public.is_couple_member(couple_space_id)
    and uploaded_by = auth.uid()
  );

revoke all on public.voice_recordings from public, anon, authenticated;
grant select, insert, delete on public.voice_recordings to authenticated;

-- -----------------------------------------------------------------------------
-- 4. Atomic Idempotent Publish + Single Partner Notification RPC
-- -----------------------------------------------------------------------------

create or replace function public.publish_voice_recording(
  p_title text,
  p_message text,
  p_storage_path text,
  p_mime_type text,
  p_file_size_bytes bigint,
  p_duration_seconds integer default 0,
  p_waveform_peaks jsonb default '[]'::jsonb,
  p_client_upload_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_membership record;
  v_space record;
  v_existing public.voice_recordings%rowtype;
  v_recording public.voice_recordings%rowtype;
  v_partner_id uuid;
  v_uploader_name text;
  v_notif_link text;
  v_clean_upload_id text := nullif(trim(coalesce(p_client_upload_id, '')), '');
  v_clean_title text := trim(coalesce(p_title, ''));
  v_clean_message text := trim(coalesce(p_message, ''));
begin
  if v_user_id is null then
    raise exception 'UNAUTHORIZED';
  end if;

  if char_length(v_clean_title) < 1 or char_length(v_clean_title) > 140 then
    raise exception 'INVALID_TITLE';
  end if;

  if char_length(v_clean_message) > 1000 then
    raise exception 'INVALID_MESSAGE';
  end if;

  if p_file_size_bytes is null or p_file_size_bytes <= 0 or p_file_size_bytes > 52428800 then
    raise exception 'INVALID_FILE_SIZE';
  end if;

  if p_duration_seconds is null or p_duration_seconds < 0 or p_duration_seconds > 1800 then
    raise exception 'INVALID_DURATION';
  end if;

  select * into v_membership
  from public.couple_members
  where user_id = v_user_id
  limit 1;

  if not found then
    raise exception 'NO_COUPLE_SPACE';
  end if;

  -- Enforce that the uploaded object path is strictly inside the caller's Couple Space folder
  if split_part(coalesce(p_storage_path, ''), '/', 1) <> v_membership.couple_space_id::text then
    raise exception 'FORBIDDEN_STORAGE_PATH';
  end if;

  -- Idempotency check prevents duplicate rows & duplicate partner notifications on retry
  if v_clean_upload_id is not null then
    select * into v_existing
    from public.voice_recordings
    where couple_space_id = v_membership.couple_space_id
      and uploaded_by = v_user_id
      and client_upload_id = v_clean_upload_id
    limit 1;

    if found then
      return jsonb_build_object(
        'recording', to_jsonb(v_existing),
        'duplicate', true,
        'notified', false
      );
    end if;
  end if;

  insert into public.voice_recordings (
    couple_space_id,
    uploaded_by,
    title,
    message,
    storage_path,
    mime_type,
    file_size_bytes,
    duration_seconds,
    waveform_peaks,
    client_upload_id
  )
  values (
    v_membership.couple_space_id,
    v_user_id,
    v_clean_title,
    v_clean_message,
    p_storage_path,
    coalesce(nullif(trim(p_mime_type), ''), 'audio/mp4'),
    p_file_size_bytes,
    greatest(0, p_duration_seconds),
    case
      when p_waveform_peaks is not null and jsonb_typeof(p_waveform_peaks) = 'array'
        then p_waveform_peaks
      else '[]'::jsonb
    end,
    v_clean_upload_id
  )
  returning * into v_recording;

  -- Look up partner inside the same Couple Space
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

    if v_uploader_name is null then
      select nullif(trim(coalesce(full_name, '')), '')
      into v_uploader_name
      from public.profiles
      where id = v_user_id;
    end if;

    v_uploader_name := coalesce(v_uploader_name, 'Your partner');
    v_notif_link := '/your-voice?recording=' || v_recording.id::text;

    -- Guard against duplicate notification inserts for the same recording
    if not exists (
      select 1
      from public.user_notifications n
      where n.user_id = v_partner_id
        and n.couple_space_id = v_membership.couple_space_id
        and n.type = 'voice_recording'
        and n.link = v_notif_link
    ) then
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
        'voice_recording',
        'A new song for you ❤️',
        v_uploader_name || ' has uploaded a new voice recording just for you.',
        v_notif_link
      );
    end if;
  end if;

  return jsonb_build_object(
    'recording', to_jsonb(v_recording),
    'duplicate', false,
    'notified', v_partner_id is not null
  );
end;
$$;

revoke all on function public.publish_voice_recording(
  text, text, text, text, bigint, integer, jsonb, text
) from public, anon;

grant execute on function public.publish_voice_recording(
  text, text, text, text, bigint, integer, jsonb, text
) to authenticated;

-- -----------------------------------------------------------------------------
-- 5. Enable Supabase Realtime on `public.voice_recordings`
-- -----------------------------------------------------------------------------

do $$
begin
  execute 'alter publication supabase_realtime add table public.voice_recordings;';
exception when duplicate_object then
  null;
end;
$$;
