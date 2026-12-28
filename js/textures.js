// Canvas-generated textures: building facade atlas, road, ground, signboard atlas.
import * as THREE from 'three';
import { rng } from './util.js';
import { normalFrom } from './surfaces.js';

export const FONT = '"Baloo 2", "Noto Sans Devanagari", "Kohinoor Devanagari", system-ui, sans-serif';

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function tex(c, repeat = true, aniso = 4) {
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true; return t;
}
function rr(g, x, y, w, h, r) { g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h); }

// Facade atlas: 2x2 cells of 256px, each one tileable bay (3.5 m) x floor (3.2 m).
// alpha >= 0.9 means "wall, tint me"; alpha ~0.5 means "keep colour" (glass, frames).
export function facadeAtlas() {
  const S = 256, Q = 2, c = canvas(S * 2 * Q, S * 2 * Q), m = canvas(S * 2 * Q, S * 2 * Q); // drawn in 256 px units at double resolution
  const g = c.getContext('2d'), k = m.getContext('2d'); g.scale(Q, Q); k.scale(Q, Q);
  const hc = canvas(S * 2 * Q, S * 2 * Q), h = hc.getContext('2d'); h.scale(Q, Q); h.fillStyle = '#909090'; h.fillRect(0, 0, S * 2, S * 2); // heights for the normal map
  const high = (x, y, w, l, v) => { h.fillStyle = `rgb(${v},${v},${v})`; h.fillRect(x, y, w, l); };
  const R = rng(7);
  g.fillStyle = '#f4efe6'; g.fillRect(0, 0, S * 2, S * 2);
  k.fillStyle = '#fff'; k.fillRect(0, 0, S * 2, S * 2);
  // plaster noise
  for (let i = 0; i < 9000; i++) { const v = 225 + R() * 30 | 0; g.fillStyle = `rgba(${v},${v - 4},${v - 10},.35)`; g.fillRect(R() * S * 2, R() * S * 2, 2, 2); }
  const glass = (x, y, w, h) => { const gr = g.createLinearGradient(x, y, x + w * .4, y + h); gr.addColorStop(0, '#6f97b4'); gr.addColorStop(.55, '#3d5f7c'); gr.addColorStop(1, '#2c4560'); g.fillStyle = gr; g.fillRect(x, y, w, h); k.fillStyle = '#000'; k.fillRect(x, y, w, h); high(x, y, w, h, 40); };
  const dark = (x, y, w, h, col, v) => { if (v) high(x, y, w, h, v); g.fillStyle = col; g.fillRect(x, y, w, h); k.fillStyle = '#808080'; k.fillRect(x, y, w, h); };
  // cell 0 (0,0): residential window with sunshade + grill
  { const x0 = 0, y0 = 0; const wx = x0 + 62, wy = y0 + 70, ww = 132, wh = 110;
    g.fillStyle = 'rgba(0,0,0,.08)'; g.fillRect(x0, y0 + S - 18, S, 18); // floor band shade
    dark(wx - 8, wy - 8, ww + 16, wh + 16, '#e9e2d4', 165);
    glass(wx, wy, ww, wh);
    dark(wx + ww / 2 - 3, wy, 6, wh, '#d8cfc0', 100); dark(wx, wy + wh * .45, ww, 5, '#d8cfc0', 100);
    for (let i = 1; i < 6; i++) dark(wx + i * ww / 6 - 1, wy, 2, wh, 'rgba(60,50,40,.55)');
    dark(wx - 20, wy - 30, ww + 40, 14, '#cfc6b6', 235); dark(wx - 20, wy - 16, ww + 40, 6, 'rgba(0,0,0,.25)'); // chajja
    dark(wx - 10, wy + wh + 6, ww + 20, 8, '#d9d1c2', 215);
  }
  // cell 1 (1,0): office glass curtain wall
  { const x0 = S, y0 = 0; glass(x0 + 8, y0 + 30, S - 16, S - 64);
    dark(x0 + S / 2 - 4, y0 + 30, 8, S - 64, '#b9c3c9', 130); dark(x0 + 8, y0 + S / 2 + 10, S - 16, 5, '#b9c3c9', 130);
    g.fillStyle = 'rgba(255,255,255,.18)'; g.beginPath(); g.moveTo(x0 + 20, y0 + 40); g.lineTo(x0 + 90, y0 + 40); g.lineTo(x0 + 30, y0 + 200); g.lineTo(x0 + 20, y0 + 200); g.fill();
  }
  // cell 2 (0,1): ground-floor shop: shutter half open with lit interior
  { const x0 = 0, y0 = S; dark(x0 + 14, y0 + 70, S - 28, S - 70, '#3a3026', 40);
    const gr = g.createLinearGradient(0, y0 + 150, 0, y0 + S); gr.addColorStop(0, '#ffd99a'); gr.addColorStop(1, '#b88a4a'); g.fillStyle = gr; g.fillRect(x0 + 22, y0 + 150, S - 44, S - 150);
    for (let i = 0; i < 6; i++) dark(x0 + 34 + i * 33, y0 + 165 + (i % 2) * 14, 22, 40, ['#e85a3a', '#3a8fd8', '#f2c21b', '#5bb85b', '#d84aa0', '#ff8f2e'][i]);
    for (let y = 70; y < 150; y += 9) dark(x0 + 14, y0 + y, S - 28, 6, '#9aa0a4', 130);
    dark(x0 + 14, y0 + 70, S - 28, 3, '#6c7276');
    dark(x0, y0 + 20, S, 40, '#e8e0d0', 190); // sign band (signs overlay)
  }
  // cell 3 (1,1): scalloped clay roof tiles
  { const x0 = S, y0 = S; g.save(); g.beginPath(); g.rect(x0, y0, S, S); g.clip(); g.fillStyle = '#6d6058'; g.fillRect(x0, y0, S, S);
    for (let row = 6; row >= -1; row--) for (let i = 0; i < 9; i++) { const w = S / 8, h = S / 6, x = x0 + i * w - (row & 1 ? w / 2 : 0), y = y0 + row * h, v = 176 + ((i % 8) * 37 + (row + 6) % 6 * 53) % 64 | 0; const gr = g.createLinearGradient(x, 0, x + w, 0); gr.addColorStop(0, `rgb(${v * .62 | 0},${v * .6 | 0},${v * .58 | 0})`); gr.addColorStop(.4, `rgb(${v},${v},${v})`); gr.addColorStop(1, `rgb(${v * .66 | 0},${v * .64 | 0},${v * .62 | 0})`); g.fillStyle = gr; g.beginPath(); g.moveTo(x + 1, y - 4); g.lineTo(x + w - 1, y - 4); g.lineTo(x + w - 1, y + h * .8); g.quadraticCurveTo(x + w / 2, y + h * 1.32, x + 1, y + h * .8); g.closePath(); g.fill(); g.strokeStyle = 'rgba(40,26,20,.6)'; g.lineWidth = 1.6; g.stroke(); } g.restore();
    h.save(); h.beginPath(); h.rect(x0, y0, S, S); h.clip(); for (let row = 6; row >= -1; row--) for (let i = 0; i < 9; i++) { const w = S / 8, l = S / 6, x = x0 + i * w - (row & 1 ? w / 2 : 0), y = y0 + row * l, gr = h.createLinearGradient(x, 0, x + w, 0); for (const [t, v] of [[0, 50], [0.2, 130], [0.5, 170], [0.8, 130], [1, 50]]) gr.addColorStop(t, `rgb(${v},${v},${v})`); h.fillStyle = gr; h.beginPath(); h.moveTo(x, y - 4); h.lineTo(x + w, y - 4); h.lineTo(x + w, y + l * .8); h.quadraticCurveTo(x + w / 2, y + l * 1.32, x, y + l * .8); h.closePath(); h.fill(); } h.restore(); }
  // rust and rain marks below the window grill, scratches on frames and shutter
  for (let i = 0; i < 9; i++) { const x = 60 + R() * 136, l = 14 + R() * 38, gr = g.createLinearGradient(0, 188, 0, 188 + l); gr.addColorStop(0, `rgba(118,70,38,${.25 + R() * .3})`); gr.addColorStop(1, 'rgba(118,70,38,0)'); g.fillStyle = gr; g.fillRect(x, 188, 1.5 + R() * 4, l); }
  for (let i = 0; i < 130; i++) { g.fillStyle = R() < .5 ? 'rgba(110,62,34,.4)' : 'rgba(40,40,42,.3)'; g.fillRect(16 + R() * 224, S + 70 + R() * 80, 1 + R() * 9, 1 + R() * 3); }
  // combine mask into alpha
  const id = g.getImageData(0, 0, S * 2 * Q, S * 2 * Q), md = k.getImageData(0, 0, S * 2 * Q, S * 2 * Q).data;
  for (let i = 0; i < id.data.length; i += 4) id.data[i + 3] = md[i] > 192 ? 255 : md[i] > 64 ? 150 : 96; // wall, frame, glass
  g.putImageData(id, 0, 0);
  const t = tex(c, false, 8); t.premultiplyAlpha = false; return { map: t, normal: normalFrom(h, 2.6, { soften: 2 }) };
}

// Signboard atlas: slots of 512x128 (4 columns, 16 rows).
export class SignAtlas {
  constructor() { this.c = canvas(2048, 2048); this.g = this.c.getContext('2d'); this.n = 0; this.g.fillStyle = '#888'; this.g.fillRect(0, 0, 2048, 2048); }
  slot(h = 1) { // rows 0..13: 56 normal slots; rows 14..15: 4 double-height slots
    if (h > 1) { const t = this.t = (this.t ?? -1) + 1; return { x: (t % 4) * 512, y: 14 * 128, w: 512, h: 256 }; }
    const col = this.n % 4, row = Math.floor(this.n / 4) % 14; this.n += 1;
    return { x: col * 512, y: row * 128, w: 512, h: 128 };
  }
  uv(s) { return [s.x / 2048, 1 - (s.y + s.h) / 2048, s.w / 2048, s.h / 2048]; }
  fit(text, max, size, weight = 800) { const g = this.g; let sz = size; do { g.font = `${weight} ${sz}px ${FONT}`; sz -= 2; } while (g.measureText(text).width > max && sz > 10); return sz + 2; }
  // style: road (green), area (blue), station (yellow), shop (colour), plaque
  sign(en, dev, style = 'road', colors) {
    const s = this.slot(); const g = this.g; const { x, y, w, h } = s;
    const st = { road: ['#1f7a3e', '#fff', '#fff'], area: ['#1d4f9c', '#fff', '#ffe14d'], station: ['#f6d32a', '#1a1a1a', '#1a1a1a'], plaque: ['#7a4a22', '#ffe9c0', '#ffe9c0'] }[style] || colors || ['#e8591a', '#fff', '#fff'];
    g.fillStyle = '#ffffff'; rr(g, x + 2, y + 2, w - 4, h - 4, 18); g.fill();
    g.fillStyle = st[0]; rr(g, x + 8, y + 8, w - 16, h - 16, 14); g.fill();
    g.strokeStyle = st[1]; g.lineWidth = 3; rr(g, x + 15, y + 15, w - 30, h - 30, 10); g.stroke();
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = st[1];
    if (dev) {
      let sz = this.fit(en.toUpperCase(), w - 60, 44); g.font = `800 ${sz}px ${FONT}`; g.fillText(en.toUpperCase(), x + w / 2, y + h * .38);
      g.fillStyle = st[2]; sz = this.fit(dev, w - 60, 34, 700); g.font = `700 ${sz}px ${FONT}`; g.fillText(dev, x + w / 2, y + h * .74);
    } else { const sz = this.fit(en, w - 60, 56); g.font = `800 ${sz}px ${FONT}`; g.fillText(en, x + w / 2, y + h * .54); }
    return this.uv(s);
  }
  billboard(lines, bg = '#0f6d6a') {
    const s = this.slot(2); const g = this.g; const { x, y, w, h } = s;
    const gr = g.createLinearGradient(x, y, x + w, y + h); gr.addColorStop(0, bg); gr.addColorStop(1, '#ff8f2e'); g.fillStyle = gr; g.fillRect(x, y, w, h);
    g.fillStyle = 'rgba(255,255,255,.15)'; g.beginPath(); g.arc(x + w * .85, y + h * .25, 70, 0, 7); g.fill();
    // plane icon
    g.save(); g.translate(x + 70, y + 70); g.rotate(-.5); g.fillStyle = '#fff'; g.beginPath(); g.ellipse(0, 0, 40, 9, 0, 0, 7); g.fill(); g.beginPath(); g.moveTo(-6, 0); g.lineTo(10, -34); g.lineTo(18, -34); g.lineTo(10, 0); g.lineTo(18, 34); g.lineTo(10, 34); g.fill(); g.restore();
    g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillStyle = '#fff';
    g.font = `800 92px ${FONT}`; g.fillText(lines[0], x + 130, y + 110);
    g.font = `700 30px ${FONT}`; g.fillText(lines[1], x + 30, y + 170);
    g.font = `600 26px ${FONT}`; g.fillStyle = '#ffe14d'; g.fillText(lines[2], x + 30, y + 215);
    return this.uv(s);
  }
  texture() { const t = tex(this.c, false, 8); return t; }
}

export function starTexture() {
  const c = canvas(64, 64), g = c.getContext('2d'); g.translate(32, 32); g.fillStyle = '#ffd23a'; g.strokeStyle = '#fff'; g.lineWidth = 3;
  g.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 12 : 28, a = i * Math.PI / 5 - Math.PI / 2; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); g.fill(); g.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
export function softDot() {
  const c = canvas(64, 64), g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.5, 'rgba(255,255,255,.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); return t;
}
export function textPlate(text, w = 256, h = 64, bg = '#ffffff', fg = '#1d4f9c') {
  const c = canvas(w, h), g = c.getContext('2d'); g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = fg; g.font = `800 ${h * .62}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, h * .56);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

// one soft cloud for smoke (red), a clump of water droplets (green) and light and dark lumps (blue)
export function canvasPuff() {
  const S = 128, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'), out = g.createImageData(S, S); let a = 77; const r = () => (a = (a * 16807) % 2147483647) / 2147483647;
  const layer = (n, spread, lo, hi, power) => {
    g.globalCompositeOperation = 'source-over'; g.fillStyle = '#000'; g.fillRect(0, 0, S, S); g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < n; i++) { const t = r() * Math.PI * 2, d = Math.sqrt(r()) * spread, q = lo + r() * (hi - lo), m = Math.min(q, S / 2 - 1 - d), x = S / 2 + Math.cos(t) * d, y = S / 2 + Math.sin(t) * d; if (m < 1) continue; const s = g.createRadialGradient(x, y, 0, x, y, m); s.addColorStop(0, `rgba(255,255,255,${power})`); s.addColorStop(0.5, `rgba(255,255,255,${power * 0.45})`); s.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = s; g.fillRect(0, 0, S, S); }
    return g.getImageData(0, 0, S, S).data;
  };
  const cloud = layer(26, 34, 14, 34, 0.24), water = layer(110, 52, 3, 9, 0.6), lumps = layer(40, 60, 8, 22, 0.35);
  for (let i = 0; i < out.data.length; i += 4) { out.data[i] = cloud[i]; out.data[i + 1] = Math.min(255, water[i] * 0.7 + cloud[i] * 0.3); out.data[i + 2] = lumps[i]; out.data[i + 3] = 255; }
  const t = new THREE.DataTexture(new Uint8Array(out.data.buffer), S, S); t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
