// Hand-painted surface textures (all drawn in code, nothing to download) and the materials that map them.
import * as THREE from 'three';
import { rng, TAU } from './util.js';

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

// ---------------- asphalt ----------------
let _grain;
function grain() { // stone chips in tar, seamless 256 px tile
  if (_grain) return _grain; const S = 256, c = canvas(S, S), g = c.getContext('2d'), id = g.createImageData(S, S), R = rng(31);
  for (let i = 0; i < S * S; i++) { const v = 94 + (R() + R() - 1) * 24; id.data[i * 4] = v; id.data[i * 4 + 1] = v; id.data[i * 4 + 2] = v + 3; id.data[i * 4 + 3] = 255; } g.putImageData(id, 0, 0);
  for (let i = 0; i < 2600; i++) { const v = R() < 0.5 ? 112 + R() * 46 : 44 + R() * 22, r = 0.7 + R() * 1.5; wrap(g, S, S, R() * S, R() * S, 3, g => { g.rotate(R() * 3); g.fillStyle = `rgba(${v | 0},${v | 0},${v + 2 | 0},.6)`; g.beginPath(); g.ellipse(0, 0, r, r * 0.7, 0, 0, TAU); g.fill(); }); }
  return _grain = c;
}
function asphaltBase(g, W, H, R, wx, n) { // tar, stains, patches, cracks
  g.fillStyle = g.createPattern(grain(), 'repeat'); g.fillRect(0, 0, W, H);
  for (let i = 0; i < 26 * n; i++) { const r = 60 + R() * 170, d = R() < 0.55; wrap(g, W, H, R() * W, R() * H, r, g => { g.globalAlpha = 0.3; soft(g, r, d ? 'rgba(28,28,32,' : 'rgba(160,152,138,', 0.6 + R() * 0.3); }, wx); }
  for (let i = 0; i < 7 * n; i++) { // repair patches with a tar edge
    const x = (0.1 + R() * 0.8) * W, y = R() * H, w = 60 + R() * 130, h = 70 + R() * 150, a = (R() - 0.5) * 0.12, dark = R() < 0.65; const k = R() * 6;
    wrap(g, W, H, x, y, 200, g => { g.rotate(a); g.beginPath(); for (let j = 0; j <= 40; j++) { const t = j / 40 * TAU, e = Math.pow(Math.abs(Math.cos(t)), 0.35) * Math.sign(Math.cos(t)), f = Math.pow(Math.abs(Math.sin(t)), 0.35) * Math.sign(Math.sin(t)), q = 1 + 0.03 * Math.sin(t * 7 + k); g.lineTo(e * w / 2 * q, f * h / 2 * q); } g.closePath(); g.fillStyle = dark ? 'rgba(30,30,34,.5)' : 'rgba(142,138,130,.3)'; g.fill(); g.strokeStyle = 'rgba(18,18,20,.55)'; g.lineWidth = 5; g.stroke(); }, wx);
  }
  for (let i = 0; i < 5 * n; i++) { // crazed "crocodile skin" areas
    const cx = R() * W, cy = R() * H, rad = 70 + R() * 90, q = 22, paths = []; const J = {}; const jit = (a, b) => J[a + ',' + b] || (J[a + ',' + b] = [(a + (R() - 0.5) * 0.75) * q, (b + (R() - 0.5) * 0.75) * q]);
    const m = Math.ceil(rad / q); for (let a = -m; a <= m; a++) for (let b = -m; b <= m; b++) { const p = jit(a, b); if (Math.hypot(...p) > rad * (0.75 + R() * 0.3)) continue; for (const o of [jit(a + 1, b), jit(a, b + 1)]) if (R() < 0.86) paths.push({ w: 0.6 + R() * 0.6, pts: [p, [(p[0] + o[0]) / 2 + (R() - 0.5) * 5, (p[1] + o[1]) / 2 + (R() - 0.5) * 5], o] }); }
    wrap(g, W, H, cx, cy, rad + 30, g => { g.save(); g.globalAlpha = 0.4; soft(g, rad, 'rgba(25,25,28,'); g.restore(); stroke(g, paths, 2, 'rgba(16,16,18,.85)', 'rgba(170,165,155,.22)'); }, wx);
  }
  for (let i = 0; i < 9 * n; i++) { const len = 150 + R() * 480, ang = R() < 0.6 ? Math.PI / 2 + (R() - 0.5) * 0.7 : (R() - 0.5) * 0.9; const p = crackPath(R, len, ang); wrap(g, W, H, R() * W, R() * H, len * 1.2, g => stroke(g, p, 2.2 + R() * 1.6, 'rgba(14,14,16,.9)', 'rgba(176,170,158,.28)'), wx); }
}
function wearMask(g, W, H, R, n, rmax) { g.save(); g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < n; i++) { const r = 1 + Math.pow(R(), 3) * rmax; g.fillStyle = `rgba(0,0,0,${0.35 + R() * 0.65})`; wrap(g, W, H, R() * W, R() * H, r * 1.3, g => { blob(g, r, R, 0.5 + R()); g.fill(); }, false); } g.restore(); }
// one road width across, 28 m along: worn lane paint, wheel tracks, oil drips, dusty edges
export function roadMap() {
  const W = 1024, H = 2048, c = canvas(W, H), g = c.getContext('2d'), R = rng(3); asphaltBase(g, W, H, R, false, 1.5);
  for (const x of [0.17, 0.37, 0.63, 0.83]) { const gr = g.createLinearGradient((x - 0.06) * W, 0, (x + 0.06) * W, 0); gr.addColorStop(0, 'rgba(24,24,27,0)'); gr.addColorStop(0.5, 'rgba(24,24,27,.3)'); gr.addColorStop(1, 'rgba(24,24,27,0)'); g.fillStyle = gr; g.fillRect((x - 0.06) * W, 0, 0.12 * W, H); }
  for (let i = 0; i < 34; i++) { const x = (R() < 0.5 ? 0.27 : 0.73) * W + (R() - 0.5) * 60, r = 4 + R() * 22; wrap(g, W, H, x, R() * H, r, g => { g.fillStyle = `rgba(12,12,15,${0.25 + R() * 0.3})`; blob(g, r, R); g.fill(); }, false); }
  for (const s of [0, 1]) { const gr = g.createLinearGradient(s * W, 0, s ? W - 110 : 110, 0); gr.addColorStop(0, 'rgba(160,136,100,.75)'); gr.addColorStop(1, 'rgba(160,136,100,0)'); g.fillStyle = gr; g.fillRect(s ? W - 110 : 0, 0, 110, H); }
  for (let i = 0; i < 500; i++) { const s = R() < 0.5, x = Math.pow(R(), 2) * 90; g.fillStyle = `rgba(${150 + R() * 50 | 0},${125 + R() * 40 | 0},${90 + R() * 30 | 0},.5)`; g.beginPath(); g.arc(s ? x : W - x, R() * H, 0.8 + R() * 2.4, 0, TAU); g.fill(); }
  const p = canvas(W, H), k = p.getContext('2d'); k.fillStyle = '#ece8dc'; k.fillRect(42, 0, 22, H); k.fillRect(W - 64, 0, 22, H); // lane paint on its own layer, then chipped
  k.fillStyle = '#eebf35'; for (let i = 0; i < 4; i++) { k.beginPath(); k.roundRect ? k.roundRect(W / 2 - 15, i * 512 + 60, 30, 392, 6) : k.rect(W / 2 - 15, i * 512 + 60, 30, 392); k.fill(); }
  wearMask(k, W, H, R, 5200, 17); g.globalAlpha = 0.93; g.drawImage(p, 0, 0); g.globalAlpha = 1;
  const late = [0, 1, 2, 3, 4].map(() => [R() * W, R() * H, crackPath(R, 300 + R() * 300, (R() - 0.5) * 0.8)]); for (const [x, y, q] of late) wrap(g, W, H, x, y, 700, g => stroke(g, q, 2.4, 'rgba(14,14,16,.85)', 'rgba(176,170,158,.22)'), false);
  return finish(new THREE.CanvasTexture(c), 8);
}
export function junctionMap() { const S = 1024, c = canvas(S, S), g = c.getContext('2d'); asphaltBase(g, S, S, rng(13), true, 0.75); return finish(new THREE.CanvasTexture(c), 8); }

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
  return finish(new THREE.DataTexture(d, S, S, THREE.RGBAFormat), 2);
}

// ---------------- footpath, grass, wood, leaves ----------------
// u 0..0.8 = paving across the footpath, u 0.84..1 = painted kerb; 6.4 m along
export function pavingMap() {
  const W = 1024, H = 1024, P = 820, c = canvas(W, H), g = c.getContext('2d'), R = rng(5); g.fillStyle = '#75695a'; g.fillRect(0, 0, W, H); const tw = P / 8, th = H / 16;
  for (let y = 0; y < 16; y++) for (let x = 0; x < 8; x++) { const v = R() * 26 - 13, red = (x + y) % 2; const X = x * tw, Y = y * th; g.fillStyle = red ? `rgb(${184 + v | 0},${142 + v | 0},${116 + v | 0})` : `rgb(${200 + v | 0},${186 + v | 0},${164 + v | 0})`; const s = 2 + R(), q = R() < 0.05 ? 4 : 0; g.beginPath(); g.roundRect ? g.roundRect(X + s, Y + s + q, tw - 2 * s, th - 2 * s, 5) : g.rect(X + s, Y + s, tw - 2 * s, th - 2 * s); g.fill();
    g.fillStyle = 'rgba(255,245,225,.16)'; g.fillRect(X + 5, Y + 4, tw - 10, 2); g.fillStyle = 'rgba(40,30,20,.2)'; g.fillRect(X + 5, Y + th - 6, tw - 10, 2); if (R() < 0.09) { g.save(); g.beginPath(); g.rect(X + 3, Y + 3, tw - 6, th - 6); g.clip(); g.translate(X + R() * tw, Y); stroke(g, crackPath(R, th * 1.6, 1.4 + (R() - 0.5), 8, 0.25), 1.8, 'rgba(50,40,32,.9)', 'rgba(255,240,215,.2)'); g.restore(); } if (R() < 0.025) { g.fillStyle = '#6d5f4c'; g.save(); g.translate(X + tw * (0.3 + R() * 0.4), Y + th / 2); blob(g, 26, R); g.fill(); g.restore(); } }
  for (let i = 0; i < 4500; i++) { const v = R() < 0.5; g.fillStyle = v ? 'rgba(255,246,228,.16)' : 'rgba(60,46,34,.18)'; g.fillRect(R() * P, R() * H, 1 + R() * 2.4, 1 + R() * 2.4); }
  for (let i = 0; i < 22; i++) { const r = 30 + R() * 90; g.save(); g.beginPath(); g.rect(0, 0, P, H); g.clip(); const X = R() * P, col = R() < 0.6 ? 'rgba(70,56,42,' : 'rgba(150,64,36,'; wrap(g, W, H, X, R() * H, r, g => { g.globalAlpha = 0.24; soft(g, r, col); }, false); g.restore(); }
  for (let i = 0; i < 90; i++) { const x = Math.round(R() * 8) * tw, y = R() * H; g.fillStyle = `rgba(${92 + R() * 40 | 0},${122 + R() * 40 | 0},56,.85)`; for (let j = 0; j < 5; j++) { g.beginPath(); g.ellipse(x + (R() - 0.5) * 9, y + (R() - 0.5) * 26, 2 + R() * 2.4, 3 + R() * 5, R() * 3, 0, TAU); g.fill(); } } // weeds in the joints
  const K = canvas(W - P, H), k = K.getContext('2d'); for (let i = 0; i < 8; i++) { k.fillStyle = i % 2 ? '#26262a' : '#e8b62c'; k.fillRect(0, i * H / 8, W - P, H / 8); } wearMask(k, W - P, H, R, 1500, 15); g.fillStyle = '#a79c8c'; g.fillRect(P, 0, W - P, H); g.drawImage(K, P, 0);
  return finish(new THREE.CanvasTexture(c), 8);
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
    sh.uniforms.wearTex = { value: map };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObjP; varying vec3 vObjN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvObjP = position; vObjN = normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D wearTex; varying vec3 vObjP; varying vec3 vObjN;').replace('#include <color_fragment>', `#include <color_fragment>
      { vec3 q = vObjP / vec3(${f(s[0])}, ${f(s[1])}, ${f(s[0])}); vec3 an = abs(vObjN); float w;
      ${blend ? 'an = an * an * an; an /= an.x + an.y + an.z; w = texture2D(wearTex, q.zy).g * an.x + texture2D(wearTex, q.xz).g * an.y + texture2D(wearTex, q.xy).g * an.z;'
        : 'w = texture2D(wearTex, an.y > max(an.x, an.z) ? q.xz : an.x > an.z ? q.zy : q.xy).g;'}
      diffuseColor.rgb *= mix(1.0, w / 0.235, ${f(strength)}); }`);
  };
  m.customProgramCacheKey = () => 'proj' + s + blend + strength; return m;
}
