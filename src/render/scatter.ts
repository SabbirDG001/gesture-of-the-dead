import { START, STOPS, toWorld } from '../game/level';

export interface Prop {
  x: number; z: number;
  scale: number;
  /** Rotation about Y, radians. */
  turn: number;
  /** Subtle tint: brightness, and warm (+) or cold (-) shift. */
  light: number; warmth: number;
}
export interface Rule {
  seed: number;
  area: { x: [number, number]; z: [number, number] };
  /** Grid spacing in metres: smaller is denser. */
  cell: number;
  /** How far a prop may wander from its grid point, in metres. */
  drift: number;
  /** Share of grid points left empty, so it does not read as a grid. */
  gaps: number;
  scale: [number, number];
  /** Largest rotation either way. */
  turn: number;
  /** Clearance from the camera's route and from each enemy's walking line. */
  clearRide: number; clearWalk: number;
  allowed: (x: number, z: number) => boolean;
}

const FENCE = 12;
/** Gravestones fill the fenced yard either side of the path. */
export const GRAVES: Rule = {
  seed: 1313, area: { x: [-11.2, 11.2], z: [1.6, 19] }, cell: 1.75, drift: 0.5, gaps: 0.12,
  scale: [0.75, 1.3], turn: 0.5, clearRide: 2.1, clearWalk: 0.75,
  allowed: (_x, z) => z > 1.6,
};
/** Dead trees: a wood beyond the fence, thinning to a few inside its edge. */
export const TREES: Rule = {
  seed: 666, area: { x: [-32, 32], z: [0.5, 26] }, cell: 3.3, drift: 1.2, gaps: 0.15,
  scale: [0.75, 1.5], turn: Math.PI, clearRide: 6, clearWalk: 1.5,
  allowed: (x, z) => {
    const a = Math.abs(x);
    if (a < 16.5 && z < 3) return false; // corner towers
    return a > FENCE + 0.7 || (a > 8.5 && a < FENCE - 0.7);
  },
};

/** Small seeded generator (mulberry32), separate per rule so one never shifts the other. */
export function random(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Point = { x: number; z: number };
export function distToSegment(p: Point, a: Point, b: Point) {
  const dx = b.x - a.x, dz = b.z - a.z, len = dx * dx + dz * dz;
  const k = len ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / len)) : 0;
  return Math.hypot(p.x - a.x - dx * k, p.z - a.z - dz * k);
}

/** True when two props are visibly different: by size, by angle or by tint. */
export function differs(a: Prop, b: Prop) {
  const turn = Math.abs(Math.atan2(Math.sin(a.turn - b.turn), Math.cos(a.turn - b.turn)));
  return Math.abs(a.scale - b.scale) > 0.12 || turn > 0.3 || Math.abs(a.light - b.light) > 0.1;
}

/** Places props on a drifting grid. The clear lanes come from the level itself, so new fights stay clear too. */
export function scatter(r: Rule): Prop[] {
  const rnd = random(r.seed), out: Prop[] = [];
  const stops = STOPS.filter(s => s.z > 0), ride = [START, ...STOPS.slice(0, stops.length + 1)];
  const walks = stops.flatMap(s => s.waves.flat().map(e => [toWorld(s, e.right, e.ahead), s] as const));
  const wander = () => (rnd() * 2 - 1) * r.drift;
  for (let gx = r.area.x[0]; gx <= r.area.x[1]; gx += r.cell) for (let gz = r.area.z[0]; gz <= r.area.z[1]; gz += r.cell) {
    const p = { x: gx + wander(), z: gz + wander() };
    if (rnd() < r.gaps || !r.allowed(p.x, p.z)) continue;
    if (ride.some((b, i) => i > 0 && distToSegment(p, ride[i - 1], b) < r.clearRide)) continue;
    if (walks.some(([a, b]) => distToSegment(p, a, b) < r.clearWalk)) continue;
    const near = out.filter(o => Math.hypot(o.x - p.x, o.z - p.z) < r.cell * 1.6);
    let prop: Prop, tries = 0;
    do prop = {
      ...p, scale: r.scale[0] + rnd() * (r.scale[1] - r.scale[0]), turn: (rnd() * 2 - 1) * r.turn,
      light: 0.8 + rnd() * 0.4, warmth: (rnd() * 2 - 1) * 0.09,
    };
    while (near.some(o => !differs(o, prop)) && ++tries < 40);
    out.push(prop);
  }
  return out;
}
