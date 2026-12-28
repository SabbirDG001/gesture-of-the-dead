import type { HandSample } from './recoil';

export interface P3 { x: number; y: number; z: number }

const dist = (a: P3, b: P3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/**
 * Turns MediaPipe's 21 hand points into what the game needs.
 * `image` is in 0..1 of the video frame, `world` in metres; both have y pointing down.
 */
export function toSample(image: P3[], world: P3[], t: number): HandSample {
  const wrist = world[0];
  // A finger is straight when its tip is well beyond its middle joint, seen from the wrist.
  const reach = (mcp: number) => dist(world[mcp + 3], wrist) / dist(world[mcp + 1], wrist);
  const curled = [9, 13, 17].filter(m => reach(m) < 1.08).length;
  const isGun = reach(5) > 1.12 && curled >= 2;

  // The barrel is the index finger, or index and middle together when both are out.
  const a = world[8], b = reach(9) > 1.12 ? world[12] : a;
  const tip = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 };
  const pitch = (Math.atan2(wrist.y - tip.y, Math.hypot(tip.x - wrist.x, tip.z - wrist.z)) * 180) / Math.PI;

  // Aim with the base of the hand rather than the fingertip: it barely moves when the wrist tilts.
  const x = 1 - (image[0].x + image[5].x + image[9].x) / 3;
  const y = (image[0].y + image[5].y + image[9].y) / 3;
  const palm = Math.max(0.04, Math.hypot(image[0].x - image[9].x, image[0].y - image[9].y), Math.hypot(image[5].x - image[17].x, image[5].y - image[17].y));
  return { t, aim: { x, y }, pitch, lift: -image[0].y / (palm * 1.8), isGun };
}
