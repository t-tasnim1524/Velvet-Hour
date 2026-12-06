'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  Check,
  Clock,
  DoorOpen,
  Gamepad2,
  History,
  Inbox,
  KeyRound,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { EmptyState, LoadingState } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { GameIllustration } from '@/components/game-zone/GameIllustration';
import { GameRoomLobby } from '@/components/game-zone/GameRoomLobby';
import {
  TicTacToeBoard,
  type RealtimeConnectionStatus,
} from '@/components/game-zone/TicTacToeBoard';
import {
  GAME_COLLECTION,
  getGameById,
  isValidRoomCodeFormat,
  mapGameZoneRpcError,
  normalizeRoomCode,
  resolveParticipantIdentity,
  type CoupleParticipantContext,
  type GameId,
} from '@/lib/game-zone/catalog';
import { mergeLatestMatchState } from '@/lib/game-zone/tic-tac-toe';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import type {
  GameInvitation,
  GameMatch,
  GameRoom,
  GameRoomPlayer,
} from '@/types/database';

interface GameZoneClientProps {
  participants: CoupleParticipantContext;
  partnerConnected: boolean;
  initialRooms: GameRoom[];
  initialInvitations: GameInvitation[];
  initialRecentMatches: GameMatch[];
  schemaReady: boolean;
  initialError?: string | null;
}

function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const minutes = Math.max(0, Math.floor(diffMs / 60000));
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

export function GameZoneClient({
  participants,
  partnerConnected,
  initialRooms,
  initialInvitations,
  initialRecentMatches,
  schemaReady,
  initialError = null,
}: GameZoneClientProps) {
  const { toast } = useToast();
  const spaceId = participants.coupleSpaceId;
  const supabaseReady = schemaReady && isSupabaseConfigured();

  // Hub state (synced live via Supabase Realtime)
  const [rooms, setRooms] = useState<GameRoom[]>(initialRooms);
  const [invitations, setInvitations] =
    useState<GameInvitation[]>(initialInvitations);
  const [recentMatches, setRecentMatches] =
    useState<GameMatch[]>(initialRecentMatches);

  // Active room state
  const [activeRoom, setActiveRoom] = useState<GameRoom | null>(null);
  const [roomPlayers, setRoomPlayers] = useState<GameRoomPlayer[]>([]);
  const [roomMatches, setRoomMatches] = useState<GameMatch[]>([]);
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(
    () => new Set([participants.selfUserId])
  );
  const [connectionStatus, setConnectionStatus] =
    useState<RealtimeConnectionStatus>('connecting');

  // UI & Async Action State
  const [enteringRoomLabel, setEnteringRoomLabel] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [roomError, setRoomError] = useState<string | null>(initialError);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [selectedGameId, setSelectedGameId] = useState<GameId>('tic-tac-toe');
  const [sendInviteOnCreate, setSendInviteOnCreate] = useState(true);
  const [joinCode, setJoinCode] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);

  const activeRoomIdRef = useRef<string | null>(null);
  activeRoomIdRef.current = activeRoom?.id ?? null;

  const refreshHubSnapshot = useCallback(async () => {
    if (!supabaseReady) return;
    const supabase = createClient();

    const [{ data: rData }, { data: iData }, { data: mData }] =
      await Promise.all([
        supabase
          .from('game_rooms')
          .select('*')
          .eq('couple_space_id', spaceId)
          .in('status', ['waiting', 'ready', 'playing'])
          .order('created_at', { ascending: false })
          .limit(12),
        supabase
          .from('game_invitations')
          .select('*')
          .eq('couple_space_id', spaceId)
          .eq('status', 'pending')
          .order('created_at', { ascending: false })
          .limit(12),
        supabase
          .from('game_matches')
          .select('*')
          .eq('couple_space_id', spaceId)
          .eq('status', 'completed')
          .order('completed_at', { ascending: false })
          .limit(12),
      ]);

    if (rData) setRooms(rData as GameRoom[]);
    if (iData) {
      const now = Date.now();
      setInvitations(
        (iData as GameInvitation[]).filter(
          (inv) => new Date(inv.expires_at).getTime() > now
        )
      );
    }
    if (mData) setRecentMatches(mData as GameMatch[]);
  }, [spaceId, supabaseReady]);

  const syncActiveRoomSnapshot = useCallback(
    async (roomId: string) => {
      if (!supabaseReady) return;
      const supabase = createClient();

      const [{ data: rRow, error: rErr }, { data: pRows }, { data: mRows }] =
        await Promise.all([
          supabase
            .from('game_rooms')
            .select('*')
            .eq('id', roomId)
            .maybeSingle(),
          supabase
            .from('game_room_players')
            .select('*')
            .eq('room_id', roomId)
            .order('slot_index', { ascending: true }),
          supabase
            .from('game_matches')
            .select('*')
            .eq('room_id', roomId)
            .order('round_number', { ascending: true }),
        ]);

      if (rErr) {
        setRoomError(mapGameZoneRpcError(rErr.message));
        return;
      }

      if (!rRow) {
        setActiveRoom(null);
        setRoomPlayers([]);
        setRoomMatches([]);
        return;
      }

      setActiveRoom(rRow as GameRoom);
      if (pRows) setRoomPlayers(pRows as GameRoomPlayer[]);
      if (mRows) setRoomMatches(mRows as GameMatch[]);
    },
    [supabaseReady]
  );

  // Space-level Realtime subscription (active rooms, invitations, completed match history)
  useEffect(() => {
    if (!supabaseReady) return;
    const supabase = createClient();

    const channel = supabase
      .channel(`game-zone-space-${spaceId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'game_rooms',
          filter: `couple_space_id=eq.${spaceId}`,
        },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            const oldRow = payload.old as { id?: string };
            if (oldRow?.id) {
              setRooms((prev) => prev.filter((r) => r.id !== oldRow.id));
            }
            return;
          }
          const row = payload.new as GameRoom;
          setRooms((prev) => {
            const others = prev.filter((r) => r.id !== row.id);
            if (row.status === 'completed') return others;
            return [row, ...others];
          });
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'game_invitations',
          filter: `couple_space_id=eq.${spaceId}`,
        },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            const oldRow = payload.old as { id?: string };
            if (oldRow?.id) {
              setInvitations((prev) => prev.filter((i) => i.id !== oldRow.id));
            }
            return;
          }
          const inv = payload.new as GameInvitation;
          setInvitations((prev) => {
            const others = prev.filter((i) => i.id !== inv.id);
            const notExpired =
              new Date(inv.expires_at).getTime() > Date.now();
            if (inv.status !== 'pending' || !notExpired) {
              return others;
            }
            return [inv, ...others];
          });

          if (
            payload.eventType === 'INSERT' &&
            inv.sender_id !== participants.selfUserId &&
            inv.status === 'pending'
          ) {
            toast(
              `${participants.partnerName} invited you to ${getGameById(inv.game_id).title}!`,
              'info'
            );
          }

          if (
            payload.eventType === 'UPDATE' &&
            inv.sender_id === participants.selfUserId &&
            inv.status === 'declined'
          ) {
            toast(
              `${participants.partnerName} declined invitation ${inv.room_code}.`,
              'info'
            );
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'game_matches',
          filter: `couple_space_id=eq.${spaceId}`,
        },
        (payload) => {
          if (payload.eventType === 'DELETE') return;
          const match = payload.new as GameMatch;
          if (match.status === 'completed') {
            setRecentMatches((prev) => {
              const others = prev.filter((m) => m.id !== match.id);
              return [match, ...others].slice(0, 12);
            });
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [
    participants.partnerName,
    participants.selfUserId,
    spaceId,
    supabaseReady,
    toast,
  ]);

  // Active Room Realtime channel + Presence + Auto-Reconnect Recovery
  const activeRoomId = activeRoom?.id ?? null;

  useEffect(() => {
    if (!supabaseReady || !activeRoomId) return;
    const supabase = createClient();

    setConnectionStatus('connecting');

    const channel = supabase.channel(`game-room-${activeRoomId}`, {
      config: {
        presence: {
          key: participants.selfUserId,
        },
      },
    });

    const syncPresenceState = () => {
      const state = channel.presenceState();
      const online = new Set<string>(Object.keys(state));
      online.add(participants.selfUserId);
      setOnlineUserIds(online);
    };

    channel
      .on('presence', { event: 'sync' }, syncPresenceState)
      .on('presence', { event: 'join' }, syncPresenceState)
      .on('presence', { event: 'leave' }, syncPresenceState)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'game_rooms',
          filter: `id=eq.${activeRoomId}`,
        },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            setActiveRoom(null);
            return;
          }
          const updated = payload.new as GameRoom;
          if (
            updated.status === 'completed' &&
            !updated.current_match_id &&
            updated.player1_id !== participants.selfUserId
          ) {
            setActiveRoom(null);
            setRoomPlayers([]);
            setRoomMatches([]);
            toast(`Host closed room ${updated.room_code}.`, 'info');
            return;
          }
          setActiveRoom(updated);
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'game_room_players',
          filter: `room_id=eq.${activeRoomId}`,
        },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            const removed = payload.old as { id?: string; user_id?: string };
            setRoomPlayers((prev) =>
              prev.filter(
                (p) => p.id !== removed.id && p.user_id !== removed.user_id
              )
            );
            return;
          }
          const updatedPlayer = payload.new as GameRoomPlayer;
          setRoomPlayers((prev) => {
            const others = prev.filter((p) => p.id !== updatedPlayer.id);
            return [...others, updatedPlayer].sort(
              (a, b) => a.slot_index - b.slot_index
            );
          });
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'game_matches',
          filter: `room_id=eq.${activeRoomId}`,
        },
        (payload) => {
          if (payload.eventType === 'DELETE') return;
          const incoming = payload.new as GameMatch;
          setRoomMatches((prev) => {
            const existing = prev.find((m) => m.id === incoming.id) ?? null;
            const merged = mergeLatestMatchState(existing, incoming);
            const others = prev.filter((m) => m.id !== merged.id);
            return [...others, merged].sort(
              (a, b) => a.round_number - b.round_number
            );
          });
        }
      )
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          setConnectionStatus('connected');
          await channel.track({
            user_id: participants.selfUserId,
            online_at: new Date().toISOString(),
          });
          await syncActiveRoomSnapshot(activeRoomId);
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setConnectionStatus('reconnecting');
        } else if (status === 'CLOSED') {
          setConnectionStatus('disconnected');
        }
      });

    const handleVisibilityOrOnline = () => {
      if (
        document.visibilityState === 'visible' &&
        navigator.onLine &&
        activeRoomIdRef.current
      ) {
        void syncActiveRoomSnapshot(activeRoomIdRef.current);
      } else if (!navigator.onLine) {
        setConnectionStatus('disconnected');
      }
    };

    window.addEventListener('online', handleVisibilityOrOnline);
    window.addEventListener('offline', handleVisibilityOrOnline);
    document.addEventListener('visibilitychange', handleVisibilityOrOnline);

    return () => {
      window.removeEventListener('online', handleVisibilityOrOnline);
      window.removeEventListener('offline', handleVisibilityOrOnline);
      document.removeEventListener('visibilitychange', handleVisibilityOrOnline);
      supabase.removeChannel(channel);
    };
  }, [
    activeRoomId,
    participants.selfUserId,
    supabaseReady,
    syncActiveRoomSnapshot,
    toast,
  ]);

  const activeMatch = useMemo(() => {
    if (!activeRoom || roomMatches.length === 0) return null;
    if (activeRoom.current_match_id) {
      const exact = roomMatches.find(
        (m) => m.id === activeRoom.current_match_id
      );
      if (exact) return exact;
    }
    return roomMatches[roomMatches.length - 1] ?? null;
  }, [activeRoom, roomMatches]);

  async function enterRoom(room: GameRoom, _loadingLabel?: string) {
    setRoomError(null);
    setEnteringRoomLabel(null);
    setActiveRoom(room);
    void syncActiveRoomSnapshot(room.id);
  }

  async function handleCreateRoom(
    gameId: GameId,
    sendInvite = true,
    busyKey = `create:${gameId}`
  ) {
    if (!supabaseReady || busyAction) return;
    setBusyAction(busyKey);
    setRoomError(null);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc('create_game_room', {
        p_game_id: gameId,
        p_send_invitation: sendInvite,
        p_message: '',
      });

      if (error) {
        const msg = mapGameZoneRpcError(error.message);
        toast(msg, 'error');
        return;
      }

      const result = data as {
        room?: GameRoom;
        player?: GameRoomPlayer;
      } | null;

      if (result?.room) {
        setCreateModalOpen(false);
        setRooms((prev) => [
          result.room!,
          ...prev.filter((r) => r.id !== result.room!.id),
        ]);
        if (result.player) {
          setRoomPlayers([result.player]);
        }
        setRoomMatches([]);
        await enterRoom(result.room);
        toast(
          sendInvite && partnerConnected
            ? `Room ${result.room.room_code} created & partner invited!`
            : `Private room ${result.room.room_code} created!`,
          'success'
        );
      }
    } catch (err) {
      toast(
        err instanceof Error
          ? mapGameZoneRpcError(err.message)
          : 'Could not create room.',
        'error'
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleJoinByCode(e: React.FormEvent) {
    e.preventDefault();
    if (!supabaseReady || busyAction) return;

    const code = normalizeRoomCode(joinCode);
    if (!code) {
      setJoinError('Please enter a room invitation code.');
      return;
    }
    if (!isValidRoomCodeFormat(code)) {
      setJoinError('Use format VH-XXXX (for example: VH-7K9M2P).');
      return;
    }
    setJoinError(null);
    setBusyAction('join');

    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc('join_game_room_by_code', {
        p_room_code: code,
      });

      if (error) {
        const msg = mapGameZoneRpcError(error.message);
        setJoinError(msg);
        toast(msg, 'error');
        return;
      }

      const payload = data as { room?: GameRoom; rejoined?: boolean } | null;
      if (payload?.room) {
        setJoinCode('');
        await enterRoom(
          payload.room,
          `Entering private room ${payload.room.room_code}...`
        );
        toast(
          payload.rejoined
            ? `Reconnected to room ${payload.room.room_code}.`
            : `Joined ${getGameById(payload.room.game_id).title} room ${payload.room.room_code}!`,
          'success'
        );
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? mapGameZoneRpcError(err.message)
          : 'Unable to join room.';
      setJoinError(msg);
      toast(msg, 'error');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRespondInvitation(
    invite: GameInvitation,
    action: 'accept' | 'decline'
  ) {
    if (!supabaseReady || busyAction) return;
    setBusyAction(`invite-${invite.id}`);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc('respond_game_invitation', {
        p_invitation_id: invite.id,
        p_action: action,
      });

      if (error) {
        toast(mapGameZoneRpcError(error.message), 'error');
        await refreshHubSnapshot();
        return;
      }

      setInvitations((prev) => prev.filter((item) => item.id !== invite.id));

      if (action === 'decline') {
        toast(`Declined invitation ${invite.room_code}.`, 'info');
        return;
      }

      const payload = data as { room?: GameRoom } | null;
      if (payload?.room) {
        await enterRoom(
          payload.room,
          `Entering ${participants.partnerName}'s room ${payload.room.room_code}...`
        );
        toast(`Joined room ${payload.room.room_code}!`, 'success');
      }
    } catch (err) {
      toast(
        err instanceof Error
          ? mapGameZoneRpcError(err.message)
          : 'Could not process invitation.',
        'error'
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleToggleReady() {
    if (!activeRoom || busyAction) return;
    const prevPlayers = roomPlayers;
    const prevRoom = activeRoom;
    const selfPlayer = roomPlayers.find(
      (p) => p.user_id === participants.selfUserId
    );
    const nextReady = !(selfPlayer?.is_ready ?? false);

    // Optimistic instant badge + room status feedback
    const optimisticPlayers = roomPlayers.map((p) =>
      p.user_id === participants.selfUserId ? { ...p, is_ready: nextReady } : p
    );
    const allJoinedReady =
      optimisticPlayers.length === 2 &&
      optimisticPlayers.every((p) => p.is_ready);
    setRoomPlayers(optimisticPlayers);
    if (activeRoom.status === 'waiting' || activeRoom.status === 'ready') {
      setActiveRoom({
        ...activeRoom,
        status: allJoinedReady ? 'ready' : 'waiting',
      });
    }

    setBusyAction('ready');
    setRoomError(null);

    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc('set_game_player_ready', {
        p_room_id: activeRoom.id,
        p_ready: nextReady,
      });

      if (error) {
        setRoomPlayers(prevPlayers);
        setActiveRoom(prevRoom);
        const msg = mapGameZoneRpcError(error.message);
        setRoomError(msg);
        toast(msg, 'error');
        return;
      }

      const payload = data as { room?: GameRoom } | null;
      if (payload?.room) {
        setActiveRoom(payload.room);
      } else {
        void syncActiveRoomSnapshot(activeRoom.id);
      }
    } catch (err) {
      setRoomPlayers(prevPlayers);
      setActiveRoom(prevRoom);
      const msg =
        err instanceof Error
          ? mapGameZoneRpcError(err.message)
          : 'Failed to update ready state.';
      setRoomError(msg);
      toast(msg, 'error');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleChangeGame(gameId: GameId) {
    if (!activeRoom || busyAction) return;
    const prevRoom = activeRoom;
    const prevPlayers = roomPlayers;
    setActiveRoom({ ...activeRoom, game_id: gameId });
    setBusyAction('change-game');
    setRoomError(null);

    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc('change_game_room_game', {
        p_room_id: activeRoom.id,
        p_game_id: gameId,
      });

      if (error) {
        setActiveRoom(prevRoom);
        setRoomPlayers(prevPlayers);
        const msg = mapGameZoneRpcError(error.message);
        setRoomError(msg);
        toast(msg, 'error');
        return;
      }

      if (data) {
        setActiveRoom(data as GameRoom);
      }
      toast(`Switched lobby game to ${getGameById(gameId).title}.`, 'info');
    } catch (err) {
      setActiveRoom(prevRoom);
      setRoomPlayers(prevPlayers);
      const msg =
        err instanceof Error
          ? mapGameZoneRpcError(err.message)
          : 'Could not change game.';
      setRoomError(msg);
      toast(msg, 'error');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleResendInvite() {
    if (!activeRoom || busyAction) return;
    setBusyAction('invite');
    setRoomError(null);

    try {
      const supabase = createClient();
      const { error } = await supabase.rpc('invite_partner_to_game_room', {
        p_room_id: activeRoom.id,
        p_message: '',
      });

      if (error) {
        const msg = mapGameZoneRpcError(error.message);
        setRoomError(msg);
        toast(msg, 'error');
        return;
      }

      toast(`Invitation resent to ${participants.partnerName}!`, 'success');
    } catch (err) {
      const msg =
        err instanceof Error
          ? mapGameZoneRpcError(err.message)
          : 'Failed to send invitation.';
      setRoomError(msg);
      toast(msg, 'error');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleStartMatch() {
    if (!activeRoom || busyAction) return;
    setBusyAction('start');
    setRoomError(null);

    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc('start_game_match', {
        p_room_id: activeRoom.id,
      });

      if (error) {
        const msg = mapGameZoneRpcError(error.message);
        setRoomError(msg);
        toast(msg, 'error');
        return;
      }

      const payload = data as { room?: GameRoom; match?: GameMatch } | null;
      if (payload?.room) setActiveRoom(payload.room);
      if (payload?.match) {
        setRoomMatches((prev) => {
          const others = prev.filter((m) => m.id !== payload.match!.id);
          return [...others, payload.match!];
        });
      }
      toast('Tic Tac Toe match started!', 'success');
    } catch (err) {
      const msg =
        err instanceof Error
          ? mapGameZoneRpcError(err.message)
          : 'Could not start match.';
      setRoomError(msg);
      toast(msg, 'error');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleLeaveOrCloseRoom() {
    if (!activeRoom || busyAction) return;
    setBusyAction('leave');
    setRoomError(null);

    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc('leave_game_room', {
        p_room_id: activeRoom.id,
      });

      if (error) {
        const msg = mapGameZoneRpcError(error.message);
        setRoomError(msg);
        toast(msg, 'error');
        return;
      }

      const payload = data as { action?: string } | null;
      setActiveRoom(null);
      setRoomPlayers([]);
      setRoomMatches([]);
      await refreshHubSnapshot();
      toast(
        payload?.action === 'vacated_seat'
          ? 'Left the lobby seat.'
          : 'Closed private room.',
        'info'
      );
    } catch (err) {
      toast(
        err instanceof Error
          ? mapGameZoneRpcError(err.message)
          : 'Could not leave room.',
        'error'
      );
    } finally {
      setBusyAction(null);
    }
  }

  function handleBackToHub() {
    setActiveRoom(null);
    setRoomPlayers([]);
    setRoomMatches([]);
    setRoomError(null);
    void refreshHubSnapshot();
  }

  const incomingInvitations = useMemo(
    () =>
      invitations.filter(
        (inv) =>
          inv.sender_id !== participants.selfUserId &&
          inv.status === 'pending'
      ),
    [invitations, participants.selfUserId]
  );

  const outgoingInvitations = useMemo(
    () =>
      invitations.filter(
        (inv) =>
          inv.sender_id === participants.selfUserId &&
          inv.status === 'pending'
      ),
    [invitations, participants.selfUserId]
  );

  if (enteringRoomLabel) {
    return (
      <div className="py-8">
        <LoadingState label={enteringRoomLabel} />
      </div>
    );
  }

  // Active Match Screen (Tic Tac Toe Live Board)
  if (
    activeRoom &&
    activeMatch &&
    (activeRoom.status === 'playing' || activeRoom.status === 'completed') &&
    activeRoom.game_id === 'tic-tac-toe'
  ) {
    return (
      <TicTacToeBoard
        room={activeRoom}
        match={activeMatch}
        roomMatches={roomMatches}
        participants={participants}
        onlineUserIds={onlineUserIds}
        connectionStatus={connectionStatus}
        onMatchSynced={(updatedMatch) => {
          setRoomMatches((prev) => {
            const existing = prev.find((m) => m.id === updatedMatch.id) ?? null;
            const merged = mergeLatestMatchState(existing, updatedMatch);
            const others = prev.filter((m) => m.id !== merged.id);
            return [...others, merged].sort(
              (a, b) => a.round_number - b.round_number
            );
          });
          if (updatedMatch.status === 'completed') {
            setActiveRoom((prev) =>
              prev ? { ...prev, status: 'completed' } : prev
            );
          }
        }}
        onRoomAndMatchSynced={(updatedRoom, updatedMatch) => {
          setActiveRoom(updatedRoom);
          setRoomMatches((prev) => {
            const others = prev.filter((m) => m.id !== updatedMatch.id);
            return [...others, updatedMatch].sort(
              (a, b) => a.round_number - b.round_number
            );
          });
        }}
        onReconnectSync={() => syncActiveRoomSnapshot(activeRoom.id)}
        onBackToHub={handleBackToHub}
      />
    );
  }

  // Active Lobby Screen (Waiting / Ready)
  if (activeRoom) {
    return (
      <GameRoomLobby
        room={activeRoom}
        players={roomPlayers}
        participants={participants}
        onlineUserIds={onlineUserIds}
        connectionStatus={connectionStatus}
        busyAction={busyAction}
        errorBanner={roomError}
        onToggleReady={handleToggleReady}
        onChangeGame={handleChangeGame}
        onResendInvite={handleResendInvite}
        onStartMatch={handleStartMatch}
        onLeaveOrCloseRoom={handleLeaveOrCloseRoom}
        onReconnectSync={() => syncActiveRoomSnapshot(activeRoom.id)}
        onBackToHub={handleBackToHub}
      />
    );
  }

  return (
    <div className="flex flex-col gap-8">
      {/* HERO HEADER (Amarillo Florar, Lavanda Serena & Verde Oliva) */}
      <motion.section
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18 }}
        className="rounded-2xl bg-gradient-to-br from-[#6B6482] via-[#7C7594] to-[#4F4D32] border border-[#EBD172]/65 p-6 sm:p-8 shadow-[0_18px_45px_rgba(41,40,29,0.22)] text-[#F7F6F3]"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="flex flex-col gap-2 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 font-label text-label-md text-champagne uppercase tracking-widest">
                <Gamepad2 className="w-4 h-4" />
                Evening Playroom
              </span>
              <span className="rounded-full bg-sage/25 border border-sage/60 px-3 py-0.5 font-label text-label-sm text-warm-ivory">
                Realtime Multiplayer • Tic Tac Toe Live
              </span>
            </div>

            <h1 className="font-display text-headline-lg-mobile md:text-headline-lg text-soft-ivory">
              Velvet Hour Game Zone
            </h1>
            <p className="font-quote italic text-quote-md text-warm-ivory/90">
              Intimate two-player parlor games crafted for{' '}
              <span className="text-champagne">
                {participants.selfName} ♡ {participants.partnerName}
              </span>
              . Create a private room, share an invitation code, and play live
              together.
            </p>
            {!partnerConnected && (
              <p className="font-body text-body-sm text-dusty-rose">
                Partner pending: invite your partner to your Couple Space first so
                both accounts can join the same private room.
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <Button
              type="button"
              size="lg"
              disabled={!supabaseReady}
              icon={<Plus className="w-4 h-4" />}
              onClick={() => setCreateModalOpen(true)}
            >
              Create Private Room
            </Button>
          </div>
        </div>
      </motion.section>

      {/* Setup Banner if SQL Migration 0006 has not yet been executed */}
      {!schemaReady && (
        <div className="rounded-xl bg-dusty-rose/15 border border-dusty-rose/45 p-5 flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-champagne shrink-0 mt-0.5" />
          <div className="flex flex-col gap-1">
            <h2 className="font-headline text-body-lg text-heading">
              Database Migration Required (0006_game_zone.sql)
            </h2>
            <p className="font-body text-body-sm text-on-surface-variant">
              The Game Zone multiplayer tables are not present in Supabase yet. Run{' '}
              <code className="text-heading font-semibold">
                supabase/migrations/0006_game_zone.sql
              </code>{' '}
              in your Supabase SQL Editor and refresh this page to enable real-time
              rooms, invitations, and live Tic Tac Toe.
            </p>
          </div>
        </div>
      )}

      {/* ACTIVE / RESUMABLE ROOMS FOR RECONNECTION */}
      {rooms.length > 0 && (
        <section className="rounded-xl bg-sage/14 border border-sage/45 p-5 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-sage-accent" />
              <h2 className="font-headline text-headline-md text-heading">
                Active Rooms in Your Sanctuary
              </h2>
            </div>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              icon={<RefreshCw className="w-3.5 h-3.5" />}
              onClick={() => void refreshHubSnapshot()}
            >
              Refresh
            </Button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {rooms.map((rm) => {
              const game = getGameById(rm.game_id);
              const isSeated =
                rm.player1_id === participants.selfUserId ||
                rm.player2_id === participants.selfUserId;

              return (
                <div
                  key={rm.id}
                  className="rounded-xl bg-surface-container border border-champagne/35 px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 shadow-sm"
                >
                  <div className="flex flex-col gap-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-headline text-body-lg text-heading">
                        {game.title}
                      </span>
                      <code className="rounded-full bg-muted-teal px-2.5 py-0.5 font-label text-[11px] text-champagne border border-champagne/40">
                        {rm.room_code}
                      </code>
                      <span className="rounded-full bg-dusty-rose/15 border border-dusty-rose/40 px-2 py-0.5 font-label text-[10px] uppercase text-rose-accent">
                        {rm.status}
                      </span>
                    </div>
                    <span className="font-body text-label-sm text-on-surface-muted">
                      Opened {formatRelativeTime(rm.created_at)} •{' '}
                      {rm.player2_id ? '2/2 players seated' : '1/2 waiting for partner'}
                    </span>
                  </div>

                  <Button
                    type="button"
                    size="sm"
                    variant={rm.status === 'playing' ? 'primary' : 'secondary'}
                    loading={busyAction === `resume:${rm.id}`}
                    disabled={busyAction !== null}
                    icon={<DoorOpen className="w-3.5 h-3.5" />}
                    onClick={async () => {
                      if (busyAction) return;
                      if (isSeated) {
                        await enterRoom(rm);
                        return;
                      }
                      setBusyAction(`resume:${rm.id}`);
                      try {
                        const supabase = createClient();
                        const { data, error } = await supabase.rpc(
                          'join_game_room_by_code',
                          { p_room_code: rm.room_code }
                        );
                        if (error) {
                          toast(mapGameZoneRpcError(error.message), 'error');
                          return;
                        }
                        const payload = data as { room?: GameRoom } | null;
                        if (payload?.room) {
                          await enterRoom(payload.room);
                        }
                      } finally {
                        setBusyAction(null);
                      }
                    }}
                  >
                    {rm.status === 'playing'
                      ? 'Resume Match'
                      : isSeated
                        ? 'Re-enter Lobby'
                        : 'Join Room'}
                  </Button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* PRIVATE ROOM ACCESS: JOIN BY CODE + INCOMING INVITATIONS */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Join Room via Invitation Code */}
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18 }}
          className="lg:col-span-5 rounded-xl bg-surface-container border border-champagne/40 p-6 flex flex-col justify-between gap-4 shadow-lg shadow-deep-burgundy/10"
        >
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-2 text-champagne">
              <KeyRound className="w-4 h-4" />
              <span className="font-label text-label-md uppercase tracking-widest">
                Join Private Room
              </span>
            </div>
            <h2 className="font-headline text-headline-md text-heading">
              Enter Invitation Code
            </h2>
            <p className="font-body text-body-sm text-on-surface-variant">
              Paste the private code shared by {participants.partnerName} (or
              re-enter an active code to reconnect cleanly).
            </p>
          </div>

          <form onSubmit={handleJoinByCode} className="flex flex-col gap-3">
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                value={joinCode}
                disabled={!supabaseReady}
                onChange={(e) => {
                  setJoinCode(e.target.value.toUpperCase());
                  if (joinError) setJoinError(null);
                }}
                placeholder="VH-7K9M2P"
                aria-label="Room invitation code"
                className="flex-1 min-w-0 w-full rounded-full bg-input-surface border border-outline-variant px-4 py-2.5 font-label text-body-md text-on-surface tracking-widest uppercase placeholder:normal-case placeholder:tracking-normal focus:outline-none focus:border-champagne disabled:opacity-60"
              />
              <Button
                type="submit"
                variant="secondary"
                disabled={!supabaseReady}
                loading={busyAction === 'join'}
                className="shrink-0"
              >
                Join Room
              </Button>
            </div>
            {joinError && (
              <p className="font-body text-label-sm text-error">{joinError}</p>
            )}
          </form>
        </motion.div>

        {/* Incoming Invitations */}
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18 }}
          className="lg:col-span-7 rounded-xl bg-surface-container border border-champagne/40 p-6 flex flex-col gap-4 shadow-lg shadow-deep-burgundy/10"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Inbox className="w-4 h-4 text-sage-accent" />
              <h2 className="font-headline text-headline-md text-heading">
                Incoming Invitations
              </h2>
              <span className="rounded-full bg-sage/20 border border-sage/45 px-2.5 py-0.5 font-label text-label-sm text-sage-accent tabular-nums">
                {incomingInvitations.length} pending
              </span>
            </div>
          </div>

          {incomingInvitations.length === 0 ? (
            <div className="flex flex-col gap-3">
              <EmptyState
                icon={<Inbox className="w-5 h-5" />}
                title="No pending room invitations"
                description={`When ${participants.partnerName} creates a room and invites you, it will appear here instantaneously.`}
              />
              {outgoingInvitations.length > 0 && (
                <div className="rounded-lg bg-surface-container-low border border-champagne/30 px-4 py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-on-surface-variant font-body text-body-sm">
                    <Send className="w-4 h-4 text-gold-accent shrink-0" />
                    <span>
                      You sent{' '}
                      <strong className="text-heading">
                        {outgoingInvitations[0].room_code}
                      </strong>{' '}
                      ({getGameById(outgoingInvitations[0].game_id).title}) •
                      Waiting for {participants.partnerName}
                    </span>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {incomingInvitations.map((invite) => {
                const game = getGameById(invite.game_id);
                const isBusy = busyAction === `invite-${invite.id}`;
                return (
                  <div
                    key={invite.id}
                    className="rounded-xl bg-sage/12 border border-sage/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="flex flex-col gap-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-headline text-body-lg text-heading">
                          {game.title}
                        </span>
                        <code className="rounded-full bg-muted-teal px-2.5 py-0.5 font-label text-label-sm text-warm-ivory border border-champagne/40">
                          {invite.room_code}
                        </code>
                        <span className="font-label text-label-sm text-on-surface-muted">
                          {formatRelativeTime(invite.created_at)}
                        </span>
                      </div>
                      <p className="font-body text-body-sm text-on-surface-variant">
                        {invite.message ||
                          `${participants.partnerName} invited you to a live room.`}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        type="button"
                        size="sm"
                        loading={isBusy}
                        icon={<Check className="w-3.5 h-3.5" />}
                        onClick={() =>
                          handleRespondInvitation(invite, 'accept')
                        }
                      >
                        Accept
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={isBusy}
                        icon={<X className="w-3.5 h-3.5" />}
                        onClick={() =>
                          handleRespondInvitation(invite, 'decline')
                        }
                      >
                        Decline
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </motion.div>
      </section>

      {/* GAME COLLECTION (6 GAMES) */}
      <section className="flex flex-col gap-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <span className="font-label text-label-sm uppercase tracking-widest text-gold-accent">
              Curated Collection
            </span>
            <h2 className="font-headline text-headline-md text-heading">
              Choose a Game for Two
            </h2>
          </div>
          <span className="font-body text-body-sm text-on-surface-variant">
            Tic Tac Toe is live in real time • More parlor games coming next
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {GAME_COLLECTION.map((game) => (
            <motion.article
              key={game.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18 }}
              className="group rounded-xl bg-surface-container border border-champagne/40 hover:border-champagne overflow-hidden shadow-lg shadow-deep-burgundy/10 hover:shadow-xl flex flex-col justify-between transition-[border-color,box-shadow] duration-150"
            >
              <div className="p-5 flex flex-col gap-4">
                <div className="relative overflow-hidden rounded-lg border border-champagne/30">
                  <GameIllustration
                    gameId={game.id}
                    className="w-full h-36 transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                  <span
                    className={`absolute top-2.5 right-2.5 rounded-full px-2.5 py-0.5 font-label text-label-sm border backdrop-blur-md ${
                      game.isPlayableInPhase2
                        ? 'bg-sage text-soft-ivory border-warm-ivory/40'
                        : 'bg-muted-teal text-warm-ivory border-champagne/45'
                    }`}
                  >
                    {game.availability}
                  </span>
                </div>

                <div className="flex flex-col gap-1.5">
                  <span className="font-quote italic text-quote-md text-rose-accent">
                    {game.tagline}
                  </span>
                  <h3 className="font-headline text-headline-md text-heading">
                    {game.title}
                  </h3>
                  <p className="font-body text-body-sm text-on-surface-variant">
                    {game.description}
                  </p>
                </div>
              </div>

              <div className="px-5 py-4 border-t border-outline-variant/60 bg-surface-container-low flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 font-label text-label-sm text-on-surface-variant">
                  <span className="inline-flex items-center gap-1">
                    <Users className="w-3.5 h-3.5 text-champagne" />
                    {game.playerCountLabel}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-gold-accent" />
                    {game.estimatedMinutes}
                  </span>
                </div>

                <Button
                  type="button"
                  size="sm"
                  variant={game.isPlayableInPhase2 ? 'primary' : 'secondary'}
                  loading={busyAction === `create:${game.id}`}
                  disabled={!supabaseReady || busyAction !== null}
                  onClick={() => handleCreateRoom(game.id, true)}
                >
                  {game.isPlayableInPhase2 ? 'Play Live' : 'Open Lobby'}
                </Button>
              </div>
            </motion.article>
          ))}
        </div>
      </section>

      {/* RECENT GAMES / PERSISTENT MATCH HISTORY */}
      <section className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-gold-accent" />
            <h2 className="font-headline text-headline-md text-heading">
              Recent Matches &amp; Results
            </h2>
          </div>
          <span className="font-label text-label-sm text-on-surface-muted tabular-nums">
            {recentMatches.length} completed
          </span>
        </div>

        {recentMatches.length === 0 ? (
          <EmptyState
            icon={<Trophy className="w-5 h-5" />}
            title="No completed matches yet"
            description="Launch a live Tic Tac Toe room above—your completed rounds, winners, and scores will sync here automatically."
            action={
              <Button
                type="button"
                variant="secondary"
                disabled={!supabaseReady}
                icon={<Sparkles className="w-4 h-4" />}
                onClick={() => handleCreateRoom('tic-tac-toe', true)}
              >
                Start First Tic Tac Toe Room
              </Button>
            }
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {recentMatches.map((entry) => {
              const game = getGameById(entry.game_id);
              const xPlayer = resolveParticipantIdentity(
                entry.player_x_id,
                participants
              );
              const oPlayer = resolveParticipantIdentity(
                entry.player_o_id,
                participants
              );
              const outcomeText =
                entry.result === 'draw'
                  ? 'Draw'
                  : entry.result === 'x_won'
                    ? `${xPlayer.name} Won (X)`
                    : `${oPlayer.name} Won (O)`;

              return (
                <div
                  key={entry.id}
                  className="rounded-xl bg-surface-container/95 backdrop-blur-md border border-champagne/35 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm"
                >
                  <div className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-gold-accent">
                      Round {entry.round_number} •{' '}
                      {entry.completed_at
                        ? formatRelativeTime(entry.completed_at)
                        : 'Completed'}
                    </span>
                    <h3 className="font-headline text-body-lg text-heading">
                      {game.title} — {outcomeText}
                    </h3>
                    <p className="font-body text-body-sm text-on-surface-variant">
                      {xPlayer.name} (X) vs {oPlayer.name} (O) • {entry.move_count}{' '}
                      moves
                    </p>
                  </div>

                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    loading={busyAction === `rematch:${entry.id}`}
                    disabled={!supabaseReady || busyAction !== null}
                    onClick={() =>
                      handleCreateRoom(
                        entry.game_id,
                        true,
                        `rematch:${entry.id}`
                      )
                    }
                    className="shrink-0"
                  >
                    Rematch Room
                  </Button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* CREATE PRIVATE ROOM MODAL */}
      <Modal
        open={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        subtitle="Supabase Private Room"
        title="Create a Private Game Room"
      >
        <div className="flex flex-col gap-5">
          <p className="font-body text-body-md text-on-surface-variant">
            Select a game to generate a secure Couple Space room code. Only you
            and {participants.partnerName} can join.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {GAME_COLLECTION.map((game) => {
              const active = selectedGameId === game.id;
              return (
                <button
                  key={game.id}
                  type="button"
                  onClick={() => setSelectedGameId(game.id)}
                  className={`text-left rounded-xl p-3.5 border transition-colors ${
                    active
                      ? 'bg-sage/20 border-sage text-heading shadow-sm'
                      : 'bg-surface-container-low border-outline-variant text-on-surface hover:border-champagne'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-headline text-body-lg">
                      {game.title}
                    </span>
                    <span className="font-label text-label-sm text-sage-accent">
                      {game.availability}
                    </span>
                  </div>
                  <span className="font-body text-label-sm text-on-surface-variant block mt-0.5">
                    {game.tagline} • {game.playerCountLabel}
                  </span>
                </button>
              );
            })}
          </div>

          {partnerConnected && (
            <label className="flex items-center gap-2.5 rounded-lg bg-surface-container-low border border-outline-variant/60 px-3.5 py-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={sendInviteOnCreate}
                onChange={(e) => setSendInviteOnCreate(e.target.checked)}
                className="accent-deep-burgundy w-4 h-4"
              />
              <span className="font-body text-body-sm text-heading">
                Send real-time invitation to {participants.partnerName} right away
              </span>
            </label>
          )}

          <div className="flex justify-end gap-3 pt-2 border-t border-outline-variant/60">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setCreateModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              loading={busyAction === 'create-modal'}
              disabled={!supabaseReady || busyAction !== null}
              icon={<Plus className="w-4 h-4" />}
              onClick={() =>
                handleCreateRoom(
                  selectedGameId,
                  sendInviteOnCreate,
                  'create-modal'
                )
              }
            >
              Create Room
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
