/**
 * Tank Battle multiplayer server (Phase 2)
 * - Static file host for client/
 * - WebSocket lobby + host-authoritative state relay
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { WebSocketServer } from 'ws';
import { RoomManager } from './room.js';
import { MSG, parseMsg, safeJson } from './protocol.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const CLIENT_DIR = path.join(ROOT, 'client');
const PORT = Number(process.env.PORT) || 8080;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

function sendFile(res, filePath) {
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(err.code === 'ENOENT' ? 404 : 500);
      res.end(err.code === 'ENOENT' ? 'Not found' : 'Server error');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    res.end(data);
  });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host}`);
  let pathname = decodeURIComponent(url.pathname);
  if (pathname === '/') pathname = '/index.html';
  if (pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, rooms: rooms.rooms.size }));
    return;
  }
  // prevent path escape
  const safe = path.normalize(pathname).replace(/^(\.\.[/\\])+/, '');
  const filePath = path.join(CLIENT_DIR, safe);
  if (!filePath.startsWith(CLIENT_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  sendFile(res, filePath);
});

const wss = new WebSocketServer({ server });
const rooms = new RoomManager();

setInterval(() => rooms.sweep(), 60_000);

function send(ws, obj) {
  const raw = safeJson(obj);
  if (raw && ws.readyState === 1) ws.send(raw);
}

wss.on('connection', (ws) => {
  const clientId = randomUUID().slice(0, 8);
  ws.clientId = clientId;
  ws.clientName = 'Player';

  send(ws, { type: MSG.WELCOME, clientId });

  ws.on('message', (data) => {
    const msg = parseMsg(String(data));
    if (!msg) return;

    if (msg.type === MSG.HELLO) {
      ws.clientName = String(msg.name || 'Player').slice(0, 16);
      return;
    }

    if (msg.type === MSG.CREATE) {
      const name = String(msg.name || ws.clientName || 'Host').slice(0, 16);
      ws.clientName = name;
      const room = rooms.create(clientId, name, ws);
      send(ws, room.lobbySnapshot());
      return;
    }

    if (msg.type === MSG.JOIN) {
      const name = String(msg.name || ws.clientName || 'Player').slice(0, 16);
      ws.clientName = name;
      const res = rooms.join(msg.code, clientId, name, ws);
      if (!res.ok) {
        send(ws, { type: MSG.ERROR, message: res.error });
        return;
      }
      res.room.broadcast(res.room.lobbySnapshot());
      return;
    }

    if (msg.type === MSG.READY) {
      const room = rooms.getRoomForClient(clientId);
      if (!room) return;
      const m = room.members.get(clientId);
      if (!m || room.phase !== 'waiting') return;
      m.ready = !!msg.ready;
      room.touch();
      room.broadcast(room.lobbySnapshot());
      return;
    }

    if (msg.type === MSG.START) {
      const room = rooms.getRoomForClient(clientId);
      if (!room) return;
      if (!room.isHost(clientId)) {
        send(ws, { type: MSG.ERROR, message: '只有房主可以开始' });
        return;
      }
      // Host may start with ≥1 player; optional require all ready when ≥2
      if (room.members.size >= 2 && !room.allReady()) {
        // allow host force-start anyway if force flag
        if (!msg.force) {
          send(ws, { type: MSG.ERROR, message: '还有玩家未准备（可强制开始）' });
          return;
        }
      }
      const res = rooms.start(room);
      if (!res.ok) send(ws, { type: MSG.ERROR, message: res.error });
      return;
    }

    if (msg.type === MSG.INPUT) {
      const room = rooms.getRoomForClient(clientId);
      if (!room || room.phase !== 'playing') return;
      const member = room.members.get(clientId);
      if (!member) return;
      room.touch();
      // Relay guest inputs to host only
      room.send(room.hostClientId, {
        type: MSG.PEER_INPUT,
        from: clientId,
        playerId: member.playerId,
        input: {
          up: !!msg.up,
          down: !!msg.down,
          left: !!msg.left,
          right: !!msg.right,
          fire: !!msg.fire,
        },
        seq: msg.seq || 0,
      });
      return;
    }

    if (msg.type === MSG.STATE) {
      const room = rooms.getRoomForClient(clientId);
      if (!room || room.phase !== 'playing') return;
      if (!room.isHost(clientId)) return;
      room.touch();
      // Relay host snapshot to non-hosts
      room.broadcast(
        {
          type: MSG.STATE_SYNC,
          snapshot: msg.snapshot,
        },
        clientId
      );

      if (msg.snapshot?.state === 'gameover') {
        room.phase = 'ended';
        room.broadcast({
          type: MSG.ENDED,
          reason: 'gameover',
          score: msg.snapshot.score,
          level: msg.snapshot.level,
          enemiesKilled: msg.snapshot.enemiesKilled,
          mapSeed: room.mapSeed,
        });
      }
      return;
    }

    if (msg.type === MSG.LEAVE) {
      const room = rooms.leave(clientId);
      if (room) room.broadcast(room.lobbySnapshot());
      return;
    }
  });

  ws.on('close', () => {
    rooms.leave(clientId);
  });
});

server.listen(PORT, () => {
  console.log(`Tank multiplayer server http://localhost:${PORT}`);
  console.log(`WebSocket ws://localhost:${PORT}`);
});
