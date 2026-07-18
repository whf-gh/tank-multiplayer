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
import {
  initInput,
  onAction,
  getLocalHumanInput,
  clearAllRemoteInputs,
  setOnlineLocalId,
} from './input.js';
import { ensureAudio, toggleMute } from './audio.js';
import { NetClient } from './net.js';
import { applySnapshot } from './snapshot.js';

const CVS = document.getElementById('game');
const CTX = CVS.getContext('2d');
CVS.width = W;
CVS.height = H;

const overlay = document.getElementById('overlay');

/** @type {NetClient|null} */
let net = null;
/** @type {any} */
let lobbyRoom = null;
let myReady = false;
let lastInputSend = 0;
let gameOverShown = false;
let myToken = null;
let myName = 'Player';
let disconnectOverlayShown = false;
let reconnectTimer = null;
let wokeNoticeShown = false;

function el(id) {
  return document.getElementById(id);
}

function updateUI() {
  if (!el('sLevel')) return;
  el('sLevel').textContent = String(game.level + 1);
  el('sScore').textContent = String(game.score);
  el('sEnemy').textContent = String(
    (game.enemyQueue?.length || 0) + game.enemies.filter((e) => e.alive).length
  );

  const lives = el('lives');
  lives.innerHTML = '';
  for (let i = 0; i < Math.max(0, game.lives); i++) {
    const d = document.createElement('div');
    d.className = 'life';
    lives.appendChild(d);
  }

  const powers = [...game.players.values()].map((p) => p.power || 1);
  const maxPower = powers.length ? Math.max(1, ...powers) : 1;
  el('sPower').textContent = '★'.repeat(maxPower);

  let shieldText = '-';
  for (const p of game.players.values()) {
    if (p.shield > 0) {
      const bit = `${p.id} ${Math.ceil(p.shield / 60)}s`;
      shieldText = shieldText === '-' ? bit : `${shieldText} · ${bit}`;
    }
  }
  el('sShield').textContent = shieldText;

  if (el('sPlayers')) el('sPlayers').textContent = String(game.players.size || game.localPlayerCount);
  if (el('sSeed')) el('sSeed').textContent = game.mapSeed ? String(game.mapSeed) : '-';
  if (el('sRole')) {
    const role = game.netRole === 'online' ? '联机' : '本地';
    el('sRole').textContent = role;
  }
}

function showMenu(html) {
  overlay.innerHTML = html;
  overlay.classList.remove('hidden');
  bindMenuButtons();
}

function hideOverlay() {
  overlay.classList.add('hidden');
}

function defaultMenu() {
  showMenu(`
    <h1>坦克大战</h1>
    <p class="sub">TANK BATTLE</p>
    <p>消灭敌方坦克，保卫基地 · 支持本地 / 联机合作</p>
    <div class="menu-actions">
      <button class="btn" id="btnLocal">本地游戏</button>
      <button class="btn btn-alt" id="btnOnline">联机房间</button>
    </div>
    <p class="hint">
      本地: 1–2 人同键盘 · 联机: 房号邀请好友（服务器权威同步）
    </p>
  `);
}

function localMenu() {
  showMenu(`
    <h1>本地游戏</h1>
    <p class="sub">LOCAL CO-OP</p>
    <label class="mode-label">人数
      <select id="playerCount">
        <option value="1">1 人 (WASD / 方向键)</option>
        <option value="2">2 人本地合作</option>
      </select>
    </label>
    <button class="btn" id="startBtn">开 始 游 戏</button>
    <button class="btn btn-ghost" id="btnBack">返回</button>
    <p class="hint">
      P1: <kbd>WASD</kbd> + <kbd>J</kbd> · P2: <kbd>方向键</kbd> + <kbd>Enter</kbd><br>
      <kbd>P</kbd> 暂停 · <kbd>M</kbd> 静音
    </p>
  `);
}

function onlineMenu(status = '') {
  const prefilled = (new URLSearchParams(location.search).get('name') || '').trim();
  showMenu(`
    <h1>联机房间</h1>
    <p class="sub">ONLINE LOBBY</p>
    <label class="mode-label">昵称
      <input id="playerName" class="text-input" maxlength="16" value="${escapeHtml(
        prefilled || myName || 'Player'
      )}" placeholder="昵称" />
    </label>
    <div class="menu-actions row">
      <button class="btn" id="btnCreate">创建房间</button>
      <button class="btn btn-alt" id="btnJoin">加入房间</button>
    </div>
    <button class="btn btn-ghost" id="btnBack">返回</button>
    <p class="status-line" id="netStatus">${status || '将连接当前服务器 WebSocket'}</p>
  `);
}

function joinMenu(status = '', presetCode = '') {
  const preset = presetCode || (new URLSearchParams(location.search).get('room') || '').trim().toUpperCase();
  showMenu(`
    <h1>加入房间</h1>
    <p class="sub">JOIN ROOM</p>
    <label class="mode-label">昵称
      <input id="playerName" class="text-input" maxlength="16" value="${escapeHtml(
        document.getElementById('playerName')?.value?.trim() || myName || 'Player'
      )}" placeholder="昵称" />
    </label>
    <label class="mode-label">房间号（创建后显示的 4 位代码）
      <input id="roomCode" class="text-input" maxlength="6" value="${escapeHtml(preset)}" placeholder="例如 AB12" style="text-transform:uppercase" />
    </label>
    <div class="menu-actions row">
      <button class="btn" id="btnDoJoin">加入</button>
      <button class="btn btn-ghost" id="btnJoinBack">返回</button>
    </div>
    <p class="status-line" id="netStatus">${status || '把房主分享的房间号填在这里'}</p>
  `);
}

function lobbyView(room) {
  lobbyRoom = room;
  const me = room.players.find((p) => p.id === net?.clientId);
  const isHost = me?.isHost;
  const list = room.players
    .map(
      (p) =>
        `<li class="${p.isHost ? 'host' : ''}">${escapeHtml(p.name)}
          <span>${p.playerId}${p.ready ? ' · 已准备' : ''}${
          p.isHost ? ' · 房主' : ''
        }${p.connected === false ? ' · 离线' : ''}</span></li>`
    )
    .join('');

  const inviteUrl = `${location.origin}${location.pathname}?room=${room.code}`;

  showMenu(`
    <h1>房间 ${room.code}</h1>
    <p class="sub">分享房间号给好友</p>
    <ul class="player-list">${list}</ul>
    <p class="status-line">阶段: ${room.phase} · 种子: ${room.mapSeed}</p>
    <div class="menu-actions row">
      <button class="btn" id="btnReady">${myReady ? '取消准备' : '准备'}</button>
      ${
        isHost
          ? `<button class="btn btn-alt" id="btnStart">开始游戏</button>
             <button class="btn btn-ghost" id="btnForceStart" title="无需全员准备">强制开始</button>`
          : ''
      }
    </div>
    <div class="menu-actions row">
      <button class="btn btn-ghost" id="btnCopyCode" title="复制邀请链接">复制房间号</button>
    </div>
    <button class="btn btn-ghost" id="btnLeaveLobby">离开房间</button>
    <p class="hint">全员准备后由房主开始 · 邀请链接: <code>${escapeHtml(inviteUrl)}</code></p>
  `);

  el('btnCopyCode')?.addEventListener('click', () => {
    const text = room.code;
    navigator.clipboard?.writeText(text).then(
      () => {
        const b = el('btnCopyCode');
        if (b) b.textContent = '已复制!';
      },
      () => {}
    );
  });
}

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function gameOverMenu(extra = '') {
  gameOverShown = true;
  showMenu(`
    <h1>GAME OVER</h1>
    <p class="sub">最终得分: ${game.score}</p>
    <p>到达关卡 ${game.level + 1} · 消灭敌人 ${game.enemiesKilled}</p>
    <p class="hint">地图种子: ${game.mapSeed}${extra}</p>
    <div class="menu-actions">
      <button class="btn" id="btnMenu">返回主菜单</button>
    </div>
  `);
  resetNetPlay();
}

function resetNetPlay() {
  game.netRole = 'local';
  game.onlinePlayerIds = null;
  game.localPlayerId = null;
  setOnlineLocalId(null);
  clearAllRemoteInputs();
  myReady = false;
  lobbyRoom = null;
  hideDisconnectOverlay();
  clearToken();
}

async function ensureNet() {
  if (net?.connected) return net;
  net = new NetClient();
  // Free host may cold-start — surface a "waking server" notice.
  const wakeTimer = setTimeout(() => {
    if (!net?.connected) {
      const st = el('netStatus');
      if (st && !st.textContent.includes('连接中')) st.textContent = '正在唤醒服务器…';
      else if (st) st.textContent = '正在唤醒服务器…';
    }
  }, 1500);
  const wakeClear = () => clearTimeout(wakeTimer);
  await net.connect(NetClient.defaultUrl(), {
    onWelcome: () => {
      wakeClear();
      // If we have a saved token and were mid-session, attempt reconnect.
      const saved = loadToken();
      if (saved && pendingReconnect) {
        pendingReconnect = false;
        net.reconnect(saved.token, myName);
      }
    },
    onRoom: (msg) => {
      if (msg.token) saveToken(msg.token, msg.code);
      lobbyRoom = msg;
      if (msg.reconnected) {
        // We re-joined — refresh local id mapping from roster.
        afterReconnect(msg);
        return;
      }
      if (game.netRole === 'local' || game.state === 'menu' || game.state === 'gameover' || (overlay && !overlay.classList.contains('hidden'))) {
        // only refresh lobby UI when not mid-play render
        if (game.state !== 'playing' && game.state !== 'ending') {
          lobbyView(msg);
        }
      }
    },
    onStart: (msg) => onMatchStart(msg),
    onState: (msg) => {
      if (game.netRole !== 'online') return;
      applySnapshot(msg.snapshot, game.localPlayerId);
      updateUI();
      if (msg.snapshot?.state === 'gameover' && !gameOverShown) {
        gameOverMenu(' · 联机');
      }
    },
    onEnded: (msg) => {
      clearReconnectTimer();
      if (gameOverShown) return;
      if (msg.reason === 'gameover') {
        gameOverMenu(' · 联机');
      } else {
        showMenu(`
          <h1>对局结束</h1>
          <p class="sub">${escapeHtml(msg.message || msg.reason || '')}</p>
          <button class="btn" id="btnMenu">返回主菜单</button>
        `);
        resetNetPlay();
      }
    },
    onError: (msg) => {
      const st = el('netStatus');
      if (st) st.textContent = msg.message || '错误';
      else if (game.netRole !== 'online') alert(msg.message || '错误');
      // Re-show the online form so a typo/space in the code can be corrected.
      if (game.netRole !== 'online' && !gameOverlayBlocked()) onlineMenu(msg.message || '错误');
    },
    onDisconnect: (msg) => {
      // A player dropped. If it's me, show reconnect overlay; otherwise just a status.
      if (msg.playerId === game.localPlayerId) {
        showDisconnectOverlay();
      } else {
        const who = lobbyRoom?.players.find((p) => p.playerId === msg.playerId);
        showMsg(`${who?.name || '队友'} 掉线 (可重连)`);
      }
    },
    onReconnected: (msg) => {
      if (msg.playerId === game.localPlayerId) {
        hideDisconnectOverlay();
      } else {
        showMsg(`${msg.name || '队友'} 已重连`);
      }
    },
    onClose: () => {
      if (game.netRole === 'online') {
        if (!gameOverShown && game.state === 'playing') {
          // Connection dropped — try to reconnect within TTL.
          if (loadToken()) {
            showDisconnectOverlay();
          } else {
            showMenu(`
              <h1>连接断开</h1>
              <p class="sub">与服务器的连接已关闭</p>
              <button class="btn" id="btnMenu">返回主菜单</button>
            `);
            resetNetPlay();
            game.state = 'menu';
          }
        }
      }
    },
  });
  return net;
}

let pendingReconnect = false;

function saveToken(token, code) {
  myToken = token;
  try {
    localStorage.setItem('tank_token', JSON.stringify({ token, code, name: myName }));
  } catch {
    /* ignore */
  }
}

function loadToken() {
  try {
    const raw = localStorage.getItem('tank_token');
    if (!raw) return null;
    const obj = JSON.parse(raw);
    if (!obj || !obj.token) return null;
    myToken = obj.token;
    if (obj.name) myName = obj.name;
    return obj;
  } catch {
    return null;
  }
}

function clearToken() {
  myToken = null;
  try {
    localStorage.removeItem('tank_token');
  } catch {
    /* ignore */
  }
}

function gameOverlayBlocked() {
  // When a disconnect overlay is up we shouldn't clobber it with the online form.
  return disconnectOverlayShown;
}

function showDisconnectOverlay() {
  if (disconnectOverlayShown) return;
  disconnectOverlayShown = true;
  const token = loadToken();
  showMenu(`
    <h1>连接断开</h1>
    <p class="sub">正在尝试重连…</p>
    <p class="status-line" id="reconStatus">重连窗口 15 秒内有效</p>
    <div class="menu-actions row">
      <button class="btn" id="btnRetryNow">立即重连</button>
      <button class="btn btn-ghost" id="btnGiveUp">放弃</button>
    </div>
  `);
  el('btnRetryNow')?.addEventListener('click', () => doReconnect());
  el('btnGiveUp')?.addEventListener('click', () => {
    clearReconnectTimer();
    hideDisconnectOverlay();
    net?.leave();
    resetNetPlay();
    game.state = 'menu';
    defaultMenu();
  });

  // Auto-retry every 2s while window open.
  clearReconnectTimer();
  reconnectTimer = setInterval(() => {
    if (net?.connected) {
      doReconnect();
    } else {
      ensureNet()
        .then(() => doReconnect())
        .catch(() => {});
    }
  }, 2000);
}

function doReconnect() {
  const token = loadToken();
  if (!token) {
    hideDisconnectOverlay();
    resetNetPlay();
    game.state = 'menu';
    defaultMenu();
    return;
  }
  pendingReconnect = true;
  if (net?.connected) {
    net.reconnect(token.token, myName);
    pendingReconnect = false;
  } else {
    ensureNet().then(() => {}).catch(() => {});
  }
}

function hideDisconnectOverlay() {
  disconnectOverlayShown = false;
  clearReconnectTimer();
}

function clearReconnectTimer() {
  if (reconnectTimer) {
    clearInterval(reconnectTimer);
    reconnectTimer = null;
  }
}

function afterReconnect(msg) {
  hideDisconnectOverlay();
  const me = (msg.roster || msg.players || []).find(
    (r) => r.clientId === net?.clientId || r.id === net?.clientId
  );
  if (msg.phase === 'playing' && game.netRole === 'online') {
    // Already in a match — just resume; localPlayerId stays the same (slot preserved).
    if (game.localPlayerId == null && me) game.localPlayerId = me.playerId;
    hideOverlay();
  } else {
    lobbyView(msg);
  }
}

function onMatchStart(msg) {
  ensureAudio();
  gameOverShown = false;
  hideDisconnectOverlay();
  const me = (msg.roster || []).find((r) => r.clientId === net?.clientId);
  const localPlayerId = me?.playerId || msg.playerIds?.[0] || 'p1';

  // Phase 3: server is authoritative — every client is a thin input+render client.
  startGame({
    mapSeed: msg.mapSeed,
    playerIds: msg.playerIds,
    localPlayerId,
    netRole: 'online',
  });

  hideOverlay();
  lastInputSend = 0;
}

function bindMenuButtons() {
  el('btnLocal')?.addEventListener('click', () => localMenu());
  el('btnOnline')?.addEventListener('click', () => onlineMenu());
  el('btnBack')?.addEventListener('click', () => defaultMenu());
  el('btnMenu')?.addEventListener('click', () => {
    resetNetPlay();
    game.state = 'menu';
    defaultMenu();
  });

  el('startBtn')?.addEventListener('click', () => {
    ensureAudio();
    resetNetPlay();
    const count = parseInt(el('playerCount')?.value || '1', 10);
    gameOverShown = false;
    startGame({ playerCount: count, netRole: 'local' });
    hideOverlay();
  });

  el('btnCreate')?.addEventListener('click', async () => {
    try {
      const name = el('playerName')?.value?.trim() || 'Player';
      myName = name;
      const st = el('netStatus');
      if (st) st.textContent = '连接中…';
      await ensureNet();
      net.hello(name);
      net.create(name);
      myReady = false;
      if (st) st.textContent = '已创建，等待房间信息…';
    } catch (e) {
      onlineMenu('连接失败：请用 npm start 启动服务器后访问');
    }
  });

  el('btnJoin')?.addEventListener('click', () => {
    const preset = (new URLSearchParams(location.search).get('room') || '').trim().toUpperCase();
    joinMenu('', preset);
  });

  el('btnJoinBack')?.addEventListener('click', () => onlineMenu());

  el('btnDoJoin')?.addEventListener('click', async () => {
    try {
      const name = el('playerName')?.value?.trim() || 'Player';
      myName = name;
      const code = el('roomCode')?.value?.trim();
      if (!code) {
        joinMenu('请填写房间号');
        return;
      }
      const st = el('netStatus');
      if (st) st.textContent = '连接中…';
      await ensureNet();
      net.hello(name);
      net.join(code, name);
      myReady = false;
    } catch (e) {
      onlineMenu('连接失败：请用 npm start 启动服务器后访问');
    }
  });

  el('btnReady')?.addEventListener('click', () => {
    myReady = !myReady;
    net?.setReady(myReady);
  });

  el('btnStart')?.addEventListener('click', () => net?.start(false));
  el('btnForceStart')?.addEventListener('click', () => net?.start(true));

  el('btnLeaveLobby')?.addEventListener('click', () => {
    net?.leave();
    resetNetPlay();
    defaultMenu();
  });
}

function onGameOver() {
  if (gameOverShown) return;
  gameOverMenu(game.netRole === 'local' ? '' : ' · 联机');
}

setGameCallbacks({ onGameOver, onUI: updateUI });
initInput();
onAction((action) => {
  if (action === 'togglePause' && game.netRole === 'local') togglePause();
  if (action === 'toggleMute') toggleMute();
});

// Initial menu
defaultMenu();

const runSim = createTicker(fixedUpdate);
const INPUT_HZ = 30;

function loop(now) {
  try {
    if (game.netRole === 'online') {
      // Phase 3: thin client — send inputs only; server runs the sim.
      if (game.state === 'playing' || game.state === 'ending') {
        if (now - lastInputSend > 1000 / INPUT_HZ) {
          lastInputSend = now;
          net?.sendInput(getLocalHumanInput());
        }
      }
    } else {
      // local
      runSim(now);
    }
    render(CTX);
  } catch (e) {
    console.error('Loop error:', e);
  }
  requestAnimationFrame(loop);
}

requestAnimationFrame(loop);
