import { RoomListing } from '../types';

interface Props {
  timerMode: boolean;
  rooms: RoomListing[];
  loading: boolean;
  onTimerToggle: () => void;
  onRefresh: () => void;
  onBack: () => void;
  onJoin: (matchId: string) => void;
}

export default function RoomBrowser({
  timerMode,
  rooms,
  loading,
  onTimerToggle,
  onRefresh,
  onBack,
  onJoin,
}: Props) {
  return (
    <div className="screen">
      <div className="card">
        <h2 className="display" style={{ fontSize: 24, marginBottom: 8 }}>Open Rooms</h2>
        <p className="text-muted" style={{ fontSize: 12, marginBottom: 16 }}>
          Showing {timerMode ? 'timed' : 'classic'} rooms waiting for one more player.
        </p>

        <div
          className="toggle-row"
          onClick={onTimerToggle}
          role="button"
          tabIndex={0}
          onKeyDown={e => e.key === 'Enter' && onTimerToggle()}
          style={{ marginBottom: 12 }}
        >
          <div>
            <div style={{ fontWeight: 700, fontSize: 13 }}>Filter: Timed Mode</div>
          </div>
          <div className={`toggle ${timerMode ? 'on' : ''}`} />
        </div>

        <div className="flex gap-12" style={{ marginBottom: 12 }}>
          <button className="btn btn-ghost btn-full" onClick={onBack}>Back</button>
          <button className="btn btn-primary btn-full" onClick={onRefresh} disabled={loading}>
            {loading ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>

        {rooms.length === 0 ? (
          <div className="text-muted" style={{ fontSize: 13, padding: '10px 0' }}>
            No open rooms found.
          </div>
        ) : (
          <div className="leaderboard">
            {rooms.map(room => (
              <div key={room.matchId} className="lb-row">
                <span className="lb-name mono">{room.matchId.slice(0, 18)}...</span>
                <button className="btn btn-ghost" onClick={() => onJoin(room.matchId)}>Join</button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

