-- =============================================================================
-- Velvet Hour — Initial Database Schema (22 Core Tables)
-- =============================================================================

create extension if not exists pgcrypto;

-- Shared updated_at trigger function
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

-- 1. profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text not null default '',
  avatar_url text,
  notification_preferences jsonb not null default '{"memories": true, "letters": true, "date_night": true, "quizzes": true}'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- 2. couple_spaces
create table if not exists public.couple_spaces (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'Our Little World',
  partner1_name text not null,
  partner2_name text not null default 'My Partner',
  partner1_avatar_url text,
  partner2_avatar_url text,
  relationship_start_date date not null,
  theme text not null default 'deep-burgundy' check (theme in ('deep-burgundy', 'wine-red', 'dusty-rose', 'champagne', 'midnight-burgundy')),
  privacy_settings jsonb not null default '{"hide_locked_previews": false, "require_pin_for_letters": false}'::jsonb,
  created_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- 3. couple_members (each user can belong to only one active Couple Space)
create table if not exists public.couple_members (
  id uuid primary key default gen_random_uuid(),
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('partner_1', 'partner_2')),
  joined_at timestamptz not null default timezone('utc', now()),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (user_id),
  unique (couple_space_id, role)
);

-- 4. couple_invitations
create table if not exists public.couple_invitations (
  id uuid primary key default gen_random_uuid(),
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  invited_by uuid not null references public.profiles(id) on delete cascade,
  token_hash text not null unique,
  invite_code text not null unique,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'revoked', 'expired')),
  expires_at timestamptz not null,
  accepted_by uuid references public.profiles(id) on delete set null,
  accepted_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- 5. memories
create table if not exists public.memories (
  id uuid primary key default gen_random_uuid(),
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  caption text not null default '',
  description text not null default '',
  memory_date date not null,
  location text not null default '',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- 6. memory_photos
create table if not exists public.memory_photos (
  id uuid primary key default gen_random_uuid(),
  memory_id uuid not null references public.memories(id) on delete cascade,
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  storage_path text not null,
  caption text not null default '',
  sort_order int not null default 0,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- 7. letters
create table if not exists public.letters (
  id uuid primary key default gen_random_uuid(),
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  category text not null default 'Open when you miss me',
  envelope_color text not null default '#741F36',
  content text not null,
  unlock_date timestamptz,
  is_opened boolean not null default false,
  opened_at timestamptz,
  opened_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- 8. letter_attachments
create table if not exists public.letter_attachments (
  id uuid primary key default gen_random_uuid(),
  letter_id uuid not null references public.letters(id) on delete cascade,
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  attachment_type text not null check (attachment_type in ('image', 'audio')),
  storage_path text not null,
  duration_seconds int,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- 9. journey_locations
create table if not exists public.journey_locations (
  id uuid primary key default gen_random_uuid(),
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  latitude double precision not null,
  longitude double precision not null,
  visit_date date not null,
  story text not null default '',
  photo_paths jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- 10. journey_milestones
create table if not exists public.journey_milestones (
  id uuid primary key default gen_random_uuid(),
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete cascade,
  location_id uuid references public.journey_locations(id) on delete set null,
  category text not null default 'Special Moments',
  title text not null,
  milestone_date date not null,
  description text not null default '',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- 11. date_rooms
create table if not exists public.date_rooms (
  id uuid primary key default gen_random_uuid(),
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete cascade,
  room_code text not null unique,
  title text not null default 'Velvet Cinema Room',
  youtube_url text not null default '',
  youtube_video_id text not null default '',
  is_playing boolean not null default false,
  playback_position double precision not null default 0,
  playback_updated_at timestamptz not null default timezone('utc', now()),
  status text not null default 'active' check (status in ('active', 'ended')),
  game_state jsonb not null default '{"board": [null,null,null,null,null,null,null,null,null], "turn": "X", "winner": null}'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- 12. date_messages
create table if not exists public.date_messages (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.date_rooms(id) on delete cascade,
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  message text not null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- 13. date_reactions
create table if not exists public.date_reactions (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.date_rooms(id) on delete cascade,
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  emoji text not null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- 14. date_ideas
create table if not exists public.date_ideas (
  id uuid primary key default gen_random_uuid(),
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  category text not null default 'Cozy Night',
  is_favorite boolean not null default false,
  is_custom boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- 15. date_plans
create table if not exists public.date_plans (
  id uuid primary key default gen_random_uuid(),
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  description text not null default '',
  scheduled_at timestamptz not null,
  status text not null default 'planned' check (status in ('planned', 'completed', 'cancelled')),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- 16. date_checklist_items
create table if not exists public.date_checklist_items (
  id uuid primary key default gen_random_uuid(),
  date_plan_id uuid not null references public.date_plans(id) on delete cascade,
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  label text not null,
  is_completed boolean not null default false,
  sort_order int not null default 0,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- 17. quizzes
create table if not exists public.quizzes (
  id uuid primary key default gen_random_uuid(),
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  category text not null check (category in (
    'How Well Do You Know Me?',
    'Who Is More Likely To?',
    'This or That',
    'Our Favorite Things',
    'Custom Couple Quiz'
  )),
  description text not null default '',
  is_default boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- 18. quiz_questions
create table if not exists public.quiz_questions (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes(id) on delete cascade,
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  question_text text not null,
  sort_order int not null default 0,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- 19. quiz_options
create table if not exists public.quiz_options (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.quiz_questions(id) on delete cascade,
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  option_text text not null,
  is_correct boolean not null default false,
  sort_order int not null default 0,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- 20. quiz_sessions
create table if not exists public.quiz_sessions (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes(id) on delete cascade,
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  started_by uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'in_progress' check (status in ('in_progress', 'completed')),
  partner1_score int not null default 0,
  partner2_score int not null default 0,
  matching_answers int not null default 0,
  total_questions int not null default 0,
  compatibility_percentage int not null default 0,
  completed_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- 21. quiz_answers
create table if not exists public.quiz_answers (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.quiz_sessions(id) on delete cascade,
  question_id uuid not null references public.quiz_questions(id) on delete cascade,
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  selected_option_id uuid not null references public.quiz_options(id) on delete cascade,
  is_correct boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (session_id, question_id, user_id)
);

-- 22. user_notifications
create table if not exists public.user_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  couple_space_id uuid references public.couple_spaces(id) on delete cascade,
  type text not null,
  title text not null,
  body text not null default '',
  link text not null default '/dashboard',
  is_read boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- Indexes for performance
create index if not exists idx_couple_members_space on public.couple_members(couple_space_id);
create index if not exists idx_couple_invitations_space on public.couple_invitations(couple_space_id);
create index if not exists idx_couple_invitations_token_hash on public.couple_invitations(token_hash);
create index if not exists idx_memories_space_date on public.memories(couple_space_id, memory_date desc);
create index if not exists idx_memory_photos_memory on public.memory_photos(memory_id);
create index if not exists idx_letters_space on public.letters(couple_space_id, created_at desc);
create index if not exists idx_letter_attachments_letter on public.letter_attachments(letter_id);
create index if not exists idx_journey_locations_space on public.journey_locations(couple_space_id, visit_date desc);
create index if not exists idx_journey_milestones_space on public.journey_milestones(couple_space_id, milestone_date asc);
create index if not exists idx_date_rooms_space on public.date_rooms(couple_space_id, created_at desc);
create index if not exists idx_date_messages_room on public.date_messages(room_id, created_at asc);
create index if not exists idx_date_reactions_room on public.date_reactions(room_id, created_at desc);
create index if not exists idx_date_ideas_space on public.date_ideas(couple_space_id);
create index if not exists idx_date_plans_space on public.date_plans(couple_space_id, scheduled_at asc);
create index if not exists idx_date_checklist_plan on public.date_checklist_items(date_plan_id, sort_order asc);
create index if not exists idx_quizzes_space on public.quizzes(couple_space_id);
create index if not exists idx_quiz_questions_quiz on public.quiz_questions(quiz_id, sort_order asc);
create index if not exists idx_quiz_options_question on public.quiz_options(question_id, sort_order asc);
create index if not exists idx_quiz_sessions_space on public.quiz_sessions(couple_space_id, created_at desc);
create index if not exists idx_quiz_answers_session on public.quiz_answers(session_id);
create index if not exists idx_user_notifications_user on public.user_notifications(user_id, is_read, created_at desc);

-- Updated_at triggers for all tables
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'profiles', 'couple_spaces', 'couple_members', 'couple_invitations',
    'memories', 'memory_photos', 'letters', 'letter_attachments',
    'journey_locations', 'journey_milestones', 'date_rooms', 'date_messages',
    'date_reactions', 'date_ideas', 'date_plans', 'date_checklist_items',
    'quizzes', 'quiz_questions', 'quiz_options', 'quiz_sessions',
    'quiz_answers', 'user_notifications'
  ]
  loop
    execute format('drop trigger if exists trg_%I_updated_at on public.%I;', tbl, tbl);
    execute format('create trigger trg_%I_updated_at before update on public.%I for each row execute function public.set_updated_at();', tbl, tbl);
  end loop;
end;
$$;

-- Automatically create a profile row when a new auth user signs up
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, email, avatar_url)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    coalesce(new.email, ''),
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do update
    set email = excluded.email,
        full_name = case
          when public.profiles.full_name = '' then excluded.full_name
          else public.profiles.full_name
        end;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
