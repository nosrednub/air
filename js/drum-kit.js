// Drum sounds, synthesised from how drums actually vibrate. Each one is rendered once into a buffer when a kit
// loads, so a hit only has to press "play": nothing is computed at the moment you strike.

const TAU = Math.PI * 2;
// A round drumhead's overtones, as multiples of its lowest note. Not a harmonic series, which is why drums thud rather than sing.
const HEAD = [1, 1.594, 2.136, 2.296, 2.653, 2.918, 3.156, 3.501];

function noise(seed) { let s = seed | 0 || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 2147483648 - 1; }; }
/** Two-pole filter over an array, in place. type: "lp" | "hp" | "bp" */
function filt(d, sr, type, f, q = .707) {
  const w = TAU * Math.min(f, sr * .45) / sr, c = Math.cos(w), al = Math.sin(w) / (2 * q), a0 = 1 + al;
  const b = type === "lp" ? [(1 - c) / 2, 1 - c, (1 - c) / 2] : type === "hp" ? [(1 + c) / 2, -1 - c, (1 + c) / 2] : [al, 0, -al];
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < d.length; i++) { const x = d[i], y = (b[0] * x + b[1] * x1 + b[2] * x2 + 2 * c * y1 - (1 - al) * y2) / a0; x2 = x1; x1 = x; y2 = y1; y1 = y; d[i] = y; }
  return d;
}
const make = (sr, sec) => new Float32Array(Math.ceil(sr * sec));
function add(out, src, g = 1, at = 0) { for (let i = 0; i < src.length && i + at < out.length; i++) out[i + at] += src[i] * g; return out; }
/** A decaying tone whose pitch can start high and settle. */
function tone(sr, sec, f, { decay = .3, drop = 0, dropT = .03, phase = 0 } = {}) {
  const d = make(sr, sec); let p = phase;
  for (let i = 0; i < d.length; i++) { const t = i / sr; p += TAU * f * (1 + drop * Math.exp(-t / dropT)) / sr; d[i] = Math.sin(p) * Math.exp(-t / decay); }
  return d;
}
function burst(sr, sec, rnd, decay, attack = 0) {
  const d = make(sr, sec); for (let i = 0; i < d.length; i++) { const t = i / sr; d[i] = rnd() * Math.exp(-t / decay) * (attack ? Math.min(1, t / attack) : 1); } return d;
}
function drumhead(sr, sec, f, { decay = .35, drop = .35, dropT = .035, spread = 1, stick = .5, rnd }) {
  const out = make(sr, sec), amps = [1, .55, .34, .26, .2, .15, .11, .08];
  HEAD.forEach((h, i) => add(out, tone(sr, sec, f * h, { decay: decay / (1 + i * .75 * spread), drop: drop / (1 + i * .3), dropT, phase: i }), amps[i]));
  add(out, filt(burst(sr, .03, rnd, .004), sr, "bp", 2600, .8), stick * 2.2);                 // stick on skin
  return out;
}
/** Metal: many unrelated partials, highs dying first. */
function metal(sr, sec, rnd, { lo = 300, hi = 12000, n = 90, decay = 1, tilt = .5, attack = 0 }) {
  const out = make(sr, sec);
  for (let k = 0; k < n; k++) {
    const x = (k + .5 + rnd() * .5) / n, f = lo * Math.pow(hi / lo, x), dec = decay * Math.pow(.18, x) * (1 + .4 * rnd()), g = Math.pow(1 - x * tilt, 1.2) * (.6 + .4 * rnd());
    // rotating a pair of numbers is a very cheap sine
    const w = TAU * f / sr, c = Math.cos(w), s = Math.sin(w), e = Math.exp(-1 / (dec * sr)); let a = Math.cos(k * 2.4) * g, b = Math.sin(k * 2.4) * g;
    for (let i = 0; i < out.length; i++) { out[i] += a; const na = (a * c - b * s) * e; b = (a * s + b * c) * e; a = na; if ((i & 1023) === 0 && a * a + b * b < 1e-9) break; }
  }
  if (attack) for (let i = 0; i < out.length; i++) out[i] *= 1 - Math.exp(-i / sr / attack);
  return out;
}
function finish(d, sr, drive = 0, level = 1) {
  if (drive) for (let i = 0; i < d.length; i++) d[i] = Math.tanh(d[i] * (1 + drive));
  let p = 1e-6; for (const x of d) p = Math.max(p, Math.abs(x));
  const fade = Math.min(d.length, Math.floor(sr * .02)); for (let i = 0; i < d.length; i++) d[i] *= level / p * (i > d.length - fade ? (d.length - i) / fade : 1);
  return d;
}

export const VOICES = {
  kick(sr, r) { const d = make(sr, .7); add(d, tone(sr, .7, 50, { decay: .2, drop: 2.6, dropT: .022 }), 1); add(d, tone(sr, .3, 82, { decay: .06, drop: 1 }), .35); add(d, filt(burst(sr, .03, r, .003), sr, "bp", 3200, .8), 1.4); return finish(d, sr, .9, 1); },
  kick808(sr, r) { const d = make(sr, 1.6); add(d, tone(sr, 1.6, 46, { decay: .5, drop: 2.2, dropT: .03 }), 1); add(d, filt(burst(sr, .02, r, .002), sr, "hp", 1800), .35); return finish(d, sr, .8, 1); },
  snare(sr, r) {
    const d = drumhead(sr, .5, 185, { decay: .1, drop: .25, dropT: .02, stick: .7, rnd: r }), w = burst(sr, .5, r, .085, .001);      // the wires rattle a moment longer than the head
    filt(w, sr, "hp", 1500); add(d, w, 1.5); add(d, filt(burst(sr, .5, r, .035), sr, "bp", 5200, .7), 1.2); return finish(d, sr, .7, .85);
  },
  snare808(sr, r) { const d = make(sr, .4); add(d, tone(sr, .4, 180, { decay: .07, drop: .4 })); add(d, tone(sr, .4, 330, { decay: .045 }), .6); add(d, filt(burst(sr, .4, r, .085), sr, "hp", 2200), 1.1); return finish(d, sr, .4, .8); },
  tom(sr, r, p) { return finish(drumhead(sr, 1.1, p.base, { decay: .34, drop: .32, dropT: .05, stick: .5, rnd: r }), sr, .35, .9); },
  hat(sr, r) { const d = metal(sr, .16, r, { lo: 2800, hi: 15000, n: 70, decay: .085, tilt: .25 }); add(d, burst(sr, .16, r, .018), 3); return finish(filt(d, sr, "hp", 5200), sr, 0, .5); },
  openhat(sr, r) { const d = metal(sr, .9, r, { lo: 2600, hi: 15000, n: 90, decay: .7, tilt: .25 }); add(d, burst(sr, .9, r, .16), 2.2); return finish(filt(d, sr, "hp", 4600), sr, 0, .5); },
  crash(sr, r) { const d = metal(sr, 3, r, { lo: 320, hi: 14000, n: 130, decay: 2.6, tilt: .35 }); add(d, filt(burst(sr, 3, r, .38), sr, "hp", 3000), 7); return finish(filt(d, sr, "hp", 380), sr, .3, .62); },
  ride(sr, r) { const d = metal(sr, 2.4, r, { lo: 420, hi: 11000, n: 90, decay: 1.8, tilt: .6, attack: .004 }); [1, 1.506, 2.31, 3.4].forEach((k, i) => add(d, tone(sr, 2.4, 780 * k, { decay: .55 / (1 + i * .4) }), 6 / (1 + i))); add(d, filt(burst(sr, .02, r, .003), sr, "bp", 6000), 30); return finish(filt(d, sr, "hp", 500), sr, 0, .5); },
  clap(sr, r) { const d = make(sr, .45); [0, .011, .021, .034].forEach((t, i) => add(d, burst(sr, .4, r, i === 3 ? .075 : .0045), i === 3 ? .8 : 1, Math.floor(t * sr))); return finish(filt(d, sr, "bp", 1400, .75), sr, .5, .8); },
  cowbell(sr, r) { const d = make(sr, .5); for (const [f, g] of [[562, 1], [845, .9], [1690, .25], [2540, .15]]) add(d, tone(sr, .5, f, { decay: .11 }), g); add(d, filt(burst(sr, .01, r, .002), sr, "bp", 3000), 1); return finish(d, sr, 1.2, .55); },
  conga(sr, r, p) { const d = drumhead(sr, .7, p.base, { decay: .19, drop: .1, dropT: .015, spread: 1.7, stick: .8, rnd: r }); return finish(d, sr, .2, .85); },
  bongo(sr, r, p) { const d = drumhead(sr, .4, p.base, { decay: .1, drop: .08, dropT: .01, spread: 1.4, stick: .9, rnd: r }); return finish(d, sr, .2, .8); },
  wood(sr, r) { const d = make(sr, .2); for (const [f, g, q] of [[910, 1, .022], [1480, .6, .014], [2700, .3, .007]]) add(d, tone(sr, .2, f, { decay: q }), g); add(d, burst(sr, .006, r, .001), .4); return finish(d, sr, .3, .7); },
  tambourine(sr, r) { const d = make(sr, .5); [0, .022, .047].forEach((t, i) => add(d, metal(sr, .4, r, { lo: 5200, hi: 14000, n: 30, decay: .22, tilt: .1 }), 1 - i * .28, Math.floor(t * sr))); add(d, burst(sr, .3, r, .04), 2); return finish(filt(d, sr, "hp", 5000), sr, 0, .5); },
  shaker(sr, r) { return finish(filt(burst(sr, .2, r, .045, .018), sr, "bp", 6800, .9), sr, 0, .5); },
};
let seed = 77;
export const render = (sr, pad) => VOICES[pad.voice](sr, noise(seed += 7919), pad);

const row = (y, list) => list.map((p, i) => ({ y, x: .13 + i * .247, r: .107, ...p }));
/** Two rows of four big targets, laid out like a kit: low drums and hats in front, cymbals and toms behind. */
export const KITS = {
  "Rock": [...row(.33, [
    { name: "Crash", voice: "crash", color: 1 }, { name: "High tom", voice: "tom", base: 172, color: 7 }, { name: "Mid tom", voice: "tom", base: 126, color: 3 }, { name: "Ride", voice: "ride", color: 6 }]),
  ...row(.74, [
    { name: "Hi-hat", voice: "hat", color: 1, choke: 1 }, { name: "Snare", voice: "snare", color: 0 }, { name: "Kick", voice: "kick", color: 5 }, { name: "Floor tom", voice: "tom", base: 86, color: 4 }])],
  "Electro": [...row(.33, [
    { name: "Cowbell", voice: "cowbell", color: 2 }, { name: "Clap", voice: "clap", color: 0 }, { name: "Tom", voice: "tom", base: 118, color: 3 }, { name: "Crash", voice: "crash", color: 1 }]),
  ...row(.74, [
    { name: "Closed hat", voice: "hat", color: 6, choke: 1 }, { name: "Snare", voice: "snare808", color: 7 }, { name: "Kick", voice: "kick808", color: 5 }, { name: "Open hat", voice: "openhat", color: 1, choke: 1 }])],
  "Hand percussion": [...row(.33, [
    { name: "Tambourine", voice: "tambourine", color: 1 }, { name: "High bongo", voice: "bongo", base: 440, color: 7 }, { name: "Low bongo", voice: "bongo", base: 330, color: 3 }, { name: "Cowbell", voice: "cowbell", color: 2 }]),
  ...row(.74, [
    { name: "Shaker", voice: "shaker", color: 6 }, { name: "High conga", voice: "conga", base: 262, color: 0 }, { name: "Low conga", voice: "conga", base: 176, color: 5 }, { name: "Woodblock", voice: "wood", color: 4 }])],
};
/** One-bar patterns in sixteenths (0 = silent, up to 1 = loudest), played by the kit's own sounds. */
export const GROOVES = {
  "Off": null,
  "Rock": { bpm: 96, swing: 0, parts: { hat: [.6,0,.35,0,.6,0,.35,0,.6,0,.35,0,.6,0,.35,0], kick: [1,0,0,0,0,0,0,0,1,0,.7,0,0,0,0,0], snare: [0,0,0,0,.9,0,0,0,0,0,0,0,.9,0,0,0] } },
  "Hip-hop": { bpm: 84, swing: .22, parts: { hat: [.5,.15,.4,.15,.5,.15,.4,.25,.5,.15,.4,.15,.5,.3,.4,.2], kick: [1,0,0,.5,0,0,0,.7,0,0,.9,0,0,0,0,0], clap: [0,0,0,0,.9,0,0,0,0,0,0,0,.9,0,0,0] } },
  "House": { bpm: 120, swing: 0, parts: { kick: [1,0,0,0,1,0,0,0,1,0,0,0,1,0,0,0], openhat: [0,0,.45,0,0,0,.45,0,0,0,.45,0,0,0,.45,0], clap: [0,0,0,0,.8,0,0,0,0,0,0,0,.8,0,0,0], hat: [.2,.15,0,.15,.2,.15,0,.15,.2,.15,0,.15,.2,.15,0,.15] } },
  "Latin": { bpm: 104, swing: 0, parts: { wood: [.8,0,0,.8,0,0,.8,0,0,0,.8,0,.8,0,0,0], shaker: [.5,.25,.35,.25,.5,.25,.35,.25,.5,.25,.35,.25,.5,.25,.35,.25], kick: [.8,0,0,0,0,0,.6,0,.8,0,0,0,0,0,.6,0] } },
};
