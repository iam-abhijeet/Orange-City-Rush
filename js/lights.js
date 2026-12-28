// Things that give light of their own: colours for lamps and neon tubes, and the warm pools they throw on the ground.
import * as THREE from 'three';
import { SKY } from './sky.js';
import { Field } from './instancing.js';
import { patch, flatSquare } from './contact.js';

const HOT = 4; // a vertex colour this many times brighter than paint marks a surface that glows
export const hot = c => new THREE.Color(c).multiplyScalar(HOT);
// for materials with vertex colours: goes after <color_fragment>, and HOT_ADD after <emissivemap_fragment>
export const HOT_READ = `vec3 hotLight = vec3(0.0); if (max(vColor.r, max(vColor.g, vColor.b)) > 1.5) { hotLight = vColor * ${(1 / HOT).toFixed(3)}; diffuseColor.rgb = hotLight * 0.6; hotLight *= 3.4 * lamps; }`;
export const HOT_ADD = '#include <emissivemap_fragment>\ntotalEmissiveRadiance += hotLight;';

export const NEON = ['#ff3d9a', '#26d9ff', '#ffb01f', '#5cff6a', '#ff4a3a', '#b26bff'];
// glass tube bent into a rounded frame, w by h
class Frame extends THREE.Curve {
  constructor(w, h) { super(); this.w = w / 2; this.h = h / 2; }
  getPoint(t, out = new THREE.Vector3()) { const a = t * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), p = 0.24; return out.set(this.w * Math.sign(c) * Math.abs(c) ** p, this.h * Math.sign(s) * Math.abs(s) ** p, 0); }
}
export function neonFrame(w, h) { return new THREE.TubeGeometry(new Frame(w, h), 36, 0.045, 5, true); }

// A pool of light brightens whatever is drawn under it, so the texture of the road stays visible.
const FADE = [70, 115];
const poolMaterial = () => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6, blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor, uniforms: { lamps: SKY.lamps },
  vertexShader: `varying vec2 vP, vHalf; varying vec4 vSoft;
    void main() {
      mat4 m = instanceMatrix; vec3 k = m[1].xyz; vec2 s = vec2(length(m[0].xyz), length(m[2].xyz)); m[1] = vec4(0.0, 1.0, 0.0, 0.0);
      vec4 v = viewMatrix * modelMatrix * m * vec4(position, 1.0); vP = position.xz * s; vHalf = s - k.x; vSoft = vec4(k, -v.z); gl_Position = projectionMatrix * v;
    }`,
  fragmentShader: `uniform float lamps; varying vec2 vP, vHalf; varying vec4 vSoft;
    void main() {
      vec2 q = abs(vP) - vHalf + vSoft.z; float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - vSoft.z;
      float a = 1.0 - clamp(d / vSoft.x, 0.0, 1.0); a = a * a * (3.0 - 2.0 * a) * vSoft.y * lamps * lamps * (1.0 - smoothstep(${FADE[0].toFixed(1)}, ${FADE[1].toFixed(1)}, vSoft.w)); if (a < 0.004) discard;
      gl_FragColor = vec4(vec3(1.5, 1.0, 0.5) * a, 1.0);
    }`,
});
// lamps: [x, z, angle] of every street lamp; shops: { x, z, a, w, d } of every house with an open shop
export function lightPools(parent, lamps, shops, groundAt) {
  const f = new Field(parent, 'pool', [{ to: FADE[1], meshes: [{ geo: flatSquare(), material: poolMaterial() }] }], { radius: 1 }), m = new THREE.Matrix4();
  const add = (x, z, ang, hx, hz, soft, power, round) => { patch(m.elements, 0, x, groundAt(x, z) + 0.06, z, ang, hx, hz, soft, power, round); f.add(m, { scale: Math.hypot(hx, hz) + soft }); };
  for (const [x, z, a] of lamps) add(x + Math.sin(a) * 1.3, z + Math.cos(a) * 1.3, 0, 0.8, 0.8, 7.5, 1.1, 0.8);
  for (const s of shops) add(s.x, s.z, s.a, s.w / 2, s.d / 2, 3.5, 0.6, 0.6);
  return f;
}
