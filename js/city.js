// Builds the static city: ground, roads, sidewalks, buildings, landmarks, trees, signs.
// Static geometry is merged per 100 m chunk (3 meshes per chunk) so frustum culling keeps draw calls low.
import * as THREE from 'three';
import { leafShade } from './shade.js';
import { hot, NEON, neonFrame, lightPools } from './lights.js';
import { SKY } from './sky.js';
import { flat } from './mirror.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { R, rng, mat, Batch, bake, merge, segDist, clamp, blobGeo, taperTube, TAU } from './util.js';
import { gridGeo, flip, tube } from './shapes.js';
import { Field, setView } from './instancing.js';
import { NODES, SEGS, GRAPH, ROADS, AREAS, LANDMARKS, LAKE, ORANGE_STALLS, CHAI, METRO, METRO_STATIONS, WORLD, nodeWidth, nearestRoad, areaAt, inLake } from './map.js';
import { roadMap, junctionMap, wallAgeMap, pavingMap, grassMap, wearMap, leafMap, barkMap, projected, asphaltMaterial, waterMaterial } from './surfaces.js';
import { addGloss } from './gloss.js';
import { staticContacts } from './contact.js';
import { facadeAtlas, SignAtlas, textPlate } from './textures.js';

// ---------------- colliders ----------------
export class Colliders {
  constructor() { this.cell = 20; this.grid = new Map(); this.boxes = []; this.circles = []; }
  key(i, j) { return i * 1000 + j; }
  insert(o, x0, z0, x1, z1) {
    const c = this.cell;
    for (let i = Math.floor(x0 / c); i <= Math.floor(x1 / c); i++) for (let j = Math.floor(z0 / c); j <= Math.floor(z1 / c); j++) {
      const k = this.key(i, j); let a = this.grid.get(k); if (!a) this.grid.set(k, a = []); a.push(o);
    }
  }
  addBox(x, z, hw, hd, ang, h = 10, tag = 'b') {
    const o = { t: 0, x, z, hw, hd, ang, c: Math.cos(ang), s: Math.sin(ang), h, tag };
    const r = Math.hypot(hw, hd); this.boxes.push(o); this.insert(o, x - r, z - r, x + r, z + r); return o;
  }
  addCircle(x, z, r, h = 3, tag = 'c') { const o = { t: 1, x, z, r, h, tag }; this.circles.push(o); this.insert(o, x - r, z - r, x + r, z + r); return o; }
  near(x, z, r) {
    const c = this.cell, out = this._near || (this._near = []); out.length = 0; const seen = this._seen || (this._seen = new Set()); seen.clear();
    for (let i = Math.floor((x - r) / c); i <= Math.floor((x + r) / c); i++) for (let j = Math.floor((z - r) / c); j <= Math.floor((z + r) / c); j++) {
      const a = this.grid.get(this.key(i, j)); if (a) for (const o of a) if (!seen.has(o)) { seen.add(o); out.push(o); }
    }
    return out;
  }
  // overlap test for a new box (used during generation)
  boxFree(x, z, hw, hd, ang, pad = 0.5) {
    const r = Math.hypot(hw, hd) + pad;
    for (const o of this.near(x, z, r + 30)) {
      if (o.t === 1) { if (Math.hypot(o.x - x, o.z - z) < o.r + r * 0.8) return false; continue; }
      if (obbOverlap(x, z, hw + pad, hd + pad, ang, o)) return false;
    }
    return true;
  }
  // resolve a circle against everything; returns {x,z,hit,nx,nz}
  resolve(x, z, r, out = { x: 0, z: 0, hit: false, nx: 0, nz: 0, obj: null }) {
    out.hit = false; out.nx = 0; out.nz = 0; out.obj = null;
    for (let it = 0; it < 2; it++) for (const o of this.near(x, z, r + 2)) {
      if (o.t === 1) {
        const dx = x - o.x, dz = z - o.z, d = Math.hypot(dx, dz), m = o.r + r;
        if (d < m && d > 1e-6) { x = o.x + dx / d * m; z = o.z + dz / d * m; out.hit = true; out.nx = dx / d; out.nz = dz / d; out.obj = o; }
      } else {
        // to local
        const dx = x - o.x, dz = z - o.z; const lx = dx * o.c + dz * o.s, lz = -dx * o.s + dz * o.c;
        const qx = clamp(lx, -o.hw, o.hw), qz = clamp(lz, -o.hd, o.hd);
        let ex = lx - qx, ez = lz - qz, d = Math.hypot(ex, ez);
        if (d < r) {
          let nlx, nlz;
          if (d > 1e-6) { nlx = ex / d; nlz = ez / d; } else { // inside: push out the shortest axis
            const px = o.hw - Math.abs(lx), pz = o.hd - Math.abs(lz);
            if (px < pz) { nlx = Math.sign(lx) || 1; nlz = 0; d = -px; } else { nlx = 0; nlz = Math.sign(lz) || 1; d = -pz; }
            ex = nlx * d; ez = nlz * d;
          }
          const push = r - d; const nx = nlx * o.c - nlz * o.s, nz = nlx * o.s + nlz * o.c;
          x += nx * push; z += nz * push; out.hit = true; out.nx = nx; out.nz = nz; out.obj = o;
        }
      }
    }
    // lake
    if (inLake(x, z, r)) { const dx = (x - LAKE.x) / (LAKE.rx + r), dz = (z - LAKE.z) / (LAKE.rz + r); const k = 1 / Math.hypot(dx, dz); const nx = x, nz = z; x = LAKE.x + dx * k * (LAKE.rx + r) * 1.001; z = LAKE.z + dz * k * (LAKE.rz + r) * 1.001; const l = Math.hypot(x - nx, z - nz) || 1; out.hit = true; out.nx = (x - nx) / l; out.nz = (z - nz) / l; }
    // world bounds
    const W = WORLD - 2; if (x < -W) { x = -W; out.hit = true; out.nx = 1; out.nz = 0; } if (x > W) { x = W; out.hit = true; out.nx = -1; out.nz = 0; } if (z < -W) { z = -W; out.hit = true; out.nz = 1; out.nx = 0; } if (z > W) { z = W; out.hit = true; out.nz = -1; out.nx = 0; }
    out.x = x; out.z = z; return out;
  }
  pointBlocked(x, z, y = 1.5) {
    for (const o of this.near(x, z, 1)) {
      if (o.h < y) continue;
      if (o.t === 1) { if (Math.hypot(x - o.x, z - o.z) < o.r) return true; continue; }
      const dx = x - o.x, dz = z - o.z; const lx = dx * o.c + dz * o.s, lz = -dx * o.s + dz * o.c;
      if (Math.abs(lx) < o.hw && Math.abs(lz) < o.hd) return true;
    }
    return false;
  }
  // line of sight in XZ at height y (step marching)
  los(x0, z0, x1, z1, y = 1.6, step = 2.5) {
    const d = Math.hypot(x1 - x0, z1 - z0); const n = Math.ceil(d / step);
    for (let i = 1; i < n; i++) { const t = i / n; if (this.pointBlocked(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, y)) return false; }
    return true;
  }
  // first blocked fraction along a segment (for camera)
  firstHit(x0, z0, x1, z1, y, step = 0.5) {
    const d = Math.hypot(x1 - x0, z1 - z0); const n = Math.max(1, Math.ceil(d / step));
    for (let i = 1; i <= n; i++) { const t = i / n; if (this.pointBlocked(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, y)) return (i - 1) / n; }
    return 1;
  }
}
function obbOverlap(x, z, hw, hd, ang, o) {
  // SAT on 4 axes
  const a = [Math.cos(ang), Math.sin(ang)], b = [o.c, o.s];
  const axes = [[a[0], a[1]], [-a[1], a[0]], [b[0], b[1]], [-b[1], b[0]]];
  const dx = o.x - x, dz = o.z - z;
  for (const [ax, az] of axes) {
    const ra = hw * Math.abs(a[0] * ax + a[1] * az) + hd * Math.abs(-a[1] * ax + a[0] * az);
    const rb = o.hw * Math.abs(b[0] * ax + b[1] * az) + o.hd * Math.abs(-b[1] * ax + b[0] * az);
    if (Math.abs(dx * ax + dz * az) > ra + rb) return false;
  }
  return true;
}

// ---------------- materials ----------------
function buildingMaterial({ map: atlas, normal }, { map: age, normal: ageNormal }) {
  const m = new THREE.MeshLambertMaterial({ map: atlas });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.ageTex = { value: age }; sh.uniforms.slopeTex = { value: normal }; sh.uniforms.ageSlope = { value: ageNormal };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vPos; attribute vec3 color; attribute vec2 aoff; varying vec3 vTint; varying vec2 vAoff;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPos = position; vTint = color; vAoff = aoff;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D ageTex, slopeTex, ageSlope; varying vec3 vPos; varying vec3 vTint; varying vec2 vAoff;')
      .replace('#include <map_fragment>', `
        vec2 fu = fract(vMapUv);
        float house = floor(vAoff.x + 0.001); vec2 aoff2 = vec2(vAoff.x - house, vAoff.y); // whole part = number of the house, rest = place in the atlas
        vec2 cuv = aoff2 + 0.5 * (0.012 + fu * 0.976);
        vec4 texelColor = textureGrad(map, cuv, dFdx(vMapUv) * 0.49, dFdy(vMapUv) * 0.49);
        bool flatTop = aoff2.x > 0.7; if (flatTop) texelColor = vec4(0.82, 0.8, 0.76, 1.0); // roof slabs and plain strips
        float wall = smoothstep(0.6, 0.9, texelColor.a);
        bool office = aoff2.x > 0.4 && aoff2.y > 0.4, tiles = aoff2.x > 0.4 && !flatTop && !office;
        // old paint: 4 bays x 4 floors of stains, streaks, peeled plaster and brick
        vec2 auv = flatTop ? vPos.xz / 13.0 : tiles ? vMapUv / vec2(5.0, 6.0) : vMapUv * 0.25;
        vec4 age = texture2D(ageTex, auv); float worn = age.a * (office ? 0.3 : tiles ? 0.45 : 1.0);
        vec3 paint = texelColor.rgb * vTint; vec3 aged = mix(paint, age.rgb * (0.45 + 0.55 * texelColor.rgb), worn);
        diffuseColor.rgb *= mix(texelColor.rgb * (1.0 - 0.1 * worn), aged, wall);
        if (!flatTop && !tiles) { float g = 1.0 - smoothstep(0.0, 1.5, vPos.y + (age.a - 0.3) * 1.2); diffuseColor.rgb *= mix(vec3(1.0), vec3(0.56, 0.52, 0.42), g * (office ? 0.5 : 0.85)); } // splash-back dirt at street level
        if (!flatTop && !tiles) diffuseColor.rgb *= mix(0.6, 1.0, smoothstep(-0.1, 1.1, vPos.y)); // less sky light reaches the foot of a wall
        // lights inside: every window has its own lamp, colour and curtain, and some are dark
        vec3 inside = vec3(0.0);
        if (!flatTop && !tiles) {
          vec3 dice = fract(sin(vec3(1.0, 2.0, 3.0) * 17.3 + dot(vec3(floor(vMapUv), house), vec3(12.9898, 78.233, 37.719))) * 43758.5453); float glassy = 1.0 - smoothstep(0.42, 0.56, texelColor.a);
          if (aoff2.y < 0.4) inside = texelColor.rgb * vec3(1.0, 0.8, 0.52) * step(0.12, dice.x) * (1.4 + 1.0 * dice.y) * step(0.08, fu.x) * step(fu.x, 0.92) * step(fu.y, 0.415); // open shop under its shutter
          else if (dice.x < (office ? 0.36 : 0.42)) {
            vec3 tone = office ? mix(vec3(0.72, 0.9, 1.0), vec3(1.0, 0.86, 0.62), step(0.75, dice.y)) : dice.y < 0.25 ? vec3(0.75, 0.93, 1.0) : mix(vec3(1.0, 0.56, 0.22), vec3(1.0, 0.76, 0.42), dice.z); // tube light or bulb
            float folds = office ? 0.75 + 0.25 * step(0.5, fract(fu.y * 14.0)) : mix(1.0, 0.55 + 0.25 * sin(fu.x * 110.0), smoothstep(0.1, 0.2, abs(fu.x - 0.35 - 0.3 * dice.z))); // blinds, drawn curtains
            inside = tone * glassy * folds * (office ? 0.75 : dice.y < 0.25 ? 0.7 : 1.0) * (0.55 + 0.75 * smoothstep(0.25, 0.8, fu.y)) * (0.7 + 0.9 * dice.z);
          }
          inside *= lamps * lamps * 0.82;
        }
        // depth: windows set back, sunshades and tiles standing out, peeled paint sunk in; only near enough to see it
        vec2 tilt = vec2(0.0); float bump = flatTop ? 0.0 : 1.0 - smoothstep(0.03, 0.09, length(fwidth(vPos)));
        float shineRough = 1.0, shineF0 = 0.09, shineLine = 0.42; // plaster is matt, window glass shines, dusty panes less
        if (!flatTop && !tiles) shineRough = mix(1.0, office ? 0.05 + 0.25 * age.a : 0.08 + 0.7 * age.a, 1.0 - smoothstep(0.42, 0.56, texelColor.a));
        if (bump > 0.0) tilt = ((texture2D(slopeTex, cuv).rg - 0.502) * 2.0 + (office || tiles ? vec2(0.0) : (texture2D(ageSlope, auv).rg - 0.502) * 2.0 * wall)) * bump;
      `).replace('#include <normal_fragment_maps>', `
        if (bump > 0.0) { vec3 side = normalize(cross(viewMatrix[1].xyz, normal)), up = cross(normal, side); normal = normalize(normal - tilt.x * side - tilt.y * up); }`).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += inside;'); addGloss(sh);
  };
  m.customProgramCacheKey = () => 'bldg6';
  return m;
}

const AO = { res: [0, 0.5], office: [0.5, 0.5], shop: [0, 0], roof: [0.5, 0], plain: [0.9, 0] };
const PASTEL = ['#ffd9b3', '#fbe7a1', '#cfe8d0', '#bfe0f0', '#f6c6c0', '#e5d4f2', '#fff1dc', '#f7d0a1', '#d8ecb8', '#f2b8a2', '#cde1f7', '#ffe7c4'];
const SHOPS = [['Orange City Sweets', '#e8591a'], ['Santra Juice Centre', '#ff8f2e'], ['Tarri Poha Corner', '#c0392b'], ['Saoji Bhojnalaya', '#8e2d1e'], ['Mobile Point', '#1d6fb8'], ['Gupta Cloth Store', '#7b3fa0'], ['Chai Tapri', '#2f6b3a'], ['Sitabuldi Electronics', '#155e75'], ['Laxmi Jewellers', '#b8860b'], ['Kapda Bazaar', '#a0306a'], ['Shree Medicals', '#16824a'], ['Vada Pav House', '#d35400'], ['Book Depot', '#34495e'], ['Shoe Palace', '#9b2335'], ['Photo Studio', '#2c3e50'], ['Pan Bhandar', '#228b22'], ['Kirana Store', '#b03a2e'], ['Cyber Cafe', '#1f618d']];

// rounded-rect outline edges -> wall strips with per-face UVs
function wallGeo(w, d, r, y0, y1, vPer, bayW = 3.5) {
  const pos = [], nor = [], uv = [], idx = [];
  const hw = w / 2, hd = d / 2; r = Math.min(r, hw - 0.2, hd - 0.2);
  const seg = 3;
  const v0 = y0 / vPer, v1 = y1 / vPer;
  const strip = (pts) => { // pts: [x,z,nx,nz,u]
    const base = pos.length / 3;
    for (const p of pts) { pos.push(p[0], y0, p[1], p[0], y1, p[1]); nor.push(p[2], 0, p[3], p[2], 0, p[3]); uv.push(p[4], v0, p[4], v1); }
    for (let i = 0; i < pts.length - 1; i++) { const a = base + i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  };
  // faces: front (+z), right (+x), back (-z), left (-x) going counter-clockwise seen from above
  const faces = [
    { a: [-hw + r, hd], b: [hw - r, hd], n: [0, 1] },
    { a: [hw, hd - r], b: [hw, -hd + r], n: [1, 0] },
    { a: [hw - r, -hd], b: [-hw + r, -hd], n: [0, -1] },
    { a: [-hw, -hd + r], b: [-hw, hd - r], n: [-1, 0] },
  ];
  const corners = [[hw - r, hd - r, Math.PI / 2, 0], [hw - r, -hd + r, 0, -Math.PI / 2], [-hw + r, -hd + r, -Math.PI / 2, -Math.PI], [-hw + r, hd - r, Math.PI, Math.PI / 2]];
  for (let f = 0; f < 4; f++) {
    const F = faces[f]; const len = Math.hypot(F.b[0] - F.a[0], F.b[1] - F.a[1]); const bays = Math.max(1, Math.round(len / bayW));
    strip([[F.a[0], F.a[1], F.n[0], F.n[1], 0], [F.b[0], F.b[1], F.n[0], F.n[1], bays]]);
    const [cx, cz, a0, a1] = corners[f]; const pts = [];
    for (let i = 0; i <= seg; i++) { const a = a0 + (a1 - a0) * i / seg; const nx = Math.cos(a), nz = Math.sin(a); pts.push([cx + nx * r, cz + nz * r, nx, nz, 0.02 + 0.12 * i / seg]); }
    strip(pts);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  return g;
}
function capGeo(w, d, r, y) {
  const s = new THREE.Shape(); const hw = w / 2, hd = d / 2; r = Math.min(r, hw - 0.2, hd - 0.2);
  s.moveTo(-hw + r, -hd); s.lineTo(hw - r, -hd); s.quadraticCurveTo(hw, -hd, hw, -hd + r); s.lineTo(hw, hd - r); s.quadraticCurveTo(hw, hd, hw - r, hd); s.lineTo(-hw + r, hd); s.quadraticCurveTo(-hw, hd, -hw, hd - r); s.lineTo(-hw, -hd + r); s.quadraticCurveTo(-hw, -hd, -hw + r, -hd);
  const g = new THREE.ShapeGeometry(s, 2); g.rotateX(Math.PI / 2); g.translate(0, y, 0);
  // ShapeGeometry after rotateX(+PI/2) faces down; flip
  const idx = g.index.array; for (let i = 0; i < idx.length; i += 3) { const t = idx[i]; idx[i] = idx[i + 2]; idx[i + 2] = t; }
  const n = g.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.3 + (uv.getX(i) * 0.01 % 0.4), 0.3);
  return g;
}

// shared primitive geometries
const G = {
  box: new THREE.BoxGeometry(1, 1, 1),
  rbox: new RoundedBoxGeometry(1, 1, 1, 1, 0.12),
  cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 10),
  cylLo: new THREE.CylinderGeometry(0.5, 0.5, 1, 6),
  cyl6: new THREE.CylinderGeometry(0.5, 0.5, 1, 7),
  cone: new THREE.ConeGeometry(0.5, 1, 12),
  sph: new THREE.SphereGeometry(0.5, 10, 8),
  fruit: new THREE.SphereGeometry(0.5, 12, 8),
  rim: new THREE.TorusGeometry(0.34, 0.045, 8, 26),
  rimLo: new THREE.TorusGeometry(0.34, 0.045, 4, 12),
  sphLo: new THREE.SphereGeometry(0.5, 7, 5),
};
// ---------------- instanced scenery models ----------------
// tree crown: overlapping leaf clumps with soft bumps. Higher detail follows the same outline, so distance switches stay hidden.
const CLUMPS = [[1.55, 0, 0, 0], [1.15, 0.95, -0.2, 0.3], [1.1, -0.8, 0.1, -0.6], [0.95, 0.15, 0.75, -0.35], [0.85, -0.55, -0.15, 0.85], [0.8, 0.55, 0.35, -0.95]];
function crownGeo(k, details) { const b = new Batch(); details.forEach((d, i) => { const [r, x, y, z] = CLUMPS[i]; b.add(blobGeo(r, d, 11 + i * 10 + k, 0.2), mat(x, y, z)); }); const g = b.build(); g.deleteAttribute('color'); return g; }
function trunkGeo(near) { // height 1 = 3.2 m: root flare, slight bend, branches into the crown
  const b = new Batch(), v = (x, y, z) => new THREE.Vector3(x, y, z); const limb = (pts, r0, r1, flare = 0) => b.add(flip(taperTube(new THREE.CatmullRomCurve3(pts), near ? 12 : 3, near ? 14 : 5, t => r0 + (r1 - r0) * t + flare * Math.pow(1 - t, 6))), null, '#6b4a30');
  limb([v(0, -0.5, 0), v(0, 0.1, 0), v(0.06, 1.1, 0.03), v(-0.04, 2.3, -0.02), v(0.02, 3.6, 0)], 0.25, 0.14, near ? 0.3 : 0.1);
  if (near) { limb([v(0, 2.0, 0), v(0.4, 2.8, 0.15), v(0.8, 3.5, 0.25)], 0.12, 0.06); limb([v(0, 2.3, 0), v(-0.35, 3.0, -0.25), v(-0.65, 3.7, -0.5)], 0.11, 0.05); } return b.build();
}
function lampGeo(near) { // origin at the foot, arm along +z
  const b = new Batch(), n = near ? 12 : 5; b.add(new THREE.CylinderGeometry(0.055, 0.09, 6.5, n), mat(0, 3.25, 0), '#4a5560'); b.add(new THREE.CylinderGeometry(0.13, 0.2, 0.5, n), mat(0, 0.25, 0), '#3b444c');
  b.add(tube([[0, 6.45, 0], [0, 6.85, 0.12], [0, 7.0, 0.55], [0, 6.94, 1.2]], 0.05, near ? 16 : 4, near ? 8 : 4), null, '#4a5560'); if (near) b.add(new THREE.TorusGeometry(0.075, 0.03, 6, 14).rotateX(Math.PI / 2), mat(0, 6.4, 0), '#3b444c');
  b.add(new THREE.SphereGeometry(0.5, near ? 18 : 7, near ? 8 : 3, 0, TAU, 0, Math.PI / 2), mat(0, 6.88, 1.3, 0, 0, 0, 0.46, 0.3, 0.85), '#3b444c'); b.add(new THREE.SphereGeometry(0.5, near ? 18 : 7, near ? 10 : 4), mat(0, 6.88, 1.3, 0, 0, 0, 0.4, 0.2, 0.76), hot('#ffe2a8')); return b.build();
}
const BULBS = ['#ffd27a', '#ff9d5c', '#fff0b8', '#ffb347'];

export class City {
  constructor(scene, quality) {
    this.scene = scene; this.col = new Colliders(); this.chunks = new Map(); this.buildings = []; this.trees = []; this.lampSpots = []; this.shops = [];
    this.group = new THREE.Group(); scene.add(this.group); this.R = rng(2024); this.anims = [];
  }
  chunk(x, z) {
    const i = Math.floor((x + WORLD) / 100), j = Math.floor((z + WORLD) / 100), k = i * 100 + j;
    let c = this.chunks.get(k); if (!c) this.chunks.set(k, c = { b: new Batch(), p: new Batch(), s: new Batch() }); return c;
  }
  async build(progress = () => { }) {
    const step = async (msg, p) => { progress(msg, p); await new Promise(r => setTimeout(r, 0)); };
    this.atlas = facadeAtlas(); this.signs = new SignAtlas();
    const paving = pavingMap();
    this.mat = {
      bldg: buildingMaterial(this.atlas, wallAgeMap()),
      props: projected(wearMap(), { size: 3.6, strength: 0.85 }),
      leaf: projected(leafMap(), { size: 1.5, blend: true, strength: 0.75, vertexColors: false }),
      bark: projected(barkMap(), { size: [0.8, 1.6], blend: true, strength: 0.9 }),
      road: asphaltMaterial(roadMap(), true),
      junction: asphaltMaterial(junctionMap(), false),
      ground: new THREE.MeshLambertMaterial({ map: grassMap() }),
      pave: new THREE.MeshLambertMaterial({ map: paving.map, normalMap: paving.normal }),
    };
    this.mat.ground.map.repeat.set(60, 60);
    const { leaf, bark, props: P } = this.mat;
    this.f = {
      crown: new Field(this.group, 'crown', [{ to: 20, meshes: [0, 1, 2].map(k => ({ geo: crownGeo(k, [8, 6, 6, 5, 5, 5]), material: leaf, tint: true, shadow: true, variant: k })) }, { to: 48, meshes: [0, 1, 2].map(k => ({ geo: crownGeo(k, [4, 3, 3, 3, 3, 3]), material: leaf, tint: true, shadow: true, variant: k })) }, { to: 120, meshes: [{ geo: crownGeo(0, [2, 1, 1, 1]), material: leaf, tint: true, shadow: true }] }, { to: 420, meshes: [{ geo: crownGeo(0, [1, 0, 0]), material: leaf, tint: true }] }], { radius: 3.6, height: 4.5 }),
      trunk: new Field(this.group, 'trunk', [{ to: 42, meshes: [{ geo: trunkGeo(true), material: bark, shadow: true }] }, { to: 200, meshes: [{ geo: trunkGeo(false), material: bark, shadow: true }] }], { radius: 2.6, height: 2 }),
      lamp: new Field(this.group, 'lamp', [{ to: 45, meshes: [{ geo: lampGeo(true), material: P, shadow: true }] }, { to: 300, meshes: [{ geo: lampGeo(false), material: P, shadow: true }] }], { radius: 4, height: 3.5 }),
      santra: new Field(this.group, 'santra', [{ to: 40, meshes: [{ geo: this.santraGeo(true), material: P, shadow: true }] }, { to: 320, meshes: [{ geo: this.santraGeo(false), material: P, shadow: true }] }], { radius: 2.4, height: 2 }),
      chai: new Field(this.group, 'chai', [{ to: 40, meshes: [{ geo: this.chaiGeo(true), material: P, shadow: true }] }, { to: 320, meshes: [{ geo: this.chaiGeo(false), material: P, shadow: true }] }], { radius: 2.6, height: 2 }),
    };
    await step('Laying roads', 0.1); this.buildGround(); this.buildRoads();
    await step('Raising landmarks', 0.25); this.buildLandmarks();
    await step('Building Sitabuldi and friends', 0.4); this.buildBuildings();
    await step('Planting neem trees', 0.65); this.buildTrees(); this.buildSigns(); this.buildStalls(); this.buildChai(); this.buildMetro(); this.buildMarket(); this.buildStringLights();
    await step('Painting signboards', 0.8);
    const signTex = this.signs.texture();
    this.mat.sign = new THREE.MeshLambertMaterial({ map: signTex, emissive: 0xffffff, emissiveMap: signTex, emissiveIntensity: 0.35 });
    await step('Merging the city', 0.9); this.finish();
  }
  finish() {
    for (const [k, c] of this.chunks) {
      const add = (batch, material, name) => {
        if (!batch.parts.length) return; const g = batch.build(); const m = new THREE.Mesh(g, material); m.name = name; m.matrixAutoUpdate = false; m.updateMatrix(); m.castShadow = name !== 's'; m.receiveShadow = true; this.group.add(m); (this.staticMeshes || (this.staticMeshes = [])).push(m);
      };
      add(c.b, this.mat.bldg, 'b'); add(c.p, this.mat.props, 'p'); add(c.s, this.mat.sign, 's');
    }
    this.f.contact = staticContacts(this.group, this.col, (x, z) => Math.max(this.groundAt(x, z), 0.05));
    this.f.pool = lightPools(this.group, this.lampSpots, this.shops, (x, z) => Math.max(this.groundAt(x, z), 0.05));
    this.chunks.clear(); for (const k in this.f) this.f[k].build(); const shade = leafShade(); for (const L of this.f.crown.levels) for (const p of L.meshes) p.im.customDepthMaterial = shade; for (const k of ['contact', 'pool']) flat(this.f[k].levels[0].meshes[0].im);
  }
  setLamps() { const k = SKY.lamps.value; this.mat.sign.emissiveIntensity = 0.25 + 0.6 * k; this.mat.bulb.color.setScalar(0.6 + 1.9 * k); } // sign boards and string lights
  // for the mirror picture: only houses within `far` metres, no wires
  hideFar(eye, far) {
    const off = []; for (const m of this.staticMeshes) { const s = m.geometry.boundingSphere || (m.geometry.computeBoundingSphere(), m.geometry.boundingSphere); if (m.visible && Math.hypot(s.center.x - eye.x, s.center.z - eye.z) - s.radius > far) off.push(m); }
    for (const L of this.f.wire.levels) for (const p of L.meshes) if (p.im.visible) off.push(p.im); for (const m of off) m.visible = false; return () => { for (const m of off) m.visible = true; };
  }
  setShadows(level) { for (const m of this.staticMeshes) m.castShadow = level > 1 && m.name !== 's'; for (const k in this.f) this.f[k].setShadows(level > 0); } // 1 = trees, lamps and stalls only, 2 = houses too

  buildGround() {
    const g = new THREE.PlaneGeometry(WORLD * 2.6, WORLD * 2.6); g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, this.mat.ground); m.receiveShadow = true; m.name = 'ground'; flat(m); m.renderOrder = 4; this.group.add(m); // big flat layers are drawn last, so nothing hidden under them is shaded
    // perimeter tree wall
    for (let i = 0; i < 4; i++) for (let t = -WORLD; t <= WORLD; t += 14) {
      const e = WORLD + 6 + this.R() * 10; const [x, z] = [[t, -e], [e, t], [t, e], [-e, t]][i]; this.tree(x, z, 1.4 + this.R() * 0.6, false);
    }
  }
  buildRoads() {
    const rb = new Batch(), jb = new Batch(), pb = new Batch(), sb = this.sideBatch = new Batch();
    const slab = (w, h, L, u0, u1) => { const g = new THREE.BoxGeometry(w, h, L), uv = g.attributes.uv, p = g.attributes.position, n = g.attributes.normal; for (let i = 0; i < uv.count; i++) { const side = Math.abs(n.getX(i)) > 0.5; uv.setXY(i, u0 + (u1 - u0) * (side ? (p.getY(i) + h / 2) / Math.max(w, h) : p.getX(i) / w + 0.5), p.getZ(i) / 6.4); } return g; };
    for (const s of SEGS) {
      const g = new THREE.PlaneGeometry(s.w, s.len, 1, 1); g.rotateX(-Math.PI / 2);
      const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i), uv.getY(i) * s.len / 28);
      const ang = Math.atan2(s.dx, s.dz);
      rb.add(g, mat((s.ax + s.bx) / 2, 0.03, (s.az + s.bz) / 2, 0, ang, 0));
      // sidewalks
      const ta = this.clear(s.a) , tb = this.clear(s.b); const L = s.len - ta - tb;
      if (L > 2) for (const side of [-1, 1]) {
        const off = s.w / 2 + 1.6; const nx = s.dz * side, nz = -s.dx * side; const mid = ta + L / 2;
        const cx = s.ax + s.dx * mid + nx * off, cz = s.az + s.dz * mid + nz * off;
        pb.add(slab(3.2, 0.16, L, 0.002, 0.798), mat(cx, 0.08, cz, 0, ang, 0));
        pb.add(slab(0.24, 0.22, L, 0.82, 0.98), mat(cx - nx * 1.55, 0.09, cz - nz * 1.55, 0, ang, 0));
        // lamps every 34 m on outer edge
        for (let t = ta + 6; t < s.len - tb - 4; t += 34) this.lampSpots.push([s.ax + s.dx * t + nx * (s.w / 2 + 0.5), s.az + s.dz * t + nz * (s.w / 2 + 0.5), Math.atan2(-nx, -nz), side, s, t]);
        // trees along outer edge of sidewalk
        for (let t = ta + 14; t < s.len - tb - 6; t += 22 + this.R() * 10) this.treeSpots = (this.treeSpots || []).concat([[s.ax + s.dx * t + nx * (s.w / 2 + 3.9), s.az + s.dz * t + nz * (s.w / 2 + 3.9)]]);
      }
    }
    for (const k in NODES) {
      if (GRAPH[k].length < 2) continue;
      const r = nodeWidth(k) / 2 + 1.2; const g = new THREE.CircleGeometry(r, 28); g.rotateX(-Math.PI / 2);
      const uv = g.attributes.uv; const p = g.attributes.position; const [x, z] = NODES[k];
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (p.getX(i) + x) / 11, (p.getZ(i) + z) / 11);
      jb.add(g, mat(x, 0.05, z));
    }
    // zebra crossings around busy junctions
    for (const k of ['Z0', 'W1', 'W2', 'A1', 'C1', 'K1', 'D1', 'S1']) for (const e of GRAPH[k]) {
      const s = e.seg; const fromA = s.a === k; const dx = fromA ? s.dx : -s.dx, dz = fromA ? s.dz : -s.dz; const [x, z] = NODES[k];
      const d = nodeWidth(k) / 2 + 3; const ang = Math.atan2(dx, dz); const px = -dz, pz = dx;
      for (let i = -s.w / 2 + 1; i < s.w / 2 - 0.5; i += 1.4) sb.add(G.box, mat(x + dx * d + px * i, 0.06, z + dz * d + pz * i, 0, ang, 0, 0.7, 0.02, 3), '#f6f3ea');
    }
    const rg = rb.build(); { const n = rg.attributes.position.count, k = n / SEGS.length, a = new Float32Array(n * 2); for (let i = 0; i < n; i++) { const s = SEGS[i / k | 0]; a[i * 2] = s.dx; a[i * 2 + 1] = s.dz; } rg.setAttribute('along', new THREE.BufferAttribute(a, 2)); } // road direction, for the normal map
    const rm = new THREE.Mesh(rg, this.mat.road); rm.receiveShadow = true; rm.name = 'roads'; flat(rm); rm.renderOrder = 3; this.group.add(rm);
    rm.material.polygonOffset = true; rm.material.polygonOffsetFactor = -1; rm.material.polygonOffsetUnits = -2;
    const jm = new THREE.Mesh(jb.build(), this.mat.junction); jm.receiveShadow = true; jm.name = 'junctions'; flat(jm); jm.renderOrder = 2; this.group.add(jm); jm.material.polygonOffset = true; jm.material.polygonOffsetFactor = -1; jm.material.polygonOffsetUnits = -2;
    const pm = new THREE.Mesh(pb.build(), this.mat.pave); pm.receiveShadow = true; pm.name = 'footpaths'; flat(pm); pm.renderOrder = 1; this.group.add(pm);
    const sm = new THREE.Mesh(sb.build(), this.mat.props); sm.receiveShadow = true; sm.name = 'sidewalks'; flat(sm); this.group.add(sm);
    for (const [x, z, ang] of this.lampSpots) {
      this.f.lamp.add(mat(x, 0, z, 0, ang, 0), { lift: 3.5 });
      this.col.addCircle(x, z, 0.25, 7, 'lamp');
    }
  }
  // height of the paving under a point: footpath, road or bare ground (looks only, the game itself is flat)
  groundAt(x, z) {
    let h = 0; for (const s of SEGS) { const rx = x - s.ax, rz = z - s.az, t = rx * s.dx + rz * s.dz; if (t < 0 || t > s.len) continue; const d = Math.abs(rx * s.dz - rz * s.dx) - s.w / 2; if (d < 0) return 0.03; if (d < 3.2 && t > this.clear(s.a) && t < s.len - this.clear(s.b)) h = 0.16; }
    return h;
  }
  clear(k) { return GRAPH[k].length > 1 ? nodeWidth(k) / 2 + 3.5 : 0; }

  roadClear(x, z, margin) { for (const s of SEGS) if (segDist(x, z, s.ax, s.az, s.bx, s.bz).d < s.w / 2 + margin) return false; return true; }
  landmarkClear(x, z, r) { for (const k in LANDMARKS) { const L = LANDMARKS[k]; if (Math.hypot(x - L.x, z - L.z) < L.r + r) return false; } for (const [sx, sz] of ORANGE_STALLS.concat(CHAI)) if (Math.hypot(x - sx, z - sz) < r + 3) return false; return !inLake(x, z, r + 10); }
  rectClear(cx, cz, hw, hd, ang, margin) {
    const c = Math.cos(ang), s = Math.sin(ang);
    for (const [a, b] of [[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const lx = a * hw, lz = b * hd; const x = cx + lx * c - lz * s, z = cz + lx * s + lz * c;
      if (!this.roadClear(x, z, margin)) return false;
      if (Math.abs(x) > WORLD - 6 || Math.abs(z) > WORLD - 6) return false;
    }
    return true;
  }
  areaStyle(x, z) {
    const a = areaAt(x, z); const n = a ? a[0] : '';
    if (n === 'Sitabuldi' || n === 'Zero Mile') return { floors: [3, 6], shop: 0.85, office: 0.08, bung: 0, w: [8, 14] };
    if (n === 'Civil Lines') return { floors: [1, 3], shop: 0, office: 0.18, bung: 0.55, w: [12, 20] };
    if (n === 'Sadar') return { floors: [2, 6], shop: 0.5, office: 0.15, bung: 0.05, w: [9, 16] };
    if (n === 'Dharampeth') return { floors: [2, 5], shop: 0.45, office: 0.06, bung: 0.15, w: [9, 15] };
    if (n === 'Dhantoli' || n === 'Ramdaspeth') return { floors: [2, 5], shop: 0.3, office: 0.2, bung: 0.15, w: [10, 16] };
    if (n === 'Nagpur Railway Station') return { floors: [2, 4], shop: 0.7, office: 0, bung: 0, w: [8, 13] };
    return { floors: [1, 4], shop: 0.25, office: 0.1, bung: 0.3, w: [10, 18] };
  }
  buildBuildings() {
    const R = this.R;
    // pass 1: frontage along roads
    for (const s of SEGS) for (const side of [-1, 1]) {
      const nx = s.dz * side, nz = -s.dx * side; const ang = Math.atan2(nx, nz); // front (+z local) faces road
      let t = this.clear(s.a) + 2;
      while (t < s.len - this.clear(s.b) - 4) {
        const st = this.areaStyle(s.ax + s.dx * t, s.az + s.dz * t);
        const w = R.range(st.w[0], st.w[1]), d = R.range(10, 17); const set = s.w / 2 + 3.4 + R.range(0.2, 1.5) + (st.bung > R() ? 4 : 0);
        const tc = t + w / 2; const cx = s.ax + s.dx * tc + nx * (set + d / 2), cz = s.az + s.dz * tc + nz * (set + d / 2);
        // building local +z faces the road: road is at -n from building, so local front axis = -n
        const a = Math.atan2(-nx, -nz);
        if (R() > 0.08 && this.rectClear(cx, cz, w / 2, d / 2, -a, 3.1) && this.landmarkClear(cx, cz, Math.max(w, d) / 2) && this.col.boxFree(cx, cz, w / 2, d / 2, -a, 0.6)) this.building(cx, cz, w, d, a, st);
        t += w + R.range(0.8, 3.5);
      }
    }
    // pass 2: back lots
    for (let x = -WORLD + 20; x < WORLD - 20; x += 24) for (let z = -WORLD + 20; z < WORLD - 20; z += 24) {
      const cx = x + R.range(-6, 6), cz = z + R.range(-6, 6); const nr = nearestRoad(cx, cz); if (nr.d > 120) continue;
      const st = this.areaStyle(cx, cz); if (R() < 0.25) continue;
      const w = R.range(st.w[0], st.w[1] + 2), d = R.range(10, 16); const a = Math.atan2(nr.seg.dx, nr.seg.dz) + (R() < 0.5 ? 0 : Math.PI / 2);
      if (this.rectClear(cx, cz, w / 2, d / 2, -a, 6) && this.landmarkClear(cx, cz, Math.max(w, d) / 2) && this.col.boxFree(cx, cz, w / 2, d / 2, -a, 2)) {
        this.building(cx, cz, w, d, a, { ...st, shop: st.shop * 0.3, floors: [st.floors[0], Math.max(st.floors[0], st.floors[1] - 1)] });
      } else if (this.landmarkClear(cx, cz, 4) && this.roadClear(cx, cz, 6) && this.col.boxFree(cx, cz, 2, 2, 0, 1)) (this.treeSpots = this.treeSpots || []).push([cx, cz]);
    }
  }
  building(cx, cz, w, d, a, st) {
    const R = this.R; const c = this.chunk(cx, cz);
    const roll = R(); const office = roll < st.office, bung = !office && roll < st.office + st.bung;
    let floors = office ? R.int(6, 11) : bung ? R.int(1, 2) : R.int(st.floors[0], st.floors[1]);
    const shop = !office && !bung && R() < st.shop;
    const FH = 3.2, GH = shop ? 3.8 : 0; const H = GH + floors * FH;
    const tint = new THREE.Color(office ? R.pick(['#e8f0f4', '#f4ede2', '#dfe8e8']) : R.pick(PASTEL));
    const M = mat(cx, 0, cz, 0, a, 0); const rad = office ? 1.4 : 0.6;
    const k = this.buildings.length, no = o => [o[0] + 1 + k % 60, o[1]], shift = g => { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) + (k * 7 % 4), uv.getY(i) + (k * 5 % 4)); return g; }; // whole bays, so windows stay put but the wear differs per building
    if (shop) c.b.add(shift(wallGeo(w, d, rad, 0, GH, GH)), M, tint, { aoff: no(AO.shop) });
    c.b.add(shift(wallGeo(w, d, rad, GH, H, FH, office ? 3 : 3.5)), M, tint, { aoff: no(office ? AO.office : AO.res) });
    if (GH) c.b.add(wallGeo(w, d, rad, GH - 0.001, GH + 0.001, 1), M, tint, { aoff: AO.plain }); // seam filler
    const dark = tint.clone().multiplyScalar(0.82);
    const P = (geo, lm, col) => c.p.add(geo, M.clone().multiply(lm), col);
    if (bung) { // terracotta pitched roof
      const sh = new THREE.Shape(); sh.moveTo(-d / 2 - 0.8, 0); sh.lineTo(d / 2 + 0.8, 0); sh.lineTo(0, Math.min(3.2, d * 0.28)); sh.closePath();
      const rg = new THREE.ExtrudeGeometry(sh, { depth: w + 1.2, bevelEnabled: false }); rg.translate(0, 0, -(w + 1.2) / 2); rg.rotateY(Math.PI / 2);
      const rc = R.pick(['#c4552d', '#b54a2a', '#d0653a']); P(rg, mat(0, H, 0), rc);
      const rh = Math.min(3.2, d * 0.28), run = d / 2 + 0.8, sl = Math.hypot(rh, run), pitch = Math.atan2(rh, run); // clay tiles on both slopes
      for (const m of [0, Math.PI]) { const tg = new THREE.PlaneGeometry(w + 1.3, sl + 0.1); const uv = tg.attributes.uv; for (let i = 0; i < 4; i++) uv.setXY(i, uv.getX(i) * (w + 1.3) / 1.7 + k % 5, uv.getY(i) * sl / 1.5); c.b.add(tg, M.clone().multiply(mat(0, H + 0.04, 0, 0, m, 0)).multiply(mat(0, rh / 2, run / 2, pitch - Math.PI / 2, 0, 0)), new THREE.Color(rc).multiplyScalar(1.25), { aoff: AO.roof }); }
      P(new THREE.CylinderGeometry(0.16, 0.16, w + 1.35, 10).rotateZ(Math.PI / 2), mat(0, H + rh + 0.02, 0), rc);
      P(G.rbox, mat(0, H - 0.1, 0, 0, 0, 0, w + 0.4, 0.25, d + 0.4), '#f4efe6');
      // porch columns
      for (const px of [-w / 2 + 1, w / 2 - 1]) P(G.cyl, mat(px, 1.4, d / 2 + 1.6, 0, 0, 0, 0.35, 2.8, 0.35), '#ffffff');
      P(G.rbox, mat(0, 2.9, d / 2 + 1.6, 0, 0, 0, w - 0.6, 0.3, 3.4), '#f4efe6');
    } else {
      c.b.add(capGeo(w, d, rad, H), M, tint.clone().multiplyScalar(0.9), { aoff: AO.plain });
      // parapet
      for (const [x, z, sx, sz] of [[0, d / 2 - 0.15, w - 0.6, 0.3], [0, -d / 2 + 0.15, w - 0.6, 0.3], [w / 2 - 0.15, 0, 0.3, d - 0.6], [-w / 2 + 0.15, 0, 0.3, d - 0.6]]) P(G.box, mat(x, H + 0.45, z, 0, 0, 0, sx, 0.9, sz), dark);
      // cornice band at top
      P(G.box, mat(0, H - 0.25, 0, 0, 0, 0, w + 0.35, 0.4, d + 0.35), dark);
      if (!office && R() < 0.55) P(G.cyl, mat(R.range(-w / 4, w / 4), H + 0.85, R.range(-d / 4, d / 4), 0, 0, 0, 1.4, 1.7, 1.4), '#2a2d31'); // black water tank
      if (R() < 0.45) P(G.rbox, mat(-w / 2 + 2, H + 1.2, -d / 2 + 2, 0, 0, 0, 2.6, 2.4, 2.6), tint.clone().multiplyScalar(0.95));
      if (office) { P(G.rbox, mat(0, H + 1.3, 0, 0, 0, 0, w * 0.5, 2.6, d * 0.5), '#c9d3d8'); }
      // balconies for residential
      if (!office && floors >= 2 && R() < 0.6) {
        const bw = Math.min(w * 0.45, 5);
        for (let f = 1; f < floors; f++) { const y = GH + f * FH + 0.05; P(G.box, mat(0, y, d / 2 + 0.6, 0, 0, 0, bw, 0.22, 1.3), dark); P(G.box, mat(0, y + 0.55, d / 2 + 1.2, 0, 0, 0, bw, 0.9, 0.08), '#5d6a72'); }
      }
    }
    if (shop) { // awning + sign
      P(G.rbox, mat(0, GH - 0.15, d / 2 + 0.7, -0.18, 0, 0, w - 0.4, 0.14, 1.6), R.pick(['#2f8f5b', '#d4492c', '#2b6fb3', '#e0a21b', '#8a3fa0']));
      const [nm, col] = R.pick(this.shopSigns || (this.shopSigns = SHOPS.map(([n, c]) => [n, this.signs.sign(n, null, 'shop', [c, '#fff', '#fff'])]).map(([n, uv]) => [n, uv])));
      const sw = Math.min(w - 1.2, 7.5); this.signQuad(c.s, M, 0, GH + 0.65, d / 2 + 0.06, sw, sw / 4, col);
      if (k % 5 < 3) P(neonFrame(sw + 0.16, sw / 4 + 0.16), mat(0, GH + 0.65, d / 2 + 0.12), hot(NEON[k % NEON.length])); this.shops.push({ x: cx, z: cz, a, w, d });
    }
    this.col.addBox(cx, cz, w / 2, d / 2, -a, H, 'bld');
    this.buildings.push({ x: cx, z: cz, w, d, a, h: H });
  }
  signQuad(batch, M, x, y, z, w, h, uv, ry = 0) {
    const g = new THREE.PlaneGeometry(w, h); const at = g.attributes.uv;
    for (let i = 0; i < at.count; i++) at.setXY(i, uv[0] + at.getX(i) * uv[2], uv[1] + at.getY(i) * uv[3]);
    batch.add(g, (M ? M.clone() : new THREE.Matrix4()).multiply(mat(x, y, z, 0, ry, 0)), '#ffffff');
  }
  tree(x, z, s = 1, collide = true, color) {
    const R = this.R; const k = R.int(0, 2);
    const col = color || new THREE.Color().setHSL(R.range(0.22, 0.33), R.range(0.35, 0.55), R.range(0.28, 0.4));
    const trunk = mat(x, 0, z, 0, R() * 6, 0, s), crown = mat(x, 4.2 * s, z, 0, R() * 6, 0, s * R.range(1.1, 1.4), s * R.range(0.95, 1.2), s * R.range(1.1, 1.4));
    this.f.trunk.add(trunk, { scale: s, lift: 2 * s }); this.f.crown.add(crown, { scale: s, variant: k, color: col });
    if (collide) this.col.addCircle(x, z, 0.35 * s + 0.1, 8, 'tree');
    this.trees.push([x, z]);
  }
  buildTrees() {
    const R = this.R;
    for (const [x, z] of this.treeSpots || []) {
      if (!this.landmarkClear(x, z, 2) || !this.col.boxFree(x, z, 1, 1, 0, 0.6)) continue;
      const a = areaAt(x, z); const civ = a && a[0] === 'Civil Lines';
      const gul = R() < 0.12; this.tree(x, z, civ ? R.range(1.2, 1.6) : R.range(0.85, 1.25), true, gul ? new THREE.Color().setHSL(R.range(0.02, 0.05), 0.75, 0.5) : null);
    }
    // extra greenery in Civil Lines and around the lake
    for (let i = 0; i < 260; i++) {
      const x = R.range(-WORLD + 10, WORLD - 10), z = R.range(-WORLD + 10, WORLD - 10);
      const a = areaAt(x, z); const p = a && (a[0] === 'Civil Lines' || a[0] === 'Futala Lake') ? 1 : 0.25; if (R() > p) continue;
      if (this.roadClear(x, z, 5) && this.landmarkClear(x, z, 2) && this.col.boxFree(x, z, 1, 1, 0, 1)) this.tree(x, z, R.range(0.9, 1.5));
    }
  }
  // ---------------- landmarks ----------------
  buildLandmarks() {
    const s = this.signs;
    // Zero Mile Stone: plinth, sandstone pillar, four horse-less pedestals, plaque
    { const { x, z } = LANDMARKS.zeroMile; const c = this.chunk(x, z);
      c.p.add(G.cyl, mat(x, 0.15, z, 0, 0, 0, 14, 0.3, 14), '#8fbf68');
      c.p.add(new THREE.CylinderGeometry(0.5, 0.5, 1, 8), mat(x, 0.45, z, 0, 0.39, 0, 7.5, 0.5, 7.5), '#d9b382');
      c.p.add(new THREE.CylinderGeometry(0.5, 0.5, 1, 8), mat(x, 0.9, z, 0, 0.39, 0, 5.5, 0.5, 5.5), '#cfa775');
      c.p.add(new THREE.CylinderGeometry(0.38, 0.5, 1, 8), mat(x, 3.6, z, 0, 0.39, 0, 2.2, 5, 2.2), '#d9a86c');
      c.p.add(new THREE.CylinderGeometry(0.5, 0.42, 1, 8), mat(x, 6.4, z, 0, 0.39, 0, 2.3, 0.6, 2.3), '#c2925b');
      c.p.add(new THREE.SphereGeometry(0.5, 12, 8, 0, TAU, 0, Math.PI / 2), mat(x, 6.7, z, 0, 0, 0, 1.6, 1.4, 1.6), '#d9a86c');
      c.p.add(G.cone, mat(x, 7.9, z, 0, 0, 0, 0.35, 0.9, 0.35), '#b8864f');
      for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; const hx = x + Math.cos(a) * 3.9, hz = z + Math.sin(a) * 3.9; c.p.add(G.rbox, mat(hx, 0.95, hz, 0, -a, 0, 1.0, 1.3, 2.1), '#cfa775'); c.p.add(HORSE(), mat(hx, 1.6, hz, 0, Math.atan2(Math.cos(a), Math.sin(a)), 0, 0.95), '#8a5a2b'); }
      // low fence ring
      for (let i = 0; i < 24; i++) { const a = i / 24 * TAU; c.p.add(G.cylLo, mat(x + Math.cos(a) * 6.6, 0.6, z + Math.sin(a) * 6.6, 0, 0, 0, 0.14, 0.9, 0.14), '#3c4a40'); }
      const uv = s.sign('Zero Mile Stone', 'शून्य मैल · Centre of India', 'plaque');
      this.signQuad(c.s, null, x + 2.3, 2.4, z + 2.3, 3.2, 0.8, uv, Math.PI / 4);
      this.signQuad(c.s, null, x - 2.3, 2.4, z - 2.3, 3.2, 0.8, uv, Math.PI / 4 + Math.PI);
      this.col.addCircle(x, z, 5.2, 8, 'zero');
    }
    // Railway station
    { const { x, z } = LANDMARKS.station; const c = this.chunk(x, z); const P = (g, m, col) => c.p.add(g, m, col);
      P(new THREE.PlaneGeometry(90, 40).rotateX(-Math.PI / 2), mat(x, 0.04, z + 18), '#d8cbb6');
      P(G.rbox, mat(x, 5, z, 0, 0, 0, 76, 10, 20), '#c77b4a');
      P(G.rbox, mat(x, 10.4, z, 0, 0, 0, 78, 0.9, 21.5), '#f1e3c4');
      for (let i = -7; i <= 7; i++) { // arched windows
        P(G.rbox, mat(x + i * 4.8, 4.2, z + 10.05, 0, 0, 0, 2.4, 4.6, 0.3), '#3b2f2a');
        P(new THREE.CylinderGeometry(1.2, 1.2, 0.3, 12, 1, false, 0, Math.PI), mat(x + i * 4.8, 6.5, z + 10.05, Math.PI / 2, 0, Math.PI / 2), '#3b2f2a');
        P(G.box, mat(x + i * 4.8 + 2.4, 5, z + 10.2, 0, 0, 0, 0.8, 10, 0.5), '#f1e3c4');
      }
      // central clock tower
      P(G.rbox, mat(x, 9, z + 3, 0, 0, 0, 10, 18, 10), '#c77b4a');
      P(G.rbox, mat(x, 18.5, z + 3, 0, 0, 0, 11, 1, 11), '#f1e3c4');
      P(new THREE.SphereGeometry(0.5, 16, 10, 0, TAU, 0, Math.PI / 2), mat(x, 19, z + 3, 0, 0, 0, 9, 7, 9), '#f1e3c4');
      P(G.cone, mat(x, 23.6, z + 3, 0, 0, 0, 0.6, 2.4, 0.6), '#c9a24a');
      for (const sx of [-30, 30]) { P(G.rbox, mat(x + sx, 7, z + 3, 0, 0, 0, 7, 14, 7), '#c77b4a'); P(new THREE.SphereGeometry(0.5, 14, 8, 0, TAU, 0, Math.PI / 2), mat(x + sx, 14, z + 3, 0, 0, 0, 6, 5, 6), '#f1e3c4'); }
      // portico
      P(G.rbox, mat(x, 6.6, z + 13.5, 0, 0, 0, 16, 1, 7), '#f1e3c4'); for (const px of [-7, -2.4, 2.4, 7]) P(G.cyl, mat(x + px, 3.1, z + 16.4, 0, 0, 0, 0.8, 6.2, 0.8), '#f6ecd6');
      const clock = new THREE.CircleGeometry(2.2, 24); P(clock, mat(x, 13.5, z + 8.07), '#fffbe8');
      P(G.box, mat(x, 13.9, z + 8.15, 0, 0, 0, 0.2, 1.4, 0.05), '#222'); P(G.box, mat(x + 0.5, 13.5, z + 8.15, 0, 0, 0, 1.1, 0.2, 0.05), '#222');
      this.signQuad(c.s, null, x, 8.4, z + 17.1, 13, 3.25, s.sign('Nagpur Junction', 'नागपूर जंक्शन', 'station'));
      this.col.addBox(x, z, 38, 10.2, 0, 12, 'station'); this.col.addBox(x, z + 15.5, 8.5, 2, 0, 6, 'station');
      // platform, tracks and a parked train behind
      const tz = z - 22; P(G.rbox, mat(x, 0.5, tz + 4, 0, 0, 0, 120, 1, 5), '#bdb3a2');
      for (const dz of [-1, 1]) P(G.box, mat(x, 0.15, tz + dz * 0.8, 0, 0, 0, 140, 0.14, 0.12), '#7b7f86');
      for (let i = -70; i <= 70; i += 1.6) P(G.box, mat(x + i, 0.06, tz, 0, 0, 0, 0.35, 0.1, 2.4), '#6b5644');
      for (let i = 0; i < 5; i++) { const cx = x - 48 + i * 22; P(G.rbox, mat(cx, 2.6, tz, 0, 0, 0, 20.5, 3.6, 3.2), i === 0 ? '#c0392b' : '#2f5fa8'); P(G.box, mat(cx, 3.1, tz + 1.62, 0, 0, 0, 18, 0.9, 0.05), '#cfe3f2'); P(G.box, mat(cx, 3.1, tz - 1.62, 0, 0, 0, 18, 0.9, 0.05), '#cfe3f2'); P(G.box, mat(cx, 1.6, tz + 1.63, 0, 0, 0, 20, 0.25, 0.05), '#f6d32a'); for (const wx of [-7, 7]) P(G.cyl, mat(cx + wx, 0.6, tz, Math.PI / 2, 0, 0, 0.9, 3.0, 0.9), '#333'); }
      this.col.addBox(x, tz, 60, 2, 0, 5, 'train'); this.col.addBox(x, tz + 4, 60, 2.5, 0, 1.2, 'platform');
    }
    // High Court (Civil Lines)
    { const { x, z } = LANDMARKS.highCourt; const c = this.chunk(x, z); const P = (g, m, col) => c.p.add(g, m, col);
      P(G.rbox, mat(x, 4.5, z, 0, 0, 0, 40, 9, 16), '#f3efe6'); P(G.rbox, mat(x, 9.2, z, 0, 0, 0, 41, 0.6, 17), '#d9cfbd');
      for (let i = -8; i <= 8; i++) P(G.cyl, mat(x + i * 2.3, 3.6, z + 8.6, 0, 0, 0, 0.6, 7.2, 0.6), '#ffffff');
      P(G.rbox, mat(x, 7.5, z + 8.9, 0, 0, 0, 40, 0.8, 1.4), '#e8e0d0');
      P(G.cyl, mat(x, 11, z, 0, 0, 0, 8, 3.4, 8), '#efe8da'); P(new THREE.SphereGeometry(0.5, 18, 10, 0, TAU, 0, Math.PI / 2), mat(x, 12.6, z, 0, 0, 0, 8.4, 8, 8.4), '#d9c7a0');
      P(G.cone, mat(x, 17, z, 0, 0, 0, 0.5, 2, 0.5), '#c9a24a');
      this.signQuad(c.s, null, x, 8.4, z + 9.7, 10, 2.5, s.sign('High Court', 'उच्च न्यायालय', 'plaque'));
      this.col.addBox(x, z, 20.5, 9.4, 0, 9, 'court');
    }
    // Sitabuldi fort hill
    { const { x, z } = LANDMARKS.fort; const c = this.chunk(x, z); const hill = blobGeo(1, 2, 77, 0.12);
      c.p.add(hill, mat(x, -2, z, 0, 0, 0, 15, 7, 13), '#7fa65a');
      for (let i = 0; i < 18; i++) { const a = i / 18 * TAU; c.p.add(G.rbox, mat(x + Math.cos(a) * 7.5, 5.2, z + Math.sin(a) * 6.5, 0, -a, 0, 2.8, 1.6, 1.2), '#b9946a'); }
      c.p.add(G.cyl, mat(x, 8.5, z, 0, 0, 0, 0.12, 6, 0.12), '#555'); c.p.add(G.box, mat(x + 1, 10.6, z, 0, 0, 0, 2, 1.2, 0.05), '#ff8f2e'); c.p.add(G.box, mat(x + 1, 10.0, z, 0, 0, 0, 2, 0.4, 0.06), '#ffffff'); c.p.add(G.box, mat(x + 1, 9.6, z, 0, 0, 0, 2, 0.4, 0.06), '#2e8b3a');
      this.signQuad(c.s, null, x, 2.2, z + 14.5, 6, 1.5, s.sign('Sitabuldi Fort', 'सीताबर्डी किल्ला', 'plaque'));
      c.p.add(G.cyl, mat(x - 2.6, 1.1, z + 14.5, 0, 0, 0, 0.12, 2.2, 0.12), '#444'); c.p.add(G.cyl, mat(x + 2.6, 1.1, z + 14.5, 0, 0, 0, 0.12, 2.2, 0.12), '#444');
      this.col.addCircle(x, z, 13, 8, 'fort');
    }
    // Futala Lake: water, embankment, promenade, fountain
    { const { x, z, rx, rz } = LAKE; const c = this.chunk(x, z);
      const wg = new THREE.CircleGeometry(1, 48); wg.rotateX(-Math.PI / 2);
      const water = new THREE.Mesh(wg, waterMaterial({ color: 0x2f7f9c, transparent: true, opacity: 0.94 })); this.anims.push(t => { water.material.time.value = t; });
      water.scale.set(rx, 1, rz); water.position.set(x, 0.12, z); water.receiveShadow = true; water.name = 'lake'; flat(water); this.group.add(water);
      for (let i = 0; i < 64; i++) { const a = i / 64 * TAU, a2 = (i + 1) / 64 * TAU; const px = x + Math.cos(a) * (rx + 0.6), pz = z + Math.sin(a) * (rz + 0.6), qx = x + Math.cos(a2) * (rx + 0.6), qz = z + Math.sin(a2) * (rz + 0.6); const L = Math.hypot(qx - px, qz - pz) + 0.2; const ang = Math.atan2(qx - px, qz - pz);
        c.p.add(G.rbox, mat((px + qx) / 2, 0.35, (pz + qz) / 2, 0, ang, 0, 1.2, 0.7, L), '#b8ad9a');
        const ox = x + Math.cos(a) * (rx + 5), oz = z + Math.sin(a) * (rz + 5), ox2 = x + Math.cos(a2) * (rx + 5), oz2 = z + Math.sin(a2) * (rz + 5);
        c.p.add(G.box, mat((ox + ox2) / 2, 0.05, (oz + oz2) / 2, 0, Math.atan2(ox2 - ox, oz2 - oz), 0, 7.5, 0.1, Math.hypot(ox2 - ox, oz2 - oz) + 0.3), '#d8cbb6');
        if (i % 4 === 0) { c.p.add(G.cyl, mat(x + Math.cos(a) * (rx + 2), 2, z + Math.sin(a) * (rz + 2), 0, 0, 0, 0.12, 4, 0.12), '#3b444c'); c.p.add(G.sph, mat(x + Math.cos(a) * (rx + 2), 4.1, z + Math.sin(a) * (rz + 2), 0, 0, 0, 0.5), '#fff6d8'); }
        if (i % 8 === 2) c.p.add(G.rbox, mat(x + Math.cos(a) * (rx + 6.5), 0.45, z + Math.sin(a) * (rz + 6.5), 0, -a + Math.PI / 2, 0, 2.2, 0.35, 0.7), '#8a5a3a');
      }
      c.p.add(G.cyl, mat(x, 0.35, z, 0, 0, 0, 6, 0.5, 6), '#e8e0d0');
      const jet = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 14, 1, true), new THREE.MeshLambertMaterial({ color: 0xe8f8ff, transparent: true, opacity: 0.55, depthWrite: false }));
      jet.position.set(x, 3, z); jet.scale.set(1.4, 6, 1.4); jet.rotation.x = Math.PI; this.group.add(jet); this.anims.push(t => { jet.scale.y = 6 + Math.sin(t * 2.2) * 0.8; jet.position.y = 3 + Math.sin(t * 2.2) * 0.4; });
      this.signQuad(c.s, null, x + 4, 2.6, z - rz - 9, 7, 1.75, s.sign('Futala Lake', 'फुटाला तलाव', 'area'));
      c.p.add(G.cyl, mat(x + 1, 1.3, z - rz - 9, 0, 0, 0, 0.12, 2.6, 0.12), '#444'); c.p.add(G.cyl, mat(x + 7, 1.3, z - rz - 9, 0, 0, 0, 0.12, 2.6, 0.12), '#444');
    }
    // MIHAN billboard
    { const { x, z } = LANDMARKS.mihan; const c = this.chunk(x, z);
      for (const dz of [-5, 5]) c.p.add(G.cyl, mat(x, 4.5, z + dz, 0, 0, 0, 0.5, 9, 0.5), '#5a646c');
      c.p.add(G.rbox, mat(x + 0.35, 11, z, 0, 0, 0, 0.5, 7.5, 15.6), '#2b3238');
      const uv = s.billboard(['MIHAN', 'Multi-modal International Hub Airport', 'Nagpur · Wardha Road · 12 km'], '#0f6d6a');
      this.signQuad(c.s, null, x, 11, z, 15, 7.5, uv, -Math.PI / 2);
      this.col.addCircle(x, z - 5, 0.6, 9); this.col.addCircle(x, z + 5, 0.6, 9);
    }
  }
  buildSigns() {
    const s = this.signs; const roadUV = {};
    for (const [name, dev] of ROADS) roadUV[name] = s.sign(name, dev, 'road');
    const areaUV = {}; for (const a of AREAS) areaUV[a[0]] = s.sign(a[0], a[1], 'area');
    // road name boards near both ends of each segment, right-hand side
    const posted = new Set();
    for (const seg of SEGS) {
      if (seg.len < 40) continue;
      for (const end of [0, 1]) {
        const t = end ? seg.len - this.clear(seg.b) - 6 : this.clear(seg.a) + 6; const dir = end ? -1 : 1;
        const dx = seg.dx * dir, dz = seg.dz * dir; const nx = dz, nz = -dx; // left of travel... use -n for right
        const off = -(seg.w / 2 + 2.2); const x = seg.ax + seg.dx * t + nx * off, z = seg.az + seg.dz * t + nz * off;
        const key = seg.name + Math.round(x / 30) + ',' + Math.round(z / 30); if (posted.has(key)) continue; posted.add(key);
        this.signPost(x, z, Math.atan2(dx, dz) + Math.PI, roadUV[seg.name], 4.6, 1.15);
      }
    }
    // area boards at area centres on nearest road
    for (const a of AREAS) {
      const nr = nearestRoad(a[2], a[3]); const sg = nr.seg; const t = nr.t * sg.len; const px = sg.ax + sg.dx * t, pz = sg.az + sg.dz * t;
      const sd = Math.sign((a[2] - px) * sg.dz - (a[3] - pz) * sg.dx) || 1; const nx = sg.dz * sd, nz = -sg.dx * sd;
      const x = px + nx * (sg.w / 2 + 2.4), z = pz + nz * (sg.w / 2 + 2.4);
      if (!this.col.boxFree(x, z, 2.4, 0.5, 0, 0)) continue;
      this.signPost(x, z, Math.atan2(-nx, -nz), areaUV[a[0]], 5.2, 1.3);
    }
  }
  signPost(x, z, ang, uv, w, h) {
    const c = this.chunk(x, z); const ca = Math.cos(ang), sa = Math.sin(ang);
    for (const o of [-w / 2 + 0.3, w / 2 - 0.3]) c.p.add(G.cyl, mat(x + ca * o, 1.6, z - sa * o, 0, 0, 0, 0.12, 3.2, 0.12), '#5c666e');
    c.p.add(G.box, mat(x, 3.1, z, 0, ang, 0, w + 0.15, h + 0.15, 0.08), '#3d464d');
    this.signQuad(c.s, mat(x, 0, z, 0, ang, 0), 0, 3.1, 0.06, w, h, uv);
    this.signQuad(c.s, mat(x, 0, z, 0, ang + Math.PI, 0), 0, 3.1, 0.06, w, h, uv);
    this.col.addCircle(x + ca * (-w / 2 + 0.3), z - sa * (-w / 2 + 0.3), 0.2, 3); this.col.addCircle(x + ca * (w / 2 - 0.3), z - sa * (w / 2 - 0.3), 0.2, 3);
  }
  // curved cloth canopy: striped barrel roof with a scalloped edge
  awning(P, w, d, y, rise, cols, near = true, stripes = 8) {
    for (let i = 0; i < stripes; i++) {
      const x0 = -w / 2 + w * i / stripes, sw = w / stripes; const at = (u, v) => { const p = v * 2 - 1, q = u * 2 - 1; const edge = Math.max(0, Math.abs(p) - 0.86) / 0.14; return new THREE.Vector3(x0 + sw * u, y + rise * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(p), 2.4)), 0.8) - edge * (0.05 + 0.13 * Math.sqrt(1 - q * q)) - 0.05 * Math.sin(Math.PI * v) * (1 - q * q), p * d / 2); };
      const g = gridGeo(near ? 6 : 2, near ? 18 : 8, at, new THREE.Vector3(x0 + sw / 2, y - 3, 0)); P(g, null, cols[i % cols.length]); P(flip(g.clone()).translate(0, -0.012, 0), null, cols[i % cols.length]);
    }
  }
  santraGeo(near) { // santra cart, origin on the ground
    const b = new Batch(), P = (g, m, col) => b.add(g, m, col);
    P(G.rbox, mat(0, 0.95, 0, 0, 0, 0, 2.6, 0.2, 1.4), '#8a5a35'); P(G.rbox, mat(0, 0.6, 0, 0, 0, 0, 2.4, 0.5, 1.2), '#a8733f');
    for (const wx of [-0.9, 0.9]) for (const wz of [-0.72, 0.72]) { P(near ? G.rim : G.rimLo, mat(wx, 0.38, wz), '#3a2a1e'); P(G.sph, mat(wx, 0.38, wz, 0, 0, 0, 0.15, 0.15, 0.16), '#c98a3a'); for (let i = 0; i < 4; i++) P(G.cylLo, mat(wx, 0.38, wz, 0, 0, i * Math.PI / 4, 0.035, 0.68, 0.035), '#a8733f'); }
    for (const px of [-1.2, 1.2]) for (const pz of [-0.6, 0.6]) P(near ? G.cyl : G.cylLo, mat(px, 1.95, pz, 0, 0, 0, 0.07, 2.1, 0.07), '#6b4a30');
    this.awning(P, 3.0, 1.95, 2.78, 0.36, ['#ff7a1a', '#ffffff'], near);
    let k = 0; for (let layer = 0; layer < 3; layer++) for (let ix = -3 + layer; ix <= 3 - layer; ix++) for (let iz = -1 + (layer > 1 ? 1 : 0); iz <= 1 - (layer > 1 ? 1 : 0); iz++) { P(near ? G.fruit : G.sphLo, mat(ix * 0.3, 1.2 + layer * 0.24, iz * 0.3 + (layer % 2) * 0.05, 0, 0, 0, 0.28), (k++ % 5) ? '#ff8a1f' : '#ffa53a'); }
    return b.build();
  }
  buildStalls() {
    const uv = this.signs.sign('Nagpur Oranges', 'नागपुरी संत्री · ₹40/kg', 'shop', ['#ff7a1a', '#fff', '#fff6c0']);
    this.stalls = [];
    for (const [x, z, a] of ORANGE_STALLS) {
      const c = this.chunk(x, z); const M = mat(x, 0, z, 0, a, 0); this.f.santra.add(M, { lift: 1.4 });
      this.signQuad(c.s, M, 0, 2.3, 0.62, 2.4, 0.6, uv); this.signQuad(c.s, M, 0, 2.3, -0.62, 2.4, 0.6, uv, Math.PI);
      this.col.addBox(x, z, 1.35, 0.75, -a, 2.6, 'stall'); this.stalls.push([x, z]);
    }
  }
  chaiGeo(near) {
    const b = new Batch(), P = (g, m, col) => b.add(g, m, col);
    P(G.rbox, mat(0, 0.55, 0, 0, 0, 0, 2.4, 1.1, 1.4), '#2f8f5b'); P(G.box, mat(0, 1.13, 0, 0, 0, 0, 2.5, 0.08, 1.5), '#e8dcc0');
    for (const px of [-1.15, 1.15]) for (const pz of [-0.65, 0.65]) P(G.cylLo, mat(px, 1.85, pz, 0, 0, 0, 0.07, 1.5, 0.07), '#6b4a30');
    this.awning(P, 2.9, 1.95, 2.52, 0.32, ['#c0392b', '#f3e3c3'], near);
    P(G.cyl, mat(-0.6, 1.35, 0, 0, 0, 0, 0.35, 0.4, 0.35), '#c9ced3'); P(G.cone, mat(-0.6, 1.62, 0, 0, 0, 0, 0.25, 0.15, 0.25), '#c9ced3'); P(G.cylLo, mat(-0.32, 1.4, 0, 0, 0, Math.PI / 2.6, 0.05, 0.25, 0.05), '#c9ced3');
    for (let i = 0; i < 5; i++) P(G.cylLo, mat(0.2 + i * 0.16, 1.22, 0.3, 0, 0, 0, 0.06, 0.1, 0.06), '#c98a3a');
    for (const bx of [-1.6, 1.8]) P(G.rbox, mat(bx, 0.25, 1.4, 0, 0, 0, 1.4, 0.12, 0.4), '#8a5a3a');
    return b.build();
  }
  buildChai() {
    const uv = this.signs.sign('Chai Tapri', 'चाय · कटिंग ₹10', 'shop', ['#2f6b3a', '#fff', '#ffe14d']);
    for (const [x, z, a] of CHAI) {
      const c = this.chunk(x, z); const M = mat(x, 0, z, 0, a, 0); this.f.chai.add(M, { lift: 1.4 });
      this.signQuad(c.s, M, 0, 2.05, 0.76, 2.4, 0.6, uv); this.signQuad(c.s, M, 0, 2.05, -0.76, 2.4, 0.6, uv, Math.PI);
      this.col.addBox(x, z, 1.25, 0.75, -a, 2.5, 'chai');
    }
    // police station (Sadar) and garage (Dharampeth)
    { const { x, z } = LANDMARKS.policeStn; const c = this.chunk(x, z); const P = (g, m, col) => c.p.add(g, m, col);
      const M = mat(x, 0, z), tint = new THREE.Color('#f1e6d0');
      c.b.add(wallGeo(22, 12, 0.5, 0, 9.6, 3.2), M, tint, { aoff: AO.res }); c.b.add(capGeo(22, 12, 0.5, 9.6), M, tint, { aoff: AO.plain });
      P(G.box, mat(x, 9.85, z, 0, 0, 0, 22.4, 0.5, 12.4), '#8b2e2e');
      P(G.box, mat(x, 3.3, z + 6.08, 0, 0, 0, 22, 0.45, 0.12), '#1d4fbf'); P(G.box, mat(x, 2.95, z + 6.08, 0, 0, 0, 22, 0.22, 0.12), '#d82a2a');
      P(G.box, mat(x, 3.9, z + 7.6, 0, 0, 0, 8, 0.4, 3.4), '#8b2e2e'); for (const px of [-3.6, 3.6]) P(G.cylLo, mat(x + px, 1.9, z + 9, 0, 0, 0, 0.4, 3.8, 0.4), '#ffffff');
      P(G.box, mat(x, 1.4, z + 6.1, 0, 0, 0, 3, 2.8, 0.2), '#5a3a22');
      P(G.cylLo, mat(x + 9, 4, z + 8, 0, 0, 0, 0.1, 8, 0.1), '#666'); P(G.box, mat(x + 9.8, 7.4, z + 8, 0, 0, 0, 1.6, 1, 0.04), '#ff8f2e'); P(G.box, mat(x + 9.8, 6.9, z + 8, 0, 0, 0, 1.6, 0.4, 0.05), '#2e8b3a');
      this.signQuad(c.s, null, x, 4.75, z + 9.32, 7.6, 1.9, this.signs.sign('Police Station · Sadar', 'पोलीस स्टेशन', 'area'));
      this.col.addBox(x, z, 11, 6, 0, 8, 'police'); }
    { const { x, z } = LANDMARKS.garage; const c = this.chunk(x, z); const P = (g, m, col) => c.p.add(g, m, col);
      P(new THREE.PlaneGeometry(16, 14).rotateX(-Math.PI / 2), mat(x, 0.045, z), '#6b6e74');
      for (const px of [-7.5, 7.5]) for (const pz of [-6, 6]) P(G.cylLo, mat(x + px, 2.6, z + pz, 0, 0, 0, 0.35, 5.2, 0.35), '#e0a21b');
      P(G.rbox, mat(x, 5.4, z, 0, 0, 0, 17, 0.5, 14), '#2b6fb3'); P(G.box, mat(x, 2.6, z - 6.8, 0, 0, 0, 16, 5.2, 0.3), '#d6d9dc');
      for (let i = 0; i < 5; i++) P(G.cylLo, mat(x - 6 + i * 0.5, 0.35, z - 5.8, Math.PI / 2, 0, 0, 0.7, 0.3, 0.7), '#24262a');
      P(G.rbox, mat(x + 5.5, 0.6, z - 5.5, 0, 0, 0, 2.2, 1.2, 0.9), '#c0392b');
      this.signQuad(c.s, null, x, 6.1, z + 7.05, 9, 2.25, this.signs.sign('Garage · Repair & Paint', 'गॅरेज', 'shop', ['#e0a21b', '#1a1a1a', '#1a1a1a']));
      this.signQuad(c.s, null, x, 6.1, z - 7.05, 9, 2.25, this.signs.sign('Garage · Repair & Paint', 'गॅरेज', 'shop', ['#e0a21b', '#1a1a1a', '#1a1a1a']), Math.PI);
      for (const px of [-7.5, 7.5]) for (const pz of [-6, 6]) this.col.addCircle(x + px, z + pz, 0.4, 5);
      this.col.addBox(x, z - 6.8, 8, 0.3, 0, 5); }
  }
  buildMarket() {
    const { x, z } = LANDMARKS.market; const c = this.chunk(x, z);
    c.p.add(new THREE.PlaneGeometry(40, 30).rotateX(-Math.PI / 2), mat(x, 0.04, z), '#d9c7a8');
    const cols = ['#ff7a1a', '#ffd23a', '#2f8f5b', '#e84a7f', '#2b6fb3'];
    for (const zz of [z - 8, z + 8]) for (let i = 0; i < 20; i++) c.p.add(new THREE.ConeGeometry(0.35, 0.6, 3), mat(x - 19 + i * 2, 4.2 - Math.sin(i / 19 * Math.PI) * 0.8, zz, Math.PI, 0, 0), cols[i % 5]);
    for (const xx of [x - 20, x - 10, x, x + 10, x + 20]) for (const zz of [z - 8, z + 8]) c.p.add(G.cylLo, mat(xx, 2.2, zz, 0, 0, 0, 0.12, 4.4, 0.12), '#6b4a30');
    for (let i = 0; i < 14; i++) c.p.add(G.rbox, mat(x - 16 + (i % 7) * 5, 0.3, z + (i < 7 ? -12 : 12), 0, i * 0.7, 0, 0.8, 0.5, 0.6), '#a8733f');
    this.signPost(x - 18, z - 14, 0, this.signs.sign('Santra Market', 'संत्रा मार्केट', 'area'), 5.2, 1.3);
  }
  // festive bulbs on hanging wires: between lamp posts, across the road and around the stalls
  buildStringLights() {
    // unit wire: z 0..1, sag 1; x is the wire radius. Vertical thickness comes from a second, crossed strip, so sag scaling cannot flatten it.
    const strip = n => { const b = new Batch(); for (const up of [0, 1]) b.add(gridGeo(n, 1, (u, v) => { const q = u * 2 - 1, w = v * 2 - 1; return new THREE.Vector3(up ? 0 : w, q * q - 1 + (up ? w * 0.014 : 0), u); }, new THREE.Vector3(up ? -1 : 0, up ? 0 : -9, 0.5))); const g = b.build(); g.deleteAttribute('color'); return g; };
    const wm = new THREE.MeshBasicMaterial({ color: 0x2a2622, side: THREE.DoubleSide }), bm = this.mat.bulb = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const bulb = near => { const b = new Batch(); b.add(new THREE.SphereGeometry(1, near ? 12 : 5, near ? 9 : 3), mat(0, -1.1, 0, 0, 0, 0, 1, 1.2, 1)); const g = b.build(); g.deleteAttribute('color'); return g; };
    const cap = new THREE.CylinderGeometry(0.42, 0.55, 0.7, 8).translate(0, 0.25, 0);
    this.f.wire = new Field(this.group, 'wire', [{ to: 60, meshes: [{ geo: strip(20), material: wm }] }, { to: 110, meshes: [{ geo: strip(8), material: wm }] }], { radius: 1, receive: false });
    this.f.bulb = new Field(this.group, 'bulb', [{ to: 28, meshes: [{ geo: bulb(true), material: bm, tint: true }, { geo: cap, material: wm }] }, { to: 170, meshes: [{ geo: bulb(false), material: bm, tint: true }] }], { radius: 0.3, receive: false });
    let n = 0; const cols = BULBS.map(c => new THREE.Color(c));
    const hang = (ax, ay, az, bx, by, bz, sag, gap = 1.1, size = 0.075) => {
      const L = Math.hypot(bx - ax, bz - az), ang = Math.atan2(bx - ax, bz - az), mid = this.col.pointBlocked((ax + bx) / 2, (az + bz) / 2, Math.min(ay, by) - sag); if (mid) return;
      const m = mat(ax, ay, az, 0, ang, 0, 0.014, sag, L); const e = m.elements; e[9] = by - ay; this.f.wire.add(m, { scale: L });
      const k = Math.max(2, Math.round(L / gap)); for (let i = 1; i < k; i++) { const u = i / k, q = u * 2 - 1; this.f.bulb.add(mat(ax + (bx - ax) * u, ay + (by - ay) * u + sag * (q * q - 1), az + (bz - az) * u, 0, 0, 0, size), { color: cols[n++ % cols.length] }); }
    };
    const festive = new Set(['Sitabuldi', 'Zero Mile', 'Santra Market', 'Dharampeth', 'Sadar']); const by = new Map(); const H = 6.35;
    for (const l of this.lampSpots) { const a = areaAt(l[0], l[1]); if (!a || !festive.has(a[0])) continue; const k = l[4].id + '/' + l[3]; if (!by.has(k)) by.set(k, []); by.get(k).push(l); }
    for (const [k, list] of by) for (let i = 0; i < list.length; i++) {
      const p = list[i], q = list[i + 1]; if (q && q[5] - p[5] < 40) hang(p[0], H, p[1], q[0], H, q[1], 1.5); // along the footpath
      if (p[3] === 1) { const o = (by.get(p[4].id + '/-1') || []).find(o => o[5] === p[5]); if (o) hang(p[0], H, p[1], o[0], H, o[1], 0.9); } // across the road
    }
    const mk = LANDMARKS.market; for (const dz of [-8, 8]) { hang(mk.x - 20, 4.4, mk.z + dz, mk.x, 4.4, mk.z + dz, 0.7, 0.9); hang(mk.x, 4.4, mk.z + dz, mk.x + 20, 4.4, mk.z + dz, 0.7, 0.9); } for (let i = -20; i <= 20; i += 10) hang(mk.x + i, 4.4, mk.z - 8, mk.x + i, 4.4, mk.z + 8, 0.8, 0.9); // canopy of lights over the santra market
    for (const [list, w, d, y] of [[ORANGE_STALLS, 1.5, 0.98, 2.74], [CHAI, 1.45, 0.98, 2.48]]) for (const [x, z, a] of list) { const M = mat(x, 0, z, 0, a, 0), v = (lx, lz) => new THREE.Vector3(lx, y, lz).applyMatrix4(M); for (const s of [-1, 1]) { const p = v(-w, s * d), m = v(0, s * d), q = v(w, s * d); for (const [i, j] of [[p, m], [m, q]]) { const L = Math.hypot(j.x - i.x, j.z - i.z); const mm = mat(i.x, y, i.z, 0, Math.atan2(j.x - i.x, j.z - i.z), 0, 0.008, 0.16, L); this.f.wire.add(mm, { scale: L }); for (let t = 1; t < 6; t++) { const u = t / 6, g = u * 2 - 1; this.f.bulb.add(mat(i.x + (j.x - i.x) * u, y + 0.16 * (g * g - 1), i.z + (j.z - i.z) * u, 0, 0, 0, 0.038), { color: cols[n++ % cols.length] }); } } } }
  }
  buildMetro() {
    // elevated viaduct on pillars along Wardha Road and Kamptee Road (Orange Line feel)
    const nodes = Object.values(NODES); this.metroLines = [];
    for (const [[ax, az], [bx, bz]] of METRO) {
      const L = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / L, dz = (bz - az) / L, ang = Math.atan2(dx, dz);
      this.metroLines.push({ ax, az, bx, bz, L, dx, dz, ang });
      for (let t = 0; t <= L; t += 28) {
        const x = ax + dx * t, z = az + dz * t; if (nodes.some(([nx, nz]) => Math.hypot(nx - x, nz - z) < 14)) continue;
        const c = this.chunk(x, z).p;
        c.add(G.cyl, mat(x, 4.6, z, 0, 0, 0, 1.5, 9.2, 1.5), '#e7e1d6'); c.add(G.rbox, mat(x, 9.4, z, 0, ang, 0, 6.5, 1.0, 2.2), '#e7e1d6');
        this.col.addCircle(x, z, 0.85, 9, 'pillar');
      }
      for (let t = 0; t < L; t += 30) { // deck pieces
        const len = Math.min(30, L - t); const x = ax + dx * (t + len / 2), z = az + dz * (t + len / 2); const c = this.chunk(x, z).p;
        c.add(G.box, mat(x, 10.4, z, 0, ang, 0, 7, 1.0, len + 0.05), '#d9d2c4');
        c.add(G.box, mat(x, 11.2, z, 0, ang, 0, 0.3, 0.8, len + 0.05).premultiply(new THREE.Matrix4()).multiply(mat(0, 0, 0)), '#ff7a1a');
        for (const sx of [-3.4, 3.4]) c.add(G.box, mat(x + Math.cos(ang) * sx, 11.3, z - Math.sin(ang) * sx, 0, ang, 0, 0.2, 0.9, len + 0.05), '#cfc7b8');
      }
    }
    for (const [x, z, en, dev] of METRO_STATIONS) {
      const line = this.metroLines.find(l => Math.abs((x - l.ax) * l.dz - (z - l.az) * l.dx) < 1); const ang = line ? line.ang : 0;
      const c = this.chunk(x, z); const M = mat(x, 0, z, 0, ang, 0); const P = (g, m, col) => c.p.add(g, m ? M.clone().multiply(m) : M, col);
      P(G.rbox, mat(0, 10.4, 0, 0, 0, 0, 22, 1.4, 44), '#e7e1d6'); P(G.rbox, mat(0, 16, 0, 0, 0, 0, 24, 0.6, 46), '#ff7a1a'); P(G.rbox, mat(0, 15.4, 0, 0, 0, 0, 23, 0.6, 45), '#1f8a8a');
      for (const sx of [-10.5, 10.5]) for (const sz of [-20, 0, 20]) P(G.cylLo, mat(sx, 13, sz, 0, 0, 0, 0.5, 5, 0.5), '#9aa1a8');
      for (const sx of [-12.5, 12.5]) for (const sz of [-12, 12]) { P(G.cyl, mat(sx, 5, sz, 0, 0, 0, 1.6, 10, 1.6), '#e7e1d6'); this.col.addCircle(...[x + Math.cos(ang) * sx + Math.sin(ang) * sz, z - Math.sin(ang) * sx + Math.cos(ang) * sz], 0.9, 10); }
      const uv = this.signs.sign(en, dev, 'shop', ['#1f8a8a', '#fff', '#ffe14d']);
      this.signQuad(c.s, M, 11.2, 12.6, 0, 9, 2.25, uv, Math.PI / 2); this.signQuad(c.s, M, -11.2, 12.6, 0, 9, 2.25, uv, -Math.PI / 2);
    }
    // a metro train shuttling on the Wardha Road line
    const L0 = this.metroLines[0]; const tb = new Batch();
    for (let i = 0; i < 3; i++) { const z0 = (i - 1) * 16.5; tb.add(new RoundedBoxGeometry(3.0, 3.4, 16, 2, 0.6), mat(0, 0, z0), '#f4f6f6'); tb.add(new THREE.BoxGeometry(3.04, 1.0, 14.5), mat(0, 0.35, z0), '#25403f'); tb.add(new THREE.BoxGeometry(3.06, 0.35, 15.6), mat(0, -0.75, z0), '#ff7a1a'); tb.add(new THREE.BoxGeometry(3.06, 0.2, 15.6), mat(0, -1.05, z0), '#1f8a8a'); }
    const train = new THREE.Mesh(tb.build(), this.mat.props); train.castShadow = true; train.name = 'metroTrain'; this.group.add(train);
    this.anims.push(t => { const u = (Math.sin(t * 0.045) * 0.5 + 0.5) * (L0.L - 40) + 20; train.position.set(L0.ax + L0.dx * u + Math.cos(L0.ang) * 1.6, 12.8, L0.az + L0.dz * u - Math.sin(L0.ang) * 1.6); train.rotation.y = L0.ang; });
  }
  update(t, camera, sunDir, detail) { for (const f of this.anims) f(t); if (camera) { setView(camera, sunDir, detail); for (const k in this.f) this.f[k].update(); } }
}
let _horse;
function HORSE() {
  if (_horse) return _horse; const b = new Batch();
  b.add(new THREE.CapsuleGeometry(0.42, 1.1, 4, 10), mat(0, 1.25, 0, Math.PI / 2, 0, 0, 1, 1, 0.95));
  b.add(new THREE.CapsuleGeometry(0.22, 0.75, 3, 8), mat(0, 1.85, 0.75, -0.75, 0, 0));
  b.add(new THREE.CapsuleGeometry(0.17, 0.45, 3, 8), mat(0, 2.2, 1.12, 0.55, 0, 0)); 
  for (const sx of [-0.06, 0.06]) b.add(new THREE.ConeGeometry(0.06, 0.18, 5), mat(sx, 2.45, 0.98, -0.2, 0, 0));
  for (const [lx, lz, rx] of [[0.2, 0.55, -0.5], [-0.2, 0.62, -0.1], [0.2, -0.6, 0.15], [-0.2, -0.6, -0.15]]) b.add(new THREE.CapsuleGeometry(0.09, 0.85, 3, 6), mat(lx, 0.55 + Math.abs(rx) * 0.1, lz, rx, 0, 0));
  b.add(new THREE.CapsuleGeometry(0.06, 0.6, 2, 6), mat(0, 1.1, -0.95, 0.5, 0, 0));
  b.add(new THREE.BoxGeometry(0.08, 0.5, 0.6), mat(0, 2.05, 0.7, -0.75, 0, 0));
  _horse = b.build(); _horse.deleteAttribute('color'); return _horse;
}
