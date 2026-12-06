'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Clock,
  Heart,
  Hourglass,
  Lock,
  Plus,
  Sparkles,
  Trash2,
  Unlock,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { EmptyState } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { calculateRelationshipStats } from '@/lib/date-utils';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import {
  formatEventInTimezone,
  isValidIanaTimezone,
  TIMEZONE_OPTIONS,
} from '@/lib/timezone';
import type {
  PartnerRole,
  TimeCapsuleDetail,
  TimeCapsuleMetadata,
} from '@/types/database';

interface TimeCapsuleClientProps {
  spaceId: string;
  userId: string;
  myRole: PartnerRole;
  partner1Name: string;
  partner2Name: string;
  relationshipStartDate: string;
  savedTimezone: string | null;
  initialCapsules: TimeCapsuleMetadata[];
  migrationPending?: boolean;
}

const CAPSULE_THEMES = [
  { label: 'Deep Burgundy', hex: '#4A080C' },
  { label: 'Dark Wine', hex: '#380508' },
  { label: 'Velvet Crimson', hex: '#7A161D' },
  { label: 'Champagne Bronze', hex: '#735733' },
];

const CAPSULE_OCCASIONS = [
  'Next Anniversary',
  '6 Months From Now',
  '1 Year From Now',
  'When We Close the Distance',
  'Future Birthday',
  'Just Because I Love You',
];

function formatName(name: string): string {
  return name
    .trim()
    .replace(/\S+/g, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
}

function addMonthsIsoDate(monthsAhead: number): string {
  const dt = new Date();
  dt.setMonth(dt.getMonth() + monthsAhead);
  return dt.toISOString().slice(0, 10);
}

function getTimeRemainingLabel(unlockAtIso: string, nowMs: number): string {
  const diffMs = new Date(unlockAtIso).getTime() - nowMs;
  if (diffMs <= 0) return 'Unlocked';
  const totalMinutes = Math.floor(diffMs / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const mins = totalMinutes % 60;
  if (days >= 1) return `${days}d ${hours}h left`;
  if (hours >= 1) return `${hours}h ${mins}m left`;
  return `${Math.max(1, mins)}m left`;
}

export function TimeCapsuleClient({
  spaceId,
  userId,
  myRole,
  partner1Name,
  partner2Name,
  relationshipStartDate,
  savedTimezone,
  initialCapsules,
  migrationPending = false,
}: TimeCapsuleClientProps) {
  const { toast } = useToast();
  const p1Label = formatName(partner1Name);
  const p2Label = formatName(partner2Name);

  const [timezone, setTimezone] = useState<string>(() =>
    savedTimezone && isValidIanaTimezone(savedTimezone)
      ? savedTimezone
      : 'Asia/Dhaka'
  );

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

  const [capsules, setCapsules] =
    useState<TimeCapsuleMetadata[]>(initialCapsules);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [composeOpen, setComposeOpen] = useState(false);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [activeCapsule, setActiveCapsule] = useState<TimeCapsuleDetail | null>(
    null
  );

  // Compose state
  const [title, setTitle] = useState('');
  const [occasion, setOccasion] = useState(CAPSULE_OCCASIONS[0]);
  const [envelopeTheme, setEnvelopeTheme] = useState(CAPSULE_THEMES[0].hex);
  const [message, setMessage] = useState('');
  const [unlockDate, setUnlockDate] = useState(() => addMonthsIsoDate(6));
  const [unlockTime, setUnlockTime] = useState('09:00');
  const [sealing, setSealing] = useState(false);

  // Shared reflection state inside open capsule
  const [reflectionInput, setReflectionInput] = useState('');
  const [savingReflection, setSavingReflection] = useState(false);

  const nextAnniversaryDateStr = useMemo(() => {
    const stats = calculateRelationshipStats(relationshipStartDate);
    const d = stats.nextAnniversaryDate;
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }, [relationshipStartDate]);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);

  // Realtime sync
  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    const supabase = createClient();

    const channel = supabase
      .channel(`time-capsules-${spaceId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'time_capsules',
          filter: `couple_space_id=eq.${spaceId}`,
        },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            const removedId = (payload.old as { id?: string })?.id;
            if (!removedId) return;
            setCapsules((prev) => prev.filter((c) => c.id !== removedId));
            setActiveCapsule((curr) => (curr?.id === removedId ? null : curr));
            return;
          }
          const updated = payload.new as Partial<TimeCapsuleMetadata> & { id: string };
          // Strip message if any realtime payload ever included it on locked rows
          const safeMeta: TimeCapsuleMetadata = {
            id: updated.id,
            couple_space_id: updated.couple_space_id!,
            created_by: updated.created_by!,
            title: updated.title!,
            occasion: updated.occasion!,
            envelope_theme: updated.envelope_theme!,
            unlock_at: updated.unlock_at!,
            author_timezone: updated.author_timezone!,
            unlock_notified_at: updated.unlock_notified_at ?? null,
            opened_by_partner1_at: updated.opened_by_partner1_at ?? null,
            opened_by_partner2_at: updated.opened_by_partner2_at ?? null,
            partner1_reflection: updated.partner1_reflection ?? '',
            partner2_reflection: updated.partner2_reflection ?? '',
            created_at: updated.created_at!,
            updated_at: updated.updated_at!,
          };
          setCapsules((prev) => {
            const exists = prev.some((c) => c.id === safeMeta.id);
            const next = exists
              ? prev.map((c) => (c.id === safeMeta.id ? safeMeta : c))
              : [...prev, safeMeta];
            return next.sort((a, b) => a.unlock_at.localeCompare(b.unlock_at));
          });
          setActiveCapsule((curr) =>
            curr && curr.id === safeMeta.id ? { ...curr, ...safeMeta } : curr
          );
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [spaceId]);

  const sortedCounts = useMemo(() => {
    let locked = 0;
    let unlocked = 0;
    for (const c of capsules) {
      if (new Date(c.unlock_at).getTime() > nowMs) locked += 1;
      else unlocked += 1;
    }
    return { locked, unlocked };
  }, [capsules, nowMs]);

  async function handleSealCapsule(e: React.FormEvent) {
    e.preventDefault();
    if (sealing) return;
    if (!title.trim() || !message.trim()) {
      toast('Please fill in both a title and your heartfelt letter.', 'error');
      return;
    }

    setSealing(true);
    try {
      const res = await fetch('/api/time-capsule', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title.trim(),
          occasion: occasion.trim(),
          envelopeTheme,
          message: message.trim(),
          unlockDate,
          unlockTime,
          authorTimezone: timezone,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Could not seal Time Capsule.', 'error');
        return;
      }

      const created = data.capsule as TimeCapsuleMetadata;
      setCapsules((prev) =>
        [...prev, created].sort((a, b) =>
          a.unlock_at.localeCompare(b.unlock_at)
        )
      );
      setComposeOpen(false);
      setTitle('');
      setMessage('');
      toast(
        'Time Capsule sealed! Neither partner can read it until the unlock date arrives 🔒',
        'success'
      );
    } catch {
      toast('Unable to seal Time Capsule right now.', 'error');
    } finally {
      setSealing(false);
    }
  }

  async function handleOpenCapsule(capsule: TimeCapsuleMetadata) {
    if (openingId) return;
    if (new Date(capsule.unlock_at).getTime() > Date.now()) {
      toast('This Time Capsule remains locked until its unlock date.', 'info');
      return;
    }

    setOpeningId(capsule.id);
    try {
      const res = await fetch(`/api/time-capsule/${capsule.id}/open`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Could not unseal capsule.', 'error');
        return;
      }
      const detail = data.capsule as TimeCapsuleDetail;
      setActiveCapsule(detail);
      setReflectionInput(
        myRole === 'partner_1'
          ? detail.partner1_reflection
          : detail.partner2_reflection
      );
      setCapsules((prev) =>
        prev.map((c) => (c.id === detail.id ? { ...c, ...detail } : c))
      );
    } catch {
      toast('Unable to open Time Capsule. Please try again.', 'error');
    } finally {
      setOpeningId(null);
    }
  }

  async function handleSaveReflection(e: React.FormEvent) {
    e.preventDefault();
    if (!activeCapsule || savingReflection) return;
    setSavingReflection(true);
    try {
      const res = await fetch(
        `/api/time-capsule/${activeCapsule.id}/reflection`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ reflection: reflectionInput.trim() }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Could not save reflection.', 'error');
        return;
      }
      const updated = data.capsule as TimeCapsuleMetadata;
      setActiveCapsule((curr) => (curr ? { ...curr, ...updated } : null));
      setCapsules((prev) =>
        prev.map((c) => (c.id === updated.id ? updated : c))
      );
      toast('Your keepsake note was added together ✨', 'success');
    } catch {
      toast('Failed to save note.', 'error');
    } finally {
      setSavingReflection(false);
    }
  }

  async function handleDeleteCapsule(capsule: TimeCapsuleMetadata) {
    if (!confirm(`Delete "${capsule.title}" permanently?`)) return;
    const prev = capsules;
    setCapsules((curr) => curr.filter((c) => c.id !== capsule.id));
    try {
      const res = await fetch(`/api/time-capsule/${capsule.id}/reflection`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        setCapsules(prev);
        toast('Could not delete Time Capsule.', 'error');
        return;
      }
      toast('Time Capsule deleted.', 'info');
    } catch {
      setCapsules(prev);
      toast('Unable to delete Time Capsule.', 'error');
    }
  }

  const timezoneChoices = useMemo(() => {
    const hasCurrent = TIMEZONE_OPTIONS.some((o) => o.value === timezone);
    return hasCurrent
      ? TIMEZONE_OPTIONS
      : [{ value: timezone, label: `${timezone} (Local)`, city: timezone }, ...TIMEZONE_OPTIONS];
  }, [timezone]);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <span className="font-label text-label-md text-gold-accent uppercase tracking-widest">
            Romantic &amp; Emotional Experiences
          </span>
          <h1 className="font-display text-headline-lg-mobile md:text-headline-lg text-heading">
            Time Capsule
          </h1>
          <p className="font-quote italic text-quote-md text-on-surface-variant">
            Seal a heartfelt letter today and keep it completely locked until a
            chosen future date arrives—then unseal and read it together.
          </p>
        </div>

        <Button
          type="button"
          icon={<Plus className="w-4 h-4" />}
          onClick={() => setComposeOpen(true)}
        >
          Seal a Time Capsule
        </Button>
      </div>

      {/* Status Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-xl bg-surface-container border border-champagne/30 p-3.5">
          <span className="font-label text-[10px] uppercase tracking-widest text-on-surface-muted block">
            Sealed &amp; Waiting
          </span>
          <span className="font-headline text-headline-md text-champagne tabular-nums">
            {sortedCounts.locked}
          </span>
        </div>
        <div className="rounded-xl bg-surface-container border border-champagne/30 p-3.5">
          <span className="font-label text-[10px] uppercase tracking-widest text-on-surface-muted block">
            Ready to Read Together
          </span>
          <span className="font-headline text-headline-md text-rose-accent tabular-nums">
            {sortedCounts.unlocked}
          </span>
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
            has not been applied yet. Apply it in Supabase to lock and unseal Time Capsules securely.
          </p>
        </div>
      )}

      {capsules.length === 0 ? (
        <EmptyState
          icon={<Hourglass className="w-6 h-6" />}
          title="No Time Capsules sealed yet"
          description="Write a love letter today for your next anniversary, 6 months from now, or a future milestone—it stays locked until the day arrives."
          action={
            <Button
              type="button"
              icon={<Plus className="w-4 h-4" />}
              onClick={() => setComposeOpen(true)}
            >
              Write First Time Capsule
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {capsules.map((cap) => {
            const isLocked = new Date(cap.unlock_at).getTime() > nowMs;
            const unlockFormatted = formatEventInTimezone(cap.unlock_at, timezone);
            const authorLabel =
              cap.created_by === userId
                ? 'Sealed by You'
                : `Sealed by ${myRole === 'partner_1' ? p2Label : p1Label}`;
            const p1Opened = Boolean(cap.opened_by_partner1_at);
            const p2Opened = Boolean(cap.opened_by_partner2_at);

            return (
              <article
                key={cap.id}
                className="rounded-2xl bg-surface-container/95 border border-[#5C293A] overflow-hidden shadow-[0_14px_40px_rgba(14,4,7,0.55)] flex flex-col justify-between backdrop-blur-md transition-transform hover:-translate-y-0.5"
              >
                <div
                  className="relative h-40 p-5 flex flex-col items-center justify-center gap-2 border-b border-[#6E344B]/60 text-center overflow-hidden"
                  style={{
                    background: `radial-gradient(circle at 50% 35%, rgba(212,173,106,0.18), transparent 60%), linear-gradient(145deg, ${cap.envelope_theme === '#4A080C' ? '#33131E' : cap.envelope_theme} 0%, #1C080E 100%)`,
                  }}
                >
                  <div
                    aria-hidden="true"
                    className="vh-stars-twinkle absolute top-3 left-6 w-1.5 h-1.5 rounded-full bg-[#D4AD6A]"
                  />
                  <div
                    aria-hidden="true"
                    className="vh-stars-twinkle absolute bottom-4 right-8 w-1 h-1 rounded-full bg-[#F6EAE4]/80"
                    style={{ animationDelay: '1.4s' }}
                  />
                  <div className="relative z-10 w-13 h-13 p-3 rounded-full bg-[#1C080E] border-2 border-[#D4AD6A] flex items-center justify-center text-[#D4AD6A] shadow-[0_0_24px_rgba(212,173,106,0.3)]">
                    {isLocked ? (
                      <Lock className="w-5 h-5" />
                    ) : (
                      <Unlock className="w-5 h-5" />
                    )}
                  </div>
                  <span className="relative z-10 rounded-full bg-[#1C080E]/80 border border-[#D4AD6A]/35 px-3 py-0.5 font-label text-[11px] uppercase tracking-widest text-[#FAF0EB]">
                    {isLocked
                      ? getTimeRemainingLabel(cap.unlock_at, nowMs)
                      : p1Opened && p2Opened
                        ? 'Read Together ♡'
                        : 'Unlocked — Open Now'}
                  </span>
                </div>

                <div className="p-5 flex flex-col gap-3 flex-1 justify-between">
                  <div className="flex flex-col gap-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-label text-label-sm text-gold-accent">
                        {cap.occasion}
                      </span>
                      <span className="font-label text-[11px] text-on-surface-muted">
                        {authorLabel}
                      </span>
                    </div>
                    <h2 className="font-headline text-headline-md text-heading">
                      {cap.title}
                    </h2>
                    <p className="inline-flex items-center gap-1.5 font-body text-body-sm text-champagne">
                      <Clock className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {isLocked ? 'Unlocks ' : 'Unlocked '}
                        {unlockFormatted.fullDateLabel} at {unlockFormatted.timeLabel}
                      </span>
                    </p>
                    {!isLocked && (
                      <p className="font-label text-[11px] text-sage-accent">
                        {p1Opened ? `✓ ${p1Label} opened` : `Waiting for ${p1Label}`} •{' '}
                        {p2Opened ? `✓ ${p2Label} opened` : `Waiting for ${p2Label}`}
                      </p>
                    )}
                  </div>

                  <div className="pt-3 border-t border-outline-variant/60 flex items-center justify-between gap-2">
                    <Button
                      type="button"
                      size="sm"
                      disabled={isLocked}
                      loading={openingId === cap.id}
                      icon={
                        isLocked ? (
                          <Lock className="w-3.5 h-3.5" />
                        ) : (
                          <Sparkles className="w-3.5 h-3.5" />
                        )
                      }
                      onClick={() => void handleOpenCapsule(cap)}
                    >
                      {isLocked ? 'Locked Until Date' : 'Unseal Together'}
                    </Button>

                    {cap.created_by === userId && (
                      <button
                        type="button"
                        aria-label={`Delete ${cap.title}`}
                        onClick={() => void handleDeleteCapsule(cap)}
                        className="p-2 rounded-full text-on-surface-muted hover:text-error hover:bg-error/10"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Compose & Lock Modal */}
      <Modal
        open={composeOpen}
        onClose={() => setComposeOpen(false)}
        title="Seal a Future Time Capsule"
        subtitle="Once sealed, this message remains locked in the database—inaccessible to everyone—until the unlock date arrives."
      >
        <form onSubmit={handleSealCapsule} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-sm text-champagne">
              Capsule Title
            </span>
            <input
              type="text"
              required
              maxLength={160}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., To Us on Our 3rd Anniversary"
              className="w-full min-w-0 rounded-lg bg-input-surface border border-outline-variant px-3.5 py-2 text-body-md text-on-surface focus:outline-none focus:border-champagne"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-sm text-champagne">
                Occasion
              </span>
              <select
                value={occasion}
                onChange={(e) => setOccasion(e.target.value)}
                className="w-full min-w-0 rounded-lg bg-input-surface border border-outline-variant px-3 py-2 text-body-sm text-on-surface focus:outline-none focus:border-champagne"
              >
                {CAPSULE_OCCASIONS.map((occ) => (
                  <option key={occ} value={occ}>
                    {occ}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-sm text-champagne">
                Seal Color
              </span>
              <select
                value={envelopeTheme}
                onChange={(e) => setEnvelopeTheme(e.target.value)}
                className="w-full min-w-0 rounded-lg bg-input-surface border border-outline-variant px-3 py-2 text-body-sm text-on-surface focus:outline-none focus:border-champagne"
              >
                {CAPSULE_THEMES.map((t) => (
                  <option key={t.hex} value={t.hex}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setUnlockDate(nextAnniversaryDateStr);
                setOccasion('Next Anniversary');
              }}
              className="rounded-full bg-surface-container-low border border-champagne/40 px-3 py-1 font-label text-label-sm text-champagne hover:border-champagne"
            >
              Next Anniversary ({nextAnniversaryDateStr})
            </button>
            <button
              type="button"
              onClick={() => {
                setUnlockDate(addMonthsIsoDate(6));
                setOccasion('6 Months From Now');
              }}
              className="rounded-full bg-surface-container-low border border-champagne/40 px-3 py-1 font-label text-label-sm text-champagne hover:border-champagne"
            >
              6 Months Later
            </button>
            <button
              type="button"
              onClick={() => {
                setUnlockDate(addMonthsIsoDate(12));
                setOccasion('1 Year From Now');
              }}
              className="rounded-full bg-surface-container-low border border-champagne/40 px-3 py-1 font-label text-label-sm text-champagne hover:border-champagne"
            >
              1 Year Later
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-sm text-champagne">
                Unlock Date
              </span>
              <input
                type="date"
                required
                value={unlockDate}
                onChange={(e) => setUnlockDate(e.target.value)}
                className="w-full min-w-0 rounded-lg bg-input-surface border border-outline-variant px-3 py-2 text-body-sm text-on-surface focus:outline-none focus:border-champagne"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-sm text-champagne">
                Unlock Time
              </span>
              <input
                type="time"
                required
                value={unlockTime}
                onChange={(e) => setUnlockTime(e.target.value)}
                className="w-full min-w-0 rounded-lg bg-input-surface border border-outline-variant px-3 py-2 text-body-sm text-on-surface focus:outline-none focus:border-champagne"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-sm text-champagne">
                Timezone
              </span>
              <select
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="w-full min-w-0 rounded-lg bg-input-surface border border-outline-variant px-3 py-2 text-body-sm text-on-surface focus:outline-none focus:border-champagne"
              >
                {timezoneChoices.map((tz) => (
                  <option key={tz.value} value={tz.value}>
                    {tz.city}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-sm text-champagne">
              Your Heartfelt Letter
            </span>
            <textarea
              rows={6}
              required
              maxLength={20000}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Write what you want both of you to read together on that future day..."
              className="w-full rounded-lg bg-input-surface border border-outline-variant px-3.5 py-2.5 text-body-md text-on-surface focus:outline-none focus:border-champagne resize-y"
            />
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setComposeOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" loading={sealing} icon={<Lock className="w-4 h-4" />}>
              Seal Until {unlockDate}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Unsealed Shared Reading Modal */}
      <Modal
        open={Boolean(activeCapsule)}
        onClose={() => setActiveCapsule(null)}
        title={activeCapsule?.title || 'Unsealed Time Capsule'}
        subtitle={
          activeCapsule
            ? `${activeCapsule.occasion} • Unlocked for ${p1Label} & ${p2Label}`
            : ''
        }
      >
        {activeCapsule && (
          <div className="flex flex-col gap-5">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-velvet-red/25 border border-champagne/35 px-3.5 py-2 text-xs text-warm-cream">
              <span className="inline-flex items-center gap-1.5">
                <Heart className="w-3.5 h-3.5 text-champagne fill-current" />
                {activeCapsule.opened_by_partner1_at &&
                activeCapsule.opened_by_partner2_at
                  ? `Both ${p1Label} & ${p2Label} are reading this together ♡`
                  : `${p1Label}: ${activeCapsule.opened_by_partner1_at ? 'Opened' : 'Not yet'} • ${p2Label}: ${activeCapsule.opened_by_partner2_at ? 'Opened' : 'Not yet'}`}
              </span>
            </div>

            <div className="rounded-xl bg-dark-wine/70 border border-champagne/40 p-5 shadow-inner">
              <p className="font-quote italic text-quote-md text-soft-ivory whitespace-pre-wrap leading-relaxed">
                {activeCapsule.message}
              </p>
            </div>

            {/* Both partners' reflections after reading together */}
            <div className="flex flex-col gap-3 pt-2 border-t border-outline-variant/60">
              <h3 className="font-headline text-body-lg text-heading">
                Reading Together — Your Reflections
              </h3>

              {(activeCapsule.partner1_reflection ||
                activeCapsule.partner2_reflection) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {activeCapsule.partner1_reflection && (
                    <div className="rounded-lg bg-surface-container-low border border-champagne/30 p-3">
                      <span className="font-label text-[11px] text-champagne block">
                        {p1Label}
                      </span>
                      <p className="font-body text-body-sm text-on-surface mt-1">
                        {activeCapsule.partner1_reflection}
                      </p>
                    </div>
                  )}
                  {activeCapsule.partner2_reflection && (
                    <div className="rounded-lg bg-surface-container-low border border-sage/40 p-3">
                      <span className="font-label text-[11px] text-sage-accent block">
                        {p2Label}
                      </span>
                      <p className="font-body text-body-sm text-on-surface mt-1">
                        {activeCapsule.partner2_reflection}
                      </p>
                    </div>
                  )}
                </div>
              )}

              <form onSubmit={handleSaveReflection} className="flex flex-col gap-2">
                <textarea
                  rows={2}
                  maxLength={2000}
                  value={reflectionInput}
                  onChange={(e) => setReflectionInput(e.target.value)}
                  placeholder="Write what reading this capsule today made you feel..."
                  className="w-full rounded-lg bg-input-surface border border-outline-variant px-3 py-2 text-body-sm text-on-surface focus:outline-none focus:border-champagne resize-y"
                />
                <div className="flex justify-end">
                  <Button type="submit" size="sm" loading={savingReflection}>
                    Save My Reflection
                  </Button>
                </div>
              </form>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
