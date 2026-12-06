export type ThemeId =
  | 'deep-burgundy'
  | 'wine-red'
  | 'dusty-rose'
  | 'champagne'
  | 'midnight-burgundy'
  | 'french-wine-butter'
  | 'sunlit-olive-yellow'
  | 'cherry-amour-blue'
  | 'mint-aubergine'
  | 'flame-saffron'
  | 'underwater-lotus'
  | 'flamingo-lagoon'
  | 'coastal-surf-coral'
  | 'coral-reef-abyss'
  | 'ocean-blossom'
  | 'luminous-poppies'
  | 'rosy-lagoon'
  | 'tulip-creamy-sand'
  | 'santorini-aegean'
  | 'amarillo-lavanda';

export type PartnerRole = 'partner_1' | 'partner_2';

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  avatar_url: string | null;
  notification_preferences: {
    memories: boolean;
    letters: boolean;
    date_night: boolean;
    quizzes: boolean;
  };
  created_at: string;
  updated_at: string;
}

export interface CoupleSpace {
  id: string;
  name: string;
  partner1_name: string;
  partner2_name: string;
  partner1_avatar_url: string | null;
  partner2_avatar_url: string | null;
  relationship_start_date: string;
  theme: ThemeId;
  privacy_settings: {
    hide_locked_previews: boolean;
    require_pin_for_letters: boolean;
  };
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface CoupleMember {
  id: string;
  couple_space_id: string;
  user_id: string;
  role: PartnerRole;
  joined_at: string;
  created_at: string;
  updated_at: string;
}

export interface CoupleInvitation {
  id: string;
  couple_space_id: string;
  invited_by: string;
  invite_code: string;
  status: 'pending' | 'accepted' | 'revoked' | 'expired';
  expires_at: string;
  accepted_by: string | null;
  accepted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface MemoryPhoto {
  id: string;
  memory_id: string;
  couple_space_id: string;
  storage_path: string;
  signed_url?: string;
  caption: string;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface Memory {
  id: string;
  couple_space_id: string;
  created_by: string;
  title: string;
  caption: string;
  description: string;
  memory_date: string;
  location: string;
  photos?: MemoryPhoto[];
  created_at: string;
  updated_at: string;
}

export interface LetterAttachment {
  id: string;
  letter_id: string;
  couple_space_id: string;
  attachment_type: 'image' | 'audio';
  storage_path: string;
  signed_url?: string;
  duration_seconds: number | null;
  created_at: string;
  updated_at: string;
}

export interface LetterMetadata {
  id: string;
  couple_space_id: string;
  created_by: string;
  title: string;
  category: string;
  envelope_color: string;
  unlock_date: string | null;
  is_opened: boolean;
  opened_at: string | null;
  opened_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface LetterDetail extends LetterMetadata {
  content: string;
  attachments: LetterAttachment[];
}

export interface JourneyLocation {
  id: string;
  couple_space_id: string;
  created_by: string;
  title: string;
  latitude: number;
  longitude: number;
  visit_date: string;
  story: string;
  photo_paths: string[];
  signed_photos?: string[];
  created_at: string;
  updated_at: string;
}

export interface JourneyMilestone {
  id: string;
  couple_space_id: string;
  created_by: string;
  location_id: string | null;
  category:
    | 'First Meeting'
    | 'First Date'
    | 'First Trip'
    | 'Special Moments'
    | 'Anniversaries'
    | 'Custom Milestones';
  title: string;
  milestone_date: string;
  description: string;
  created_at: string;
  updated_at: string;
}

export interface TicTacToeState {
  board: Array<'X' | 'O' | null>;
  turn: 'X' | 'O';
  winner: 'X' | 'O' | 'draw' | null;
}

export interface DateRoom {
  id: string;
  couple_space_id: string;
  created_by: string;
  room_code: string;
  title: string;
  youtube_url: string;
  youtube_video_id: string;
  is_playing: boolean;
  playback_position: number;
  playback_updated_at: string;
  status: 'active' | 'ended';
  game_state: TicTacToeState;
  created_at: string;
  updated_at: string;
}

export interface DateMessage {
  id: string;
  room_id: string;
  couple_space_id: string;
  sender_id: string;
  message: string;
  created_at: string;
  updated_at: string;
}

export interface DateReaction {
  id: string;
  room_id: string;
  couple_space_id: string;
  sender_id: string;
  emoji: string;
  created_at: string;
  updated_at: string;
}

export interface DateIdea {
  id: string;
  couple_space_id: string;
  created_by: string;
  title: string;
  category: string;
  is_favorite: boolean;
  is_custom: boolean;
  created_at: string;
  updated_at: string;
}

export interface DateChecklistItem {
  id: string;
  date_plan_id: string;
  couple_space_id: string;
  label: string;
  is_completed: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface DatePlan {
  id: string;
  couple_space_id: string;
  created_by: string;
  title: string;
  description: string;
  scheduled_at: string;
  status: 'planned' | 'completed' | 'cancelled';
  checklist_items?: DateChecklistItem[];
  created_at: string;
  updated_at: string;
}

export type QuizCategory =
  | 'How Well Do You Know Me?'
  | 'Who Is More Likely To?'
  | 'This or That'
  | 'Our Favorite Things'
  | 'Custom Couple Quiz';

export interface QuizOption {
  id: string;
  question_id: string;
  couple_space_id: string;
  option_text: string;
  is_correct: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface QuizQuestion {
  id: string;
  quiz_id: string;
  couple_space_id: string;
  question_text: string;
  sort_order: number;
  options?: QuizOption[];
  created_at: string;
  updated_at: string;
}

export interface Quiz {
  id: string;
  couple_space_id: string;
  created_by: string;
  title: string;
  category: QuizCategory;
  description: string;
  is_default: boolean;
  questions?: QuizQuestion[];
  created_at: string;
  updated_at: string;
}

export interface QuizSession {
  id: string;
  quiz_id: string;
  couple_space_id: string;
  started_by: string;
  status: 'in_progress' | 'completed';
  partner1_score: number;
  partner2_score: number;
  matching_answers: number;
  total_questions: number;
  compatibility_percentage: number;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface QuizAnswer {
  id: string;
  session_id: string;
  question_id: string;
  couple_space_id: string;
  user_id: string;
  selected_option_id: string;
  is_correct: boolean;
  created_at: string;
  updated_at: string;
}

export interface UserNotification {
  id: string;
  user_id: string;
  couple_space_id: string | null;
  type: string;
  title: string;
  body: string;
  link: string;
  is_read: boolean;
  created_at: string;
  updated_at: string;
}

export type GameZoneGameId =
  | 'tic-tac-toe'
  | 'memory-match'
  | 'connect-four'
  | 'couple-quiz'
  | 'this-or-that'
  | 'draw-and-guess';

export type GameRoomStatus = 'waiting' | 'ready' | 'playing' | 'completed';

export type GameInvitationStatus =
  | 'pending'
  | 'accepted'
  | 'declined'
  | 'expired'
  | 'cancelled';

export type GameMatchResult = 'x_won' | 'o_won' | 'draw';

export interface GameRoom {
  id: string;
  couple_space_id: string;
  game_id: GameZoneGameId;
  room_code: string;
  status: GameRoomStatus;
  created_by: string;
  player1_id: string;
  player2_id: string | null;
  current_match_id: string | null;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface GameRoomPlayer {
  id: string;
  room_id: string;
  couple_space_id: string;
  user_id: string;
  slot_index: 1 | 2;
  player_symbol: 'X' | 'O';
  is_host: boolean;
  is_ready: boolean;
  joined_at: string;
  updated_at: string;
}

export interface GameInvitation {
  id: string;
  room_id: string;
  couple_space_id: string;
  sender_id: string;
  recipient_id: string | null;
  game_id: GameZoneGameId;
  room_code: string;
  message: string;
  status: GameInvitationStatus;
  expires_at: string;
  responded_by: string | null;
  responded_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface GameMatch {
  id: string;
  room_id: string;
  couple_space_id: string;
  game_id: GameZoneGameId;
  round_number: number;
  player_x_id: string;
  player_o_id: string;
  starting_symbol: 'X' | 'O';
  current_turn: 'X' | 'O' | null;
  board: Array<'X' | 'O' | null>;
  winning_line: number[] | null;
  status: 'playing' | 'completed';
  result: GameMatchResult | null;
  winner_id: string | null;
  move_count: number;
  started_at: string;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface GameMove {
  id: string;
  match_id: string;
  room_id: string;
  couple_space_id: string;
  player_id: string;
  player_symbol: 'X' | 'O';
  cell_index: number;
  move_number: number;
  created_at: string;
}

export interface VoiceRecording {
  id: string;
  couple_space_id: string;
  uploaded_by: string;
  title: string;
  message: string;
  storage_path: string;
  mime_type: string;
  file_size_bytes: number;
  duration_seconds: number;
  waveform_peaks: number[];
  client_upload_id: string | null;
  created_at: string;
  updated_at: string;
  signed_url?: string | null;
}

export interface DreamDestination {
  id: string;
  couple_space_id: string;
  created_by: string;
  place_name: string;
  country: string;
  latitude: number;
  longitude: number;
  target_date: string | null;
  is_visited: boolean;
  visited_at: string | null;
  note: string;
  image_path: string | null;
  signed_image_url?: string | null;
  created_at: string;
  updated_at: string;
}

export interface LiveMomentPreference {
  user_id: string;
  couple_space_id: string;
  is_enabled: boolean;
  is_paused: boolean;
  timezone: string;
  quiet_start_hour: number;
  quiet_end_hour: number;
  push_enabled: boolean;
  created_at: string;
  updated_at: string;
}

export interface LiveMoment {
  id: string;
  couple_space_id: string;
  uploaded_by: string;
  hour_slot: string;
  uploader_timezone: string;
  local_time_label: string;
  caption: string;
  storage_path: string;
  mime_type: string;
  client_upload_id: string | null;
  signed_url?: string | null;
  created_at: string;
  updated_at: string;
}

export interface LiveMomentPrompt {
  id: string;
  couple_space_id: string;
  user_id: string;
  hour_slot: string;
  partner_timezone: string;
  partner_local_hour: number;
  status: 'pending' | 'completed' | 'missed';
  completed_moment_id: string | null;
  notification_sent_at: string;
  in_app_notified_at?: string | null;
  push_claimed_at?: string | null;
  push_sent_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface SharedSong {
  id: string;
  couple_space_id: string;
  added_by: string;
  youtube_url: string;
  youtube_video_id: string;
  title: string;
  channel_title: string;
  thumbnail_url: string;
  message: string;
  favorited_by_partner1: boolean;
  favorited_by_partner2: boolean;
  created_at: string;
  updated_at: string;
}

export interface VirtualTouch {
  id: string;
  couple_space_id: string;
  sender_id: string;
  touch_type: 'heartbeat' | 'pulse';
  duration_ms: number;
  message: string;
  created_at: string;
}

export interface DailyLifeEntry {
  id: string;
  couple_space_id: string;
  user_id: string;
  entry_date: string;
  author_timezone: string;
  best_thing: string;
  worst_thing: string;
  wanted_to_tell: string;
  created_at: string;
  updated_at: string;
}

export type SharedCalendarCategory =
  | 'Video Call'
  | 'Special Day'
  | 'Birthday'
  | 'Date Night'
  | 'Travel'
  | 'Personal Reminder';

export interface SharedCalendarEvent {
  id: string;
  couple_space_id: string;
  created_by: string;
  title: string;
  category: SharedCalendarCategory;
  starts_at: string;
  ends_at: string;
  creator_timezone: string;
  description: string;
  location: string;
  approaching_notified_at: string | null;
  created_at: string;
  updated_at: string;
}

export type FutureHomeSection =
  | 'Dream House Exterior'
  | 'Living Room'
  | 'Bedroom'
  | 'Kitchen'
  | 'Bathroom'
  | 'Garden & Balcony'
  | 'Dream Location'
  | 'Special Features';

export type FutureHomeReactionEmoji = '❤️' | '🏡' | '✨' | '🔥' | '🥰' | '💭';

export interface FutureHomeIdeaComment {
  id: string;
  idea_id: string;
  couple_space_id: string;
  user_id: string;
  body: string;
  created_at: string;
  updated_at: string;
}

export interface FutureHomeIdeaReaction {
  id: string;
  idea_id: string;
  couple_space_id: string;
  user_id: string;
  emoji: FutureHomeReactionEmoji;
  created_at: string;
}

export interface FutureHomeFavorite {
  id: string;
  idea_id: string;
  couple_space_id: string;
  user_id: string;
  created_at: string;
}

export interface FutureHomeIdea {
  id: string;
  couple_space_id: string;
  created_by: string;
  section: FutureHomeSection;
  title: string;
  description: string;
  personal_notes: string;
  image_path: string | null;
  signed_image_url?: string | null;
  created_at: string;
  updated_at: string;
  comments?: FutureHomeIdeaComment[];
  reactions?: FutureHomeIdeaReaction[];
  favorites?: FutureHomeFavorite[];
}

export type FutureHomeWishlistStatus = 'dreaming' | 'planned' | 'completed';

export interface FutureHomeWishlistItem {
  id: string;
  couple_space_id: string;
  created_by: string;
  title: string;
  section: FutureHomeSection;
  notes: string;
  status: FutureHomeWishlistStatus;
  created_at: string;
  updated_at: string;
}

export type DreamHomeRoomType =
  | 'Living Room'
  | 'Bedroom'
  | 'Kitchen'
  | 'Bathroom'
  | 'Dining Room'
  | 'Garden';

export type DreamHomeStyleId =
  | 'Modern Minimalist'
  | 'Scandinavian'
  | 'Luxury Contemporary'
  | 'Cozy Cottage'
  | 'Japandi'
  | 'Classic European';

export type DreamHomeWallpaper =
  | 'smooth'
  | 'linen'
  | 'wainscoting'
  | 'botanical'
  | 'fluted-wood'
  | 'herringbone';

export type DreamHomeFloorMaterial =
  | 'warm-oak'
  | 'walnut-parquet'
  | 'travertine-stone'
  | 'terracotta-tile'
  | 'charcoal-slate'
  | 'garden-lawn'
  | 'boucle-carpet';

export interface DreamHomePlacedItem {
  id: string;
  catalogId: string;
  label: string;
  category: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  color: string;
  zIndex?: number;
}

export interface DreamHomeRoom {
  id: string;
  name: string;
  type: DreamHomeRoomType;
  width: number;
  height: number;
  wallColor: string;
  wallpaper: DreamHomeWallpaper;
  floorMaterial: DreamHomeFloorMaterial;
  floorColor: string;
  lightingMood: 'daylight' | 'golden-hour' | 'candlelit';
  floorX: number;
  floorY: number;
  items: DreamHomePlacedItem[];
}

export interface FutureHomeDesignProject {
  id: string;
  couple_space_id: string;
  created_by: string;
  title: string;
  template_key: string;
  style_key: DreamHomeStyleId;
  is_active: boolean;
  is_favorite: boolean;
  rooms: DreamHomeRoom[];
  created_at: string;
  updated_at: string;
}

export interface FutureHomeDesignComment {
  id: string;
  project_id: string;
  couple_space_id: string;
  room_id: string | null;
  user_id: string;
  body: string;
  created_at: string;
  updated_at: string;
}

export type DreamHomeVoteTargetType = 'style' | 'room' | 'item' | 'material';

export interface FutureHomeDesignVote {
  id: string;
  project_id: string;
  couple_space_id: string;
  target_type: DreamHomeVoteTargetType;
  target_id: string;
  user_id: string;
  vote: 1 | -1;
  created_at: string;
  updated_at: string;
}

export interface TimeCapsuleMetadata {
  id: string;
  couple_space_id: string;
  created_by: string;
  title: string;
  occasion: string;
  envelope_theme: string;
  unlock_at: string;
  author_timezone: string;
  unlock_notified_at: string | null;
  opened_by_partner1_at: string | null;
  opened_by_partner2_at: string | null;
  partner1_reflection: string;
  partner2_reflection: string;
  created_at: string;
  updated_at: string;
}

export interface TimeCapsuleDetail extends TimeCapsuleMetadata {
  message: string;
}
