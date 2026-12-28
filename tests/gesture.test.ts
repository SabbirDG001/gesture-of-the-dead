import { describe, expect, it } from 'vitest';
import { GestureController, kickAngleFrom } from '../src/input/gesture';
import { toSample, type P3 } from '../src/input/handPose';

const at = (x: number, y: number, pitch = 0) => ({ aim: { x, y }, pitch, lift: 0, isGun: true });

describe('GestureController', () => {
  it('maps the calibrated centre to mid screen and mirrors nothing further', () => {
    const g = new GestureController();
    g.setCenter({ x: 0.6, y: 0.55 });
    expect(g.update(at(0.6, 0.55), 0).aim).toEqual({ x: 0.5, y: 0.5 });
  });
  it('reloads once when the gun points off screen, and again only after returning', () => {
    const g = new GestureController();
    let n = 0;
    const run = (from: number, to: number, x: number) => {
      for (let t = from; t < to; t += 33) if (g.update(at(x, 0.5), t).reload) n++;
    };
    run(0, 500, 0.5); run(500, 1500, 0.95); expect(n).toBe(1);
    run(1500, 2000, 0.5); run(2000, 3000, 0.95); expect(n).toBe(2);
  });
  it('a kick that throws the hand past the top edge shoots and does not reload', () => {
    const g = new GestureController();
    let shots = 0, reloads = 0;
    for (let t = 0; t < 1200; t += 33) {
      const k = t < 500 ? 0 : t < 620 ? (t - 500) / 120 : Math.max(0, 1 - (t - 620) / 200);
      const r = g.update(at(0.5, 0.3 - 0.3 * k, 30 * k), t);
      if (r.fired) shots++;
      if (r.reload) reloads++;
    }
    expect([shots, reloads]).toEqual([1, 0]);
  });
  it('reloads when the hand leaves the frame and reports it lost later', () => {
    const g = new GestureController();
    g.update(at(0.5, 0.5), 0);
    let reloads = 0, lost = false;
    for (let t = 33; t < 3000; t += 33) { const r = g.update(null, t); if (r.reload) reloads++; lost = r.lost; }
    expect([reloads, lost]).toEqual([1, true]);
  });
  it('derives a bounded trigger angle from practice kicks', () => {
    expect(kickAngleFrom([40, 36, 44])).toBeCloseTo(22);
    expect(kickAngleFrom([5, 5, 5])).toBe(10);
    expect(kickAngleFrom([90, 90, 90])).toBe(32);
    expect(kickAngleFrom([])).toBe(20);
  });
});

describe('toSample', () => {
  /** A hand pointing along `dir` (y down, as MediaPipe gives it). `curled` folds the other fingers. */
  function hand(dir: P3, curled = true, middleOut = false): P3[] {
    const p = (s: number, off = 0): P3 => ({ x: dir.x * s + off, y: dir.y * s, z: dir.z * s });
    const h: P3[] = Array.from({ length: 21 }, () => p(0.03));
    h[0] = p(0);
    [5, 9, 13, 17].forEach((m, i) => {
      const open = i === 0 || !curled || (i === 1 && middleOut), o = i * 0.02;
      h[m] = p(0.09, o); h[m + 1] = p(0.13, o);
      h[m + 2] = p(open ? 0.155 : 0.11, o); h[m + 3] = p(open ? 0.18 : 0.08, o);
    });
    return h;
  }
  it('reads a level finger gun as a gun at zero pitch, and an open hand as not a gun', () => {
    const lvl = hand({ x: 1, y: 0, z: 0 });
    const s = toSample(lvl, lvl, 1);
    expect(s.isGun).toBe(true);
    expect(s.pitch).toBeCloseTo(0);
    expect(toSample(hand({ x: 1, y: 0, z: 0 }, false), hand({ x: 1, y: 0, z: 0 }, false), 1).isGun).toBe(false);
  });
  it('reads the two-finger gun (index and middle out, ring and little curled)', () => {
    const h = hand({ x: 0, y: 0, z: -1 }, true, true);
    const s = toSample(h, h, 1);
    expect([s.isGun, Math.round(s.pitch)]).toEqual([true, 0]);
  });
  it('gives positive pitch when tilted up, also when pointing at the camera', () => {
    const up = hand({ x: 0, y: -0.5, z: -Math.sqrt(0.75) });
    expect(toSample(up, up, 1).pitch).toBeCloseTo(30, 0);
  });
  it('mirrors x so the crosshair moves with the player', () => {
    const h = hand({ x: 0.1, y: 0, z: -1 });
    const right = h.map(p => ({ ...p, x: p.x + 0.2 }));
    expect(toSample(right, h, 1).aim.x).toBeGreaterThan(0.7);
  });
});
