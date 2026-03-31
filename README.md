# Multiplayer Tic-Tac-Toe with Nakama

Production-ready reference implementation of a server-authoritative Tic-Tac-Toe game using Nakama.

## Project Links

- Source code repository (GitHub/GitLab): `ADD_REPOSITORY_URL_HERE`
- Deployed game URL / mobile app link: `ADD_GAME_URL_OR_APP_LINK_HERE`
- Deployed Nakama server endpoint: `ADD_NAKAMA_ENDPOINT_HERE` (example: `https://api.example.com`)

## Stack

- **Backend:** Nakama authoritative match handler (`backend/modules/tictactoe.js`)
- **Realtime transport:** Nakama WebSocket (`:7350`)
- **Database:** PostgreSQL
- **Frontend:** Mobile-first vanilla web client (`frontend/`) using Nakama JS SDK from CDN
- **Local orchestration:** Docker Compose

## Features

- Server-authoritative game state and move validation
- Real-time state broadcasting to all connected players
- Room creation and direct join flow
- Automatic matchmaking (2-player queue) using Nakama matchmaker
- Room discovery via RPC and join from list
- Connection/disconnection handling with graceful game completion

## Setup and Installation Instructions

### Prerequisites

- Docker + Docker Compose
- Python 3 (to serve the static frontend locally)
- Browser (two tabs/devices for multiplayer testing)

### Install and run locally

1. Clone the repository and open the project directory:

```bash
git clone ADD_REPOSITORY_URL_HERE
cd nakama
```

2. Start Nakama + Postgres:

```bash
docker compose up -d
```

```bash
docker compose ps
```

3. Serve frontend from the `frontend` folder:

```bash
cd frontend
python3 -m http.server 8081
```

4. Open two browser tabs at `http://localhost:8081`.

5. In each tab:
   - Click **Connect**
   - Use **Create Room** + **Join**
   - or click **Auto Matchmake** in both tabs

## Architecture and Design Decisions

- **Server-authoritative architecture:** all game state and move validation happen in `backend/modules/tictactoe.js`, preventing client-side cheating and board tampering.
- **Realtime updates:** Nakama socket events broadcast validated state (`START`, `STATE`, `END`) to all participants.
- **Match orchestration:** supports three multiplayer entry points:
  - explicit room creation (`create_tictactoe_match`)
  - room discovery + join (`list_tictactoe_matches`)
  - automatic 2-player matchmaking via Nakama matchmaker hook
- **Disconnection strategy:** if a player leaves an active match, server marks it `finished` with `abandoned` outcome and notifies remaining player.
- **Client simplicity:** frontend is intentionally lightweight and mobile responsive, relying on authoritative server responses for all state transitions.

## API and Server Configuration Details

### Runtime API

- Match type: `tic_tac_toe`
- RPC: `create_tictactoe_match` -> creates new authoritative match
- RPC: `list_tictactoe_matches` -> returns open waiting rooms
- Matchmaker callback: creates authoritative match when 2-player pair is found

### Socket op codes

- `1` `START` initial playable game state
- `2` `MOVE` client move request payload `{ "index": number }`
- `10` `STATE` authoritative state update
- `11` `ERROR` validation/rejection message
- `12` `END` terminal game state

### Container/network ports

- `7349` Nakama gRPC
- `7350` Nakama HTTP + WS
- `7351` Nakama Console
- `5432` PostgreSQL
- `9100` Prometheus metrics

### Frontend endpoint configuration

Update `frontend/main.js` config when deploying:

- `host` -> public Nakama host
- `port` -> `443` for TLS setups
- `ssl` -> `true` in production HTTPS environments
- `serverKey` -> Nakama server key (default: `defaultkey` unless changed)

## Deployment Process Documentation

Detailed cloud deployment guidance is documented in `docs/deployment.md`, including:

- Infrastructure setup (VM/container host + reverse proxy)
- TLS and DNS routing
- Nakama startup and health checks
- Production hardening checklist
- Frontend static hosting options (Netlify/Vercel/Cloudflare/S3+CDN)

## How to Test Multiplayer Functionality

### Functional test flow

1. Open two clients (separate tabs/devices).
2. Connect both users to Nakama.
3. Validate room flow:
   - Player A creates room.
   - Player B discovers and joins room.
4. Validate auto-match flow:
   - Both users click **Auto Matchmake**.
   - Confirm both land in same active match.
5. Validate authoritative rules:
   - Try out-of-turn move -> server rejects.
   - Try occupied-cell move -> server rejects.
6. Validate end states:
   - Win condition detected and broadcast.
   - Draw condition detected at full board.
7. Validate disconnect behavior:
   - Disconnect one player mid-game.
   - Remaining player receives abandoned/end state.

### Optional API checks

- Use Nakama Console (`:7351`) to inspect active matches.
- Use logs/metrics to verify match creation and lifecycle events.
