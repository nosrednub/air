// Control: your hands as a set of MIDI knobs for music software. Four layouts turn movement into values, and any value
// can drive any MIDI control. Each value has a card along the bottom; pinch a card to choose what it drives.
import { T, hue, rgbOf } from "./theme.js";
import { Hands, PointFilter, clamp, mix, drawHand, glow } from "./hands.js";
import { makeSession } from "./session.js";
import { makeGuide, drawNudge, wave, hold, reps, collect, keep, more } from "./guide.js";
import { makeReach, stepper } from "./sheet.js";
import { Midi, midiPanel } from "./midi.js";
import { BAR, layoutBar, sideButtons, drawBar, drawToast, drawPointers, barAt, zoomFor } from "./ui.js";
import { phone, onShape, dpr as pixels } from "./phone.js";
import { Palette, layoutTips, tipAt, drawTips } from "./palette.js";

const $ = id => document.getElementById(id), canvas = $("overlay"), stage = $("stage");
// What a value can drive. Numbers are MIDI control changes.
const TARGETS = [["off", "Off"], [1, "Modulation"], [11, "Expression"], [2, "Breath"], [7, "Volume"], [10, "Pan"], [74, "Brightness"], [71, "Resonance"], [73, "Attack"], [72, "Release"], [91, "Reverb"], [93, "Chorus"], [64, "Sustain"], ["bend", "Pitch bend"], ["press", "Pressure"]];
const nameOf = to => TARGETS.find(t => t[0] === to)?.[1] || `CC ${to}`, full = to => typeof to === "number" && nameOf(to) !== `CC ${to}` ? `${nameOf(to)}, CC ${to}` : nameOf(to);
const LAYOUTS = {
  Hands: { about: "Two hands, four movements each", cards: [["Left height", 1], ["Left side", "off"], ["Left open", "off"], ["Left twist", "off"], ["Right height", 11], ["Right side", "off"], ["Right open", 74], ["Right twist", "off"]] },
  Stretch: { about: "A band between your hands", cards: [["Stretch", 1], ["Tilt", 74], ["Height", 11], ["Side", "off"]] },
  Faders: { about: "Eight faders that stay where you leave them", cards: [1, 11, 7, 10, 74, 71, 91, 93].map((to, i) => [`Fader ${i + 1}`, to]) },
  Orbit: { about: "Throw a ball and let it move the sound", cards: [["Across", 74], ["Up and down", 1], ["Speed", "off"]] },
}, LAYOUT_NAMES = Object.keys(LAYOUTS);
// Where things are, in view heights: the space for faders and the ball, the cards, and the reach that takes a value from top to bottom.
let TOP = .2, FLOOR = .75, HIGH = .22, LOW = .78, CARD = { y0: .815, y1: .97, cols: 8, x: .06, w: .11 };
/** On a phone the cards use the full width, in two rows if they'd otherwise be too narrow to read. */
function shape() {
  const n = S.sets[S.layout].length; if (!phone.on) { TOP = .2; FLOOR = .75; HIGH = .22; LOW = .78; CARD = { y0: .815, y1: .97, cols: n, x: .06, w: .88 / n }; return; }
  const { W, H, tall } = phone, cols = W / n > 76 ? n : Math.ceil(n / 2), rows = Math.ceil(n / cols), h = tall ? 64 : 58, x = 5 / W;
  CARD = { y0: 1 - (6 + h * rows) / H, y1: 1 - 6 / H, cols, x, w: (1 - 2 * x) / cols }; TOP = BAR + 34 / H; FLOOR = CARD.y0 - 30 / H; HIGH = BAR + 80 / H; LOW = Math.min(tall ? .8 : .86, CARD.y0 + 10 / H);      // at the top your fingers are just under the bar
}
const fresh = n => LAYOUTS[n].cards.map(([label, to]) => ({ label, to, lo: 0, hi: 127, flip: false, smooth: .3, v: ["Fader 3", "Fader 4", "Across", "Side", "Left side", "Right side"].includes(label) ? .5 : 0 }));
const S = { layout: "Hands", channel: 0, leaves: "Hold", drag: .25, sets: {} }; try { Object.assign(S, JSON.parse(localStorage.getItem("airControl") || "{}")); } catch {}
for (const n of LAYOUT_NAMES) if (S.sets[n]?.length !== LAYOUTS[n].cards.length) S.sets[n] = fresh(n); if (!LAYOUTS[S.layout]) S.layout = "Hands";
onShape(shape);
const save = () => { try { localStorage.setItem("airControl", JSON.stringify(S)); } catch {} };
const did = { grabs: 0, throws: 0, freezes: 0, assigns: 0, layouts: 0 };
let guide = null, editing = null, teach = null;
const cards = () => S.sets[S.layout], midi = new Midi({ plain: true });

const hands = new Hands(stage, { onPinch(h) { h.ui = press(h.aim, h); if (!h.ui) take(h); }, onDrop(h) { palette.release(h, bar()); if (!h.ui) drop(h); h.ui = false; }, onLost(h) { if (palette.owner === h) palette.owner = null; drop(h); if (side.L === h) side.L = null; if (side.R === h) side.R = null; } });
const session = makeSession({ page: "control", hands, ensureAudio: async () => null, tips: "Raise a hand to send values." }), say = session.status;

// ---------- sending ----------
// Values are smoothed and sent on a steady clock, so a camera's 30 steps a second don't arrive as steps in the sound.
const out = c => { const v = c.flip ? 1 - c.now : c.now; return c.lo + (c.hi - c.lo) * v; };
function send(c) {
  if (c.to === "off") return; const v = out(c), ch = S.channel;
  if (c.to === "bend") { const k = Math.round(v / 127 * 16383); if (k !== c.sent) { c.sent = k; midi.send(0xe0 | ch, k & 127, k >> 7); midi.last = performance.now(); } return; }
  const k = Math.round(v); if (k === c.sent) return; c.sent = k; c.to === "press" ? midi.send(0xd0 | ch, k) : midi.send(0xb0 | ch, c.to, k); midi.last = performance.now();
}
let ticked = performance.now();
setInterval(() => {
  const t = performance.now(), dt = Math.min(50, t - ticked); ticked = t; if (S.layout === "Orbit") orbit(dt / 1000);
  if (teach && t > teach.until) { teach = null; cards().forEach(c => { c.sent = null; }); }
  for (const c of cards()) { c.now ??= c.v; c.now += (c.v - c.now) * (1 - Math.exp(-dt / (4 + 420 * c.smooth * c.smooth))); if (Math.abs(c.v - c.now) < .0015) c.now = c.v; if (teach) { if (teach.c === c) { const was = c.now; c.now = .5 - .5 * Math.cos((t - teach.from) / 260); send(c); c.now = was; } } else if (c !== editing) send(c); }      // while you choose, nothing goes to the controls you pass on the way
}, 8);

// ---------- hands to values ----------
const side = { L: null, R: null }, mouse = { id: "mouse", down: false, hover: false, aim: { x: .5, y: .5 } };
function roles() {
  const l = hands.list().sort((a, b) => a.palm.x - b.palm.x);
  if (l.length > 1) { side.L = l[0]; side.R = l[1]; } else if (l.length === 1 && side.L !== l[0] && side.R !== l[0]) { side.L = side.R = null; side[l[0].palm.x < .5 ? "L" : "R"] = l[0]; }
}
const set = (i, v) => { cards()[i].v = clamp(v, 0, 1); }, high = y => (LOW - y) / (LOW - HIGH), busy = () => editing || guide?.busy();
/** On its way to a card or a button, so its values wait. */
const reaching = h => cardAt(h.aim) >= 0 || !!barAt(h.aim, bar()) || palette.over(h.aim, bar());
function move(t) {
  if (busy()) return; const two = side.L && side.R;
  for (const h of hands.list()) { h.soft ||= new PointFilter(2.2, 20); if (h.softT !== h.t) { h.p = h.soft.next(h.palm.x, h.palm.y, t); h.softT = h.t; } }
  if (S.layout === "Hands") for (const [k, at] of [["L", 0], ["R", 4]]) { const h = side[k]; if (!h || h.ui || h.pinched || reaching(h)) continue; set(at, high(h.p.y)); set(at + 1, ((k === "L" ? h.p.x : h.p.x - .5) - .06) / .38); set(at + 2, h.open); set(at + 3, h.twist); }
  if (S.layout === "Stretch" && two && !side.L.pinched && !side.R.pinched && !reaching(side.L) && !reaching(side.R)) { const a = side.L.p, b = side.R.p; set(0, (hands.dist(a, b) * hands.unit() - .14) / .56); set(1, .5 - Math.atan2((b.y - a.y) * hands.ar(), b.x - a.x) / 2.1); set(2, high((a.y + b.y) / 2)); set(3, ((a.x + b.x) / 2 - .2) / .6); }
  for (const h of [...hands.list(), mouse]) { if (h.fader != null) set(h.fader, h.from + (h.y0 - h.aim.y) / (FLOOR - TOP)); if (h.ball) { ball.x = clamp(h.aim.x, .04, .96); ball.y = clamp(h.aim.y, TOP, FLOOR); ball.past.push({ x: ball.x, y: ball.y, t }); while (ball.past.length > 2 && t - ball.past[0].t > 110) ball.past.shift(); } }
}
const onResult = hands.onResult.bind(hands); hands.onResult = (res, t) => { onResult(res, t); roles(); move(t); };
const faderX = i => phone.on ? .02 + (i + .5) * .12 : .06 + (i + .5) * .11, grabbed = i => [...hands.list(), mouse].some(h => h.fader === i);
function take(h) {
  if (S.layout === "Faders") { const i = clamp(Math.floor(phone.on ? (h.aim.x - .02) / .12 : (h.aim.x - .06) / .11), 0, 7); if (h.aim.y > TOP - .05 && h.aim.y < FLOOR + .05 && !grabbed(i)) { const y = FLOOR - cards()[i].v * (FLOOR - TOP); h.fader = i; h.y0 = h.aim.y; h.from = Math.abs(y - h.aim.y) < .07 ? cards()[i].v : clamp((FLOOR - h.aim.y) / (FLOOR - TOP), 0, 1); did.grabs++; } }
  else if (S.layout === "Orbit") { ball.vx = ball.vy = 0; ball.past = []; h.ball = true; }
  else if (h !== mouse) { h.froze = true; did.freezes++; }
}
function drop(h) {
  h.fader = null; h.froze = false; if (!h.ball) return; h.ball = false; const a = ball.past[0], b = ball.past.at(-1), dt = b && (b.t - a.t) / 1000; if (dt > .02) { ball.vx = clamp((b.x - a.x) / dt, -3, 3); ball.vy = clamp((b.y - a.y) / dt, -3, 3); if (Math.hypot(ball.vx, ball.vy) > .25) did.throws++; }
}
const ball = { x: .5, y: .45, vx: .22, vy: .16, past: [], trail: [] };
function orbit(dt) {
  if (![...hands.list(), mouse].some(h => h.ball)) {
    ball.x += ball.vx * dt; ball.y += ball.vy * dt; const k = Math.exp(-dt * S.drag * S.drag * 2.2); ball.vx *= k; ball.vy *= k;
    if (ball.x < .04 || ball.x > .96) { ball.vx = Math.abs(ball.vx) * (ball.x < .5 ? 1 : -1); ball.x = clamp(ball.x, .04, .96); } if (ball.y < TOP || ball.y > FLOOR) { ball.vy = Math.abs(ball.vy) * (ball.y < .4 ? 1 : -1); ball.y = clamp(ball.y, TOP, FLOOR); }
  }
  set(0, (ball.x - .04) / .92); set(1, (FLOOR - ball.y) / (FLOOR - TOP)); set(2, Math.hypot(ball.vx, ball.vy) / 2);
}

// ---------- choosing what a card drives ----------
const panel = document.createElement("div"); panel.className = "library sheet"; panel.hidden = true;
panel.innerHTML = `<div class="library-in"><header><h2></h2><p></p><button class="btn primary" data-do="close">Done</button></header><div class="dock one">
  <section class="wide"><h3>Drives</h3><div class="seg" id="to"></div><label for="ccs">Any CC</label><input id="ccs" type="range" min="0" max="119" step="1"><select id="cc" aria-label="CC number"></select></section>
  <section><h3>Range</h3><label for="lo">Lowest <b></b></label><input id="lo" type="range" min="0" max="127" step="1"><label for="hi">Highest <b></b></label><input id="hi" type="range" min="0" max="127" step="1"><label class="check"><input type="checkbox" id="flip"> Upside down</label></section>
  <section><h3>Feel</h3><label for="smooth">Smoothing</label><input id="smooth" type="range" min="0" max="1" step="0.01"></section>
  <section><h3>MIDI learn</h3><p class="help">In your software, choose MIDI learn on a knob, then pinch this. Only this value is sent for five seconds.</p><button class="btn" id="teach">Send only this</button></section></div></div>`;
stage.append(panel); const reach = makeReach({ stage, panel, aims: () => hands.list() }), q = s => panel.querySelector(s);
for (const t of ["pointerdown", "pointermove"]) panel.addEventListener(t, e => e.stopPropagation());
for (const [to, n] of TARGETS) { const b = document.createElement("button"); b.className = "btn"; b.textContent = n; b.addEventListener("click", () => assign(to)); b.to = to; q("#to").append(b); }
for (let i = 0; i < 120; i++) q("#cc").add(new Option(nameOf(i) === `CC ${i}` ? `${i}` : `${i} ${nameOf(i)}`, i)); stepper(q("#cc"));
function assign(to) { const c = editing; c.to = to; c.sent = null; did.assigns++; save(); show(); }
/** Close the panel. Two movements driving one control would fight over it, so the one chosen last wins. */
function finish() { const c = editing; editing = null; if (c && c.to !== "off") for (const o of cards()) if (o !== c && o.to === c.to) { o.to = "off"; say(`${o.label} was driving that, so it's off now.`); } save(); show(); }
addEventListener("keydown", e => { if (e.key === "Escape" && editing) finish(); });
function show() { const c = editing; panel.hidden = !c; if (!c) return; q("h2").textContent = c.label; q("header p").textContent = full(c.to); q("#to").childNodes.forEach(b => b.classList.toggle("on", b.to === c.to)); if (typeof c.to === "number") q("#cc").value = q("#ccs").value = c.to; stepper.all.forEach(f => f()); q("#lo").value = c.lo; q("#hi").value = c.hi; q("#flip").checked = c.flip; q("#smooth").value = c.smooth; q("label[for=lo] b").textContent = c.lo; q("label[for=hi] b").textContent = c.hi; }
q("#cc").addEventListener("change", () => assign(+q("#cc").value)); q("#ccs").addEventListener("input", () => assign(+q("#ccs").value)); for (const id of ["lo", "hi", "smooth"]) q("#" + id).addEventListener("input", () => { editing[id] = +q("#" + id).value; editing.sent = null; save(); show(); });
q("#flip").addEventListener("change", () => { editing.flip = q("#flip").checked; editing.sent = null; save(); }); q("#teach").addEventListener("click", () => { teach = { c: editing, from: performance.now(), until: performance.now() + 5000 }; });
panel.addEventListener("click", e => { if (e.target.dataset.do === "close") finish(); });

// ---------- controls ----------
const mark = (el, v) => document.querySelectorAll(`#${el} .btn`).forEach(b => { b.classList.toggle("on", b.textContent === v); b.setAttribute("aria-pressed", b.textContent === v); });
function setLayout(n) { for (const h of [...hands.list(), mouse]) drop(h); S.layout = n; shape(); teach = null; cards().forEach(c => { c.sent = null; c.now = c.v; }); did.layouts++; mark("layouts", n); save(); }
const chips = (el, names, fn) => names.forEach(n => { const b = document.createElement("button"); b.className = "btn"; b.textContent = n; b.addEventListener("click", () => fn(n)); $(el).append(b); });
chips("layouts", LAYOUT_NAMES, setLayout); chips("leaves", ["Hold", "Fall to zero"], n => { S.leaves = n; mark("leaves", n); save(); }); mark("leaves", S.leaves); mark("layouts", S.layout);
for (let i = 0; i < 16; i++) $("chan").add(new Option(i + 1, i, false, i === S.channel)); $("chan").addEventListener("input", () => { S.channel = +$("chan").value; cards().forEach(c => { c.sent = null; }); save(); });
$("drag").value = S.drag; $("drag").addEventListener("input", () => { S.drag = +$("drag").value; save(); }); $("resetBtn").addEventListener("click", () => { S.sets[S.layout] = fresh(S.layout); save(); say("Back to how it started."); });
const connect = () => midi.connect().then(() => midi.on ? say(`Sending to ${midi.out.name}.`, "ok") : guide.settings()).catch(() => say(navigator.requestMIDIAccess ? "The browser didn't allow MIDI. You can change that in its site settings." : "This browser can't send MIDI. Chrome, Edge and Firefox can.", "err"));
const palette = new Palette(() => [{ id: "pick", cap: "Layout", w: .11, cell: .13, value: S.layout, options: LAYOUT_NAMES.map(v => ({ v, label: v })), pick: setLayout }]);
const bar = () => !guide?.ready() ? [] : layoutBar([...palette.items(guide.lesson() === "layouts" ? "pick" : null), midi.on ? { id: "to", label: `Sending to ${midi.out.name}`, w: .25, plain: true } : { id: "midi", label: "Connect MIDI", w: .13 }], sideButtons(guide));
/** What to try in this layout, just under the bar: the cards have the bottom. */
function tips() {
  if (!guide?.ready() || guide.active() || busy() || palette.open) return []; const card = { move: "Pinch a card", does: "choose what it drives", lesson: "assign" }, froze = hands.list().some(h => h.froze);
  return layoutTips({ Hands: [{ move: "Move, open or twist", does: "each has its own card", lesson: "height", on: !!(side.L || side.R) && !froze }, { move: "Pinch", does: "hold the values still", lesson: "freeze", on: froze }, card],
    Stretch: [{ move: "Pull apart", does: "stretch", lesson: "stretch", level: side.L && side.R ? cards()[0].v : 0 }, { move: "Tilt your hands", does: "tilt", lesson: "stretch" }, { move: "Pinch", does: "hold the values still", lesson: "freeze", on: froze }, card],
    Faders: [{ move: "Pinch a fader", does: "drag it", lesson: "fader", on: hands.list().some(h => h.fader != null) }, card],
    Orbit: [{ move: "Pinch, swing, let go", does: "throw the ball", lesson: "throw", on: hands.list().some(h => h.ball) }, card] }[S.layout], { y: BAR + .012, h: .058 });
}
const cardAt = p => { const n = cards().length; if (p.y < CARD.y0 - .02) return -1; const c = Math.floor((p.x - CARD.x) / CARD.w), rows = Math.ceil(n / CARD.cols); if (c < 0 || c >= CARD.cols) return -1;
  const i = c + CARD.cols * clamp(Math.floor((p.y - CARD.y0) / (CARD.y1 - CARD.y0) * rows), 0, rows - 1); return i < n ? i : -1; };
function press(p, by) {
  if (editing) { reach.press(p.x, p.y); return true; } if (guide?.press(p.x, p.y)) return true;
  const b = barAt(p, bar()), t = !b && !palette.open && tipAt(p, tips()); if (t && p.y < t.y1) { guide.practise(t.lesson); return true; } if (palette.press(p, by, bar(), b)) return true;
  if (b) { ({ midi: connect, moves: () => guide.toggle(), learn: () => guide.open(true), set: () => guide.settings(), fs: session.fullscreen })[b.id]?.(); return true; }
  const i = cardAt(p); if (i >= 0) { editing = cards()[i]; show(); return true; } return false;
}
const at = e => { const r = stage.getBoundingClientRect(); return { x: clamp((e.clientX - r.left) / r.width, 0, 1), y: clamp((e.clientY - r.top) / r.height, 0, 1) }; };
stage.addEventListener("pointerdown", e => { mouse.aim = at(e); stage.setPointerCapture(e.pointerId); if (press(mouse.aim, mouse)) return; mouse.down = true; take(mouse); drive(); });
stage.addEventListener("pointermove", e => { mouse.aim = at(e); mouse.hover = true; if (mouse.down) drive(); }); stage.addEventListener("pointerleave", () => { mouse.hover = false; });
for (const t of ["pointerup", "pointercancel"]) stage.addEventListener(t, () => { palette.release(mouse, bar()); mouse.down = false; drop(mouse); });
function drive() { move(performance.now()); if (S.layout === "Hands") { const a = mouse.aim.x < .5 ? 0 : 4; set(a, high(mouse.aim.y)); set(a + 1, ((a ? mouse.aim.x - .5 : mouse.aim.x) - .06) / .38); } }
document.addEventListener("visibilitychange", () => { if (document.hidden) { hands.clear(); side.L = side.R = null; } });

// ---------- drawing ----------
const colour = i => rgbOf(hue(i));
function draw(t) {
  const dpr = pixels(), W = stage.clientWidth, H = stage.clientHeight, g = canvas.getContext("2d"), z = zoomFor(W), list = cards(), n = list.length;
  if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H); const pts = [...hands.list().map(h => h.aim), ...(mouse.hover ? [mouse.aim] : [])], font = (s, w = 600) => { g.font = `${w} ${Math.round(clamp(s * z, 10, 30))}px system-ui`; };
  if (S.leaves !== "Hold" && session.live()) { if (S.layout === "Hands") for (const [k, a] of [["L", 0], ["R", 4]]) if (!side[k]) for (const i of [0, 2, 3]) list[a + i].v *= .94; if (S.layout === "Stretch" && !(side.L && side.R)) { list[0].v *= .94; list[2].v *= .94; } }
  ({ Hands: drawHands, Stretch: drawStretch, Faders: drawFaders, Orbit: drawOrbit })[S.layout](g, W, H, z, list, font, t);
  const { cols, w } = CARD, rows = Math.ceil(n / cols), pad = phone.on ? 8 : 12; list.forEach((c, i) => {                                 // the cards
    const gap = phone.on ? 3 / W : .005, x = (CARD.x + i % cols * w + gap) * W, all = (CARD.y1 - CARD.y0) * H / rows, y = CARD.y0 * H + Math.floor(i / cols) * all, cw = (w - 2 * gap) * W, ch = all - (rows > 1 ? 6 : 0), off = c.to === "off", hot = !palette.open && pts.some(p => cardAt(p) === i), rgb = colour(i), v = off ? 0 : out(c) / 127, live = teach?.c === c;
    g.beginPath(); g.roundRect(x, y, cw, ch, 14); g.fillStyle = hot ? `rgba(${T.accentRGB},.2)` : `rgba(18,18,25,${off ? .5 : .82})`; g.fill(); if (hot || live) { g.strokeStyle = T.accent; g.lineWidth = 2; g.stroke(); }
    g.textAlign = "left"; g.textBaseline = "alphabetic"; font(12, 500); g.fillStyle = "#a9a4b0"; g.fillText(c.label, x + pad, y + ch * .28, cw - (off || phone.on ? 2 * pad : 2 * pad + 32)); font(15); g.fillStyle = off ? "#7d7886" : T.ink; g.fillText(off ? phone.on ? "Off" : "Pinch to set" : nameOf(c.to), x + pad, y + ch * .57, cw - 2 * pad);
    if (!off) { g.textAlign = "right"; font(15); g.fillStyle = `rgb(${rgb})`; g.fillText(c.to === "bend" ? Math.round(out(c) / 127 * 200 - 100) : Math.round(out(c)), x + cw - pad, y + ch * (phone.on ? .87 : .28)); const by = y + ch * .76, bw = cw - 2 * pad - (phone.on ? 30 : 0); g.fillStyle = "rgba(255,255,255,.12)"; g.beginPath(); g.roundRect(x + pad, by, bw, 6, 3); g.fill(); g.fillStyle = `rgb(${rgb})`; g.beginPath(); g.roundRect(x + pad, by, Math.max(6, bw * v), 6, 3); g.fill(); }
  });
  if (bar().length) drawBar(g, bar(), pts, W, H);
  drawTips(g, tips(), pts, W, H);
  drawToast(g, guide.active() ? null : session.toast(), W, H); if (guide.nudge(t)) drawNudge(g, W, H);
  for (const h of hands.list()) drawHand(g, h, W, H, { color: h === side.L ? T.blueRGB : T.accentRGB, dots: [] }); if (!editing) palette.draw(g, bar(), pts, W, H); drawPointers(g, hands, W, H, { show: h => !editing && (S.layout !== "Hands" || h.pinched || phone.more || reaching(h) || h.aim.y < TOP) });
}
const word = (g, s, x, y) => { g.textAlign = "center"; g.textBaseline = "middle"; const w = g.measureText(s).width + 22; g.beginPath(); g.roundRect(x - w / 2, y - 15, w, 30, 15); g.fillStyle = "rgba(14,14,20,.85)"; g.fill(); g.fillStyle = T.ink; g.fillText(s, x, y); };
const shown = c => c.to === "bend" ? Math.round(out(c) / 127 * 200 - 100) : Math.round(out(c));
/** A movement's name and what it's sending, beside the hand that's making it. */
function chip(g, W, z, font, c, i, x, y, right) {
  const off = c.to === "off", a = off ? c.label.replace(/^(Left|Right) /, "").replace(/^./, s => s.toUpperCase()) : nameOf(c.to), b = off ? "" : String(shown(c)); font(16); const wa = g.measureText(a).width, wb = b ? g.measureText("000").width + 10 * z : 0, w = wa + wb + 24 * z, X = clamp(right ? x : x - w, 6, W - w - 6);
  g.beginPath(); g.roundRect(X, y - 15 * z, w, 30 * z, 15 * z); g.fillStyle = "rgba(14,14,20,.82)"; g.fill(); if (!off) { g.save(); g.clip(); g.fillStyle = `rgba(${colour(i)},.3)`; g.fillRect(X, y - 15 * z, w * out(c) / 127, 30 * z); g.restore(); }
  g.textBaseline = "middle"; g.textAlign = "left"; g.fillStyle = T.ink; g.fillText(a, X + 12 * z, y); g.textAlign = "right"; g.fillStyle = `rgb(${colour(i)})`; g.fillText(b, X + w - 12 * z, y);
}
let trails = [[], []];
/** Each hand carries its own level: a column that rises to the palm wherever the hand goes, with a trail drifting off behind it. */
function drawHands(g, W, H, z, list, font, t) {
  const low = Math.min(LOW, phone.on ? CARD.y0 - .01 : 1) * H; g.strokeStyle = "rgba(255,255,255,.08)"; g.lineWidth = 1; g.beginPath(); g.moveTo(W / 2, TOP * H); g.lineTo(W / 2, FLOOR * H); g.stroke(); let any = false;
  [["L", 0], ["R", 4]].forEach(([k, a], s) => {
    const h = side[k] || (mouse.down && !side.L && !side.R && (mouse.aim.x < .5) === !s ? { palm: mouse.aim, aim: mouse.aim, size: .06 } : null), rgb = colour(a), tr = trails[s], out = s ? 1 : -1; if (h) { any = true; const y = h.froze ? h.stay?.y ?? h.palm.y : h.palm.y, x = h.froze ? h.stay?.x ?? h.palm.x : h.palm.x; const old = tr.at(-1); if (!old || old.of !== h.t || !h.t) tr.push({ t, x, y, of: h.t }); if (!h.froze) h.stay = { x: h.palm.x, y: h.palm.y }; } while (tr.length && t - tr[0].t > 1600) tr.shift();
    g.lineCap = "round"; for (let i = 1; i < tr.length; i++) { const p = tr[i - 1], q = tr[i], f = 1 - (t - q.t) / 1600; if (q.t - p.t > 200) continue; const px = v => (v.x - out * (t - v.t) / 1000 * .11) * W; for (const [w, al] of [[12, .1], [3, .7]]) { g.beginPath(); g.moveTo(px(p), p.y * H); g.lineTo(px(q), q.y * H); g.strokeStyle = `rgba(${rgb},${al * f * f})`; g.lineWidth = w * z * (.3 + .7 * f); g.stroke(); } }
    if (!h) return; const at = h.froze && h.stay || h.palm, x = at.x * W, y = clamp(at.y, .1, LOW + .02) * H, w = 34 * z, live = !h.froze;
    if (y < low) { const f = g.createLinearGradient(0, y, 0, low); f.addColorStop(0, `rgba(${rgb},${live ? .6 : .3})`); f.addColorStop(1, `rgba(${rgb},.06)`); g.beginPath(); g.roundRect(x - w / 2, y, w, low - y, [w / 2, w / 2, 0, 0]); g.fillStyle = f; g.fill(); }
    glow(g, x, y, 46 * z, rgb, .7); g.beginPath(); g.moveTo(x - 46 * z, y); g.lineTo(x + 46 * z, y); g.strokeStyle = `rgb(${rgb})`; g.lineWidth = 4 * z; g.stroke(); g.beginPath(); g.arc(x, y, 9 * z, 0, 7); g.fillStyle = T.ink; g.fill();
    const busy = cardAt(h.aim) >= 0, set = [0, 1, 2, 3].filter(i => list[a + i].to !== "off"), X = x + out * Math.max(.085, h.size * hands.unit() * .95) * W; if (!busy) set.forEach((i, n) => chip(g, W, z, font, list[a + i], a + i, X, clamp(y + (n - (set.length - 1) / 2) * 38 * z, TOP * H + 10, FLOOR * H), out > 0));
    if (h.froze) { font(15); word(g, "Held", x, y - 40 * z); }
  });
  if (!any && session.live()) { font(17); word(g, "Raise a hand", W / 2, H * .46); }
}
function drawStretch(g, W, H, z, list, font) {
  const a = side.L?.palm, b = side.R?.palm; font(17); if (!a || !b) { word(g, "Raise both hands to stretch the band", W / 2, H * .46); return; }
  const k = list[0].now ?? 0, held = side.L.froze || side.R.froze, x0 = a.x * W, y0 = a.y * H, x1 = b.x * W, y1 = b.y * H, sag = (1 - k) * 90 * z, wob = Math.sin(performance.now() / 45) * k * 5 * z;
  for (const [w, al] of [[26, .1], [13, .22], [4, 1]]) { g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo((x0 + x1) / 2, (y0 + y1) / 2 + sag + wob, x1, y1); g.strokeStyle = `rgba(${colour(k > .7 ? 0 : 1)},${al})`; g.lineWidth = w * z * (1.25 - .7 * k); g.stroke(); } for (const [x, y] of [[x0, y0], [x1, y1]]) glow(g, x, y, 34 * z, colour(1), .8);
  const mx = (x0 + x1) / 2, my = (y0 + y1) / 2 + sag * .5, set = list.map((c, i) => i).filter(i => list[i].to !== "off"); set.forEach((i, n) => { font(16); const c = list[i], w = g.measureText(nameOf(c.to)).width + g.measureText("000").width + 34 * z; chip(g, W, z, font, c, i, mx - w / 2, clamp((phone.on ? Math.min(my + 34 * z, FLOOR * H + 10 - (set.length - 1) * 36 * z) : my + 34 * z) + n * 36 * z, 0, FLOOR * H + 10), true); }); if (held) { font(15); word(g, "Held", mx, my - 34 * z); }
}
function drawFaders(g, W, H, z, list) {
  list.forEach((c, i) => { const x = faderX(i) * W, y0 = TOP * H, y1 = FLOOR * H, y = mix(y1, y0, c.now ?? c.v), rgb = colour(i), on = grabbed(i), w = (phone.on ? .105 : .062) * W; g.beginPath(); g.roundRect(x - 5 * z, y0, 10 * z, y1 - y0, 5 * z); g.fillStyle = "rgba(255,255,255,.1)"; g.fill(); g.beginPath(); g.roundRect(x - 5 * z, y, 10 * z, y1 - y, 5 * z); g.fillStyle = `rgba(${rgb},.75)`; g.fill(); if (on) glow(g, x, y, 60 * z, rgb, .8); g.beginPath(); g.roundRect(x - w / 2, y - 15 * z, w, 30 * z, 12 * z); g.fillStyle = on ? T.accent : `rgb(${rgb})`; g.fill(); if (phone.on) { g.fillStyle = "#14141a"; g.font = "700 17px system-ui"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(i + 1, x, y + 1); return; } g.fillStyle = "rgba(0,0,0,.35)"; g.fillRect(x - w * .3, y - 1, w * .6, 2); });
}
function drawOrbit(g, W, H, z) {
  const b = ball, rgb = colour(0); b.trail.push({ x: b.x, y: b.y }); if (b.trail.length > 70) b.trail.shift(); g.strokeStyle = "rgba(255,255,255,.12)"; g.lineWidth = 1.5; g.beginPath(); g.roundRect(.022 * W, (TOP - .03) * H, .956 * W, (FLOOR - TOP + .06) * H, 26); g.stroke();
  g.setLineDash([3, 9]); g.beginPath(); g.moveTo(b.x * W, TOP * H); g.lineTo(b.x * W, FLOOR * H); g.moveTo(.03 * W, b.y * H); g.lineTo(.97 * W, b.y * H); g.stroke(); g.setLineDash([]);
  for (let i = 1; i < b.trail.length; i++) { const p = b.trail[i - 1], q = b.trail[i], k = i / b.trail.length; g.beginPath(); g.moveTo(p.x * W, p.y * H); g.lineTo(q.x * W, q.y * H); g.strokeStyle = `rgba(${rgb},${k * .6})`; g.lineWidth = 14 * z * k; g.lineCap = "butt"; g.stroke(); } glow(g, b.x * W, b.y * H, 80 * z, rgb, .8); g.beginPath(); g.arc(b.x * W, b.y * H, 17 * z, 0, 7); g.fillStyle = `rgb(${rgb})`; g.fill();
}

// ---------- lessons ----------
const L = (group, id, name, title, text, goal, demo, more = {}) => ({ group, id, name, title, text, goal, demo, layout: "Hands", ...more }), seen = f => () => !hands.list().length ? "Show me a hand." : f();
const pull = t => { const u = (t / 2.6) % 1, k = clamp((u - .3) / .4, 0, 1); return { pinch: u > .18 && u < .85 ? 1 : 0, k }; };
const box = (x, y, w, h, on) => (g, W, H, rgb) => { g.beginPath(); g.roundRect(W * (x - w / 2), H * (y - h / 2), W * w, H * h, 6); g.fillStyle = `rgba(${rgb},${on ? .9 : .4})`; g.fill(); };
guide = session.guide = makeGuide({ page: "control", title: "Shape sounds with your hands", start: session.startCamera, live: () => session.live(), seen: () => hands.list().length > 0, aims: () => hands.list(), moves: ["height", "both", "fader", "throw"],
  onBegin(l) { palette.close(); finish(); if (S.layout !== l.layout) setLayout(l.layout); },
  lessons: [
    L("Hands", "height", "Raise and lower", "Raise and lower a hand", "Height is a value from 0 to 127. Go right to the top and back to the bottom, twice.", reps(2, () => [0, 4].some(i => cards()[i].v > .85), () => [0, 4].every(i => cards()[i].v < .25)), t => [{ x: .5, y: .72 - .4 * wave(t, 2.6), size: .26 }], { begin() { cards()[0].v = cards()[4].v = 0; }, says: seen(() => "Watch the card at the bottom fill up.") }),
    L("Hands", "both", "Both hands", "Use both hands", "Each hand has its own values, so you can swell one while the other falls. Keep both moving.", keep(3, () => side.L && side.R && Math.abs((side.L.palmVel?.y || 0)) + Math.abs(side.R.palmVel?.y || 0) > .12), t => [{ x: .73, y: .7 - .35 * wave(t, 2.6), size: .22 }, { x: .27, y: .35 + .35 * wave(t, 2.6), size: .22, left: true }], { says: seen(() => side.L && side.R ? "Now move them both." : "Bring up your other hand.") }),
    L("Hands", "freeze", "Hold a value", "Pinch to hold a value", "While you pinch, that hand's values stay put wherever it goes. Pinch twice.", more(2, () => did.freezes), t => { const p = hold(t); return [{ x: .5, y: .5, size: .3, pinch: p }]; }, { says: seen(() => hands.list().some(h => h.froze) ? "Held. Let go to carry on." : "Touch thumb and finger together.") }),
    L("Layouts", "stretch", "Stretch", "Stretch the band", "Pull your hands apart and bring them together. Tilt them like a steering wheel for a second value. Stretch three times.", reps(3, () => cards()[0].v > .75, () => cards()[0].v < .4), t => { const k = wave(t, 2); return [{ x: .62 + .2 * k, y: .5, size: .2 }, { x: .38 - .2 * k, y: .5, size: .2, left: true }]; }, { layout: "Stretch", says: seen(() => side.L && side.R ? "Wide, then close." : "Bring up your other hand.") }),
    L("Layouts", "fader", "Faders", "Pinch a fader and move it", "It stays where you leave it. Move three.", more(3, () => did.grabs), t => { const { pinch, k } = pull(t); return [{ x: .42, y: .7 - .35 * k, size: .28, pinch, under: box(.5, .5 + .1 - .35 * k, .16, .1, pinch) }]; }, { layout: "Faders", says: seen(() => hands.list().some(h => h.fader != null) ? "Up or down, then let go." : "Put the ring on a fader and pinch.") }),
    L("Layouts", "throw", "Orbit", "Throw the ball", "Pinch to catch it, swing your hand and let go. It keeps bouncing, and the sound moves with it. Throw it twice.", more(2, () => did.throws), t => { const u = (t / 2.4) % 1, k = clamp((u - .3) / .25, 0, 1), f = clamp((u - .55) / .4, 0, 1); return [{ x: .3 + .22 * k, y: .6 - .1 * k, size: .26, pinch: u > .15 && u < .55 ? 1 : 0, under(g, W, H, rgb) { g.beginPath(); g.arc(W * (.38 + .22 * k + .35 * f), H * (.44 - .1 * k - .12 * f), H * .07, 0, 7); g.fillStyle = `rgb(${rgb})`; g.fill(); } }]; }, { layout: "Orbit", says: seen(() => hands.list().some(h => h.ball) ? "Swing, and let go while you're moving." : "Pinch anywhere to catch it.") }),
    L("Set it up", "assign", "Choose what it drives", "Pinch a card", "The cards along the bottom show what each movement drives. Pinch one, then pinch something new for it to drive.", more(1, () => did.assigns), t => { const p = hold(t); return [{ x: .5, y: .6, size: .28, pinch: p, under: box(.56, .5, .4, .2, p > .5) }]; }, { says: seen(() => editing ? "Pinch any name in the list." : "Reach down to a card and pinch.") }),
    L("Set it up", "layouts", "Change layout", "Try every layout", "Pinch the glowing button, slide down to a layout and let go. Visit three.", collect(3, () => S.layout), t => [{ x: .5, y: .5, size: .3, pinch: hold(t) }], { says: seen(() => `This is ${S.layout}. ${LAYOUTS[S.layout].about}.`) }),
  ] });
midiPanel(midi, () => {});
function frame() { requestAnimationFrame(frame); const t = performance.now(); guide.frame(t); hands.prune(t); reach.frame(!panel.hidden); draw(t); } requestAnimationFrame(frame);
window.__air = { guide, hands, session, midi, S, cards, side, did, bar, palette, tips, setLayout, ball, press, editing: () => editing, teach: () => teach };
