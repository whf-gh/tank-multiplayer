# Tank Battle — Multiplayer

Battle City–style tank game with **local co-op** and **online rooms** (Phase 2: host-authoritative).

## Status

| Phase | Description | Status |
|-------|-------------|--------|
| **0** | Modular client, players Map, seeded maps, fixed tick | **Done** |
| **1** | Local 2-player co-op | **Done** |
| **2** | WebSocket lobby + online co-op (host sims, guests receive state) | **Done** |
| **3** | Full server-authoritative simulation | Next |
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

## Architecture (Phase 2)

```
Browser (host)  ──input + state snapshots──►  Node server  ──state──► Browser (guest)
Browser (guest) ──input───────────────────►  (relay only)  ──peer_input──► host
```

- `server/src/` — HTTP static + `ws` lobby / relay  
- `client/js/net.js` — WebSocket client  
- `client/js/snapshot.js` — serialize / apply world state  
- `client/js/game.js` — `fixedUpdate()` (runs on host in online mode)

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
