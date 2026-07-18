import { W, H, TS, ROWS, COLS, T } from './constants.js';
import { game } from './game.js';

/**
 * @param {CanvasRenderingContext2D} ctx
 */
export function render(ctx) {
  ctx.save();
  if (game.shake > 0) {
    ctx.translate((Math.random() - 0.5) * game.shake, (Math.random() - 0.5) * game.shake);
  }

  ctx.fillStyle = '#0d1117';
  ctx.fillRect(0, 0, W, H);

  if (!game.map || game.map.length === 0) {
    ctx.restore();
    return;
  }

  ctx.fillStyle = '#131823';
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if ((r + c) % 2 === 0) ctx.fillRect(c * TS, r * TS, TS, TS);
    }
  }

  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (game.map[r][c] !== T.EMPTY && game.map[r][c] !== T.TREE) {
        drawTile(ctx, c, r);
      }
    }
  }

  for (const pu of game.powerups) pu.draw(ctx);

  for (const p of game.players.values()) {
    if (p.alive || p.spawnT > 0) p.draw(ctx);
  }
  // Mark disconnected (frozen) players.
  for (const p of game.players.values()) {
    if (p.disconnected && (p.alive || p.spawnT > 0)) {
      ctx.save();
      ctx.fillStyle = 'rgba(120,30,30,.45)';
      ctx.fillRect(p.x, p.y, 34, 34);
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('掉线', p.x + 17, p.y + 21);
      ctx.restore();
    }
  }
  for (const e of game.enemies) e.draw(ctx);

  drawTrees(ctx);

  for (const b of game.bullets) b.draw(ctx);
  for (const p of game.particles) p.draw(ctx);

  if (game.state === 'paused' && game.baseAlive && game.lives >= 0) {
    ctx.fillStyle = 'rgba(0,0,0,.6)';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 48px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('PAUSED', W / 2, H / 2);
    ctx.font = '16px sans-serif';
    ctx.fillText('按 P 继续', W / 2, H / 2 + 40);
  }

  ctx.restore();
}

function drawTile(ctx, c, r) {
  const x = c * TS;
  const y = r * TS;
  const t = game.map[r][c];
  if (t === T.BRICK) {
    ctx.fillStyle = '#8b4a2b';
    ctx.fillRect(x, y, TS, TS);
    ctx.fillStyle = '#5a2e1a';
    for (let i = 1; i < 4; i++) {
      ctx.fillRect(x, y + (i * TS) / 4 - 1, TS, 2);
    }
    ctx.fillRect(x + TS / 2 - 1, y, 2, TS / 4);
    ctx.fillRect(x + TS / 4 - 1, y + TS / 4, 2, TS / 4);
    ctx.fillRect(x + (3 * TS) / 4 - 1, y + TS / 4, 2, TS / 4);
    ctx.fillRect(x + TS / 2 - 1, y + TS / 2, 2, TS / 4);
    ctx.fillRect(x + TS / 4 - 1, y + (3 * TS) / 4, 2, TS / 4);
    ctx.fillRect(x + (3 * TS) / 4 - 1, y + (3 * TS) / 4, 2, TS / 4);
  } else if (t === T.STEEL) {
    const grad = ctx.createLinearGradient(x, y, x + TS, y + TS);
    grad.addColorStop(0, '#aab');
    grad.addColorStop(0.5, '#eee');
    grad.addColorStop(1, '#778');
    ctx.fillStyle = grad;
    ctx.fillRect(x + 1, y + 1, TS - 2, TS - 2);
    ctx.fillStyle = '#556';
    ctx.fillRect(x + 4, y + 4, 3, 3);
    ctx.fillRect(x + TS - 7, y + 4, 3, 3);
    ctx.fillRect(x + 4, y + TS - 7, 3, 3);
    ctx.fillRect(x + TS - 7, y + TS - 7, 3, 3);
    ctx.strokeStyle = '#333';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 1, y + 1, TS - 2, TS - 2);
  } else if (t === T.WATER) {
    ctx.fillStyle = '#1a4a7a';
    ctx.fillRect(x, y, TS, TS);
    ctx.fillStyle = '#3a7ab8';
    const wave = Math.sin(Date.now() / 400 + c + r) * 2;
    for (let i = 0; i < 3; i++) {
      ctx.fillRect(x + 4, y + 8 + i * 10 + wave, TS - 8, 2);
    }
    ctx.fillStyle = '#5a9ad8';
    ctx.fillRect(x + 8, y + 12 + wave, 8, 1);
    ctx.fillRect(x + 20, y + 22 - wave, 10, 1);
  } else if (t === T.ICE) {
    const grad = ctx.createLinearGradient(x, y, x + TS, y + TS);
    grad.addColorStop(0, '#c8e8f8');
    grad.addColorStop(1, '#88c0e0');
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, TS, TS);
    ctx.strokeStyle = 'rgba(255,255,255,.6)';
    ctx.beginPath();
    ctx.moveTo(x + 5, y + 5);
    ctx.lineTo(x + 15, y + 10);
    ctx.moveTo(x + 25, y + 20);
    ctx.lineTo(x + 35, y + 28);
    ctx.stroke();
  } else if (t === T.BASE) {
    ctx.fillStyle = '#1a1a1a';
    ctx.fillRect(x, y, TS, TS);
    ctx.fillStyle = '#ffd86b';
    ctx.beginPath();
    ctx.moveTo(x + TS / 2, y + 4);
    ctx.lineTo(x + TS - 6, y + TS / 2);
    ctx.lineTo(x + TS / 2, y + TS - 4);
    ctx.lineTo(x + 6, y + TS / 2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ff7a4d';
    ctx.beginPath();
    ctx.arc(x + TS / 2, y + TS / 2, 6, 0, Math.PI * 2);
    ctx.fill();
  } else if (t === T.BASE_DEAD) {
    ctx.fillStyle = '#2a1a1a';
    ctx.fillRect(x, y, TS, TS);
    ctx.strokeStyle = '#666';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x + 4, y + 4);
    ctx.lineTo(x + TS - 4, y + TS - 4);
    ctx.moveTo(x + TS - 4, y + 4);
    ctx.lineTo(x + 4, y + TS - 4);
    ctx.stroke();
  }
}

function drawTrees(ctx) {
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (game.map[r][c] === T.TREE) {
        const x = c * TS;
        const y = r * TS;
        ctx.fillStyle = '#1a3a1a';
        ctx.fillRect(x, y, TS, TS);
        ctx.fillStyle = '#2d5a2d';
        for (let i = 0; i < 4; i++) {
          for (let j = 0; j < 4; j++) {
            if ((i + j) % 2 === 0) {
              ctx.beginPath();
              ctx.arc(x + i * 10 + 5, y + j * 10 + 5, 6, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }
        ctx.fillStyle = '#4a8a4a';
        ctx.beginPath();
        ctx.arc(x + 10, y + 10, 3, 0, Math.PI * 2);
        ctx.arc(x + 28, y + 20, 3, 0, Math.PI * 2);
        ctx.arc(x + 18, y + 30, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}
