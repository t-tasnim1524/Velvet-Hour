-- =============================================================================
-- Velvet Hour: Interactive Dream Home Designer Tables & Couple-Scoped RLS
-- Safe to run after 0001..0009 migrations. Do NOT execute automatically.
-- =============================================================================

create table if not exists public.future_home_projects (
  id uuid primary key default gen_random_uuid(),
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 160),
  template_key text not null default 'paris-apartment' check (char_length(trim(template_key)) between 1 and 60),
  style_key text not null default 'Classic European' check (style_key in (
    'Modern Minimalist',
    'Scandinavian',
    'Luxury Contemporary',
    'Cozy Cottage',
    'Japandi',
    'Classic European'
  )),
  is_active boolean not null default false,
  is_favorite boolean not null default false,
  rooms jsonb not null default '[]'::jsonb check (jsonb_typeof(rooms) = 'array'),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_future_home_projects_space
  on public.future_home_projects(couple_space_id, updated_at desc);

drop trigger if exists trg_future_home_projects_updated_at on public.future_home_projects;
create trigger trg_future_home_projects_updated_at
  before update on public.future_home_projects
  for each row execute function public.set_updated_at();

alter table public.future_home_projects enable row level security;

drop policy if exists "future_home_projects_select_member" on public.future_home_projects;
create policy "future_home_projects_select_member" on public.future_home_projects
  for select to authenticated
  using (public.is_couple_member(couple_space_id));

drop policy if exists "future_home_projects_insert_member" on public.future_home_projects;
create policy "future_home_projects_insert_member" on public.future_home_projects
  for insert to authenticated
  with check (
    public.is_couple_member(couple_space_id)
    and created_by = auth.uid()
  );

drop policy if exists "future_home_projects_update_member" on public.future_home_projects;
create policy "future_home_projects_update_member" on public.future_home_projects
  for update to authenticated
  using (public.is_couple_member(couple_space_id))
  with check (public.is_couple_member(couple_space_id));

drop policy if exists "future_home_projects_delete_member" on public.future_home_projects;
create policy "future_home_projects_delete_member" on public.future_home_projects
  for delete to authenticated
  using (public.is_couple_member(couple_space_id));

revoke all on public.future_home_projects from public, anon, authenticated;
grant select, insert, delete on public.future_home_projects to authenticated;
grant update (
  title,
  template_key,
  style_key,
  is_active,
  is_favorite,
  rooms
) on public.future_home_projects to authenticated;

-- -----------------------------------------------------------------------------
-- Enforce child tables belong to the same couple_space_id as parent project
-- -----------------------------------------------------------------------------

create or replace function public.enforce_future_home_project_child_space()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_parent_space uuid;
begin
  select p.couple_space_id into v_parent_space
  from public.future_home_projects p
  where p.id = new.project_id;

  if v_parent_space is null then
    raise exception 'PROJECT_NOT_FOUND';
  end if;

  if new.couple_space_id <> v_parent_space then
    raise exception 'CROSS_SPACE_ACCESS_DENIED';
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_future_home_project_child_space() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Room Comments & Suggestions
-- -----------------------------------------------------------------------------

create table if not exists public.future_home_design_comments (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.future_home_projects(id) on delete cascade,
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  room_id text,
  user_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 1500),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_future_home_design_comments_project
  on public.future_home_design_comments(project_id, created_at asc);

drop trigger if exists trg_future_home_design_comments_space on public.future_home_design_comments;
create trigger trg_future_home_design_comments_space
  before insert or update on public.future_home_design_comments
  for each row execute function public.enforce_future_home_project_child_space();

drop trigger if exists trg_future_home_design_comments_updated_at on public.future_home_design_comments;
create trigger trg_future_home_design_comments_updated_at
  before update on public.future_home_design_comments
  for each row execute function public.set_updated_at();

alter table public.future_home_design_comments enable row level security;

drop policy if exists "future_home_design_comments_select_member" on public.future_home_design_comments;
create policy "future_home_design_comments_select_member" on public.future_home_design_comments
  for select to authenticated
  using (public.is_couple_member(couple_space_id));

drop policy if exists "future_home_design_comments_insert_self" on public.future_home_design_comments;
create policy "future_home_design_comments_insert_self" on public.future_home_design_comments
  for insert to authenticated
  with check (
    public.is_couple_member(couple_space_id)
    and user_id = auth.uid()
  );

drop policy if exists "future_home_design_comments_delete_self" on public.future_home_design_comments;
create policy "future_home_design_comments_delete_self" on public.future_home_design_comments
  for delete to authenticated
  using (
    public.is_couple_member(couple_space_id)
    and user_id = auth.uid()
  );

revoke all on public.future_home_design_comments from public, anon, authenticated;
grant select, insert, delete on public.future_home_design_comments to authenticated;

-- -----------------------------------------------------------------------------
-- Collaborative Votes (Rooms, Styles, Furniture Items, Materials)
-- -----------------------------------------------------------------------------

create table if not exists public.future_home_design_votes (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.future_home_projects(id) on delete cascade,
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  target_type text not null check (target_type in ('style', 'room', 'item', 'material')),
  target_id text not null check (char_length(trim(target_id)) between 1 and 120),
  user_id uuid not null references public.profiles(id) on delete cascade,
  vote smallint not null check (vote in (-1, 1)),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (project_id, target_type, target_id, user_id)
);

create index if not exists idx_future_home_design_votes_project
  on public.future_home_design_votes(project_id, target_type, target_id);

drop trigger if exists trg_future_home_design_votes_space on public.future_home_design_votes;
create trigger trg_future_home_design_votes_space
  before insert or update on public.future_home_design_votes
  for each row execute function public.enforce_future_home_project_child_space();

drop trigger if exists trg_future_home_design_votes_updated_at on public.future_home_design_votes;
create trigger trg_future_home_design_votes_updated_at
  before update on public.future_home_design_votes
  for each row execute function public.set_updated_at();

alter table public.future_home_design_votes enable row level security;

drop policy if exists "future_home_design_votes_select_member" on public.future_home_design_votes;
create policy "future_home_design_votes_select_member" on public.future_home_design_votes
  for select to authenticated
  using (public.is_couple_member(couple_space_id));

drop policy if exists "future_home_design_votes_insert_self" on public.future_home_design_votes;
create policy "future_home_design_votes_insert_self" on public.future_home_design_votes
  for insert to authenticated
  with check (
    public.is_couple_member(couple_space_id)
    and user_id = auth.uid()
  );

drop policy if exists "future_home_design_votes_update_self" on public.future_home_design_votes;
create policy "future_home_design_votes_update_self" on public.future_home_design_votes
  for update to authenticated
  using (
    public.is_couple_member(couple_space_id)
    and user_id = auth.uid()
  )
  with check (
    public.is_couple_member(couple_space_id)
    and user_id = auth.uid()
  );

drop policy if exists "future_home_design_votes_delete_self" on public.future_home_design_votes;
create policy "future_home_design_votes_delete_self" on public.future_home_design_votes
  for delete to authenticated
  using (
    public.is_couple_member(couple_space_id)
    and user_id = auth.uid()
  );

revoke all on public.future_home_design_votes from public, anon, authenticated;
grant select, insert, update, delete on public.future_home_design_votes to authenticated;

-- -----------------------------------------------------------------------------
-- Supabase Realtime Publication
-- -----------------------------------------------------------------------------

do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'future_home_projects',
    'future_home_design_comments',
    'future_home_design_votes'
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
