// A piano note, computed once and then reused. Each key has two or three strings a hair out of tune with each
// other, whose stiff steel pushes the overtones progressively sharp. The strings first sing together and die
// quickly, then drift apart and linger: that two-part fade is most of what says "piano".
export function renderPiano(sr, hz) {
  const m = 69 + 12 * Math.log2(hz / 440), sec = Math.min(6, Math.max(1.6, 5.5 - (m - 40) * .06)), n = Math.floor(sr * sec), d = new Float32Array(n);
  const B = 7.5e-5 * Math.pow(2, (m - 48) / 9), top = Math.min(sr * .42, 9000), strings = m < 45 ? [-.35, .35] : [-.55, 0, .6];
  for (let k = 1; k <= 40; k++) {
    const f = hz * k * Math.sqrt((1 + B * k * k) / (1 + B)); if (f > top) break;
    // the felt hammer lands about an eighth of the way along, which silences every eighth overtone, and is too soft to excite high ones
    const a = Math.abs(Math.sin(Math.PI * k * .122)) / Math.pow(k, .85) * Math.exp(-f / 2600), fast = (.55 + 1.1 * Math.pow(220 / hz, .5)) / (1 + .22 * k + f / 3500), slow = fast * 4.5;
    strings.forEach((c, s) => {
      const w = 2 * Math.PI * f * Math.pow(2, c / 1200) / sr, C = 2 * Math.cos(w), e1 = Math.exp(-1 / (sr * fast)), e2 = Math.exp(-1 / (sr * slow)); let y1 = Math.sin(-w), y2 = Math.sin(-2 * w), g1 = a * .8 / strings.length, g2 = a * .2 / strings.length * (1 + .3 * s);
      for (let i = 0; i < n; i++) { const y = C * y1 - y2; y2 = y1; y1 = y; d[i] += y * (g1 + g2); g1 *= e1; g2 *= e2; }
    });
  }
  let lp = 0, seed = 9; for (let i = 0; i < sr * .05; i++) { seed = seed * 48271 % 2147483647; lp += .06 * (seed / 1073741823 - 1 - lp); d[i] += lp * .5 * Math.exp(-i / (sr * .009)); }     // the knock of the key and hammer
  let peak = 0; for (let i = 0; i < n; i++) { d[i] *= Math.min(1, i / (sr * .0015)) * Math.min(1, (n - i) / (sr * .2)); peak = Math.max(peak, Math.abs(d[i])); } for (let i = 0; i < n; i++) d[i] /= peak;
  return d;
}
/** Plays piano notes into dest. Notes are rendered to the nearest key and nudged to pitch. */
export class Piano {
  constructor(ctx, dest) { this.ctx = ctx; this.dest = dest; this.cache = new Map(); this.on = new Map(); }
  buffer(key) { let b = this.cache.get(key); if (!b) { const d = renderPiano(this.ctx.sampleRate, 440 * Math.pow(2, (key - 69) / 12)); b = this.ctx.createBuffer(1, d.length, this.ctx.sampleRate); b.copyToChannel(d, 0); this.cache.set(key, b); } return b; }
  /** Gets notes ready one at a time, so the picture never stutters. */
  prepare(list) { const run = this.run = {}, todo = [...new Set(list.map(hz => Math.round(69 + 12 * Math.log2(hz / 440))))]; const next = () => { const k = todo.shift(); if (k == null || run !== this.run) return; this.buffer(k); setTimeout(next, 0); }; next(); }
  play(id, hz, vel, { at = 0, pan = 0, hold = 1 } = {}) {
    const c = this.ctx, t = Math.max(at, c.currentTime), key = Math.round(69 + 12 * Math.log2(hz / 440)), s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner();
    this.stop(id, .05, t); s.buffer = this.buffer(key); s.playbackRate.value = hz / (440 * Math.pow(2, (key - 69) / 12)); f.type = "lowpass"; f.Q.value = .3; f.frequency.value = Math.min(16000, 500 * Math.pow(24, vel) + hz); g.gain.value = .1 + .9 * Math.pow(vel, 1.5); p.pan.value = pan;      // harder is brighter, not just louder
    if (hold < 1) g.gain.setTargetAtTime(0, t + .15 + 2 * hold, .25);
    s.connect(f); f.connect(g); g.connect(p); p.connect(this.dest); s.start(t); const n = { s, g, hz: hz / s.playbackRate.value }; this.on.set(id, n); s.onended = () => { p.disconnect(); if (this.on.get(id) === n) this.on.delete(id); };
  }
  tune(id, hz) { const n = this.on.get(id); if (n) n.s.playbackRate.setTargetAtTime(hz / n.hz, this.ctx.currentTime, .015); }
  stop(id, sec = .08, t = this.ctx.currentTime) { const n = this.on.get(id); if (!n) return; n.g.gain.setTargetAtTime(0, t, sec / 2); n.s.stop(t + sec * 4); this.on.delete(id); }
}
