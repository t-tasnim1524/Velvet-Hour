'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Pause,
  Play,
  Trash2,
  Volume2,
  VolumeX,
  Heart,
  Loader2,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { formatAudioTime, normalizeWaveformPeaks } from '@/lib/voice-config';
import type { VoiceRecording } from '@/types/database';

interface VoiceTrackCardProps {
  recording: VoiceRecording;
  uploaderName: string;
  isOwner: boolean;
  isActive: boolean;
  highlighted?: boolean;
  onRequestPlay: (id: string) => void;
  onPlaybackEnded: (id: string) => void;
  onDelete: (recording: VoiceRecording) => Promise<void>;
  onRefreshSignedUrl?: (recording: VoiceRecording) => Promise<string | null>;
}

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5] as const;

export function VoiceTrackCard({
  recording,
  uploaderName,
  isOwner,
  isActive,
  highlighted = false,
  onRequestPlay,
  onPlaybackEnded,
  onDelete,
  onRefreshSignedUrl,
}: VoiceTrackCardProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const refreshedOnceRef = useRef(false);

  const [audioUrl, setAudioUrl] = useState<string>(recording.signed_url || '');
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState<number>(
    recording.duration_seconds ?? 0
  );
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [volume, setVolume] = useState<number>(0.9);
  const [muted, setMuted] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const peaks = useMemo(
    () => normalizeWaveformPeaks(recording.waveform_peaks, 40),
    [recording.waveform_peaks]
  );

  useEffect(() => {
    if (recording.signed_url) {
      setAudioUrl(recording.signed_url);
      refreshedOnceRef.current = false;
      setAudioError(null);
    }
  }, [recording.signed_url]);

  // Enforce single active track at a time
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!isActive && !audio.paused) {
      audio.pause();
      setIsPlaying(false);
      setIsBuffering(false);
    }
  }, [isActive]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.playbackRate = playbackRate;
  }, [playbackRate]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    try {
      audio.volume = muted ? 0 : volume;
      audio.muted = muted;
    } catch {
      // iOS Safari treats hardware volume as read-only; mute flag still applies
      audio.muted = muted;
    }
  }, [volume, muted]);

  async function ensureAudioSrc(): Promise<string | null> {
    if (audioUrl) return audioUrl;
    if (!onRefreshSignedUrl) return null;
    const fresh = await onRefreshSignedUrl(recording);
    if (fresh) {
      setAudioUrl(fresh);
      return fresh;
    }
    return null;
  }

  async function togglePlayPause() {
    const audio = audioRef.current;
    if (!audio) return;

    setAudioError(null);

    if (!audio.paused) {
      audio.pause();
      setIsPlaying(false);
      return;
    }

    onRequestPlay(recording.id);
    setIsBuffering(true);

    try {
      const resolvedUrl = await ensureAudioSrc();
      if (!resolvedUrl) {
        setIsBuffering(false);
        setAudioError('Audio link could not be prepared. Please refresh.');
        return;
      }
      if (audio.src !== resolvedUrl) {
        audio.src = resolvedUrl;
      }
      await audio.play();
      setIsPlaying(true);
    } catch (err) {
      setIsPlaying(false);
      setAudioError(
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Tap Play again to start audio on this device.'
          : 'Unable to play this recording right now.'
      );
    } finally {
      setIsBuffering(false);
    }
  }

  function seekToTime(targetSeconds: number) {
    const audio = audioRef.current;
    const effectiveMax = duration > 0 ? duration : audio?.duration || 0;
    if (!audio || !Number.isFinite(effectiveMax) || effectiveMax <= 0) return;

    const clamped = Math.max(0, Math.min(effectiveMax, targetSeconds));
    audio.currentTime = clamped;
    setCurrentTime(clamped);
  }

  function cyclePlaybackSpeed() {
    const idx = SPEED_OPTIONS.indexOf(
      playbackRate as (typeof SPEED_OPTIONS)[number]
    );
    const next = SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length];
    setPlaybackRate(next);
  }

  async function handleAudioElementError() {
    setIsPlaying(false);
    setIsBuffering(false);

    if (!refreshedOnceRef.current && onRefreshSignedUrl) {
      refreshedOnceRef.current = true;
      const freshUrl = await onRefreshSignedUrl(recording);
      if (freshUrl && audioRef.current) {
        setAudioUrl(freshUrl);
        audioRef.current.src = freshUrl;
        return;
      }
    }
    setAudioError('This recording failed to load. Please retry.');
  }

  async function handleConfirmDelete() {
    if (deleting) return;
    setDeleting(true);
    try {
      if (audioRef.current && !audioRef.current.paused) {
        audioRef.current.pause();
      }
      await onDelete(recording);
    } finally {
      setDeleting(false);
      setConfirmDelete(false);
    }
  }

  const effectiveDuration = duration > 0 ? duration : recording.duration_seconds || 0;
  const progressRatio =
    effectiveDuration > 0
      ? Math.min(1, Math.max(0, currentTime / effectiveDuration))
      : 0;

  const formattedDate = useMemo(() => {
    try {
      return new Intl.DateTimeFormat('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      }).format(new Date(recording.created_at));
    } catch {
      return '';
    }
  }, [recording.created_at]);

  return (
    <article
      id={`voice-recording-${recording.id}`}
      className={`rounded-xl bg-surface-container/92 border p-5 sm:p-6 shadow-xl shadow-dark-wine/40 transition-colors ${
        highlighted
          ? 'border-champagne ring-2 ring-champagne/75'
          : isPlaying
          ? 'border-champagne/65'
          : 'border-champagne/30 hover:border-champagne/50'
      }`}
    >
      <audio
        ref={audioRef}
        src={audioUrl || undefined}
        preload="metadata"
        onLoadedMetadata={(e) => {
          const dur = e.currentTarget.duration;
          if (Number.isFinite(dur) && dur > 0) {
            setDuration(dur);
          }
        }}
        onTimeUpdate={(e) => {
          setCurrentTime(e.currentTarget.currentTime);
        }}
        onPlay={() => {
          setIsPlaying(true);
          setIsBuffering(false);
          setAudioError(null);
        }}
        onPause={() => {
          setIsPlaying(false);
        }}
        onWaiting={() => setIsBuffering(true)}
        onCanPlay={() => setIsBuffering(false)}
        onEnded={() => {
          setIsPlaying(false);
          setCurrentTime(0);
          onPlaybackEnded(recording.id);
        }}
        onError={() => void handleAudioElementError()}
      />

      {/* Top Meta Row */}
      <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
        <div className="flex flex-col gap-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-label-sm font-label">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#4F1B2E] border border-[#DDA08E]/40 px-2.5 py-0.5 text-[#FAF0EE]">
              <Heart className="w-3 h-3 fill-[#DDA08E]/40" />
              {uploaderName}
            </span>
            {formattedDate && (
              <span className="text-on-surface-muted">{formattedDate}</span>
            )}
            {highlighted && (
              <span className="rounded-full bg-champagne/20 border border-champagne/55 px-2.5 py-0.5 text-champagne">
                New Note
              </span>
            )}
          </div>
          <h2 className="font-headline text-headline-md sm:text-headline-lg text-heading break-words">
            {recording.title}
          </h2>
        </div>

        {/* Owner-only delete controls */}
        {isOwner && (
          <div className="shrink-0">
            {confirmDelete ? (
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="danger"
                  loading={deleting}
                  onClick={() => void handleConfirmDelete()}
                >
                  Delete
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={deleting}
                  onClick={() => setConfirmDelete(false)}
                >
                  Cancel
                </Button>
              </div>
            ) : (
              <button
                type="button"
                aria-label={`Delete ${recording.title}`}
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center justify-center w-9 h-9 rounded-full border border-outline-variant/60 text-on-surface-muted hover:text-error hover:border-error/50 hover:bg-error/10 transition-colors touch-manipulation"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Optional personal message */}
      {recording.message && (
        <blockquote className="mb-4 rounded-lg bg-surface-container-low/80 border-l-2 border-champagne/65 px-4 py-2.5 font-quote italic text-quote-md text-warm-cream/95 whitespace-pre-wrap">
          “{recording.message}”
        </blockquote>
      )}

      {/* Custom Deep Wine & Rose Gold Studio Audio Player */}
      <div
        className={`rounded-xl bg-[#240914] border p-3.5 sm:p-4 flex flex-col gap-3 transition-shadow duration-300 ${
          isPlaying
            ? 'border-[#DDA08E]/75 shadow-[0_0_28px_rgba(221,160,142,0.22)]'
            : 'border-[#6B293F]/60'
        }`}
      >
        <div className="flex items-center gap-3.5 sm:gap-4">
          {/* Play / Pause Button (minimum 48x48 touch target) */}
          <button
            type="button"
            aria-label={
              isPlaying
                ? `Pause ${recording.title}`
                : `Play ${recording.title}`
            }
            onClick={() => void togglePlayPause()}
            className="shrink-0 w-12 h-12 rounded-full bg-primary text-on-primary border border-soft-ivory shadow-md shadow-dark-wine/60 flex items-center justify-center hover:bg-warm-cream active:scale-95 transition-[transform,background-color] duration-100 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-champagne"
          >
            {isBuffering ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : isPlaying ? (
              <Pause className="w-5 h-5 fill-current" />
            ) : (
              <Play className="w-5 h-5 fill-current translate-x-0.5" />
            )}
          </button>

          {/* Waveform + Scrubber */}
          <div className="flex-1 min-w-0 flex flex-col gap-1.5">
            <div
              role="group"
              aria-label="Audio waveform seek bar"
              className="relative h-10 flex items-end gap-[2px] sm:gap-[3px] select-none cursor-pointer"
              onClick={(e) => {
                if (effectiveDuration <= 0) return;
                const rect = e.currentTarget.getBoundingClientRect();
                const ratio = Math.min(
                  1,
                  Math.max(0, (e.clientX - rect.left) / rect.width)
                );
                seekToTime(ratio * effectiveDuration);
              }}
            >
              {peaks.map((peak, idx) => {
                const barThreshold = idx / peaks.length;
                const isPlayed = barThreshold <= progressRatio && progressRatio > 0;
                const liveLift =
                  isPlaying && isPlayed
                    ? 0.85 + 0.15 * Math.sin((currentTime * 6 + idx) * 0.9)
                    : 1;
                const heightPct = Math.max(
                  16,
                  Math.min(100, Math.round(peak * 100 * liveLift))
                );
                return (
                  <span
                    key={idx}
                    aria-hidden="true"
                    className={`flex-1 rounded-full transition-[background-color,height] duration-150 ${
                      isPlayed
                        ? 'bg-champagne'
                        : 'bg-dusty-rose/30 hover:bg-dusty-rose/55'
                    }`}
                    style={{ height: `${heightPct}%` }}
                  />
                );
              })}
            </div>

            {/* Accessible hairline scrubber + timestamps */}
            <div className="flex items-center gap-2.5">
              <span className="font-label text-[11px] tabular-nums text-champagne shrink-0">
                {formatAudioTime(currentTime)}
              </span>
              <input
                type="range"
                aria-label={`Seek ${recording.title}`}
                min={0}
                max={effectiveDuration > 0 ? effectiveDuration : 100}
                step={0.1}
                disabled={effectiveDuration <= 0}
                value={effectiveDuration > 0 ? currentTime : 0}
                onChange={(e) => seekToTime(Number(e.target.value))}
                className="flex-1 min-w-0 h-1.5 accent-champagne cursor-pointer disabled:opacity-40"
              />
              <span className="font-label text-[11px] tabular-nums text-on-surface-muted shrink-0">
                {effectiveDuration > 0
                  ? formatAudioTime(effectiveDuration)
                  : '--:--'}
              </span>
            </div>
          </div>
        </div>

        {/* Speed & Volume Secondary Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-champagne/15">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={cyclePlaybackSpeed}
              aria-label={`Playback speed ${playbackRate}x`}
              className="rounded-full bg-surface-container border border-champagne/35 px-3 py-1 font-label text-label-sm text-champagne hover:border-champagne hover:text-heading transition-colors touch-manipulation"
            >
              {playbackRate}x Speed
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              onClick={() => setMuted((prev) => !prev)}
              className="inline-flex items-center justify-center w-8 h-8 rounded-full text-champagne hover:bg-surface-container-high/70 transition-colors touch-manipulation"
            >
              {muted || volume === 0 ? (
                <VolumeX className="w-4 h-4" />
              ) : (
                <Volume2 className="w-4 h-4" />
              )}
            </button>
            <input
              type="range"
              aria-label={`Volume for ${recording.title}`}
              min={0}
              max={1}
              step={0.05}
              value={muted ? 0 : volume}
              onChange={(e) => {
                const next = Number(e.target.value);
                setVolume(next);
                if (next > 0 && muted) setMuted(false);
              }}
              className="w-20 sm:w-24 h-1.5 accent-champagne cursor-pointer"
            />
          </div>
        </div>

        {audioError && (
          <p
            role="alert"
            className="font-body text-body-sm text-dusty-rose pt-1"
          >
            {audioError}
          </p>
        )}
      </div>
    </article>
  );
}
