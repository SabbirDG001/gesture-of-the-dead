import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { load } from './surfaces';
import type { Halos } from './atmosphere';
import type { Enemy } from '../game/game';

const std = (color: number, o: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.85, flatShading: true, ...o });
const SKIN = [0x7f8a5e, 0x8c8870, 0x6d7d6a, 0x93806a];
const CLOTH = [0x3a4654, 0x5c3a2c, 0x45503a, 0x574a5c, 0x6a5f48];
const GORE = std(0x3a0f0d), RIB = std(0x8a7a5c), BONE = std(0xcabf9c), STEEL = std(0x9aa3a8, { metalness: 0.7, roughness: 0.35 }), HAFT = std(0x4a2f1b);

/** Roughs up a shape so nothing looks like a clean primitive. */
function rough(g: THREE.BufferGeometry, amount: number, seed: number) {
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const n = (k: number) => { const v = Math.sin(p.getX(i) * 91 + p.getY(i) * 57 + p.getZ(i) * 33 + seed + k) * 4375.5; return (v - Math.floor(v) - 0.5) * amount; };
    p.setXYZ(i, p.getX(i) + n(1), p.getY(i) + n(2), p.getZ(i) + n(3));
  }
  g.computeVertexNormals();
  return g;
}

type Worn = 'cloth' | 'skin' | undefined;
const worn = (color: number, kind: Worn, amount: number) => { const m = std(color); m.userData = { worn: kind, amount }; return m; };

/** Maps a shape onto the cloth or skin half of the wear sheet at a steady scale, and notes how worn it is. */
function wrap(g: THREE.BufferGeometry, m: THREE.Material) {
  const { worn: kind, amount = 0 } = m.userData as { worn?: Worn; amount?: number }, uv = g.getAttribute('uv');
  g.computeBoundingBox();
  const s = g.boundingBox!.getSize(new THREE.Vector3()), around = Math.max(1, Math.round((Math.max(s.x, s.z) * 3.1) / 0.7)), up = Math.min(1, s.y / 0.7);
  const wear = new Float32Array(uv.count * 3), slide = Math.abs(Math.sin(s.x * 91 + s.y * 37));
  for (let i = 0; i < uv.count; i++) wear.set([uv.getX(i) * around + slide, (kind === 'cloth' ? 0.505 : 0.005) + uv.getY(i) * up * 0.49, kind ? amount : 0], i * 3);
  g.setAttribute('wear', new THREE.BufferAttribute(wear, 3));
  g.deleteAttribute('uv');
}

/** Worn cloth and skin, plus a thin cold edge of light so figures separate from dark rooms. */
function rimLit(m: THREE.MeshStandardMaterial) {
  m.onBeforeCompile = s => {
    s.uniforms.wearMap = { value: load('wear') };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 wear; varying vec3 vWear;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWear = wear;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D wearMap; varying vec3 vWear;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(vec3(1.0), texture2D(wearMap, vWear.xy).rgb * 2.0, vWear.z);')
      .replace('#include <opaque_fragment>', `
      float rim = 1.0 - saturate(dot(normal, normalize(vViewPosition)));
      outgoingLight += vec3(0.30, 0.46, 0.52) * rim * rim * rim * (0.55 + 0.45 * normal.y);
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'rim';
  return m;
}

/**
 * Merges the shapes hanging directly on one joint into a single mesh, with their colors baked in.
 * Joints still move freely, and each merged mesh still says which enemy and which part it is.
 */
function bake(joint: THREE.Object3D, skin: THREE.Material, keep: Set<THREE.Material>) {
  const groups = new Map<THREE.Material, THREE.Mesh[]>();
  for (const o of [...joint.children]) {
    if (!(o instanceof THREE.Mesh)) { if (!(o instanceof THREE.Sprite)) bake(o, skin, keep); continue; }
    const m = keep.has(o.material) ? o.material : skin;
    groups.set(m, [...(groups.get(m) ?? []), o]);
  }
  for (const [m, list] of groups) {
    const parts = list.map(o => {
      o.updateMatrix();
      const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrix);
      const c = (o.material as THREE.MeshStandardMaterial).color, n = g.getAttribute('position').count, col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) c.toArray(col, i * 3);
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      wrap(g, o.material as THREE.Material);
      o.geometry.dispose();
      o.removeFromParent();
      return g;
    });
    const mesh = new THREE.Mesh(mergeGeometries(parts), m);
    mesh.castShadow = !(m instanceof THREE.MeshBasicMaterial);
    mesh.userData = list[0].userData;
    joint.add(mesh);
  }
}

const HIPS = 0.88, LOOKS = 6;
// Stand-ins inside the shared models; each actor swaps the first two for its own.
const SKIN_SLOT = std(0xffffff), EYES = new THREE.MeshBasicMaterial();
const GLOW = std(0xe8d9a8, { emissive: 0xff5a14, emissiveIntensity: 0.7 });
const models = new Map<string, THREE.Group>();

/** The baked, posable model for a kind of figure; `id` picks one of its looks. Built once, then shared. */
function model(type: Enemy['type'], id: number) {
  const key = `${type}${id}`;
  let body = models.get(key);
  if (!body) models.set(key, (body = build(type, id)));
  return body;
}

function build(type: Enemy['type'], id: number) {
  const boss = type === 'boss', civ = type === 'civilian';
  const body = new THREE.Group(), head = new THREE.Group(), jaw = new THREE.Group();
  let armR = new THREE.Group();
  head.name = 'head';
  jaw.name = 'jaw';
  const skin = worn(civ ? [0xd9a57f, 0x9a6844, 0xe0b792][id % 3] : boss ? 0x6a6a5c : SKIN[id % SKIN.length], 'skin', civ ? 0.25 : 1);
  const cloth = worn(civ ? [0xe8e2cf, 0xe9c25a, 0x8fc4d6][id % 3] : boss ? 0x1d2023 : CLOTH[id % CLOTH.length], 'cloth', civ ? 0.3 : 1);
  const pants = worn(civ ? 0x3c4a66 : boss ? 0x15171a : [0x2a2c30, 0x3a3226, 0x26302c][id % 3], 'cloth', civ ? 0.3 : 1);
  const part = (parent: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, hit: 'head' | 'body' = 'body') => {
    const o = new THREE.Mesh(g, m);
    o.position.set(x, y, z);
    o.castShadow = true;
    o.userData = { part: hit };
    parent.add(o);
    return o;
  };
  const R = civ ? 0.012 : 0.05;
  body.position.y = HIPS;
  // Torso, facing +z
  const torso = part(body, rough(new THREE.CylinderGeometry(0.25, 0.19, 0.62, 8, 3), R, id), cloth, 0, 0.32, 0);
  torso.scale.z = 0.68;
  if (boss) part(body, rough(new THREE.CylinderGeometry(0.2, 0.42, 0.9, 9, 2, true), 0.06, id), cloth, 0, -0.3, 0);
  if (!civ) {
    part(body, rough(new THREE.IcosahedronGeometry(0.1, 0), 0.05, id), GORE, id % 2 ? 0.08 : -0.09, 0.3, 0.13);
    for (let i = 0; i < 3; i++) part(body, new THREE.BoxGeometry(0.09, 0.011, 0.02), RIB, id % 2 ? 0.08 : -0.09, 0.265 + i * 0.035, 0.195).rotation.z = 0.25;
  }
  part(body, new THREE.CylinderGeometry(0.06, 0.08, 0.14, 6), skin, 0, 0.67, 0.01);
  // Head
  head.position.set(0, 0.74, 0.02);
  body.add(head);
  const headMat = boss ? GLOW : skin;
  const skull = part(head, rough(new THREE.IcosahedronGeometry(0.155, 2), R * 0.4, id), headMat, 0, 0.13, 0, 'head');
  skull.scale.set(0.9, 1.12, 1);
  head.add(jaw);
  part(jaw, new THREE.BoxGeometry(0.15, 0.06, 0.13), headMat, 0, 0, 0.05, 'head');
  for (const s of [-1, 1]) {
    if (!civ) part(head, new THREE.SphereGeometry(0.042, 6, 5), std(0x0c0906), s * 0.058, 0.15, 0.125, 'head');
    part(head, new THREE.SphereGeometry(civ ? 0.018 : boss ? 0.03 : 0.02, 6, 5), EYES, s * 0.058, 0.15, 0.158, 'head');
  }
  if (civ || id % 3) part(head, rough(new THREE.SphereGeometry(0.165, 8, 5, 0, 7, 0, 1.3), 0.02, id), std([0x2a1a10, 0x59351a, 0x15120f][id % 3]), 0, 0.17, -0.025, 'head');
  if (boss) {
    part(head, new THREE.CylinderGeometry(0.34, 0.36, 0.025, 12), cloth, 0, 0.27, 0, 'head');
    part(head, new THREE.CylinderGeometry(0.15, 0.17, 0.26, 10), cloth, 0, 0.4, 0, 'head');
  }
  // Limbs hang from pivots
  for (const s of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(s * 0.28, 0.56, 0);
    body.add(arm);
    part(arm, rough(new THREE.CylinderGeometry(0.065, 0.055, 0.32, 6), R * 0.5, id), cloth, 0, -0.14, 0);
    part(arm, new THREE.CylinderGeometry(0.045, 0.035, 0.3, 6), skin, 0, -0.42, 0);
    part(arm, rough(new THREE.BoxGeometry(0.09, 0.13, 0.05), 0.02, id), skin, 0, -0.62, 0);
    if (!civ) for (let i = -1; i < 2; i++) part(arm, new THREE.ConeGeometry(0.013, 0.09, 4), BONE, i * 0.032, -0.72, 0).rotation.x = Math.PI;
    arm.name = s < 0 ? 'armL' : 'armR';
    if (s > 0) armR = arm;
    const leg = new THREE.Group();
    leg.position.set(s * 0.11, 0, 0);
    body.add(leg);
    part(leg, rough(new THREE.CylinderGeometry(0.095, 0.065, 0.46, 6), R * 0.5, id), pants, 0, -0.22, 0);
    part(leg, new THREE.CylinderGeometry(0.062, 0.05, 0.4, 6), id % 2 || civ ? pants : skin, 0, -0.62, 0);
    part(leg, new THREE.BoxGeometry(0.1, 0.07, 0.24), std(0x15110e), 0, -0.84, 0.05);
    leg.name = s < 0 ? 'legL' : 'legR';
  }
  if (type === 'thrower') armR.add(hatchet(0.0, -0.66));
  if (boss) {
    part(armR, new THREE.CylinderGeometry(0.025, 0.025, 1.5, 6), HAFT, 0, -0.6, 0.25).rotation.x = Math.PI / 2;
    part(armR, new THREE.BoxGeometry(0.24, 0.03, 0.36), STEEL, 0, -0.6, 1.1);
  }
  bake(body, SKIN_SLOT, new Set<THREE.Material>([EYES, GLOW]));
  return body;
}

/** Builds every model ahead of time, so none is made in the middle of a fight. */
export function prepareModels() {
  for (const type of ['shambler', 'crawler', 'thrower', 'civilian'] as const) for (let i = 0; i < LOOKS; i++) model(type, i);
  model('boss', 0);
}

const AT = new THREE.Vector3();

export class Actor {
  readonly root = new THREE.Group();
  private body: THREE.Group;
  private head: THREE.Object3D;
  private jaw: THREE.Object3D;
  private arms: THREE.Object3D[];
  private legs: THREE.Object3D[];
  private skin = rimLit(std(0xffffff, { vertexColors: true }));
  private eyes = new THREE.MeshBasicMaterial();
  private flash = 0;
  private phase: number;
  private hips = HIPS;

  constructor(readonly e: Enemy) {
    const { id, type } = e;
    this.phase = id * 1.7;
    this.body = model(type, type === 'boss' ? 0 : id % LOOKS).clone();
    this.root.add(this.body);
    const joint = (name: string) => this.body.getObjectByName(name)!;
    this.head = joint('head');
    this.jaw = joint('jaw');
    this.arms = [joint('armL'), joint('armR')];
    this.legs = [joint('legL'), joint('legR')];
    this.body.traverse(o => {
      if (!(o instanceof THREE.Mesh)) return;
      o.userData.id = id;
      if (o.material === SKIN_SLOT) o.material = this.skin;
      if (o.material === EYES) o.material = this.eyes;
    });
    if (type === 'civilian') this.root.add(helpSign());
    this.root.scale.setScalar(type === 'boss' ? 1.75 : 1 + ((id * 13) % 10) / 80);
  }

  hit() { this.flash = 1; }

  /** Adds the shine of the eyes (and the boss's lantern head). It turns red and larger as a blow comes. */
  shine(halos: Halos) {
    const { e } = this;
    if (e.type === 'civilian' || !this.head.visible) return;
    const boss = e.type === 'boss', angry = e.state === 'windup', k = e.state === 'dying' ? Math.max(0, 1 - e.t / 0.6) : 1;
    if (!k) return;
    this.root.updateWorldMatrix(false, true);
    const size = (angry ? 0.36 : 0.19) * (boss ? 1.8 : 1);
    for (const s of [-1, 1]) halos.add(this.head.localToWorld(AT.set(s * 0.058, 0.15, 0.17)), size, size, angry ? 0xe02a10 : 0x8c5e18, 0, k);
    if (boss) halos.add(this.head.localToWorld(AT.set(0, 0.13, 0)), 1.7, 1.7, 0x54280c, 1, k);
  }

  update(dt: number, time: number, cam: THREE.Vector3) {
    const { e } = this, t = time + this.phase, s = Math.sin;
    this.root.position.set(e.x, 0, e.z);
    if (e.state !== 'dying') this.root.rotation.y = e.type === 'civilian' && e.state !== 'enter'
      ? Math.atan2(cam.x - e.x, cam.z - e.z) + s(t * 3) * 0.15 : Math.atan2(cam.x - e.x, cam.z - e.z);
    this.flash = Math.max(0, this.flash - dt * 7);
    this.skin.emissive.setRGB(this.flash * 0.9, this.flash * 0.35, this.flash * 0.2);
    const [aL, aR] = this.arms, [lL, lR] = this.legs, b = this.body;
    let y = this.hips, lean = 0.12, swing = 0, armL = -1.25 + s(t * 2) * 0.15, armR = -1.05 + s(t * 2.3 + 1) * 0.18;

    if (e.type === 'crawler') {
      // On all fours, scuttling.
      y = 0.42; lean = 1.25;
      const k = e.state === 'advance' ? 11 : 3;
      armL = -1.5 + s(t * k) * 0.6; armR = -1.5 - s(t * k) * 0.6;
      lL.rotation.x = -0.9 - s(t * k) * 0.5; lR.rotation.x = -0.9 + s(t * k) * 0.5;
      this.head.rotation.x = -1.05;
    } else {
      const run = e.type === 'civilian';
      swing = e.state === 'advance' && e.type !== 'thrower' ? s(t * (run ? 10 : 4.4)) * (run ? 0.8 : 0.42) : 0;
      lL.rotation.x = swing; lR.rotation.x = -swing;
      b.rotation.z = run ? 0 : s(t * 2.2) * 0.07;
      this.head.rotation.set(run ? 0 : 0.1, 0, run ? 0 : s(t * 1.3) * 0.22);
      if (run) { armL = -2.7 + s(t * 9) * 0.3; armR = -2.7 - s(t * 9) * 0.3; lean = 0.1; }
      if (e.type === 'thrower') { armL = -0.2; armR = -0.35 + s(t * 2) * 0.1; }
    }
    if (e.state === 'windup') {
      const k = Math.min(1, e.t / 0.9), snap = Math.max(0, (e.t - 0.9) / 0.2);
      armR = -1 - 2 * k + snap * 2.4;
      if (e.type !== 'thrower') armL = -1 - 1.8 * k + snap * 2.2;
      lean += -0.25 * k + snap * 0.6;
      if (e.type === 'crawler') { y += 0.5 * k; lean = 1.25 - 0.8 * k + snap * 0.4; }
    }
    if (e.state === 'stagger') { lean = -0.4 * Math.cos(Math.min(1, e.t / 0.45) * 1.57); armL = armR = -0.5; }
    this.jaw.position.y = -0.005 - (e.type === 'civilian' ? 0 : 0.03 + 0.025 * s(t * 5)) - (e.state === 'windup' ? 0.05 : 0);
    this.eyes.color.setHex(e.type === 'civilian' ? 0x1a1410 : e.state === 'windup' ? 0xff2a12 : 0xffd24a);

    if (e.state === 'enter') {
      const k = e.t;
      if (e.enter === 'rise') { y -= 1.9 * (1 - Math.min(1, k / 1.5)); armL = armR = -2.6; }
      if (e.enter === 'drop') y += 4.5 * Math.pow(1 - Math.min(1, k / 0.7), 2);
    }
    if (e.state === 'dying') {
      const k = Math.min(1, e.t / 0.55), fall = 1 - (1 - k) * (1 - k), end = e.type === 'boss' ? 3 : 1.1;
      if (e.type === 'crawler') { y = 0.42 - 0.2 * fall; lean = 1.25; b.rotation.z = fall * 1.4; }
      else { lean = -1.5 * fall; y = this.hips * (1 - fall) + 0.2 * fall; armL = armR = -2.4 * fall; }
      this.head.visible = !(e.headshot && e.type !== 'boss');
      y -= Math.max(0, (e.t - end + 0.35) / 0.35) * 0.6;
    }
    b.position.y = y + Math.abs(swing) * 0.05;
    b.rotation.x = lean;
    aL.rotation.x = armL; aR.rotation.x = armR;
    aL.rotation.z = -0.08; aR.rotation.z = 0.08;
  }

  /** Shapes are shared between actors, so only this one's own materials go. */
  dispose() {
    this.root.removeFromParent();
    this.skin.dispose();
    this.eyes.dispose();
  }
}

export function hatchet(x = 0, y = 0) {
  const g = new THREE.Group();
  const haft = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.5, 6), HAFT);
  haft.rotation.x = Math.PI / 2;
  haft.position.z = 0.15;
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.2, 0.15), STEEL);
  blade.position.set(0, -0.06, 0.36);
  g.add(haft, blade);
  g.position.set(x, y, 0);
  return g;
}

function helpSign() {
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 96;
  const c = cv.getContext('2d')!;
  c.font = '700 72px "Barlow Condensed", sans-serif';
  c.textAlign = 'center';
  c.lineWidth = 10; c.strokeStyle = '#0b0d10'; c.fillStyle = '#9ee0ea';
  c.strokeText('HELP!', 128, 72); c.fillText('HELP!', 128, 72);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), depthTest: false }));
  sp.scale.set(0.8, 0.3, 1);
  sp.position.y = 2.15;
  return sp;
}
