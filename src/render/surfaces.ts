import * as THREE from 'three';
import { random } from './scatter';

const rnd = random(7);

type Name = 'limestone' | 'oak' | 'steel' | 'dirt' | 'headstone' | 'damask' | 'grass';
/** Surfaces with the same dull finish all over, which need no roughness map. */
const EVEN = new Set<Name>(['headstone', 'grass']);
const loader = new THREE.TextureLoader();
const cache = new Map<string, THREE.Texture>();

export function load(file: string, color = false) {
  let t = cache.get(file);
  if (!t) {
    t = loader.load(new URL(`textures/${file}.webp`, document.baseURI).href);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    if (color) t.colorSpace = THREE.SRGBColorSpace;
    cache.set(file, t);
  }
  return t;
}

/**
 * A baked surface (see scripts/textures.py). `tile` is the size in metres that one repeat covers;
 * the world builder maps it by real position, so it keeps its scale on every shape.
 */
export function surface(name: Name, tile: number, tint = 0xffffff, o: THREE.MeshStandardMaterialParameters = {}) {
  const m = new THREE.MeshStandardMaterial({
    map: load(`${name}_color`, true), normalMap: load(`${name}_normal`), ...(EVEN.has(name) ? { roughness: 0.93 } : { roughnessMap: load(`${name}_rough`) }), color: tint, ...o,
  });
  m.userData.tile = tile;
  return m;
}

/** Fades a strip out towards ragged edges, so the path has no ruler-straight border. */
export function raggedEdges() {
  const cv = document.createElement('canvas');
  cv.width = 128; cv.height = 256;
  const c = cv.getContext('2d')!, a = [1, 2, 5].map(() => rnd() * 6.3), b = [1, 2, 5].map(() => rnd() * 6.3);
  const wob = (p: number[], y: number) => [1, 2, 5].reduce((s, f, i) => s + (Math.sin((y / 256) * f * 2 * Math.PI + p[i]) * 4) / (i + 1), 0);
  for (let y = 0; y < 256; y++) {
    const l = 12 + wob(a, y), r = 116 + wob(b, y), g = c.createLinearGradient(l - 6, 0, r + 6, 0), k = 14 / (r - l + 12);
    g.addColorStop(0, '#000'); g.addColorStop(k, '#fff'); g.addColorStop(1 - k, '#fff'); g.addColorStop(1, '#000');
    c.fillStyle = g;
    c.fillRect(0, y, 128, 1);
  }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.offset.x = 0.5;
  return t;
}

/**
 * Replaces a triangle list's UVs with its position in metres over `tile`, seen from the side it faces.
 * Low, long shapes such as beams and seats are turned, so boards run along them instead of across.
 */
export function mapByPosition(g: THREE.BufferGeometry, tile: number) {
  const p = g.getAttribute('position'), uv = g.getAttribute('uv');
  const [a, b, c, n] = [0, 1, 2, 3].map(() => new THREE.Vector3());
  g.computeBoundingBox();
  const size = g.boundingBox!.getSize(new THREE.Vector3());
  const beam = size.y < 0.5 && Math.max(size.x, size.z) > size.y * 2, across = beam && size.x > size.z;
  const set = (i: number, u: number, v: number, turn: boolean) => uv.setXY(i, (turn ? v : u) / tile, (turn ? u : v) / tile);
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    n.crossVectors(b.clone().sub(a), c.clone().sub(a));
    const x = Math.abs(n.x), y = Math.abs(n.y), z = Math.abs(n.z);
    [a, b, c].forEach((v, k) => {
      if (y >= x && y >= z) set(i + k, v.x, -v.z, across);
      else if (x >= z) set(i + k, v.z, v.y, beam);
      else set(i + k, v.x, v.y, beam);
    });
  }
}
