// HUD: minimap (rotating with the camera, labels upright), stars, score, health, ammo, speedometer, prompts, toasts.
import { SEGS, AREAS, LAKE, LANDMARKS, METRO, WORLD, areaAt, nearestRoad } from './map.js';
import { FONT } from './textures.js';

const $ = id => document.getElementById(id);
export class HUD {
  constructor(city) {
    this.el = { hud: $('hud'), mm: $('minimap'), hearts: $('hearts'), timer: $('timer'), kmh: $('kmh'), nitro: $('nitro'), place: $('place'), stars: $('stars'), score: $('score'), gain: $('scoreGain'), ammo: $('ammo'), speedo: $('speedo'), prompt: $('prompt'), toast: $('toast'), cross: $('cross'), hurt: $('hurt'), feed: $('feed'), fps: $('fps') };
    this.ctx = this.el.mm.getContext('2d'); this.city = city; this.cache = {}; this.feedItems = []; this.toastT = 0; this.gainT = 0;
    this.buildBase();
  }
  buildBase() {
    const S = 1024, k = S / (WORLD * 2); this.k = k; const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
    const P = (x) => (x + WORLD) * k;
    g.fillStyle = '#8db36a'; g.fillRect(0, 0, S, S);
    g.fillStyle = '#6fa0c8'; g.beginPath(); g.ellipse(P(LAKE.x), P(LAKE.z), LAKE.rx * k, LAKE.rz * k, 0, 0, 7); g.fill();
    g.fillStyle = '#d9cfbf'; for (const b of this.city.buildings) { g.save(); g.translate(P(b.x), P(b.z)); g.rotate(-b.a); g.fillRect(-b.w / 2 * k, -b.d / 2 * k, b.w * k, b.d * k); g.restore(); }
    g.lineCap = 'round';
    for (const pass of [0, 1]) for (const s of SEGS) { g.strokeStyle = pass ? '#4b4e55' : '#f6f1e6'; g.lineWidth = (s.w + (pass ? 0 : 4)) * k; g.beginPath(); g.moveTo(P(s.ax), P(s.az)); g.lineTo(P(s.bx), P(s.bz)); g.stroke(); }
    // metro line (Orange Line feel)
    g.strokeStyle = '#ff7a1a'; g.lineWidth = 5; g.setLineDash([10, 6]); for (const [[ax, az], [bx, bz]] of METRO) { g.beginPath(); g.moveTo(P(ax), P(az)); g.lineTo(P(bx), P(bz)); g.stroke(); } g.setLineDash([]);
    const st = LANDMARKS.station; g.fillStyle = '#c77b4a'; g.fillRect(P(st.x - 38), P(st.z - 10), 76 * k, 20 * k);
    g.fillStyle = '#e0b070'; g.beginPath(); g.arc(P(LANDMARKS.zeroMile.x), P(LANDMARKS.zeroMile.z), 5 * k, 0, 7); g.fill();
    this.icons = [['S', LANDMARKS.zeroMile, '#ff7a1a'], ['P', LANDMARKS.policeStn, '#1d4fbf'], ['G', LANDMARKS.garage, '#e0a21b']];
    this.base = c;
  }
  show(v) { this.el.hud.classList.toggle('hide', !v); }
  minimap(px, pz, yaw, world) {
    const g = this.ctx, W = this.el.mm.width, H = W, k = this.k, zoom = world.driving ? 1.4 : 2.1; // canvas px per base px
    g.save(); g.clearRect(0, 0, W, H); g.beginPath(); g.arc(W / 2, H / 2, W / 2, 0, 7); g.clip();
    g.fillStyle = '#8db36a'; g.fillRect(0, 0, W, H);
    g.translate(W / 2, H / 2); g.rotate(Math.PI + yaw); g.scale(zoom, zoom); g.translate(-(px + WORLD) * k, -(pz + WORLD) * k);
    g.drawImage(this.base, 0, 0);
    const P = x => (x + WORLD) * k;
    // pickups
    for (const it of world.pickups) if (it.alive) { g.fillStyle = it.kind === 'orange' ? '#ff8a1f' : '#2a7fd1'; g.beginPath(); g.arc(P(it.x), P(it.z), 3.2 / zoom * 2, 0, 7); g.fill(); }
    // police
    const blink = Math.floor(performance.now() / 250) % 2;
    for (const v of world.police) { if (v.inactive) continue; g.fillStyle = blink ? '#ff3b3b' : '#3b6bff'; g.beginPath(); g.arc(P(v.pos.x), P(v.pos.z), 5 / zoom * 2, 0, 7); g.fill(); }
    g.restore();
    // labels upright
    g.save(); g.font = `800 ${Math.round(W * 0.06)}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    const c = Math.cos(Math.PI + yaw), s = Math.sin(Math.PI + yaw); const sc = zoom * k;
    for (const a of AREAS) {
      const dx = (a[2] - px) * sc, dz = (a[3] - pz) * sc; const x = dx * c - dz * s + W / 2, y = dx * s + dz * c + H / 2;
      if (Math.hypot(x - W / 2, y - H / 2) > W / 2 - 18) continue;
      g.lineWidth = 5; g.strokeStyle = 'rgba(20,30,20,.75)'; g.strokeText(a[0], x, y); g.fillStyle = '#fff'; g.fillText(a[0], x, y);
    }
    g.font = `800 ${Math.round(W * 0.055)}px ${FONT}`;
    for (const [ch, L, col] of this.icons) { const dx = (L.x - px) * sc, dz = (L.z - pz) * sc; const x = dx * c - dz * s + W / 2, y = dx * s + dz * c + H / 2; if (Math.hypot(x - W / 2, y - H / 2) > W / 2 - 14) continue; g.fillStyle = col; g.beginPath(); g.arc(x, y, 13, 0, 7); g.fill(); g.fillStyle = '#fff'; g.fillText(ch, x, y + 1); }
    g.font = `800 ${Math.round(W * 0.06)}px ${FONT}`;
    // north marker
    const nx = W / 2 + s * (W / 2 - 14), ny = H / 2 - c * (W / 2 - 14);
    g.fillStyle = '#ff7a1a'; g.beginPath(); g.arc(nx, ny, 13, 0, 7); g.fill(); g.fillStyle = '#fff'; g.font = `800 18px ${FONT}`; g.fillText('N', nx, ny + 1);
    // player arrow (always points up = camera forward), rotate by heading relative to camera
    g.translate(W / 2, H / 2); g.rotate(-(world.heading - yaw)); g.fillStyle = '#ffffff'; g.strokeStyle = '#2a1608'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(0, -16); g.lineTo(11, 12); g.lineTo(0, 6); g.lineTo(-11, 12); g.closePath(); g.fill(); g.stroke();
    g.restore();
  }
  set(key, val, f) { if (this.cache[key] !== val) { this.cache[key] = val; f(val); } }
  update(st) {
    const e = this.el;
    this.set('hp', Math.ceil(Math.max(0, st.health) / 12.5), v => { let h = ''; for (let i = 0; i < 4; i++) { const f = v - i * 2; h += `<i class="${f >= 2 ? '' : f === 1 ? 'half' : 'off'}">♥</i>`; } e.hearts.innerHTML = h; });
    this.set('timer', Math.ceil(st.left), v => { e.timer.textContent = `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}`; e.timer.classList.toggle('low', v <= 20); });
    if (st.driving) this.set('nitro', Math.round(st.nitro * 50), v => e.nitro.style.width = (v * 2) + '%');
    this.set('stars', st.stars + (st.flash ? 'f' : ''), () => { [...e.stars.children].forEach((s, i) => s.classList.toggle('on', i < st.stars)); e.stars.classList.toggle('flash', st.flash); });
    this.set('score', st.score, v => e.score.textContent = v.toLocaleString('en-IN'));
    this.set('ammo', st.driving ? '' : st.reloading ? 'RELOADING' : st.mag + '/' + st.reserve, v => { e.ammo.innerHTML = st.driving ? '' : st.reloading ? '<small>Reloading…</small>' : `${st.mag}<small> / ${st.reserve}</small>`; e.ammo.classList.toggle('low', st.mag <= 3); const fa = document.getElementById('fireAmmo'); if (fa) fa.textContent = st.reloading ? '…' : `${st.mag}/${st.reserve}`; });
    this.set('speedo', st.driving ? Math.round(Math.abs(st.speed) * 3.6) : -1, v => { e.speedo.classList.toggle('hide', v < 0); if (v >= 0) e.kmh.textContent = v; });
    this.set('prompt', st.prompt || '', v => { e.prompt.classList.toggle('hide', !v); e.prompt.textContent = v; });
    this.set('cross', st.aim ? (st.crossHit ? 2 : 1) : 0, v => { e.cross.classList.toggle('hide', !v); e.cross.classList.toggle('hit', v === 2); });
    const a = areaAt(st.x, st.z); const nr = nearestRoad(st.x, st.z); const road = nr.d < nr.seg.w / 2 + 6 ? nr.seg.name : '';
    this.set('place', (a ? a[0] : 'Nagpur') + '|' + road, () => { e.place.innerHTML = `${a ? a[0] : 'Nagpur'}<small>${road}</small>`; });
    if (a && a[0] !== this.lastArea) { this.lastArea = a[0]; if (st.time > 1) this.toast(a[0], a[1]); }
    this.toastT -= st.dt; if (this.toastT < 0 && e.toast.classList.contains('show')) e.toast.classList.remove('show');
    this.gainT -= st.dt; if (this.gainT < 0) this.set('gain', '', v => e.gain.textContent = '');
    this.set('hurt', Math.round(st.hurt * 10), v => e.hurt.style.boxShadow = `inset 0 0 120px rgba(255,40,20,${v / 14})`);
    // feed
    const now = st.time; this.feedItems = this.feedItems.filter(f => now - f.t < 4);
    const html = this.feedItems.map(f => `<div>${f.txt}</div>`).join(''); this.set('feed', html, v => e.feed.innerHTML = v);
  }
  toast(title, sub) { this.el.toast.innerHTML = `${title}${sub ? `<small>${sub}</small>` : ''}`; this.el.toast.classList.add('show'); this.toastT = 2.4; }
  gain(txt) { this.el.gain.textContent = txt; this.cache.gain = txt; this.gainT = 1.6; }
  feed(txt, time) { this.feedItems.push({ txt, t: time }); if (this.feedItems.length > 4) this.feedItems.shift(); }
}
