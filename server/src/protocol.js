/** Shared message type names (documented for client + server). */

export const MSG = {
  // Client → Server
  HELLO: 'hello',
  CREATE: 'create',
  JOIN: 'join',
  READY: 'ready',
  START: 'start',
  INPUT: 'input',
  STATE: 'state',
  LEAVE: 'leave',

  // Server → Client
  WELCOME: 'welcome',
  ROOM: 'room',
  START_GAME: 'start',
  PEER_INPUT: 'peer_input',
  STATE_SYNC: 'state',
  ENDED: 'ended',
  ERROR: 'error',
  PONG: 'pong',

  // Phase 4: disconnect / reconnect
  DISCONNECT: 'disconnect',
  RECONNECT: 'reconnect',
  RECONNECTED: 'reconnected',
};

export function safeJson(data) {
  try {
    return JSON.stringify(data);
  } catch {
    return null;
  }
}

export function parseMsg(raw) {
  try {
    const msg = JSON.parse(raw);
    if (!msg || typeof msg.type !== 'string') return null;
    return msg;
  } catch {
    return null;
  }
}
