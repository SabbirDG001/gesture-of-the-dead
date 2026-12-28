"""Bakes the game's surface textures into public/textures. Needs numpy and Pillow.

    python3 scripts/textures.py

Every operation wraps around the edges, so the results tile without seams.
Each surface gives <name>_color, <name>_normal (OpenGL) and <name>_rough.
"""
from pathlib import Path
import numpy as np
from PIL import Image

N = 1024
OUT = Path(__file__).resolve().parent.parent / 'public' / 'textures'
V, U = np.mgrid[0:N, 0:N] / N  # V runs down the image
FY, FX = np.meshgrid(np.fft.fftfreq(N) * N, np.fft.fftfreq(N) * N, indexing='ij')


def noise(rng, f0, slope=1.6, stretch=1.0, f1=N):
    """Wrapping fractal noise: mean 0, deviation 1. `stretch` > 1 draws it out along V."""
    f = np.hypot(FX, FY * stretch)
    amp = np.where((f >= f0) & (f <= f1), (np.maximum(f, 1e-6) / f0) ** -slope, 0)
    a = np.fft.ifft2(np.fft.fft2(rng.standard_normal((N, N))) * amp).real
    return (a - a.mean()) / a.std()


def blur(a, px):
    return np.fft.ifft2(np.fft.fft2(a) * np.exp(-2 * (np.pi * px / N) ** 2 * (FX ** 2 + FY ** 2))).real


def step(lo, hi, x):
    t = np.clip((x - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, k):
    return a + (b - a) * (k[..., None] if np.ndim(b) == 1 or np.ndim(a) == 3 else k)


def rgb(*c):
    return np.array(c, float) / 255


def solid(c):
    return np.ones((N, N, 3)) * c


def stamp(rng, count, size, paint):
    """Calls paint(rows, cols, dx, dy) on `count` small wrapping patches; offsets are in pixels."""
    for _ in range(count):
        cx, cy, r = rng.uniform(0, N), rng.uniform(0, N), int(size)
        ys, xs = np.arange(int(cy) - r, int(cy) + r + 1), np.arange(int(cx) - r, int(cx) + r + 1)
        dy, dx = np.meshgrid(ys - cy, xs - cx, indexing='ij')
        paint(np.ix_(ys % N, xs % N), dx, dy)


def save(name, color, height, rough, bump):
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * bump
    dy = (np.roll(height, 1, 0) - np.roll(height, -1, 0)) * bump
    n = np.stack([-dx, -dy, np.ones_like(dx)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    OUT.mkdir(parents=True, exist_ok=True)
    img = lambda a: Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8))
    img(color).save(OUT / f'{name}_color.webp', quality=82, method=6)
    img(n * 0.5 + 0.5).save(OUT / f'{name}_normal.webp', quality=76, method=6)
    img(np.repeat(np.clip(rough, 0.04, 1)[..., None], 3, -1)).save(OUT / f'{name}_rough.webp', quality=70, method=6)


def limestone():
    """Weathered blocks, chiseled edges, crumbled lime mortar, pitting, damp crevices."""
    rng = np.random.default_rng(11)
    # Ragged edges: look the block up at a slightly displaced position.
    wob = lambda: 0.0035 * noise(rng, 9, 1.2) + 0.0012 * noise(rng, 60, 0.8)
    u, v = (U + wob()) % 1, (V + wob()) % 1
    tops = np.concatenate([[0], np.cumsum(np.array([1, .8, 1.15, .9, 1.05, .85])) / 5.75])
    edge, tone, lean, warm = (np.zeros((N, N)) for _ in range(4))
    for i in range(6):
        w = rng.uniform(0.75, 1.35, 4 if i % 2 else 3)
        cuts = np.concatenate([[0], np.cumsum(w / w.sum())])
        x = (u - rng.uniform(0, 1)) % 1
        for a, b in zip(cuts, cuts[1:]):
            m = (v >= tops[i]) & (v < tops[i + 1]) & (x >= a) & (x < b)
            du, dv = np.minimum(x - a, b - x)[m], np.minimum(v - tops[i], tops[i + 1] - v)[m]
            r = 0.03
            edge[m] = r - np.hypot(np.maximum(r - du, 0), np.maximum(r - dv, 0))
            tone[m], warm[m] = rng.uniform(-1, 1), rng.uniform(-1, 1)
            lean[m] = rng.uniform(-.25, .25) + (x[m] - a) * rng.uniform(-1, 1) + (v[m] - tops[i]) * rng.uniform(-1, 1)
    face = step(0.005, 0.014, edge)
    big, mid, fine = noise(rng, 3), noise(rng, 14, 1.3), noise(rng, 90, 0.7)
    chisel = np.maximum(0, noise(rng, 40, 0.9, 0.25)) * (1 - step(0.012, 0.03, edge))
    pits = step(1.35, 2.1, noise(rng, 55, 0.5)) * step(-0.6, 0.8, noise(rng, 6))
    height = face * (1 + 0.5 * lean + 0.09 * mid + 0.03 * fine - 0.22 * chisel - 0.35 * pits) + (1 - face) * (0.25 + 0.09 * noise(rng, 50, 0.6))
    damp = np.clip(step(0.2, 1.6, big + 0.4 * mid) * 0.5 + (1 - step(0, 0.02, edge)) * step(-0.2, 1.4, big) * 0.6, 0, 1)
    c = mix(solid(rgb(176, 168, 148)), rgb(140, 138, 130), step(-1, 1, tone + 0.5 * mid))
    c = mix(c, rgb(186, 164, 126), 0.3 * step(0, 1, warm))
    c = mix(c, rgb(158, 150, 132), 1 - face)
    c = mix(c, rgb(92, 100, 74), 0.35 * step(0.7, 2, noise(rng, 5) + 0.5 * mid) * (1 - 0.5 * face))
    c = c * (1 + 0.06 * mid + 0.05 * fine - 0.3 * pits - 0.25 * (1 - step(0, 0.012, edge)))[..., None] * (1 - 0.38 * damp)[..., None]
    save('limestone', c, height, 0.93 - 0.35 * damp + 0.03 * fine, 5.5)


def oak():
    """Aged boards with open pores, small bevels, nails and scuffs, satin finish."""
    rng = np.random.default_rng(22)
    boards = 8
    b = np.minimum((U * boards).astype(int), boards - 1)
    x = U * boards - b
    ring, pore, streak, wave = noise(rng, 3, 1.4, 9), noise(rng, 70, 0.4, 22), noise(rng, 25, 0.8, 40), noise(rng, 2, 2, 3)
    pick = lambda a, shift: a[(np.arange(N)[:, None] + shift[b]) % N, np.arange(N)[None, :]]
    shift = rng.integers(0, N, boards)
    ring, pore, streak = pick(ring, shift), pick(pore, shift), pick(streak, shift)
    joint = rng.uniform(0, 1, boards)[b]
    second = (joint + rng.uniform(0.35, 0.65, boards)[b]) % 1
    along = np.minimum(*[np.minimum((V - j) % 1, (j - V) % 1) for j in (joint, second)])
    part = ((V - joint) % 1 < (second - joint) % 1).astype(int)
    tone = rng.uniform(-1, 1, (boards, 2))[b, part]
    gap = np.minimum(np.minimum(x, 1 - x) / boards, along)
    bevel = step(0.0008, 0.005, gap)
    grain = 0.5 + 0.5 * np.sin(7 * ring + 9 * x + 3 * tone + wave)
    pores = step(1.1, 1.9, pore)
    walk = (0.5 - 0.5 * np.cos(2 * np.pi * U)) * step(-0.6, 1.2, noise(rng, 4))
    scuff = np.clip(step(1.5, 2.3, noise(rng, 30, 0.5, 6)) + step(1.7, 2.4, noise(rng, 24, 0.5, 0.2)), 0, 1) * (0.25 + walk)
    c = mix(solid(rgb(150, 108, 68)), rgb(108, 72, 43), 0.65 * grain)
    c = c * (1 + 0.17 * tone + 0.07 * streak)[..., None]
    c = mix(c, rgb(150, 132, 108), 0.25 * walk + 0.3 * scuff)
    c = c * (1 - 0.45 * pores)[..., None] * (0.22 + 0.78 * bevel)[..., None]
    nails = np.zeros((N, N))
    for j in (joint, second):
        for side in (0.018, -0.018):
            for px in (0.22, 0.78):
                dv = (V - j - side + 0.5) % 1 - 0.5
                nails = np.maximum(nails, 1 - step(0.0022, 0.0034, np.hypot((x - px) / boards, dv)))
    c = mix(c, rgb(42, 38, 36), nails)
    height = bevel * (1 + 0.05 * tone) - 0.09 * pores - 0.05 * grain - 0.03 * scuff + 0.02 * streak - 0.1 * nails
    save('oak', c, height, 0.55 + 0.12 * pores + 0.13 * scuff + 0.1 * walk + 0.05 * grain + 0.3 * (1 - bevel), 7)


def steel():
    """Powder-coated panels: chips along the seams, bare scratches, rust streaks, pebbled coat."""
    rng = np.random.default_rng(33)
    seam = np.minimum(np.minimum(U, 1 - U), np.minimum(V, 1 - V))
    lip = step(0.002, 0.007, seam)
    n = noise(rng, 7, 1.1)
    chips = step(2.05, 2.15, n + 1.7 * np.exp(-seam / 0.02) + 0.3 * noise(rng, 50, 0.7))
    line = lambda: step(3.0, 3.4, noise(rng, 45, 0.2, 14) + 0.5 * noise(rng, 3))
    scratch = np.clip(line() + line().T, 0, 1)
    bare = np.clip(chips + scratch, 0, 1)
    # Rust bleeds out of the chips and runs downwards: a one-sided wrapping blur.
    k = np.exp(-np.arange(N) / 85.0)
    run = np.fft.ifft(np.fft.fft(chips, axis=0) * np.fft.fft(k / k.sum())[:, None], axis=0).real
    streaks = np.clip(run * 2.6, 0, 1) * step(-0.4, 1.2, noise(rng, 30, 0.7, 30))
    rust = np.clip(0.85 * blur(chips, 5) * step(-0.7, 0.8, noise(rng, 25)) + 0.7 * streaks, 0, 1)
    pebble = blur(noise(rng, 110, 0.1, 1, 260), 1)
    c = mix(solid(rgb(58, 70, 70)), rgb(44, 53, 55), step(-1, 1, noise(rng, 3)))
    c = c * (1 + 0.05 * pebble / pebble.std())[..., None]
    c = mix(c, rgb(142, 146, 146), bare)
    c = mix(c, rgb(122, 62, 28) * 0.95, rust)
    rivets = np.zeros((N, N))
    for t in np.arange(8) / 8 + 1 / 16:
        for a, b_ in ((U, V), (V, U)):
            for s in (0.035, 0.965):
                rivets = np.maximum(rivets, np.sqrt(np.clip(1 - ((a - s) ** 2 + (b_ - t) ** 2) / 0.0095 ** 2, 0, 1)))
    c = c * (0.35 + 0.65 * lip)[..., None] * (1 + 0.15 * rivets)[..., None]
    height = lip + 0.05 * pebble / pebble.std() * (1 - bare) - 0.16 * chips - 0.08 * scratch + 0.8 * rivets + 0.05 * rust * noise(rng, 90, 0.4)
    save('steel', c, height, 0.6 - 0.22 * bare + 0.33 * rust + 0.02 * pebble, 6)


def dirt():
    """Packed forest path: pebbles, pine needles, two shallow ruts, damp patches."""
    rng = np.random.default_rng(44)
    big, mid, fine = noise(rng, 2), noise(rng, 12, 1.2), noise(rng, 80, 0.6)
    bend = 0.012 * np.sin(2 * np.pi * V) + 0.004 * noise(rng, 5, 2)
    rut = sum(np.exp(-(((U + bend - c) / 0.062) ** 2) ** 1.5) for c in (0.25, 0.75))
    height = 0.35 * big * 0.3 + 0.16 * mid + 0.07 * fine - 0.75 * rut
    damp = np.clip(step(0.2, 1.5, big + 0.4 * mid + 0.9 * rut), 0, 1)
    c = mix(solid(rgb(112, 88, 62)), rgb(84, 64, 44), step(-1, 1, mid))
    c = c * (1 + 0.09 * fine)[..., None] * (1 - 0.42 * damp)[..., None]
    rough = 0.96 - 0.4 * damp
    kinds = [rgb(134, 128, 116), rgb(108, 102, 94), rgb(150, 136, 112), rgb(90, 88, 86)]

    def pebble(at, dx, dy):
        r, q, t = 3 + 13 * rng.random() ** 3, rng.uniform(0.6, 1), rng.uniform(0, np.pi)
        col = kinds[rng.integers(4)] * rng.uniform(0.75, 1.1)
        a, b_ = dx * np.cos(t) + dy * np.sin(t), (dy * np.cos(t) - dx * np.sin(t)) / q
        d = np.hypot(a, b_) / r * (1 + 0.12 * np.sin(3 * np.arctan2(b_, a) + t))
        m = 1 - step(0.86, 1.02, d)
        c[at] = c[at] * (1 - 0.35 * (1 - step(1, 1.45, d)))[..., None]
        c[at] = mix(c[at], col * (1 + 0.05 * fine[at])[..., None], m)
        height[at] += m * np.sqrt(np.clip(1 - d * d, 0, 1)) * r * 0.075
        rough[at] = rough[at] * (1 - m) + 0.75 * m

    def needle(at, dx, dy):
        t, half, arc = rng.uniform(0, np.pi), rng.uniform(13, 26), rng.uniform(-.006, .006)
        a, b_ = dx * np.cos(t) + dy * np.sin(t), dy * np.cos(t) - dx * np.sin(t)
        m = (1 - step(0.7, 1.7, np.abs(b_ - arc * a * a))) * (1 - step(half - 2, half, np.abs(a)))
        c[at] = mix(c[at], rgb(142, 96, 50) * rng.uniform(0.65, 1.15), 0.9 * m)
        height[at] += 0.12 * m

    stamp(rng, 620, 24, pebble)
    stamp(rng, 900, 28, needle)
    save('dirt', c, height, rough, 4)


if __name__ == '__main__':
    for make in (limestone, oak, steel, dirt):
        make()
    for f in sorted(OUT.iterdir()):
        print(f'{f.name:24} {f.stat().st_size // 1024} KB')
