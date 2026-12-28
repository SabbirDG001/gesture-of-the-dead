import * as THREE from 'three';
import { projectilePos, type Enemy, type Game, type Hit } from '../game/game';
import { Actor, hatchet, prepareModels } from './actors';
import { Atmosphere } from './atmosphere';
import { Blobs } from './contact';
import { FILM } from './grade';
import { Holes } from './holes';
import { Quality } from './quality';
import { buildWorld, type World } from './world';

const EYE = 1.6;
const GRIT = 140;

/** Draws the game and answers "what is under this screen point?". */
export class Stage {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(62, 1, 0.1, 90);
  private torch = new THREE.SpotLight(0xffe2b0, 26, 40, 0.5, 0.75, 0.75);
  private muzzle = new THREE.PointLight(0xffb060, 0, 14, 1.6);
  private lamps = Array.from({ length: 4 }, () => new THREE.PointLight(0xff9a4a, 5, 13, 1.5));
  private world: World = buildWorld();
  private actors = new Map<number, Actor>();
  private thrown = new Map<number, THREE.Group>();
  private ray = new THREE.Raycaster();
  private time = 0;
  private shake = 0;
  private blobs = new Blobs();
  private holes = new Holes();
  private warmup = new THREE.Group();
  private air = new Atmosphere(this.scene, this.world.yard, this.world.glows);
  private grit: THREE.InstancedMesh;
  private bits = Array.from({ length: GRIT }, () => ({ p: new THREE.Vector3(0, -9, 0), v: new THREE.Vector3(), life: 0, size: 1 }));
  private nextBit = 0;
  private quality = new Quality();
  /** Screen point the flashlight follows. */
  aim = { x: 0.5, y: 0.5 };

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.toneMapping = FILM;
    this.renderer.toneMappingExposure = 1.7;
    this.scene.background = new THREE.Color(0x14242a);
    this.scene.fog = new THREE.FogExp2(0x14242a, 0.036);
    this.scene.add(new THREE.HemisphereLight(0x86aebd, 0x3a2a1e, 2.1), this.world.group, this.torch, this.torch.target, this.muzzle, ...this.lamps);
    const moon = new THREE.DirectionalLight(0x9fc6d4, 1.3);
    moon.position.set(-8, 14, 12);
    this.scene.add(moon);
    this.torch.castShadow = true;
    this.torch.shadow.mapSize.set(1024, 1024);
    this.torch.shadow.bias = -0.002;
    this.torch.shadow.camera.near = 0.5;
    this.grit = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(0.05), new THREE.MeshStandardMaterial({ roughness: 0.5 }), GRIT);
    this.grit.frustumCulled = false;
    for (let i = 0; i < GRIT; i++) this.grit.setColorAt(i, new THREE.Color(0x4a7a22));
    this.scene.add(this.grit, this.blobs.mesh, this.holes.mesh);
    prepareModels();
    const fit = () => {
      this.sharpen();
      this.renderer.setSize(innerWidth, innerHeight, false);
      this.camera.aspect = innerWidth / innerHeight;
      this.camera.updateProjectionMatrix();
    };
    addEventListener('resize', fit);
    fit();
    // Draw one of each figure below the floor in the first frame, so their shaders are ready before the first enemy.
    for (const type of ['boss', 'thrower', 'civilian'] as const) this.warmup.add(new Actor({ id: 0, type } as Enemy).root);
    this.warmup.add(hatchet(0, 0));
    this.warmup.position.y = -40;
    this.warmup.traverse(o => { o.frustumCulled = false; });
    this.scene.add(this.warmup);
  }

  private sharpen() { this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5) * this.quality.scale); }

  /** Give it the time between frames while playing, or null when not. Call before `render`, which redraws the resized picture. */
  pace(ms: number | null) {
    if (ms === null) this.quality.rest();
    else if (this.quality.frame(ms) !== null) this.sharpen();
  }

  private setRay(x: number, y: number) { this.ray.setFromCamera(new THREE.Vector2(x * 2 - 1, 1 - y * 2), this.camera); }

  private cast(x: number, y: number, civilians: boolean): { hit: Hit; at: THREE.Vector3 } | null {
    this.setRay(x, y);
    const live = [...this.actors.values()].filter(a => a.e.state !== 'dying' && (civilians || a.e.type !== 'civilian')).map(a => a.root);
    const found = this.ray.intersectObjects([...live, ...this.thrown.values()], true).find(h => h.object.userData.id !== undefined);
    if (!found) return null;
    const u = found.object.userData;
    return { at: found.point, hit: u.thrown ? { kind: 'projectile', id: u.id } : { kind: 'enemy', id: u.id, part: u.part } };
  }

  /** `assist` is a radius in screen heights; near misses count, but never against civilians. */
  pick(x: number, y: number, assist = 0): Hit {
    this.camera.updateMatrixWorld();
    let got = this.cast(x, y, true);
    for (const r of [0.5, 1]) for (let i = 0; !got && assist && i < 8; i++) {
      const a = (i * Math.PI) / 4;
      got = this.cast(x + (Math.cos(a) * r * assist) / this.camera.aspect, y + Math.sin(a) * r * assist, false);
    }
    if (got) this.burst(got.at, got.hit?.kind === 'projectile' ? 0xb9b2a0 : 0x4a7a22, 16);
    else this.mark(x, y);
    this.muzzle.intensity = 60;
    this.shake = Math.max(this.shake, 0.25);
    return got?.hit ?? null;
  }

  /** A miss chips whatever is behind the crosshair. */
  private mark(x: number, y: number) {
    this.setRay(x, y);
    const h = this.ray.intersectObjects(this.world.solid.filter(o => o.parent!.visible), false)[0];
    if (!h?.face || h.distance > 40) return;
    const n = h.face.normal.clone();
    if (h.object instanceof THREE.InstancedMesh) { const m = new THREE.Matrix4(); h.object.getMatrixAt(h.instanceId!, m); n.transformDirection(m); }
    if (n.dot(this.ray.ray.direction) > 0) n.negate();
    this.holes.add(h.point, n);
    this.burst(h.point.addScaledVector(n, 0.05), 0x8a8478, 7);
  }

  private burst(at: THREE.Vector3, color: number, n: number) {
    const c = new THREE.Color(color);
    for (let i = 0; i < n; i++) {
      const k = this.nextBit++ % GRIT, b = this.bits[k];
      b.p.copy(at);
      b.v.set((Math.random() - 0.5) * 4, Math.random() * 3.5, (Math.random() - 0.5) * 4);
      b.life = 0.9;
      b.size = 0.5 + Math.random() * 1.4;
      this.grit.setColorAt(k, c);
    }
    this.grit.instanceColor!.needsUpdate = true;
  }

  onHit(id: number, kill: boolean) {
    const a = this.actors.get(id);
    if (!a) return;
    a.hit();
    if (kill) this.burst(new THREE.Vector3(a.e.x, a.e.type === 'crawler' ? 0.6 : a.e.type === 'boss' ? 2.8 : 1.5, a.e.z), 0x4a7a22, 26);
  }
  onHurt() { this.shake = 1; }

  clear() {
    this.actors.forEach(a => a.dispose());
    this.actors.clear();
    this.thrown.forEach(o => o.removeFromParent());
    this.thrown.clear();
    this.holes.clear();
  }

  render(game: Game, dt: number) {
    const time = (this.time += dt), { cam } = game, ride = game.phase === 'travel' ? 1 : 0;
    this.shake = Math.max(0, this.shake - dt * 3.2);
    const j = () => (Math.random() - 0.5) * 0.09 * this.shake;
    this.camera.position.set(cam.x + j(), EYE + Math.sin(time * 7) * 0.035 * ride + Math.sin(time * 1.1) * 0.012 + j(), cam.z);
    this.camera.rotation.set(-0.05 + Math.sin(time * 0.7) * 0.004, cam.yaw + j() * 0.3, Math.sin(time * 3.5) * 0.006 * ride + j() * 0.4, 'YXZ');
    this.camera.updateMatrixWorld();

    this.world.yard.visible = cam.z > -1; // the ride never looks back outside

    // Flashlight follows the gun
    this.setRay(Math.min(1.1, Math.max(-0.1, this.aim.x)), Math.min(1.1, Math.max(-0.1, this.aim.y)));
    this.torch.position.copy(this.camera.position).add(new THREE.Vector3(0.18, -0.25, 0));
    this.torch.target.position.lerp(this.ray.ray.at(10, new THREE.Vector3()), 1 - Math.exp(-dt * 18));
    this.muzzle.position.copy(this.ray.ray.at(1.2, new THREE.Vector3()));
    this.muzzle.intensity *= Math.exp(-dt * 26);

    // The few real candle lights go to the flames nearest to what is in view
    const ahead = new THREE.Vector3(cam.x - Math.sin(cam.yaw) * 6, 2, cam.z - Math.cos(cam.yaw) * 6);
    const near = [...this.world.candles].sort((a, b) => a.distanceToSquared(ahead) - b.distanceToSquared(ahead));
    this.lamps.forEach((l, i) => {
      l.position.copy(near[i]);
      l.intensity = 9 + Math.sin(time * 11 + i * 2) * 0.7 + Math.sin(time * 23 + i) * 0.5;
    });

    for (const e of game.enemies) if (!this.actors.has(e.id)) {
      const a = new Actor(e);
      this.actors.set(e.id, a);
      this.scene.add(a.root);
    }
    for (const [id, a] of this.actors) {
      if (!game.enemies.includes(a.e)) { a.dispose(); this.actors.delete(id); }
      else a.update(dt, time, this.camera.position);
    }
    this.air.live.begin();
    for (const a of this.actors.values()) a.shine(this.air.live);
    this.air.live.end();
    this.air.update(dt, this.torch);
    this.blobs.update(game.enemies);
    for (const p of game.projectiles) {
      let o = this.thrown.get(p.id);
      if (!o) {
        o = hatchet();
        o.scale.setScalar(1.5);
        const target = new THREE.Mesh(new THREE.SphereGeometry(0.26), new THREE.MeshBasicMaterial({ visible: false }));
        target.userData = { thrown: true, id: p.id };
        const glow = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.33, 24), new THREE.MeshBasicMaterial({ color: 0xff4a22, side: THREE.DoubleSide, fog: false }));
        glow.name = 'glow';
        o.add(target, glow);
        this.thrown.set(p.id, o);
        this.scene.add(o);
      }
      const q = projectilePos(p, cam);
      o.position.set(q.x, q.y, q.z);
      o.rotation.x = -p.t * 13;
      const glow = o.getObjectByName('glow')!;
      glow.quaternion.copy(o.quaternion).invert().multiply(this.camera.quaternion);
    }
    for (const [id, o] of this.thrown) if (!game.projectiles.some(p => p.id === id)) { o.removeFromParent(); this.thrown.delete(id); }

    const m = new THREE.Matrix4(), rot = new THREE.Quaternion();
    this.bits.forEach((b, i) => {
      if (b.life > 0) {
        b.life -= dt;
        b.v.y -= 9 * dt;
        b.p.addScaledVector(b.v, dt);
        if (b.p.y < 0.02) { b.p.y = 0.02; b.v.set(0, 0, 0); }
      }
      m.compose(b.p, rot.setFromAxisAngle(new THREE.Vector3(1, 0.4, 0.2).normalize(), b.life * 9 + i), new THREE.Vector3().setScalar(b.life > 0 ? b.size * Math.min(1, b.life * 4) : 0));
      this.grit.setMatrixAt(i, m);
    });
    this.grit.instanceMatrix.needsUpdate = true;
    this.renderer.render(this.scene, this.camera);
    this.warmup.removeFromParent();
  }
}
