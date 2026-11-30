import type {
  GameMatch,
  GameMatchResult,
  GameRoom,
  GameRoomPlayer,
} from '@/types/database';

export type TicTacToeSymbol = 'X' | 'O';
export type TicTacToeCell = TicTacToeSymbol | null;

export const WINNING_LINES: ReadonlyArray<readonly [number, number, number]> = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

export function createEmptyBoard(): TicTacToeCell[] {
  return Array<TicTacToeCell>(9).fill(null);
}

export function findWinningLine(
  board: ReadonlyArray<TicTacToeCell>
): { winner: TicTacToeSymbol; line: [number, number, number] } | null {
  for (const [a, b, c] of WINNING_LINES) {
    const cell = board[a];
    if (cell && cell === board[b] && cell === board[c]) {
      return { winner: cell, line: [a, b, c] };
    }
  }
  return null;
}

export interface BoardEvaluation {
  status: 'playing' | 'completed';
  result: GameMatchResult | null;
  winnerSymbol: TicTacToeSymbol | null;
  winningLine: [number, number, number] | null;
}

export function evaluateTicTacToeBoard(
  board: ReadonlyArray<TicTacToeCell>
): BoardEvaluation {
  if (board.length !== 9) {
    throw new Error('Tic Tac Toe board must contain exactly 9 cells.');
  }

  const win = findWinningLine(board);
  if (win) {
    return {
      status: 'completed',
      result: win.winner === 'X' ? 'x_won' : 'o_won',
      winnerSymbol: win.winner,
      winningLine: win.line,
    };
  }

  if (board.every((cell) => cell === 'X' || cell === 'O')) {
    return {
      status: 'completed',
      result: 'draw',
      winnerSymbol: null,
      winningLine: null,
    };
  }

  return {
    status: 'playing',
    result: null,
    winnerSymbol: null,
    winningLine: null,
  };
}

export type MoveValidationErrorCode =
  | 'INVALID_CELL'
  | 'MATCH_NOT_ACTIVE'
  | 'NOT_MATCH_PLAYER'
  | 'NOT_YOUR_TURN'
  | 'CELL_OCCUPIED';

export type MoveValidationResult =
  | {
      ok: true;
      symbol: TicTacToeSymbol;
      nextBoard: TicTacToeCell[];
      nextTurn: TicTacToeSymbol | null;
      evaluation: BoardEvaluation;
    }
  | {
      ok: false;
      code: MoveValidationErrorCode;
    };

export function validateTicTacToeMove(
  match: Pick<
    GameMatch,
    'status' | 'player_x_id' | 'player_o_id' | 'current_turn' | 'board'
  >,
  userId: string,
  cellIndex: number
): MoveValidationResult {
  if (!Number.isInteger(cellIndex) || cellIndex < 0 || cellIndex > 8) {
    return { ok: false, code: 'INVALID_CELL' };
  }

  if (match.status !== 'playing') {
    return { ok: false, code: 'MATCH_NOT_ACTIVE' };
  }

  let symbol: TicTacToeSymbol | null = null;
  if (userId === match.player_x_id) symbol = 'X';
  else if (userId === match.player_o_id) symbol = 'O';

  if (!symbol) {
    return { ok: false, code: 'NOT_MATCH_PLAYER' };
  }

  if (match.current_turn !== symbol) {
    return { ok: false, code: 'NOT_YOUR_TURN' };
  }

  if (match.board[cellIndex] !== null) {
    return { ok: false, code: 'CELL_OCCUPIED' };
  }

  const nextBoard = [...match.board];
  nextBoard[cellIndex] = symbol;
  const evaluation = evaluateTicTacToeBoard(nextBoard);
  const nextTurn: TicTacToeSymbol | null =
    evaluation.status === 'completed' ? null : symbol === 'X' ? 'O' : 'X';

  return {
    ok: true,
    symbol,
    nextBoard,
    nextTurn,
    evaluation,
  };
}

export type RoomJoinValidationResult =
  | { ok: true; rejoined: boolean; assignedSlot: 1 | 2; assignedSymbol: 'X' | 'O' }
  | {
      ok: false;
      code:
        | 'ROOM_NOT_FOUND'
        | 'ROOM_COMPLETED'
        | 'ROOM_FULL'
        | 'ROOM_ALREADY_STARTED';
    };

export function validateRoomJoinState(
  room: Pick<GameRoom, 'couple_space_id' | 'status' | 'player1_id' | 'player2_id'>,
  players: ReadonlyArray<Pick<GameRoomPlayer, 'user_id' | 'slot_index' | 'player_symbol'>>,
  callerUserId: string,
  callerSpaceId: string
): RoomJoinValidationResult {
  if (room.couple_space_id !== callerSpaceId) {
    return { ok: false, code: 'ROOM_NOT_FOUND' };
  }

  const existing = players.find((p) => p.user_id === callerUserId);
  if (existing) {
    return {
      ok: true,
      rejoined: true,
      assignedSlot: existing.slot_index,
      assignedSymbol: existing.player_symbol,
    };
  }

  if (room.status === 'completed') {
    return { ok: false, code: 'ROOM_COMPLETED' };
  }

  if (players.length >= 2 || room.player2_id !== null) {
    return { ok: false, code: 'ROOM_FULL' };
  }

  if (room.status !== 'waiting' && room.status !== 'ready') {
    return { ok: false, code: 'ROOM_ALREADY_STARTED' };
  }

  return {
    ok: true,
    rejoined: false,
    assignedSlot: 2,
    assignedSymbol: 'O',
  };
}

/** Ensures reconnected or out-of-order Realtime snapshots never regress a newer match state. */
export function mergeLatestMatchState(
  current: GameMatch | null,
  incoming: GameMatch
): GameMatch {
  if (!current || current.id !== incoming.id) {
    if (current && incoming.round_number < current.round_number) {
      return current;
    }
    return incoming;
  }

  if (incoming.move_count < current.move_count) {
    return current;
  }

  if (current.status === 'completed' && incoming.status === 'playing') {
    return current;
  }

  return incoming;
}

export function summarizeRoomScoreboard(matches: ReadonlyArray<GameMatch>): {
  xWins: number;
  oWins: number;
  draws: number;
  completedCount: number;
} {
  let xWins = 0;
  let oWins = 0;
  let draws = 0;
  let completedCount = 0;

  for (const match of matches) {
    if (match.status !== 'completed') continue;
    completedCount += 1;
    if (match.result === 'x_won') xWins += 1;
    else if (match.result === 'o_won') oWins += 1;
    else if (match.result === 'draw') draws += 1;
  }

  return { xWins, oWins, draws, completedCount };
}
