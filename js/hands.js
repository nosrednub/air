// Shared hand tracking for the "Play the …" pages.
// One place for: loading MediaPipe, opening the camera, running the tracker on every camera frame,
// per-hand state (mirrored landmarks, strum/hit paths that survive tracking dropouts, the
// open → pinch → hold-still grab gesture), and drawing the hands. Improve tracking here and every page gets it.

import { T } from "./theme.js";
export const MP_VERSION = "0.10.14";
const MP_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}`;
const MODEL_URL = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

export const TUNE = {
  PINCH_ON: 0.30, PINCH_OFF: 0.45,   // thumb–index gap ÷ hand size: closed below / open above
  DWELL_MS: 220,                     // a grab is: open hand → pinch → hold still this long…
  DWELL_MOVE: 0.02,                  // …within this distance (view widths)
  CLOSE_FROM_OPEN_MS: 1000,          // the pinch must close from an open hand this recently
  CLOSE_WINDOW_MS: 900,              // and the hold must finish this soon after closing
  NO_GRAB_AFTER_ACTION_MS: 600,      // a hand that just played something (pluck, hit) can't grab
  QUICK_STILL: 0.01,                 // …and the pinch must stay within this (view widths)…
  QUICK_STILL_MS: 90,                //    …for this long: aiming is still, even a slow strum drifts out
  QUICK_FROM_OPEN_MS: 700,           // a quick (no-hold) pinch must come from an open hand this recently —
                                     // fingers held in a pick grip while strumming never qualify
  GRIP_SPEED: 0.5,                   // a closed hand moving faster than this (widths/s) is still playing
  CLOSING_MS: 300,                   // playing pauses only this long while fingers close (a grab may be starting)
  LOST_MS: 300,                      // hand unseen this long → released
  BRIDGE_MS: 500,                    // a motion path survives a tracking dropout this long
  PINCH_SMOOTH: 0.35, TIP_SMOOTH: 0.15,
};
export const BONES = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (p, q, k) => p ? { x: p.x * k + q.x * (1 - k), y: p.y * k + q.y * (1 - k) } : { x: q.x, y: q.y };
const d3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, (a.z - b.z) * .5);

// ---------- model ----------
let landmarkerP = null;
export function loadLandmarker() {
  landmarkerP ||= (async () => {
    const { HandLandmarker, FilesetResolver } = await import(`${MP_URL}/vision_bundle.mjs`);
    const fileset = await FilesetResolver.forVisionTasks(`${MP_URL}/wasm`);
    const opts = delegate => ({
      baseOptions: { modelAssetPath: MODEL_URL, delegate }, runningMode: "VIDEO", numHands: 2,
      minHandDetectionConfidence: .5, minHandPresenceConfidence: .4, minTrackingConfidence: .4,
    });
    try { return await HandLandmarker.createFromOptions(fileset, opts("GPU")); }
    catch (e) { console.warn("GPU delegate failed, using CPU", e); return await HandLandmarker.createFromOptions(fileset, opts("CPU")); }
  })().catch(e => { landmarkerP = null; throw new Error(`The hand-tracking model failed to load (${e?.message || e}). Check that cdn.jsdelivr.net and storage.googleapis.com are reachable.`); });
  return landmarkerP;
}

// ---------- camera ----------
const WHY = {
  NotAllowedError: "Camera permission was denied — by the site setting or by macOS. Click the camera icon in the address bar → Allow, and check System Settings → Privacy & Security → Camera.",
  NotFoundError: "No camera was found.",
  NotReadableError: "The camera is busy — close other apps that use it (Teams, Zoom, Photo Booth) and try again.",
  SecurityError: "The browser blocked the camera because this page isn't a secure context. Open it from http://localhost.",
  OverconstrainedError: "The camera doesn't support the requested settings.",
};
/** Opens the front camera into `video`. Resolves to the stream; rejects with a readable message. */
export async function openCamera(video) {
  if (!navigator.mediaDevices?.getUserMedia)
    throw new Error("This browser/context has no camera API. Open the page from http://localhost in Chrome, Edge or Safari.");
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60 } }, audio: false });
  } catch (e) {
    const name = e?.name || "Error";
    throw new Error(`Camera error (${name}): ${WHY[name] || e?.message || "Unknown error."}`);
  }
  video.srcObject = stream;
  await video.play().catch(() => {});
  await new Promise(r => video.readyState >= 1 ? r() : video.addEventListener("loadedmetadata", r, { once: true }));
  return stream;
}
export function closeCamera(stream, video) { stream?.getTracks().forEach(t => t.stop()); if (video) video.srcObject = null; }
export const cameraFps = stream => Math.round(stream?.getVideoTracks()[0]?.getSettings().frameRate || 0);

/**
 * Runs the tracker exactly once per new camera frame.
 * A live camera's video.currentTime keeps ticking between frames, so it can't tell frames apart — using it
 * made the same frame get processed 2–3 times, and those repeats look like the hand briefly standing still
 * (which wrecks speed-based gestures like drum strokes). Instead:
 *  - requestVideoFrameCallback (Chrome, Edge, Safari) fires once per new frame, with a frame counter;
 *  - an animation-frame backup takes over only if that stalls, keyed on the decoded-frame count.
 * Returns { stop(), stats: { fps } }.
 */
export function runTracker(video, landmarker, onResult) {
  let running = true, lastKey = null, lastTs = 0, count = 0, t0 = performance.now(), lastVFC = -1e9;
  const stats = { fps: 0 };
  const process = key => {
    if (video.readyState < 2 || key === lastKey) return;
    lastKey = key;
    const now = performance.now(), ts = Math.max(now, lastTs + 1);     // timestamps must strictly increase
    lastTs = ts;
    try { onResult(landmarker.detectForVideo(video, ts), now); } catch (e) { console.error(e); }
    count++;
    if (now - t0 >= 1000) { stats.fps = Math.round(count * 1000 / (now - t0)); count = 0; t0 = now; }
  };
  const hasVFC = typeof video.requestVideoFrameCallback === "function";
  const onVideoFrame = (_, meta) => {
    if (!running) return;
    lastVFC = performance.now();
    process("f" + (meta?.presentedFrames ?? meta?.mediaTime ?? lastVFC));
    video.requestVideoFrameCallback(onVideoFrame);
  };
  const decoded = () => video.getVideoPlaybackQuality?.().totalVideoFrames || video.webkitDecodedFrameCount || 0;
  const onAnimFrame = () => {
    if (!running) return;
    if (performance.now() - lastVFC > 150) {             // video-frame callbacks stalled (or unsupported)
      const n = decoded();
      process(n ? "d" + n : "t" + video.currentTime);
    }
    requestAnimationFrame(onAnimFrame);
  };
  if (hasVFC) video.requestVideoFrameCallback(onVideoFrame);
  requestAnimationFrame(onAnimFrame);
  return { stop() { running = false; }, stats };
}

// ---------- hands ----------
/**
 * Per-hand state shared by the instrument pages. Each hand `h` has:
 *  pts (21 mirrored landmarks), pr (pinch ratio), size (smoothed hand size in view widths), pinch (smoothed pinch point), tip (smoothed index tip),
 *  cur / prev (raw positions of the playing fingertips this frame and the frame before, bridged across
 *  short tracking dropouts), curT / prevT, speed, pinched, grab (owned by the page), dwell (hold progress),
 *  lastActionT (set by the page when the hand plays something; blocks grabs briefly).
 * The page supplies callbacks: onPinchStart / onPinchMove / onPinchEnd (a deliberate grab), onMotion
 * (every frame a hand isn't grabbing — strum / hit detection lives there), onRelease (hand lost).
 */
export class Hands {
  constructor(stage, opts = {}) {
    this.stage = stage;
    // quickPinch(h, now, point): let this pinch start without the hold-still wait. Return "target" when the
    // fingers are on something you aim at (a string end, a button) — then the hand must also be nearly still —
    // or "pair" when both hands are pinching together (deliberate, and free to move). `point` is where the
    // fingers are pinching right now. Return false for the normal hold.
    this.o = { tips: [8, 12], holdPathWhileClosing: true, isPaused: () => false, quickPinch: () => false,
      onPinchStart() {}, onPinchMove() {}, onPinchEnd() {}, onMotion() {}, onRelease() {}, ...opts };
    this.all = {};
    this.ghosts = {};
  }
  ar() { return this.stage.clientHeight / this.stage.clientWidth; }      // distances are in view widths
  dU(p, q) { return Math.hypot(p.x - q.x, (p.y - q.y) * this.ar()); }
  list() { return Object.values(this.all); }
  tracked() { return this.list().filter(h => h.id !== "mouse"); }

  /** Feed one HandLandmarker result. */
  onResult(res, now) {
    const labels = res.handedness || res.handednesses || [], seen = new Set();
    (res.landmarks || []).forEach((lm, i) => {
      let id = labels[i]?.[0]?.categoryName || "hand" + i;
      if (seen.has(id)) id += "2";
      seen.add(id); this.update(id, lm, now);
    });
    this.prune(now, seen);
  }
  prune(now, seen = new Set()) {
    for (const id of Object.keys(this.all))
      if (id !== "mouse" && !seen.has(id) && now - this.all[id].seen > TUNE.LOST_MS) this.release(id);
  }
  release(id) {
    const h = this.all[id]; if (!h) return;
    if (h.cur) this.ghosts[id] = { pts: h.cur, t: h.curT };
    this.o.onRelease(h);
    delete this.all[id];
  }

  update(id, lm, now) {
    const o = this.o, T = TUNE;
    const pts = lm.map(p => ({ x: 1 - p.x, y: p.y, z: p.z }));            // mirror to match the mirrored video
    const pr = d3(pts[4], pts[8]) / (d3(pts[0], pts[9]) || 1e-3);
    const h = this.all[id] || (this.all[id] = { id, pinched: false, grab: null });
    const fresh = !h.seen || now - h.seen > T.LOST_MS;
    const pinchPt = { x: (pts[4].x + pts[8].x) / 2, y: (pts[4].y + pts[8].y) / 2 };
    const cur = o.tips.map(i => ({ x: pts[i].x, y: pts[i].y }));          // raw: fast motion isn't rounded off
    // previous positions: last frame, or this hand's ghost if it just blinked out (motion blur)
    const g = this.ghosts[id];
    if (h.cur) { h.prev = h.cur; h.prevT = h.curT; }
    else if (g && now - g.t < T.BRIDGE_MS) { h.prev = g.pts; h.prevT = g.t; }
    else h.prev = null;
    delete this.ghosts[id];
    h.speed = h.prev ? this.dU(h.prev[0], cur[0]) / (Math.max(1, now - h.prevT) / 1000) : 0;
    h.cur = cur; h.curT = now;
    const nextPinch = fresh ? pinchPt : lerp(h.pinch, pinchPt, T.PINCH_SMOOTH);
    h.tip = fresh ? { ...pts[8] } : lerp(h.tip, pts[8], T.TIP_SMOOTH);
    h.pts = pts; h.pr = pr; h.seen = now;
    // hand size in the image (wrist → middle knuckle, view widths): lets pages judge motion the same
    // whether the hand is near the camera or far from it
    const size = this.dU(pts[0], pts[9]);
    h.size = fresh || !h.size ? size : h.size * .8 + size * .2;
    h.closedFrames = pr < T.PINCH_ON ? (h.closedFrames || 0) + 1 : 0;

    // grab gesture: open → close (from an open hand, recently) → hold still → pinched.
    // A hand that has just come into view counts as freshly opened, so one that arrives already pinching works.
    const was = h.pinched;
    if (fresh) { h.openT = now; h.closeT = null; h.dwell = null; }
    if (pr > T.PINCH_OFF) { h.openT = now; h.closeT = null; h.dwell = null; }
    const calm = now - (h.lastActionT ?? -1e9) > T.NO_GRAB_AFTER_ACTION_MS;
    const fromOpen = now - (h.openT ?? -1e9) < T.QUICK_FROM_OPEN_MS;
    // tight, short stillness check for target grabs (time-based, so it's the same at 30 or 60 fps)
    if (pr < T.PINCH_ON && !was) {
      if (!h.still || this.dU(pinchPt, h.still.at) > T.QUICK_STILL) h.still = { t: now, at: pinchPt };
    } else h.still = null;
    const quick = !was && pr < T.PINCH_ON && h.closedFrames >= 2 && calm && fromOpen && o.quickPinch(h, now, pinchPt);
    if (quick && (quick === "pair" || now - h.still.t >= T.QUICK_STILL_MS)) {
      h.pinched = true; h.dwell = null;                    // quick pinch: no hold needed
    } else if (!was) {
      if (pr < T.PINCH_ON) {
        if (h.closeT == null && h.openT != null && now - h.openT < T.CLOSE_FROM_OPEN_MS) h.closeT = now;
        if (h.closeT != null && now - h.closeT < T.CLOSE_WINDOW_MS) {
          // hold-still check on the raw pinch point (the smoothed one drifts while the fingers close)
          if (!h.dwell || this.dU(pinchPt, h.dwell.at) > T.DWELL_MOVE) h.dwell = { t: now, at: pinchPt };
          if (now - h.dwell.t >= T.DWELL_MS && calm) { h.pinched = true; h.dwell = null; }
        } else h.dwell = null;
      } else h.dwell = null;
    } else if (pr > T.PINCH_OFF) h.pinched = false;

    // On the release frame keep the pinch where it was held: opening the fingers moves the thumb–index
    // midpoint, which would otherwise shift whatever is being dropped.
    const releasing = was && !h.pinched;
    if (!releasing) h.pinch = nextPinch;
    h.pinchRaw = pinchPt;
    if (h.pinched && !was) { h.pinch = pinchPt; o.onPinchStart(h, now); }   // grab exactly where the fingers met
    if (releasing) { o.onPinchEnd(h, now); h.pinch = nextPinch; }
    if (h.pinched) { o.onPinchMove(h, now); return; }
    if (o.isPaused()) return;
    // fingers closing slowly: maybe a grab starting — pause playing, but only for the closing moment itself,
    // so a slow strum with a pick grip (thumb on finger) still plays
    const closing = pr <= T.PINCH_ON && h.speed <= T.GRIP_SPEED && h.closeT != null && now - h.closeT < T.CLOSING_MS;
    if (closing && o.holdPathWhileClosing) { h.cur = h.prev; h.curT = h.prevT; return; }   // keep the path's start; blur won't break it
    o.onMotion(h, now, closing);
  }
}

/** Skeleton, pinch indicator, hold-to-grab ring and the playing fingertips. */
export function drawHands(g, hands, W, H, { tips = [8, 12] } = {}) {
  for (const h of hands) {
    if (h.id === "mouse" || !h.pts) continue;
    const P = h.pts.map(p => ({ x: p.x * W, y: p.y * H }));
    g.strokeStyle = `rgba(${T.inkRGB},.26)`; g.lineWidth = 1.5;
    for (const [a, b] of BONES) { g.beginPath(); g.moveTo(P[a].x, P[a].y); g.lineTo(P[b].x, P[b].y); g.stroke(); }
    const px = h.pinch.x * W, py = h.pinch.y * H;
    if (h.pinched) {
      g.beginPath(); g.arc(px, py, 8, 0, Math.PI * 2); g.fillStyle = h.grab?.type === "free" ? T.rose : T.accent; g.fill();
      continue;
    }
    g.beginPath(); g.arc(px, py, 7, 0, Math.PI * 2); g.strokeStyle = `rgba(${T.roseRGB},.5)`; g.lineWidth = 1.5; g.stroke();
    if (h.dwell && performance.now() - h.dwell.t > 100) {      // only for the longer hold, not quick target grabs
      const k = clamp((performance.now() - h.dwell.t) / TUNE.DWELL_MS, 0, 1);
      g.beginPath(); g.arc(px, py, 13, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2); g.strokeStyle = T.accent; g.lineWidth = 2.5; g.stroke();
    }
    const ready = h.pr > TUNE.PINCH_ON;
    for (const i of tips) { g.beginPath(); g.arc(P[i].x, P[i].y, ready ? 5 : 4, 0, Math.PI * 2); g.fillStyle = ready ? `rgba(${T.blueRGB},.9)` : `rgba(${T.blueRGB},.4)`; g.fill(); }
  }
}
