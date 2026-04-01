# Multiplayer Tic-Tac-Toe with Nakama

Production-ready, real-time Tic-Tac-Toe using a server-authoritative Nakama backend and a React + TypeScript frontend.

## Features

- Server-authoritative game loop (all move validation on backend)
- Real-time multiplayer over WebSocket
- Matchmaking with mode isolation:
  - Classic mode
  - Timed mode (30s turn timer)
- Create room, browse open rooms, and join by room id
- Graceful disconnect handling (forfeit if opponent leaves)
- Global leaderboard
- Persistent player stats:
  - wins, losses, draws
  - gamesPlayed
  - winStreak, bestWinStreak

## Architecture

- Frontend sends move intents only (`MOVE`)
- Nakama authoritative match validates and applies game state
- Nakama broadcasts `STATE_UPDATE`, `TIMER_UPDATE`, `GAME_END`
- Leaderboard and stats are updated server-side only

## Tech Stack

- Backend: Nakama 3.21 + TypeScript runtime bundle
- Database: PostgreSQL 14
- Frontend: React 18, TypeScript, Vite
- Realtime SDK: `@heroiclabs/nakama-js`
- Local orchestration: Docker Compose

## Project Structure

```text
tictactoe-nakama/
|- backend/
|  |- src/main.ts
|  |- build.mjs
|  |- build/
|- frontend/
|  |- src/
|  |  |- App.tsx
|  |  |- components/
|  |  |  |- NicknameModal.tsx
|  |  |  |- MenuScreen.tsx
|  |  |  |- RoomBrowser.tsx
|  |  |  |- Matchmaking.tsx
|  |  |  |- GameBoard.tsx
|  |  |  |- Results.tsx
|  |  |- types.ts
|  |- smoke-report.mjs
|- docker-compose.yml
|- docker-compose.prod.yml
```

## Local Development

### Prerequisites

- Docker Desktop
- Node.js 20+

### 1) Install dependencies

```bash
cd tictactoe-nakama
cd backend && npm install
cd ../frontend && npm install
```

### 2) Build backend runtime module

```bash
cd backend
npm run build
cd ..
```

### 3) Start Nakama + Postgres

```bash
docker compose up -d
```

Check health:

- API: `http://127.0.0.1:7350/`
- Console: `http://127.0.0.1:7351/` (`admin` / `password` in local dev)

### 4) Start frontend

```bash
cd frontend
npm run dev
```

Open `http://localhost:3000`.

## Multiplayer Testing

Use two browser contexts (recommended):

- Window 1: normal browser profile
- Window 2: incognito or different browser

Then either:

1. Click `Find Opponent` on both clients for auto matchmaking.
2. Or create a room on one client and join from `Browse Rooms` on the other.

## RPC Endpoints

- `create_match` -> `{ matchId }`
- `list_open_matches` -> `{ rooms }` (filtered by timer mode)
- `get_leaderboard` -> `{ records }`
- `get_my_stats` -> `{ stats }`

## Op Codes

- `1` MOVE
- `2` STATE_UPDATE
- `3` GAME_START
- `4` GAME_END
- `5` TIMER_UPDATE
- `6` ERROR

## Matchmaking Mode Isolation

Timed and classic matchmaking are isolated using string properties:

- timed query: `+properties.timer:true`
- classic query: `+properties.timer:false`

Backend validates matched batch mode before match creation.

## Automated Validation

Run:

```bash
cd frontend
node smoke-report.mjs
```

Current expected result:

```json
{
  "backend_http": true,
  "create_room": true,
  "room_discovery": true,
  "join_by_room_id": true,
  "gameplay_end": true,
  "stats_update": true,
  "timer_separation": true,
  "timed_matchmaking": true
}
```

## Deployment Notes

- `docker-compose.prod.yml` includes production services and reverse proxy setup.
- Change all default local secrets before deployment:
  - Nakama console credentials
  - server keys
  - database password

## Troubleshooting

- If frontend cannot connect, verify Nakama is up:

```bash
docker compose logs --tail=200 nakama
```

- If backend code changed, rebuild and restart Nakama:

```bash
cd backend && npm run build
cd .. && docker compose restart nakama
```

- PowerShell warning about missing `conda.exe` is unrelated to this project and can be ignored.
