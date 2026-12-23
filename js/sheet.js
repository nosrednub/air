// Panels made of ordinary HTML that hands can work as well as a mouse or finger can: pinch a button to press it,
// pinch a slider and move to drag it, pinch empty space and move to scroll. Used by Settings and the tutorial list.
import { phone } from "./phone.js";
import { tipsOn, setTips } from "./palette.js";
const CONTROLS = "button, a[href], input[type=range], input[type=checkbox], summary";
const shown = e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !e.disabled; };

/** Lets hands work `panel`. aims() returns the hands. Call frame() every frame while the panel is open. */
export function makeReach({ stage, panel, aims }) {
  const dots = [0, 1].map(() => { const d = document.createElement("div"); d.className = "cursor"; d.hidden = true; stage.append(d); return d; }), holds = new Map(), free = new Set();      // free: on a phone, hands that have been away from the edges since the panel opened, so one just resting low doesn't scroll it
  const at = h => { const r = stage.getBoundingClientRect(); return { x: r.left + h.aim.x * r.width, y: r.top + h.aim.y * r.height }; };
  /** The control at a point, or the closest one within a fingertip of it. */
  function near(p) {
    const box = panel.getBoundingClientRect(); let best = null, d = 20;
    for (const e of panel.querySelectorAll(CONTROLS)) {
      if (!shown(e)) continue; const r = (e.type === "checkbox" ? e.closest("label") || e : e).getBoundingClientRect(); if (r.bottom < box.top || r.top > box.bottom) continue;
      const k = Math.hypot(Math.max(r.left - p.x, 0, p.x - r.right), Math.max(r.top - p.y, 0, p.y - r.bottom)); if (k < d) { d = k; best = e; }
    }
    return best;
  }
  const slide = (e, x) => { const r = e.getBoundingClientRect(), k = Math.max(0, Math.min(1, (x - r.left - 14) / (r.width - 28))), step = +e.step || 1, v = Math.round(k * (e.max - e.min) / step) * step + +e.min; if (Math.abs(v - e.value) > step / 2) { e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); } };
  return {
    /** A pinch at a point in the view (0..1). Sliders and scrolling are followed in frame(). */
    press(x, y) { const e = near(at({ aim: { x, y } })); if (e && e.type !== "range") e.click(); },
    frame(open) {
      const list = open ? aims().slice(0, 2) : [], hot = new Set(); let push = 0;
      dots.forEach((d, i) => { const h = list[i]; d.hidden = !h; if (!h) return; d.style.left = h.aim.x * 100 + "%"; d.style.top = h.aim.y * 100 + "%"; d.classList.toggle("down", h.pinched); });
      for (const id of holds.keys()) if (!list.some(h => h.id === id && h.pinched)) holds.delete(id);
      for (const h of list) {
        const p = at(h), e = near(p);
        if (!h.pinched) { if (e) hot.add(e); if (!phone.on || (h.aim.y < .85 && h.aim.y > .12)) free.add(h.id); if (free.has(h.id)) push = h.aim.y > .93 ? 1 : h.aim.y < .05 ? -1 : push; continue; }
        const hold = holds.get(h.id); if (!hold) { holds.set(h.id, { e: e?.type === "range" ? e : null, scroll: !e, y: p.y }); if (e?.type !== "range") continue; }
        const now = holds.get(h.id); if (now.e) { slide(now.e, p.x); hot.add(now.e); } else if (now.scroll) { panel.scrollTop += (now.y - p.y) * 1.4; now.y = p.y; }
      }
      if (!open) free.clear();
      if (open) { if (push) panel.scrollTop += push * 6; panel.querySelectorAll(CONTROLS).forEach(e => (e.type === "checkbox" ? e.closest("label") || e : e).classList.toggle("hot", hot.has(e))); }
    },
  };
}

/** Turns a drop-down, which hands can't open, into ◀ value ▶. The select stays as the thing that holds the value. */
export function stepper(select) {
  if (select.nextElementSibling?.classList.contains("stepper")) return; const box = document.createElement("div"), value = document.createElement("b"); box.className = "stepper"; select.hidden = true;
  const name = select.labels?.[0]?.textContent || "", go = d => { const n = select.options.length; if (!n) return; select.selectedIndex = (select.selectedIndex + d + n) % n; for (const t of ["input", "change"]) select.dispatchEvent(new Event(t, { bubbles: true })); show(); }, show = () => { const s = select.selectedOptions[0]?.text ?? ""; if (value.textContent !== s) value.textContent = s; };
  for (const [d, t] of [[-1, "◀"], [1, "▶"]]) { const b = document.createElement("button"); b.className = "btn"; b.textContent = t; b.setAttribute("aria-label", `${name} ${d < 0 ? "back" : "forward"}`); b.addEventListener("click", () => go(d)); box.append(b); if (d < 0) box.append(value); }
  select.after(box); show(); (stepper.all ||= []).push(show); return box;
}

const PAGES = [["index.html", "Melody"], ["strings.html", "Strings"], ["drums.html", "Drums"], ["conductor.html", "Conductor"], ["control.html", "Control"]];
/** The Settings panel: the page's `.dock` moved inside the view, under a heading with the other instruments and the tutorial. */
export function makeSettings({ stage, page, aims, live, tutorial }) {
  const dock = document.querySelector("main > .dock"), panel = document.createElement("div"); panel.className = "library sheet"; panel.hidden = true;
  panel.innerHTML = `<div class="library-in"><header><h2>Settings</h2><nav class="tabs" aria-label="Pages"></nav><button class="btn" data-do="tutorial">Tutorial</button><button class="btn" data-do="tips"></button><button class="btn primary" data-do="close">Done</button></header></div>`;
  const nav = panel.querySelector("nav"); for (const [href, name] of PAGES) { const a = document.createElement("a"); a.href = href; a.textContent = name; if (href === page) { a.className = "on"; a.setAttribute("aria-current", "page"); } nav.append(a); }
  // with the camera on, the next page starts it by itself, so you never have to go back to the mouse
  document.querySelectorAll("nav.tabs a").forEach(a => a.addEventListener("click", () => { if (live()) try { sessionStorage.setItem("airGo", "1"); } catch {} })); nav.querySelectorAll("a").forEach(a => a.addEventListener("click", () => { if (live()) try { sessionStorage.setItem("airGo", "1"); } catch {} }));
  if (dock) panel.firstChild.append(dock); stage.append(panel); const reach = makeReach({ stage, panel, aims });
  for (const t of ["pointerdown", "pointermove", "dblclick"]) panel.addEventListener(t, e => e.stopPropagation());
  const open = (on = panel.hidden) => { panel.hidden = !on; if (on) { panel.querySelectorAll("select").forEach(stepper); panel.scrollTop = 0; } };
  const tipBtn = panel.querySelector("[data-do=tips]"), tipLabel = () => { tipBtn.textContent = `Tips: ${tipsOn() ? "on" : "off"}`; tipBtn.setAttribute("aria-pressed", tipsOn()); }; tipLabel();
  panel.addEventListener("click", e => { const d = e.target.dataset?.do; if (d === "tips") { setTips(!tipsOn()); tipLabel(); } if (d === "close") open(false); if (d === "tutorial") { open(false); tutorial(); } });
  return { open, shown: () => !panel.hidden, press: reach.press, frame() { if (!panel.hidden) { panel.querySelectorAll("select").forEach(s => s.nextElementSibling?.classList.contains("stepper") || stepper(s)); stepper.all?.forEach(f => f()); } reach.frame(!panel.hidden); } };
}
