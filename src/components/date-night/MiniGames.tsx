'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { RotateCcw, Eraser, HelpCircle, ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import type { TicTacToeState } from '@/types/database';

const WINNING_LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

function checkWinner(board: Array<'X' | 'O' | null>): 'X' | 'O' | 'draw' | null {
  for (const [a, b, c] of WINNING_LINES) {
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return board[a];
    }
  }
  if (board.every((cell) => cell !== null)) return 'draw';
  return null;
}

const DOODLE_COLORS = ['#F6C87A', '#FFF7ED', '#E88B4D', '#C9A97E'];

export function MiniGames({
  spaceId,
  userId,
  roomId,
  initialGameState,
}: {
  spaceId: string;
  userId: string;
  roomId?: string;
  initialGameState?: TicTacToeState;
}) {
  const [gameState, setGameState] = useState<TicTacToeState>(
    initialGameState ?? {
      board: Array(9).fill(null),
      turn: 'X',
      winner: null,
    }
  );

  // Shared Doodle Canvas
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const lastPtRef = useRef<{ x: number; y: number } | null>(null);
  const [brushColor, setBrushColor] = useState('#F6C87A');
  const channelRef = useRef<ReturnType<ReturnType<typeof createClient>['channel']> | null>(null);

  const drawSegment = (
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    color: string
  ) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  };

  const clearCanvasLocal = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  };

  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    const supabase = createClient();
    const channel = supabase
      .channel(`minigames-${spaceId}`)
      .on('broadcast', { event: 'ttt-move' }, ({ payload }) => {
        if (payload?.state) {
          setGameState(payload.state as TicTacToeState);
        }
      })
      .on('broadcast', { event: 'doodle-stroke' }, ({ payload }) => {
        if (payload?.senderId !== userId) {
          drawSegment(
            payload.x0,
            payload.y0,
            payload.x1,
            payload.y1,
            payload.color
          );
        }
      })
      .on('broadcast', { event: 'doodle-clear' }, () => {
        clearCanvasLocal();
      })
      .subscribe();

    channelRef.current = channel;
    return () => {
      supabase.removeChannel(channel);
      channelRef.current = null;
    };
  }, [spaceId, userId]);

  async function handleCellClick(idx: number) {
    if (gameState.board[idx] || gameState.winner) return;
    const nextBoard = [...gameState.board];
    nextBoard[idx] = gameState.turn;
    const winner = checkWinner(nextBoard);
    const nextState: TicTacToeState = {
      board: nextBoard,
      turn: gameState.turn === 'X' ? 'O' : 'X',
      winner,
    };

    setGameState(nextState);
    channelRef.current?.send({
      type: 'broadcast',
      event: 'ttt-move',
      payload: { state: nextState },
    });

    if (roomId && isSupabaseConfigured()) {
      const supabase = createClient();
      await supabase
        .from('date_rooms')
        .update({ game_state: nextState })
        .eq('id', roomId);
    }
  }

  async function resetGame() {
    const fresh: TicTacToeState = {
      board: Array(9).fill(null),
      turn: 'X',
      winner: null,
    };
    setGameState(fresh);
    channelRef.current?.send({
      type: 'broadcast',
      event: 'ttt-move',
      payload: { state: fresh },
    });
    if (roomId && isSupabaseConfigured()) {
      const supabase = createClient();
      await supabase
        .from('date_rooms')
        .update({ game_state: fresh })
        .eq('id', roomId);
    }
  }

  function getCanvasCoords(
    e: React.PointerEvent<HTMLCanvasElement>
  ): { x: number; y: number } {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  }

  function handlePointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    drawingRef.current = true;
    lastPtRef.current = getCanvasCoords(e);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current || !lastPtRef.current) return;
    const next = getCanvasCoords(e);
    drawSegment(
      lastPtRef.current.x,
      lastPtRef.current.y,
      next.x,
      next.y,
      brushColor
    );
    channelRef.current?.send({
      type: 'broadcast',
      event: 'doodle-stroke',
      payload: {
        senderId: userId,
        x0: lastPtRef.current.x,
        y0: lastPtRef.current.y,
        x1: next.x,
        y1: next.y,
        color: brushColor,
      },
    });
    lastPtRef.current = next;
  }

  function handlePointerUp() {
    drawingRef.current = false;
    lastPtRef.current = null;
  }

  function handleClearCanvas() {
    clearCanvasLocal();
    channelRef.current?.send({
      type: 'broadcast',
      event: 'doodle-clear',
      payload: {},
    });
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Tic-Tac-Toe */}
      <div className="lg:col-span-5 rounded-xl bg-surface-container border border-champagne/30 shadow-sm p-6 flex flex-col items-center gap-5">
        <div className="w-full flex items-center justify-between">
          <div>
            <span className="font-label text-label-sm text-gold-accent uppercase tracking-widest">
              Two-Player Live
            </span>
            <h2 className="font-headline text-headline-md text-heading">
              Hearts &amp; Moons
            </h2>
          </div>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            icon={<RotateCcw className="w-3.5 h-3.5" />}
            onClick={resetGame}
          >
            Reset
          </Button>
        </div>

        <p className="font-quote italic text-quote-md text-rose-accent">
          {gameState.winner === 'draw'
            ? 'A poetic draw!'
            : gameState.winner
              ? `${gameState.winner === 'X' ? '♡' : '☾'} wins this round!`
              : `Turn: ${gameState.turn === 'X' ? '♡ (Partner 1)' : '☾ (Partner 2)'}`}
        </p>

        <div className="grid grid-cols-3 gap-3 w-full max-w-[270px]">
          {gameState.board.map((cell, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => handleCellClick(idx)}
              className="aspect-square rounded-xl bg-muted-teal border border-champagne/40 hover:border-champagne flex items-center justify-center font-display text-display-md-mobile text-champagne shadow-sm transition-colors"
            >
              {cell === 'X' ? '♡' : cell === 'O' ? '☾' : ''}
            </button>
          ))}
        </div>

        <Link
          href="/quiz-zone"
          className="w-full rounded-lg bg-dusty-rose/10 border border-dusty-rose/35 hover:border-champagne/70 p-4 flex items-center justify-between gap-3 transition-colors"
        >
          <div className="flex items-center gap-3">
            <HelpCircle className="w-5 h-5 text-gold-accent" />
            <div>
              <span className="font-label text-label-md text-heading block">
                Couple Quiz Challenge
              </span>
              <span className="font-body text-label-sm text-on-surface-variant">
                Launch a live compatibility round
              </span>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-gold-accent" />
        </Link>
      </div>

      {/* Shared Doodle Board */}
      <div className="lg:col-span-7 rounded-xl bg-surface-container border border-champagne/30 shadow-sm p-6 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="font-label text-label-sm text-gold-accent uppercase tracking-widest">
              Real-time Canvas
            </span>
            <h2 className="font-headline text-headline-md text-heading">
              Shared Doodle Board
            </h2>
          </div>

          <div className="flex items-center gap-2">
            {DOODLE_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Color ${c}`}
                onClick={() => setBrushColor(c)}
                className={`w-7 h-7 rounded-full border-2 transition-transform ${
                  brushColor === c
                    ? 'border-heading scale-110'
                    : 'border-outline-variant'
                }`}
                style={{ backgroundColor: c }}
              />
            ))}
            <Button
              type="button"
              size="sm"
              variant="secondary"
              icon={<Eraser className="w-3.5 h-3.5" />}
              onClick={handleClearCanvas}
            >
              Clear
            </Button>
          </div>
        </div>

        <canvas
          ref={canvasRef}
          width={640}
          height={360}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={handlePointerUp}
          className="w-full h-72 sm:h-80 rounded-xl bg-muted-teal border border-champagne/40 touch-none cursor-crosshair shadow-inner"
        />
        <p className="font-body text-body-sm text-on-surface-variant">
          Draw notes or little sketches together—strokes appear live for your
          partner when both of you are on Date Night.
        </p>
      </div>
    </div>
  );
}
