import * as THREE from 'three';

// The film look, added to the tone mapping every surface already goes through, so it costs no extra pass:
// shadows lean teal, highlights lean warm, with a little more contrast and slightly quieter colors in the dark.
const chunk = THREE.ShaderChunk as Record<string, string>;
const slot = 'vec3 CustomToneMapping( vec3 color ) { return color; }';
if (!chunk.tonemapping_pars_fragment.includes(slot)) throw new Error('three.js moved its custom tone mapping hook');
chunk.tonemapping_pars_fragment = chunk.tonemapping_pars_fragment.replace(slot, `
vec3 CustomToneMapping( vec3 color ) {
  vec3 c = sqrt(ACESFilmicToneMapping(color)); // about how bright it will look
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(l), c, 0.88 + 0.24 * smoothstep(0.1, 0.55, l));
  c += vec3(-0.016, 0.004, 0.014) * (1.0 - smoothstep(0.0, 0.5, l));
  c *= mix(vec3(1.0), vec3(1.05, 1.0, 0.92), smoothstep(0.35, 0.9, l));
  c = clamp(c, 0.0, 1.0);
  c = mix(c, c * c * (3.0 - 2.0 * c), 0.22);
  return c * c;
}`);

export const FILM = THREE.CustomToneMapping;
