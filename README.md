# Gesture of the Dead

A rail shooter in your browser, in the spirit of the arcade light-gun classics. Your webcam-tracked hand is the gun.

**Play it: https://sabbirahamadsiam.dpdns.org/gesture-of-the-dead/**

## How to play

| | Hand | Mouse |
|---|---|---|
| Aim | Two fingers out, thumb up, pointed at the screen | Move |
| Fire | Kick your wrist up, like recoil | Click |
| Reload | Point off screen | R, right-click, or leave the window |
| Pause | Esc or P (also when your hand is gone) | Esc or P |

You have six shots per load and five lives. Aim for heads. Shoot hatchets out of the air.
Don't shoot people shouting HELP: that costs a life, and letting them escape returns one.

Video is processed in the browser and never uploaded.

## Run it

```bash
npm install
npm run dev
```

`npm test` runs the logic tests. `npm run build` writes a static site to `dist/` that works from
any https host (browsers only allow the camera over https or on localhost).

## Where things are

- `src/input`: hand tracking, the recoil trigger (`recoil.ts`), aim, reload and calibration
- `src/game`: rules, enemies and the level (`level.ts` lists every fight)
- `src/render`: the mansion, enemies and effects
- `src/render/scatter.ts`: seed, density, drift, size and tint of the trees and gravestones
- `scripts/textures.py`: bakes the limestone, oak, steel, dirt, gravestone, wallpaper, grass and clothing textures in `public/textures`
- `docs/superpowers`: design and plan

Built with Three.js and MediaPipe Hand Landmarker (Apache 2.0).

## Hosting

Every push to `main` is tested and published to GitHub Pages by `.github/workflows/pages.yml`.
