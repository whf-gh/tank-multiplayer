# Tank Battle — Multiplayer Implementation Plan

Convert the single-file Battle City clone (`tank.html`) into an online multiplayer game.

**Status summary**

| Phase | Name | Status |
|-------|------|--------|
| 0 | Refactor for multiplayer readiness | **Done** |
| 1 | Local multiplayer (co-op) | **Done** |
| 2 | WebSocket room server + lobby | **Done** |
| 3 | Full server-authoritative sim | **Done** |
| 4 | Online UX polish | Pending |
| 5 | Deploy (free hosting) | Pending |

---

## 1. Current architecture (starting point)

Original game was a single HTML file with:

| Piece | Behavior |
|--------|----------|
| State | One `game` object: `player`, `enemies`, `bullets`, `map`, score/lives |
| Input | Local `keys` → `Tank.updatePlayer()` |
| Simulation | `update()` + `render()` on `requestAnimationFrame` |
| Map | Client-side random generation |
| Authority | Fully client-side — no server |

---

## 2. Multiplayer modes

| Mode | Description | Priority |
|------|-------------|----------|
| **A — Co-op PvE** | 2–4 humans, shared base, AI enemies | **v1** (local done; online next) |
| **B — PvP deathmatch** | Humans vs humans, optional bots | Later |
| **C — 2v2 / teams** | Team bases or shared rules | Later |

Ship **Mode A** first.

---

## 3. Networking model (online)

**Authoritative server** (recommended):

```
Client A ──inputs──►  Server (runs game logic)  ──state──► Client A
Client B ──inputs──►         │                   ──state──► Client B
                              └── map, tanks, bullets, collisions
```

- Clients send **intent only**: `{ moveDir, fire, seq }`
- Server runs movement, bullets, collisions, power-ups, win/lose
- Clients **render** snapshots (+ optional prediction)

Grid tanks + discrete bullets: ~15–30 Hz snapshots are enough.

---

## 4. Target layout

```
tank-multiplayer/
  IMPLEMENTATION_PLAN.md   ← this file
  README.md
  package.json
  client/
    index.html
    css/style.css
    js/
      constants.js
      rng.js
      map.js
      audio.js
      input.js
      entities.js
      game.js          # fixedUpdate() — portable to server
      render.js
      main.js
      net.js           # Phase 2+
  server/              # Phase 2+
    package.json
    src/
      index.js         # HTTP + WebSocket
      room.js          # lobby + match
      simulation.js    # shared or ported game logic
      protocol.js      # message types
```

**Stack (planned)**

| Layer | Choice |
|--------|--------|
| Client | Canvas + ES modules (current) |
| Realtime | WebSocket (`ws` or Colyseus) |
| Server runtime | Node.js |
| Frontend host | Cloudflare Pages / GitHub Pages |
| Backend host | Fly.io (preferred) or Render |

---

## Phase 0 — Refactor (no network) — **Done**

Goals:

- [x] Split monolithic `tank.html` into modules
- [x] `game.player` → `game.players: Map<id, Tank>`
- [x] `Tank.updatePlayer(input)` uses input objects, not global `keys`
- [x] Seeded RNG: `generateRandomMap(seed)` for deterministic maps
- [x] Separate **simulation tick** (`fixedUpdate` @ 60 Hz) from **render**
- [x] AI targets nearest living player
- [x] No friendly fire in co-op
- [x] Power-ups apply to the collector

**Delivered under** `tank-multiplayer/client/`.

---

## Phase 1 — Local multiplayer — **Done**

Goals:

- [x] Menu: 1 or 2 local players
- [x] P1: WASD + J/Space; P2: arrows + Enter (split controls when 2P)
- [x] Shared life pool (extra life per extra player)
- [x] Multiple tanks on one map vs AI
- [x] Game over → overlay with restart (“再来一次”)
- [x] Map seed shown in UI (prep for online sync)

**How to run**

```bash
cd tank-multiplayer
npm start
# open http://localhost:5173
```

---

## Phase 2 — Room server + lobby — **Done**

Goals:

- [x] Node HTTP + WebSocket server (serves `client/` + `/health`)
- [x] `create` → short room code (e.g. `4U7R`)
- [x] `join` by code + nickname
- [x] Room phases: `waiting` → `playing` → `ended`
- [x] Server picks `mapSeed` on start; broadcasts roster + player slot ids
- [x] Client `net.js` + lobby UI (create / join / ready / start)
- [x] **Host-authoritative** play: host runs `fixedUpdate`, relays state @ ~20 Hz
- [x] Guests send inputs @ ~30 Hz; server relays to host as `peer_input`
- [x] Snapshot serialize/apply (`snapshot.js`)

**Run**

```bash
cd tank-multiplayer
npm install
npm start
# open http://localhost:8080 on each machine/browser
```

**Messages (implemented)**

```text
C→S  hello | create | join | ready | start | input | state | leave
S→C  welcome | room | start | peer_input | state | ended | error
```

**Authority model (Phase 2)**

- First player in room = host
- Host simulates the match and sends snapshots
- Guests render snapshots only (no local sim)
- Not cheat-proof; full server sim is Phase 3

---

## Phase 3 — Full server-authoritative sim — **Done**

Goals:

- [x] Run `fixedUpdate` **only on server** (per-room instance)
- [x] Clients send inputs only (no host special case)
- [x] Server broadcasts snapshots ~20 Hz (`SNAPSHOT_EVERY = 3` at 60 Hz tick)
- [ ] Map deltas (brick broken) via events, not full map every frame — *deferred; full map is small (16×16) and sent in snapshot*
- [x] Port collision / fire / power-up rules fully server-side
- [ ] Optional client prediction + reconcile for local tank — *deferred (grid tanks, 20 Hz deemed smooth enough per plan)*
- [x] Share simulation code (extract pure JS usable from Node)

**Rough snapshot fields**

- Players: `id, x, y, dir, hp, shield, alive, power`
- Enemies / bullets: compact lists
- Events: `brick`, `explode`, `powerup`, `score`, `level`

---

## Phase 4 — Online UX — Pending

Goals:

- [ ] Nickname + color pick
- [ ] Room code UI + “quick join” (optional)
- [ ] Disconnect: freeze tank or short timeout then remove
- [ ] Host leave: transfer host or end room
- [ ] Late join: lobby only (no mid-match for v1)
- [ ] Reconnect window (same player id, short TTL)
- [ ] “Waking server…” if free host cold-starts

**Design locks**

| Topic | Decision |
|--------|----------|
| Max players | 2–4 co-op |
| Lives | Shared pool (local) → re-evaluate for online |
| Friendly fire | Off (co-op) |
| Base damage | Enemies only |
| Power-ups | First touch wins |
| Cheating | Server validates move/fire |

---

## Phase 5 — Deploy (free hosting) — Pending

| Role | Service | Notes |
|------|---------|--------|
| Frontend | Cloudflare Pages or GitHub Pages | Static client |
| Game server | Fly.io (preferred) or Render | WebSocket + always-on or cold start |
| Dev tunnel | ngrok | Quick friend tests |

**Avoid for the game loop:** static-only hosts (Pages alone), pure serverless without a durable room process.

**Suggested combo:** client on Cloudflare Pages, server on Fly.io (`wss://…`).

---

## Risks

| Risk | Mitigation |
|------|------------|
| Desync | Server-only simulation |
| Laggy movement | Client prediction; 20 Hz enough for grid tanks |
| Random maps differ | One `mapSeed` from server |
| Free host sleep | Loading message; prefer Fly always-on allowance |
| Game stuck on lose | Ending state must still tick (fixed in Phase 1) |

---

## Rough timeline (solo hobby)

| Week | Goal | Status |
|------|------|--------|
| 1 | Refactor + multi-player array + seeded maps | **Done** (Phase 0) |
| 2 | Local 2-player co-op | **Done** (Phase 1) |
| 3 | Node WS server + room code + host state relay | **Done** (Phase 2) |
| 4 | Move sim fully to server | Phase 3 |
| 5 | Deploy Fly/Render + Pages | Phase 5 |
| 6+ | PvP, reconnect, polish | Phase 4+ |

---

## Next action

Phase 3 is complete — the server simulates each room authoritatively and all clients are thin
input + render surfaces. Next: **Phase 4** (online UX polish — disconnect handling, reconnect
window, nickname/color pick) and **Phase 5** (deploy to Fly.io + Cloudflare Pages).
