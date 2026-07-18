import {
  TS,
  TANK_SIZE,
  BULLET_SIZE,
  OFFSET,
  COLS,
  ROWS,
  W,
  H,
  T,
  POWERUP_TYPES,
  ENEMY_SCORE,
} from './constants.js';
import { sfx } from './audio.js';
import { shade, drawStar, showMsg } from './utils.js';

/** @typedef {import('./input.js').InputState} InputState */

// ─── Tank ───────────────────────────────────────────────────────────────────

export class Tank {
  /**
   * @param {object} opts
   * @param {number} opts.gx
   * @param {number} opts.gy
   * @param {number} [opts.dir]
   * @param {boolean} [opts.isPlayer]
   * @param {string} [opts.type]
   * @param {string} [opts.id]
   * @param {string} [opts.color]
   * @param {number} [opts.power] player fire power level
   */
  constructor({
    gx,
    gy,
    dir = 0,
    isPlayer = false,
    type = 'normal',
    id = null,
    color = null,
    power = 1,
  }) {
    this.id = id;
    this.gx = gx;
    this.gy = gy;
    this.targetGx = gx;
    this.targetGy = gy;
    this.x = gx * TS + OFFSET;
    this.y = gy * TS + OFFSET;
    this.isMoving = false;
    this.dir = dir;
    this.isPlayer = isPlayer;
    this.type = type;
    this.power = power;

    this.speed = isPlayer
      ? 4
      : type === 'fast'
        ? 5
        : type === 'heavy'
          ? 2
          : type === 'armor'
            ? 2.5
            : 3;
    this.hp = isPlayer ? 1 : type === 'armor' ? 2 : type === 'heavy' ? 3 : 1;
    this.maxHp = this.hp;
    this.bulletSpeed = isPlayer ? 4 + power : type === 'fast' ? 5 : 3.5;
    this.bulletPower = isPlayer ? power : 1;
    this.cooldown = 0;
    this.fireRate = isPlayer ? Math.max(10, 22 - power * 3) : type === 'fast' ? 35 : 50;
    this.track = 0;
    this.spawnT = 60;
    this.alive = true;
    this.shield = isPlayer ? 120 : 0;
    this.aiDir = dir;
    this.aiTimer = 0;
    this.aiFireTimer = 0;
    this.color =
      color ||
      (isPlayer
        ? '#ffd86b'
        : type === 'fast'
          ? '#6dd47e'
          : type === 'armor'
            ? '#7fb3ff'
            : type === 'heavy'
              ? '#ff7a4d'
              : '#c8a878');
    this.lives = isPlayer ? 3 : 0;
    this.local = true; // local human; remote later
  }

  get cx() {
    return this.x + TANK_SIZE / 2;
  }
  get cy() {
    return this.y + TANK_SIZE / 2;
  }

  applyPower(power) {
    this.power = power;
    this.bulletSpeed = 4 + power;
    this.bulletPower = power;
    this.fireRate = Math.max(10, 22 - power * 3);
  }

  /**
   * @param {import('./game.js').GameState} game
   * @param {number} nx
   * @param {number} ny
   */
  canMoveTo(game, nx, ny) {
    if (nx < 0 || nx >= COLS || ny < 0 || ny >= ROWS) return false;
    const t = game.map[ny][nx];
    if (
      t === T.BRICK ||
      t === T.STEEL ||
      t === T.WATER ||
      t === T.BASE ||
      t === T.BASE_DEAD
    ) {
      return false;
    }

    const others = [...game.players.values(), ...game.enemies];
    for (const other of others) {
      if (!other || other === this || !other.alive || other.spawnT > 0) continue;
      if (other.targetGx === nx && other.targetGy === ny) return false;
    }
    return true;
  }

  /**
   * @param {import('./game.js').GameState} game
   * @param {InputState|null} input
   */
  update(game, input = null) {
    if (this.spawnT > 0) {
      this.spawnT--;
      return;
    }
    if (this.shield > 0) this.shield--;
    if (this.cooldown > 0) this.cooldown--;

    if (this.isPlayer) this.updatePlayer(game, input || emptyInput());
    else this.updateAI(game);
  }

  /** Step grid movement interpolation */
  stepMove() {
    if (!this.isMoving) return;
    const tx = this.targetGx * TS + OFFSET;
    const ty = this.targetGy * TS + OFFSET;
    const dx = tx - this.x;
    const dy = ty - this.y;
    const dist = Math.abs(dx) + Math.abs(dy);

    if (dist <= this.speed) {
      this.x = tx;
      this.y = ty;
      this.gx = this.targetGx;
      this.gy = this.targetGy;
      this.isMoving = false;
    } else {
      if (dx !== 0) this.x += Math.sign(dx) * this.speed;
      if (dy !== 0) this.y += Math.sign(dy) * this.speed;
      this.track = (this.track + 0.3) % 2;
    }
  }

  /**
   * @param {import('./game.js').GameState} game
   * @param {InputState} input
   */
  updatePlayer(game, input) {
    this.stepMove();

    if (!this.isMoving) {
      let dx = 0;
      let dy = 0;
      let newDir = this.dir;
      if (input.up) {
        dy = -1;
        newDir = 0;
      } else if (input.down) {
        dy = 1;
        newDir = 2;
      } else if (input.left) {
        dx = -1;
        newDir = 3;
      } else if (input.right) {
        dx = 1;
        newDir = 1;
      }

      if (dx !== 0 || dy !== 0) {
        this.dir = newDir;
        const nx = this.gx + dx;
        const ny = this.gy + dy;
        if (this.canMoveTo(game, nx, ny)) {
          this.targetGx = nx;
          this.targetGy = ny;
          this.isMoving = true;
        }
      }
    }

    if (input.fire) this.fire(game);
  }

  /** @param {import('./game.js').GameState} game */
  updateAI(game) {
    this.stepMove();

    if (!this.isMoving) {
      this.aiTimer--;
      if (this.aiTimer <= 0) {
        const r = Math.random();
        let preferredDir = this.dir;
        const target = nearestPlayerTo(game, this.gx, this.gy);
        if (r < 0.5 && target) {
          const pdx = target.gx - this.gx;
          const pdy = target.gy - this.gy;
          if (Math.abs(pdx) > Math.abs(pdy)) preferredDir = pdx > 0 ? 1 : 3;
          else preferredDir = pdy > 0 ? 2 : 0;
        } else if (r < 0.8) {
          const bx = 7;
          const by = 14;
          const pdx = bx - this.gx;
          const pdy = by - this.gy;
          if (Math.abs(pdx) > Math.abs(pdy)) preferredDir = pdx > 0 ? 1 : 3;
          else preferredDir = pdy > 0 ? 2 : 0;
        } else {
          preferredDir = Math.floor(Math.random() * 4);
        }
        this.aiDir = preferredDir;
        this.aiTimer = 2 + Math.floor(Math.random() * 4);
      }

      this.dir = this.aiDir;
      const [dx, dy] = [
        [0, -1],
        [1, 0],
        [0, 1],
        [-1, 0],
      ][this.dir];
      const nx = this.gx + dx;
      const ny = this.gy + dy;

      if (this.canMoveTo(game, nx, ny)) {
        this.targetGx = nx;
        this.targetGy = ny;
        this.isMoving = true;
      } else {
        this.aiTimer = 0;
      }
    }

    this.aiFireTimer--;
    if (this.aiFireTimer <= 0) {
      this.fire(game);
      this.aiFireTimer = this.fireRate + Math.random() * 30;
    }
  }

  /** @param {import('./game.js').GameState} game */
  fire(game) {
    if (this.cooldown > 0 || this.spawnT > 0) return;
    const myBullets = game.bullets.filter((b) => b.owner === this);
    const maxB = this.isPlayer ? (this.power >= 3 ? 2 : 1) : 1;
    if (myBullets.length >= maxB) return;

    const [dx, dy] = [
      [0, -1],
      [1, 0],
      [0, 1],
      [-1, 0],
    ][this.dir];
    game.bullets.push(
      new Bullet(
        this.cx + dx * (TANK_SIZE / 2) - BULLET_SIZE / 2,
        this.cy + dy * (TANK_SIZE / 2) - BULLET_SIZE / 2,
        dx,
        dy,
        this.bulletSpeed,
        this.bulletPower,
        this
      )
    );
    this.cooldown = this.fireRate;
    sfx('shoot');
  }

  draw(ctx) {
    if (!this.alive) return;
    if (this.spawnT > 0) {
      const phase = (60 - this.spawnT) / 60;
      const r = (TANK_SIZE / 2) * (1 + Math.sin(phase * Math.PI * 4) * 0.3);
      ctx.save();
      ctx.translate(this.cx, this.cy);
      ctx.strokeStyle = `rgba(255,255,255,${1 - phase})`;
      ctx.lineWidth = 2;
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.arc(0, 0, r + i * 4, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
      return;
    }

    ctx.save();
    ctx.translate(this.cx, this.cy);
    ctx.rotate((this.dir * Math.PI) / 2);

    ctx.fillStyle = 'rgba(0,0,0,.4)';
    ctx.fillRect(-TANK_SIZE / 2 + 2, -TANK_SIZE / 2 + 3, TANK_SIZE, TANK_SIZE);

    const trackOff = Math.floor(this.track) * 2;
    ctx.fillStyle = '#2a2a2a';
    ctx.fillRect(-TANK_SIZE / 2, -TANK_SIZE / 2, 6, TANK_SIZE);
    ctx.fillRect(TANK_SIZE / 2 - 6, -TANK_SIZE / 2, 6, TANK_SIZE);
    ctx.fillStyle = '#555';
    for (let i = 0; i < 6; i++) {
      const y = (-TANK_SIZE / 2 + (i * 6 + trackOff)) % TANK_SIZE;
      ctx.fillRect(-TANK_SIZE / 2 + 1, y, 4, 3);
      ctx.fillRect(TANK_SIZE / 2 - 5, y, 4, 3);
    }

    const bodyGrad = ctx.createLinearGradient(-TANK_SIZE / 2, 0, TANK_SIZE / 2, 0);
    bodyGrad.addColorStop(0, shade(this.color, -30));
    bodyGrad.addColorStop(0.5, this.color);
    bodyGrad.addColorStop(1, shade(this.color, -30));
    ctx.fillStyle = bodyGrad;
    ctx.fillRect(-TANK_SIZE / 2 + 6, -TANK_SIZE / 2 + 2, TANK_SIZE - 12, TANK_SIZE - 4);

    if (this.isPlayer) {
      ctx.strokeStyle = 'rgba(255,255,255,.85)';
      ctx.lineWidth = 2;
      ctx.strokeRect(-TANK_SIZE / 2 + 6, -TANK_SIZE / 2 + 2, TANK_SIZE - 12, TANK_SIZE - 4);
    }

    ctx.fillStyle = shade(this.color, -10);
    ctx.beginPath();
    ctx.arc(0, 0, TANK_SIZE / 3, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = shade(this.color, 30);
    ctx.beginPath();
    ctx.arc(-2, -2, TANK_SIZE / 5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#333';
    ctx.fillRect(-3, -TANK_SIZE / 2 - 2, 6, TANK_SIZE / 2);
    ctx.fillStyle = '#666';
    ctx.fillRect(-2, -TANK_SIZE / 2 - 2, 4, TANK_SIZE / 2);

    if (this.isPlayer) {
      ctx.save();
      ctx.fillStyle = '#ffffff';
      ctx.shadowColor = this.color;
      ctx.shadowBlur = 6;
      drawStar(ctx, 0, 1, 5, TANK_SIZE / 5, TANK_SIZE / 11);
      ctx.restore();
    } else {
      ctx.save();
      ctx.strokeStyle = '#2a0d0d';
      ctx.lineWidth = 2.5;
      ctx.lineCap = 'round';
      const s = TANK_SIZE / 5;
      ctx.beginPath();
      ctx.moveTo(-s, -s + 1);
      ctx.lineTo(s, s + 1);
      ctx.moveTo(s, -s + 1);
      ctx.lineTo(-s, s + 1);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,80,80,.9)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-s, -s + 1);
      ctx.lineTo(s, s + 1);
      ctx.moveTo(s, -s + 1);
      ctx.lineTo(-s, s + 1);
      ctx.stroke();
      ctx.restore();
    }

    if (!this.isPlayer && this.maxHp > 1) {
      ctx.rotate((-this.dir * Math.PI) / 2);
      ctx.fillStyle = 'rgba(0,0,0,.5)';
      ctx.fillRect(-TANK_SIZE / 2, -TANK_SIZE / 2 - 6, TANK_SIZE, 3);
      ctx.fillStyle = '#ff4444';
      ctx.fillRect(-TANK_SIZE / 2, -TANK_SIZE / 2 - 6, TANK_SIZE * (this.hp / this.maxHp), 3);
    }

    ctx.restore();

    if (this.shield > 0) {
      ctx.save();
      ctx.translate(this.cx, this.cy);
      const alpha =
        (Math.sin(Date.now() / 50) * 0.3 + 0.7) * (this.shield > 20 ? 1 : this.shield / 20);
      ctx.strokeStyle = `rgba(127,179,255,${alpha})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, TANK_SIZE / 2 + 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = `rgba(200,230,255,${alpha * 0.5})`;
      ctx.beginPath();
      ctx.arc(0, 0, TANK_SIZE / 2 + 7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }
}

function emptyInput() {
  return { up: false, down: false, left: false, right: false, fire: false };
}

/** Nearest player to a tank position */
export function nearestPlayerTo(game, gx, gy) {
  let best = null;
  let bestD = Infinity;
  for (const p of game.players.values()) {
    if (!p.alive) continue;
    const d = Math.abs(p.gx - gx) + Math.abs(p.gy - gy);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

// Fix AI to use nearestPlayerTo — patch updateAI via redefinition is messy; fix in Tank class
// I'll update the AI section to use nearestPlayerTo properly by editing the class above.

// ─── Bullet ─────────────────────────────────────────────────────────────────

export class Bullet {
  constructor(x, y, dx, dy, speed, power, owner) {
    this.x = x;
    this.y = y;
    this.dx = dx;
    this.dy = dy;
    this.speed = speed;
    this.power = power;
    this.owner = owner;
    this.alive = true;
    this.trail = [];
  }

  /** @param {import('./game.js').GameState} game */
  update(game) {
    this.trail.push({ x: this.x + BULLET_SIZE / 2, y: this.y + BULLET_SIZE / 2 });
    if (this.trail.length > 5) this.trail.shift();
    this.x += this.dx * this.speed;
    this.y += this.dy * this.speed;
    if (this.x < -BULLET_SIZE || this.x > W || this.y < -BULLET_SIZE || this.y > H) {
      this.alive = false;
      return;
    }

    const minC = Math.floor(this.x / TS);
    const maxC = Math.floor((this.x + BULLET_SIZE - 1) / TS);
    const minR = Math.floor(this.y / TS);
    const maxR = Math.floor((this.y + BULLET_SIZE - 1) / TS);
    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) {
        if (r < 0 || r >= ROWS || c < 0 || c >= COLS) continue;
        const t = game.map[r][c];
        if (t === T.BRICK) {
          game.map[r][c] = T.EMPTY;
          this.alive = false;
          spawnParticles(game, c * TS + TS / 2, r * TS + TS / 2, '#b8663a', 8);
          sfx('hit');
          return;
        }
        if (t === T.STEEL) {
          if (this.power >= 3) {
            game.map[r][c] = T.EMPTY;
            spawnParticles(game, c * TS + TS / 2, r * TS + TS / 2, '#aaaaaa', 10);
          } else {
            spawnParticles(game, c * TS + TS / 2, r * TS + TS / 2, '#888', 4);
          }
          this.alive = false;
          sfx('hit');
          return;
        }
        if (t === T.BASE) {
          game.map[r][c] = T.BASE_DEAD;
          game.baseAlive = false;
          spawnExplosion(game, c * TS + TS / 2, r * TS + TS / 2, true);
          this.alive = false;
          sfx('explode');
          return;
        }
      }
    }

    if (this.owner.isPlayer) {
      // Hit enemies
      for (const e of game.enemies) {
        if (!e.alive || e.spawnT > 0) continue;
        if (hitsTank(this, e)) {
          e.hp -= this.power;
          this.alive = false;
          if (e.hp <= 0) {
            e.alive = false;
            spawnExplosion(game, e.cx, e.cy, true);
            game.score += ENEMY_SCORE[e.type] || 100;
            game.enemiesKilled++;
            if (Math.random() < 0.15) spawnPowerup(game, e.cx, e.cy);
            sfx('explode');
          } else {
            spawnParticles(game, this.x, this.y, '#fff', 4);
            sfx('hit');
          }
          return;
        }
      }
      // No friendly fire in co-op
    } else {
      // Enemy bullet hits any player
      for (const p of game.players.values()) {
        if (!p.alive || p.spawnT > 0) continue;
        if (hitsTank(this, p)) {
          this.alive = false;
          if (p.shield > 0) {
            spawnParticles(game, this.x, this.y, '#7fb3ff', 6);
            sfx('hit');
          } else {
            p.alive = false;
            spawnExplosion(game, p.cx, p.cy, true);
            game.lives--;
            p.lives = Math.max(0, (p.lives || 0) - 1);
            sfx('explode');
            // Shared life pool: respawn only while lives remain
            if (game.lives >= 0) {
              game.pendingRespawns.push({ playerId: p.id, at: game.tick + 90 });
            }
          }
          return;
        }
      }
    }

    for (const other of game.bullets) {
      if (other === this || !other.alive) continue;
      if (other.owner.isPlayer !== this.owner.isPlayer) {
        if (
          Math.abs(this.x - other.x) < BULLET_SIZE &&
          Math.abs(this.y - other.y) < BULLET_SIZE
        ) {
          this.alive = false;
          other.alive = false;
          spawnParticles(game, this.x, this.y, '#fff', 4);
          return;
        }
      }
    }
  }

  draw(ctx) {
    for (let i = 0; i < this.trail.length; i++) {
      const t = this.trail[i];
      const a = i / this.trail.length;
      ctx.fillStyle = `rgba(255,220,120,${a * 0.5})`;
      ctx.beginPath();
      ctx.arc(t.x, t.y, (BULLET_SIZE / 2) * a, 0, Math.PI * 2);
      ctx.fill();
    }
    const grad = ctx.createRadialGradient(
      this.x + BULLET_SIZE / 2,
      this.y + BULLET_SIZE / 2,
      0,
      this.x + BULLET_SIZE / 2,
      this.y + BULLET_SIZE / 2,
      BULLET_SIZE
    );
    grad.addColorStop(0, '#fff');
    grad.addColorStop(0.5, '#ffd86b');
    grad.addColorStop(1, '#ff7a4d');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(this.x + BULLET_SIZE / 2, this.y + BULLET_SIZE / 2, BULLET_SIZE / 2 + 1, 0, Math.PI * 2);
    ctx.fill();
  }
}

function hitsTank(bullet, tank) {
  return (
    bullet.x < tank.x + TANK_SIZE &&
    bullet.x + BULLET_SIZE > tank.x &&
    bullet.y < tank.y + TANK_SIZE &&
    bullet.y + BULLET_SIZE > tank.y
  );
}

// ─── Particles ──────────────────────────────────────────────────────────────

export class Particle {
  constructor(x, y, vx, vy, color, life, size) {
    this.x = x;
    this.y = y;
    this.vx = vx;
    this.vy = vy;
    this.color = color;
    this.life = life;
    this.maxLife = life;
    this.size = size;
  }
  update() {
    this.x += this.vx;
    this.y += this.vy;
    this.vy += 0.15;
    this.vx *= 0.98;
    this.life--;
  }
  draw(ctx) {
    const a = this.life / this.maxLife;
    ctx.globalAlpha = a;
    ctx.fillStyle = this.color;
    ctx.fillRect(this.x - this.size / 2, this.y - this.size / 2, this.size, this.size);
    ctx.globalAlpha = 1;
  }
}

export function spawnParticles(game, x, y, color, count) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = 1 + Math.random() * 3;
    game.particles.push(
      new Particle(x, y, Math.cos(a) * s, Math.sin(a) * s, color, 20 + Math.random() * 20, 2 + Math.random() * 3)
    );
  }
}

export function spawnExplosion(game, x, y, big) {
  game.shake = big ? 15 : 8;
  const count = big ? 40 : 20;
  const colors = ['#fff', '#ffd86b', '#ff9d4d', '#ff4d4d', '#8b2500'];
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = 1 + Math.random() * (big ? 6 : 4);
    const c = colors[Math.floor(Math.random() * colors.length)];
    game.particles.push(
      new Particle(x, y, Math.cos(a) * s, Math.sin(a) * s - 1, c, 30 + Math.random() * 30, 3 + Math.random() * 5)
    );
  }
  game.particles.push({
    x,
    y,
    life: 15,
    maxLife: 15,
    flash: true,
    update() {
      this.life--;
    },
    draw(ctx) {
      const a = this.life / this.maxLife;
      const r = (1 - a) * (big ? 80 : 50) + 20;
      const grad = ctx.createRadialGradient(this.x, this.y, 0, this.x, this.y, r);
      grad.addColorStop(0, `rgba(255,255,255,${a})`);
      grad.addColorStop(0.3, `rgba(255,200,100,${a * 0.7})`);
      grad.addColorStop(1, 'rgba(255,100,50,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(this.x, this.y, r, 0, Math.PI * 2);
      ctx.fill();
    },
  });
}

// ─── Powerups ───────────────────────────────────────────────────────────────

export class Powerup {
  constructor(x, y, type) {
    this.x = x - 16;
    this.y = y - 16;
    this.type = type;
    this.life = 600;
    this.bob = 0;
  }

  /** @param {import('./game.js').GameState} game */
  update(game) {
    this.life--;
    this.bob += 0.1;
    for (const p of game.players.values()) {
      if (
        p.alive &&
        this.x < p.x + TANK_SIZE &&
        this.x + 32 > p.x &&
        this.y < p.y + TANK_SIZE &&
        this.y + 32 > p.y
      ) {
        this.apply(game, p);
        this.life = 0;
        sfx('power');
        return;
      }
    }
  }

  /** @param {import('./game.js').GameState} game @param {Tank} player */
  apply(game, player) {
    if (this.type === 'star') {
      player.power = Math.min(3, player.power + 1);
      player.applyPower(player.power);
      // Shared display power = max among players for UI
      game.power = Math.max(...[...game.players.values()].map((p) => p.power));
      showMsg('火力 +1');
    } else if (this.type === 'shield') {
      player.shield = 600;
      showMsg('护盾');
    } else if (this.type === 'bomb') {
      for (const e of game.enemies) {
        if (e.alive) {
          e.alive = false;
          spawnExplosion(game, e.cx, e.cy, false);
          game.score += 100;
          game.enemiesKilled++;
        }
      }
      showMsg('全灭');
    } else if (this.type === 'life') {
      game.lives++;
      player.lives = (player.lives || 0) + 1;
      showMsg('+1 生命');
    } else if (this.type === 'freeze') {
      for (const e of game.enemies) e.spawnT = Math.max(e.spawnT, 180);
      showMsg('冻结');
    }
  }

  draw(ctx) {
    const yOff = Math.sin(this.bob) * 3;
    const flash = this.life < 120 && Math.floor(this.life / 10) % 2 === 0;
    if (flash) return;
    ctx.save();
    ctx.translate(this.x + 16, this.y + 16 + yOff);
    ctx.fillStyle = 'rgba(255,255,255,.15)';
    ctx.fillRect(-16, -16, 32, 32);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.strokeRect(-16, -16, 32, 32);
    ctx.font = 'bold 18px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const sym = { star: '★', shield: '◆', bomb: '●', life: '♥', freeze: '❄' }[this.type];
    const col = {
      star: '#ffd86b',
      shield: '#7fb3ff',
      bomb: '#ff4444',
      life: '#6dd47e',
      freeze: '#aee',
    }[this.type];
    ctx.fillStyle = col;
    ctx.fillText(sym, 0, 1);
    ctx.restore();
  }
}

export function spawnPowerup(game, x, y) {
  const type = POWERUP_TYPES[Math.floor(Math.random() * POWERUP_TYPES.length)];
  game.powerups.push(new Powerup(x, y, type));
}
