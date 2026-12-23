// What every instrument page shares around the instrument itself: starting and stopping the camera, full
// screen, the live latency readout, and the hand-motion recorder used to tune gesture detection.
import { openCamera, closeCamera, loadDetector, runTracker } from "./hands.js";
import { toggleFullscreen, isFull, makeStatus } from "./ui.js";
import { phone, touch, setupPhone, toView, cameraWish } from "./phone.js";
import { makeAudio } from "./audio.js";

const $ = id => document.getElementById(id);

/**
 * o: { page, hands, ensureAudio(): Promise<AudioContext>, tips: text shown once tracking }
 * Returns { status, toast(), live(), stats(), lead(maxMs), startCamera, fullscreen }.
 */
export function makeSession({ page, hands, ensureAudio, tips }) {
  const video = $("video"), stage = $("stage"), wrap = $("stageWrap"), st = makeStatus($("status"));
  let stream = null, tracker = null, detector = null, ctx = null, starting = false;
  const guide = (s, m) => session.guide?.state(s, m);
  const audio = async () => (ctx = await ensureAudio());

  async function startCamera() {
    if (stream || starting) return;
    starting = true; $("startBtn").disabled = true;
    try {
      audio().catch(e => console.warn(e));               // inside the click, so the browser allows sound
      guide("ask"); st.set("Asking for the camera…");
      const model = loadDetector(); model.catch(() => {});
      stream = await openCamera(video, cameraWish());
      const ratio = video.videoWidth / video.videoHeight || 16 / 9;
      stage.style.aspectRatio = String(ratio); wrap.style.setProperty("--ar", ratio);
      $("stopBtn").hidden = false; guide("load"); st.set("Getting hand tracking ready…");
      detector = await model;
      if (!stream) return;                                // stopped while loading
      tracker = runTracker(video, detector, (seen, t) => { const res = toView(seen); record(res, t); hands.onResult(res, t); });
      st.set(tips, "ok"); guide("live");
    } catch (e) {
      console.error(e); closeCamera(stream, video); stream = null; $("stopBtn").hidden = true; st.set(e.message, "err"); guide("error", e.message);
    } finally { starting = false; $("startBtn").disabled = false; }
  }
  function stopCamera() {
    tracker?.stop(); tracker = null; closeCamera(stream, video); stream = null; hands.clear();
    $("stopBtn").hidden = true; guide("idle");
    st.set("Camera stopped. The mouse still works.");
  }
  const fullscreen = () => { audio().catch(() => {}); toggleFullscreen(phone.on ? document.documentElement : wrap, m => st.set(m, "err")); };
  $("startBtn").addEventListener("click", startCamera);
  $("stopBtn").addEventListener("click", stopCamera);
  $("fsBtn").addEventListener("click", fullscreen); $("setBtn").addEventListener("click", () => session.guide?.settings());
  addEventListener("keydown", e => {
    if (e.target.closest?.("input, select, textarea") || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
    if (e.key.toLowerCase() === "f") fullscreen(); if (e.key === "Escape") session.guide?.escape(); if (e.key.toLowerCase() === "m") session.guide?.toggle();
  });
  // a lost camera (unplugged, laptop asleep) shouldn't leave the page looking alive
  video.addEventListener("emptied", () => hands.clear());

  // ---- latency readout ----
  const audioMs = () => ctx ? ((ctx.baseLatency || 0) + (ctx.outputLatency || 0)) * 1000 : 0;
  setInterval(() => {
    const el = $("latency"); if (!el) return;
    if (!tracker) { el.textContent = "Start the camera to measure."; return; }
    const s = tracker.stats, cam = Math.round(s.age), aud = Math.round(audioMs());
    const notes = [];
    if (s.fps && s.fps < 25) notes.push(s.detect > 32 ? `This ${phone.on ? "phone" : "computer"} is busy. Closing other tabs and apps will help.` : "Low frame rate. More light on your hands helps most.");
    if (aud > 80) notes.push("Your speakers add a long delay. Bluetooth does this; try wired or built-in sound.");
    el.innerHTML = `<b>${s.fps} fps</b> · camera and tracking ${cam} ms · sound output ${aud} ms${phone.on ? `<br>Camera ${video.videoWidth} × ${video.videoHeight}, tracking on the ${detector?.where === "main" ? "main thread" : `${detector?.delegate || ""} worker`}, ${Math.round(s.detect)} ms each` : ""}${notes.length ? `<br>${notes.join(" ")}` : ""}`;
  }, 500);

  // ---- recorder: hand coordinates only, never video ----
  let rec = null;
  const round = v => Math.round(v * 1e4) / 1e4;
  function record(res, t) {
    if (!rec) return;
    rec.frames.push({ t: Math.round(t * 10) / 10, hands: (res.landmarks || []).map((l, i) => ({ s: (res.handedness || res.handednesses)?.[i]?.[0]?.score, l: l.map(p => [round(p.x), round(p.y), round(p.z)]), w: res.worldLandmarks?.[i]?.map(p => [round(p.x), round(p.y), round(p.z)]) })) });
  }
  const btn = $("recBtn");
  btn?.addEventListener("click", () => {
    if (rec) return;
    if (!tracker) { st.set("Start the camera first, then record.", "err"); return; }
    const label = $("recLabel").value.trim() || "unlabelled"; let left = 10;
    rec = { page, label, view: [stage.clientWidth, stage.clientHeight], camera: [video.videoWidth, video.videoHeight], layout: null, frames: [] };
    const tick = () => {
      if (left > 0) { btn.textContent = `Recording… ${left--}`; setTimeout(tick, 1000); return; }
      const done = rec; rec = null; btn.textContent = "Record 10 seconds";
      done.stats = { ...tracker?.stats }; done.layout = localStorage.getItem(({ strings: "airStrings", drums: "airDrums2" }[page] || "") + (phone.tall ? "-tall" : ""));
      const a = document.createElement("a"), slug = label.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40);
      a.href = URL.createObjectURL(new Blob([JSON.stringify(done)], { type: "application/json" })); a.download = `hands-${page}-${slug}.json`; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      st.set(`Saved ${done.frames.length} frames of hand positions to your Downloads folder.`, "ok");
    };
    tick();
  });

  // Arrived from another instrument with the camera on: carry on without going back to the mouse.
  let go = false; try { go = sessionStorage.getItem("airGo") === "1"; sessionStorage.removeItem("airGo"); } catch {}
  if (go) setTimeout(async () => { await startCamera(); setInterval(() => { const s = makeAudio.ctx?.state; if (!touch && tracker && s && s !== "running") st.set("Click or press any key once to turn the sound on.", "err"); }, 2500); });

  const session = {
    guide: null, status: st.set, toast: () => st.toast, live: () => !!tracker, streaming: () => !!stream, stats: () => tracker?.stats, startCamera, fullscreen,
    /** Seconds to look ahead so a sound lands with the gesture: most of the measured camera delay, capped. */
    lead: (max = .05) => tracker ? Math.min(max, tracker.stats.age * .75 / 1000) : 0,
  };
  setupPhone(session, { stream: () => stream, sound: ensureAudio, clear: () => hands.clear(), async reopen() {
    closeCamera(stream, video); try { stream = await openCamera(video, cameraWish()); } catch (e) { stopCamera(); st.set(e.message, "err"); guide("error", e.message); }
  } });
  return session;
}
