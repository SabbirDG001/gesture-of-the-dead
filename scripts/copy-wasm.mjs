// Serve MediaPipe's runtime from our own origin, so nothing is fetched from a CDN.
import { cpSync, mkdirSync } from 'node:fs';
mkdirSync('public/wasm', { recursive: true });
for (const ext of ['js', 'wasm'])
  cpSync(`node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_module_internal.${ext}`, `public/wasm/vision_wasm_module_internal.${ext}`);
