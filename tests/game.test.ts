import { beforeEach, describe, expect, it } from 'vitest';
import { Game, type GameEvent } from '../src/game/game';
import type { Stop, Spawn } from '../src/game/level';

const spawn = (type: Spawn['type'], o: Partial<Spawn> = {}): Spawn => ({ type, right: 0, ahead: 8, delay: 0, enter: 'walk', ...o });
const stop = (...waves: Spawn[][]): Stop => ({ x: 0, z: 0, yaw: 0, travel: 0.5, waves });
let events: GameEvent[];
function run(g: Game, s: number) { for (let t = 0; t < s; t += 1 / 60) { g.update(1 / 60); events.push(...g.drain()); } }
function fight(...w: Spawn[][]) { const g = new Game([stop(...w)]); run(g, 1); return g; }
const kinds = () => events.map(e => e.kind);
beforeEach(() => { events = []; });

describe('shooting', () => {
  it('has six shots, then only clicks until reloaded', () => {
    const g = fight([spawn('boss')]);
    for (let i = 0; i < 7; i++) g.shoot(null);
    events.push(...g.drain());
    expect(kinds().filter(k => k === 'shot')).toHaveLength(6);
    expect(kinds().filter(k => k === 'dry')).toHaveLength(1);
    g.reload();
    expect(g.ammo).toBe(6);
  });
  it('kills a shambler with one headshot or two body shots', () => {
    const g = fight([spawn('shambler'), spawn('shambler', { right: 2 })]);
    const [a, b] = g.enemies;
    g.shoot({ kind: 'enemy', id: a.id, part: 'head' });
    expect(a.state).toBe('dying');
    g.shoot({ kind: 'enemy', id: b.id, part: 'body' });
    expect(b.state).not.toBe('dying');
    g.shoot({ kind: 'enemy', id: b.id, part: 'body' });
    expect(b.state).toBe('dying');
  });
  it('scores more for a headshot kill, and a miss ends the streak', () => {
    const g = fight([spawn('shambler')]);
    g.shoot({ kind: 'enemy', id: g.enemies[0].id, part: 'head' });
    expect(g.score).toBe(150);
    expect(g.streak).toBe(1);
    g.shoot(null);
    expect(g.streak).toBe(0);
  });
});

describe('danger', () => {
  it('a zombie left alone costs a life, and five of them end the game', () => {
    const g = fight([spawn('shambler')]);
    run(g, 14);
    expect(g.lives).toBeLessThan(5);
    run(g, 60);
    expect([g.lives, g.phase]).toEqual([0, 'dead']);
  });
  it('a thrown object can be shot down', () => {
    const g = fight([spawn('thrower')]);
    for (let i = 0; i < 1200 && !g.projectiles.length; i++) g.update(1 / 60);
    const p = g.projectiles[0];
    g.shoot({ kind: 'projectile', id: p.id });
    expect(g.projectiles).toHaveLength(0);
    expect(g.lives).toBe(5);
  });
  it('a long pause between frames does not burst into damage', () => {
    const g = fight([spawn('shambler', { ahead: 3 })]);
    g.update(600);
    expect(g.lives).toBe(5);
  });
});

describe('civilians', () => {
  it('costs a life to shoot one', () => {
    const g = fight([spawn('civilian')]);
    g.shoot({ kind: 'enemy', id: g.enemies[0].id, part: 'body' });
    expect(g.lives).toBe(4);
  });
  it('returns a life, up to five, once one gets away', () => {
    const g = fight([spawn('civilian')]);
    g.lives = 3;
    run(g, 8);
    expect(g.lives).toBe(4);
    expect(kinds()).toContain('rescued');
  });
});

describe('the ride', () => {
  it('moves on only when the wave is cleared, and wins after the last stop', () => {
    const g = fight([spawn('shambler')], [spawn('crawler')]);
    expect(g.phase).toBe('fight');
    for (let i = 0; i < 2; i++) {
      g.shoot({ kind: 'enemy', id: g.enemies.find(e => e.state !== 'dying')!.id, part: 'head' });
      run(g, 3);
    }
    expect(g.phase).toBe('won');
  });
  it('the boss is hurt far more by its head and is driven back', () => {
    const g = fight([spawn('boss', { ahead: 16 })]);
    run(g, 4);
    const b = g.enemies[0], d = Math.hypot(b.x, b.z), hp = b.hp;
    for (let i = 0; i < 6; i++) { g.reload(); g.shoot({ kind: 'enemy', id: b.id, part: 'head' }); }
    expect(hp - b.hp).toBe(18);
    run(g, 1);
    expect(Math.hypot(b.x, b.z)).toBeGreaterThan(d);
  });
});
