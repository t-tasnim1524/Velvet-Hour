-- =============================================================================
-- Velvet Hour — Idempotent Patch: Include `extensions` schema in search_path
-- for RPC functions that call pgcrypto's digest() and gen_random_bytes().
-- Safe to run on an already-deployed database without rerunning prior migrations.
-- =============================================================================

create extension if not exists pgcrypto;

alter function public.create_couple_space(text, text, date, text, text, text)
  set search_path = public, extensions;

alter function public.regenerate_couple_invitation()
  set search_path = public, extensions;

alter function public.preview_couple_invitation(text, text)
  set search_path = public, extensions;

alter function public.accept_couple_invitation(text, text)
  set search_path = public, extensions;
