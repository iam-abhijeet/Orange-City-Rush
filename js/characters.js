// Procedural rounded characters: a joint rig shared by the two heroes and by instanced pedestrians.
import * as THREE from 'three';
import { view, onScreen } from './instancing.js';
import { mat, taperTube, ribbon, damp, clamp, TAU, rng, Batch, bake, merge } from './util.js';

// ---------- rig ----------
const JOINTS = ['hips', 'spine', 'chest', 'neck', 'head', 'armL', 'armR', 'foreL', 'foreR', 'handL', 'handR', 'legL', 'legR', 'shinL', 'shinR', 'footL', 'footR'];
export class Rig {
  constructor() {
    const J = this.j = {};
    const mk = (name, parent, x, y, z) => { const o = new THREE.Object3D(); o.name = name; o.position.set(x, y, z); if (parent) parent.add(o); J[name] = o; return o; };
    this.root = new THREE.Group();
    mk('hips', this.root, 0, 0.82, 0);
    mk('spine', J.hips, 0, 0.04, 0); mk('chest', J.spine, 0, 0.2, 0); mk('neck', J.chest, 0, 0.21, 0); mk('head', J.neck, 0, 0.07, 0);
    mk('armL', J.chest, 0.205, 0.17, 0); mk('armR', J.chest, -0.205, 0.17, 0);
    mk('foreL', J.armL, 0, -0.27, 0); mk('foreR', J.armR, 0, -0.27, 0);
    mk('handL', J.foreL, 0, -0.24, 0); mk('handR', J.foreR, 0, -0.24, 0);
    mk('legL', J.hips, 0.1, -0.02, 0); mk('legR', J.hips, -0.1, -0.02, 0);
    mk('shinL', J.legL, 0, -0.4, 0); mk('shinR', J.legR, 0, -0.4, 0);
    mk('footL', J.shinL, 0, -0.38, 0); mk('footR', J.shinR, 0, -0.38, 0);
    this.cur = {}; for (const n of JOINTS) this.cur[n] = [0, 0, 0];
    this.phase = 0; this.t = 0; this.blink = 0; this.hipsY = 0.82;
  }
  // state: {speed, run(0..1), air, aim, aimPitch, drive:'car'|'bike'|null, stunned, steer, reload, crouch}
  animate(dt, s) {
    this.t += dt; const T = this.t; const P = {}; for (const n of JOINTS) P[n] = [0, 0, 0];
    let hipsY = 0.82, hipsZ = 0;
    const sp = s.speed || 0;
    if (s.drive === 'car') {
      hipsY = 0.5; P.legL = [-1.45, 0, 0.06]; P.legR = [-1.45, 0, -0.06]; P.shinL = [1.35, 0, 0]; P.shinR = [1.35, 0, 0]; P.footL = [0.1, 0, 0]; P.footR = [0.1, 0, 0];
      const st = (s.steer || 0) * 0.35;
      P.armL = [-1.05 - st, 0.25, 0.15]; P.armR = [-1.05 + st, -0.25, -0.15]; P.foreL = [-0.55, 0, 0]; P.foreR = [-0.55, 0, 0]; P.spine = [0.05, 0, 0]; P.head = [0, -st * 0.6, 0];
    } else if (s.drive === 'bike') {
      hipsY = 0.78; P.legL = [-1.0, 0, 0.35]; P.legR = [-1.0, 0, -0.35]; P.shinL = [1.3, 0, 0]; P.shinR = [1.3, 0, 0];
      const st = (s.steer || 0) * 0.3;
      P.spine = [0.38, 0, 0]; P.chest = [0.1, 0, 0]; P.armL = [-1.15 - st, 0.35, 0.2]; P.armR = [-1.15 + st, -0.35, -0.2]; P.foreL = [-0.5, 0, 0]; P.foreR = [-0.5, 0, 0]; P.neck = [-0.35, 0, 0]; P.head = [-0.15, -st, 0];
    } else if (s.stunned) {
      hipsY = 0.32; P.legL = [-1.5, 0, 0.35]; P.legR = [-1.5, 0, -0.35]; P.shinL = [0.9, 0, 0]; P.shinR = [0.9, 0, 0];
      const w = Math.sin(T * 5) * 0.3; P.spine = [-0.2, 0, w * 0.4]; P.head = [0.25, w, w]; P.armL = [0.2, 0, 0.9]; P.armR = [0.2, 0, -0.9]; P.foreL = [-0.4, 0, 0]; P.foreR = [-0.4, 0, 0];
    } else if (s.air) {
      P.legL = [-0.85, 0, 0.05]; P.legR = [-0.25, 0, -0.05]; P.shinL = [1.1, 0, 0]; P.shinR = [0.6, 0, 0];
      P.armL = [-0.4, 0, 1.2]; P.armR = [-0.4, 0, -1.2]; P.foreL = [-0.5, 0, 0]; P.foreR = [-0.5, 0, 0]; P.spine = [0.1, 0, 0]; P.head = [-0.1, 0, 0];
    } else {
      const run = clamp(s.run || 0, 0, 1);
      if (sp > 0.15) {
        this.phase += dt * (sp * (2.6 - run * 0.9) + 1.5);
        const ph = this.phase; const A = 0.55 + run * 0.45; const sn = Math.sin(ph), cs = Math.cos(ph);
        P.legL = [-sn * A, 0, 0.03]; P.legR = [sn * A, 0, -0.03];
        P.shinL = [Math.max(0, -Math.cos(ph)) * (0.9 + run * 0.8) + 0.12, 0, 0]; P.shinR = [Math.max(0, Math.cos(ph)) * (0.9 + run * 0.8) + 0.12, 0, 0];
        P.footL = [sn * 0.25 - 0.1, 0, 0]; P.footR = [-sn * 0.25 - 0.1, 0, 0];
        P.armL = [sn * A * 0.9, 0, 0.12]; P.armR = [-sn * A * 0.9, 0, -0.12];
        P.foreL = [-0.35 - run * 1.0, 0, 0]; P.foreR = [-0.35 - run * 1.0, 0, 0];
        P.spine = [0.08 + run * 0.22, sn * 0.1, 0]; P.chest = [0, -sn * 0.12, 0]; P.head = [-run * 0.15, sn * 0.05, 0];
        hipsY = 0.82 - Math.abs(cs) * (0.025 + run * 0.04) + run * -0.02;
      } else {
        const b = Math.sin(T * 1.8); hipsY = 0.82 + b * 0.004;
        P.chest = [b * 0.015, 0, 0]; P.armL = [0.05, 0, 0.12 + b * 0.02]; P.armR = [0.05, 0, -0.12 - b * 0.02]; P.foreL = [-0.18, 0, 0]; P.foreR = [-0.18, 0, 0];
        P.head = [Math.sin(T * 0.5) * 0.04, Math.sin(T * 0.37) * 0.15, 0]; P.spine = [0, 0, Math.sin(T * 0.9) * 0.02];
        P.legL = [0, 0, 0.04]; P.legR = [0, 0, -0.04];
      }
    }
    if (s.aim && !s.stunned) { // right arm forward with blaster, left arm supports; torso follows pitch
      const p = clamp(s.aimPitch || 0, -0.9, 0.9);
      P.armR = [-1.52 - p, 0.08, 0]; P.foreR = [-0.05, 0, 0]; P.handR = [0.05, 0, 0];
      P.armL = [-1.3 - p, -0.6, 0]; P.foreL = [-0.55, 0, 0];
      if (!s.drive) { P.head = [p * 0.6, 0, 0]; }
    }
    if (s.reload > 0) { const r = Math.sin(clamp(s.reload, 0, 1) * Math.PI); P.armL = [-0.9 * r - 0.2, 0.5 * r, 0.2]; P.foreL = [-1.1 * r, 0, 0]; P.armR = [-0.7 * r - 0.3, -0.2, -0.1]; P.foreR = [-0.8 * r, 0, 0]; P.head = [0.35 * r, 0, 0]; }
    // smooth toward pose
    const k = s.snap ? 1000 : (s.air ? 12 : 14);
    for (const n of JOINTS) { const c = this.cur[n], p = P[n]; for (let i = 0; i < 3; i++) c[i] = damp(c[i], p[i], k, dt); this.j[n].rotation.set(c[0], c[1], c[2], 'YXZ'); }
    this.hipsY = damp(this.hipsY, hipsY, 16, dt); this.j.hips.position.y = this.hipsY;
    // blink
    this.blink -= dt; if (this.blink < -0.12) this.blink = 2 + Math.random() * 3;
    this.blinking = this.blink < 0;
  }
}

// ---------- materials ----------
const matCache = new Map();
export function smat(color, o = {}) {
  const k = color + JSON.stringify(o); if (matCache.has(k)) return matCache.get(k);
  const m = new THREE.MeshStandardMaterial({ color, roughness: o.r ?? 0.65, metalness: o.m ?? 0, emissive: o.e ?? 0x000000, emissiveIntensity: o.ei ?? 1, side: o.side ?? THREE.FrontSide });
  matCache.set(k, m); return m;
}
const geoCache = new Map();
function cg(key, f) { if (!geoCache.has(key)) geoCache.set(key, f()); return geoCache.get(key); }
const SPH = () => cg('sph', () => new THREE.SphereGeometry(1, 20, 14));
const SPHhq = () => cg('sphhq', () => new THREE.SphereGeometry(1, 30, 22));
const SPHlo = () => cg('sphlo', () => new THREE.SphereGeometry(1, 10, 7));
const CAP = (r, l) => cg('cap' + r + l, () => new THREE.CapsuleGeometry(r, l, 4, 14));
const CYL = () => cg('cyl', () => new THREE.CylinderGeometry(1, 1, 1, 20));
const TOR = (r, t, arc = TAU) => cg('tor' + r + t + arc, () => new THREE.TorusGeometry(r, t, 10, 28, arc));

function add(parent, geo, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  const m = new THREE.Mesh(geo, material); m.position.set(x, y, z); m.rotation.set(rx, ry, rz, 'YXZ'); m.scale.set(sx, sy, sz); m.castShadow = true; parent.add(m); return m;
}
function smileGeo(open) {
  const s = new THREE.Shape();
  if (open) { s.moveTo(-0.058, 0.014); s.quadraticCurveTo(0, -0.008, 0.058, 0.014); s.quadraticCurveTo(0.02, -0.07, -0.058, 0.014); }
  else { s.moveTo(-0.045, 0.01); s.quadraticCurveTo(0, -0.012, 0.045, 0.01); s.quadraticCurveTo(0, -0.032, -0.045, 0.01); }
  return new THREE.ExtrudeGeometry(s, { depth: 0.006, bevelEnabled: false, curveSegments: 16 });
}
function teethGeo() { const s = new THREE.Shape(); s.moveTo(-0.05, 0.008); s.quadraticCurveTo(0, -0.012, 0.05, 0.008); s.lineTo(0.045, -0.004); s.quadraticCurveTo(0, -0.026, -0.045, -0.004); s.closePath(); return new THREE.ExtrudeGeometry(s, { depth: 0.006, bevelEnabled: false, curveSegments: 16 }); }

function face(head, o) {
  const C = 0.15; // head centre height in head joint
  const skin = smat(o.skin, { r: 0.55 });
  add(head, SPHhq(), skin, 0, C, 0, 0, 0, 0, 0.165, 0.172, 0.165);
  add(head, SPHhq(), skin, 0, C - 0.055, 0.022, 0, 0, 0, o.jaw ?? 0.148, 0.122, 0.14);
  add(head, SPH(), skin, 0, C - 0.005, 0.163, 0.2, 0, 0, 0.026, 0.032, 0.03); // nose
  for (const sx of [-1, 1]) {
    add(head, SPH(), skin, sx * 0.163, C - 0.005, -0.005, 0, 0, 0, 0.022, 0.042, 0.034); // ear
    const eyeW = add(head, SPHlo(), smat('#ffffff', { r: 0.3 }), sx * 0.058, C + 0.033, 0.134, 0, 0, 0, 0.037 * (o.eye ?? 1), 0.042 * (o.eye ?? 1), 0.022);
    const iris = add(head, SPHlo(), smat('#2e1a0e', { r: 0.25 }), sx * 0.056, C + 0.03, 0.151, 0, 0, 0, 0.022 * (o.eye ?? 1), 0.025 * (o.eye ?? 1), 0.009);
    add(head, SPHlo(), new THREE.MeshBasicMaterial({ color: 0xffffff }), sx * 0.05, C + 0.042, 0.159, 0, 0, 0, 0.0065);
    (head.userData.eyes || (head.userData.eyes = [])).push(eyeW, iris);
    add(head, CAP(0.008, 0.045), smat(o.brow), sx * 0.06, C + 0.088 + (o.browUp ?? 0), 0.147, 0, sx * 0.15, Math.PI / 2 + sx * 0.12);
    if (o.lashes) add(head, TOR(0.036, 0.0045, Math.PI * 0.8), smat('#120c09'), sx * 0.058, C + 0.035, 0.15, -0.25, 0, Math.PI * 0.1);
    add(head, SPHlo(), smat(o.blush ?? '#e8907a', { r: 0.9 }), sx * 0.095, C - 0.035, 0.13, 0, 0, 0, 0.028, 0.018, 0.01).material.transparent = false;
  }
  const mouth = add(head, smileGeo(o.openSmile), smat(o.mouth ?? '#5b1f1f', { r: 0.5 }), 0, C - 0.073, 0.152, -0.25);
  if (o.openSmile) add(head, teethGeo(), smat('#ffffff', { r: 0.3 }), 0, C - 0.07, 0.1545, -0.25, 0, 0, 0.98);
  head.userData.C = C;
}
function glasses(head, color, round, metal) {
  const C = head.userData.C; const m = smat(color, { r: 0.3, m: metal ? 0.6 : 0, e: metal ? '#3a2a00' : 0x000000 });
  const R = round ? 0.05 : 0.046;
  for (const sx of [-1, 1]) {
    add(head, TOR(R, 0.0055), m, sx * 0.058, C + 0.033, 0.168, 0, 0, 0, 1, round ? 1 : 0.85, 1);
    add(head, CYL(), m, sx * 0.137, C + 0.04, 0.085, Math.PI / 2, sx * -0.12, 0, 0.0045, 0.16, 0.0045);
  }
  add(head, CYL(), m, 0, C + 0.045, 0.172, 0, 0, Math.PI / 2, 0.005, 0.022, 0.005);
  // faint lens
  for (const sx of [-1, 1]) { const l = add(head, new THREE.CircleGeometry(R, 20), new THREE.MeshStandardMaterial({ color: 0xcfe8ff, transparent: true, opacity: 0.18, roughness: 0.1, depthWrite: false }), sx * 0.058, C + 0.033, 0.169); l.scale.y = round ? 1 : 0.85; l.castShadow = false; }
}

// ---------- the two heroes ----------
export function buildHero() {
  const rig = new Rig(); const J = rig.j;
  const skin = '#c68a5c', hair = smat('#15110e', { r: 0.45 }), jacket = smat('#6b7a3a', { r: 0.8 }), jacketD = smat('#56632d', { r: 0.85 }), tee = smat('#f4f3ef', { r: 0.8 }), pants = smat('#1e1f24', { r: 0.85 }), shoe = smat('#f1f1ef', { r: 0.6 }), sole = smat('#a7acb2', { r: 0.7 }), skinM = smat(skin, { r: 0.55 });
  face(J.head, { skin, brow: '#1a120c', openSmile: true, jaw: 0.152 });
  const C = J.head.userData.C;
  // moustache
  for (const sx of [-1, 1]) add(J.head, SPH(), hair, sx * 0.03, C - 0.043, 0.158, 0, 0, sx * 0.28, 0.038, 0.014, 0.018);
  add(J.head, SPH(), hair, 0, C - 0.038, 0.16, 0, 0, 0, 0.02, 0.012, 0.014);
  // styled hair: cap + quiff + side volume
  const cap = new THREE.SphereGeometry(0.176, 28, 18, 0, TAU, 0, Math.PI * 0.55);
  add(J.head, cap, hair, 0, C + 0.012, -0.008, -0.7);
  add(J.head, SPH(), hair, 0.01, C + 0.145, 0.07, -0.55, 0.15, 0, 0.12, 0.06, 0.1);
  add(J.head, SPH(), hair, -0.05, C + 0.13, 0.1, -0.3, 0, 0.3, 0.07, 0.04, 0.06);
  for (const sx of [-1, 1]) add(J.head, SPH(), hair, sx * 0.13, C + 0.06, -0.01, 0, 0, 0, 0.05, 0.08, 0.1);
  glasses(J.head, '#d6a53a', false, true);
  // neck & torso
  add(J.neck, CYL(), skinM, 0, 0.03, 0, 0, 0, 0, 0.055, 0.1, 0.055);
  add(J.chest, CAP(0.17, 0.2), jacket, 0, 0.08, 0, 0, 0, 0, 1.18, 1, 0.78);
  add(J.spine, CAP(0.15, 0.08), jacket, 0, 0.06, 0, 0, 0, 0, 1.15, 1, 0.8);
  add(J.chest, SPH(), tee, 0, 0.1, 0.1, -0.12, 0, 0, 0.085, 0.17, 0.04); // white tee under the open jacket
  for (const sx of [-1, 1]) add(J.chest, CAP(0.018, 0.26), jacketD, sx * 0.07, 0.07, 0.122, -0.12, 0, sx * 0.08); // open zip edges
  add(J.chest, TOR(0.11, 0.045), jacket, 0, 0.2, -0.08, Math.PI / 2 + 0.5, 0, 0, 1.1, 1, 0.8); // hood
  for (const [l, sx] of [[J.legL, 1], [J.legR, -1]]) add(l, CAP(0.03, 0.08), smat('#141519', { r: 0.9 }), sx * 0.08, -0.22, 0.01); // cargo pockets
  add(J.chest, TOR(0.075, 0.03), jacket, 0, 0.215, 0.0, Math.PI / 2 - 0.25, 0, 0, 1.15, 1, 0.9); // collar
  add(J.chest, TOR(0.058, 0.012), tee, 0, 0.212, 0.01, Math.PI / 2 - 0.2, 0, 0);
  add(J.spine, TOR(0.155, 0.03), jacketD, 0, -0.0, 0, Math.PI / 2, 0, 0, 1.15, 0.82, 1);
  add(J.hips, SPH(), pants, 0, -0.02, 0, 0, 0, 0, 0.18, 0.12, 0.13);
  // arms
  for (const [s, a, f, h] of [[1, J.armL, J.foreL, J.handL], [-1, J.armR, J.foreR, J.handR]]) {
    add(a, SPH(), jacket, 0, 0, 0, 0, 0, 0, 0.075);
    add(a, CAP(0.062, 0.16), jacket, 0, -0.13, 0);
    add(f, CAP(0.056, 0.15), jacket, 0, -0.1, 0);
    add(f, TOR(0.05, 0.016), jacketD, 0, -0.195, 0, Math.PI / 2, 0, 0);
    add(h, SPH(), skinM, 0, -0.045, 0.005, 0, 0, 0, 0.042, 0.055, 0.03);
    add(h, CAP(0.014, 0.03), skinM, s * -0.0, -0.035, 0.03, 0.6, 0, 0);
    if (s > 0) { add(f, CYL(), smat('#111111', { r: 0.3 }), 0, -0.215, 0, 0, 0, 0, 0.05, 0.03, 0.05); add(f, CYL(), smat('#d9dde2', { r: 0.2, m: 0.5 }), 0.05, -0.215, 0, 0, 0, Math.PI / 2, 0.022, 0.006, 0.022); }
  }
  // legs + sneakers
  for (const [l, sh, ft] of [[J.legL, J.shinL, J.footL], [J.legR, J.shinR, J.footR]]) {
    add(l, CAP(0.085, 0.24), pants, 0, -0.19, 0);
    add(sh, CAP(0.07, 0.25), pants, 0, -0.18, 0);
    add(ft, CAP(0.058, 0.12), shoe, 0, -0.005, 0.045, Math.PI / 2, 0, 0, 1, 1, 0.8);
    add(ft, CAP(0.06, 0.13), sole, 0, -0.04, 0.045, Math.PI / 2, 0, 0, 1.05, 1, 0.35);
    add(ft, CYL(), sole, 0, 0.0, 0.045, Math.PI / 2, 0, 0, 0.061, 0.11, 0.02);
  }
  const blaster = buildBlaster(); J.handR.add(blaster); blaster.position.set(0, -0.06, 0.03); blaster.rotation.set(Math.PI / 2, 0, 0); rig.blaster = blaster;
  rig.root.traverse(o => { if (o.isMesh) o.castShadow = true; });
  rig.kind = 'hero'; return mergeRig(rig);
}

export function buildGirlfriend() {
  const rig = new Rig(); const J = rig.j;
  const skin = '#cf966d', skinM = smat(skin, { r: 0.55 }), hair = smat('#120d0b', { r: 0.45 }), kurti = smat('#fbfaf5', { r: 0.85 }), red = smat('#c8102e', { r: 0.7, side: THREE.DoubleSide }), gold = smat('#d4a537', { r: 0.35, m: 0.5 }), silver = smat('#dfe3e8', { r: 0.25, m: 0.7, e: '#222' }), legs = smat('#efe6d6', { r: 0.85 }), shoe = smat('#b8323a', { r: 0.6 });
  face(J.head, { skin, brow: '#160e0a', lashes: true, eye: 1.08, jaw: 0.14, mouth: '#b0384a', openSmile: false, browUp: 0.004, blush: '#ec8f86' });
  const C = J.head.userData.C;
  add(J.head, CYL(), smat('#c4102a', { r: 0.4 }), 0, C + 0.095, 0.158, Math.PI / 2 - 0.5, 0, 0, 0.0095, 0.003, 0.0095); // bindi
  add(J.head, TOR(0.011, 0.0022), silver, -0.026, C - 0.026, 0.168, 0, 0.5, 0); // nose ring
  // hair: cap with centre part + long wavy strands
  const cap = new THREE.SphereGeometry(0.18, 28, 18, 0, TAU, 0, Math.PI * 0.57);
  add(J.head, cap, hair, 0, C + 0.01, -0.01, -0.62);
  const strands = [];
  for (let i = 0; i < 11; i++) {
    const u = i / 10 - 0.5; const ang = u * 2.6; const sx = Math.sin(ang) * 0.15, sz = -Math.cos(ang) * 0.12 - 0.02;
    const len = 0.62 + Math.cos(u * 3) * 0.06; const ph = i * 1.7;
    const pts = []; for (let k = 0; k <= 8; k++) { const t = k / 8; pts.push(new THREE.Vector3(sx * (1 + t * 0.6) + Math.sin(t * 9 + ph) * 0.025 * t, C + 0.08 - t * len, sz * (1 + t * 0.4) - t * 0.05 + Math.cos(t * 9 + ph) * 0.02 * t)); }
    strands.push(taperTube(new THREE.CatmullRomCurve3(pts), 16, 7, t => 0.055 * (1 - t * 0.55) + 0.01, 0.55));
  }
  for (const sx of [-1, 1]) { // front locks framing face over shoulders
    const pts = []; for (let k = 0; k <= 8; k++) { const t = k / 8; pts.push(new THREE.Vector3(sx * (0.15 + t * 0.06) + Math.sin(t * 10) * 0.015 * sx, C + 0.08 - t * 0.5, 0.06 - t * 0.02 + Math.cos(t * 10) * 0.015)); }
    strands.push(taperTube(new THREE.CatmullRomCurve3(pts), 20, 8, t => 0.035 * (1 - t * 0.5) + 0.008, 0.6));
  }
  const hb = new Batch(); for (const g of strands) hb.add(g, null, '#ffffff'); const hg = hb.build();
  add(J.head, hg, hair);
  // jhumka earrings on sway pivots
  rig.earrings = [];
  for (const sx of [-1, 1]) {
    const piv = new THREE.Object3D(); piv.position.set(sx * 0.165, C - 0.045, 0.0); J.head.add(piv); rig.earrings.push(piv);
    add(piv, SPHlo(), silver, 0, 0, 0, 0, 0, 0, 0.01);
    add(piv, CYL(), silver, 0, -0.018, 0, 0, 0, 0, 0.0025, 0.03, 0.0025);
    const bell = cg('bell', () => new THREE.LatheGeometry([new THREE.Vector2(0.001, 0.02), new THREE.Vector2(0.012, 0.016), new THREE.Vector2(0.02, 0.0), new THREE.Vector2(0.022, -0.006)], 16));
    add(piv, bell, silver, 0, -0.052, 0);
    for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; add(piv, SPHlo(), silver, Math.cos(a) * 0.02, -0.062, Math.sin(a) * 0.02, 0, 0, 0, 0.0045); }
  }
  glasses(J.head, '#2b2420', true, false);
  // neck, kurti, dupatta
  add(J.neck, CYL(), skinM, 0, 0.03, 0, 0, 0, 0, 0.05, 0.1, 0.05);
  add(J.chest, CAP(0.155, 0.2), kurti, 0, 0.08, 0, 0, 0, 0, 1.12, 1, 0.8);
  add(J.spine, CAP(0.135, 0.06), kurti, 0, 0.06, 0, 0, 0, 0, 1.12, 1, 0.82);
  add(J.chest, TOR(0.07, 0.01), smat('#c8102e', { r: 0.6 }), 0, 0.2, 0.025, Math.PI / 2 - 0.35, 0, 0);
  add(J.chest, CYL(), smat('#c8102e', { r: 0.6 }), 0, 0.06, 0.122, -0.12, 0, 0, 0.007, 0.22, 0.004); // embroidery
  for (const sx of [-1, 1]) add(J.chest, CYL(), smat('#c8102e', { r: 0.6 }), sx * 0.028, 0.1, 0.12, -0.12, 0, sx * 0.25, 0.004, 0.12, 0.004);
  const flare = new THREE.LatheGeometry([new THREE.Vector2(0.15, 0.12), new THREE.Vector2(0.165, 0.0), new THREE.Vector2(0.2, -0.2), new THREE.Vector2(0.245, -0.42), new THREE.Vector2(0.255, -0.47)], 28);
  add(J.hips, flare, smat('#fbfaf5', { r: 0.85, side: THREE.DoubleSide }), 0, 0.03, 0, 0, 0, 0, 1, 1, 0.82);
  add(J.hips, TOR(0.25, 0.014), smat('#c8102e', { r: 0.6 }), 0, -0.44, 0, Math.PI / 2, 0, 0, 1, 0.82, 1);
  add(J.hips, TOR(0.25, 0.007), gold, 0, -0.415, 0, Math.PI / 2, 0, 0, 1, 0.82, 1);
  const dupPts = [[-0.13, -0.16, 0.12], [-0.17, 0.1, 0.12], [-0.18, 0.27, 0.03], [-0.08, 0.3, -0.12], [0.08, 0.3, -0.12], [0.18, 0.27, 0.03], [0.17, 0.1, 0.13], [0.11, -0.2, 0.13]].map(p => new THREE.Vector3(...p));
  const dup = ribbon(new THREE.CatmullRomCurve3(dupPts), 40, t => 0.085 + Math.sin(t * Math.PI) * 0.02, new THREE.Vector3(0, 0, 1));
  rig.dupatta = add(J.chest, dup, red, 0, 0.0, 0);
  const tail = ribbon(new THREE.CatmullRomCurve3([[-0.18, 0.27, 0.0], [-0.17, 0.05, -0.15], [-0.15, -0.3, -0.2], [-0.12, -0.62, -0.24]].map(p => new THREE.Vector3(...p))), 30, t => 0.15, new THREE.Vector3(1, 0, 0));
  rig.dupTail = add(J.chest, tail, red);
  add(rig.dupTail, CYL(), gold, -0.12, -0.62, -0.24, 0, 0.3, Math.PI / 2, 0.012, 0.16, 0.012); // gold border at the end
  add(J.hips, SPH(), legs, 0, -0.02, 0, 0, 0, 0, 0.16, 0.11, 0.12);
  for (const [s, a, f, h] of [[1, J.armL, J.foreL, J.handL], [-1, J.armR, J.foreR, J.handR]]) {
    add(a, SPH(), kurti, 0, 0, 0, 0, 0, 0, 0.066);
    add(a, CAP(0.055, 0.16), kurti, 0, -0.13, 0);
    add(f, CAP(0.052, 0.07), kurti, 0, -0.04, 0);
    add(f, TOR(0.05, 0.01), smat('#c8102e'), 0, -0.085, 0, Math.PI / 2, 0, 0);
    add(f, CAP(0.042, 0.14), skinM, 0, -0.13, 0);
    for (let i = 0; i < 3; i++) add(f, TOR(0.044, 0.006), i === 1 ? smat('#c8102e', { r: 0.4 }) : gold, 0, -0.2 - i * 0.012, 0, Math.PI / 2, 0, 0);
    add(h, SPH(), skinM, 0, -0.042, 0.005, 0, 0, 0, 0.038, 0.05, 0.026);
    add(h, CAP(0.012, 0.028), skinM, 0, -0.03, 0.027, 0.6, 0, 0);
  }
  for (const [l, sh, ft] of [[J.legL, J.shinL, J.footL], [J.legR, J.shinR, J.footR]]) {
    add(l, CAP(0.075, 0.24), legs, 0, -0.19, 0);
    add(sh, CAP(0.058, 0.25), legs, 0, -0.18, 0);
    add(ft, CAP(0.045, 0.12), shoe, 0, -0.015, 0.045, Math.PI / 2, 0, 0, 1, 1, 0.7);
    add(ft, CAP(0.048, 0.12), gold, 0, -0.04, 0.045, Math.PI / 2, 0, 0, 1.03, 1, 0.3);
  }
  const blaster = buildBlaster(); J.handR.add(blaster); blaster.position.set(0, -0.06, 0.03); blaster.rotation.set(Math.PI / 2, 0, 0); rig.blaster = blaster;
  rig.root.traverse(o => { if (o.isMesh && !o.material.transparent) o.castShadow = true; });
  rig.kind = 'girl'; return mergeRig(rig);
}

export function buildBlaster() {
  const g = new THREE.Group(); const o = smat('#ff7a1a', { r: 0.5 }), w = smat('#f6f3ea', { r: 0.5 }), b = smat('#2a7fd1', { r: 0.4 }), y = smat('#ffd23a', { r: 0.5 });
  add(g, CAP(0.035, 0.16), o, 0, 0.02, 0.06, Math.PI / 2, 0, 0, 1, 1, 1.05);
  add(g, CYL(), w, 0, 0.035, 0.2, Math.PI / 2, 0, 0, 0.018, 0.1, 0.018);
  add(g, CYL(), b, 0, 0.035, 0.255, Math.PI / 2, 0, 0, 0.024, 0.02, 0.024);
  add(g, CAP(0.02, 0.06), b, 0, -0.04, 0.0, 0.25, 0, 0, 1, 1, 0.8);
  add(g, CAP(0.016, 0.05), y, 0, -0.03, 0.075, 0.1, 0, 0);
  add(g, SPH(), y, 0, 0.065, 0.04, 0, 0, 0, 0.022, 0.018, 0.05);
  g.visible = false; g.userData.muzzle = new THREE.Vector3(0, 0.035, 0.27); return g;
}
// Merge each joint's static parts into one vertex-coloured mesh: ~70 draw calls per hero down to ~20.
export function mergeRig(rig) {
  const eyes = new Set(rig.j.head.userData.eyes || []); const keep = new Set([rig.dupTail, rig.dupatta].filter(Boolean));
  const mats = { s: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), d: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65, side: THREE.DoubleSide }) };
  const joints = [...Object.values(rig.j), ...(rig.earrings || []), rig.blaster].filter(Boolean);
  for (const J of joints) {
    const groups = { s: [], d: [] }; const remove = [];
    for (const m of J.children) {
      if (!m.isMesh || eyes.has(m) || keep.has(m) || m.material.transparent || m.material.isMeshBasicMaterial || m.children.length) continue;
      m.updateMatrix(); const src = m.geometry.clone(); src.deleteAttribute('color'); const g = bake(src, m.matrix, m.material.color); src.dispose();
      // keep only shared attributes
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k);
      (m.material.side === THREE.DoubleSide ? groups.d : groups.s).push(g); remove.push(m);
    }
    for (const m of remove) J.remove(m);
    for (const k of ['s', 'd']) if (groups[k].length) { const mesh = new THREE.Mesh(merge(groups[k]), mats[k]); mesh.castShadow = true; mesh.name = 'merged'; J.add(mesh); }
  }
  return rig;
}
// per-frame extras (earrings, dupatta sway, blink)
export function rigExtras(rig, dt, speed) {
  if (rig.earrings) { const t = rig.t; for (let i = 0; i < 2; i++) { rig.earrings[i].rotation.x = Math.sin(t * 6 + i) * (0.08 + speed * 0.03); rig.earrings[i].rotation.z = Math.sin(t * 4.3 + i * 2) * 0.1; } }
  if (rig.dupTail) rig.dupTail.rotation.x = Math.sin(rig.t * 3) * 0.04 + Math.min(speed, 7) * 0.03;
  const eyes = rig.j.head.userData.eyes; if (eyes) for (const e of eyes) { if (e.userData.sy === undefined) e.userData.sy = e.scale.y; e.scale.y = rig.blinking ? e.userData.sy * 0.1 : e.userData.sy; }
}

// ---------- instanced pedestrians ----------
// Each NPC owns a Rig (not in scene); body parts are drawn with one InstancedMesh per part type.
const NPC_PARTS = [
  // name, joint, geometry builder, local matrix, colour slot
  ['head', 'head', () => { const b = new Batch(); b.add(new THREE.SphereGeometry(0.165, 14, 10), mat(0, 0.15, 0, 0, 0, 0, 1, 1.04, 1)); b.add(new THREE.SphereGeometry(0.14, 10, 7), mat(0, 0.095, 0.02, 0, 0, 0, 1.03, 0.85, 1)); b.add(new THREE.SphereGeometry(0.028, 6, 4), mat(0, 0.145, 0.165)); b.add(new THREE.SphereGeometry(0.035, 6, 4), mat(0.163, 0.145, 0, 0, 0, 0, 0.6, 1.1, 0.9)); b.add(new THREE.SphereGeometry(0.035, 6, 4), mat(-0.163, 0.145, 0, 0, 0, 0, 0.6, 1.1, 0.9)); return strip(b.build()); }, null, 'skin'],
  ['eyes', 'head', () => { const b = new Batch(); for (const s of [-1, 1]) { b.add(new THREE.SphereGeometry(1, 8, 5), mat(s * 0.058, 0.183, 0.134, 0, 0, 0, 0.036, 0.04, 0.022), '#ffffff'); b.add(new THREE.SphereGeometry(1, 6, 4), mat(s * 0.056, 0.18, 0.151, 0, 0, 0, 0.021, 0.024, 0.009), '#2a1a10'); b.add(new THREE.CapsuleGeometry(0.008, 0.04, 1, 4), mat(s * 0.06, 0.236, 0.147, 0, 0, Math.PI / 2 + s * 0.1), '#22160e'); } b.add(new THREE.TorusGeometry(0.035, 0.007, 4, 8, Math.PI), mat(0, 0.085, 0.152, Math.PI, 0, 0, 1, 0.6, 1), '#6a2a24'); return b.build(); }, null, 'white', true],
  ['hair', 'head', () => strip(bake(new THREE.SphereGeometry(0.176, 14, 8, 0, TAU, 0, Math.PI * 0.55), mat(0, 0.16, -0.01, -0.65))), null, 'hair'],
  ['bun', 'head', () => { const b = new Batch(); b.add(new THREE.SphereGeometry(0.075, 12, 8), mat(0, 0.2, -0.17)); b.add(new THREE.CapsuleGeometry(0.06, 0.25, 3, 8), mat(0, -0.02, -0.15, 0.15, 0, 0, 1.4, 1, 0.7)); return strip(b.build()); }, null, 'hair'],
  ['cap', 'head', () => { const b = new Batch(); b.add(new THREE.CylinderGeometry(0.17, 0.165, 0.09, 14), mat(0, 0.3, 0)); b.add(new THREE.CylinderGeometry(0.2, 0.2, 0.025, 14), mat(0, 0.33, 0.02)); b.add(new THREE.BoxGeometry(0.17, 0.02, 0.09), mat(0, 0.265, 0.16, 0.25, 0, 0), '#1a1a1a'); b.add(new THREE.SphereGeometry(0.025, 6, 4), mat(0, 0.3, 0.17), '#d4a537'); return b.build(); }, null, 'white', true],
  ['bag', 'chest', () => strip(bake(new RoundedBoxGeometryLite(0.3, 0.36, 0.14), mat(0, 0.05, -0.19))), null, 'bag'],
  ['torso', 'chest', () => strip(bake(new THREE.CapsuleGeometry(0.16, 0.2, 3, 8), mat(0, 0.08, 0, 0, 0, 0, 1.15, 1, 0.78))), null, 'top'],
  ['belly', 'spine', () => strip(bake(new THREE.CapsuleGeometry(0.145, 0.08, 3, 8), mat(0, 0.06, 0, 0, 0, 0, 1.12, 1, 0.8))), null, 'top'],
  ['neck', 'neck', () => strip(bake(new THREE.CylinderGeometry(0.052, 0.052, 0.1, 8), mat(0, 0.03, 0))), null, 'skin'],
  ['pelvis', 'hips', () => strip(bake(new THREE.SphereGeometry(1, 8, 6), mat(0, -0.02, 0, 0, 0, 0, 0.17, 0.12, 0.13))), null, 'bottom'],
  ['skirt', 'hips', () => strip(bake(new THREE.LatheGeometry([new THREE.Vector2(0.15, 0.1), new THREE.Vector2(0.17, -0.05), new THREE.Vector2(0.22, -0.4), new THREE.Vector2(0.25, -0.72), new THREE.Vector2(0.24, -0.76)], 12), mat(0, 0.02, 0, 0, 0, 0, 1, 1, 0.85))), null, 'bottom'],
  ['uarmL', 'armL', () => upperArm(), null, 'top'], ['uarmR', 'armR', () => upperArm(), null, 'top'],
  ['farmL', 'foreL', () => foreArm(), null, 'skin'], ['farmR', 'foreR', () => foreArm(), null, 'skin'],
  ['thighL', 'legL', () => strip(bake(new THREE.CapsuleGeometry(0.08, 0.24, 3, 8), mat(0, -0.19, 0))), null, 'bottom'], ['thighR', 'legR', () => strip(bake(new THREE.CapsuleGeometry(0.08, 0.24, 3, 8), mat(0, -0.19, 0))), null, 'bottom'],
  ['shinL', 'shinL', () => strip(bake(new THREE.CapsuleGeometry(0.065, 0.25, 3, 8), mat(0, -0.18, 0))), null, 'bottom'], ['shinR', 'shinR', () => strip(bake(new THREE.CapsuleGeometry(0.065, 0.25, 3, 8), mat(0, -0.18, 0))), null, 'bottom'],
  ['footL', 'footL', () => strip(bake(new THREE.CapsuleGeometry(0.055, 0.12, 3, 8), mat(0, -0.02, 0.045, Math.PI / 2, 0, 0, 1, 1, 0.75))), null, 'shoe'], ['footR', 'footR', () => strip(bake(new THREE.CapsuleGeometry(0.055, 0.12, 3, 8), mat(0, -0.02, 0.045, Math.PI / 2, 0, 0, 1, 1, 0.75))), null, 'shoe'],
];
function strip(g) { g.deleteAttribute('color'); return g; }
function RoundedBoxGeometryLite(w, h, d) { return new THREE.CapsuleGeometry(Math.min(w, d) / 2, h - Math.min(w, d), 3, 8).scale(w / Math.min(w, d), 1, 1); }
function upperArm() { const b = new Batch(); b.add(new THREE.SphereGeometry(0.068, 8, 5), mat(0, 0, 0)); b.add(new THREE.CapsuleGeometry(0.058, 0.16, 3, 8), mat(0, -0.13, 0)); return strip(b.build()); }
function foreArm() { const b = new Batch(); b.add(new THREE.CapsuleGeometry(0.048, 0.15, 3, 8), mat(0, -0.1, 0)); b.add(new THREE.SphereGeometry(1, 7, 5), mat(0, -0.262, 0.005, 0, 0, 0, 0.04, 0.052, 0.03)); return strip(b.build()); }

const SKINS = ['#8d5a3b', '#a8704a', '#c68a5c', '#b97c52', '#d9a27a', '#7a4b30'];
const TOPS_M = ['#3a7bd5', '#e8e2d4', '#c0392b', '#2e8b57', '#f2c14e', '#7d5ba6', '#ffffff', '#5d6d7e', '#e67e22', '#1abc9c'];
const TOPS_F = ['#e84a7f', '#f39c12', '#8e44ad', '#16a085', '#c0392b', '#f7dc6f', '#ff6f61', '#2e86c1', '#d35400'];
const BOTTOMS_M = ['#2c3e50', '#4a4a4a', '#6b5b4a', '#1f2a44', '#c8b89a', '#f2f2f2'];
export class NPCRenderer {
  constructor(scene, max) {
    this.max = max; this.meshes = {}; this.list = [];
    const m = new THREE.MeshLambertMaterial({ color: 0xffffff });
    const mv = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true });
    for (const [name, joint, f, , slot, vc] of NPC_PARTS) {
      const im = new THREE.InstancedMesh(f(), vc ? mv : m, max); im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.count = 0; im.castShadow = true; im.frustumCulled = false;
      im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3); im.name = 'npc_' + name;
      scene.add(im); this.meshes[name] = { im, joint, slot };
    }
  }
  makeLook(R, role = 'walker') {
    let female = R() < 0.45; const c = (h) => new THREE.Color(h);
    const L = { role, female, skin: c(R.pick(SKINS)), top: c(R.pick(female ? TOPS_F : TOPS_M)), bottom: c(female ? R.pick(TOPS_F) : R.pick(BOTTOMS_M)), hair: c(R.pick(['#16110d', '#22180f', '#3a2a1a', '#0e0b09', '#8a8a8a'])), shoe: c(R.pick(['#3b2a1e', '#222', '#8a6a4a', '#c0392b', '#f0f0f0'])), white: c('#ffffff'), bag: c(R.pick(['#e0a21b', '#2b6fb3', '#c0392b', '#2f6b3a'])), height: 0.92 + R() * 0.14, cap: false, hasBag: false };
    if (role === 'traffic') Object.assign(L, { female: false, top: c('#f4f2ea'), bottom: c('#f4f2ea'), shoe: c('#1a1a1a'), cap: true, white: c('#ffffff') });
    if (role === 'chai') Object.assign(L, { female: false, top: c('#3f7f86'), bottom: c('#4a4a4a'), shoe: c('#6b4a30') });
    if (role === 'santra') Object.assign(L, { female: false, top: c('#f1e6cf'), bottom: c('#f6f1e4'), hair: c('#5a5a5a'), shoe: c('#6b4a30') });
    if (role === 'student') Object.assign(L, { hasBag: true, bottom: c(L.female ? '#3b5f9e' : R.pick(BOTTOMS_M)), height: 0.88 + R() * 0.08 });
    return L;
  }
  // write all NPC rigs into instances
  update(npcs) {
    const M = new THREE.Matrix4(); const zero = new THREE.Matrix4().makeScale(0, 0, 0); let n = 0;
    for (const p of npcs) {
      if (!p.active || !p.visible) continue;
      if (view.ready && !onScreen(p.x, p.y + 0.9, p.z, 2.5, 1)) continue; // off-screen people cost nothing to draw
      p.rig.root.updateMatrixWorld(true);
      for (const name in this.meshes) {
        const { im, joint, slot } = this.meshes[name];
        let hide = false;
        if (name === 'skirt' || name === 'bun') hide = !p.look.female;
        if (name === 'cap') hide = !p.look.cap; if (name === 'bag') hide = !p.look.hasBag; if (name === 'hair' && p.look.cap) hide = true;
        if (hide) im.setMatrixAt(n, zero); else { im.setMatrixAt(n, p.rig.j[joint].matrixWorld); }
        im.instanceColor.setXYZ(n, p.look[slot].r, p.look[slot].g, p.look[slot].b);
      }
      n++; if (n >= this.max) break;
    }
    for (const name in this.meshes) { const im = this.meshes[name].im; im.count = n; im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true; }
    return n;
  }
  setShadows(on) { for (const k in this.meshes) this.meshes[k].im.castShadow = on; }
}
