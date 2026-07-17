/**
 * Serialize / apply game state for host-authoritative multiplayer.
 */

import { Tank, Bullet, Powerup } from './entities.js';
import { game } from './game.js';

function tankSnap(t) {
  return {
    id: t.id,
    isPlayer: t.isPlayer,
    type: t.type,
    color: t.color,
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

function applyTank(t, s) {
  t.x = s.x;
  t.y = s.y;
  t.gx = s.gx;
  t.gy = s.gy;
  t.targetGx = s.targetGx;
  t.targetGy = s.targetGy;
  t.isMoving = s.isMoving;
  t.dir = s.dir;
  t.alive = s.alive;
  t.hp = s.hp;
  t.maxHp = s.maxHp;
  t.shield = s.shield;
  t.spawnT = s.spawnT;
  t.power = s.power;
  t.cooldown = s.cooldown;
  t.speed = s.speed;
  t.bulletSpeed = s.bulletSpeed;
  t.bulletPower = s.bulletPower;
  t.fireRate = s.fireRate;
  t.track = s.track;
  t.color = s.color;
  t.type = s.type;
  t.isPlayer = s.isPlayer;
}

/**
 * Build a network snapshot from current game state (host).
 */
export function buildSnapshot() {
  const players = [];
  for (const p of game.players.values()) {
    players.push(tankSnap(p));
  }
  return {
    tick: game.tick,
    state: game.state,
    level: game.level,
    score: game.score,
    lives: game.lives,
    power: game.power,
    baseAlive: game.baseAlive,
    enemiesKilled: game.enemiesKilled,
    mapSeed: game.mapSeed,
    map: game.map,
    enemyQueueLen: game.enemyQueue.length,
    spawnTimer: game.spawnTimer,
    shake: game.shake,
    players,
    enemies: game.enemies.map(tankSnap),
    bullets: game.bullets.map((b) => ({
      x: b.x,
      y: b.y,
      dx: b.dx,
      dy: b.dy,
      speed: b.speed,
      power: b.power,
      ownerId: b.owner?.id ?? null,
      ownerIsPlayer: !!(b.owner && b.owner.isPlayer),
    })),
    powerups: game.powerups.map((pu) => ({
      x: pu.x,
      y: pu.y,
      type: pu.type,
      life: pu.life,
      bob: pu.bob,
    })),
  };
}

/**
 * Apply host snapshot onto local game (guest).
 * @param {ReturnType<typeof buildSnapshot>} snap
 * @param {string|null} localPlayerId
 */
export function applySnapshot(snap, localPlayerId = null) {
  if (!snap) return;

  game.tick = snap.tick;
  game.state = snap.state;
  game.level = snap.level;
  game.score = snap.score;
  game.lives = snap.lives;
  game.power = snap.power;
  game.baseAlive = snap.baseAlive;
  game.enemiesKilled = snap.enemiesKilled;
  game.mapSeed = snap.mapSeed;
  game.map = snap.map;
  game.spawnTimer = snap.spawnTimer;
  game.shake = snap.shake;
  // guest doesn't need full enemy queue contents
  game.enemyQueue = Array(snap.enemyQueueLen || 0).fill('normal');

  // Players
  const seen = new Set();
  for (const s of snap.players || []) {
    seen.add(s.id);
    let t = game.players.get(s.id);
    if (!t) {
      t = new Tank({
        gx: s.gx,
        gy: s.gy,
        dir: s.dir,
        isPlayer: true,
        id: s.id,
        color: s.color,
        power: s.power || 1,
      });
      game.players.set(s.id, t);
    }
    applyTank(t, s);
    t.local = s.id === localPlayerId;
  }
  for (const id of [...game.players.keys()]) {
    if (!seen.has(id)) game.players.delete(id);
  }

  // Enemies — rebuild list
  game.enemies = (snap.enemies || []).map((s) => {
    const t = new Tank({
      gx: s.gx,
      gy: s.gy,
      dir: s.dir,
      isPlayer: false,
      type: s.type || 'normal',
      id: s.id,
      color: s.color,
    });
    applyTank(t, s);
    return t;
  });

  // Bullets — lightweight rebuild
  const ownerMap = new Map([...game.players.values(), ...game.enemies].map((t) => [t.id, t]));
  game.bullets = (snap.bullets || []).map((s) => {
    const owner =
      ownerMap.get(s.ownerId) ||
      ({
        id: s.ownerId,
        isPlayer: s.ownerIsPlayer,
      });
    const b = new Bullet(s.x, s.y, s.dx, s.dy, s.speed, s.power, owner);
    return b;
  });

  game.powerups = (snap.powerups || []).map((s) => {
    const pu = new Powerup(s.x + 16, s.y + 16, s.type);
    pu.x = s.x;
    pu.y = s.y;
    pu.life = s.life;
    pu.bob = s.bob || 0;
    return pu;
  });

  // Cosmetics stay local / empty on guest
  if (!game.particles) game.particles = [];
}
