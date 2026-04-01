import { useState, useEffect, useRef, useCallback } from 'react';
import { MatchData, Socket } from '@heroiclabs/nakama-js';
import { connect, callRpc } from './nakama';
import {
  AppScreen,
  GameState,
  GameEndPayload,
  LeaderboardEntry,
  OP,
  PlayerStats,
  RoomListing,
} from './types';

import NicknameModal from './components/NicknameModal';
import Matchmaking from './components/Matchmaking';
import GameBoard from './components/GameBoard';
import Results from './components/Results';
import MenuScreen from './components/MenuScreen';
import RoomBrowser from './components/RoomBrowser';

export default function App() {
  const [screen, setScreen] = useState<AppScreen>('nickname');
  const [nickname, setNickname] = useState('');
  const [myUserId, setMyUserId] = useState('');
  const [timerMode, setTimerMode] = useState(false);
  const [matchId, setMatchId] = useState('');
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [results, setResults] = useState<GameEndPayload | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [myStats, setMyStats] = useState<PlayerStats | null>(null);
  const [rooms, setRooms] = useState<RoomListing[]>([]);
  const [roomsLoading, setRoomsLoading] = useState(false);
  const [error, setError] = useState('');
  const [connecting, setConnecting] = useState(false);

  const socketRef = useRef<Socket | null>(null);
  const ticketRef = useRef<string>('');
  const matchIdRef = useRef<string>('');

  useEffect(() => {
    matchIdRef.current = matchId;
  }, [matchId]);

  const fetchLeaderboard = useCallback(async () => {
    try {
      const data = await callRpc<{ records: LeaderboardEntry[] }>('get_leaderboard', {});
      setLeaderboard(data.records ?? []);
    } catch {
      // no-op
    }
  }, []);

  const fetchMyStats = useCallback(async () => {
    try {
      const data = await callRpc<{ stats: PlayerStats }>('get_my_stats', {});
      setMyStats(data.stats ?? null);
    } catch {
      // no-op
    }
  }, []);

  const fetchOpenRooms = useCallback(async () => {
    setRoomsLoading(true);
    try {
      const data = await callRpc<{ rooms: RoomListing[] }>('list_open_matches', { timer: timerMode, limit: 50 });
      setRooms(data.rooms ?? []);
    } catch {
      setRooms([]);
    } finally {
      setRoomsLoading(false);
    }
  }, [timerMode]);

  const joinMatchById = useCallback(async (targetMatchId: string) => {
    const socket = socketRef.current;
    if (!socket) return;

    try {
      const joinedMatch = await socket.joinMatch(targetMatchId);
      setMatchId(joinedMatch.match_id);
      setScreen('matchmaking');
      setError('');
    } catch {
      setError('Could not join room. It may be full or closed.');
      setScreen('menu');
    }
  }, []);

  const handleMatchData = useCallback((data: MatchData) => {
    const payload = JSON.parse(new TextDecoder().decode(data.data));

    switch (data.op_code) {
      case OP.GAME_START:
        setGameState({
          board: payload.board,
          players: payload.players,
          currentTurn: payload.currentTurn,
          status: 'playing',
          turnTimer: payload.turnTimer,
          timerEnabled: payload.timerEnabled,
        });
        setScreen('playing');
        break;

      case OP.STATE_UPDATE:
        setGameState(prev =>
          prev ? { ...prev, board: payload.board, currentTurn: payload.currentTurn, turnTimer: payload.turnTimer } : prev,
        );
        break;

      case OP.TIMER_UPDATE:
        setGameState(prev => (prev ? { ...prev, turnTimer: payload.turnTimer } : prev));
        break;

      case OP.GAME_END:
        setResults(payload as GameEndPayload);
        setGameState(prev => (prev ? { ...prev, status: 'finished', board: payload.board } : prev));
        setScreen('results');
        fetchLeaderboard();
        fetchMyStats();
        break;

      case OP.ERROR:
        console.warn('Game error from server:', payload);
        break;
    }
  }, [fetchLeaderboard, fetchMyStats]);

  const handleNicknameSubmit = async (name: string) => {
    setConnecting(true);
    setError('');
    try {
      const { socket, userId } = await connect(name);
      setNickname(name);
      setMyUserId(userId);
      socketRef.current = socket;

      socket.onmatchdata = handleMatchData;
      socket.ondisconnect = () => {
        setError('Disconnected from server. Refresh to reconnect.');
        setScreen('menu');
      };
      socket.onerror = (evt: Event) => console.error('Socket error', evt);

      setScreen('menu');
      fetchMyStats();
    } catch {
      setError('Could not connect to server. Is Nakama running?');
    } finally {
      setConnecting(false);
    }
  };

  const startMatchmaking = async () => {
    const socket = socketRef.current;
    if (!socket) return;

    setScreen('matchmaking');
    setError('');

    socket.onmatchmakermatched = async (matched: { match_id?: string; token?: string }) => {
      try {
        const joinedMatch = await socket.joinMatch(matched.match_id, matched.token);
        setMatchId(joinedMatch.match_id);
        ticketRef.current = '';
      } catch {
        setError('Failed to join match. Please try again.');
        setScreen('menu');
      }
    };

    try {
      const timerValue = timerMode ? 'true' : 'false';
      const query = `+properties.timer:${timerValue}`;
      const stringProps: Record<string, string> = { timer: timerValue };
      const numericProps: Record<string, number> = {};
      const res = await socket.addMatchmaker(query, 2, 2, stringProps, numericProps);
      ticketRef.current = res.ticket;
    } catch {
      setError('Matchmaking failed. Please try again.');
      setScreen('menu');
    }
  };

  const createRoom = async () => {
    try {
      const data = await callRpc<{ matchId: string }>('create_match', { timer: timerMode });
      if (!data.matchId) throw new Error('No match ID returned');
      await joinMatchById(data.matchId);
    } catch {
      setError('Could not create room right now.');
    }
  };

  const openRooms = async () => {
    setScreen('rooms');
    await fetchOpenRooms();
  };

  const joinRoom = async (targetMatchId: string) => {
    await joinMatchById(targetMatchId);
  };

  const cancelMatchmaking = async () => {
    const socket = socketRef.current;
    if (socket && ticketRef.current) {
      try {
        await socket.removeMatchmaker(ticketRef.current);
      } catch {
        // no-op
      }
      ticketRef.current = '';
    }
    setScreen('menu');
  };

  const makeMove = async (position: number) => {
    const socket = socketRef.current;
    const mid = matchIdRef.current;
    if (!socket || !mid) return;
    try {
      await socket.sendMatchState(mid, OP.MOVE, JSON.stringify({ position }));
    } catch (e) {
      console.error('Failed to send move:', e);
    }
  };

  const playAgain = () => {
    setGameState(null);
    setResults(null);
    setMatchId('');
    setScreen('menu');
  };

  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => setError(''), 4000);
    return () => clearTimeout(t);
  }, [error]);

  return (
    <div className="app">
      {screen === 'nickname' && (
        <NicknameModal onSubmit={handleNicknameSubmit} loading={connecting} error={error} />
      )}

      {screen === 'menu' && (
        <MenuScreen
          nickname={nickname}
          timerMode={timerMode}
          onTimerToggle={() => setTimerMode(t => !t)}
          onFindOpponent={startMatchmaking}
          onCreateRoom={createRoom}
          onBrowseRooms={openRooms}
          onJoinRoom={joinRoom}
        />
      )}

      {screen === 'rooms' && (
        <RoomBrowser
          timerMode={timerMode}
          rooms={rooms}
          loading={roomsLoading}
          onTimerToggle={() => setTimerMode(t => !t)}
          onRefresh={fetchOpenRooms}
          onBack={() => setScreen('menu')}
          onJoin={joinRoom}
        />
      )}

      {screen === 'matchmaking' && <Matchmaking timerMode={timerMode} onCancel={cancelMatchmaking} />}

      {screen === 'playing' && gameState && (
        <GameBoard gameState={gameState} myUserId={myUserId} onMove={makeMove} />
      )}

      {screen === 'results' && results && (
        <Results
          results={results}
          myUserId={myUserId}
          leaderboard={leaderboard}
          myStats={myStats}
          onPlayAgain={playAgain}
        />
      )}

      {error && <div className="toast">{error}</div>}
    </div>
  );
}
