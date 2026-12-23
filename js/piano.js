// Plays struck-string notes: a grand piano, or a hammered dulcimer. Notes are worked out once per key (struck-notes.js)
// and nudged to the exact pitch.
import { renderPiano, renderDulcimer, renderHammer } from "./struck-notes.js";
const KINDS = { piano: "renderPiano", dulcimer: "renderDulcimer" }, keyHz = k => 440 * Math.pow(2, (k - 69) / 12), keyOf = hz => Math.round(69 + 12 * Math.log2(hz / 440));

export class Piano {
  constructor(ctx, dest, kind = "piano") {
    this.ctx = ctx; this.dest = dest; this.kind = kind; this.cache = new Map(); this.asked = new Map(); this.on = new Map(); this.n = 0; this.hammers = null;
    try { const w = this.worker = new Worker(new URL("./struck-worker.js", import.meta.url), { type: "module" }); w.onmessage = ({ data }) => { this.keep(this.asked.get(data.id), data.ch); this.asked.delete(data.id); }; w.onerror = () => { this.worker = null; this.asked.clear(); }; } catch { this.worker = null; }
  }
  wrap(ch) { const b = this.ctx.createBuffer(ch.length, ch[0].length, this.ctx.sampleRate); ch.forEach((c, i) => b.copyToChannel(c, i)); return b; }
  keep(key, ch) { if (key != null && !this.cache.has(key)) this.cache.set(key, this.wrap(ch)); }
  /** The nearest key that's ready. Only if nothing is near does it stop to work one out. */
  buffer(key) {
    if (this.cache.has(key)) return [key, this.cache.get(key)]; this.prepare([keyHz(key)]); for (const d of [1, -1, 2, -2, 3, -3, 4, -4]) if (this.cache.has(key + d)) return [key + d, this.cache.get(key + d)];
    this.keep(key, (this.kind === "piano" ? renderPiano : renderDulcimer)(this.ctx.sampleRate, keyHz(key))); return [key, this.cache.get(key)];
  }
  /** Gets notes ready ahead of time. */
  prepare(list) {
    const todo = [...new Set(list.map(keyOf))].filter(k => !this.cache.has(k) && ![...this.asked.values()].includes(k));
    if (this.worker) { for (const k of todo) { const id = ++this.n; this.asked.set(id, k); this.worker.postMessage({ id, kind: KINDS[this.kind], sr: this.ctx.sampleRate, hz: keyHz(k) }); } return; }
    const next = () => { const k = todo.shift(); if (k == null) return; this.buffer(k); setTimeout(next, 0); }; setTimeout(next, 0);
  }
  /** vel 0..1. A harder strike is brighter and has more hammer in it, not just louder. */
  play(id, hz, vel, { at = 0, pan = 0, hold = 1, tone = .5 } = {}) {
    const c = this.ctx, t = Math.max(at, c.currentTime), real = this.kind === "piano", [key, buf] = this.buffer(keyOf(hz)), s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner();
    this.stop(id, .05, t); s.buffer = buf; s.playbackRate.value = hz / keyHz(key); f.type = "lowpass"; f.Q.value = .3; p.pan.value = pan;
    f.frequency.value = Math.min(18000, real ? 420 * Math.pow(38, vel * .82 + tone * .18) + hz * 1.4 : 500 * Math.pow(24, vel) + hz); g.gain.value = real ? .07 + .93 * Math.pow(vel, 1.7) : .1 + .9 * Math.pow(vel, 1.5);
    if (hold < 1) g.gain.setTargetAtTime(0, t + .15 + 2 * hold, .25);
    s.connect(f); f.connect(g); g.connect(p); p.connect(this.dest); s.start(t); const n = { s, g, hz: hz / s.playbackRate.value }; this.on.set(id, n); s.onended = () => { p.disconnect(); if (this.on.get(id) === n) this.on.delete(id); };
    if (real) {                                          // the hammer, which doesn't follow the note's pitch
      this.hammers ||= [5, 11, 23].map(k => this.wrap(renderHammer(c.sampleRate, k))); const h = c.createBufferSource(), hf = c.createBiquadFilter(), hg = c.createGain(), high = Math.max(0, Math.min(1, (key - 48) / 40));
      h.buffer = this.hammers[this.n++ % 3]; h.playbackRate.value = .9 + .35 * high + Math.random() * .06; hf.type = "lowpass"; hf.frequency.value = 500 + 6500 * vel * vel; hg.gain.value = (.03 + .3 * Math.pow(vel, 1.5)) * (.8 + .5 * high); h.connect(hf); hf.connect(hg); hg.connect(p); h.start(t);
    }
  }
  tune(id, hz) { const n = this.on.get(id); if (n) n.s.playbackRate.setTargetAtTime(hz / n.hz, this.ctx.currentTime, .015); }
  /** Lets the damper down. sec: about how long the note takes to die. */
  stop(id, sec = .08, t = this.ctx.currentTime) { const n = this.on.get(id); if (!n) return; n.g.gain.setTargetAtTime(0, t, sec / 2); n.s.stop(t + sec * 4); this.on.delete(id); }
}
