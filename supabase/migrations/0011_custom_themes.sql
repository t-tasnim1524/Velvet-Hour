-- =============================================================================
-- Velvet Hour: Expand Custom Theme Options (15 Curated Image Palettes)
-- Do NOT execute automatically. Review & run in Supabase SQL Editor.
-- =============================================================================

alter table public.couple_spaces
  drop constraint if exists couple_spaces_theme_check;

alter table public.couple_spaces
  add constraint couple_spaces_theme_check check (
    theme in (
      'deep-burgundy',
      'wine-red',
      'dusty-rose',
      'champagne',
      'midnight-burgundy',
      'french-wine-butter',
      'sunlit-olive-yellow',
      'cherry-amour-blue',
      'mint-aubergine',
      'flame-saffron',
      'underwater-lotus',
      'flamingo-lagoon',
      'coastal-surf-coral',
      'coral-reef-abyss',
      'ocean-blossom',
      'luminous-poppies',
      'rosy-lagoon',
      'tulip-creamy-sand',
      'santorini-aegean',
      'amarillo-lavanda'
    )
  );
