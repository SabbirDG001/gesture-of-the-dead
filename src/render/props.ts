import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { surface } from './surfaces';
import { GRAVES, TREES, random, scatter, type Prop } from './scatter';

/** One base tree: a trunk with three levels of bare branches, as a single geometry. */
function treeModel() {
  const rnd = random(13);
  const parts: THREE.BufferGeometry[] = [];
  const limb = (at: THREE.Matrix4, len: number, r: number, depth: number) => {
    parts.push(new THREE.CylinderGeometry(r * 0.6, r, len, depth > 1 ? 5 : 3, 1, true).translate(0, len / 2, 0).applyMatrix4(at));
    if (depth) for (let i = 0; i < 3; i++) {
      const turn = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler((rnd() - 0.5) * 1.6, rnd() * 6, 0.4 + rnd() * 0.7));
      limb(at.clone().multiply(turn.setPosition(0, len * (0.6 + 0.4 * rnd()), 0)), len * 0.62, r * 0.55, depth - 1);
    }
  };
  limb(new THREE.Matrix4(), 3.4, 0.26, 3);
  return mergeGeometries(parts);
}

/**
 * One base gravestone: a round-topped slab on a plinth. Its front and back show a whole carved face;
 * the sides borrow the plain stone beside the carving.
 */
function graveModel() {
  const s = new THREE.Shape();
  s.moveTo(-0.34, 0).lineTo(-0.34, 0.8).absarc(0, 0.8, 0.34, Math.PI, 0, true).lineTo(0.34, 0);
  const slab = new THREE.ExtrudeGeometry(s, { depth: 0.16, bevelEnabled: false, curveSegments: 5 }).translate(0, 0.1, -0.08);
  const g = mergeGeometries([slab, new THREE.BoxGeometry(0.9, 0.16, 0.36).toNonIndexed().translate(0, 0.08, 0)]);
  const p = g.getAttribute('position'), n = g.getAttribute('normal'), uv = g.getAttribute('uv');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), base = i >= slab.getAttribute('position').count;
    if (Math.abs(n.getZ(i)) > 0.5) uv.setXY(i, x + 0.5, y / 1.25);
    else if (!base) uv.setXY(i, z + 0.085, y / 1.25);
    else if (Math.abs(n.getY(i)) > 0.5) uv.setXY(i, x + 0.5, (z + 0.19) / 1.9);
    else uv.setXY(i, z + 0.5, y / 1.25);
  }
  return g;
}

/** Every copy of a model in one instanced draw call. */
function instanced(model: THREE.BufferGeometry, material: THREE.Material, props: Prop[], shadows: boolean) {
  const mesh = new THREE.InstancedMesh(model, material, props.length);
  const o = new THREE.Object3D(), tint = new THREE.Color();
  props.forEach((p, i) => {
    o.position.set(p.x, 0, p.z);
    o.rotation.y = p.turn;
    o.scale.setScalar(p.scale);
    o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix);
    mesh.setColorAt(i, tint.setRGB(p.light * (1 + p.warmth), p.light, p.light * (1 - p.warmth)));
  });
  mesh.castShadow = shadows;
  mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  return mesh;
}

/** Gives each gravestone one of the four carvings on the sheet, never the same as the stone before it. */
function carved(count: number, model: THREE.BufferGeometry) {
  const pick = random(5), cell = new Float32Array(count * 2);
  for (let i = 0, k = 0; i < count; i++) {
    k = (k + 1 + Math.floor(pick() * 3)) % 4;
    cell.set([(k % 2) / 2, k < 2 ? 0.5 : 0], i * 2);
  }
  model.setAttribute('cell', new THREE.InstancedBufferAttribute(cell, 2));
  const m = surface('headstone', 1, 0xc4ccd0, { flatShading: true });
  m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 cell;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = vNormalMapUv = uv * 0.5 + cell;');
  };
  m.customProgramCacheKey = () => 'carved';
  return m;
}

export function buildProps() {
  const graves = scatter(GRAVES), stone = graveModel();
  return new THREE.Group().add(
    instanced(treeModel(), new THREE.MeshStandardMaterial({ color: 0x2a211b, roughness: 0.95, flatShading: true }), scatter(TREES), false),
    instanced(stone, carved(graves.length, stone), graves, true),
  );
}
