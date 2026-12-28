import { START, STOPS, toWorld, type EnemyType, type Entrance, type Spawn, type Stop } from './level';

export type EnemyState = 'enter' | 'advance' | 'windup' | 'recover' | 'stagger' | 'dying';
export interface Enemy {
  id: number;
  type: EnemyType | 'civilian';
  x: number; z: number;
  hp: number; maxHp: number;
  state: EnemyState;
  /** Seconds in the current state. */
  t: number;
  enter: Entrance;
  /** Sideways offset of the spot next to the player it heads for. */
  slot: number;
  speed: number;
  headshot: boolean;
  /** Head hits since the boss was last driven back. */
  poise: number;
}
export interface Projectile { id: number; from: { x: number; y: number; z: number }; t: number; dur: number }
export type Hit = { kind: 'enemy'; id: number; part: 'head' | 'body' } | { kind: 'projectile'; id: number } | null;
export type GameEvent =
  | { kind: 'shot' | 'dry' | 'reload' | 'miss' | 'hurt' | 'throw' | 'deflect' | 'rescued' | 'won' | 'dead' | 'bossroar' }
  | { kind: 'hit' | 'kill'; id: number; part: 'head' | 'body'; type: Enemy['type'] }
  | { kind: 'spawn'; id: number; type: Enemy['type'] }
  | { kind: 'civilianshot' }
  | { kind: 'title'; text: string };

export const MAX_AMMO = 6, MAX_LIVES = 5;
const REACH = 1.9; // how close an enemy gets before striking
const STATS: Record<Enemy['type'], { hp: number; speed: number; windup: number }> = {
  shambler: { hp: 2, speed: 0.9, windup: 1.4 },
  crawler: { hp: 1, speed: 1.5, windup: 1.3 },
  thrower: { hp: 2, speed: 0, windup: 1.4 },
  boss: { hp: 42, speed: 1.2, windup: 1.6 },
  civilian: { hp: 1, speed: 1.9, windup: 0 },
};
const ENTER_TIME: Record<Entrance, number> = { walk: 0.3, rise: 1.5, drop: 0.7 };
const PACE = 1.7; // stretches the gaps between arrivals to suit aiming by hand
const FLIGHT = 2.5;

/** The whole game without any graphics. The renderer reads it; input calls `shoot` and `reload`. */
export class Game {
  phase: 'travel' | 'fight' | 'won' | 'dead' = 'travel';
  lives = MAX_LIVES;
  ammo = MAX_AMMO;
  score = 0;
  streak = 0;
  shots = 0;
  hits = 0;
  rescued = 0;
  stop = 0;
  cam = { ...START };
  enemies: Enemy[] = [];
  projectiles: Projectile[] = [];
  private leg = { ...START };
  private legT = 0;
  private wave = 0;
  private waveT = 0;
  private queue: Spawn[] = [];
  private safe = 0;
  private nextId = 1;
  private events: GameEvent[] = [];

  constructor(private stops: Stop[] = STOPS) { this.announce(); }

  get boss() { return this.enemies.find(e => e.type === 'boss'); }
  get accuracy() { return this.shots ? this.hits / this.shots : 0; }
  get multiplier() { return Math.min(4, 1 + Math.floor(this.streak / 5)); }

  drain() { const e = this.events; this.events = []; return e; }

  update(rawDt: number) {
    if (this.phase === 'won' || this.phase === 'dead') return;
    const dt = Math.min(rawDt, 0.1);
    this.safe = Math.max(0, this.safe - dt);
    if (this.phase === 'travel') this.ride(dt);
    else this.fight(dt);
    for (const e of [...this.enemies]) this.step(e, dt);
    this.fly(dt);
  }

  shoot(hit: Hit) {
    if (this.phase === 'won' || this.phase === 'dead') return;
    if (!this.ammo) { this.events.push({ kind: 'dry' }); return; }
    this.ammo--;
    this.shots++;
    this.events.push({ kind: 'shot' });

    if (hit?.kind === 'projectile') {
      const i = this.projectiles.findIndex(p => p.id === hit.id);
      if (i >= 0) {
        this.projectiles.splice(i, 1);
        this.events.push({ kind: 'deflect' });
        this.landed(50);
        return;
      }
    }
    const e = hit?.kind === 'enemy' ? this.enemies.find(o => o.id === hit.id && o.state !== 'dying') : undefined;
    if (!e || hit?.kind !== 'enemy') { this.streak = 0; this.events.push({ kind: 'miss' }); return; }

    if (e.type === 'civilian') {
      this.streak = 0;
      this.set(e, 'dying');
      this.events.push({ kind: 'civilianshot' });
      this.hurt(true);
      return;
    }
    const head = hit.part === 'head';
    e.hp -= e.type === 'boss' ? (head ? 3 : 1) : head ? 2 : 1;
    this.events.push({ kind: 'hit', id: e.id, part: hit.part, type: e.type });
    if (e.hp <= 0) {
      e.headshot = head;
      this.set(e, 'dying');
      this.events.push({ kind: 'kill', id: e.id, part: hit.part, type: e.type });
      this.landed(e.type === 'boss' ? 5000 : head ? 150 : 100);
      if (e.type === 'boss') this.projectiles = [];
      return;
    }
    this.landed(10);
    if (e.type === 'boss') {
      if (head && ++e.poise >= 3) { e.poise = 0; this.set(e, 'stagger'); this.events.push({ kind: 'bossroar' }); }
    } else if (e.state !== 'enter') this.set(e, 'stagger');
  }

  reload() {
    if (this.ammo === MAX_AMMO) return;
    this.ammo = MAX_AMMO;
    this.events.push({ kind: 'reload' });
  }

  private landed(points: number) {
    this.hits++;
    this.score += points * this.multiplier;
    this.streak++;
  }

  private announce() {
    const text = this.stops[this.stop].title;
    if (text) this.events.push({ kind: 'title', text });
  }

  private ride(dt: number) {
    const to = this.stops[this.stop];
    this.legT = Math.min(1, this.legT + dt / to.travel);
    const k = this.legT * this.legT * (3 - 2 * this.legT);
    const mix = (a: number, b: number) => a + (b - a) * k;
    this.cam = { x: mix(this.leg.x, to.x), z: mix(this.leg.z, to.z), yaw: mix(this.leg.yaw, to.yaw) };
    if (this.legT === 1) { this.phase = 'fight'; this.wave = 0; this.startWave(); }
  }

  private startWave() {
    this.waveT = 0;
    this.queue = [...this.stops[this.stop].waves[this.wave]];
  }

  private fight(dt: number) {
    this.waveT += dt;
    this.queue = this.queue.filter(s => {
      if (s.delay * PACE > this.waveT) return true;
      this.spawn(s);
      return false;
    });
    if (this.queue.length || this.enemies.length) return;
    if (++this.wave < this.stops[this.stop].waves.length) return this.startWave();
    if (this.stop + 1 >= this.stops.length) {
      this.score += this.lives * 1000 + Math.round(this.accuracy * 5000);
      this.phase = 'won';
      this.events.push({ kind: 'won' });
      return;
    }
    this.stop++;
    this.leg = { ...this.cam };
    this.legT = 0;
    this.phase = 'travel';
    this.announce();
  }

  private spawn(s: Spawn) {
    const st = STATS[s.type], hp = s.hp ?? st.hp;
    const e: Enemy = {
      id: this.nextId++, type: s.type, ...toWorld(this.cam, s.right, s.ahead), hp, maxHp: hp, state: 'enter', t: 0,
      enter: s.enter, slot: Math.max(-0.9, Math.min(0.9, s.right * 0.35)), speed: st.speed * (0.9 + 0.2 * ((this.nextId * 7) % 10) / 10),
      headshot: false, poise: 0,
    };
    this.enemies.push(e);
    this.events.push({ kind: 'spawn', id: e.id, type: e.type });
  }

  private set(e: Enemy, state: EnemyState) { e.state = state; e.t = 0; }
  private remove(e: Enemy) { this.enemies = this.enemies.filter(o => o !== e); }

  private moveTo(e: Enemy, to: { x: number; z: number }, dist: number) {
    const dx = to.x - e.x, dz = to.z - e.z, d = Math.hypot(dx, dz);
    if (d < 1e-6) return 0;
    const k = Math.min(d, dist) / d;
    e.x += dx * k;
    e.z += dz * k;
    return d;
  }

  private step(e: Enemy, dt: number) {
    e.t += dt;
    if (e.state === 'dying') { if (e.t > (e.type === 'boss' ? 3 : 1.1)) this.remove(e); return; }
    if (e.state === 'enter') { if (e.t >= ENTER_TIME[e.enter]) this.set(e, 'advance'); return; }
    if (e.type === 'civilian') return this.flee(e, dt);
    const st = STATS[e.type];
    if (e.state === 'stagger') {
      if (e.type === 'boss') this.moveTo(e, toWorld(this.cam, 0, 16), 6 * dt);
      if (e.t > (e.type === 'boss' ? 1.4 : 0.45)) this.set(e, 'advance');
      return;
    }
    if (e.state === 'recover') {
      if (e.type === 'boss') this.moveTo(e, toWorld(this.cam, 0, 14), 5 * dt);
      if (e.t > (e.type === 'thrower' ? 3.5 : 3)) this.set(e, 'advance');
      return;
    }
    if (e.state === 'advance') {
      if (e.type === 'thrower') { if (e.t > 0.8 && this.mayStrike()) this.set(e, 'windup'); return; }
      // Angry below half health: it also hurls things on the way in.
      if (e.type === 'boss' && e.hp < e.maxHp * 0.6 && Math.floor(e.t / 4) > Math.floor((e.t - dt) / 4)) this.throwFrom(e, 2.6);
      const reach = e.type === 'boss' ? 3.2 : e.type === 'crawler' ? 2.7 : REACH; // crawlers are low: keep them in view
      const left = this.moveTo(e, toWorld(this.cam, e.slot, reach), e.speed * dt);
      if (left < 0.05 && this.mayStrike()) this.set(e, 'windup');
      return;
    }
    if (e.state === 'windup' && e.t >= st.windup) {
      if (e.type === 'thrower') this.throwFrom(e, 1.7);
      else this.hurt();
      this.set(e, 'recover');
    }
  }

  /** One attack at a time in the first half, then two, so there is always a way out. */
  private mayStrike() { return this.enemies.filter(e => e.state === 'windup').length < (this.stop < 7 ? 1 : 2); }

  private flee(e: Enemy, dt: number) {
    // Runs towards the player and past, out of view.
    const left = this.moveTo(e, toWorld(this.cam, e.slot < 0 ? -2.2 : 2.2, -0.5), e.speed * dt);
    if (left > 0.05) return;
    this.rescued++;
    this.lives = Math.min(MAX_LIVES, this.lives + 1);
    this.score += 500;
    this.events.push({ kind: 'rescued' });
    this.remove(e);
  }

  private throwFrom(e: Enemy, y: number) {
    this.projectiles.push({ id: this.nextId++, from: { x: e.x, y, z: e.z }, t: 0, dur: FLIGHT });
    this.events.push({ kind: 'throw' });
  }

  private fly(dt: number) {
    for (const p of [...this.projectiles]) {
      p.t += dt;
      if (p.t < p.dur) continue;
      this.projectiles = this.projectiles.filter(o => o !== p);
      this.hurt();
    }
  }

  private hurt(force = false) {
    if (this.phase === 'dead' || (this.safe > 0 && !force)) return;
    this.safe = 1.2;
    this.lives--;
    this.streak = 0;
    this.events.push({ kind: 'hurt' });
    if (this.lives <= 0) { this.phase = 'dead'; this.events.push({ kind: 'dead' }); }
  }
}

/** Where a projectile is now, in world space. */
export function projectilePos(p: Projectile, cam: { x: number; z: number }) {
  const k = Math.min(1, p.t / p.dur);
  return { x: p.from.x + (cam.x - p.from.x) * k, y: p.from.y + (1.55 - p.from.y) * k + Math.sin(Math.PI * k) * 0.9, z: p.from.z + (cam.z - p.from.z) * k };
}
