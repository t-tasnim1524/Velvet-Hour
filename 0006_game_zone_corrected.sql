-- =============================================================================
-- Migration 0006: Velvet Hour Game Zone — Phase 2 Real-Time Multiplayer Backend
-- Tables, Constraints, Indexes, RLS Policies, Least-Privilege Grants,
-- Server-Validated RPCs, and Realtime Publication.
--
-- IMPORTANT: Does NOT alter migrations 0001–0005.
-- Idempotent where safe to re-run in Supabase SQL Editor.
-- =============================================================================

create extension if not exists pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. Tables & Relational Constraints
-- -----------------------------------------------------------------------------

-- 1. game_rooms
create table if not exists public.game_rooms (
  id uuid primary key default gen_random_uuid(),
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  game_id text not null check (
    game_id in (
      'tic-tac-toe',
      'memory-match',
      'connect-four',
      'couple-quiz',
      'this-or-that',
      'draw-and-guess'
    )
  ),
  room_code text not null unique check (room_code ~ '^VH-[A-Z0-9]{4,8}$'),
  status text not null default 'waiting' check (
    status in ('waiting', 'ready', 'playing', 'completed')
  ),
  created_by uuid not null references public.profiles(id) on delete cascade,
  player1_id uuid not null references public.profiles(id) on delete cascade,
  player2_id uuid references public.profiles(id) on delete set null,
  current_match_id uuid,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint chk_game_rooms_distinct_players check (
    player2_id is null or player2_id <> player1_id
  )
);

-- 2. game_room_players (enforces max 2 players, no duplicate users, X/O roles)
create table if not exists public.game_room_players (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.game_rooms(id) on delete cascade,
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  slot_index smallint not null check (slot_index in (1, 2)),
  player_symbol text not null check (player_symbol in ('X', 'O')),
  is_host boolean not null default false,
  is_ready boolean not null default false,
  joined_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (room_id, user_id),
  unique (room_id, slot_index),
  unique (room_id, player_symbol)
);

-- 3. game_invitations
create table if not exists public.game_invitations (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.game_rooms(id) on delete cascade,
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid references public.profiles(id) on delete cascade,
  game_id text not null check (
    game_id in (
      'tic-tac-toe',
      'memory-match',
      'connect-four',
      'couple-quiz',
      'this-or-that',
      'draw-and-guess'
    )
  ),
  room_code text not null,
  message text not null default '',
  status text not null default 'pending' check (
    status in ('pending', 'accepted', 'declined', 'expired', 'cancelled')
  ),
  expires_at timestamptz not null default (timezone('utc', now()) + interval '24 hours'),
  responded_by uuid references public.profiles(id) on delete set null,
  responded_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- 4. game_matches (persistent server-validated match state & history)
create table if not exists public.game_matches (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.game_rooms(id) on delete cascade,
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  game_id text not null check (
    game_id in (
      'tic-tac-toe',
      'memory-match',
      'connect-four',
      'couple-quiz',
      'this-or-that',
      'draw-and-guess'
    )
  ),
  round_number integer not null default 1 check (round_number >= 1),
  player_x_id uuid not null references public.profiles(id) on delete cascade,
  player_o_id uuid not null references public.profiles(id) on delete cascade,
  starting_symbol text not null default 'X' check (starting_symbol in ('X', 'O')),
  current_turn text check (current_turn in ('X', 'O')),
  board jsonb not null default '[null,null,null,null,null,null,null,null,null]'::jsonb check (
    jsonb_typeof(board) = 'array' and jsonb_array_length(board) = 9
  ),
  winning_line jsonb,
  status text not null default 'playing' check (status in ('playing', 'completed')),
  result text check (result in ('x_won', 'o_won', 'draw')),
  winner_id uuid references public.profiles(id) on delete set null,
  move_count integer not null default 0 check (move_count >= 0 and move_count <= 9),
  started_at timestamptz not null default timezone('utc', now()),
  completed_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (room_id, round_number),
  constraint chk_game_matches_distinct_players check (player_x_id <> player_o_id)
);

-- Add FK from game_rooms.current_match_id -> game_matches.id idempotently
do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'fk_game_rooms_current_match'
  ) then
    alter table public.game_rooms
      add constraint fk_game_rooms_current_match
      foreign key (current_match_id) references public.game_matches(id)
      on delete set null;
  end if;
end;
$$;

-- 5. game_moves (immutable move audit log; enforces unique cell & move order)
create table if not exists public.game_moves (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.game_matches(id) on delete cascade,
  room_id uuid not null references public.game_rooms(id) on delete cascade,
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  player_id uuid not null references public.profiles(id) on delete cascade,
  player_symbol text not null check (player_symbol in ('X', 'O')),
  cell_index integer not null check (cell_index >= 0 and cell_index <= 8),
  move_number integer not null check (move_number >= 1 and move_number <= 9),
  created_at timestamptz not null default timezone('utc', now()),
  unique (match_id, cell_index),
  unique (match_id, move_number)
);

-- Indexes
create index if not exists idx_game_rooms_space_status
  on public.game_rooms(couple_space_id, status, created_at desc);

create index if not exists idx_game_rooms_code
  on public.game_rooms(room_code);

create index if not exists idx_game_room_players_room
  on public.game_room_players(room_id, slot_index asc);

create index if not exists idx_game_room_players_space
  on public.game_room_players(couple_space_id, user_id);

create index if not exists idx_game_invitations_space_status
  on public.game_invitations(couple_space_id, status, created_at desc);

create index if not exists idx_game_invitations_room
  on public.game_invitations(room_id, status);

create index if not exists idx_game_matches_room_round
  on public.game_matches(room_id, round_number desc);

create index if not exists idx_game_matches_space_completed
  on public.game_matches(couple_space_id, status, completed_at desc);

create unique index if not exists idx_game_matches_one_playing_per_room
  on public.game_matches(room_id)
  where status = 'playing';

create index if not exists idx_game_moves_match
  on public.game_moves(match_id, move_number asc);

-- Updated_at triggers
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'game_rooms',
    'game_room_players',
    'game_invitations',
    'game_matches'
  ]
  loop
    execute format('drop trigger if exists trg_%I_updated_at on public.%I;', tbl, tbl);
    execute format(
      'create trigger trg_%I_updated_at before update on public.%I for each row execute function public.set_updated_at();',
      tbl,
      tbl
    );
  end loop;
end;
$$;

-- Full replica identity ensures Realtime DELETE/UPDATE filters on room_id / couple_space_id work reliably
alter table public.game_rooms replica identity full;
alter table public.game_room_players replica identity full;
alter table public.game_invitations replica identity full;
alter table public.game_matches replica identity full;
alter table public.game_moves replica identity full;

-- -----------------------------------------------------------------------------
-- 2. Row Level Security & Least-Privilege Table Grants
-- -----------------------------------------------------------------------------

alter table public.game_rooms enable row level security;
alter table public.game_room_players enable row level security;
alter table public.game_invitations enable row level security;
alter table public.game_matches enable row level security;
alter table public.game_moves enable row level security;

drop policy if exists "game_rooms_select_member" on public.game_rooms;
create policy "game_rooms_select_member" on public.game_rooms
  for select using (public.is_couple_member(couple_space_id));

drop policy if exists "game_room_players_select_member" on public.game_room_players;
create policy "game_room_players_select_member" on public.game_room_players
  for select using (public.is_couple_member(couple_space_id));

drop policy if exists "game_invitations_select_member" on public.game_invitations;
create policy "game_invitations_select_member" on public.game_invitations
  for select using (public.is_couple_member(couple_space_id));

drop policy if exists "game_matches_select_member" on public.game_matches;
create policy "game_matches_select_member" on public.game_matches
  for select using (public.is_couple_member(couple_space_id));

drop policy if exists "game_moves_select_member" on public.game_moves;
create policy "game_moves_select_member" on public.game_moves
  for select using (public.is_couple_member(couple_space_id));

-- Strictly read-only SELECT for authenticated members; all state mutations run through validated RPCs
revoke all on
  public.game_rooms,
  public.game_room_players,
  public.game_invitations,
  public.game_matches,
  public.game_moves
from public, anon, authenticated;

grant select on
  public.game_rooms,
  public.game_room_players,
  public.game_invitations,
  public.game_matches,
  public.game_moves
to authenticated;

-- -----------------------------------------------------------------------------
-- 3. Server-Side Room, Invitation & Tic Tac Toe RPC Functions
-- -----------------------------------------------------------------------------

-- Internal helper: cryptographically random VH-XXXXXX code
create or replace function public.generate_game_room_code()
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_bytes bytea;
  v_code text;
  i integer;
begin
  loop
    v_bytes := gen_random_bytes(6);
    v_code := 'VH-';
    for i in 0..5 loop
      v_code := v_code || substr(v_alphabet, (get_byte(v_bytes, i) % length(v_alphabet)) + 1, 1);
    end loop;

    exit when not exists (
      select 1 from public.game_rooms where room_code = v_code
    );
  end loop;

  return v_code;
end;
$$;

-- Create a private room inside caller's Couple Space and optionally invite partner
create or replace function public.create_game_room(
  p_game_id text default 'tic-tac-toe',
  p_send_invitation boolean default true,
  p_message text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_user_id uuid := auth.uid();
  v_space_id uuid;
  v_partner_id uuid;
  v_sender_name text;
  v_room_code text;
  v_room public.game_rooms%rowtype;
  v_player public.game_room_players%rowtype;
  v_invitation public.game_invitations%rowtype;
  v_invitation_json jsonb := null;
  v_msg text;
begin
  if v_user_id is null then
    raise exception 'UNAUTHORIZED';
  end if;

  if p_game_id is null or p_game_id not in (
    'tic-tac-toe',
    'memory-match',
    'connect-four',
    'couple-quiz',
    'this-or-that',
    'draw-and-guess'
  ) then
    raise exception 'INVALID_GAME_ID';
  end if;

  select couple_space_id into v_space_id
  from public.couple_members
  where user_id = v_user_id;

  if v_space_id is null then
    raise exception 'NOT_IN_COUPLE_SPACE';
  end if;

  perform 1 from public.couple_spaces where id = v_space_id for update;

  v_room_code := public.generate_game_room_code();

  insert into public.game_rooms (
    couple_space_id,
    game_id,
    room_code,
    status,
    created_by,
    player1_id
  )
  values (
    v_space_id,
    p_game_id,
    v_room_code,
    'waiting',
    v_user_id,
    v_user_id
  )
  returning * into v_room;

  insert into public.game_room_players (
    room_id,
    couple_space_id,
    user_id,
    slot_index,
    player_symbol,
    is_host,
    is_ready
  )
  values (
    v_room.id,
    v_space_id,
    v_user_id,
    1,
    'X',
    true,
    false
  )
  returning * into v_player;

  select user_id into v_partner_id
  from public.couple_members
  where couple_space_id = v_space_id
    and user_id <> v_user_id
  limit 1;

  if coalesce(p_send_invitation, true) and v_partner_id is not null then
    select case
      when cm.role = 'partner_1' then cs.partner1_name
      else cs.partner2_name
    end
    into v_sender_name
    from public.couple_members cm
    join public.couple_spaces cs on cs.id = cm.couple_space_id
    where cm.user_id = v_user_id;

    v_msg := nullif(trim(coalesce(p_message, '')), '');
    if v_msg is null then
      v_msg := coalesce(nullif(trim(v_sender_name), ''), 'Your partner') ||
        ' opened a private Game Zone room (' || v_room_code || ').';
    end if;

    insert into public.game_invitations (
      room_id,
      couple_space_id,
      sender_id,
      recipient_id,
      game_id,
      room_code,
      message,
      status
    )
    values (
      v_room.id,
      v_space_id,
      v_user_id,
      v_partner_id,
      p_game_id,
      v_room_code,
      left(v_msg, 280),
      'pending'
    )
    returning * into v_invitation;

    v_invitation_json := to_jsonb(v_invitation);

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
      'game_invite',
      'New Game Zone Invitation',
      left(v_msg, 200),
      '/game-zone'
    );
  end if;

  return jsonb_build_object(
    'room', to_jsonb(v_room),
    'player', to_jsonb(v_player),
    'invitation', v_invitation_json
  );
end;
$$;

-- Invite / re-invite partner to an active waiting room
create or replace function public.invite_partner_to_game_room(
  p_room_id uuid,
  p_message text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_room public.game_rooms%rowtype;
  v_partner_id uuid;
  v_sender_name text;
  v_invitation public.game_invitations%rowtype;
  v_msg text;
begin
  if v_user_id is null then
    raise exception 'UNAUTHORIZED';
  end if;

  select * into v_room
  from public.game_rooms
  where id = p_room_id
  for update;

  if not found or not public.is_couple_member(v_room.couple_space_id) then
    raise exception 'ROOM_NOT_FOUND';
  end if;

  if v_room.player1_id <> v_user_id then
    raise exception 'HOST_ONLY';
  end if;

  if v_room.status not in ('waiting', 'ready') then
    raise exception 'ROOM_ALREADY_STARTED';
  end if;

  select user_id into v_partner_id
  from public.couple_members
  where couple_space_id = v_room.couple_space_id
    and user_id <> v_user_id
  limit 1;

  if v_partner_id is null then
    raise exception 'PARTNER_NOT_CONNECTED';
  end if;

  update public.game_invitations
  set status = 'cancelled',
      updated_at = timezone('utc', now())
  where room_id = p_room_id
    and status = 'pending';

  select case
    when cm.role = 'partner_1' then cs.partner1_name
    else cs.partner2_name
  end
  into v_sender_name
  from public.couple_members cm
  join public.couple_spaces cs on cs.id = cm.couple_space_id
  where cm.user_id = v_user_id;

  v_msg := nullif(trim(coalesce(p_message, '')), '');
  if v_msg is null then
    v_msg := coalesce(nullif(trim(v_sender_name), ''), 'Your partner') ||
      ' invited you to room ' || v_room.room_code || '.';
  end if;

  insert into public.game_invitations (
    room_id,
    couple_space_id,
    sender_id,
    recipient_id,
    game_id,
    room_code,
    message,
    status
  )
  values (
    v_room.id,
    v_room.couple_space_id,
    v_user_id,
    v_partner_id,
    v_room.game_id,
    v_room.room_code,
    left(v_msg, 280),
    'pending'
  )
  returning * into v_invitation;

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
    v_room.couple_space_id,
    'game_invite',
    'Game Zone Invitation',
    left(v_msg, 200),
    '/game-zone'
  );

  return to_jsonb(v_invitation);
end;
$$;

-- Join a private room by invitation code (enforces same Couple Space, max 2 players, no duplicates)
create or replace function public.join_game_room_by_code(p_room_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_space_id uuid;
  v_code text := upper(trim(coalesce(p_room_code, '')));
  v_room public.game_rooms%rowtype;
  v_existing_player public.game_room_players%rowtype;
  v_player_count integer;
begin
  if v_user_id is null then
    raise exception 'UNAUTHORIZED';
  end if;

  if v_code !~ '^VH-[A-Z0-9]{4,8}$' then
    raise exception 'INVALID_ROOM_CODE';
  end if;

  select couple_space_id into v_space_id
  from public.couple_members
  where user_id = v_user_id;

  if v_space_id is null then
    raise exception 'NOT_IN_COUPLE_SPACE';
  end if;

  select * into v_room
  from public.game_rooms
  where room_code = v_code
  for update;

  -- Generic error prevents probing room codes belonging to other Couple Spaces
  if not found or v_room.couple_space_id <> v_space_id then
    raise exception 'ROOM_NOT_FOUND';
  end if;

  -- Idempotent reconnect if caller already holds a seat in this room
  select * into v_existing_player
  from public.game_room_players
  where room_id = v_room.id
    and user_id = v_user_id;

  if found then
    return jsonb_build_object(
      'room', to_jsonb(v_room),
      'rejoined', true
    );
  end if;

  if v_room.status = 'completed' then
    raise exception 'ROOM_COMPLETED';
  end if;

  select count(*) into v_player_count
  from public.game_room_players
  where room_id = v_room.id;

  if v_player_count >= 2 or v_room.player2_id is not null then
    raise exception 'ROOM_FULL';
  end if;

  if v_room.status not in ('waiting', 'ready') then
    raise exception 'ROOM_ALREADY_STARTED';
  end if;

  insert into public.game_room_players (
    room_id,
    couple_space_id,
    user_id,
    slot_index,
    player_symbol,
    is_host,
    is_ready
  )
  values (
    v_room.id,
    v_space_id,
    v_user_id,
    2,
    'O',
    false,
    false
  );

  update public.game_rooms
  set player2_id = v_user_id
  where id = v_room.id
  returning * into v_room;

  update public.game_invitations
  set status = 'accepted',
      responded_by = v_user_id,
      responded_at = timezone('utc', now())
  where room_id = v_room.id
    and status = 'pending';

  return jsonb_build_object(
    'room', to_jsonb(v_room),
    'rejoined', false
  );
end;
$$;

-- Accept or decline a pending Game Zone invitation
create or replace function public.respond_game_invitation(
  p_invitation_id uuid,
  p_action text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_inv_room_id uuid;
  v_inv public.game_invitations%rowtype;
  v_join_result jsonb;
begin
  if v_user_id is null then
    raise exception 'UNAUTHORIZED';
  end if;

  if p_action is null or p_action not in ('accept', 'decline') then
    raise exception 'INVALID_ACTION';
  end if;

  select room_id into v_inv_room_id
  from public.game_invitations
  where id = p_invitation_id;

  if v_inv_room_id is null then
    raise exception 'INVITATION_NOT_FOUND';
  end if;

  -- Lock parent room first for consistent lock ordering across all RPCs
  perform 1
  from public.game_rooms
  where id = v_inv_room_id
  for update;

  select * into v_inv
  from public.game_invitations
  where id = p_invitation_id
  for update;

  if not found or not public.is_couple_member(v_inv.couple_space_id) then
    raise exception 'INVITATION_NOT_FOUND';
  end if;

  if v_inv.sender_id = v_user_id then
    raise exception 'CANNOT_RESPOND_OWN_INVITATION';
  end if;

  if v_inv.recipient_id is not null and v_inv.recipient_id <> v_user_id then
    raise exception 'FORBIDDEN';
  end if;

  if v_inv.status <> 'pending' then
    raise exception 'INVITATION_NOT_PENDING';
  end if;

  if v_inv.expires_at <= timezone('utc', now()) then
    raise exception 'INVITATION_EXPIRED';
  end if;

  if p_action = 'decline' then
    update public.game_invitations
    set status = 'declined',
        responded_by = v_user_id,
        responded_at = timezone('utc', now())
    where id = v_inv.id;

    return jsonb_build_object(
      'status', 'declined',
      'room_id', v_inv.room_id
    );
  end if;

  v_join_result := public.join_game_room_by_code(v_inv.room_code);

  update public.game_invitations
  set status = 'accepted',
      responded_by = v_user_id,
      responded_at = timezone('utc', now())
  where id = v_inv.id;

  return jsonb_build_object(
    'status', 'accepted',
    'room', v_join_result -> 'room'
  );
end;
$$;

-- Update caller's ready flag in a lobby; flips room status waiting <-> ready
create or replace function public.set_game_player_ready(
  p_room_id uuid,
  p_ready boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_room public.game_rooms%rowtype;
  v_player_count integer;
  v_ready_count integer;
  v_next_status text;
begin
  if v_user_id is null then
    raise exception 'UNAUTHORIZED';
  end if;

  select * into v_room
  from public.game_rooms
  where id = p_room_id
  for update;

  if not found or not public.is_couple_member(v_room.couple_space_id) then
    raise exception 'ROOM_NOT_FOUND';
  end if;

  if v_room.status not in ('waiting', 'ready') then
    raise exception 'INVALID_ROOM_STATUS';
  end if;

  update public.game_room_players
  set is_ready = coalesce(p_ready, false)
  where room_id = p_room_id
    and user_id = v_user_id;

  if not found then
    raise exception 'NOT_ROOM_PLAYER';
  end if;

  select count(*), count(*) filter (where is_ready)
  into v_player_count, v_ready_count
  from public.game_room_players
  where room_id = p_room_id;

  if v_player_count = 2 and v_ready_count = 2 then
    v_next_status := 'ready';
  else
    v_next_status := 'waiting';
  end if;

  update public.game_rooms
  set status = v_next_status
  where id = p_room_id
  returning * into v_room;

  return jsonb_build_object(
    'room', to_jsonb(v_room),
    'ready', coalesce(p_ready, false)
  );
end;
$$;

-- Host can change the selected game while still in the lobby
create or replace function public.change_game_room_game(
  p_room_id uuid,
  p_game_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_room public.game_rooms%rowtype;
begin
  if v_user_id is null then
    raise exception 'UNAUTHORIZED';
  end if;

  if p_game_id is null or p_game_id not in (
    'tic-tac-toe',
    'memory-match',
    'connect-four',
    'couple-quiz',
    'this-or-that',
    'draw-and-guess'
  ) then
    raise exception 'INVALID_GAME_ID';
  end if;

  select * into v_room
  from public.game_rooms
  where id = p_room_id
  for update;

  if not found or not public.is_couple_member(v_room.couple_space_id) then
    raise exception 'ROOM_NOT_FOUND';
  end if;

  if v_room.player1_id <> v_user_id then
    raise exception 'HOST_ONLY';
  end if;

  if v_room.status not in ('waiting', 'ready') then
    raise exception 'ROOM_ALREADY_STARTED';
  end if;

  update public.game_room_players
  set is_ready = false
  where room_id = p_room_id;

  update public.game_rooms
  set game_id = p_game_id,
      status = 'waiting'
  where id = p_room_id
  returning * into v_room;

  update public.game_invitations
  set game_id = p_game_id
  where room_id = p_room_id
    and status = 'pending';

  return to_jsonb(v_room);
end;
$$;

-- Explicitly leave a lobby seat (guest) or close an unstarted / finished room (host)
create or replace function public.leave_game_room(p_room_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_room public.game_rooms%rowtype;
  v_player public.game_room_players%rowtype;
begin
  if v_user_id is null then
    raise exception 'UNAUTHORIZED';
  end if;

  select * into v_room
  from public.game_rooms
  where id = p_room_id
  for update;

  if not found or not public.is_couple_member(v_room.couple_space_id) then
    raise exception 'ROOM_NOT_FOUND';
  end if;

  select * into v_player
  from public.game_room_players
  where room_id = p_room_id
    and user_id = v_user_id;

  if not found then
    return jsonb_build_object('action', 'none', 'room_id', p_room_id);
  end if;

  if v_room.status in ('waiting', 'ready') and not v_player.is_host then
    delete from public.game_room_players
    where room_id = p_room_id
      and user_id = v_user_id;

    update public.game_room_players
    set is_ready = false
    where room_id = p_room_id;

    update public.game_rooms
    set player2_id = null,
        status = 'waiting'
    where id = p_room_id
    returning * into v_room;

    return jsonb_build_object('action', 'vacated_seat', 'room', to_jsonb(v_room));
  end if;

  -- Host closing a lobby or either player closing a finished room
  if v_room.status = 'playing' then
    raise exception 'MATCH_IN_PROGRESS';
  end if;

  update public.game_rooms
  set status = 'completed',
      completed_at = coalesce(completed_at, timezone('utc', now()))
  where id = p_room_id
  returning * into v_room;

  update public.game_invitations
  set status = 'cancelled'
  where room_id = p_room_id
    and status = 'pending';

  return jsonb_build_object('action', 'closed_room', 'room', to_jsonb(v_room));
end;
$$;

-- Start the initial Tic Tac Toe match once both players are seated and ready
create or replace function public.start_game_match(p_room_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_room public.game_rooms%rowtype;
  v_p1 public.game_room_players%rowtype;
  v_p2 public.game_room_players%rowtype;
  v_existing_match public.game_matches%rowtype;
  v_existing_match_json jsonb := null;
  v_next_round integer;
  v_match public.game_matches%rowtype;
begin
  if v_user_id is null then
    raise exception 'UNAUTHORIZED';
  end if;

  select * into v_room
  from public.game_rooms
  where id = p_room_id
  for update;

  if not found or not public.is_couple_member(v_room.couple_space_id) then
    raise exception 'ROOM_NOT_FOUND';
  end if;

  if not exists (
    select 1 from public.game_room_players
    where room_id = p_room_id and user_id = v_user_id
  ) then
    raise exception 'NOT_ROOM_PLAYER';
  end if;

  -- Idempotent return if both players click Start together
  if v_room.status = 'playing' and v_room.current_match_id is not null then
    select * into v_existing_match
    from public.game_matches
    where id = v_room.current_match_id;

    if found then
      v_existing_match_json := to_jsonb(v_existing_match);
    end if;

    return jsonb_build_object(
      'room', to_jsonb(v_room),
      'match', v_existing_match_json
    );
  end if;

  if v_room.game_id <> 'tic-tac-toe' then
    raise exception 'GAME_NOT_IMPLEMENTED_YET';
  end if;

  select * into v_p1
  from public.game_room_players
  where room_id = p_room_id and slot_index = 1;

  if not found then
    raise exception 'WAITING_FOR_PARTNER';
  end if;

  select * into v_p2
  from public.game_room_players
  where room_id = p_room_id and slot_index = 2;

  if not found then
    raise exception 'WAITING_FOR_PARTNER';
  end if;

  if not (v_p1.is_ready and v_p2.is_ready) then
    raise exception 'PLAYERS_NOT_READY';
  end if;

  if v_room.status not in ('waiting', 'ready') then
    raise exception 'INVALID_ROOM_STATUS';
  end if;

  select coalesce(max(round_number), 0) + 1
  into v_next_round
  from public.game_matches
  where room_id = p_room_id;

  insert into public.game_matches (
    room_id,
    couple_space_id,
    game_id,
    round_number,
    player_x_id,
    player_o_id,
    starting_symbol,
    current_turn,
    board,
    status,
    move_count
  )
  values (
    p_room_id,
    v_room.couple_space_id,
    'tic-tac-toe',
    v_next_round,
    v_p1.user_id,
    v_p2.user_id,
    'X',
    'X',
    '[null,null,null,null,null,null,null,null,null]'::jsonb,
    'playing',
    0
  )
  returning * into v_match;

  update public.game_rooms
  set status = 'playing',
      current_match_id = v_match.id,
      started_at = coalesce(started_at, timezone('utc', now())),
      completed_at = null
  where id = p_room_id
  returning * into v_room;

  return jsonb_build_object(
    'room', to_jsonb(v_room),
    'match', to_jsonb(v_match)
  );
end;
$$;

-- Start a fresh Play Again round inside the same 2-player Tic Tac Toe room
create or replace function public.restart_tic_tac_toe_match(p_room_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_room public.game_rooms%rowtype;
  v_p1 public.game_room_players%rowtype;
  v_p2 public.game_room_players%rowtype;
  v_active_match public.game_matches%rowtype;
  v_next_round integer;
  v_starter text;
  v_match public.game_matches%rowtype;
begin
  if v_user_id is null then
    raise exception 'UNAUTHORIZED';
  end if;

  select * into v_room
  from public.game_rooms
  where id = p_room_id
  for update;

  if not found or not public.is_couple_member(v_room.couple_space_id) then
    raise exception 'ROOM_NOT_FOUND';
  end if;

  if not exists (
    select 1 from public.game_room_players
    where room_id = p_room_id and user_id = v_user_id
  ) then
    raise exception 'NOT_ROOM_PLAYER';
  end if;

  if v_room.game_id <> 'tic-tac-toe' then
    raise exception 'GAME_NOT_IMPLEMENTED_YET';
  end if;

  -- Idempotent return if partner just created the next fresh round milliseconds ago
  if v_room.status = 'playing' and v_room.current_match_id is not null then
    select * into v_active_match
    from public.game_matches
    where id = v_room.current_match_id;

    if found and v_active_match.status = 'playing' and v_active_match.move_count = 0 then
      return jsonb_build_object(
        'room', to_jsonb(v_room),
        'match', to_jsonb(v_active_match)
      );
    end if;

    raise exception 'MATCH_IN_PROGRESS';
  end if;

  -- Prevent bypassing initial lobby ready-gating or reviving an unplayed closed lobby
  if v_room.status <> 'completed' then
    raise exception 'INVALID_ROOM_STATUS';
  end if;

  if v_room.current_match_id is null then
    raise exception 'ROOM_COMPLETED';
  end if;

  select * into v_p1
  from public.game_room_players
  where room_id = p_room_id and slot_index = 1;

  if not found then
    raise exception 'WAITING_FOR_PARTNER';
  end if;

  select * into v_p2
  from public.game_room_players
  where room_id = p_room_id and slot_index = 2;

  if not found then
    raise exception 'WAITING_FOR_PARTNER';
  end if;

  select coalesce(max(round_number), 0) + 1
  into v_next_round
  from public.game_matches
  where room_id = p_room_id;

  -- Alternate first turn each round for fairness
  v_starter := case when (v_next_round % 2) = 0 then 'O' else 'X' end;

  insert into public.game_matches (
    room_id,
    couple_space_id,
    game_id,
    round_number,
    player_x_id,
    player_o_id,
    starting_symbol,
    current_turn,
    board,
    status,
    move_count
  )
  values (
    p_room_id,
    v_room.couple_space_id,
    'tic-tac-toe',
    v_next_round,
    v_p1.user_id,
    v_p2.user_id,
    v_starter,
    v_starter,
    '[null,null,null,null,null,null,null,null,null]'::jsonb,
    'playing',
    0
  )
  returning * into v_match;

  update public.game_rooms
  set status = 'playing',
      current_match_id = v_match.id,
      completed_at = null
  where id = p_room_id
  returning * into v_room;

  return jsonb_build_object(
    'room', to_jsonb(v_room),
    'match', to_jsonb(v_match)
  );
end;
$$;

-- Server-authoritative Tic Tac Toe move, turn validation, cell check & win/draw detection
create or replace function public.make_tic_tac_toe_move(
  p_match_id uuid,
  p_cell_index integer
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_match public.game_matches%rowtype;
  v_symbol text;
  v_symbol_json jsonb;
  v_existing_cell jsonb;
  v_new_board jsonb;
  v_move_count integer;
  v_lines integer[][] := array[
    array[0, 1, 2],
    array[3, 4, 5],
    array[6, 7, 8],
    array[0, 3, 6],
    array[1, 4, 7],
    array[2, 5, 8],
    array[0, 4, 8],
    array[2, 4, 6]
  ];
  i integer;
  a integer;
  b integer;
  c integer;
  v_winning_line jsonb := null;
  v_next_status text := 'playing';
  v_result text := null;
  v_winner_id uuid := null;
  v_next_turn text := null;
begin
  if v_user_id is null then
    raise exception 'UNAUTHORIZED';
  end if;

  if p_cell_index is null or p_cell_index < 0 or p_cell_index > 8 then
    raise exception 'INVALID_CELL';
  end if;

  select * into v_match
  from public.game_matches
  where id = p_match_id
  for update;

  if not found or not public.is_couple_member(v_match.couple_space_id) then
    raise exception 'MATCH_NOT_FOUND';
  end if;

  if v_match.game_id <> 'tic-tac-toe' then
    raise exception 'INVALID_GAME_ID';
  end if;

  if v_match.status <> 'playing' then
    raise exception 'MATCH_NOT_ACTIVE';
  end if;

  if v_user_id = v_match.player_x_id then
    v_symbol := 'X';
  elsif v_user_id = v_match.player_o_id then
    v_symbol := 'O';
  else
    raise exception 'NOT_MATCH_PLAYER';
  end if;

  if v_match.current_turn <> v_symbol then
    raise exception 'NOT_YOUR_TURN';
  end if;

  v_existing_cell := v_match.board -> p_cell_index;
  if jsonb_typeof(v_existing_cell) <> 'null' then
    raise exception 'CELL_OCCUPIED';
  end if;

  v_symbol_json := to_jsonb(v_symbol);
  v_new_board := jsonb_set(
    v_match.board,
    array[p_cell_index::text],
    v_symbol_json,
    false
  );
  v_move_count := v_match.move_count + 1;

  insert into public.game_moves (
    match_id,
    room_id,
    couple_space_id,
    player_id,
    player_symbol,
    cell_index,
    move_number
  )
  values (
    v_match.id,
    v_match.room_id,
    v_match.couple_space_id,
    v_user_id,
    v_symbol,
    p_cell_index,
    v_move_count
  );

  for i in 1..8 loop
    a := v_lines[i][1];
    b := v_lines[i][2];
    c := v_lines[i][3];
    if (v_new_board -> a) = v_symbol_json
       and (v_new_board -> b) = v_symbol_json
       and (v_new_board -> c) = v_symbol_json then
      v_winning_line := jsonb_build_array(a, b, c);
      exit;
    end if;
  end loop;

  if v_winning_line is not null then
    v_next_status := 'completed';
    v_result := case when v_symbol = 'X' then 'x_won' else 'o_won' end;
    v_winner_id := v_user_id;
    v_next_turn := null;
  elsif v_move_count >= 9 then
    v_next_status := 'completed';
    v_result := 'draw';
    v_winner_id := null;
    v_next_turn := null;
  else
    v_next_status := 'playing';
    v_result := null;
    v_winner_id := null;
    v_next_turn := case when v_symbol = 'X' then 'O' else 'X' end;
  end if;

  update public.game_matches
  set board = v_new_board,
      current_turn = v_next_turn,
      winning_line = v_winning_line,
      status = v_next_status,
      result = v_result,
      winner_id = v_winner_id,
      move_count = v_move_count,
      completed_at = case
        when v_next_status = 'completed' then timezone('utc', now())
        else null
      end
  where id = v_match.id
  returning * into v_match;

  if v_next_status = 'completed' then
    update public.game_rooms
    set status = 'completed',
        completed_at = timezone('utc', now())
    where id = v_match.room_id;
  end if;

  return to_jsonb(v_match);
end;
$$;

-- Restrict RPC execute grants strictly to authenticated users (internal helper stays unexposed)
revoke all on function public.generate_game_room_code() from public, anon, authenticated;

revoke all on function public.create_game_room(text, boolean, text) from public, anon;
grant execute on function public.create_game_room(text, boolean, text) to authenticated;

revoke all on function public.invite_partner_to_game_room(uuid, text) from public, anon;
grant execute on function public.invite_partner_to_game_room(uuid, text) to authenticated;

revoke all on function public.join_game_room_by_code(text) from public, anon;
grant execute on function public.join_game_room_by_code(text) to authenticated;

revoke all on function public.respond_game_invitation(uuid, text) from public, anon;
grant execute on function public.respond_game_invitation(uuid, text) to authenticated;

revoke all on function public.set_game_player_ready(uuid, boolean) from public, anon;
grant execute on function public.set_game_player_ready(uuid, boolean) to authenticated;

revoke all on function public.change_game_room_game(uuid, text) from public, anon;
grant execute on function public.change_game_room_game(uuid, text) to authenticated;

revoke all on function public.leave_game_room(uuid) from public, anon;
grant execute on function public.leave_game_room(uuid) to authenticated;

revoke all on function public.start_game_match(uuid) from public, anon;
grant execute on function public.start_game_match(uuid) to authenticated;

revoke all on function public.restart_tic_tac_toe_match(uuid) from public, anon;
grant execute on function public.restart_tic_tac_toe_match(uuid) to authenticated;

revoke all on function public.make_tic_tac_toe_move(uuid, integer) from public, anon;
grant execute on function public.make_tic_tac_toe_move(uuid, integer) to authenticated;

-- -----------------------------------------------------------------------------
-- 4. Enable Supabase Realtime on Game Zone Tables
-- -----------------------------------------------------------------------------

do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'game_rooms',
    'game_room_players',
    'game_invitations',
    'game_matches',
    'game_moves'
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
