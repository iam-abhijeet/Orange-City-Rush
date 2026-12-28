// Headlight beams in the damp evening air. Each beam is a cone; for every pixel the light scattered along the line of sight
// inside that cone is added up, so it is thick near the lamp, thin at the edge and ends at the road or at a wall.
import * as THREE from 'three';
import { SKY } from './sky.js';
import { flatSquare } from './contact.js';
import { flat } from './mirror.js';

const REACH = 19, FADE = [55, 85], R0 = 0.09, SPREAD = 0.1; // metres; SPREAD = growth of the radius per metre
// where the lamps sit: [half distance between them, height, forward]
const LAMPS = { car: [0.6, 0.79, 1.9], police: [0.62, 1.03, 2.05], auto: [0, 0.98, 1.4], bike: [0, 1.03, 0.85] };

function cone() { // side wall and far end, both facing outwards; radius 1 at z = 0 and 1, the shader widens it
  const n = 16, p = [], idx = []; for (const z of [0, 1]) for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; p.push(Math.cos(a), Math.sin(a), z); } p.push(0, 0, 1);
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; idx.push(i, j, n + j, i, n + j, n + i, n + i, n + j, 2 * n); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(idx); return g;
}
const NUM = v => v.toFixed(3);
const beamMaterial = time => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, uniforms: { lamps: SKY.lamps, time },
  vertexShader: `attribute vec2 aBeam; varying vec3 vAt, vEye, vUp, vFoot; varying vec2 vBeam;
    void main() {
      float len = aBeam.x, rad = ${NUM(R0)} + ${NUM(SPREAD)} * len * position.z; vec3 p = vec3(position.xy * (position.z > 0.5 && length(position.xy) < 0.1 ? 0.0 : rad * 1.02), position.z * len);
      vec4 w = modelMatrix * instanceMatrix * vec4(p, 1.0); mat3 turn = mat3(instanceMatrix); vAt = p; vEye = (cameraPosition - instanceMatrix[3].xyz) * turn; vUp = vec3(0.0, 1.0, 0.0) * turn; vFoot = instanceMatrix[3].xyz;
      float wide = length(vEye.xy) / (${NUM(R0)} + ${NUM(SPREAD)} * max(vEye.z, 0.0)); // fades while the eye itself is inside the cone
      vBeam = vec2(len, aBeam.y * max(max(smoothstep(1.05, 1.6, wide), smoothstep(0.0, 3.0, vEye.z - len)), smoothstep(0.0, 1.0, -vEye.z)));
      gl_Position = vBeam.y > 0.002 ? projectionMatrix * viewMatrix * w : vec4(2.0, 2.0, 2.0, 1.0);
    }`,
  fragmentShader: `uniform float lamps, time; varying vec3 vAt, vEye, vUp, vFoot; varying vec2 vBeam;
    void main() {
      vec3 d = vAt - vEye; float a0 = length(d), len = vBeam.x; d /= a0; const float T = ${NUM(SPREAD)}, R = ${NUM(R0)};
      float a1 = a0 + 60.0; if (abs(d.z) > 1e-4) a1 = ((d.z > 0.0 ? len : 0.0) - vEye.z) / d.z; // leaves through an end
      float k = R + T * vEye.z, A = dot(d.xy, d.xy) - T * T * d.z * d.z, B = dot(vEye.xy, d.xy) - k * T * d.z, C = dot(vEye.xy, vEye.xy) - k * k, D = B * B - A * C; // or through the side
      if (D > 0.0 && abs(A) > 1e-5 && (A > 0.0 || d.z < 0.0)) { float t = (-B + (A > 0.0 ? 1.0 : -1.0) * sqrt(D)) / A, u = (-B - (A > 0.0 ? 1.0 : -1.0) * sqrt(D)) / A; if (A < 0.0 && k + T * d.z * t < 0.0) t = u; if (t > 0.0) a1 = min(a1, max(t, a0)); }
      float down = dot(d, vUp), high = dot(vEye, vUp) + vFoot.y; if (down < -1e-4) a1 = min(a1, (0.06 - high) / down); // or into the road
      if (a1 <= a0) discard;
      float n = 6.0, h = (a1 - a0) / n, jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), sum = 0.0;
      for (float i = 0.0; i < n; i++) {
        vec3 p = vEye + d * (a0 + (i + jit) * h); float r = R + T * p.z, q = max(0.0, 1.0 - dot(p.xy, p.xy) / (r * r)), e = max(0.0, 1.0 - p.z / len);
        float mist = 0.72 + 0.28 * sin(p.x * 1.7 + vFoot.x * 0.9 + time * 0.5) * sin(p.y * 2.3 + p.z * 0.8 + vFoot.z * 0.9 - time * 0.4);
        sum += q * q * e * sqrt(e) / (1.0 + 0.16 * p.z) * mist;
      }
      float to = max(0.0, -d.z); sum *= h * (0.75 + 0.7 * to * to * to * to) * vBeam.y * lamps * lamps; // mist throws most light forwards
      gl_FragColor = vec4(vec3(1.0, 0.88, 0.66) * 0.55 * (1.0 - exp(-sum * 3.2)), 1.0);
    }`,
});
const poolMaterial = () => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor, uniforms: { lamps: SKY.lamps },
  vertexShader: `attribute vec3 aPool; varying vec4 vP; varying vec2 vPow;
    void main() { float len = aPool.x; vec3 p = vec3(position.x * (1.6 + 0.24 * len), 0.0, (position.z * 0.5 + 0.5) * len); vP = vec4(p.xz, len, aPool.z); vPow = vec2(aPool.y, 0.0); gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(p, 1.0); }`,
  fragmentShader: `uniform float lamps; varying vec4 vP; varying vec2 vPow;
    void main() {
      float z = vP.y, w = 0.35 + 0.17 * z, a = 0.0; for (float s = -1.0; s < 2.0; s += 2.0) { float x = (vP.x - s * vP.w) / w; a += exp(-x * x * 1.3); }
      a *= smoothstep(0.5, 3.2, z) * pow(max(0.0, 1.0 - z / vP.z), 1.1) / (1.0 + z * z * 0.004) * vPow.x * lamps * lamps; a = min(a, 1.0); if (a < 0.004) discard;
      gl_FragColor = vec4(vec3(1.4, 1.15, 0.78) * a, 1.0);
    }`,
});

export class Beams {
  constructor(scene, max = 60) {
    this.max = max; this.on = true; this.time = { value: 0 }; this.turn = 0;
    const make = (geo, material, name, attr, size, order) => {
      const im = new THREE.InstancedMesh(geo, material, max); im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.count = 0; im.frustumCulled = false; im.renderOrder = order; im.name = name; flat(im);
      const at = new THREE.InstancedBufferAttribute(new Float32Array(max * size), size); at.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(attr, at); im.extra = at; scene.add(im); return im;
    };
    this.cones = make(cone(), beamMaterial(this.time), 'beams', 'aBeam', 2, 3); this.pools = make(flatSquare(), poolMaterial(), 'beamPools', 'aPool', 3, 1);
    this._m = new THREE.Matrix4(); this._o = new THREE.Matrix4();
  }
  // show = false on low quality; col stops the light at walls
  update(vehicles, eye, col, visible, time, show) {
    const C = this.cones, P = this.pools; C.count = P.count = 0; this.time.value = time; this.turn++;
    if (show && SKY.lamps.value > 0) for (let i = 0; i < vehicles.length; i++) {
      const v = vehicles[i]; if (!v.driver || !v.group.visible) continue; const d = Math.hypot(v.pos.x - eye.x, v.pos.z - eye.z); if (d > FADE[1]) continue;
      const fx = v.fx, fz = v.fz; if (!visible(v.pos.x + fx * REACH / 2, 1, v.pos.z + fz * REACH / 2, REACH / 2 + 2)) continue;
      const [half, y, z] = LAMPS[v.type], k = 1 - Math.max(0, (d - FADE[0]) / (FADE[1] - FADE[0]));
      if (v.reach === undefined || (this.turn + i) % 4 === 0) { const x0 = v.pos.x + fx * z, z0 = v.pos.z + fz * z; v.reach = Math.max(1.2, REACH * col.firstHit(x0, z0, x0 + fx * REACH, z0 + fz * REACH, 0.9)); }
      v.beam = v.beam === undefined || v.reach < v.beam ? v.reach : Math.min(v.reach, v.beam + 0.6); // grows back smoothly
      v.body.updateWorldMatrix(true, false);
      for (const s of half ? [-half, half] : [0]) if (C.count < this.max) {
        this._o.makeRotationX(0.045).setPosition(s, y, z); this._m.multiplyMatrices(v.body.matrixWorld, this._o); C.setMatrixAt(C.count, this._m); C.extra.setXY(C.count++, v.beam, k * (half ? 0.8 : 1));
      }
      if (P.count < this.max) { this._m.makeRotationY(v.heading).setPosition(v.pos.x + fx * z, 0.085, v.pos.z + fz * z); P.setMatrixAt(P.count, this._m); P.extra.setXYZ(P.count++, v.beam, k * 0.6, half); }
    }
    for (const im of [C, P]) { im.visible = im.count > 0; if (im.count) { im.instanceMatrix.needsUpdate = true; im.extra.needsUpdate = true; } }
  }
}
