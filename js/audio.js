// Shared sound foundation: one low-latency context, a room reverb, and a master bus that can't clip.
import { minder } from "./phone.js";

/** Builds { ctx, bus, room, out, setVolume(v), setRoom(v) }. Send dry sound to `bus`; `room` is a reverb send. */
export function makeAudio({ volume = .8, room = .2, roomSeconds = 1.8, roomDark = .5 } = {}) {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) throw new Error("This browser can't make sound (no Web Audio).");
  const ctx = makeAudio.ctx = new AC({ latencyHint: "interactive" }), wake = () => { if (ctx.state !== "running") ctx.resume().catch(() => {}); };
  for (const t of ["pointerdown", "keydown", "touchend"]) addEventListener(t, wake, true); minder(ctx);            // browsers hold sound back until there's been a click or a key
  const bus = ctx.createGain(), send = ctx.createGain(), verb = ctx.createConvolver(), wet = ctx.createGain();
  const master = ctx.createGain(), limiter = ctx.createDynamicsCompressor();
  verb.buffer = roomImpulse(ctx, roomSeconds, roomDark);
  // fast, high-ratio, high-threshold: transparent until several loud things land together
  limiter.threshold.value = -5; limiter.knee.value = 4; limiter.ratio.value = 14; limiter.attack.value = .002; limiter.release.value = .12;
  wet.gain.value = room; master.gain.value = volume;
  bus.connect(master); bus.connect(send); send.connect(verb); verb.connect(wet); wet.connect(master);
  master.connect(limiter); limiter.connect(ctx.destination);
  const glide = (p, v) => p.setTargetAtTime(v, ctx.currentTime, .03);
  let level = volume, muted = false; const apply = () => glide(master.gain, muted ? 0 : level);
  return { ctx, bus, room: send, out: master, setVolume(v) { level = v; apply(); }, setMute(on) { muted = on; apply(); }, setRoom: v => glide(wet.gain, v) };
}

/** A stereo room: a few early reflections, then a diffuse tail whose highs die away first, like a real space. */
export function roomImpulse(ctx, seconds, dark = .5) {
  const sr = ctx.sampleRate, n = Math.floor(sr * seconds), b = ctx.createBuffer(2, n, sr);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c); let lp = 0;
    const start = Math.floor(sr * .012);
    for (let i = start; i < n; i++) {
      const x = (i - start) / (n - start);
      const k = Math.max(.03, (1 - dark * .55) * Math.pow(1 - x, 1.6));       // closing lowpass
      lp += k * ((Math.random() * 2 - 1) - lp);
      d[i] = lp * Math.pow(1 - x, 2.8) * Math.min(1, (i - start) / (sr * .02));
    }
    for (let e = 0; e < 7; e++) d[Math.floor(sr * (.007 + .009 * e + Math.random() * .006))] += (Math.random() < .5 ? -1 : 1) * .5 * Math.pow(.75, e);
    let p = 0; for (let i = 0; i < n; i++) p += d[i] * d[i];
    const g = 1 / Math.sqrt(p || 1); for (let i = 0; i < n; i++) d[i] *= g;        // same loudness whatever the length
  }
  return b;
}
export const noteHz = m => 440 * Math.pow(2, (m - 69) / 12);
export const hzNote = f => 69 + 12 * Math.log2(f / 440);
const NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
export const noteName = m => { m = Math.round(m); return NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1); };
