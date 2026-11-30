import { describe, expect, it } from 'vitest';
import {
  buildLobbyPlayerSlots,
  canStartRoomMatch,
  GAME_COLLECTION,
  isValidRoomCodeFormat,
  mapGameZoneRpcError,
  normalizeRoomCode,
  type CoupleParticipantContext,
} from '@/lib/game-zone/catalog';
import {
  createEmptyBoard,
  evaluateTicTacToeBoard,
  mergeLatestMatchState,
  summarizeRoomScoreboard,
  validateRoomJoinState,
  validateTicTacToeMove,
} from '@/lib/game-zone/tic-tac-toe';
import type { GameMatch, GameRoom, GameRoomPlayer } from '@/types/database';

const spaceId = '11111111-1111-4111-8111-111111111111';
const otherSpaceId = '22222222-2222-4222-8222-222222222222';
const hostUserId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const partnerUserId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const outsiderUserId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

const sampleParticipants: CoupleParticipantContext = {
  coupleSpaceId: spaceId,
  selfUserId: hostUserId,
  selfName: 'Tasnim',
  selfAvatarUrl: null,
  selfRole: 'partner_1',
  partnerUserId,
  partnerName: 'Alinur',
  partnerAvatarUrl: null,
};

function makeRoom(overrides: Partial<GameRoom> = {}): GameRoom {
  return {
    id: 'room-1',
    couple_space_id: spaceId,
    game_id: 'tic-tac-toe',
    room_code: 'VH-7K9M2P',
    status: 'waiting',
    created_by: hostUserId,
    player1_id: hostUserId,
    player2_id: null,
    current_match_id: null,
    started_at: null,
    completed_at: null,
    created_at: '2026-11-30T10:00:00Z',
    updated_at: '2026-11-30T10:00:00Z',
    ...overrides,
  };
}

function makePlayer(overrides: Partial<GameRoomPlayer> = {}): GameRoomPlayer {
  return {
    id: 'rp-1',
    room_id: 'room-1',
    couple_space_id: spaceId,
    user_id: hostUserId,
    slot_index: 1,
    player_symbol: 'X',
    is_host: true,
    is_ready: false,
    joined_at: '2026-11-30T10:00:00Z',
    updated_at: '2026-11-30T10:00:00Z',
    ...overrides,
  };
}

function makeMatch(overrides: Partial<GameMatch> = {}): GameMatch {
  return {
    id: 'match-1',
    room_id: 'room-1',
    couple_space_id: spaceId,
    game_id: 'tic-tac-toe',
    round_number: 1,
    player_x_id: hostUserId,
    player_o_id: partnerUserId,
    starting_symbol: 'X',
    current_turn: 'X',
    board: createEmptyBoard(),
    winning_line: null,
    status: 'playing',
    result: null,
    winner_id: null,
    move_count: 0,
    started_at: '2026-11-30T10:01:00Z',
    completed_at: null,
    created_at: '2026-11-30T10:01:00Z',
    updated_at: '2026-11-30T10:01:00Z',
    ...overrides,
  };
}

describe('Game Zone Phase 2: Rooms, Invitations & Authorization', () => {
  it('lists all 6 games with Tic Tac Toe playable live in Phase 2', () => {
    expect(GAME_COLLECTION.map((g) => g.id)).toEqual([
      'tic-tac-toe',
      'memory-match',
      'connect-four',
      'couple-quiz',
      'this-or-that',
      'draw-and-guess',
    ]);
    const ttt = GAME_COLLECTION.find((g) => g.id === 'tic-tac-toe');
    expect(ttt?.isPlayableInPhase2).toBe(true);
    expect(ttt?.availability).toBe('Live Multiplayer');
  });

  it('normalizes and validates room invitation codes', () => {
    expect(normalizeRoomCode('  vh-7k9m2p ')).toBe('VH-7K9M2P');
    expect(isValidRoomCodeFormat('vh-7k9m2p')).toBe(true);
    expect(isValidRoomCodeFormat('VH-4821')).toBe(true);
    expect(isValidRoomCodeFormat('')).toBe(false);
    expect(isValidRoomCodeFormat('BADCODE')).toBe(false);
    expect(isValidRoomCodeFormat('VH-12')).toBe(false);
  });

  it('enforces Couple Space isolation and two-player capacity when joining a room', () => {
    const waitingRoom = makeRoom();
    const hostOnly = [makePlayer()];

    // Outsider in a different Couple Space is blocked without leaking existence
    expect(
      validateRoomJoinState(waitingRoom, hostOnly, outsiderUserId, otherSpaceId)
    ).toEqual({ ok: false, code: 'ROOM_NOT_FOUND' });

    // Valid partner in the same Couple Space joins Slot 2 as O
    expect(
      validateRoomJoinState(waitingRoom, hostOnly, partnerUserId, spaceId)
    ).toEqual({
      ok: true,
      rejoined: false,
      assignedSlot: 2,
      assignedSymbol: 'O',
    });

    // Once 2 players are seated, a third user is rejected with ROOM_FULL
    const fullRoom = makeRoom({ player2_id: partnerUserId });
    const twoPlayers = [
      makePlayer(),
      makePlayer({
        id: 'rp-2',
        user_id: partnerUserId,
        slot_index: 2,
        player_symbol: 'O',
        is_host: false,
      }),
    ];
    expect(
      validateRoomJoinState(fullRoom, twoPlayers, outsiderUserId, spaceId)
    ).toEqual({ ok: false, code: 'ROOM_FULL' });

    // Closed rooms reject new unseated players
    expect(
      validateRoomJoinState(
        makeRoom({ status: 'completed' }),
        hostOnly,
        partnerUserId,
        spaceId
      )
    ).toEqual({ ok: false, code: 'ROOM_COMPLETED' });
  });

  it('supports idempotent reconnection for seated players and builds live presence slots', () => {
    const activeRoom = makeRoom({
      status: 'playing',
      player2_id: partnerUserId,
    });
    const players = [
      makePlayer({ is_ready: true }),
      makePlayer({
        id: 'rp-2',
        user_id: partnerUserId,
        slot_index: 2,
        player_symbol: 'O',
        is_host: false,
        is_ready: true,
      }),
    ];

    // Partner refreshing or re-entering via code reconnects to their existing seat
    expect(
      validateRoomJoinState(activeRoom, players, partnerUserId, spaceId)
    ).toEqual({
      ok: true,
      rejoined: true,
      assignedSlot: 2,
      assignedSymbol: 'O',
    });

    const onlineOnlyHost = new Set([hostUserId]);
    const [slot1, slot2] = buildLobbyPlayerSlots(
      players,
      sampleParticipants,
      onlineOnlyHost
    );

    expect(slot1.isOnline).toBe(true);
    expect(slot1.isReady).toBe(true);
    expect(slot1.name).toBe('Tasnim');
    expect(slot2.isJoined).toBe(true);
    expect(slot2.isOnline).toBe(false);
    expect(slot2.name).toBe('Alinur');
  });

  it('gates match launch until both players are ready and Tic Tac Toe is selected', () => {
    const p1 = makePlayer({ is_ready: true });
    const p2Unready = makePlayer({
      id: 'rp-2',
      user_id: partnerUserId,
      slot_index: 2,
      player_symbol: 'O',
      is_host: false,
      is_ready: false,
    });

    expect(canStartRoomMatch(makeRoom(), [p1])).toBe(false);
    expect(canStartRoomMatch(makeRoom(), [p1, p2Unready])).toBe(false);
    expect(
      canStartRoomMatch(makeRoom({ status: 'ready' }), [
        p1,
        { ...p2Unready, is_ready: true },
      ])
    ).toBe(true);
    expect(
      canStartRoomMatch(makeRoom({ game_id: 'memory-match', status: 'ready' }), [
        p1,
        { ...p2Unready, is_ready: true },
      ])
    ).toBe(false);
  });

  it('maps database security & invitation errors to clear user-friendly messages', () => {
    expect(mapGameZoneRpcError('ROOM_FULL')).toContain('2 players');
    expect(mapGameZoneRpcError('INVITATION_EXPIRED')).toContain('expired');
    expect(mapGameZoneRpcError('NOT_YOUR_TURN')).toContain('Wait for your partner');
    expect(mapGameZoneRpcError('CELL_OCCUPIED')).toContain('already claimed');
  });
});

describe('Game Zone Phase 2: Tic Tac Toe Turn, Move, Win/Draw & Recovery', () => {
  it('validates turn order, player identity, bounds, and empty cells before allowing a move', () => {
    const match = makeMatch({
      board: ['X', null, null, null, null, null, null, null, null],
      current_turn: 'O',
      move_count: 1,
    });

    // Playing out of turn fails
    expect(validateTicTacToeMove(match, hostUserId, 1)).toEqual({
      ok: false,
      code: 'NOT_YOUR_TURN',
    });

    // Outsider cannot move
    expect(validateTicTacToeMove(match, outsiderUserId, 1)).toEqual({
      ok: false,
      code: 'NOT_MATCH_PLAYER',
    });

    // Occupied square fails
    expect(validateTicTacToeMove(match, partnerUserId, 0)).toEqual({
      ok: false,
      code: 'CELL_OCCUPIED',
    });

    // Out-of-bounds cell index fails
    expect(validateTicTacToeMove(match, partnerUserId, 9)).toEqual({
      ok: false,
      code: 'INVALID_CELL',
    });

    // Valid O move succeeds and flips turn back to X
    const valid = validateTicTacToeMove(match, partnerUserId, 4);
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.symbol).toBe('O');
      expect(valid.nextTurn).toBe('X');
      expect(valid.nextBoard[4]).toBe('O');
      expect(valid.evaluation.status).toBe('playing');
    }

    // Completed matches reject further moves
    expect(
      validateTicTacToeMove(makeMatch({ status: 'completed' }), hostUserId, 2)
    ).toEqual({
      ok: false,
      code: 'MATCH_NOT_ACTIVE',
    });
  });

  it('detects row, column, diagonal wins and 9-move draws accurately', () => {
    expect(
      evaluateTicTacToeBoard(['X', 'X', 'X', 'O', 'O', null, null, null, null])
    ).toEqual({
      status: 'completed',
      result: 'x_won',
      winnerSymbol: 'X',
      winningLine: [0, 1, 2],
    });

    expect(
      evaluateTicTacToeBoard(['O', 'X', null, 'X', 'O', 'X', null, null, 'O'])
    ).toEqual({
      status: 'completed',
      result: 'o_won',
      winnerSymbol: 'O',
      winningLine: [0, 4, 8],
    });

    expect(
      evaluateTicTacToeBoard(['X', 'O', 'X', 'X', 'O', 'O', 'O', 'X', 'X'])
    ).toEqual({
      status: 'completed',
      result: 'draw',
      winnerSymbol: null,
      winningLine: null,
    });
  });

  it('recovers and merges Realtime/reconnection snapshots without regressing newer state', () => {
    const newer = makeMatch({
      move_count: 5,
      current_turn: 'O',
      board: ['X', 'O', 'X', null, 'X', 'O', null, null, null],
    });
    const stale = makeMatch({
      move_count: 3,
      current_turn: 'O',
      board: ['X', 'O', 'X', null, null, null, null, null, null],
    });

    // Stale packet does not overwrite newer state
    expect(mergeLatestMatchState(newer, stale).move_count).toBe(5);

    // Completed match cannot regress to playing
    const finished = makeMatch({
      status: 'completed',
      result: 'x_won',
      move_count: 5,
    });
    expect(mergeLatestMatchState(finished, newer).status).toBe('completed');

    // Scoreboard summarizes mixed match history
    const scoreboard = summarizeRoomScoreboard([
      makeMatch({ id: 'm1', status: 'completed', result: 'x_won' }),
      makeMatch({ id: 'm2', status: 'completed', result: 'o_won' }),
      makeMatch({ id: 'm3', status: 'completed', result: 'draw' }),
      makeMatch({ id: 'm4', status: 'playing', result: null }),
    ]);
    expect(scoreboard).toEqual({
      xWins: 1,
      oWins: 1,
      draws: 1,
      completedCount: 3,
    });
  });
});
