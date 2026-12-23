// Sends what you play to a music program (a DAW) or a synth, as MIDI.
//
// Every sounding note is a voice. In expressive mode (MPE) each voice has its own channel, so each can slide and
// swell separately and microtonal scales stay in tune. In simple mode the hand plays channel 1, for programs that
// don't know MPE.
const SUPPORTED = "requestMIDIAccess" in navigator, KEY = "airMidi", clampInt = (v, a, b) => Math.max(a, Math.min(b, Math.round(v)));
const hzToMidi = hz => 69 + 12 * Math.log2(hz / 440);

export class Midi {
  /** plain: a controller that only sends control changes, so it leaves the note settings alone. */
  constructor({ plain = false } = {}) { this.plain = plain; this.out = null; this.access = null; this.mpe = true; this.mute = false; this.slide = false; this.voices = new Set(); this.held = new Map(); this.next = 0; this.sent = 0; this.changed = () => {}; try { Object.assign(this, JSON.parse(localStorage.getItem(KEY) || "{}")); } catch {} }
  get on() { return !!this.out; }
  get range() { return this.mpe ? 48 : 2; }
  save() { try { localStorage.setItem(KEY, JSON.stringify({ want: this.want, mpe: this.mpe, mute: this.mute })); } catch {} }
  async connect() { this.access ||= await navigator.requestMIDIAccess(); this.access.onstatechange = () => this.pick(); this.pick(); }
  outputs() { return this.access ? [...this.access.outputs.values()].filter(o => o.state !== "disconnected") : []; }
  /** Chooses an output by id; with none given, last time's, or the first there is. */
  pick(id = this.want) {
    const list = this.outputs(), o = list.find(o => o.id === id) || list[0] || null; if (o !== this.out) { this.panic(); this.out = o; if (o) { this.want = o.id; this.save(); this.setup(); } } this.changed();
  }
  set(key, v) { this.panic(); this[key] = v; this.save(); this.setup(); this.changed(); }
  leave() { this.panic(); this.out = null; this.access && (this.access.onstatechange = null); this.access = null; this.want = null; this.save(); this.changed(); }
  /** Tells the receiver which channels to expect and how far a full bend goes. */
  setup() { const rpn = (ch, n, v) => { this.send(0xb0 | ch, 101, 0); this.send(0xb0 | ch, 100, n); this.send(0xb0 | ch, 6, v); this.send(0xb0 | ch, 38, 0); }; if (!this.out || this.plain) return; rpn(0, 6, this.mpe ? 15 : 0); for (let c = this.mpe ? 1 : 0; c < 16; c++) if (this.mpe || c !== 9) rpn(c, 0, this.range); }
  send(a, b, c, at) { if (!this.out) return; try { this.out.send(c == null ? [a, b] : [a, b, c], at); } catch { return; } if ((a & 0xf0) === 0x90) { this.sent++; this.last = performance.now(); } }
  bend(ch, semis, at) { const v = clampInt(8192 + 8191 * semis / this.range, 0, 16383); this.send(0xe0 | ch, v & 127, v >> 7, at); return v; }
  /** The next free channel, passing over ones still sounding if it can. */
  channel(simple) { if (!this.mpe) return simple; const busy = new Set([...[...this.voices].filter(v => v.note != null).map(v => v.ch), ...[...this.held.values()].map(h => h.ch)]); for (let i = 0; i < 15; i++) { const c = 1 + (this.next + i) % 15; if (!busy.has(c)) { this.next = c; return c; } } this.next = (this.next + 1) % 15; return 1 + this.next; }
  /** A continuous voice: set({ hz, level }, bright, twist) as often as you like, then stop(). part: 0 the hand itself, 1 anything playing on its own. */
  voice(part = 0) { const v = new MidiVoice(this, part); this.voices.add(v); if (!this.timer) this.timer = setInterval(() => this.voices.forEach(v => v.tick()), 8); return v; }
  /** One struck note. Striking the same id again ends the note before it. */
  hit(id, hz, level, { sec = .5, at, part = 1 } = {}) {
    if (!this.out) return; const m = hzToMidi(hz), note = clampInt(m, 0, 127); this.end(id); const ch = this.channel(part * 2), when = at && at > performance.now() ? at : undefined, off = m - note;
    if (this.mpe || Math.abs(off) > .03) this.bend(ch, off, when); this.send(0x90 | ch, note, clampInt(level * 127, 1, 127), when);
    const h = { ch, note, when: when || 0 }; h.timer = setTimeout(() => { if (this.held.get(id) === h) this.end(id); }, sec * 1000 + Math.max(0, (when || 0) - performance.now())); this.held.set(id, h);
  }
  end(id) { const h = this.held.get(id); if (!h) return; clearTimeout(h.timer); this.held.delete(id); this.send(0x80 | h.ch, h.note, 0, h.when > performance.now() ? h.when + 1 : undefined); }
  tune(id, hz) { const h = this.held.get(id); if (h && this.mpe) this.bend(h.ch, hzToMidi(hz) - h.note); }
  drum(note, level, at) { const when = at && at > performance.now() ? at : undefined, t = (when || performance.now()) + 90; this.send(0x99, note, clampInt(level * 127, 1, 127), when); this.send(0x89, note, 0, t); }
  /** Silences everything, whatever state the receiver is in. */
  panic() { for (const h of this.held.values()) clearTimeout(h.timer); this.held.clear(); this.voices.forEach(v => { v.note = null; v.was = {}; }); if (this.out) for (let c = 0; c < 16; c++) { this.send(0xb0 | c, 123, 0); this.send(0xb0 | c, 120, 0); this.bend(c, 0); } }
}
class MidiVoice {
  constructor(m, part) { this.m = m; this.part = part; this.ch = 0; this.note = null; this.was = {}; this.now = 0; this.goal = 0; }
  set({ hz, level }, bright = .5, twist = 0) {
    const m = this.m; if (!m.on) return; if (level <= .02 || !hz) { this.off(); return; }
    const p = hzToMidi(hz), keep = this.note != null && (m.slide ? Math.abs(p - this.note) < m.range : Math.abs(p - this.note) < .52);      // sliding bends one held note; stepping plays a new one
    this.goal = p;
    if (!keep) {
      const old = this.note, was = this.ch, first = old == null; if (first) this.ch = m.channel(this.part); this.note = clampInt(p, 0, 127); this.now = p; this.was.bend = null; this.control(level, bright, twist, true);
      this.sendBend(); m.send(0x90 | this.ch, this.note, first ? 96 : clampInt(40 + 80 * level, 1, 127)); if (!first && old !== this.note) m.send(0x80 | was, old, 0);        // the new note starts before the old one ends, so synths play it joined
    } else this.control(level, bright, twist);
  }
  control(level, bright, twist, all) { for (const [n, v] of [[11, level], [74, bright], [1, twist]]) { const k = clampInt(v * 127, 0, 127); if (all || this.was[n] !== k) { this.was[n] = k; this.m.send(0xb0 | this.ch, n, k); if (n === 11 && this.m.mpe) this.m.send(0xd0 | this.ch, k); } } }
  sendBend() { const v = Math.max(-this.m.range, Math.min(this.m.range, this.now - this.note)), k = Math.round(v * 8191 / this.m.range); if (k !== this.was.bend) { this.was.bend = k; this.m.bend(this.ch, v); } }
  /** Fills in the bend between camera frames, so slides are smooth. */
  tick() { if (this.note == null) return; const d = this.goal - this.now; if (Math.abs(d) < .002 && this.was.bend != null) return; this.now = Math.abs(d) < .004 ? this.goal : this.now + d * .28; this.sendBend(); }
  off() { if (this.note == null) return; this.m.send(0x80 | this.ch, this.note, 0); this.note = null; }
  stop() { this.off(); this.m.voices.delete(this); }
}

/** Adds the MIDI button and its panel to a page's controls. onMute(bool) silences the page's own sound. */
export function midiPanel(midi, onMute) {
  const box = document.createElement("section"); box.className = "midi"; const mac = /Mac/.test(navigator.platform), dock = document.querySelector(".dock:not(.one)");
  box.innerHTML = `<h3>MIDI <i></i></h3><p class="help lead">${midi.plain ? "Shape sounds in your music software with your hands." : "Play the instruments in your music software with your hands."}</p><button class="btn primary go">Connect</button>
    <div class="set" hidden><div class="pick"><label for="midiOut">Send to</label><select id="midiOut"></select></div><label class="check mpe"><input type="checkbox" id="midiMpe"> Expressive (MPE)</label><p class="help mpe">Every note bends and swells on its own. Turn it off if your software only follows one channel.</p><label class="check mute"><input type="checkbox" id="midiMute"> Mute the sound here</label><button class="btn bye">Disconnect</button></div>
    <p class="help say" role="status"></p><details class="rec"><summary>How to set it up</summary><ol class="help">${mac
      ? "<li>Open <b>Audio MIDI Setup</b> on your Mac. Choose Window, then Show MIDI Studio.</li><li>Double-click <b>IAC Driver</b> and tick “Device is online”.</li><li>Connect here and choose the IAC bus.</li><li>In your music software, choose the IAC bus as the track's MIDI input.</li>"
      : "<li>Install a virtual MIDI cable, such as loopMIDI on Windows, and add a port.</li><li>Connect here and choose that port.</li><li>In your music software, choose the same port as the track's MIDI input.</li>"}<li>Keep this window in view beside your software. Browsers pause pages they can't see.</li></ol></details>`;
  dock.insertBefore(box, dock.lastElementChild); const q = s => box.querySelector(s);
  const show = err => {
    const list = midi.outputs(), on = midi.on; q("i").className = on ? "on" : ""; q(".go").hidden = !!midi.access || !SUPPORTED; q(".set").hidden = !midi.access; q(".lead").hidden = !!midi.access;
    q("#midiOut").replaceChildren(...list.map(o => new Option(o.name || "MIDI output", o.id, false, o === midi.out))); q("#midiMpe").checked = midi.mpe; q("#midiMute").checked = midi.mute;
    q(".say").textContent = err || (!SUPPORTED ? "This browser can't send MIDI. Chrome, Edge and Firefox can." : midi.access && !list.length ? "Nothing to send to yet. Follow the steps below; it will appear here by itself." : ""); onMute(on && midi.mute); if (midi.plain) box.querySelectorAll(".mpe, .mute").forEach(e => { e.hidden = true; });
  };
  midi.changed = show; q(".go").addEventListener("click", () => midi.connect().catch(() => show("The browser didn't allow MIDI. You can change that in its site settings.")));
  q("#midiOut").addEventListener("change", e => midi.pick(e.target.value)); q("#midiMpe").addEventListener("change", e => midi.set("mpe", e.target.checked)); q("#midiMute").addEventListener("change", e => { midi.mute = e.target.checked; midi.save(); show(); }); q(".bye").addEventListener("click", () => midi.leave());
  addEventListener("pagehide", () => midi.panic()); document.addEventListener("visibilitychange", () => { if (document.hidden) midi.panic(); });
  setInterval(() => q("i").classList.toggle("busy", performance.now() - (midi.last || -1e9) < 140), 70);
  if (SUPPORTED && midi.want) navigator.permissions?.query({ name: "midi" }).then(p => { if (p.state === "granted") midi.connect().catch(() => {}); }).catch(() => {});      // reconnect quietly if it was allowed before
  show(); return box;
}
