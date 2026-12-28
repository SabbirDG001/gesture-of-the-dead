import { expect, it } from 'vitest';
import { DOOR_HALF, START, STOPS, ZONES, toWorld } from '../src/game/level';

const zoneAt = (z: number) => ZONES.find(o => z <= o.from && z > o.to)!;

it('keeps every spawn inside the room its stop is in', () => {
  STOPS.forEach((s, i) => s.waves.flat().forEach(e => {
    const p = toWorld(s, e.right, e.ahead), zone = zoneAt(s.z);
    expect(Math.abs(p.x), `stop ${i} ${e.type}`).toBeLessThan(zone.halfWidth - 0.4);
    expect(zoneAt(p.z)?.name, `stop ${i} ${e.type} z=${p.z}`).toBe(zone.name);
  }));
});
it('rides through doorways, never walls', () => {
  [START, ...STOPS].forEach((a, i, all) => {
    const b = all[i + 1];
    if (!b) return;
    for (const { to: wall } of ZONES)
      if (a.z > wall && b.z <= wall) expect(Math.abs(a.x + ((b.x - a.x) * (a.z - wall)) / (a.z - b.z))).toBeLessThan(DOOR_HALF - 0.4);
  });
});
