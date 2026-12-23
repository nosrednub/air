// Quick settings, for changing things while you play. Each one is a button along the top of the view showing its current
// value. Pinch it and its choices fan out underneath; slide to one and let go. That's one movement, and the other hand can
// keep playing all the while. Letting go without moving leaves the choices open, so you can also pick one with a second pinch.
import { T, hue, rgbOf } from "./theme.js";
import { BAR, phonePress } from "./ui.js";
import { phone } from "./phone.js";
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

const HEAD = 34;                                         // px, for the heading above a phone's choices
export class Palette {
  /** wells(): [{ id, cap, w, value, options: [{ v, label, note?, group? }], pick(v), cols? }]. An owner is whatever is pinching: a hand or the mouse, with .aim and .pinched. */
  constructor(wells) { this.wells = wells; this.id = null; this.owner = null; this.did = 0; }
  get open() { return this.id != null; }
  /** The buttons for layoutBar(). lit: the id of one a lesson is talking about. */
  items(lit) { return this.wells().map(w => ({ id: w.id, cap: w.cap, label: w.label ?? String(w.options.find(o => o.v === w.value)?.label ?? w.value ?? ""), w: w.w, well: true, on: this.id === w.id, glow: lit === w.id })); }
  start(id, owner) { this.id = id; this.owner = owner; this.from = { ...owner.aim }; this.at = this.touched = performance.now(); }
  close() { this.id = this.owner = null; }
  /** Where the choices are, in fractions of the view. bar: the laid-out buttons, so they can hang below their own. */
  cells(bar) {
    if (phone.on) return this.phoneCells(); const w = this.wells().find(w => w.id === this.id), b = bar.find(b => b.id === this.id); if (!w || !b) return [];
    const n = w.options.length, cols = w.cols || (n <= 5 ? 1 : n <= 10 ? 2 : n <= 15 ? 3 : 4), rows = Math.ceil(n / cols), cw = w.cell || .125, g = .008, ch = Math.min(.1, (.84 - BAR - g * rows) / rows), all = cols * cw + (cols - 1) * g, x = clamp((b.x0 + b.x1 - all) / 2, .012, .988 - all);
    return w.options.map((o, i) => { const c = i % cols, r = Math.floor(i / cols), x0 = x + c * (cw + g), y0 = BAR + .016 + r * (ch + g); return { ...o, i, x0, x1: x0 + cw, y0, y1: y0 + ch, cur: o.v === w.value }; });
  }
  /** On a phone the choices use the full width under the bar, as big as fits, since they're read and pinched from arm's length and may have been opened from the Menu. */
  phoneCells() {
    const w = this.wells().find(w => w.id === this.id); if (!w) return []; const { W, H, tall } = phone, n = w.options.length, under = c => w.options.every(o => String(o.label).length < c), brief = under(5);
    const cols = tall ? n < 4 ? n : brief && n > 9 ? 4 : n > 9 || n > 6 && under(9) ? 3 : 2 : n < 5 ? n : brief && n > 9 ? 6 : n > 8 ? 5 : n < 7 ? 3 : 4, rows = Math.ceil(n / cols), m = 10, g = 8, top = BAR * H + HEAD, cw = (W - 2 * m - g * (cols - 1)) / cols, ch = Math.min(tall ? 92 : 78, (H - top - 12 - g * (rows - 1)) / rows);
    return w.options.map((o, i) => { const x = m + i % cols * (cw + g), y = top + Math.floor(i / cols) * (ch + g); return { ...o, i, x0: x / W, x1: (x + cw) / W, y0: y / H, y1: (y + ch) / H, cur: o.v === w.value }; });
  }
  /** A tile in the Menu can be right where a choice appears, so on a phone the pinch that opened it has to travel before letting go counts. */
  aiming() { return !phone.on || Math.hypot((this.owner.aim.x - this.from.x) * phone.W, (this.owner.aim.y - this.from.y) * phone.H) > 44; }
  cell(p, cells) { if (!p) return null; let best = null, d = .012; for (const c of cells) { const k = Math.hypot(Math.max(c.x0 - p.x, 0, p.x - c.x1), Math.max(c.y0 - p.y, 0, p.y - c.y1)); if (k < d) { d = k; best = c; } } return best; }
  take(c, bar) { this.box = this.edges(bar); this.took = performance.now(); const w = this.wells().find(w => w.id === this.id); this.close(); this.did++; w?.pick(c.v); }
  /** Something was pinched at p. button: the bar button there, if any. Returns true if the palette used it. */
  press(p, owner, bar, button) {
    if (this.open) { const c = this.cell(p, this.cells(bar)); if (c) { this.take(c, bar); return true; } }
    if (phonePress(button)) { this.close(); return true; }
    if (button?.well) { if (this.id === button.id) this.close(); else this.start(button.id, owner); return true; }
    if (!this.open) return false; this.close(); return !button;                     // a pinch anywhere else puts it away
  }
  /** The pinch that opened it has let go: over a choice picks it, anywhere else leaves the choices open. */
  release(owner, bar) { if (!this.open || this.owner !== owner) return; const aiming = this.aiming(); this.owner = null; const c = aiming && this.cell(owner.aim, this.cells(bar)); if (c) this.take(c, bar); }
  edges(bar) { const c = this.cells(bar); return c.length ? { x0: c[0].x0 - .03, x1: Math.max(...c.map(c => c.x1)) + .03, y1: c.at(-1).y1 + .04 } : null; }
  /** True where a hand is reaching for a choice, or has just made one, so it shouldn't also play. */
  over(p, bar) { const b = this.open ? this.edges(bar) : performance.now() - (this.took || -1e9) < 400 && this.box; return !!b && !!p && p.y < b.y1 && p.x > b.x0 && p.x < b.x1; }
  draw(g, bar, pts, W, H) {
    if (!this.open) return; const cells = this.cells(bar), now = performance.now(); if (!cells.length) { this.close(); return; } if (phone.on) phone.menuAt = now;
    if (this.owner || pts.some(p => this.over(p, bar))) this.touched = now; if (now - this.touched > 7000) { this.close(); return; }      // forgotten: tidy it away
    const k = clamp((now - this.at) / 130, 0, 1), x0 = cells[0].x0 - .012, x1 = Math.max(...cells.map(c => c.x1)) + .012, y1 = cells.at(-1).y1 + .016;
    g.save(); g.globalAlpha = k; g.beginPath(); g.roundRect(x0 * W, (BAR - .004) * H, (x1 - x0) * W, (y1 - BAR) * H, 18); g.fillStyle = `rgba(12,12,18,${phone.on ? .96 : .93})`; g.fill(); g.textAlign = "center"; g.textBaseline = "middle";
    if (phone.on) { g.fillStyle = "#b3aebb"; g.font = "600 16px system-ui"; g.fillText(this.wells().find(w => w.id === this.id).cap, W / 2, BAR * H + HEAD / 2); }
    const spots = !this.owner ? pts : this.aiming() ? [this.owner.aim] : [];
    for (const c of cells) {
      const hot = spots.some(p => this.cell(p, cells) === c), rgb = rgbOf(hue(c.i)), x = c.x0 * W, y = c.y0 * H, w = (c.x1 - c.x0) * W, h = (c.y1 - c.y0) * H;
      g.beginPath(); g.roundRect(x, y, w, h, 12); g.fillStyle = `rgba(${rgb},${hot ? .85 : c.cur ? .34 : .13})`; g.fill(); if (c.cur) { g.strokeStyle = `rgb(${rgb})`; g.lineWidth = 2.5; g.stroke(); }
      g.fillStyle = hot ? "#14141a" : T.ink; g.font = `650 ${Math.round(phone.on ? 20 : clamp(Math.min(W * .0145, h * .42), 10, 24))}px system-ui`; g.fillText(c.label, x + w / 2, y + h / 2, w * .9);
    }
    g.restore(); g.textAlign = "left"; g.textBaseline = "alphabetic";
  }
}

// ---------- what your hands can do right now ----------
const KEY = "airTips"; let tips = true; try { tips = localStorage.getItem(KEY) !== "off"; } catch {}
export const tipsOn = () => tips, setTips = on => { tips = on; try { localStorage.setItem(KEY, on ? "on" : "off"); } catch {} };
/** Lays out a row of tips. list: [{ move, does, on?, level?, lesson? }]. level (0..1) fills the tip as you do it; lesson makes it open that lesson when pinched. */
export function layoutTips(list, { y = .918, h = .066 } = {}) {
  if (!tips || !list.length || phone.on || document.getElementById("stage").clientWidth < 620) return []; const g = .01, w = Math.min(.2, (.976 - g * (list.length - 1)) / list.length), x = .5 - (list.length * (w + g) - g) / 2;
  return list.map((t, i) => ({ ...t, x0: x + i * (w + g), x1: x + i * (w + g) + w, y0: y, y1: y + h }));
}
export const tipAt = (p, items) => p && items.find(t => t.lesson && p.x > t.x0 && p.x < t.x1 && p.y > t.y0 - .008 && p.y < t.y1 + .02) || null;
export function drawTips(g, items, pts, W, H) {
  g.textAlign = "center"; g.textBaseline = "middle"; const f = clamp(W * .0118, 10, 20);
  for (const t of items) {
    const x = t.x0 * W, y = t.y0 * H, w = (t.x1 - t.x0) * W, h = (t.y1 - t.y0) * H, hot = pts.some(p => tipAt(p, items) === t), on = t.on || t.level > .03;
    g.save(); g.beginPath(); g.roundRect(x, y, w, h, 12); g.fillStyle = "rgba(14,14,20,.8)"; g.fill(); g.clip(); if (on) { g.fillStyle = `rgba(${T.accentRGB},.3)`; g.fillRect(x, y, w * (t.level ?? 1), h); } g.restore();
    if (hot) { g.beginPath(); g.roundRect(x, y, w, h, 12); g.strokeStyle = T.accent; g.lineWidth = 2; g.stroke(); }
    g.fillStyle = on || hot ? T.accent : T.ink; g.font = `650 ${Math.round(f)}px system-ui`; g.fillText(t.move, x + w / 2, y + h * .33, w * .93); g.fillStyle = "#b3aebb"; g.font = `500 ${Math.round(f * .94)}px system-ui`; g.fillText(t.does, x + w / 2, y + h * .7, w * .93);
  }
  g.textAlign = "left"; g.textBaseline = "alphabetic";
}
