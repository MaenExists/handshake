// Runs MediaPipe off the main thread so a slow inference never drops a game frame.
import { FilesetResolver, HandLandmarker } from '/vendor/mediapipe/vision_bundle.mjs';

let landmarker = null;
let fileset = null;
let numHands = 1;
let lastTs = 0;

const options = (delegate) => ({
  baseOptions: { modelAssetPath: '/vendor/mediapipe/hand_landmarker.task', delegate },
  runningMode: 'VIDEO',
  numHands,
  minHandDetectionConfidence: 0.55,
  minHandPresenceConfidence: 0.5,
  minTrackingConfidence: 0.5,
});

async function create(delegate) {
  fileset ||= await FilesetResolver.forVisionTasks('/vendor/mediapipe', true);
  const canvas = new OffscreenCanvas(1, 1);
  return HandLandmarker.createFromOptions(fileset, { ...options(delegate), canvas });
}

// detectForVideo rejects timestamps that do not increase.
const nextTs = (t) => (lastTs = Math.max(lastTs + 1, Math.round(t)));

async function init(delegate) {
  landmarker?.close();
  landmarker = null;
  landmarker = await create(delegate);
  self.postMessage({ type: 'ready', delegate });
}

self.onmessage = async ({ data }) => {
  try {
    if (data.type === 'init') {
      numHands = data.numHands ?? numHands;
      await init(data.delegate);
    } else if (data.type === 'hands') {
      if (data.numHands !== numHands) {
        numHands = data.numHands;
        await landmarker?.setOptions({ numHands });
      }
    } else if (data.type === 'frame') {
      const t0 = performance.now();
      let out = null;
      try {
        if (landmarker) out = landmarker.detectForVideo(data.bitmap, nextTs(data.t));
      } finally {
        data.bitmap.close();
      }
      self.postMessage({
        type: 'result', t: data.t, id: data.id, ms: performance.now() - t0,
        landmarks: out?.landmarks ?? [], world: out?.worldLandmarks ?? [],
        handedness: (out?.handedness ?? out?.handednesses ?? []).map((h) => ({ label: h[0].categoryName, score: h[0].score })),
      });
    }
  } catch (err) {
    self.postMessage({ type: 'error', stage: data.type, message: String(err?.message || err) });
  }
};
