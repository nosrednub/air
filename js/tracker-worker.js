// Runs MediaPipe hand tracking off the main thread, so a ~20 ms detection never freezes the drawing.
// Deliberately a classic (non-module) worker: MediaPipe's WASM loader needs importScripts(), which module
// workers don't have. The ES-module bundle still loads through dynamic import().
let landmarker = null, pending = null, busy = false;

async function init({ bundle, wasm, model }) {
  const { HandLandmarker, FilesetResolver } = await import(bundle);
  const files = await FilesetResolver.forVisionTasks(wasm);
  const make = delegate => HandLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: model, delegate }, runningMode: "VIDEO", numHands: 2,
    minHandDetectionConfidence: .5, minHandPresenceConfidence: .4, minTrackingConfidence: .4,
  });
  let delegate = "GPU";
  try { landmarker = await make("GPU"); } catch { delegate = "CPU"; landmarker = await make("CPU"); }
  landmarker.detectForVideo(new ImageData(64, 64), 1);     // the first detection compiles shaders: do it now
  return delegate;
}

function run() {
  if (busy || !pending) return;
  busy = true;
  const { bitmap, ts, meta } = pending; pending = null;
  const t0 = performance.now();
  try {
    const r = landmarker.detectForVideo(bitmap, ts);
    postMessage({ type: "result", landmarks: r.landmarks, worldLandmarks: r.worldLandmarks, handedness: r.handedness || r.handednesses, meta, ms: performance.now() - t0 });
  } catch (e) { postMessage({ type: "error", message: String(e?.message || e) }); }
  bitmap.close(); busy = false;
  if (pending) run();
}

onmessage = async ({ data }) => {
  if (data.type === "init") {
    try { postMessage({ type: "ready", delegate: await init(data) }); }
    catch (e) { postMessage({ type: "failed", message: String(e?.message || e) }); }
  } else if (data.type === "frame") {
    pending?.bitmap.close();                                // only the newest frame matters
    pending = data; run();
  }
};
