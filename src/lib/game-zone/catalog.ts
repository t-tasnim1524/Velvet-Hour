import type {
  GameRoom,
  GameRoomPlayer,
  GameZoneGameId,
  PartnerRole,
} from '@/types/database';

export type GameId = GameZoneGameId;

export type GameAvailability = 'Live Multiplayer' | 'Coming Soon';

export interface GameCatalogItem {
  id: GameId;
  title: string;
  tagline: string;
  description: string;
  playerCountLabel: string;
  estimatedMinutes: string;
  availability: GameAvailability;
  isPlayableInPhase2: boolean;
  accentHex: string;
}

export interface CoupleParticipantContext {
  coupleSpaceId: string;
  selfUserId: string;
  selfName: string;
  selfAvatarUrl: string | null;
  selfRole: PartnerRole;
  partnerUserId: string | null;
  partnerName: string;
  partnerAvatarUrl: string | null;
}

export interface RoomLobbySlot {
  slotIndex: 1 | 2;
  playerSymbol: 'X' | 'O';
  userId: string | null;
  name: string;
  avatarUrl: string | null;
  isSelf: boolean;
  isHost: boolean;
  isJoined: boolean;
  isOnline: boolean;
  isReady: boolean;
}

export const GAME_COLLECTION: GameCatalogItem[] = [
  {
    id: 'tic-tac-toe',
    title: 'Tic Tac Toe',
    tagline: 'Candlelight Strategy',
    description:
      'A real-time 3×3 duel styled with deep burgundy hearts and champagne gold rings for quick cozy rounds.',
    playerCountLabel: '2 Players',
    estimatedMinutes: '2–4 min',
    availability: 'Live Multiplayer',
    isPlayableInPhase2: true,
    accentHex: '#4A080C',
  },
  {
    id: 'memory-match',
    title: 'Memory Match',
    tagline: 'Keepsake Pairs',
    description:
      'Take turns flipping velvet-backed keepsake cards to uncover matching romantic symbols first.',
    playerCountLabel: '2 Players',
    estimatedMinutes: '5–8 min',
    availability: 'Coming Soon',
    isPlayableInPhase2: false,
    accentHex: '#380508',
  },
  {
    id: 'connect-four',
    title: 'Connect Four',
    tagline: 'Four in a Row',
    description:
      'Drop dusty-rose and champagne tokens into a midnight board—align four before your partner blocks you.',
    playerCountLabel: '2 Players',
    estimatedMinutes: '5–10 min',
    availability: 'Coming Soon',
    isPlayableInPhase2: false,
    accentHex: '#D8B98B',
  },
  {
    id: 'couple-quiz',
    title: 'Couple Quiz',
    tagline: 'Hearts & Quirks',
    description:
      'Answer playful prompts about your favorite memories, habits, and secret wishes to compare compatibility.',
    playerCountLabel: '2 Players',
    estimatedMinutes: '8–12 min',
    availability: 'Coming Soon',
    isPlayableInPhase2: false,
    accentHex: '#D9C5BE',
  },
  {
    id: 'this-or-that',
    title: 'This or That',
    tagline: 'Instant Instincts',
    description:
      'Pick between two cozy scenarios at the same time and see how often your midnight instincts align.',
    playerCountLabel: '2 Players',
    estimatedMinutes: '4–6 min',
    availability: 'Coming Soon',
    isPlayableInPhase2: false,
    accentHex: '#7A161D',
  },
  {
    id: 'draw-and-guess',
    title: 'Draw & Guess',
    tagline: 'Ivory Sketchbook',
    description:
      'Sketch secret clues on warm parchment while your partner guesses the phrase before the hourglass runs out.',
    playerCountLabel: '2 Players',
    estimatedMinutes: '8–15 min',
    availability: 'Coming Soon',
    isPlayableInPhase2: false,
    accentHex: '#5D0E12',
  },
];

export function getGameById(gameId: string): GameCatalogItem {
  return (
    GAME_COLLECTION.find((game) => game.id === gameId) ?? GAME_COLLECTION[0]
  );
}

export function normalizeRoomCode(raw: string): string {
  return raw.trim().toUpperCase();
}

export function isValidRoomCodeFormat(code: string): boolean {
  return /^VH-[A-Z0-9]{4,8}$/.test(normalizeRoomCode(code));
}

export function resolveParticipantIdentity(
  userId: string | null,
  ctx: CoupleParticipantContext
): { name: string; avatarUrl: string | null; isSelf: boolean } {
  if (userId && userId === ctx.selfUserId) {
    return {
      name: ctx.selfName || 'You',
      avatarUrl: ctx.selfAvatarUrl,
      isSelf: true,
    };
  }
  if (userId && ctx.partnerUserId && userId === ctx.partnerUserId) {
    return {
      name: ctx.partnerName || 'Partner',
      avatarUrl: ctx.partnerAvatarUrl,
      isSelf: false,
    };
  }
  return {
    name: ctx.partnerName || 'Partner',
    avatarUrl: ctx.partnerAvatarUrl,
    isSelf: false,
  };
}

export function buildLobbyPlayerSlots(
  players: GameRoomPlayer[],
  ctx: CoupleParticipantContext,
  onlineUserIds: ReadonlySet<string>
): [RoomLobbySlot, RoomLobbySlot] {
  const p1 = players.find((p) => p.slot_index === 1) ?? null;
  const p2 = players.find((p) => p.slot_index === 2) ?? null;

  const p1Identity = resolveParticipantIdentity(p1?.user_id ?? null, ctx);
  const p2Identity = resolveParticipantIdentity(p2?.user_id ?? null, ctx);

  const slot1: RoomLobbySlot = {
    slotIndex: 1,
    playerSymbol: p1?.player_symbol ?? 'X',
    userId: p1?.user_id ?? null,
    name: p1 ? p1Identity.name : 'Host',
    avatarUrl: p1 ? p1Identity.avatarUrl : null,
    isSelf: Boolean(p1 && p1Identity.isSelf),
    isHost: p1?.is_host ?? true,
    isJoined: Boolean(p1),
    isOnline: Boolean(p1 && onlineUserIds.has(p1.user_id)),
    isReady: Boolean(p1?.is_ready),
  };

  const slot2: RoomLobbySlot = {
    slotIndex: 2,
    playerSymbol: p2?.player_symbol ?? 'O',
    userId: p2?.user_id ?? null,
    name: p2 ? p2Identity.name : ctx.partnerName || 'Partner',
    avatarUrl: p2 ? p2Identity.avatarUrl : ctx.partnerAvatarUrl,
    isSelf: Boolean(p2 && p2Identity.isSelf),
    isHost: p2?.is_host ?? false,
    isJoined: Boolean(p2),
    isOnline: Boolean(p2 && onlineUserIds.has(p2.user_id)),
    isReady: Boolean(p2?.is_ready),
  };

  return [slot1, slot2];
}

export function canStartRoomMatch(
  room: Pick<GameRoom, 'game_id' | 'status'>,
  players: ReadonlyArray<Pick<GameRoomPlayer, 'slot_index' | 'is_ready'>>
): boolean {
  if (room.game_id !== 'tic-tac-toe') return false;
  if (room.status !== 'ready' && room.status !== 'waiting') return false;
  const slot1 = players.find((p) => p.slot_index === 1);
  const slot2 = players.find((p) => p.slot_index === 2);
  return Boolean(slot1?.is_ready && slot2?.is_ready);
}

export function mapGameZoneRpcError(rawMessage: string): string {
  const msg = rawMessage.toUpperCase();
  if (msg.includes('UNAUTHORIZED')) {
    return 'Please sign in again to access the Game Zone.';
  }
  if (msg.includes('NOT_IN_COUPLE_SPACE')) {
    return 'Join or create a Couple Space before opening a Game Zone room.';
  }
  if (msg.includes('PARTNER_NOT_CONNECTED')) {
    return 'Your partner needs to join your Couple Space before receiving direct room invites.';
  }
  if (msg.includes('INVALID_ROOM_CODE')) {
    return 'Please enter a valid room code (for example: VH-7K9M2P).';
  }
  if (msg.includes('ROOM_NOT_FOUND')) {
    return 'No active room with that code was found in your Couple Space.';
  }
  if (msg.includes('ROOM_FULL')) {
    return 'This private room already has 2 players seated.';
  }
  if (msg.includes('ROOM_COMPLETED')) {
    return 'This game room has already ended. Open a new room to play again.';
  }
  if (msg.includes('ROOM_ALREADY_STARTED')) {
    return 'This match is already underway and cannot accept new seats.';
  }
  if (msg.includes('INVITATION_NOT_FOUND')) {
    return 'That invitation could not be found in your Couple Space.';
  }
  if (msg.includes('CANNOT_RESPOND_OWN_INVITATION')) {
    return 'Only the invited partner can accept or decline this invitation.';
  }
  if (msg.includes('INVITATION_NOT_PENDING')) {
    return 'This invitation has already been responded to or cancelled.';
  }
  if (msg.includes('INVITATION_EXPIRED')) {
    return 'This room invitation has expired.';
  }
  if (msg.includes('WAITING_FOR_PARTNER')) {
    return 'Both partners must join the room before starting a match.';
  }
  if (msg.includes('PLAYERS_NOT_READY')) {
    return 'Both players must mark Ready before launching the match.';
  }
  if (msg.includes('GAME_NOT_IMPLEMENTED_YET')) {
    return 'Only Tic Tac Toe has a live multiplayer board right now. Switch the room game to Tic Tac Toe to play!';
  }
  if (msg.includes('NOT_YOUR_TURN')) {
    return 'Wait for your partner to complete their turn.';
  }
  if (msg.includes('CELL_OCCUPIED')) {
    return 'That square is already claimed. Choose an empty cell.';
  }
  if (msg.includes('MATCH_NOT_ACTIVE')) {
    return 'This round has already finished. Click Play Again for a fresh round.';
  }
  if (msg.includes('HOST_ONLY')) {
    return 'Only the room host can perform that action.';
  }
  return rawMessage || 'Something went wrong with the Game Zone request.';
}
