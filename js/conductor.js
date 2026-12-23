// Conductor: an orchestra that follows your hands. One hand beats time. The other shapes the loudness, brings sections in
// and out, and closes to stop everyone. With a single hand, bigger beats are louder.
import { T, hue, rgbOf } from "./theme.js";
import { Hands, PointFilter, clamp, mix, drawHand, glow } from "./hands.js";
import { makeSession } from "./session.js";
import { makeGuide, drawNudge, wave, hold, reps, collect, more } from "./guide.js";
import { makeAudio } from "./audio.js";
import { Midi, midiPanel } from "./midi.js";
import { BeatFinder, Follower } from "./beat.js";
import { Orchestra, loadEngines, PIECES, PIECE_NAMES, SECTIONS } from "./orchestra.js";
import { BAR, layoutBar, sideButtons, drawBar, drawToast, drawPointers, barAt, zoomFor, pill } from "./ui.js";
import { phone, onShape, dpr as pixels } from "./phone.js";
import { Palette, layoutTips, tipAt, drawTips } from "./palette.js";

const $ = id => document.getElementById(id), canvas = $("overlay"), stage = $("stage");
const PLAYERS = { Strings: ["Violins", "Violas", "Cellos", "Basses"], Winds: ["Flutes", "Horns", "Harp"], Everyone: SECTIONS };
const S = { piece: PIECE_NAMES[0], side: "Right", stop: "Wait", on: ["Violins", "Violas", "Cellos", "Basses"], level: {}, vol: .8, room: .45 }; try { Object.assign(S, JSON.parse(localStorage.getItem("airConductor") || "{}")); } catch {}
if (!PIECES[S.piece]) S.piece = PIECE_NAMES[0]; for (const n of SECTIONS) S.level[n] ??= .8;
const save = () => { try { localStorage.setItem("airConductor", JSON.stringify(S)); } catch {} };
const did = { beats: 0, cuts: 0, toggles: 0, levels: 0, pieces: 0, size: 0, at: -1e9 }; let guide = null, A = null, orch = null, building = null, done = 0;
const midi = new Midi(), follow = new Follower(60000 / PIECES[S.piece].bpm), beatsIn = p => p.chords.at(-1).t + p.chords.at(-1).d;

const hands = new Hands(stage, { onPinch(h) { h.ui = press(h.aim, h); }, onDrop(h) { palette.release(h, bar()); drop(h); h.ui = false; }, onLost(h) { if (palette.owner === h) palette.owner = null; h.sec = null; if (h === beater) beater = null; if (h === shaper) shaper = null; } });
const session = makeSession({ page: "conductor", hands, ensureAudio, tips: "Raise a hand and beat time." }), say = session.status;
function ensureAudio() {
  building ||= (async () => { A = makeAudio({ volume: S.vol, room: S.room, roomSeconds: 3.2, roomDark: .6 }); const waking = A.ctx.resume(); await loadEngines(A.ctx); await waking; const o = new Orchestra(A, midi); o.load(S.piece); o.jump(follow.pos); A.setMute(midi.on && midi.mute); orch = o; })().catch(e => { building = null; say(e.message, "err"); throw e; });
  return building.then(async () => { if (A.ctx.state === "suspended") await A.ctx.resume(); return A.ctx; });
}

// ---------- which hand does what ----------
let lastSwing = -1e9, beater = null, shaper = null, loud = .5, wish = .5;
const mouse = { id: "mouse", down: false, hover: false, aim: { x: .5, y: .5 }, size: .1 };
function roles() {
  const s = S.side === "Right" ? 1 : -1, l = hands.list().sort((a, b) => s * (b.palm.x - a.palm.x));
  if (l.length > 1) { if (!l.includes(beater) || beater !== l[0] && s * (l[0].palm.x - beater.palm.x) > .12) beater = l[0]; shaper = l.find(h => h !== beater); }
  else { if (!l.includes(beater)) beater = l[0] || null; shaper = null; }
}
const away = h => h.ui || h.sec || h.aim.y < (phone.on ? BAR : .1) && sectionAt(h.aim) < 0 || palette.over(h.aim, bar());
function hear(h, x, y, t) {                               // follows one hand's up and down
  h.find ||= new BeatFinder(); const dt = h.beatT ? (t - h.beatT) / 1000 : 0, was = h.beatY; h.beatT = t; h.beatY = y; if (was == null || dt <= 0 || dt > .25) return;
  const size = h.find.next((y - was) * hands.ar() / hands.unit() / dt / h.size, dt, t); if (size) beat(t, size, x, y);
}
const onResult = hands.onResult.bind(hands); hands.onResult = (res, t) => {
  onResult(res, t); roles(); if (guide?.busy()) return;
  for (const h of hands.list()) if (h.sec) { if (h.open < .14) h.sec = null; else dragLevel(h); }             // a closing fist passes through a pinch, but isn't one
  if (beater && !away(beater)) { beater.steady ||= new PointFilter(6, 40); const p = beater.steady.next(beater.palm.x, beater.palm.y, t); hear(beater, p.x, p.y, t); } else if (beater) { beater.beatY = null; }
  if (shaper && !shaper.ui && !shaper.sec && !palette.over(shaper.aim, bar())) {
    if (shaper.open > .4) wish = clamp((.84 - shaper.palm.y) / .42, 0, 1);
    if (shaper.open < .14) { shaper.shut ||= t; if (t - shaper.shut > 90 && follow.on) cut(); } else shaper.shut = 0;
  }
};
/** One beat of the hand: size in palm lengths. */
function beat(t, size, x, y) {
  if (shaper && shaper.open < .14) return;                // a closed fist keeps them quiet
  if (!shaper) wish = clamp((size - .55) / 2.3, 0, 1); did.size = size; ensureAudio().catch(() => {});
  const since = t - lastSwing; lastSwing = t; if (done) { if (t - done < 1100 || since < 1000 && t - done < 6000) return; restart(); }        // the end is the end, even if your hand carries on a little
  if (!follow.beat(t)) return; did.beats++; did.at = t; const P = PIECES[S.piece]; marks.push({ t: performance.now(), x, y, n: ((follow.k - (P.lead || 0)) % P.bar + P.bar) % P.bar + 1, s: clamp(size / 2.5, .25, 1) }); if (marks.length > 6) marks.shift();
}
function cut() { follow.cut(); did.cuts++; cutAt = performance.now(); }
function restart() { done = 0; follow.reset(60000 / PIECES[S.piece].bpm); orch?.jump(0); }
/** Still on its way to another beat? A hand is briefly still at the top of every swing, so give it a moment. */
const swinging = (h, now) => { if (h?.find?.speed > .7) h.swung = now; return !!h && now - (h.swung || -1e9) < 260; };
let ticked = performance.now(), cutAt = -1e9, alone = 0;
setInterval(() => {
  const now = performance.now(), dt = Math.min(60, now - ticked); ticked = now; loud += (wish - loud) * (1 - Math.exp(-dt / 220));
  const h = beater || (mouse.down ? mouse : null), busy = h && (h.ui || h.sec), end = beatsIn(PIECES[S.piece]); alone = h || S.stop === "Play on" || now - did.at < 2600 ? 0 : alone || now; if (alone && now - alone > 400 && follow.on) follow.cut();        // nobody's there: rest
  if (guide?.busy() && follow.on) follow.cut();
  const pos = follow.advance(now, dt, swinging(h, now), S.stop === "Play on" || !!busy || now - space < follow.P * 1.3); if (pos >= end && !done) { done = now; follow.cut(); }
  orch?.play(Math.min(pos, end - .001), follow.P, loud, Object.fromEntries(SECTIONS.map(n => [n, S.on.includes(n) ? S.level[n] : 0])), follow.on && !done);
}, 12);
document.addEventListener("visibilitychange", () => { if (document.hidden) { follow.cut(); hands.clear(); beater = shaper = null; } });

// ---------- the sections ----------
const TILE = { top: .125, w: .172, h: .135 }, ROWS = [["Harp", "Flutes", "Horns", "Timpani"], ["Violins", "Violas", "Cellos", "Basses"]];
/** Two rows, bending towards you at the ends. */
const wide = () => ROWS.flatMap((r, j) => r.map((n, i) => { const u = (i - 1.5) / 1.5, w = TILE.w, x = .5 + u * (j ? .345 : .3), y = TILE.top + .012 + j * (TILE.h + .02) + .03 * u * u; return { n, i: SECTIONS.indexOf(n), x0: x - w / 2, x1: x + w / 2, y0: y, y1: y + TILE.h }; }));
/** On a phone, straight rows just under the bar: all eight across if they're wide enough to pinch, or four and four. */
function close() {
  const { W, H, tall } = phone, cols = W / 8 > 76 ? 8 : 4, m = 8, g = 6, w = (W - 2 * m - g * (cols - 1)) / cols, h = tall ? 74 : cols > 4 ? 66 : 52, top = BAR * H + 6;
  return ROWS.flat().map((n, i) => { const x = m + i % cols * (w + g), y = top + Math.floor(i / cols) * (h + g); return { n, i: SECTIONS.indexOf(n), x0: x / W, x1: (x + w) / W, y0: y / H, y1: (y + h) / H }; });
}
let seats = []; onShape(() => { seats = phone.on ? close() : wide(); });
const sectionAt = p => seats.findIndex(s => p.x > s.x0 - .008 && p.x < s.x1 + .008 && p.y > s.y0 - .008 && p.y < s.y1 + .008);
function toggle(n) { S.on = S.on.includes(n) ? S.on.filter(k => k !== n) : [...S.on, n]; did.toggles++; save(); }
function dragLevel(h) { const s = h.sec, d = s.y - h.aim.y; if (Math.abs(d) > .025) s.moved = true; if (s.moved) { S.level[s.n] = clamp(s.from + d / .22, .1, 1.2); if (!S.on.includes(s.n)) S.on = [...S.on, s.n]; } }
function drop(h) { const s = h.sec; h.sec = null; if (!s) return; if (s.moved) { did.levels++; save(); } else toggle(s.n); }

// ---------- controls ----------
const mark = (el, v) => document.querySelectorAll(`#${el} .btn`).forEach(b => { const on = b.textContent === v; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); });
function setPiece(n) { S.piece = n; did.pieces++; restart(); orch?.load(n); orch?.jump(0); mark("pieces", n); save(); say(`${n}, ${PIECES[n].by}. ${PIECES[n].bar} beats in a bar.`); }
const setStop = v => { S.stop = v; mark("stops", v); save(); }, setSide = v => { S.side = v; beater = null; mark("sides", v); save(); };
const chips = (el, names, fn) => names.forEach(n => { const b = document.createElement("button"); b.className = "btn"; b.textContent = n; b.addEventListener("click", () => { ensureAudio().catch(() => {}); fn(n); }); $(el).append(b); });
chips("pieces", PIECE_NAMES, setPiece); chips("sides", ["Right", "Left"], setSide); chips("stops", ["Wait", "Play on"], setStop); mark("pieces", S.piece); mark("sides", S.side); mark("stops", S.stop);
$("balanceBtn").addEventListener("click", () => { for (const n of SECTIONS) S.level[n] = .8; save(); say("Every section is even again."); });
$("vol").value = S.vol; $("verb").value = S.room; $("vol").addEventListener("input", () => { S.vol = +$("vol").value; A?.setVolume(S.vol); save(); }); $("verb").addEventListener("input", () => { S.room = +$("verb").value; A?.setRoom(S.room); save(); });
const who = () => Object.keys(PLAYERS).find(k => PLAYERS[k].length === S.on.length && PLAYERS[k].every(n => S.on.includes(n))) || (S.on.length ? "Your own" : "No one");
const palette = new Palette(() => [
  { id: "piece", cap: "Piece", w: .125, cell: .15, value: S.piece, options: PIECE_NAMES.map(v => ({ v, label: v })), pick: setPiece },
  { id: "who", cap: "Players", w: .09, value: who(), label: who(), options: Object.keys(PLAYERS).map(v => ({ v, label: v })), pick: v => { S.on = [...PLAYERS[v]]; did.toggles++; save(); } },
  { id: "stop", cap: "If you stop", w: .09, value: S.stop, label: S.stop === "Wait" ? "They wait" : "Play on", options: [{ v: "Wait", label: "They wait" }, { v: "Play on", label: "Play on" }], pick: setStop },
]);
const bar = () => !guide?.ready() ? [] : layoutBar([...palette.items({ piece: "piece" }[guide.lesson()]), { id: "again", label: "From the top", w: .105 }], sideButtons(guide));
function tips() {
  if (!session.live() || guide.active() || guide.busy()) return []; const moving = beater?.find?.speed > .7, sec = hands.list().some(h => h.sec);
  return layoutTips([{ move: "Beat up and down", does: follow.waiting ? "they're waiting for you" : "sets the tempo", lesson: "beat", on: moving },
    shaper ? { move: "Other hand up or down", does: "loudness", lesson: "shape", level: loud } : { move: "Bigger beats", does: "louder", lesson: "size", level: loud }, shaper ? { move: "Close it", does: "stops everyone", lesson: "cut", on: performance.now() - cutAt < 900 } : { move: "Raise your other hand", does: "shape the loudness", lesson: "shape" },
    { move: "Pinch a section", does: "bring it in or out", lesson: "section", on: sec }, { move: "Pinch it and drag", does: "its loudness", lesson: "balance" }]);
}
function press(p, by) {
  if (guide?.press(p.x, p.y)) return true; const b = barAt(p, bar()); if (palette.press(p, by, bar(), b)) return true;
  if (b) { ({ again: () => { restart(); follow.cut(); }, moves: () => guide.toggle(), learn: () => guide.open(true), set: () => guide.settings(), fs: session.fullscreen })[b.id]?.(); return true; }
  const calm = by === mouse || Math.hypot(by.palmVel?.x || 0, by.palmVel?.y || 0) < .75, i = sectionAt(p); if (i >= 0 && calm) { by.sec = { n: seats[i].n, y: p.y, from: S.level[seats[i].n] }; return false; }       // a beating hand may well be pinched, as if holding a baton
  const t = calm && tipAt(p, tips()); if (t) { guide.practise(t.lesson); return true; } return false;
}
const at = e => { const r = stage.getBoundingClientRect(); return { x: clamp((e.clientX - r.left) / r.width, 0, 1), y: clamp((e.clientY - r.top) / r.height, 0, 1) }; };
stage.addEventListener("pointerdown", e => { mouse.aim = at(e); stage.setPointerCapture(e.pointerId); ensureAudio().catch(() => {}); if (press(mouse.aim, mouse) || mouse.sec) return; mouse.down = true; mouse.beatY = null; });
stage.addEventListener("pointermove", e => { mouse.aim = at(e); mouse.hover = true; if (mouse.sec) dragLevel(mouse); });
for (const t of ["pointerup", "pointercancel"]) stage.addEventListener(t, () => { palette.release(mouse, bar()); drop(mouse); mouse.down = false; }); stage.addEventListener("pointerleave", () => { mouse.hover = false; });
setInterval(() => { if (mouse.down && !hands.list().length) hear(mouse, mouse.aim.x, mouse.aim.y, performance.now()); }, 30);       // dragging the mouse beats time too
let space = -1e9; addEventListener("keydown", e => {
  if (e.repeat || e.metaKey || e.ctrlKey || e.target.closest?.("input, select, button")) return;
  if (e.key === " ") { e.preventDefault(); const l = loud; space = performance.now(); beat(space, 1.5, .5, .7); if (!shaper) wish = l; } if (/^[1-8]$/.test(e.key)) toggle(SECTIONS[e.key - 1]); if (e.key.toLowerCase() === "x") cut();
});

// ---------- drawing ----------
let marks = [], trail = [];
const speeds = [[56, "Largo"], [70, "Adagio"], [96, "Andante"], [116, "Moderato"], [150, "Allegro"], [1e9, "Presto"]], sizes = [[.12, "pp"], [.3, "p"], [.48, "mp"], [.66, "mf"], [.85, "f"], [2, "ff"]], wordFor = (l, v) => l.find(x => v <= x[0])[1];
function draw(t) {
  const dpr = pixels(), W = stage.clientWidth, H = stage.clientHeight, g = canvas.getContext("2d"), z = zoomFor(W), pts = [...hands.list().map(h => h.aim), ...(mouse.hover ? [mouse.aim] : [])], font = (s, w = 600) => { g.font = `${w} ${Math.round(clamp(s * z, 9, 60))}px system-ui`; };
  if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); } g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
  const P = PIECES[S.piece], phase = follow.pos % 1; g.lineCap = "round";
  for (const s of seats) {                                // each section: its players, swaying with the beat and glowing as they play
    const on = S.on.includes(s.n), rgb = rgbOf(hue(s.i)), k = on ? clamp(orch?.now[s.n] || 0, 0, 1) : 0, held = [...hands.list(), mouse].some(h => h.sec?.n === s.n), hot = !palette.open && pts.some(p => sectionAt(p) === seats.indexOf(s)), x = s.x0 * W, y = s.y0 * H, w = (s.x1 - s.x0) * W, h = (s.y1 - s.y0) * H, n = { Violins: 7, Violas: 6, Cellos: 5, Basses: 4, Flutes: 4, Horns: 4, Harp: 1, Timpani: 3 }[s.n];
    g.beginPath(); g.roundRect(x, y, w, h, 16 * z); g.fillStyle = `rgba(16,16,23,${on ? .74 : .5})`; g.fill(); if (k > .02) { g.fillStyle = `rgba(${rgb},${.08 + .24 * k * (.4 + .6 * S.level[s.n])})`; g.fill(); } { g.strokeStyle = held ? T.accent : hot || on ? `rgba(${rgb},${hot ? .95 : .45})` : "rgba(255,255,255,.12)"; g.lineWidth = held ? 3 : hot ? 2.5 : 1.5; g.stroke(); }
    for (let i = 0; i < n; i++) { const px = x + w * (n === 1 ? .5 : .14 + .72 * i / (n - 1)), r = Math.min(8 * z, h * .1, phone.on ? w * .05 : 99), sway = Math.sin(follow.pos * Math.PI + i * .35) * 5 * z * k, py = y + h * .27 - (s.i > 3 ? Math.max(0, 1 - phase * 3) * 4 * z * k : 0); if (k > .05) glow(g, px + sway * .4, py, r * 3.4, rgb, .5 * k); g.beginPath(); g.arc(px + sway * .4, py, r, 0, 7); g.fillStyle = on ? `rgba(${rgb},${.55 + .45 * k})` : "rgba(255,255,255,.17)"; g.fill(); if (s.i < 4 && on) { g.beginPath(); g.moveTo(px - 8 * z + sway * 1.6, py + 11 * z); g.lineTo(px + 8 * z + sway * 1.6, py + 8 * z); g.strokeStyle = `rgba(${rgb},${.35 + .6 * k})`; g.lineWidth = 2 * z; g.stroke(); } }
    if (phone.on) {                                       // no room for more than a name and how loud
      const moved = [...hands.list(), mouse].some(q => q.sec?.n === s.n && q.sec.moved); g.textAlign = "center"; g.textBaseline = "middle"; font(15); g.fillStyle = on ? T.ink : "#a9a4b0"; g.fillText(moved ? `${Math.round(S.level[s.n] / 1.2 * 100)}%` : s.n, x + w / 2, y + h * .58, w - 8);
      if (!on) { font(12, 550); g.fillText("Off", x + w / 2, y + h * .84); continue; } g.fillStyle = "rgba(255,255,255,.12)"; g.beginPath(); g.roundRect(x + 10, y + h * .82, w - 20, 5, 3); g.fill(); g.fillStyle = `rgb(${rgb})`; g.beginPath(); g.roundRect(x + 10, y + h * .82, (w - 20) * S.level[s.n] / 1.2, 5, 3); g.fill(); continue;
    }
    g.textAlign = "left"; g.textBaseline = "middle"; font(15); g.fillStyle = on ? T.ink : "#8d8896"; g.fillText(s.n, x + 12 * z, y + h * .62, w * .5); g.textAlign = "right"; font(12, 550); g.fillStyle = on ? `rgb(${rgb})` : "#a9a4b0"; g.fillText(held && held && [...hands.list(), mouse].some(q => q.sec?.n === s.n && q.sec.moved) ? `${Math.round(S.level[s.n] / 1.2 * 100)}%` : on ? "Playing" : "Pinch to add", x + w - 12 * z, y + h * .62, w * .48);
    const bx = x + 12 * z, bw = w - 24 * z, by = y + h * .82; g.fillStyle = "rgba(255,255,255,.12)"; g.beginPath(); g.roundRect(bx, by, bw, 5 * z, 3 * z); g.fill(); if (on) { g.fillStyle = `rgb(${rgb})`; g.beginPath(); g.roundRect(bx, by, bw * S.level[s.n] / 1.2, 5 * z, 3 * z); g.fill(); }
  }
  // the path of the beating hand, and each beat where it landed
  const b = beater || (mouse.down ? { palm: mouse.aim, t } : null); if (b && !b.sec && !b.ui && trail.at(-1)?.of !== b.t) trail.push({ t, x: b.palm.x, y: b.palm.y, of: b.t }); trail = trail.filter(p => t - p.t < 900);
  g.globalCompositeOperation = "lighter"; for (const [w, a] of [[16, .07], [4, .75]]) for (let i = 1; i < trail.length; i++) { const p = trail[i - 1], q = trail[i], f = 1 - (t - q.t) / 900; if (q.t - p.t > 200) continue; g.beginPath(); g.moveTo(p.x * W, p.y * H); g.lineTo(q.x * W, q.y * H); g.strokeStyle = `rgba(${T.accentRGB},${a * f})`; g.lineWidth = w * z * (.3 + .7 * f); g.stroke(); } g.globalCompositeOperation = "source-over";
  marks = marks.filter(m => t - m.t < 900); for (const m of marks) { const k = clamp((t - m.t) / 900, 0, 1), x = m.x * W, y = m.y * H, c = m.n === 1 ? T.accentRGB : T.inkRGB; g.beginPath(); g.arc(x, y, (14 + 90 * m.s * Math.sqrt(k)) * z, 0, 7); g.strokeStyle = `rgba(${c},${(1 - k) * .8})`; g.lineWidth = (5 * (1 - k) + .5) * z; g.stroke(); g.textAlign = "center"; g.textBaseline = "middle"; font(m.n === 1 ? 44 : 32, 700); g.fillStyle = `rgba(${c},${(1 - k) * .95})`; g.fillText(m.n, x + (x > W * (phone.on ? .72 : .85) ? -1 : 1) * 74 * z, y - 8 * z); }
  if (shaper && !shaper.ui && !shaper.sec) {              // the other hand's loudness, beside it
    const left = shaper.palm.x < .5, x = clamp(shaper.palm.x + (left ? -1 : 1) * Math.max(.085, shaper.size * hands.unit()), .03, .97) * W, y0 = (phone.on ? Math.max(.42, seats.at(-1).y1 + 38 / H) : .42) * H, y1 = .84 * H, y = mix(y1, y0, wish); g.lineWidth = 10 * z; g.beginPath(); g.moveTo(x, y0); g.lineTo(x, y1); g.strokeStyle = "rgba(255,255,255,.13)"; g.stroke(); g.beginPath(); g.moveTo(x, y); g.lineTo(x, y1); g.strokeStyle = `rgba(${T.blueRGB},.9)`; g.stroke(); font(22, 700); g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = T.ink; g.fillText(wordFor(sizes, wish), x, y - 20 * z);
  }
  // where we are: tempo, bar and the length of the piece
  const end = beatsIn(P), y = phone.on ? H - 14 : .895 * H, x0 = .012 * W, bpm = Math.round(60000 / follow.P), bars = Math.ceil((end - (P.lead || 0)) / P.bar), barN = clamp(Math.floor((follow.pos - (P.lead || 0)) / P.bar) + 1, 1, bars); g.fillStyle = "rgba(255,255,255,.12)"; g.beginPath(); g.roundRect(x0, y, .976 * W, 4 * z, 2 * z); g.fill(); g.fillStyle = T.accent; g.beginPath(); g.roundRect(x0, y, .976 * W * clamp(follow.pos / end, 0, 1), 4 * z, 2 * z); g.fill();
  if (!guide.busy()) { g.textBaseline = "alphabetic"; g.textAlign = "left"; font(26, 700); g.fillStyle = T.ink; const big = `${bpm}`; g.fillText(big, x0 + 4 * z, y - 12 * z); const bw = g.measureText(big).width; font(14, 550); g.fillStyle = "#b3aebb"; g.fillText(phone.on ? wordFor(speeds, bpm) : `beats a minute, ${wordFor(speeds, bpm)}`, x0 + bw + 12 * z, y - 12 * z); g.textAlign = "right"; g.fillText(`Bar ${barN} of ${bars}   ${wordFor(sizes, loud)}`, .984 * W, y - 12 * z); }
  if (session.live() && !guide.busy() && !palette.open && hands.list().length) { const s = done ? "That's the end. Beat to play it again." : !follow.on ? performance.now() - cutAt < 1500 && did.beats ? "Silence" : guide.active() ? "" : "Drop your hand to start" : follow.waiting ? "They're holding for you" : ""; if (s && phone.on) pill(g, s, W, .5 * H); else if (s) { font(19); g.textAlign = "center"; g.textBaseline = "middle"; const w = g.measureText(s).width + 40 * z; g.beginPath(); g.roundRect(W / 2 - w / 2, .5 * H - 21 * z, w, 42 * z, 21 * z); g.fillStyle = "rgba(14,14,20,.84)"; g.fill(); g.fillStyle = T.ink; g.fillText(s, W / 2, .5 * H); } }
  drawTips(g, tips(), pts, W, H); if (bar().length) drawBar(g, bar(), pts, W, H); palette.draw(g, bar(), pts, W, H); drawToast(g, guide.active() ? null : session.toast(), W, H); if (guide.nudge(t)) drawNudge(g, W, H);
  for (const h of hands.list()) drawHand(g, h, W, H, { color: h === beater ? T.accentRGB : T.blueRGB, dots: [] }); drawPointers(g, hands, W, H, { show: h => h.sec || h.ui || palette.open || phone.more || h.aim.y < .46 && !(h.find?.speed > 1.5) || h.aim.y > .9 });
}

// ---------- lessons ----------
const L = (group, id, name, title, text, goal, demo, extra = {}) => ({ group, id, name, title, text, goal, demo, ...extra }), seen = f => () => !hands.list().length ? "Show me a hand." : f(), both = f => () => !hands.list().length ? "Show me your hands." : !shaper ? `Bring your other hand into view, on the ${S.side === "Right" ? "left" : "right"}.` : f();
const swing = (t, sec, size) => { const u = (t / sec) % 1; return { y: .5 + size * (u < .4 ? Math.pow(u / .4, 2) - .5 : .5 - Math.sin((u - .4) / .6 * Math.PI / 2)), u }; }, ripple = (y, x = .5) => (g, W, H, rgb) => { g.beginPath(); g.ellipse(W * x, H * y, W * .11, H * .03, 0, 0, 7); g.strokeStyle = `rgba(${rgb},.6)`; g.lineWidth = 2; g.stroke(); };
const tileDemo = on => (g, W, H, rgb) => { g.beginPath(); g.roundRect(W * .34, H * .06, W * .42, H * .34, 6); g.fillStyle = `rgba(${rgb},${on ? .55 : .15})`; g.fill(); }, ratio = () => 60000 / follow.P / PIECES[S.piece].bpm;
guide = session.guide = makeGuide({ page: "conductor", title: "Conduct an orchestra", start: session.startCamera, live: () => session.live(), seen: () => hands.list().length > 0, aims: () => hands.list(), moves: ["beat", "size", "cut", "section"],
  onBegin(l) { palette.close(); if (!S.on.length) S.on = [...PLAYERS.Strings]; if (["wait"].includes(l.id)) setStop("Wait"); },
  lessons: [
    L("The beat", "beat", "Beat time", "Beat up and down", "Drop your hand and let it bounce, like tapping the air. The orchestra plays one beat each time you land. Give it eight.", more(8, () => did.beats), t => { const s = swing(t, .9, .36); return [{ x: .5, y: s.y, size: .28, under: ripple(.86) }]; }, { says: seen(() => performance.now() - did.at > 1600 ? "Down, and bounce back up." : "That's it. Keep going."), tip: "Make the bottom of each beat clear, with a little bounce." }),
    L("The beat", "speed", "Fast and slow", "Speed up, then slow down", "They follow your beat. Go noticeably faster, then noticeably slower.", collect(2, () => performance.now() - did.at > 1500 ? null : ratio() > 1.2 ? "fast" : ratio() < .82 ? "slow" : null), t => { const s = swing(t, Math.floor(t / 4) % 2 ? 1.5 : .6, .34); return [{ x: .5, y: s.y, size: .28, under: ripple(.86) }]; }, { says: seen(() => performance.now() - did.at > 1800 ? "Keep beating." : guide.has("fast") ? guide.has("slow") ? "" : "Now slower." : guide.has("slow") ? "Now faster." : "A little faster, or slower.") }),
    L("The beat", "size", "Big and small beats", "Bigger beats are louder", "With one hand, small beats are soft and big ones are loud. Lower your other hand and try both.", collect(2, () => performance.now() - did.at > 900 || shaper ? null : did.size > 2.1 ? "loud" : did.size < 1.05 ? "soft" : null), t => { const s = swing(t, 1, Math.floor(t / 4) % 2 ? .6 : .16); return [{ x: .5, y: s.y, size: .25 }]; }, { says: seen(() => shaper ? "Lower your other hand for this one." : did.size > 2.1 ? "Loud. Now tiny beats." : did.size < 1.05 ? "Soft. Now big ones." : "Bigger, or smaller.") }),
    L("The beat", "wait", "Make them wait", "Stop, and they hold", "Hold your hand still and the note hangs in the air until your next beat. Make them wait twice.", reps(2, (() => { let s = 0; return () => { if (!follow.waiting) { s = 0; return false; } s ||= performance.now(); return performance.now() - s > 500; }; })(), () => follow.on && !follow.waiting), t => { const u = t % 4; const s = swing(u < 2 ? u : 0, 1, .34); return [{ x: .5, y: u < 2 ? s.y : .33, size: .28, under: ripple(.86) }]; }, { says: seen(() => follow.waiting ? "They're holding. Beat again to go on." : follow.on ? "Now hold your hand still." : "Beat to start them.") }),
    L("Your other hand", "shape", "Loud and soft", "Raise your other hand for louder", "Keep beating with one hand. Raise the other to swell, lower it to hush. Do both twice.", reps(2, () => shaper && loud > .78, () => shaper && loud < .35), t => { const s = swing(t, .9, .26); return [{ x: .74, y: s.y, size: .2 }, { x: .27, y: .7 - .4 * wave(t, 3.4), size: .2, left: true }]; }, { says: both(() => loud > .78 ? "Loud. Now lower it." : loud < .35 ? "Soft. Now raise it." : "Further.") }),
    L("Your other hand", "cut", "Stop everyone", "Close your other hand", "A closed fist cuts everyone off. Your next beat brings them back. Stop them twice.", more(2, () => did.cuts), t => { const f = hold(t, 2.8), s = swing(t, .9, .26); return [{ x: .74, y: f > .3 ? .4 : s.y, size: .2 }, { x: .27, y: .5, size: .2, left: true, fist: f }]; }, { says: both(() => !follow.on ? "Silence. Open it, and beat again." : "Close it into a fist.") }),
    L("The players", "section", "Bring in a section", "Pinch a section", "Reach up to a group of players and pinch to bring them in or send them out. Do it three times.", more(3, () => did.toggles), t => { const p = hold(t); return [{ x: .5, y: .6, size: .28, pinch: p, under: tileDemo(p > .5) }]; }, { says: seen(() => hands.list().some(h => h.sec) ? "Now let go." : hands.list().some(h => sectionAt(h.aim) >= 0) ? "Pinch." : "Reach up to a section.") }),
    L("The players", "balance", "Balance them", "Pinch a section and drag", "Drag up to bring those players forward, or down to tuck them behind. Do it twice.", more(2, () => did.levels), t => { const u = (t / 2.6) % 1, k = clamp((u - .3) / .4, 0, 1); return [{ x: .5, y: .72 - .24 * k, size: .26, pinch: u > .16 && u < .85 ? 1 : 0, under: tileDemo(k > .3) }]; }, { says: seen(() => hands.list().some(h => h.sec) ? "Drag up or down, then let go." : "Pinch a section and keep hold.") }),
    L("The players", "piece", "Choose a piece", "Change the music", "Pinch the glowing button, slide down to a piece and let go. Then beat to start it. Try two.", more(2, () => did.pieces), t => [{ x: .5, y: .5, size: .3, pinch: hold(t) }], { says: seen(() => palette.open ? "Slide to a piece, then let go." : "Reach up to the glowing button.") }),
  ] });
midiPanel(midi, m => A?.setMute(m));
function frame() { requestAnimationFrame(frame); const t = performance.now(); guide.frame(t); hands.prune(t); draw(t); } requestAnimationFrame(frame);
window.__air = { guide, hands, session, midi, S, did, bar, palette, tips, follow, seats: () => seats, setPiece, ensureAudio, audio: () => A, orch: () => orch, loud: () => loud, beater: () => beater, shaper: () => shaper, restart };
