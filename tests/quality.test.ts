import { describe, expect, it } from 'vitest';
import { LEVELS, Quality } from '../src/render/quality';

interface Machine { cpu: number; gpu: number; vsync?: number }

/** Plays `seconds` on a machine whose graphics work shrinks with the pixel count, on a vsynced display. */
function play(q: Quality, seconds: number, m: Machine) {
  const changes: number[] = [], v = m.vsync ?? 1000 / 60;
  let owed = 0;
  for (let t = 0; t < seconds * 1000;) {
    const work = Math.max(m.cpu, m.gpu * q.scale * q.scale);
    owed += Math.max(v, work); // frames land on whole refreshes, and average out to the work done
    const gap = Math.max(v, Math.round(owed / v) * v);
    owed -= gap;
    t += gap;
    const next = q.frame(gap);
    if (next !== null) changes.push(next);
  }
  return changes;
}
const LOW = LEVELS[LEVELS.length - 1];

describe('adaptive resolution', () => {
  it('leaves a smooth game alone', () => {
    expect(play(new Quality(), 120, { cpu: 4, gpu: 9 })).toEqual([]);
  });
  it('leaves a fast display alone', () => {
    expect(play(new Quality(), 60, { cpu: 2, gpu: 5, vsync: 1000 / 144 })).toEqual([]);
  });
  it('steps down within a few seconds when graphics are slow, and settles where it is smooth', () => {
    const q = new Quality();
    play(q, 8, { cpu: 4, gpu: 24 });
    expect(q.scale).toBeLessThan(1);
    expect(24 * q.scale * q.scale).toBeLessThan(19.5); // the controller's own idea of slow
  });
  it('changes one step at a time and never goes below the lowest step', () => {
    const q = new Quality(), seen = [1, ...play(q, 60, { cpu: 4, gpu: 90 })];
    for (let i = 1; i < seen.length; i++) expect(Math.abs(LEVELS.indexOf(seen[i]) - LEVELS.indexOf(seen[i - 1]))).toBe(1);
    expect(Math.min(...seen)).toBe(LOW);
    expect(q.scale).toBe(LOW);
  });
  it('gives the sharp picture back when pixels are not the problem', () => {
    const q = new Quality(), changes = play(q, 30, { cpu: 30, gpu: 8 });
    expect(changes.length).toBeGreaterThan(0);
    expect(q.scale).toBe(1);
  });
  it('does not keep blurring a display capped at 30', () => {
    const q = new Quality(), changes = play(q, 50, { cpu: 4, gpu: 8, vsync: 1000 / 30 });
    expect(q.scale).toBe(1);
    expect(changes.length).toBeLessThanOrEqual(4);
  });
  it('returns to full sharpness when the load goes away', () => {
    const q = new Quality();
    play(q, 20, { cpu: 4, gpu: 40 });
    expect(q.scale).toBeLessThan(1);
    play(q, 180, { cpu: 4, gpu: 8 });
    expect(q.scale).toBe(1);
  });
  it('does not flicker between two steps', () => {
    expect(play(new Quality(), 300, { cpu: 4, gpu: 22 }).length).toBeLessThan(14);
  });
  it('still helps when every frame is very slow', () => {
    const q = new Quality();
    play(q, 30, { cpu: 4, gpu: 300 });
    expect(q.scale).toBeLessThan(1);
  });
  it('ignores single hitches and time spent in another tab', () => {
    const q = new Quality();
    for (let i = 0; i < 3000; i++) expect(q.frame(i % 200 === 0 ? 180 : i % 777 === 0 ? 5000 : 16.7)).toBeNull();
  });
});
