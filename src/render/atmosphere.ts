import * as THREE from 'three';
import { random } from './scatter';

// Ground mist lives in the fog step every surface already runs, so it needs no extra drawing.
// It is thick in the yard, thin in the chapel, and hugs the floor so nobody can hide in it.
const chunk = THREE.ShaderChunk as Record<string, string>;
const inFog = (code: string) => `\n#ifdef USE_FOG\n${code}\n#endif\n`;
chunk.fog_pars_vertex += inFog('varying vec3 vMist;');
chunk.fog_pars_fragment += inFog('varying vec3 vMist;');
chunk.fog_vertex += inFog('vMist = cameraPosition + (vec4(mvPosition.xyz, 0.0) * viewMatrix).xyz;');
chunk.fog_fragment += inFog(`
  float mist = smoothstep(-1.0, 2.0, vMist.z) + 0.55 * (1.0 - smoothstep(-70.0, -65.0, vMist.z));
  mist *= exp(-max(vMist.y, 0.0) * 2.6) * (1.0 - exp(-vFogDepth * 0.15));
  mist *= 0.75 + 0.25 * sin(vMist.x * 0.7 + sin(vMist.z * 0.5)) * sin(vMist.z * 0.6);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.17, 0.26, 0.29), 0.7 * mist);`);

export interface Glow { at: THREE.Vector3; w: number; h: number; color: number; flicker: number }

/** Seconds of drifting air, shared by everything that moves with it. Stands still with reduced motion. */
export const time = { value: 0 };

const glowMaterial = new THREE.ShaderMaterial({
  uniforms: { time },
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  vertexShader: `
    attribute vec3 at; attribute vec4 shape; attribute vec3 tint;
    uniform float time;
    varying vec2 vP; varying vec3 vTint;
    void main() {
      vec4 c = viewMatrix * vec4(at, 1.0);
      float d = length(c.xyz);
      // Sit a little in front of the source, so the wall behind never cuts the halo.
      c.xyz *= max(0.0, 1.0 - shape.x * 0.4 / d);
      c.xy += position.xy * shape.xy;
      gl_Position = projectionMatrix * c;
      float beat = 1.0 + shape.z * (sin(time * 11.0 + shape.w) * 0.09 + sin(time * 23.0 + shape.w * 2.0) * 0.06);
      vTint = tint * beat * exp(-d * d * 0.0008) * smoothstep(0.3, 4.0, d);
      vP = position.xy * 2.0;
    }`,
  fragmentShader: `
    varying vec2 vP; varying vec3 vTint;
    void main() {
      float k = max(0.0, 1.0 - dot(vP, vP));
      gl_FragColor = vec4(vTint * k * k * (0.35 + 0.65 * k * k * k), 1.0);
    }`,
});

/** Soft halos that always face the camera: any number of them in one draw. */
export class Halos {
  readonly mesh: THREE.Mesh;
  private g = new THREE.InstancedBufferGeometry();
  private n = 0;
  private c = new THREE.Color();
  constructor(max: number) {
    const q = new THREE.PlaneGeometry(1, 1);
    this.g.index = q.index;
    this.g.setAttribute('position', q.getAttribute('position'));
    for (const [name, size] of [['at', 3], ['shape', 4], ['tint', 3]] as const)
      this.g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(max * size), size).setUsage(THREE.DynamicDrawUsage));
    this.g.instanceCount = 0;
    this.mesh = new THREE.Mesh(this.g, glowMaterial);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
  }
  begin() { this.n = 0; }
  add(at: THREE.Vector3, w: number, h: number, color: number, flicker = 0, strength = 1) {
    const a = this.g.attributes, i = this.n;
    if (i >= a.at.count) return;
    this.c.setHex(color, THREE.LinearSRGBColorSpace); // added straight onto the screen, so kept as display color
    a.at.setXYZ(i, at.x, at.y, at.z);
    a.shape.setXYZW(i, w, h, flicker, at.x * 3.1 + at.z * 1.7);
    a.tint.setXYZ(i, this.c.r * strength, this.c.g * strength, this.c.b * strength);
    this.n++;
  }
  end() {
    this.g.instanceCount = this.n;
    for (const k of ['at', 'shape', 'tint']) this.g.attributes[k].needsUpdate = true;
  }
}

/** Dust hanging in the air around the camera. It only shows where the flashlight catches it. */
function buildDust() {
  const N = 420, r = random(77), g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1);
  g.index = q.index;
  g.setAttribute('position', q.getAttribute('position'));
  g.setAttribute('seed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: N * 4 }, () => r()), 4));
  g.instanceCount = N;
  const m = new THREE.ShaderMaterial({
    uniforms: { time, torch: { value: new THREE.Vector3() }, beam: { value: new THREE.Vector3(0, 0, -1) } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute vec4 seed;
      uniform float time; uniform vec3 torch; uniform vec3 beam;
      varying vec2 vP; varying float vA;
      void main() {
        // One box of motes repeats through the world, so they stay put while the camera rides past.
        vec3 box = vec3(9.0, 4.0, 9.0), t = vec3(time);
        vec3 drift = vec3(0.05, -0.02, 0.04) * t + 0.12 * sin(t * (0.25 + seed.w * 0.3) + seed.yzx * 40.0);
        vec3 mid = cameraPosition + beam * 3.5;
        vec3 w = mid + mod(seed.xyz * box + drift - mid, box) - box * 0.5;
        vec3 toMote = w - torch;
        float d = length(toMote), cone = smoothstep(0.86, 0.985, dot(toMote / d, beam));
        vA = cone * smoothstep(0.5, 1.2, d) * (1.0 - smoothstep(4.5, 8.0, d)) * (0.3 + 0.7 * seed.w);
        vec4 c = viewMatrix * vec4(w, 1.0);
        c.xy += position.xy * (0.012 + 0.02 * seed.w * seed.w) * step(0.01, vA);
        gl_Position = projectionMatrix * c;
        vP = position.xy * 2.0;
      }`,
    fragmentShader: `
      varying vec2 vP; varying float vA;
      void main() {
        float k = max(0.0, 1.0 - dot(vP, vP));
        gl_FragColor = vec4(vec3(1.0, 0.88, 0.68) * k * vA * 0.6, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  return { mesh, m };
}

/** Night sky: a glow at the horizon, thin clouds, a few stars and the moon. */
function buildSky(moon: THREE.Vector3) {
  const m = new THREE.ShaderMaterial({
    uniforms: { time, moon: { value: moon.clone().normalize() } },
    side: THREE.BackSide, depthWrite: false,
    vertexShader: `
      varying vec3 vD;
      void main() { vD = position; gl_Position = projectionMatrix * viewMatrix * vec4(cameraPosition + position * 80.0, 1.0); }`,
    fragmentShader: `
      uniform vec3 moon; uniform float time;
      varying vec3 vD;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      void main() {
        vec3 d = normalize(vD);
        float up = max(d.y, 0.0), c = dot(d, moon);
        vec3 col = mix(vec3(0.078, 0.141, 0.165), vec3(0.022, 0.042, 0.072), smoothstep(0.03, 0.6, up));
        vec2 p = d.xz / (up + 0.22) * 1.6 + time * 0.006;
        float cloud = noise(p) * 0.55 + noise(p * 2.3 + 4.0) * 0.3 + noise(p * 5.1) * 0.15;
        cloud = smoothstep(0.42, 0.8, cloud) * smoothstep(0.04, 0.25, up);
        // Stars sit on a grid over direction; small round dots, most cells empty.
        vec2 s = vec2(atan(d.x, d.z) * 34.0, d.y * 40.0), cell = floor(s);
        float h = hash(cell);
        vec2 o = fract(s) - 0.3 - 0.4 * vec2(hash(cell + 7.0), hash(cell + 13.0));
        float star = step(0.86, h) * (1.0 - smoothstep(0.02, 0.07, length(o))) * smoothstep(0.08, 0.3, up);
        col += vec3(0.55, 0.65, 0.7) * star * (h - 0.8) * 4.0 * (1.0 - cloud);
        float ang = acos(clamp(c, -1.0, 1.0));
        float disc = 1.0 - smoothstep(0.047, 0.05, ang);
        float halo = exp(-ang * 9.0) * 0.34 + exp(-ang * 2.6) * 0.12;
        vec3 side = normalize(cross(moon, vec3(0, 1, 0)));
        vec2 q = vec2(dot(d, side), dot(d, cross(side, moon))) * 70.0;
        float seas = smoothstep(0.35, 0.75, noise(q * 1.1 + 3.0) * 0.7 + noise(q * 2.6) * 0.3);
        col += vec3(0.62, 0.78, 0.8) * halo;
        col = mix(col, mix(vec3(0.87, 0.92, 0.86), vec3(0.66, 0.73, 0.71), seas), disc);
        col = mix(col, vec3(0.09, 0.14, 0.165) + vec3(0.5, 0.6, 0.6) * halo, cloud * (0.55 - 0.3 * disc));
        col += (hash(gl_FragCoord.xy) - 0.5) / 170.0; // hides banding in the dark gradient
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), m);
  sky.frustumCulled = false;
  sky.renderOrder = 1; // after the solid scene, so only visible sky is ever shaded
  return sky;
}

/** One slowly drifting veil at knee height gives the yard's mist its movement. */
function buildVeil() {
  const m = new THREE.ShaderMaterial({
    uniforms: { time },
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `
      varying vec3 vW;
      void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `
      uniform float time; varying vec3 vW;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      void main() {
        vec2 p = vW.xz * 0.32 + vec2(time * 0.05, time * 0.02);
        float n = noise(p) * 0.65 + noise(p * 2.7 - time * 0.04) * 0.35;
        float d = distance(vW, cameraPosition);
        float a = smoothstep(0.38, 0.85, n) * smoothstep(2.0, 6.0, d) * (1.0 - smoothstep(16.0, 34.0, d)) * smoothstep(0.2, 2.5, vW.z);
        gl_FragColor = vec4(0.2, 0.3, 0.33, a * 0.6);
      }`,
  });
  const veil = new THREE.Mesh(new THREE.PlaneGeometry(60, 40), m);
  veil.rotation.x = -Math.PI / 2;
  veil.position.set(0, 0.32, 20);
  veil.renderOrder = 4;
  return veil;
}

/** Everything in the air. Nothing here can be hit, and nothing needs a full-screen pass. */
export class Atmosphere {
  /** Refill this each frame with the glows that move. */
  readonly live = new Halos(48);
  private still: Halos;
  private dust = buildDust();
  private calm = matchMedia('(prefers-reduced-motion: reduce)');

  constructor(scene: THREE.Scene, yard: THREE.Group, glows: Glow[]) {
    this.still = new Halos(glows.length);
    for (const g of glows) this.still.add(g.at, g.w, g.h, g.color, g.flicker);
    this.still.end();
    yard.add(buildSky(new THREE.Vector3(-0.86, 0.26, -0.45)), buildVeil());
    scene.add(this.still.mesh, this.live.mesh, this.dust.mesh);
  }

  update(dt: number, torch: THREE.SpotLight) {
    if (!this.calm.matches) time.value += dt;
    const u = this.dust.m.uniforms;
    u.torch.value.copy(torch.position);
    u.beam.value.copy(torch.target.position).sub(torch.position).normalize();
  }
}
