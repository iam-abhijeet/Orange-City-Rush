// Particles: rain with splashes, tyre smoke and water spray. All of them are moved by the graphics card:
// the CPU only says where the rain box is and where a puff of smoke was born.
import * as THREE from 'three';
import { SKY } from './sky.js';
import { WORLD, onRoad } from './map.js';
import { flat } from './mirror.js';
import { canvasPuff } from './textures.js';

const MAP = 1024, TALL = 64, BOX = [26, 15, 26], RING = 34; // roof map size in pixels, metres it can measure, rain box and splash square in metres
const AMOUNT = [[350, 0, 90], [1100, 260, 200], [2200, 520, 340]]; // per quality: drops, splashes, puffs
const LOOK = { evening: { rain: 1, drop: [0.93, 0.82, 0.78], smoke: [0.8, 0.7, 0.65] }, night: { rain: 0.75, drop: [0.42, 0.5, 0.66], smoke: [0.25, 0.29, 0.38] } };

// Seen from above: how high is the first thing the rain hits (red + green), and how much street lamp light falls there (blue).
function roofMap(renderer, city) {
  const target = new THREE.WebGLRenderTarget(MAP, MAP, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
  const S = new THREE.Scene(), eye = new THREE.OrthographicCamera(-WORLD, WORLD, WORLD, -WORLD, 1, TALL + 40); eye.position.set(0, TALL + 20, 0); eye.up.set(0, 0, -1); eye.lookAt(0, 0, 0);
  const high = new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: 'varying float vY; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vY = w.y; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `varying float vY; void main() { float h = clamp(vY / ${TALL}.0, 0.0, 0.999) * 255.0; gl_FragColor = vec4(floor(h) / 255.0, fract(h), 0.0, 1.0); }` });
  city.group.updateMatrixWorld(true);
  for (const m of city.group.children) if (m.isMesh && !m.isInstancedMesh && (m.name === 'b' || m.name === 'p' || m.name === 'sidewalks' || m.name === 'footpaths')) { const c = new THREE.Mesh(m.geometry, high); c.matrixAutoUpdate = false; c.matrix.copy(m.matrixWorld); c.matrixWorld.copy(m.matrixWorld); c.frustumCulled = false; S.add(c); }
  const glow = new THREE.InstancedMesh(new THREE.PlaneGeometry(18, 18).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    vertexShader: 'varying vec2 vAt; void main() { vAt = uv * 2.0 - 1.0; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec2 vAt; void main() { float a = max(0.0, 1.0 - dot(vAt, vAt)); gl_FragColor = vec4(0.0, 0.0, a * a * 0.9, 0.0); }' }), Math.max(1, city.lampSpots.length));
  const M = new THREE.Matrix4(); city.lampSpots.forEach(([x, z, a], i) => glow.setMatrixAt(i, M.makeTranslation(x + Math.sin(a) * 1.4, 1, z + Math.cos(a) * 1.4))); glow.count = city.lampSpots.length; glow.frustumCulled = false; glow.renderOrder = 1; S.add(glow);
  const back = renderer.getRenderTarget(), col = new THREE.Color(), a = renderer.getClearAlpha(); renderer.getClearColor(col); renderer.setClearColor(0x000000, 1); renderer.setRenderTarget(target); renderer.clear(); renderer.render(S, eye); renderer.setRenderTarget(back); renderer.setClearColor(col, a);
  high.dispose(); glow.geometry.dispose(); glow.material.dispose(); glow.dispose(); return target.texture;
}
const ROOF = `uniform sampler2D roofs; vec4 roofAt(vec2 xz) { return texture2D(roofs, vec2(xz.x, -xz.y) / ${2 * WORLD}.0 + 0.5); } float roofHigh(vec4 r) { return (r.r * 255.0 + r.g) / 255.0 * ${TALL}.0; }\n`;
const HASH = 'vec3 hash3(float n) { return fract(sin(vec3(n, n + 1.7, n + 4.3)) * vec3(43758.5453, 22578.1459, 19642.3490)); }\n';
const blend = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };

// a mesh of n copies of one quad, each with a random number of its own
function swarm(n, material, name, order) {
  const q = new THREE.PlaneGeometry(1, 1), g = new THREE.InstancedBufferGeometry(); g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv);
  const s = new Float32Array(n * 4); let a = 1234567; for (let i = 0; i < s.length; i++) { a = (a * 16807) % 2147483647; s[i] = a / 2147483647; } g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(s, 4)); g.instanceCount = 0;
  const m = new THREE.Mesh(g, material); m.frustumCulled = false; m.renderOrder = order; m.name = name; m.matrixAutoUpdate = false; return flat(m);
}

export class Particles {
  constructor(scene) {
    this.on = true; this.ready = false; this.next = 0; this.rain = 1; this.level = 2;
    const U = this.uniforms = { roofs: { value: null }, time: { value: 0 }, mid: { value: new THREE.Vector3() }, move: { value: new THREE.Vector3() }, drop: { value: new THREE.Vector3() }, smoke: { value: new THREE.Vector3() }, lamps: SKY.lamps, night: SKY.night, sun: SKY.sun, power: { value: 1 }, px: { value: 0.001 }, puff: { value: canvasPuff() } };
    this.drops = swarm(AMOUNT[2][0], new THREE.ShaderMaterial({ ...blend, uniforms: U, vertexShader: ROOF + `
      attribute vec4 aSeed; uniform vec3 mid, move; uniform float time, px, lamps; varying vec3 vAt; varying float vLit;
      void main() {
        const vec3 B = vec3(${BOX.map(v => v.toFixed(1)).join(', ')}); vec3 fall = vec3(1.1 + 0.5 * aSeed.w, -9.5 - 3.0 * aSeed.w, 0.7);
        vec3 p = mid + mod(aSeed.xyz * B + fall * time - mid, B) - 0.5 * B; vec3 streak = (fall - move) * 0.034; streak *= min(1.0, 0.9 / length(streak)); // one shutter time long, slanted by our own speed
        vec4 roof = roofAt(p.xz); vec3 to = p - cameraPosition; float d = length(to); vec3 side = normalize(cross(streak, to));
        float wide = max(0.0055, d * px * 0.8), a = min(1.0, 0.0055 / (d * px * 0.8)) * smoothstep(0.7, 2.0, d); vec3 e = abs(p - mid) / (0.5 * B); a *= 1.0 - smoothstep(0.75, 1.0, max(e.x, e.z));
        vAt = vec3(uv, a); vLit = roof.b * lamps * smoothstep(7.5, 4.0, p.y);
        gl_Position = p.y < roofHigh(roof) || a < 0.01 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(p + side * position.x * 2.0 * wide - streak * (position.y + 0.5), 1.0);
      }`, fragmentShader: `uniform vec3 drop; uniform float power; varying vec3 vAt; varying float vLit;
      void main() { float x = vAt.x * 2.0 - 1.0, a = (1.0 - x * x) * smoothstep(0.0, 0.3, vAt.y) * smoothstep(1.0, 0.6, vAt.y) * vAt.z * 0.42 * power; gl_FragColor = vec4((drop + vec3(1.0, 0.78, 0.45) * vLit * 1.3) * a, a * 0.8); }` }), 'rain', 6);
    // two in three splashes are rings lying on the ground, the others are drops jumping up
    this.splash = swarm(AMOUNT[2][1], new THREE.ShaderMaterial({ ...blend, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, uniforms: U, vertexShader: ROOF + HASH + `
      attribute vec4 aSeed; uniform vec3 mid; uniform float time, lamps; varying vec2 vAt; varying vec3 vAge; varying float vLit;
      void main() {
        float life = 0.32 + 0.16 * aSeed.w, turn = time / life + aSeed.z * 7.0, age = fract(turn); vec3 h = hash3(aSeed.x * 91.0 + mod(floor(turn), 997.0) * 0.731);
        vec2 at = mid.xz + mod(h.xy * ${RING}.0 - mid.xz, ${RING}.0) - ${RING / 2}.0; vec4 roof = roofAt(at); float y = max(0.05, roofHigh(roof)) + 0.03, d = distance(vec3(at.x, y, at.y), cameraPosition);
        bool ring = aSeed.y < 0.66; float s = ring ? 0.05 + 0.15 * age * (0.6 + h.z) : 0.05 + 0.06 * h.z; vec3 p = vec3(at.x, y, at.y);
        if (ring) p += vec3(position.x, 0.0, -position.y) * 2.0 * s; else { vec3 r = normalize(vec3(cameraPosition.z - at.y, 0.0, at.x - cameraPosition.x)); p += r * position.x * 2.0 * s + vec3(0.0, (position.y + 0.5) * s * 2.4, 0.0); }
        vAt = position.xy * 2.0; vAge = vec3(age, ring ? 1.0 : 0.0, (1.0 - smoothstep(9.0, 16.0, d)) * smoothstep(0.6, 1.5, d)); vLit = roof.b * lamps; gl_Position = vAge.z < 0.01 || y > cameraPosition.y ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`, fragmentShader: `uniform vec3 drop; uniform float power; varying vec2 vAt; varying vec3 vAge; varying float vLit;
      void main() {
        float a, r = length(vAt), t = vAge.x; if (vAge.y > 0.5) a = smoothstep(0.7, 0.88, r) * smoothstep(1.0, 0.9, r) * (1.0 - t) * 0.5;
        else { a = 0.0; for (float i = 0.0; i < 5.0; i++) { float k = i - 2.0, high = i == 1.0 ? 5.6 : i == 2.0 ? 4.2 : i == 3.0 ? 4.9 : 3.0; vec2 c = vec2((k * 0.4 + 0.1 * sin(i * 5.0)) * (0.25 + t * 0.75), -1.0 + high * t * (1.1 - t)); a = max(a, smoothstep(0.13, 0.03, length((vAt - c) * vec2(1.0, 0.45)))); } a *= (1.0 - t * t) * 0.6; }
        a *= vAge.z * power; if (a < 0.01) discard; gl_FragColor = vec4((drop * 1.05 + vec3(1.0, 0.78, 0.45) * vLit) * a, a * 0.8);
      }` }), 'splashes', 5);
    // smoke and spray: a ring buffer, the oldest puff makes room for the newest
    const N = AMOUNT[2][2]; this.puffs = swarm(N, new THREE.ShaderMaterial({ ...blend, uniforms: U, vertexShader: ROOF + `
      attribute vec4 aSeed, aBorn, aGo, aKind, aTint; uniform float time, lamps; uniform vec3 smoke; varying vec2 vAt, vUvs; varying vec4 vCol; varying vec3 vLook; varying float vHigh, vWet;
      void main() {
        float age = time - aBorn.w, t = age / aGo.w; vWet = aKind.z; // aKind: size at birth, size at the end, spray or smoke, thickness
        if (t < 0.0 || t >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
        float drag = mix(2.6, 1.2, vWet); vec3 p = aBorn.xyz + aGo.xyz * (1.0 - exp(-drag * age)) / drag; p.y += mix(0.32 * age, -4.2 * age * age, vWet); p.xz += vec2(0.35, 0.2) * age * (1.0 - vWet);
        float size = mix(aKind.x, aKind.y, 1.0 - (1.0 - t) * (1.0 - t)), turn = aSeed.x * 6.28 + (aSeed.y - 0.5) * 1.6 * age, c = cos(turn), s = sin(turn); vec3 X = vec3(viewMatrix[0].x, viewMatrix[1].x, viewMatrix[2].x), Y = vec3(viewMatrix[0].y, viewMatrix[1].y, viewMatrix[2].y);
        vec2 q = position.xy * 2.0; vAt = q; vUvs = mat2(c, s, -s, c) * q * 0.5 + 0.5; vec3 w = p + (X * q.x + Y * q.y) * size; vHigh = w.y; vec4 lit = roofAt(p.xz);
        float near = distance(p, cameraPosition); float a = aKind.w * smoothstep(0.0, 0.06, t) * pow(1.0 - t, 1.4) * smoothstep(0.6, 2.4, near);
        vec3 base = smoke + vec3(1.0, 0.75, 0.42) * lit.b * lamps * 0.55 * smoothstep(8.0, 3.0, p.y); vCol = vec4(base * aTint.rgb + vec3(1.0, 0.1, 0.06) * aTint.a * lamps * pow(1.0 - t, 7.0) * 0.4, a); vLook = vec3(X.y, Y.y, 0.0);
        gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
      }`, fragmentShader: `uniform sampler2D puff; varying vec2 vAt, vUvs; varying vec4 vCol; varying vec3 vLook; varying float vHigh, vWet;
      void main() {
        vec4 s = texture2D(puff, vUvs); float a = mix(s.r, s.g, vWet) * vCol.a * smoothstep(0.02, 0.3, vHigh); if (a < 0.004) discard; // melts into the road instead of cutting it
        float up = vAt.y * 0.5 + 0.5; gl_FragColor = vec4(vCol.rgb * (0.72 + 0.4 * up * (0.6 + 0.4 * s.b)) * a, a);
      }` }), 'smoke', 7);
    const P = this.puffs.geometry; this.at = {}; for (const k of ['aBorn', 'aGo', 'aKind', 'aTint']) { const at = this.at[k] = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); at.setUsage(THREE.DynamicDrawUsage); P.setAttribute(k, at); } this.clear();
    for (const m of [this.drops, this.splash, this.puffs]) { m.visible = false; scene.add(m); } this.eye = new THREE.Vector3(); this.ahead = new THREE.Vector3(); this.time = 0; this.dirty = false;
  }
  build(renderer, city) { this.uniforms.roofs.value = roofMap(renderer, city); this.ready = true; }
  setMood(key) { const L = LOOK[key] || LOOK.evening; this.uniforms.drop.value.fromArray(L.drop); this.uniforms.smoke.value.fromArray(L.smoke); this.mood = L; }
  setLevel(q) { this.level = q; const n = AMOUNT[q][2]; if (this.next >= n) this.next = 0; }
  clear() { this.at.aBorn.array.fill(-1e4); this.at.aBorn.needsUpdate = true; this.next = 0; }
  // wet: 0 smoke, 1 water; tint: colour of the puff; red: brake light behind it
  puff(x, y, z, vx, vy, vz, life, from, to, wet = 0, thick = 0.5, tint = 1, red = 0) {
    const i = this.next, A = this.at; this.next = (i + 1) % AMOUNT[this.level][2]; A.aBorn.setXYZW(i, x, y, z, this.time); A.aGo.setXYZW(i, vx, vy, vz, life); A.aKind.setXYZW(i, from, to, wet, thick); A.aTint.setXYZW(i, tint, tint, tint, red); this.dirty = true;
  }
  // smoke from tyres that slide or lock, water thrown up by wheels on the wet road
  wheels(vehicles, dt, eye) {
    if (dt <= 0) return; const r = Math.random;
    for (const v of vehicles) {
      const before = v.lastSpeed ?? v.speed; v.lastSpeed = v.speed; if (!v.group.visible) continue; const sp = Math.abs(v.speed), far = Math.hypot(v.pos.x - eye.x, v.pos.z - eye.z); if (far > 55) continue;
      const slip = Math.abs(v.vx * v.fz - v.vz * v.fx), drop = (Math.abs(before) - sp) / dt, spin = v.driver === 'player' && v.throttle > 0.5 && v.speed > 0.1 && v.speed < 5 && v.speed > before ? 1 : 0;
      let smoke = Math.max(0, Math.min(1, (slip - 1.6) / 4)); if (v.braking && sp > 5) smoke = Math.max(smoke, Math.min(1, (drop - 9) / 9)); if (v.locked && sp > 4) smoke = Math.max(smoke, Math.min(1, 0.3 + 0.35 * Math.abs(v.yawRate))); if (spin) smoke = Math.max(smoke, 0.45);
      const spray = Math.max(0, Math.min(1, (sp - 6) / 14)) * this.wet; if (smoke <= 0 && spray <= 0) continue; if (!onRoad(v.pos.x, v.pos.z)) continue;
      const k = far > 30 ? 0.5 : 1, R = v.T.wheels.filter(w => !w[2]);
      v.smokeT = Math.min(3, (v.smokeT || 0) + smoke * 52 * k * dt); v.sprayT = Math.min(3, (v.sprayT || 0) + spray * 38 * k * dt);
      for (let what = 0; what < 2; what++) for (const key = what ? 'sprayT' : 'smokeT'; v[key] >= 1; v[key]--) {
        const w = R[Math.floor(r() * R.length)], x = v.pos.x + v.fz * w[0] + v.fx * (w[1] - 0.25), z = v.pos.z - v.fx * w[0] + v.fz * (w[1] - 0.25), red = v.braking ? 1 : 0;
        if (what) this.puff(x, 0.1 + r() * 0.1, z, v.vx * 0.45 + (r() - 0.5) * 1.6, 1 + spray * 1.3 + r() * 0.6, v.vz * 0.45 + (r() - 0.5) * 1.6, 0.4 + r() * 0.25, 0.13, 0.55 + 0.4 * spray, 1, 0.5, 1.2, red * 0.5);
        else this.puff(x, 0.16, z, v.vx * 0.3 + (r() - 0.5) * 1.4, 0.35 + r() * 0.5, v.vz * 0.3 + (r() - 0.5) * 1.4, 1.1 + r() * 0.9, 0.2, 0.9 + smoke * 0.7 + r() * 0.3, 0, 0.26 + 0.24 * smoke, 1, red);
      }
    }
  }
  // showers come and go; before the city exists nothing is drawn
  update(time, dt, camera, vehicles, size) {
    const U = this.uniforms, Q = AMOUNT[this.level], show = this.on && this.ready, e = camera.position; this.time = U.time.value = time;
    this.wet = 0.55 + 0.45 * Math.sin(time * 0.045 + 1.2); this.rain = (0.3 + 0.7 * this.wet) * this.mood.rain; U.power.value = Math.min(1, 0.55 + 0.6 * this.rain);
    if (show && vehicles) this.wheels(vehicles, dt, e);
    camera.getWorldDirection(this.ahead); const f = this.ahead, jump = this.eye.distanceToSquared(e) > 25 || dt <= 0; if (jump) U.move.value.set(0, 0, 0); else { const k = 1 - Math.exp(-10 * dt); U.move.value.x += ((e.x - this.eye.x) / dt - U.move.value.x) * k; U.move.value.y = 0; U.move.value.z += ((e.z - this.eye.z) / dt - U.move.value.z) * k; } this.eye.copy(e);
    U.mid.value.set(e.x + f.x * BOX[0] * 0.42, e.y + f.y * 3 + 1, e.z + f.z * BOX[2] * 0.42); U.px.value = 2 * Math.tan(camera.fov * Math.PI / 360) / size;
    this.drops.geometry.instanceCount = Math.round(Q[0] * this.rain); this.splash.geometry.instanceCount = Math.round(Q[1] * this.rain); this.puffs.geometry.instanceCount = Q[2];
    this.drops.visible = show && Q[0] > 0; this.splash.visible = show && Q[1] > 0 && e.y < 25; this.puffs.visible = show;
    if (this.dirty) { for (const k in this.at) this.at[k].needsUpdate = true; this.dirty = false; }
  }
}
