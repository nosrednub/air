// Shared in-view interface for the "Play the …" pages: the button bar and menus you can use by
// pinch-and-hold (or mouse), full screen, status toasts, and undo history.

import { T } from "./theme.js";
import { phone, onShape } from "./phone.js";
export let BAR = 0.095;                      // button bar height, in view heights
/** Where Play the Air's highest and lowest notes sit, in view heights. */
export let TOP = .17, BOTTOM = .88;
onShape(() => {                              // on a phone the bar is sized for a fingertip and a pinch at arm's length
  if (!phone.on) { BAR = .095; TOP = .17; BOTTOM = .88; return; }
  BAR = Math.min(.22, (phone.H > 500 ? 74 : 60) / phone.H); TOP = BAR + .055; BOTTOM = 1 - (.035 + 34 / phone.H);
});
const real = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
/** True when the instrument fills the screen, which on a phone is always. */
export const isFull = () => phone.on || real();
/** Text size in pixels, k view widths but never outside lo..hi. Larger on a phone, which is read from arm's length. */
export const textSize = (W, k, lo, hi) => Math.round(phone.on ? clamp(Math.max(phone.W, phone.H) * k * 1.3, lo * 1.55, hi) : clamp(W * k, lo, hi));
/** How big to draw marks, 1 being right for a view 1000 pixels wide. */
export const zoomFor = W => phone.on ? 1.08 : clamp(W / 1000, .7, 1.9);
export const hitRect = (p, r, pad = 0) => !!p && p.x >= r.x0 - pad && p.x <= r.x1 + pad && p.y >= r.y0 - pad && p.y <= r.y1 + pad;
/** The bar button at p. A hand reaching for the very top starts to leave the camera's view, so anywhere just below a button counts too. */
export const barAt = (p, items) => phone.on ? phoneAt(p, items) : p && p.y < BAR + .035 ? items.find(b => !b.plain && p.x >= b.x0 - .004 && p.x <= b.x1 + .004) : null;
/** The menu tile at p, or the nearest one when p is in the gap between two. */
export const tileAt = (p, tiles) => { if (!p) return null; let best = null, d = .022; for (const t of tiles) { const k = Math.hypot(Math.max(t.x0 - p.x, 0, p.x - t.x1), Math.max(t.y0 - p.y, 0, p.y - t.y1)); if (k < d) { d = k; best = t; } } return best; };
/**
 * Where each hand is pointing. Always drawn last, over menus and buttons, with a dark edge so it shows on anything.
 * The ring tightens as thumb and finger close and fills when they touch. charge(h) 0..1 closes a circle round a held
 * pinch. A hand that's just been lost leaves a fading ring where it was last seen.
 */
export function drawPointers(g, hands, W, H, { charge, show = () => true, label } = {}) {
  const now = performance.now(), z = zoomFor(W), ring = (x, y, r, w, c) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.strokeStyle = c; g.lineWidth = w; g.stroke(); };
  hands.lost = (hands.lost || []).filter(l => now - l.t < 900);
  for (const l of hands.lost) { const a = 1 - (now - l.t) / 900; g.setLineDash([5, 6]); ring(l.aim.x * W, l.aim.y * H, 17 * z, 2.5, `rgba(${T.accentRGB},${a * .8})`); g.setLineDash([]); }
  for (const h of hands.list()) {
    if (!show(h)) continue; const x = h.aim.x * W, y = h.aim.y * H, c = clamp((h.gap - .22) / .6, 0, 1), k = charge?.(h) || 0, r = (h.pinched ? 8 : 10 + 11 * c) * z;
    ring(x, y, r, 6.5 * z, "rgba(10,10,14,.75)"); if (h.pinched) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = T.accent; g.fill(); } else ring(x, y, r, 3 * z, T.accent);
    if (k > 0) { const R = 27 * z; ring(x, y, R, 7 * z, "rgba(10,10,14,.7)"); ring(x, y, R, 4 * z, "rgba(255,255,255,.2)"); g.beginPath(); g.arc(x, y, R, -Math.PI / 2, -Math.PI / 2 + k * 2 * Math.PI); g.strokeStyle = T.accent; g.lineWidth = 4.5 * z; g.stroke();
      const s = label?.(h); if (s) { g.font = `600 ${Math.round(14 * z)}px system-ui`; g.textAlign = "center"; g.textBaseline = "middle"; const w = g.measureText(s).width + 22 * z, Y = y + R + 21 * z, X = phone.on ? clamp(x, w / 2 + 4, W - w / 2 - 4) : x; g.beginPath(); g.roundRect(X - w / 2, Y - 13 * z, w, 26 * z, 13 * z); g.fillStyle = "rgba(14,14,20,.85)"; g.fill(); g.fillStyle = T.ink; g.fillText(s, X, Y); } }
  }
}
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function toggleFullscreen(el, onError) {
  if (real()) { (document.exitFullscreen || document.webkitExitFullscreen).call(document); return; }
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
  if (phone.on) return phoneBar([...left, ...right]);
  const y0 = .018, y1 = BAR - .012, items = [];
  let x = .012;
  for (const it of left) { if (it.gap) { x += it.gap; continue; } items.push({ ...it, x0: x, y0, x1: x + it.w, y1 }); x += it.w + .008; }
  let xr = .988;
  for (const it of [...right].reverse()) { items.push({ ...it, x0: xr - it.w, y0, x1: xr, y1 }); xr -= it.w + .008; }
  return items;
}
export const fullscreenButton = () => ({ id: "fs", label: real() ? "Exit full screen" : "Full screen", w: .13 });

/** aims: points (view fractions) of open hands / the mouse, used for hover highlights. */
export function drawBar(g, items, aims, W, H) {
  g.fillStyle = "rgba(10,10,12,.5)"; g.fillRect(0, 0, W, BAR * H);
  if (phone.more) { g.fillStyle = "rgba(14,14,17,.96)"; g.fillRect(0, BAR * H, W, H - BAR * H); }
  g.font = `600 ${textSize(W, .0135, 11, 19)}px system-ui`; g.textAlign = "center"; g.textBaseline = "middle";
  for (const it of items) {
    if (it.plain) { g.fillStyle = "rgba(255,255,255,.6)"; g.fillText(it.label, (it.x0 + it.x1) / 2 * W, (it.y0 + it.y1) / 2 * H, (it.x1 - it.x0) * W); continue; }
    const hot = aims.some(p => barAt(p, items) === it) || it.wanted;
    if (it.glow) { const k = .5 + .5 * Math.sin(performance.now() / 260); for (const [w, a] of [[14, .16], [7, .3]]) { g.beginPath(); g.roundRect(it.x0 * W, it.y0 * H, (it.x1 - it.x0) * W, (it.y1 - it.y0) * H, 10); g.strokeStyle = `rgba(${T.accentRGB},${a * (.4 + k)})`; g.lineWidth = w; g.stroke(); } }      // the button a lesson is talking about
    roundBox(g, it, W, H, it.tile ? 18 : phone.on ? 14 : 10, hot ? `rgba(${T.accentRGB},.2)` : it.on ? `rgba(${T.accentRGB},.12)` : "rgba(255,255,255,.06)", hot || it.on ? `rgba(${T.accentRGB},.7)` : "rgba(255,255,255,.13)");
    g.fillStyle = hot || it.on ? T.accent : T.ink;
    const what = it.tile && WHAT[it.id], y = (it.y0 + it.y1) / 2 * H;
    g.fillText(it.label, (it.x0 + it.x1) / 2 * W, y + (what ? 10 : 0), (it.x1 - it.x0) * W * .9);
    if (what) { const f = g.font; g.font = `500 15px system-ui`; g.fillStyle = `rgba(${T.inkRGB},.6)`; g.fillText(what, (it.x0 + it.x1) / 2 * W, y - 14, (it.x1 - it.x0) * W * .9); g.font = f; }
  }
  g.textAlign = "left"; g.textBaseline = "alphabetic";
}

/** Grid of menu tiles inside box { x0, x1, y0, y1 } (view fractions). */
export function gridTiles(names, cols, box, gx = .015, gy = .025) {
  if (phone.on) ({ cols, box, gx, gy } = phoneGrid(names.length, box));
  const rows = Math.ceil(names.length / cols);
  const w = (box.x1 - box.x0 - gx * (cols - 1)) / cols, h = (box.y1 - box.y0 - gy * (rows - 1)) / rows;
  return names.map((name, i) => {
    const c = i % cols, r = Math.floor(i / cols), x0 = box.x0 + c * (w + gx), y0 = box.y0 + r * (h + gy);
    return { name, x0, y0, x1: x0 + w, y1: y0 + h };
  });
}
/** Full-view menu overlay. drawTile(g, tile, { x, y, w, h, hot, cur }) draws a tile's contents. */
export function drawMenu(g, tiles, aims, W, H, { title, titleY = .15, current, drawTile }) {
  phone.menuAt = performance.now(); g.fillStyle = phone.on ? "rgba(14,14,17,.96)" : "rgba(14,14,17,.88)"; g.fillRect(0, BAR * H, W, H - BAR * H);
  g.textAlign = "center"; g.textBaseline = "middle";
  g.fillStyle = T.accent; g.font = `600 ${textSize(W, .02, 14, 30)}px system-ui`;
  g.fillText(title, W / 2, phone.on ? BAR * H + 24 : titleY * H);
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
  if (phone.on) { if (phone.more || performance.now() - (phone.menuAt || -1e9) < 60) return; g.globalAlpha = clamp((3500 - (performance.now() - toast.t)) / 500, 0, 1); pill(g, toast.msg, W, H, toast.kind === "err"); g.globalAlpha = 1; return; }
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

// ---------- on a phone ----------
// The bar keeps what you use most. Everything else a page puts in its bar goes behind Menu, as tiles big enough to pinch from
// arm's length, so a page can add buttons without thinking about phones. Full screen is left out: it already is.
const WHAT = { scale: "Scale", sound: "Plays like", down: "Octave down", up: "Octave up" }, STAY = new Set(["groove", "undo", "down", "up"]);      // STAY: worth pressing several times running
/** A menu's tiles, below the bar and its title or settings row, in as many columns as are comfortable. */
function phoneGrid(n, box) {
  const tall = phone.tall, cols = tall ? (n > 12 ? 3 : 2) : n > 12 ? 5 : n > 9 ? 4 : 3, m = 10 / phone.W;
  return { cols, gx: 8 / phone.W, gy: 8 / phone.H, box: { x0: m, x1: 1 - m, y0: Math.max(BAR + 46 / phone.H, box.under || 0), y1: 1 - 10 / phone.H } };
}
function phoneBar(all) {
  const { W, H, tall } = phone, items = all.filter(i => !i.gap && !i.plain && i.id !== "fs"), first = items.findIndex(i => i.id === "prev"), editing = items.find(i => i.id === "mode" && i.on), lesson = phone.lesson();
  let main = editing ? items.filter(i => i.id === "mode" || i.id === "undo") : first >= 0 ? items.slice(first, first + 3) : items.slice(0, 1); let rest = items.filter(i => !main.includes(i));
  if (!tall && W > 620) { const extra = rest.filter(i => i.id !== "moves" && i.id !== "set").slice(0, W > 760 ? 2 : 1); main = [...main, ...extra]; rest = rest.filter(i => !extra.includes(i)); }      // sideways there's room for a couple more
  const more = { id: "more", label: phone.more ? "Close" : "Menu", on: phone.more }; phone.shown = new Set(main.map(i => i.id));
  // widths by share, then stretched across a narrow view, or capped in a wide one with Menu at the far end
  const m = 8 / W, gap = 6 / W, share = i => i.id === "prev" || i.id === "next" ? .62 : i.id === "more" || i.id === "undo" ? .95 : 1.75, row = [...main, more], room = 1 - 2 * m - gap * (row.length - 1), unit = Math.min(room / row.reduce((s, i) => s + share(i), 0), 104 / W);
  const y0 = 7 / H, y1 = BAR - 5 / H, want = phone.wants?.[lesson], lit = rest.some(i => i.glow), hint = id => want === id || (id === "more" && !phone.more && (lit || (want && !phone.shown.has(want)))); let x = m;
  const out = row.map(i => { const w = unit * share(i); if (i === more) x = 1 - m - w; const o = { ...i, x0: x, x1: x + w, y0, y1, wanted: hint(i.id) }; x += w + gap; return o; });
  if (phone.more) {
    const range = all.find(i => i.id === "range")?.label, list = rest, cols = tall ? 2 : 3, rows = Math.ceil(list.length / cols), g = 10, top = BAR * H + 14, w = (W - 20 - g * (cols - 1)) / cols, h = Math.min(150, (H - top - 14 - g * (rows - 1)) / rows);
    list.forEach((i, n) => { const X = 10 + n % cols * (w + g), Y = top + Math.floor(n / cols) * (h + g); out.push({ ...i, label: range && (i.id === "up" || i.id === "down") ? `${i.label}  ${range}` : i.label, tile: true, x0: X / W, x1: (X + w) / W, y0: Y / H, y1: (Y + h) / H, wanted: hint(i.id) }); });
  }
  return out;
}
/** The button nearest p, within reach of it. */
function phoneAt(p, items) { let best = null, d = 16; if (p) for (const i of items) { const k = Math.hypot(Math.max(i.x0 - p.x, 0, p.x - i.x1) * phone.W, Math.max(i.y0 - p.y, 0, p.y - i.y1) * phone.H); if (k < d) { d = k; best = i; } } return best; }
/** Call with the bar button that was pressed, or null, before acting on it. True if that was all there was to do. */
export function phonePress(b) {
  if (!phone.on) return false;
  if (!b) { const was = phone.more; phone.more = false; return was; }
  if (b.id === "more") { phone.more = !phone.more; return true; }
  if (!STAY.has(b.id)) phone.more = false; return false;
}
/** On a phone, spreads a row of { x0, x1, y0, y1 } boxes over the full width, in two rows if it's narrow. Elsewhere, leaves them be. */
export function fitRow(list) {
  if (!phone.on || !list.length) return list; const { W, H } = phone, rows = phone.tall ? 2 : 1, h = 48, all = list.reduce((s, i) => s + i.x1 - i.x0, 0), out = [[]]; let run = 0;
  for (const i of list) { if (rows > 1 && out.length < rows && run > all * .5) out.push([]); out[out.length - 1].push(i); run += i.x1 - i.x0; }
  return out.flatMap((r, n) => { const sum = r.reduce((s, i) => s + Math.max(.06, i.x1 - i.x0), 0), room = W - 20 - 8 * (r.length - 1); let x = 10; return r.map(i => { const w = Math.max(.06, i.x1 - i.x0) / sum * room, o = { ...i, x0: x / W, x1: (x + w) / W, y0: BAR + (8 + n * (h + 8)) / H, y1: BAR + (8 + n * (h + 8) + h) / H }; x += w + 8; return o; }); });
}
/** A message on a dark background, wrapped to fit. y: its top edge, but never lower than just above the meters. */
export function pill(g, text, W, y, bad = false) {
  g.font = "600 17px system-ui"; g.textAlign = "center"; g.textBaseline = "middle"; const lines = [""], max = Math.min(W - 48, 460);
  for (const w of text.split(" ")) { const s = (lines[lines.length - 1] + " " + w).trim(); if (g.measureText(s).width > max && lines[lines.length - 1]) lines.push(w); else lines[lines.length - 1] = s; }
  const w = Math.max(...lines.map(l => g.measureText(l).width)) + 32, h = lines.length * 23 + 16; y = Math.min(y, phone.H - h - 58); g.beginPath(); g.roundRect(W / 2 - w / 2, y, w, h, 20); g.fillStyle = bad ? "rgba(60,30,30,.95)" : "rgba(20,20,26,.94)"; g.fill();
  g.fillStyle = bad ? "#e3b1ab" : T.ink; lines.forEach((l, i) => g.fillText(l, W / 2, y + 8 + 23 * (i + .5))); g.textAlign = "left"; g.textBaseline = "alphabetic";
}
