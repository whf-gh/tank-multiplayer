/** WebAudio SFX helpers — no-ops in Node / without window */

let audioCtx = null;
let muted = false;

function hasWindow() {
  return typeof window !== 'undefined';
}

export function isMuted() {
  return muted;
}

export function setMuted(v) {
  muted = !!v;
}

export function toggleMute() {
  muted = !muted;
  return muted;
}

export function ensureAudio() {
  if (!hasWindow()) return null;
  if (!audioCtx) {
    try {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    } catch (_) {
      /* ignore */
    }
  }
  return audioCtx;
}

export function sfx(type) {
  if (muted || !hasWindow()) return;
  try {
    const ctx = ensureAudio();
    if (!ctx) return;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.connect(g);
    g.connect(ctx.destination);
    const t = ctx.currentTime;
    if (type === 'shoot') {
      o.type = 'square';
      o.frequency.setValueAtTime(880, t);
      o.frequency.exponentialRampToValueAtTime(220, t + 0.08);
      g.gain.setValueAtTime(0.1, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
      o.start(t);
      o.stop(t + 0.1);
    } else if (type === 'explode') {
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(120, t);
      o.frequency.exponentialRampToValueAtTime(40, t + 0.3);
      g.gain.setValueAtTime(0.15, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
      o.start(t);
      o.stop(t + 0.3);
    } else if (type === 'hit') {
      o.type = 'triangle';
      o.frequency.setValueAtTime(400, t);
      o.frequency.exponentialRampToValueAtTime(100, t + 0.1);
      g.gain.setValueAtTime(0.08, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      o.start(t);
      o.stop(t + 0.12);
    } else if (type === 'power') {
      o.type = 'sine';
      o.frequency.setValueAtTime(440, t);
      o.frequency.linearRampToValueAtTime(880, t + 0.2);
      g.gain.setValueAtTime(0.12, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
      o.start(t);
      o.stop(t + 0.3);
    } else if (type === 'gameover') {
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(300, t);
      o.frequency.linearRampToValueAtTime(80, t + 1);
      g.gain.setValueAtTime(0.15, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 1);
      o.start(t);
      o.stop(t + 1);
    }
  } catch (_) {
    /* ignore */
  }
}
