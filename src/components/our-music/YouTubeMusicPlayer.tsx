'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ExternalLink,
  Heart,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { formatAudioTime } from '@/lib/voice-config';
import type { SharedSong } from '@/types/database';

interface YTExtendedPlayer {
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  getCurrentTime: () => number;
  getDuration?: () => number;
  setVolume?: (volume: number) => void;
  mute?: () => void;
  unMute?: () => void;
  loadVideoById: (videoId: string, startSeconds?: number) => void;
  destroy: () => void;
}

interface YouTubeMusicPlayerProps {
  song: SharedSong | null;
  sharedByLabel: string;
  isFavorite: boolean;
  onToggleFavorite: () => void;
  onPrev: () => void;
  onNext: () => void;
  hasPrev: boolean;
  hasNext: boolean;
}

export function YouTubeMusicPlayer({
  song,
  sharedByLabel,
  isFavorite,
  onToggleFavorite,
  onPrev,
  onNext,
  hasPrev,
  hasNext,
}: YouTubeMusicPlayerProps) {
  const playerMountRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTExtendedPlayer | null>(null);
  const loadedVideoIdRef = useRef<string | null>(null);

  const [playerReady, setPlayerReady] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(85);
  const [muted, setMuted] = useState(false);
  const [embedError, setEmbedError] = useState<string | null>(null);

  const songVideoId = song?.youtube_video_id ?? null;

  // Load YouTube IFrame Player API once and bind compliant official player
  useEffect(() => {
    if (!songVideoId) return;
    let cancelled = false;
    setEmbedError(null);

    function createOrLoadPlayer() {
      if (cancelled || !playerMountRef.current || !window.YT?.Player) return;

      if (playerRef.current && loadedVideoIdRef.current !== songVideoId) {
        loadedVideoIdRef.current = songVideoId;
        setCurrentTime(0);
        setDuration(0);
        playerRef.current.loadVideoById(songVideoId!);
        return;
      }

      if (playerRef.current) return;

      loadedVideoIdRef.current = songVideoId;
      playerRef.current = new window.YT.Player(playerMountRef.current, {
        videoId: songVideoId!,
        playerVars: {
          rel: 0,
          modestbranding: 1,
          playsinline: 1,
          origin:
            typeof window !== 'undefined' ? window.location.origin : undefined,
        },
        events: {
          onReady: (ev) => {
            if (cancelled) return;
            const target = ev.target as unknown as YTExtendedPlayer;
            setPlayerReady(true);
            target.setVolume?.(volume);
            const dur = target.getDuration?.() ?? 0;
            if (dur > 0) setDuration(dur);
          },
          onStateChange: (ev) => {
            if (cancelled) return;
            // YT.PlayerState: 0 = ENDED, 1 = PLAYING, 2 = PAUSED
            if (ev.data === 1) {
              setIsPlaying(true);
              const dur = (ev.target as unknown as YTExtendedPlayer).getDuration?.() ?? 0;
              if (dur > 0) setDuration(dur);
            } else if (ev.data === 2) {
              setIsPlaying(false);
            } else if (ev.data === 0) {
              setIsPlaying(false);
              if (hasNext) onNext();
            }
          },
          onError: (ev) => {
            if (cancelled) return;
            setIsPlaying(false);
            if (ev.data === 101 || ev.data === 150) {
              setEmbedError(
                'The uploader disabled embedded playback for this track. Open it directly on YouTube below.'
              );
            } else {
              setEmbedError('Unable to load YouTube playback for this video.');
            }
          },
        },
      }) as unknown as YTExtendedPlayer;
    }

    if (window.YT?.Player) {
      createOrLoadPlayer();
    } else {
      const prevCallback = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        prevCallback?.();
        createOrLoadPlayer();
      };
      if (!document.getElementById('youtube-iframe-api')) {
        const script = document.createElement('script');
        script.id = 'youtube-iframe-api';
        script.src = 'https://www.youtube.com/iframe_api';
        document.body.appendChild(script);
      }
    }

    return () => {
      cancelled = true;
    };
  }, [songVideoId, hasNext, onNext, volume]);

  // Poll official player currentTime cleanly while playing
  useEffect(() => {
    if (!isPlaying || !playerReady) return;
    const timer = window.setInterval(() => {
      const p = playerRef.current;
      if (!p) return;
      const t = p.getCurrentTime?.() ?? 0;
      const d = p.getDuration?.() ?? 0;
      if (Number.isFinite(t)) setCurrentTime(t);
      if (Number.isFinite(d) && d > 0) setDuration(d);
    }, 500);
    return () => window.clearInterval(timer);
  }, [isPlaying, playerReady]);

  useEffect(() => {
    return () => {
      if (playerRef.current) {
        playerRef.current.destroy();
        playerRef.current = null;
      }
    };
  }, []);

  if (!song) return null;

  function togglePlay() {
    const p = playerRef.current;
    if (!p || !playerReady) return;
    if (isPlaying) {
      p.pauseVideo();
    } else {
      p.playVideo();
    }
  }

  return (
    <section
      aria-label="Now playing"
      className="rounded-2xl bg-gradient-to-br from-[#163640]/95 via-[#102931]/95 to-[#0B1E24]/97 border border-[#F0B962]/45 ring-1 ring-inset ring-[#45BFC6]/15 p-5 sm:p-6 shadow-[0_22px_56px_rgba(6,17,21,0.75)] flex flex-col gap-5"
    >
      <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
        {/* Official Compliant YouTube Embed Stage (visible, unobscured minimal frame) */}
        <div className="md:col-span-5">
          <div className="relative aspect-video w-full rounded-xl overflow-hidden border border-[#F0B962]/40 bg-[#0A1D23] shadow-lg">
            <div ref={playerMountRef} className="w-full h-full" />
          </div>
        </div>

        {/* Song Metadata & Minimal Controls */}
        <div className="md:col-span-7 flex flex-col gap-3 min-w-0">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <span className="font-label text-label-sm uppercase tracking-widest text-[#F9D28A]">
                Spinning Now · Shared by {sharedByLabel}
              </span>
              <h2 className="font-headline text-headline-md sm:text-headline-lg text-[#F7FCFC] mt-1 line-clamp-2">
                {song.title}
              </h2>
              <p className="font-label text-label-sm text-[#8EB2B8]">
                {song.channel_title}
              </p>
            </div>

            <button
              type="button"
              aria-label={isFavorite ? 'Remove from favorites' : 'Save to favorites'}
              onClick={onToggleFavorite}
              className={`shrink-0 w-10 h-10 rounded-full border flex items-center justify-center transition-colors touch-manipulation ${
                isFavorite
                  ? 'bg-[#B91C22] border-[#F0B962] text-[#FFE09E]'
                  : 'bg-[#102B33] border-[#2A636E] text-[#8EB2B8] hover:border-[#F0B962] hover:text-[#F0B962]'
              }`}
            >
              <Heart className={`w-4 h-4 ${isFavorite ? 'fill-current' : ''}`} />
            </button>
          </div>

          {song.message && (
            <blockquote className="rounded-lg bg-surface-container-low/80 border-l-2 border-champagne/60 px-3.5 py-2 font-quote italic text-quote-md text-warm-cream">
              “{song.message}”
            </blockquote>
          )}

          {/* Scrubber */}
          <div className="flex items-center gap-2.5 pt-1">
            <span className="font-label text-[11px] tabular-nums text-champagne">
              {formatAudioTime(currentTime)}
            </span>
            <input
              type="range"
              aria-label="Seek song progress"
              min={0}
              max={duration > 0 ? duration : 100}
              step={1}
              disabled={!playerReady || duration <= 0}
              value={duration > 0 ? currentTime : 0}
              onChange={(e) => {
                const nextSec = Number(e.target.value);
                setCurrentTime(nextSec);
                playerRef.current?.seekTo(nextSec, true);
              }}
              className="flex-1 h-1.5 accent-champagne cursor-pointer disabled:opacity-40"
            />
            <span className="font-label text-[11px] tabular-nums text-on-surface-muted">
              {duration > 0 ? formatAudioTime(duration) : '--:--'}
            </span>
          </div>

          {/* Transport + Volume Row */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                aria-label="Previous song"
                disabled={!hasPrev}
                onClick={onPrev}
                className="w-10 h-10 rounded-full bg-surface-container-low border border-champagne/30 text-heading flex items-center justify-center hover:border-champagne disabled:opacity-40 touch-manipulation"
              >
                <SkipBack className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label={isPlaying ? 'Pause song' : 'Play song'}
                onClick={togglePlay}
                className="w-12 h-12 rounded-full bg-primary text-on-primary border border-soft-ivory shadow-lg shadow-dark-wine/60 flex items-center justify-center hover:bg-warm-cream touch-manipulation"
              >
                {isPlaying ? (
                  <Pause className="w-5 h-5 fill-current" />
                ) : (
                  <Play className="w-5 h-5 fill-current translate-x-0.5" />
                )}
              </button>
              <button
                type="button"
                aria-label="Next song"
                disabled={!hasNext}
                onClick={onNext}
                className="w-10 h-10 rounded-full bg-surface-container-low border border-champagne/30 text-heading flex items-center justify-center hover:border-champagne disabled:opacity-40 touch-manipulation"
              >
                <SkipForward className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label={muted ? 'Unmute player' : 'Mute player'}
                onClick={() => {
                  const nextMuted = !muted;
                  setMuted(nextMuted);
                  if (nextMuted) playerRef.current?.mute?.();
                  else playerRef.current?.unMute?.();
                }}
                className="w-8 h-8 rounded-full text-champagne flex items-center justify-center hover:bg-surface-container-high touch-manipulation"
              >
                {muted || volume === 0 ? (
                  <VolumeX className="w-4 h-4" />
                ) : (
                  <Volume2 className="w-4 h-4" />
                )}
              </button>
              <input
                type="range"
                aria-label="Player volume"
                min={0}
                max={100}
                step={5}
                value={muted ? 0 : volume}
                onChange={(e) => {
                  const nextVol = Number(e.target.value);
                  setVolume(nextVol);
                  if (muted && nextVol > 0) {
                    setMuted(false);
                    playerRef.current?.unMute?.();
                  }
                  playerRef.current?.setVolume?.(nextVol);
                }}
                className="w-20 sm:w-24 h-1.5 accent-champagne cursor-pointer"
              />
            </div>
          </div>

          {embedError && (
            <div className="rounded-lg bg-error/15 border border-error/45 px-3 py-2 flex items-center justify-between gap-2 text-body-sm text-soft-ivory">
              <span className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-error shrink-0" />
                {embedError}
              </span>
              <a
                href={song.youtube_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-label text-label-sm text-champagne underline shrink-0"
              >
                Open <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
