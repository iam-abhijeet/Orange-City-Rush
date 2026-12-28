// Hand-painted surface textures (all drawn in code, nothing to download) and the materials that map them.
import * as THREE from 'three';
import { rng, TAU } from './util.js';
import { addGloss } from './gloss.js';
import { SKY } from './sky.js';
import { mirrored } from './mirror.js';
import { HOT_READ, HOT_ADD } from './lights.js';

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function finish(t, aniso = 2) { t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; }
// draw something near an edge again on the opposite side, so the texture repeats without a seam
function wrap(g, W, H, x, y, r, fn, wx = true) {
  for (const ox of wx ? [0, W, -W] : [0]) for (const oy of [0, H, -H]) { const X = x + ox, Y = y + oy; if (X + r < 0 || X - r > W || Y + r < 0 || Y - r > H) continue; g.save(); g.translate(X, Y); fn(g); g.restore(); }
}
function blob(g, r, R, sy = 1) { g.beginPath(); const n = 34, k = R() * 6, a0 = 0.72 + R() * 0.1; for (let i = 0; i <= n; i++) { const a = i / n * TAU, q = r * (a0 + 0.16 * Math.sin(a * 3 + k) + 0.12 * Math.sin(a * 5 + k * 2)); g.lineTo(Math.cos(a) * q, Math.sin(a) * q * sy); } g.closePath(); }
function soft(g, r, col, sy = 1) { g.scale(1, sy); const gr = g.createRadialGradient(0, 0, 0, 0, 0, r); gr.addColorStop(0, col + '1)'); gr.addColorStop(1, col + '0)'); g.fillStyle = gr; g.fillRect(-r, -r, r * 2, r * 2); }
// a wandering crack with side branches, as a list of polylines around the origin
function crackPath(R, len, ang, step = 12, branch = 0.13, depth = 0) {
  const out = [], pts = [[0, 0]]; let x = 0, y = 0, a = ang; for (let l = 0; l < len; l += step) { a += (R() - 0.5) * 1.1; a += (ang - a) * 0.18; x += Math.cos(a) * step; y += Math.sin(a) * step; pts.push([x, y]); if (depth < 2 && R() < branch) for (const p of crackPath(R, len * (0.15 + R() * 0.25), a + (R() < 0.5 ? -1 : 1) * (0.6 + R() * 0.7), step * 0.8, branch, depth + 1)) out.push({ w: p.w * 0.6, pts: p.pts.map(q => [q[0] + x, q[1] + y]) }); }
  out.push({ w: 1, pts }); return out;
}
function stroke(g, paths, w, dark, light) { g.lineJoin = g.lineCap = 'round'; for (const [col, k, o] of [[light, 2.1, 1.4], [dark, 1, 0]]) for (const p of paths) { g.strokeStyle = col; g.lineWidth = Math.max(0.8, w * p.w * k); g.beginPath(); p.pts.forEach((q, i) => i ? g.lineTo(q[0] + o, q[1] + o) : g.moveTo(q[0] + o, q[1] + o)); g.stroke(); } }

// ---------------- normal maps ----------------
// Each surface is painted twice: once in colour, once as a height picture (mid grey = level, darker = deeper). Slopes are read from the heights here.
function heightCanvas(W, H) { const c = canvas(W, H), h = c.getContext('2d'); h.fillStyle = '#a0a0a0'; h.fillRect(0, 0, W, H); return h; }
function cut(h, paths, w, deep = 1) { h.lineJoin = h.lineCap = 'round'; for (const [k, a] of [[2.6, 0.22], [1.3, 0.5]]) for (const p of paths) { h.strokeStyle = `rgba(0,0,0,${a * deep * 0.8})`; h.lineWidth = Math.max(1.6, w * p.w * k); h.beginPath(); p.pts.forEach((q, i) => i ? h.lineTo(q[0], q[1]) : h.moveTo(q[0], q[1])); h.stroke(); } }
// slope along u in red, along v in green (0.5 = flat), roughness in blue (0 = mirror, 1 = matt) when given; rgb = true makes an ordinary normal map for three's own materials
export function normalFrom(src, power, { rgb = false, soften = 1, rough = null } = {}) {
  const { width: W, height: H } = src.canvas, px = src.getImageData(0, 0, W, H).data; let h = new Float32Array(W * H), t = new Float32Array(W * H); for (let i = 0; i < h.length; i++) h[i] = px[i * 4];
  for (let n = 0; n < soften; n++) { // small blur, so edges become bevels
    for (let y = 0; y < H; y++) for (let x = 0, o = y * W; x < W; x++) t[o + x] = (h[o + (x + W - 1) % W] + 2 * h[o + x] + h[o + (x + 1) % W]) / 4;
    for (let y = 0; y < H; y++) { const a = (y + H - 1) % H * W, b = y * W, c = (y + 1) % H * W; for (let x = 0; x < W; x++) h[b + x] = (t[a + x] + 2 * t[b + x] + t[c + x]) / 4; } }
  const q = rough && rough.getImageData(0, 0, W, H).data, N = rgb || q ? 4 : 2, d = new Uint8Array(W * H * N), k = power / 255;
  for (let y = 0; y < H; y++) { const a = (y + H - 1) % H * W, b = y * W, c = (y + 1) % H * W; for (let x = 0; x < W; x++) { // rows are flipped: v runs up the picture
    let sx = (h[b + (x + 1) % W] - h[b + (x + W - 1) % W]) * k, sy = (h[a + x] - h[c + x]) * k; const o = ((H - 1 - y) * W + x) * N;
    if (rgb) { const l = 1 / Math.hypot(sx, sy, 1); d[o] = 127.5 - sx * l * 127.5; d[o + 1] = 127.5 - sy * l * 127.5; d[o + 2] = 127.5 + l * 127.5; d[o + 3] = 255; }
    else { const l = 1 / Math.max(1, Math.hypot(sx, sy)); d[o] = 128 + sx * l * 127; d[o + 1] = 128 + sy * l * 127; if (q) { d[o + 2] = q[(b + x) * 4]; d[o + 3] = 255; } } } }
  const m = new THREE.DataTexture(d, W, H, N === 4 ? THREE.RGBAFormat : THREE.RGFormat); m.wrapS = m.wrapT = THREE.RepeatWrapping; m.generateMipmaps = true; m.minFilter = THREE.LinearMipmapLinearFilter; m.magFilter = THREE.LinearFilter; m.anisotropy = 2; m.needsUpdate = true; return m;
}

// ---------------- roughness maps ----------------
function roughCanvas(W, H, v) { const c = canvas(W, H), q = c.getContext('2d'); q.fillStyle = grey(v); q.fillRect(0, 0, W, H); return q; }
const grey = (v, a = 1) => `rgba(${v * 255 | 0},${v * 255 | 0},${v * 255 | 0},${a})`;
function softGrey(q, r, v, sy) { q.save(); q.scale(1, sy); const gr = q.createRadialGradient(0, 0, 0, 0, 0, r); gr.addColorStop(0, grey(v)); gr.addColorStop(0.6, grey(v, 0.8)); gr.addColorStop(1, grey(v, 0)); q.fillStyle = gr; q.fillRect(-r, -r, 2 * r, 2 * r); q.restore(); }
const RAGGED = [[2, 0.16], [3, 0.12], [5, 0.07], [9, 0.035], [16, 0.018]];
function ragged(g, r, seed, sy, amp = 1) { const Q = rng(seed), p = RAGGED.map(([n, m]) => [n, Q() * TAU, m * amp]); g.beginPath(); for (let i = 0; i < 90; i++) { const a = i / 90 * TAU; let k = 0.92; for (const [n, o, m] of p) k += m * Math.sin(a * n + o); g.lineTo(Math.cos(a) * r * k, Math.sin(a) * r * k * sy); } g.closePath(); }
// rain water lying on the tar: dark damp edge, then a flat mirror
function puddle(g, h, q, W, H, x, y, r, seed, sy, wx) {
  wrap(g, W, H, x, y, r * 1.5, g => { for (let i = 0; i < 5; i++) { ragged(g, r * (1.2 - i * 0.05), seed, sy); g.fillStyle = 'rgba(20,18,17,.16)'; g.fill(); } }, wx);
  wrap(h, W, H, x, y, r * 1.5, h => { ragged(h, r, seed, sy); h.fillStyle = '#909090'; h.fill(); }, wx);
  wrap(q, W, H, x, y, r * 1.5, q => { for (const [k, v] of [[1.22, 0.62], [1.12, 0.48], [1.04, 0.34], [1, 0.03]]) { ragged(q, r * k, seed, sy); q.fillStyle = grey(v, k === 1 ? 1 : 0.7); q.fill(); } }, wx);
}

// ---------------- asphalt ----------------
let _grain;
function grain() { // stone chips in tar, seamless 256 px tile
  if (_grain) return _grain; const S = 256, c = canvas(S, S), g = c.getContext('2d'), id = g.createImageData(S, S), R = rng(31);
  for (let i = 0; i < S * S; i++) { const v = 94 + (R() + R() - 1) * 24; id.data[i * 4] = v; id.data[i * 4 + 1] = v; id.data[i * 4 + 2] = v + 3; id.data[i * 4 + 3] = 255; } g.putImageData(id, 0, 0);
  for (let i = 0; i < 2600; i++) { const v = R() < 0.5 ? 112 + R() * 46 : 44 + R() * 22, r = 0.7 + R() * 1.5; wrap(g, S, S, R() * S, R() * S, 3, g => { g.rotate(R() * 3); g.fillStyle = `rgba(${v | 0},${v | 0},${v + 2 | 0},.6)`; g.beginPath(); g.ellipse(0, 0, r, r * 0.7, 0, 0, TAU); g.fill(); }); }
  return _grain = c;
}
function asphaltBase(g, h, q, W, H, R, wx, n) { // tar, stains, patches, cracks; h = the same shapes as heights, q = as roughness
  g.fillStyle = g.createPattern(grain(), 'repeat'); g.fillRect(0, 0, W, H);
  h.globalAlpha = 0.1; h.fillStyle = h.createPattern(grain(), 'repeat'); h.fillRect(0, 0, W, H); h.globalAlpha = 1;
  for (let i = 0; i < 26 * n; i++) { const r = 60 + R() * 170, d = R() < 0.55; wrap(g, W, H, R() * W, R() * H, r, g => { g.globalAlpha = 0.3; soft(g, r, d ? 'rgba(28,28,32,' : 'rgba(160,152,138,', 0.6 + R() * 0.3); }, wx); }
  for (let i = 0; i < 7 * n; i++) { // repair patches with a tar edge
    const x = (0.1 + R() * 0.8) * W, y = R() * H, w = 60 + R() * 130, l = 70 + R() * 150, a = (R() - 0.5) * 0.12, dark = R() < 0.65; const k = R() * 6;
    const outline = g => { g.rotate(a); g.beginPath(); for (let j = 0; j <= 40; j++) { const t = j / 40 * TAU, e = Math.pow(Math.abs(Math.cos(t)), 0.35) * Math.sign(Math.cos(t)), f = Math.pow(Math.abs(Math.sin(t)), 0.35) * Math.sign(Math.sin(t)), q = 1 + 0.03 * Math.sin(t * 7 + k); g.lineTo(e * w / 2 * q, f * l / 2 * q); } g.closePath(); };
    wrap(g, W, H, x, y, 200, g => { outline(g); g.fillStyle = dark ? 'rgba(30,30,34,.5)' : 'rgba(142,138,130,.3)'; g.fill(); g.strokeStyle = 'rgba(18,18,20,.55)'; g.lineWidth = 5; g.stroke(); }, wx);
    wrap(h, W, H, x, y, 200, h => { outline(h); h.fillStyle = dark ? 'rgba(255,255,255,.2)' : 'rgba(0,0,0,.16)'; h.fill(); h.strokeStyle = 'rgba(0,0,0,.3)'; h.lineWidth = 4; h.stroke(); }, wx); wrap(q, W, H, x, y, 200, q => { outline(q); q.fillStyle = grey(dark ? 0.6 : 0.85); q.fill(); }, wx); // newer patches stand proud, older ones have sunk
  }
  for (let i = 0; i < 5 * n; i++) { // crazed "crocodile skin" areas
    const cx = R() * W, cy = R() * H, rad = 70 + R() * 90, q = 22, paths = []; const J = {}; const jit = (a, b) => J[a + ',' + b] || (J[a + ',' + b] = [(a + (R() - 0.5) * 0.75) * q, (b + (R() - 0.5) * 0.75) * q]);
    const m = Math.ceil(rad / q); for (let a = -m; a <= m; a++) for (let b = -m; b <= m; b++) { const p = jit(a, b); if (Math.hypot(...p) > rad * (0.75 + R() * 0.3)) continue; for (const o of [jit(a + 1, b), jit(a, b + 1)]) if (R() < 0.86) paths.push({ w: 0.6 + R() * 0.6, pts: [p, [(p[0] + o[0]) / 2 + (R() - 0.5) * 5, (p[1] + o[1]) / 2 + (R() - 0.5) * 5], o] }); }
    wrap(g, W, H, cx, cy, rad + 30, g => { g.save(); g.globalAlpha = 0.4; soft(g, rad, 'rgba(25,25,28,'); g.restore(); stroke(g, paths, 2, 'rgba(16,16,18,.85)', 'rgba(170,165,155,.22)'); }, wx);
    wrap(h, W, H, cx, cy, rad + 30, h => { h.save(); h.globalAlpha = 0.3; soft(h, rad, 'rgba(0,0,0,'); h.restore(); cut(h, paths, 2, 0.8); }, wx);
  }
  for (let i = 0; i < 9 * n; i++) { const len = 150 + R() * 480, ang = R() < 0.6 ? Math.PI / 2 + (R() - 0.5) * 0.7 : (R() - 0.5) * 0.9; const p = crackPath(R, len, ang), x = R() * W, y = R() * H; let w; wrap(g, W, H, x, y, len * 1.2, g => stroke(g, p, w = 2.2 + R() * 1.6, 'rgba(14,14,16,.9)', 'rgba(176,170,158,.28)'), wx); wrap(h, W, H, x, y, len * 1.2, h => cut(h, p, w), wx); }
}
// a broken hole: crumbling rim, sloping sides, loose gravel and mud at the bottom
function pothole(g, h, q, W, H, x, y, r, seed, wx) {
  const sy = 0.7 + (seed % 5) * 0.09, rim = (g, k, o = 0) => { const Q = rng(seed + o), p = [2, 3, 5, 9, 16].map((n, i) => [n, Q() * TAU, [0.09, 0.07, 0.045, 0.03, 0.018][i]]); g.beginPath(); for (let i = 0; i < 90; i++) { const a = i / 90 * TAU; let q = 0.95; for (const [n, o, m] of p) q += m * Math.sin(a * n + o); q *= r * k; g.lineTo(Math.cos(a) * q, Math.sin(a) * q * sy); } g.closePath(); };
  const stones = (g, fn) => { const Q = rng(seed + 1); for (let i = 0; i < r * 5; i++) { const a = Q() * TAU, d = Math.sqrt(Q()) * r * (i % 9 ? 0.88 : 1.35), q = 1 + Q() * Q() * r * 0.09, v = Q(), t = Q() * 3; g.save(); g.translate(Math.cos(a) * d, Math.sin(a) * d * sy); g.rotate(t); fn(g, q, v); g.restore(); } };
  wrap(g, W, H, x, y, r * 2, g => {
    g.save(); g.globalAlpha = 0.5; soft(g, r * 1.7, 'rgba(120,102,80,', sy); g.restore(); // crumbled dust round the hole
    for (const [k, o, col] of [[1.03, 0, '#33302d'], [0.95, 5, '#1f1c1a'], [0.88, 6, '#3a322a'], [0.8, 7, '#574a3a'], [0.66, 8, '#66573f']]) { rim(g, k, o); g.fillStyle = col; g.fill(); } // broken layers of tar, dark under the lip g.save(); g.globalAlpha = 0.55; soft(g, r * 0.6, 'rgba(44,35,26,', sy); g.restore();
    stones(g, (g, q, v) => { const c = 74 + v * 44 | 0; g.fillStyle = `rgb(${c},${c * 0.93 | 0},${c * 0.82 | 0})`; g.beginPath(); g.ellipse(0, 0, q, q * 0.75, 0, 0, TAU); g.fill(); });
  }, wx);
  wrap(h, W, H, x, y, r * 2, h => {
    for (let i = 0; i < 30; i++) { rim(h, 1.05 - 0.55 * (i / 30) ** 1.6); h.fillStyle = 'rgba(0,0,0,.09)'; h.fill(); }
    stones(h, (h, q, v) => { h.fillStyle = `rgba(255,255,255,${0.1 + v * 0.1})`; h.beginPath(); h.ellipse(0, 0, q, q * 0.75, 0, 0, TAU); h.fill(); });
  }, wx);
  wrap(q, W, H, x, y, r * 2, q => { rim(q, 1.05); q.fillStyle = grey(0.95); q.fill(); }, wx);
  if (r > 40) puddle(g, h, q, W, H, x, y, r * 0.66, seed + 40, sy, wx); // rain collects in the big ones
}
function wearMask(g, W, H, R, n, rmax) { g.save(); g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < n; i++) { const r = 1 + Math.pow(R(), 3) * rmax; g.fillStyle = `rgba(0,0,0,${0.35 + R() * 0.65})`; wrap(g, W, H, R() * W, R() * H, r * 1.3, g => { blob(g, r, R, 0.5 + R()); g.fill(); }, false); } g.restore(); }
// one road width across, 28 m along: worn lane paint, wheel tracks, oil drips, dusty edges
export function roadMap() {
  const W = 1024, H = 2048, c = canvas(W, H), g = c.getContext('2d'), h = heightCanvas(W, H), q = roughCanvas(W, H, 0.76), R = rng(3); asphaltBase(g, h, q, W, H, R, false, 1.5);
  for (const x of [0.17, 0.37, 0.63, 0.83]) { const gq = q.createLinearGradient((x - 0.06) * W, 0, (x + 0.06) * W, 0); gq.addColorStop(0, grey(0.55, 0)); gq.addColorStop(0.5, grey(0.55, 0.7)); gq.addColorStop(1, grey(0.55, 0)); q.fillStyle = gq; q.fillRect((x - 0.06) * W, 0, 0.12 * W, H); /* tyres polish the tar */ const gr = g.createLinearGradient((x - 0.06) * W, 0, (x + 0.06) * W, 0); gr.addColorStop(0, 'rgba(24,24,27,0)'); gr.addColorStop(0.5, 'rgba(24,24,27,.3)'); gr.addColorStop(1, 'rgba(24,24,27,0)'); g.fillStyle = gr; g.fillRect((x - 0.06) * W, 0, 0.12 * W, H); }
  for (let i = 0; i < 34; i++) { const x = (R() < 0.5 ? 0.27 : 0.73) * W + (R() - 0.5) * 60, r = 4 + R() * 22; wrap(g, W, H, x, R() * H, r, g => { g.fillStyle = `rgba(12,12,15,${0.25 + R() * 0.3})`; blob(g, r, R); g.fill(); }, false); }
  for (const s of [0, 1]) { const gr = g.createLinearGradient(s * W, 0, s ? W - 110 : 110, 0); gr.addColorStop(0, 'rgba(160,136,100,.75)'); gr.addColorStop(1, 'rgba(160,136,100,0)'); g.fillStyle = gr; g.fillRect(s ? W - 110 : 0, 0, 110, H); }
  for (let i = 0; i < 500; i++) { const s = R() < 0.5, x = Math.pow(R(), 2) * 90; g.fillStyle = `rgba(${150 + R() * 50 | 0},${125 + R() * 40 | 0},${90 + R() * 30 | 0},.5)`; g.beginPath(); g.arc(s ? x : W - x, R() * H, 0.8 + R() * 2.4, 0, TAU); g.fill(); }
  const p = canvas(W, H), k = p.getContext('2d'); k.fillStyle = '#ece8dc'; k.fillRect(42, 0, 22, H); k.fillRect(W - 64, 0, 22, H); // lane paint on its own layer, then chipped
  k.fillStyle = '#eebf35'; for (let i = 0; i < 4; i++) { k.beginPath(); k.roundRect ? k.roundRect(W / 2 - 15, i * 512 + 60, 30, 392, 6) : k.rect(W / 2 - 15, i * 512 + 60, 30, 392); k.fill(); }
  wearMask(k, W, H, R, 5200, 17); g.globalAlpha = 0.93; g.drawImage(p, 0, 0); g.globalAlpha = 1;
  const late = [0, 1, 2, 3, 4].map(() => [R() * W, R() * H, crackPath(R, 300 + R() * 300, (R() - 0.5) * 0.8)]); for (const [x, y, q] of late) wrap(g, W, H, x, y, 700, g => stroke(g, q, 2.4, 'rgba(14,14,16,.85)', 'rgba(176,170,158,.22)'), false), wrap(h, W, H, x, y, 700, h => cut(h, q, 2.4), false);
  for (const [x, y, r, k] of [[0.2, 0.13, 78, 3], [0.31, 0.165, 32, 9], [0.67, 0.36, 92, 16], [0.12, 0.52, 58, 22], [0.4, 0.68, 46, 31], [0.84, 0.83, 74, 44], [0.74, 0.87, 28, 57]]) pothole(g, h, q, W, H, x * W, y * H, r, k, false);
  for (const [x, y, r, k, sy] of [[0.13, 0.3, 62, 5, 2.1], [0.9, 0.22, 48, 12, 2.6], [0.7, 0.58, 92, 19, 0.9], [0.3, 0.84, 74, 27, 1.3], [0.88, 0.67, 40, 33, 2.2]]) puddle(g, h, q, W, H, x * W, y * H, r, k, sy, false); // wheel ruts and road edge
  for (const s of [0, 1]) { const gr = q.createLinearGradient(s * W, 0, s ? W - 80 : 80, 0); gr.addColorStop(0, grey(1, 0.6)); gr.addColorStop(1, grey(1, 0)); q.fillStyle = gr; q.fillRect(s ? W - 80 : 0, 0, 80, H); } // dust never shines
  return { map: finish(new THREE.CanvasTexture(c), 8), normal: normalFrom(h, 20, { rough: q }) };
}
export function junctionMap() { const S = 1024, c = canvas(S, S), g = c.getContext('2d'), h = heightCanvas(S, S), q = roughCanvas(S, S, 0.76); asphaltBase(g, h, q, S, S, rng(13), true, 0.75); pothole(g, h, q, S, S, 300, 640, 88, 71, true); pothole(g, h, q, S, S, 780, 210, 56, 83, true); puddle(g, h, q, S, S, 620, 760, 96, 6, 0.7, true); puddle(g, h, q, S, S, 120, 180, 66, 14, 0.8, true); return { map: finish(new THREE.CanvasTexture(c), 8), normal: normalFrom(h, 20, { rough: q }) }; }

// ---------------- old painted walls ----------------
// rgb = what shows through the paint, alpha = how much of it shows. Covers 4 bays x 4 floors.
export function wallAgeMap() {
  const S = 1024, R = rng(41), c = canvas(S, S), g = c.getContext('2d'), m = canvas(S, S), k = m.getContext('2d'); g.fillStyle = '#b9aa94'; g.fillRect(0, 0, S, S); k.fillStyle = '#000'; k.fillRect(0, 0, S, S);
  for (let i = 0; i < 5000; i++) { const v = R() < 0.5; g.fillStyle = v ? 'rgba(214,202,182,.35)' : 'rgba(128,112,92,.35)'; g.fillRect(R() * S, R() * S, 1 + R() * 3, 1 + R() * 3); }
  const both = (x, y, r, a, b) => { wrap(g, S, S, x, y, r, a); wrap(k, S, S, x, y, r, b); };
  for (let i = 0; i < 40; i++) { const r = 50 + R() * 130, a = 0.1 + R() * 0.22, col = R() < 0.7 ? 'rgba(96,82,66,' : 'rgba(236,226,206,'; const sy = 0.6 + R() * 0.8; both(R() * S, R() * S, r * 1.5, g => { g.save(); soft(g, r, col, sy); g.restore(); }, k => { k.save(); k.globalAlpha = a; soft(k, r, 'rgba(255,255,255,', sy); k.restore(); }); } // damp and sun-bleached clouds
  for (let i = 0; i < 74; i++) { const x = R() * S, y = R() * S, l = 80 + R() * 300, w = 3 + R() * 13, a = 0.18 + R() * 0.3; both(x, y, l, g => { g.fillStyle = 'rgba(66,56,46,.9)'; g.fillRect(-w / 2, 0, w, l); }, k => { const gr = k.createLinearGradient(0, 0, 0, l); gr.addColorStop(0, `rgba(255,255,255,${a})`); gr.addColorStop(1, 'rgba(255,255,255,0)'); k.fillStyle = gr; k.beginPath(); k.moveTo(-w / 2, 0); k.lineTo(w / 2, 0); k.lineTo(w * 0.2, l); k.lineTo(-w * 0.2, l); k.fill(); }); } // rain streaks
  for (let i = 0; i < 12; i++) { // peeled paint: plaster below, bricks where it is deepest
    const r = 14 + Math.pow(R(), 2) * 74, x = R() * S, y = R() * S, sy = 0.6 + R() * 0.7, seed = i * 77 + 5, brick = r > 38;
    both(x, y, r * 1.4, g => { blob(g, r, rng(seed), sy); g.fillStyle = '#c4b59c'; g.fill(); g.strokeStyle = 'rgba(90,76,60,.75)'; g.lineWidth = 2.5; g.stroke(); if (brick) { g.save(); g.scale(0.68, 0.68); blob(g, r, rng(seed + 1), sy); g.restore(); g.save(); g.clip(); g.fillStyle = '#9a8a76'; g.fillRect(-r, -r, 2 * r, 2 * r); const Q = rng(seed); for (let b = -8; b < 8; b++) for (let a = -5; a < 5; a++) { const v = Q() * 34; g.fillStyle = `rgb(${158 + v | 0},${84 + v * 0.7 | 0},${60 + v * 0.5 | 0})`; g.fillRect(a * 23 + (b & 1 ? 11 : 0), b * 10, 21, 8); } g.restore(); } }, k => { blob(k, r, rng(seed), sy); k.fillStyle = '#e8e8e8'; k.fill(); });
  }
  for (let i = 0; i < 150; i++) { const r = 2 + R() * 6, seed = i * 13; both(R() * S, R() * S, 12, g => { blob(g, r, rng(seed)); g.fillStyle = '#cbbda6'; g.fill(); }, k => { blob(k, r, rng(seed)); k.fillStyle = 'rgba(255,255,255,.75)'; k.fill(); }); } // chips
  for (let i = 0; i < 8; i++) { const l = 120 + R() * 260, p = crackPath(R, l, R() * TAU, 11, 0.1); both(R() * S, R() * S, l * 1.2, g => stroke(g, p, 2, '#4a3f34', '#4a3f34'), k => stroke(k, p, 1.9, 'rgba(255,255,255,.8)', 'rgba(255,255,255,0)')); }
  const a = g.getImageData(0, 0, S, S).data, b = k.getImageData(0, 0, S, S).data, d = new Uint8Array(S * S * 4); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = (y * S + x) * 4, o = ((S - 1 - y) * S + x) * 4; d[o] = a[i]; d[o + 1] = a[i + 1]; d[o + 2] = a[i + 2]; d[o + 3] = b[i]; }
  for (let i = 0; i < b.length; i += 4) b[i] = 200 - Math.max(0, Math.min(1, (b[i] - 140) / 60)) * 130; k.putImageData(new ImageData(b, S, S), 0, 0); // only peeled paint, chips and cracks have depth, stains do not
  return { map: finish(new THREE.DataTexture(d, S, S, THREE.RGBAFormat), 2), normal: normalFrom(k, 3.5) };
}

// ---------------- footpath, grass, wood, leaves ----------------
// u 0..0.8 = paving across the footpath, u 0.84..1 = painted kerb; 6.4 m along
export function pavingMap() {
  const W = 1024, H = 1024, P = 820, c = canvas(W, H), g = c.getContext('2d'), h = heightCanvas(W, H), T = rng(6), R = rng(5); g.fillStyle = '#75695a'; g.fillRect(0, 0, W, H); h.fillStyle = '#303030'; h.fillRect(0, 0, P, H); const tw = P / 8, th = H / 16;
  for (let y = 0; y < 16; y++) for (let x = 0; x < 8; x++) { const v = R() * 26 - 13, red = (x + y) % 2; const X = x * tw, Y = y * th; g.fillStyle = red ? `rgb(${184 + v | 0},${142 + v | 0},${116 + v | 0})` : `rgb(${200 + v | 0},${186 + v | 0},${164 + v | 0})`; const s = 2 + R(), q = R() < 0.05 ? 4 : 0; g.beginPath(); g.roundRect ? g.roundRect(X + s, Y + s + q, tw - 2 * s, th - 2 * s, 5) : g.rect(X + s, Y + s, tw - 2 * s, th - 2 * s); g.fill();
    { const lo = 165 + T() * 40, gr = h.createLinearGradient(X, Y, X + (T() < 0.5 ? tw : 0), Y + th), v = lo + T() * 34; gr.addColorStop(0, `rgb(${lo},${lo},${lo})`); gr.addColorStop(1, `rgb(${v},${v},${v})`); h.fillStyle = gr; h.fillRect(X + s + 1, Y + s + 1, tw - 2 * s - 2, th - 2 * s - 2); if (T() < 0.12) { h.save(); h.beginPath(); h.rect(X + 3, Y + 3, tw - 6, th - 6); h.clip(); h.translate(X + tw * T(), Y); cut(h, crackPath(T, th * 1.5, 1.4, 8, 0.2), 2); h.restore(); } } // slabs sit a little uneven
    g.fillStyle = 'rgba(255,245,225,.16)'; g.fillRect(X + 5, Y + 4, tw - 10, 2); g.fillStyle = 'rgba(40,30,20,.2)'; g.fillRect(X + 5, Y + th - 6, tw - 10, 2); if (R() < 0.09) { g.save(); g.beginPath(); g.rect(X + 3, Y + 3, tw - 6, th - 6); g.clip(); g.translate(X + R() * tw, Y); stroke(g, crackPath(R, th * 1.6, 1.4 + (R() - 0.5), 8, 0.25), 1.8, 'rgba(50,40,32,.9)', 'rgba(255,240,215,.2)'); g.restore(); } if (R() < 0.025) { g.fillStyle = '#6d5f4c'; g.save(); g.translate(X + tw * (0.3 + R() * 0.4), Y + th / 2); blob(g, 26, R); g.fill(); g.restore(); } }
  for (let i = 0; i < 4500; i++) { const v = R() < 0.5; g.fillStyle = v ? 'rgba(255,246,228,.16)' : 'rgba(60,46,34,.18)'; g.fillRect(R() * P, R() * H, 1 + R() * 2.4, 1 + R() * 2.4); }
  for (let i = 0; i < 22; i++) { const r = 30 + R() * 90; g.save(); g.beginPath(); g.rect(0, 0, P, H); g.clip(); const X = R() * P, col = R() < 0.6 ? 'rgba(70,56,42,' : 'rgba(150,64,36,'; wrap(g, W, H, X, R() * H, r, g => { g.globalAlpha = 0.24; soft(g, r, col); }, false); g.restore(); }
  for (let i = 0; i < 90; i++) { const x = Math.round(R() * 8) * tw, y = R() * H; g.fillStyle = `rgba(${92 + R() * 40 | 0},${122 + R() * 40 | 0},56,.85)`; for (let j = 0; j < 5; j++) { g.beginPath(); g.ellipse(x + (R() - 0.5) * 9, y + (R() - 0.5) * 26, 2 + R() * 2.4, 3 + R() * 5, R() * 3, 0, TAU); g.fill(); } } // weeds in the joints
  const K = canvas(W - P, H), k = K.getContext('2d'); for (let i = 0; i < 8; i++) { k.fillStyle = i % 2 ? '#26262a' : '#e8b62c'; k.fillRect(0, i * H / 8, W - P, H / 8); } wearMask(k, W - P, H, R, 1500, 15); g.fillStyle = '#a79c8c'; g.fillRect(P, 0, W - P, H); g.drawImage(K, P, 0);
  h.save(); h.beginPath(); h.rect(P, 0, W - P, H); h.clip(); for (let i = 0; i < 60; i++) { h.save(); h.translate(P + T() * (W - P), T() * H); blob(h, 3 + T() * T() * 22, T); h.fillStyle = 'rgba(0,0,0,.35)'; h.fill(); h.restore(); } h.restore(); // knocked-off kerb corners
  return { map: finish(new THREE.CanvasTexture(c), 8), normal: normalFrom(h, 3, { rgb: true }) };
}
export function grassMap() {
  const S = 1024, c = canvas(S, S), g = c.getContext('2d'), R = rng(9); g.fillStyle = '#86a457'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 90; i++) { const r = 60 + R() * 150, col = ['rgba(96,130,56,', 'rgba(172,164,96,', 'rgba(120,150,70,', 'rgba(74,108,46,'][i % 4], sy = 0.6 + R() * 0.4; wrap(g, S, S, R() * S, R() * S, r, g => { g.globalAlpha = 0.6; soft(g, r, col, sy); }); }
  for (let i = 0; i < 9; i++) { const r = 34 + R() * 60; wrap(g, S, S, R() * S, R() * S, r * 1.3, g => { g.globalAlpha = 0.85; soft(g, r * 1.2, 'rgba(154,124,84,', 0.7); }); } // bare earth
  for (let i = 0; i < 26000; i++) { const x = R() * S, y = R() * S, l = 4 + R() * 9, a = R() * TAU, q = R(); g.strokeStyle = q < 0.4 ? 'rgba(58,92,34,.5)' : q < 0.8 ? 'rgba(168,190,98,.45)' : 'rgba(206,194,122,.45)'; g.lineWidth = 1 + R(); g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
  for (let i = 0; i < 240; i++) { const v = 130 + R() * 70 | 0; g.fillStyle = `rgb(${v},${v - 10},${v - 26})`; g.beginPath(); g.ellipse(R() * S, R() * S, 1.5 + R() * 2.5, 1.2 + R() * 1.6, R() * 3, 0, TAU); g.fill(); }
  return finish(new THREE.CanvasTexture(c), 4);
}
// neutral wear map (mid grey = no change) for concrete, wood, cloth and painted metal
export function wearMap() {
  const S = 512, c = canvas(S, S), g = c.getContext('2d'), R = rng(17), id = g.createImageData(S, S); for (let i = 0; i < S * S; i++) { const v = 134 + (R() + R() - 1) * 22; id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = v; id.data[i * 4 + 3] = 255; } g.putImageData(id, 0, 0);
  for (let i = 0; i < 60; i++) { const r = 40 + R() * 110, d = R() < 0.55; wrap(g, S, S, R() * S, R() * S, r, g => { g.globalAlpha = 0.09; soft(g, r, d ? 'rgba(70,64,56,' : 'rgba(200,196,188,', 0.5 + R()); }); }
  for (let i = 0; i < 60; i++) { const w = 1 + R() * 5, l = 40 + R() * 170; wrap(g, S, S, R() * S, R() * S, l, g => { const gr = g.createLinearGradient(0, 0, 0, l); gr.addColorStop(0, `rgba(62,54,46,${0.16 + R() * 0.24})`); gr.addColorStop(1, 'rgba(62,54,46,0)'); g.fillStyle = gr; g.fillRect(-w / 2, 0, w, l); }); }
  for (let i = 0; i < 260; i++) { const r = 1 + R() * 4; wrap(g, S, S, R() * S, R() * S, 6, g => { g.fillStyle = R() < 0.6 ? 'rgba(66,60,54,.45)' : 'rgba(214,208,198,.45)'; blob(g, r, R); g.fill(); }); }
  for (let i = 0; i < 7; i++) { const l = 60 + R() * 150, p = crackPath(R, l, R() * TAU, 8, 0.1); wrap(g, S, S, R() * S, R() * S, l * 1.2, g => stroke(g, p, 1.3, 'rgba(48,42,38,.6)', 'rgba(214,208,198,.2)')); }
  return finish(new THREE.CanvasTexture(c));
}
export function leafMap() { // overlapping leaves, mid grey = no change
  const S = 512, c = canvas(S, S), g = c.getContext('2d'), R = rng(23); g.fillStyle = '#5c5c5c'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 2300; i++) { const v = 74 + i / 2300 * 84 + R() * 34 | 0, a = R() * TAU, l = 10 + R() * 9; wrap(g, S, S, R() * S, R() * S, 22, g => { g.rotate(a); g.fillStyle = `rgb(${v},${v},${v * 0.94 | 0})`; g.beginPath(); g.moveTo(-l, 0); g.quadraticCurveTo(0, -l * 0.62, l, 0); g.quadraticCurveTo(0, l * 0.62, -l, 0); g.fill(); g.strokeStyle = 'rgba(40,40,36,.3)'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(-l, 0); g.lineTo(l, 0); g.stroke(); }); }
  return finish(new THREE.CanvasTexture(c));
}
export function barkMap() {
  const W = 256, H = 512, c = canvas(W, H), g = c.getContext('2d'), R = rng(29); g.fillStyle = '#868686'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 420; i++) { const l = 40 + R() * 120, w = 2 + R() * 6, v = R() < 0.55 ? 48 + R() * 40 : 150 + R() * 60, k = R() * 6; wrap(g, W, H, R() * W, R() * H, l, g => { g.strokeStyle = `rgba(${v | 0},${v | 0},${v | 0},.55)`; g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); for (let j = 0; j <= 6; j++) g.lineTo(Math.sin(j * 1.3 + k) * 5, j / 6 * l - l / 2); g.stroke(); }); }
  return finish(new THREE.CanvasTexture(c));
}

// ---------------- mapping without hand-made UVs ----------------
// Projects a neutral map along the model's own axes. blend = true mixes all three sides (round things); false takes the facing side (flat things, one lookup).
export function projected(map, { size, blend = false, strength = 1, vertexColors = true }) {
  const m = new THREE.MeshLambertMaterial({ vertexColors }); const f = n => n.toFixed(4), s = Array.isArray(size) ? size : [size, size];
  m.onBeforeCompile = sh => {
    sh.uniforms.wearTex = { value: map }; sh.uniforms.lamps = SKY.lamps;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObjP; varying vec3 vObjN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvObjP = position; vObjN = normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D wearTex; uniform float lamps; varying vec3 vObjP; varying vec3 vObjN;').replace('#include <color_fragment>', `#include <color_fragment>
      { vec3 q = vObjP / vec3(${f(s[0])}, ${f(s[1])}, ${f(s[0])}); vec3 an = abs(vObjN); float w;
      ${blend ? 'an = an * an * an; an /= an.x + an.y + an.z; w = texture2D(wearTex, q.zy).g * an.x + texture2D(wearTex, q.xz).g * an.y + texture2D(wearTex, q.xy).g * an.z;'
        : 'w = texture2D(wearTex, an.y > max(an.x, an.z) ? q.xz : an.x > an.z ? q.zy : q.xy).g;'}
      diffuseColor.rgb *= mix(1.0, w / 0.235, ${f(strength)}); }
      ${vertexColors ? HOT_READ : ''}`); if (vertexColors) sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', HOT_ADD);
  };
  m.customProgramCacheKey = () => 'proj' + s + blend + strength + vertexColors; return m;
}

// ---------------- procedural noise ----------------
// One seamless tile, computed once: R, G = two gradient-noise fields (5 octaves), B = stone chips (distance to the nearest cell centre), A = a random shade per chip.
let _noise;
export function noiseMap() {
  if (_noise) return _noise; const S = 256, d = new Uint8Array(S * S * 4), R = rng(1971);
  const field = () => { const oct = [4, 8, 16, 32, 64].map(p => { const g = new Float32Array(p * p * 2); for (let i = 0; i < p * p; i++) { const a = R() * TAU; g[i * 2] = Math.cos(a); g[i * 2 + 1] = Math.sin(a); } return { p, g }; });
    const out = new Float32Array(S * S); let lo = 9, hi = -9; const fade = t => t * t * t * (t * (t * 6 - 15) + 10);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { let v = 0, a = 1; for (const { p, g } of oct) { const fx = x / S * p, fy = y / S * p, x0 = fx | 0, y0 = fy | 0, u = fx - x0, w = fy - y0, x1 = (x0 + 1) % p, y1 = (y0 + 1) % p; const n = (i, j, dx, dy) => { const k = (j * p + i) * 2; return g[k] * dx + g[k + 1] * dy; }; const U = fade(u), W = fade(w), top = n(x0, y0, u, w) * (1 - U) + n(x1, y0, u - 1, w) * U, bot = n(x0, y1, u, w - 1) * (1 - U) + n(x1, y1, u - 1, w - 1) * U; v += (top * (1 - W) + bot * W) * a; a *= 0.55; } out[y * S + x] = v; if (v < lo) lo = v; if (v > hi) hi = v; }
    return i => (out[i] - lo) / (hi - lo) * 255; };
  const f = field(), h = field(), C = 26, cx = [], cy = [], cs = []; for (let i = 0; i < C * C; i++) { cx.push(R()); cy.push(R()); cs.push(R()); }
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const px = x / S * C, py = y / S * C, ix = px | 0, iy = py | 0; let b = 9, id = 0; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const k = ((iy + j + C) % C) * C + (ix + i + C) % C, q = Math.hypot(ix + i + cx[k] - px, iy + j + cy[k] - py) / (0.6 + 0.5 * cs[k]); if (q < b) { b = q; id = cs[k]; } } const o = (y * S + x) * 4; d[o] = f(y * S + x); d[o + 1] = h(y * S + x); d[o + 2] = Math.min(255, b * 255); d[o + 3] = id * 255; }
  const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 2; t.needsUpdate = true; return _noise = t;
}
// Asphalt: the painted map plus world-space noise, so no two stretches of road look alike. lanes = false for junctions.
export function asphaltMaterial({ map, normal }, lanes) {
  const m = new THREE.MeshLambertMaterial({ map });
  m.onBeforeCompile = sh => {
    sh.uniforms.noiseTex = { value: noiseMap() }; sh.uniforms.slopeTex = { value: normal };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vGround;' + (lanes ? ' attribute vec2 along; varying vec2 vAlong;' : '')).replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = position.xz;' + (lanes ? ' vAlong = along;' : ''));
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D noiseTex, slopeTex; varying vec2 vGround;' + (lanes ? ' varying vec2 vAlong;' : '')).replace('#include <map_fragment>', `
      vec4 wide = texture2D(noiseTex, vGround / 97.0), mid = texture2D(noiseTex, vec2(0.8 * vGround.x + 0.6 * vGround.y, 0.8 * vGround.y - 0.6 * vGround.x) / 17.0);
      // two different stretches of the painted map, swapped along a ragged noise edge: hides the repeat
      float pick = smoothstep(0.47, 0.53, wide.r * 0.75 + mid.g * 0.25);
      vec3 road = mix(texture2D(map, vMapUv).rgb, texture2D(map, ${lanes ? 'vec2(1.0 - vMapUv.x, vMapUv.y + 0.25)' : 'vec2(-vMapUv.y, vMapUv.x) + 0.37'}).rgb, pick);
      ${lanes ? `float paint = smoothstep(0.2, 0.36, road.r); road = mix(road, vec3(0.105, 0.102, 0.1), paint * smoothstep(0.52, 0.74, mid.r) * 0.8); // lane paint rubbed off in places` : ''}
      float tone = 0.62 + 0.92 * wide.g; tone *= 0.8 + 0.4 * mid.g;                     // old and newer tar, sun-bleached and dark areas
      road *= tone; road = mix(road, vec3(dot(road, vec3(0.333))) * vec3(1.16, 1.02, 0.86), 0.7 * smoothstep(0.45, 0.8, mid.r)); // brown dust film
      ${lanes ? `float edge = min(vMapUv.x, 1.0 - vMapUv.x); road = mix(road, vec3(0.3, 0.215, 0.13) * (0.7 + 0.6 * mid.g), 0.75 * smoothstep(0.1, 0.0, edge - 0.13 * (mid.r - 0.45))); // sand drifting in from the sides
      road *= mix(0.5, 1.0, smoothstep(0.0, 0.05, min(vMapUv.x, 1.0 - vMapUv.x))); // shade along the kerb` : ''}
      float px = length(fwidth(vGround)), near = 1.0 - smoothstep(0.009, 0.038, px);
      if (near > 0.0) { vec4 chip = texture2D(noiseTex, vGround / 0.46); float stone = 1.0 - smoothstep(0.35, 0.62, chip.b); // stone chips held in tar
        road *= mix(1.0, mix(0.7, 0.98 + 0.85 * chip.a * chip.a, stone), near * 0.8); }
      vec2 tilt = vec2(0.0); float bump = 1.0 - smoothstep(0.02, 0.09, px), far = smoothstep(0.35, 0.7, px); // depth fades out before it could shimmer, water shows further away
      float shineRough = 0.8, shineF0 = 0.04, shineLine = 0.16;
      if (far < 1.0) {
        vec3 a = texture2D(slopeTex, vMapUv).rgb - vec3(0.502, 0.502, 0.0), b = texture2D(slopeTex, ${lanes ? 'vec2(1.0 - vMapUv.x, vMapUv.y + 0.25)' : 'vec2(-vMapUv.y, vMapUv.x) + 0.37'}).rgb - vec3(0.502, 0.502, 0.0);
        shineRough = mix(mix(a.z, b.z, pick), 0.8, far); float dry = smoothstep(0.08, 0.3, shineRough); shineF0 = mix(0.09, 0.04, dry); road *= mix(0.55, 1.0, dry); // water darkens what lies under it
        vec2 s = mix(a.xy, ${lanes ? 'vec2(-b.x, b.y)' : 'vec2(b.y, -b.x)'}, pick) * 2.0 * bump * dry;
        tilt = ${lanes ? 's.x * vec2(vAlong.y, -vAlong.x) - s.y * vAlong' : 's'}; // slope along world x and z
      }
      float damp = smoothstep(0.56, 0.36, mid.g * 0.7 + wide.r * 0.3); // stretches still wet from the rain: a dull, blurred mirror
      if (damp > 0.0 && shineRough > 0.3) { shineRough = mix(shineRough, 0.24, damp); shineF0 = mix(shineF0, 0.1, damp); road *= 1.0 - 0.22 * damp; tilt *= 1.0 - 0.6 * damp; }
      diffuseColor.rgb *= road;`).replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(-tilt.x, 1.0, -tilt.y, 0.0)).xyz);'); addGloss(sh);
  };
  m.customProgramCacheKey = () => 'asphalt' + lanes; return mirrored(m);
}

// ---------------- lake ----------------
// small waves from the noise tile, as slopes; two copies slide over each other
export function waveMap() { const n = noiseMap().image, c = canvas(n.width, n.height), g = c.getContext('2d'), id = g.createImageData(n.width, n.height); for (let i = 0; i < id.data.length; i += 4) { id.data[i] = id.data[i + 1] = id.data[i + 2] = n.data[i]; id.data[i + 3] = 255; } g.putImageData(id, 0, 0); return normalFrom(g, 14, { soften: 5 }); }
export function waterMaterial(params) {
  const m = new THREE.MeshLambertMaterial(params); m.time = { value: 0 };
  m.onBeforeCompile = sh => {
    sh.uniforms.slopeTex = { value: waveMap() }; sh.uniforms.time = m.time;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vGround;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = (modelMatrix * vec4(position, 1.0)).xz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D slopeTex; uniform float time, night; varying vec2 vGround;').replace('#include <map_fragment>', `
      vec2 tilt = (texture2D(slopeTex, vGround / 9.0 + vec2(time * 0.02, time * 0.013)).rg + texture2D(slopeTex, vGround.yx / 14.0 - vec2(time * 0.012, time * 0.018)).rg - 1.004) * 0.35;
      float shineRough = 0.1, shineF0 = 0.05, shineLine = 0.0; diffuseColor.rgb *= mix(1.0, 0.3, night); // deep water goes dark at night`).replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(-tilt.x, 1.0, -tilt.y, 0.0)).xyz);'); addGloss(sh);
  };
  m.customProgramCacheKey = () => 'water'; return mirrored(m);
}
