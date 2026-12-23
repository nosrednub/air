// Shared in-view interface for the "Play the …" pages: the button bar and menus you can use by
// pinch-and-hold (or mouse), full screen, status toasts, and undo history.

import { T } from "./theme.js";
export const BAR = 0.095;                    // button bar height, in view heights
export const isFull = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
export const hitRect = (p, r, pad = 0) => !!p && p.x >= r.x0 - pad && p.x <= r.x1 + pad && p.y >= r.y0 - pad && p.y <= r.y1 + pad;
/** The bar button at p. A hand reaching for the very top starts to leave the camera's view, so anywhere just below a button counts too. */
export const barAt = (p, items) => p && p.y < BAR + .035 ? items.find(b => !b.plain && p.x >= b.x0 - .004 && p.x <= b.x1 + .004) : null;
/** The menu tile at p, or the nearest one when p is in the gap between two. */
export const tileAt = (p, tiles) => { if (!p) return null; let best = null, d = .022; for (const t of tiles) { const k = Math.hypot(Math.max(t.x0 - p.x, 0, p.x - t.x1), Math.max(t.y0 - p.y, 0, p.y - t.y1)); if (k < d) { d = k; best = t; } } return best; };
/**
 * Where each hand is pointing. Always drawn last, over menus and buttons, with a dark edge so it shows on anything.
 * The ring tightens as thumb and finger close and fills when they touch. charge(h) 0..1 closes a circle round a held
 * pinch. A hand that's just been lost leaves a fading ring where it was last seen.
 */
export function drawPointers(g, hands, W, H, { charge, show = () => true, label } = {}) {
  const now = performance.now(), z = clamp(W / 1000, .7, 1.9), ring = (x, y, r, w, c) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.strokeStyle = c; g.lineWidth = w; g.stroke(); };
  hands.lost = (hands.lost || []).filter(l => now - l.t < 900);
  for (const l of hands.lost) { const a = 1 - (now - l.t) / 900; g.setLineDash([5, 6]); ring(l.aim.x * W, l.aim.y * H, 17 * z, 2.5, `rgba(${T.accentRGB},${a * .8})`); g.setLineDash([]); }
  for (const h of hands.list()) {
    if (!show(h)) continue; const x = h.aim.x * W, y = h.aim.y * H, c = clamp((h.gap - .22) / .6, 0, 1), k = charge?.(h) || 0, r = (h.pinched ? 8 : 10 + 11 * c) * z;
    ring(x, y, r, 6.5 * z, "rgba(10,10,14,.75)"); if (h.pinched) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = T.accent; g.fill(); } else ring(x, y, r, 3 * z, T.accent);
    if (k > 0) { const R = 27 * z; ring(x, y, R, 7 * z, "rgba(10,10,14,.7)"); ring(x, y, R, 4 * z, "rgba(255,255,255,.2)"); g.beginPath(); g.arc(x, y, R, -Math.PI / 2, -Math.PI / 2 + k * 2 * Math.PI); g.strokeStyle = T.accent; g.lineWidth = 4.5 * z; g.stroke();
      const s = label?.(h); if (s) { g.font = `600 ${Math.round(14 * z)}px system-ui`; g.textAlign = "center"; g.textBaseline = "middle"; const w = g.measureText(s).width + 22 * z, Y = y + R + 21 * z; g.beginPath(); g.roundRect(x - w / 2, Y - 13 * z, w, 26 * z, 13 * z); g.fillStyle = "rgba(14,14,20,.85)"; g.fill(); g.fillStyle = T.ink; g.fillText(s, x, Y); } }
  }
}
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function toggleFullscreen(el, onError) {
  if (isFull()) { (document.exitFullscreen || document.webkitExitFullscreen).call(document); return; }
  const req = el.requestFullscreen || el.webkitRequestFullscreen;
  const fail = () => onError?.("The browser only allows full screen from a click or the F key.");
  try { const r = req.call(el); if (r && r.catch) r.catch(fail); } catch { fail(); }
}

export function roundBox(g, r, W, H, rad, fill, stroke) {
  g.beginPath(); g.roundRect(r.x0 * W, r.y0 * H, (r.x1 - r.x0) * W, (r.y1 - r.y0) * H, rad);
  if (fill) { g.fillStyle = fill; g.fill(); }
  if (stroke) { g.strokeStyle = stroke; g.lineWidth = 1.5; g.stroke(); }
}

/** Lays out bar buttons. left / right: [{ id, label, w, on }] or { gap }. Widths are view-width fractions. */
export function layoutBar(left, right = []) {
  const y0 = .018, y1 = BAR - .012, items = [];
  let x = .012;
  for (const it of left) { if (it.gap) { x += it.gap; continue; } items.push({ ...it, x0: x, y0, x1: x + it.w, y1 }); x += it.w + .008; }
  let xr = .988;
  for (const it of [...right].reverse()) { items.push({ ...it, x0: xr - it.w, y0, x1: xr, y1 }); xr -= it.w + .008; }
  return items;
}
export const fullscreenButton = () => ({ id: "fs", label: isFull() ? "Exit full screen" : "Full screen", w: .13 });

/** aims: points (view fractions) of open hands / the mouse, used for hover highlights. */
export function drawBar(g, items, aims, W, H) {
  g.fillStyle = "rgba(10,10,12,.5)"; g.fillRect(0, 0, W, BAR * H);
  g.font = `600 ${Math.round(clamp(W * .0135, 11, 19))}px system-ui`; g.textAlign = "center"; g.textBaseline = "middle";
  for (const it of items) {
    if (it.plain) { g.fillStyle = "rgba(255,255,255,.6)"; g.fillText(it.label, (it.x0 + it.x1) / 2 * W, (it.y0 + it.y1) / 2 * H, (it.x1 - it.x0) * W); continue; }
    const hot = aims.some(p => barAt(p, items) === it);
    if (it.glow) { const k = .5 + .5 * Math.sin(performance.now() / 260); for (const [w, a] of [[14, .16], [7, .3]]) { g.beginPath(); g.roundRect(it.x0 * W, it.y0 * H, (it.x1 - it.x0) * W, (it.y1 - it.y0) * H, 10); g.strokeStyle = `rgba(${T.accentRGB},${a * (.4 + k)})`; g.lineWidth = w; g.stroke(); } }      // the button a lesson is talking about
    roundBox(g, it, W, H, 10, hot ? `rgba(${T.accentRGB},.2)` : it.on ? `rgba(${T.accentRGB},.12)` : "rgba(255,255,255,.06)", hot || it.on ? `rgba(${T.accentRGB},.7)` : "rgba(255,255,255,.13)");
    g.fillStyle = hot || it.on ? T.accent : T.ink;
    g.fillText(it.label, (it.x0 + it.x1) / 2 * W, (it.y0 + it.y1) / 2 * H, (it.x1 - it.x0) * W * .9);
  }
  g.textAlign = "left"; g.textBaseline = "alphabetic";
}

/** Grid of menu tiles inside box { x0, x1, y0, y1 } (view fractions). */
export function gridTiles(names, cols, box, gx = .015, gy = .025) {
  const rows = Math.ceil(names.length / cols);
  const w = (box.x1 - box.x0 - gx * (cols - 1)) / cols, h = (box.y1 - box.y0 - gy * (rows - 1)) / rows;
  return names.map((name, i) => {
    const c = i % cols, r = Math.floor(i / cols), x0 = box.x0 + c * (w + gx), y0 = box.y0 + r * (h + gy);
    return { name, x0, y0, x1: x0 + w, y1: y0 + h };
  });
}
/** Full-view menu overlay. drawTile(g, tile, { x, y, w, h, hot, cur }) draws a tile's contents. */
export function drawMenu(g, tiles, aims, W, H, { title, titleY = .15, current, drawTile }) {
  g.fillStyle = "rgba(14,14,17,.88)"; g.fillRect(0, BAR * H, W, H - BAR * H);
  g.textAlign = "center"; g.textBaseline = "middle";
  g.fillStyle = T.accent; g.font = `600 ${Math.round(clamp(W * .02, 14, 30))}px system-ui`;
  g.fillText(title, W / 2, titleY * H);
  for (const t of tiles) {
    const hot = aims.some(p => tileAt(p, tiles) === t), cur = t.name === current;
    roundBox(g, t, W, H, 16, hot ? `rgba(${T.accentRGB},.14)` : "rgba(255,255,255,.04)", hot || cur ? `rgba(${T.accentRGB},.7)` : "rgba(255,255,255,.12)");
    drawTile(g, t, { x: t.x0 * W, y: t.y0 * H, w: (t.x1 - t.x0) * W, h: (t.y1 - t.y0) * H, hot, cur });
  }
  g.textAlign = "left"; g.textBaseline = "alphabetic";
}

/** Status line + the toast shown inside the view in full screen. */
export function makeStatus(el) {
  const s = { toast: null };
  s.set = (msg, kind = "") => { el.textContent = msg; el.className = `sr ${kind}`; s.toast = { msg, kind, t: performance.now() }; };
  return s;
}
export function drawToast(g, toast, W, H) {
  if (!toast || performance.now() - toast.t > 3500) return;
  g.font = `600 ${Math.round(clamp(W * .012, 12, 18))}px system-ui`; g.textAlign = "center"; g.textBaseline = "middle";
  const w = g.measureText(toast.msg).width + 32, hgt = 34, x = W / 2 - w / 2, y = BAR * H + 12;
  g.globalAlpha = clamp((3500 - (performance.now() - toast.t)) / 500, 0, 1);
  g.beginPath(); g.roundRect(x, y, w, hgt, 17); g.fillStyle = toast.kind === "err" ? `rgba(${T.dangerRGB},.22)` : "rgba(30,28,24,.94)"; g.fill();
  g.fillStyle = toast.kind === "err" ? "#e3b1ab" : T.accent; g.fillText(toast.msg, W / 2, y + hgt / 2);
  g.globalAlpha = 1; g.textAlign = "left"; g.textBaseline = "alphabetic";
}

/** Undo history over JSON snapshots. */
export function makeHistory({ snapshot, apply, save, status, max = 80 }) {
  const stack = [];
  const push = s => { stack.push(s); if (stack.length > max) stack.shift(); };
  return {
    stack, push,
    checkpoint: () => push(snapshot()),
    undo() { const s = stack.pop(); if (!s) { status?.("Nothing to undo."); return; } apply(s); save(); status?.("Undone."); },
  };
}
