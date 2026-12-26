// Pooled, instanced effects: foam-dart tracers, puffs, dizzy stars; plus pickups (oranges, ammo crates).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { TAU, mat, Batch, R } from './util.js';

function starShape() { const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.045 : 0.1, a = i * Math.PI / 5 + Math.PI / 2; const x = Math.cos(a) * r, y = Math.sin(a) * r; i ? s.lineTo(x, y) : s.moveTo(x, y); } s.closePath(); return new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2 }); }

class Pool {
  constructor(scene, geo, material, max) {
    this.im = new THREE.InstancedMesh(geo, material, max); this.im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.im.frustumCulled = false; this.im.count = 0;
    this.im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3).fill(1), 3);
    scene.add(this.im); this.items = []; this.max = max;
  }
  spawn(o) { if (this.items.length >= this.max) this.items.shift(); this.items.push(o); return o; }
}
const _fz = new THREE.Vector3(0, 0, 1), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _d = new THREE.Vector3(), _c = new THREE.Color(), _e = new THREE.Euler();

export class Effects {
  constructor(scene) {
    const cyl = new THREE.CylinderGeometry(1, 1, 1, 6); cyl.translate(0, 0.5, 0);
    this.tracers = new Pool(scene, cyl, new THREE.MeshBasicMaterial({ color: 0xffffff }), 40);
    this.darts = new Pool(scene, new THREE.CapsuleGeometry(0.05, 0.22, 3, 8).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff }), 40);
    this.puffs = new Pool(scene, new THREE.IcosahedronGeometry(1, 1), new THREE.MeshLambertMaterial({ color: 0xffffff }), 90);
    this.stars = new Pool(scene, starShape(), new THREE.MeshBasicMaterial({ color: 0xffd23a }), 90);
  }
  tracer(from, to, color = 0xff8a1f) {
    this.tracers.spawn({ a: from.clone(), b: to.clone(), t: 0, life: 0.09, c: new THREE.Color(color) });
    // visible dart travelling along
    const len = from.distanceTo(to); this.darts.spawn({ a: from.clone(), b: to.clone(), t: 0, life: Math.max(0.06, len / 90), c: new THREE.Color(color) });
  }
  puff(p, color = 0xffffff, n = 6, size = 0.25, spread = 1.5, up = 1) {
    for (let i = 0; i < n; i++) this.puffs.spawn({ p: p.clone(), v: new THREE.Vector3((R() - 0.5) * spread, R() * up + 0.3, (R() - 0.5) * spread), t: 0, life: 0.45 + R() * 0.3, s: size * (0.6 + R() * 0.7), c: new THREE.Color(color) });
  }
  // dizzy stars that orbit a target object (anything with .x/.z and head height)
  dizzy(target, n = 3, life = 4.5) { for (let i = 0; i < n; i++) this.stars.spawn({ target, k: i / n * TAU, t: 0, life }); }
  update(dt, time) {
    // tracers
    let n = 0; const T = this.tracers;
    T.items = T.items.filter(o => (o.t += dt) < o.life);
    for (const o of T.items) { _d.subVectors(o.b, o.a); const L = _d.length(); _q.setFromUnitVectors(_up, _d.normalize()); const w = 0.035 * (1 - o.t / o.life) + 0.01; _s.set(w, L, w); _m.compose(o.a, _q, _s); T.im.setMatrixAt(n, _m); T.im.instanceColor.setXYZ(n, o.c.r, o.c.g, o.c.b); n++; }
    T.im.count = n; T.im.instanceMatrix.needsUpdate = true; T.im.instanceColor.needsUpdate = true;
    n = 0; const D = this.darts; D.items = D.items.filter(o => (o.t += dt) < o.life);
    for (const o of D.items) { const k = o.t / o.life; _p.lerpVectors(o.a, o.b, k); _d.subVectors(o.b, o.a).normalize(); _q.setFromUnitVectors(_fz, _d); _s.set(1, 1, 1); _m.compose(_p, _q, _s); D.im.setMatrixAt(n, _m); D.im.instanceColor.setXYZ(n, o.c.r, o.c.g, o.c.b); n++; }
    D.im.count = n; D.im.instanceMatrix.needsUpdate = true; D.im.instanceColor.needsUpdate = true;
    n = 0; const P = this.puffs; P.items = P.items.filter(o => (o.t += dt) < o.life);
    for (const o of P.items) { o.p.addScaledVector(o.v, dt); o.v.multiplyScalar(Math.exp(-3 * dt)); const k = o.t / o.life; const s = o.s * (0.6 + k * 1.2) * (1 - k * k); _s.set(s, s, s); _q.identity(); _m.compose(o.p, _q, _s); P.im.setMatrixAt(n, _m); P.im.instanceColor.setXYZ(n, o.c.r, o.c.g, o.c.b); n++; }
    P.im.count = n; P.im.instanceMatrix.needsUpdate = true; P.im.instanceColor.needsUpdate = true;
    n = 0; const S = this.stars; S.items = S.items.filter(o => (o.t += dt) < o.life && !o.target.dead);
    for (const o of S.items) { const a = time * 4 + o.k; const tg = o.target; const hy = (tg.headY ?? 1.2); _p.set(tg.x + Math.cos(a) * 0.32, hy + 0.12 + Math.sin(time * 6 + o.k) * 0.04, tg.z + Math.sin(a) * 0.32); _e.set(0, -a, Math.sin(time * 5 + o.k) * 0.3); _q.setFromEuler(_e); const sc = Math.min(1, o.t * 4) * Math.min(1, (o.life - o.t) * 3); _s.set(sc, sc, sc); _m.compose(_p, _q, _s); S.im.setMatrixAt(n, _m); n++; }
    S.im.count = n; S.im.instanceMatrix.needsUpdate = true;
  }
  clear() { for (const p of [this.tracers, this.darts, this.puffs, this.stars]) { p.items.length = 0; p.im.count = 0; } }
}

export class Pickups {
  constructor(scene, spots) {
    const ob = new Batch(); ob.add(new THREE.SphereGeometry(0.34, 18, 14), null, '#ff8a1f'); ob.add(new THREE.CylinderGeometry(0.03, 0.04, 0.12, 6), mat(0, 0.36, 0), '#5a3a1a'); ob.add(new THREE.SphereGeometry(1, 8, 6), mat(0.1, 0.38, 0, 0, 0, -0.6, 0.16, 0.04, 0.08), '#3f8f3f');
    this.orangeIM = new THREE.InstancedMesh(ob.build(), new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x552200 }), spots.oranges.length);
    const cb = new Batch(); cb.add(new RoundedBoxGeometry(0.9, 0.6, 0.6, 2, 0.08), null, '#2a7fd1'); cb.add(new RoundedBoxGeometry(0.92, 0.12, 0.62, 2, 0.04), mat(0, 0.1, 0), '#ffd23a'); cb.add(new THREE.CapsuleGeometry(0.06, 0.4, 3, 8).rotateZ(Math.PI / 2), mat(0, 0.36, 0), '#ff7a1a');
    this.ammoIM = new THREE.InstancedMesh(cb.build(), new THREE.MeshLambertMaterial({ vertexColors: true }), spots.ammo.length);
    const ring = new THREE.RingGeometry(0.55, 0.75, 24).rotateX(-Math.PI / 2); this.ringIM = new THREE.InstancedMesh(ring, new THREE.MeshBasicMaterial({ color: 0xffd23a, transparent: true, opacity: 0.6, depthWrite: false }), spots.oranges.length + spots.ammo.length);
    for (const m of [this.orangeIM, this.ammoIM, this.ringIM]) { m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; scene.add(m); }
    this.orangeIM.castShadow = this.ammoIM.castShadow = true;
    this.items = [...spots.oranges.map(([x, z]) => ({ kind: 'orange', x, z, alive: true, t: 0 })), ...spots.ammo.map(([x, z]) => ({ kind: 'ammo', x, z, alive: true, t: 0 }))];
  }
  update(dt, time) {
    let o = 0, a = 0, r = 0;
    for (const it of this.items) {
      if (!it.alive) { it.t -= dt; if (it.t <= 0) it.alive = true; continue; }
      const y = 0.9 + Math.sin(time * 2.5 + it.x) * 0.15;
      _p.set(it.x, y, it.z); _e.set(0, time * 1.6 + it.z, 0); _q.setFromEuler(_e); _s.set(1, 1, 1); _m.compose(_p, _q, _s);
      if (it.kind === 'orange') this.orangeIM.setMatrixAt(o++, _m); else this.ammoIM.setMatrixAt(a++, _m);
      _p.set(it.x, 0.08, it.z); _q.identity(); const sc = 1 + Math.sin(time * 4 + it.x) * 0.12; _s.set(sc, 1, sc); _m.compose(_p, _q, _s); this.ringIM.setMatrixAt(r++, _m);
    }
    this.orangeIM.count = o; this.ammoIM.count = a; this.ringIM.count = r;
    for (const m of [this.orangeIM, this.ammoIM, this.ringIM]) m.instanceMatrix.needsUpdate = true;
  }
  collect(x, z, rad = 1.6) {
    const got = [];
    for (const it of this.items) if (it.alive && Math.hypot(it.x - x, it.z - z) < rad) { it.alive = false; it.t = it.kind === 'orange' ? 75 : 40; got.push(it.kind); }
    return got;
  }
  reset() { for (const it of this.items) { it.alive = true; it.t = 0; } }
}
