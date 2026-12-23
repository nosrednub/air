// Shared hand tracking for the "Play the …" pages: the camera, the tracker, and per-hand state
// (identity, speed, openness, pinch). Improve tracking here and every page gets it.
//
// Units: positions are fractions of the view (0..1, already mirrored). Distances and speeds are in
// view WIDTHS (heights, in a view taller than it's wide), with y corrected for the picture's shape, so 0.1 means the same length in any direction.

import { T } from "./theme.js";
import { phone, grab, seen as pictureEdges, WHY_PHONE } from "./phone.js";

const MP = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14";
const SOURCES = {
  bundle: `${MP}/vision_bundle.mjs`, wasm: `${MP}/wasm`,
  model: "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
};

export const TUNE = {
  // Thumb-to-index gap ÷ palm length (wrist → middle knuckle, about 9 cm). 0.34 ≈ 3 cm apart.
  PINCH_ON: 0.34, PINCH_OFF: 0.50,
  PINCH_FRAMES: 2,         // frames the fingers must be together (one blurry frame can fake a pinch)
  LOST_MS: 280,            // hand unseen this long → gone; shorter gaps are bridged
  SURE: .8, NEW_FRAMES: 3, // a new hand must look like one this strongly, this many frames running, before it counts
  MATCH_DIST: 0.32,        // a detection this close to where a hand should be is that hand
};
export const BONES = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const mix = (a, b, k) => a + (b - a) * k;

// ---------- camera ----------
const WHY = {
  NotAllowedError: "Camera permission was denied. Click the camera icon in the address bar and choose Allow. On a Mac, also check System Settings → Privacy & Security → Camera.",
  NotFoundError: "No camera was found.",
  NotReadableError: "The camera is busy. Close other apps that use it (Teams, Zoom, Photo Booth) and try again.",
  SecurityError: "The browser blocked the camera because this page isn't secure. Open it over https.",
};
export async function openCamera(video, wish) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error("This browser can't use a camera here. Try a current Chrome, Edge, Safari or Firefox, over https.");
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: wish || { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60 } } });
  } catch (e) { throw new Error((phone.on && WHY_PHONE[e?.name]) || WHY[e?.name] || `Camera error (${e?.name || "unknown"}): ${e?.message || ""}`); }
  video.srcObject = stream;
  await video.play().catch(() => {});
  if (video.readyState < 1) await new Promise(r => video.addEventListener("loadedmetadata", r, { once: true }));
  return stream;
}
export function closeCamera(stream, video) { stream?.getTracks().forEach(t => t.stop()); if (video) video.srcObject = null; }

// ---------- detector: a worker when possible, the main thread otherwise ----------
let detectorP = null;
/** Loads the model once. Resolves to { where, detect(video, ts, meta), onresult }. Safe to call early to preload. */
export function loadDetector() {
  return detectorP ||= inWorker().catch(e => { console.warn("Tracking worker unavailable, using the main thread:", e.message); return onMain(); })
    .catch(e => { detectorP = null; throw new Error(`The hand-tracking model didn't load (${e?.message || e}). Check your connection, or whether a VPN or ad blocker is stopping cdn.jsdelivr.net or storage.googleapis.com.`); });
}
function inWorker() {
  return new Promise((ok, no) => {
    if (typeof createImageBitmap !== "function" || typeof OffscreenCanvas === "undefined") return no(new Error("not supported"));
    const w = new Worker(new URL("./tracker-worker.js", import.meta.url));
    // One frame in flight at a time. If the camera outruns the tracker, frames in between are skipped and the
    // newest goes next; queueing them instead would make a slow computer fall further and further behind.
    let flying = false, latest = null;
    const send = f => { flying = true; grab(f.video).then(bitmap => w.postMessage({ type: "frame", bitmap, ts: f.ts, meta: f.meta }, [bitmap])).catch(landed); };
    const landed = () => { flying = false; if (latest) { const f = latest; latest = null; send(f); } };
    const d = { where: "worker", onresult: null, detect(video, ts, meta) { flying ? latest = { video, ts, meta } : send({ video, ts, meta }); } };
    const timer = setTimeout(() => { w.terminate(); no(new Error("timed out")); }, phone.on ? 90000 : 25000);      // a phone's first download can be slow, and the main thread is a poor second best
    w.onerror = e => { clearTimeout(timer); w.terminate(); no(new Error(e.message || "worker error")); };
    w.onmessage = ({ data }) => {
      if (data.type === "ready") { clearTimeout(timer); d.delegate = data.delegate; ok(d); }
      else if (data.type === "failed") { clearTimeout(timer); w.terminate(); no(new Error(data.message)); }
      else if (data.type === "result") { landed(); d.onresult?.(data, data.meta, data.ms); }
      else if (data.type === "error") { landed(); console.warn("tracker:", data.message); }
    };
    w.postMessage({ type: "init", ...SOURCES });
  });
}
async function onMain() {
  const { HandLandmarker, FilesetResolver } = await import(SOURCES.bundle);
  const files = await FilesetResolver.forVisionTasks(SOURCES.wasm);
  const make = delegate => HandLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: SOURCES.model, delegate }, runningMode: "VIDEO", numHands: 2,
    minHandDetectionConfidence: .6, minHandPresenceConfidence: .6, minTrackingConfidence: .5,      // any looser and a face with glasses can pass for a hand
  });
  const lm = await make("GPU").catch(() => make("CPU"));
  return { where: "main", onresult: null, detect(video, ts, meta) { const t0 = performance.now(), r = lm.detectForVideo(video, ts); this.onresult?.(r, meta, performance.now() - t0); } };
}

/**
 * Feeds every new camera frame to the detector, once. Calls onResult(result, t) where t is when the camera
 * captured the frame (ms, performance.now clock): speeds computed from it are immune to processing hiccups.
 * stats: fps, detect (ms per detection), age (ms from capture to result).
 */
export function runTracker(video, detector, onResult) {
  let on = true, lastKey = null, lastTs = 0, lastT = 0, lastVFC = -1e9, n = 0, t0 = performance.now();
  const stats = { fps: 0, detect: 0, age: 60 };
  const feed = (key, captured) => {
    if (!on || video.readyState < 2 || key === lastKey) return;
    lastKey = key;
    const now = performance.now(), ts = Math.max(now, lastTs + 1); lastTs = ts;
    const real = captured && now - captured >= 0 && now - captured < 250;
    detector.detect(video, ts, { t: real ? captured : now, real });
  };
  detector.onresult = (res, meta, ms) => {
    if (!on) return;
    const now = performance.now(), t = Math.max(meta.t, lastT + 1); lastT = t;
    stats.detect = mix(stats.detect || ms, ms, .1);
    stats.age = mix(stats.age, now - meta.t + (meta.real ? 0 : 25), .1);
    n++; if (now - t0 >= 1000) { stats.fps = Math.round(n * 1000 / (now - t0)); n = 0; t0 = now; }
    try { onResult(res, t); } catch (e) { console.error(e); }
  };
  const vfc = typeof video.requestVideoFrameCallback === "function";
  const onFrame = (_, m) => { if (!on) return; lastVFC = performance.now(); feed("f" + (m.presentedFrames ?? m.mediaTime), m.captureTime); video.requestVideoFrameCallback(onFrame); };
  const backup = () => {                 // only if frame callbacks are missing or stall
    if (!on) return;
    if (performance.now() - lastVFC > 200) { const c = video.getVideoPlaybackQuality?.().totalVideoFrames; feed(c ? "d" + c : "t" + video.currentTime); }
    requestAnimationFrame(backup);
  };
  if (vfc) video.requestVideoFrameCallback(onFrame);
  requestAnimationFrame(backup);
  return { stats, stop() { on = false; detector.onresult = null; } };
}

// ---------- smoothing ----------
/** One Euro filter for a point: steady when the hand is still, almost no lag when it moves fast. */
export class PointFilter {
  constructor(minCutoff = 1.8, beta = 22) { this.min = minCutoff; this.beta = beta; this.p = null; }
  reset() { this.p = null; }
  next(x, y, t) {
    if (!this.p || t - this.t > 250) { this.p = { x, y }; this.v = 0; this.t = t; return { ...this.p }; }
    const dt = Math.max(1, t - this.t) / 1000; this.t = t;
    const k = fc => 1 / (1 + 1 / (2 * Math.PI * fc * dt));
    this.v = mix(this.v, Math.hypot(x - this.p.x, y - this.p.y) / dt, k(2.5));
    const a = k(this.min + this.beta * this.v);
    this.p = { x: mix(this.p.x, x, a), y: mix(this.p.y, y, a) };
    return { ...this.p };
  }
}

// ---------- hands ----------
/**
 * Keeps up to two hands. Each hand h has:
 *   pts      21 mirrored landmarks          palm      palm centre          size   palm length
 *   tip      index fingertip, raw           stick     end of the index + middle fingers, raw
 *   touch    midway between thumb and index tips, raw
 *   aim      the same, smoothed: the pinch point           open      0 fist … 1 spread open
 *   vel      { x, y } of the tip (widths/s) stickVel  same for the stick   t, dt  capture time, seconds since last frame
 *   gap      thumb–index gap ÷ palm         pinched   true while pinching    twist  0 flat … 1 edge-on
 * Callbacks: onMove(h) every tracked frame; onPinch(h), onDrag(h), onDrop(h); onLost(h).
 */
export class Hands {
  constructor(stage, cb = {}) {
    this.stage = stage; this.all = {}; this.next = 1; this.maybe = []; this.gone = [];
    this.cb = { onMove() {}, onPinch() {}, onDrag() {}, onDrop() {}, onLost() {}, ...cb };
  }
  ar() { return this.stage.clientHeight / this.stage.clientWidth || .5625; }
  /** View widths in one unit of distance: 1, or more in a view taller than it's wide, where the unit is the height. Either way round, a unit is the camera's long side, so a hand is the same size. */
  unit() { return Math.max(1, this.ar()); }
  dist(p, q) { return Math.hypot(p.x - q.x, (p.y - q.y) * this.ar()) / this.unit(); }
  /** How far something at velocity v (h.vel and the like) goes in sec seconds, in view fractions. */
  step(v, sec) { const u = this.unit() * sec; return { x: v.x * u, y: v.y * u / this.ar() }; }
  list() { return Object.values(this.all); }

  /** One detector result. Hands are followed by position, not by the model's Left/Right label, which flips when hands cross or blur. */
  onResult(res, t) {
    const found = [];
    (res.landmarks || []).forEach((lm, i) => {
      const pts = lm.map(p => ({ x: 1 - p.x, y: p.y, z: p.z }));
      const palm = { x: (pts[0].x + pts[5].x + pts[9].x + pts[17].x) / 4, y: (pts[0].y + pts[5].y + pts[9].y + pts[17].y) / 4 };
      const size = Math.max(.02, this.dist(pts[0], pts[9]), this.dist(pts[5], pts[17]) * 1.15);   // second term: palm seen edge-on lengthwise
      if (found.some(f => this.dist(f.palm, palm) < Math.max(f.size, size) * .5)) return;            // same hand reported twice
      found.push({ pts, palm, size, world: res.worldLandmarks?.[i], score: (res.handedness || res.handednesses)?.[i]?.[0]?.score ?? null });
    });
    // pair each detection with the nearest hand, looking where that hand was heading
    const pairs = [];
    for (const h of this.list()) {
      const dt = Math.min(.12, (t - h.t) / 1000), go = this.step(h.palmVel, dt), at = { x: h.palm.x + go.x, y: h.palm.y + go.y };
      found.forEach((f, i) => pairs.push({ h, i, d: this.dist(at, f.palm) }));
    }
    pairs.sort((a, b) => a.d - b.d);
    const usedH = new Set(), usedF = new Set();
    for (const { h, i, d } of pairs) {
      if (d > TUNE.MATCH_DIST || usedH.has(h) || usedF.has(i) || (d > .12 && found[i].score != null && found[i].score < .7)) continue;      // a shaky sighting some way off is more likely a face than this hand
      usedH.add(h); usedF.add(i); this.follow(h, found[i], t);
    }
    this.meet(found.filter((f, i) => !usedF.has(i)), t);
    this.prune(t);
  }
  /** Faces, especially with glasses, are sometimes taken for hands, but only briefly and doubtfully. So a newcomer has to look like a hand
   *  for a few frames first. One turning up where a hand has just been lost is let straight back in. */
  meet(list, t) {
    this.gone = this.gone.filter(g => t - g.t < 700); const next = [];
    for (const f of list) {
      if (f.score == null || this.gone.some(g => this.dist(g.palm, f.palm) < .2 && f.score > .7)) { this.add(f, t); continue; }
      if (f.score < TUNE.SURE || f.size < .03) continue;
      const seen = this.maybe.find(m => t - m.t < 200 && this.dist(m.palm, f.palm) < .15), n = (seen?.n || 0) + 1;
      n >= TUNE.NEW_FRAMES ? this.add(f, t) : next.push({ palm: f.palm, t, n });
    }
    this.maybe = next;
  }
  add(f, t) {
    const h = { id: "h" + this.next++, t, dt: 0, palmVel: { x: 0, y: 0 }, vel: { x: 0, y: 0 }, stickVel: { x: 0, y: 0 }, speed: 0, closed: 0, pinched: false, filter: new PointFilter(), fresh: true };
    this.all[h.id] = h; this.measure(h, f, t);
    this.cb.onMove(h); h.fresh = false;
  }
  follow(h, f, t) {
    const prev = { tip: h.tip, stick: h.stick, palm: h.palm }, r = this.ar(), u = this.unit();
    h.dt = Math.max(.004, (t - h.t) / 1000); h.prev = prev;
    this.measure(h, f, t);
    const v = (a, b) => ({ x: (b.x - a.x) / h.dt / u, y: (b.y - a.y) * r / h.dt / u });
    h.lastVel = h.vel; h.lastStickVel = h.stickVel;
    h.vel = v(prev.tip, h.tip); h.stickVel = v(prev.stick, h.stick); h.palmVel = v(prev.palm, h.palm);
    h.speed = Math.hypot(h.vel.x, h.vel.y);
    if (f.score != null) { h.sure = mix(h.sure ?? 1, f.score, .12); if (h.sure < .6) { this.cb.onLost(h); delete this.all[h.id]; return; } }      // doubtful for a while: it wasn't a hand
    this.pinchState(h);
    this.cb.onMove(h);
  }
  measure(h, { pts, palm, size, world }, t) {
    h.pts = pts; h.palm = palm; h.t = t;
    h.size = h.size ? mix(h.size, size, .25) : size;
    h.tip = { x: pts[8].x, y: pts[8].y };
    const st = [7, 8, 11, 12];             // four neighbouring points average out most of the tracker's jitter
    h.stick = { x: st.reduce((s, i) => s + pts[i].x, 0) / 4, y: st.reduce((s, i) => s + pts[i].y, 0) / 4 };
    // Gap between thumb and index. The flat image makes them look together whenever they line up with the
    // camera, so also ask the 3-D estimate, and believe whichever says they're further apart.
    const flat = this.dist(pts[4], pts[8]) / size;
    const w = world && Math.hypot(world[4].x - world[8].x, world[4].y - world[8].y, world[4].z - world[8].z) / (Math.hypot(world[0].x - world[9].x, world[0].y - world[9].y, world[0].z - world[9].z) || 1);
    h.gap = w ? Math.max(flat, w * .9) : flat;
    // openness: how far the last three fingertips reach from the wrist, in palm lengths (fist ≈ 0.9, open ≈ 1.7).
    // The index is left out so that pinching it to the thumb doesn't read as closing the hand.
    const reach = [12, 16, 20].reduce((s, i) => s + this.dist(pts[i], pts[0]), 0) / 3 / size;
    h.open = clamp((reach - 1.05) / .5, 0, 1);
    // twist: 0 with the palm (or back) flat to the camera, 1 turned edge-on, from how far the knuckle line points into the picture
    const k = world || pts.map(p => ({ x: p.x, y: p.y * this.ar(), z: p.z })), across = Math.hypot(k[17].x - k[5].x, k[17].y - k[5].y);
    const turn = clamp((Math.atan2(Math.abs(k[17].z - k[5].z), across) * 57.3 - 34) / 34, 0, 1); h.twist = h.twist == null ? turn : mix(h.twist, turn, .3);
    h.touch = { x: (pts[4].x + pts[8].x) / 2, y: (pts[4].y + pts[8].y) / 2 };          // where thumb and index meet, raw
    h.aim = h.filter.next(h.touch.x, h.touch.y, t);
  }
  pinchState(h) {
    if (!h.pinched) {
      // Part of the hand outside the picture is a guess, and guesses can look like a pinch. Thumb and index must be in view, and the
      // knuckles must not be above it. Past the sides or bottom they're fine: that's how a hand reaches a button in the corner.
      const P = h.pts, E = pictureEdges(), seen = [4, 8].every(i => P[i].x > E.x0 && P[i].x < E.x1 && P[i].y > E.y0 && P[i].y < E.y1) && [5, 9, 13, 17].every(i => P[i].y > E.y0);
      h.closed = seen && h.gap < TUNE.PINCH_ON ? h.closed + 1 : 0;
      if (h.closed >= TUNE.PINCH_FRAMES) { h.pinched = true; h.grabAt = { ...h.aim }; this.cb.onPinch(h); }
    } else if (h.gap > TUNE.PINCH_OFF) {
      h.pinched = false; h.closed = 0; h.aim = h.held || h.aim;    // drop where it was held: opening the fingers shifts the midpoint
      this.cb.onDrop(h); h.held = null;
    } else { h.held = { ...h.aim }; this.cb.onDrag(h); }
  }
  prune(t) { for (const h of this.list()) if (t - h.t > TUNE.LOST_MS) { (this.lost ||= []).push({ aim: h.aim, t: performance.now() }); this.gone.push({ palm: h.palm, t }); this.cb.onLost(h); delete this.all[h.id]; } }
  clear() { for (const h of this.list()) { this.cb.onLost(h); delete this.all[h.id]; } }
}

// ---------- drawing ----------
/** The hand as a soft ribbon skeleton (its pointer is drawn separately, on top of everything: see drawPointers in ui.js). style: { color: "r,g,b", dot: landmark index or point to highlight } */
export function drawHand(g, h, W, H, { color = T.inkRGB, dots = [8] } = {}) {
  const P = h.pts, k = clamp(h.size * Math.max(W, H) / 90, .6, 2);
  g.lineCap = g.lineJoin = "round";
  for (const [w, a] of [[7 * k, .07], [2 * k, .38]]) {
    g.strokeStyle = `rgba(${color},${a})`; g.lineWidth = w; g.beginPath();
    for (const [a1, b1] of BONES) { g.moveTo(P[a1].x * W, P[a1].y * H); g.lineTo(P[b1].x * W, P[b1].y * H); }
    g.stroke();
  }
  for (const i of dots) {
    const p = typeof i === "number" ? P[i] : i, x = p.x * W, y = p.y * H;
    glow(g, x, y, 20 * k, color, .5); g.beginPath(); g.arc(x, y, 4.2 * k, 0, 7); g.fillStyle = `rgba(${color},1)`; g.fill();
  }
}
/** A cheap soft light (canvas shadowBlur is far slower). */
export function glow(g, x, y, r, rgb, a) {
  const s = g.createRadialGradient(x, y, 0, x, y, r);
  s.addColorStop(0, `rgba(${rgb},${a})`); s.addColorStop(.4, `rgba(${rgb},${a * .35})`); s.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = s; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
}
