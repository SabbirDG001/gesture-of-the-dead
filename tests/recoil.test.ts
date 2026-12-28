import { describe, expect, it } from 'vitest';
import { RecoilDetector, type HandSample } from '../src/input/recoil';

const base = { aim: { x: 0.5, y: 0.5 }, pitch: 0, lift: 0, isGun: true };
/** Plays a motion through the detector; `f` gives the sample fields at time t (ms). */
function play(fps: number, ms: number, f: (t: number) => Partial<HandSample>, d = new RecoilDetector()) {
  const shots: { t: number; x: number; y: number }[] = [];
  for (let t = 0; t <= ms; t += 1000 / fps) {
    const r = d.update({ ...base, ...f(t), t });
    if (r.fired) shots.push({ t, ...r.fired });
  }
  return shots;
}
/** 30 degree kick: up in 120 ms, back down over 200 ms. */
const kick = (t: number, at: number, deg = 30) => {
  const u = t - at;
  return u < 0 || u > 320 ? 0 : u < 120 ? (deg * u) / 120 : (deg * (320 - u)) / 200;
};

describe('RecoilDetector', () => {
  for (const fps of [15, 30, 60])
    it(`fires exactly once per kick at ${fps} fps`, () => {
      expect(play(fps, 1200, t => ({ pitch: kick(t, 500) }))).toHaveLength(1);
    });
  it('fires where the player aimed before the kick, not where the kick threw the aim', () => {
    const [s] = play(30, 1000, t => ({ pitch: kick(t, 500), aim: { x: 0.3, y: 0.6 - kick(t, 500) / 60 } }));
    expect(s.x).toBeCloseTo(0.3);
    expect(s.y).toBeCloseTo(0.6, 1);
  });
  it('holds the aim while the hand is still kicked up', () => {
    const d = new RecoilDetector();
    play(30, 600, t => ({ pitch: kick(t, 500) }), d);
    expect(d.update({ ...base, pitch: 30, t: 634 }).holding).toBe(true);
  });
  it('does not fire on a fast upward move without tilt', () => {
    expect(play(30, 1000, t => ({ lift: t > 500 ? Math.min(2, (t - 500) / 60) : 0 }))).toHaveLength(0);
  });
  it('does not fire on a slow tilt or on jitter', () => {
    expect(play(30, 2000, t => ({ pitch: (t / 2000) * 45 }))).toHaveLength(0);
    expect(play(30, 2000, t => ({ pitch: 4 * Math.sin(t / 25) }))).toHaveLength(0);
  });
  it('counts three quick kicks as three shots', () => {
    expect(play(30, 1800, t => ({ pitch: kick(t, 300) + kick(t, 750) + kick(t, 1200) }))).toHaveLength(3);
  });
  it('fires again after the hand rests in the raised position', () => {
    const p = (t: number) => (t < 300 ? 0 : t < 420 ? (t - 300) / 4 : t < 1400 ? 30 : t < 1520 ? 30 + (t - 1400) / 4 : 60);
    expect(play(30, 2000, t => ({ pitch: p(t) }))).toHaveLength(2);
  });
  it('ignores kicks from a hand that was not a gun', () => {
    expect(play(30, 1200, t => ({ pitch: kick(t, 500), isGun: false }))).toHaveLength(0);
  });
  it('tolerates the gun pose being misread during the kick itself', () => {
    expect(play(30, 1200, t => ({ pitch: kick(t, 500), isGun: t < 500 }))).toHaveLength(1);
  });
});
