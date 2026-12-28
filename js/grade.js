// Colour grade: the last pass, from game colours to film colours. Bright light rolls off softly instead of clipping,
// shadows turn cool, highlights warm, loud greens calm down, the corners darken a little and a fine grain lies over it.
import * as THREE from 'three';

const V = (r, g, b) => new THREE.Vector3(r, g, b);
// curve = contrast, cool = colour added to the shadows, warm = to the highlights, tint = exposure and white balance, shade = darkness of the corners
const FILM = {
  evening: { curve: 0.32, cool: V(-0.012, 0.012, 0.034), warm: V(0.05, 0.016, -0.034), tint: V(1.12, 1.09, 1.05), colour: 1.08, shade: 0.26 },
  night: { curve: 0.2, cool: V(-0.012, 0.008, 0.022), warm: V(0.07, 0.024, -0.04), tint: V(1.15, 1.18, 1.19), colour: 1.1, shade: 0.28 },
};
export const gradeUniforms = () => ({ curve: { value: 0 }, cool: { value: V(0, 0, 0) }, warm: { value: V(0, 0, 0) }, tint: { value: V(1, 1, 1) }, colour: { value: 1 }, shade: { value: 0 }, wide: { value: 1 }, seed: { value: 0 }, graded: { value: 0 } });
export function setGrade(uniforms, mood) { const F = FILM[mood] || FILM.evening; for (const k in F) uniforms[k].value = F[k]; }
export const GRADE = `uniform vec3 cool, warm, tint; uniform float curve, colour, shade, wide, seed, graded;
  vec3 grade(vec3 c, vec2 uv) {
    vec2 q = (uv - 0.5) * vec2(mix(1.0, wide, 0.5), 1.0); c = max(c, 0.0) * tint * (1.0 - shade * smoothstep(0.18, 0.85, dot(q, q) * 1.9)); // like a lens: bright light in the corners stays bright
    c = mix(c, 0.78 + 0.22 * (1.0 - exp((0.78 - c) / 0.22)), step(0.78, c)); // soft shoulder: lamps and neon keep their colour
    c = mix(c, c * c * (3.0 - 2.0 * c), curve);
    float l = dot(c, vec3(0.299, 0.587, 0.114)), dark = 1.0 - l; c += cool * dark * dark * smoothstep(0.0, 0.12, l) + warm * l * smoothstep(0.25, 0.7, l) * smoothstep(1.0, 0.8, l);
    float green = clamp((c.g - max(c.r, c.b)) * 5.0, 0.0, 1.0); c.r += green * 0.035 * c.g; c = mix(vec3(l), c, colour - 0.3 * green); // leaves and grass a little more olive
    float n = fract(sin(dot(gl_FragCoord.xy + seed * 61.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5; return c + n * 0.028 * (0.35 + l) * (1.15 - l);
  }\n`;
