// The orchestra: eight sections, the pieces they know, and the parts each one plays.
// A piece is written down as a tune and its chords. The parts for everyone else are worked out from those.
import { AirSynth, INSTRUMENTS, Voice, loadEngines } from "./air-synth.js";
import { noteHz } from "./audio.js";
export { loadEngines };

const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
/** "A5 .75, B5 .25" → [{ p, t, d }]. Lengths carry over from the note before. r is a rest. */
function tune(text, unit = 1) {
  let t = 0, d = 1; const out = []; for (const w of text.split(/[\s|]+/).filter(Boolean)) { if (/^[\d.]+$/.test(w)) { d = +w * unit; const n = out.at(-1); if (n) { t += d - n.d; n.d = d; } continue; } const m = w.match(/^([A-G])([#b]?)(\d)$/), p = m ? PC[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0) + 12 * (+m[3] + 1) : null; out.push({ p, t, d }); t += d; } return out.filter(n => n.p != null);
}
/** "D A7 Bm" → one chord a beat, unless each lasts longer. */
const chordsOf = (text, each) => text.split(/[\s|]+/).filter(Boolean).map((w, i) => { const m = w.match(/^([A-G])([#b]?)(m?)$/), r = (PC[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0) + 12) % 12; return { name: w, root: r, pcs: [r, (r + (m[3] ? 3 : 4)) % 12, (r + 7) % 12], t: i * each, d: each }; });

const ODE_A = "F#5 1 F#5 G5 A5 | A5 G5 F#5 E5 | D5 D5 E5 F#5 | F#5 1.5 E5 .5 E5 2 | ", ODE_Z = "F#5 1 F#5 G5 A5 | A5 G5 F#5 E5 | D5 D5 E5 F#5 | E5 1.5 D5 .5 D5 2 | ", ODE_B = "E5 1 E5 F#5 D5 | E5 1 F#5 .5 G5 .5 F#5 1 D5 1 | E5 1 F#5 .5 G5 .5 F#5 1 E5 1 | D5 1 E5 1 A4 2 | ";
const ODE_CA = "D D | A A | D D | D A | ", ODE_CZ = "D D | A A | D D | A D | ", ODE_CB = "A D | A D | A Bm | E A | ";
const GREEN_A = "C5 2 D5 1 E5 1.5 F5 .5 E5 1 | D5 2 B4 1 G4 1.5 A4 .5 B4 1 | C5 2 A4 1 A4 1.5 G#4 .5 A4 1 | B4 2 G#4 1 E4 2 A4 1 | C5 2 D5 1 E5 1.5 F5 .5 E5 1 | D5 2 B4 1 G4 1.5 A4 .5 B4 1 | C5 1.5 B4 .5 A4 1 G#4 1.5 F#4 .5 G#4 1 | ";
const GREEN_B = "G5 3 G5 1.5 F#5 .5 E5 1 | D5 2 B4 1 G4 1.5 A4 .5 B4 1 | C5 2 A4 1 A4 1.5 G#4 .5 A4 1 | B4 2 G#4 1 E4 3 | G5 3 G5 1.5 F#5 .5 E5 1 | D5 2 B4 1 G4 1.5 A4 .5 B4 1 | C5 1.5 B4 .5 A4 1 G#4 1.5 F#4 .5 G#4 1 | A4 3 A4 3 | ";
const GREEN_CA = "Am Am | G G | F F | E E | Am Am | G G | Am E | ", GREEN_CB = "C C | G G | F F | E E | C C | G G | Am E | Am Am | ";
const LARGO_A = "F5 .75 Ab5 .25 Ab5 1 F5 .75 Eb5 .25 Db5 1 | Eb5 .75 F5 .25 Ab5 .75 F5 .25 Eb5 2 | F5 .75 Ab5 .25 Ab5 1 F5 .75 Eb5 .25 Db5 1 | Eb5 .75 F5 .25 Eb5 .75 Db5 .25 Db5 2 | ", LARGO_B = "Bb5 .75 Db6 .25 Db6 1 C6 .75 Ab5 .25 Bb5 1 | Bb5 .75 Db6 .25 C6 .75 Ab5 .25 Bb5 2 | ";
const GROUND = "D A Bm F#m G D G A ";

/** bpm: how fast it goes until you say otherwise. bar: beats you give in a bar. flute: semitones above the tune. */
export const PIECES = {
  "Ode to Joy": { by: "Beethoven", bpm: 100, bar: 4, flute: 12, split: 2, melody: tune(ODE_A + ODE_Z + ODE_B + ODE_Z + ODE_B + ODE_Z), chords: chordsOf(ODE_CA + ODE_CZ + ODE_CB + ODE_CZ + ODE_CB + ODE_CZ, 2) },
  "Canon in D": { by: "Pachelbel", bpm: 56, bar: 4, flute: 12, split: 4, melody: tune(`F#5 1 E5 D5 C#5 B4 A4 B4 C#5 | F#5 1 E5 D5 C#5 B4 A4 B4 C#5 |
      D5 .5 F#5 A5 G5 F#5 D5 F#5 E5 D5 B4 D5 A5 G5 B5 A5 G5 | F#5 .5 D5 E5 C#6 D6 F#6 A6 A5 B5 G5 A5 F#5 D5 D6 D6 .75 C#6 .25 |
      A5 .25 F#5 .125 G5 A5 .25 F#5 .125 G5 A5 A4 B4 C#5 D5 E5 F#5 G5 F#5 .25 D5 .125 E5 F#5 .25 F#4 .125 G4 A4 B4 A4 G4 A4 F#4 G4 A4 G4 .25 B4 .125 A4 G4 .25 F#4 .125 E4 F#4 E4 D4 E4 F#4 G4 A4 B4 G4 .25 B4 .125 A4 B4 .25 C#5 .125 D5 A4 B4 C#5 D5 E5 F#5 G5 A5 |
      F#5 1 E5 D5 C#5 B4 A4 B4 C#5 | D5 4`), second: tune("r 8 D5 1 C#5 B4 A4 G4 F#4 G4 E4 | F#4 1 C#5 D5 A4 B4 F#4 G4 A4 | A4 1 A4 F#4 F#4 D5 A4 B4 A4 | F#4 1 E4 D4 C#4 B3 D4 B3 E4 | D5 1 C#5 B4 A4 G4 F#4 G4 E4 | F#4 4"), chords: chordsOf(GROUND.repeat(6) + "D D D D", 1) },
  "Greensleeves": { by: "Traditional", bpm: 50, bar: 2, lead: 1, flute: 12, split: 3, melody: tune("r 2 A4 1 | " + GREEN_A + "A4 3 A4 2 A4 1 | " + GREEN_A + "A4 3 A4 3 | " + GREEN_B + GREEN_B, 1 / 3), chords: chordsOf("Am | " + GREEN_CA + "Am Am | " + GREEN_CA + "Am Am | " + GREEN_CB + GREEN_CB, 1) },
  "New World": { by: "Dvořák", bpm: 52, bar: 4, flute: 0, split: 2, melody: tune(LARGO_A + LARGO_B + LARGO_B + LARGO_A + "Db5 4"), chords: chordsOf("Db Bbm | Ab Ab | Db Bbm | Ab Db | Gb Bbm | Gb Bbm | Gb Bbm | Gb Ab | Db Bbm | Ab Ab | Db Bbm | Ab Db | Db Db", 2) },
};
export const PIECE_NAMES = Object.keys(PIECES);

export const SECTIONS = ["Violins", "Violas", "Cellos", "Basses", "Flutes", "Horns", "Harp", "Timpani"];
const HORN = { attack: .07, release: .22, gain: .5, vib: 3, build(v) { const f = v.filter("lowpass", 600, .8), s = v.shaper(1.3), a = [-4, 4].map(d => v.osc("sawtooth", d, .34, f)), b = v.osc("triangle", 0, .3, f); f.connect(s); s.connect(v.out); return (p, g) => { a.forEach(o => g(o.frequency, p.hz)); g(b.frequency, p.hz); g(f.frequency, Math.min(6500, p.hz * (1.5 + 5 * p.level * (.4 + .6 * p.bright)))); }; } };
const bows = (n, spread, loose) => v => { const a = Array.from({ length: n }, (_, i) => v.bow((i - (n - 1) / 2) * spread, loose)); return (p, g) => a.forEach((b, i) => { g(b.frequency, p.hz); b.set(p.level * (.85 + .1 * i), p.bright * .85); }); };
// how each section sounds and where it sits, left to right
const SOUND = {
  Violins: { patch: { attack: .07, release: .22, vib: 9, gain: .34, bowed: "violin", build: bows(3, 8, 5) }, pan: -.45, lanes: 2 },
  Violas: { patch: { attack: .09, release: .28, vib: 7, gain: .3, bowed: "section", build: bows(2, 7, 5) }, pan: -.12, lanes: 2 },
  Cellos: { patch: { attack: .06, release: .24, vib: 9, gain: .42, bowed: "cello", build: bows(2, 6, 4) }, pan: .28, lanes: 1 },
  Basses: { patch: { attack: .08, release: .3, vib: 3, gain: .5, bowed: "cello", build: bows(2, 5, 4) }, pan: .5, lanes: 1 },
  Flutes: { patch: { ...INSTRUMENTS.Flute, octave: 0, gain: .36 }, pan: -.18, lanes: 1 },
  Horns: { patch: HORN, pan: .15, lanes: 2 },
};

/** The nearest note with one of these pitch classes to x. */
const near = (pcs, x) => { let b = x, d = 99; for (let m = Math.round(x) - 7; m <= x + 7; m++) if (pcs.includes(((m % 12) + 12) % 12) && Math.abs(m - x) < d) { d = Math.abs(m - x); b = m; } return b; };
const within = (pc, lo) => lo + ((pc - lo) % 12 + 12) % 12;                       // the first note of that pitch class from lo up
/** Writes everyone's part: { section: [lane: [{ p, t, d, v }]] }. */
export function arrange(P) {
  const end = P.chords.at(-1).t + P.chords.at(-1).d, joined = []; for (const c of P.chords) { const l = joined.at(-1); if (l && l.name === c.name && ((c.t - (P.lead || 0)) % P.bar)) l.d += c.d; else joined.push({ ...c }); }
  const mel = P.melody.map(n => ({ ...n, v: 1 })), at = t => mel.findLast(n => n.t <= t + .01)?.p ?? 72, long = (fn, v = .75) => joined.map((c, i) => ({ p: fn(c, i), t: c.t, d: c.d, v }));
  let a = 62, b = 57, h1 = 60, h2 = 53; const parts = {
    Violins: [mel, P.second ? P.second.map(n => ({ ...n, v: .7 })) : long(c => near(c.pcs, Math.min(at(c.t) - 5, 72)), .55)],
    Violas: [long(c => a = near(c.pcs, a * .6 + 62 * .4)), long(c => b = near(c.pcs.filter(p => p !== a % 12), b * .6 + 56 * .4))],
    Cellos: [[]], Basses: [long(c => within(c.root, 31), .9)], Flutes: [mel.map(n => ({ ...n, p: n.p + P.flute, v: .8 }))],
    Horns: [long(c => h1 = near([c.pcs[0], c.pcs[1]], h1 * .6 + 60 * .4), .7), long(c => h2 = near([c.pcs[0], c.pcs[2]], h2 * .6 + 53 * .4), .7)], Harp: [[]], Timpani: [[]],
  };
  const home = P.chords[0].root; for (let t = 0; t < end - .01; t++) {
    const c = P.chords.findLast(c => c.t <= t), beat = ((t - (P.lead || 0)) % P.bar + P.bar) % P.bar, last = t >= end - P.bar && c.name === P.chords.at(-1).name && P.chords.filter(x => x.t >= t).every(x => x.name === c.name), low = within(c.root, 41), fresh = P.chords.some(x => x.t === t), i = Math.round(t - joined.findLast(x => x.t <= t).t);
    if (last) { if (parts.Cellos[0].at(-1)?.end) continue; const d = end - t; parts.Cellos[0].push({ p: low, t, d, v: .85, end: true }); [0, 7, 12, 16, 19, 24].forEach((s, k) => parts.Harp[0].push({ p: within(c.root, 43) + (s === 16 ? 12 + (c.pcs[1] - c.root + 12) % 12 : s), t: t + k * .09, d: 2, v: .9 })); for (let k = 0; k < Math.min(d, 2) * 7; k++) parts.Timpani[0].push({ p: within(home, 38), t: t + k / 7, d: .2, v: .35 + .3 * k / 14 }); parts.Timpani[0].push({ p: within(home, 38), t: t + Math.min(d, 2), d: 1, v: 1 }); continue; }
    parts.Cellos[0].push({ p: low + [0, 7, 12, 7][i % 4], t, d: 1, v: .8 });
    const third = (c.pcs[1] - c.root + 12) % 12, run = P.split === 3 ? [0, 7, 12, 12 + third, 12, 7] : [0, 7, 12, 12 + third, 19, 12 + third, 12, 7], n = P.split; for (let k = 0; k < n; k++) parts.Harp[0].push({ p: within(c.root, 48) + run[(i * n + k) % run.length], t: t + k / n, d: 1, v: k ? .6 : .85 });
    if (beat === 0 && fresh) { const pc = c.pcs.includes(home) ? home : c.pcs.includes((home + 7) % 12) ? (home + 7) % 12 : null; if (pc != null) parts.Timpani[0].push({ p: within(pc, 38), t, d: 1, v: .8 }); }
  }
  return { parts, end };
}

export class Orchestra {
  constructor(A, midi) {
    this.A = A; const c = this.ctx = A.ctx; this.midi = midi; this.synth = new AirSynth(A); this.synth.chorus.gain.value = 0; this.synth.dry.gain.value = .55; this.now = {}; this.seat = {}; this.voices = {}; this.id = 0;
    SECTIONS.forEach((n, i) => {
      const S = SOUND[n], g = this.seat[n] = c.createGain(); g.gain.value = 0; g.connect(S ? this.synth.into(S.patch) : this.synth.mix);
      if (S) this.voices[n] = Array.from({ length: S.lanes }, (_, k) => { const v = new Voice(c, { ...S.patch, octave: 0 }, g, this.synth.noiseBuffer, k, midi?.voice(i)); v.pan.pan.value = S.pan + (k ? .12 : 0); return v; });
    });
    this.harp = new AudioWorkletNode(c, "strings", { numberOfInputs: 0, outputChannelCount: [2] }); this.harp.connect(this.seat.Harp);
  }
  load(piece) { const { parts, end } = arrange(PIECES[piece]); this.parts = parts; this.end = end; this.from = -1; }
  /** Going back to the start, or jumping. */
  jump(pos) { this.from = pos - .001; }
  /**
   * Plays up to pos (beats). period: ms per beat. loud 0..1. levels: { section: 0..1.3 }. sounding: false silences everyone.
   * this.now holds what each section is doing, for drawing.
   */
  play(pos, period, loud, levels, sounding) {
    const t = this.ctx.currentTime, bright = .25 + .6 * loud;
    SECTIONS.forEach((n, i) => {
      const lv = levels[n], lanes = this.parts[n]; this.seat[n].gain.setTargetAtTime(lv * { Harp: 1.7, Timpani: 1 }[n] || lv, t, .06); let going = 0;
      if (this.voices[n]) this.voices[n].forEach((v, k) => {
        const list = lanes[k]; let j = v.at || 0; if (j >= list.length || list[j].t > pos) j = 0; while (j < list.length - 1 && list[j + 1].t <= pos) j++; v.at = j; const m = list[j], left = m ? (m.t + m.d - pos) * period : 0, on = sounding && m && m.t <= pos && left > 0;
        const lift = !on ? 0 : m.d > .2 && left < 55 && list[j + 1] ? .3 : 1; const level = on ? clamp((.16 + .84 * loud) * m.v * lift, .02, 1) : 0;
        if (lv > .01 || v.was) v.set({ hz: m ? noteHz(m.p) : 0, level: lv > .01 ? level : 0 }, bright, .008); v.was = lv > .01; if (lv > .01) going = Math.max(going, level);
      });
      else if (sounding) for (const m of lanes[0]) { if (m.t > pos) break; if (m.t <= this.from) continue; if (lv > .01) { const v = clamp((.12 + .88 * loud) * m.v, .03, 1); this[n === "Harp" ? "pluck" : "drum"](m.p, v, i, lv, m.d * period / 1000); going = 1; this.now[n + "At"] = performance.now(); } }
      if (!this.voices[n]) going = Math.exp(-(performance.now() - (this.now[n + "At"] || -1e9)) / 350); this.now[n] = going;
    });
    if (sounding) this.from = pos;
  }
  pluck(p, v, part, lv, sec) { const hz = noteHz(p); this.harp.port.postMessage({ type: "pluck", id: "o" + this.id++ % 24, f: hz, vel: v * .8, pos: .3 - .1 * v, pan: -.55, sustain: .75, at: this.ctx.currentTime }); this.midi?.hit("harp" + this.id % 24, hz, v * Math.min(1, lv), { sec: Math.max(.3, sec), part: part / 2 }); }
  /** A drum head: a few close tones that sag slightly in pitch, and the soft thud of the stick. */
  drum(p, v, part, lv) {
    const c = this.ctx, t = c.currentTime, hz = noteHz(p), out = c.createGain(), pan = c.createStereoPanner(); pan.pan.value = .4; out.gain.value = v * .8; out.connect(pan); pan.connect(this.seat.Timpani);
    for (const [r, g, d] of [[1, .8, .75], [1.504, .42, .5], [1.99, .24, .34], [2.44, .13, .22], [2.89, .07, .16]]) { const o = c.createOscillator(), a = c.createGain(); o.frequency.setValueAtTime(hz * r * (1 + .035 * v), t); o.frequency.setTargetAtTime(hz * r, t, .035); a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(g * (r > 1.6 ? .4 + .6 * v : 1), t + .004); a.gain.setTargetAtTime(0, t + .006, d); o.connect(a); a.connect(out); o.start(t); o.stop(t + d * 6); }
    const s = c.createBufferSource(), f = c.createBiquadFilter(), a = c.createGain(); s.buffer = this.synth.noiseBuffer; f.type = "lowpass"; f.frequency.value = 260 + 900 * v; a.gain.setValueAtTime(.6 * v, t); a.gain.setTargetAtTime(0, t, .018); s.connect(f); f.connect(a); a.connect(out); s.start(t, Math.random()); s.stop(t + .2);
    this.midi?.hit("timp", hz, v * Math.min(1, lv), { sec: .8, part: part / 2 });
  }
}
