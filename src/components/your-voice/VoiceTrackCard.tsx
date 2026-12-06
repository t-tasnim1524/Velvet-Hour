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
      className={`rounded-2xl bg-gradient-to-br from-[#4B0C12]/94 via-[#37070C]/95 to-[#220407]/96 border ring-1 ring-inset ring-[#D8B178]/20 p-5 sm:p-6 shadow-[0_20px_52px_rgba(14,3,5,0.72)] transition-all duration-200 relative overflow-hidden ${
        highlighted
          ? 'border-[#E8CA98] ring-2 ring-[#D8B178]/70'
          : isPlaying
          ? 'border-[#D8B178]/85 shadow-[0_22px_56px_rgba(18,4,6,0.82),0_0_28px_rgba(216,177,120,0.16)]'
          : 'border-[#D8B178]/45 hover:border-[#D8B178]/75'
      }`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-16 -right-16 w-48 h-48 rounded-full bg-[#A81D24]/20 blur-2xl"
      />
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

      {/* Ornamental Now Playing Top Divider */}
      <div className="relative flex items-center justify-center gap-3 mb-4 text-[#E8CA98]/90">
        <span className="h-px flex-1 bg-gradient-to-r from-transparent via-[#D8B178]/45 to-[#D8B178]/75" />
        <span className="font-label text-[10px] uppercase tracking-[0.28em]">
          {isPlaying ? 'Now Playing' : 'Voice Note'}
        </span>
        <span className="h-px flex-1 bg-gradient-to-l from-transparent via-[#D8B178]/45 to-[#D8B178]/75" />
      </div>

      {/* Top Meta Row */}
      <div className="relative flex flex-wrap items-start justify-between gap-3 mb-3">
        <div className="flex flex-col gap-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-label-sm font-label">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#5B1018]/90 border border-[#D8B178]/45 px-2.5 py-0.5 text-[#F7ECE6]">
              <Heart className="w-3 h-3 fill-[#D89195] text-[#D89195]" />
              {uploaderName}
            </span>
            {formattedDate && (
              <span className="text-[#C9A39D]">{formattedDate}</span>
            )}
            {highlighted && (
              <span className="rounded-full bg-[#D8B178]/20 border border-[#D8B178]/60 px-2.5 py-0.5 text-[#E8CA98]">
                New Note
              </span>
            )}
          </div>
          <h2 className="font-headline text-headline-md sm:text-headline-lg text-[#FAF1EC] break-words">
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
                className="inline-flex items-center justify-center w-9 h-9 rounded-full border border-[#D8B178]/35 text-[#C9A39D] hover:text-[#F28B8C] hover:border-[#F28B8C]/55 hover:bg-[#F28B8C]/10 transition-colors touch-manipulation"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Optional personal message */}
      {recording.message && (
        <blockquote className="relative mb-4 rounded-lg bg-[#270609]/85 border-l-2 border-[#D8B178]/70 px-4 py-2.5 font-quote italic text-quote-md text-[#EDD6CA] whitespace-pre-wrap">
          “{recording.message}”
        </blockquote>
      )}

      {/* Custom Crimson Velvet & Brushed Gold Audio Player */}
      <div
        className={`relative rounded-xl bg-gradient-to-b from-[#2E060A]/94 to-[#1B0406]/96 border p-3.5 sm:p-4 flex flex-col gap-3 transition-shadow duration-300 ${
          isPlaying
            ? 'border-[#D8B178]/85 shadow-[0_0_28px_rgba(216,177,120,0.22)]'
            : 'border-[#D8B178]/40'
        }`}
      >
        <div className="flex items-center gap-3.5 sm:gap-4">
          {/* Play / Pause Gold Disc Button (minimum 48x48 touch target) */}
          <button
            type="button"
            aria-label={
              isPlaying
                ? `Pause ${recording.title}`
                : `Play ${recording.title}`
            }
            onClick={() => void togglePlayPause()}
            className="shrink-0 w-12 h-12 rounded-full bg-gradient-to-br from-[#F1D5A2] via-[#D8B178] to-[#AC7F44] text-[#270508] border border-[#F6E4BE]/75 shadow-[0_0_24px_rgba(216,177,120,0.34)] flex items-center justify-center hover:brightness-105 active:scale-95 transition-[transform,filter] duration-100 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E8CA98]"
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
                        ? 'bg-gradient-to-t from-[#B8884B] via-[#D8B178] to-[#F3DCB0]'
                        : 'bg-[#D89195]/28 hover:bg-[#D89195]/55'
                    }`}
                    style={{ height: `${heightPct}%` }}
                  />
                );
              })}
            </div>

            {/* Accessible hairline scrubber + timestamps */}
            <div className="flex items-center gap-2.5">
              <span className="font-label text-[11px] tabular-nums text-[#E8CA98] shrink-0">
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
                className="flex-1 min-w-0 h-1.5 accent-[#D8B178] cursor-pointer disabled:opacity-40"
              />
              <span className="font-label text-[11px] tabular-nums text-[#C9A39D] shrink-0">
                {effectiveDuration > 0
                  ? formatAudioTime(effectiveDuration)
                  : '--:--'}
              </span>
            </div>
          </div>
        </div>

        {/* Speed & Volume Secondary Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#D8B178]/20">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={cyclePlaybackSpeed}
              aria-label={`Playback speed ${playbackRate}x`}
              className="rounded-full bg-[#3A080D]/90 border border-[#D8B178]/40 px-3 py-1 font-label text-label-sm text-[#E8CA98] hover:border-[#E8CA98] hover:text-[#FAF1EC] transition-colors touch-manipulation"
            >
              {playbackRate}x Speed
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              onClick={() => setMuted((prev) => !prev)}
              className="inline-flex items-center justify-center w-8 h-8 rounded-full text-[#E8CA98] hover:bg-[#4E0D14]/80 transition-colors touch-manipulation"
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
              className="w-20 sm:w-24 h-1.5 accent-[#D8B178] cursor-pointer"
            />
          </div>
        </div>

        {audioError && (
          <p
            role="alert"
            className="font-body text-body-sm text-[#F28B8C] pt-1"
          >
            {audioError}
          </p>
        )}
      </div>
    </article>
  );
}
