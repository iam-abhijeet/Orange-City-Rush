// Vehicles: high-poly lofted cars, auto-rickshaws, motorbikes and toy police cars, with arcade physics.
import * as THREE from 'three';
import { mat, Batch, clamp, damp, wrapAngle, TAU } from './util.js';
import { Hull, Dome, keys, pebble, tube, guard, pin, plate, gridGeo } from './shapes.js';
import { textPlate } from './textures.js';
import { glossMaterial, pbrMaterial, setSurfaces } from './gloss.js';

export const PAINTS = ['#f4f4f2', '#c7ccd1', '#c0392b', '#2c5fa8', '#3d4247', '#e67e22', '#1f8a70', '#f1c40f', '#7d3c98', '#8b5a2b'];
const LOD_FAR = 34, LOD_BACK = 30; // metres; the gap stops models flickering between the two versions
const DARK = '#24272c', CHROME = '#d9dde2', LAMP = '#fff7d6', RED = '#d8262f', AMBER = '#ff9d2e', GAP = '#15171a';
// what each colour on a model is made of: [roughness, metal, clear coat]
const LACQUER = [0.4, 0, 1], LENS = [0.12, 0, 1], POLISHED = [0.07, 1, 0], ALLOY = [0.24, 1, 0], CAST = [0.45, 1, 0], PLASTIC = [0.55, 0, 0], RUBBER = [0.96, 0, 0];
const MADE_OF = {
  '#ff00ff': LACQUER, '#f6f6f4': LACQUER, '#1d4fbf': LACQUER, '#e23b3b': LACQUER, '#f2c318': LACQUER, '#2e7d32': LACQUER,
  [LAMP]: [0.12, 0, 2], [RED]: [0.12, 0, 3], [AMBER]: LENS, '#9fb6c2': LENS, [CHROME]: POLISHED, '#cfd4d9': POLISHED, '#d4a537': [0.2, 1, 0],
  '#c9ced4': ALLOY, '#dfe3e7': ALLOY, '#aeb5bc': ALLOY, '#8d949b': CAST, '#7a8087': CAST, '#5c6168': CAST, [DARK]: PLASTIC, [GAP]: RUBBER, '#202226': RUBBER, '#3a3e44': RUBBER,
};
// less light under the sills and on faces that look down; inside a rim it is darker the deeper you look
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const bodyShade = (x, y, z, ny) => (0.45 + 0.55 * smooth(0.18, 0.85, y)) * (1 - 0.45 * Math.max(0, -ny));
const wheelShade = (x, y, z) => { const r = Math.hypot(y, z); return r > 0.66 ? 1 : 0.4 + 0.6 * smooth(0.02, 0.2, x); };
const V2 = (x, y) => new THREE.Vector2(x, y);

// ---------- shared wheel instancing: one near and one far model for every vehicle ----------
// Unit wheel: radius 1, width 0.5, outer face towards +x.
function wheelGeo(near) {
  const S = near ? 32 : 14, b = new Batch(); const lathe = (pts, col, seg = S) => b.add(new THREE.LatheGeometry(pts.map(p => V2(...p)), seg).rotateZ(-Math.PI / 2), null, col);
  // tyre: bead, bulging sidewall, rounded shoulder and a grooved tread
  lathe(near ? [[0.64, -0.2], [0.7, -0.235], [0.82, -0.255], [0.92, -0.235], [0.975, -0.19], [0.995, -0.13], [0.96, -0.12], [0.96, -0.1], [1, -0.09], [1, -0.02], [0.965, -0.012], [0.965, 0.012], [1, 0.02], [1, 0.09], [0.96, 0.1], [0.96, 0.12], [0.995, 0.13], [0.975, 0.19], [0.92, 0.235], [0.82, 0.255], [0.7, 0.235], [0.64, 0.2]]
    : [[0.64, -0.2], [0.84, -0.25], [0.99, -0.14], [0.99, 0.14], [0.84, 0.25], [0.64, 0.2]], '#202226');
  // rim: polished lip, then a deep dish
  lathe([[0.13, 0.05], [0.5, 0.06], [0.57, 0.14], [0.6, 0.215], [0.63, 0.235], [0.67, 0.225], [0.67, 0.19]].reverse(), '#c9ced4');
  lathe([[0.02, -0.17], [0.6, -0.17], [0.66, -0.2]], '#3a3e44', near ? 20 : 10); // inner side
  if (near) lathe([[0.44, 0.075], [0.18, 0.075]].reverse(), '#8d949b', 24); // brake disc
  // five curved spokes
  for (let i = 0; i < 5; i++) {
    const r = new THREE.Matrix4().makeRotationX(i * TAU / 5);
    const sp = gridGeo(near ? 6 : 2, near ? 6 : 2, (u, v) => { const y = 0.08 + u * 0.55, p = v * 2 - 1, w = 0.085 + 0.055 * u * u; return new THREE.Vector3(0.205 + 0.03 * Math.sin(u * Math.PI) - 0.055 * Math.pow(Math.abs(p), 3), y, p * w); }, new THREE.Vector3(-1, 0.3, 0));
    b.add(sp, r, '#dfe3e7'); if (near) b.add(new THREE.SphereGeometry(0.022, 6, 4), mat(0.232, Math.cos((i + 0.5) * TAU / 5) * 0.115, Math.sin((i + 0.5) * TAU / 5) * 0.115), '#6b7178');
  }
  b.add(new THREE.SphereGeometry(1, near ? 16 : 8, near ? 8 : 4), mat(0.2, 0, 0, 0, 0, 0, 0.055, 0.16, 0.16), '#aeb5bc'); // hub cap
  return setSurfaces(b.build(), MADE_OF, wheelShade);
}
export class Wheels {
  constructor(scene, max = 140) {
    const m = pbrMaterial({ vertexColors: true }); this.max = max;
    this.sets = [true, false].map(near => { const w = new THREE.InstancedMesh(wheelGeo(near), m, max); w.instanceMatrix.setUsage(THREE.DynamicDrawUsage); w.count = 0; w.frustumCulled = false; w.castShadow = true; scene.add(w); return w; });
  }
  setShadows(on) { for (const w of this.sets) w.castShadow = on; }
  begin() { this.sets[0].count = this.sets[1].count = 0; }
  push(matrix, far) { const w = this.sets[far ? 1 : 0]; if (w.count < this.max) w.setMatrixAt(w.count++, matrix); }
  end() { for (const w of this.sets) { w.visible = w.count > 0; w.instanceMatrix.needsUpdate = true; } }
}

// ---------- body models ----------
// Each model is built once per detail level with PAINT as a marker; paint colours then only swap the colour attribute.
const PAINT = '#ff00ff', cache = new Map();
const once = (k, f) => { if (!cache.has(k)) cache.set(k, f()); return cache.get(k); };
function painted(key, build, paint) {
  return once(key + paint, () => {
    const src = once(key, build), g = new THREE.BufferGeometry(); g.setIndex(src.index); for (const k of ['position', 'normal', 'uv', 'surf']) g.setAttribute(k, src.attributes[k]);
    const a = Float32Array.from(src.attributes.color.array), c = new THREE.Color(paint); for (let i = 0; i < a.length; i += 3) if (a[i] === 1 && a[i + 1] === 0 && a[i + 2] === 1) { a[i] = c.r; a[i + 1] = c.g; a[i + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.boundingSphere = src.boundingSphere; g.boundingBox = src.boundingBox; return g;
  });
}
const segs = near => (n, lo) => near ? n : Math.max(2, Math.round((lo ?? n * 0.42) * 0.62));
// roof panel, pillars and inner lining cut from the same dome as the glass
function cabin(b, D, s, col, roofV, pillars, lining = '#3b3f45') {
  b.add(D.patch(0, 1, roofV, 1, s(40, 18), s(10, 4), 0.016), null, col); b.add(D.patch(0, 1, roofV, 1, s(28, 14), s(6, 3), -0.012, true), null, lining);
  for (const [u, w0, w1] of pillars) for (const m of [1, -1]) { // u at belt .. u at roof, half widths
    const c = v => m * (u[0] + (u[1] - u[0]) * v / roofV), w = v => w0 + (w1 - w0) * v / roofV, a = v => c(v) - w(v), e = v => c(v) + w(v);
    b.add(D.patch(a, e, 0, roofV + 0.03, s(5, 2), s(10, 4), 0.014), null, col); b.add(D.patch(a, e, 0, roofV + 0.03, s(3, 2), s(8, 3), -0.012, true), null, lining);
  }
}
const CAR = {
  hull: once('carHull', () => new Hull({ z0: -1.95, z1: 1.98, wid: keys([[-1.95, 0.88], [-1.25, 0.92], [0, 0.89], [1.25, 0.92], [1.98, 0.86]]), top: keys([[-1.95, 1.02], [-1.4, 1.1], [-0.4, 1.06], [0.7, 1.04], [1.2, 0.98], [1.98, 0.8]]), bot: keys([[-1.95, 0.34], [-1.4, 0.24], [1.4, 0.22], [1.98, 0.3]]), n: 3.7, end: 5 })),
  dome: once('carDome', () => new Dome({ y0: 1.0, y1: 1.7, front: [1.02, 0.42], back: [-1.8, -1.5], wid: [0.83, 0.7], n: 4.2, round: 4.2 })),
};
const ROOF_V = 0.5;
function carModel(near) { // rounded hatchback
  const b = new Batch(), s = segs(near), H = CAR.hull, D = CAR.dome; const shell = H.geo(s(64, 26), s(48, 20));
  b.add(shell, null, PAINT);
  cabin(b, D, s, PAINT, ROOF_V, [[[0.1, 0.105], 0.012, 0.014], [[0.262, 0.262], 0.011, 0.011], [[0.395, 0.39], 0.034, 0.03]]);
  for (const m of [-1, 1]) {
    for (const z of [1.25, -1.25]) { b.add(H.well(m, z, 0.4, 0.45, 0.02, s(28, 14)), null, GAP); b.add(H.lip(m, z, 0.4, 0.455, 0.042, s(24, 10), s(8, 4)), null, PAINT); }
    b.add(H.sidePatch(m, -0.78, 0.78, 0.33, 0.42, 0.012, s(16, 6), s(4, 2)), null, DARK); // sill
    b.add(pebble(0.5, 0.21, 0.12, 2.6, s(20, 10), s(10, 6)), pin(shell, [m * 0.6, 0.79, 4], [0, 0, -1]), DARK); // headlamp housing
    b.add(pebble(0.42, 0.16, 0.12, 2.4, s(20, 10), s(10, 6)), pin(shell, [m * 0.6, 0.79, 4], [0, 0, -1], 1, 1, 1, 0.02), LAMP);
    b.add(pebble(0.17, 0.4, 0.13, 2.6, s(16, 8), s(10, 6)), pin(shell, [m * 0.71, 0.86, -4], [0, 0, 1]), RED); // tail lamp
    if (near) b.add(pebble(0.13, 0.09, 0.12, 2.4, 12, 6), pin(shell, [m * 0.71, 0.69, -4], [0, 0, 1], 1, 1, 1, 0.012), AMBER);
    if (near) { b.add(new THREE.SphereGeometry(0.055, 12, 6), pin(shell, [m * 0.66, 0.45, 4], [0, 0, -1], 1, 1, 0.5), LAMP); // fog lamp
      for (const z of [0.42, -0.56]) b.add(tube([[m * (H.sideX(0.86, z) - 0.005), 0.86, z - 0.1], [m * (H.sideX(0.86, z) + 0.032), 0.865, z], [m * (H.sideX(0.86, z) - 0.005), 0.86, z + 0.1]], 0.014, 8, 6), null, CHROME); // door handles
      for (const z of [0.78, -0.12, -0.8]) b.add(H.sidePatch(m, z - 0.005, z + 0.005, 0.42, 0.97, 0.004, 1, 10), null, GAP); } // door gaps
    b.add(pebble(0.2, 0.15, 0.13, 2.6, s(14, 8), s(8, 5)), mat(m * 0.99, 1.13, 0.68, 0, m * 0.2, 0), PAINT); b.add(tube([[m * 0.8, 1.06, 0.7], [m * 0.92, 1.1, 0.69]], 0.022, 3, 6), null, DARK); // mirror
  }
  // bumpers wrap the nose and tail
  for (const z of [1, -1]) b.add(gridGeo(s(30, 12), s(8, 4), (u, v) => { const x = (u * 2 - 1) * 0.8, e = 1 - Math.pow(Math.abs(u * 2 - 1), 6); const y = 0.4 + (v - 0.5) * 0.24, zz = 1.965 - 0.16 * Math.pow(Math.abs(x) / 0.8, 3.2); return new THREE.Vector3(x, y, z * (zz + 0.06 * e * Math.pow(1 - Math.pow(Math.abs(v * 2 - 1), 3), 0.5) - 0.015)); }, new THREE.Vector3(0, 0.4, 0)), null, CHROME);
  b.add(pebble(0.92, 0.15, 0.06, 3, s(24, 10), s(8, 5)), mat(0, 0.41, 2.0), GAP); // lower intake
  b.add(pebble(0.62, 0.11, 0.06, 2.8, s(20, 10), s(8, 5)), pin(shell, [0, 0.68, 4], [0, 0, -1]), GAP); // grille
  if (near) { b.add(tube([[-0.27, 0.68, 2.0], [0, 0.675, 2.035], [0.27, 0.68, 2.0]], 0.012, 12, 6), null, CHROME); b.add(new THREE.SphereGeometry(0.05, 14, 8), pin(shell, [0, 0.76, 4], [0, 0, -1], 1, 1, 0.4), CHROME); }
  b.add(plate(0.5, 0.12), mat(0, 0.41, 2.045), '#ffffff'); b.add(plate(0.5, 0.12), mat(0, 0.66, -1.985), '#ffffff'); // plates
  b.add(pebble(1.16, 0.045, 0.26, 3, s(22, 10), s(8, 4)), mat(0, 1.65, -1.52, 0.12, 0, 0), PAINT); // roof spoiler
  if (near) { b.add(tube([[0.45, 0.3, -1.7], [0.45, 0.28, -2.02]], 0.035, 4, 10), null, CHROME); b.add(tube([[0.3, 1.68, -1.2], [0.31, 1.77, -1.32], [0.32, 1.89, -1.44]], 0.008, 6, 5), null, DARK);
    for (const x of [-0.32, 0.2]) b.add(tube([[x, 1.045, 1.0], [x + 0.2, 1.09, 0.93], [x + 0.46, 1.17, 0.85]], 0.011, 8, 5), null, GAP); } // wipers
  // cabin: seats, dashboard, steering wheel
  for (const x of [-0.38, 0.38]) { b.add(pebble(0.46, 0.52, 0.16, 3, s(16, 8), s(10, 5)), mat(x, 1.08, -0.42, -0.14, 0, 0), '#4a4f57'); b.add(pebble(0.24, 0.15, 0.1, 2.6, s(12, 8), s(8, 5)), mat(x, 1.4, -0.47), '#4a4f57'); }
  b.add(pebble(1.2, 0.46, 0.18, 3, s(18, 8), s(10, 5)), mat(0, 1.08, -1.2, -0.16, 0, 0), '#4a4f57'); b.add(pebble(1.36, 0.16, 0.36, 3, s(20, 10), s(8, 5)), mat(0, 1.05, 0.6), '#2f3339');
  if (near) b.add(new THREE.TorusGeometry(0.17, 0.018, 8, 22), mat(-0.38, 1.12, 0.36, -0.45, 0, 0), GAP);
  return b.build();
}
const JEEP = {
  hull: once('jeepHull', () => new Hull({ z0: -2.12, z1: 2.14, wid: keys([[-2.12, 0.95], [0, 0.97], [2.14, 0.92]]), top: keys([[-2.12, 1.4], [-1.2, 1.44], [0.7, 1.42], [1.05, 1.38], [2.14, 1.26]]), bot: keys([[-2.12, 0.46], [0, 0.38], [2.14, 0.46]]), n: 4.6, end: 6 })),
  dome: once('jeepDome', () => new Dome({ y0: 1.34, y1: 2.16, front: [0.98, 0.66], back: [-1.98, -1.84], wid: [0.9, 0.82], n: 5, round: 5 })),
};
function jeepModel(near) { // toy police jeep: white with blue livery and light bar
  const b = new Batch(), s = segs(near), H = JEEP.hull, D = JEEP.dome, W = '#f6f6f4', B = '#1d4fbf'; const shell = H.geo(s(64, 26), s(48, 20));
  b.add(shell, null, W);
  cabin(b, D, s, W, ROOF_V, [[[0.103, 0.106], 0.011, 0.012], [[0.236, 0.236], 0.011, 0.011], [[0.325, 0.325], 0.01, 0.01], [[0.4, 0.4], 0.018, 0.018]]);
  for (const m of [-1, 1]) {
    b.add(H.sidePatch(m, -1.95, 1.9, 0.84, 1.2, 0.006, s(36, 14), s(6, 3)), null, B); b.add(H.sidePatch(m, -1.95, 1.9, 0.72, 0.8, 0.006, s(30, 12), 2), null, '#e23b3b');
    for (const z of [1.3, -1.3]) { b.add(H.well(m, z, 0.5, 0.56, 0.012, s(28, 14)), null, GAP); b.add(H.lip(m, z, 0.5, 0.565, 0.055, s(24, 10), s(8, 4)), null, DARK); }
    b.add(tube([[m * 0.96, 0.44, -0.66], [m * 1.05, 0.42, -0.5], [m * 1.05, 0.42, 0.5], [m * 0.96, 0.44, 0.66]], 0.045, s(14, 6), s(8, 5)), null, DARK); // side step
    b.add(new THREE.SphereGeometry(1, s(20, 10), s(12, 6)), pin(shell, [m * 0.62, 1.03, 4], [0, 0, -1], 0.19, 0.19, 0.07), CHROME); b.add(new THREE.SphereGeometry(1, s(20, 10), s(12, 6)), pin(shell, [m * 0.62, 1.03, 4], [0, 0, -1], 0.155, 0.155, 0.1), LAMP); // round headlamps
    b.add(pebble(0.18, 0.36, 0.13, 2.8, s(16, 8), s(10, 6)), pin(shell, [m * 0.78, 1.02, -4], [0, 0, 1]), RED); if (near) b.add(pebble(0.14, 0.1, 0.12, 2.4, 12, 6), pin(shell, [m * 0.62, 0.8, 4], [0, 0, -1]), AMBER);
    b.add(pebble(0.22, 0.2, 0.12, 2.8, s(14, 8), s(8, 5)), mat(m * 1.1, 1.52, 0.78, 0, m * 0.15, 0), DARK); b.add(tube([[m * 0.88, 1.42, 0.8], [m * 1.04, 1.48, 0.79]], 0.024, 3, 6), null, DARK);
    if (near) { for (const z of [0.72, -0.3, -1.0]) b.add(H.sidePatch(m, z - 0.006, z + 0.006, 0.55, 1.33, 0.009, 1, 10), null, GAP); for (const z of [0.02, -0.7]) b.add(tube([[m * 0.965, 1.26, z - 0.1], [m * 1.0, 1.265, z], [m * 0.965, 1.26, z + 0.1]], 0.015, 8, 6), null, DARK); }
    b.add(tube([[m * 0.62, 2.16, 0.42], [m * 0.66, 2.24, 0.3], [m * 0.68, 2.24, -1.5], [m * 0.64, 2.14, -1.68]], 0.024, s(16, 8), s(8, 5)), null, DARK); // roof rails
  }
  b.add(pebble(0.7, 0.3, 0.07, 3.4, s(22, 10), s(8, 5)), pin(shell, [0, 1.03, 4], [0, 0, -1]), GAP); for (let i = -3; i <= 3; i++) b.add(new THREE.CapsuleGeometry(0.018, 0.2, 3, s(8, 5)), mat(i * 0.09, 1.03, 2.17), CHROME); // grille
  for (const z of [1, -1]) b.add(tube([[-0.95, 0.6, z * 1.96], [-0.8, 0.59, z * 2.16], [0, 0.585, z * 2.22], [0.8, 0.59, z * 2.16], [0.95, 0.6, z * 1.96]], 0.1, s(28, 12), s(12, 6)), null, CHROME); // bumpers
  b.add(tube([[-0.42, 0.62, 2.28], [-0.4, 0.92, 2.32], [-0.28, 1.0, 2.33], [0.28, 1.0, 2.33], [0.4, 0.92, 2.32], [0.42, 0.62, 2.28]], 0.03, s(28, 12), s(8, 5)), null, CHROME); // bull bar
  b.add(new THREE.TorusGeometry(0.3, 0.12, s(14, 7), s(30, 14)), mat(0, 1.14, -2.22), '#202226'); b.add(new THREE.SphereGeometry(1, s(20, 10), s(10, 5)), mat(0, 1.14, -2.24, 0, 0, 0, 0.23, 0.23, 0.08), W); // spare wheel
  b.add(plate(0.5, 0.13), mat(0, 0.6, 2.33), '#ffffff'); b.add(plate(0.5, 0.13), mat(0, 0.6, -2.33), '#ffffff');
  b.add(pebble(1.26, 0.09, 0.36, 3.4, s(24, 10), s(8, 4)), mat(0, 2.2, -0.2), DARK); // light bar base
  for (const x of [-0.42, 0.42]) { b.add(pebble(0.5, 0.6, 0.17, 3, s(16, 8), s(10, 5)), mat(x, 1.48, -0.46, -0.12, 0, 0), '#4a4f57'); b.add(pebble(0.26, 0.16, 0.1, 2.6, s(12, 8), s(8, 5)), mat(x, 1.86, -0.51), '#4a4f57'); }
  b.add(pebble(1.5, 0.18, 0.34, 3, s(20, 10), s(8, 5)), mat(0, 1.43, 0.66), '#2f3339'); if (near) b.add(new THREE.TorusGeometry(0.18, 0.018, 8, 22), mat(-0.42, 1.52, 0.42, -0.4, 0, 0), GAP);
  return b.build();
}
const AUTO = {
  hull: once('autoHull', () => new Hull({ z0: -1.42, z1: 1.32, wid: keys([[-1.42, 0.62], [-0.7, 0.68], [0.1, 0.68], [0.7, 0.62], [1.32, 0.42]]), top: keys([[-1.42, 0.98], [-0.62, 0.96], [-0.3, 0.54], [0.36, 0.52], [0.72, 1.12], [0.95, 1.2], [1.32, 1.06]]), bot: keys([[-1.42, 0.34], [-0.6, 0.24], [0.5, 0.26], [0.9, 0.44], [1.32, 0.6]]), n: 3.4, end: 4.5 })),
  dome: once('autoDome', () => new Dome({ y0: 0.92, y1: 1.98, front: [1.02, 0.62], back: [-1.42, -1.26], wid: [0.66, 0.62], n: 3.6, round: 3.2 })),
};
const AUTO_V = 0.56;
function autoModel(near) { // auto-rickshaw: egg-shaped cowl, open sides, curved tarpaulin canopy
  const b = new Batch(), s = segs(near), H = AUTO.hull, D = AUTO.dome, Y = '#f2c318', G = '#2e7d32', K = '#1f2024'; const shell = H.geo(s(72, 30), s(40, 20));
  b.add(H.geo(s(72, 30), s(40, 20), 0.25, 0.75), null, Y); b.add(H.geo(s(72, 30), s(40, 20), -0.25, 0.25), null, G);
  // canopy: full roof plus a wrap-around back, lined on the inside
  b.add(D.patch(0, 1, AUTO_V, 1, s(44, 20), s(14, 6), 0.02), null, K); b.add(D.patch(0, 1, AUTO_V, 1, s(30, 14), s(8, 4), -0.015, true), null, '#5b4a3a');
  b.add(D.patch(0.36, 0.64, 0.02, AUTO_V + 0.02, s(24, 10), s(12, 5), 0.02), null, K); b.add(D.patch(0.36, 0.64, 0.02, AUTO_V + 0.02, s(16, 8), s(8, 4), -0.015, true), null, '#5b4a3a');
  b.add(D.patch(0.462, 0.538, 0.27, 0.5, s(8, 3), s(5, 2), 0.03), null, '#9fb6c2'); // rear window
  for (const v of [AUTO_V, 0.02]) if (near) { const pts = []; const [a, e] = v === AUTO_V ? [0, 1] : [0.36, 0.64]; for (let i = 0; i < 24; i++) pts.push(D.at(a + (e - a) * i / (a ? 23 : 24), v, 0.024).toArray()); b.add(tube(pts, 0.017, 60, 6, !a), null, Y); } // piping on the canopy edge
  for (const m of [-1, 1]) {
    const pil = (u, r) => { const p = []; for (let i = 0; i <= 5; i++) p.push(D.at(m * u, 0.02 + (AUTO_V - 0.02) * i / 5).toArray()); b.add(tube(p, r, s(10, 5), s(8, 5)), null, K); };
    pil(0.13, 0.026); // front pillar
    b.add(tube([[m * 0.63, 0.95, -0.5], [m * 0.65, 1.08, -0.46], [m * 0.65, 1.08, -0.9], [m * 0.6, 1.02, -1.2]], 0.02, s(14, 7), s(8, 5)), null, CHROME); // grab rail
    b.add(guard(-0.75, 0.3, 0.37, 0.24, -0.1, Math.PI + 0.1, s(18, 9), s(8, 4), m * 0.63), null, G);
    b.add(tube([[m * 0.1, 0.42, 1.15], [m * 0.1, 0.62, 1.06], [m * 0.08, 0.8, 1.0]], 0.026, s(8, 4), s(8, 5)), null, DARK); // front fork
    b.add(pebble(0.13, 0.1, 0.09, 2.4, s(12, 7), s(8, 5)), pin(shell, [m * 0.3, 0.9, 4], [0, 0, -1]), AMBER);
    b.add(pebble(0.12, 0.17, 0.08, 2.6, s(12, 7), s(8, 5)), pin(shell, [m * 0.46, 0.72, -4], [0, 0, 1]), RED);
    b.add(tube([[m * 0.56, 1.3, 0.78], [m * 0.7, 1.36, 0.84]], 0.012, 4, 5), null, DARK); b.add(pebble(0.13, 0.17, 0.05, 2.6, s(12, 7), s(6, 4)), mat(m * 0.75, 1.4, 0.85), DARK); // mirror
  }
  b.add(guard(1.15, 0.3, 0.355, 0.24, 0.15, Math.PI - 0.1, s(20, 10), s(8, 4)), null, Y); // front mudguard
  b.add(new THREE.SphereGeometry(1, s(24, 12), s(14, 7)), pin(shell, [0, 0.98, 4], [0, 0, -1], 0.16, 0.16, 0.1), CHROME); b.add(new THREE.SphereGeometry(1, s(24, 12), s(14, 7)), pin(shell, [0, 0.98, 4], [0, 0, -1], 0.13, 0.13, 0.125), LAMP); // headlamp
  b.add(pebble(1.12, 0.17, 0.5, 3, s(22, 10), s(10, 5)), mat(0, 1.0, -0.82), '#8a3422'); b.add(pebble(1.12, 0.5, 0.15, 3, s(22, 10), s(10, 5)), mat(0, 1.24, -1.12, -0.14, 0, 0), '#8a3422'); // passenger bench
  b.add(pebble(0.46, 0.1, 0.36, 3, s(18, 9), s(8, 4)), mat(0, 0.62, 0.05), '#3a2320'); b.add(tube([[0, 0.45, 0.05], [0, 0.6, 0.05]], 0.09, 2, 8), null, DARK); // driver seat
  b.add(tube([[-0.4, 1.17, 0.52], [-0.25, 1.2, 0.62], [0, 1.18, 0.68], [0.25, 1.2, 0.62], [0.4, 1.17, 0.52]], 0.018, s(18, 8), s(8, 5)), null, CHROME); for (const m of [-1, 1]) b.add(new THREE.CapsuleGeometry(0.028, 0.1, 4, s(10, 6)), mat(m * 0.38, 1.175, 0.535, 0, m * 0.7, Math.PI / 2), GAP); // handlebar
  b.add(tube([[-0.5, 0.4, -1.42], [0, 0.39, -1.5], [0.5, 0.4, -1.42]], 0.045, s(14, 7), s(10, 5)), null, DARK); b.add(plate(0.42, 0.12), mat(0, 0.56, -1.43), '#ffe14d');
  return b.build();
}
function bikeModel(near) { // naked sport bike
  const b = new Batch(), s = segs(near), K = DARK, C = '#cfd4d9', F = near ? 1 : 0;
  const tank = new Hull({ z0: -0.18, z1: 0.62, wid: keys([[-0.18, 0.1], [0.2, 0.2], [0.42, 0.21], [0.62, 0.13]]), top: keys([[-0.18, 0.98], [0.25, 1.16], [0.45, 1.17], [0.62, 1.08]]), bot: keys([[-0.18, 0.84], [0.62, 0.86]]), n: 2.6, end: 3 });
  b.add(tank.geo(s(30, 14), s(28, 14)), null, PAINT); if (near) b.add(new THREE.CylinderGeometry(0.045, 0.05, 0.02, 16), mat(0, 1.172, 0.36), CHROME);
  const tail = new Hull({ z0: -1.05, z1: 0.0, wid: keys([[-1.05, 0.07], [-0.5, 0.13], [0, 0.1]]), top: keys([[-1.05, 1.1], [-0.6, 0.98], [0, 0.94]]), bot: keys([[-1.05, 1.0], [-0.5, 0.82], [0, 0.8]]), n: 3, end: 3 });
  b.add(tail.geo(s(28, 12), s(20, 10)), null, PAINT);
  const seat = new Hull({ z0: -0.88, z1: 0.0, wid: keys([[-0.88, 0.1], [-0.4, 0.16], [0, 0.1]]), top: keys([[-0.88, 1.12], [-0.6, 1.07], [-0.45, 1.01], [0, 1.02]]), bot: keys([[-0.88, 0.98], [0, 0.9]]), n: 2.8, end: 3 }); b.add(seat.geo(s(28, 12), s(20, 10)), null, '#1b1c1f');
  for (const m of [-1, 1]) {
    b.add(gridGeo(s(12, 5), s(8, 4), (u, v) => { const p = v * 2 - 1; return new THREE.Vector3(m * (0.2 + 0.05 * Math.sin(u * Math.PI) * (1 - p * p)), 0.86 + p * (0.13 - 0.07 * u) - 0.05 * u + 0.04, 0.12 + u * 0.52); }, new THREE.Vector3(0, 0.86, 0.3)), null, PAINT); // tank shroud
    b.add(tube([[m * 0.1, 0.36, 0.86], [m * 0.1, 0.72, 0.7], [m * 0.1, 1.1, 0.54]], 0.034, s(8, 4), s(12, 6)), null, '#d4a537'); // gold forks
    b.add(tube([[m * 0.1, 0.34, 0.86], [m * 0.1, 0.52, 0.785]], 0.044, 3, s(12, 6)), null, K);
    b.add(tube([[m * 0.11, 0.34, -0.78], [m * 0.12, 0.44, -0.42], [m * 0.09, 0.54, -0.1]], 0.032, s(10, 5), s(8, 5)), null, '#8d949b'); // swingarm
    b.add(tube([[m * 0.09, 1.0, 0.52], [m * 0.15, 0.74, 0.38], [m * 0.15, 0.42, 0.24], [m * 0.13, 0.38, -0.08], [m * 0.11, 0.62, -0.2], [m * 0.09, 0.9, -0.32]], 0.024, s(28, 12), s(8, 5)), null, K); // frame loop
    b.add(tube([[0, 1.12, 0.52], [m * 0.14, 1.19, 0.52], [m * 0.28, 1.21, 0.44], [m * 0.38, 1.19, 0.36]], 0.017, s(14, 7), s(8, 5)), null, K); b.add(new THREE.CapsuleGeometry(0.026, 0.1, 4, s(10, 6)), mat(m * 0.345, 1.197, 0.39, 0, m * 0.8, Math.PI / 2), GAP);
    b.add(tube([[m * 0.2, 1.2, 0.5], [m * 0.3, 1.36, 0.46]], 0.009, 4, 5), null, K); b.add(pebble(0.15, 0.1, 0.04, 2.4, s(14, 7), s(6, 4)), mat(m * 0.33, 1.4, 0.45), K); // mirrors
    b.add(tube([[m * 0.12, 0.36, -0.08], [m * 0.25, 0.35, -0.1]], 0.018, 2, 6), null, C); // foot peg
    if (near) for (const z of [0.72, -1.0]) b.add(new THREE.SphereGeometry(0.032, 10, 6), mat(m * 0.17, z > 0 ? 0.98 : 1.02, z), AMBER);
  }
  // engine: finned cylinder, round cases
  b.add(new THREE.SphereGeometry(1, s(20, 10), s(14, 7)), mat(0, 0.47, 0.04, 0, 0, 0, 0.19, 0.17, 0.24), '#5c6168'); b.add(new THREE.CylinderGeometry(0.12, 0.12, 0.36, s(24, 12)), mat(0, 0.46, -0.03, 0, 0, Math.PI / 2), '#7a8087');
  for (let i = 0; i < (F ? 6 : 3); i++) b.add(pebble(0.27, F ? 0.022 : 0.05, 0.25, 4, s(18, 8), 4), mat(0, 0.61 + i * (F ? 0.038 : 0.085), 0.13 + i * (F ? 0.012 : 0.027), 0.3, 0, 0), i % 2 ? '#8d949b' : '#5c6168');
  b.add(tube([[0.05, 0.66, 0.28], [0.1, 0.48, 0.36], [0.13, 0.3, 0.2], [0.16, 0.3, -0.15], [0.19, 0.4, -0.45]], 0.028, s(28, 12), s(10, 6)), null, C); // exhaust header
  b.add(new THREE.CapsuleGeometry(0.062, 0.36, 6, s(18, 8)), mat(0.2, 0.52, -0.66, Math.PI / 2 - 0.42 + Math.PI, 0, 0), C); b.add(new THREE.CylinderGeometry(0.035, 0.035, 0.03, 12), mat(0.2, 0.617, -0.875, -Math.PI / 2 - 0.42 + Math.PI, 0, 0), GAP);
  b.add(guard(0.82, 0.34, 0.37, 0.17, 0.5, Math.PI - 0.35, s(20, 10), s(8, 4)), null, PAINT); b.add(guard(-0.78, 0.34, 0.38, 0.17, 0.9, Math.PI - 0.3, s(16, 8), s(8, 4)), null, K); // mudguards
  b.add(new THREE.SphereGeometry(1, s(24, 12), s(14, 7)), mat(0, 1.03, 0.7, 0, 0, 0, 0.14, 0.14, 0.12), PAINT); b.add(new THREE.SphereGeometry(1, s(24, 12), s(14, 7)), mat(0, 1.03, 0.75, 0, 0, 0, 0.115, 0.115, 0.1), LAMP); // headlamp
  b.add(pebble(0.2, 0.09, 0.05, 2.6, s(14, 7), s(6, 4)), mat(0, 1.19, 0.6, -0.6, 0, 0), GAP); // instrument pod
  b.add(pebble(0.17, 0.06, 0.05, 2.6, s(14, 7), s(6, 4)), mat(0, 1.05, -1.04), RED); b.add(plate(0.2, 0.14), mat(0, 0.86, -1.06, 0.35, 0, 0), '#ffffff'); if (near) b.add(tube([[0, 1.0, -0.98], [0, 0.9, -1.05]], 0.02, 3, 6), null, K);
  b.add(tube([[-0.07, 0.66, -0.52], [-0.07, 0.86, -0.4]], 0.045, 3, s(10, 6)), null, RED); // rear shock
  return b.build();
}
const MODEL = { car: carModel, police: jeepModel, auto: autoModel, bike: bikeModel };
function bodyGeo(type, paint, near) { const k = type + (near ? '#n' : '#f'); const f = () => setSurfaces(MODEL[type](near), MADE_OF, bodyShade); return type === 'car' || type === 'bike' ? painted(k, f, paint) : once(k, f); }
function glassGeo(type, near) {
  return once('glass' + type + near, () => { const s = segs(near); if (type === 'auto') return AUTO.dome.patch(-0.128, 0.128, 0.2, AUTO_V + 0.01, s(20, 8), s(8, 4)); return (type === 'police' ? JEEP : CAR).dome.patch(0, 1, 0, ROOF_V + 0.02, s(48, 22), s(10, 4)); });
}

let bodyMat, litMat, brakeMat, glassMat, lightMats, policeText;
// toy driver (and a second officer in the police jeep)
function dummyGeo(type) {
  return once('dummy' + type, () => { const b = new Batch(), jp = type === 'police', jy = jp ? 0.43 : 0; for (const x of jp ? [-0.4, 0.4] : [-0.38]) { b.add(new THREE.SphereGeometry(0.15, 14, 9), mat(x, 1.32 + jy, -0.2), '#a8704a'); b.add(new THREE.SphereGeometry(0.158, 18, 8, 0, TAU, 0, Math.PI * 0.45), mat(x, 1.335 + jy, -0.21, -0.15, 0, 0), jp ? '#6b5a3a' : '#1d1a18'); b.add(new THREE.CapsuleGeometry(0.17, 0.16, 3, 12), mat(x, 1.0 + jy, -0.22), jp ? '#8a7448' : '#3a7bd5'); } return setSurfaces(b.build(), {}); });
}
const _wp = new THREE.Vector3(), _wq = new THREE.Quaternion(), _we = new THREE.Euler(), _wsc = new THREE.Vector3();
function materials() {
  if (bodyMat) return;
  bodyMat = pbrMaterial({ vertexColors: true }); litMat = pbrMaterial({ vertexColors: true }, [3.2, 2.2]); brakeMat = pbrMaterial({ vertexColors: true }, [3.2, 7]);
  glassMat = glossMaterial({ color: 0x24394d, transparent: true, opacity: 0.5, depthWrite: false }, { rough: 0.04, f0: 0.1 });
  lightMats = [new THREE.MeshBasicMaterial({ color: 0xff2a2a }), new THREE.MeshBasicMaterial({ color: 0x2a5cff })]; for (const m of lightMats) m.color.multiplyScalar(3); // beacons are brighter than white, so they bloom
  policeText = new THREE.MeshBasicMaterial({ map: textPlate('POLICE', 256, 64, '#ffffff', '#1d4fbf'), transparent: false });
}
const TYPES = {
  car: { max: 27, accel: 10, brake: 22, rev: 8, grip: 7, turn: 2.25, len: 4.0, wid: 1.88, wheelR: 0.36, wheels: [[0.86, 1.25, 1], [-0.86, 1.25, 1], [0.86, -1.25, 0], [-0.86, -1.25, 0]], seat: [-0.38, 0.27, -0.24], mass: 1 },
  police: { max: 28.5, accel: 11.5, brake: 24, rev: 9, grip: 7.5, turn: 2.3, len: 4.4, wid: 2.0, wheelR: 0.44, wheels: [[0.9, 1.3, 1], [-0.9, 1.3, 1], [0.9, -1.3, 0], [-0.9, -1.3, 0]], seat: [-0.42, 0.7, -0.2], mass: 1.3 },
  auto: { max: 17, accel: 7, brake: 16, rev: 5, grip: 6, turn: 2.6, len: 2.9, wid: 1.4, wheelR: 0.3, wheels: [[0, 1.15, 1], [0.62, -0.75, 0], [-0.62, -0.75, 0]], seat: [0, 0.42, 0.35], mass: 0.6 },
  bike: { max: 30, accel: 12.5, brake: 20, rev: 4, grip: 8.5, turn: 2.7, len: 2.1, wid: 0.8, wheelR: 0.34, wheels: [[0, 0.82, 1], [0, -0.78, 0]], seat: [0, 0.12, -0.2], mass: 0.4 },
};
export class Vehicle {
  constructor(scene, type, paint) {
    materials(); const T = this.T = TYPES[type]; this.type = type; this.paint = paint;
    this.group = new THREE.Group(); scene.add(this.group);
    this.body = new THREE.Group(); this.group.add(this.body);
    this.far = false; const m = new THREE.Mesh(bodyGeo(type, paint, true), bodyMat); m.castShadow = true; this.body.add(m); this.bodyMesh = m;
    if (type !== 'bike') { const gl = new THREE.Mesh(glassGeo(type, true), glassMat); gl.renderOrder = 2; this.body.add(gl); this.glass = gl; }
    if (type === 'car' || type === 'police') { this.dummy = new THREE.Mesh(dummyGeo(type), bodyMat); this.body.add(this.dummy); }
    if (type === 'police') {
      const lg = once('beacon', () => pebble(0.5, 0.17, 0.3, 3, 20, 10)); this.lights = [0.32, -0.32].map((x, i) => { const l = new THREE.Mesh(lg, lightMats[i]); l.position.set(x, 2.31, -0.2); this.body.add(l); return l; });
      this.body.add(new THREE.Mesh(once('ptext', () => { const b = new Batch(); for (const m of [-1, 1]) b.add(JEEP.hull.sidePatch(m, -0.62, 0.62, 0.87, 1.17, 0.016, 16, 5), null); return b.build(); }), policeText));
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
    this.throttle = thr; this.locked = hb && this.type !== 'bike'; this.braking = hb || (thr < 0 && vf > 0.5);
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
  static view(camera) { Vehicle.eye = camera.position; }
  setDetail(far) { this.far = far; this.bodyMesh.geometry = bodyGeo(this.type, this.paint, !far); if (this.glass) this.glass.geometry = glassGeo(this.type, !far); }
  sync(t, wheels) {
    if (Vehicle.eye) { const d = Math.hypot(this.pos.x - Vehicle.eye.x, this.pos.y - Vehicle.eye.y, this.pos.z - Vehicle.eye.z); if (this.far ? d < LOD_BACK : d > LOD_FAR) this.setDetail(!this.far); }
    this.group.position.copy(this.pos); this.group.rotation.set(0, this.heading, 0);
    const wa = (this.wheelie || 0) * 0.55; this.body.rotation.set(this.pitch - wa, 0, this.roll, 'YXZ');
    if (this.type === 'bike') { this.body.position.y = Math.sin(wa) * 0.8; this.body.position.z = -(1 - Math.cos(wa)) * 0.8; } else this.body.position.y = Math.sin(t * 30 + this.pos.x) * 0.006 * Math.min(1, Math.abs(this.speed) / 5);
    this.bodyMesh.material = !this.driver ? bodyMat : this.braking ? brakeMat : litMat;
    if (this.lights) { const on = Math.floor(t * 6) % 2 === 0 && this.siren; this.lights[0].visible = on || !this.siren; this.lights[1].visible = !on || !this.siren; }
    if (wheels) {
      this.group.updateMatrixWorld(true); const T = this.T; const m = this._wm || (this._wm = new THREE.Matrix4()); const tmp = this._wt || (this._wt = new THREE.Matrix4());
      const ws = T.wheelR; const sx = (this.type === 'bike' ? 0.15 : this.type === 'auto' ? 0.2 : 0.3) / 0.5;
      for (const [x, z, front] of T.wheels) {
        _wp.set(x, ws, z); const left = x < 0; _we.set(left ? -this.wheelSpin : this.wheelSpin, (front ? -this.steer * 0.5 : 0) + (left ? Math.PI : 0), 0, 'YXZ'); _wq.setFromEuler(_we); _wsc.set(sx, ws, ws);
        tmp.compose(_wp, _wq, _wsc);
        m.multiplyMatrices(this.body.matrixWorld, tmp); wheels.push(m, this.far);
      }
    }
  }
  respray(paint) { this.paint = paint; this.setDetail(this.far); }
  remove(scene) { scene.remove(this.group); }
}
