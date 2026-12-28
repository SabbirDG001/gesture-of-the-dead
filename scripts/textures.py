"""Bakes the game's surface textures into public/textures. Needs numpy and Pillow.

    python3 scripts/textures.py            # everything
    python3 scripts/textures.py grass      # only the named ones

Every operation wraps around the edges, so the results tile without seams.
Each surface gives <name>_color, <name>_normal (OpenGL) and, unless its finish is even, <name>_rough.
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont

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


def save(name, color, height, rough, bump, size=N):
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * bump
    dy = (np.roll(height, 1, 0) - np.roll(height, -1, 0)) * bump
    n = np.stack([-dx, -dy, np.ones_like(dx)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    OUT.mkdir(parents=True, exist_ok=True)
    img = lambda a, px=size: Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).resize((px, px), Image.BOX)
    img(color).save(OUT / f'{name}_color.webp', quality=82, method=6)
    img(n * 0.5 + 0.5).save(OUT / f'{name}_normal.webp', quality=76, method=6)
    if rough is not None:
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


def headstone():
    """Four carved gravestone faces in a 2 x 2 sheet: weathered granite, lichen, moss at the foot."""
    rng = np.random.default_rng(55)
    font = Path(__file__).resolve().parent.parent / 'node_modules/@fontsource/grenze-gotisch/files/grenze-gotisch-latin-700-normal.woff2'
    H = N // 2  # one face: 1 m wide, 1.25 m tall, slab from x 0.16 to 0.84 and y 0.1 to 1.24
    px = lambda x, y: (x * H, H - y / 1.25 * H)
    sheet = Image.new('L', (N, N))

    def face(i, draw):
        im = Image.new('L', (H, H))
        d = ImageDraw.Draw(im)
        rim = [px(0.5 + 0.29 * np.cos(a), 0.9 + 0.29 * np.sin(a)) for a in np.linspace(0, np.pi, 40)]
        d.line([px(0.79, 0.3), *rim, px(0.21, 0.3), px(0.79, 0.3)], fill=255, width=5, joint='curve')
        draw(d)
        sheet.paste(im, (i % 2 * H, i // 2 * H))

    def text(d, y, words, size):
        d.text(px(0.5, y), words, fill=255, font=ImageFont.truetype(str(font), size), anchor='mm')

    def rules(d, *ys):
        for y in ys:
            w = rng.uniform(0.1, 0.17)
            d.line([px(0.5 - w, y), px(0.5 + w, y)], fill=200, width=5)

    def cross(d):
        d.rectangle([*px(0.465, 1.08), *px(0.535, 0.56)], fill=255)
        d.rectangle([*px(0.35, 0.94), *px(0.65, 0.865)], fill=255)
        rules(d, 0.48, 0.41)

    def skull(d):
        d.ellipse([*px(0.37, 1.09), *px(0.63, 0.8)], fill=255)
        d.rectangle([*px(0.43, 0.85), *px(0.57, 0.74)], fill=255)
        for x in (0.445, 0.555):
            d.ellipse([*px(x - 0.036, 0.955), *px(x + 0.036, 0.87)], fill=0)
        d.polygon([px(0.5, 0.875), px(0.48, 0.835), px(0.52, 0.835)], fill=0)
        for x in (0.465, 0.5, 0.535):
            d.line([px(x, 0.8), px(x, 0.74)], fill=0, width=3)
        for s in (-1, 1):
            d.line([px(0.5 - s * 0.17, 0.69), px(0.5 + s * 0.17, 0.56)], fill=255, width=15)
        rules(d, 0.47, 0.4)

    face(0, cross)
    face(1, lambda d: (text(d, 0.9, 'R.I.P.', 118), rules(d, 0.72, 0.64, 0.56, 0.44)))
    face(2, skull)
    face(3, lambda d: (text(d, 0.95, 'Rest', 108), text(d, 0.74, 'Uneasy', 82), rules(d, 0.55, 0.46)))
    big, mid, fine = noise(rng, 5), noise(rng, 26, 1.1), noise(rng, 150, 0.5)
    worn = step(-1.6, 0.4, big + 0.5 * mid)
    cut = blur(np.asarray(sheet, float) / 255, 1.3) * (0.35 + 0.65 * worn)
    y = (1 - (V * 2) % 1) * 1.25  # metres above the ground
    lichen = step(1.0, 1.35, noise(rng, 16, 1.1) + 0.25 * fine)
    moss = np.clip(1 - y / (0.34 + 0.12 * big), 0, 1) * step(-0.8, 0.5, mid)
    c = mix(solid(rgb(150, 152, 148)), rgb(118, 122, 122), step(-1.2, 1.2, mid)) * (1 + 0.09 * fine)[..., None]
    runs = step(0.6, 2, noise(rng, 14, 1, 12))
    c = c * (1 - 0.25 * runs)[..., None] * (1 - 0.6 * cut)[..., None]
    c = mix(c, rgb(158, 160, 122), 0.55 * lichen)
    c = mix(c, rgb(66, 82, 44), 0.85 * moss)
    chip = step(1.9, 2.3, noise(rng, 30, 0.9))
    height = 0.1 * mid + 0.05 * fine - 1.1 * cut + 0.12 * lichen + 0.2 * moss - 0.4 * chip
    save('headstone', c, height, None, 5)


def damask():
    """Old damask wallpaper in greys, tinted per room: satin print, pasted seams, damp stains, scuffs."""
    rng = np.random.default_rng(66)
    wob = 0.0012 * noise(rng, 12, 1.2)
    ink = np.zeros((N, N))

    def leaf(x, y, cx, cy, length, width, turn, bend=0.0):
        for s in (-1, 1):  # mirrored left and right
            dx, dy = s * x - cx, y - cy
            a, b = dx * np.sin(turn) + dy * np.cos(turn), dx * np.cos(turn) - dy * np.sin(turn)
            t = np.clip(a / length, 0, 1)
            gap = width * np.sin(np.pi * t ** 0.75) - np.abs(b - bend * t * t)
            on = step(-0.0012, 0.0012, gap) * (a > 0) * (a < length)
            vein = step(0.0008, 0.0022, np.abs(b - bend * t * t)) if width > 0.016 else 1
            ink[:] = np.maximum(ink, on * vein)

    for col, drop in ((0.25, 0.25), (0.75, 0.0)):  # half-drop repeat
        x = (U + wob - col + 0.5) % 1 - 0.5
        y = ((drop - V + wob) % 0.5 + 0.25) % 0.5 - 0.25  # up is positive
        near = np.abs(x) < 0.25 + 0.13
        x = np.where(near, x, 9)
        edge = 0.25 + 0.115 * np.cos(4 * np.pi * y)
        for off, w in ((0, 0.0065), (-0.02, 0.0022)):
            ink[:] = np.maximum(ink, 1 - step(w - 0.001, w + 0.001, np.abs(np.abs(x) - edge - off)))
        # A pomegranate: ringed bulb with a small crown, cradled by two pairs of curling leaves on a stem.
        bulb = np.hypot(x / 0.062, (y - 0.01) / 0.08)
        ink[:] = np.maximum(ink, np.maximum(step(0.86, 0.9, bulb) - step(1.0, 1.04, bulb), 1 - step(0.62, 0.66, bulb)))
        lattice = np.minimum(np.abs(((x + y) * 34) % 1 - 0.5), np.abs(((x - y) * 34) % 1 - 0.5))
        ink[:] = np.where(bulb < 0.6, np.minimum(ink, step(0.05, 0.1, lattice)), ink)
        leaf(x, y, 0, 0.092, 0.075, 0.013, 0)
        leaf(x, y, 0.012, 0.088, 0.07, 0.01, 0.55, 0.018)
        leaf(x, y, 0.0, -0.15, 0.23, 0.02, 0.75, -0.095)
        leaf(x, y, 0.0, -0.17, 0.2, 0.019, 1.15, -0.02)
        leaf(x, y, 0.0, -0.15, 0.1, 0.012, 1.9, 0.05)
        ink[:] = np.maximum(ink, (1 - step(0.003, 0.0045, np.abs(x))) * (y < -0.07) * (y > -0.21))
    big, mid, fine = noise(rng, 2), noise(rng, 14, 1.2), noise(rng, 120, 0.5)
    rubbed = step(0.9, 1.9, noise(rng, 7) + 0.4 * fine)
    ink = ink * (1 - 0.65 * rubbed)
    seam = 1 - step(0.0008, 0.003, np.minimum(np.abs(U - 0.5), np.minimum(U, 1 - U)))
    stain = big + 0.35 * mid
    ring = np.exp(-((stain - 0.9) / 0.05) ** 2)
    damp = step(0.9, 1.1, stain)
    crease = step(2.2, 3, np.abs(noise(rng, 20, 0.9, 5)))
    c = mix(solid(rgb(150, 150, 150)), rgb(226, 222, 212), ink)
    c = c * (1 + 0.05 * mid + 0.035 * fine)[..., None]
    c = mix(c, c * rgb(214, 186, 140), np.clip(0.3 * damp + 0.45 * ring, 0, 1))
    c = c * (1 - 0.45 * seam - 0.25 * crease)[..., None]
    height = 0.35 * ink + 0.05 * fine + 0.12 * mid - 0.5 * seam + 0.4 * crease
    save('damask', c, height, 0.92 - 0.34 * ink + 0.04 * fine - 0.12 * damp, 1.7, 512)


def grass():
    """Trodden winter grass: blades in every direction over dark soil, with fallen leaves."""
    rng = np.random.default_rng(77)
    big, mid, fine = noise(rng, 3), noise(rng, 14, 1.2), noise(rng, 90, 0.6)
    c = mix(solid(rgb(58, 52, 36)), rgb(38, 38, 26), step(-1, 1, mid)) * (1 + 0.1 * fine)[..., None]
    height = 0.1 * mid + 0.06 * fine
    kinds = [rgb(82, 96, 50), rgb(62, 78, 42), rgb(104, 102, 60), rgb(124, 112, 70), rgb(48, 64, 38)]
    count = 11000

    def blade(at, dx, dy):
        k = blade.n / count  # later blades lie on top, lighter and higher
        blade.n += 1
        if rng.random() > 0.55 + 0.35 * big[at][20, 20]:
            return
        t, half, arc = rng.uniform(0, 2 * np.pi), rng.uniform(9, 19), rng.uniform(-0.02, 0.02)
        a, b = dx * np.cos(t) + dy * np.sin(t), dy * np.cos(t) - dx * np.sin(t)
        along = np.clip((a + half) / (2 * half), 0, 1)
        m = (1 - step(0, 1.1, np.abs(b - arc * a * a) - 2.1 * (1 - along))) * (np.abs(a) < half)
        c[at] = mix(c[at], kinds[rng.integers(5)] * (0.45 + 0.6 * k) * rng.uniform(0.8, 1.2), m * (0.5 + 0.5 * along))
        height[at] = height[at] * (1 - m) + m * (0.2 + 0.9 * k + 0.25 * along)

    def leaf(at, dx, dy):
        t, size = rng.uniform(0, 2 * np.pi), rng.uniform(9, 16)
        a, b = (dx * np.cos(t) + dy * np.sin(t)) / size, (dy * np.cos(t) - dx * np.sin(t)) / size
        m = 1 - step(-0.05, 0.05, np.abs(b) - 0.5 * (1 - a * a) * (np.abs(a) < 1) * (1 + 0.15 * np.sin(14 * a)) + 0.02)
        rib = 1 - step(0.02, 0.07, np.abs(b))
        c[at] = mix(c[at], rgb(118, 76, 40) * rng.uniform(0.55, 1.15), m)
        c[at] = c[at] * (1 - 0.3 * rib * m)[..., None]
        height[at] = height[at] * (1 - m) + m * (1.15 + 0.5 * np.abs(b))

    blade.n = 0
    stamp(rng, count, 20, blade)
    stamp(rng, 70, 18, leaf)
    c = c * (1 + 0.1 * step(-1, 1, big) - 0.05)[..., None]
    save('grass', c, height, None, 2.2)


def wear():
    """Color multipliers for the figures (mid grey changes nothing): worn cloth above, dead skin below."""
    rng = np.random.default_rng(88)
    big, mid, fine = noise(rng, 3), noise(rng, 14, 1.2), noise(rng, 90, 0.6)
    weave = np.sin(2 * np.pi * U * 128) * 0.5 + np.sin(2 * np.pi * V * 128 + np.pi * np.floor(U * 128)) * 0.5
    fold = noise(rng, 5, 1.8, 4)
    cloth = solid(0.5 * np.ones(3)) * (1 + 0.1 * weave + 0.13 * fold + 0.08 * mid)[..., None]
    cloth = mix(cloth, rgb(70, 54, 36), 0.7 * step(0.7, 1.9, big + 0.5 * mid))
    cloth = mix(cloth, rgb(84, 18, 14), 0.8 * step(1.5, 1.8, noise(rng, 4, 2.6)))
    cloth = mix(cloth, rgb(22, 20, 18), step(2.1, 2.2, noise(rng, 7, 2.4)))  # holes
    skin = solid(0.5 * np.ones(3)) * (1 + 0.1 * mid + 0.07 * fine)[..., None]
    skin = mix(skin, rgb(92, 78, 104), 0.5 * step(0.4, 1.7, noise(rng, 5)))
    vein = np.exp(-(noise(rng, 5, 2) / 0.05) ** 2) * step(-0.3, 0.8, noise(rng, 4))
    skin = mix(skin, rgb(58, 74, 78), 0.55 * vein)
    skin = mix(skin, rgb(96, 30, 24), 0.8 * step(1.9, 2.1, noise(rng, 7, 2.4)))
    half = lambda a: Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).resize((512, 512), Image.BOX)
    out = Image.new('RGB', (512, 1024))
    out.paste(half(cloth), (0, 0))
    out.paste(half(skin), (0, 512))
    out.save(OUT / 'wear.webp', quality=78, method=6)


if __name__ == '__main__':
    ALL = (limestone, oak, steel, dirt, headstone, damask, grass, wear)
    for make in ALL:
        if len(sys.argv) < 2 or make.__name__ in sys.argv[1:]:
            make()
    for f in sorted(OUT.iterdir()):
        print(f'{f.name:24} {f.stat().st_size // 1024} KB')
