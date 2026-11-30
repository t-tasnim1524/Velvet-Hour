-- =============================================================================
-- Velvet Hour — Row Level Security Policies & Transactional RPCs
-- =============================================================================

-- Helper: verify authenticated user is a member of a given Couple Space
create or replace function public.is_couple_member(space_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.couple_members cm
    where cm.couple_space_id = space_id
      and cm.user_id = auth.uid()
  );
$$;

-- Enable RLS on all 22 tables
alter table public.profiles enable row level security;
alter table public.couple_spaces enable row level security;
alter table public.couple_members enable row level security;
alter table public.couple_invitations enable row level security;
alter table public.memories enable row level security;
alter table public.memory_photos enable row level security;
alter table public.letters enable row level security;
alter table public.letter_attachments enable row level security;
alter table public.journey_locations enable row level security;
alter table public.journey_milestones enable row level security;
alter table public.date_rooms enable row level security;
alter table public.date_messages enable row level security;
alter table public.date_reactions enable row level security;
alter table public.date_ideas enable row level security;
alter table public.date_plans enable row level security;
alter table public.date_checklist_items enable row level security;
alter table public.quizzes enable row level security;
alter table public.quiz_questions enable row level security;
alter table public.quiz_options enable row level security;
alter table public.quiz_sessions enable row level security;
alter table public.quiz_answers enable row level security;
alter table public.user_notifications enable row level security;

-- Protect letters.content from direct client SELECT when locked
revoke select (content) on public.letters from anon, authenticated;

-- 1. profiles policies
create policy "profiles_select_self_or_partner" on public.profiles
  for select using (
    id = auth.uid()
    or exists (
      select 1
      from public.couple_members me
      join public.couple_members partner on partner.couple_space_id = me.couple_space_id
      where me.user_id = auth.uid()
        and partner.user_id = profiles.id
    )
  );

create policy "profiles_insert_self" on public.profiles
  for insert with check (id = auth.uid());

create policy "profiles_update_self" on public.profiles
  for update using (id = auth.uid()) with check (id = auth.uid());

-- 2. couple_spaces policies
create policy "couple_spaces_select_member" on public.couple_spaces
  for select using (public.is_couple_member(id));

create policy "couple_spaces_update_member" on public.couple_spaces
  for update using (public.is_couple_member(id))
  with check (public.is_couple_member(id));

-- 3. couple_members policies
create policy "couple_members_select_member" on public.couple_members
  for select using (public.is_couple_member(couple_space_id));

-- 4. couple_invitations policies (only visible to existing members of that space)
create policy "couple_invitations_select_member" on public.couple_invitations
  for select using (public.is_couple_member(couple_space_id));

create policy "couple_invitations_update_member" on public.couple_invitations
  for update using (public.is_couple_member(couple_space_id))
  with check (public.is_couple_member(couple_space_id));

-- 5. memories policies
create policy "memories_all_member" on public.memories
  for all using (public.is_couple_member(couple_space_id))
  with check (public.is_couple_member(couple_space_id) and created_by = auth.uid());

create policy "memories_update_member" on public.memories
  for update using (public.is_couple_member(couple_space_id))
  with check (public.is_couple_member(couple_space_id));

-- 6. memory_photos policies
create policy "memory_photos_all_member" on public.memory_photos
  for all using (public.is_couple_member(couple_space_id))
  with check (public.is_couple_member(couple_space_id));

-- 7. letters policies (metadata readable by members; content accessed via open_letter RPC)
create policy "letters_select_member" on public.letters
  for select using (public.is_couple_member(couple_space_id));

create policy "letters_insert_member" on public.letters
  for insert with check (public.is_couple_member(couple_space_id) and created_by = auth.uid());

create policy "letters_update_author" on public.letters
  for update using (public.is_couple_member(couple_space_id) and created_by = auth.uid())
  with check (public.is_couple_member(couple_space_id) and created_by = auth.uid());

create policy "letters_delete_author" on public.letters
  for delete using (public.is_couple_member(couple_space_id) and created_by = auth.uid());

-- 8. letter_attachments policies (respects date lock at DB level)
create policy "letter_attachments_select_unlocked" on public.letter_attachments
  for select using (
    public.is_couple_member(couple_space_id)
    and exists (
      select 1 from public.letters l
      where l.id = letter_id
        and (l.created_by = auth.uid() or l.unlock_date is null or l.unlock_date <= timezone('utc', now()))
    )
  );

create policy "letter_attachments_modify_member" on public.letter_attachments
  for insert with check (public.is_couple_member(couple_space_id));

create policy "letter_attachments_delete_member" on public.letter_attachments
  for delete using (public.is_couple_member(couple_space_id));

-- 9. journey_locations policies
create policy "journey_locations_select_member" on public.journey_locations
  for select using (public.is_couple_member(couple_space_id));

create policy "journey_locations_insert_member" on public.journey_locations
  for insert with check (public.is_couple_member(couple_space_id) and created_by = auth.uid());

create policy "journey_locations_update_member" on public.journey_locations
  for update using (public.is_couple_member(couple_space_id))
  with check (public.is_couple_member(couple_space_id));

create policy "journey_locations_delete_member" on public.journey_locations
  for delete using (public.is_couple_member(couple_space_id));

-- 10. journey_milestones policies
create policy "journey_milestones_select_member" on public.journey_milestones
  for select using (public.is_couple_member(couple_space_id));

create policy "journey_milestones_insert_member" on public.journey_milestones
  for insert with check (public.is_couple_member(couple_space_id) and created_by = auth.uid());

create policy "journey_milestones_update_member" on public.journey_milestones
  for update using (public.is_couple_member(couple_space_id))
  with check (public.is_couple_member(couple_space_id));

create policy "journey_milestones_delete_member" on public.journey_milestones
  for delete using (public.is_couple_member(couple_space_id));

-- 11. date_rooms policies
create policy "date_rooms_select_member" on public.date_rooms
  for select using (public.is_couple_member(couple_space_id));

create policy "date_rooms_insert_member" on public.date_rooms
  for insert with check (public.is_couple_member(couple_space_id) and created_by = auth.uid());

create policy "date_rooms_update_member" on public.date_rooms
  for update using (public.is_couple_member(couple_space_id))
  with check (public.is_couple_member(couple_space_id));

create policy "date_rooms_delete_member" on public.date_rooms
  for delete using (public.is_couple_member(couple_space_id));

-- 12. date_messages policies
create policy "date_messages_select_member" on public.date_messages
  for select using (public.is_couple_member(couple_space_id));

create policy "date_messages_insert_member" on public.date_messages
  for insert with check (public.is_couple_member(couple_space_id) and sender_id = auth.uid());

-- 13. date_reactions policies
create policy "date_reactions_select_member" on public.date_reactions
  for select using (public.is_couple_member(couple_space_id));

create policy "date_reactions_insert_member" on public.date_reactions
  for insert with check (public.is_couple_member(couple_space_id) and sender_id = auth.uid());

-- 14. date_ideas policies
create policy "date_ideas_select_member" on public.date_ideas
  for select using (public.is_couple_member(couple_space_id));

create policy "date_ideas_insert_member" on public.date_ideas
  for insert with check (public.is_couple_member(couple_space_id) and created_by = auth.uid());

create policy "date_ideas_update_member" on public.date_ideas
  for update using (public.is_couple_member(couple_space_id))
  with check (public.is_couple_member(couple_space_id));

create policy "date_ideas_delete_member" on public.date_ideas
  for delete using (public.is_couple_member(couple_space_id));

-- 15. date_plans policies
create policy "date_plans_select_member" on public.date_plans
  for select using (public.is_couple_member(couple_space_id));

create policy "date_plans_insert_member" on public.date_plans
  for insert with check (public.is_couple_member(couple_space_id) and created_by = auth.uid());

create policy "date_plans_update_member" on public.date_plans
  for update using (public.is_couple_member(couple_space_id))
  with check (public.is_couple_member(couple_space_id));

create policy "date_plans_delete_member" on public.date_plans
  for delete using (public.is_couple_member(couple_space_id));

-- 16. date_checklist_items policies
create policy "date_checklist_items_all_member" on public.date_checklist_items
  for all using (public.is_couple_member(couple_space_id))
  with check (public.is_couple_member(couple_space_id));

-- 17-21. quizzes, questions, options, sessions, answers policies
create policy "quizzes_select_member" on public.quizzes
  for select using (public.is_couple_member(couple_space_id));

create policy "quizzes_insert_member" on public.quizzes
  for insert with check (public.is_couple_member(couple_space_id) and created_by = auth.uid());

create policy "quizzes_update_member" on public.quizzes
  for update using (public.is_couple_member(couple_space_id))
  with check (public.is_couple_member(couple_space_id));

create policy "quizzes_delete_member" on public.quizzes
  for delete using (public.is_couple_member(couple_space_id));

create policy "quiz_questions_all_member" on public.quiz_questions
  for all using (public.is_couple_member(couple_space_id))
  with check (public.is_couple_member(couple_space_id));

create policy "quiz_options_all_member" on public.quiz_options
  for all using (public.is_couple_member(couple_space_id))
  with check (public.is_couple_member(couple_space_id));

create policy "quiz_sessions_select_member" on public.quiz_sessions
  for select using (public.is_couple_member(couple_space_id));

create policy "quiz_sessions_insert_member" on public.quiz_sessions
  for insert with check (public.is_couple_member(couple_space_id) and started_by = auth.uid());

create policy "quiz_sessions_update_member" on public.quiz_sessions
  for update using (public.is_couple_member(couple_space_id))
  with check (public.is_couple_member(couple_space_id));

create policy "quiz_answers_select_member" on public.quiz_answers
  for select using (public.is_couple_member(couple_space_id));

create policy "quiz_answers_insert_self" on public.quiz_answers
  for insert with check (public.is_couple_member(couple_space_id) and user_id = auth.uid());

create policy "quiz_answers_update_self" on public.quiz_answers
  for update using (public.is_couple_member(couple_space_id) and user_id = auth.uid())
  with check (public.is_couple_member(couple_space_id) and user_id = auth.uid());

-- 22. user_notifications policies
create policy "user_notifications_select_self" on public.user_notifications
  for select using (user_id = auth.uid());

create policy "user_notifications_update_self" on public.user_notifications
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "user_notifications_insert_member" on public.user_notifications
  for insert with check (
    user_id = auth.uid()
    or (couple_space_id is not null and public.is_couple_member(couple_space_id))
  );

-- =============================================================================
-- Transactional RPC Functions
-- =============================================================================

-- Helper to seed starter date ideas & quizzes for a newly created Couple Space
create or replace function public.seed_couple_space_defaults(p_space_id uuid, p_creator_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  q1 uuid;
  q2 uuid;
  q3 uuid;
  q4 uuid;
  ques_id uuid;
begin
  -- Starter date ideas
  insert into public.date_ideas (couple_space_id, created_by, title, category, is_favorite, is_custom)
  values
    (p_space_id, p_creator_id, 'Watch a movie together.', 'Cinema', false, false),
    (p_space_id, p_creator_id, 'Cook the same meal.', 'Culinary', false, false),
    (p_space_id, p_creator_id, 'Dedicate a song.', 'Music', false, false),
    (p_space_id, p_creator_id, 'Have a virtual dinner.', 'Candlelight', false, false),
    (p_space_id, p_creator_id, 'Play a couple game.', 'Playful', false, false),
    (p_space_id, p_creator_id, 'Share childhood memories.', 'Storytelling', false, false);

  -- Starter Quiz 1: How Well Do You Know Me?
  insert into public.quizzes (couple_space_id, created_by, title, category, description, is_default)
  values (p_space_id, p_creator_id, 'Evening Candlelight Trivia', 'How Well Do You Know Me?', 'See how closely you know each other''s favorite rituals and small details.', true)
  returning id into q1;

  insert into public.quiz_questions (quiz_id, couple_space_id, question_text, sort_order)
  values (q1, p_space_id, 'What is our ideal rainy Sunday ritual together?', 1) returning id into ques_id;
  insert into public.quiz_options (question_id, couple_space_id, option_text, is_correct, sort_order) values
    (ques_id, p_space_id, 'Warm coffee, vinyl records & reading side by side', true, 1),
    (ques_id, p_space_id, 'A long afternoon cinema marathon', false, 2),
    (ques_id, p_space_id, 'Baking something sweet from scratch', false, 3),
    (ques_id, p_space_id, 'Driving somewhere scenic with no map', false, 4);

  insert into public.quiz_questions (quiz_id, couple_space_id, question_text, sort_order)
  values (q1, p_space_id, 'Which small gesture means the most after a long day?', 2) returning id into ques_id;
  insert into public.quiz_options (question_id, couple_space_id, option_text, is_correct, sort_order) values
    (ques_id, p_space_id, 'A handwritten note or voice memo', true, 1),
    (ques_id, p_space_id, 'Favorite takeout waiting at home', false, 2),
    (ques_id, p_space_id, 'An unhurried evening walk together', false, 3),
    (ques_id, p_space_id, 'Listening quietly over tea', false, 4);

  insert into public.quiz_questions (quiz_id, couple_space_id, question_text, sort_order)
  values (q1, p_space_id, 'What kind of getaway do we dream about most?', 3) returning id into ques_id;
  insert into public.quiz_options (question_id, couple_space_id, option_text, is_correct, sort_order) values
    (ques_id, p_space_id, 'A quiet coastal town with cobblestone cafés', true, 1),
    (ques_id, p_space_id, 'A lantern-lit autumn cabin in the mountains', false, 2),
    (ques_id, p_space_id, 'A museum & bookshop week in an old city', false, 3),
    (ques_id, p_space_id, 'Stargazing in a remote desert retreat', false, 4);

  -- Starter Quiz 2: This or That
  insert into public.quizzes (couple_space_id, created_by, title, category, description, is_default)
  values (p_space_id, p_creator_id, 'Velvet Hour This or That', 'This or That', 'Quick instinctive picks to see how naturally your tastes align.', true)
  returning id into q2;

  insert into public.quiz_questions (quiz_id, couple_space_id, question_text, sort_order)
  values (q2, p_space_id, 'Sunrise walk or midnight stargazing?', 1) returning id into ques_id;
  insert into public.quiz_options (question_id, couple_space_id, option_text, is_correct, sort_order) values
    (ques_id, p_space_id, 'Sunrise walk with warm pastries', false, 1),
    (ques_id, p_space_id, 'Midnight stargazing under blankets', true, 2);

  insert into public.quiz_questions (quiz_id, couple_space_id, question_text, sort_order)
  values (q2, p_space_id, 'Handwritten love letter or surprise voice note?', 2) returning id into ques_id;
  insert into public.quiz_options (question_id, couple_space_id, option_text, is_correct, sort_order) values
    (ques_id, p_space_id, 'Handwritten wax-sealed letter', true, 1),
    (ques_id, p_space_id, 'Late-night surprise voice note', false, 2);

  insert into public.quiz_questions (quiz_id, couple_space_id, question_text, sort_order)
  values (q2, p_space_id, 'Candlelit home dinner or hidden bistro table?', 3) returning id into ques_id;
  insert into public.quiz_options (question_id, couple_space_id, option_text, is_correct, sort_order) values
    (ques_id, p_space_id, 'Candlelit dinner cooked together at home', true, 1),
    (ques_id, p_space_id, 'Corner table at a quiet bistro', false, 2);

  -- Starter Quiz 3: Who Is More Likely To?
  insert into public.quizzes (couple_space_id, created_by, title, category, description, is_default)
  values (p_space_id, p_creator_id, 'Who Is More Likely To?', 'Who Is More Likely To?', 'Playful predictions about your everyday habits as a couple.', true)
  returning id into q3;

  insert into public.quiz_questions (quiz_id, couple_space_id, question_text, sort_order)
  values (q3, p_space_id, 'Who is more likely to tear up during a romantic movie?', 1) returning id into ques_id;
  insert into public.quiz_options (question_id, couple_space_id, option_text, is_correct, sort_order) values
    (ques_id, p_space_id, 'Partner 1', true, 1),
    (ques_id, p_space_id, 'Partner 2', false, 2),
    (ques_id, p_space_id, 'Both of us simultaneously', false, 3);

  insert into public.quiz_questions (quiz_id, couple_space_id, question_text, sort_order)
  values (q3, p_space_id, 'Who takes the most candid photos on trips?', 2) returning id into ques_id;
  insert into public.quiz_options (question_id, couple_space_id, option_text, is_correct, sort_order) values
    (ques_id, p_space_id, 'Partner 1', false, 1),
    (ques_id, p_space_id, 'Partner 2', true, 2),
    (ques_id, p_space_id, 'Equal co-photographers', false, 3);

  -- Starter Quiz 4: Our Favorite Things
  insert into public.quizzes (couple_space_id, created_by, title, category, description, is_default)
  values (p_space_id, p_creator_id, 'Our Favorite Little Things', 'Our Favorite Things', 'Celebrate the songs, flavors, and moments you both treasure.', true)
  returning id into q4;

  insert into public.quiz_questions (quiz_id, couple_space_id, question_text, sort_order)
  values (q4, p_space_id, 'Our signature evening drink together?', 1) returning id into ques_id;
  insert into public.quiz_options (question_id, couple_space_id, option_text, is_correct, sort_order) values
    (ques_id, p_space_id, 'Spiced chai or warm cocoa', true, 1),
    (ques_id, p_space_id, 'Sparkling mocktail with citrus', false, 2),
    (ques_id, p_space_id, 'Espresso after dinner', false, 3),
    (ques_id, p_space_id, 'Chamomile & honey tea', false, 4);
end;
$$;

-- Flow A: Create Couple Space & generate unguessable single-use invitation
create or replace function public.create_couple_space(
  p_partner1_name text,
  p_partner2_name text,
  p_relationship_start_date date,
  p_theme text default 'deep-burgundy',
  p_partner1_avatar_url text default null,
  p_partner2_avatar_url text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_user_id uuid := auth.uid();
  v_space_id uuid;
  v_raw_token text;
  v_token_hash text;
  v_invite_code text;
  v_expires_at timestamptz := timezone('utc', now()) + interval '7 days';
begin
  if v_user_id is null then
    raise exception 'UNAUTHORIZED';
  end if;

  -- Lock profile row to prevent concurrent space creation by the same user
  perform 1 from public.profiles where id = v_user_id for update;

  if exists (select 1 from public.couple_members where user_id = v_user_id) then
    raise exception 'ALREADY_IN_COUPLE_SPACE';
  end if;

  update public.profiles
  set full_name = p_partner1_name,
      avatar_url = coalesce(p_partner1_avatar_url, avatar_url)
  where id = v_user_id;

  insert into public.couple_spaces (
    name,
    partner1_name,
    partner2_name,
    partner1_avatar_url,
    partner2_avatar_url,
    relationship_start_date,
    theme,
    created_by
  )
  values (
    trim(p_partner1_name) || ' ♡ ' || trim(p_partner2_name),
    trim(p_partner1_name),
    trim(p_partner2_name),
    p_partner1_avatar_url,
    p_partner2_avatar_url,
    p_relationship_start_date,
    p_theme,
    v_user_id
  )
  returning id into v_space_id;

  insert into public.couple_members (couple_space_id, user_id, role)
  values (v_space_id, v_user_id, 'partner_1');

  v_raw_token := encode(gen_random_bytes(32), 'hex');
  v_token_hash := encode(digest(v_raw_token, 'sha256'), 'hex');
  v_invite_code := upper(substr(encode(gen_random_bytes(6), 'hex'), 1, 10));

  insert into public.couple_invitations (
    couple_space_id,
    invited_by,
    token_hash,
    invite_code,
    status,
    expires_at
  )
  values (
    v_space_id,
    v_user_id,
    v_token_hash,
    v_invite_code,
    'pending',
    v_expires_at
  );

  perform public.seed_couple_space_defaults(v_space_id, v_user_id);

  return jsonb_build_object(
    'couple_space_id', v_space_id,
    'invite_token', v_raw_token,
    'invite_code', v_invite_code,
    'expires_at', v_expires_at
  );
end;
$$;

-- Regenerate invitation link (revokes old pending invites for the space)
create or replace function public.regenerate_couple_invitation()
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_user_id uuid := auth.uid();
  v_space_id uuid;
  v_raw_token text;
  v_token_hash text;
  v_invite_code text;
  v_expires_at timestamptz := timezone('utc', now()) + interval '7 days';
begin
  if v_user_id is null then
    raise exception 'UNAUTHORIZED';
  end if;

  select couple_space_id into v_space_id
  from public.couple_members
  where user_id = v_user_id;

  if v_space_id is null then
    raise exception 'NO_COUPLE_SPACE';
  end if;

  if exists (select 1 from public.couple_members where couple_space_id = v_space_id and role = 'partner_2') then
    raise exception 'SPACE_ALREADY_FULL';
  end if;

  update public.couple_invitations
  set status = 'revoked'
  where couple_space_id = v_space_id and status = 'pending';

  v_raw_token := encode(gen_random_bytes(32), 'hex');
  v_token_hash := encode(digest(v_raw_token, 'sha256'), 'hex');
  v_invite_code := upper(substr(encode(gen_random_bytes(6), 'hex'), 1, 10));

  insert into public.couple_invitations (
    couple_space_id,
    invited_by,
    token_hash,
    invite_code,
    status,
    expires_at
  )
  values (
    v_space_id,
    v_user_id,
    v_token_hash,
    v_invite_code,
    'pending',
    v_expires_at
  );

  return jsonb_build_object(
    'couple_space_id', v_space_id,
    'invite_token', v_raw_token,
    'invite_code', v_invite_code,
    'expires_at', v_expires_at
  );
end;
$$;

-- Preview non-sensitive invitation metadata given an exact secret token or code
create or replace function public.preview_couple_invitation(p_token text default null, p_invite_code text default null)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_inv record;
  v_space record;
  v_token_hash text;
begin
  if coalesce(trim(p_token), '') <> '' then
    v_token_hash := encode(digest(trim(p_token), 'sha256'), 'hex');
  end if;

  select * into v_inv
  from public.couple_invitations
  where (v_token_hash is not null and token_hash = v_token_hash)
     or (coalesce(trim(p_invite_code), '') <> '' and invite_code = upper(trim(p_invite_code)))
  limit 1;

  if not found then
    return jsonb_build_object('valid', false, 'reason', 'INVALID_INVITATION');
  end if;

  if v_inv.status <> 'pending' then
    return jsonb_build_object('valid', false, 'reason', 'INVITATION_ALREADY_USED_OR_REVOKED');
  end if;

  if v_inv.expires_at <= timezone('utc', now()) then
    update public.couple_invitations set status = 'expired' where id = v_inv.id;
    return jsonb_build_object('valid', false, 'reason', 'INVITATION_EXPIRED');
  end if;

  if exists (select 1 from public.couple_members where couple_space_id = v_inv.couple_space_id and role = 'partner_2') then
    return jsonb_build_object('valid', false, 'reason', 'SPACE_ALREADY_FULL');
  end if;

  select partner1_name, partner2_name, relationship_start_date, theme
  into v_space
  from public.couple_spaces
  where id = v_inv.couple_space_id;

  return jsonb_build_object(
    'valid', true,
    'partner1_name', v_space.partner1_name,
    'partner2_name', v_space.partner2_name,
    'relationship_start_date', v_space.relationship_start_date,
    'theme', v_space.theme,
    'expires_at', v_inv.expires_at
  );
end;
$$;

-- Flow B: Atomically accept a couple invitation (race-condition safe)
create or replace function public.accept_couple_invitation(p_token text default null, p_invite_code text default null)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_user_id uuid := auth.uid();
  v_inv record;
  v_space record;
  v_profile record;
  v_token_hash text;
begin
  if v_user_id is null then
    raise exception 'UNAUTHORIZED';
  end if;

  perform 1 from public.profiles where id = v_user_id for update;

  if exists (select 1 from public.couple_members where user_id = v_user_id) then
    raise exception 'ALREADY_IN_COUPLE_SPACE';
  end if;

  if coalesce(trim(p_token), '') <> '' then
    v_token_hash := encode(digest(trim(p_token), 'sha256'), 'hex');
  end if;

  select * into v_inv
  from public.couple_invitations
  where (v_token_hash is not null and token_hash = v_token_hash)
     or (coalesce(trim(p_invite_code), '') <> '' and invite_code = upper(trim(p_invite_code)))
  for update;

  if not found then
    raise exception 'INVALID_INVITATION';
  end if;

  if v_inv.status <> 'pending' then
    raise exception 'INVITATION_NOT_PENDING';
  end if;

  if v_inv.expires_at <= timezone('utc', now()) then
    update public.couple_invitations set status = 'expired' where id = v_inv.id;
    raise exception 'INVITATION_EXPIRED';
  end if;

  select * into v_space
  from public.couple_spaces
  where id = v_inv.couple_space_id
  for update;

  if exists (select 1 from public.couple_members where couple_space_id = v_inv.couple_space_id and role = 'partner_2') then
    raise exception 'SPACE_ALREADY_FULL';
  end if;

  select full_name, avatar_url into v_profile
  from public.profiles
  where id = v_user_id;

  insert into public.couple_members (couple_space_id, user_id, role)
  values (v_inv.couple_space_id, v_user_id, 'partner_2');

  update public.couple_spaces
  set partner2_name = case
        when coalesce(trim(v_profile.full_name), '') <> '' then trim(v_profile.full_name)
        else partner2_name
      end,
      partner2_avatar_url = coalesce(v_profile.avatar_url, partner2_avatar_url),
      name = partner1_name || ' ♡ ' || case
        when coalesce(trim(v_profile.full_name), '') <> '' then trim(v_profile.full_name)
        else partner2_name
      end
  where id = v_inv.couple_space_id;

  update public.couple_invitations
  set status = 'accepted',
      accepted_by = v_user_id,
      accepted_at = timezone('utc', now())
  where id = v_inv.id;

  insert into public.user_notifications (user_id, couple_space_id, type, title, body, link)
  values (
    v_inv.invited_by,
    v_inv.couple_space_id,
    'partner_joined',
    'Your partner has arrived!',
    coalesce(nullif(trim(v_profile.full_name), ''), 'Your partner') || ' accepted your invitation and joined your Velvet Hour sanctuary.',
    '/dashboard'
  );

  return jsonb_build_object(
    'couple_space_id', v_inv.couple_space_id,
    'role', 'partner_2'
  );
end;
$$;

-- Server-enforced Open When letter unsealing & reading RPC
create or replace function public.open_letter(p_letter_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_letter record;
  v_attachments jsonb;
begin
  if v_user_id is null then
    raise exception 'UNAUTHORIZED';
  end if;

  select * into v_letter
  from public.letters
  where id = p_letter_id
  for update;

  if not found then
    raise exception 'LETTER_NOT_FOUND';
  end if;

  if not public.is_couple_member(v_letter.couple_space_id) then
    raise exception 'FORBIDDEN';
  end if;

  if v_letter.created_by <> v_user_id
     and v_letter.unlock_date is not null
     and v_letter.unlock_date > timezone('utc', now()) then
    raise exception 'LETTER_LOCKED';
  end if;

  if not v_letter.is_opened and (v_letter.created_by <> v_user_id or v_letter.unlock_date is null or v_letter.unlock_date <= timezone('utc', now())) then
    update public.letters
    set is_opened = true,
        opened_at = coalesce(opened_at, timezone('utc', now())),
        opened_by = coalesce(opened_by, v_user_id)
    where id = p_letter_id
    returning * into v_letter;
  end if;

  select coalesce(jsonb_agg(to_jsonb(a)), '[]'::jsonb)
  into v_attachments
  from public.letter_attachments a
  where a.letter_id = p_letter_id;

  return jsonb_build_object(
    'id', v_letter.id,
    'couple_space_id', v_letter.couple_space_id,
    'created_by', v_letter.created_by,
    'title', v_letter.title,
    'category', v_letter.category,
    'envelope_color', v_letter.envelope_color,
    'content', v_letter.content,
    'unlock_date', v_letter.unlock_date,
    'is_opened', v_letter.is_opened,
    'opened_at', v_letter.opened_at,
    'opened_by', v_letter.opened_by,
    'created_at', v_letter.created_at,
    'updated_at', v_letter.updated_at,
    'attachments', v_attachments
  );
end;
$$;

-- Server-side accurate quiz session score calculation
create or replace function public.finalize_quiz_session(p_session_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_session record;
  v_p1 uuid;
  v_p2 uuid;
  v_total int;
  v_p1_score int := 0;
  v_p2_score int := 0;
  v_matches int := 0;
  v_pct int := 0;
  v_p1_count int := 0;
  v_p2_count int := 0;
begin
  if v_user_id is null then
    raise exception 'UNAUTHORIZED';
  end if;

  select * into v_session from public.quiz_sessions where id = p_session_id for update;
  if not found then
    raise exception 'SESSION_NOT_FOUND';
  end if;

  if not public.is_couple_member(v_session.couple_space_id) then
    raise exception 'FORBIDDEN';
  end if;

  select count(*) into v_total from public.quiz_questions where quiz_id = v_session.quiz_id;

  select user_id into v_p1 from public.couple_members where couple_space_id = v_session.couple_space_id and role = 'partner_1';
  select user_id into v_p2 from public.couple_members where couple_space_id = v_session.couple_space_id and role = 'partner_2';

  if v_p1 is not null then
    select count(*) filter (where is_correct), count(*)
    into v_p1_score, v_p1_count
    from public.quiz_answers
    where session_id = p_session_id and user_id = v_p1;
  end if;

  if v_p2 is not null then
    select count(*) filter (where is_correct), count(*)
    into v_p2_score, v_p2_count
    from public.quiz_answers
    where session_id = p_session_id and user_id = v_p2;
  end if;

  if v_p1 is not null and v_p2 is not null then
    select count(*)
    into v_matches
    from public.quiz_answers a1
    join public.quiz_answers a2
      on a1.session_id = a2.session_id
     and a1.question_id = a2.question_id
    where a1.session_id = p_session_id
      and a1.user_id = v_p1
      and a2.user_id = v_p2
      and a1.selected_option_id = a2.selected_option_id;
  end if;

  if v_total > 0 then
    if v_p1_count >= v_total and v_p2_count >= v_total then
      -- Real compatibility based on matching answers + shared accuracy
      v_pct := least(100, round((v_matches::numeric / v_total::numeric) * 100)::int);
      update public.quiz_sessions
      set status = 'completed',
          partner1_score = v_p1_score,
          partner2_score = v_p2_score,
          matching_answers = v_matches,
          total_questions = v_total,
          compatibility_percentage = v_pct,
          completed_at = timezone('utc', now())
      where id = p_session_id
      returning * into v_session;
    else
      v_pct := round(((greatest(v_p1_score, v_p2_score))::numeric / v_total::numeric) * 100)::int;
      update public.quiz_sessions
      set partner1_score = v_p1_score,
          partner2_score = v_p2_score,
          matching_answers = v_matches,
          total_questions = v_total,
          compatibility_percentage = v_pct
      where id = p_session_id
      returning * into v_session;
    end if;
  end if;

  return to_jsonb(v_session);
end;
$$;
