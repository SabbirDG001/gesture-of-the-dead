import * as THREE from 'three';
import type { Enemy } from '../game/game';
import { DOOR_HALF, ZONES } from '../game/level';
import { GRAVES, TREES, scatter } from './scatter';

/** Black with per-corner opacity. Painted over surfaces, it reads as ambient occlusion at the cost of one draw call. */
const shade = () => new THREE.MeshBasicMaterial({
  color: 0x000000, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
});
type V = [number, number, number];

class Shade {
  private pos: number[] = [];
  private col: number[] = [];
  private tri(p: V[], a: number[]) { p.forEach((v, i) => { this.pos.push(...v); this.col.push(0, 0, 0, a[i]); }); }
  private quad(p: [V, V, V, V], a: [number, number, number, number]) {
    this.tri([p[0], p[1], p[2]], [a[0], a[1], a[2]]);
    this.tri([p[0], p[2], p[3]], [a[0], a[2], a[3]]);
  }
  /** A band along the edge a-b that fades out over `reach`, dropping fast first like real occlusion. */
  band(a: V, b: V, reach: V, dark: number) {
    const at = (p: V, k: number): V => [p[0] + reach[0] * k, p[1] + reach[1] * k, p[2] + reach[2] * k];
    for (const [k0, k1, a0, a1] of [[0, 0.35, 1, 0.42], [0.35, 1, 0.42, 0]])
      this.quad([at(a, k0), at(b, k0), at(b, k1), at(a, k1)], [a0 * dark, a0 * dark, a1 * dark, a1 * dark]);
  }
  /** Shade on the floor under a box, spilling `spread` beyond it. */
  under(x: number, z: number, w: number, d: number, spread: number, dark: number, y = 0.03) {
    const [x0, x1, z0, z1] = [x - w / 2, x + w / 2, z - d / 2, z + d / 2];
    this.quad([[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], [dark, dark, dark, dark]);
    this.band([x0, y, z0], [x1, y, z0], [0, 0, -spread], dark);
    this.band([x0, y, z1], [x1, y, z1], [0, 0, spread], dark);
    this.band([x0, y, z0], [x0, y, z1], [-spread, 0, 0], dark);
    this.band([x1, y, z0], [x1, y, z1], [spread, 0, 0], dark);
    for (const [cx, cz, sx, sz] of [[x0, z0, -1, -1], [x1, z0, 1, -1], [x1, z1, 1, 1], [x0, z1, -1, 1]]) this.fan(cx, y, cz, spread, dark, 4, Math.atan2(sz, sx) - Math.PI / 4, Math.PI / 2);
  }
  fan(x: number, y: number, z: number, r: number, dark: number, n = 12, from = 0, sweep = Math.PI * 2) {
    const p = (i: number, k: number): V => { const t = from + (sweep * i) / n; return [x + Math.cos(t) * r * k, y, z + Math.sin(t) * r * k]; };
    for (let i = 0; i < n; i++) {
      this.tri([[x, y, z], p(i, 0.35), p(i + 1, 0.35)], [dark, dark * 0.42, dark * 0.42]);
      this.quad([p(i, 0.35), p(i + 1, 0.35), p(i + 1, 1), p(i, 1)], [dark * 0.42, dark * 0.42, 0, 0]);
    }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 4));
    return g;
  }
}

function indoorShade() {
  const s = new Shade();
  for (const { name, halfWidth: w, from, to, height: h } of ZONES) {
    if (!h) continue;
    const y = 0.03, z0 = from - 0.24, z1 = to + 0.24, panelled = name !== 'chapel', floor = name === 'corridor' ? 0.7 : 1.3;
    for (const side of [-1, 1]) {
      const x = side * (w - (panelled ? 0.09 : 0.01)), up = side * (w - 0.01);
      s.band([x, y, z0], [x, y, z1], [-side * floor, 0, 0], 0.62);
      s.band([x, 0, z0], [x, 0, z1], [0, 0.55, 0], 0.5);
      s.band([up, h, z0], [up, h, z1], [0, -h * 0.3, 0], 0.6);
      if (panelled) s.band([up, 0.99, z0], [up, 0.99, z1], [0, 0.45, 0], 0.4);
      for (const [z, dir] of [[z0, -1], [z1, 1]]) {
        const last = name === 'chapel' && z === z1, inner = last ? 0 : side * (DOOR_HALF + 0.15);
        s.band([up, 0, z], [up, h, z], [0, 0, dir * 1.1], 0.5); // corners
        s.band([up, 0, z], [up, h, z], [-side * 1.1, 0, 0], 0.5);
        s.band([side * w, y, z], [inner, y, z], [0, 0, dir * floor], 0.55);
        s.band([side * w, 0, z], [inner, 0, z], [0, 0.7, 0], 0.45);
        s.band([side * w, h, z], [0, h, z], [0, -h * 0.3, 0], 0.55);
      }
    }
  }
  for (const k of [-1, 1]) {
    s.under(k * 6.2, -10.8, 1.5, 5, 0.6, 0.6); // foyer stairs
    s.under(k * 6.9, -42, 1.5, 11, 0.8, 0.62); // dining tables
    for (const z of [-52.5, -56, -59.5, -63]) s.under(k * 6.75, z, 0.6, 2.6, 0.7, 0.65); // shelves
    for (let z = -70; z > -86; z -= 2.6) s.under(k * 6.9, z, 2.6, 0.6, 0.4, 0.55); // pews
    for (const z of [-71, -77, -83, -89]) s.fan(k * 5.2, 0.03, z, 1.25, 0.8); // pillars
  }
  s.under(0, -90, 3.4, 1.1, 0.7, 0.7); // altar
  return s.geometry();
}

function yardShade() {
  const s = new Shade();
  for (const g of scatter(GRAVES)) s.fan(g.x, 0.03, g.z, 0.95 * g.scale, 0.85, 8);
  for (const t of scatter(TREES)) s.fan(t.x, 0.03, t.z, 1.1 * t.scale, 0.8, 8);
  for (const k of [-1, 1]) {
    s.band([k * 1.3, 0.03, 0.12], [k * 10.7, 0.03, 0.12], [0, 0, 1.5], 0.7);
    s.band([k * 1.3, 0, 0.12], [k * 10.7, 0, 0.12], [0, 0.9, 0], 0.45);
    s.under(k * 1.9, 0.7, 0.7, 0.7, 0.55, 0.7);
  }
  return s.geometry();
}

export function buildContact() {
  const indoors = new THREE.Mesh(indoorShade(), shade()), yard = new THREE.Mesh(yardShade(), shade());
  indoors.renderOrder = yard.renderOrder = 1;
  return { indoors, yard };
}

const SIZE: Record<Enemy['type'], number> = { shambler: 0.62, thrower: 0.62, civilian: 0.55, crawler: 0.85, boss: 1.25 };
const MAX = 16;

/** Soft shadows that keep every figure on the floor, all in one instanced draw. */
export class Blobs {
  readonly mesh: THREE.InstancedMesh;
  private m = new THREE.Matrix4();
  constructor() {
    const s = new Shade();
    s.fan(0, 0, 0, 1, 0.75, 16);
    this.mesh = new THREE.InstancedMesh(s.geometry(), shade(), MAX);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
  }
  update(enemies: Enemy[]) {
    const n = Math.min(MAX, enemies.length);
    // With nobody around, one zero-size blob keeps the shader warm for the first enemy.
    this.mesh.count = Math.max(1, n);
    if (!n) this.mesh.setMatrixAt(0, this.m.makeScale(0, 0, 0));
    for (let i = 0; i < n; i++) {
      const e = enemies[i];
      let k = 1;
      if (e.state === 'enter') k = e.enter === 'rise' ? Math.min(1, e.t / 1.5) : e.enter === 'drop' ? 0.3 + 0.7 * Math.min(1, e.t / 0.7) : 1;
      if (e.state === 'dying') k = Math.max(0.01, 1.3 - e.t / (e.type === 'boss' ? 2.4 : 0.9));
      this.mesh.setMatrixAt(i, this.m.makeScale(SIZE[e.type] * k, 1, SIZE[e.type] * k).setPosition(e.x, 0.04, e.z));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
