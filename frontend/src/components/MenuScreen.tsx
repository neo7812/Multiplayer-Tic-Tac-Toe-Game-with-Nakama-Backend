import { useState } from 'react';

interface Props {
  nickname: string;
  timerMode: boolean;
  onTimerToggle: () => void;
  onFindOpponent: () => void;
  onCreateRoom: () => void;
  onBrowseRooms: () => void;
  onJoinRoom: (matchId: string) => void;
}

export default function MenuScreen({
  nickname,
  timerMode,
  onTimerToggle,
  onFindOpponent,
  onCreateRoom,
  onBrowseRooms,
  onJoinRoom,
}: Props) {
  const [roomCode, setRoomCode] = useState('');

  const submitJoin = () => {
    const code = roomCode.trim();
    if (!code) return;
    onJoinRoom(code);
  };

  return (
    <div className="screen">
      <div className="card">
        <p className="welcome label">Welcome back</p>
        <h1 className="display" style={{ fontSize: 28, marginBottom: 24 }}>
          {nickname} <span className="text-teal">▸</span>
        </h1>

        {/* Game mode toggle */}
        <p className="label" style={{ marginBottom: 10 }}>Game Mode</p>

        <div
          className="toggle-row"
          onClick={onTimerToggle}
          role="button"
          tabIndex={0}
          onKeyDown={e => e.key === 'Enter' && onTimerToggle()}
          style={{ marginBottom: 24 }}
        >
          <div>
            <div style={{ fontWeight: 700, fontSize: 14 }}>
              ⏱ Timed Mode
            </div>
            <div className="text-muted" style={{ fontSize: 12, marginTop: 2 }}>
              30 seconds per turn • forfeit on timeout
            </div>
          </div>
          <div className={`toggle ${timerMode ? 'on' : ''}`} />
        </div>

        <button className="btn btn-primary btn-full" onClick={onFindOpponent}>
          Find Opponent
        </button>

        <div className="flex gap-12 mt-12">
          <button className="btn btn-ghost btn-full" onClick={onCreateRoom}>
            Create Room
          </button>
          <button className="btn btn-ghost btn-full" onClick={onBrowseRooms}>
            Browse Rooms
          </button>
        </div>

        <div className="divider" />

        <p className="label" style={{ marginBottom: 8 }}>Join By Room ID</p>
        <div className="flex gap-12">
          <input
            className="input"
            placeholder="paste match id"
            value={roomCode}
            onChange={e => setRoomCode(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && submitJoin()}
          />
          <button className="btn btn-ghost" onClick={submitJoin}>Join</button>
        </div>

        <div className="flex items-center justify-between" style={{ fontSize: 12 }}>
          <span className="text-muted">Powered by Nakama</span>
          <span className="text-teal">● Online</span>
        </div>
      </div>
    </div>
  );
}
