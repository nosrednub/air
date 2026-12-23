// Shows people what to do: a start screen in the middle of the view, then a short hands-on guide that
// demonstrates each move with an animated hand and moves on once you've done it.
import { BONES, clamp } from "./hands.js";
import { T, hue, rgbOf } from "./theme.js";
import { phone } from "./phone.js";
import { forPhone } from "./phone-lessons.js";
import { pill } from "./ui.js";

// ---------- the demonstration hand ----------
const REST = [[0,0],[.25,-.15],[.45,-.38],[.58,-.6],[.68,-.8],[.25,-.95],[.3,-1.3],[.32,-1.52],[.33,-1.72],[0,-1],[0,-1.4],[0,-1.65],[0,-1.86],[-.2,-.93],[-.22,-1.28],[-.23,-1.5],[-.24,-1.7],[-.38,-.8],[-.44,-1.05],[-.47,-1.22],[-.5,-1.38]];
/** pose: { fist, pinch, twist (0 flat … 1 edge-on), tilt (radians), left } → 21 points in palm lengths, wrist at 0,0. */
function posed({ fist = 0, pinch = 0, twist = 0, tilt = 0, left = false }) {
  const P = REST.map(p => [...p]), to = (k, x, y, a) => { P[k][0] += (x - P[k][0]) * a; P[k][1] += (y - P[k][1]) * a; };
  for (const [m, ...j] of [[5,6,7,8],[9,10,11,12],[13,14,15,16],[17,18,19,20]]) j.forEach((k, i) => to(k, P[m][0], P[m][1] + [-.14, .08, .26][i], fist));
  to(3, .4, -.62, fist); to(4, .16, -.74, fist);
  to(8, .56, -1.12, pinch); to(7, .5, -1.32, pinch); to(6, .38, -1.3, pinch); to(4, .6, -1.02, pinch); to(3, .62, -.72, pinch);
  const c = Math.cos(tilt), s = Math.sin(tilt), w = 1 - .8 * twist;
  return P.map(([x, y]) => { x *= (left ? -1 : 1) * w; return [x * c - y * s, x * s + y * c]; });
}
export function drawGhost(g, x, y, size, pose, rgb, alpha = 1) {
  const P = posed(pose).map(([a, b]) => [x + a * size, y + (b + .8) * size]); g.lineCap = g.lineJoin = "round";
  g.beginPath(); [0, 1, 5, 9, 13, 17].forEach((i, n) => n ? g.lineTo(...P[i]) : g.moveTo(...P[i])); g.closePath(); g.fillStyle = g.strokeStyle = `rgba(${rgb},${.26 * alpha})`; g.lineWidth = size * .3; g.fill(); g.stroke();
  for (const [w, a] of [[.27, .3], [.05, .95]]) { g.strokeStyle = `rgba(${rgb},${a * alpha})`; g.lineWidth = size * w; g.beginPath(); for (const [a1, b1] of BONES) { g.moveTo(...P[a1]); g.lineTo(...P[b1]); } g.stroke(); }
}
export const wave = (t, sec = 2) => .5 - .5 * Math.cos(t / sec * Math.PI * 2);        // 0 → 1 → 0, smoothly
export const hold = (t, sec = 2.4) => { const u = (t / sec) % 1; return clamp(Math.min((u - .2) * 7, (.85 - u) * 7), 0, 1); };   // off, on for a while, off

// ---------- noticing that someone has done something ----------
/** Counts separate goes at a move: on() must become true after off() has been. A move already under way doesn't count. */
export const reps = (n, on, off = () => !on()) => { let armed = false, c = 0; return { n, reset() { armed = false; c = 0; }, tick() { if (!armed) { if (off()) armed = true; } else if (on()) { armed = false; c++; } return c; } }; };
/** Counts different things: pick() returns the current one, or null. */
export const collect = (n, pick) => { let seen = new Set(); return { n, reset() { seen.clear(); }, tick() { const v = pick(); if (v != null) seen.add(v); return seen.size; } }; };
/** Fills up over a number of seconds while cond() holds. */
export const keep = (sec, cond) => { let got = 0, last = 0; return { n: 1, smooth: true, reset() { got = last = 0; }, tick(now) { const dt = last ? Math.min(.1, (now - last) / 1000) : 0; last = now; got = Math.max(0, got + (cond() ? dt : -dt * .5)); return Math.min(1, got / sec); } }; };
/** Counts a number that only goes up, from where it was when the lesson began. */
export const more = (n, value) => { let from = 0; return { n, reset() { from = value(); }, tick: () => value() - from }; };
/** Puts what the camera sees of a pinch into words. */
export const pinchSays = (h, what = "Now let go.") => !h ? "Show me your hand." : h.pinched ? (h.open < .35 ? "Keep your other three fingers up." : what) : h.open < .35 ? "Open your hand first." : h.gap < .55 ? "Nearly touching." : "Bring your thumb and index finger together.";

/**
 * o: { page, title, moves: [lesson ids shown on the start screen], start(), live(), seen(), aims() (hands, to point at the library), onEnd(),
 *      lessons: [{ id, group, name, title, text, demo(t), goal, says(), tip, begin() }] }
 * demo returns poses with x, y (0..1 of the demo box) and optional size. goal is one of the counters above.
 */
export function makeGuide({ page, title, moves, lessons, start, live, seen, aims = () => [], onEnd, onBegin }) {
  if (phone.on) lessons = forPhone(page, lessons, aims, pinchSays);
  const KEY = `learned-${page}`, wrap = document.getElementById("stageWrap"), stage = document.getElementById("stage");
  let learned; try { learned = new Set(JSON.parse(localStorage.getItem(KEY) || "[]")); } catch { learned = new Set(); }
  // "on" while someone is working through the tutorial, "later" once they've chosen to stop, so a reload picks up where it was
  const TOUR = `tutorial-${page}`, tour = v => { try { if (v) localStorage.setItem(TOUR, v); return localStorage.getItem(TOUR); } catch { return null; } };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify([...learned])); } catch {} };
  const node = (cls, html) => { const d = document.createElement("div"); d.className = cls; d.innerHTML = html; return d; };
  const card = l => { const b = node("move", "<canvas></canvas><span></span>"); b.querySelector("span").textContent = l.name; return b; };

  const el = node("welcome", `<div class="welcome-in"><h2></h2><div class="moves"></div><div class="welcome-go"><button class="btn primary big" id="bigStart">Start camera</button><button class="btn" id="noCam">Use the mouse instead</button></div><div class="welcome-go again" hidden><button class="btn small" data-tour="over">Start the tutorial over</button></div><p class="welcome-note" role="status"></p></div>`);
  el.querySelector("h2").textContent = title;
  if (phone.on) { el.querySelector("#noCam").textContent = "Play by touch"; const p = node("prop", "Prop your phone up at arm's length, facing you. Sideways gives two hands more room."); el.querySelector(".welcome-go").before(p); }
  const intro = moves.map(id => { const l = lessons.find(l => l.id === id), c = card(l); el.querySelector(".moves").append(c); return { c: c.firstChild, demo: l.demo }; });

  // the coach: one lesson at a time, watching for you to do it
  const coach = node("coach", `<canvas></canvas><div class="coach-text"><small></small><b></b><p></p><div class="count"></div><em></em></div><div class="coach-go"><button class="btn small" data-go="next">Skip</button><button class="btn small" data-go="end">Finish later</button></div>`); coach.hidden = true;
  // the library: every move, with a tick on the ones you know
  const lib = node("library", `<div class="library-in"><header><h2>Tutorial</h2><p></p><button class="btn primary" data-go="all"></button><button class="btn" data-go="over">Start over</button><button class="btn" data-go="close">Close</button></header><div class="lib-grid"></div></div>`); lib.hidden = true;
  const cards = lessons.map((l, i) => { const b = document.createElement("button"); b.className = "move"; b.append(...card(l).childNodes); b.addEventListener("click", () => { begin(i, true); }); return { b, c: b.firstChild, demo: l.demo, id: l.id }; });
  let grid = null, last = ""; cards.forEach((c, i) => { if (lessons[i].group !== last) { last = lessons[i].group; const s = document.createElement("section"), h = document.createElement("h3"); h.textContent = last; grid = document.createElement("div"); s.append(h, grid); lib.querySelector(".lib-grid").append(s); } grid.append(c.b); });
  const dots = [0, 1].map(() => { const d = node("cursor", ""); d.hidden = true; return d; });
  stage.append(el, lib, ...dots); wrap.append(coach);
  const buttonAt = (x, y) => { const r = stage.getBoundingClientRect(); return document.elementsFromPoint(r.left + x * r.width, r.top + y * r.height).find(n => lib.contains(n) && n.closest("button"))?.closest("button"); };
  /** Shows where each hand points in the library, and scrolls it when one reaches the top or bottom edge. */
  function point() {
    const list = lib.hidden ? [] : aims().slice(0, 2), hot = new Set(); let push = 0;
    dots.forEach((d, i) => { const h = list[i]; d.hidden = !h; if (!h) return; d.style.left = h.aim.x * 100 + "%"; d.style.top = h.aim.y * 100 + "%"; d.classList.toggle("down", h.pinched); if (!h.pinched) push = h.aim.y > .9 ? 1 : h.aim.y < .1 ? -1 : push; const b = buttonAt(h.aim.x, h.aim.y); if (b) hot.add(b); });
    if (!lib.hidden) { if (push) lib.scrollTop += push * 6; lib.querySelectorAll("button").forEach(b => b.classList.toggle("hot", hot.has(b))); }
  }
  for (const box of [el, lib, coach]) for (const t of ["pointerdown", "pointermove", "dblclick"]) box.addEventListener(t, e => e.stopPropagation());
  const $ = (r, q) => r.querySelector(q), note = $(el, ".welcome-note"), big = $(el, "#bigStart"), head = document.getElementById("startBtn"), PRIVATE = "Your picture stays on this device. Nothing is recorded or sent.";
  note.textContent = PRIVATE; big.addEventListener("click", start); $(el, "#noCam").addEventListener("click", () => show(false));
  const show = on => { el.hidden = !on; head.hidden = on || live(); };
  let wanted = null;                                    // what to begin once the camera is on
  /** Starts lesson i now, or as soon as the camera is on. */
  const begin = (i, one = false) => { open(false); if (live()) go(i, one); else { wanted = { i, one }; show(true); $(el, ".again").hidden = true; note.textContent = "Start the camera and the tutorial will begin."; } };
  const startOver = () => { learned.clear(); save(); tour("on"); begin(0); };
  $(el, "[data-tour]").addEventListener("click", startOver);
  const nextNew = from => { for (let k = 0; k < lessons.length; k++) { const i = (from + k) % lessons.length; if (!learned.has(lessons[i].id)) return i; } return -1; };
  function open(on = lib.hidden) {
    if (on) go(-1); lib.hidden = !on; if (!on) return;
    cards.forEach(c => c.b.classList.toggle("known", learned.has(c.id))); const left = lessons.length - learned.size;
    $(lib, "p").textContent = left ? `${learned.size} of ${lessons.length} learned. Pick one to practise.` : "You know them all. Pick one to practise.";
    const b = $(lib, "[data-go=all]"); b.textContent = !learned.size ? "Start" : "Continue"; b.hidden = !left; $(lib, "[data-go=over]").hidden = !learned.size;
  }
  lib.addEventListener("click", e => { const g = e.target.dataset?.go; if (g === "close") open(false); if (g === "over") startOver(); if (g === "all") begin(nextNew(0)); });

  $(el, ".again").hidden = !learned.size;
  let at = -1, solo = false, since = 0, wonAt = 0, away = 0, got = 0, stalled = 0;
  function go(i, one = false) {
    const was = at; at = i; solo = one; since = stalled = performance.now(); wonAt = 0; got = -1; wrap.classList.toggle("learning", i >= 0);
    if (i < 0) { coach.hidden = true; if (was >= 0) onEnd?.(); return; }
    if (!one) tour("on"); const l = lessons[i]; coach.hidden = false; coach.classList.remove("won"); onBegin?.(l); l.begin?.(); l.goal.reset();
    $(coach, "small").textContent = one ? "Practice" : `${l.group}, ${i + 1} of ${lessons.length}`; $(coach, "b").textContent = l.title; $(coach, "p").textContent = l.text; $(coach, "em").textContent = "";
    $(coach, ".count").innerHTML = l.goal.smooth ? "<u><i></i></u>" : "<i></i>".repeat(l.goal.n); $(coach, "[data-go=end]").textContent = one ? "Done" : "Finish later";
  }
  /** Ended on purpose, unlike closing the page, so don't start it again uninvited. */
  const stop = () => { if (at >= 0 && !solo) tour("later"); go(-1); };
  function advance() { const n = nextNew(at + 1); if (solo || n < 0) { const all = !solo && learned.size === lessons.length; if (!solo) tour("later"); go(-1); if (all) open(true); } else go(n); }
  coach.addEventListener("click", e => { const g = e.target.dataset.go; if (g === "end") stop(); if (g === "next") { const i = at + 1; if (solo || i >= lessons.length) stop(); else go(i); } });

  const paint = (c, demo, t, zoom = 1) => {
    const W = c.clientWidth, H = c.clientHeight, d = Math.min(2, devicePixelRatio || 1); if (!W) return; if (c.width !== Math.round(W * d) || c.height !== Math.round(H * d)) { c.width = Math.round(W * d); c.height = Math.round(H * d); }
    const g = c.getContext("2d"); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, W, H); g.lineCap = "round";
    demo(t).forEach(p => { const rgb = p.rgb || rgbOf(hue(p.left ? 3 : 1)), s = H * (p.size || .3) * zoom; p.under?.(g, W, H, rgb); drawGhost(g, p.x * W, p.y * H, s, p, rgb, p.alpha ?? 1); });
  };
  return {
    /** Called by the session as the camera starts. s: "idle" | "ask" | "load" | "live" | "error" */
    state(s, message) {
      const busy = s === "ask" || s === "load"; big.disabled = busy; big.textContent = busy ? "Starting…" : s === "error" ? "Try again" : "Start camera"; el.classList.toggle("err", s === "error");
      note.textContent = s === "ask" ? "Choose Allow when your browser asks to use the camera." : s === "load" ? "Getting hand tracking ready. The first time takes a few seconds." : s === "error" ? message : wanted ? "Start the camera and the tutorial will begin." : PRIVATE; $(el, ".again").hidden = busy || !!wanted || !learned.size;
      document.body.classList.toggle("live", s === "live"); if (s === "live") { show(false); const w = wanted; wanted = null; if (w) go(w.i, w.one); else if (at < 0 && nextNew(0) >= 0 && (tour() === "on" || (!learned.size && tour() !== "later"))) go(nextNew(0)); } else { show(true); open(false); if (s === "idle") go(-1); }
    },
    active: () => at >= 0, lesson: () => at >= 0 ? lessons[at].id : null, step: () => at, learned: () => [...learned], open, busy: () => !lib.hidden || !el.hidden || phone.busy(), go, forget() { learned.clear(); save(); },
    toggle() { if (at >= 0) stop(); else open(); }, escape() { if (!lib.hidden) open(false); else if (at >= 0) stop(); },
    /** The library is a page of real buttons; this lets a pinching hand press them. x, y: 0..1 of the view. */
    press(x, y) { if (lib.hidden) return false; buttonAt(x, y)?.click(); return true; },
    frame(now) {
      if (!el.hidden) for (const c of intro) paint(c.c, c.demo, now / 1000);
      if (!lib.hidden) { const top = stage.getBoundingClientRect(); for (const c of cards) { const r = c.c.getBoundingClientRect(); if (r.bottom > top.top && r.top < top.bottom) paint(c.c, c.demo, now / 1000); } }
      point(); if (live() && !seen()) away ||= now; else away = 0;
      if (at < 0) return;
      const l = lessons[at], t = now - since; paint(coach.firstChild, l.demo, t / 1000, 1.05);
      if (wonAt) { if (now - wonAt > (l.linger || 1500)) advance(); return; }
      const c = Math.min(l.goal.n, l.goal.tick(now)); if (c !== got) { if (c > got && !l.goal.smooth) stalled = now; got = c; if (l.goal.smooth) $(coach, ".count i").style.width = c * 100 + "%"; else coach.querySelectorAll(".count i").forEach((d, k) => d.classList.toggle("got", k < c)); }
      if (c >= l.goal.n && t > 600) { wonAt = now; learned.add(l.id); save(); coach.classList.add("won"); $(coach, "b").textContent = l.won || ["Got it.", "Nice.", "That's the move.", "You have it."][at % 4]; $(coach, "em").textContent = ""; return; }
      const say = away ? phone.on ? "I can't see a hand." : "I can't see a hand. Hold it up, palm to the camera, about an arm's length away." : now - stalled > 12000 && l.tip && Math.floor(now / 4000) % 2 ? l.tip : l.says?.() || ""; if ($(coach, "em").textContent !== say) $(coach, "em").textContent = say;
    },
    /** True once no hand has been visible for a few seconds, outside a lesson. */
    nudge: now => at < 0 && lib.hidden && away && now - away > 4000,
  };
}
export function drawNudge(g, W, H) {
  if (phone.on) return phone.busy() || performance.now() - (phone.menuAt || -1e9) < 60 || pill(g, "Hold a hand up, palm to the camera", W, H * .46);
  const s = "Hold a hand up, palm to the camera, about an arm's length away"; g.font = `600 ${Math.round(clamp(W * .018, 13, 28))}px system-ui`; g.textAlign = "center"; g.textBaseline = "middle";
  const w = g.measureText(s).width + 44, h = clamp(W * .044, 34, 64); g.beginPath(); g.roundRect(W / 2 - w / 2, H * .5 - h / 2, w, h, h / 2); g.fillStyle = "rgba(14,14,20,.86)"; g.fill(); g.fillStyle = T.ink; g.fillText(s, W / 2, H * .5);
}
