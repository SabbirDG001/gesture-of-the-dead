import * as THREE from 'three';
import { random } from './scatter';

const MAX = 40;

/** A dark hole with a chipped, cracked rim. */
function holeTexture() {
  const cv = document.createElement('canvas'), s = (cv.width = cv.height = 128), c = cv.getContext('2d')!, r = random(9);
  c.translate(s / 2, s / 2);
  const blot = (size: number, rough: number, fill: string) => {
    c.beginPath();
    for (let i = 0; i < 18; i++) { const a = (i / 18) * Math.PI * 2, d = size * (1 + (r() - 0.5) * rough); c.lineTo(Math.cos(a) * d, Math.sin(a) * d); }
    c.closePath();
    c.fillStyle = fill;
    c.fill();
  };
  const soot = c.createRadialGradient(0, 0, 8, 0, 0, 60);
  soot.addColorStop(0, 'rgba(10,8,6,.75)');
  soot.addColorStop(1, 'rgba(10,8,6,0)');
  c.fillStyle = soot;
  c.fillRect(-s / 2, -s / 2, s, s);
  c.strokeStyle = 'rgba(8,7,6,.85)';
  for (let i = 0; i < 7; i++) {
    let a = (i / 7) * 6.3 + r(), d = 14;
    c.lineWidth = 2.2;
    c.beginPath();
    c.moveTo(Math.cos(a) * d, Math.sin(a) * d);
    while (d < 34 + r() * 24) { d += 7; a += (r() - 0.5) * 0.35; c.lineTo(Math.cos(a) * d, Math.sin(a) * d); }
    c.stroke();
  }
  blot(25, 0.5, 'rgba(172,162,146,.9)');
  blot(18, 0.4, 'rgba(70,62,54,1)');
  blot(13, 0.25, '#050403');
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Bullet holes, all in one draw. The newest replaces the oldest. */
export class Holes {
  readonly mesh = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshStandardMaterial({ map: holeTexture(), transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
    MAX,
  );
  private next = 0;
  private o = new THREE.Object3D();

  constructor() {
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.renderOrder = 3;
    this.clear();
  }

  add(at: THREE.Vector3, normal: THREE.Vector3) {
    const { o, mesh } = this, i = this.next++ % MAX;
    o.position.copy(at).addScaledVector(normal, 0.006);
    o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    o.rotateZ(Math.random() * 6.3);
    o.scale.setScalar(0.24 + Math.random() * 0.1);
    o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix);
    mesh.count = Math.max(mesh.count, Math.min(MAX, this.next));
    mesh.instanceMatrix.needsUpdate = true;
  }

  /** Leaves one zero-size hole, which keeps the shader warm for the first miss. */
  clear() {
    this.next = 0;
    this.mesh.count = 1;
    this.mesh.setMatrixAt(0, new THREE.Matrix4().makeScale(0, 0, 0));
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
