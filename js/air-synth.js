// The instruments behind Melody. Each is a small patch of oscillators, noise and filters with up to four
// voices: the melody, plus harmonies above it. All share a chorus, a stereo echo and the room.
import { noteHz } from "./audio.js";
import { Piano } from "./piano.js";

const lin = (a, b, k) => a + (b - a) * k, expo = (a, b, k) => a * Math.pow(b / a, Math.max(0, Math.min(1, k)));

/** attack/release: seconds. chorus: 0..1. build(v) wires one voice into v.out and returns set({ hz, bright }, glideFn). */
export const INSTRUMENTS = {
  "Strings": { attack: .1, release: .3, chorus: .35, gain: .3, vib: 8, bowed: "section", about: "A string section, three players to a part",
    build(v) { const a = [-6, 1, 7].map(d => v.bow(d, 5)); return (p, g) => a.forEach((b, i) => { g(b.frequency, p.hz); b.set(p.level * (.8 + .1 * i), p.bright * .85); }); } },
  "Synth pad": { attack: .09, release: .28, chorus: .75, gain: 0.6, vib: 9, about: "Soft, wide and warm",
    build(v) { const f = v.filter("lowpass", 900, .5), a = [-13, -5, 4, 12].map(d => v.osc("sawtooth", d, .25, f)), sub = v.osc("sawtooth", -1200, .12, f); f.connect(v.out); return (p, g) => { a.forEach(o => g(o.frequency, p.hz)); g(sub.frequency, p.hz); g(f.frequency, Math.min(14000, expo(480, 6800, p.bright) + p.hz * .8)); }; } },
  "Choir": { attack: .1, release: .32, chorus: .6, gain: 2.3, vib: 16, about: "Voices, from ooh (left) to aah (right)",
    build(v) {
      const src = v.gain(1), o = [-9, 0, 8].map(d => v.osc("sawtooth", d, .3, src)), air = v.noise(.05, src);
      const f = [[320, 760, 9], [820, 1180, 10], [2350, 2700, 11], [3100, 3500, 11]].map(([oo, ah, q], i) => { const b = v.filter("bandpass", oo, q), k = v.gain([1, .62, .3, .14][i]); src.connect(b); b.connect(k); k.connect(v.out); return { b, k, oo, ah, i }; });
      return (p, g) => { o.forEach(x => g(x.frequency, p.hz)); f.forEach(x => { g(x.b.frequency, Math.max(lin(x.oo, x.ah, p.bright), x.i ? 0 : p.hz * 1.02)); g(x.k.gain, [1, .62, .3, .14][x.i] * (x.i ? .25 + p.bright : 1.1 - p.bright * .25)); }); g(air.gain, .02 + .05 * p.bright); };
    } },
  "Cello": { attack: .05, release: .3, chorus: 0, gain: .62, vib: 13, bowed: "cello", octave: -1, about: "One bow on one string",
    build(v) { const b = v.bow(0, 3); return (p, g) => { g(b.frequency, p.hz); b.set(p.level, p.bright); }; } },
  "Violin": { attack: .04, release: .22, chorus: 0, gain: .48, vib: 17, bowed: "violin", octave: 1, about: "Smaller, higher, sweeter",
    build(v) { const b = v.bow(0, 3); return (p, g) => { g(b.frequency, p.hz); b.set(p.level, p.bright); }; } },
  "Flute": { attack: .05, release: .13, chorus: .06, gain: 0.38, vib: 11, octave: 1, about: "Breathy and pure",
    build(v) { const m = v.gain(1), a = v.osc("sine", 0, .8, m), b = v.osc("sine", 0, .12, m), c = v.osc("sine", 0, .05, m), br = v.noise(.2, m, 1000, 3), air = v.noise(.012, m, 5200, .8); m.connect(v.out); return (p, g) => { g(a.frequency, p.hz); g(b.frequency, p.hz * 2); g(c.frequency, p.hz * 3); g(b.level.gain, .05 + .3 * p.bright); g(c.level.gain, .02 + .16 * p.bright); g(br.band.frequency, p.hz * 1.01); g(br.gain, .32 - .16 * p.bright); g(air.gain, .008 + .014 * p.bright); }; } },
  "Theremin": { attack: .035, release: .1, chorus: .15, gain: 0.3, vib: 26, about: "The classic hand-in-the-air sound",
    build(v) { const s = v.shaper(1.8), a = v.osc("sine", 0, .7, s), b = v.osc("triangle", 0, .15, s), f = v.filter("lowpass", 3000, .7); s.connect(f); f.connect(v.out); return (p, g) => { g(a.frequency, p.hz); g(b.frequency, p.hz); g(b.level.gain, .05 + .5 * p.bright); g(f.frequency, expo(1200, 9000, p.bright)); }; } },
  "Synth lead": { attack: .012, release: .1, chorus: .45, gain: 0.48, vib: 8, about: "Wide and bright",
    build(v) { const s = v.shaper(1.6), f = v.filter("lowpass", 1200, 5), a = [-19, -11, -4, 5, 12, 20].map(d => v.osc("sawtooth", d, .17, f)), sub = v.osc("square", -1200, .1, f); f.connect(s); s.connect(v.out); return (p, g) => { a.forEach(o => g(o.frequency, p.hz)); g(sub.frequency, p.hz); g(f.frequency, Math.min(15000, expo(300, 9500, p.bright) + p.hz)); }; } },
  "Deep bass": { attack: .02, release: .12, chorus: .1, gain: 0.36, vib: 0, octave: -1, about: "Round and low",
    build(v) { const s = v.shaper(2.2), f = v.filter("lowpass", 400, 3), a = v.osc("sine", 0, .75, s), b = v.osc("sawtooth", 4, .3, f), c = v.osc("square", -5, .16, f); f.connect(s); s.connect(v.out); return (p, g) => { g(a.frequency, p.hz); g(b.frequency, p.hz); g(c.frequency, p.hz); g(f.frequency, expo(140, 2600, p.bright) + p.hz); }; } },
  "Piano": { struck: "piano", tapped: true, chorus: 0, gain: .62, about: "Tap your fingers down to strike a key, harder for louder" },
  "Dulcimer": { struck: "dulcimer", chorus: 0, gain: .55, about: "Small hammers on strings, one for each line you cross" },
  "Harp": { struck: "string", chorus: .06, gain: 2.2, about: "Plucks a string each time you cross a line" },
  "Bells": { struck: true, chorus: .2, gain: .62, octave: 1, about: "Rings each time you cross a line" },
};
export const INSTRUMENT_NAMES = Object.keys(INSTRUMENTS);

/**
 * The wooden body of a bowed instrument, as the sound it makes when tapped: a few strong low resonances everyone
 * knows the instrument by, then a dense scatter of weaker ones that differ left and right.
 */
const BODIES = {
  cello: { low: [[98, .2, .06], [178, .3, .05], [215, .28, .05], [302, .24, .04], [410, .3, .035], [560, .32, .03]], from: 650, to: 5200, hill: 1900, dry: .3 },
  violin: { low: [[275, .3, .05], [405, .25, .04], [460, .42, .035], [545, .4, .03], [700, .3, .03]], from: 850, to: 9000, hill: 2700, dry: .3 },
  piano: { low: [[62, .1, .09], [98, .12, .08], [140, .13, .07], [196, .13, .06], [265, .12, .05], [350, .1, .045]], from: 420, to: 6500, hill: 1100, dry: 1.7 },
  section: { low: [[105, .14, .05], [190, .2, .045], [280, .24, .04], [440, .28, .035], [540, .28, .03]], from: 600, to: 7500, hill: 2300, dry: .3 },
};
function bodyImpulse(ctx, kind) {
  const B = BODIES[kind], sr = ctx.sampleRate, n = Math.floor(sr * .28), b = ctx.createBuffer(2, n, sr); let seed = 77; const R = () => (seed = seed * 48271 % 2147483647) / 2147483647;
  const modes = B.low.map(([f, g, d]) => [f, g, d, R() * 6.28]); for (let i = 0; i < 70; i++) { const f = B.from * Math.pow(B.to / B.from, i / 70 + R() * .014), h = Math.log2(f / B.hill); modes.push([f, (.05 + .2 * Math.exp(-h * h * 1.6)) * (.4 + 1.2 * R()), .004 + 11 / f * (1 + R()), R() * 6.28]); }
  for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); modes.forEach(([f, g, decay, ph], m) => { const w = 2 * Math.PI * f / sr, k = Math.exp(-1 / (sr * decay)), side = m < B.low.length ? 1 : .55 + .9 * R(), p = ph + (c && m >= B.low.length ? 1.2 * (R() - .5) : 0); let e = g * side * Math.sqrt(f / 400); for (let i = 0; i < n && e > 1e-7; i++) { d[i] += e * Math.sin(w * i + p * (i ? 1 : 0)); e *= k; } }); let p = 0; for (const x of d) p += x * x; p = Math.sqrt(p); for (let i = 0; i < n; i++) d[i] /= p; d[0] += B.dry; }
  return b;
}

/** Loads the sound engines that run on the audio thread. Call once before making an AirSynth. */
export const loadEngines = ctx => Promise.all(["bowed-worklet", "string-worklet"].map(f => ctx.audioWorklet.addModule(`./js/${f}.js`)));

export class AirSynth {
  /** midi: optional, gets a copy of every note (see midi.js). */
  constructor(A, midi = null) {
    const c = this.ctx = A.ctx; this.A = A; this.midi = midi; this.voices = [];
    this.mix = c.createGain(); this.dry = c.createGain(); this.mix.connect(this.dry); this.dry.connect(A.bus);
    // chorus: two slowly drifting copies, left and right
    this.chorus = c.createGain(); this.mix.connect(this.chorus);
    for (const [t, rate, pan] of [[.013, .31, -.85], [.019, .23, .85]]) { const d = c.createDelay(.06), l = c.createOscillator(), a = c.createGain(), p = c.createStereoPanner(); d.delayTime.value = t; l.frequency.value = rate; a.gain.value = .0032; l.connect(a); a.connect(d.delayTime); l.start(); p.pan.value = pan; this.chorus.connect(d); d.connect(p); p.connect(A.bus); }
    // echo bouncing left and right, each repeat a little darker
    this.echo = c.createGain(); this.echo.gain.value = 0; this.mix.connect(this.echo);
    const L = c.createDelay(1.5), R = c.createDelay(1.5), fb = c.createGain(), lp = c.createBiquadFilter(), pl = c.createStereoPanner(), pr = c.createStereoPanner();
    L.delayTime.value = R.delayTime.value = .33; fb.gain.value = .46; lp.frequency.value = 2600; pl.pan.value = -.7; pr.pan.value = .7;
    this.echo.connect(L); L.connect(pl); L.connect(R); R.connect(pr); R.connect(lp); lp.connect(fb); fb.connect(L); pl.connect(A.bus); pr.connect(A.bus);
    this.bodies = {}; this.harp = new AudioWorkletNode(c, "strings", { numberOfInputs: 0, outputChannelCount: [2] }); const hg = c.createGain(); hg.gain.value = INSTRUMENTS.Harp.gain; this.harp.connect(hg); hg.connect(this.mix); this.pluckId = 0; this.hand = [];
    this.hammered = {}; for (const [kind, name] of [["piano", "Piano"], ["dulcimer", "Dulcimer"]]) Object.defineProperty(this.hammered, kind, { get: () => (this["_" + kind] ||= (() => { const g = c.createGain(); g.gain.value = INSTRUMENTS[name].gain; g.connect(kind === "piano" ? this.into({ bowed: "piano" }) : this.mix); return new Piano(c, g, kind); })()) });
    this.analyser = c.createAnalyser(); this.analyser.fftSize = 1024; this.mix.connect(this.analyser);
    const n = this.noiseBuffer = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  /** Where a patch's voices go: straight to the mix, or through a wooden body shared by everyone playing that instrument. */
  into(patch) {
    if (!patch.bowed) return this.mix;
    return this.bodies[patch.bowed] ||= (() => { const c = this.ctx, v = c.createConvolver(), hp = c.createBiquadFilter(); v.normalize = false; v.buffer = bodyImpulse(c, patch.bowed); hp.type = "highpass"; hp.frequency.value = 45; hp.connect(v); v.connect(this.mix); return hp; })();
  }
  use(name) {
    if (this.name === name) return; this.name = name; this.patch = INSTRUMENTS[name];
    this.voices.forEach(v => v.stop(.25)); this.voices = [];
    if (!this.patch.struck) for (let i = 0; i < 4; i++) this.voices.push(new Voice(this.ctx, this.patch, this.into(this.patch), this.noiseBuffer, i, this.midi?.voice(0)));
    this.chorus.gain.setTargetAtTime(this.patch.chorus * .6, this.ctx.currentTime, .05);
  }
  setEcho(v) { this.echo.gain.setTargetAtTime(v, this.ctx.currentTime, .06); }
  /** notes: [{ hz, level }] melody first. level 0..1. glide: seconds for pitch to settle. */
  play(notes, bright, glide, twist = 0) { const m = Math.pow(2, this.patch.octave || 0); this.voices.forEach((v, i) => v.set(notes[i] ? { hz: notes[i].hz * m, level: notes[i].level } : { level: 0 }, bright, glide, twist)); }
  /** Leaves a note sounding on its own, in the current instrument. Returns { tune(hz), stop() }. */
  plant(hz, bright) {
    const patch = this.patch, oct = Math.pow(2, patch.octave || 0);
    if (patch.struck) { let last = 0; const ring = () => { last = performance.now(); this.strike(hz, .5, bright, 0, patch); }; ring(); const id = setInterval(ring, 1700); return { tune: f => { const moved = Math.abs(Math.log2(f / hz)) > .02; hz = f; if (moved && performance.now() - last > 90) ring(); }, stop: () => clearInterval(id) }; }
    const v = new Voice(this.ctx, { ...patch, attack: Math.max(.12, patch.attack), release: .6 }, this.into(patch), this.noiseBuffer, 1 + Math.floor(Math.random() * 3), this.midi?.voice(1)); v.set({ hz: hz * oct, level: .5 }, bright * .7, .01);
    const swell = setInterval(() => v.set({ hz: hz * oct, level: .42 + .1 * Math.sin(performance.now() / 1900 + hz) }, bright * .7, .05), 200);
    return { tune: f => { hz = f; v.set({ hz: f * oct, level: .5 }, bright * .7, .02); }, stop: () => { clearInterval(swell); v.stop(1); } };
  }
  /** Replays a recorded phrase over and over. frames: [{ t, notes, bright, twist, hit }], seconds from the start. */
  loop(frames, length) {
    const patch = this.patch, count = patch.struck ? 0 : Math.max(1, ...frames.map(f => f.notes.filter(n => n.level > .01).length)), born = this.ctx.currentTime, oct = Math.pow(2, patch.octave || 0);
    const voices = Array.from({ length: count }, (_, k) => new Voice(this.ctx, patch, this.into(patch), this.noiseBuffer, k, this.midi?.voice(1))); let i = 0, base = born;
    const id = setInterval(() => {
      const now = this.ctx.currentTime;
      for (;;) {
        if (i >= frames.length) { i = 0; base += length; if (now - base > length) base = now; }
        const f = frames[i]; if (base + f.t > now + .012) break; i++;
        if (patch.struck) { if (f.hit) f.notes.forEach(n => { if (n.level > .06) this.strike(n.hz, n.level * .8, f.bright, 0, patch); }); }
        else voices.forEach((v, k) => v.set(f.notes[k] ? { hz: f.notes[k].hz * oct, level: f.notes[k].level * .8 } : { level: 0 }, f.bright, .015, f.twist));
      }
    }, 12);
    return { at: () => (this.ctx.currentTime - born) % length, stop: () => { clearInterval(id); voices.forEach(v => v.stop(.5)); } };
  }
  /** Piano: strikes the hand's notes together, letting go of the ones before, the way fingers move from chord to chord. */
  tap(notes, bright) { this.release(.45); this.hand = notes.map(n => this.strike(n.hz, n.level, bright)); }
  release(sec = .2) { this.hand.forEach(id => this.hammered.piano.stop(id, sec)); this.hand = []; }
  /** One bell: two-operator FM, whose overtones fade faster than its body, like struck glass. */
  strike(hz, level, bright, when = 0, patch = this.patch) {
    const c = this.ctx, t = Math.max(when, c.currentTime); this.midi?.hit("s" + this.pluckId++ % 24, hz, Math.min(1, level), { sec: .6, at: performance.now() + (t - c.currentTime) * 1000 }); hz *= Math.pow(2, patch.octave || 0);
    if (typeof patch.struck === "string" && this.hammered[patch.struck]) { const id = "p" + this.pluckId++ % 24, real = patch.tapped; this.hammered[patch.struck].play(id, hz, Math.min(1, real ? level : level * (.45 + .55 * bright)), { at: t, tone: bright, pan: Math.max(-.5, Math.min(.5, Math.log2(hz / 330) * (real ? .16 : .25))) }); return id; }
    if (patch.struck === "string") { this.harp.port.postMessage({ type: "pluck", id: "h" + this.pluckId++ % 24, f: hz, vel: Math.min(1, level * (.6 + .4 * bright)), pos: .42 - .26 * bright, pan: Math.max(-.7, Math.min(.7, Math.log2(hz / 330) * .4)), sustain: .8, at: t }); return; }
    const out = c.createGain(), pan = c.createStereoPanner(), dur = Math.min(5, 3.2 * Math.pow(440 / hz, .3)); pan.pan.value = (Math.random() - .5) * .5;
    out.gain.setValueAtTime(0, t); out.gain.linearRampToValueAtTime(level * patch.gain * .7, t + .004); out.gain.setTargetAtTime(0, t + .006, dur * .28); out.connect(pan); pan.connect(this.mix);
    for (const [ratio, index, g, decay] of [[3.5, 1.1 + bright * 2.4, .7, .5], [1.0007, .5 + bright, .4, 1.1], [7.1, .5 + bright, .12, .15]]) {
      const car = c.createOscillator(), mod = c.createOscillator(), mg = c.createGain(), cg = c.createGain();
      car.frequency.value = hz; mod.frequency.value = hz * ratio; mg.gain.setValueAtTime(hz * index, t); mg.gain.setTargetAtTime(0, t, decay * .5); cg.gain.value = g;
      mod.connect(mg); mg.connect(car.frequency); car.connect(cg); cg.connect(out); car.start(t); mod.start(t); car.stop(t + dur * 1.6); mod.stop(t + dur * 1.6);
    }
  }
}

export class Voice {
  constructor(ctx, patch, dest, noiseBuffer, index, midi = null) {
    this.midi = midi; this.written = Math.pow(2, -(patch.octave || 0));
    this.ctx = ctx; this.patch = patch; this.nodes = []; this.noiseBuffer = noiseBuffer; this.level = 0; this.since = 0;
    this.out = this.gain(1); this.amp = this.gain(0); const pan = ctx.createStereoPanner(); pan.pan.value = [0, -.4, .4, -.15][index];
    this.out.connect(this.amp); this.amp.connect(pan); pan.connect(dest); this.pan = pan;
    // vibrato swells in on held notes, the way a player adds it
    this.lfo = ctx.createOscillator(); this.lfo.frequency.value = 5.1 + index * .23; this.vib = this.gain(0); this.lfo.connect(this.vib); this.lfo.start(); this.nodes.push(this.lfo); this.pitched = [];
    this.setPatch = patch.build(this); this.pitched.forEach(o => this.vib.connect(o.detune));
  }
  gain(v) { const g = this.ctx.createGain(); g.gain.value = v; return g; }
  filter(type, f, q) { const b = this.ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; }
  osc(type, detune, level, dest) { const o = this.ctx.createOscillator(), g = this.gain(level); o.type = type; o.detune.value = detune; o.connect(g); g.connect(dest); o.start(); this.nodes.push(o); this.pitched.push(o); o.level = g; return o; }
  /** A bow on a string. loose: cents the player wanders. */
  bow(detune, loose) {
    const n = new AudioWorkletNode(this.ctx, "bowed", { numberOfInputs: 0, outputChannelCount: [1], processorOptions: { loose } }), P = k => n.parameters.get(k), t = () => this.ctx.currentTime, d = P("detune"); d.value = detune;
    const lp = this.filter("lowpass", 1500, .4), far = this.filter("lowpass", 9000, .5); n.connect(lp); lp.connect(far); far.connect(this.out); n.stop = () => { n.port.postMessage("end"); n.disconnect(); }; this.nodes.push(n); this.pitched.push({ detune: d });
    this.bows = [...(this.bows || []), P("bow")];
    return { frequency: P("frequency"), set(level, bright) { P("bow").setTargetAtTime(Math.min(1, Math.max(.05, level)), t(), .02); P("bright").setTargetAtTime(bright, t(), .03); lp.frequency.setTargetAtTime(expo(420, 5200, bright * .75 + level * .25) + P("frequency").value * 1.2, t(), .03); } };
  }
  noise(level, dest, band, q) { const s = this.ctx.createBufferSource(), g = this.gain(level); s.buffer = this.noiseBuffer; s.loop = true; s.start(0, Math.random()); this.nodes.push(s); if (band) { const b = this.filter("bandpass", band, q); s.connect(b); b.connect(g); g.band = b; } else s.connect(g); if (dest) g.connect(dest); return g; }
  shaper(drive) { const s = this.ctx.createWaveShaper(), n = 1025, c = new Float32Array(n); for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; c[i] = Math.tanh(x * drive) / Math.tanh(drive); } s.curve = c; s.oversample = "2x"; return s; }
  set({ hz, level }, bright, glide, twist = 0) {
    const t = this.ctx.currentTime, on = level > .004; this.midi?.set({ hz: hz && hz * this.written, level }, bright, twist);
    if (hz) { const jump = this.level <= .004 && t - (this.offAt || 0) > .15; this.setPatch({ hz, bright, level: on ? level : .05 }, (p, v) => jump || (this.bows && glide < .02) ? p.setValueAtTime(v, t) : p.setTargetAtTime(v, t, Math.max(.006, glide))); }
    if (on && this.level <= .004) this.since = t; if (!on && this.level > .004) this.offAt = t;
    if (!on && this.level > .004) this.bows?.forEach(b => b.setTargetAtTime(0, t, .02));                         // the bow lifts; the string and body ring on
    this.amp.gain.setTargetAtTime(on ? (this.bows ? .25 + .75 * level : 1) * (this.bows ? Math.min(1, level * 5) : level) * this.patch.gain : 0, t, (level > this.level ? this.patch.attack : this.patch.release) / 2.5);
    this.vib.gain.setTargetAtTime(on ? this.patch.vib * Math.min(1, Math.max(0, (t - this.since - .25) / .8)) + twist * 75 : 0, t, .06);      // cents: a player's vibrato, plus the twist of your wrist
    this.lfo.frequency.setTargetAtTime(5.1 + twist * 1.6, t, .1);
    this.level = level;
  }
  stop(sec) { this.midi?.stop(); const t = this.ctx.currentTime; this.amp.gain.setTargetAtTime(0, t, sec / 4); setTimeout(() => { this.nodes.forEach(n => { try { n.stop(); } catch {} }); this.pan.disconnect(); }, sec * 1000 + 60); }
}

/** Slow chords in the chosen key to play over. */
export class Backing {
  constructor(A) { this.A = A; this.out = A.ctx.createGain(); this.out.gain.value = .5; this.out.connect(A.bus); this.kind = "Off"; this.n = 0; const c = A.ctx, n = this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  set(kind, root, minor) {
    this.kind = kind; this.root = root; this.minor = minor; clearInterval(this.timer); this.timer = null;
    if (kind === "Off") { this.voices?.forEach(v => v.stop(1.2)); this.voices = null; return; }
    this.voices ||= [0, 1, 2, 3].map(i => new Voice(this.A.ctx, { ...INSTRUMENTS["Synth pad"], attack: 1.4, release: 1.2, gain: .26, vib: 4 }, this.out, this.noise, i));
    this.n = 0; this.step(); if (kind === "Chords") this.timer = setInterval(() => this.step(), 4000);
  }
  step() {
    const prog = this.minor ? [[0, 7, 12, 15], [-4, 3, 8, 12], [3, 10, 15, 19], [-2, 5, 10, 14]] : [[0, 7, 12, 16], [-5, 2, 7, 11], [-3, 4, 9, 12], [-7, 0, 5, 9]];
    const chord = this.kind === "Drone" ? [0, 7, 12, 19] : prog[this.n++ % 4];
    this.voices.forEach((v, i) => v.set({ hz: noteHz(this.root + chord[i]), level: [.9, .6, .6, .5][i] }, .12, .05));
  }
}
