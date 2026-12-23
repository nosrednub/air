// Plucked strings, simulated sample by sample on the audio thread (an extended Karplus–Strong model).
// Living here rather than as pre-rendered buffers means a pluck starts instantly, a ringing string can be
// bent smoothly, and re-plucking a string adds to a real, still-moving string.
//
// Each string is a loop of delayed sound one period long. Every trip round the loop is filtered slightly
// darker and quieter, as a real string loses its highs first. Two loops, a hair apart in pitch, stand in for
// the string's two directions of vibration and give the natural slow shimmer.
const SIZE = 4096, MASK = SIZE - 1;

class Loop {
  constructor() { this.b = new Float32Array(SIZE); this.w = 0; this.lp = 0; }
  tick(delay, bright, loss, input) {
    // read `delay` samples back with 4-point interpolation, so any pitch is exactly in tune
    const pos = this.w - delay, i = Math.floor(pos), f = pos - i, b = this.b;
    const a = b[(i - 1) & MASK], c = b[i & MASK], d = b[(i + 1) & MASK], e = b[(i + 2) & MASK];
    const x = c + .5 * f * (d - a + f * (2 * a - 5 * c + 4 * d - e + f * (3 * (c - d) + e - a)));
    this.lp += bright * (x - this.lp);
    const y = this.lp * loss + input;
    b[this.w & MASK] = y; this.w = (this.w + 1) & 0x3fffffff;
    return x;
  }
}

class StringProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.v = new Map(); this.queue = [];
    this.port.onmessage = ({ data: m }) => {
      if (m.type === "pluck") this.queue.push(m);
      else if (m.type === "tune") { const v = this.v.get(m.id); if (v) v.fTo = m.f; }
      else if (m.type === "damp") { const v = this.v.get(m.id); if (v) v.damp = m.fast ? .985 : .9992; }
    };
  }
  pluck(m) {
    let v = this.v.get(m.id);
    if (!v) { v = { a: new Loop(), b: new Loop(), f: m.f, fTo: m.f, level: 0 }; this.v.set(m.id, v); }
    const P = sampleRate / m.f, n = Math.max(8, Math.round(P));
    // the finger touches the string first, killing most of what was ringing
    for (const l of [v.a, v.b]) for (let i = 0; i < SIZE; i++) l.b[i] *= .25;
    // Pluck shape: the kink of a pulled string plus a little scrape, softened for gentle plucks. Subtracting
    // a copy delayed by the pluck position removes the harmonics that have a still point there.
    const raw = new Float32Array(n), hard = m.vel, tone = m.tone || {}, k = (.12 + .75 * hard * hard) * (tone.pick ?? 1); let lp = 0, lp2 = 0;
    for (let i = 0; i < n; i++) {
      const u = i / n, kink = u < m.pos ? u / m.pos : (1 - u) / (1 - m.pos);
      lp += k * ((kink * 2 - 1) * .5 + (Math.random() * 2 - 1) * (.22 + .5 * hard) * (tone.scrape ?? 1) - lp); lp2 += (k + .15) * (lp - lp2); raw[i] = lp2;
    }
    const D = Math.max(1, Math.round(n * m.pos)), exc = new Float32Array(n); let mean = 0, peak = 1e-6;
    for (let i = 0; i < n; i++) { exc[i] = raw[i] - .85 * raw[(i - D + n) % n]; mean += exc[i] / n; }
    for (let i = 0; i < n; i++) { exc[i] -= mean; peak = Math.max(peak, Math.abs(exc[i])); }
    const g = (.05 + .95 * Math.pow(m.vel, 1.4)) / peak;
    for (let i = 0; i < n; i++) exc[i] *= g;
    v.exc = exc; v.ei = 0; v.f = v.f && Math.abs(v.f / m.f - 1) < .02 ? v.f : m.f; v.per = sampleRate / v.f; v.fTo = m.f; v.damp = 1; v.quiet = 0;
    v.t60 = m.sustain * 7.5 * (tone.ring ?? 1) * Math.pow(110 / m.f, .42); v.apart = tone.apart ?? 1.00045; v.buzz = tone.buzz || 0;                   // low strings ring longer
    v.bright = Math.min(.97, (.62 + .22 * hard) * (tone.bright ?? 1) + .0001 * m.f);
    const pan = (Math.max(-1, Math.min(1, m.pan || 0)) * .6 + 1) * Math.PI / 4; v.l = Math.cos(pan); v.r = Math.sin(pan);
  }
  process(_, [out]) {
    const L = out[0], R = out[1] || out[0], N = L.length, now = currentTime;
    for (let q = this.queue.length - 1; q >= 0; q--) if (!(this.queue[q].at > now + N / sampleRate)) this.pluck(this.queue.splice(q, 1)[0]);
    for (const [id, v] of this.v) {
      const P0 = v.per || sampleRate / v.f;
      v.f += (v.fTo - v.f) * .12;                                         // smooth bends, ~20 ms
      const P = sampleRate / v.f, W = 2 * Math.PI * v.f / sampleRate, b = v.bright;
      // the loop filter itself delays the sound slightly; take that off so the string stays in tune
      const lag = Math.atan2((1 - b) * Math.sin(W), 1 - (1 - b) * Math.cos(W)) / W;
      const mag = b / Math.sqrt(1 - 2 * (1 - b) * Math.cos(W) + (1 - b) * (1 - b));
      const loss = Math.min(.99995, Math.pow(10, -3 / (v.t60 * v.f)) / mag);
      const step = (P - P0) / N; let per = P0; v.per = P;                  // slide the length sample by sample: no zipper noise
      const loss2 = Math.min(.99995, loss * Math.pow(10, -3 / (v.t60 * 1.6 * v.f)) / Math.pow(10, -3 / (v.t60 * v.f)));
      let peak = 0;
      for (let i = 0; i < N; i++) {
        const e = v.exc && v.ei < v.exc.length ? v.exc[v.ei++] : 0;
        per += step;
        const rub = v.buzz && v.y > 0 ? v.buzz * Math.min(.5, v.y) * per * .02 : 0;      // a sitar's string rolls along its wide, flat bridge, shortening as it swings
        const y = .62 * v.a.tick(per - lag - rub, b, loss * v.damp, e) + .38 * v.b.tick(per * v.apart - lag - rub, b, loss2 * v.damp, e); v.y = y;
        L[i] += y * v.l * .8; R[i] += y * v.r * .8;
        if (y > peak) peak = y; else if (-y > peak) peak = -y;
      }
      if (peak < 2e-5 && (!v.exc || v.ei >= v.exc.length)) { if (++v.quiet > 60) this.v.delete(id); } else v.quiet = 0;
    }
    return true;
  }
}
registerProcessor("strings", StringProcessor);
