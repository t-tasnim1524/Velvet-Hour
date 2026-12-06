'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  Heart,
  Music2,
  Play,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { buildYouTubeThumbnailUrl, extractYouTubeId } from '@/lib/youtube';
import type { PartnerRole, SharedSong } from '@/types/database';
import { YouTubeMusicPlayer } from '@/components/our-music/YouTubeMusicPlayer';

interface OurMusicClientProps {
  spaceId: string;
  currentUserId: string;
  currentRole: PartnerRole;
  currentUserName: string;
  partnerName: string;
  initialSongs: SharedSong[];
}

export function OurMusicClient({
  spaceId,
  currentUserId,
  currentRole,
  currentUserName,
  partnerName,
  initialSongs,
}: OurMusicClientProps) {
  const searchParams = useSearchParams();
  const focusedSongId = searchParams.get('song');
  const { toast } = useToast();

  const [songs, setSongs] = useState<SharedSong[]>(initialSongs);
  const [activeSongId, setActiveSongId] = useState<string | null>(
    focusedSongId || initialSongs[0]?.id || null
  );
  const [filterMode, setFilterMode] = useState<'all' | 'favorites'>('all');

  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [customTitle, setCustomTitle] = useState('');
  const [personalMessage, setPersonalMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const previewVideoId = useMemo(
    () => extractYouTubeId(youtubeUrl),
    [youtubeUrl]
  );

  useEffect(() => {
    if (focusedSongId && songs.some((s) => s.id === focusedSongId)) {
      setActiveSongId(focusedSongId);
    }
  }, [focusedSongId, songs]);

  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    const supabase = createClient();

    const channel = supabase
      .channel(`our-music-${spaceId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'shared_songs',
          filter: `couple_space_id=eq.${spaceId}`,
        },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            const removedId = (payload.old as { id?: string })?.id;
            if (!removedId) return;
            setSongs((prev) => prev.filter((s) => s.id !== removedId));
            setActiveSongId((prev) => (prev === removedId ? null : prev));
            return;
          }

          const song = payload.new as SharedSong;
          setSongs((prev) => {
            if (prev.some((s) => s.id === song.id)) {
              return prev.map((s) => (s.id === song.id ? song : s));
            }
            return [song, ...prev];
          });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [spaceId]);

  function isSongFavorite(song: SharedSong): boolean {
    return song.favorited_by_partner1 || song.favorited_by_partner2;
  }

  function isMyFavorite(song: SharedSong): boolean {
    return currentRole === 'partner_1'
      ? song.favorited_by_partner1
      : song.favorited_by_partner2;
  }

  const displayedSongs = useMemo(() => {
    if (filterMode === 'favorites') {
      return songs.filter((s) => isSongFavorite(s));
    }
    return songs;
  }, [songs, filterMode]);

  const activeIndex = displayedSongs.findIndex((s) => s.id === activeSongId);
  const activeSong =
    (activeIndex >= 0 ? displayedSongs[activeIndex] : null) ??
    displayedSongs[0] ??
    null;

  async function handleAddSong(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    if (!previewVideoId) {
      toast('Please paste a valid YouTube or YouTube Music link.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/our-music', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          youtubeUrl: youtubeUrl.trim(),
          title: customTitle.trim(),
          message: personalMessage.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.song) {
        toast(json.error || 'Could not add song.', 'error');
        return;
      }

      const added = json.song as SharedSong;
      setSongs((prev) => [added, ...prev.filter((s) => s.id !== added.id)]);
      setActiveSongId(added.id);
      setYoutubeUrl('');
      setCustomTitle('');
      setPersonalMessage('');
      toast(`Added "${added.title}" to Our Music!`, 'success');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleFavorite(song: SharedSong) {
    const nextFav = !isMyFavorite(song);
    const col =
      currentRole === 'partner_1'
        ? 'favorited_by_partner1'
        : 'favorited_by_partner2';
    const prevSongs = songs;

    setSongs((prev) =>
      prev.map((s) => (s.id === song.id ? { ...s, [col]: nextFav } : s))
    );

    try {
      const res = await fetch(`/api/our-music/${song.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ favorite: nextFav }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Could not update favorite.');
      }
      toast(
        nextFav ? 'Saved to favorite songs!' : 'Removed from favorites.',
        'info'
      );
    } catch (err) {
      setSongs(prevSongs);
      toast(err instanceof Error ? err.message : 'Update failed.', 'error');
    }
  }

  async function handleRemoveSong(song: SharedSong) {
    if (!confirm(`Remove "${song.title}" from Our Music?`)) return;
    const prevSongs = songs;
    setSongs((prev) => prev.filter((s) => s.id !== song.id));
    if (activeSongId === song.id) {
      setActiveSongId(null);
    }

    try {
      const res = await fetch(`/api/our-music/${song.id}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Remove failed.');
      }
      toast('Song removed from playlist.', 'info');
    } catch (err) {
      setSongs(prevSongs);
      toast(err instanceof Error ? err.message : 'Remove failed.', 'error');
    }
  }

  return (
    <div className="flex flex-col gap-8">
      {/* Translucent Ruby Vinyl & Ice-Teal Turntable Listening Lounge Header */}
      <header className="relative rounded-2xl bg-gradient-to-br from-[#142F38]/92 via-[#1D424E]/92 to-[#0B2027]/95 border border-[#F0B962]/50 ring-1 ring-inset ring-[#45BFC6]/15 p-6 sm:p-8 shadow-[0_22px_60px_rgba(6,17,21,0.75)] flex items-center justify-between gap-6 overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 -right-16 w-72 h-72 rounded-full bg-[#B91C22]/22 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 left-12 w-72 h-72 rounded-full bg-[#F0B962]/14 blur-3xl"
        />
        <div className="relative flex flex-col gap-2">
          <span className="font-label text-label-sm uppercase tracking-[0.22em] text-[#F9D28A] flex items-center gap-2">
            <Music2 className="w-3.5 h-3.5 text-[#45BFC6]" />
            Our Music · Crimson Vinyl Lounge
          </span>
          <h1 className="font-display text-display-md sm:text-display-lg text-[#F7FCFC] leading-tight">
            Songs Between Our Miles
          </h1>
          <p className="font-quote italic text-quote-md text-[#C6E0E3]">
            Share a song you are listening to right now—spinning on your shared
            ruby turntable between cities.
          </p>
        </div>

        {/* Spinning Ruby-Crimson Vinyl with Emerald-Teal Center Label */}
        <div
          aria-hidden="true"
          className="relative hidden sm:flex items-center justify-center w-24 h-24 rounded-full bg-gradient-to-br from-[#D0232B] via-[#8F1218] to-[#560A0E] border-2 border-[#EA4C4E]/65 shadow-[0_0_34px_rgba(208,35,43,0.38)] shrink-0 vh-vinyl-spin"
        >
          <div className="absolute inset-2 rounded-full border border-[#FFE09E]/20" />
          <div className="absolute inset-4 rounded-full border border-[#FFE09E]/15" />
          <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#169AA3] to-[#0B6168] border-2 border-[#F0B962]/75 flex items-center justify-center shadow-inner">
            <div className="w-2 h-2 rounded-full bg-[#F9D28A]" />
          </div>
        </div>
      </header>

      {/* Active Minimal Music Player */}
      {activeSong && (
        <YouTubeMusicPlayer
          song={activeSong}
          sharedByLabel={
            activeSong.added_by === currentUserId
              ? `${currentUserName} (You)`
              : partnerName
          }
          isFavorite={isMyFavorite(activeSong)}
          onToggleFavorite={() => void handleToggleFavorite(activeSong)}
          hasPrev={activeIndex > 0}
          hasNext={activeIndex >= 0 && activeIndex < displayedSongs.length - 1}
          onPrev={() => {
            if (activeIndex > 0) {
              setActiveSongId(displayedSongs[activeIndex - 1].id);
            }
          }}
          onNext={() => {
            if (activeIndex >= 0 && activeIndex < displayedSongs.length - 1) {
              setActiveSongId(displayedSongs[activeIndex + 1].id);
            }
          }}
        />
      )}

      {/* Share a YouTube Song Form */}
      <form
        onSubmit={handleAddSong}
        className="rounded-2xl bg-surface-container border border-champagne/35 p-5 sm:p-6 flex flex-col gap-4"
      >
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-champagne" />
          <h2 className="font-headline text-headline-md text-heading">
            Share a Song with {partnerName}
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <input
            type="url"
            required
            value={youtubeUrl}
            onChange={(e) => setYoutubeUrl(e.target.value)}
            placeholder="Paste YouTube or YouTube Music link..."
            className="w-full rounded-lg bg-input-surface border border-outline-variant px-3.5 py-2.5 text-body-sm text-on-surface focus:outline-none focus:border-champagne"
          />
          <input
            type="text"
            maxLength={160}
            value={customTitle}
            onChange={(e) => setCustomTitle(e.target.value)}
            placeholder="Song title (optional — auto-fetched if left blank)"
            className="w-full rounded-lg bg-input-surface border border-outline-variant px-3.5 py-2.5 text-body-sm text-on-surface focus:outline-none focus:border-champagne"
          />
        </div>

        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
          <input
            type="text"
            maxLength={600}
            value={personalMessage}
            onChange={(e) => setPersonalMessage(e.target.value)}
            placeholder={`Personal note for ${partnerName} (optional)...`}
            className="flex-1 min-w-0 w-full rounded-lg bg-input-surface border border-outline-variant px-3.5 py-2.5 text-body-sm text-on-surface focus:outline-none focus:border-champagne"
          />
          <Button
            type="submit"
            loading={submitting}
            disabled={!previewVideoId || submitting}
            icon={<Plus className="w-4 h-4" />}
            className="shrink-0"
          >
            Add to Playlist
          </Button>
        </div>

        {youtubeUrl.trim() && (
          <div className="flex items-center gap-3 pt-1">
            {previewVideoId ? (
              <>
                <img
                  src={buildYouTubeThumbnailUrl(previewVideoId)}
                  alt="YouTube preview"
                  className="w-20 h-12 object-cover rounded border border-champagne/40"
                />
                <span className="font-label text-label-sm text-success">
                  Valid YouTube video detected ({previewVideoId})
                </span>
              </>
            ) : (
              <span className="font-label text-label-sm text-error">
                Could not detect a valid YouTube video ID from that link yet.
              </span>
            )}
          </div>
        )}
      </form>

      {/* Playlist Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setFilterMode('all')}
            className={`rounded-full px-4 py-1.5 font-label text-label-md border transition-colors touch-manipulation ${
              filterMode === 'all'
                ? 'bg-primary text-on-primary border-soft-ivory'
                : 'bg-surface-container text-on-surface-variant border-outline-variant hover:border-champagne'
            }`}
          >
            All Songs ({songs.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('favorites')}
            className={`rounded-full px-4 py-1.5 font-label text-label-md border transition-colors touch-manipulation ${
              filterMode === 'favorites'
                ? 'bg-primary text-on-primary border-soft-ivory'
                : 'bg-surface-container text-on-surface-variant border-outline-variant hover:border-champagne'
            }`}
          >
            Favorites ({songs.filter(isSongFavorite).length})
          </button>
        </div>
      </div>

      {/* Shared Playlist */}
      {displayedSongs.length === 0 ? (
        <EmptyState
          icon={<Music2 className="w-6 h-6" />}
          title={
            filterMode === 'favorites'
              ? 'No favorite songs yet'
              : 'Your shared playlist is waiting'
          }
          description="Paste any YouTube or YouTube Music link above to build a late-night soundtrack between your two cities."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {displayedSongs.map((song) => {
            const isActive = activeSong?.id === song.id;
            const sharedBy =
              song.added_by === currentUserId
                ? `${currentUserName} (You)`
                : partnerName;
            const fav = isMyFavorite(song);

            return (
              <article
                key={song.id}
                onClick={() => setActiveSongId(song.id)}
                className={`rounded-xl bg-gradient-to-br from-[#173842]/95 to-[#102931]/96 border p-4 flex items-center gap-4 cursor-pointer transition-all ${
                  isActive
                    ? 'border-[#F0B962] ring-2 ring-[#EA4C4E]/45 shadow-[0_0_26px_rgba(234,76,78,0.24)]'
                    : 'border-[#2A636E] hover:border-[#45BFC6]/70'
                }`}
              >
                <div className="relative w-24 h-16 shrink-0 rounded-lg overflow-hidden border border-champagne/30 bg-dark-wine">
                  <img
                    src={
                      song.thumbnail_url ||
                      buildYouTubeThumbnailUrl(song.youtube_video_id)
                    }
                    alt={song.title}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-dark-wine/35 flex items-center justify-center">
                    <Play className="w-5 h-5 text-soft-ivory fill-current" />
                  </div>
                </div>

                <div className="flex-1 min-w-0">
                  <span className="font-label text-[11px] text-champagne block">
                    {sharedBy}
                  </span>
                  <h3 className="font-headline text-body-lg text-heading truncate">
                    {song.title}
                  </h3>
                  {song.message ? (
                    <p className="font-quote italic text-body-sm text-warm-cream/90 truncate">
                      “{song.message}”
                    </p>
                  ) : (
                    <p className="font-body text-[12px] text-on-surface-muted truncate">
                      {song.channel_title}
                    </p>
                  )}
                </div>

                <div
                  className="flex items-center gap-1 shrink-0"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    aria-label={fav ? 'Unfavorite song' : 'Favorite song'}
                    onClick={() => void handleToggleFavorite(song)}
                    className={`p-2 rounded-full transition-colors touch-manipulation ${
                      fav
                        ? 'text-champagne bg-velvet-red/70'
                        : 'text-on-surface-muted hover:text-champagne'
                    }`}
                  >
                    <Heart className={`w-4 h-4 ${fav ? 'fill-current' : ''}`} />
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove ${song.title}`}
                    onClick={() => void handleRemoveSong(song)}
                    className="p-2 rounded-full text-on-surface-muted hover:text-error transition-colors touch-manipulation"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
