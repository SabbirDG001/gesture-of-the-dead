import { describe, expect, it } from 'vitest';
import { START, STOPS, toWorld } from '../src/game/level';
import { GRAVES, TREES, differs, distToSegment, scatter } from '../src/render/scatter';

const kinds = { graves: GRAVES, trees: TREES };
const outdoors = STOPS.filter(s => s.z > 0);

for (const [name, rule] of Object.entries(kinds)) describe(name, () => {
  const props = scatter(rule);
  it('comes out the same every time, and differently for another seed', () => {
    expect(scatter(rule)).toEqual(props);
    expect(scatter({ ...rule, seed: rule.seed + 1 })).not.toEqual(props);
  });
  it('fills the scene', () => expect(props.length).toBeGreaterThan(30));
  it('leaves the ride clear', () => {
    const ride = [START, ...STOPS.slice(0, outdoors.length + 1)];
    for (const p of props) ride.slice(1).forEach((b, i) =>
      expect(distToSegment(p, ride[i], b)).toBeGreaterThan(1.5));
  });
  it('leaves every walking line to the player clear', () => {
    for (const s of outdoors) for (const e of s.waves.flat()) for (const p of props)
      expect(distToSegment(p, toWorld(s, e.right, e.ahead), s), `${s.z} ${e.type}`).toBeGreaterThan(0.65);
  });
  it('never gives two neighbours the same look', () => {
    props.forEach((a, i) => props.slice(i + 1).forEach(b => {
      if (Math.hypot(a.x - b.x, a.z - b.z) < rule.cell * 1.6) expect(differs(a, b)).toBe(true);
    }));
  });
  it('stays inside its ranges', () => {
    for (const p of props) {
      expect(p.scale).toBeGreaterThanOrEqual(rule.scale[0]);
      expect(p.scale).toBeLessThanOrEqual(rule.scale[1]);
      expect(Math.abs(p.turn)).toBeLessThanOrEqual(rule.turn);
    }
  });
});
