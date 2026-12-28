# Gesture of the Dead: design

**Intent.** An online browser game in the spirit of the arcade rail shooter
*The House of the Dead*, where the player's webcam-tracked hand is the gun.
Open a link, point a finger gun, shoot zombies.

## Decided with the owner
- Pointing like a gun aims. **The shot is a recoil: the hand kicks up at the wrist.**
- The pose, from the owner's photo: index and middle fingers out together, thumb up,
  ring and little fingers curled, pointed toward the webcam. A one-finger gun also works.
- The rest was proposed to the owner, who changed only the trigger and the pose.

## Goals
- Single player, laptop/desktop with webcam, nothing to install.
- Video stays in the browser. Hand model is served with the game, no third-party calls.
- Six shots per load; pointing off screen reloads. Mouse fallback without a camera.
- Rails through a 3D haunted mansion, stopping at each fight. One level, about five minutes.
- Shambler, crawler and thrower zombies, plus a boss. Headshots kill faster.
  Thrown objects can be shot down. Five lives; shooting a civilian costs one.
- Score, and a high score saved locally.
- Original low-poly horror look, fog, flashlight, synthesized sound.

## Non-goals
Multiplayer, phones, accounts, online leaderboard, extra levels.

## Anti-goals
Shots that miss because the kick moved the aim; shots fired by simply aiming up;
any Sega names, characters or assets.

## Recoil trigger
- Each frame gives the hand's pitch (elevation of wrist to fingertip, from 3D
  landmarks), its wrist height, and an aim point.
- `kick = pitchRise / kickAngle + min(0.25, wristLift)` over the last 220 ms.
  A shot fires at `kick >= 1`. The cap means moving the hand up to aim never
  fires by itself; some tilt is always needed.
- **The shot lands where the player aimed before the kick began.** The crosshair
  holds there until the hand settles.
- One kick is one shot: the hand must come back down (or rest) before the next.
- A kick never counts as pointing off screen.
- Calibration: hold on a target to set the centre, then kick three times to set `kickAngle`.

## Approaches
1. **Three.js + MediaPipe hand landmarks + own recoil detector** (chosen): real 3D,
   runs locally, and the trigger can be tuned and unit tested.
2. Trained gesture classifier: recognises poses, not a fast motion, and adds delay.
3. 2D sprites (Phaser): lighter, but loses the camera ride that defines the genre.

## Builder's calls
TypeScript, Vite, Vitest. Rescuing a civilian returns a life. Slight aim assist for
hand play, never toward civilians. Menus can be shot. The game pauses when the hand
is gone for 2.5 s or the tab is hidden.
