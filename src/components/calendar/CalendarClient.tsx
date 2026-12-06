'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  Globe2,
  MapPin,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { EmptyState } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import {
  formatEventInTimezone,
  formatTimeInputInTimezone,
  getLocalDateString,
  getPartnerLocalTimeInfo,
  getTimeZoneOffsetMinutes,
  isValidIanaTimezone,
  TIMEZONE_OPTIONS,
  zonedDateTimeToUtcIso,
} from '@/lib/timezone';
import { CALENDAR_CATEGORIES } from '@/lib/validation';
import type {
  PartnerRole,
  SharedCalendarCategory,
  SharedCalendarEvent,
} from '@/types/database';

interface CalendarClientProps {
  spaceId: string;
  userId: string;
  myRole: PartnerRole;
  partner1Name: string;
  partner2Name: string;
  initialViewerTimezone: string | null;
  partnerSavedTimezone: string | null;
  initialEvents: SharedCalendarEvent[];
  migrationPending?: boolean;
}

const CATEGORY_COLORS: Record<SharedCalendarCategory, string> = {
  'Video Call': 'bg-[#6E1F2A] border-[#6E1F2A] text-[#F8F6F0]',
  'Special Day': 'bg-[#E3E1D4] border-[#8F8C76] text-[#3B3C2B]',
  Birthday: 'bg-[#EFE0E2] border-[#B47D85] text-[#6E1F2A]',
  'Date Night': 'bg-[#EAE0E4] border-[#A8828E] text-[#572737]',
  Travel: 'bg-[#EDE3DA] border-[#B08D77] text-[#5C3A28]',
  'Personal Reminder': 'bg-surface-container-high border-outline-variant text-on-surface',
};

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function formatName(name: string): string {
  return name
    .trim()
    .replace(/\S+/g, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
}

export function CalendarClient({
  spaceId,
  userId,
  myRole,
  partner1Name,
  partner2Name,
  initialViewerTimezone,
  partnerSavedTimezone,
  initialEvents,
  migrationPending = false,
}: CalendarClientProps) {
  const { toast } = useToast();
  const myName = formatName(
    myRole === 'partner_1' ? partner1Name : partner2Name
  );
  const partnerName = formatName(
    myRole === 'partner_1' ? partner2Name : partner1Name
  );

  const [viewerTz, setViewerTz] = useState<string>(() => {
    if (initialViewerTimezone && isValidIanaTimezone(initialViewerTimezone)) {
      return initialViewerTimezone;
    }
    return 'Asia/Dhaka';
  });

  useEffect(() => {
    if (initialViewerTimezone && isValidIanaTimezone(initialViewerTimezone)) {
      return;
    }
    try {
      const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (detected && isValidIanaTimezone(detected)) {
        setViewerTz(detected);
      }
    } catch {
      // keep default
    }
  }, [initialViewerTimezone]);

  const partnerComparisonTz = useMemo(() => {
    if (partnerSavedTimezone && isValidIanaTimezone(partnerSavedTimezone)) {
      return partnerSavedTimezone;
    }
    return viewerTz === 'Europe/Malta' ? 'Asia/Dhaka' : 'Europe/Malta';
  }, [partnerSavedTimezone, viewerTz]);

  const [nowClock, setNowClock] = useState<Date>(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNowClock(new Date()), 60000);
    return () => window.clearInterval(id);
  }, []);

  const dhakaNow = useMemo(
    () => getPartnerLocalTimeInfo('Asia/Dhaka', nowClock),
    [nowClock]
  );
  const maltaNow = useMemo(
    () => getPartnerLocalTimeInfo('Europe/Malta', nowClock),
    [nowClock]
  );
  const dhakaMaltaDiffHours = useMemo(() => {
    const dOffset = getTimeZoneOffsetMinutes('Asia/Dhaka', nowClock);
    const mOffset = getTimeZoneOffsetMinutes('Europe/Malta', nowClock);
    return ((dOffset - mOffset) / 60).toFixed(1).replace(/\.0$/, '');
  }, [nowClock]);

  const todayStr = useMemo(() => {
    try {
      return getLocalDateString(viewerTz, nowClock);
    } catch {
      return getLocalDateString('Asia/Dhaka', nowClock);
    }
  }, [viewerTz, nowClock]);

  const [events, setEvents] = useState<SharedCalendarEvent[]>(initialEvents);
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const [monthCursor, setMonthCursor] = useState<{ year: number; month: number }>(() => {
    const [y, m] = todayStr.split('-').map(Number);
    return { year: y || 2026, month: (m || 1) - 1 };
  });

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<SharedCalendarEvent | null>(
    null
  );
  const [formTitle, setFormTitle] = useState('');
  const [formCategory, setFormCategory] =
    useState<SharedCalendarCategory>('Video Call');
  const [formDate, setFormDate] = useState(todayStr);
  const [formStartTime, setFormStartTime] = useState('21:00');
  const [formEndTime, setFormEndTime] = useState('22:00');
  const [formTimezone, setFormTimezone] = useState(viewerTz);
  const [formLocation, setFormLocation] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [saving, setSaving] = useState(false);

  // Realtime sync
  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    const supabase = createClient();

    const channel = supabase
      .channel(`shared-calendar-${spaceId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'shared_calendar_events',
          filter: `couple_space_id=eq.${spaceId}`,
        },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            const removedId = (payload.old as { id?: string })?.id;
            if (!removedId) return;
            setEvents((prev) => prev.filter((e) => e.id !== removedId));
            return;
          }
          const updated = payload.new as SharedCalendarEvent;
          setEvents((prev) => {
            const exists = prev.some((e) => e.id === updated.id);
            const next = exists
              ? prev.map((e) => (e.id === updated.id ? updated : e))
              : [...prev, updated];
            return next.sort((a, b) => a.starts_at.localeCompare(b.starts_at));
          });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [spaceId]);

  const filteredEvents = useMemo(() => {
    if (categoryFilter === 'all') return events;
    return events.filter((e) => e.category === categoryFilter);
  }, [events, categoryFilter]);

  // Group events by local date in `viewerTz`
  const eventsByDateKey = useMemo(() => {
    const map = new Map<string, SharedCalendarEvent[]>();
    for (const ev of filteredEvents) {
      const local = formatEventInTimezone(ev.starts_at, viewerTz);
      const list = map.get(local.dateKey) ?? [];
      list.push(ev);
      map.set(local.dateKey, list);
    }
    return map;
  }, [filteredEvents, viewerTz]);

  const calendarCells = useMemo(() => {
    const { year, month } = monthCursor;
    const firstWeekday = new Date(Date.UTC(year, month, 1)).getUTCDay();
    const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    const cells: Array<{ dateStr: string | null; dayNum: number | null }> = [];

    for (let i = 0; i < firstWeekday; i++) {
      cells.push({ dateStr: null, dayNum: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const mm = String(month + 1).padStart(2, '0');
      const dd = String(d).padStart(2, '0');
      cells.push({ dateStr: `${year}-${mm}-${dd}`, dayNum: d });
    }
    return cells;
  }, [monthCursor]);

  const monthHeading = useMemo(
    () =>
      new Intl.DateTimeFormat('en-US', {
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      }).format(new Date(Date.UTC(monthCursor.year, monthCursor.month, 1))),
    [monthCursor]
  );

  const selectedDayEvents = useMemo(
    () => eventsByDateKey.get(selectedDate) ?? [],
    [eventsByDateKey, selectedDate]
  );

  const upcomingEvents = useMemo(() => {
    const nowIso = new Date().toISOString();
    return filteredEvents.filter((e) => e.ends_at >= nowIso).slice(0, 8);
  }, [filteredEvents]);

  function openNewEventModal(dateOverride?: string) {
    setEditingEvent(null);
    setFormTitle('');
    setFormCategory('Video Call');
    setFormDate(dateOverride || selectedDate || todayStr);
    setFormStartTime('21:00');
    setFormEndTime('22:00');
    setFormTimezone(viewerTz);
    setFormLocation('');
    setFormDescription('');
    setModalOpen(true);
  }

  function openEditModal(ev: SharedCalendarEvent) {
    setEditingEvent(ev);
    const localStart = formatEventInTimezone(ev.starts_at, ev.creator_timezone);
    setFormTitle(ev.title);
    setFormCategory(ev.category);
    setFormDate(localStart.dateKey);
    setFormStartTime(formatTimeInputInTimezone(ev.starts_at, ev.creator_timezone));
    setFormEndTime(formatTimeInputInTimezone(ev.ends_at, ev.creator_timezone));
    setFormTimezone(ev.creator_timezone);
    setFormLocation(ev.location || '');
    setFormDescription(ev.description || '');
    setModalOpen(true);
  }

  const liveConvertedPreview = useMemo(() => {
    try {
      const iso = zonedDateTimeToUtcIso(formDate, formStartTime, formTimezone);
      const d = formatEventInTimezone(iso, 'Asia/Dhaka');
      const m = formatEventInTimezone(iso, 'Europe/Malta');
      return `Dhaka: ${d.shortDateLabel} ${d.timeLabel} (${d.zoneName}) • Malta: ${m.shortDateLabel} ${m.timeLabel} (${m.zoneName})`;
    } catch {
      return null;
    }
  }, [formDate, formStartTime, formTimezone]);

  async function handleSaveEvent(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;

    if (!formTitle.trim()) {
      toast('Please enter an event title.', 'error');
      return;
    }

    setSaving(true);
    try {
      const url = editingEvent
        ? `/api/calendar/${editingEvent.id}`
        : '/api/calendar';
      const method = editingEvent ? 'PATCH' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: formTitle.trim(),
          category: formCategory,
          eventDate: formDate,
          startTime: formStartTime,
          endTime: formEndTime,
          creatorTimezone: formTimezone,
          description: formDescription.trim(),
          location: formLocation.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Unable to save calendar event.', 'error');
        return;
      }

      const saved = data.event as SharedCalendarEvent;
      setEvents((prev) => {
        const exists = prev.some((ev) => ev.id === saved.id);
        const next = exists
          ? prev.map((ev) => (ev.id === saved.id ? saved : ev))
          : [...prev, saved];
        return next.sort((a, b) => a.starts_at.localeCompare(b.starts_at));
      });
      const viewerLocal = formatEventInTimezone(saved.starts_at, viewerTz);
      setSelectedDate(viewerLocal.dateKey);
      setModalOpen(false);
      toast(
        editingEvent
          ? 'Shared event updated & both partners notified 📅'
          : 'Shared event added & both partners notified 📅',
        'success'
      );
    } catch {
      toast('Could not save event. Please try again.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteEvent(ev: SharedCalendarEvent) {
    if (!confirm(`Delete "${ev.title}" from your shared calendar?`)) return;
    const prev = events;
    setEvents((curr) => curr.filter((item) => item.id !== ev.id));
    try {
      const res = await fetch(`/api/calendar/${ev.id}`, { method: 'DELETE' });
      if (!res.ok) {
        const d = await res.json();
        setEvents(prev);
        toast(d.error || 'Could not delete event.', 'error');
        return;
      }
      toast('Event removed.', 'info');
    } catch {
      setEvents(prev);
      toast('Failed to delete event.', 'error');
    }
  }

  const timezoneChoices = useMemo(() => {
    const hasViewer = TIMEZONE_OPTIONS.some((o) => o.value === viewerTz);
    return hasViewer
      ? TIMEZONE_OPTIONS
      : [{ value: viewerTz, label: `${viewerTz} (Local)`, city: viewerTz }, ...TIMEZONE_OPTIONS];
  }, [viewerTz]);

  function renderEventCard(ev: SharedCalendarEvent) {
    const isMine = ev.created_by === userId;
    const creatorLabel = isMine ? myName : partnerName;
    const dhakaStart = formatEventInTimezone(ev.starts_at, 'Asia/Dhaka');
    const dhakaEnd = formatEventInTimezone(ev.ends_at, 'Asia/Dhaka');
    const maltaStart = formatEventInTimezone(ev.starts_at, 'Europe/Malta');
    const maltaEnd = formatEventInTimezone(ev.ends_at, 'Europe/Malta');
    const viewerStart = formatEventInTimezone(ev.starts_at, viewerTz);
    const viewerEnd = formatEventInTimezone(ev.ends_at, viewerTz);

    return (
      <article
        key={ev.id}
        className={`rounded-xl border p-4 flex flex-col gap-3 transition-colors ${
          isMine
            ? 'bg-surface-container border-[#B2AB99]'
            : 'bg-[#EAE7DD] border-[#8F8B79]'
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`rounded-full border px-2.5 py-0.5 font-label text-[11px] ${
                  CATEGORY_COLORS[ev.category]
                }`}
              >
                {ev.category}
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 font-label text-[11px] border ${
                  isMine
                    ? 'bg-[#E5E3D8] text-[#454D34] border-[#AEA894]'
                    : 'bg-[#EFE0E2] text-[#6E1F2A] border-[#C79BA1]'
                }`}
              >
                {isMine ? `Added by You (${creatorLabel})` : `Added by ${creatorLabel}`}
              </span>
            </div>
            <h3 className="font-headline text-body-lg text-heading break-words mt-1">
              {ev.title}
            </h3>
          </div>

          {isMine && (
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                aria-label={`Edit ${ev.title}`}
                onClick={() => openEditModal(ev)}
                className="p-2 rounded-full text-gold-accent hover:text-heading hover:bg-surface-container-high"
              >
                <Pencil className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label={`Delete ${ev.title}`}
                onClick={() => void handleDeleteEvent(ev)}
                className="p-2 rounded-full text-on-surface-muted hover:text-error hover:bg-error/10"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>

        {/* Dual Timezone Display with Auto-DST */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 rounded-lg bg-[#E5E2D7] border border-[#CEC8B8] p-3 text-xs">
          <div>
            <span className="font-label text-[10px] uppercase tracking-wider text-[#555F42] block">
              Asia/Dhaka ({dhakaStart.zoneName})
            </span>
            <span className="font-body text-[#2B2A21]">
              {dhakaStart.shortDateLabel} • {dhakaStart.timeLabel} – {dhakaEnd.timeLabel}
            </span>
          </div>
          <div>
            <span className="font-label text-[10px] uppercase tracking-wider text-[#6E1F2A] block">
              Europe/Malta ({maltaStart.zoneName})
            </span>
            <span className="font-body text-[#2B2A21]">
              {maltaStart.shortDateLabel} • {maltaStart.timeLabel} – {maltaEnd.timeLabel}
            </span>
          </div>
          {viewerTz !== 'Asia/Dhaka' && viewerTz !== 'Europe/Malta' && (
            <div className="sm:col-span-2 pt-1 border-t border-[#CEC8B8]">
              <span className="font-label text-[10px] uppercase tracking-wider text-[#555F42] block">
                Your Zone ({viewerTz})
              </span>
              <span className="font-body text-[#2B2A21]">
                {viewerStart.shortDateLabel} • {viewerStart.timeLabel} – {viewerEnd.timeLabel}
              </span>
            </div>
          )}
        </div>

        {ev.location && (
          <p className="inline-flex items-center gap-1.5 font-body text-body-sm text-champagne">
            <MapPin className="w-3.5 h-3.5 shrink-0" />
            <span>{ev.location}</span>
          </p>
        )}

        {ev.description && (
          <p className="font-body text-body-sm text-on-surface-variant whitespace-pre-wrap">
            {ev.description}
          </p>
        )}
      </article>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <span className="font-label text-label-md text-gold-accent uppercase tracking-widest">
            Dhaka &amp; Malta Sync
          </span>
          <h1 className="font-display text-headline-lg-mobile md:text-headline-lg text-heading">
            Our Shared Calendar
          </h1>
          <p className="font-quote italic text-quote-md text-on-surface-variant">
            Every call, date night, and milestone—automatically converted across
            timezones with Malta DST awareness.
          </p>
        </div>

        <Button
          type="button"
          icon={<Plus className="w-4 h-4" />}
          onClick={() => openNewEventModal()}
        >
          Add Shared Event
        </Button>
      </div>

      {/* Live Dual-Timezone Banner (Muted Olive & Warm Taupe) */}
      <section className="rounded-xl bg-gradient-to-r from-[#E4E1D5] via-[#ECE9DE] to-[#DEDAC9] border border-[#B2AB99] p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4 sm:gap-6">
          <div>
            <span className="font-label text-[10px] uppercase tracking-widest text-[#555F42] block">
              Asia/Dhaka Now
            </span>
            <span className="font-headline text-body-lg text-[#2B2A21] tabular-nums">
              {dhakaNow.formattedTime}{' '}
              <span className="text-xs font-body text-[#545243]">
                ({dhakaNow.formattedDate})
              </span>
            </span>
          </div>
          <div className="hidden sm:block h-8 w-px bg-[#B2AB99]" />
          <div>
            <span className="font-label text-[10px] uppercase tracking-widest text-[#6E1F2A] block">
              Europe/Malta Now ({maltaNow.shortZoneName})
            </span>
            <span className="font-headline text-body-lg text-[#2B2A21] tabular-nums">
              {maltaNow.formattedTime}{' '}
              <span className="text-xs font-body text-[#545243]">
                ({maltaNow.formattedDate})
              </span>
            </span>
          </div>
          <span className="rounded-full bg-[#FAF8F2]/90 border border-[#AEA894] px-3 py-1 font-label text-label-sm text-[#4F583D]">
            Live Difference: {dhakaMaltaDiffHours}h (Auto-DST)
          </span>
        </div>

        <div className="inline-flex items-center gap-2 rounded-lg bg-[#FAF8F2]/90 border border-[#B2AB99] px-3 py-1.5">
          <Globe2 className="w-4 h-4 text-[#6E1F2A] shrink-0" />
          <select
            aria-label="Display calendar in timezone"
            value={viewerTz}
            onChange={(e) => setViewerTz(e.target.value)}
            className="bg-transparent font-body text-body-sm text-[#2B2A21] focus:outline-none min-w-0"
          >
            {timezoneChoices.map((tz) => (
              <option
                key={tz.value}
                value={tz.value}
                className="bg-surface-container text-on-surface"
              >
                View: {tz.city}
              </option>
            ))}
          </select>
        </div>
      </section>

      {migrationPending && (
        <div className="rounded-xl bg-warning/10 border border-warning/40 p-4 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-warning shrink-0 mt-0.5" />
          <p className="font-body text-body-sm text-on-surface">
            Database migration{' '}
            <code className="font-mono text-xs">
              supabase/migrations/0009_new_couple_features.sql
            </code>{' '}
            has not been applied yet. Apply it in Supabase to store and sync shared calendar events.
          </p>
        </div>
      )}

      {/* Category Filter Pills */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setCategoryFilter('all')}
          className={`rounded-full px-3.5 py-1.5 font-label text-label-sm border transition-colors ${
            categoryFilter === 'all'
              ? 'bg-[#6E1F2A] text-[#F8F6F0] border-[#6E1F2A]'
              : 'bg-surface-container text-on-surface-variant border-outline-variant hover:border-champagne'
          }`}
        >
          All Categories ({events.length})
        </button>
        {CALENDAR_CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategoryFilter(cat)}
            className={`rounded-full px-3.5 py-1.5 font-label text-label-sm border transition-colors ${
              categoryFilter === cat
                ? 'bg-[#555F42] text-[#F8F6F0] border-[#555F42]'
                : 'bg-surface-container text-on-surface-variant border-outline-variant hover:border-champagne/60'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Main Split: Monthly Calendar Grid + Selected Day / Upcoming */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Monthly Grid */}
        <section className="xl:col-span-7 rounded-xl bg-surface-container border border-champagne/35 p-4 sm:p-6 shadow-md flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-headline text-headline-md text-heading">
              {monthHeading}
            </h2>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Previous month"
                onClick={() =>
                  setMonthCursor((c) =>
                    c.month === 0
                      ? { year: c.year - 1, month: 11 }
                      : { year: c.year, month: c.month - 1 }
                  )
                }
                className="p-2 rounded-full bg-surface-container-low border border-outline-variant hover:border-champagne text-heading"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Next month"
                onClick={() =>
                  setMonthCursor((c) =>
                    c.month === 11
                      ? { year: c.year + 1, month: 0 }
                      : { year: c.year, month: c.month + 1 }
                  )
                }
                className="p-2 rounded-full bg-surface-container-low border border-outline-variant hover:border-champagne text-heading"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center">
            {WEEKDAYS.map((day) => (
              <div
                key={day}
                className="py-1.5 font-label text-[11px] uppercase tracking-wider text-champagne/80"
              >
                {day}
              </div>
            ))}

            {calendarCells.map((cell, idx) => {
              if (!cell.dateStr || !cell.dayNum) {
                return <div key={`empty-${idx}`} className="h-14 sm:h-20" />;
              }
              const dayEvents = eventsByDateKey.get(cell.dateStr) ?? [];
              const isSelected = cell.dateStr === selectedDate;
              const isToday = cell.dateStr === todayStr;

              return (
                <button
                  key={cell.dateStr}
                  type="button"
                  onClick={() => setSelectedDate(cell.dateStr!)}
                  className={`h-14 sm:h-20 rounded-lg border p-1 sm:p-1.5 flex flex-col items-start justify-between text-left transition-colors ${
                    isSelected
                      ? 'bg-[#6E1F2A] border-[#4A121A] text-[#F8F6F0] shadow-sm'
                      : isToday
                        ? 'bg-surface-container-high border-champagne/70 text-heading'
                        : 'bg-surface-container-low/70 border-outline-variant/60 text-on-surface hover:border-champagne/50'
                  }`}
                >
                  <span
                    className={`font-label text-xs tabular-nums ${
                      isToday && !isSelected ? 'text-[#6E1F2A] font-bold' : ''
                    }`}
                  >
                    {cell.dayNum}
                  </span>

                  {dayEvents.length > 0 && (
                    <div className="w-full flex flex-col gap-0.5 overflow-hidden">
                      <div className="flex flex-wrap gap-1">
                        {dayEvents.slice(0, 3).map((ev) => (
                          <span
                            key={ev.id}
                            className={`w-2 h-2 rounded-full ${
                              isSelected
                                ? 'bg-[#F8F6F0]'
                                : ev.created_by === userId
                                  ? 'bg-[#555F42]'
                                  : 'bg-[#8F3542]'
                            }`}
                          />
                        ))}
                      </div>
                      <span
                        className={`hidden sm:block text-[10px] truncate ${
                          isSelected ? 'text-[#F8F6F0]/95' : 'text-on-surface-variant'
                        }`}
                      >
                        {dayEvents[0].title}
                      </span>
                    </div>
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-outline-variant/60 text-xs text-on-surface-muted">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#555F42]" />
              Added by You ({myName})
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#8F3542]" />
              Added by {partnerName}
            </span>
            <span className="text-[11px] ml-auto">
              Partner reference: {partnerComparisonTz}
            </span>
          </div>
        </section>

        {/* Selected Day + Upcoming Events */}
        <div className="xl:col-span-5 flex flex-col gap-6">
          <section className="rounded-xl bg-surface-container border border-champagne/35 p-5 flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="font-label text-label-sm uppercase tracking-widest text-champagne">
                  Selected Date ({viewerTz})
                </span>
                <h2 className="font-headline text-headline-md text-heading">
                  {selectedDate}
                </h2>
              </div>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                icon={<Plus className="w-4 h-4" />}
                onClick={() => openNewEventModal(selectedDate)}
              >
                Add on Day
              </Button>
            </div>

            {selectedDayEvents.length === 0 ? (
              <p className="font-body text-body-sm text-on-surface-muted py-3">
                No shared plans on {selectedDate}. Tap &ldquo;Add on Day&rdquo; to
                schedule a call or special moment.
              </p>
            ) : (
              <div className="flex flex-col gap-3">
                {selectedDayEvents.map((ev) => renderEventCard(ev))}
              </div>
            )}
          </section>

          <section className="rounded-xl bg-surface-container border border-champagne/35 p-5 flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-headline-md text-heading">
                Upcoming Shared Events
              </h2>
              <Sparkles className="w-4 h-4 text-champagne" />
            </div>
            {upcomingEvents.length === 0 ? (
              <EmptyState
                icon={<CalendarIcon className="w-6 h-6" />}
                title="No upcoming events"
                description="Schedule your next video call, anniversary, travel plan, or virtual date night."
              />
            ) : (
              <div className="flex flex-col gap-3">
                {upcomingEvents.map((ev) => renderEventCard(ev))}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Create / Edit Event Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingEvent ? 'Edit Shared Event' : 'Add Shared Event'}
        subtitle="Times are saved timezone-safely and displayed accurately in both Asia/Dhaka and Europe/Malta."
      >
        <form onSubmit={handleSaveEvent} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-sm text-champagne">
              Event Title
            </span>
            <input
              type="text"
              required
              maxLength={160}
              value={formTitle}
              onChange={(e) => setFormTitle(e.target.value)}
              placeholder="e.g., Sunday Night Video Date or Our Anniversary"
              className="w-full min-w-0 rounded-lg bg-input-surface border border-outline-variant px-3.5 py-2 text-body-md text-on-surface focus:outline-none focus:border-champagne"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-sm text-champagne">
                Category
              </span>
              <select
                value={formCategory}
                onChange={(e) =>
                  setFormCategory(e.target.value as SharedCalendarCategory)
                }
                className="w-full min-w-0 rounded-lg bg-input-surface border border-outline-variant px-3 py-2 text-body-sm text-on-surface focus:outline-none focus:border-champagne"
              >
                {CALENDAR_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-sm text-champagne">
                Your Timezone (for this time)
              </span>
              <select
                value={formTimezone}
                onChange={(e) => setFormTimezone(e.target.value)}
                className="w-full min-w-0 rounded-lg bg-input-surface border border-outline-variant px-3 py-2 text-body-sm text-on-surface focus:outline-none focus:border-champagne"
              >
                {timezoneChoices.map((tz) => (
                  <option key={tz.value} value={tz.value}>
                    {tz.city} ({tz.value})
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-sm text-champagne">
                Date
              </span>
              <input
                type="date"
                required
                value={formDate}
                onChange={(e) => setFormDate(e.target.value)}
                className="w-full min-w-0 rounded-lg bg-input-surface border border-outline-variant px-3 py-2 text-body-sm text-on-surface focus:outline-none focus:border-champagne"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-sm text-champagne">
                Start Time
              </span>
              <input
                type="time"
                required
                value={formStartTime}
                onChange={(e) => setFormStartTime(e.target.value)}
                className="w-full min-w-0 rounded-lg bg-input-surface border border-outline-variant px-3 py-2 text-body-sm text-on-surface focus:outline-none focus:border-champagne"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-sm text-champagne">
                End Time
              </span>
              <input
                type="time"
                required
                value={formEndTime}
                onChange={(e) => setFormEndTime(e.target.value)}
                className="w-full min-w-0 rounded-lg bg-input-surface border border-outline-variant px-3 py-2 text-body-sm text-on-surface focus:outline-none focus:border-champagne"
              />
            </label>
          </div>

          {liveConvertedPreview && (
            <div className="rounded-lg bg-[#E5E2D7] border border-[#6E1F2A]/25 px-3 py-2 text-xs text-[#4E1A22] flex items-center gap-2">
              <Clock className="w-3.5 h-3.5 shrink-0" />
              <span>{liveConvertedPreview}</span>
            </div>
          )}

          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-sm text-champagne">
              Location / Link (Optional)
            </span>
            <input
              type="text"
              maxLength={200}
              value={formLocation}
              onChange={(e) => setFormLocation(e.target.value)}
              placeholder="e.g., WhatsApp Video, Valletta Waterfront, or Movie Room"
              className="w-full min-w-0 rounded-lg bg-input-surface border border-outline-variant px-3.5 py-2 text-body-sm text-on-surface focus:outline-none focus:border-champagne"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-sm text-champagne">
              Description (Optional)
            </span>
            <textarea
              rows={3}
              maxLength={3000}
              value={formDescription}
              onChange={(e) => setFormDescription(e.target.value)}
              placeholder="Notes, dress code, or sweet reminders for your partner..."
              className="w-full rounded-lg bg-input-surface border border-outline-variant px-3.5 py-2 text-body-sm text-on-surface focus:outline-none focus:border-champagne resize-y"
            />
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              {editingEvent ? 'Save Changes' : 'Create Event'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
