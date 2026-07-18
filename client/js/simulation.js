/**
 * Instance-based tank battle simulation.
 * Safe for Node (server) and browser. No DOM / keyboard dependencies.
 */

import { PLAYER_SPAWNS, ENEMY_SPAWNS, TICK_MS } from './constants.js';
import { generateRandomMap } from './map.js';
import { randomSeed } from './rng.js';
import { Tank } from './entities.js';
import { sfx } from './audio.js';

function emptyInput() {
  return { up: false, down: false, left: false, right: false, fire: false };
}

/** @returns {import('./game.js').GameState} */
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
    onlinePlayerIds: null,
    localPlayerId: null,
    netRole: 'local',
  };
}

function tankSnap(t) {
  return {
    id: t.id,
    isPlayer: t.isPlayer,
    type: t.type,
    color: t.color,
    disconnected: false,
    x: t.x,
    y: t.y,
    gx: t.gx,
    gy: t.gy,
    targetGx: t.targetGx,
    targetGy: t.targetGy,
    isMoving: t.isMoving,
    dir: t.dir,
    alive: t.alive,
    hp: t.hp,
    maxHp: t.maxHp,
    shield: t.shield,
    spawnT: t.spawnT,
    power: t.power,
    cooldown: t.cooldown,
    speed: t.speed,
    bulletSpeed: t.bulletSpeed,
    bulletPower: t.bulletPower,
    fireRate: t.fireRate,
    track: t.track,
  };
}

export class Simulation {
  constructor() {
    this.g = createGameState();
    /** @type {Map<string, {up:boolean,down:boolean,left:boolean,right:boolean,fire:boolean}>} */
    this.inputs = new Map();
    /** playerIds currently disconnected (frozen) — server-only concept */
    this.disconnected = new Set();
    /** @type {{ onGameOver?: Function, onMsg?: Function, onUI?: Function }} */
    this.hooks = {};
  }

  get state() {
    return this.g;
  }

  setHooks(hooks = {}) {
    this.hooks = { ...this.hooks, ...hooks };
  }

  /** Mark a player disconnected (tank frozen, no input, no respawn). */
  setConnected(playerId, connected) {
    if (!playerId) return;
    if (connected) this.disconnected.delete(playerId);
    else this.disconnected.add(playerId);
    this.inputs.delete(playerId);
  }

  /**
   * @param {string} playerId
   * @param {object} input
   */
  setInput(playerId, input) {
    if (!playerId) return;
    this.inputs.set(playerId, {
      up: !!input.up,
      down: !!input.down,
      left: !!input.left,
      right: !!input.right,
      fire: !!input.fire,
    });
  }

  clearInputs() {
    this.inputs.clear();
  }

  getInput(playerId) {
    return this.inputs.get(playerId) || emptyInput();
  }

  /**
   * @param {{
   *   mapSeed?: number,
   *   playerIds?: string[],
   *   playerCount?: number,
   * }} opts
   */
  startMatch(opts = {}) {
    const g = this.g;
    g.onlinePlayerIds = opts.playerIds || null;
    const playerCount = g.onlinePlayerIds
      ? g.onlinePlayerIds.length
      : Math.min(4, Math.max(1, opts.playerCount ?? 1));
    g.localPlayerCount = playerCount;
    g.netRole = 'server';
    g.localPlayerId = null;
    this.clearInputs();

    g.level = 0;
    g.score = 0;
    g.lives = 3 + (playerCount - 1);
    g.power = 1;
    g.gameOverAt = null;
    g.levelClearAt = null;
    g.mapSeed = opts.mapSeed ?? randomSeed();
    this.loadLevel();
  }

  loadLevel() {
    const g = this.g;
    const seed = (g.mapSeed + g.level * 7919) >>> 0;
    g.map = generateRandomMap(seed);
    g.enemies = [];
    g.bullets = [];
    g.particles = [];
    g.powerups = [];
    g.baseAlive = true;
    g.enemiesKilled = 0;
    g.pendingRespawns = [];
    g.levelClearAt = null;
    g.tick = 0;

    const enemyCount = Math.min(20, 8 + Math.floor(g.level / 2) * 2);
    g.spawnTimer = Math.max(90, 180 - g.level * 10);

    const types = [];
    for (let i = 0; i < enemyCount; i++) {
      const r = Math.random();
      if (g.level < 3) types.push(r < 0.7 ? 'normal' : 'fast');
      else if (g.level < 6)
        types.push(r < 0.4 ? 'normal' : r < 0.7 ? 'fast' : 'armor');
      else
        types.push(
          r < 0.2 ? 'normal' : r < 0.5 ? 'fast' : r < 0.8 ? 'armor' : 'heavy'
        );
    }
    g.enemyQueue = types.sort(() => Math.random() - 0.5);
    g.enemiesToSpawn = g.enemyQueue.length;

    this.spawnPlayers();
    g.state = 'playing';
    this.hooks.onMsg?.(`关卡 ${g.level + 1}`);
    this.hooks.onUI?.();
  }

  spawnPlayers() {
    const g = this.g;
    g.players.clear();
    const ids =
      g.onlinePlayerIds && g.onlinePlayerIds.length
        ? g.onlinePlayerIds
        : Array.from({ length: g.localPlayerCount }, (_, i) => `p${i + 1}`);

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
      tank.lives = g.lives;
      tank.local = false;
      g.players.set(id, tank);
    }
    g.power = 1;
  }

  respawnPlayer(playerId) {
    const g = this.g;
    if (g.lives < 0 || !g.baseAlive) return;
    const idx = parseInt(playerId.replace('p', ''), 10) - 1;
    const spawn = PLAYER_SPAWNS[Math.max(0, idx)] || PLAYER_SPAWNS[0];
    const prev = g.players.get(playerId);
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
    tank.local = false;
    g.players.set(playerId, tank);
    this.disconnected.delete(playerId);
  }

  spawnEnemy() {
    const g = this.g;
    if (g.enemyQueue.length === 0) return;
    const availableSpots = ENEMY_SPAWNS.filter(([sx, sy]) => {
      const all = [...g.players.values(), ...g.enemies];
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
    const type = g.enemyQueue.shift();
    g.enemies.push(
      new Tank({ gx: sx, gy: sy, dir: 2, isPlayer: false, type, id: `e-${g.tick}` })
    );
  }

  nextLevel() {
    this.g.level++;
    this.loadLevel();
  }

  updateEnding() {
    const g = this.g;
    g.tick++;
    for (const p of g.particles) p.update();
    g.particles = g.particles.filter((p) => p.life > 0);
    if (g.shake > 0) g.shake--;

    if (g.gameOverAt != null && g.tick >= g.gameOverAt) {
      g.state = 'gameover';
      sfx('gameover');
      this.hooks.onGameOver?.();
    }
    this.hooks.onUI?.();
  }

  /** One fixed simulation step (60 Hz). */
  fixedUpdate() {
    const g = this.g;
    if (g.state === 'ending') {
      this.updateEnding();
      return;
    }
    if (g.state !== 'playing') return;
    if (!g.map || g.map.length === 0) return;

    g.tick++;

    if (g.enemyQueue.length > 0 && g.enemies.filter((e) => e.alive).length < 4) {
      g.spawnTimer--;
      if (g.spawnTimer <= 0) {
        this.spawnEnemy();
        g.spawnTimer = Math.max(90, 180 - g.level * 10);
      }
    }

    for (const [id, p] of g.players) {
      if (this.disconnected.has(id)) continue; // frozen; no update/respawn
      if (!p.alive && p.spawnT <= 0) continue;
      if (p.alive) p.update(g, this.getInput(id));
    }

    for (const e of g.enemies) {
      if (e.alive) e.update(g, null);
    }

    for (const b of g.bullets) if (b.alive) b.update(g);
    for (const p of g.particles) p.update();
    for (const pu of g.powerups) pu.update(g);

    g.enemies = g.enemies.filter((e) => e.alive || e.spawnT > 0);
    g.bullets = g.bullets.filter((b) => b.alive);
    g.particles = g.particles.filter((p) => p.life > 0);
    g.powerups = g.powerups.filter((p) => p.life > 0);

    if (g.shake > 0) g.shake--;

    const still = [];
    for (const pr of g.pendingRespawns) {
      if (g.tick >= pr.at) {
        if (this.disconnected.has(pr.playerId)) {
          // Player still gone — drop the respawn; tank stays frozen.
          still.push(pr); // keep retrying until they reconnect or lives hit 0
          continue;
        }
        if (g.lives >= 0 && g.baseAlive) this.respawnPlayer(pr.playerId);
      } else {
        still.push(pr);
      }
    }
    g.pendingRespawns = still;

    const anyAlive = [...g.players.values()].some((p) => p.alive);
    const pending = g.pendingRespawns.length > 0;
    if (!g.baseAlive || (g.lives < 0 && !anyAlive && !pending)) {
      if (g.gameOverAt == null) {
        g.gameOverAt = g.tick + 90;
        g.state = 'ending';
      }
    }

    if (
      g.state === 'playing' &&
      g.enemyQueue.length === 0 &&
      g.enemies.filter((e) => e.alive).length === 0
    ) {
      if (g.levelClearAt == null) {
        g.levelClearAt = g.tick + 120;
        this.hooks.onMsg?.(`关卡 ${g.level + 1} 胜利!`);
      }
    }
    if (g.levelClearAt != null && g.tick >= g.levelClearAt && g.state === 'playing') {
      g.levelClearAt = null;
      this.nextLevel();
    }

    this.hooks.onUI?.();
  }

  /** Network snapshot (no particles — cosmetic). */
  buildSnapshot() {
    const g = this.g;
    return {
      tick: g.tick,
      state: g.state,
      level: g.level,
      score: g.score,
      lives: g.lives,
      power: g.power,
      baseAlive: g.baseAlive,
      enemiesKilled: g.enemiesKilled,
      mapSeed: g.mapSeed,
      map: g.map,
      enemyQueueLen: g.enemyQueue.length,
      spawnTimer: g.spawnTimer,
      shake: g.shake,
      players: [...g.players.values()].map((t) => {
        const s = tankSnap(t);
        s.disconnected = this.disconnected.has(t.id);
        return s;
      }),
      enemies: g.enemies.map(tankSnap),
      bullets: g.bullets.map((b) => ({
        x: b.x,
        y: b.y,
        dx: b.dx,
        dy: b.dy,
        speed: b.speed,
        power: b.power,
        ownerId: b.owner?.id ?? null,
        ownerIsPlayer: !!(b.owner && b.owner.isPlayer),
      })),
      powerups: g.powerups.map((pu) => ({
        x: pu.x,
        y: pu.y,
        type: pu.type,
        life: pu.life,
        bob: pu.bob,
      })),
    };
  }
}

export function createTicker(onTick, nowFn = () => performance.now()) {
  let acc = 0;
  let last = nowFn();
  return function tickFrame(now = nowFn()) {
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
