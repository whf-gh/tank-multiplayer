# Tank Battle — Multiplayer (in progress)

Refactor of the single-file `tank.html` toward online multiplayer.

## Status

| Phase | Description | Status |
|-------|-------------|--------|
| **0** | Modular client, `players` Map, input objects, seeded maps, fixed tick | **Done** |
| **1** | Local 2-player co-op | **Done** |
| **2** | WebSocket room server + lobby | Next |
| **3** | Authoritative sync | Planned |
| **4** | Deploy (Pages + Fly/Render) | Planned |

## Run locally

ES modules need a static server (not `file://`):

```bash
cd tank-multiplayer/client
npx --yes serve -p 5173
```

Or:

```bash
cd tank-multiplayer/client
python -m http.server 5173
```

Open http://localhost:5173

## Controls

| Player | Move | Fire |
|--------|------|------|
| P1 (gold) | WASD | J / Space |
| P2 (green) | Arrow keys | Enter |

- **P** pause · **M** mute

## Architecture (client)

```
client/
  index.html
  css/style.css
  js/
    constants.js   # grid, tile types, spawns
    rng.js         # seeded PRNG (deterministic maps)
    map.js         # generateRandomMap(seed)
    audio.js
    input.js       # keys → per-player InputState
    entities.js    # Tank, Bullet, particles, powerups
    game.js        # fixedUpdate(), players Map, room-ready state
    render.js
    main.js        # loop: fixed tick + render
```

### Multiplayer-ready pieces

- **`game.players: Map<id, Tank>`** instead of single `player`
- **`resolveInput(playerId)`** — local keys or future remote injection via `setRemoteInput`
- **`generateRandomMap(seed)`** — same seed → same map
- **`fixedUpdate()`** at 60 Hz — can move to Node server later
- **No friendly fire** in co-op

## Next steps (Phase 2)

1. `server/` with `ws` + room codes  
2. Client `net.js` sends inputs, receives state snapshots  
3. Run simulation only on server  

See the multiplayer plan discussed in chat for hosting (Fly.io / Render + Cloudflare Pages).
