'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Heart, Sparkles, Clock, Trash2, AlertTriangle, Hand } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { formatRelativeTime } from '@/lib/date-utils';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import type { PartnerRole, VirtualTouch } from '@/types/database';

interface VirtualTouchClientProps {
  spaceId: string;
  userId: string;
  myRole: PartnerRole;
  partner1Name: string;
  partner2Name: string;
  initialTouches: VirtualTouch[];
  migrationPending?: boolean;
}

const WHISPER_PRESETS = [
  'Thinking about you ❤️',
  'Sending a tight warm hug',
  'Wish you were right here beside me',
  'Goodnight heartbeat ♡',
];

function formatTitleCase(name: string): string {
  return name
    .trim()
    .replace(/\S+/g, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
}

export function VirtualTouchClient({
  spaceId,
  userId,
  myRole,
  partner1Name,
  partner2Name,
  initialTouches,
  migrationPending = false,
}: VirtualTouchClientProps) {
  const { toast } = useToast();

  const myName = formatTitleCase(
    myRole === 'partner_1' ? partner1Name : partner2Name
  );
  const partnerName = formatTitleCase(
    myRole === 'partner_1' ? partner2Name : partner1Name
  );

  const [touches, setTouches] = useState<VirtualTouch[]>(initialTouches);
  const [whisper, setWhisper] = useState('');
  const [isHolding, setIsHolding] = useState(false);
  const [holdElapsedMs, setHoldElapsedMs] = useState(0);
  const [sending, setSending] = useState(false);
  const [cooldownUntil, setCooldownUntil] = useState<number>(0);
  const [nowTick, setNowTick] = useState<number>(() => Date.now());
  const [incomingPulse, setIncomingPulse] = useState<{
    senderName: string;
    touchType: 'heartbeat' | 'pulse';
    durationMs: number;
    message: string;
    at: string;
  } | null>(null);
  const [selfRipple, setSelfRipple] = useState<'heartbeat' | 'pulse' | null>(
    null
  );

  const holdStartRef = useRef<number | null>(null);
  const holdTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const channelRef = useRef<ReturnType<
    ReturnType<typeof createClient>['channel']
  > | null>(null);

  const resolveSenderName = useCallback(
    (senderId: string) => (senderId === userId ? myName : partnerName),
    [userId, myName, partnerName]
  );

  const triggerIncomingEffect = useCallback(
    (payload: {
      senderName: string;
      touchType: 'heartbeat' | 'pulse';
      durationMs: number;
      message: string;
      at: string;
    }) => {
      setIncomingPulse(payload);
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        try {
          if (payload.touchType === 'pulse') {
            navigator.vibrate([120, 60, 180, 60, 120]);
          } else {
            navigator.vibrate([80, 40, 80]);
          }
        } catch {
          // Ignore unsupported browser vibration errors
        }
      }
      window.setTimeout(
        () => {
          setIncomingPulse((curr) =>
            curr?.at === payload.at ? null : curr
          );
        },
        payload.touchType === 'pulse' ? 4200 : 2800
      );
    },
    []
  );

  // Cooldown ticker
  useEffect(() => {
    if (cooldownUntil <= Date.now()) return;
    const id = window.setInterval(() => {
      const now = Date.now();
      setNowTick(now);
      if (now >= cooldownUntil) {
        window.clearInterval(id);
      }
    }, 250);
    return () => window.clearInterval(id);
  }, [cooldownUntil]);

  // Realtime sync: both Broadcast (sub-100ms pulse) & postgres_changes (persisted history)
  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    const supabase = createClient();

    const channel = supabase
      .channel(`virtual-touch-${spaceId}`)
      .on('broadcast', { event: 'touch' }, ({ payload }) => {
        const p = payload as {
          senderId: string;
          touchType: 'heartbeat' | 'pulse';
          durationMs: number;
          message: string;
          at: string;
        };
        if (p.senderId === userId) return;
        triggerIncomingEffect({
          senderName: partnerName,
          touchType: p.touchType,
          durationMs: p.durationMs,
          message: p.message,
          at: p.at,
        });
      })
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'virtual_touches',
          filter: `couple_space_id=eq.${spaceId}`,
        },
        (payload) => {
          const inserted = payload.new as VirtualTouch;
          setTouches((prev) => {
            if (prev.some((t) => t.id === inserted.id)) return prev;
            return [inserted, ...prev].slice(0, 30);
          });
          if (inserted.sender_id !== userId) {
            triggerIncomingEffect({
              senderName: partnerName,
              touchType: inserted.touch_type,
              durationMs: inserted.duration_ms,
              message: inserted.message,
              at: inserted.created_at,
            });
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'DELETE',
          schema: 'public',
          table: 'virtual_touches',
          filter: `couple_space_id=eq.${spaceId}`,
        },
        (payload) => {
          const removedId = (payload.old as { id?: string })?.id;
          if (!removedId) return;
          setTouches((prev) => prev.filter((t) => t.id !== removedId));
        }
      )
      .subscribe();

    channelRef.current = channel;
    return () => {
      channelRef.current = null;
      supabase.removeChannel(channel);
    };
  }, [spaceId, userId, partnerName, triggerIncomingEffect]);

  const cooldownRemainingSec = Math.max(
    0,
    Math.ceil((cooldownUntil - nowTick) / 1000)
  );

  const sendTouch = useCallback(
    async (touchType: 'heartbeat' | 'pulse', durationMs = 300) => {
      if (sending) return;
      if (Date.now() < cooldownUntil) {
        toast('Wait a brief moment before sending the next heartbeat.', 'info');
        return;
      }

      setSending(true);
      setSelfRipple(touchType);
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        try {
          navigator.vibrate(touchType === 'pulse' ? [90, 40, 140] : 50);
        } catch {
          // Ignore unsupported vibrate
        }
      }

      const trimmedNote = whisper.trim();
      try {
        const res = await fetch('/api/virtual-touch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            touchType,
            durationMs,
            message: trimmedNote,
          }),
        });
        const data = await res.json();

        if (!res.ok) {
          if (res.status === 429 && data.retryAfterSeconds) {
            setCooldownUntil(Date.now() + Number(data.retryAfterSeconds) * 1000);
          }
          toast(data.error || 'Could not send touch right now.', 'error');
          return;
        }

        const created = data.touch as VirtualTouch;
        setTouches((prev) => {
          if (prev.some((t) => t.id === created.id)) return prev;
          return [created, ...prev].slice(0, 30);
        });
        setCooldownUntil(Date.now() + 2000);
        setNowTick(Date.now());
        setWhisper('');

        // Instant broadcast so partner sees the heart light up immediately
        if (channelRef.current) {
          void channelRef.current.send({
            type: 'broadcast',
            event: 'touch',
            payload: {
              senderId: userId,
              touchType,
              durationMs,
              message: trimmedNote,
              at: created.created_at,
            },
          });
        }

        toast(
          touchType === 'pulse'
            ? `Sent a ${(durationMs / 1000).toFixed(1)}s heart pulse to ${partnerName}.`
            : `Sent a heartbeat to ${partnerName} ❤️`,
          'success'
        );
      } catch {
        toast('Unable to connect. Please try again.', 'error');
      } finally {
        setSending(false);
        window.setTimeout(() => setSelfRipple(null), 1400);
      }
    },
    [sending, cooldownUntil, whisper, userId, partnerName, toast]
  );

  function handlePointerDown() {
    if (sending || Date.now() < cooldownUntil) return;
    holdStartRef.current = Date.now();
    setIsHolding(true);
    setHoldElapsedMs(0);
    if (holdTimerRef.current) clearInterval(holdTimerRef.current);
    holdTimerRef.current = setInterval(() => {
      if (holdStartRef.current !== null) {
        const elapsed = Date.now() - holdStartRef.current;
        setHoldElapsedMs(Math.min(10000, elapsed));
      }
    }, 50);
  }

  function finishHold() {
    if (holdTimerRef.current) {
      clearInterval(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (holdStartRef.current === null) return;
    const elapsed = Date.now() - holdStartRef.current;
    holdStartRef.current = null;
    setIsHolding(false);
    setHoldElapsedMs(0);

    if (elapsed >= 500) {
      void sendTouch('pulse', Math.min(10000, Math.round(elapsed)));
    } else {
      void sendTouch('heartbeat', 300);
    }
  }

  function cancelHold() {
    if (holdTimerRef.current) {
      clearInterval(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    holdStartRef.current = null;
    setIsHolding(false);
    setHoldElapsedMs(0);
  }

  async function handleDeleteTouch(touchId: string) {
    if (!isSupabaseConfigured()) return;
    const prev = touches;
    setTouches((curr) => curr.filter((t) => t.id !== touchId));
    const supabase = createClient();
    const { error } = await supabase
      .from('virtual_touches')
      .delete()
      .eq('id', touchId);
    if (error) {
      setTouches(prev);
      toast(error.message, 'error');
    }
  }

  const stats = useMemo(() => {
    const todayPrefix = new Date().toISOString().slice(0, 10);
    let fromPartner = 0;
    let todayCount = 0;
    for (const t of touches) {
      if (t.sender_id !== userId) fromPartner += 1;
      if (t.created_at.startsWith(todayPrefix)) todayCount += 1;
    }
    return {
      total: touches.length,
      fromPartner,
      todayCount,
    };
  }, [touches, userId]);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <span className="font-label text-label-md text-gold-accent uppercase tracking-widest">
            Romantic &amp; Emotional Experiences
          </span>
          <h1 className="font-display text-headline-lg-mobile md:text-headline-lg text-heading">
            Virtual Touch
          </h1>
          <p className="font-quote italic text-quote-md text-on-surface-variant">
            One tap sends an instant heartbeat; press and hold to send a warm,
            lingering pulse across the miles.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="rounded-xl bg-surface-container border border-champagne/30 px-4 py-2 text-center">
            <span className="font-label text-[10px] uppercase tracking-widest text-on-surface-muted block">
              Recent Touches
            </span>
            <span className="font-headline text-body-lg text-champagne tabular-nums">
              {stats.total}
            </span>
          </div>
          <div className="rounded-xl bg-surface-container border border-champagne/30 px-4 py-2 text-center">
            <span className="font-label text-[10px] uppercase tracking-widest text-on-surface-muted block">
              From {partnerName}
            </span>
            <span className="font-headline text-body-lg text-rose-accent tabular-nums">
              {stats.fromPartner}
            </span>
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
            has not been applied yet. Apply it in Supabase to enable Virtual Touch sync and history.
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Interactive Blush Heart Pad */}
        <section className="lg:col-span-7 rounded-[32px] bg-gradient-to-br from-[#FFF9FB] via-[#FFE5EE] to-[#FFD2E0] border border-[#F0A8BF] p-6 sm:p-8 shadow-[0_20px_60px_rgba(196,55,100,0.16)] flex flex-col items-center text-center gap-6 relative overflow-hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-16 -left-16 w-56 h-56 rounded-full bg-[#FFB6CA]/45 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-16 -right-16 w-64 h-64 rounded-full bg-[#FF94B2]/35 blur-3xl"
          />

          {incomingPulse && (
            <div
              role="status"
              aria-live="polite"
              className="relative z-10 w-full rounded-2xl bg-gradient-to-r from-[#D8416E] to-[#B82854] border border-white/60 px-4 py-3 shadow-lg flex flex-col items-center gap-1 animate-fade-in-up text-white"
            >
              <span className="inline-flex items-center gap-2 font-headline text-body-lg">
                <Sparkles className="w-4 h-4 text-[#FFE3EC] animate-pulse" />
                {incomingPulse.senderName} is thinking about you ❤️
              </span>
              <span className="font-body text-body-sm text-white/90">
                {incomingPulse.touchType === 'pulse'
                  ? `Long heart pulse (${(incomingPulse.durationMs / 1000).toFixed(1)}s)`
                  : 'Instant heartbeat'}
                {incomingPulse.message ? ` — “${incomingPulse.message}”` : ''}
              </span>
            </div>
          )}

          <div className="relative z-10 flex items-center justify-center py-6">
            {/* Soft Glowing Blush Pulse Rings */}
            <div
              aria-hidden="true"
              className={`absolute w-64 h-64 rounded-full border-2 border-[#E15880]/30 transition-transform duration-500 ${
                isHolding || incomingPulse || selfRipple
                  ? 'scale-125 border-[#D83D6B]/70 animate-ping'
                  : 'scale-100'
              }`}
            />
            <div
              aria-hidden="true"
              className={`absolute w-52 h-52 rounded-full bg-[#FF7CA0]/35 blur-2xl transition-all duration-300 ${
                isHolding || incomingPulse
                  ? 'scale-125 bg-[#FF5E8A]/45'
                  : 'scale-100'
              }`}
            />

            <button
              type="button"
              aria-label={`Send Virtual Touch to ${partnerName}. Tap for heartbeat, or press and hold for longer pulse.`}
              onPointerDown={handlePointerDown}
              onPointerUp={finishHold}
              onPointerLeave={cancelHold}
              onPointerCancel={cancelHold}
              disabled={sending || cooldownRemainingSec > 0}
              className={`relative z-10 w-44 h-44 sm:w-52 sm:h-52 rounded-full flex flex-col items-center justify-center gap-2 select-none touch-none border-4 transition-all duration-200 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#E15880]/50 ${
                isHolding
                  ? 'scale-110 bg-gradient-to-br from-[#FF6E93] via-[#E1376A] to-[#B01F4B] border-white shadow-[0_0_60px_rgba(225,55,106,0.6)]'
                  : incomingPulse
                    ? 'scale-105 bg-gradient-to-br from-[#FF7B9D] to-[#C92E5E] border-white shadow-[0_0_55px_rgba(225,55,106,0.5)]'
                    : 'bg-gradient-to-br from-[#FF87A5] via-[#DC4371] to-[#B62B57] border-white/85 shadow-[0_18px_45px_rgba(196,55,100,0.38)] hover:scale-105 hover:border-white'
              } disabled:opacity-75`}
            >
              <Heart
                className={`w-16 h-16 sm:w-20 sm:h-20 transition-transform duration-200 ${
                  isHolding || incomingPulse || selfRipple
                    ? 'text-white fill-white scale-110'
                    : 'text-[#FFF4F7] fill-[#FFE3EC]/90'
                }`}
              />
              <span className="font-label text-label-sm uppercase tracking-widest text-white">
                {isHolding
                  ? `Holding ${(holdElapsedMs / 1000).toFixed(1)}s...`
                  : cooldownRemainingSec > 0
                    ? `Wait ${cooldownRemainingSec}s`
                    : 'Tap or Hold'}
              </span>
            </button>
          </div>

          <div className="relative z-10 flex flex-wrap items-center justify-center gap-2.5">
            <Button
              type="button"
              size="sm"
              loading={sending}
              disabled={cooldownRemainingSec > 0}
              icon={<Heart className="w-4 h-4" />}
              onClick={() => void sendTouch('heartbeat', 300)}
            >
              Tap Heartbeat
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={sending || cooldownRemainingSec > 0}
              icon={<Hand className="w-4 h-4" />}
              onClick={() => void sendTouch('pulse', 2000)}
            >
              Send 2s Long Pulse
            </Button>
          </div>

          {/* Optional Whisper Note */}
          <div className="relative z-10 w-full max-w-md flex flex-col gap-2.5 pt-3 border-t border-[#E89FB6]/45">
            <div className="flex flex-wrap justify-center gap-1.5">
              {WHISPER_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setWhisper(preset)}
                  className={`rounded-full px-3 py-1 font-label text-label-sm border transition-colors ${
                    whisper === preset
                      ? 'bg-[#C43764] text-white border-[#C43764] shadow-sm'
                      : 'bg-white/75 text-[#6D233D] border-[#EDB5C8] hover:border-[#C43764]'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
            <input
              type="text"
              maxLength={200}
              value={whisper}
              onChange={(e) => setWhisper(e.target.value)}
              placeholder={`Add a quiet whisper for ${partnerName} (optional)...`}
              className="w-full min-w-0 rounded-2xl bg-white/90 border border-[#EDB5C8] px-4 py-2.5 text-body-sm text-[#4B1528] placeholder:text-[#A4677B] focus:outline-none focus:border-[#C43764]"
            />
          </div>
        </section>

        {/* Recent Touch History */}
        <section className="lg:col-span-5 rounded-3xl bg-surface-container/95 backdrop-blur-md border border-outline-variant p-5 sm:p-6 shadow-md flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-headline text-headline-md text-heading">
                Touch History
              </h2>
              <p className="font-body text-body-sm text-on-surface-variant">
                Synced in real time between {myName} and {partnerName}
              </p>
            </div>
            <Sparkles className="w-5 h-5 text-champagne shrink-0" />
          </div>

          {touches.length === 0 ? (
            <EmptyState
              icon={<Heart className="w-6 h-6" />}
              title="No touches sent yet"
              description="Tap or hold the heart to send your first heartbeat across the distance."
            />
          ) : (
            <ul className="flex flex-col gap-3 max-h-[500px] overflow-y-auto pr-1">
              {touches.map((touch) => {
                const isMine = touch.sender_id === userId;
                const senderLabel = resolveSenderName(touch.sender_id);
                return (
                  <li
                    key={touch.id}
                    className={`rounded-2xl border p-3.5 flex items-start justify-between gap-3 ${
                      isMine
                        ? 'bg-surface-container-low border-outline-variant'
                        : 'bg-[#FFE5EE] border-[#E79DB5]'
                    }`}
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 border ${
                          isMine
                            ? 'bg-white text-[#C43764] border-[#F0B8CA]'
                            : 'bg-gradient-to-br from-[#EE5B86] to-[#C43764] text-white border-white/70'
                        }`}
                      >
                        <Heart
                          className={`w-4 h-4 ${
                            touch.touch_type === 'pulse' ? 'fill-current' : ''
                          }`}
                        />
                      </div>
                      <div className="min-w-0 flex flex-col gap-0.5">
                        <span className="font-headline text-body-md text-heading">
                          {isMine ? `You → ${partnerName}` : `${senderLabel} → You`}
                        </span>
                        <span className="font-label text-label-sm text-champagne">
                          {touch.touch_type === 'pulse'
                            ? `Long Heart Pulse • ${(touch.duration_ms / 1000).toFixed(1)}s`
                            : 'Heartbeat Tap'}
                        </span>
                        {touch.message && (
                          <p className="font-quote italic text-body-sm text-on-surface-variant break-words mt-0.5">
                            “{touch.message}”
                          </p>
                        )}
                        <span className="inline-flex items-center gap-1 font-label text-[11px] text-on-surface-muted mt-1">
                          <Clock className="w-3 h-3" />
                          {formatRelativeTime(touch.created_at)} •{' '}
                          {new Date(touch.created_at).toLocaleTimeString([], {
                            hour: 'numeric',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                    </div>

                    {isMine && (
                      <button
                        type="button"
                        aria-label="Remove touch history item"
                        onClick={() => void handleDeleteTouch(touch.id)}
                        className="p-1.5 rounded-full text-on-surface-muted hover:text-error hover:bg-error/10 shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
