/**
 * Browser game façade: local sim via keyboard, online clients only apply server state.
 */

import { Simulation, createTicker, TICK_MS, createGameState } from './simulation.js';
import {
  resolveInput,
  setSplitControls,
  setOnlineLocalId,
  clearAllRemoteInputs,
} from './input.js';
import { showMsg } from './utils.js';
import { randomSeed } from './rng.js';

/** Singleton simulation used for local play + client display state */
const sim = new Simulation();
export const game = sim.state;

let onGameOver = null;
let onUI = null;

export function setGameCallbacks({ onGameOver: go, onUI: ui } = {}) {
  onGameOver = go || null;
  onUI = ui || null;
  sim.setHooks({
    onGameOver: () => onGameOver?.(),
    onUI: () => onUI?.(),
    onMsg: (text) => showMsg(text),
  });
}

/**
 * @param {{
 *   playerCount?: number,
 *   mapSeed?: number,
 *   playerIds?: string[],
 *   localPlayerId?: string,
 *   netRole?: 'local'|'online'
 * }} opts
 */
export function startGame(opts = {}) {
  game.netRole = opts.netRole || 'local';
  game.onlinePlayerIds = opts.playerIds || null;
  game.localPlayerId = opts.localPlayerId || null;

  const playerCount = game.onlinePlayerIds
    ? game.onlinePlayerIds.length
    : Math.min(4, Math.max(1, opts.playerCount ?? game.localPlayerCount ?? 1));
  game.localPlayerCount = playerCount;

  if (game.netRole === 'local') {
    setOnlineLocalId(null);
    setSplitControls(playerCount >= 2);
    clearAllRemoteInputs();
    sim.startMatch({
      playerCount,
      mapSeed: opts.mapSeed ?? randomSeed(),
      playerIds: null,
    });
    // Mark tanks local for keyboard resolve
    for (const p of game.players.values()) p.local = true;
  } else {
    // Online: server owns sim; client only prepares display fields
    setSplitControls(false);
    setOnlineLocalId(game.localPlayerId);
    clearAllRemoteInputs();
    game.mapSeed = opts.mapSeed ?? 0;
    game.state = 'playing';
    game.level = 0;
    game.score = 0;
    game.lives = 3 + (playerCount - 1);
    game.players.clear();
    game.enemies = [];
    game.bullets = [];
    game.particles = [];
    game.powerups = [];
    game.map = [];
    game.tick = 0;
    game.gameOverAt = null;
    game.levelClearAt = null;
    showMsg(`关卡 1`);
  }
}

export function loadLevel() {
  if (game.netRole === 'local') sim.loadLevel();
}

export function respawnPlayer(playerId) {
  if (game.netRole === 'local') sim.respawnPlayer(playerId);
}

export function nextLevel() {
  if (game.netRole === 'local') sim.nextLevel();
}

export function togglePause() {
  if (game.netRole !== 'local') return;
  if (game.state === 'playing') game.state = 'paused';
  else if (game.state === 'paused') game.state = 'playing';
}

/**
 * Local-only fixed step: pull keyboard/remote inputs into the sim.
 */
export function fixedUpdate() {
  if (game.netRole !== 'local') return;
  if (game.state === 'paused') return;

  // Feed keyboard into sim inputs each tick
  for (const [id, p] of game.players) {
    if (p.alive) sim.setInput(id, resolveInput(id, true));
  }
  sim.fixedUpdate();
}

export { createTicker, TICK_MS, createGameState, Simulation };
