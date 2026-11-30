'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  Check,
  Copy,
  Crown,
  Heart,
  History,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trophy,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import {
  mapGameZoneRpcError,
  resolveParticipantIdentity,
  type CoupleParticipantContext,
} from '@/lib/game-zone/catalog';
import {
  summarizeRoomScoreboard,
  validateTicTacToeMove,
} from '@/lib/game-zone/tic-tac-toe';
import { createClient } from '@/lib/supabase/client';
import type { GameMatch, GameRoom } from '@/types/database';

export type RealtimeConnectionStatus =
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'disconnected';

interface TicTacToeBoardProps {
  room: GameRoom;
  match: GameMatch;
  roomMatches: GameMatch[];
  participants: CoupleParticipantContext;
  onlineUserIds: ReadonlySet<string>;
  connectionStatus: RealtimeConnectionStatus;
  onMatchSynced: (match: GameMatch) => void;
  onRoomAndMatchSynced: (room: GameRoom, match: GameMatch) => void;
  onReconnectSync: () => Promise<void>;
  onBackToHub: () => void;
}

function PlayerBadgeCard({
  symbol,
  name,
  avatarUrl,
  isSelf,
  isOnline,
  isCurrentTurn,
  isWinner,
  winsCount,
}: {
  symbol: 'X' | 'O';
  name: string;
  avatarUrl: string | null;
  isSelf: boolean;
  isOnline: boolean;
  isCurrentTurn: boolean;
  isWinner: boolean;
  winsCount: number;
}) {
  const isX = symbol === 'X';

  return (
    <div
      className={`rounded-xl p-4 border transition-all flex items-center justify-between gap-3 ${
        isWinner
          ? 'bg-champagne/20 border-champagne shadow-md'
          : isCurrentTurn
            ? 'bg-muted-teal text-warm-ivory border-champagne/60 shadow-lg'
            : 'bg-surface-container border-champagne/30 text-heading'
      }`}
    >
      <div className="flex items-center gap-3 min-w-0">
        <div className="relative shrink-0">
          {avatarUrl ? (
            <img
              src={avatarUrl}
              alt={name}
              className="w-11 h-11 rounded-full object-cover border-2 border-champagne"
            />
          ) : (
            <div
              className={`w-11 h-11 rounded-full border-2 border-champagne flex items-center justify-center font-headline text-body-lg ${
                isX
                  ? 'bg-oxblood text-warm-ivory'
                  : 'bg-midnight-plum text-champagne'
              }`}
            >
              {name.trim().charAt(0).toUpperCase() || symbol}
            </div>
          )}
          <span
            title={isOnline ? 'Online in room' : 'Offline'}
            className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-surface-container ${
              isOnline ? 'bg-sage animate-pulse' : 'bg-dusty-rose/60'
            }`}
          />
        </div>

        <div className="min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-label text-[10px] font-semibold uppercase tracking-wider ${
                isX
                  ? 'bg-dusty-rose/25 text-rose-accent border border-dusty-rose/40'
                  : 'bg-champagne/25 text-gold-accent border border-champagne/50'
              } ${isCurrentTurn ? '!bg-white/15 !text-champagne !border-champagne/50' : ''}`}
            >
              {isX ? <Heart className="w-3 h-3 fill-current" /> : '◯'} Player {symbol}
            </span>
            {isSelf && (
              <span
                className={`font-label text-[10px] uppercase tracking-wider ${
                  isCurrentTurn ? 'text-warm-ivory/80' : 'text-on-surface-muted'
                }`}
              >
                You
              </span>
            )}
          </div>

          <p
            className={`font-headline text-body-lg truncate mt-0.5 ${
              isCurrentTurn ? 'text-warm-ivory' : 'text-heading'
            }`}
          >
            {name}
          </p>

          <span
            className={`inline-flex items-center gap-1 font-label text-[11px] ${
              isCurrentTurn
                ? isOnline
                  ? 'text-champagne'
                  : 'text-warm-ivory/70'
                : isOnline
                  ? 'text-sage-accent'
                  : 'text-on-surface-muted'
            }`}
          >
            {isOnline ? (
              <>
                <Wifi className="w-3 h-3" />
                Online
              </>
            ) : (
              <>
                <WifiOff className="w-3 h-3" />
                Offline
              </>
            )}
          </span>
        </div>
      </div>

      <div className="text-right shrink-0">
        <span
          className={`font-display text-headline-md tabular-nums block ${
            isCurrentTurn ? 'text-champagne' : 'text-heading'
          }`}
        >
          {winsCount}
        </span>
        <span
          className={`font-label text-[10px] uppercase tracking-wider ${
            isCurrentTurn ? 'text-warm-ivory/75' : 'text-on-surface-muted'
          }`}
        >
          {winsCount === 1 ? 'Win' : 'Wins'}
        </span>
      </div>
    </div>
  );
}

export function TicTacToeBoard({
  room,
  match,
  roomMatches,
  participants,
  onlineUserIds,
  connectionStatus,
  onMatchSynced,
  onRoomAndMatchSynced,
  onReconnectSync,
  onBackToHub,
}: TicTacToeBoardProps) {
  const { toast } = useToast();
  const [submittingCell, setSubmittingCell] = useState<number | null>(null);
  const [optimisticMove, setOptimisticMove] = useState<{
    cellIndex: number;
    symbol: 'X' | 'O';
  } | null>(null);
  const [restarting, setRestarting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [moveError, setMoveError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (
      optimisticMove &&
      (match.board[optimisticMove.cellIndex] !== null ||
        match.status !== 'playing')
    ) {
      setOptimisticMove(null);
    }
  }, [match.board, match.status, optimisticMove]);

  const playerXInfo = useMemo(
    () => resolveParticipantIdentity(match.player_x_id, participants),
    [match.player_x_id, participants]
  );
  const playerOInfo = useMemo(
    () => resolveParticipantIdentity(match.player_o_id, participants),
    [match.player_o_id, participants]
  );

  const mySymbol: 'X' | 'O' | null =
    participants.selfUserId === match.player_x_id
      ? 'X'
      : participants.selfUserId === match.player_o_id
        ? 'O'
        : null;

  const isMyTurn =
    match.status === 'playing' &&
    mySymbol !== null &&
    match.current_turn === mySymbol;

  const scoreboard = useMemo(
    () => summarizeRoomScoreboard(roomMatches),
    [roomMatches]
  );

  const completedHistory = useMemo(
    () =>
      [...roomMatches]
        .filter((m) => m.status === 'completed')
        .sort((a, b) => b.round_number - a.round_number),
    [roomMatches]
  );

  async function handleCopyCode() {
    try {
      await navigator.clipboard.writeText(room.room_code);
      setCopied(true);
      toast(`Room code ${room.room_code} copied!`, 'success');
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopied(false), 1800);
    } catch {
      toast(`Room code: ${room.room_code}`, 'info');
    }
  }

  async function handleManualSync() {
    setSyncing(true);
    try {
      await onReconnectSync();
      setMoveError(null);
    } finally {
      setSyncing(false);
    }
  }

  async function handleCellClick(cellIndex: number) {
    if (submittingCell !== null) return;
    setMoveError(null);

    const guard = validateTicTacToeMove(
      match,
      participants.selfUserId,
      cellIndex
    );
    if (!guard.ok) {
      if (guard.code === 'NOT_YOUR_TURN') {
        setMoveError('Wait for your partner to take their turn.');
      } else if (guard.code === 'CELL_OCCUPIED') {
        setMoveError('That square is already occupied.');
      }
      return;
    }

    setSubmittingCell(cellIndex);
    if (mySymbol) {
      setOptimisticMove({ cellIndex, symbol: mySymbol });
    }
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc('make_tic_tac_toe_move', {
        p_match_id: match.id,
        p_cell_index: cellIndex,
      });

      if (error) {
        setOptimisticMove(null);
        const friendly = mapGameZoneRpcError(error.message);
        setMoveError(friendly);
        toast(friendly, 'error');
        return;
      }

      if (data) {
        onMatchSynced(data as GameMatch);
      }
    } catch (err) {
      setOptimisticMove(null);
      const msg =
        err instanceof Error ? mapGameZoneRpcError(err.message) : 'Move failed.';
      setMoveError(msg);
      toast(msg, 'error');
    } finally {
      setSubmittingCell(null);
    }
  }

  async function handlePlayAgain() {
    if (restarting) return;
    setRestarting(true);
    setMoveError(null);

    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc('restart_tic_tac_toe_match', {
        p_room_id: room.id,
      });

      if (error) {
        const friendly = mapGameZoneRpcError(error.message);
        setMoveError(friendly);
        toast(friendly, 'error');
        return;
      }

      const payload = data as { room?: GameRoom; match?: GameMatch } | null;
      if (payload?.room && payload?.match) {
        onRoomAndMatchSynced(payload.room, payload.match);
        toast(`Round ${payload.match.round_number} started!`, 'success');
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? mapGameZoneRpcError(err.message)
          : 'Could not start next round.';
      setMoveError(msg);
      toast(msg, 'error');
    } finally {
      setRestarting(false);
    }
  }

  const winnerName =
    match.result === 'x_won'
      ? playerXInfo.name
      : match.result === 'o_won'
        ? playerOInfo.name
        : null;

  const nextRoundStarterSymbol =
    (match.round_number + 1) % 2 === 0 ? 'O' : 'X';

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="flex flex-col gap-6"
    >
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            icon={<ArrowLeft className="w-4 h-4" />}
            onClick={onBackToHub}
          >
            Back to Game Zone
          </Button>
          <span className="rounded-full bg-sage/20 border border-sage/45 px-3 py-1 font-label text-label-sm text-sage-accent">
            Round {match.round_number}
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
              ? 'Realtime Synced'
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

          <div className="flex items-center gap-1.5 rounded-full bg-muted-teal border border-champagne/45 pl-3.5 pr-1.5 py-1 text-warm-ivory">
            <code className="font-display text-body-sm text-champagne tracking-widest">
              {room.room_code}
            </code>
            <button
              type="button"
              onClick={handleCopyCode}
              aria-label="Copy room code"
              className="p-2 rounded-full hover:bg-white/10 text-warm-ivory"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-champagne" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Reconnecting Warning Banner */}
      {(connectionStatus === 'reconnecting' ||
        connectionStatus === 'disconnected') && (
        <div className="rounded-xl bg-dusty-rose/15 border border-dusty-rose/50 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <p className="font-body text-body-sm text-heading">
            Live Realtime connection interrupted. Attempting to reconnect and recover
            latest moves...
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

      {/* Player Scoreboard & Turn Cards */}
      <div className="grid grid-cols-1 md:grid-cols-11 gap-3 items-stretch">
        <div className="md:col-span-5">
          <PlayerBadgeCard
            symbol="X"
            name={playerXInfo.name}
            avatarUrl={playerXInfo.avatarUrl}
            isSelf={playerXInfo.isSelf}
            isOnline={onlineUserIds.has(match.player_x_id)}
            isCurrentTurn={
              match.status === 'playing' && match.current_turn === 'X'
            }
            isWinner={match.result === 'x_won'}
            winsCount={scoreboard.xWins}
          />
        </div>

        <div className="md:col-span-1 rounded-xl bg-surface-container border border-champagne/30 p-3 flex md:flex-col items-center justify-center gap-1">
          <span className="font-display text-headline-md text-gold-accent tabular-nums">
            {scoreboard.draws}
          </span>
          <span className="font-label text-[10px] uppercase tracking-wider text-on-surface-muted">
            Draws
          </span>
        </div>

        <div className="md:col-span-5">
          <PlayerBadgeCard
            symbol="O"
            name={playerOInfo.name}
            avatarUrl={playerOInfo.avatarUrl}
            isSelf={playerOInfo.isSelf}
            isOnline={onlineUserIds.has(match.player_o_id)}
            isCurrentTurn={
              match.status === 'playing' && match.current_turn === 'O'
            }
            isWinner={match.result === 'o_won'}
            winsCount={scoreboard.oWins}
          />
        </div>
      </div>

      {/* Main Board & Match History Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* 3x3 Game Stage */}
        <div className="lg:col-span-7 rounded-2xl bg-surface-container border border-champagne/40 p-6 sm:p-8 flex flex-col items-center gap-6 shadow-xl shadow-deep-burgundy/10">
          {/* Status / Winner Banner */}
          {match.status === 'completed' ? (
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              className="w-full rounded-xl bg-gradient-to-br from-midnight-plum via-[#2B151E] to-oxblood border border-champagne/55 p-5 text-center text-warm-ivory flex flex-col items-center gap-2 shadow-lg"
            >
              <div className="w-11 h-11 rounded-full bg-champagne/20 border border-champagne flex items-center justify-center text-champagne">
                {match.result === 'draw' ? (
                  <Sparkles className="w-5 h-5" />
                ) : (
                  <Trophy className="w-5 h-5" />
                )}
              </div>

              <span className="font-label text-label-sm uppercase tracking-widest text-champagne">
                Round {match.round_number} Complete
              </span>

              <h2 className="font-display text-headline-md sm:text-headline-lg-mobile text-warm-ivory">
                {match.result === 'draw'
                  ? 'A Poetic Draw!'
                  : match.winner_id === participants.selfUserId
                    ? 'You Won This Round!'
                    : `${winnerName} Wins This Round!`}
              </h2>

              <p className="font-quote italic text-quote-md text-warm-ivory/85">
                {match.result === 'draw'
                  ? 'Perfectly matched minds — neither yielded an inch.'
                  : `${winnerName} completed three in a row in ${match.move_count} moves.`}
              </p>

              <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
                <Button
                  type="button"
                  loading={restarting}
                  icon={<RotateCcw className="w-4 h-4" />}
                  onClick={handlePlayAgain}
                >
                  Play Again (Round {match.round_number + 1})
                </Button>
              </div>
              <span className="font-label text-[11px] text-champagne/90">
                Player {nextRoundStarterSymbol} goes first in Round{' '}
                {match.round_number + 1}
              </span>
            </motion.div>
          ) : (
            <div className="w-full flex flex-wrap items-center justify-between gap-3 rounded-xl bg-surface-container-low border border-champagne/30 px-4 py-3">
              <div className="flex items-center gap-2.5">
                <span
                  className={`w-3 h-3 rounded-full ${
                    isMyTurn
                      ? 'bg-sage animate-ping'
                      : 'bg-champagne animate-pulse'
                  }`}
                />
                <span className="font-headline text-body-lg text-heading">
                  {isMyTurn
                    ? `Your Turn (${mySymbol === 'X' ? '♡ X' : '◯ O'})`
                    : `Waiting for ${
                        match.current_turn === 'X'
                          ? playerXInfo.name
                          : playerOInfo.name
                      } (${match.current_turn === 'X' ? '♡ X' : '◯ O'})...`}
                </span>
              </div>
              <span className="font-label text-label-sm text-on-surface-muted tabular-nums">
                Move {match.move_count}/9
              </span>
            </div>
          )}

          {/* 3x3 Board */}
          <div
            role="grid"
            aria-label="Tic Tac Toe Board"
            className="grid grid-cols-3 gap-3.5 w-full max-w-[340px]"
          >
            {match.board.map((rawCell, idx) => {
              const isOptimisticCell =
                rawCell === null && optimisticMove?.cellIndex === idx;
              const cell = isOptimisticCell ? optimisticMove.symbol : rawCell;
              const isWinningCell = Boolean(match.winning_line?.includes(idx));
              const isSubmitting = submittingCell === idx;
              const canClick =
                match.status === 'playing' &&
                isMyTurn &&
                rawCell === null &&
                submittingCell === null;

              return (
                <button
                  key={idx}
                  type="button"
                  aria-label={`Square ${idx + 1}${cell ? `: ${cell}` : ': empty'}`}
                  disabled={!canClick}
                  onClick={() => handleCellClick(idx)}
                  className={`aspect-square rounded-2xl border-2 flex flex-col items-center justify-center transition-[background-color,border-color,box-shadow,filter] duration-100 select-none touch-manipulation active:brightness-90 ${
                    isWinningCell
                      ? 'bg-champagne/25 border-champagne shadow-lg shadow-champagne/25'
                      : cell !== null
                        ? `bg-muted-teal text-warm-ivory shadow-sm ${
                            isOptimisticCell && isSubmitting
                              ? 'border-champagne animate-pulse'
                              : 'border-champagne/40'
                          }`
                        : canClick
                          ? 'bg-surface-container-low border-champagne/45 hover:border-champagne hover:bg-velvet-red/35 cursor-pointer shadow-sm'
                          : 'bg-surface-container-low/70 border-outline-variant/60 cursor-not-allowed opacity-85'
                  }`}
                >
                  {cell === 'X' ? (
                    <motion.div
                      initial={{ scale: 0.65, opacity: 0.6 }}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={{ duration: 0.14 }}
                      className="flex flex-col items-center"
                    >
                      <Heart
                        className={`w-9 h-9 fill-current ${
                          isWinningCell ? 'text-champagne' : 'text-dusty-rose'
                        }`}
                      />
                      <span
                        className={`font-label text-[10px] font-bold tracking-widest mt-0.5 ${
                          isWinningCell ? 'text-soft-ivory' : 'text-warm-ivory/85'
                        }`}
                      >
                        X
                      </span>
                    </motion.div>
                  ) : cell === 'O' ? (
                    <motion.div
                      initial={{ scale: 0.65, opacity: 0.6 }}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={{ duration: 0.14 }}
                      className="flex flex-col items-center"
                    >
                      <div
                        className={`w-8 h-8 rounded-full border-[3.5px] ${
                          isWinningCell ? 'border-soft-ivory' : 'border-champagne'
                        }`}
                      />
                      <span
                        className={`font-label text-[10px] font-bold tracking-widest mt-0.5 ${
                          isWinningCell ? 'text-soft-ivory' : 'text-champagne'
                        }`}
                      >
                        O
                      </span>
                    </motion.div>
                  ) : (
                    <span className="font-label text-label-sm text-on-surface-muted/35">
                      {canClick ? (mySymbol === 'X' ? '♡' : '◯') : ''}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {moveError && (
            <p className="font-body text-body-sm text-error text-center">
              {moveError}
            </p>
          )}
        </div>

        {/* Right Side: Room Info & Round History */}
        <div className="lg:col-span-5 flex flex-col gap-5">
          <div className="rounded-xl bg-muted-teal border border-champagne/45 p-5 text-warm-ivory flex flex-col gap-3 shadow-lg">
            <div className="flex items-center justify-between gap-2">
              <span className="font-label text-label-sm uppercase tracking-widest text-champagne">
                Tic Tac Toe Rules
              </span>
              <Crown className="w-4 h-4 text-champagne" />
            </div>
            <p className="font-body text-body-sm text-warm-ivory/90">
              Every move is validated in real time on the server. Take turns
              claiming cells until one partner aligns three Hearts (X) or
              Champagne Rings (O), or all nine squares fill for a draw.
            </p>
            <div className="pt-2 border-t border-champagne/25 flex items-center justify-between text-label-sm font-label text-champagne">
              <span>{playerXInfo.name}: X (♡)</span>
              <span>{playerOInfo.name}: O (◯)</span>
            </div>
          </div>

          <div className="rounded-xl bg-surface-container border border-champagne/35 p-5 flex flex-col gap-3 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-gold-accent" />
                <h3 className="font-headline text-headline-md text-heading">
                  Room Round History
                </h3>
              </div>
              <span className="font-label text-label-sm text-on-surface-muted tabular-nums">
                {completedHistory.length} finished
              </span>
            </div>

            {completedHistory.length === 0 ? (
              <p className="font-body text-body-sm text-on-surface-variant">
                Complete this round to record your first result in this room.
              </p>
            ) : (
              <ul className="flex flex-col gap-2 max-h-72 overflow-y-auto pr-1">
                {completedHistory.map((item) => {
                  const outcome =
                    item.result === 'draw'
                      ? 'Draw'
                      : item.result === 'x_won'
                        ? `${playerXInfo.name} (X) won`
                        : `${playerOInfo.name} (O) won`;
                  return (
                    <li
                      key={item.id}
                      className="rounded-lg bg-surface-container-low border border-outline-variant/65 px-3.5 py-2.5 flex items-center justify-between gap-3"
                    >
                      <div>
                        <span className="font-headline text-body-md text-heading block">
                          Round {item.round_number} — {outcome}
                        </span>
                        <span className="font-label text-[11px] text-on-surface-muted">
                          {item.move_count} moves • Starter: {item.starting_symbol}
                        </span>
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-0.5 font-label text-[11px] border ${
                          item.result === 'draw'
                            ? 'bg-dusty-rose/15 border-dusty-rose/40 text-rose-accent'
                            : 'bg-sage/20 border-sage/45 text-sage-accent'
                        }`}
                      >
                        {item.result === 'draw' ? 'Tie' : 'Victory'}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </div>
    </motion.div>
  );
}
