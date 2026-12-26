// Vehicles: rounded procedural cars, auto-rickshaws, motorbikes and toy police cars, with arcade physics.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mat, Batch, clamp, damp, wrapAngle, TAU } from './util.js';
import { textPlate } from './textures.js';

const RB = (w, h, d, r = 0.2, s = 2) => new RoundedBoxGeometry(w, h, d, Math.min(s, w < 0.5 || h < 0.25 || d < 0.5 ? 1 : 2), r);
export const PAINTS = ['#f4f4f2', '#c7ccd1', '#c0392b', '#2c5fa8', '#3d4247', '#e67e22', '#1f8a70', '#f1c40f', '#7d3c98', '#8b5a2b'];

// ---------- shared wheel instancing ----------
export class Wheels {
  constructor(scene, max = 140) {
    const prof = []; const R = 1, W = 0.5; // unit tyre, scaled per use
    for (let i = 0; i <= 6; i++) { const a = -Math.PI / 2 + i / 6 * Math.PI; prof.push(new THREE.Vector2(R - 0.22 + Math.cos(a) * 0.22, Math.sin(a) * W * 0.5)); }
    prof.unshift(new THREE.Vector2(0.55, -W * 0.45)); prof.push(new THREE.Vector2(0.55, W * 0.45));
    const tyre = new THREE.LatheGeometry(prof, 14); tyre.rotateZ(Math.PI / 2);
    const hub = new THREE.CylinderGeometry(0.6, 0.6, W * 0.92, 10); hub.rotateZ(Math.PI / 2);
    // spokes pattern on hub via a small star of boxes
    const hb = new Batch(); hb.add(hub, null, '#d5d9de'); for (let i = 0; i < 5; i++) hb.add(new THREE.BoxGeometry(W * 0.95, 0.12, 0.9), mat(0, 0, 0, i * TAU / 5, 0, 0), '#9aa1a8'); hb.add(new THREE.CylinderGeometry(0.2, 0.2, W, 10).rotateZ(Math.PI / 2), null, '#5d646b');
    const hubG = hb.build();
    this.tyre = new THREE.InstancedMesh(tyre, new THREE.MeshLambertMaterial({ color: 0x24262a }), max);
    this.hub = new THREE.InstancedMesh(hubG, new THREE.MeshLambertMaterial({ vertexColors: true }), max);
    for (const m of [this.tyre, this.hub]) { m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0; m.frustumCulled = false; m.castShadow = true; scene.add(m); }
    this.n = 0; this.max = max;
  }
  begin() { this.n = 0; }
  push(matrix) { if (this.n >= this.max) return; this.tyre.setMatrixAt(this.n, matrix); this.hub.setMatrixAt(this.n, matrix); this.n++; }
  end() { this.tyre.count = this.hub.count = this.n; this.tyre.instanceMatrix.needsUpdate = this.hub.instanceMatrix.needsUpdate = true; }
}

// ---------- body geometry builders (cached per paint) ----------
const bodyCache = new Map();
function carBody(paint) { // rounded hatchback
  const key = 'car' + paint; if (bodyCache.has(key)) return bodyCache.get(key);
  const b = new Batch(); const P = paint, dark = '#2b2e33', chrome = '#d9dde2';
  b.add(RB(1.84, 0.62, 3.9, 0.28), mat(0, 0.62, 0), P);
  b.add(RB(1.78, 0.36, 1.2, 0.18), mat(0, 0.95, 1.3, -0.14, 0, 0), P); // hood slope
  b.add(RB(1.7, 0.5, 0.42, 0.18), mat(0, 1.22, -1.72, -0.35, 0, 0), P); // hatch
  b.add(RB(1.6, 0.1, 2.15, 0.05, 1), mat(0, 1.6, -0.45), P); // roof
  b.add(RB(0.5, 0.06, 0.25, 0.03, 1), mat(0, 1.66, -1.45), '#2b2e33'); // spoiler
  for (const sx of [-1, 1]) {
    b.add(RB(0.1, 0.66, 0.12, 0.04, 1), mat(sx * 0.76, 1.27, 0.62, -0.5, 0, 0), P); // A pillar
    b.add(RB(0.1, 0.62, 0.12, 0.04, 1), mat(sx * 0.78, 1.28, -0.35), P); // B
    b.add(RB(0.1, 0.62, 0.16, 0.04, 1), mat(sx * 0.77, 1.28, -1.45, 0.25, 0, 0), P); // C
    b.add(RB(0.22, 0.12, 0.08, 0.03, 1), mat(sx * 0.98, 1.08, 0.66), dark); // mirror
    b.add(RB(0.46, 0.18, 0.08, 0.06, 1), mat(sx * 0.6, 0.82, 1.94, 0, sx * 0.2, 0), '#fff7d6'); // headlight
    b.add(RB(0.2, 0.34, 0.08, 0.06, 1), mat(sx * 0.78, 1.08, -1.9), '#d8262f'); // tall tail lamp
    b.add(RB(0.06, 0.06, 0.6, 0.02, 1), mat(sx * 0.93, 0.78, 0.15), chrome); // handle strip
  }
  b.add(RB(1.9, 0.26, 0.3, 0.1), mat(0, 0.42, 1.9), dark); b.add(RB(1.9, 0.26, 0.3, 0.1), mat(0, 0.42, -1.9), dark);
  b.add(RB(0.9, 0.18, 0.06, 0.04, 1), mat(0, 0.62, 1.98), '#1c1e21'); // grille
  b.add(RB(0.5, 0.13, 0.04, 0.02, 1), mat(0, 0.6, -2.02), '#ffffff'); b.add(RB(0.5, 0.13, 0.04, 0.02, 1), mat(0, 0.45, 2.06), '#ffffff'); // plates
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(new THREE.TorusGeometry(0.42, 0.08, 4, 10, Math.PI), mat(sx * 0.93, 0.36, sz * 1.25, 0, Math.PI / 2, 0), dark); // arches
  const g = b.build(); bodyCache.set(key, g); return g;
}
function jeepBody() { // toy police jeep: boxy, white with blue livery, light bar
  if (bodyCache.has('jeep')) return bodyCache.get('jeep');
  const b = new Batch(), W = '#f6f6f4', B = '#1d4fbf', K = '#24272b';
  b.add(RB(1.96, 0.9, 4.2, 0.22), mat(0, 0.95, 0), W);
  b.add(RB(1.9, 0.12, 2.5, 0.05, 1), mat(0, 2.08, -0.45), W); // roof
  for (const sx of [-1, 1]) {
    b.add(RB(0.12, 0.72, 0.14, 0.04, 1), mat(sx * 0.9, 1.72, 0.78, -0.25, 0, 0), W); b.add(RB(0.12, 0.72, 0.14, 0.04, 1), mat(sx * 0.9, 1.72, -0.35), W); b.add(RB(0.12, 0.72, 0.16, 0.04, 1), mat(sx * 0.9, 1.72, -1.65), W);
    b.add(RB(0.04, 0.42, 3.3, 0.02, 1), mat(sx * 0.99, 1.0, -0.1), B); // blue stripe
    b.add(RB(0.04, 0.12, 3.3, 0.02, 1), mat(sx * 0.995, 0.74, -0.1), '#e23b3b');
    b.add(RB(0.3, 0.12, 0.08, 0.03, 1), mat(sx * 1.08, 1.5, 0.75), K);
    b.add(RB(0.36, 0.3, 0.08, 0.1, 1), mat(sx * 0.66, 1.15, 2.11), '#fff7d6');
    b.add(RB(0.26, 0.4, 0.12, 0.04, 1), mat(sx * 0.8, 1.05, -2.1), '#d8262f');
    b.add(new THREE.TorusGeometry(0.5, 0.1, 4, 10, Math.PI), mat(sx * 0.98, 0.45, 1.3, 0, Math.PI / 2, 0), K);
    b.add(new THREE.TorusGeometry(0.5, 0.1, 4, 10, Math.PI), mat(sx * 0.98, 0.45, -1.3, 0, Math.PI / 2, 0), K);
  }
  b.add(RB(1.1, 0.42, 0.08, 0.04, 1), mat(0, 1.12, 2.11), K); for (let i = -3; i <= 3; i++) b.add(RB(0.06, 0.36, 0.06, 0.02, 1), mat(i * 0.14, 1.12, 2.15), '#9aa1a8');
  b.add(RB(2.0, 0.24, 0.3, 0.08, 1), mat(0, 0.55, 2.2), K); b.add(RB(2.0, 0.24, 0.3, 0.08, 1), mat(0, 0.55, -2.2), K);
  b.add(RB(1.3, 0.08, 0.5, 0.03, 1), mat(0, 0.86, 2.36), K); // bull bar
  b.add(new THREE.CylinderGeometry(0.42, 0.42, 0.25, 12).rotateX(Math.PI / 2), mat(0, 1.2, -2.25), K); // spare wheel
  b.add(RB(1.3, 0.12, 0.42, 0.05, 1), mat(0, 2.2, -0.2), K); // light bar base
  const g = b.build(); bodyCache.set('jeep', g); return g;
}
function glassGeo(jeep) { const k = jeep ? 'gj' : 'glass'; return bodyCache.get(k) || bodyCache.set(k, jeep ? RB(1.72, 0.62, 2.6, 0.12) : RB(1.5, 0.56, 2.15, 0.18)).get(k); }
function autoBody() {
  if (bodyCache.has('auto')) return bodyCache.get('auto');
  const b = new Batch(), Y = '#f2c318', G = '#2e7d32', K = '#1c1d20';
  b.add(RB(1.3, 0.5, 2.5, 0.22), mat(0, 0.55, -0.1), G);
  b.add(RB(0.9, 0.9, 0.7, 0.3), mat(0, 1.0, 1.05, -0.15, 0, 0), Y); // nose/cowl
  b.add(RB(1.36, 0.14, 2.3, 0.1), mat(0, 1.86, -0.25), K); // canopy roof
  b.add(RB(1.34, 0.9, 0.1, 0.06), mat(0, 1.4, -1.38), K); // back canopy
  for (const sx of [-1, 1]) { b.add(RB(0.06, 1.0, 0.08, 0.02, 1), mat(sx * 0.62, 1.35, 0.72, -0.2, 0, 0), K); b.add(RB(0.06, 1.0, 0.08, 0.02, 1), mat(sx * 0.64, 1.35, -1.3), K); b.add(RB(0.08, 0.5, 2.0, 0.04, 2), mat(sx * 0.66, 1.62, -0.3), K); }
  b.add(RB(1.0, 0.3, 0.7, 0.12), mat(0, 1.0, -0.85), '#7a2e1d'); // seat
  b.add(RB(0.25, 0.22, 0.1, 0.08, 2), mat(0, 1.05, 1.42), '#fff7d6');
  b.add(RB(1.2, 0.08, 0.06, 0.02, 1), mat(0, 1.4, 0.75), '#bfc4c9'); // handlebar
  b.add(RB(1.28, 0.45, 0.06, 0.04, 2), mat(0, 1.55, 0.74, -0.15, 0, 0), '#9ec7dd'); // windscreen (opaque tint)
  const g = b.build(); bodyCache.set('auto', g); return g;
}
function bikeBody(paint) { // naked sport bike
  const key = 'bike' + paint; if (bodyCache.has(key)) return bodyCache.get(key);
  const b = new Batch(), K = '#1e2023', C = '#cfd4d9';
  b.add(new THREE.SphereGeometry(1, 16, 12), mat(0, 1.0, 0.25, 0.18, 0, 0, 0.24, 0.18, 0.44), paint); // tank
  for (const sx of [-1, 1]) b.add(RB(0.06, 0.3, 0.6, 0.05, 1), mat(sx * 0.17, 0.84, 0.36, -0.3, 0, 0), paint); // tank shrouds
  b.add(new THREE.CapsuleGeometry(0.14, 0.5, 4, 10), mat(0, 0.98, -0.36, Math.PI / 2 + 0.12, 0, 0, 1, 1, 0.45), K); // seat
  b.add(RB(0.2, 0.12, 0.55, 0.05, 1), mat(0, 1.06, -0.78, 0.35, 0, 0), paint); // tail
  b.add(RB(0.32, 0.36, 0.5, 0.12), mat(0, 0.58, 0.08), '#5c6168'); // engine
  b.add(new THREE.CylinderGeometry(0.06, 0.08, 0.7, 10), mat(0.2, 0.55, -0.42, Math.PI / 2 - 0.35, 0, 0), C); // exhaust
  for (const sx of [-1, 1]) b.add(new THREE.CylinderGeometry(0.035, 0.035, 0.85, 8), mat(sx * 0.11, 0.74, 0.8, -0.42, 0, 0), '#d4a537'); // gold forks
  b.add(new THREE.CylinderGeometry(0.025, 0.025, 0.72, 8), mat(0, 1.18, 0.58, 0, 0, Math.PI / 2), K); // handlebar
  b.add(RB(0.3, 0.26, 0.2, 0.08, 1), mat(0, 1.1, 0.78, -0.3, 0, 0), K); // headlight cowl
  b.add(new THREE.SphereGeometry(0.1, 12, 8), mat(0, 1.08, 0.88), '#fff7d6');
  b.add(RB(0.22, 0.05, 0.35, 0.02, 1), mat(0, 0.8, 0.92, -0.2, 0, 0), paint); // front mudguard
  b.add(RB(0.08, 0.3, 1.2, 0.04, 1), mat(0, 0.62, 0.15, -0.25, 0, 0), K); // frame
  for (const sx of [-1, 1]) b.add(RB(0.04, 0.06, 0.6, 0.02, 1), mat(sx * 0.1, 0.55, -0.5, 0.2, 0, 0), K); // swingarm
  b.add(RB(0.18, 0.06, 0.04, 0.02, 1), mat(0, 0.98, -1.08), '#d8262f');
  const g = b.build(); bodyCache.set(key, g); return g;
}

let bodyMat, glassMat, lightMats, policeText;
function dummyGeo(type, b) { const k = 'dummy' + (type === 'police'); if (!bodyCache.has(k)) bodyCache.set(k, b.build()); else b.parts.length = 0; return bodyCache.get(k); }
const _wp = new THREE.Vector3(), _wq = new THREE.Quaternion(), _we = new THREE.Euler(), _wsc = new THREE.Vector3();
function materials() {
  if (bodyMat) return;
  bodyMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  glassMat = new THREE.MeshLambertMaterial({ color: 0x24394d, transparent: true, opacity: 0.5, depthWrite: false });
  lightMats = [new THREE.MeshBasicMaterial({ color: 0xff2a2a }), new THREE.MeshBasicMaterial({ color: 0x2a5cff })];
  policeText = new THREE.MeshBasicMaterial({ map: textPlate('POLICE', 256, 64, '#ffffff', '#1d4fbf'), transparent: false });
}
const TYPES = {
  car: { max: 27, accel: 10, brake: 22, rev: 8, grip: 7, turn: 2.25, len: 4.0, wid: 1.88, wheelR: 0.36, wheels: [[0.86, 1.25, 1], [-0.86, 1.25, 1], [0.86, -1.25, 0], [-0.86, -1.25, 0]], seat: [-0.38, 0.32, -0.2], mass: 1 },
  police: { max: 28.5, accel: 11.5, brake: 24, rev: 9, grip: 7.5, turn: 2.3, len: 4.4, wid: 2.0, wheelR: 0.44, wheels: [[0.9, 1.3, 1], [-0.9, 1.3, 1], [0.9, -1.3, 0], [-0.9, -1.3, 0]], seat: [-0.42, 0.7, -0.2], mass: 1.3 },
  auto: { max: 17, accel: 7, brake: 16, rev: 5, grip: 6, turn: 2.6, len: 2.9, wid: 1.4, wheelR: 0.3, wheels: [[0, 1.15, 1], [0.62, -0.75, 0], [-0.62, -0.75, 0]], seat: [0, 0.42, 0.35], mass: 0.6 },
  bike: { max: 30, accel: 12.5, brake: 20, rev: 4, grip: 8.5, turn: 2.7, len: 2.1, wid: 0.8, wheelR: 0.34, wheels: [[0, 0.82, 1], [0, -0.78, 0]], seat: [0, 0.12, -0.2], mass: 0.4 },
};
export class Vehicle {
  constructor(scene, type, paint) {
    materials(); const T = this.T = TYPES[type]; this.type = type; this.paint = paint;
    this.group = new THREE.Group(); scene.add(this.group);
    this.body = new THREE.Group(); this.group.add(this.body);
    let geo; if (type === 'car') geo = carBody(paint); else if (type === 'police') geo = jeepBody(); else if (type === 'auto') geo = autoBody(); else geo = bikeBody(paint);
    const m = new THREE.Mesh(geo, bodyMat); m.castShadow = true; this.body.add(m); this.bodyMesh = m;
    if (type === 'car' || type === 'police') { const jp = type === 'police'; const gl = new THREE.Mesh(glassGeo(jp), glassMat); gl.position.set(0, jp ? 1.72 : 1.26, jp ? -0.45 : -0.42); gl.renderOrder = 2; this.body.add(gl); this.glass = gl;
      const jy = type === 'police' ? 0.43 : 0; const db = new Batch(); db.add(new THREE.SphereGeometry(0.16, 10, 8), mat(-0.38, 1.25 + jy, -0.2), '#a8704a'); db.add(new THREE.CapsuleGeometry(0.17, 0.2, 3, 8), mat(-0.38, 0.92 + jy, -0.2), type === 'police' ? '#6b5a3a' : '#3a7bd5'); if (type === 'police') db.add(new THREE.SphereGeometry(0.16, 10, 8), mat(0.38, 1.25 + jy, -0.2), '#a8704a');
      const dummy = new THREE.Mesh(dummyGeo(type, db), bodyMat); this.body.add(dummy); this.dummy = dummy; }
    if (type === 'police') {
      const l1 = new THREE.Mesh(RB(0.5, 0.16, 0.32, 0.06, 2), lightMats[0]); l1.position.set(0.34, 2.33, -0.2); const l2 = new THREE.Mesh(RB(0.5, 0.16, 0.32, 0.06, 2), lightMats[1]); l2.position.set(-0.34, 2.33, -0.2); this.body.add(l1, l2); this.lights = [l1, l2];
      const tb = new Batch(); for (const sx of [-1, 1]) tb.add(new THREE.PlaneGeometry(1.2, 0.3), mat(sx * 1.005, 1.05, 0.55, 0, sx * Math.PI / 2, 0)); this.body.add(new THREE.Mesh(bodyCache.get('ptext') || bodyCache.set('ptext', tb.build()).get('ptext'), policeText));
    }
    this.pos = new THREE.Vector3(); this.heading = 0; this.vx = 0; this.vz = 0; this.yawRate = 0; this.steer = 0; this.speed = 0;
    this.wheelSpin = 0; this.roll = 0; this.pitch = 0; this.driver = null; this.health = 100; this.disabled = false; this.smoke = 0; this.radius = T.wid / 2; this.hitT = 0;
    this.circles = type === 'bike' ? [0.7, -0.7] : type === 'auto' ? [0.8, -0.6] : [1.35, 0, -1.35];
    this._tmp = { x: 0, z: 0, hit: false, nx: 0, nz: 0 };
  }
  get fx() { return Math.sin(this.heading); } get fz() { return Math.cos(this.heading); }
  place(x, z, h) { this.pos.set(x, 0, z); this.heading = h; this.vx = this.vz = 0; this.speed = 0; this.yawRate = 0; this.sync(0); }
  seatWorld(out) { const s = this.T.seat; const c = Math.cos(this.heading), sn = Math.sin(this.heading); out.set(this.pos.x + s[0] * c + s[2] * sn, this.pos.y + s[1], this.pos.z - s[0] * sn + s[2] * c); return out; }
  // controls: {throttle -1..1 (neg = brake/reverse), steer -1..1, handbrake}
  update(dt, ctl, col) {
    const T = this.T; const fx = this.fx, fz = this.fz, rx = fz, rz = -fx;
    let vf = this.vx * fx + this.vz * fz, vl = this.vx * rx + this.vz * rz;
    let thr = this.disabled ? 0 : ctl.throttle; const hb = ctl.handbrake && !this.disabled;
    const nit = ctl.nitro ? 1 : 0; const maxV = T.max * (ctl.boost || 1) * (1 + 0.38 * nit);
    if (thr > 0) { if (vf < -0.5) vf += T.brake * thr * dt; else if (vf < maxV) vf += T.accel * (1 + 0.9 * nit) * thr * dt * (1 - Math.max(0, vf) / (maxV * 1.15)); }
    else if (thr < 0) { if (vf > 0.5) vf += T.brake * thr * dt; else if (vf > -T.rev) vf += T.accel * 0.7 * thr * dt; }
    else vf *= Math.exp(-0.45 * dt);
    const wheelieReq = this.type === 'bike' && hb && thr > 0 && vf > 5;
    this.wheelie = damp(this.wheelie || 0, wheelieReq ? 1 : 0, wheelieReq ? 3 : 6, dt);
    if (hb && !(this.type === 'bike')) vf *= Math.exp(-1.6 * dt);
    if (this.disabled) vf *= Math.exp(-2.5 * dt);
    vf *= Math.exp(-0.04 * Math.abs(vf) * dt);
    const grip = hb && this.type !== 'bike' ? 1.4 : T.grip; vl *= Math.exp(-grip * dt);
    this.steer = damp(this.steer, ctl.steer || 0, 8, dt);
    const sf = clamp(vf / 5, -1, 1) * (1 - 0.45 * clamp(Math.abs(vf) / T.max, 0, 1));
    const yaw = this.steer * T.turn * sf * (hb && this.type !== 'bike' ? 1.45 : 1) * (1 - (this.wheelie || 0) * 0.5);
    this.yawRate = damp(this.yawRate, yaw, 10, dt);
    this.heading = wrapAngle(this.heading - this.yawRate * dt);
    const nfx = Math.sin(this.heading), nfz = Math.cos(this.heading);
    this.vx = nfx * vf + nfz * vl; this.vz = nfz * vf - nfx * vl;
    this.pos.x += this.vx * dt; this.pos.z += this.vz * dt;
    // collisions vs world: resolve each circle
    let impact = 0; let hitAny = false; const r = this.radius * 0.95;
    for (const off of this.circles) {
      const cx = this.pos.x + nfx * off, cz = this.pos.z + nfz * off; const o = col.resolve(cx, cz, r, this._tmp);
      if (o.hit) {
        hitAny = true; const dx = o.x - cx, dz = o.z - cz; this.pos.x += dx; this.pos.z += dz;
        const vn = this.vx * o.nx + this.vz * o.nz; if (vn < 0) { impact = Math.max(impact, -vn); this.vx -= 1.25 * vn * o.nx; this.vz -= 1.25 * vn * o.nz; this.vx *= 0.8; this.vz *= 0.8; }
      }
    }
    this.speed = this.vx * nfx + this.vz * nfz;
    // visual dynamics
    this.wheelSpin += this.speed * dt / T.wheelR;
    const lat = this.yawRate * this.speed;
    if (this.type === 'bike') this.roll = damp(this.roll, clamp(-lat * 0.045, -0.6, 0.6), 6, dt);
    else this.roll = damp(this.roll, clamp(lat * 0.008, -0.08, 0.08), 6, dt);
    this.pitch = damp(this.pitch, clamp(-thr * 0.02 * (Math.abs(vf) < T.max ? 1 : 0), -0.04, 0.04), 5, dt);
    if (this.hitT > 0) this.hitT -= dt;
    return impact;
  }
  sync(t, wheels) {
    this.group.position.copy(this.pos); this.group.rotation.set(0, this.heading, 0);
    const wa = (this.wheelie || 0) * 0.55; this.body.rotation.set(this.pitch - wa, 0, this.roll, 'YXZ');
    if (this.type === 'bike') { this.body.position.y = Math.sin(wa) * 0.8; this.body.position.z = -(1 - Math.cos(wa)) * 0.8; } else this.body.position.y = Math.sin(t * 30 + this.pos.x) * 0.006 * Math.min(1, Math.abs(this.speed) / 5);
    if (this.lights) { const on = Math.floor(t * 6) % 2 === 0 && this.siren; this.lights[0].visible = on || !this.siren; this.lights[1].visible = !on || !this.siren; }
    if (wheels) {
      this.group.updateMatrixWorld(true); const T = this.T; const m = this._wm || (this._wm = new THREE.Matrix4()); const tmp = this._wt || (this._wt = new THREE.Matrix4());
      const ws = T.wheelR; const sx = (this.type === 'bike' ? 0.15 : this.type === 'auto' ? 0.2 : 0.3) / 0.5;
      for (const [x, z, front] of T.wheels) {
        _wp.set(x, ws, z); _we.set(this.wheelSpin, front ? -this.steer * 0.5 : 0, 0, 'YXZ'); _wq.setFromEuler(_we); _wsc.set(sx, ws, ws);
        tmp.compose(_wp, _wq, _wsc);
        m.multiplyMatrices(this.body.matrixWorld, tmp); wheels.push(m);
      }
    }
  }
  respray(paint) { if (this.type === 'car') this.bodyMesh.geometry = carBody(paint); else if (this.type === 'bike') this.bodyMesh.geometry = bikeBody(paint); }
  remove(scene) { scene.remove(this.group); }
}
