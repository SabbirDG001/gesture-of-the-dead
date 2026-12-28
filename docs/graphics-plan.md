# Graphics upgrade plan

Target: 60 FPS at 1080p on a laptop with integrated graphics, with hand tracking on the CPU.
Limits: 150 draw calls with 4 enemies, 4 ms of added GPU time, 2 MB of added downloads.

1. **Grounding and cheaper enemies (done).** Painted contact shade where surfaces meet, soft
   shadows under figures, a cold rim light, enemy parts merged per joint, shaders warmed up on the title screen.
2. **Glow and air (done).** Additive halo sprites on candles, windows and eyes, dust in the flashlight
   beam, low ground mist, a gradient night sky with a moon. No full-screen passes.
3. **Adaptive resolution (done).** Lower the pixel ratio in small steps when frames run slow, raise it again when they recover.
4. **Plain surfaces (done).** Baked detail for gravestones, wallpaper, grass and cloth. Figures stay flat shaded.
5. **Finish (done).** Color grading inside the existing tone mapping step, bullet-hole decals, gentle tree
   sway (off with reduced motion).

Dropped: screen-space ambient occlusion, full-screen bloom and volumetric light. Each needs extra
full-screen passes, which is the main risk on integrated graphics.
