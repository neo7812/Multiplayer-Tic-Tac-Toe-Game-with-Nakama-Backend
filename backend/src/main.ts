// =============================================================================
// TicTacToe — Nakama Server-Authoritative Runtime
// =============================================================================

// --- Op Codes (client <-> server protocol) -----------------------------------
const OpCode = {
  MOVE: 1,          // client → server: player makes a move
  STATE_UPDATE: 2,  // server → clients: board state changed
  GAME_START: 3,    // server → clients: both players joined, game begins
  GAME_END: 4,      // server → clients: game finished
  TIMER_UPDATE: 5,  // server → clients: countdown tick
  ERROR: 6,         // server → client: invalid action
} as const;

// --- Types -------------------------------------------------------------------
interface PlayerInfo {
  symbol: 'X' | 'O';
  nickname: string;
  presence: nkruntime.Presence;
}

interface MatchState {
  board: (string | null)[];
  players: Record<string, PlayerInfo>;
  currentTurn: string | null;
  status: 'waiting' | 'playing' | 'finished';
  winner: string | 'draw' | null;
  winReason: 'game_over' | 'opponent_left' | 'timeout' | null;
  winLine: number[] | null;
  turnTimer: number;
  timerEnabled: boolean;
  emptyTicks: number;
}

interface PlayerStats {
  wins: number;
  losses: number;
  draws: number;
  winStreak: number;
  bestWinStreak: number;
  gamesPlayed: number;
}

// --- Constants ---------------------------------------------------------------
const TURN_TIME_LIMIT = 30; // seconds per turn (timer mode)
const TICK_RATE = 1;         // 1 tick per second
const LEADERBOARD_ID = 'tictactoe_global';
const WIN_POINTS = 200;
const DRAW_POINTS = 50;
const MAX_EMPTY_TICKS = 120; // auto-close empty match after 2 minutes
const STATS_COLLECTION = 'ttt_stats';
const STATS_KEY = 'summary';

// Win condition lines
const WIN_LINES: [number, number, number][] = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8], // rows
  [0, 3, 6], [1, 4, 7], [2, 5, 8], // columns
  [0, 4, 8], [2, 4, 6],             // diagonals
];

// --- Helpers -----------------------------------------------------------------
function checkWinner(board: (string | null)[]): { symbol: 'X' | 'O' | 'draw'; line: number[] | null } | null {
  for (const line of WIN_LINES) {
    const [a, b, c] = line;
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return { symbol: board[a] as 'X' | 'O', line };
    }
  }
  if (board.every(cell => cell !== null)) {
    return { symbol: 'draw', line: null };
  }
  return null;
}

function publicPlayers(players: Record<string, PlayerInfo>): Record<string, { symbol: string; nickname: string }> {
  const result: Record<string, { symbol: string; nickname: string }> = {};
  for (const [id, p] of Object.entries(players)) {
    result[id] = { symbol: p.symbol, nickname: p.nickname };
  }
  return result;
}

function emptyStats(): PlayerStats {
  return {
    wins: 0,
    losses: 0,
    draws: 0,
    winStreak: 0,
    bestWinStreak: 0,
    gamesPlayed: 0,
  };
}

function readStats(nk: nkruntime.Nakama, userId: string): PlayerStats {
  try {
    const objects = nk.storageRead([{ collection: STATS_COLLECTION, key: STATS_KEY, userId }]);
    const raw = objects?.[0]?.value ?? {};
    return {
      wins: Number(raw.wins ?? 0),
      losses: Number(raw.losses ?? 0),
      draws: Number(raw.draws ?? 0),
      winStreak: Number(raw.winStreak ?? 0),
      bestWinStreak: Number(raw.bestWinStreak ?? 0),
      gamesPlayed: Number(raw.gamesPlayed ?? 0),
    };
  } catch {
    return emptyStats();
  }
}

function writeStats(nk: nkruntime.Nakama, userId: string, stats: PlayerStats): void {
  nk.storageWrite([{
    collection: STATS_COLLECTION,
    key: STATS_KEY,
    userId,
    value: stats,
    permissionRead: 2, // public read
    permissionWrite: 0, // no client writes
  }]);
}

function updateStatsForGame(
  nk: nkruntime.Nakama,
  players: Record<string, PlayerInfo>,
  winnerId: string | null,
  loserId: string | null,
  isDraw: boolean
): void {
  try {
    if (isDraw) {
      for (const userId of Object.keys(players)) {
        const stats = readStats(nk, userId);
        stats.draws += 1;
        stats.gamesPlayed += 1;
        stats.winStreak = 0;
        writeStats(nk, userId, stats);
      }
      return;
    }

    if (winnerId) {
      const winnerStats = readStats(nk, winnerId);
      winnerStats.wins += 1;
      winnerStats.gamesPlayed += 1;
      winnerStats.winStreak += 1;
      winnerStats.bestWinStreak = Math.max(winnerStats.bestWinStreak, winnerStats.winStreak);
      writeStats(nk, winnerId, winnerStats);
    }

    if (loserId) {
      const loserStats = readStats(nk, loserId);
      loserStats.losses += 1;
      loserStats.gamesPlayed += 1;
      loserStats.winStreak = 0;
      writeStats(nk, loserId, loserStats);
    }
  } catch {
    // Stats should not block gameplay if storage is unavailable.
  }
}

function writeScore(
  nk: nkruntime.Nakama,
  players: Record<string, PlayerInfo>,
  winnerId: string | null,
  loserId: string | null,
  isDraw: boolean
): void {
  updateStatsForGame(nk, players, winnerId, loserId, isDraw);

  try {
    if (isDraw) {
      for (const [id, p] of Object.entries(players)) {
        nk.leaderboardRecordWrite(LEADERBOARD_ID, id, p.nickname, DRAW_POINTS, 0, { result: 'draw' });
      }
    } else if (winnerId && loserId) {
      const winner = players[winnerId];
      const loser = players[loserId];
      if (winner) nk.leaderboardRecordWrite(LEADERBOARD_ID, winnerId, winner.nickname, WIN_POINTS, 0, { result: 'win' });
      if (loser) nk.leaderboardRecordWrite(LEADERBOARD_ID, loserId, loser.nickname, 0, 0, { result: 'loss' });
    }
  } catch (e) {
    // Leaderboard may not be ready yet, fail silently
  }
}

function parseTimerFlag(value: unknown): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value === 1;
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    return normalized === '1' || normalized === 'true';
  }
  return false;
}

// --- Match Handlers ----------------------------------------------------------

const matchInit: nkruntime.MatchInitFunction<MatchState> = function (
  _ctx, _logger, _nk, params
) {
  const timerEnabled = params['timer'] === 'true';
  const state: MatchState = {
    board: Array(9).fill(null),
    players: {},
    currentTurn: null,
    status: 'waiting',
    winner: null,
    winReason: null,
    winLine: null,
    turnTimer: TURN_TIME_LIMIT,
    timerEnabled,
    emptyTicks: 0,
  };
  return {
    state,
    tickRate: TICK_RATE,
    label: JSON.stringify({ open: true, timerEnabled }),
  };
};

const matchJoinAttempt: nkruntime.MatchJoinAttemptFunction<MatchState> = function (
  _ctx, _logger, _nk, _dispatcher, _tick, state, _presence, _metadata
) {
  if (state.status !== 'waiting') {
    return { state, accept: false, rejectMessage: 'Game already started' };
  }
  if (Object.keys(state.players).length >= 2) {
    return { state, accept: false, rejectMessage: 'Match is full' };
  }
  return { state, accept: true };
};

const matchJoin: nkruntime.MatchJoinFunction<MatchState> = function (
  _ctx, _logger, _nk, dispatcher, _tick, state, presences
) {
  state.emptyTicks = 0;

  for (const presence of presences) {
    const playerCount = Object.keys(state.players).length;
    // First joiner gets O, second gets X (O goes first per convention)
    state.players[presence.userId] = {
      symbol: playerCount === 0 ? 'O' : 'X',
      nickname: presence.username,
      presence,
    };
  }

  if (Object.keys(state.players).length === 2) {
    state.status = 'playing';

    // O player goes first
    const oEntry = Object.entries(state.players).find(([, p]) => p.symbol === 'O');
    state.currentTurn = oEntry ? oEntry[0] : Object.keys(state.players)[0];
    state.turnTimer = TURN_TIME_LIMIT;

    dispatcher.broadcastMessage(
      OpCode.GAME_START,
      JSON.stringify({
        board: state.board,
        players: publicPlayers(state.players),
        currentTurn: state.currentTurn,
        turnTimer: state.turnTimer,
        timerEnabled: state.timerEnabled,
      }),
      null, null, true
    );

    // Mark match as no longer open for matchmaking
    dispatcher.matchLabelUpdate(JSON.stringify({ open: false, timerEnabled: state.timerEnabled }));
  }

  return { state };
};

const matchLeave: nkruntime.MatchLeaveFunction<MatchState> = function (
  _ctx, _logger, nk, dispatcher, _tick, state, presences
) {
  for (const presence of presences) {
    if (state.status === 'playing' && state.players[presence.userId]) {
      // Remaining player wins by forfeit
      const winnerId = Object.keys(state.players).find(id => id !== presence.userId) ?? null;
      const loserId = presence.userId;

      state.status = 'finished';
      state.winner = winnerId;
      state.winReason = 'opponent_left';

      writeScore(nk, state.players, winnerId, loserId, false);

      dispatcher.broadcastMessage(
        OpCode.GAME_END,
        JSON.stringify({
          winner: state.winner,
          board: state.board,
          reason: 'opponent_left',
          winLine: null,
          winnerPoints: WIN_POINTS,
          players: publicPlayers(state.players),
        }),
        null, null, true
      );
    }
    delete state.players[presence.userId];
  }

  // End match if no players remain
  if (Object.keys(state.players).length === 0) {
    return null;
  }
  return { state };
};

const matchLoop: nkruntime.MatchLoopFunction<MatchState> = function (
  _ctx, _logger, nk, dispatcher, _tick, state, messages
) {
  if (state.status === 'finished') return null;

  // Track empty match for cleanup
  if (Object.keys(state.players).length === 0) {
    state.emptyTicks++;
    if (state.emptyTicks >= MAX_EMPTY_TICKS) return null;
    return { state };
  }
  state.emptyTicks = 0;

  // --- Process incoming move messages ---
  for (const msg of messages) {
    if (state.status !== 'playing') continue;
    if (msg.opCode !== OpCode.MOVE) continue;

    // Server-authoritative: reject moves from non-current player
    if (msg.sender.userId !== state.currentTurn) {
      dispatcher.broadcastMessage(
        OpCode.ERROR,
        JSON.stringify({ code: 'NOT_YOUR_TURN' }),
        [msg.sender], null, true
      );
      continue;
    }

    // Parse move payload
    let data: { position: number };
    try {
      data = JSON.parse(nk.binaryToString(msg.data));
    } catch {
      continue;
    }

    const pos = data.position;

    // Validate move
    if (typeof pos !== 'number' || pos < 0 || pos > 8 || state.board[pos] !== null) {
      dispatcher.broadcastMessage(
        OpCode.ERROR,
        JSON.stringify({ code: 'INVALID_MOVE', position: pos }),
        [msg.sender], null, true
      );
      continue;
    }

    // Apply move
    const player = state.players[msg.sender.userId];
    state.board[pos] = player.symbol;
    state.turnTimer = TURN_TIME_LIMIT; // reset timer on valid move

    // Check for win/draw
    const result = checkWinner(state.board);
    if (result) {
      state.status = 'finished';
      state.winReason = 'game_over';
      state.winLine = result.line;

      const isDraw = result.symbol === 'draw';
      const winnerId = isDraw ? null : msg.sender.userId;
      const loserId = isDraw ? null : Object.keys(state.players).find(id => id !== msg.sender.userId) ?? null;

      state.winner = isDraw ? 'draw' : winnerId;
      writeScore(nk, state.players, winnerId, loserId, isDraw);

      dispatcher.broadcastMessage(
        OpCode.GAME_END,
        JSON.stringify({
          winner: state.winner,
          board: state.board,
          reason: 'game_over',
          winLine: state.winLine,
          winSymbol: isDraw ? null : player.symbol,
          winnerPoints: isDraw ? DRAW_POINTS : WIN_POINTS,
          players: publicPlayers(state.players),
        }),
        null, null, true
      );
    } else {
      // Switch turns
      const nextId = Object.keys(state.players).find(id => id !== msg.sender.userId)!;
      state.currentTurn = nextId;

      dispatcher.broadcastMessage(
        OpCode.STATE_UPDATE,
        JSON.stringify({
          board: state.board,
          currentTurn: state.currentTurn,
          turnTimer: state.turnTimer,
          lastMove: { position: pos, symbol: player.symbol, userId: msg.sender.userId },
        }),
        null, null, true
      );
    }
  }

  // --- Timer countdown (only in timer mode) ---
  if (state.status === 'playing' && state.timerEnabled && state.currentTurn) {
    state.turnTimer = Math.max(0, state.turnTimer - 1);

    // Broadcast timer every second
    dispatcher.broadcastMessage(
      OpCode.TIMER_UPDATE,
      JSON.stringify({ turnTimer: state.turnTimer, currentTurn: state.currentTurn }),
      null, null, true
    );

    if (state.turnTimer <= 0) {
      // Current player forfeits by timeout
      const forfeitId = state.currentTurn;
      const winnerId = Object.keys(state.players).find(id => id !== forfeitId) ?? null;

      state.status = 'finished';
      state.winner = winnerId;
      state.winReason = 'timeout';

      writeScore(nk, state.players, winnerId, forfeitId, false);

      dispatcher.broadcastMessage(
        OpCode.GAME_END,
        JSON.stringify({
          winner: state.winner,
          board: state.board,
          reason: 'timeout',
          winLine: null,
          winnerPoints: WIN_POINTS,
          players: publicPlayers(state.players),
        }),
        null, null, true
      );
    }
  }

  return { state };
};

const matchSignal: nkruntime.MatchSignalFunction<MatchState> = function (
  _ctx, _logger, _nk, _dispatcher, _tick, state, data
) {
  return { state, data: '' };
};

const matchTerminate: nkruntime.MatchTerminateFunction<MatchState> = function (
  _ctx, _logger, _nk, _dispatcher, _tick, state, _graceSeconds
) {
  return { state };
};

// --- RPC Handlers ------------------------------------------------------------

const rpcGetLeaderboard: nkruntime.RpcFunction = function (
  _ctx, _logger, nk, _payload
): string {
  try {
    const result = nk.leaderboardRecordsList(LEADERBOARD_ID, [], 20, '', 0);
    const owners = (result.records ?? []).map(r => r.ownerId);
    const statsObjects = nk.storageRead(
      owners.map(userId => ({ collection: STATS_COLLECTION, key: STATS_KEY, userId }))
    );
    const statsByUser: Record<string, PlayerStats> = {};
    for (const obj of statsObjects) {
      statsByUser[obj.userId] = {
        wins: Number(obj.value?.wins ?? 0),
        losses: Number(obj.value?.losses ?? 0),
        draws: Number(obj.value?.draws ?? 0),
        winStreak: Number(obj.value?.winStreak ?? 0),
        bestWinStreak: Number(obj.value?.bestWinStreak ?? 0),
        gamesPlayed: Number(obj.value?.gamesPlayed ?? 0),
      };
    }

    const records = (result.records ?? []).map((r, i) => ({
      rank: i + 1,
      userId: r.ownerId,
      nickname: r.username,
      score: r.score,
      metadata: r.metadata,
      stats: statsByUser[r.ownerId] ?? emptyStats(),
    }));
    return JSON.stringify({ records });
  } catch (e) {
    return JSON.stringify({ records: [] });
  }
};

const rpcGetMyStats: nkruntime.RpcFunction = function (
  ctx, _logger, nk, _payload
): string {
  const userId = ctx.userId;
  if (!userId) return JSON.stringify({ stats: emptyStats() });
  return JSON.stringify({ stats: readStats(nk, userId) });
};

const rpcListOpenMatches: nkruntime.RpcFunction = function (
  _ctx, _logger, nk, payload
): string {
  const params = payload ? JSON.parse(payload) : {};
  const timer = params?.timer === true;
  const limit = typeof params?.limit === 'number' ? Math.max(1, Math.min(100, params.limit)) : 50;
  const matches = nk.matchList(limit, true, null, 1, 1, null);

  const rooms = matches
    .map(m => {
      let timerEnabled = false;
      try {
        const label = m.label ? JSON.parse(m.label) : {};
        timerEnabled = Boolean(label.timerEnabled);
      } catch {
        timerEnabled = false;
      }
      return {
        matchId: m.matchId,
        size: m.size,
        timerEnabled,
      };
    })
    .filter(room => room.timerEnabled === timer);

  return JSON.stringify({ rooms });
};

const rpcCreateMatch: nkruntime.RpcFunction = function (
  _ctx, _logger, nk, payload
): string {
  const params = payload ? JSON.parse(payload) : {};
  const matchParams: Record<string, string> = {
    timer: params.timer ? 'true' : 'false',
  };
  const matchId = nk.matchCreate('tictactoe', matchParams);
  return JSON.stringify({ matchId });
};

function onMatchmakerMatched(_ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama, matches: nkruntime.MatchmakerResult[]): string | void {
  logger.info('Matchmaker matched %d players', matches.length);
  const timers = matches.map(m => parseTimerFlag(m.properties?.['timer']));
  const timerEnabled = timers[0] ?? false;
  const mixedModes = timers.some(v => v !== timerEnabled);
  if (mixedModes) {
    logger.error('Mixed timer modes found in same matchmaker batch. Rejecting match creation.');
    throw new Error('Mixed timer modes in matched batch');
  }
  try {
    const matchId = nk.matchCreate('tictactoe', { timer: timerEnabled ? 'true' : 'false' });
    logger.info('Created match %s (timer=%t)', matchId, timerEnabled);
    return matchId;
  } catch (e) {
    logger.error('Failed to create match: %s', (e as Error).message);
    throw e;
  }
}

// --- Module Init -------------------------------------------------------------

const InitModule: nkruntime.InitModule = function (
  _ctx: nkruntime.Context,
  logger: nkruntime.Logger,
  nk: nkruntime.Nakama,
  initializer: nkruntime.Initializer
) {
  // Create global leaderboard (descending score, increment operator)
  try {
    nk.leaderboardCreate(LEADERBOARD_ID, false, 'desc', 'incr', '', false);
    logger.info('Leaderboard created: %s', LEADERBOARD_ID);
  } catch (e) {
    logger.debug('Leaderboard already exists: %s', LEADERBOARD_ID);
  }

  // Register match handler.
  initializer.registerMatch<MatchState>('tictactoe', {
    matchInit: matchInit,
    matchJoinAttempt: matchJoinAttempt,
    matchJoin: matchJoin,
    matchLeave: matchLeave,
    matchLoop: matchLoop,
    matchSignal: matchSignal,
    matchTerminate: matchTerminate,
  });

  // Auto-create match when matchmaker finds 2 compatible players
  initializer.registerMatchmakerMatched(onMatchmakerMatched);

  // RPC endpoints
  initializer.registerRpc('get_leaderboard', rpcGetLeaderboard);
  initializer.registerRpc('get_my_stats', rpcGetMyStats);
  initializer.registerRpc('list_open_matches', rpcListOpenMatches);
  initializer.registerRpc('create_match', rpcCreateMatch);

  logger.info('✅ TicTacToe module initialized (OpCodes: MOVE=%d, STATE=%d, START=%d, END=%d, TIMER=%d)',
    OpCode.MOVE, OpCode.STATE_UPDATE, OpCode.GAME_START, OpCode.GAME_END, OpCode.TIMER_UPDATE);
};

// Expose InitModule globally so Nakama can discover it.
(globalThis as unknown as { InitModule: nkruntime.InitModule }).InitModule = InitModule;

