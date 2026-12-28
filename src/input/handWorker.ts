import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import type { P3 } from './handPose';

export type ToWorker = { wasm: string; model: string } | { frame: ImageBitmap; t: number };
export type FromWorker = { ready: true } | { error: string } | { t: number; image: P3[] | null; world: P3[] | null };

// Detection takes many milliseconds per camera frame. Here it can never hold up drawing.
let marker: HandLandmarker | null = null;
const send = (m: FromWorker) => self.postMessage(m);

self.onmessage = async (e: MessageEvent<ToWorker>) => {
  const m = e.data;
  if ('frame' in m) {
    let image: P3[] | null = null, world: P3[] | null = null;
    try {
      const r = marker!.detectForVideo(m.frame, m.t);
      image = r.landmarks[0] ?? null;
      world = r.worldLandmarks[0] ?? null;
    } finally {
      m.frame.close();
      send({ t: m.t, image, world });
    }
    return;
  }
  try {
    const files = await FilesetResolver.forVisionTasks(m.wasm, true);
    marker = await HandLandmarker.createFromOptions(files, {
      // CPU on purpose: on the GPU, drawing queues behind detection and the picture freezes.
      baseOptions: { modelAssetPath: m.model, delegate: 'CPU' },
      runningMode: 'VIDEO', numHands: 1,
      // Low tracking threshold: a kick blurs the hand, and losing it there loses the shot.
      minHandDetectionConfidence: 0.5, minHandPresenceConfidence: 0.4, minTrackingConfidence: 0.35,
    });
    send({ ready: true });
  } catch (err) {
    send({ error: String(err) });
  }
};
