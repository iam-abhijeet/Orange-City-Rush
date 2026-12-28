// Motion blur for fast driving. From the depth of every pixel follows how far it moved past the camera while the shutter was open;
// the picture is smeared along that path. The player's own vehicle moves with the camera and stays sharp,
// other vehicles are smeared by the difference in speed.
import * as THREE from 'three';
import { clamp } from './util.js';

const SHUTTER = 1 / 42, LONGEST = 0.034, SLOW = 11, FAST = 24, BOXES = 5, NEAR = 45; // seconds, share of the picture height, m/s, vehicles, metres
const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const EYE = `varying vec2 vUv; uniform sampler2D depth; uniform vec2 lens, clip;
  vec3 eyeAt(vec2 at) { float d = texture2D(depth, at).r * 2.0 - 1.0, z = 2.0 * clip.x * clip.y / (clip.y + clip.x - d * (clip.y - clip.x)); return vec3((at * 2.0 - 1.0) * lens * z, -z); }
  bool inside(mat4 box, vec3 p) { vec3 q = abs((box * vec4(p, 1.0)).xyz); return max(q.x, max(q.y, q.z)) < 1.0; }\n`;
const pass = (uniforms, fragmentShader) => new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader, depthTest: false, depthWrite: false });

export class MotionBlur {
  constructor() {
    this.on = true; this.amount = 0; // amount 0 = nothing is done at all
    const U = this.uniforms = { depth: { value: null }, src: { value: null }, paths: { value: null }, lens: { value: new THREE.Vector2() }, clip: { value: new THREE.Vector2() }, size: { value: new THREE.Vector2() },
      own: { value: new THREE.Vector3() }, boxes: { value: Array.from({ length: BOXES }, () => new THREE.Matrix4()) }, speeds: { value: Array.from({ length: BOXES }, () => new THREE.Vector3()) }, count: { value: 0 } };
    // half size: path of every pixel in the picture (red, green), and whether it belongs to the player's vehicle (blue)
    this.path = pass(U, EYE + `uniform vec3 own, speeds[${BOXES}]; uniform mat4 boxes[${BOXES}]; uniform int count;
      void main() {
        vec3 p = eyeAt(vUv), v = own; float mine = 0.0;
        for (int i = 0; i < ${BOXES}; i++) { if (i >= count) break; if (inside(boxes[i], p)) { v -= speeds[i]; if (i == 0) mine = 1.0; break; } }
        vec3 q = p + v; q.z = min(q.z, -0.4); vec2 go = (p.xy / -p.z - q.xy / -q.z) / lens * 0.5; // where it was when the shutter opened
        go.x *= lens.x / lens.y; float l = length(go); go *= min(1.0, ${LONGEST} / max(l, 1e-6)); go.x *= lens.y / lens.x; if (-p.z > clip.y * 0.98) go = vec2(0.0);
        gl_FragColor = vec4(go, mine, 1.0);
      }`);
    const smear = n => pass(U, EYE + `uniform sampler2D src, paths; uniform vec2 size; uniform mat4 boxes[${BOXES}];
      void main() {
        vec3 c = texture2D(src, vUv).rgb; vec2 go = texture2D(paths, vUv).rg; gl_FragColor = vec4(c, 1.0);
        if (length(go * size) < 1.0 || inside(boxes[0], eyeAt(vUv))) return;
        float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5; vec4 sum = vec4(c * c, 1.0);
        for (float i = 0.0; i < ${n}.0; i++) { vec2 at = vUv + go * ((i + 0.5 + jit) / ${n}.0 - 0.5); if (at.x < 0.0 || at.y < 0.0 || at.x > 1.0 || at.y > 1.0) continue; float ok = 1.0 - texture2D(paths, at).b; vec3 s = min(texture2D(src, at).rgb, vec3(8.0)); sum += vec4(s * s, 1.0) * ok; }
        gl_FragColor = vec4(sqrt(max(sum.rgb, 0.0) / sum.a), 1.0);
      }`);
    this.smears = [smear(7), smear(12)]; this._v = new THREE.Vector3(); this._m = new THREE.Matrix4(); this._s = new THREE.Vector3(); this._q = new THREE.Quaternion(); this._up = new THREE.Vector3(0, 1, 0);
  }
  // own = the vehicle the player drives, or nothing on foot; full = the finer version
  aim(camera, own, vehicles, full) {
    this.amount = this.on && own ? clamp((Math.hypot(own.vx, own.vz) - SLOW) / (FAST - SLOW), 0, 1) : 0; if (!this.amount) return; this.smear = this.smears[full ? 1 : 0];
    const U = this.uniforms, t = SHUTTER * this.amount, view = camera.matrixWorldInverse, e = camera.position; let n = 0; camera.updateMatrixWorld();
    const E = view.elements, speed = (out, v) => { const x = v.vx * t, z = v.vz * t; out.set(E[0] * x + E[8] * z, E[1] * x + E[9] * z, E[2] * x + E[10] * z); }; // turned into camera directions
    const add = v => { // a box round the vehicle, seen from the camera; it ends just above the road
      const T = v.T, high = v.type === 'bike' ? 2.5 : 2.4; this._v.set(v.pos.x, 0.09 + high / 2, v.pos.z); this._q.setFromAxisAngle(this._up, v.heading); this._s.set(T.wid / 2 + (v.type === 'bike' ? 0.4 : 0.35), high / 2, T.len / 2 + 0.45);
      U.boxes.value[n].copy(view).multiply(this._m.compose(this._v, this._q, this._s)).invert(); speed(U.speeds.value[n], v); n++;
    };
    add(own); const d = v => Math.hypot(v.pos.x - e.x, v.pos.z - e.z);
    for (const v of vehicles.filter(v => v !== own && v.group.visible && Math.hypot(v.vx, v.vz) > 1 && d(v) < NEAR).sort((a, b) => d(a) - d(b)).slice(0, BOXES - 1)) add(v);
    U.count.value = n; speed(U.own.value, own); const h = Math.tan(camera.fov * Math.PI / 360); U.lens.value.set(h * camera.aspect, h); U.clip.value.set(camera.near, camera.far);
  }
}
