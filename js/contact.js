// Ambient occlusion where things meet the ground: soft dark patches worked out by formula, no extra pass over the screen.
// One flat square is instanced for everything. Its matrix carries the size, and the unused height column carries
// [soft edge in metres, darkness, corner radius].
import * as THREE from 'three';
import { Field } from './instancing.js';
import { flat } from './mirror.js';

const FADE = [55, 95]; // metres over which the patches disappear
export const flatSquare = () => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, -1, 0, 1, 1, 0, 1, 1, 0, -1], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };
const material = () => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
  vertexShader: `varying vec2 vP, vHalf; varying vec4 vSoft;
    void main() {
      mat4 m = instanceMatrix; vec3 k = m[1].xyz; vec2 s = vec2(length(m[0].xyz), length(m[2].xyz)); m[1] = vec4(0.0, 1.0, 0.0, 0.0);
      vec4 v = viewMatrix * modelMatrix * m * vec4(position, 1.0); vP = position.xz * s; vHalf = s - k.x; vSoft = vec4(k, -v.z); gl_Position = projectionMatrix * v;
    }`,
  fragmentShader: `varying vec2 vP, vHalf; varying vec4 vSoft;
    void main() {
      vec2 q = abs(vP) - vHalf + vSoft.z; float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - vSoft.z; // distance outside the footprint
      float a = 1.0 - clamp(d / vSoft.x, 0.0, 1.0); a = a * a * vSoft.y * (1.0 - smoothstep(${FADE[0].toFixed(1)}, ${FADE[1].toFixed(1)}, vSoft.w)); if (a < 0.004) discard;
      gl_FragColor = vec4(0.012, 0.008, 0.006, a);
    }`,
});
// footprint hx by hz (half sizes) at x, y, z turned by `ang`; soft = width of the fading edge
export function patch(e, o, x, y, z, ang, hx, hz, soft, dark, round) {
  const c = Math.cos(ang), s = Math.sin(ang), a = hx + soft, b = hz + soft;
  e[o] = c * a; e[o + 1] = 0; e[o + 2] = -s * a; e[o + 3] = 0; e[o + 4] = soft; e[o + 5] = dark; e[o + 6] = Math.min(round, hx, hz); e[o + 7] = 0; e[o + 8] = s * b; e[o + 9] = 0; e[o + 10] = c * b; e[o + 11] = 0; e[o + 12] = x; e[o + 13] = y; e[o + 14] = z; e[o + 15] = 1;
}

// everything that never moves
export function staticContacts(parent, col, groundAt) {
  const f = new Field(parent, 'contact', [{ to: FADE[1], meshes: [{ geo: flatSquare(), material: material() }] }], { radius: 1 }), m = new THREE.Matrix4();
  const add = (x, z, ang, hx, hz, soft, dark, round) => { patch(m.elements, 0, x, groundAt(x, z) + 0.035, z, ang, hx, hz, soft, dark, round); f.add(m, { scale: Math.hypot(hx, hz) + soft }); };
  for (const b of col.boxes) { const small = Math.min(b.hw, b.hd) < 1; add(b.x, b.z, -b.ang, b.hw, b.hd, small ? 0.75 : 2, small ? 0.72 : 0.75, small ? 0.2 : 0.6); }
  for (const c of col.circles) if (c.r < 6) { const r = c.tag === 'tree' ? c.r * 0.7 : c.r; add(c.x, c.z, 0, r, r, c.tag === 'tree' ? 1.15 : 0.35 + Math.min(1, r) * 0.9, 0.75, r); }
  return f;
}

// vehicles and people, rewritten every frame
export class MovingContacts {
  constructor(scene, max = 420) {
    this.max = max; const im = this.im = new THREE.InstancedMesh(flatSquare(), material(), max); im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.count = 0; im.frustumCulled = false; im.renderOrder = 1; im.name = 'contacts'; flat(im); scene.add(im);
  }
  add(...a) { const im = this.im; if (im.count < this.max) patch(im.instanceMatrix.array, im.count++ * 16, ...a); }
  begin() { this.im.count = 0; }
  vehicle(v, near) {
    const T = v.T, y = 0.075, s = Math.sin(v.heading), c = Math.cos(v.heading);
    if (v.type === 'bike') this.add(v.pos.x, y, v.pos.z, v.heading, 0.1, 0.85, 0.42, 0.5, 0.1); else this.add(v.pos.x, y, v.pos.z, v.heading, T.wid / 2 - 0.22, T.len / 2 - 0.25, 0.85, 0.86, 0.5);
    if (near) for (const [wx, wz] of T.wheels) this.add(v.pos.x + wx * c + wz * s, y + 0.01, v.pos.z - wx * s + wz * c, v.heading, v.type === 'bike' ? 0.04 : 0.1, 0.09, 0.16, 0.7, 0.05); // where each tyre touches
  }
  person(x, ground, z, height, heading) { const k = 1 - Math.min(1, height / 1.6); if (k > 0.05) this.add(x, ground, z, heading, 0.17, 0.1, 0.46 + height * 0.3, 0.8 * k, 0.1); }
  end() { const im = this.im, a = im.instanceMatrix; im.visible = im.count > 0; a.clearUpdateRanges(); a.addUpdateRange(0, im.count * 16); a.needsUpdate = true; }
}
