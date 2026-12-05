'use client';

import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  LogOut,
  Play,
  RefreshCw,
  Send,
  Sparkles,
  UserCheck,
  UserPlus,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { GameIllustration } from '@/components/game-zone/GameIllustration';
import type { RealtimeConnectionStatus } from '@/components/game-zone/TicTacToeBoard';
import {
  buildLobbyPlayerSlots,
  canStartRoomMatch,
  GAME_COLLECTION,
  getGameById,
  type CoupleParticipantContext,
  type GameId,
  type RoomLobbySlot,
} from '@/lib/game-zone/catalog';
import type { GameRoom, GameRoomPlayer } from '@/types/database';

interface GameRoomLobbyProps {
  room: GameRoom;
  players: GameRoomPlayer[];
  participants: CoupleParticipantContext;
  onlineUserIds: ReadonlySet<string>;
  connectionStatus: RealtimeConnectionStatus;
  busyAction: string | null;
  errorBanner: string | null;
  onToggleReady: () => Promise<void>;
  onChangeGame: (gameId: GameId) => Promise<void>;
  onResendInvite: () => Promise<void>;
  onStartMatch: () => Promise<void>;
  onLeaveOrCloseRoom: () => Promise<void>;
  onReconnectSync: () => Promise<void>;
  onBackToHub: () => void;
}

function PlayerAvatar({
  src,
  name,
  active,
}: {
  src: string | null;
  name: string;
  active: boolean;
}) {
  if (!active) {
    return (
      <div className="w-14 h-14 rounded-full border-2 border-dashed border-dusty-rose/60 bg-dusty-rose/10 flex items-center justify-center text-rose-accent">
        <UserPlus className="w-5 h-5" />
      </div>
    );
  }
  if (src) {
    return (
      <img
        src={src}
        alt={name}
        className="w-14 h-14 rounded-full object-cover border-2 border-champagne shadow-md"
      />
    );
  }
  return (
    <div className="w-14 h-14 rounded-full border-2 border-champagne bg-gradient-to-br from-deep-burgundy to-burgundy flex items-center justify-center font-headline text-headline-md text-warm-ivory shadow-md">
      {name.trim().charAt(0).toUpperCase() || '♡'}
    </div>
  );
}

function LobbySlotCard({ slot }: { slot: RoomLobbySlot }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.16 }}
      className={`rounded-xl p-5 border transition-colors duration-150 ${
        slot.isJoined
          ? slot.isReady
            ? 'bg-sage/18 border-sage shadow-md'
            : 'bg-surface-container-low border-champagne/40'
          : 'bg-dusty-rose/10 border-dashed border-dusty-rose/55'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="relative shrink-0">
            <PlayerAvatar
              src={slot.avatarUrl}
              name={slot.name}
              active={slot.isJoined}
            />
            <span
              title={
                !slot.isJoined
                  ? 'Waiting to join'
                  : slot.isOnline
                    ? 'Online in room'
                    : 'Offline'
              }
              className={`absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full border-2 border-surface-container ${
                slot.isJoined && slot.isOnline
                  ? 'bg-sage animate-pulse'
                  : 'bg-dusty-rose/55'
              }`}
            />
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-label text-label-sm uppercase tracking-widest text-gold-accent">
                Player {slot.slotIndex} ({slot.playerSymbol})
              </span>
              {slot.isHost && (
                <span className="inline-flex items-center gap-1 rounded-full bg-champagne/20 border border-champagne/55 px-2 py-0.5 font-label text-[10px] text-gold-accent">
                  <Crown className="w-3 h-3" />
                  Host
                </span>
              )}
              {slot.isSelf && (
                <span className="rounded-full bg-muted-teal/15 border border-muted-teal/35 px-2 py-0.5 font-label text-[10px] text-heading">
                  You
                </span>
              )}
            </div>

            {slot.isJoined ? (
              <h3 className="font-headline text-headline-md text-heading truncate mt-0.5">
                {slot.name}
              </h3>
            ) : (
              <h3 className="font-quote italic text-quote-md text-rose-accent mt-0.5">
                Waiting for {slot.name} to join...
              </h3>
            )}

            <div className="flex items-center gap-2 mt-1 text-label-sm font-label">
              {!slot.isJoined ? (
                <span className="inline-flex items-center gap-1 text-on-surface-muted">
                  <WifiOff className="w-3.5 h-3.5" />
                  Seat open
                </span>
              ) : slot.isOnline ? (
                <span className="inline-flex items-center gap-1 text-sage-accent">
                  <Wifi className="w-3.5 h-3.5" />
                  Online now
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-rose-accent">
                  <WifiOff className="w-3.5 h-3.5" />
                  Offline / Away
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Ready Badge */}
        <span
          className={`shrink-0 inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-label text-label-sm border ${
            !slot.isJoined
              ? 'bg-surface-container border-outline-variant text-on-surface-muted'
              : slot.isReady
                ? 'bg-sage text-soft-ivory border-sage'
                : 'bg-dusty-rose/20 border-dusty-rose/55 text-rose-accent'
          }`}
        >
          {!slot.isJoined ? (
            <>
              <Clock className="w-3.5 h-3.5" />
              Waiting
            </>
          ) : slot.isReady ? (
            <>
              <CheckCircle2 className="w-3.5 h-3.5" />
              Ready
            </>
          ) : (
            'Not Ready'
          )}
        </span>
      </div>
    </motion.div>
  );
}

export function GameRoomLobby({
  room,
  players,
  participants,
  onlineUserIds,
  connectionStatus,
  busyAction,
  errorBanner,
  onToggleReady,
  onChangeGame,
  onResendInvite,
  onStartMatch,
  onLeaveOrCloseRoom,
  onReconnectSync,
  onBackToHub,
}: GameRoomLobbyProps) {
  const { toast } = useToast();
  const [syncing, setSyncing] = useState(false);

  const selectedGame = getGameById(room.game_id);
  const [slot1, slot2] = buildLobbyPlayerSlots(
    players,
    participants,
    onlineUserIds
  );
  const mySlot = slot1.isSelf ? slot1 : slot2.isSelf ? slot2 : null;
  const isHost = room.player1_id === participants.selfUserId;
  const readyToStart = canStartRoomMatch(room, players);

  async function handleCopyCode() {
    try {
      await navigator.clipboard.writeText(room.room_code);
      toast(`Invitation code ${room.room_code} copied!`, 'success');
    } catch {
      toast(`Room code: ${room.room_code}`, 'info');
    }
  }

  async function handleManualSync() {
    setSyncing(true);
    try {
      await onReconnectSync();
    } finally {
      setSyncing(false);
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.16 }}
      className="flex flex-col gap-6"
    >
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            icon={<ArrowLeft className="w-4 h-4" />}
            onClick={onBackToHub}
          >
            Back to Game Zone
          </Button>
          <span
            className={`rounded-full px-3 py-1 font-label text-label-sm border ${
              room.status === 'ready'
                ? 'bg-sage/20 border-sage/50 text-sage-accent'
                : 'bg-dusty-rose/15 border-dusty-rose/45 text-rose-accent'
            }`}
          >
            Status:{' '}
            {room.status === 'ready'
              ? 'Ready to Start'
              : room.status === 'completed'
                ? 'Room Closed'
                : 'Waiting Lobby'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-label text-label-sm border ${
              connectionStatus === 'connected'
                ? 'bg-sage/15 border-sage/40 text-sage-accent'
                : 'bg-dusty-rose/20 border-dusty-rose/50 text-rose-accent'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                connectionStatus === 'connected'
                  ? 'bg-sage animate-pulse'
                  : 'bg-dusty-rose animate-ping'
              }`}
            />
            {connectionStatus === 'connected'
              ? 'Realtime Live'
              : connectionStatus === 'reconnecting'
                ? 'Reconnecting...'
                : 'Connecting...'}
          </span>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            loading={syncing}
            icon={<RefreshCw className="w-3.5 h-3.5" />}
            onClick={handleManualSync}
          >
            Sync
          </Button>

          {/* Invitation Code Box */}
          <div className="flex flex-wrap items-center gap-2 rounded-2xl sm:rounded-full bg-muted-teal border border-champagne/45 pl-4 pr-2 py-1.5 shadow-md text-warm-ivory max-w-full">
            <span className="font-label text-label-sm text-warm-ivory/80 uppercase tracking-wider">
              Room Code
            </span>
            <code className="font-display text-body-lg text-champagne tracking-widest px-1">
              {room.room_code}
            </code>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="text-warm-ivory hover:text-champagne hover:bg-white/10"
              icon={<Copy className="w-3.5 h-3.5" />}
              onClick={handleCopyCode}
            >
              Copy
            </Button>
          </div>
        </div>
      </div>

      {/* Reconnect or Error Banners */}
      {(connectionStatus === 'reconnecting' ||
        connectionStatus === 'disconnected') && (
        <div className="rounded-xl bg-dusty-rose/15 border border-dusty-rose/50 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <p className="font-body text-body-sm text-heading">
            Realtime connection paused. Reconnecting to restore live lobby presence...
          </p>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            loading={syncing}
            onClick={handleManualSync}
          >
            Reconnect Now
          </Button>
        </div>
      )}

      {errorBanner && (
        <div className="rounded-xl bg-error/10 border border-error/40 px-4 py-3 font-body text-body-sm text-error">
          {errorBanner}
        </div>
      )}

      {/* Main Two-Column Lobby Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Selected Game Summary (Muted Teal Contrast Card) */}
        <div className="lg:col-span-5 rounded-xl bg-muted-teal border border-champagne/45 p-6 flex flex-col gap-4 shadow-xl shadow-muted-teal/20 text-warm-ivory">
          <div className="flex items-center justify-between gap-2">
            <span className="font-label text-label-sm uppercase tracking-widest text-champagne">
              Selected Game
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-white/10 border border-champagne/35 px-2.5 py-0.5 font-label text-label-sm text-warm-ivory">
              <Users className="w-3.5 h-3.5 text-champagne" />
              {selectedGame.playerCountLabel}
            </span>
          </div>

          <GameIllustration gameId={selectedGame.id} className="w-full h-40" />

          <div>
            <p className="font-quote italic text-quote-md text-champagne">
              {selectedGame.tagline}
            </p>
            <h2 className="font-display text-headline-lg-mobile text-soft-ivory">
              {selectedGame.title}
            </h2>
            <p className="font-body text-body-md text-warm-ivory/90 mt-2">
              {selectedGame.description}
            </p>
          </div>

          {/* Game Switcher inside Lobby (Host only) */}
          <div className="pt-3 border-t border-champagne/25 flex flex-col gap-2">
            <label
              htmlFor="lobby-game-select"
              className="font-label text-label-sm text-champagne uppercase tracking-wider"
            >
              {isHost ? 'Change Game for This Room' : 'Room Game Selection (Host Controlled)'}
            </label>
            <select
              id="lobby-game-select"
              value={room.game_id}
              disabled={!isHost || busyAction !== null}
              onChange={(e) => onChangeGame(e.target.value as GameId)}
              className="w-full rounded-lg bg-input-surface border border-champagne/45 px-3.5 py-2.5 text-body-md text-on-surface focus:outline-none focus:border-champagne disabled:opacity-70"
            >
              {GAME_COLLECTION.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.title} ({g.availability})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Right: Two Player Slots + Ready Controls + Start Button */}
        <div className="lg:col-span-7 flex flex-col gap-5">
          <div className="rounded-xl bg-surface-container border border-champagne/40 p-6 flex flex-col gap-4 shadow-lg shadow-deep-burgundy/10">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h1 className="font-headline text-headline-md text-heading">
                  Private Couple Lobby
                </h1>
                <p className="font-body text-body-sm text-on-surface-variant">
                  Share room code <strong className="text-heading">{room.room_code}</strong>{' '}
                  with your partner. Maximum 2 Couple Space members per room.
                </p>
              </div>
            </div>

            {/* Two Player Slots */}
            <div className="grid grid-cols-1 gap-4">
              <LobbySlotCard slot={slot1} />
              <LobbySlotCard slot={slot2} />
            </div>

            {/* Waiting State Banner */}
            {!slot2.isJoined && (
              <div className="rounded-lg bg-dusty-rose/15 border border-dusty-rose/45 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-on-surface">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-2.5 h-2.5 rounded-full bg-champagne animate-ping shrink-0" />
                  <p className="font-body text-body-sm">
                    Waiting for {participants.partnerName} to accept or enter code{' '}
                    <code className="text-heading font-semibold">{room.room_code}</code>.
                  </p>
                </div>

                {isHost && participants.partnerUserId && (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    loading={busyAction === 'invite'}
                    icon={<Send className="w-3.5 h-3.5" />}
                    onClick={onResendInvite}
                  >
                    Resend Invite
                  </Button>
                )}
              </div>
            )}

            {!selectedGame.isPlayableInPhase2 && (
              <div className="rounded-lg bg-surface-container-low border border-champagne/40 px-4 py-3 flex items-start gap-2.5 text-on-surface-variant">
                <Sparkles className="w-4 h-4 text-gold-accent shrink-0 mt-0.5" />
                <p className="font-body text-body-sm">
                  <strong>{selectedGame.title}</strong> is scheduled for an upcoming
                  release. Right now,{' '}
                  <strong className="text-heading">Tic Tac Toe</strong> is the live
                  playable multiplayer board.
                  {isHost && ' Switch the game selector to Tic Tac Toe to launch a match!'}
                </p>
              </div>
            )}

            {/* Primary Lobby Actions */}
            <div className="pt-3 border-t border-outline-variant/60 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                {mySlot && room.status !== 'completed' && (
                  <Button
                    type="button"
                    variant={mySlot.isReady ? 'secondary' : 'primary'}
                    loading={busyAction === 'ready'}
                    icon={<UserCheck className="w-4 h-4" />}
                    onClick={onToggleReady}
                  >
                    {mySlot.isReady ? 'Mark Not Ready' : 'Mark Ready'}
                  </Button>
                )}

                {room.status !== 'completed' && (
                  <Button
                    type="button"
                    variant="ghost"
                    loading={busyAction === 'leave'}
                    icon={<LogOut className="w-4 h-4" />}
                    onClick={onLeaveOrCloseRoom}
                  >
                    {isHost ? 'Close Room' : 'Leave Seat'}
                  </Button>
                )}
              </div>

              <Button
                type="button"
                loading={busyAction === 'start'}
                disabled={!readyToStart || busyAction !== null}
                icon={<Play className="w-4 h-4" />}
                onClick={onStartMatch}
              >
                Start Game
              </Button>
            </div>

            {!readyToStart && (
              <p className="font-body text-label-sm text-on-surface-muted text-right">
                {!selectedGame.isPlayableInPhase2
                  ? 'Select Tic Tac Toe to start a live multiplayer round.'
                  : !slot2.isJoined
                    ? 'Start Game unlocks once your partner joins and both players mark Ready.'
                    : 'Both players must mark Ready before starting Tic Tac Toe.'}
              </p>
            )}
          </div>
        </div>
      </div>
    </motion.div>
  );
}
