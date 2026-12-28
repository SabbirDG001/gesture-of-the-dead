import * as THREE from 'three';

let seed = 7;
export const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

function paint(size: number, repeat: [number, number], draw: (c: CanvasRenderingContext2D, s: number) => void) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const c = cv.getContext('2d')!;
  draw(c, size);
  // Grime over everything.
  for (let i = 0; i < 900; i++) {
    c.fillStyle = `rgba(${rnd() < 0.8 ? '0,0,0' : '190,170,120'},${rnd() * 0.09})`;
    const r = rnd() * size * 0.05;
    c.fillRect(rnd() * size, rnd() * size, r, r * (0.4 + rnd() * 2));
  }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(...repeat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export const wallpaper = (base: string, ink: string, rx: number, ry: number) =>
  paint(256, [rx, ry], (c, s) => {
    c.fillStyle = base; c.fillRect(0, 0, s, s);
    c.fillStyle = ink;
    for (let i = 0; i < 4; i++) c.fillRect((i * s) / 4, 0, 3, s);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      const cx = (x + 0.5) * (s / 4), cy = (y + (x % 2) / 2 + 0.25) * (s / 4);
      for (const [dx, dy, w, h] of [[0, -9, 5, 13], [0, 9, 4, 10], [-8, 0, 7, 5], [8, 0, 7, 5]]) {
        c.beginPath(); c.ellipse(cx + dx, cy + dy, w, h, 0, 0, 7); c.fill();
      }
    }
  });

export const planks = (base: [number, number, number], rx: number, ry: number) =>
  paint(256, [rx, ry], (c, s) => {
    for (let i = 0; i < 8; i++) {
      const k = 0.75 + rnd() * 0.4;
      c.fillStyle = `rgb(${base.map(v => v * k).join(',')})`;
      c.fillRect((i * s) / 8, 0, s / 8 - 2, s);
      c.fillStyle = 'rgba(0,0,0,.25)';
      for (let g = 0; g < 7; g++) c.fillRect((i * s) / 8 + rnd() * 28, 0, 1, s);
      c.fillStyle = '#050403';
      c.fillRect((i * s) / 8, rnd() * s, s / 8, 3);
    }
  });

export const stone = (base: [number, number, number], rx: number, ry: number) =>
  paint(256, [rx, ry], (c, s) => {
    c.fillStyle = '#08090a'; c.fillRect(0, 0, s, s);
    for (let y = 0; y < 8; y++) for (let x = -1; x < 4; x++) {
      const k = 0.65 + rnd() * 0.5;
      c.fillStyle = `rgb(${base.map(v => v * k).join(',')})`;
      c.fillRect(x * 64 + (y % 2) * 32 + 2, y * 32 + 2, 60, 28);
    }
  });

export const earth = (rx: number, ry: number) =>
  paint(256, [rx, ry], (c, s) => {
    c.fillStyle = '#23281c'; c.fillRect(0, 0, s, s);
    for (let i = 0; i < 2600; i++) {
      c.fillStyle = ['#2f3822', '#1a1e14', '#3b3a26', '#15180f'][Math.floor(rnd() * 4)];
      c.fillRect(rnd() * s, rnd() * s, 2, 3 + rnd() * 6);
    }
  });
