// Shared in-view interface for the "Play the …" pages: the button bar and menus you can use by
// pinch-and-hold (or mouse), full screen, status toasts, and undo history.

import { T } from "./theme.js";
export const BAR = 0.095;                    // button bar height, in view heights
export const isFull = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
export const hitRect = (p, r, pad = 0) => !!p && p.x >= r.x0 - pad && p.x <= r.x1 + pad && p.y >= r.y0 - pad && p.y <= r.y1 + pad;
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
    const hot = aims.some(p => hitRect(p, it, .008));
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
    const hot = aims.some(p => hitRect(p, t, .005)), cur = t.name === current;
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
