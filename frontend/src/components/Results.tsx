import { GameEndPayload, LeaderboardEntry, PlayerStats } from '../types';

interface Props {
  results: GameEndPayload;
  myUserId: string;
  leaderboard: LeaderboardEntry[];
  myStats: PlayerStats | null;
  onPlayAgain: () => void;
}

const REASON_LABELS: Record<string, string> = {
  game_over: '',
  opponent_left: 'Opponent disconnected',
  timeout: 'Time ran out',
};

export default function Results({ results, myUserId, leaderboard, myStats, onPlayAgain }: Props) {
  const { winner, winnerPoints, reason, players } = results;

  const isDraw = winner === 'draw';
  const isWinner = winner === myUserId;

  let resultSymbol = isDraw ? '1/2' : isWinner ? 'X' : 'O';
  if (!isDraw && winner && players[winner]) {
    resultSymbol = players[winner].symbol;
  }

  const resultColor = isDraw
    ? 'var(--text-dim)'
    : isWinner
    ? (resultSymbol === 'X' ? 'var(--x-color)' : 'var(--o-color)')
    : 'var(--text-muted)';

  const title = isDraw ? 'Draw!' : isWinner ? 'You win!' : 'You lose.';
  const subtitle = REASON_LABELS[reason] || (isDraw ? 'Well played, both of you' : isWinner ? 'Great game!' : 'Better luck next time');

  const rankTag = (rank: number) => `${rank}.`;

  return (
    <div className="screen results-screen">
      <div className="card">
        <div className="result-symbol" style={{ color: resultColor }}>{resultSymbol}</div>
        <h2 className="result-title display" style={{ textTransform: 'uppercase' }}>{title}</h2>
        <p className="result-subtitle">{subtitle}</p>

        {(isWinner || isDraw) && <div className="points-badge">+{winnerPoints} pts</div>}

        {leaderboard.length > 0 && (
          <div className="leaderboard result-leaderboard">
            <div className="leaderboard-header">
              <span>Leaderboard</span>
            </div>
            <div className="lb-row lb-columns">
              <span className="lb-name">Player</span>
              <span className="lb-wld">W/L/D</span>
              <span className="lb-streak">Streak</span>
              <span className="lb-score">Score</span>
            </div>
            {leaderboard.slice(0, 5).map(entry => {
              const stats = entry.stats ?? (entry.userId === myUserId ? myStats : null);
              return (
                <div key={entry.userId} className={`lb-row ${entry.userId === myUserId ? 'me' : ''}`}>
                  <span className="lb-name">
                    {rankTag(entry.rank)} {entry.nickname}{entry.userId === myUserId ? ' (you)' : ''}
                  </span>
                  <span className="lb-wld">
                    <span className="w">{stats?.wins ?? 0}</span>/
                    <span className="l">{stats?.losses ?? 0}</span>/
                    <span className="d">{stats?.draws ?? 0}</span>
                  </span>
                  <span className="lb-streak">{stats?.winStreak ?? 0}</span>
                  <span className="lb-score">{entry.score.toLocaleString()}</span>
                </div>
              );
            })}
          </div>
        )}

        <button className="btn btn-primary btn-full" onClick={onPlayAgain}>
          Play Again
        </button>
      </div>
    </div>
  );
}
