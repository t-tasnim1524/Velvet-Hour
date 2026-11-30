-- =============================================================================
-- Migration 0005: Least-Privilege Table & Column Grants for `authenticated`
--                 + Strict Self-Only Profile Privacy
-- Idempotent: resets grants (including PUBLIC) on all 22 Velvet Hour tables
-- before re-applying. Preserves all other RLS policies, `profiles` privacy,
-- `couple_invitations.token_hash` secrecy, `letters.content` lock protection,
-- and `letters.unlock_date` immutability.
-- =============================================================================

-- Ensure `authenticated` can resolve objects in the `public` schema
grant usage on schema public to authenticated;

-- -----------------------------------------------------------------------------
-- 1. Profiles RLS Hardening + Restricted / Column-Scoped Tables
-- -----------------------------------------------------------------------------

-- Tighten profiles SELECT RLS policy so authenticated users read only their own row
drop policy if exists "profiles_select_self_or_partner" on public.profiles;
drop policy if exists "profiles_select_self" on public.profiles;
create policy "profiles_select_self" on public.profiles
  for select using (id = auth.uid());

-- profiles: read own non-email columns only (email comes from auth.getUser()); no DELETE
revoke all on public.profiles from public, anon, authenticated;
grant select (
  id,
  full_name,
  avatar_url,
  notification_preferences,
  created_at,
  updated_at
) on public.profiles to authenticated;
grant insert (id, full_name, email, avatar_url, notification_preferences)
  on public.profiles to authenticated;
grant update (full_name, avatar_url, notification_preferences)
  on public.profiles to authenticated;

-- couple_spaces: read & update editable space fields (RLS); create/delete via RPC only
revoke all on public.couple_spaces from public, anon, authenticated;
grant select on public.couple_spaces to authenticated;
grant update (
  name,
  partner1_name,
  partner2_name,
  partner1_avatar_url,
  partner2_avatar_url,
  relationship_start_date,
  theme,
  privacy_settings
) on public.couple_spaces to authenticated;

-- couple_members: read-only for members (RLS); all writes via SECURITY DEFINER RPCs
revoke all on public.couple_members from public, anon, authenticated;
grant select on public.couple_members to authenticated;

-- couple_invitations: read non-secret columns only (`token_hash` excluded);
-- all writes via SECURITY DEFINER RPCs (no INSERT/UPDATE/DELETE granted)
revoke all on public.couple_invitations from public, anon, authenticated;
grant select (
  id,
  couple_space_id,
  invited_by,
  invite_code,
  status,
  expires_at,
  accepted_by,
  accepted_at,
  created_at,
  updated_at
) on public.couple_invitations to authenticated;

-- letters:
--   - SELECT excludes `content` (read exclusively via `public.open_letter(uuid)`)
--   - INSERT allows setting initial `unlock_date` and `content` at creation time
--   - UPDATE excludes `unlock_date` (immutable once sealed) and `is_opened`/`opened_at`/`opened_by`
--   - `letters_update_author` & `letters_delete_author` RLS enforce `created_by = auth.uid()`
revoke all on public.letters from public, anon, authenticated;
grant select (
  id,
  couple_space_id,
  created_by,
  title,
  category,
  envelope_color,
  unlock_date,
  is_opened,
  opened_at,
  opened_by,
  created_at,
  updated_at
) on public.letters to authenticated;
grant insert (
  couple_space_id,
  created_by,
  title,
  category,
  envelope_color,
  content,
  unlock_date
) on public.letters to authenticated;
grant update (
  title,
  category,
  envelope_color,
  content
) on public.letters to authenticated;
grant delete on public.letters to authenticated;

-- letter_attachments: no UPDATE policy exists; SELECT enforces unlock_date via RLS
revoke all on public.letter_attachments from public, anon, authenticated;
grant select, insert, delete on public.letter_attachments to authenticated;

-- quiz_sessions: read + start session only; scores/completion updated via finalize_quiz_session RPC
revoke all on public.quiz_sessions from public, anon, authenticated;
grant select on public.quiz_sessions to authenticated;
grant insert (
  quiz_id,
  couple_space_id,
  started_by,
  status,
  total_questions
) on public.quiz_sessions to authenticated;

-- quiz_answers: read/insert/upsert own answers (RLS enforces user_id = auth.uid()); no DELETE
revoke all on public.quiz_answers from public, anon, authenticated;
grant select, insert, update on public.quiz_answers to authenticated;

-- user_notifications: read own, insert for self/couple member, update `is_read` only; no DELETE
revoke all on public.user_notifications from public, anon, authenticated;
grant select on public.user_notifications to authenticated;
grant insert (
  user_id,
  couple_space_id,
  type,
  title,
  body,
  link
) on public.user_notifications to authenticated;
grant update (is_read) on public.user_notifications to authenticated;

-- -----------------------------------------------------------------------------
-- 2. Append-Only Collaborative Tables (matching RLS: SELECT + INSERT only)
-- -----------------------------------------------------------------------------
revoke all on public.date_messages from public, anon, authenticated;
grant select, insert on public.date_messages to authenticated;

revoke all on public.date_reactions from public, anon, authenticated;
grant select, insert on public.date_reactions to authenticated;

-- -----------------------------------------------------------------------------
-- 3. Couple-Member Full-CRUD Content Tables (matching RLS policies)
-- -----------------------------------------------------------------------------
revoke all on
  public.memories,
  public.memory_photos,
  public.journey_locations,
  public.journey_milestones,
  public.date_rooms,
  public.date_ideas,
  public.date_plans,
  public.date_checklist_items,
  public.quizzes,
  public.quiz_questions,
  public.quiz_options
from public, anon, authenticated;

grant select, insert, update, delete on
  public.memories,
  public.memory_photos,
  public.journey_locations,
  public.journey_milestones,
  public.date_rooms,
  public.date_ideas,
  public.date_plans,
  public.date_checklist_items,
  public.quizzes,
  public.quiz_questions,
  public.quiz_options
to authenticated;
