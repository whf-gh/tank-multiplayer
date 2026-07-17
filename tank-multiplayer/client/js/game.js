/**
 * Authoritative-ready game simulation.
 * fixedUpdate() advances one tick; clients (and later the server) call this.
 */

import { PLAYER_SPAWNS, ENEMY_SPAWNS, TICK_MS } from './constants.js';
import { generateRandomMap } from './map.js';
import { randomSeed } from './rng.js';
import { Tank } from './entities.js';
import { resolveInput, setSplitControls, setOnlineLocalId, clearAllRemoteInputs } from './input.js';
import { sfx } from './audio.js';
import { showMsg } from './utils.js';

/**
 * @typedef {object} GameState
 * @property {string} state
 * @property {number} level
 * @property {number} score
 * @property {number} lives
 * @property {number} power
 * @property {number[][]} map
 * @property {Map<string, Tank>} players
 * @property {Tank[]} enemies
 * @property {import('./entities.js').Bullet[]} bullets
 * @property {any[]} particles
 * @property {import('./entities.js').Powerup[]} powerups
 * @property {string[]} enemyQueue
 * @property {number} spawnTimer
 * @property {number} shake
 * @property {boolean} baseAlive
 * @property {number} enemiesToSpawn
 * @property {number} enemiesKilled
 * @property {number} mapSeed
 * @property {number} tick
 * @property {number} localPlayerCount
 * @property {{playerId:string, at:number}[]} pendingRespawns
 * @property {number|null} levelClearAt
 * @property {number|null} gameOverAt
 */

/** @returns {GameState} */
export function createGameState() {
  return {
    state: 'menu',
    level: 0,
    score: 0,
    lives: 3,
    power: 1,
    map: [],
    players: new Map(),
    enemies: [],
    bullets: [],
    particles: [],
    powerups: [],
    enemyQueue: [],
    spawnTimer: 0,
    shake: 0,
    baseAlive: true,
    enemiesToSpawn: 0,
    enemiesKilled: 0,
    mapSeed: 0,
    tick: 0,
    localPlayerCount: 1,
    pendingRespawns: [],
    levelClearAt: null,
    gameOverAt: null,
    /** @type {string[]|null} online slot ids e.g. ['p1','p2'] */
    onlinePlayerIds: null,
    /** @type {string|null} this client's tank id in online mode */
    localPlayerId: null,
    /** local | online-host | online-guest */
    netRole: 'local',
  };
}

/** @type {GameState} */
export const game = createGameState();

/** UI callbacks (set by main) */
let onGameOver = null;
let onUI = null;

export function setGameCallbacks({ onGameOver: go, onUI: ui } = {}) {
  onGameOver = go || null;
  onUI = ui || null;
}

/**
 * Start a new run.
 * @param {{
 *   playerCount?: number,
 *   mapSeed?: number,
 *   playerIds?: string[],
 *   localPlayerId?: string,
 *   netRole?: 'local'|'online-host'|'online-guest'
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
  } else {
    setSplitControls(false);
    setOnlineLocalId(game.localPlayerId);
  }
  clearAllRemoteInputs();

  game.level = 0;
  game.score = 0;
  game.lives = 3 + (playerCount - 1); // co-op: +1 life per extra player
  game.power = 1;
  game.gameOverAt = null;
  game.levelClearAt = null;
  game.mapSeed = opts.mapSeed ?? randomSeed();
  loadLevel();
}

export function loadLevel() {
  // Deterministic map from seed + level
  const seed = (game.mapSeed + game.level * 7919) >>> 0;
  game.map = generateRandomMap(seed);
  game.enemies = [];
  game.bullets = [];
  game.particles = [];
  game.powerups = [];
  game.baseAlive = true;
  game.enemiesKilled = 0;
  game.pendingRespawns = [];
  game.levelClearAt = null;
  game.tick = 0;

  const enemyCount = Math.min(20, 8 + Math.floor(game.level / 2) * 2);
  game.spawnTimer = Math.max(90, 180 - game.level * 10);

  const types = [];
  for (let i = 0; i < enemyCount; i++) {
    const r = Math.random();
    if (game.level < 3) types.push(r < 0.7 ? 'normal' : 'fast');
    else if (game.level < 6)
      types.push(r < 0.4 ? 'normal' : r < 0.7 ? 'fast' : 'armor');
    else
      types.push(
        r < 0.2 ? 'normal' : r < 0.5 ? 'fast' : r < 0.8 ? 'armor' : 'heavy'
      );
  }
  game.enemyQueue = types.sort(() => Math.random() - 0.5);
  game.enemiesToSpawn = game.enemyQueue.length;

  spawnPlayers();
  game.state = 'playing';
  showMsg(`关卡 ${game.level + 1}`);
  if (onUI) onUI();
}

function spawnPlayers() {
  game.players.clear();
  const ids =
    game.onlinePlayerIds && game.onlinePlayerIds.length
      ? game.onlinePlayerIds
      : Array.from({ length: game.localPlayerCount }, (_, i) => `p${i + 1}`);

  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    const idx = Math.max(0, parseInt(String(id).replace('p', ''), 10) - 1);
    const spawn = PLAYER_SPAWNS[idx] || PLAYER_SPAWNS[i] || PLAYER_SPAWNS[0];
    const tank = new Tank({
      gx: spawn.gx,
      gy: spawn.gy,
      dir: spawn.dir,
      isPlayer: true,
      id,
      color: spawn.color,
      power: 1,
    });
    tank.shield = 180;
    tank.lives = game.lives;
    tank.local =
      game.netRole === 'local'
        ? true
        : id === game.localPlayerId;
    game.players.set(id, tank);
  }
  game.power = 1;
}

/**
 * Respawn a single player at their slot spawn.
 * @param {string} playerId
 */
export function respawnPlayer(playerId) {
  if (game.lives < 0 || !game.baseAlive) return;
  const idx = parseInt(playerId.replace('p', ''), 10) - 1;
  const spawn = PLAYER_SPAWNS[Math.max(0, idx)] || PLAYER_SPAWNS[0];
  const prev = game.players.get(playerId);
  const power = prev?.power ?? 1;
  const tank = new Tank({
    gx: spawn.gx,
    gy: spawn.gy,
    dir: spawn.dir,
    isPlayer: true,
    id: playerId,
    color: spawn.color,
    power,
  });
  tank.shield = 180;
  tank.applyPower(power);
  tank.local =
    game.netRole === 'local' ? true : playerId === game.localPlayerId;
  game.players.set(playerId, tank);
}

function spawnEnemy() {
  if (game.enemyQueue.length === 0) return;
  const availableSpots = ENEMY_SPAWNS.filter(([sx, sy]) => {
    const all = [...game.players.values(), ...game.enemies];
    for (const t of all) {
      if (!t || !t.alive || t.spawnT > 0) continue;
      if ((t.gx === sx && t.gy === sy) || (t.targetGx === sx && t.targetGy === sy)) {
        return false;
      }
    }
    return true;
  });
  if (availableSpots.length === 0) return;
  const [sx, sy] = availableSpots[Math.floor(Math.random() * availableSpots.length)];
  const type = game.enemyQueue.shift();
  game.enemies.push(
    new Tank({ gx: sx, gy: sy, dir: 2, isPlayer: false, type, id: `e-${game.tick}` })
  );
}

export function nextLevel() {
  game.level++;
  loadLevel();
}

export function togglePause() {
  if (game.state === 'playing') game.state = 'paused';
  else if (game.state === 'paused') game.state = 'playing';
}

/**
 * Finish game-over delay and show menu (ending state only).
 * Must run even when not 'playing' — otherwise we freeze on the last frame.
 */
function updateEnding() {
  game.tick++;
  // Cosmetic: keep particles / shake running during the death pause
  for (const p of game.particles) p.update();
  game.particles = game.particles.filter((p) => p.life > 0);
  if (game.shake > 0) game.shake--;

  if (game.gameOverAt != null && game.tick >= game.gameOverAt) {
    game.state = 'gameover';
    sfx('gameover');
    if (onGameOver) onGameOver();
  }
  if (onUI) onUI();
}

/**
 * One fixed simulation step (60 Hz). Safe to run on server later.
 */
export function fixedUpdate() {
  // After a loss we leave 'playing'; still need ticks to reach the menu.
  if (game.state === 'ending') {
    updateEnding();
    return;
  }
  if (game.state !== 'playing') return;
  if (!game.map || game.map.length === 0) return;

  game.tick++;

  // Enemy spawn
  if (game.enemyQueue.length > 0 && game.enemies.filter((e) => e.alive).length < 4) {
    game.spawnTimer--;
    if (game.spawnTimer <= 0) {
      spawnEnemy();
      game.spawnTimer = Math.max(90, 180 - game.level * 10);
    }
  }

  // Players
  for (const [id, p] of game.players) {
    if (!p.alive && p.spawnT <= 0) continue;
    const input = p.alive ? resolveInput(id, p.local) : null;
    if (p.alive) p.update(game, input);
  }

  // Enemies
  for (const e of game.enemies) {
    if (e.alive) e.update(game, null);
  }

  // Bullets / particles / powerups
  for (const b of game.bullets) if (b.alive) b.update(game);
  for (const p of game.particles) p.update();
  for (const pu of game.powerups) pu.update(game);

  game.enemies = game.enemies.filter((e) => e.alive || e.spawnT > 0);
  game.bullets = game.bullets.filter((b) => b.alive);
  game.particles = game.particles.filter((p) => p.life > 0);
  game.powerups = game.powerups.filter((p) => p.life > 0);

  if (game.shake > 0) game.shake--;

  // Pending respawns
  const still = [];
  for (const pr of game.pendingRespawns) {
    if (game.tick >= pr.at) {
      if (game.lives >= 0 && game.baseAlive) respawnPlayer(pr.playerId);
    } else {
      still.push(pr);
    }
  }
  game.pendingRespawns = still;

  // Lose: base dead or lives exhausted and no one alive
  const anyAlive = [...game.players.values()].some((p) => p.alive);
  const pending = game.pendingRespawns.length > 0;
  if (!game.baseAlive || (game.lives < 0 && !anyAlive && !pending)) {
    if (game.gameOverAt == null) {
      game.gameOverAt = game.tick + 90; // ~1.5s at 60Hz
      game.state = 'ending';
    }
  }

  // Level clear (only while still playing)
  if (
    game.state === 'playing' &&
    game.enemyQueue.length === 0 &&
    game.enemies.filter((e) => e.alive).length === 0
  ) {
    if (game.levelClearAt == null) {
      game.levelClearAt = game.tick + 120;
      showMsg(`关卡 ${game.level + 1} 胜利!`);
    }
  }
  if (game.levelClearAt != null && game.tick >= game.levelClearAt && game.state === 'playing') {
    game.levelClearAt = null;
    nextLevel();
  }

  if (onUI) onUI();
}

/** Accumulator loop helper */
export function createTicker(onTick) {
  let acc = 0;
  let last = performance.now();
  return function tickFrame(now = performance.now()) {
    const dt = Math.min(100, now - last);
    last = now;
    acc += dt;
    let steps = 0;
    while (acc >= TICK_MS && steps < 5) {
      onTick();
      acc -= TICK_MS;
      steps++;
    }
  };
}

export { TICK_MS };
