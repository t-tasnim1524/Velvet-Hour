'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  Globe2,
  Heart,
  Pencil,
  Save,
  Sparkles,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import {
  getLocalDateString,
  isValidIanaTimezone,
  TIMEZONE_OPTIONS,
} from '@/lib/timezone';
import type { DailyLifeEntry, PartnerRole } from '@/types/database';

interface DayInMyLifeClientProps {
  spaceId: string;
  userId: string;
  myRole: PartnerRole;
  partner1Name: string;
  partner2Name: string;
  savedTimezone: string | null;
  initialEntries: DailyLifeEntry[];
  migrationPending?: boolean;
}

function formatName(name: string): string {
  return name
    .trim()
    .replace(/\S+/g, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
}

function formatReadableDate(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map((n) => Number(n));
  if (!y || !m || !d) return dateStr;
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

export function DayInMyLifeClient({
  spaceId,
  userId,
  myRole,
  partner1Name,
  partner2Name,
  savedTimezone,
  initialEntries,
  migrationPending = false,
}: DayInMyLifeClientProps) {
  const { toast } = useToast();

  const myName = formatName(
    myRole === 'partner_1' ? partner1Name : partner2Name
  );
  const partnerName = formatName(
    myRole === 'partner_1' ? partner2Name : partner1Name
  );

  const [timezone, setTimezone] = useState<string>(() => {
    if (savedTimezone && isValidIanaTimezone(savedTimezone)) {
      return savedTimezone;
    }
    return 'Asia/Dhaka';
  });

  // Sync browser detected timezone cleanly on client mount if user hasn't explicitly configured one
  useEffect(() => {
    if (savedTimezone && isValidIanaTimezone(savedTimezone)) return;
    try {
      const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (detected && isValidIanaTimezone(detected)) {
        setTimezone(detected);
      }
    } catch {
      // keep default
    }
  }, [savedTimezone]);

  const localToday = useMemo(() => {
    try {
      return getLocalDateString(timezone);
    } catch {
      return getLocalDateString('Asia/Dhaka');
    }
  }, [timezone]);

  const [selectedDate, setSelectedDate] = useState<string>(localToday);
  const [entries, setEntries] = useState<DailyLifeEntry[]>(initialEntries);

  // Sync selected date if timezone initializes to localToday before edits
  const hasTouchedDateRef = React.useRef(false);
  useEffect(() => {
    if (!hasTouchedDateRef.current) {
      setSelectedDate(localToday);
    }
  }, [localToday]);

  // Exactly THREE prompt inputs (no extra questions/categories)
  const [bestThing, setBestThing] = useState('');
  const [worstThing, setWorstThing] = useState('');
  const [wantedToTell, setWantedToTell] = useState('');
  const [saving, setSaving] = useState(false);

  const myEntryForSelectedDate = useMemo(
    () =>
      entries.find(
        (e) => e.user_id === userId && e.entry_date === selectedDate
      ) ?? null,
    [entries, userId, selectedDate]
  );

  const partnerEntryForSelectedDate = useMemo(
    () =>
      entries.find(
        (e) => e.user_id !== userId && e.entry_date === selectedDate
      ) ?? null,
    [entries, userId, selectedDate]
  );

  useEffect(() => {
    if (myEntryForSelectedDate) {
      setBestThing(myEntryForSelectedDate.best_thing);
      setWorstThing(myEntryForSelectedDate.worst_thing);
      setWantedToTell(myEntryForSelectedDate.wanted_to_tell);
    } else {
      setBestThing('');
      setWorstThing('');
      setWantedToTell('');
    }
  }, [myEntryForSelectedDate, selectedDate]);

  // Realtime updates for shared daily journal
  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    const supabase = createClient();

    const channel = supabase
      .channel(`daily-life-${spaceId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'daily_life_entries',
          filter: `couple_space_id=eq.${spaceId}`,
        },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            const removedId = (payload.old as { id?: string })?.id;
            if (!removedId) return;
            setEntries((prev) => prev.filter((item) => item.id !== removedId));
            return;
          }
          const updated = payload.new as DailyLifeEntry;
          setEntries((prev) => {
            const idx = prev.findIndex((item) => item.id === updated.id);
            if (idx === -1) {
              return [updated, ...prev].sort((a, b) =>
                b.entry_date.localeCompare(a.entry_date)
              );
            }
            return prev.map((item) => (item.id === updated.id ? updated : item));
          });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [spaceId]);

  const timelineDates = useMemo(() => {
    const map = new Map<
      string,
      { date: string; mine?: DailyLifeEntry; partner?: DailyLifeEntry }
    >();
    for (const entry of entries) {
      const bucket = map.get(entry.entry_date) ?? { date: entry.entry_date };
      if (entry.user_id === userId) {
        bucket.mine = entry;
      } else {
        bucket.partner = entry;
      }
      map.set(entry.entry_date, bucket);
    }
    return Array.from(map.values()).sort((a, b) => b.date.localeCompare(a.date));
  }, [entries, userId]);

  function shiftSelectedDate(deltaDays: number) {
    hasTouchedDateRef.current = true;
    const [y, m, d] = selectedDate.split('-').map((n) => Number(n));
    const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
    setSelectedDate(dt.toISOString().slice(0, 10));
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;

    const cleanBest = bestThing.trim();
    const cleanWorst = worstThing.trim();
    const cleanTell = wantedToTell.trim();

    if (!cleanBest && !cleanWorst && !cleanTell) {
      toast(
        'Please write at least one of the three prompts before saving.',
        'error'
      );
      return;
    }

    setSaving(true);
    try {
      const res = await fetch('/api/day-in-my-life', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entryDate: selectedDate,
          authorTimezone: timezone,
          bestThing: cleanBest,
          worstThing: cleanWorst,
          wantedToTell: cleanTell,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Could not save your daily entry.', 'error');
        return;
      }
      const savedEntry = data.entry as DailyLifeEntry;
      setEntries((prev) => {
        const exists = prev.some((item) => item.id === savedEntry.id);
        if (!exists) {
          return [savedEntry, ...prev].sort((a, b) =>
            b.entry_date.localeCompare(a.entry_date)
          );
        }
        return prev.map((item) =>
          item.id === savedEntry.id ? savedEntry : item
        );
      });
      toast(
        data.updated
          ? `Updated your entry for ${formatReadableDate(selectedDate)} & notified ${partnerName}.`
          : `Saved your day & notified ${partnerName} ✍️`,
        'success'
      );
    } catch {
      toast('Unable to save entry. Please try again.', 'error');
    } finally {
      setSaving(false);
    }
  }

  const timezoneChoices = useMemo(() => {
    const hasCurrent = TIMEZONE_OPTIONS.some((o) => o.value === timezone);
    if (hasCurrent) return TIMEZONE_OPTIONS;
    return [
      { value: timezone, label: `${timezone} (Local)`, city: timezone },
      ...TIMEZONE_OPTIONS,
    ];
  }, [timezone]);

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <span className="font-label text-label-md text-gold-accent uppercase tracking-widest">
            Intimate Daily Journal
          </span>
          <h1 className="font-display text-headline-lg-mobile md:text-headline-lg text-heading">
            A Day in My Life
          </h1>
          <p className="font-quote italic text-quote-md text-on-surface-variant">
            Three honest reflections from today—shared privately between{' '}
            {myName} and {partnerName}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-2 rounded-xl bg-surface-container border border-champagne/35 px-3 py-2">
            <Globe2 className="w-4 h-4 text-champagne shrink-0" />
            <select
              aria-label="Your local timezone"
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="bg-transparent font-body text-body-sm text-on-surface focus:outline-none min-w-0 max-w-[210px]"
            >
              {timezoneChoices.map((tz) => (
                <option
                  key={tz.value}
                  value={tz.value}
                  className="bg-surface-container text-on-surface"
                >
                  {tz.city} ({tz.value})
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {migrationPending && (
        <div className="rounded-xl bg-warning/10 border border-warning/40 p-4 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-warning shrink-0 mt-0.5" />
          <p className="font-body text-body-sm text-on-surface">
            Database migration{' '}
            <code className="font-mono text-xs">
              supabase/migrations/0009_new_couple_features.sql
            </code>{' '}
            has not been applied yet. Apply it in Supabase to enable saving and reading daily reflections.
          </p>
        </div>
      )}

      {/* Date Navigator Bar */}
      <section className="rounded-xl bg-surface-container border border-champagne/35 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Previous day"
            onClick={() => shiftSelectedDate(-1)}
            className="p-2 rounded-full bg-surface-container-low border border-outline-variant hover:border-champagne text-heading"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <div className="flex items-center gap-2 px-2">
            <CalendarDays className="w-4 h-4 text-champagne shrink-0" />
            <span className="font-headline text-body-lg text-heading">
              {formatReadableDate(selectedDate)}
            </span>
            {selectedDate === localToday && (
              <span className="rounded-full bg-[#2A4038] px-2.5 py-0.5 font-label text-[10px] uppercase tracking-widest text-[#FCFBF4]">
                Today
              </span>
            )}
          </div>
          <button
            type="button"
            aria-label="Next day"
            onClick={() => shiftSelectedDate(1)}
            className="p-2 rounded-full bg-surface-container-low border border-outline-variant hover:border-champagne text-heading"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            aria-label="Jump to date"
            value={selectedDate}
            onChange={(e) => {
              if (e.target.value) {
                hasTouchedDateRef.current = true;
                setSelectedDate(e.target.value);
              }
            }}
            className="rounded-lg bg-input-surface border border-outline-variant px-3 py-1.5 text-body-sm text-on-surface focus:outline-none focus:border-champagne"
          />
          {selectedDate !== localToday && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => {
                hasTouchedDateRef.current = false;
                setSelectedDate(localToday);
              }}
            >
              Jump to Today
            </Button>
          )}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Daily Prompt Form (Sunlit Honey Yellow, Olive Slate & Ivory — Exactly 3 Options) */}
        <section className="lg:col-span-6 rounded-2xl bg-[#FCFBF4] border border-[#D6CEAA] p-5 sm:p-7 shadow-[0_12px_36px_rgba(34,51,44,0.08)] flex flex-col gap-4 relative overflow-hidden">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#D6CEAA]">
            <div>
              <h2 className="font-headline text-headline-md text-heading">
                {myEntryForSelectedDate
                  ? `Edit Your Entry (${formatReadableDate(selectedDate)})`
                  : `Your Reflection (${formatReadableDate(selectedDate)})`}
              </h2>
              <p className="font-body text-body-sm text-on-surface-variant">
                Answer one, two, or all three prompts. {partnerName} will be notified when you save.
              </p>
            </div>
            {myEntryForSelectedDate && (
              <Pencil className="w-4 h-4 text-champagne shrink-0" />
            )}
          </div>

          <form onSubmit={handleSave} className="flex flex-col gap-4">
            <label className="rounded-xl bg-[#F4F1E4] border border-[#D6CEAA] p-3.5 flex flex-col gap-1.5">
              <span className="font-label text-label-md text-[#8E6408]">
                1. Best thing today
              </span>
              <textarea
                rows={3}
                maxLength={3000}
                value={bestThing}
                onChange={(e) => setBestThing(e.target.value)}
                placeholder="What brought a smile or warmth to your day..."
                className="w-full rounded-lg bg-[#FFFFFF] border border-[#D6CEAA] px-3.5 py-2.5 text-body-md text-[#22332C] placeholder:text-[#637369] focus:outline-none focus:border-[#2A4038] resize-y"
              />
            </label>

            <label className="rounded-xl bg-[#ECE5C8] border border-[#D0C495] p-3.5 flex flex-col gap-1.5">
              <span className="font-label text-label-md text-[#2A4038]">
                2. Worst thing today
              </span>
              <textarea
                rows={3}
                maxLength={3000}
                value={worstThing}
                onChange={(e) => setWorstThing(e.target.value)}
                placeholder="Anything heavy, tiring, or frustrating you want to share..."
                className="w-full rounded-lg bg-[#FFFFFF] border border-[#D6CEAA] px-3.5 py-2.5 text-body-md text-[#22332C] placeholder:text-[#637369] focus:outline-none focus:border-[#2A4038] resize-y"
              />
            </label>

            <label className="rounded-xl bg-[#EFE6AE]/60 border border-[#DFB23E]/55 p-3.5 flex flex-col gap-1.5">
              <span className="font-label text-label-md text-[#5B5675]">
                3. Something I wanted to tell you
              </span>
              <textarea
                rows={3}
                maxLength={3000}
                value={wantedToTell}
                onChange={(e) => setWantedToTell(e.target.value)}
                placeholder={`A quiet thought just for ${partnerName}...`}
                className="w-full rounded-lg bg-[#FFFFFF] border border-[#D6CEAA] px-3.5 py-2.5 text-body-md text-[#22332C] placeholder:text-[#637369] focus:outline-none focus:border-[#2A4038] resize-y"
              />
            </label>

            <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
              <span className="inline-flex items-center gap-1.5 font-label text-label-sm text-on-surface-muted">
                <Clock className="w-3.5 h-3.5 text-champagne" />
                Local zone: {timezone}
              </span>
              <Button
                type="submit"
                loading={saving}
                icon={<Save className="w-4 h-4" />}
              >
                {myEntryForSelectedDate ? 'Update Entry' : 'Save & Notify Partner'}
              </Button>
            </div>
          </form>
        </section>

        {/* Partner's Reflection for Selected Day (Honey Gold & Olive Diary Sheet) */}
        <section className="lg:col-span-6 flex flex-col gap-5">
          <div className="rounded-2xl bg-gradient-to-br from-[#F2E488]/65 via-[#F4F1E4] to-[#FCFBF4] border border-[#D6CEAA] p-5 sm:p-7 shadow-[0_12px_36px_rgba(34,51,44,0.08)] flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#D6CEAA]">
              <div>
                <span className="font-label text-label-sm uppercase tracking-widest text-[#8E6408]">
                  {partnerName}&apos;s Side
                </span>
                <h2 className="font-headline text-headline-md text-[#22332C]">
                  {formatReadableDate(selectedDate)}
                </h2>
              </div>
              <Heart className="w-5 h-5 text-[#2A4038] fill-[#2A4038]/20 shrink-0" />
            </div>

            {!partnerEntryForSelectedDate ? (
              <div className="rounded-xl bg-[#FCFBF4]/80 border border-dashed border-[#B98712] p-6 text-center flex flex-col items-center gap-2">
                <Sparkles className="w-5 h-5 text-[#8E6408]" />
                <p className="font-quote italic text-quote-md text-[#3F544A]">
                  {partnerName} hasn&apos;t written an entry for{' '}
                  {formatReadableDate(selectedDate)} yet.
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-3.5">
                {partnerEntryForSelectedDate.best_thing && (
                  <div className="rounded-xl bg-[#FFFFFF]/90 border border-[#D6CEAA] p-4 shadow-sm">
                    <span className="font-label text-label-sm text-[#8E6408] block mb-1">
                      Best thing today
                    </span>
                    <p className="font-body text-body-md text-[#22332C] whitespace-pre-wrap">
                      {partnerEntryForSelectedDate.best_thing}
                    </p>
                  </div>
                )}
                {partnerEntryForSelectedDate.worst_thing && (
                  <div className="rounded-xl bg-[#FFFFFF]/90 border border-[#D6CEAA] p-4 shadow-sm">
                    <span className="font-label text-label-sm text-[#2A4038] block mb-1">
                      Worst thing today
                    </span>
                    <p className="font-body text-body-md text-[#22332C] whitespace-pre-wrap">
                      {partnerEntryForSelectedDate.worst_thing}
                    </p>
                  </div>
                )}
                {partnerEntryForSelectedDate.wanted_to_tell && (
                  <div className="rounded-xl bg-[#F4F1E4] border border-[#DFB23E] p-4 shadow-sm">
                    <span className="font-label text-label-sm text-[#5B5675] block mb-1">
                      Something I wanted to tell you
                    </span>
                    <p className="font-quote italic text-quote-md text-[#22332C] whitespace-pre-wrap">
                      “{partnerEntryForSelectedDate.wanted_to_tell}”
                    </p>
                  </div>
                )}
                <p className="font-label text-[11px] text-[#637369]">
                  Written in {partnerEntryForSelectedDate.author_timezone}
                </p>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Previous Entries Shared Timeline */}
      <section className="flex flex-col gap-4 pt-2">
        <div className="flex items-center justify-between">
          <h2 className="font-headline text-headline-md text-heading">
            Shared Daily Journal Timeline
          </h2>
          <span className="font-label text-label-sm text-on-surface-muted">
            {timelineDates.length} {timelineDates.length === 1 ? 'day' : 'days'} recorded
          </span>
        </div>

        {timelineDates.length === 0 ? (
          <EmptyState
            icon={<CalendarDays className="w-6 h-6" />}
            title="Start your shared journal"
            description="Your daily reflections will appear chronologically here so you can always look back together."
          />
        ) : (
          <div className="flex flex-col gap-4">
            {timelineDates.map((group) => (
              <article
                key={group.date}
                className={`rounded-xl bg-surface-container border p-5 flex flex-col gap-4 transition-colors ${
                  group.date === selectedDate
                    ? 'border-champagne/65'
                    : 'border-outline-variant hover:border-champagne/40'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-outline-variant/60">
                  <h3 className="font-headline text-body-lg text-heading">
                    {formatReadableDate(group.date)}
                  </h3>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      hasTouchedDateRef.current = true;
                      setSelectedDate(group.date);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                  >
                    {group.mine ? 'View / Edit Day' : 'Reply on This Day'}
                  </Button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {[
                    { label: myName, entry: group.mine, mine: true },
                    { label: partnerName, entry: group.partner, mine: false },
                  ].map((col) => (
                    <div
                      key={col.label}
                      className={`rounded-xl p-4 border flex flex-col gap-2.5 ${
                        col.mine
                          ? 'bg-surface-container-low border-outline-variant'
                          : 'bg-[#FDEEE3] border-[#E7B694]'
                      }`}
                    >
                      <span className="font-label text-label-sm uppercase tracking-wider text-champagne">
                        {col.label}
                      </span>
                      {!col.entry ? (
                        <p className="font-body text-body-sm text-on-surface-muted italic">
                          No entry saved for this day.
                        </p>
                      ) : (
                        <div className="flex flex-col gap-2 text-body-sm">
                          {col.entry.best_thing && (
                            <div>
                              <strong className="text-gold-accent font-label text-xs block">
                                Best thing today:
                              </strong>
                              <p className="text-on-surface whitespace-pre-wrap">
                                {col.entry.best_thing}
                              </p>
                            </div>
                          )}
                          {col.entry.worst_thing && (
                            <div>
                              <strong className="text-rose-accent font-label text-xs block">
                                Worst thing today:
                              </strong>
                              <p className="text-on-surface whitespace-pre-wrap">
                                {col.entry.worst_thing}
                              </p>
                            </div>
                          )}
                          {col.entry.wanted_to_tell && (
                            <div>
                              <strong className="text-champagne font-label text-xs block">
                                Something I wanted to tell you:
                              </strong>
                              <p className="font-quote italic text-on-surface whitespace-pre-wrap">
                                “{col.entry.wanted_to_tell}”
                              </p>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
