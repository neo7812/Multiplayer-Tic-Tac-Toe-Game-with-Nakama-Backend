import { GameState } from '../types';

interface Props {
  gameState: GameState;
  myUserId: string;
  onMove: (position: number) => void;
}

export default function GameBoard({ gameState, myUserId, onMove }: Props) {
  const { board, players, currentTurn, turnTimer, timerEnabled } = gameState;
  const isMyTurn = currentTurn === myUserId;
  const myPlayer = players[myUserId];

  const timerPct = (turnTimer / 30) * 100;
  const isUrgent = turnTimer <= 10;

  return (
    <div className="screen game-screen">
      {/* Player headers */}
      <div className="players-header">
        {Object.entries(players).map(([uid, p]) => {
          const isActive = currentTurn === uid;
          const isX = p.symbol === 'X';
          return (
            <div
              key={uid}
              className={`player-card ${isActive ? (isX ? 'active-x' : 'active') : ''}`}
            >
              <div className={`symbol ${isX ? 'symbol-x' : 'symbol-o'}`}>{p.symbol}</div>
              <div className="name">{p.nickname}</div>
              {uid === myUserId && <div className="you-tag">YOU</div>}
            </div>
          );
        })}
      </div>

      {/* Turn indicator */}
      <div className="turn-indicator">
        {isMyTurn
          ? <><div className="dot" /> Your turn</>
          : <><span style={{ opacity: 0.4 }}>●</span> &nbsp;Opponent's turn</>
        }
      </div>

      {/* Timer bar */}
      {timerEnabled && (
        <>
          <div className={`timer-display ${isUrgent ? 'urgent' : ''}`}>
            {turnTimer}s remaining
          </div>
          <div className="timer-bar-wrap">
            <div
              className={`timer-bar ${isUrgent ? 'urgent' : ''}`}
              style={{ width: `${timerPct}%` }}
            />
          </div>
        </>
      )}

      {/* 3×3 Board */}
      <div className="board">
        {board.map((cell, i) => {
          const canPlay = isMyTurn && cell === null && gameState.status === 'playing';
          return (
            <div
              key={i}
              className={`cell ${cell ? 'filled' : ''} ${canPlay ? 'playable' : ''}`}
              onClick={() => canPlay && onMove(i)}
              role={canPlay ? 'button' : undefined}
              aria-label={cell ? `${cell} played` : canPlay ? `Play position ${i + 1}` : undefined}
            >
              {cell && (
                <span className={`cell-symbol ${cell === 'X' ? 'symbol-x' : 'symbol-o'}`}>
                  {cell}
                </span>
              )}
            </div>
          );
        })}
      </div>

      {/* Mode tag */}
      <div className="flex justify-center">
        <span className="label" style={{ fontSize: 10 }}>
          {timerEnabled ? '⏱ Timed' : 'Classic'} · {myPlayer?.symbol ?? '?'}
        </span>
      </div>
    </div>
  );
}
