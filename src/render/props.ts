import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GRAVES, TREES, scatter, type Prop } from './scatter';
import { rnd } from './textures';

/** One base tree: a trunk with three levels of bare branches, as a single geometry. */
function treeModel() {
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

/** One base gravestone: a round-topped slab on a plinth. */
function graveModel() {
  const s = new THREE.Shape();
  s.moveTo(-0.34, 0).lineTo(-0.34, 0.8).absarc(0, 0.8, 0.34, Math.PI, 0, true).lineTo(0.34, 0);
  const slab = new THREE.ExtrudeGeometry(s, { depth: 0.16, bevelEnabled: false, curveSegments: 5 }).translate(0, 0.1, -0.08);
  return mergeGeometries([slab, new THREE.BoxGeometry(0.9, 0.16, 0.36).toNonIndexed().translate(0, 0.08, 0)]);
}

/** Every copy of a model in one instanced draw call. */
function instanced(model: THREE.BufferGeometry, color: number, props: Prop[], shadows: boolean) {
  const mesh = new THREE.InstancedMesh(model, new THREE.MeshStandardMaterial({ color, roughness: 0.95, flatShading: true }), props.length);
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

export function buildProps() {
  return new THREE.Group().add(
    instanced(treeModel(), 0x2a211b, scatter(TREES), false),
    instanced(graveModel(), 0x747c7e, scatter(GRAVES), true),
  );
}
