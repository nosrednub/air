// Shows people what to do: a start screen in the middle of the view, then a short hands-on guide that
// demonstrates each move with an animated hand and moves on once you've done it.
import { BONES, clamp } from "./hands.js";
import { T, hue, rgbOf } from "./theme.js";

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

/**
 * o: { page, title, moves: [{ name, demo }], steps: [{ title, text, demo(t) → [pose…], done() }], start(), live(), seen() }
 * demo returns poses with x, y (0..1 of the demo box) and optional size.
 */
export function makeGuide({ page, title, moves, steps, start, live, seen, onEnd }) {
  const stage = document.getElementById("stage"), KEY = `guide-${page}`;
  const el = document.createElement("div"); el.className = "welcome";
  el.innerHTML = `<div class="welcome-in"><h2></h2><div class="moves"></div><div class="welcome-go"><button class="btn primary big" id="bigStart">Start camera</button><button class="btn" id="noCam">Use the mouse instead</button></div><p class="welcome-note" role="status">Your picture stays on this device. Nothing is recorded or sent.</p></div>`;
  el.querySelector("h2").textContent = title;
  const cards = moves.map(m => { const d = document.createElement("div"), c = document.createElement("canvas"), s = document.createElement("span"); s.textContent = m.name; d.append(c, s); el.querySelector(".moves").append(d); return { c, demo: m.demo }; });
  const coach = document.createElement("div"); coach.className = "coach"; coach.hidden = true;
  coach.innerHTML = `<canvas></canvas><div class="coach-text"><b></b><p></p><div class="dots" aria-hidden="true"></div></div><div class="coach-go"><button class="btn preset" data-go="next">Skip step</button><button class="btn preset" data-go="end">End guide</button></div>`;
  coach.setAttribute("role", "status"); stage.append(el); document.getElementById("stageWrap").append(coach);
  for (const box of [el, coach]) for (const t of ["pointerdown", "pointermove", "dblclick"]) box.addEventListener(t, e => e.stopPropagation());
  const note = el.querySelector(".welcome-note"), big = el.querySelector("#bigStart"), headStart = document.getElementById("startBtn");
  big.addEventListener("click", start); el.querySelector("#noCam").addEventListener("click", () => { show(false); stage.focus?.(); });
  const show = on => { el.hidden = !on; headStart.hidden = on || live(); };

  show(true);
  let at = -1, since = 0, wonAt = 0, lost = 0;
  function go(i) {
    at = i; since = performance.now(); wonAt = 0;
    if (i < 0 || i >= steps.length) { coach.hidden = true; at = -1; try { localStorage.setItem(KEY, "done"); } catch {} onEnd?.(); return; }
    coach.hidden = false; coach.classList.remove("won"); steps[i].begin?.();
    coach.querySelector("b").textContent = steps[i].title; coach.querySelector("p").textContent = steps[i].text;
    coach.querySelector(".dots").innerHTML = steps.map((_, k) => `<i class="${k < i ? "past" : k === i ? "now" : ""}"></i>`).join("");
  }
  coach.addEventListener("click", e => { const g = e.target.dataset.go; if (g === "next") go(at + 1); if (g === "end") go(-1); });
  const paint = (c, demo, t, zoom = 1) => {
    const W = c.clientWidth, H = c.clientHeight, d = Math.min(2, devicePixelRatio || 1); if (!W) return; if (c.width !== Math.round(W * d)) { c.width = Math.round(W * d); c.height = Math.round(H * d); }
    const g = c.getContext("2d"); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, W, H); g.lineCap = "round";
    demo(t).forEach((p, i) => { const rgb = p.rgb || rgbOf(hue(i ? 3 : 1)), s = H * (p.size || .3) * zoom; p.under?.(g, W, H, rgb); drawGhost(g, p.x * W, p.y * H, s, p, rgb, p.alpha ?? 1); });
  };
  return {
    /** Called by the session as the camera starts. state: "idle" | "ask" | "load" | "live" | "error" */
    state(s, message) {
      big.disabled = s === "ask" || s === "load";
      big.textContent = s === "ask" || s === "load" ? "Starting…" : s === "error" ? "Try again" : "Start camera";
      el.classList.toggle("err", s === "error");
      note.textContent = s === "ask" ? "Choose Allow when your browser asks to use the camera." : s === "load" ? "Getting hand tracking ready. The first time takes a few seconds." : s === "error" ? message : "Your picture stays on this device. Nothing is recorded or sent.";
      if (s === "live") { show(false); let done; try { done = localStorage.getItem(KEY); } catch {} if (!done && at < 0) go(0); } else { show(true); if (s === "idle") { coach.hidden = true; at = -1; } }
    },
    active: () => at >= 0, toggle() { if (at >= 0) go(-1); else if (live()) go(0); else show(true); }, step: () => at, skip: () => go(at + 1),
    welcome: () => !el.hidden,
    frame(now) {
      if (!el.hidden) for (const c of cards) paint(c.c, c.demo, now / 1000);
      if (at < 0) { if (live() && !seen()) lost ||= now; else lost = 0; return; }
      const s = steps[at], t = now - since; paint(coach.querySelector("canvas"), s.demo, t / 1000, 1.12);
      if (!wonAt && t > 900 && s.done()) { wonAt = now; coach.classList.add("won"); coach.querySelector("b").textContent = s.won || "That's it."; }
      if (wonAt && now - wonAt > (s.linger || 1300)) go(at + 1);
    },
    /** In-view reminder once no hand has been visible for a few seconds. */
    nudge: now => lost && now - lost > 4000,
  };
}
export function drawNudge(g, W, H) {
  const s = "Hold a hand up, palm to the camera, about an arm's length away"; g.font = `600 ${Math.round(clamp(W * .018, 13, 28))}px system-ui`; g.textAlign = "center"; g.textBaseline = "middle";
  const w = g.measureText(s).width + 44, h = clamp(W * .044, 34, 64); g.beginPath(); g.roundRect(W / 2 - w / 2, H * .5 - h / 2, w, h, h / 2); g.fillStyle = "rgba(14,14,20,.86)"; g.fill(); g.fillStyle = T.ink; g.fillText(s, W / 2, H * .5);
}
