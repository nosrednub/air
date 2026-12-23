// Everything a phone needs that a computer doesn't: the picture fills the screen, settings live in a sheet, the screen stays
// awake, and the sound and camera come back after a call or a trip to another app. Nothing here acts on a computer.

const small = matchMedia("(pointer: coarse) and (max-width: 599px), (pointer: coarse) and (max-height: 500px)");      // the same test loads css/phone.css
const touch = matchMedia("(pointer: coarse)").matches;                                                                  // phones and tablets
const $ = id => document.getElementById(id), stage = $("stage"), video = $("video");

export const phone = {
  get on() { return small.matches; },
  /** Size of the view, in CSS pixels, and whether it is taller than wide. */
  W: 1, H: 1, get tall() { return this.on && this.H > this.W; },
  more: false,                                          // the Menu's big tiles are showing (laid out in ui.js)
  sheet: false,                                         // Settings are showing
  finger: false,                                        // a finger is on the glass right now, as opposed to a pinch in the air
  shown: new Set(),                                     // buttons that fit in the bar, so lessons can say where to look
  lesson: () => null,
  busy() { return this.on && (this.more || this.sheet); },
};

// ---------- the shape of the view ----------
const watchers = [];
/** Calls f now and whenever the view changes size. turned: the phone was rotated. */
export function onShape(f) { watchers.push(f); f(false); }
function measure() {
  const W = stage.clientWidth, H = stage.clientHeight; if (!W || !H || (W === phone.W && H === phone.H)) return;
  const was = phone.H > phone.W; Object.assign(phone, { W, H }); map = null; watchers.forEach(f => f((H > W) !== was));
}
let map = null;
if (stage) { phone.W = stage.clientWidth || 1; phone.H = stage.clientHeight || 1; new ResizeObserver(measure).observe(stage); }
for (const t of ["resize", "orientationchange"]) addEventListener(t, () => { map = null; });
video?.addEventListener("resize", () => { map = null; });                    // turning the phone turns the camera's picture too

/**
 * On a phone the picture is cropped to fill the screen, and runs on behind the notch, so where a hand is in the camera's
 * picture isn't where it is in the view. This converts one to the other, and leaves out hands that are out of view, such as one
 * resting on the table: it would be odd to hear a hand you can't see.
 */
export function toView(res) {
  if (!phone.on || !video.videoWidth) return res;
  if (!map) {
    const V = video.getBoundingClientRect(), S = stage.getBoundingClientRect(), vw = video.videoWidth, vh = video.videoHeight, k = Math.max(V.width / vw, V.height / vh);
    map = { sx: vw * k / S.width, sy: vh * k / S.height, x: 1 - (V.left + V.width / 2 - S.left) / S.width, y: (V.top + V.height / 2 - S.top) / S.height };
  }
  const { sx, sy, x, y } = map;
  const all = (res.landmarks || []).map(l => l.map(p => ({ x: x + (p.x - .5) * sx, y: y + (p.y - .5) * sy, z: p.z * sx }))), inside = (a, b) => a > -.03 && a < 1.03 && b > -.03 && b < 1.03;
  const keep = all.map(l => inside((l[4].x + l[8].x) / 2, (l[4].y + l[8].y) / 2) || inside(l[9].x, l[9].y)), only = list => list?.filter((_, i) => keep[i]);
  return { ...res, landmarks: only(all), worldLandmarks: only(res.worldLandmarks), handedness: only(res.handedness), handednesses: only(res.handednesses) };
}
/** How far the camera sees past each edge of the view, in view fractions: { x0, x1, y0, y1 } of the whole picture. */
export function seen() { if (!phone.on || !map) return { x0: 0, x1: 1, y0: 0, y1: 1 }; const { sx, sy, x, y } = map; return { x0: 1 - x - sx / 2, x1: 1 - x + sx / 2, y0: y - sy / 2, y1: y + sy / 2 }; }

// ---------- camera ----------
/** A 4:3 picture sees more above, below and beside the view than 16:9, and this size is plenty for the tracker. */
export const cameraWish = () => phone.on ? { facingMode: "user", width: { ideal: 960 }, height: { ideal: 720 }, resizeMode: { ideal: "none" }, frameRate: { ideal: 60 } } : null;
export const WHY_PHONE = {
  NotAllowedError: /Android/.test(navigator.userAgent) ? "The camera isn't allowed. Tap the icon beside the address, choose Permissions, and allow the camera." : "The camera isn't allowed. Tap the page menu beside the address, choose Website Settings, and set Camera to Allow. Then try again.",
  NotReadableError: "Another app is using the camera. Close it and try again.",
};
const LONG = 640;                                       // the tracker shrinks each frame to about 200 pixels anyway
let canvas = null, trust = true;
/** A frame for the tracker: small, so it's quick to copy, and the right way up. */
export async function grab(v) {
  const w = v.videoWidth, h = v.videoHeight, k = Math.min(1, LONG / Math.max(w, h));
  if (!phone.on || !w) return createImageBitmap(v);
  if (trust) try {
    const b = await createImageBitmap(v, { resizeWidth: Math.round(w * k), resizeHeight: Math.round(h * k), resizeQuality: "low" });
    if (Math.abs(b.width / b.height - w / h) < .02) return b; b.close(); trust = false;               // some phones hand over the sensor's own sideways picture
  } catch { trust = false; }
  canvas ||= document.createElement("canvas"); if (canvas.width !== Math.round(w * k) || canvas.height !== Math.round(h * k)) { canvas.width = Math.round(w * k); canvas.height = Math.round(h * k); }
  canvas.getContext("2d").drawImage(v, 0, 0, canvas.width, canvas.height); return createImageBitmap(canvas);
}

// ---------- drawing resolution ----------
let ratio = 2, late = 0, frames = 0, lastFrame = 0;
/** Canvas pixels per CSS pixel. Drops when the phone can't keep up, which also keeps it cooler. */
export function dpr() {
  const r = Math.min(2, devicePixelRatio || 1); if (!phone.on) return r;
  const t = performance.now(), gap = t - lastFrame; lastFrame = t;
  if (gap > 1 && gap < 200) { frames++; if (gap > 24) late++; if (frames >= 180) { if (late > 60 && ratio > 1.25) ratio -= .375; frames = late = 0; } }
  return Math.min(r, ratio);
}

// ---------- sound ----------
let sounds = null, unlock = null, prompt = null;
/** Called with each new AudioContext. */
export function minder(ctx) {
  if (!touch) return; sounds = ctx;
  try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch {}            // or the iPhone's silent switch mutes the instrument
  ctx.addEventListener("statechange", () => { if (ctx.state === "running") ask(false); else if (!document.hidden) setTimeout(wake, 300); });
}
const ask = on => { if (!prompt) { if (!on) return; prompt = document.createElement("button"); prompt.className = "tapsound"; prompt.textContent = "Tap to turn the sound back on"; document.body.append(prompt); } prompt.hidden = !on; };
/** Tries to get the sound going again, and asks for a tap if the browser insists on one. */
async function wake() {
  const c = sounds; if (!c || c.state === "closed" || document.hidden) return;
  const go = () => Promise.race([c.resume().catch(() => {}), new Promise(r => setTimeout(r, 700))]);
  if (c.state !== "running") await go();
  else { const t = c.currentTime; await new Promise(r => setTimeout(r, 350)); if (c.currentTime === t && c.state === "running") { await c.suspend().catch(() => {}); await go(); } }      // after a call, "running" isn't always true
  if (c.state !== "running" && !document.hidden && document.body.classList.contains("live")) ask(true);
}
if (touch) {
  // Safari only lets a finished tap start sound, not the touch that begins it.
  for (const t of ["touchend", "click"]) addEventListener(t, () => { if (sounds && sounds.state !== "running") sounds.resume().catch(() => {}); if (unlock) { const f = unlock; unlock = null; f(); } }, true);
  addEventListener("pointerdown", () => { phone.finger = true; }, true);
  for (const t of ["pointerup", "pointercancel"]) addEventListener(t, () => { setTimeout(() => { phone.finger = false; }); }, true);
}

// ---------- keeping the camera and the screen going ----------
let lock = null;
async function stayAwake(on) {
  try { if (!on) { await lock?.release(); lock = null; } else if (!lock && !document.hidden && navigator.wakeLock) { lock = await navigator.wakeLock.request("screen"); lock.addEventListener("release", () => { lock = null; }); } } catch {}
}
/**
 * session: from makeSession. o: { stream(): the camera's stream or null, reopen(): get it again, sound(): start the audio, clear(): forget the hands }
 */
export function setupPhone(session, { stream, reopen, sound, clear }) {
  if (!touch) return; unlock = () => sound().catch(() => {}); phone.lesson = () => session.guide?.lesson?.();
  let at = 0, still = 0, tried = 0, eased = false;
  const track = () => stream()?.getVideoTracks()[0], again = () => { const t = performance.now(); if (t - tried < 6000) return; tried = t; still = 0; reopen(); };
  const back = () => { if (document.hidden) { stayAwake(false); return; } wake(); if (!stream()) return; stayAwake(true); if (track()?.readyState === "ended") again(); else video.play().catch(() => {}); };
  document.addEventListener("visibilitychange", back); addEventListener("pageshow", e => { if (e.persisted) back(); });
  setInterval(() => {
    stayAwake(!!stream() && !document.hidden); if (!stream() || document.hidden || !session.live()) { still = 0; return; }
    still = video.currentTime === at ? still + 1 : 0; at = video.currentTime;
    if (sounds && sounds.state !== "running" && prompt?.hidden !== false) wake();
    if (track()?.readyState === "ended" || still >= 5) again(); else if (still >= 2) video.play().catch(() => {});
    // too slow to use 60 pictures a second: ask for 30, which are brighter and make less heat
    if (!eased && phone.on && session.stats()?.detect > 24 && session.stats().fps) { eased = true; const { width, height } = track()?.getSettings?.() || {}; if (width) track().applyConstraints({ width: { ideal: width }, height: { ideal: height }, resizeMode: { ideal: "none" }, frameRate: { ideal: 30 } }).catch(() => {}); }      // the size it already is, or some browsers crop to the one first asked for
  }, 1000);
  onShape(turned => { if (turned) clear(); });
  if (!navigator.requestMIDIAccess) document.documentElement.classList.add("no-midi");
  addEventListener("gesturestart", e => { if (phone.on) e.preventDefault(); }, { passive: false });                    // no pinch-zoom by two fingers on the glass
  makeSheet(session);
}

// ---------- the settings sheet ----------
const canFill = () => !!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen), home = () => navigator.standalone || matchMedia("(display-mode: standalone), (display-mode: fullscreen)").matches;
let sheet = null;
function makeSheet(session) {
  sheet = document.createElement("section"); sheet.className = "sheet"; sheet.hidden = true; sheet.setAttribute("aria-label", "Settings");
  sheet.innerHTML = `<header><h2>Settings</h2><button class="btn primary" data-do="done">Done</button></header><div class="sheet-body"><div class="sheet-row"><button class="btn" data-do="camera"></button><button class="btn" data-do="fill"></button></div><p class="help home"></p></div>`;
  const q = s => sheet.querySelector(s), body = q(".sheet-body"), dock = document.querySelector(".dock"), moved = [];
  const tabs = document.querySelector(".top .tabs").cloneNode(true); body.prepend(tabs); document.body.append(sheet);
  q(".home").textContent = /iPhone|iPod/.test(navigator.userAgent) ? "To use the whole screen, tap Share in Safari, then Add to Home Screen, and open it from there." : "";
  // the page's own controls, moved here on a phone and put back if the window grows
  const place = () => {
    if (phone.on && !moved.length) for (const n of [dock, ...dock.querySelectorAll(".pop:not(.midi) > .pop-in")]) { const mark = document.createComment("on a phone, this is in Settings"); n.before(mark); moved.push([n, mark]); body.insertBefore(n, q(".home")); }
    else if (!phone.on && moved.length) { while (moved.length) { const [n, mark] = moved.pop(); mark.replaceWith(n); } phone.settings(false); phone.more = false; }
  };
  phone.settings = on => {
    phone.sheet = on; sheet.hidden = !on; if (!on) return; phone.more = false; q("[data-do=camera]").textContent = session.streaming() ? "Stop camera" : "Start camera";
    const f = q("[data-do=fill]"); f.hidden = !canFill() || home(); f.textContent = document.fullscreenElement ? "Exit full screen" : "Full screen"; q(".home").hidden = home() || canFill();
  };
  sheet.addEventListener("click", e => { const d = e.target.dataset?.do; if (!d) return; phone.settings(false); if (d === "camera") $(session.streaming() ? "stopBtn" : "startBtn").click(); if (d === "fill") session.fullscreen(); });
  place(); small.addEventListener("change", place);
}
