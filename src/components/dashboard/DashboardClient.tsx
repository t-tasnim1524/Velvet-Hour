'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Plus,
  BookOpen,
  Mail,
  Compass,
  MapPin,
  Heart,
  Film,
  HelpCircle,
  Calendar,
  Sparkles,
  CheckCircle2,
  Settings,
  UserPlus,
  Copy,
  Share2,
  X,
  Hourglass,
  NotebookPen,
  Building2,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import {
  calculateRelationshipStats,
  formatOrdinal,
  formatRelativeTime,
} from '@/lib/date-utils';
import { formatEventInTimezone } from '@/lib/timezone';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { RevealSection } from '@/components/ui/RevealSection';
import type {
  CoupleSpace,
  DateIdea,
  JourneyLocation,
  JourneyMilestone,
  LetterMetadata,
  Memory,
  QuizSession,
  SharedCalendarEvent,
} from '@/types/database';

export interface DashboardActivityItem {
  id: string;
  kind: 'memory' | 'letter' | 'quiz' | 'journey';
  label: string;
  timestamp: string;
}

export interface DashboardData {
  space: CoupleSpace;
  partnerConnected: boolean;
  memoryCount: number;
  recentMemories: Memory[];
  unopenedLettersCount: number;
  lockedLettersCount: number;
  nextUnlockedLetter: LetterMetadata | null;
  locationsCount: number;
  recentLocations: JourneyLocation[];
  latestMilestone: JourneyMilestone | null;
  latestIdea: DateIdea | null;
  latestCompletedQuiz: QuizSession | null;
  latestQuizTitle: string | null;
  activities: DashboardActivityItem[];
  upcomingEvents?: SharedCalendarEvent[];
}

function formatCoupleDisplayName(name: string): string {
  return name
    .trim()
    .replace(/\S+/g, (word) => {
      if (word === word.toUpperCase() || word === word.toLowerCase()) {
        return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
      }
      return word;
    });
}

function CoupleHeroAvatar({
  src,
  name,
}: {
  src: string | null;
  name: string;
}) {
  if (src) {
    return (
      <img
        src={src}
        alt={`${name} portrait`}
        className="w-full h-full object-cover"
      />
    );
  }
  return (
    <div className="w-full h-full bg-burgundy flex items-center justify-center font-headline text-headline-md text-soft-ivory">
      {name.trim().charAt(0).toUpperCase() || '♡'}
    </div>
  );
}

export function DashboardClient({
  initialData,
}: {
  initialData: DashboardData;
}) {
  const { toast } = useToast();
  const [data, setData] = useState<DashboardData>(initialData);
  const [newInvite, setNewInvite] = useState<{
    invite_token: string;
    invite_code: string;
    expires_at?: string;
  } | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || data.partnerConnected) return;
    try {
      const raw = sessionStorage.getItem('vh_new_invite');
      if (raw) {
        setNewInvite(JSON.parse(raw));
      }
    } catch {
      // ignore storage errors
    }
  }, [data.partnerConnected]);

  function dismissNewInvite() {
    setNewInvite(null);
    if (typeof window !== 'undefined') {
      sessionStorage.removeItem('vh_new_invite');
    }
  }

  const newInviteUrl =
    newInvite && typeof window !== 'undefined'
      ? `${window.location.origin}/invite/${newInvite.invite_token}`
      : '';

  const stats = useMemo(
    () => calculateRelationshipStats(data.space.relationship_start_date),
    [data.space.relationship_start_date]
  );

  // Realtime listener for Couple Space updates and live member join
  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    const supabase = createClient();

    const channel = supabase
      .channel(`dashboard-${data.space.id}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'couple_spaces',
          filter: `id=eq.${data.space.id}`,
        },
        (payload) => {
          const updated = payload.new as CoupleSpace;
          setData((prev) => ({
            ...prev,
            space: {
              ...prev.space,
              ...updated,
              partner1_avatar_url: prev.space.partner1_avatar_url,
              partner2_avatar_url: prev.space.partner2_avatar_url,
            },
          }));
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'couple_members',
          filter: `couple_space_id=eq.${data.space.id}`,
        },
        () => {
          setData((prev) => ({ ...prev, partnerConnected: true }));
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [data.space.id]);

  const latestMemory = data.recentMemories[0] ?? null;
  const polaroidOne = data.recentMemories[0];
  const polaroidTwo = data.recentMemories[1];

  return (
    <div className="flex flex-col gap-8">
      {/* TOP COUPLE HERO BANNER (Primary Burgundy Brand Anchor) */}
      <RevealSection>
      <section
        aria-label="Couple welcome"
        className="relative rounded-xl overflow-hidden border border-champagne/50 bg-gradient-to-r from-deep-burgundy via-burgundy to-dark-wine p-gutter-lg md:p-gutter-xl shadow-xl shadow-deep-burgundy/20 text-warm-ivory"
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="flex flex-col sm:flex-row sm:items-center gap-5 min-w-0">
            <div className="flex -space-x-3 shrink-0">
              <div className="w-16 h-16 rounded-full overflow-hidden border-2 border-champagne shadow-lg shadow-dark-wine/40">
                <CoupleHeroAvatar
                  src={data.space.partner1_avatar_url}
                  name={data.space.partner1_name}
                />
              </div>
              <div className="w-16 h-16 rounded-full overflow-hidden border-2 border-champagne shadow-lg shadow-dark-wine/40">
                <CoupleHeroAvatar
                  src={data.space.partner2_avatar_url}
                  name={data.space.partner2_name}
                />
              </div>
            </div>

            <div className="flex flex-col gap-1.5 min-w-0">
              <span className="font-quote italic text-quote-md text-champagne">
                Welcome to Velvet Hour.
              </span>
              <h1 className="font-display text-headline-lg-mobile md:text-headline-lg text-soft-ivory break-words">
                {formatCoupleDisplayName(data.space.partner1_name)}{' '}
                <span aria-hidden="true" className="text-champagne">
                  ♡
                </span>{' '}
                {formatCoupleDisplayName(data.space.partner2_name)}
              </h1>
              <p className="font-body text-body-sm text-warm-ivory/85">
                Since {stats.formattedStartDate}
              </p>
              <div className="pt-2">
                <Link
                  href="/memories?new=1"
                  className="inline-flex items-center justify-center gap-2 rounded-full bg-primary px-5 py-2.5 text-on-primary border border-soft-ivory shadow-md transition-[background-color,filter] duration-100 hover:bg-warm-cream active:brightness-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-ivory"
                >
                  <Plus className="w-[18px] h-[18px]" aria-hidden="true" />
                  <span className="font-label text-label-lg font-semibold">
                    Add Memory
                  </span>
                </Link>
              </div>
            </div>
          </div>

          {/* Love-Shape Relationship Day Counter */}
          <div className="flex justify-center md:justify-end shrink-0">
            <div
              className="relative w-44 h-40 sm:w-48 sm:h-44 flex flex-col items-center justify-center text-center select-none"
              aria-label={`Together for ${stats.totalDays.toLocaleString()} days (${stats.years}y ${stats.months}m)`}
            >
              <svg
                viewBox="0 0 200 180"
                className="absolute inset-0 w-full h-full drop-shadow-[0_10px_22px_rgba(30,2,6,0.55)]"
                aria-hidden="true"
              >
                <defs>
                  <radialGradient id="vhHeartFill" cx="50%" cy="38%" r="65%">
                    <stop offset="0%" stopColor="#8D1E26" />
                    <stop offset="60%" stopColor="#5D0E12" />
                    <stop offset="100%" stopColor="#380508" />
                  </radialGradient>
                </defs>
                <path
                  d="M100 167 C96 164 20 112 20 58 C20 29 43 10 69 10 C85 10 95 19 100 29 C105 19 115 10 131 10 C157 10 180 29 180 58 C180 112 104 164 100 167 Z"
                  fill="url(#vhHeartFill)"
                  stroke="#D8B98B"
                  strokeWidth="3.5"
                />
                <path
                  d="M100 157 C96 154 29 107 29 59 C29 35 48 19 69 19 C83 19 94 28 100 39 C106 28 117 19 131 19 C152 19 171 35 171 59 C171 107 104 154 100 157 Z"
                  fill="none"
                  stroke="#D8B98B"
                  strokeOpacity="0.35"
                  strokeWidth="1.2"
                />
              </svg>
              <div className="relative z-10 flex flex-col items-center justify-center -mt-2 px-4">
                <span className="font-display text-3xl sm:text-4xl font-bold text-soft-ivory tabular-nums leading-none">
                  {stats.totalDays.toLocaleString()}
                </span>
                <span className="font-label text-[11px] uppercase tracking-[0.18em] text-champagne mt-1">
                  Days Together
                </span>
                <span className="font-body text-xs text-warm-cream/90 mt-0.5 tabular-nums">
                  {stats.years}y {stats.months}m
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>
      </RevealSection>

      {newInvite && !data.partnerConnected && (
        <section
          aria-label="Invite your partner"
          className="rounded-xl bg-sage/15 backdrop-blur-md border border-sage/50 p-5 sm:p-6 shadow-md flex flex-col gap-4"
        >
          <div className="flex items-start justify-between gap-4">
            <div>
              <span className="font-label text-label-sm text-sage-accent uppercase tracking-widest">
                Couple Space Created
              </span>
              <h2 className="font-headline text-headline-md text-heading">
                Your little world is waiting for two.
              </h2>
              <p className="font-body text-body-sm text-on-surface-variant mt-0.5">
                Explore your sanctuary anytime, or share this private single-use
                link or invite code when your partner is ready.
              </p>
            </div>
            <button
              type="button"
              aria-label="Dismiss invitation banner"
              onClick={dismissNewInvite}
              className="p-1.5 rounded-full text-on-surface-muted hover:text-heading hover:bg-surface-container-high"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <input
              readOnly
              value={newInviteUrl}
              className="flex-1 min-w-0 w-full rounded-lg bg-input-surface border border-outline-variant px-3.5 py-2 text-body-sm text-on-surface font-mono select-all"
            />
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                icon={<Copy className="w-4 h-4" />}
                onClick={async () => {
                  await navigator.clipboard.writeText(newInviteUrl);
                  toast('Invitation link copied!', 'success');
                }}
              >
                Copy Link
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                icon={<Copy className="w-4 h-4" />}
                onClick={async () => {
                  await navigator.clipboard.writeText(newInvite.invite_code);
                  toast(`Invite code ${newInvite.invite_code} copied!`, 'success');
                }}
              >
                Code: {newInvite.invite_code}
              </Button>
              {typeof navigator !== 'undefined' && 'share' in navigator && (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  icon={<Share2 className="w-4 h-4" />}
                  onClick={() =>
                    navigator.share({
                      title: 'Join our Velvet Hour Couple Space',
                      url: newInviteUrl,
                    })
                  }
                >
                  Share
                </Button>
              )}
            </div>
          </div>
        </section>
      )}

      {/* DASHBOARD 2-COLUMN EDITORIAL GRID */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-8 items-start">
        {/* LEFT / MAIN CONTENT CARDS */}
        <div className="xl:col-span-8 grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
          {/* A. OUR MEMORY BOOK */}
          <article className="md:col-span-2 rounded-lg bg-surface-container border border-champagne/40 p-gutter-lg shadow-lg shadow-deep-burgundy/10 flex flex-col justify-between gap-5">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-center">
              <div className="sm:col-span-7 flex flex-col gap-3">
                <header className="flex items-center justify-between">
                  <div>
                    <h2 className="font-headline text-headline-md text-heading">
                      Our Memory Book
                    </h2>
                    <p className="font-body text-body-sm text-gold-accent tabular-nums">
                      {data.memoryCount}{' '}
                      {data.memoryCount === 1
                        ? 'preserved memory'
                        : 'preserved memories'}
                    </p>
                  </div>
                  <BookOpen
                    className="w-[22px] h-[22px] text-gold-accent"
                    aria-hidden="true"
                  />
                </header>
                {latestMemory ? (
                  <p className="font-body text-body-md text-on-surface-variant text-pretty">
                    Recent:{' '}
                    <strong className="font-medium text-heading">
                      {latestMemory.title}
                    </strong>
                    {latestMemory.caption || latestMemory.description
                      ? ` — ${latestMemory.caption || latestMemory.description}`
                      : ''}
                  </p>
                ) : (
                  <p className="font-body text-body-md text-on-surface-variant">
                    Your digital scrapbook pages are ready. Add your first
                    Polaroid and handwritten caption together.
                  </p>
                )}
              </div>

              <div className="sm:col-span-5 grid grid-cols-2 gap-3">
                {polaroidOne ? (
                  <figure className="bg-soft-ivory border border-champagne/40 p-1.5 pb-3 rounded-sm shadow-md -rotate-2">
                    {polaroidOne.photos?.[0]?.signed_url ? (
                      <img
                        src={polaroidOne.photos[0].signed_url}
                        alt={polaroidOne.title}
                        className="w-full h-24 object-cover rounded-sm"
                      />
                    ) : (
                      <div className="w-full h-24 rounded-sm bg-deep-burgundy/10 flex items-center justify-center text-deep-burgundy">
                        <BookOpen className="w-6 h-6" />
                      </div>
                    )}
                    <figcaption className="font-quote italic text-label-sm text-deep-burgundy text-center pt-1 truncate">
                      {polaroidOne.location || polaroidOne.title}
                    </figcaption>
                  </figure>
                ) : (
                  <div className="bg-soft-ivory border border-champagne/40 p-1.5 pb-3 rounded-sm shadow-md -rotate-2">
                    <div className="w-full h-24 rounded-sm bg-sage/15 border border-dashed border-sage/45 flex items-center justify-center text-sage-accent">
                      <Plus className="w-5 h-5" />
                    </div>
                    <p className="font-quote italic text-label-sm text-deep-burgundy/80 text-center pt-1">
                      First Memory
                    </p>
                  </div>
                )}

                {polaroidTwo ? (
                  <figure className="bg-soft-ivory border border-champagne/40 p-1.5 pb-3 rounded-sm shadow-md rotate-2">
                    {polaroidTwo.photos?.[0]?.signed_url ? (
                      <img
                        src={polaroidTwo.photos[0].signed_url}
                        alt={polaroidTwo.title}
                        className="w-full h-24 object-cover rounded-sm"
                      />
                    ) : (
                      <div className="w-full h-24 rounded-sm bg-deep-burgundy/10 flex items-center justify-center text-deep-burgundy">
                        <Heart className="w-6 h-6" />
                      </div>
                    )}
                    <figcaption className="font-quote italic text-label-sm text-deep-burgundy text-center pt-1 truncate">
                      {polaroidTwo.location || polaroidTwo.title}
                    </figcaption>
                  </figure>
                ) : (
                  <div className="bg-soft-ivory border border-champagne/40 p-1.5 pb-3 rounded-sm shadow-md rotate-2">
                    <div className="w-full h-24 rounded-sm bg-dusty-rose/15 border border-dashed border-dusty-rose/50 flex items-center justify-center text-rose-accent">
                      <Heart className="w-5 h-5" />
                    </div>
                    <p className="font-quote italic text-label-sm text-deep-burgundy/80 text-center pt-1">
                      Next Chapter
                    </p>
                  </div>
                )}
              </div>
            </div>

            <footer className="pt-3 border-t border-outline-variant/60 flex items-center justify-between">
              <span className="font-quote italic text-quote-md text-rose-accent">
                {latestMemory
                  ? `Updated ${formatRelativeTime(latestMemory.updated_at)}`
                  : 'Waiting for Chapter I'}
              </span>
              <Link
                href="/memories"
                className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-deep-burgundy to-burgundy px-5 py-2 text-warm-ivory border border-champagne/55 font-label text-label-lg hover:border-champagne transition-colors duration-state-change"
              >
                <span>Open Book</span>
              </Link>
            </footer>
          </article>

          {/* B. OPEN WHEN... (Romantic Dusty Rose Accent) */}
          <article className="rounded-lg bg-surface-container border border-champagne/40 p-gutter-lg shadow-lg shadow-deep-burgundy/10 flex flex-col justify-between gap-5 h-full">
            <div className="flex flex-col gap-3">
              <header className="flex items-center justify-between">
                <div>
                  <h2 className="font-headline text-headline-md text-heading">
                    Open When...
                  </h2>
                  <p className="font-body text-body-sm text-gold-accent tabular-nums">
                    {data.unopenedLettersCount} unopened{' '}
                    {data.unopenedLettersCount === 1 ? 'letter' : 'letters'}
                  </p>
                </div>
                <Mail className="w-[22px] h-[22px] text-rose-accent" aria-hidden="true" />
              </header>

              <div className="w-full h-36 rounded bg-warm-cream border border-champagne/45 flex flex-col items-center justify-center p-4 relative overflow-hidden">
                <div className="w-12 h-12 rounded-full bg-deep-burgundy border-2 border-champagne shadow-lg flex items-center justify-center text-champagne">
                  <Heart className="w-5 h-5 fill-current" />
                </div>
                <span className="font-quote italic text-body-md text-deep-burgundy mt-2 text-center">
                  {data.nextUnlockedLetter
                    ? data.nextUnlockedLetter.title
                    : 'Wax-sealed digital envelopes'}
                </span>
              </div>

              <p className="font-body text-body-md text-on-surface-variant text-pretty">
                {data.nextUnlockedLetter ? (
                  <>
                    Ready to read:{' '}
                    <span className="text-heading font-medium">
                      “{data.nextUnlockedLetter.title}”
                    </span>
                  </>
                ) : (
                  'Seal a heartfelt letter or voice note for a future milestone.'
                )}
              </p>
            </div>

            <footer className="pt-3 border-t border-outline-variant/60 flex items-center justify-between">
              <span className="font-label text-label-sm text-rose-accent tabular-nums">
                {data.lockedLettersCount} date-locked
              </span>
              <Link
                href="/letters"
                className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-deep-burgundy to-burgundy px-4 py-2 text-warm-ivory border border-champagne/55 font-label text-label-lg hover:border-champagne transition-colors duration-state-change"
              >
                <span>Open Letters</span>
              </Link>
            </footer>
          </article>

          {/* C. OUR JOURNEY (Muted Teal Contrast Block) */}
          <article className="rounded-lg bg-surface-container border border-champagne/40 p-gutter-lg shadow-lg shadow-deep-burgundy/10 flex flex-col justify-between gap-5 h-full">
            <div className="flex flex-col gap-3">
              <header className="flex items-center justify-between">
                <div>
                  <h2 className="font-headline text-headline-md text-heading">
                    Our Journey
                  </h2>
                  <p className="font-body text-body-sm text-sage-accent tabular-nums">
                    {data.locationsCount} pinned{' '}
                    {data.locationsCount === 1 ? 'place' : 'places'}
                  </p>
                </div>
                <Compass
                  className="w-[22px] h-[22px] text-champagne"
                  aria-hidden="true"
                />
              </header>

              <div className="w-full h-36 rounded bg-muted-teal border border-champagne/40 relative overflow-hidden flex items-center justify-center p-4">
                {data.recentLocations.length >= 2 ? (
                  <div className="flex items-center gap-5">
                    <div className="flex flex-col items-center gap-1 max-w-[100px]">
                      <MapPin className="w-6 h-6 text-champagne" />
                      <span className="font-label text-label-sm text-warm-ivory truncate w-full text-center">
                        {data.recentLocations[1].title}
                      </span>
                    </div>
                    <div className="w-12 h-px border-t border-dashed border-champagne/60" />
                    <div className="flex flex-col items-center gap-1 max-w-[100px]">
                      <Heart className="w-6 h-6 text-dusty-rose" />
                      <span className="font-label text-label-sm text-warm-ivory truncate w-full text-center">
                        {data.recentLocations[0].title}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-1 text-center">
                    <MapPin className="w-7 h-7 text-champagne" />
                    <span className="font-quote italic text-body-md text-warm-ivory">
                      {data.recentLocations[0]?.title ||
                        'Pin your first café, city, or trip'}
                    </span>
                  </div>
                )}
              </div>

              <p className="font-body text-body-md text-on-surface-variant text-pretty">
                {data.latestMilestone ? (
                  <>
                    Latest milestone:{' '}
                    <span className="text-heading font-medium">
                      {data.latestMilestone.title}
                    </span>
                    .
                  </>
                ) : (
                  'Plot special places and timeline milestones on your couple map.'
                )}
              </p>
            </div>

            <footer className="pt-3 border-t border-outline-variant/60 flex items-center justify-between gap-2">
              <span className="font-label text-label-sm text-sage-accent">
                Map &amp; Timeline
              </span>
              <Link
                href="/journey"
                className="inline-flex items-center gap-1.5 rounded-full bg-muted-teal px-4 py-2 text-warm-ivory border border-champagne/45 font-label text-label-lg hover:border-champagne transition-colors duration-state-change shrink-0"
              >
                <span>Explore Map</span>
              </Link>
            </footer>
          </article>

          {/* D. VIRTUAL DATE NIGHT */}
          <article className="rounded-lg bg-surface-container border border-champagne/40 p-gutter-lg shadow-lg shadow-deep-burgundy/10 flex flex-col justify-between gap-5 h-full">
            <div className="flex flex-col gap-3">
              <header className="flex items-center justify-between">
                <div>
                  <h2 className="font-headline text-headline-md text-heading">
                    Date Night
                  </h2>
                  <p className="font-body text-body-sm text-gold-accent">
                    Movie night, games &amp; wheel
                  </p>
                </div>
                <Film className="w-[22px] h-[22px] text-gold-accent" aria-hidden="true" />
              </header>

              <div className="w-full h-36 rounded bg-gradient-to-br from-midnight-plum via-[#2B151E] to-oxblood border border-champagne/40 flex flex-col items-center justify-center gap-2 p-4 text-center">
                <Sparkles className="w-7 h-7 text-champagne" />
                <span className="font-quote italic text-quote-md text-soft-ivory">
                  {data.latestIdea?.title || 'Watch a movie together.'}
                </span>
              </div>

              <p className="font-body text-body-md text-on-surface-variant text-pretty">
                Watch synchronized YouTube films, spin the date-idea wheel,
                doodle together, or plan your next evening.
              </p>
            </div>

            <footer className="pt-3 border-t border-outline-variant/60 flex items-center justify-between">
              <span className="font-label text-label-sm text-sage-accent">
                {data.partnerConnected ? 'Shared space ready' : 'Invite pending'}
              </span>
              <Link
                href="/date-night"
                className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-deep-burgundy to-burgundy px-4 py-2 text-warm-ivory border border-champagne/55 font-label text-label-lg hover:border-champagne transition-colors duration-state-change"
              >
                <span>Start a Date</span>
              </Link>
            </footer>
          </article>

          {/* E. QUIZ ZONE */}
          <article className="rounded-lg bg-surface-container border border-champagne/40 p-gutter-lg shadow-lg shadow-deep-burgundy/10 flex flex-col justify-between gap-5 h-full">
            <div className="flex flex-col gap-3">
              <header className="flex items-center justify-between">
                <div>
                  <h2 className="font-headline text-headline-md text-heading">
                    Quiz Zone
                  </h2>
                  <p className="font-body text-body-sm text-rose-accent tabular-nums">
                    {data.latestCompletedQuiz
                      ? `${data.latestCompletedQuiz.compatibility_percentage}% Compatibility`
                      : 'Ready for your first quiz'}
                  </p>
                </div>
                <HelpCircle
                  className="w-[22px] h-[22px] text-rose-accent"
                  aria-hidden="true"
                />
              </header>

              <div className="w-full h-36 rounded bg-gradient-to-br from-deep-burgundy to-burgundy border border-champagne/45 flex flex-col items-center justify-center gap-1 p-4 text-center">
                <span className="font-display text-display-md-mobile md:text-display-md text-champagne tabular-nums">
                  {data.latestCompletedQuiz
                    ? `${data.latestCompletedQuiz.compatibility_percentage}%`
                    : '—'}
                </span>
                <span className="font-quote italic text-quote-md text-warm-ivory truncate max-w-full">
                  {data.latestQuizTitle
                    ? `“${data.latestQuizTitle}”`
                    : '“How Well Do You Know Me?”'}
                </span>
              </div>

              <p className="font-body text-body-md text-on-surface-variant text-pretty">
                {data.latestCompletedQuiz
                  ? `You matched ${data.latestCompletedQuiz.matching_answers} out of ${data.latestCompletedQuiz.total_questions} answers in your latest session.`
                  : 'Play romantic couple quizzes together and compare your real scores.'}
              </p>
            </div>

            <footer className="pt-3 border-t border-outline-variant/60 flex items-center justify-between">
              <span className="font-label text-label-sm text-rose-accent">
                5 categories
              </span>
              <Link
                href="/quiz-zone"
                className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-deep-burgundy to-burgundy px-4 py-2 text-warm-ivory border border-champagne/55 font-label text-label-lg hover:border-champagne transition-colors duration-state-change"
              >
                <span>Play Quiz</span>
              </Link>
            </footer>
          </article>
        </div>

        {/* RIGHT-SIDE WIDGETS */}
        <aside className="xl:col-span-4 flex flex-col gap-6">
          {/* Quick Actions Widget */}
          <section className="rounded-lg bg-surface-container border border-champagne/40 p-gutter-lg shadow-lg shadow-deep-burgundy/10 flex flex-col gap-4">
            <h2 className="font-headline text-headline-md text-heading">
              Quick Actions
            </h2>
            <div className="grid grid-cols-2 gap-3">
              <Link
                href="/memories?new=1"
                className="flex flex-col items-start gap-2 rounded bg-surface-container-low border border-outline-variant p-3 hover:border-champagne transition-colors duration-state-change"
              >
                <BookOpen className="w-5 h-5 text-gold-accent" />
                <span className="font-label text-label-md text-heading">
                  New Memory
                </span>
              </Link>
              <Link
                href="/letters?compose=1"
                className="flex flex-col items-start gap-2 rounded bg-surface-container-low border border-outline-variant p-3 hover:border-dusty-rose transition-colors duration-state-change"
              >
                <Mail className="w-5 h-5 text-rose-accent" />
                <span className="font-label text-label-md text-heading">
                  Write Letter
                </span>
              </Link>
              <Link
                href="/date-night?tab=planner"
                className="flex flex-col items-start gap-2 rounded bg-surface-container-low border border-outline-variant p-3 hover:border-sage transition-colors duration-state-change"
              >
                <Calendar className="w-5 h-5 text-sage-accent" />
                <span className="font-label text-label-md text-heading">
                  Plan Date
                </span>
              </Link>
              <Link
                href="/journey?new=1"
                className="flex flex-col items-start gap-2 rounded bg-surface-container-low border border-outline-variant p-3 hover:border-muted-teal transition-colors duration-state-change"
              >
                <MapPin className="w-5 h-5 text-champagne" />
                <span className="font-label text-label-md text-heading">
                  Pin Place
                </span>
              </Link>
              <Link
                href="/virtual-touch"
                className="flex flex-col items-start gap-2 rounded bg-surface-container-low border border-outline-variant p-3 hover:border-rose-accent transition-colors duration-state-change"
              >
                <Heart className="w-5 h-5 text-rose-accent" />
                <span className="font-label text-label-md text-heading">
                  Virtual Touch
                </span>
              </Link>
              <Link
                href="/day-in-my-life"
                className="flex flex-col items-start gap-2 rounded bg-surface-container-low border border-outline-variant p-3 hover:border-champagne transition-colors duration-state-change"
              >
                <NotebookPen className="w-5 h-5 text-champagne" />
                <span className="font-label text-label-md text-heading">
                  Day in My Life
                </span>
              </Link>
              <Link
                href="/future-home"
                className="flex flex-col items-start gap-2 rounded bg-surface-container-low border border-outline-variant p-3 hover:border-sage transition-colors duration-state-change"
              >
                <Building2 className="w-5 h-5 text-sage-accent" />
                <span className="font-label text-label-md text-heading">
                  Future Home
                </span>
              </Link>
              <Link
                href="/time-capsule"
                className="flex flex-col items-start gap-2 rounded bg-surface-container-low border border-outline-variant p-3 hover:border-champagne transition-colors duration-state-change"
              >
                <Hourglass className="w-5 h-5 text-gold-accent" />
                <span className="font-label text-label-md text-heading">
                  Time Capsule
                </span>
              </Link>
            </div>
          </section>

          {/* Upcoming Shared Calendar Events Widget */}
          <section className="rounded-lg bg-surface-container border border-champagne/40 p-gutter-lg shadow-lg shadow-deep-burgundy/10 flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-headline text-headline-md text-heading">
                Upcoming Shared Events
              </h2>
              <Link
                href="/calendar"
                className="font-label text-label-sm text-champagne hover:underline shrink-0"
              >
                Open Calendar →
              </Link>
            </div>
            {!data.upcomingEvents || data.upcomingEvents.length === 0 ? (
              <p className="font-body text-body-sm text-on-surface-muted">
                No upcoming shared dates yet. Add video calls, birthdays, or anniversaries to sync across Dhaka &amp; Malta.
              </p>
            ) : (
              <ul className="flex flex-col gap-3">
                {data.upcomingEvents.map((ev) => {
                  const dhaka = formatEventInTimezone(ev.starts_at, 'Asia/Dhaka');
                  const malta = formatEventInTimezone(ev.starts_at, 'Europe/Malta');
                  return (
                    <li
                      key={ev.id}
                      className="rounded-lg bg-surface-container-low border border-champagne/25 p-3 flex flex-col gap-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-headline text-body-md text-heading truncate">
                          {ev.title}
                        </span>
                        <span className="rounded-full bg-velvet-red/70 px-2 py-0.5 font-label text-[10px] text-soft-ivory shrink-0">
                          {ev.category}
                        </span>
                      </div>
                      <span className="font-body text-xs text-champagne">
                        Dhaka: {dhaka.shortDateLabel} {dhaka.timeLabel}
                      </span>
                      <span className="font-body text-xs text-sage-accent">
                        Malta ({malta.zoneName}): {malta.shortDateLabel} {malta.timeLabel}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Upcoming Anniversary Widget (Muted Teal Contrast Card) */}
          <section className="rounded-lg bg-muted-teal border border-champagne/45 p-gutter-lg shadow-lg shadow-muted-teal/25 flex flex-col gap-4 text-warm-ivory">
            <div className="flex items-center justify-between">
              <span className="font-label text-label-sm text-champagne uppercase tracking-widest">
                Upcoming Anniversary
              </span>
              <Sparkles className="w-5 h-5 text-champagne" aria-hidden="true" />
            </div>
            <h3 className="font-headline text-headline-md text-soft-ivory">
              {formatOrdinal(stats.nextAnniversaryNumber)} Year Together
            </h3>
            <p className="font-body text-body-sm text-warm-ivory/90 tabular-nums">
              {stats.formattedNextAnniversary} • {stats.daysUntilAnniversary}{' '}
              {stats.daysUntilAnniversary === 1 ? 'day' : 'days'} away
            </p>
            <div className="pt-2 border-t border-champagne/25 flex items-center justify-between gap-2">
              <span className="font-quote italic text-quote-md text-champagne">
                Countdown
              </span>
              <Link
                href="/date-night?tab=planner"
                className="font-label text-label-md text-warm-ivory hover:text-champagne transition-colors shrink-0"
              >
                Plan Date →
              </Link>
            </div>
          </section>

          {/* Recent Activities Widget */}
          <section className="rounded-lg bg-surface-container border border-champagne/40 p-gutter-lg shadow-lg shadow-deep-burgundy/10 flex flex-col gap-4">
            <h2 className="font-headline text-headline-md text-heading">
              Recent Activities
            </h2>
            {data.activities.length === 0 ? (
              <p className="font-body text-body-sm text-on-surface-muted">
                Your shared timeline will light up as you add memories, seal
                letters, or play quizzes.
              </p>
            ) : (
              <ul className="flex flex-col gap-3">
                {data.activities.map((item) => (
                  <li key={item.id} className="flex items-start gap-3">
                    {item.kind === 'memory' && (
                      <BookOpen className="w-[18px] h-[18px] text-gold-accent shrink-0 mt-0.5" />
                    )}
                    {item.kind === 'letter' && (
                      <Mail className="w-[18px] h-[18px] text-rose-accent shrink-0 mt-0.5" />
                    )}
                    {item.kind === 'quiz' && (
                      <CheckCircle2 className="w-[18px] h-[18px] text-sage-accent shrink-0 mt-0.5" />
                    )}
                    {item.kind === 'journey' && (
                      <MapPin className="w-[18px] h-[18px] text-champagne shrink-0 mt-0.5" />
                    )}
                    <div className="flex flex-col">
                      <span className="font-body text-body-sm text-on-surface">
                        {item.label}
                      </span>
                      <span className="font-label text-label-sm text-on-surface-muted">
                        {formatRelativeTime(item.timestamp)}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Couple Settings & Invite Partner Card */}
          <section className="rounded-lg bg-surface-container border border-champagne/40 p-gutter-lg shadow-lg shadow-deep-burgundy/10 flex flex-col gap-4">
            <h2 className="font-headline text-headline-md text-heading">
              Couple Space
            </h2>
            <p className="font-body text-body-sm text-on-surface-variant">
              {data.partnerConnected
                ? 'Both partners are connected. Manage your shared theme, privacy, or details anytime.'
                : 'Waiting for your partner to accept their secret invite link and join your sanctuary.'}
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              <Link
                href="/settings"
                className="inline-flex items-center gap-1.5 rounded-full bg-surface-container-low border border-outline-variant px-4 py-1.5 font-label text-label-md text-heading hover:border-champagne transition-colors"
              >
                <Settings className="w-4 h-4" />
                <span>Couple Settings</span>
              </Link>
              <Link
                href="/our-space?tab=invite"
                className="inline-flex items-center gap-1.5 rounded-full bg-sage/15 border border-sage/45 px-4 py-1.5 font-label text-label-md text-sage-accent hover:border-sage transition-colors"
              >
                <UserPlus className="w-4 h-4" />
                <span>Invite Partner</span>
              </Link>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
