import { randomBytes } from 'node:crypto';
import { MSG, safeJson } from './protocol.js';
import { Match } from './match.js';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_PLAYERS = 4;
const ROOM_IDLE_MS = 30 * 60 * 1000;
/** Player can rejoin within this window after disconnect (mid-match). */
export const RECONNECT_TTL_MS = 15 * 1000;

function makeCode(len = 4) {
  const buf = randomBytes(len);
  let out = '';
  for (let i = 0; i < len; i++) out += CODE_CHARS[buf[i] % CODE_CHARS.length];
  return out;
}

function randomSeed() {
  return randomBytes(4).readUInt32BE(0);
}

function makeToken() {
  return randomBytes(8).toString('hex');
}

/**
 * @typedef {{ id: string, name: string, ready: boolean, ws: import('ws').WebSocket, playerId: string|null, token: string, disconnectedAt: number|null }} Member
 */

export class Room {
  /**
   * @param {string} code
   * @param {string} hostClientId
   */
  constructor(code, hostClientId) {
    this.code = code;
    this.hostClientId = hostClientId;
    /** @type {Map<string, Member>} */
    this.members = new Map();
    /** waiting | playing | ended */
    this.phase = 'waiting';
    this.mapSeed = randomSeed();
    this.createdAt = Date.now();
    this.lastActive = Date.now();
    /** @type {Match|null} */
    this.match = null;
    /** playerId → { token, name } reserved slots for reconnect */
    this.reserved = new Map();
  }

  touch() {
    this.lastActive = Date.now();
  }

  /** @param {Member} member */
  add(member) {
    if (this.members.size >= MAX_PLAYERS) return { ok: false, error: '房间已满' };
    if (this.phase !== 'waiting') return { ok: false, error: '对局已开始' };
    this.members.set(member.id, member);
    this.assignSlots();
    this.touch();
    return { ok: true };
  }

  /**
   * Mark a member as disconnected (freeze), keep their slot reserved for reconnect.
   * @param {string} clientId
   */
  disconnect(clientId) {
    const m = this.members.get(clientId);
    if (!m) return;
    m.ws = null;
    m.disconnectedAt = Date.now();
    this.reserved.set(m.playerId, { token: m.token, name: m.name });
    if (this.hostClientId === clientId) {
      this._promoteHost();
    }
    this.assignSlots();
    this.touch();
  }

  /**
   * Try to re-attach a websocket to an existing member by token (same playerId).
   * @returns {boolean}
   */
  reconnect(token, clientId, ws, name) {
    for (const [pid, slot] of this.reserved) {
      if (slot.token === token) {
        const oldId = this._clientForPlayerId(pid);
        const m = oldId ? this.members.get(oldId) : null;
        if (!m) return false;
        // Re-key the members map under the new clientId.
        if (oldId && oldId !== clientId) {
          this.members.delete(oldId);
          m.id = clientId;
          this.members.set(clientId, m);
        }
        m.ws = ws;
        m.name = name || slot.name || m.name;
        m.disconnectedAt = null;
        this.reserved.delete(pid);
        this.assignSlots();
        this.touch();
        return true;
      }
    }
    return false;
  }

  _clientForPlayerId(pid) {
    for (const m of this.members.values()) {
      if (m.playerId === pid) return m.id;
    }
    return null;
  }

  remove(clientId) {
    const m = this.members.get(clientId);
    if (!m) return;
    this.reserved.delete(m.playerId);
    this.members.delete(clientId);
    if (this.hostClientId === clientId) {
      this._promoteHost();
    }
    this.assignSlots();
    this.touch();
  }

  /** Promote the first remaining connected member to host. */
  _promoteHost() {
    for (const m of this.members.values()) {
      if (m.ws) {
        this.hostClientId = m.id;
        return;
      }
    }
    this.hostClientId = null;
  }

  assignSlots() {
    let i = 1;
    for (const m of this.members.values()) {
      m.playerId = `p${i}`;
      i++;
    }
  }

  isHost(clientId) {
    return this.hostClientId === clientId;
  }

  allReady() {
    if (this.members.size < 1) return false;
    for (const m of this.members.values()) {
      if (!m.ready) return false;
    }
    return true;
  }

  lobbySnapshot() {
    return {
      type: MSG.ROOM,
      code: this.code,
      phase: this.phase,
      hostId: this.hostClientId,
      mapSeed: this.mapSeed,
      players: [...this.members.values()].map((m) => ({
        id: m.id,
        name: m.name,
        ready: m.ready,
        playerId: m.playerId,
        isHost: m.id === this.hostClientId,
        connected: !!m.ws,
      })),
    };
  }

  broadcast(obj, exceptId = null) {
    const raw = safeJson(obj);
    if (!raw) return;
    for (const m of this.members.values()) {
      if (exceptId && m.id === exceptId) continue;
      if (m.ws && m.ws.readyState === 1) m.ws.send(raw);
    }
  }

  send(clientId, obj) {
    const m = this.members.get(clientId);
    if (!m || !m.ws || m.ws.readyState !== 1) return;
    const raw = safeJson(obj);
    if (raw) m.ws.send(raw);
  }

  stopMatch() {
    if (this.match) {
      this.match.stop();
      this.match = null;
    }
  }
}

export class RoomManager {
  constructor() {
    /** @type {Map<string, Room>} */
    this.rooms = new Map();
    /** clientId → room code */
    this.clientRoom = new Map();
  }

  create(hostClientId, hostName, ws) {
    this.leave(hostClientId);
    let code = makeCode();
    while (this.rooms.has(code)) code = makeCode();
    const room = new Room(code, hostClientId);
    const member = {
      id: hostClientId,
      name: hostName || 'Host',
      ready: false,
      ws,
      playerId: 'p1',
      token: makeToken(),
      disconnectedAt: null,
    };
    room.add(member);
    this.rooms.set(code, room);
    this.clientRoom.set(hostClientId, code);
    return { room, token: member.token };
  }

  join(code, clientId, name, ws) {
    const room = this.rooms.get(String(code || '').trim().toUpperCase());
    if (!room) return { ok: false, error: '房间不存在' };
    this.leave(clientId);
    const member = {
      id: clientId,
      name: name || 'Player',
      ready: false,
      ws,
      playerId: null,
      token: makeToken(),
      disconnectedAt: null,
    };
    const res = room.add(member);
    if (!res.ok) return res;
    this.clientRoom.set(clientId, room.code);
    return { ok: true, room, token: member.token };
  }

  /**
   * Attempt to re-attach a dropped connection using a stored player token.
   * @returns {{ ok: boolean, room?: Room, error?: string }}
   */
  reconnect(token, clientId, name, ws) {
    for (const room of this.rooms.values()) {
      if (room.reconnect(token, clientId, ws, name)) {
        this.clientRoom.set(clientId, room.code);
        return { ok: true, room };
      }
    }
    return { ok: false, error: '找不到可重连的房间' };
  }

  /** Drop expired reconnect reservations (member frozen past TTL). */
  expireReservations() {
    const now = Date.now();
    for (const room of this.rooms.values()) {
      for (const [pid, slot] of [...room.reserved]) {
        const m = [...room.members.values()].find((x) => x.playerId === pid);
        if (!m || !m.disconnectedAt || now - m.disconnectedAt > RECONNECT_TTL_MS) {
          room.reserved.delete(pid);
        }
      }
    }
  }

  getRoomForClient(clientId) {
    const code = this.clientRoom.get(clientId);
    return code ? this.rooms.get(code) : null;
  }

  /**
   * A client socket closed. If a match is in progress, freeze the player's tank
   * (reserve their slot for reconnect) instead of ending the whole room.
   * @param {boolean} [intentional]
   */
  leave(clientId, intentional = false) {
    const code = this.clientRoom.get(clientId);
    if (!code) return null;
    const room = this.rooms.get(code);
    if (!room) {
      this.clientRoom.delete(clientId);
      return null;
    }

    const wasPlaying = room.phase === 'playing';
    const member = room.members.get(clientId);

    if (wasPlaying && !intentional && member) {
      // Freeze the tank, keep the slot reserved for a short reconnect window.
      room.disconnect(clientId);
      this.clientRoom.delete(clientId);
      room.broadcast(room.lobbySnapshot());
      room.broadcast({
        type: MSG.DISCONNECT,
        playerId: member.playerId,
        name: member.name,
      });
      if (room.match) room.match.setConnected(member.playerId, false);
      return room;
    }

    this.clientRoom.delete(clientId);
    room.remove(clientId);
    if (room.members.size === 0) {
      room.stopMatch();
      this.rooms.delete(code);
      return null;
    }
    room.broadcast(room.lobbySnapshot());
    if (room.phase === 'playing') {
      room.stopMatch();
      room.phase = 'ended';
      room.broadcast({
        type: MSG.ENDED,
        reason: 'player_left',
        message: '有玩家离开房间',
      });
    }
    return room;
  }

  start(room) {
    if (room.phase !== 'waiting') return { ok: false, error: '无法开始' };
    if (room.members.size < 1) return { ok: false, error: '没有玩家' };

    room.mapSeed = randomSeed();
    room.phase = 'playing';
    room.touch();

    const playerIds = [...room.members.values()].map((m) => m.playerId);
    const roster = [...room.members.values()].map((m) => ({
      clientId: m.id,
      name: m.name,
      playerId: m.playerId,
      isHost: m.id === room.hostClientId,
    }));

    // Authoritative server sim
    room.stopMatch();
    room.match = new Match(room, {
      mapSeed: room.mapSeed,
      playerIds,
    });
    room.match.start();

    room.broadcast({
      type: MSG.START_GAME,
      code: room.code,
      mapSeed: room.mapSeed,
      playerIds,
      roster,
      hostId: room.hostClientId,
      authority: 'server',
    });

    // Immediate first snapshot so clients have map ASAP
    room.match.broadcastState();

    return { ok: true };
  }

  sweep() {
    const now = Date.now();
    for (const [code, room] of this.rooms) {
      if (now - room.lastActive > ROOM_IDLE_MS) {
        room.stopMatch();
        for (const m of room.members.values()) {
          this.clientRoom.delete(m.id);
          try {
            m.ws.close();
          } catch {
            /* ignore */
          }
        }
        this.rooms.delete(code);
      }
    }
  }
}
