# Gesture of the Dead Implementation Plan

**Goal:** a playable webcam rail shooter, triggered by recoil.
**Architecture:** pure, tested logic (`src/input`, `src/game`) with thin shells for camera,
Three.js rendering, audio and DOM. Renderer raycasts; the game only receives "enemy N, head/body".
**Tech Stack:** TypeScript, Vite, Three.js, MediaPipe Tasks Vision, Vitest.
**Spec:** `docs/superpowers/specs/2026-12-28-gesture-of-the-dead-design.md`

## Global Constraints
Six shots; five lives; 220 ms kick window; lift capped at 0.25; no third-party requests at runtime.

## Review Focus
- Low webcam frame rate (15 fps): a kick still fires once.
- Raising the hand quickly to aim high: no shot.
- Hand leaves the frame: reload, then pause, never a crash.
- Camera refused or missing: clear message and mouse play.
- Tab hidden for minutes: no burst of damage on return.

## Tasks
- [x] 1. `src/input/recoil.ts` `RecoilDetector.update(HandSample): {fired, aim, holding}`; `tests/recoil.test.ts`
- [x] 2. `src/input/handPose.ts` `toSample(landmarks, world, t)`, `src/input/gesture.ts` `GestureController` (aim map, reload, lost, calibration); `tests/gesture.test.ts`
- [x] 3. `src/game/level.ts` stops and waves, `src/game/game.ts` `Game.update(dt)`, `shoot(hit)`, `reload()`, `drain()`; `tests/game.test.ts`, `tests/level.test.ts`
- [x] 4. `src/render/*` world, enemies, effects, raycast; `src/audio.ts`
- [x] 5. `src/input/handTracker.ts`, `src/main.ts`, HUD, menus, calibration
- [x] 6. Browser check: full mouse run, and a fake webcam feeding a real hand picture that kicks
