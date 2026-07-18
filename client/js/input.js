/**
 * Keyboard input → per-player InputState objects.
 * Players never read global keys directly; simulation uses getInput(playerId).
 */

/** @typedef {{ up:boolean, down:boolean, left:boolean, right:boolean, fire:boolean }} InputState */

const keys = Object.create(null);

/** Bindings: playerId → key map */
const BINDINGS = {
  p1: {
    up: ['w', 'arrowup'],
    down: ['s', 'arrowdown'],
    left: ['a', 'arrowleft'],
    right: ['d', 'arrowright'],
    fire: [' ', 'j'],
  },
  p2: {
    up: ['arrowup'],
    down: ['arrowdown'],
    left: ['arrowleft'],
    right: ['arrowright'],
    fire: ['enter', '/'],
  },
};

// When only one player, P1 uses both WASD and arrows.
// When two local players, P1 = WASD+J, P2 = arrows+Enter
let splitControls = false;

/**
 * Online mode: only this player id reads the local keyboard (full WASD/arrows).
 * The server simulates all tanks; this client just sends its own input.
 * @type {string|null}
 */
let onlineLocalId = null;

/** @type {Set<(action: string) => void>} */
const actionListeners = new Set();

export function setSplitControls(enabled) {
  splitControls = !!enabled;
}

export function isSplitControls() {
  return splitControls;
}

export function setOnlineLocalId(id) {
  onlineLocalId = id || null;
}

export function getOnlineLocalId() {
  return onlineLocalId;
}

function emptyInput() {
  return { up: false, down: false, left: false, right: false, fire: false };
}

function anyDown(list) {
  return list.some((k) => keys[k]);
}

/** Full keyboard bindings for a single human (online or solo). */
export function getLocalHumanInput() {
  const out = emptyInput();
  out.up = anyDown(['w', 'arrowup']);
  out.down = anyDown(['s', 'arrowdown']);
  out.left = anyDown(['a', 'arrowleft']);
  out.right = anyDown(['d', 'arrowright']);
  out.fire = anyDown([' ', 'j', 'enter']);
  return out;
}

/**
 * Build input snapshot for a player id ('p1', 'p2', ...).
 * @param {string} playerId
 * @returns {InputState}
 */
export function getInput(playerId) {
  // Online: only local assigned tank uses keyboard
  if (onlineLocalId) {
    if (playerId !== onlineLocalId) return emptyInput();
    return getLocalHumanInput();
  }

  const out = emptyInput();
  if (playerId === 'p1') {
    if (splitControls) {
      out.up = anyDown(['w']);
      out.down = anyDown(['s']);
      out.left = anyDown(['a']);
      out.right = anyDown(['d']);
      out.fire = anyDown([' ', 'j']);
    } else {
      out.up = anyDown(['w', 'arrowup']);
      out.down = anyDown(['s', 'arrowdown']);
      out.left = anyDown(['a', 'arrowleft']);
      out.right = anyDown(['d', 'arrowright']);
      out.fire = anyDown([' ', 'j']);
    }
    return out;
  }
  if (playerId === 'p2') {
    out.up = anyDown(['arrowup']);
    out.down = anyDown(['arrowdown']);
    out.left = anyDown(['arrowleft']);
    out.right = anyDown(['arrowright']);
    out.fire = anyDown(['enter', '/']);
    return out;
  }
  return out;
}

/** Optional remote input injection for later networking */
const remoteInputs = new Map();

export function setRemoteInput(playerId, input) {
  remoteInputs.set(playerId, { ...emptyInput(), ...input });
}

export function getRemoteInput(playerId) {
  return remoteInputs.get(playerId) || emptyInput();
}

export function clearRemoteInput(playerId) {
  remoteInputs.delete(playerId);
}

/**
 * Resolve input: remote overrides when set (host injects peer inputs).
 * Online local player always uses keyboard for own id.
 * @param {string} playerId
 * @param {boolean} isLocal
 */
export function resolveInput(playerId, isLocal = true) {
  // Host: peer tanks driven by last remote packet
  if (onlineLocalId && playerId !== onlineLocalId && remoteInputs.has(playerId)) {
    return getRemoteInput(playerId);
  }
  if (remoteInputs.has(playerId) && !(onlineLocalId && playerId === onlineLocalId)) {
    return getRemoteInput(playerId);
  }
  if (isLocal || (onlineLocalId && playerId === onlineLocalId)) return getInput(playerId);
  return emptyInput();
}

export function clearAllRemoteInputs() {
  remoteInputs.clear();
}

export function onAction(fn) {
  actionListeners.add(fn);
  return () => actionListeners.delete(fn);
}

function emitAction(action) {
  for (const fn of actionListeners) fn(action);
}

export function initInput() {
  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    keys[k] = true;
    if (e.key === ' ' || e.key.startsWith('Arrow') || e.key === 'Enter') {
      e.preventDefault();
    }
    if (k === 'p') emitAction('togglePause');
    if (k === 'm') emitAction('toggleMute');
  });
  window.addEventListener('keyup', (e) => {
    keys[e.key.toLowerCase()] = false;
  });
}

export { BINDINGS };
