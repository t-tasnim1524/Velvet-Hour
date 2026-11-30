-- =============================================================================
-- Velvet Hour — Private Storage Buckets, RLS Policies & Realtime Publication
-- =============================================================================

-- Create private storage buckets with strict MIME and file-size limits
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('profile-images', 'profile-images', false, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('memory-photos', 'memory-photos', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/heic']),
  ('letter-images', 'letter-images', false, 10485760, array['image/jpeg', 'image/png', 'image/webp']),
  ('letter-audio', 'letter-audio', false, 15728640, array['audio/webm', 'audio/ogg', 'audio/mpeg', 'audio/mp4', 'audio/wav'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Helper: validate that storage object path starts with `<couple_space_id>/...` or `user_<auth.uid()>/...`
create or replace function public.can_access_storage_path(bucket text, object_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  first_segment text;
  space_uuid uuid;
begin
  if auth.uid() is null then
    return false;
  end if;

  first_segment := split_part(object_name, '/', 1);

  -- Profile images before Couple Space creation can be stored under user_<uid>/...
  if bucket = 'profile-images' and first_segment = ('user_' || auth.uid()::text) then
    return true;
  end if;

  begin
    space_uuid := first_segment::uuid;
  exception when others then
    return false;
  end;

  return public.is_couple_member(space_uuid);
end;
$$;

-- Storage RLS policies
drop policy if exists "velvet_storage_select" on storage.objects;
create policy "velvet_storage_select" on storage.objects
  for select to authenticated
  using (
    bucket_id in ('profile-images', 'memory-photos', 'letter-images', 'letter-audio')
    and public.can_access_storage_path(bucket_id, name)
  );

drop policy if exists "velvet_storage_insert" on storage.objects;
create policy "velvet_storage_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id in ('profile-images', 'memory-photos', 'letter-images', 'letter-audio')
    and public.can_access_storage_path(bucket_id, name)
  );

drop policy if exists "velvet_storage_update" on storage.objects;
create policy "velvet_storage_update" on storage.objects
  for update to authenticated
  using (
    bucket_id in ('profile-images', 'memory-photos', 'letter-images', 'letter-audio')
    and public.can_access_storage_path(bucket_id, name)
  );

drop policy if exists "velvet_storage_delete" on storage.objects;
create policy "velvet_storage_delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id in ('profile-images', 'memory-photos', 'letter-images', 'letter-audio')
    and public.can_access_storage_path(bucket_id, name)
  );

-- Enable Supabase Realtime on collaborative & shared tables
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'couple_spaces',
    'couple_members',
    'memories',
    'memory_photos',
    'letters',
    'journey_locations',
    'journey_milestones',
    'date_rooms',
    'date_messages',
    'date_reactions',
    'date_ideas',
    'date_plans',
    'date_checklist_items',
    'quiz_sessions',
    'quiz_answers',
    'user_notifications'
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
