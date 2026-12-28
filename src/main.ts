import '@fontsource/grenze-gotisch/600.css';
import '@fontsource/grenze-gotisch/700.css';
import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import './style.css';
import { Sound } from './audio';
import { Game, MAX_AMMO, MAX_LIVES } from './game/game';
import { GestureController, kickAngleFrom, type GestureFrame } from './input/gesture';
import type { P3 } from './input/handPose';
import { HandTracker, cameraError } from './input/handTracker';
import type { HandSample } from './input/recoil';
import { Stage } from './render/stage';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const HAND_ASSIST = 0.045, MOUSE_ASSIST = 0.008;
const BEST = 'gesture-of-the-dead.best';

const stage = new Stage($<HTMLCanvasElement>('view'));
const sound = new Sound();
const gestures = new GestureController();
const tracker = new HandTracker($<HTMLVideoElement>('video'), onHand);

type Mode = 'menu' | 'loading' | 'center' | 'kicks' | 'play' | 'pause' | 'end';
let mode: Mode = 'menu';
let game = new Game();
let hand = false; // playing with the hand rather than the mouse
let calibrated = false;
let baseAngle = 20;
let weight = 1; // trigger setting, multiplies the calibrated angle
let endAt = 0;
let paused = false; // a game is waiting behind the current screen
let aim = { x: 0.5, y: 0.5 };
let drawn = { ...aim }; // what is on screen; glides between camera frames, while shots use the exact aim

// ---------- screens ----------
const screen = $('screen');
function show(html: string, center = false) {
  screen.className = center ? 'center' : '';
  screen.innerHTML = html;
  document.body.classList.toggle('playing', mode === 'play');
}
const actions: Record<string, () => void> = {
  hand: () => void startHand(),
  mouse: () => { stopHand(); begin(); },
  again: () => begin(),
  resume: () => resume(),
  aim: () => calibrate(),
  menu: () => menu(),
  sound: () => { sound.toggle(); if (mode === 'pause') pause(); else menu(); },
};
screen.addEventListener('click', e => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-do]');
  if (!b || b.disabled) return;
  sound.start();
  actions[b.dataset.do!]();
});
const button = (act: string, text: string, main = false) => `<button data-do="${act}"${main ? ' class="main"' : ''}>${text}</button>`;
const soundButton = () => button('sound', sound.muted ? 'Turn sound on' : 'Turn sound off');

const giveUp = () => `<div class="row">${button('mouse', 'Use the mouse instead')}</div>`;

function menu(error = '') {
  mode = 'menu';
  paused = false;
  $('hud').hidden = true;
  const best = readBest();
  show(`<h1>Gesture of the Dead</h1>
    <p>Your hand is the gun. Point at the dead, then kick your wrist up like recoil to fire.</p>
    ${error ? `<p class="error" role="alert">${error}</p>` : ''}
    <div class="row">${button('hand', 'Play with my hand', true)}${button('mouse', 'Play with the mouse')}${soundButton()}</div>
    <p class="note">Hand play needs a webcam. The video stays on this device.${best ? ` Best score: ${best.toLocaleString('en')}.` : ''}</p>`);
}

function stopHand() {
  hand = false;
  tracker.stop();
  $('cam').hidden = true;
}
async function startHand() {
  mode = 'loading';
  show('<h2>Waking the camera</h2><p>Allow camera access if the browser asks.</p>' + giveUp(), true);
  try {
    await tracker.start();
    if (mode !== 'loading') return stopHand(); // gave up waiting
    hand = true;
    $('cam').hidden = false;
    calibrate();
  } catch (e) {
    console.error(e);
    stopHand();
    if (mode === 'loading') menu(cameraError(e));
  }
}

// ---------- calibration ----------
/** The gun pose as the webcam sees it: two fingers out, thumb up. */
const pose = (kicking: boolean) => {
  const lines = [['M185 455 170 540 108 522', 50], ['M150 470 95 565 52 628', 48], ['M72 410 82 500 30 574', 52], ['M205 330 165 225 122 118', 58]];
  const palm = 'M90 400 165 330 245 345 255 440 180 470 110 470Z';
  return `<svg class="pose${kicking ? ' kicking' : ''}" viewBox="-40 60 620 620" aria-hidden="true"><g>
    <path d="M250 392 370 392" stroke="#ece2c8" stroke-width="104"/>
    <path d="${palm}" fill="#ece2c8" stroke="#ece2c8" stroke-width="62"/>
    ${lines.map(([d, w]) => `<path d="${d}" stroke="#0a0e10" stroke-width="${+w + 14}"/><path d="${d}" stroke="#ece2c8" stroke-width="${w}"/>`).join('')}
    <path d="M400 392 560 420" stroke="#ff6a35" stroke-width="150"/></g></svg>`;
};
let held: { x: number; y: number; t: number }[] = [];
let kicks: number[] = [];
let rise = 0;
function calibrate() {
  mode = 'center';
  held = [];
  gestures.setCenter({ x: 0.5, y: 0.5 });
  show(`${pose(false)}<div class="target"></div><h2>Point at the target</h2><p>Two fingers out, thumb up. Point at the screen and hold still.</p>` + giveUp(), true);
}
function calibrateStep(s: HandSample | null, f: GestureFrame) {
  if (mode === 'center') {
    const last = held[held.length - 1];
    if (!s?.isGun || (last && Math.hypot(s.aim.x - held[0].x, s.aim.y - held[0].y) > 0.07)) held = [];
    if (s?.isGun) held.push({ ...s.aim, t: s.t });
    const k = held.length > 1 ? (held[held.length - 1].t - held[0].t) / 1300 : 0;
    screen.querySelector<HTMLElement>('.target')?.style.setProperty('--k', String(Math.min(1, k)));
    if (k < 1) return;
    const mean = (a: 'x' | 'y') => held.reduce((n, p) => n + p[a], 0) / held.length;
    gestures.setCenter({ x: mean('x'), y: mean('y') });
    gestures.recoil.reset();
    gestures.recoil.kickAngle = 10;
    kicks = [];
    rise = 0;
    mode = 'kicks';
    showKicks();
    return;
  }
  if (f.fired) sound.shot();
  if (gestures.recoil.rise) rise = gestures.recoil.rise;
  else if (rise) {
    kicks.push(rise);
    rise = 0;
    if (kicks.length < 3) return showKicks();
    baseAngle = kickAngleFrom(kicks);
    applyTrigger();
    calibrated = true;
    if (paused) { paused = false; resume(); } else begin();
  }
}
function showKicks() {
  show(`${pose(true)}<div class="pips">${[0, 1, 2].map(i => `<i class="${i < kicks.length ? 'on' : ''}"></i>`).join('')}</div>
    <h2>Now fire three times</h2><p>Keep pointing and snap your wrist up, like the gun kicked. Then bring it back down.</p>${giveUp()}`, true);
}
const applyTrigger = () => { gestures.recoil.kickAngle = baseAngle * weight; };

// ---------- play ----------
function begin() {
  if (hand && !calibrated) return calibrate();
  stage.clear();
  game = new Game();
  paused = false;
  resume();
}
function resume() {
  mode = 'play';
  paused = false;
  $('hud').hidden = false;
  $('cross').hidden = false;
  show('');
}
function pause(reason = 'Paused') {
  mode = 'pause';
  paused = true;
  show(`<h2>${reason}</h2>
    <div class="row">${button('resume', 'Keep playing', true)}${hand ? button('aim', 'Set aim again') : ''}${soundButton()}${button('menu', 'Quit')}</div>
    ${hand ? `<label>Recoil needed to fire<input id="weight" type="range" min="0.6" max="1.5" step="0.05" value="${weight}"></label>` : ''}`, true);
  $('weight')?.addEventListener('input', e => { weight = +(e.target as HTMLInputElement).value; applyTrigger(); });
}
function finish(won: boolean) {
  mode = 'end';
  const best = readBest(), record = game.score > best;
  if (record) try { localStorage.setItem(BEST, String(game.score)); } catch { /* private window */ }
  const row = (k: string, v: string | number) => `<dt>${k}</dt><dd>${v}</dd>`;
  show(`<h2>${won ? 'The house is quiet' : 'You joined the dead'}</h2>
    <dl>${row('Score', game.score.toLocaleString('en'))}${row(record ? 'Old best' : 'Best', best.toLocaleString('en'))}${row('Accuracy', `${Math.round(game.accuracy * 100)}%`)}${row('People saved', game.rescued)}</dl>
    ${record ? '<p>New best score.</p>' : ''}
    <div class="row">${button('again', 'Play again', true)}${button('menu', 'Back to title')}</div>`, true);
}
function readBest() { try { return Number(localStorage.getItem(BEST)) || 0; } catch { return 0; } }

// ---------- input ----------
const inside = (p: { x: number; y: number }) => p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1;
function trigger(p: { x: number; y: number }) {
  if (mode === 'play') {
    if (!inside(p)) { game.reload(); return; }
    game.shoot(game.ammo ? stage.pick(p.x, p.y, hand ? HAND_ASSIST : MOUSE_ASSIST) : null);
  } else if (hand && inside(p) && ['menu', 'pause', 'end'].includes(mode) && performance.now() > endAt + 900) {
    // Menus can be shot too.
    const b = buttonAt(p);
    if (b) { sound.shot(); b.click(); }
  }
  const c = $('cross');
  c.classList.remove('bang');
  void c.offsetWidth;
  c.classList.add('bang');
}
const buttonAt = (p: { x: number; y: number }) =>
  document.elementFromPoint(p.x * innerWidth, p.y * innerHeight)?.closest<HTMLButtonElement>('#screen button') ?? null;

function onHand(s: HandSample | null, pts: P3[] | null, t: number) {
  drawBones(pts, !!s?.isGun);
  const f = gestures.update(s, t);
  $('camnote').textContent = !f.visible ? 'Show your hand to the camera' : f.isGun ? 'Gun ready' : 'Two fingers out, thumb up';
  if (mode === 'center' || mode === 'kicks') return calibrateStep(s, f);
  if (!hand) return;
  aim = f.aim;
  $('cross').classList.toggle('off', !f.visible);
  if (f.fired) trigger(f.fired);
  if (mode === 'play') {
    if (f.reload) game.reload();
    if (f.lost) pause('Where did your hand go?');
  } else {
    screen.querySelectorAll('button.aimed').forEach(b => b.classList.remove('aimed'));
    buttonAt(f.aim)?.classList.add('aimed');
  }
}
const LINKS = [[0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [5, 9, 10, 11, 12], [9, 13, 14, 15, 16], [13, 17, 18, 19, 20], [0, 17]];
function drawBones(pts: P3[] | null, gun: boolean) {
  const cv = $<HTMLCanvasElement>('bones'), c = cv.getContext('2d')!;
  c.clearRect(0, 0, cv.width, cv.height);
  if (!pts) return;
  c.strokeStyle = gun ? '#ff6a35' : '#ece2c8';
  c.lineWidth = 5;
  c.lineJoin = c.lineCap = 'round';
  for (const l of LINKS) {
    c.beginPath();
    for (const i of l) c.lineTo(pts[i].x * cv.width, pts[i].y * cv.height);
    c.stroke();
  }
}

const point = (e: PointerEvent) => ({ x: e.clientX / innerWidth, y: e.clientY / innerHeight });
addEventListener('pointermove', e => { if (!hand) aim = point(e); });
addEventListener('pointerdown', e => {
  if (hand || mode !== 'play') return;
  aim = point(e);
  if (e.button === 2) game.reload(); else trigger(aim);
});
addEventListener('contextmenu', e => { if (mode === 'play') e.preventDefault(); });
document.documentElement.addEventListener('pointerleave', () => { if (!hand && mode === 'play') game.reload(); });
addEventListener('keydown', e => {
  if (e.repeat) return;
  if (e.code === 'KeyR' && mode === 'play') game.reload();
  if (e.code === 'Escape' || e.code === 'KeyP') { if (mode === 'play') pause(); else if (mode === 'pause') resume(); }
});
document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'play') pause(); });

// ---------- frame ----------
const FLAME = '<svg viewBox="0 0 24 32"><path d="M12 0c2 7 10 10 10 20a10 12 0 0 1-20 0c0-5 3-7 4-11 2 2 3 4 3 6 3-4 4-9 3-15z"/></svg>';
$('lives').innerHTML = FLAME.repeat(MAX_LIVES);
$('ammo').innerHTML = '<i></i>'.repeat(MAX_AMMO);
const shown: Record<string, unknown> = {};
/** Touches the DOM only when a value changed. */
function once<T>(key: string, v: T, f: (v: T) => void) { if (shown[key] !== v) { shown[key] = v; f(v); } }
const replay = (id: string) => { const e = $(id); e.classList.remove('on'); void e.offsetWidth; e.classList.add('on'); };

function hud() {
  once('score', game.score, v => { $('score').textContent = v.toLocaleString('en'); });
  once('streak', game.streak >= 5 ? `${game.streak} in a row, ${game.multiplier}x` : '', v => { $('streak').textContent = v; });
  once('lives', game.lives, v => {
    $('lives').setAttribute('aria-label', `${v} lives left`);
    [...$('lives').children].forEach((e, i) => e.classList.toggle('out', i >= v));
  });
  once('ammo', game.ammo, v => {
    $('ammo').setAttribute('aria-label', `${v} shots left`);
    [...$('ammo').children].forEach((e, i) => e.classList.toggle('out', i >= v));
  });
  const help = game.enemies.some(e => e.type === 'civilian' && e.state !== 'dying');
  once('prompt', !game.ammo ? (hand ? 'Point off screen to reload' : 'Press R or right-click to reload') : help ? "Don't shoot the living" : '', v => { $('prompt').textContent = v; });
  $('prompt').classList.toggle('help', help && game.ammo > 0);
  const boss = game.boss;
  once('boss', !!boss, v => { $('boss').hidden = !v; });
  if (boss) once('bosshp', Math.max(0, boss.hp / boss.maxHp), v => { $('bosshp').style.width = `${v * 100}%`; });
}

function react() {
  for (const e of game.drain()) switch (e.kind) {
    case 'shot': sound.shot(); break;
    case 'dry': sound.dry(); break;
    case 'reload': sound.reload(); break;
    case 'hit': sound.hit(); stage.onHit(e.id, false); break;
    case 'kill': sound.kill(); stage.onHit(e.id, true); break;
    case 'spawn': if (e.type === 'boss') sound.roar(); else if (e.type !== 'civilian') sound.groan(); break;
    case 'hurt': sound.hurt(); stage.onHurt(); replay('wound'); break;
    case 'throw': sound.throwing(); break;
    case 'deflect': sound.clang(); break;
    case 'rescued': sound.good(); break;
    case 'civilianshot': sound.bad(); break;
    case 'bossroar': sound.roar(); break;
    case 'title': $('card').textContent = e.text; replay('card'); break;
    case 'won': sound.win(); endAt = performance.now(); break;
    case 'dead': sound.lose(); endAt = performance.now(); break;
  }
}

let last = performance.now();
function frame(now: number) {
  const gap = now - last, dt = Math.min(0.1, gap / 1000);
  last = now;
  if (mode === 'play') {
    game.update(dt);
    react();
    hud();
    if ((game.phase === 'won' || game.phase === 'dead') && now > endAt + 1600) finish(game.phase === 'won');
  }
  const idle = mode === 'menu' || mode === 'loading' || mode === 'center' || mode === 'kicks';
  $('cross').hidden = idle && !(hand && mode === 'menu') || (!hand && mode !== 'play');
  const k = hand ? 1 - Math.exp(-dt * 28) : 1;
  drawn = { x: drawn.x + (aim.x - drawn.x) * k, y: drawn.y + (aim.y - drawn.y) * k };
  $('cross').style.transform = `translate(${drawn.x * innerWidth}px, ${drawn.y * innerHeight}px)`;
  stage.aim = idle && !hand ? { x: 0.62 + Math.sin(now / 2600) * 0.16, y: 0.5 } : drawn;
  stage.pace(mode === 'play' ? gap : null);
  stage.render(game, mode === 'pause' ? 0 : dt);
  requestAnimationFrame(frame);
}
menu();
requestAnimationFrame(frame);

if (import.meta.env.DEV) Object.assign(window, { debug: { stage, gestures, get game() { return game; }, get mode() { return mode; } } });
