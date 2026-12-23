// A bowed string, simulated sample by sample on the audio thread.
//
// The string is two stretches of travelling waves, one on each side of the bow. The bow's hair grips the string
// and carries it along until the returning wave tears it loose, over and over, once per vibration. That grip and
// slip is what makes a bowed string sound bowed: how fast and hard the bow moves changes the tone itself, not
// just the volume. The instrument's wooden body is added afterwards (see bodyImpulse in air-synth.js).
const SIZE = 4096, MASK = SIZE - 1;
class Line {
  constructor() { this.b = new Float32Array(SIZE); this.w = 0; }
  read(d) {                                            // 4-point interpolation, so any pitch is exactly in tune
    const pos = this.w - d, i = Math.floor(pos), f = pos - i, b = this.b, a = b[(i - 1) & MASK], c = b[i & MASK], e = b[(i + 1) & MASK], h = b[(i + 2) & MASK];
    return c + .5 * f * (e - a + f * (2 * a - 5 * c + 4 * e - h + f * (3 * (c - e) + h - a)));
  }
  write(x) { this.b[this.w & MASK] = x; this.w = (this.w + 1) & 0x3fffffff; }
}
class Bowed extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    const p = (name, defaultValue, minValue, maxValue) => ({ name, defaultValue, minValue, maxValue, automationRate: "k-rate" });
    return [p("frequency", 220, 20, 4000), p("detune", 0, -4800, 4800), p("bow", 0, 0, 1), p("bright", .5, 0, 1)];
  }
  constructor(o) {
    super(); this.nut = new Line(); this.bridge = new Line(); this.lp = 0; this.v = 0; this.noise = 0; this.f = 0; this.dc = 0; this.last = 0; this.idle = 0; this.alive = true; this.on = false; this.quiet = true; this.swap = 0;
    this.wander = 0; this.target = 0; this.count = 0; this.loose = o?.processorOptions?.loose ?? 3;      // cents a player drifts either way
    this.port.onmessage = () => { this.alive = false; };
  }
  /** Starts the string already in its bowed motion (one sharp corner travelling round), as a practised player does, rather than scraping its way there. */
  begin(total, beta, speed) {
    const A = speed / (2 * beta), saw = t => A * (1 - 2 * (t / total - Math.floor(t / total))), n = Math.min(SIZE - 4, Math.ceil(total) + 4);
    for (let d = 1; d <= n; d++) { this.nut.b[(this.nut.w - d) & MASK] = saw(-d); this.bridge.b[(this.bridge.w - d) & MASK] = -saw(-d - total * (1 - beta)); }
    this.v = speed; this.lp = this.bridge.read(total * beta); this.dc = 0;
  }
  process(_, [out], p) {
    const L = out[0], N = L.length, bow = p.bow[0], bright = p.bright[0];
    if (bow < .002 && this.idle > 40) return this.alive;                                       // nothing moving: cost nothing
    if (--this.count < 0) { this.count = 20 + Math.random() * 60; this.target = (Math.random() * 2 - 1) * this.loose; } this.wander += (this.target - this.wander) * .03;
    let to = Math.min(sampleRate / 9, p.frequency[0] * Math.pow(2, (p.detune[0] + this.wander) / 1200)), from = this.swap === 2 || !this.f ? to : this.f;
    // A new finger on the string: let the old note go for a few thousandths of a second, then speak the new one.
    if (this.f && !this.swap && !this.quiet && Math.abs(Math.log2(to / this.f)) > .035) this.swap = 1;
    const fresh = this.swap === 2; if (this.swap === 1) { to = this.f; this.swap = 2; } else this.swap = 0;
    this.f = to; const g0 = fresh ? 0 : 1, g1 = this.swap === 2 ? 0 : 1;
    const W = 2 * Math.PI * to / sampleRate, b = Math.min(.92, .42 + .3 * bright + to / 6000), lag = Math.atan2((1 - b) * Math.sin(W), 1 - (1 - b) * Math.cos(W)) / W;
    // The clean region of the bow, found by measurement: outside it the string slips twice per cycle and squawks.
    const grip = bow > .002, beta = .104 - .014 * bright, slope = 1.6, speed = grip ? .036 + .062 * Math.pow(bow, .8) : 0;
    if (grip && (fresh || (!this.on && this.quiet))) this.begin(sampleRate / to - lag + .15, beta, speed); this.on = grip;
    const loss = grip ? .965 : .985, k = 1 - Math.exp(-1 / (sampleRate * (grip ? .018 : .006))); let peak = 0;
    for (let i = 0; i < N; i++) {
      const f = from + (to - from) * (i + 1) / N, total = sampleRate / f - lag + .15;
      this.v += (speed - this.v) * k; this.noise += .25 * ((Math.random() * 2 - 1) - this.noise);
      const back = this.bridge.read(total * beta), nut = -this.nut.read(total * (1 - beta));
      this.lp += b * (back - this.lp); const br = -this.lp * loss;
      let push = 0;
      if (grip || this.v > .002) { const d = this.v * (1 + this.noise * .22) - (br + nut); let r = Math.abs(d * slope) + .75; r *= r; r = Math.min(.98, Math.max(.01, 1 / (r * r))); push = d * r; }
      this.nut.write(br + push); this.bridge.write(nut + push);
      const y = back - this.dc; this.dc += .003 * y; L[i] = y * (g0 + (g1 - g0) * (i + 1) / N); if (y > peak) peak = y; else if (-y > peak) peak = -y;
    }
    this.quiet = peak < .02; this.idle = peak < 1e-5 && !grip ? this.idle + 1 : 0;
    return this.alive;
  }
}
registerProcessor("bowed", Bowed);
