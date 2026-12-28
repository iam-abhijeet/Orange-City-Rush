// High-poly shape tools: superellipse lofts, domed cabins and surface-hugging patches.
// Everything takes a segment count, so the same model can be built once for close-up and once for far away.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { TAU } from './util.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const spow = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e);

// Grid of points (nu+1)*(nv+1) -> smooth indexed geometry. `inside` is a point behind the surface, used to face it outward.
export function gridGeo(nu, nv, point, inside, closedU = false) {
  const pos = new Float32Array((nu + 1) * (nv + 1) * 3), uv = new Float32Array((nu + 1) * (nv + 1) * 2), idx = []; let k = 0, t = 0;
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const p = point(i / nu, j / nv); pos[k++] = p.x; pos[k++] = p.y; pos[k++] = p.z; uv[t++] = i / nu; uv[t++] = j / nv; }
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * (nv + 1) + j, b = a + nv + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const n = g.attributes.normal;
  if (closedU) for (let j = 0; j <= nv; j++) { const a = j, b = nu * (nv + 1) + j; const v = V(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize(); n.setXYZ(a, v.x, v.y, v.z); n.setXYZ(b, v.x, v.y, v.z); }
  let s = 0; for (let i = 0; i < n.count; i++) s += n.getX(i) * (pos[i * 3] - inside.x) + n.getY(i) * (pos[i * 3 + 1] - inside.y) + n.getZ(i) * (pos[i * 3 + 2] - inside.z);
  if (s < 0) flip(g);
  return g;
}
// drop vertices the index no longer uses
function compact(g) {
  const map = new Map(), idx = []; for (const i of g.index.array) { if (!map.has(i)) map.set(i, map.size); idx.push(map.get(i)); }
  const out = new THREE.BufferGeometry(); for (const k in g.attributes) { const a = g.attributes[k], n = a.itemSize, d = new Float32Array(map.size * n); for (const [from, to] of map) for (let c = 0; c < n; c++) d[to * n + c] = a.array[from * n + c]; out.setAttribute(k, new THREE.BufferAttribute(d, n)); }
  out.setIndex(idx); return out;
}
export function flip(g) {
  const a = g.index.array; for (let i = 0; i < a.length; i += 3) { const t = a[i]; a[i] = a[i + 1]; a[i + 1] = t; }
  const n = g.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i)); return g;
}
// evenly spaced points on a superellipse arc from angle a0 to a1; returns fn(t) -> [x, y] in unit space
function superArc(n, a0, a1, ax = 1, ay = 1) {
  const N = 400, pts = [], len = [0];
  for (let i = 0; i <= N; i++) { const a = a0 + (a1 - a0) * i / N; pts.push([spow(Math.cos(a), 2 / n), spow(Math.sin(a), 2 / n)]); if (i) len.push(len[i - 1] + Math.hypot((pts[i][0] - pts[i - 1][0]) * ax, (pts[i][1] - pts[i - 1][1]) * ay)); }
  return t => { const L = t * len[N]; let lo = 0, hi = N; while (hi - lo > 1) { const m = lo + hi >> 1; if (len[m] <= L) lo = m; else hi = m; } const f = (L - len[lo]) / (len[hi] - len[lo] || 1); return [pts[lo][0] + (pts[hi][0] - pts[lo][0]) * f, pts[lo][1] + (pts[hi][1] - pts[lo][1]) * f]; };
}
// smooth curve through [z, value] keys (monotone cubic, so no overshoot bumps)
export function keys(list) {
  const n = list.length, d = [], m = []; for (let i = 0; i < n - 1; i++) d.push((list[i + 1][1] - list[i][1]) / (list[i + 1][0] - list[i][0]));
  for (let i = 0; i < n; i++) m.push(i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]));
  return z => { if (z <= list[0][0]) return list[0][1]; if (z >= list[n - 1][0]) return list[n - 1][1]; let i = 0; while (z > list[i + 1][0]) i++; const h = list[i + 1][0] - list[i][0], t = (z - list[i][0]) / h, t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * list[i][1] + (t3 - 2 * t2 + t) * h * m[i] + (3 * t2 - 2 * t3) * list[i + 1][1] + (t3 - t2) * h * m[i + 1]; };
}

// A body lofted along z: half width / top / bottom profiles, superelliptic cross-section and rounded ends.
export class Hull {
  constructor({ z0, z1, wid, top, bot, n = 4, end = 4 }) {
    Object.assign(this, { z0, z1, wid, top, bot, n, end }); this.zc = (z0 + z1) / 2; this.L = (z1 - z0) / 2;
    this.along = superArc(end, Math.PI, 0, this.L, 0.8);
    this.around = superArc(n, -Math.PI / 2, 1.5 * Math.PI, 1, 0.6);
  }
  ends(z) { const q = Math.min(1, Math.abs((z - this.zc) / this.L)); return Math.pow(Math.max(0, 1 - Math.pow(q, this.end)), 1 / this.end); }
  at(z, cx, cy, s, off = 0) { const t = this.top(z), b = this.bot(z), yc = (t + b) / 2, h = (t - b) / 2; return V(cx * (this.wid(z) * s + off), yc + cy * (h * (0.35 + 0.65 * s) * (s < 1e-3 ? 0 : 1) + off), z); }
  // part of the shell between section fractions f0..f1 (0 = underside centre, 0.5 = top centre). nr counts the whole ring.
  // Every part is cut from the same full grid, so neighbouring colours meet without cracks or shading seams.
  geo(nz, nr, f0 = 0, f1 = 1) {
    const k = nz + '/' + nr; this.grids = this.grids || {};
    const full = this.grids[k] || (this.grids[k] = gridGeo(nr, nz, (u, v) => { const [zz, s] = this.along(v); const [cx, cy] = this.around(u); return this.at(this.zc + zz * this.L, cx, cy, Math.max(0, s)); }, V(0, (this.top(this.zc) + this.bot(this.zc)) / 2, this.zc), true));
    if (f0 === 0 && f1 === 1) return full;
    const g = full.clone(), i0 = Math.round(f0 * nr), i1 = Math.round(f1 * nr), idx = []; for (let i = i0; i < i1; i++) { const at = ((i % nr) + nr) % nr * nz * 6; for (let j = 0; j < nz * 6; j++) idx.push(full.index.array[at + j]); }
    g.setIndex(idx); return compact(g);
  }
  // x of the side surface at (y, z)
  sideX(y, z) { const s = this.ends(z), t = this.top(z), b = this.bot(z), yc = (t + b) / 2, h = (t - b) / 2 * (0.35 + 0.65 * s) || 1e-6; const q = Math.min(0.985, Math.abs((y - yc) / h)); return this.wid(z) * s * Math.pow(1 - Math.pow(q, this.n), 1 / this.n); }
  // decal strip hugging the side; y0/y1 may be functions of z
  sidePatch(side, z0, z1, y0, y1, off, nz = 20, ny = 4) {
    const f = v => typeof v === 'function' ? v : () => v; const a = f(y0), b = f(y1);
    const g = gridGeo(nz, ny, (u, v) => { const z = z0 + (z1 - z0) * u, y = a(z) + (b(z) - a(z)) * v; return V(side * (this.sideX(y, z) + off), y, z); }, V(0, (a(z0) + b(z0)) / 2, (z0 + z1) / 2));
    if (side > 0) { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i)); } return g;
  }
  // dark wheel well following the side, plus the flared lip around it
  well(side, zc, yc, r, off, seg) { const lo = z => this.bot(z) + 0.02; return gridGeo(seg, 7, (u, v) => { const a = u * TAU, z = zc + Math.cos(a) * r * v, y = Math.max(lo(z), yc + Math.sin(a) * r * v); return V(side * (this.sideX(y, z) + off), y, z); }, V(0, yc, zc), true); }
  lip(side, zc, yc, r, tube, seg, rad) {
    const a0 = -0.22, a1 = Math.PI + 0.22; const pts = []; for (let i = 0; i <= 16; i++) { const a = a0 + (a1 - a0) * i / 16, z = zc + Math.cos(a) * r, y = Math.max(this.bot(z) + 0.03, yc + Math.sin(a) * r); pts.push(V(side * (this.sideX(y, z) + 0.005), y, z)); }
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), seg, tube, rad, false);
  }
}

// Domed cabin: superelliptic plan that leans in as it rises and rounds over into the roof.
export class Dome {
  constructor({ y0, y1, front, back, wid, n = 4, round = 4 }) { // front/back/wid: [at belt, at roof]
    Object.assign(this, { y0, y1, front, back, wid, n });
    this.plan = superArc(n, 0, TAU, (front[0] - back[0]) / 2, wid[0]); this.rise = superArc(round, 0, Math.PI / 2, 0.75, y1 - y0);
  }
  at(u, v, off = 0) { // u: 0 = front centre, 0.25 = +x side, 0.5 = back; v: 0 = belt, 1 = roof centre
    const [cz, cx] = this.plan(((u % 1) + 1) % 1), [r, y] = this.rise(v); const l = (a) => a[0] + (a[1] - a[0]) * y; const f = l(this.front), b = l(this.back), w = l(this.wid);
    return V(cx * (w * r + off * (0.2 + 0.8 * r)), this.y0 + (this.y1 - this.y0) * y + off * y, (f + b) / 2 + cz * ((f - b) / 2 * r + off * (0.2 + 0.8 * r)));
  }
  patch(u0, u1, v0, v1, nu, nv, off = 0, inner = false) { // inner = same patch seen from inside
    const f = x => typeof x === 'function' ? x : () => x; const a = f(u0), b = f(u1); const c = V(0, this.y0, (this.front[0] + this.back[0]) / 2);
    const g = gridGeo(nu, nv, (p, q) => { const v = v0 + (v1 - v0) * q; return this.at(a(v) + (b(v) - a(v)) * p, v, off); }, c, typeof u0 === 'number' && u1 - u0 === 1); return inner ? flip(g) : g;
  }
}

// Rounded solid (superellipsoid): n = 2 is a ball, 4 a soft pebble, 8 nearly a slab.
export function pebble(w, h, d, n = 3.5, nu = 20, nv = 12) {
  const A = superArc(n, 0, TAU, w, d), B = superArc(n, -Math.PI / 2, Math.PI / 2, 0.7 * (w + d) / 2, h);
  return gridGeo(nu, nv, (u, v) => { const [c, s] = A(u), [r, y] = B(v); return V(c * r * w / 2, y * h / 2, s * r * d / 2); }, V(0, 0, 0), true);
}
export function tube(points, r, seg = 16, rad = 8, closed = false) { return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p => V(...p)), closed), seg, r, rad, closed); }
// mudguard: a curved sheet wrapped around a wheel, from angle a0 to a1 (0 = forward, PI/2 = up)
export function guard(zc, yc, r, wid, a0, a1, seg = 16, ny = 8, x = 0) {
  return gridGeo(seg, ny, (u, v) => { const a = a0 + (a1 - a0) * u, p = v * 2 - 1, rr = r + 0.045 * (1 - p * p); return V(x + p * wid / 2, yc + Math.sin(a) * rr, zc + Math.cos(a) * rr); }, V(x, yc, zc));
}
// number plate: a thin rounded card
export const plate = (w, h) => new RoundedBoxGeometry(w, h, 0.02, 2, 0.009);
// matrix that puts a part on a geometry's surface: +z of the part looks along the surface normal
const _ray = new THREE.Raycaster();
export function pin(geo, from, dir, sx = 1, sy = sx, sz = sx, lift = 0) {
  _ray.set(V(...from), V(...dir).normalize()); const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); const h = _ray.intersectObject(m)[0];
  if (!h) throw new Error('pin missed the surface'); const n = h.face.normal.clone(); if (n.dot(_ray.ray.direction) > 0) n.negate();
  const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(n, V(0, 0, 0), V(0, 1, 0)));
  return new THREE.Matrix4().compose(h.point.addScaledVector(n, lift), q, V(sx, sy, sz));
}
