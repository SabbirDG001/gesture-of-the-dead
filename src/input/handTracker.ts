import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import { toSample, type P3 } from './handPose';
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
  private marker: HandLandmarker | null = null;
  private stream: MediaStream | null = null;
  private lastT = 0;

  constructor(private video: HTMLVideoElement, private onHand: OnHand) {}

  async start() {
    if (this.stream?.active && this.marker) return;
    // Ask for the camera first: a refusal should not cost a 20 MB download.
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: false, video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 60, min: 15 }, facingMode: 'user' },
    });
    this.video.srcObject = this.stream;
    await this.video.play();
    if (!this.marker) {
      const files = await FilesetResolver.forVisionTasks(asset('wasm'));
      const make = (delegate: 'GPU' | 'CPU') => HandLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: asset('models/hand_landmarker.task'), delegate },
        runningMode: 'VIDEO', numHands: 1,
        // Low tracking threshold: a kick blurs the hand, and losing it there loses the shot.
        minHandDetectionConfidence: 0.5, minHandPresenceConfidence: 0.4, minTrackingConfidence: 0.35,
      });
      this.marker = await make('GPU').catch(() => make('CPU'));
    }
    this.next();
  }

  stop() {
    this.stream?.getTracks().forEach(t => t.stop());
    this.stream = null;
    this.video.srcObject = null;
  }

  private next() {
    this.video.requestVideoFrameCallback(() => {
      if (!this.marker || !this.stream?.active) return;
      const t = Math.max(this.lastT + 1, performance.now());
      this.lastT = t;
      const r = this.marker.detectForVideo(this.video, t);
      const pts = r.landmarks[0] ?? null;
      this.onHand(pts ? toSample(pts, r.worldLandmarks[0], t) : null, pts, t);
      this.next();
    });
  }
}
