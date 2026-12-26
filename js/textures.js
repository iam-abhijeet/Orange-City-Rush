// Canvas-generated textures: building facade atlas, road, ground, signboard atlas.
import * as THREE from 'three';
import { rng } from './util.js';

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
  const S = 256, c = canvas(S * 2, S * 2), m = canvas(S * 2, S * 2);
  const g = c.getContext('2d'), k = m.getContext('2d');
  const R = rng(7);
  g.fillStyle = '#f4efe6'; g.fillRect(0, 0, S * 2, S * 2);
  k.fillStyle = '#fff'; k.fillRect(0, 0, S * 2, S * 2);
  // plaster noise
  for (let i = 0; i < 9000; i++) { const v = 225 + R() * 30 | 0; g.fillStyle = `rgba(${v},${v - 4},${v - 10},.35)`; g.fillRect(R() * S * 2, R() * S * 2, 2, 2); }
  const glass = (x, y, w, h) => { const gr = g.createLinearGradient(x, y, x + w * .4, y + h); gr.addColorStop(0, '#6f97b4'); gr.addColorStop(.55, '#3d5f7c'); gr.addColorStop(1, '#2c4560'); g.fillStyle = gr; g.fillRect(x, y, w, h); k.fillStyle = '#000'; k.fillRect(x, y, w, h); };
  const dark = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); k.fillStyle = '#000'; k.fillRect(x, y, w, h); };
  // cell 0 (0,0): residential window with sunshade + grill
  { const x0 = 0, y0 = 0; const wx = x0 + 62, wy = y0 + 70, ww = 132, wh = 110;
    g.fillStyle = 'rgba(0,0,0,.08)'; g.fillRect(x0, y0 + S - 18, S, 18); // floor band shade
    dark(wx - 8, wy - 8, ww + 16, wh + 16, '#e9e2d4');
    glass(wx, wy, ww, wh);
    dark(wx + ww / 2 - 3, wy, 6, wh, '#d8cfc0'); dark(wx, wy + wh * .45, ww, 5, '#d8cfc0');
    for (let i = 1; i < 6; i++) dark(wx + i * ww / 6 - 1, wy, 2, wh, 'rgba(60,50,40,.55)');
    dark(wx - 20, wy - 30, ww + 40, 14, '#cfc6b6'); dark(wx - 20, wy - 16, ww + 40, 6, 'rgba(0,0,0,.25)'); // chajja
    dark(wx - 10, wy + wh + 6, ww + 20, 8, '#d9d1c2');
  }
  // cell 1 (1,0): office glass curtain wall
  { const x0 = S, y0 = 0; glass(x0 + 8, y0 + 30, S - 16, S - 64);
    dark(x0 + S / 2 - 4, y0 + 30, 8, S - 64, '#b9c3c9'); dark(x0 + 8, y0 + S / 2 + 10, S - 16, 5, '#b9c3c9');
    g.fillStyle = 'rgba(255,255,255,.18)'; g.beginPath(); g.moveTo(x0 + 20, y0 + 40); g.lineTo(x0 + 90, y0 + 40); g.lineTo(x0 + 30, y0 + 200); g.lineTo(x0 + 20, y0 + 200); g.fill();
  }
  // cell 2 (0,1): ground-floor shop: shutter half open with lit interior
  { const x0 = 0, y0 = S; dark(x0 + 14, y0 + 70, S - 28, S - 70, '#3a3026');
    const gr = g.createLinearGradient(0, y0 + 150, 0, y0 + S); gr.addColorStop(0, '#ffd99a'); gr.addColorStop(1, '#b88a4a'); g.fillStyle = gr; g.fillRect(x0 + 22, y0 + 150, S - 44, S - 150);
    for (let i = 0; i < 6; i++) dark(x0 + 34 + i * 33, y0 + 165 + (i % 2) * 14, 22, 40, ['#e85a3a', '#3a8fd8', '#f2c21b', '#5bb85b', '#d84aa0', '#ff8f2e'][i]);
    for (let y = 70; y < 150; y += 9) dark(x0 + 14, y0 + y, S - 28, 6, '#9aa0a4');
    dark(x0 + 14, y0 + 70, S - 28, 3, '#6c7276');
    dark(x0, y0 + 20, S, 40, '#e8e0d0'); // sign band (signs overlay)
  }
  // cell 3 (1,1): plain plaster (roofs, side walls)
  { const x0 = S, y0 = S; g.fillStyle = 'rgba(0,0,0,.05)'; for (let i = 0; i < 40; i++) g.fillRect(x0 + R() * S, y0 + R() * S, 30, 1); }
  // combine mask into alpha
  const id = g.getImageData(0, 0, S * 2, S * 2), md = k.getImageData(0, 0, S * 2, S * 2).data;
  for (let i = 0; i < id.data.length; i += 4) id.data[i + 3] = md[i] > 128 ? 255 : 128;
  g.putImageData(id, 0, 0);
  const t = tex(c, false, 8); t.premultiplyAlpha = false; return t;
}

export function roadTexture() {
  const c = canvas(256, 512), g = c.getContext('2d'); const R = rng(3);
  g.fillStyle = '#5b5d63'; g.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 9000; i++) { const v = 70 + R() * 50 | 0; g.fillStyle = `rgba(${v},${v},${v + 4},.5)`; g.fillRect(R() * 256, R() * 512, 2, 2); }
  for (let i = 0; i < 14; i++) { g.fillStyle = 'rgba(30,30,34,.18)'; g.beginPath(); g.ellipse(R() * 256, R() * 512, 10 + R() * 30, 6 + R() * 16, R() * 3, 0, 7); g.fill(); }
  g.fillStyle = '#f4f1e8'; g.fillRect(10, 0, 6, 512); g.fillRect(240, 0, 6, 512);
  g.fillStyle = '#f7d24a'; g.fillRect(124, 30, 8, 200); g.fillRect(124, 286, 8, 200);
  return tex(c, true, 8);
}
export function groundTexture() {
  const c = canvas(512, 512), g = c.getContext('2d'); const R = rng(9);
  g.fillStyle = '#8fb162'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 260; i++) { const x = R() * 512, y = R() * 512, r = 10 + R() * 50; const gr = g.createRadialGradient(x, y, 0, x, y, r); const c1 = R() < .5 ? 'rgba(120,150,70,.35)' : 'rgba(176,170,100,.3)'; gr.addColorStop(0, c1); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); }
  for (let i = 0; i < 6000; i++) { g.fillStyle = R() < .5 ? 'rgba(70,110,40,.35)' : 'rgba(190,200,120,.3)'; g.fillRect(R() * 512, R() * 512, 1.5, 3); }
  // seamless: copy edges blended — cheap approach, draw wrapped
  return tex(c, true, 8);
}
export function pavingTexture() {
  const c = canvas(256, 256), g = c.getContext('2d'); const R = rng(5);
  g.fillStyle = '#cfc6b8'; g.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const v = 190 + R() * 30 | 0; g.fillStyle = `rgb(${v},${v - 8},${v - 18})`; g.fillRect(x * 32 + 1, y * 32 + 1, 30, 30); }
  return tex(c, true, 4);
}

// Signboard atlas: slots of 512x128 (4 columns, 16 rows).
export class SignAtlas {
  constructor() { this.c = canvas(2048, 2048); this.g = this.c.getContext('2d'); this.n = 0; this.g.fillStyle = '#888'; this.g.fillRect(0, 0, 2048, 2048); }
  slot(h = 1) { // rows 0..11: 48 normal slots; rows 12..15: 8 double-height slots
    if (h > 1) { const t = this.t = (this.t ?? -1) + 1; return { x: (t % 4) * 512, y: (12 + 2 * Math.floor(t / 4)) * 128, w: 512, h: 256 }; }
    const col = this.n % 4, row = Math.floor(this.n / 4) % 12; this.n += 1;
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
