import * as THREE from 'three';
import { DOOR_HALF, ZONES } from '../game/level';
import { earth, planks, rnd, stone, wallpaper } from './textures';

const DOOR_H = 3;
const mat = (color: number, o: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.9, flatShading: true, ...o });
const WOOD = mat(0x3a2416), DARK = mat(0x17110d), IRON = mat(0x20242a, { roughness: 0.5, metalness: 0.6 }), GRAVE = mat(0x5a6062);
const FLAME = new THREE.MeshBasicMaterial({ color: 0xffb14a });
const MOONGLASS = new THREE.MeshBasicMaterial({ color: 0x4d7f8f });

export interface World { group: THREE.Group; candles: THREE.Vector3[] }

/** Builds the grounds and the mansion. Furniture stays near the walls, clear of every fight. */
export function buildWorld(): World {
  const group = new THREE.Group();
  const candles: THREE.Vector3[] = [];
  const add = (geo: THREE.BufferGeometry, m: THREE.Material | THREE.Material[], x: number, y: number, z: number, ry = 0) => {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    o.rotation.y = ry;
    o.castShadow = o.receiveShadow = true;
    group.add(o);
    return o;
  };
  const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, ry = 0) =>
    add(new THREE.BoxGeometry(w, h, d), m, x, y, z, ry);
  const candle = (x: number, y: number, z: number) => {
    add(new THREE.CylinderGeometry(0.04, 0.05, 0.2, 6), mat(0xd8cba8), x, y, z);
    add(new THREE.ConeGeometry(0.035, 0.13, 5), FLAME, x, y + 0.17, z).castShadow = false;
    candles.push(new THREE.Vector3(x, y + 0.3, z));
  };
  const sconce = (x: number, y: number, z: number, side: number) => {
    box(0.25, 0.06, 0.12, IRON, x - side * 0.14, y - 0.12, z);
    candle(x - side * 0.22, y, z);
  };
  const window_ = (x: number, z: number, w: number, h: number, y: number) => {
    const g = add(new THREE.PlaneGeometry(w, h), MOONGLASS, x, y, z, x < 0 ? Math.PI / 2 : -Math.PI / 2);
    g.castShadow = false;
    const s = Math.sign(x);
    for (const k of [-1, 0, 1]) box(0.08, h, 0.07, DARK, x - s * 0.04, y, z + (k * w) / 2);
    for (const k of [-0.5, 0, 0.5]) box(0.08, 0.07, w, DARK, x - s * 0.04, y + k * h, z);
  };

  const looks: Record<string, { wall: () => THREE.Texture; floor: () => THREE.Texture; trim: boolean }> = {
    foyer: { wall: () => wallpaper('#4d2020', '#693030', 5, 2), floor: () => planks([92, 60, 36], 4, 4), trim: true },
    corridor: { wall: () => wallpaper('#2c3a35', '#3f5249', 9, 1.5), floor: () => planks([74, 50, 32], 2, 8), trim: true },
    dining: { wall: () => wallpaper('#3b2e1c', '#5a4728', 5, 2), floor: () => planks([84, 52, 30], 5, 5), trim: true },
    library: { wall: () => wallpaper('#22303c', '#334757', 5, 2), floor: () => planks([66, 42, 28], 4, 5), trim: true },
    chapel: { wall: () => stone([92, 92, 98], 5, 3), floor: () => stone([70, 72, 78], 5, 7), trim: false },
  };

  // Rooms
  for (const zone of ZONES) {
    if (!zone.height) continue;
    const { halfWidth: w, from, to, height: h } = zone, len = from - to, mid = (from + to) / 2, look = looks[zone.name];
    const wall = new THREE.MeshStandardMaterial({ map: look.wall(), roughness: 0.95 });
    const plane = (pw: number, ph: number, m: THREE.Material, x: number, y: number, z: number, rx: number, ry: number) => {
      const p = add(new THREE.PlaneGeometry(pw, ph), m, x, y, z);
      p.rotation.set(rx, ry, 0);
      p.castShadow = false;
    };
    plane(w * 2, len, new THREE.MeshStandardMaterial({ map: look.floor(), roughness: 0.75 }), 0, 0, mid, -Math.PI / 2, 0);
    plane(w * 2, len, mat(0x14100d), 0, h, mid, Math.PI / 2, 0);
    plane(len, h, wall, -w, h / 2, mid, 0, Math.PI / 2);
    plane(len, h, wall, w, h / 2, mid, 0, -Math.PI / 2);
    // End walls, with a doorway in all but the last.
    const last = zone === ZONES[ZONES.length - 1];
    const end = (z: number, open: boolean) => {
      if (!open) { box(w * 2, h, 0.3, wall, 0, h / 2, z); return; }
      const side = w - DOOR_HALF;
      for (const s of [-1, 1]) {
        box(side, h, 0.2, wall, s * (DOOR_HALF + side / 2), h / 2, z);
        box(0.2, DOOR_H + 0.1, 0.36, WOOD, s * DOOR_HALF, DOOR_H / 2, z);
      }
      box(DOOR_HALF * 2, h - DOOR_H, 0.2, wall, 0, DOOR_H + (h - DOOR_H) / 2, z);
      box(DOOR_HALF * 2 + 0.5, 0.25, 0.4, WOOD, 0, DOOR_H + 0.08, z);
    };
    end(from - 0.12, true);
    end(to + 0.12, !last);
    if (look.trim) for (const s of [-1, 1]) {
      box(0.08, 1, len, WOOD, s * (w - 0.04), 0.5, mid);
      box(0.12, 0.1, len, DARK, s * (w - 0.06), 1.05, mid);
      box(0.16, 0.18, len, DARK, s * (w - 0.08), h - 0.09, mid);
    }
    for (let z = from - 3; z > to + 1; z -= zone.name === 'corridor' ? 5 : 4.5) for (const s of [-1, 1]) sconce(s * w, 2.1, z, s);
  }

  // Grounds
  const ground = add(new THREE.PlaneGeometry(80, 60), new THREE.MeshStandardMaterial({ map: earth(14, 10), roughness: 1 }), 0, 0, 30);
  ground.rotation.x = -Math.PI / 2;
  const path = add(new THREE.PlaneGeometry(2.4, 24), new THREE.MeshStandardMaterial({ map: stone([80, 78, 74], 1, 8), roughness: 1 }), 0, 0.02, 12);
  path.rotation.x = -Math.PI / 2;
  const facade = new THREE.MeshStandardMaterial({ map: stone([70, 74, 82], 6, 5), roughness: 1 });
  for (const s of [-1, 1]) {
    box(12, 11, 0.4, facade, s * (DOOR_HALF + 6), 5.5, -0.1);
    box(4.5, 15, 3, facade, s * 13, 7.5, -0.5);
    add(new THREE.ConeGeometry(3.9, 5.5, 4), DARK, s * 13, 17.6, -0.5, Math.PI / 4);
    box(0.7, 4.4, 0.7, GRAVE, s * 1.9, 2.2, 0.7);
    for (const x of [4.6, 8.4]) for (const y of [2.6, 7]) {
      const lit = (x > 6) === (y > 4);
      const g = add(new THREE.PlaneGeometry(1.4, 2.4), lit ? new THREE.MeshBasicMaterial({ color: 0xb8702a }) : DARK, s * x, y, 0.13);
      g.castShadow = false;
      box(0.1, 2.4, 0.08, DARK, s * x, y, 0.16);
      box(1.4, 0.1, 0.08, DARK, s * x, y, 0.16);
    }
    candle(s * 1.9, 4.5, 0.7);
  }
  box(DOOR_HALF * 2, 8, 0.4, facade, 0, DOOR_H + 4, -0.1);
  box(5.4, 0.4, 1.6, GRAVE, 0, 4.6, 0.5);
  const roof = add(new THREE.ConeGeometry(12, 6, 4), DARK, 0, 14, -5, Math.PI / 4);
  roof.scale.set(1.3, 1, 0.8);
  const moon = add(new THREE.CircleGeometry(5, 32), new THREE.MeshBasicMaterial({ color: 0xd9e6dc, fog: false }), -26, 32, -60);
  moon.castShadow = false;
  // Graves flank the path; the dead rise between them.
  for (let i = 0; i < 26; i++) {
    const s = i % 2 ? 1 : -1, x = s * (4.6 + rnd() * 6.5), z = 2.5 + rnd() * 15;
    const g = i % 3 ? new THREE.BoxGeometry(0.7, 1 + rnd() * 0.5, 0.18) : new THREE.CylinderGeometry(0.4, 0.4, 0.2, 9);
    const o = add(g, GRAVE, x, i % 3 ? 0.45 : 0.55, z, (rnd() - 0.5) * 0.7);
    o.rotation.z = (rnd() - 0.5) * 0.35;
    if (!(i % 3)) o.rotation.x = Math.PI / 2;
  }
  // Dead trees
  for (const [x, z] of [[-9, 4], [9.5, 6], [-11, 12], [11, 14], [-7.5, 17], [16, 3]]) {
    const tree = new THREE.Group();
    const limb = (parent: THREE.Object3D, len: number, r: number, depth: number) => {
      const seg = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.6, r, len, 5), DARK);
      seg.position.y = len / 2;
      seg.castShadow = true;
      parent.add(seg);
      if (depth) for (let i = 0; i < 3; i++) {
        const b = new THREE.Group();
        b.position.y = len * (0.6 + 0.4 * rnd());
        b.rotation.set((rnd() - 0.5) * 1.6, rnd() * 6, 0.4 + rnd() * 0.7);
        parent.add(b);
        limb(b, len * 0.62, r * 0.55, depth - 1);
      }
    };
    limb(tree, 3 + rnd(), 0.26, 3);
    tree.position.set(x, 0, z);
    group.add(tree);
  }
  for (const s of [-1, 1]) for (let z = 1; z < 20; z += 0.6) box(0.05, 2.2, 0.05, IRON, s * 12, 1.1, z);

  // Foyer: staircases along the walls, chandelier
  for (const s of [-1, 1]) for (let i = 0; i < 9; i++) box(1.5, 0.3 * (i + 1), 0.55, WOOD, s * 6.2, 0.15 * (i + 1), -8.6 - i * 0.55);
  const chandelier = (x: number, y: number, z: number, r: number) => {
    const ring = add(new THREE.TorusGeometry(r, 0.05, 5, 12), IRON, x, y, z);
    ring.rotation.x = Math.PI / 2;
    box(0.04, 3, 0.04, IRON, x, y + 1.5, z);
    for (let i = 0; i < 6; i++) add(new THREE.ConeGeometry(0.05, 0.2, 5), FLAME, x + Math.cos(i * 1.047) * r, y + 0.15, z + Math.sin(i * 1.047) * r);
    candles.push(new THREE.Vector3(x, y - 0.2, z));
  };
  chandelier(0, 4.2, -7, 1.1);
  // Corridor: portraits and a runner
  for (let i = 0; i < 6; i++) {
    const s = i % 2 ? 1 : -1, z = -15.6 - i * 3.1;
    box(0.08, 1.2, 0.9, mat(0x8a6a2c), s * 2.24, 2, z);
    box(0.1, 1, 0.7, mat([0x2b2320, 0x39302a, 0x1d2622][i % 3]), s * 2.22, 2, z);
    add(new THREE.SphereGeometry(0.17, 7, 6), mat(0x8c7f68), s * 2.18, 2.1, z).scale.x = 0.25;
  }
  const rug = (w: number, len: number, z: number, color: number) => {
    const r = add(new THREE.PlaneGeometry(w, len), mat(color, { flatShading: false }), 0, 0.015, z);
    r.rotation.x = -Math.PI / 2;
  };
  rug(1.7, 19, -24, 0x5a1717);
  rug(3, 11, -7, 0x4a1420);
  // Dining: tables against both walls
  for (const s of [-1, 1]) {
    box(1.5, 0.12, 11, WOOD, s * 6.9, 0.95, -42);
    for (const z of [-37, -42, -47]) { box(1.2, 0.9, 0.2, DARK, s * 6.9, 0.45, z); candle(s * 6.7, 1.12, z + 0.6); }
    for (let z = -37.5; z > -47; z -= 1.3) {
      add(new THREE.CylinderGeometry(0.2, 0.16, 0.03, 9), mat(0x9a9484), s * 6.5, 1.03, z);
      if (rnd() > 0.5) box(0.5, 1.2, 0.08, WOOD, s * 5.8, 0.6, z, (rnd() - 0.5) * 2 + Math.PI / 2);
    }
    for (const z of [-39.5, -44.5]) window_(s * 7.93, z, 1.7, 2.4, 3.1);
  }
  chandelier(0, 3.7, -42, 1.4);
  // Library: shelves of books
  const books = [0x5b1f1c, 0x26402f, 0x2a3350, 0x6b5426, 0x3d2440];
  for (const s of [-1, 1]) for (const z of [-52.5, -56, -59.5, -63]) {
    box(0.6, 4, 2.6, DARK, s * 6.75, 2, z);
    for (let y = 0; y < 5; y++) {
      let bz = z - 1.15;
      while (bz < z + 1.1) {
        const t = 0.08 + rnd() * 0.13, h = 0.4 + rnd() * 0.2;
        if (rnd() > 0.12) box(0.12, h, t * 0.9, mat(books[Math.floor(rnd() * 5)]), s * 6.4, 0.35 + y * 0.75 + h / 2, bz + t / 2);
        bz += t;
      }
      box(0.16, 0.05, 2.5, WOOD, s * 6.4, 0.32 + y * 0.75, z);
    }
  }
  chandelier(0, 4.2, -58, 1.1);
  // Chapel: pews, pillars, altar, rose window
  for (const s of [-1, 1]) {
    for (let z = -70; z > -86; z -= 2.6) { box(2.6, 0.1, 0.5, WOOD, s * 6.9, 0.5, z); box(2.6, 1.1, 0.1, WOOD, s * 6.9, 0.55, z + 0.25); }
    for (const z of [-71, -77, -83, -89]) {
      add(new THREE.CylinderGeometry(0.35, 0.45, 9, 8), GRAVE, s * 5.2, 4.5, z);
      window_(s * 8.93, z - 2.5, 1.5, 4, 4.6);
    }
    for (const z of [-89.5, -90.3]) candle(s * 1.3, 1.25, z);
  }
  box(3.4, 1.1, 1.1, GRAVE, 0, 0.55, -90);
  const rose = add(new THREE.CircleGeometry(1.9, 12), new THREE.MeshBasicMaterial({ color: 0x9c3424 }), 0, 5.8, -91.68);
  rose.castShadow = false;
  for (let i = 0; i < 6; i++) box(0.09, 3.9, 0.08, DARK, 0, 5.8, -91.64).rotation.z = (i * Math.PI) / 6;
  const rim = add(new THREE.TorusGeometry(1.95, 0.14, 6, 24), GRAVE, 0, 5.8, -91.64);
  rim.castShadow = false;
  return { group: mergeStatic(group), candles };
}

/** Hundreds of small boxes become one draw per material. */
function mergeStatic(src: THREE.Group) {
  src.updateMatrixWorld(true);
  const byMat = new Map<string, { m: THREE.Material; shadow: boolean; parts: THREE.BufferGeometry[] }>();
  src.traverse(o => {
    if (!(o instanceof THREE.Mesh)) return;
    const m = o.material as THREE.MeshStandardMaterial;
    const key = `${m.map ? m.uuid : `${m.type}${m.color.getHex()}${m.roughness}${m.fog}`}|${o.castShadow}`;
    const g = (o.geometry as THREE.BufferGeometry).toNonIndexed().applyMatrix4(o.matrixWorld);
    if (!byMat.has(key)) byMat.set(key, { m, shadow: o.castShadow, parts: [] });
    byMat.get(key)!.parts.push(g);
  });
  const out = new THREE.Group();
  for (const { m, shadow, parts } of byMat.values()) {
    const g = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'uv']) {
      const arrays = parts.map(p => p.getAttribute(name).array as Float32Array);
      const all = new Float32Array(arrays.reduce((n, a) => n + a.length, 0));
      let at = 0;
      for (const a of arrays) { all.set(a, at); at += a.length; }
      g.setAttribute(name, new THREE.BufferAttribute(all, name === 'uv' ? 2 : 3));
    }
    const mesh = new THREE.Mesh(g, m);
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    out.add(mesh);
  }
  return out;
}
