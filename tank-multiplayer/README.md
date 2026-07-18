# Tank Battle — Multiplayer

Battle City–style tank game with **local co-op** and **online rooms** (Phase 3: server-authoritative).

## Status

| Phase | Description | Status |
|-------|-------------|--------|
| **0** | Modular client, players Map, seeded maps, fixed tick | **Done** |
| **1** | Local 2-player co-op | **Done** |
| **2** | WebSocket lobby + room codes | **Done** |
| **3** | Full server-authoritative simulation | **Done** |
| **4–5** | UX polish + free-host deploy | Planned |

See [IMPLEMENTATION_PLAN.md](./IMPLEMENTATION_PLAN.md) for the full plan.

## Run

```bash
cd tank-multiplayer
npm install
npm start
```

Open **http://localhost:8080** (serves the client and WebSocket on the same port).

### Local play

1. **本地游戏** → 1 or 2 players on one keyboard  
2. P1: `WASD` + `J` / Space · P2: arrows + Enter  

### Online play

1. **联机房间** → enter a nickname  
2. Host: **创建房间** → share the 4-character code  
3. Friend: enter code → **加入房间**  
4. Everyone **准备** → host **开始游戏** (or **强制开始**)  
5. Each player uses `WASD` / arrows + fire on their own machine  

## Architecture (Phase 3 — server-authoritative)

```
Browser (client A) ──input only──►  Node server (runs fixedUpdate @60Hz)  ──snapshot──► Browser A
Browser (client B) ──input only──►        per-room Match instance          ──snapshot──► Browser B
```

- `server/src/match.js` — per-room authoritative tick loop (60 Hz), broadcasts snapshots ~20 Hz
- `server/src/simulation.js` — shared `Simulation` used by both server and client display
- `client/js/net.js` — WebSocket client (sends input, applies snapshots)
- `client/js/snapshot.js` — apply server world state onto the local display
- `client/js/game.js` — `fixedUpdate()` runs **locally only** in `local` (solo/co-op) mode

All collision, fire, power-up, and win/lose logic runs on the server. Clients are thin
input + render surfaces; the local keyboard only drives the tank whose `playerId` matches
`localPlayerId`.

## Scripts

| Command | What it does |
|---------|----------------|
| `npm start` | Game server + static client on port **8080** |
| `npm run client` | Static-only client (no online) on 5173 |

## Controls

| Mode | Move | Fire |
|------|------|------|
| Online / solo | WASD or arrows | J / Space / Enter |
| Local P2 | Arrows | Enter |

- **P** pause (local only) · **M** mute
