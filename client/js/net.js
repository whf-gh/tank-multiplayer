/**
 * WebSocket client for lobby + server-authoritative multiplayer.
 * Clients send input only and render server snapshots.
 */

const MSG = {
  HELLO: 'hello',
  CREATE: 'create',
  JOIN: 'join',
  READY: 'ready',
  START: 'start',
  INPUT: 'input',
  STATE: 'state',
  LEAVE: 'leave',
  WELCOME: 'welcome',
  ROOM: 'room',
  START_GAME: 'start',
  PEER_INPUT: 'peer_input',
  STATE_SYNC: 'state',
  ENDED: 'ended',
  ERROR: 'error',
  DISCONNECT: 'disconnect',
  RECONNECT: 'reconnect',
  RECONNECTED: 'reconnected',
};

/**
 * @typedef {object} NetHandlers
 * @property {(msg:any)=>void} [onWelcome]
 * @property {(msg:any)=>void} [onRoom]
 * @property {(msg:any)=>void} [onStart]
 * @property {(msg:any)=>void} [onPeerInput]
 * @property {(msg:any)=>void} [onState]
 * @property {(msg:any)=>void} [onEnded]
 * @property {(msg:any)=>void} [onError]
 * @property {(msg:any)=>void} [onDisconnect]
 * @property {(msg:any)=>void} [onReconnected]
 * @property {()=>void} [onOpen]
 * @property {()=>void} [onClose]
 */

export class NetClient {
  constructor() {
    /** @type {WebSocket|null} */
    this.ws = null;
    this.clientId = null;
    this.connected = false;
    /** @type {NetHandlers} */
    this.handlers = {};
    this._inputSeq = 0;
  }

  /**
   * Resolve the WebSocket URL.
   * Order of precedence:
   *   1. `?server=wss://host` query param (lets a static CF Pages client reach Render)
   *   2. `window.TANK_SERVER_URL` (set via a tiny inline script if needed)
   *   3. same-origin host (when served by the Node server itself, e.g. on Render)
   * @returns {string}
   */
  static defaultUrl() {
    try {
      const q = new URLSearchParams(location.search).get('server');
      if (q) return q;
    } catch {
      /* ignore */
    }
    if (typeof window !== 'undefined' && window.TANK_SERVER_URL) {
      return window.TANK_SERVER_URL;
    }
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${location.host}`;
  }

  /**
   * @param {string} [url]
   * @param {NetHandlers} [handlers]
   */
  connect(url = NetClient.defaultUrl(), handlers = {}) {
    this.handlers = handlers;
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        /* ignore */
      }
    }
    return new Promise((resolve, reject) => {
      let settled = false;
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.onopen = () => {
        this.connected = true;
        this.handlers.onOpen?.();
      };

      ws.onmessage = (ev) => {
        let msg;
        try {
          msg = JSON.parse(String(ev.data));
        } catch {
          return;
        }
        switch (msg.type) {
          case MSG.WELCOME:
            this.clientId = msg.clientId;
            this.handlers.onWelcome?.(msg);
            if (!settled) {
              settled = true;
              resolve(msg);
            }
            break;
          case MSG.ROOM:
            this.handlers.onRoom?.(msg);
            break;
          case MSG.START_GAME:
            this.handlers.onStart?.(msg);
            break;
          case MSG.PEER_INPUT:
            this.handlers.onPeerInput?.(msg);
            break;
          case MSG.STATE_SYNC:
            this.handlers.onState?.(msg);
            break;
          case MSG.ENDED:
            this.handlers.onEnded?.(msg);
            break;
          case MSG.ERROR:
            this.handlers.onError?.(msg);
            break;
          case MSG.DISCONNECT:
            this.handlers.onDisconnect?.(msg);
            break;
          case MSG.RECONNECTED:
            this.handlers.onReconnected?.(msg);
            break;
          default:
            break;
        }
      };

      ws.onerror = () => {
        if (!settled) {
          settled = true;
          reject(new Error('WebSocket connection failed'));
        }
      };

      ws.onclose = () => {
        this.connected = false;
        this.handlers.onClose?.();
        if (!settled) {
          settled = true;
          reject(new Error('WebSocket closed before welcome'));
        }
      };
    });
  }

  send(obj) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify(obj));
    return true;
  }

  hello(name) {
    return this.send({ type: MSG.HELLO, name });
  }

  create(name) {
    return this.send({ type: MSG.CREATE, name });
  }

  join(code, name) {
    return this.send({ type: MSG.JOIN, code: String(code || '').trim().toUpperCase(), name });
  }

  setReady(ready) {
    return this.send({ type: MSG.READY, ready: !!ready });
  }

  start(force = false) {
    return this.send({ type: MSG.START, force: !!force });
  }

  sendInput(input) {
    this._inputSeq++;
    return this.send({
      type: MSG.INPUT,
      seq: this._inputSeq,
      up: !!input.up,
      down: !!input.down,
      left: !!input.left,
      right: !!input.right,
      fire: !!input.fire,
    });
  }

  sendState(snapshot) {
    return this.send({ type: MSG.STATE, snapshot });
  }

  leave() {
    return this.send({ type: MSG.LEAVE });
  }

  reconnect(token, name) {
    return this.send({ type: MSG.RECONNECT, token, name });
  }

  close() {
    try {
      this.ws?.close();
    } catch {
      /* ignore */
    }
    this.ws = null;
    this.connected = false;
  }
}

export { MSG };
