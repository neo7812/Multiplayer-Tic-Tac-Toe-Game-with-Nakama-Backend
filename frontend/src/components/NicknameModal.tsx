import { useState, FormEvent } from 'react';

interface Props {
  onSubmit: (nickname: string) => void;
  loading?: boolean;
  error?: string;
}

export default function NicknameModal({ onSubmit, loading, error }: Props) {
  const [value, setValue] = useState('');

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const name = value.trim();
    if (name.length < 2) return;
    onSubmit(name);
  };

  return (
    <div className="screen nickname-screen">
      <div className="card">
        <div className="logo">✕ ○</div>
        <h1 className="display">Multiplayer<br />Tic‑Tac‑Toe</h1>
        <p className="subtitle">Real-time. Server-authoritative.</p>

        <form onSubmit={handleSubmit}>
          <div style={{ marginBottom: 12 }}>
            <input
              className="input"
              type="text"
              placeholder="Enter your nickname"
              value={value}
              onChange={e => setValue(e.target.value)}
              maxLength={20}
              autoFocus
              disabled={loading}
              autoComplete="off"
            />
            {value.trim().length > 0 && value.trim().length < 2 && (
              <p className="text-muted mt-4" style={{ fontSize: 12 }}>
                At least 2 characters
              </p>
            )}
          </div>

          {error && (
            <p className="text-red mt-4" style={{ fontSize: 12, marginBottom: 12 }}>
              {error}
            </p>
          )}

          <button
            type="submit"
            className="btn btn-primary btn-full"
            disabled={loading || value.trim().length < 2}
          >
            {loading ? 'Connecting…' : 'Continue →'}
          </button>
        </form>
      </div>
    </div>
  );
}
