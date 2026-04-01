// ─── Game Types ──────────────────────────────────────────────────────────────

export type Symbol = 'X' | 'O';
export type Cell = Symbol | null;
export type Board = Cell[];
export type GameStatus = 'waiting' | 'playing' | 'finished';

export interface PlayerInfo {
  symbol: Symbol;
  nickname: string;
}

export interface GameState {
  board: Board;
  players: Record<string, PlayerInfo>; // userId → info
  currentTurn: string;                  // userId of whose turn it is
  status: GameStatus;
  turnTimer: number;
  timerEnabled: boolean;
}

export interface GameEndPayload {
  winner: string | 'draw' | null; // userId or 'draw' or null (draw)
  board: Board;
  reason: 'game_over' | 'opponent_left' | 'timeout';
  winLine: number[] | null;
  winSymbol: Symbol | null;
  winnerPoints: number;
  players: Record<string, PlayerInfo>;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  nickname: string;
  score: number;
  metadata?: { result?: string };
  stats?: PlayerStats;
}

export interface PlayerStats {
  wins: number;
  losses: number;
  draws: number;
  winStreak: number;
  bestWinStreak: number;
  gamesPlayed: number;
}

export interface RoomListing {
  matchId: string;
  size: number;
  timerEnabled: boolean;
}

// ─── App Screen States ───────────────────────────────────────────────────────
export type AppScreen = 'nickname' | 'menu' | 'rooms' | 'matchmaking' | 'playing' | 'results';

// ─── Op Codes (must match backend) ───────────────────────────────────────────
export const OP = {
  MOVE: 1,
  STATE_UPDATE: 2,
  GAME_START: 3,
  GAME_END: 4,
  TIMER_UPDATE: 5,
  ERROR: 6,
} as const;
