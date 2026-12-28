import { toSample, type P3 } from './handPose';
import type { FromWorker, ToWorker } from './handWorker';
import type { HandSample } from './recoil';

export type OnHand = (sample: HandSample | null, points: P3[] | null, t: number) => void;

const asset = (path: string) => new URL(path, document.baseURI).href;

export function cameraError(e: unknown): string {
  const name = e instanceof DOMException ? e.name : '';
  if (name === 'NotAllowedError') return 'Camera access is blocked. Allow it in the address bar and try again, or play with the mouse.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No camera found. Plug one in and try again, or play with the mouse.';
  if (name === 'NotReadableError') return 'Another app is using the camera. Close it and try again, or play with the mouse.';
  if (!navigator.mediaDevices) return 'The browser only gives camera access over https. You can still play with the mouse.';
  return 'Hand tracking could not start in this browser. You can still play with the mouse.';
}

/** Webcam in, hand samples out. Frames never leave the browser. */
export class HandTracker {
  private worker: Promise<Worker> | null = null;
  private stream: MediaStream | null = null;
  private busy = false;
  private lastT = 0;

  constructor(private video: HTMLVideoElement, private onHand: OnHand) {}

  async start() {
    if (this.stream?.active) return;
    // Ask for the camera first: a refusal should not cost a 20 MB download.
    const stream = (this.stream = await navigator.mediaDevices.getUserMedia({
      audio: false, video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 60, min: 15 }, facingMode: 'user' },
    }));
    this.video.srcObject = stream;
    await this.video.play();
    this.worker ??= this.load();
    const worker = await this.worker.catch(e => { this.worker = null; throw e; });
    this.busy = false;
    this.next(worker, stream);
  }

  stop() {
    this.stream?.getTracks().forEach(t => t.stop());
    this.stream = null;
    this.video.srcObject = null;
  }

  private load() {
    return new Promise<Worker>((resolve, reject) => {
      const w = new Worker(new URL('./handWorker.ts', import.meta.url), { type: 'module' });
      w.onerror = e => reject(new Error(e.message || 'Hand tracking worker failed to load'));
      w.onmessage = (e: MessageEvent<FromWorker>) => {
        const m = e.data;
        if ('ready' in m) resolve(w);
        else if ('error' in m) { w.terminate(); reject(new Error(m.error)); }
        else {
          this.busy = false;
          if (this.stream) this.onHand(m.image && m.world ? toSample(m.image, m.world, m.t) : null, m.image, m.t);
        }
      };
      w.postMessage({ wasm: asset('wasm'), model: asset('models/hand_landmarker.task') } satisfies ToWorker);
    });
  }

  /** Sends the newest camera frame whenever the worker is free, so results never queue up. */
  private next(worker: Worker, stream: MediaStream) {
    this.video.requestVideoFrameCallback(async () => {
      if (this.stream !== stream) return;
      this.next(worker, stream);
      if (this.busy) return;
      this.busy = true;
      const t = (this.lastT = Math.max(this.lastT + 1, performance.now()));
      try {
        const frame = await createImageBitmap(this.video);
        worker.postMessage({ frame, t } satisfies ToWorker, [frame]);
      } catch { this.busy = false; } // the camera went away mid-frame
    });
  }
}
