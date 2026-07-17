import { W, H } from './constants.js';
import {
  game,
  startGame,
  fixedUpdate,
  createTicker,
  setGameCallbacks,
  togglePause,
} from './game.js';
import { render } from './render.js';
import { initInput, onAction } from './input.js';
import { ensureAudio, toggleMute } from './audio.js';

const CVS = document.getElementById('game');
const CTX = CVS.getContext('2d');
CVS.width = W;
CVS.height = H;

const overlay = document.getElementById('overlay');
const startBtn = document.getElementById('startBtn');
const playerCountSelect = document.getElementById('playerCount');

function updateUI() {
  const el = (id) => document.getElementById(id);
  if (!el('sLevel')) return;
  el('sLevel').textContent = String(game.level + 1);
  el('sScore').textContent = String(game.score);
  el('sEnemy').textContent = String(
    game.enemyQueue.length + game.enemies.filter((e) => e.alive).length
  );

  const lives = el('lives');
  lives.innerHTML = '';
  for (let i = 0; i < Math.max(0, game.lives); i++) {
    const d = document.createElement('div');
    d.className = 'life';
    lives.appendChild(d);
  }

  // Power / shield: show primary local player (p1), note p2 in multi
  const p1 = game.players.get('p1');
  const p2 = game.players.get('p2');
  const maxPower = Math.max(1, ...[...game.players.values()].map((p) => p.power || 1));
  el('sPower').textContent = '★'.repeat(maxPower);

  let shieldText = '-';
  if (p1 && p1.shield > 0) shieldText = `P1 ${Math.ceil(p1.shield / 60)}s`;
  if (p2 && p2.shield > 0) {
    shieldText =
      shieldText === '-'
        ? `P2 ${Math.ceil(p2.shield / 60)}s`
        : `${shieldText} · P2 ${Math.ceil(p2.shield / 60)}s`;
  }
  el('sShield').textContent = shieldText;

  const playersEl = el('sPlayers');
  if (playersEl) {
    playersEl.textContent = String(game.localPlayerCount);
  }

  const seedEl = el('sSeed');
  if (seedEl) seedEl.textContent = game.mapSeed ? String(game.mapSeed) : '-';
}

function showMenu(html) {
  overlay.innerHTML = html;
  overlay.classList.remove('hidden');
  bindMenuButtons();
}

function defaultMenu() {
  showMenu(`
    <h1>坦克大战</h1>
    <p class="sub">TANK BATTLE · LOCAL CO-OP</p>
    <p>消灭所有敌方坦克，保卫基地（鹰徽）</p>
    <p>收集道具增强火力 · 本地 1–2 人合作</p>
    <label class="mode-label">人数
      <select id="playerCount">
        <option value="1">1 人 (WASD / 方向键)</option>
        <option value="2">2 人本地合作</option>
      </select>
    </label>
    <button class="btn" id="startBtn">开 始 游 戏</button>
    <p style="margin-top:16px; font-size:12px; color:#6a7a95; line-height:1.6;">
      P1: <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 移动 · <kbd>J</kbd>/<kbd>空格</kbd> 射击<br>
      P2: <kbd>↑↓←→</kbd> 移动 · <kbd>Enter</kbd> 射击<br>
      <kbd>P</kbd> 暂停 · <kbd>M</kbd> 静音
    </p>
  `);
}

function bindMenuButtons() {
  const btn = document.getElementById('startBtn');
  if (btn) {
    btn.addEventListener('click', () => {
      ensureAudio();
      const sel = document.getElementById('playerCount');
      const count = sel ? parseInt(sel.value, 10) : 1;
      startGame({ playerCount: count });
      overlay.classList.add('hidden');
    });
  }
}

function onGameOver() {
  showMenu(`
    <h1>GAME OVER</h1>
    <p class="sub">最终得分: ${game.score}</p>
    <p>到达关卡 ${game.level + 1} · 消灭敌人 ${game.enemiesKilled}</p>
    <p style="font-size:12px;color:#6a7a95;">地图种子: ${game.mapSeed}</p>
    <label class="mode-label">人数
      <select id="playerCount">
        <option value="1" ${game.localPlayerCount === 1 ? 'selected' : ''}>1 人</option>
        <option value="2" ${game.localPlayerCount === 2 ? 'selected' : ''}>2 人本地合作</option>
      </select>
    </label>
    <button class="btn" id="startBtn">再来一次</button>
  `);
}

setGameCallbacks({ onGameOver, onUI: updateUI });
initInput();
onAction((action) => {
  if (action === 'togglePause') togglePause();
  if (action === 'toggleMute') toggleMute();
});

// Initial menu may already be in HTML; rebind
if (startBtn) {
  startBtn.addEventListener('click', () => {
    ensureAudio();
    const sel = document.getElementById('playerCount');
    const count = sel ? parseInt(sel.value, 10) : 1;
    startGame({ playerCount: count });
    overlay.classList.add('hidden');
  });
}

const runSim = createTicker(fixedUpdate);

function loop(now) {
  try {
    runSim(now);
    render(CTX);
  } catch (e) {
    console.error('Loop error:', e);
  }
  requestAnimationFrame(loop);
}

requestAnimationFrame(loop);
