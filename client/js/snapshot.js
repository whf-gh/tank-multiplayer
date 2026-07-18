/**
 * Apply server snapshots onto the local display game state.
 */

import { Tank, Bullet, Powerup } from './entities.js';
import { game } from './game.js';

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
 * @param {object} snap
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
  game.enemyQueue = Array(snap.enemyQueueLen || 0).fill('normal');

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
    t.disconnected = !!s.disconnected;
  }
  for (const id of [...game.players.keys()]) {
    if (!seen.has(id)) game.players.delete(id);
  }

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

  const ownerMap = new Map(
    [...game.players.values(), ...game.enemies].map((t) => [t.id, t])
  );
  game.bullets = (snap.bullets || []).map((s) => {
    const owner =
      ownerMap.get(s.ownerId) || {
        id: s.ownerId,
        isPlayer: s.ownerIsPlayer,
      };
    return new Bullet(s.x, s.y, s.dx, s.dy, s.speed, s.power, owner);
  });

  game.powerups = (snap.powerups || []).map((s) => {
    const pu = new Powerup(s.x + 16, s.y + 16, s.type);
    pu.x = s.x;
    pu.y = s.y;
    pu.life = s.life;
    pu.bob = s.bob || 0;
    return pu;
  });

  if (!game.particles) game.particles = [];
}
