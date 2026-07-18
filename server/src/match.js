/**
 * Per-room authoritative match loop (Phase 3).
 */

import { Simulation } from '../../client/js/simulation.js';
import { MSG } from './protocol.js';

const TICK_MS = 1000 / 60;
const SNAPSHOT_EVERY = 3; // 60/3 ≈ 20 Hz

export class Match {
  /**
   * @param {import('./room.js').Room} room
   * @param {{ mapSeed: number, playerIds: string[] }} opts
   */
  constructor(room, opts) {
    this.room = room;
    this.sim = new Simulation();
    this.running = false;
    this._timer = null;
    this._snapCounter = 0;
    this._ended = false;

    this.sim.startMatch({
      mapSeed: opts.mapSeed,
      playerIds: opts.playerIds,
    });
  }

  start() {
    if (this.running) return;
    this.running = true;
    this._timer = setInterval(() => this.step(), TICK_MS);
  }

  stop() {
    this.running = false;
    if (this._timer) {
      clearInterval(this._timer);
      this._timer = null;
    }
  }

  /**
   * @param {string} playerId
   * @param {object} input
   */
  setInput(playerId, input) {
    this.sim.setInput(playerId, input);
  }

  /** @param {string} playerId @param {boolean} connected */
  setConnected(playerId, connected) {
    this.sim.setConnected(playerId, connected);
  }

  step() {
    if (!this.running || this._ended) return;
    this.room.touch();
    this.sim.fixedUpdate();

    this._snapCounter++;
    if (this._snapCounter >= SNAPSHOT_EVERY) {
      this._snapCounter = 0;
      this.broadcastState();
    }

    if (this.sim.state.state === 'gameover') {
      this._ended = true;
      this.broadcastState();
      this.room.phase = 'ended';
      this.room.broadcast({
        type: MSG.ENDED,
        reason: 'gameover',
        score: this.sim.state.score,
        level: this.sim.state.level,
        enemiesKilled: this.sim.state.enemiesKilled,
        mapSeed: this.sim.state.mapSeed,
      });
      this.stop();
    }
  }

  broadcastState() {
    this.room.broadcast({
      type: MSG.STATE_SYNC,
      snapshot: this.sim.buildSnapshot(),
    });
  }
}
