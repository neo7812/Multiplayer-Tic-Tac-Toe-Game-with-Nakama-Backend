import { useEffect, useState } from 'react';

interface Props {
  timerMode: boolean;
  onCancel: () => void;
}

export default function Matchmaking({ timerMode, onCancel }: Props) {
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    const t = setInterval(() => setElapsed(s => s + 1), 1000);
    return () => clearInterval(t);
  }, []);

  const formatTime = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

  return (
    <div className="screen matchmaking-screen">
      <div className="card">
        <div className="spinner" />
        <h2>Finding an opponent…</h2>
        <p className="hint">
          {timerMode ? '⏱ Timed mode · ' : ''}
          Elapsed: {formatTime(elapsed)}
        </p>

        <div style={{ fontSize: 13, color: 'var(--text-dim)', marginBottom: 24, lineHeight: 1.6 }}>
          You'll be matched with another player automatically.
        </div>

        <button className="btn btn-ghost btn-full" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}
