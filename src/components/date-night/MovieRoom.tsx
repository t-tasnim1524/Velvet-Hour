'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Film,
  Play,
  Pause,
  Send,
  Plus,
  DoorOpen,
  AlertCircle,
  Power,
  RefreshCw,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { extractYouTubeId } from '@/lib/youtube';
import type { DateMessage, DateReaction, DateRoom } from '@/types/database';

declare global {
  interface Window {
    YT?: {
      Player: new (
        el: HTMLElement | string,
        opts: {
          videoId: string;
          playerVars?: Record<string, unknown>;
          events?: {
            onReady?: (e: { target: YTPlayer }) => void;
            onStateChange?: (e: { data: number; target: YTPlayer }) => void;
            onError?: (e: { data: number }) => void;
          };
        }
      ) => YTPlayer;
      PlayerState?: {
        PLAYING: number;
        PAUSED: number;
      };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

interface YTPlayer {
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  getCurrentTime: () => number;
  loadVideoById: (videoId: string, startSeconds?: number) => void;
  destroy: () => void;
}

const REACTION_EMOJIS = ['❤️', '🥂', '✨', '🍿', '🥹'];

interface FloatingReaction {
  id: string;
  emoji: string;
  xOffset: number;
}

interface MovieRoomProps {
  spaceId: string;
  userId: string;
  userName: string;
  partnerName: string;
  initialRooms: DateRoom[];
  onRoomSelected?: (room: DateRoom | null) => void;
}

export function MovieRoom({
  spaceId,
  userId,
  userName,
  partnerName,
  initialRooms,
  onRoomSelected,
}: MovieRoomProps) {
  const { toast } = useToast();
  const [rooms, setRooms] = useState<DateRoom[]>(initialRooms);
  const [activeRoom, setActiveRoom] = useState<DateRoom | null>(
    initialRooms.find((r) => r.status === 'active') ?? null
  );

  const [newRoomTitle, setNewRoomTitle] = useState('Candlelight Cinema');
  const [youtubeInput, setYoutubeInput] = useState('');
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [creating, setCreating] = useState(false);
  const [joining, setJoining] = useState(false);

  const [messages, setMessages] = useState<DateMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [floatingReactions, setFloatingReactions] = useState<
    FloatingReaction[]
  >([]);
  const [embedError, setEmbedError] = useState<string | null>(null);
  const [seekSeconds, setSeekSeconds] = useState(0);

  const playerContainerRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayer | null>(null);
  const suppressSyncRef = useRef(false);

  useEffect(() => {
    onRoomSelected?.(activeRoom);
  }, [activeRoom, onRoomSelected]);

  const loadMessages = useCallback(async (roomId: string) => {
    if (!isSupabaseConfigured()) return;
    const supabase = createClient();
    const { data } = await supabase
      .from('date_messages')
      .select('*')
      .eq('room_id', roomId)
      .order('created_at', { ascending: true })
      .limit(100);
    if (data) setMessages(data as DateMessage[]);
  }, []);

  useEffect(() => {
    if (activeRoom) {
      loadMessages(activeRoom.id);
      setYoutubeInput(activeRoom.youtube_url || '');
      setSeekSeconds(Math.round(activeRoom.playback_position || 0));
      setEmbedError(null);
    } else {
      setMessages([]);
    }
  }, [activeRoom?.id, loadMessages]);

  const spawnFloatingEmoji = useCallback((emoji: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const xOffset = Math.floor(Math.random() * 60) - 30;
    setFloatingReactions((prev) => [...prev.slice(-12), { id, emoji, xOffset }]);
    setTimeout(() => {
      setFloatingReactions((prev) => prev.filter((item) => item.id !== id));
    }, 2100);
  }, []);

  // Load YouTube IFrame API & mount player when activeRoom has a video ID
  useEffect(() => {
    if (!activeRoom?.youtube_video_id) {
      if (playerRef.current) {
        playerRef.current.destroy();
        playerRef.current = null;
      }
      return;
    }

    let cancelled = false;
    setEmbedError(null);

    function initPlayer() {
      if (cancelled || !playerContainerRef.current || !window.YT?.Player) return;

      if (playerRef.current) {
        playerRef.current.destroy();
        playerRef.current = null;
      }

      // Compute late-join offset if currently playing
      let startAt = activeRoom?.playback_position || 0;
      if (activeRoom?.is_playing && activeRoom.playback_updated_at) {
        const elapsed =
          (Date.now() - new Date(activeRoom.playback_updated_at).getTime()) /
          1000;
        if (elapsed > 0 && elapsed < 14400) {
          startAt += elapsed;
        }
      }

      playerRef.current = new window.YT.Player(playerContainerRef.current, {
        videoId: activeRoom!.youtube_video_id,
        playerVars: {
          start: Math.floor(startAt),
          rel: 0,
          modestbranding: 1,
        },
        events: {
          onReady: (e) => {
            if (activeRoom?.is_playing) {
              suppressSyncRef.current = true;
              e.target.playVideo();
              setTimeout(() => {
                suppressSyncRef.current = false;
              }, 500);
            }
          },
          onError: (e) => {
            if (e.data === 101 || e.data === 150) {
              setEmbedError(
                'The video owner disabled playback on external websites (YouTube embed restriction). Please choose another embeddable YouTube video.'
              );
            } else {
              setEmbedError(
                'This YouTube video could not be loaded. Check the URL or try another video.'
              );
            }
          },
        },
      });
    }

    if (window.YT?.Player) {
      initPlayer();
    } else {
      window.onYouTubeIframeAPIReady = () => initPlayer();
      if (!document.getElementById('yt-iframe-api')) {
        const tag = document.createElement('script');
        tag.id = 'yt-iframe-api';
        tag.src = 'https://www.youtube.com/iframe_api';
        document.body.appendChild(tag);
      }
    }

    return () => {
      cancelled = true;
    };
  }, [activeRoom?.id, activeRoom?.youtube_video_id]);

  // Realtime sync for playback state, live chat, and reactions
  useEffect(() => {
    if (!activeRoom || !isSupabaseConfigured()) return;
    const supabase = createClient();

    const channel = supabase
      .channel(`movie-room-${activeRoom.id}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'date_rooms',
          filter: `id=eq.${activeRoom.id}`,
        },
        (payload) => {
          const updated = payload.new as DateRoom;
          setActiveRoom(updated);
          setRooms((prev) =>
            prev.map((r) => (r.id === updated.id ? updated : r))
          );

          const player = playerRef.current;
          if (player && !suppressSyncRef.current) {
            const current = player.getCurrentTime?.() ?? 0;
            if (Math.abs(current - updated.playback_position) > 2.5) {
              player.seekTo(updated.playback_position, true);
            }
            if (updated.is_playing) {
              player.playVideo();
            } else {
              player.pauseVideo();
            }
            setSeekSeconds(Math.round(updated.playback_position));
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'date_messages',
          filter: `room_id=eq.${activeRoom.id}`,
        },
        (payload) => {
          const msg = payload.new as DateMessage;
          setMessages((prev) =>
            prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]
          );
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'date_reactions',
          filter: `room_id=eq.${activeRoom.id}`,
        },
        (payload) => {
          const reaction = payload.new as DateReaction;
          if (reaction.sender_id !== userId) {
            spawnFloatingEmoji(reaction.emoji);
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [activeRoom?.id, spawnFloatingEmoji, userId]);

  async function handleCreateRoom(e: React.FormEvent) {
    e.preventDefault();
    if (!isSupabaseConfigured()) return;
    setCreating(true);
    try {
      const supabase = createClient();
      const videoId = extractYouTubeId(youtubeInput) || '';
      if (youtubeInput.trim() && !videoId) {
        toast('Could not recognize a valid YouTube URL.', 'error');
        setCreating(false);
        return;
      }

      const code = Math.random().toString(36).substring(2, 8).toUpperCase();
      const { data, error } = await supabase
        .from('date_rooms')
        .insert({
          couple_space_id: spaceId,
          created_by: userId,
          room_code: code,
          title: newRoomTitle.trim() || 'Velvet Cinema Room',
          youtube_url: youtubeInput.trim(),
          youtube_video_id: videoId,
          status: 'active',
        })
        .select('*')
        .single();

      if (error || !data) {
        toast(error?.message || 'Could not create movie room.', 'error');
        return;
      }

      const created = data as DateRoom;
      setRooms((prev) => [created, ...prev]);
      setActiveRoom(created);
      toast(`Movie room "${created.title}" created!`, 'success');
    } finally {
      setCreating(false);
    }
  }

  async function handleJoinByCode(e: React.FormEvent) {
    e.preventDefault();
    if (!joinCodeInput.trim() || joining) return;
    setJoining(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from('date_rooms')
        .select('*')
        .eq('couple_space_id', spaceId)
        .eq('room_code', joinCodeInput.trim().toUpperCase())
        .maybeSingle();

      if (error || !data) {
        toast('Room code not found in your Couple Space.', 'error');
        return;
      }

      setActiveRoom(data as DateRoom);
      toast('Joined movie room!', 'success');
    } finally {
      setJoining(false);
    }
  }

  async function handleSetVideo(e: React.FormEvent) {
    e.preventDefault();
    if (!activeRoom) return;
    const videoId = extractYouTubeId(youtubeInput);
    if (!videoId) {
      toast('Please enter a valid YouTube video URL.', 'error');
      return;
    }
    setEmbedError(null);
    const supabase = createClient();
    const { data, error } = await supabase
      .from('date_rooms')
      .update({
        youtube_url: youtubeInput.trim(),
        youtube_video_id: videoId,
        is_playing: false,
        playback_position: 0,
        playback_updated_at: new Date().toISOString(),
      })
      .eq('id', activeRoom.id)
      .select('*')
      .single();

    if (error) {
      toast(error.message, 'error');
      return;
    }
    setActiveRoom(data as DateRoom);
    toast('Video loaded for both partners.', 'success');
  }

  async function syncPlayback(isPlaying: boolean, positionOverride?: number) {
    if (!activeRoom) return;
    const currentPos =
      positionOverride !== undefined
        ? positionOverride
        : playerRef.current?.getCurrentTime?.() ?? activeRoom.playback_position;

    suppressSyncRef.current = true;
    if (positionOverride !== undefined) {
      playerRef.current?.seekTo(positionOverride, true);
    }
    if (isPlaying) {
      playerRef.current?.playVideo();
    } else {
      playerRef.current?.pauseVideo();
    }
    setTimeout(() => {
      suppressSyncRef.current = false;
    }, 500);

    const supabase = createClient();
    const { data } = await supabase
      .from('date_rooms')
      .update({
        is_playing: isPlaying,
        playback_position: currentPos,
        playback_updated_at: new Date().toISOString(),
      })
      .eq('id', activeRoom.id)
      .select('*')
      .single();

    if (data) setActiveRoom(data as DateRoom);
  }

  async function handleEndRoom() {
    if (!activeRoom) return;
    const endedRoom = activeRoom;
    const prevRooms = rooms;
    setRooms((prev) =>
      prev.map((r) => (r.id === endedRoom.id ? { ...r, status: 'ended' } : r))
    );
    setActiveRoom(null);

    const supabase = createClient();
    const { error } = await supabase
      .from('date_rooms')
      .update({ status: 'ended', is_playing: false })
      .eq('id', endedRoom.id);
    if (error) {
      setRooms(prevRooms);
      setActiveRoom(endedRoom);
      toast(error.message, 'error');
      return;
    }
    toast('Movie night room ended.', 'info');
  }

  async function handleSendMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!activeRoom || !chatInput.trim()) return;
    const text = chatInput.trim();
    setChatInput('');
    const supabase = createClient();
    const { error } = await supabase.from('date_messages').insert({
      room_id: activeRoom.id,
      couple_space_id: spaceId,
      sender_id: userId,
      message: text,
    });
    if (error) {
      toast(error.message, 'error');
    }
  }

  async function handleSendReaction(emoji: string) {
    if (!activeRoom) return;
    spawnFloatingEmoji(emoji);
    const supabase = createClient();
    await supabase.from('date_reactions').insert({
      room_id: activeRoom.id,
      couple_space_id: spaceId,
      sender_id: userId,
      emoji,
    });
  }

  if (!activeRoom) {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 rounded-xl bg-surface-container border border-champagne/30 shadow-sm p-6 flex flex-col gap-5">
          <div>
            <span className="font-label text-label-sm text-gold-accent uppercase tracking-widest">
              Synchronized Cinema
            </span>
            <h2 className="font-headline text-headline-md text-heading">
              Create a Movie Room
            </h2>
          </div>

          <form onSubmit={handleCreateRoom} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="font-label text-label-md text-heading">
                Room Title
              </label>
              <input
                type="text"
                value={newRoomTitle}
                onChange={(e) => setNewRoomTitle(e.target.value)}
                className="w-full rounded-lg bg-input-surface border border-outline-variant px-4 py-2.5 text-body-md text-on-surface focus:outline-none focus:border-champagne"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="font-label text-label-md text-heading">
                YouTube Video URL (Optional now)
              </label>
              <input
                type="url"
                value={youtubeInput}
                onChange={(e) => setYoutubeInput(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=..."
                className="w-full rounded-lg bg-input-surface border border-outline-variant px-4 py-2.5 text-body-md text-on-surface placeholder:text-on-surface-muted focus:outline-none focus:border-champagne"
              />
            </div>

            <Button
              type="submit"
              loading={creating}
              icon={<Plus className="w-4 h-4" />}
            >
              Open Movie Room
            </Button>
          </form>
        </div>

        <div className="lg:col-span-5 flex flex-col gap-5">
          <div className="rounded-xl bg-surface-container border border-champagne/30 shadow-sm p-6 flex flex-col gap-4">
            <h3 className="font-headline text-headline-md text-heading">
              Join Room by Code
            </h3>
            <form onSubmit={handleJoinByCode} className="flex flex-wrap sm:flex-nowrap gap-2">
              <input
                type="text"
                value={joinCodeInput}
                onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                placeholder="ROOM CODE"
                className="flex-1 min-w-0 w-full rounded-lg bg-input-surface border border-outline-variant px-3.5 py-2 text-body-md text-on-surface placeholder:text-on-surface-muted uppercase tracking-widest focus:outline-none focus:border-champagne"
              />
              <Button
                type="submit"
                variant="secondary"
                loading={joining}
                icon={<DoorOpen className="w-4 h-4" />}
                className="shrink-0"
              >
                Join
              </Button>
            </form>
          </div>

          <div className="rounded-xl bg-surface-container border border-champagne/25 shadow-sm p-6 flex flex-col gap-3">
            <h3 className="font-headline text-body-lg text-heading">
              Active &amp; Recent Rooms
            </h3>
            {rooms.length === 0 ? (
              <p className="font-body text-body-sm text-on-surface-variant">
                No rooms opened yet tonight.
              </p>
            ) : (
              <div className="flex flex-col gap-2">
                {rooms.slice(0, 5).map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setActiveRoom(r)}
                    className="text-left rounded-lg bg-surface-container-low border border-outline-variant hover:border-sage/70 px-4 py-3 flex items-center justify-between transition-colors"
                  >
                    <div>
                      <span className="font-label text-label-md text-heading block">
                        {r.title}
                      </span>
                      <span className="font-body text-label-sm text-sage-accent">
                        Code: {r.room_code} • {r.status}
                      </span>
                    </div>
                    <DoorOpen className="w-4 h-4 text-gold-accent" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* Player & Sync Controls */}
      <div className="xl:col-span-8 flex flex-col gap-4">
        <div className="rounded-xl bg-muted-teal border border-champagne/40 p-4 flex flex-wrap items-center justify-between gap-3 text-warm-ivory shadow-sm">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-sage animate-pulse" />
              <span className="font-label text-label-sm text-champagne uppercase tracking-widest">
                Room {activeRoom.room_code} • {activeRoom.status}
              </span>
            </div>
            <h2 className="font-headline text-headline-md text-warm-ivory">
              {activeRoom.title}
            </h2>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => setActiveRoom(null)}
            >
              Switch Room
            </Button>
            <Button
              type="button"
              size="sm"
              variant="danger"
              icon={<Power className="w-3.5 h-3.5" />}
              onClick={handleEndRoom}
            >
              End Room
            </Button>
          </div>
        </div>

        {/* YouTube Player Stage */}
        <div className="relative rounded-xl overflow-hidden border border-champagne/30 bg-midnight-plum aspect-video shadow-2xl">
          {activeRoom.youtube_video_id ? (
            <div ref={playerContainerRef} className="w-full h-full" />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center gap-3 bg-muted-teal text-warm-ivory">
              <Film className="w-10 h-10 text-champagne" />
              <p className="font-quote italic text-quote-md text-warm-ivory">
                Paste a YouTube link below to start watching together.
              </p>
            </div>
          )}

          {/* Floating Heart / Emoji Reactions */}
          <div className="pointer-events-none absolute inset-x-0 bottom-6 flex justify-center overflow-hidden h-48">
            <AnimatePresence>
              {floatingReactions.map((r) => (
                <motion.span
                  key={r.id}
                  initial={{ opacity: 0, y: 20, x: r.xOffset, scale: 0.7 }}
                  animate={{ opacity: 1, y: -140, scale: 1.3 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 1.9, ease: 'easeOut' }}
                  className="absolute bottom-0 text-3xl"
                >
                  {r.emoji}
                </motion.span>
              ))}
            </AnimatePresence>
          </div>
        </div>

        {embedError && (
          <div className="rounded-lg bg-error/10 border border-error/40 p-4 flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-error shrink-0 mt-0.5" />
            <p className="font-body text-body-sm text-error">
              {embedError}
            </p>
          </div>
        )}

        {/* Shared Playback Controls & Video URL Bar */}
        <div className="rounded-xl bg-surface-container border border-champagne/30 shadow-sm p-4 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                icon={<Play className="w-4 h-4" />}
                onClick={() => syncPlayback(true)}
              >
                Sync Play
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                icon={<Pause className="w-4 h-4" />}
                onClick={() => syncPlayback(false)}
              >
                Sync Pause
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                icon={<RefreshCw className="w-4 h-4" />}
                onClick={() =>
                  syncPlayback(activeRoom.is_playing, seekSeconds)
                }
              >
                Seek to {seekSeconds}s
              </Button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {REACTION_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => handleSendReaction(emoji)}
                  className="w-9 h-9 rounded-full bg-surface-container-low border border-champagne/30 hover:border-champagne hover:scale-110 transition-all text-lg"
                >
                  {emoji}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="font-label text-label-sm text-gold-accent shrink-0 tabular-nums">
              Seek ({Math.floor(seekSeconds / 60)}:
              {String(seekSeconds % 60).padStart(2, '0')})
            </span>
            <input
              type="range"
              min={0}
              max={7200}
              value={seekSeconds}
              onChange={(e) => setSeekSeconds(Number(e.target.value))}
              onMouseUp={() =>
                syncPlayback(activeRoom.is_playing, seekSeconds)
              }
              onTouchEnd={() =>
                syncPlayback(activeRoom.is_playing, seekSeconds)
              }
              className="w-full accent-champagne"
            />
          </div>

          <form onSubmit={handleSetVideo} className="flex flex-col sm:flex-row gap-2">
            <input
              type="url"
              value={youtubeInput}
              onChange={(e) => setYoutubeInput(e.target.value)}
              placeholder="Paste YouTube video URL..."
              className="flex-1 min-w-0 w-full rounded-lg bg-input-surface border border-outline-variant px-3.5 py-2 text-body-sm text-on-surface placeholder:text-on-surface-muted focus:outline-none focus:border-champagne"
            />
            <Button type="submit" size="sm" variant="secondary" className="shrink-0">
              Load Video
            </Button>
          </form>
        </div>
      </div>

      {/* Live Chat */}
      <div className="xl:col-span-4 rounded-xl bg-surface-container border border-champagne/30 shadow-sm p-5 flex flex-col gap-4 h-[560px]">
        <div className="pb-3 border-b border-champagne/20">
          <h3 className="font-headline text-headline-md text-heading">
            Live Whisper Chat
          </h3>
          <p className="font-body text-body-sm text-on-surface-variant">
            Real-time notes between {userName} &amp; {partnerName}
          </p>
        </div>

        <div className="flex-1 overflow-y-auto flex flex-col gap-3 pr-1">
          {messages.length === 0 ? (
            <EmptyState
              title="Say hello"
              description="Send a cozy message or tap an emoji reaction while you watch together."
            />
          ) : (
            messages.map((m) => {
              const isMine = m.sender_id === userId;
              return (
                <div
                  key={m.id}
                  className={`flex flex-col max-w-[85%] ${
                    isMine ? 'self-end items-end' : 'self-start items-start'
                  }`}
                >
                  <span className="font-label text-[10px] text-gold-accent mb-0.5">
                    {isMine ? userName : partnerName}
                  </span>
                  <div
                    className={`rounded-2xl px-3.5 py-2 text-body-sm ${
                      isMine
                        ? 'bg-deep-burgundy text-warm-ivory rounded-br-sm'
                        : 'bg-muted-teal/15 border border-muted-teal/30 text-on-surface rounded-bl-sm'
                    }`}
                  >
                    {m.message}
                  </div>
                </div>
              );
            })
          )}
        </div>

        <form onSubmit={handleSendMessage} className="flex gap-2 pt-2 border-t border-champagne/20">
          <input
            type="text"
            value={chatInput}
            onChange={(e) => setChatInput(e.target.value)}
            placeholder="Write a note..."
            className="flex-1 min-w-0 w-full rounded-full bg-input-surface border border-outline-variant px-4 py-2 text-body-sm text-on-surface placeholder:text-on-surface-muted focus:outline-none focus:border-champagne"
          />
          <Button
            type="submit"
            size="sm"
            icon={<Send className="w-4 h-4" />}
            aria-label="Send message"
            className="shrink-0"
          >
            Send
          </Button>
        </form>
      </div>
    </div>
  );
}
