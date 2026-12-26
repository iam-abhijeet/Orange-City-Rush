// Shared helpers: math, random, geometry baking/merging.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
export const TAU = Math.PI * 2;
export function wrapAngle(a) { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; }
export function dampAngle(a, b, k, dt) { return a + wrapAngle(b - a) * (1 - Math.exp(-k * dt)); }

// deterministic RNG (mulberry32)
export function rng(seed) {
  let s = seed >>> 0;
  const f = () => { s += 0x6D2B79F5; let t = s; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  f.range = (a, b) => a + (b - a) * f();
  f.int = (a, b) => Math.floor(a + (b - a + 1) * f());
  f.pick = arr => arr[Math.floor(f() * arr.length)];
  return f;
}
export const R = rng(1234);

// distance from point to segment in XZ; returns {d, t, x, z}
export function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az; const L2 = dx * dx + dz * dz || 1e-9;
  let t = ((px - ax) * dx + (pz - az) * dz) / L2; t = clamp(t, 0, 1);
  const x = ax + dx * t, z = az + dz * t; const ex = px - x, ez = pz - z;
  return { d: Math.sqrt(ex * ex + ez * ez), t, x, z };
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3();
export function mat(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  _e.set(rx, ry, rz, 'YXZ'); _q.setFromEuler(_e); _v.set(x, y, z); _s.set(sx, sy, sz);
  return new THREE.Matrix4().compose(_v, _q, _s);
}

// Bake geometry: apply matrix, ensure position/normal/uv/color attributes, indexed.
export function bake(geo, matrix, color, opts = {}) {
  let g = geo.clone();
  if (matrix) g.applyMatrix4(matrix);
  if (!g.index) { const n = g.attributes.position.count; const idx = new (n > 65535 ? Uint32Array : Uint16Array)(n); for (let i = 0; i < n; i++) idx[i] = i; g.setIndex(new THREE.BufferAttribute(idx, 1)); }
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color', 'tint', 'aoff'].includes(k)) g.deleteAttribute(k);
  const n = g.attributes.position.count;
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  if (!g.attributes.color) {
    const c = new THREE.Color(color ?? 0xffffff); const a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  }
  if (opts.aoff) { const a = new Float32Array(n * 2); for (let i = 0; i < n; i++) { a[i * 2] = opts.aoff[0]; a[i * 2 + 1] = opts.aoff[1]; } g.setAttribute('aoff', new THREE.BufferAttribute(a, 2)); }
  return g;
}
export function merge(list) {
  if (!list.length) return null;
  // all must share the same attribute set
  const keys = Object.keys(list[0].attributes).sort().join();
  for (const g of list) if (Object.keys(g.attributes).sort().join() !== keys) throw new Error('merge attr mismatch ' + keys + ' vs ' + Object.keys(g.attributes).sort().join());
  // unify index type
  const big = list.reduce((s, g) => s + g.attributes.position.count, 0) > 65535;
  for (const g of list) if (big && !(g.index.array instanceof Uint32Array)) g.setIndex(new THREE.BufferAttribute(Uint32Array.from(g.index.array), 1));
  const m = mergeGeometries(list, false);
  for (const g of list) g.dispose();
  m.computeBoundingSphere(); m.computeBoundingBox();
  return m;
}

// Collects baked parts by key, then merges into meshes.
export class Batch {
  constructor() { this.parts = []; }
  add(geo, matrix, color, opts) { this.parts.push(bake(geo, matrix, color, opts)); return this; }
  build() { const g = merge(this.parts); this.parts = []; return g; }
}

// Tapered tube along curve with per-t radius fn and optional flattening.
export function taperTube(curve, segs, radial, radiusFn, flat = 1) {
  const pos = [], nor = [], idx = [];
  const frames = curve.computeFrenetFrames(segs, false);
  const P = new THREE.Vector3(), N = new THREE.Vector3();
  for (let i = 0; i <= segs; i++) {
    const t = i / segs; curve.getPointAt(t, P); const r = radiusFn(t);
    for (let j = 0; j <= radial; j++) {
      const a = j / radial * TAU; const c = Math.cos(a), s = Math.sin(a) * flat;
      N.set(0, 0, 0).addScaledVector(frames.normals[i], c).addScaledVector(frames.binormals[i], s).normalize();
      pos.push(P.x + (frames.normals[i].x * c + frames.binormals[i].x * s) * r, P.y + (frames.normals[i].y * c + frames.binormals[i].y * s) * r, P.z + (frames.normals[i].z * c + frames.binormals[i].z * s) * r);
      nor.push(N.x, N.y, N.z);
    }
  }
  for (let i = 0; i < segs; i++) for (let j = 0; j < radial; j++) {
    const a = i * (radial + 1) + j, b = a + radial + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

// Flat ribbon strip along a curve (double sided via material side)
export function ribbon(curve, segs, widthFn, up = new THREE.Vector3(0, 1, 0)) {
  const pos = [], idx = []; const P = new THREE.Vector3(), T = new THREE.Vector3(), S = new THREE.Vector3();
  for (let i = 0; i <= segs; i++) {
    const t = i / segs; curve.getPointAt(t, P); curve.getTangentAt(t, T);
    S.crossVectors(T, up).normalize(); if (S.lengthSq() < 0.01) S.set(1, 0, 0);
    const w = widthFn(t) / 2;
    pos.push(P.x - S.x * w, P.y - S.y * w, P.z - S.z * w, P.x + S.x * w, P.y + S.y * w, P.z + S.z * w);
  }
  for (let i = 0; i < segs; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

// blobby crown: icosphere with low-frequency noise displacement, smooth normals
export function blobGeo(radius, detail, seed, amp = 0.18) {
  const g = new THREE.IcosahedronGeometry(radius, detail);
  const r = rng(seed); const k = [r.range(1, 3), r.range(1, 3), r.range(1, 3), r() * 6, r() * 6, r() * 6];
  const p = g.attributes.position; const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); const n = v.clone().normalize();
    const f = 1 + amp * (Math.sin(n.x * k[0] * 3 + k[3]) * Math.sin(n.y * k[1] * 3 + k[4]) * Math.sin(n.z * k[2] * 3 + k[5]));
    v.multiplyScalar(f); p.setXYZ(i, v.x, v.y, v.z);
  }
  const m = mergeVerts(g); m.computeVertexNormals(); return m;
}
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
export function mergeVerts(g) { const c = g.clone(); c.deleteAttribute('normal'); c.deleteAttribute('uv'); return mergeVertices(c, 1e-4); }

export function isTouchDevice() { return ('ontouchstart' in window) || navigator.maxTouchPoints > 0; }
export function isMobileUA() { return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform)); }
