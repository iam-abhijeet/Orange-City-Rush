// Orange City Rush: game loop, player, camera, wanted system, police, quality scaling, menus.
import * as THREE from 'three';
import { installSoftShadows, setSoftness, aimSun } from './shade.js';
import { City } from './city.js';
import { buildHero, buildGirlfriend, rigExtras } from './characters.js';
import { Vehicle, Wheels } from './vehicles.js';
import { Traffic } from './traffic.js';
import { Pedestrians } from './npc.js';
import { Effects, Pickups } from './effects.js';
import { HUD } from './hud.js';
import { Input } from './input.js';
import { Sfx } from './audio.js';
import { SkyDome, MOODS, SKY } from './sky.js';
import { MovingContacts } from './contact.js';
import { Post } from './post.js';
import { Beams } from './beams.js';
import { Mirror, FLAT } from './mirror.js';
import { MotionBlur } from './blur.js';
import { Particles } from './particles.js';
import { onScreen } from './instancing.js';
import { LANDMARKS, ORANGE_STALLS, LAKE, AREAS, CHAI, TRAFFIC_COPS, areaAt } from './map.js';
import { PAINTS } from './vehicles.js';
import { clamp, damp, dampAngle, wrapAngle, isMobileUA, isTouchDevice, rng } from './util.js';
import { FONT } from './textures.js';

const $ = id => document.getElementById(id);
const MOBILE = isMobileUA(); const TOUCH = isTouchDevice();
const QUALITY = [
  { name: 'Low', pr: 0.75, shadow: 0, npc: 14, lod: 0.6, traffic: 6, police: 3, fog: [55, 190], far: 230 },
  { name: 'Medium', pr: 1.0, shadow: 1, npc: 20, lod: 0.75, traffic: 9, police: 4, fog: [80, 270], far: 300 },
  { name: 'High', pr: 1.5, shadow: 2, npc: 32, lod: 1, traffic: 12, police: 4, fog: [110, 350], far: 400 },
];
const HEAT = [0, 30, 120, 260, 450, 700];
const SPAWN = { x: -8.2, z: -26, h: -Math.PI / 2 - 0.35 }; // beside the Zero Mile Stone on Kingsway, Sitabuldi side
const ROUND = 180; // 3-minute score attack

class Game {
  constructor() {
    this.canvas = $('gl');
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    installSoftShadows(); this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene(); this.post = new Post(this.renderer);
    this.camera = new THREE.PerspectiveCamera(60, 1, 0.25, 400); this.camera.layers.enable(FLAT); this.mirror = new Mirror(this.renderer); this.blur = new MotionBlur();
    this.input = new Input(this.canvas); this.sfx = new Sfx();
    this.qAuto = true; this.q = MOBILE ? 1 : 2; this.fpsWin = []; this.lowCount = 0; this.showFps = false; this.mood = 'evening';
    try { const s = JSON.parse(localStorage.getItem('ocr_settings') || '{}'); if (s.q !== undefined && s.q !== 'auto') { this.qAuto = false; this.q = s.q; } if (s.snd === false) this.sfx.setOn(false); if (s.fps) this.showFps = true; if (MOODS[s.sky]) this.mood = s.sky; } catch (e) { }
    this.state = 'title'; this.time = 0; this.char = 0; this.frameMs = []; this.forced = null;
    this.setupScene(); this.bindUI(); this.resize(); addEventListener('resize', () => this.resize()); addEventListener('orientationchange', () => setTimeout(() => this.resize(), 200));
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.state === 'play') this.pause(true); });
    Vehicle.view(this.camera);
    this.last = performance.now(); requestAnimationFrame(t => this.frame(t));
  }
  // ---------------- scene ----------------
  setMood(key) { // sky, sunlight or moonlight, soft light and haze all change together
    const M = MOODS[key] || MOODS.evening; this.mood = MOODS[key] ? key : 'evening'; const soft = this.skyDome.use(this.mood);
    this.horizon.copy(M.fog); this.scene.fog.color.copy(M.fog); this.particles.setMood(this.mood); this.post.setMood(this.mood); this.sun.color.copy(M.light); this.sun.intensity = M.power;
    this.hemi.color.setRGB(1, 1, 1).lerp(soft, M.softMix); if (M.night) this.hemi.color.multiply(M.fallback).multiplyScalar(1.4); this.hemi.groundColor.copy(M.ground); this.hemi.intensity = M.soft;
    if (this.city && this.city.mat.sign) this.city.setLamps(); setSoftness(this.sun, this.sun.shadow.camera.right, this.mood); if (this.player) this.placeSun(this.player.x, this.player.z);
    for (const b of document.querySelectorAll('.skyOpt button')) b.classList.toggle('on', b.dataset.sky === this.mood);
  }
  setupScene() {
    const s = this.scene;
    this.horizon = new THREE.Color();
    s.fog = new THREE.Fog(this.horizon, 110, 350); s.background = this.horizon;
    this.hemi = new THREE.HemisphereLight(0xffe0bd, 0x6f6a55, 1.35); s.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffc58a, 2.7); this.sun.castShadow = true; s.add(this.sun); s.add(this.sun.target);
    const sc = this.sun.shadow.camera; sc.left = -45; sc.right = 45; sc.top = 45; sc.bottom = -45; sc.near = 1; sc.far = 260; this.sun.shadow.bias = -0.0003; this.sun.shadow.normalBias = 0.04;
    this.sunDir = SKY.sun.value;
    this.skyDome = new SkyDome(this.renderer, s, MOBILE ? 1024 : 2048); this.sky = this.skyDome.mesh; this.particles = new Particles(s); this.setMood(this.mood);
    this.wheels = new Wheels(s, 150); this.effects = new Effects(s); this.contacts = new MovingContacts(s); this.beams = new Beams(s);
    // blob shadow for low quality
    const blobTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(0,0,0,.45)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
    this.blob = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.4).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false })); this.blob.renderOrder = 1; s.add(this.blob);
  }
  async buildWorld() {
    if (this.city) return;
    const bar = $('loadBar'), msg = $('loadMsg');
    try { await Promise.race([document.fonts.load(`800 40px "Baloo 2"`), new Promise(r => setTimeout(r, 1800))]); } catch (e) { }
    this.city = new City(this.scene); await this.city.build((m, p) => { msg.textContent = m; bar.style.width = (p * 100) + '%'; });
    this.city.setLamps(); this.particles.build(this.renderer, this.city); this.col = this.city.col; this.hud = new HUD(this.city);
    const fix = [];
    for (const [x, z] of TRAFFIC_COPS) fix.push(['traffic', x, z, Math.atan2(-x, -z)]);
    for (const [x, z, a] of CHAI) fix.push(['chai', x - Math.sin(a) * 1.3, z - Math.cos(a) * 1.3, a]);
    for (const [x, z, a] of ORANGE_STALLS) fix.push(['santra', x - Math.sin(a) * 1.3, z - Math.cos(a) * 1.3, a]);
    this.peds = new Pedestrians(this.scene, this.col, 34, fix); this.peds.groundAt = (x, z) => this.city.groundAt(x, z);
    this.traffic = new Traffic(this.scene, this.col);
    // parked rides near spawn
    this.parked = [];
    const park = (type, paint, x, z, h) => { const v = new Vehicle(this.scene, type, paint); v.place(x, z, h); v.driver = null; v.home = [x, z, h]; this.parked.push(v); return v; };
    park('car', '#1f8a8a', -4.6, -38, Math.PI); park('bike', '#d42a2a', -4.4, -18, Math.PI); park('auto', '#000', -6.6, 24, Math.PI); park('car', '#c0392b', -6.6, 52, Math.PI); park('car', '#f1c40f', -16, -48, 0.8); park('bike', '#e67e22', 133, 44, -Math.PI / 2); park('car', '#1f8a70', -300, -196, 0);
    // pickups
    const oranges = ORANGE_STALLS.map(([x, z, a]) => [x + Math.cos(a) * 3.2, z - Math.sin(a) * 3.2]).concat([[-17, -6], [-70, 63], [-292, -205], [-232, -258], [-350, -258], [132, 40], [-72, -70], [36, 330], [300, -300], [-200, 120], [90, -170], [70, 170], [-70, 170], [0, 250], [-260, 0]]);
    const ammo = [[-20, 52], [-130, 10], [110, 60], [-60, -120], [60, -200], [-230, 60], [20, 200], [-300, -170], [200, -150], [250, 100]];
    this.pickups = new Pickups(this.scene, { oranges, ammo });
    this.rigs = [buildHero(), buildGirlfriend()];
    for (const r of this.rigs) this.scene.add(r.root);
    this.applyQuality(true);
    window.ocr && (window.ocr.ready = true);
  }
  // ---------------- UI ----------------
  bindUI() {
    $('playBtn').onclick = async () => { this.sfx.unlock(); $('title').classList.add('hide'); $('loading').classList.remove('hide'); await this.buildWorld(); $('loading').classList.add('hide'); this.enterSelect(); };
    $('c0').onclick = () => this.pick(0); $('c1').onclick = () => this.pick(1);
    $('backBtn').onclick = () => { $('select').classList.add('hide'); $('title').classList.remove('hide'); this.state = 'title'; };
    $('startBtn').onclick = () => { this.sfx.unlock(); this.startRun(); };
    $('againBtn').onclick = () => { this.sfx.unlock(); this.startRun(); };
    $('changeBtn').onclick = () => { $('results').classList.add('hide'); this.enterSelect(); };
    $('pauseBtn').onclick = () => this.pause(true);
    $('resumeBtn').onclick = () => this.pause(false);
    $('quitBtn').onclick = () => { this.pause(false); this.endRun('quit'); };
    for (const b of $('qOpt').querySelectorAll('button')) b.onclick = () => { const v = b.dataset.q; if (v === 'auto') { this.qAuto = true; } else { this.qAuto = false; this.q = +v; this.applyQuality(); } this.saveSettings(); this.refreshPause(); };
    for (const b of document.querySelectorAll('.skyOpt button')) b.onclick = () => { this.setMood(b.dataset.sky); this.saveSettings(); };
    $('sndBtn').onclick = () => { this.sfx.setOn(!this.sfx.on); this.saveSettings(); this.refreshPause(); };
    $('fpsBtn').onclick = () => { this.showFps = !this.showFps; this.saveSettings(); this.refreshPause(); };
    $('ctrlHint').textContent = TOUCH && MOBILE ? '3-minute score attack · left thumb moves, right thumb looks · big buttons for everything' : '3-minute score attack · WASD move · Shift sprint/nitro · Space jump/drift · mouse look · right-click aim · click fire · R reload · E enter · H horn';
    $('helpTxt').innerHTML = TOUCH && MOBILE ? '3 minutes to score as much as you can. On foot: left-side joystick to walk, right side drag to look. FIRE shoots (it locks on when you are not aiming), AIM toggles over-the-shoulder view, E enters or leaves rides and buys chai or a santra at stalls. While driving the joystick is replaced by left and right steering buttons, plus GAS, BRAKE (reverse), DRIFT (wheelie on a bike), NITRO and HORN. Getting busted costs 20% of your score and sends you back to Zero Mile. The garage in Dharampeth repairs and repaints your ride.' : '3 minutes to score as much as you can. WASD or arrows to move, Shift to sprint (nitro in a vehicle), Space to jump (handbrake drift, or wheelie on a bike). Drag with the mouse to look and scroll to zoom. Hold right mouse to aim and left-click to fire; a quick left-click fires from the hip with lock-on. R reloads, E enters or exits rides and buys chai or a santra at stalls, H honks, Esc pauses. Getting busted costs 20% of your score and sends you back to Zero Mile. The garage in Dharampeth repairs and repaints your ride.';
  }
  saveSettings() { try { localStorage.setItem('ocr_settings', JSON.stringify({ q: this.qAuto ? 'auto' : this.q, snd: this.sfx.on, fps: this.showFps, sky: this.mood })); } catch (e) { } }
  refreshPause() {
    for (const b of $('qOpt').querySelectorAll('button')) b.classList.toggle('on', this.qAuto ? b.dataset.q === 'auto' : +b.dataset.q === this.q && b.dataset.q !== 'auto');
    $('sndBtn').textContent = this.sfx.on ? 'On' : 'Off'; $('fpsBtn').textContent = this.showFps ? 'On' : 'Off'; $('fps').classList.toggle('hide', !this.showFps);
  }
  pause(on) {
    if (on && this.state === 'play') { this.state = 'paused'; $('pause').classList.remove('hide'); this.refreshPause(); this.input.enabled = false; this.sfx.setEngine(false, 0, 1); this.sfx.setSiren(false); }
    else if (!on && this.state === 'paused') { this.state = 'play'; $('pause').classList.add('hide'); this.input.enabled = true; this.last = performance.now(); }
  }
  enterSelect() {
    this.state = 'select'; this.hud.show(false); $('touch').classList.add('hide'); $('select').classList.remove('hide');
    this.cleanupRun();
    for (let i = 0; i < 2; i++) { const r = this.rigs[i]; this.scene.add(r.root); r.root.visible = true; r.root.position.set(SPAWN.x - 0.6 + i * 1.2, this.city.groundAt(SPAWN.x - 0.6 + i * 1.2, SPAWN.z - 4), SPAWN.z - 4); r.root.rotation.set(0, 0, 0); r.blaster.visible = false; }
    this.selT = 0; this.pick(this.char);
  }
  pick(i) { this.char = i; $('c0').classList.toggle('on', i === 0); $('c1').classList.toggle('on', i === 1); this.sfx.click(); }
  // ---------------- run lifecycle ----------------
  cleanupRun() {
    if (!this.city) return;
    const p = this.player; if (p && p.vehicle) this.exitVehicle(true);
    this.traffic.clearPolice(); this.effects.clear(); this.particles.clear();
  }
  startRun() {
    $('select').classList.add('hide'); $('results').classList.add('hide');
    this.cleanupRun();
    const rig = this.rigs[this.char]; this.rigs[1 - this.char].root.visible = false;
    this.scene.add(rig.root); rig.root.visible = true;
    this.player = { rig, x: SPAWN.x, z: SPAWN.z, y: 0, vy: 0, vx: 0, vz: 0, heading: SPAWN.h, speed: 0, onGround: true, vehicle: null, aimT: 0, stumble: 0, kx: 0, kz: 0 };
    this.run = { score: 0, heat: 0, stars: 0, maxStars: 0, health: 100, mag: 12, reserve: 72, reloadT: 0, fireCd: 0, unseen: 0, bust: 0, stunned: 0, escapes: 0, oranges: 0, eaten: 0, chai: 0, wheelies: 0, busted: 0, dist: 0, t: 0, left: ROUND, lastHurt: -10, policeCd: 0, hurt: 0, carjacks: 0, copsStopped: 0, nitro: 1, wheelieT: 0, cool: {} };
    this.introT = 0;
    for (const v of this.parked) { v.place(...v.home); v.driver = null; v.disabled = false; v.health = 100; v.group.visible = true; }
    this.cam = { yaw: SPAWN.h, pitch: 0.26, dist: 5.2, d: 5.2, lastDrag: -9, fov: 60 }; this._camInit = false;
    this.pickups.reset(); this.applyQuality(true);
    this.traffic.populate(SPAWN.x, SPAWN.z); this.peds.populate(SPAWN.x, SPAWN.z);
    this.state = 'play'; this.input.enabled = true; this.input.resetTouchAim();
    this.hud.show(true); $('touch').classList.toggle('hide', !(TOUCH && (MOBILE || this.input.usingTouch))); document.body.classList.toggle('touch', TOUCH && MOBILE);
    this.time = 0; this.hud.lastArea = null; this.hud.feedItems = []; this.exitPending = false;
    this.hud.toast('Zero Mile', 'Sitabuldi · 3 minutes on the clock'); this.hud.feed('Score attack: oranges, toy chaos, police escapes. Chai and santra stalls give health.', 0);
    this.last = performance.now(); this.updateTouchMode(false);
  }
  endRun(kind) {
    if (this.state !== 'play') return;
    this.state = 'results'; this.input.enabled = false; this.sfx.setEngine(false, 0, 1); this.sfx.setSiren(false);
    const r = this.run; let best = 0; try { best = +(localStorage.getItem('ocr_best') || 0); if (r.score > best) { localStorage.setItem('ocr_best', r.score); } } catch (e) { }
    const title = { time: 'TIME UP', quit: 'RUN OVER' }[kind] || 'TIME UP';
    $('resTitle').textContent = title;
    $('resSub').textContent = kind === 'time' ? 'Final score' : 'You ended the run early. Final score';
    const mm = Math.floor(r.t / 60), ss = Math.floor(r.t % 60).toString().padStart(2, '0');
    const items = [['Final score', r.score.toLocaleString('en-IN')], ['Best', Math.max(best, r.score).toLocaleString('en-IN') + (r.score > best && r.score > 0 ? ' · new!' : '')], ['Police escapes', r.escapes], ['Wheelies', r.wheelies], ['Santre khaaye', r.eaten + r.oranges], ['Chai', r.chai], ['People stunned', r.stunned], ['Highest wanted', '★'.repeat(r.maxStars) || 'none'], ['Police jeeps stopped', r.copsStopped], ['Busted', r.busted]];
    $('resStats').innerHTML = items.map(([k, v]) => `<div>${k}<b>${v}</b></div>`).join('');
    $('touch').classList.add('hide');
    this.hud.toast(title, ''); this.sfx.escape();
    setTimeout(() => { $('results').classList.remove('hide'); }, kind === 'quit' ? 0 : 1300);
    this.endT = 0;
  }
  // ---------------- quality ----------------
  applyQuality(force) {
    const Q = QUALITY[this.q]; const dpr = window.devicePixelRatio || 1;
    const pr = Math.min(dpr, MOBILE ? Math.min(Q.pr, 1.25) : Q.pr);
    this.renderer.setPixelRatio(pr); this.renderer.setSize(innerWidth, innerHeight, false);
    this.scene.fog.near = Q.fog[0]; this.scene.fog.far = Q.fog[1]; this.camera.far = Q.far; this.camera.updateProjectionMatrix();
    this.sun.castShadow = Q.shadow > 0; const ms = Q.shadow === 2 ? 2048 : 1024;
    if (this.sun.shadow.mapSize.x !== ms) { this.sun.shadow.mapSize.set(ms, ms); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; }
    const sc = this.sun.shadow.camera; const ext = Q.shadow === 2 ? 50 : 30; sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext; sc.updateProjectionMatrix(); setSoftness(this.sun, ext, this.mood);
    if (this.city) {
      this.city.setShadows(Q.shadow); this.peds.renderer.setShadows(Q.shadow > 0);
      this.peds.setCount(Q.npc); this.traffic.setCount(Q.traffic); this.policeMax = Q.police;
      this.blob.visible = Q.shadow === 0; this.wheels.setShadows(Q.shadow > 0);
    }
    this.particles.setLevel(this.q); this.renderer.shadowMap.needsUpdate = true;
  }
  autoQuality(dt) {
    if (!this.qAuto || this.state !== 'play' || this.time < 4) return;
    this.fpsWin.push(dt); if (this.fpsWin.length < 90) return;
    const avg = this.fpsWin.reduce((a, b) => a + b, 0) / this.fpsWin.length; const fps = 1 / avg; this.fpsWin.length = 0;
    const target = MOBILE ? 30 : 50;
    if (fps < 50 && this.beams.on && this.q > 0 && SKY.lamps.value > 0) { if (++this.lowCount >= 2) { this.beams.on = false; this.lowCount = 0; } return; } // headlight beams are the first thing to go
    if (fps < 50 && this.mirror.on && this.q > 0) { if (++this.lowCount >= 2) { this.mirror.on = false; this.lowCount = 0; } return; } // then the city in the puddles
    if (fps < 50 && this.blur.on && this.q > 0) { if (++this.lowCount >= 2) { this.blur.on = false; this.lowCount = 0; } return; } // then the motion blur
    if (fps < target - 3 && this.q > 0) { this.lowCount++; if (this.lowCount >= 2) { this.q--; this.lowCount = 0; this.applyQuality(); this.hud.feed(`Graphics set to ${QUALITY[this.q].name} for smoother play`, this.time); } }
    else { this.lowCount = 0; if (fps > (MOBILE ? 55 : 59) && this.q < (MOBILE ? 1 : 2) && this.time > 30 && !this.raisedOnce) { this.raisedOnce = true; this.q++; this.applyQuality(); } }
  }
  resize() {
    const w = innerWidth, h = innerHeight; this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    document.documentElement.style.setProperty('--mm', Math.round(clamp(Math.min(w, h) * 0.27, 110, 190)) + 'px');
    $('rotateTip').classList.toggle('hide', !(TOUCH && MOBILE && h > w));
  }
  updateTouchMode(driving) {
    const show = (id, v) => $(id).classList.toggle('hide', !v);
    show('bGas', driving); show('bBrake', driving); show('bHand', driving); show('bNitro', driving); show('bHorn', driving); show('bLeft', driving); show('bRight', driving); this.input.setDriveMode(driving); show('bShoot', !driving); show('bAim', !driving); show('bJump', !driving); show('bReload', !driving);
  }
  // ---------------- main loop ----------------
  frame(now) {
    requestAnimationFrame(t => this.frame(t));
    const raw = (now - this.last) / 1000; this.last = now; const dt = Math.min(0.05, Math.max(0.0005, raw));
    const t0 = performance.now();
    if (this.state === 'play') this.update(dt);
    else if (this.state === 'select') this.updateSelect(dt);
    else if (this.state === 'results') { this.endT = (this.endT || 0) + dt; this.updateWorldIdle(dt); }
    else if (this.state === 'title' || this.state === 'paused') { if (this.state === 'title') this.titleCam(dt); }
    const t1 = performance.now(); this.updMs = damp(this.updMs || 0, t1 - t0, 5, dt);
    if (this.city) this.city.update(this.time, this.camera, this.sunDir, QUALITY[this.q].lod);
    this.sky.position.copy(this.camera.position);
    if (this.city && this.peds) this.updateContacts();
    const live = this.state === 'play' || this.state === 'results'; this.particles.update(this.time, this.state === 'paused' ? 0 : dt, this.camera, live ? this.allVehicles() : null, innerHeight * this.renderer.getPixelRatio());
    const t2 = performance.now(); this.draw(); this.renMs = damp(this.renMs || 0, performance.now() - t2, 5, dt);
    const ms = performance.now() - t0; this.frameMs.push(raw * 1000); if (this.frameMs.length > 240) this.frameMs.shift(); this.cpuMs = damp(this.cpuMs || ms, ms, 5, dt);
    if (this.showFps && this.state === 'play') { this.fpsT = (this.fpsT || 0) + dt; if (this.fpsT > 0.5) { this.fpsT = 0; const a = this.frameMs.slice(-60); const f = 1000 / (a.reduce((x, y) => x + y, 0) / a.length); $('fps').textContent = `${f.toFixed(0)} fps · ${this.post.drawn.calls} draws · ${QUALITY[this.q].name}`; } }
    this.autoQuality(raw);
  }
  draw() {
    this.mirror.render(this.scene, this.camera, SKY.mirrorY.value, [0, 0.34, 0.45][this.q], 2, this.q > 1 ? 140 : 90, (eye, far) => this.city ? this.city.hideFar(eye, far) : () => { });
    const blur = this.q > 0 && this.blur.on ? this.blur : null, ride = this.state === 'play' && this.player.vehicle; if (blur) blur.aim(this.camera, ride, ride ? this.allVehicles() : [], this.q > 1);
    this.post.render(this.scene, this.camera, this.q > 0 ? MOODS[this.mood].bloom : 0, MOBILE ? 0 : 4, blur);
  }
  // soft dark patches under everything that moves
  updateContacts() {
    const C = this.contacts, eye = this.camera.position; C.begin();
    for (const v of this.allVehicles()) { if (!v.group.visible) continue; const d = Math.hypot(v.pos.x - eye.x, v.pos.z - eye.z); if (d < 95 && onScreen(v.pos.x, 0.5, v.pos.z, 3.2)) C.vehicle(v, d < 22); }
    for (const n of this.peds.all()) if (n.active && n.visible && Math.hypot(n.x - eye.x, n.z - eye.z) < 60 && onScreen(n.x, 0.3, n.z, 0.8)) C.person(n.x, Math.max(0.05, n.lift || 0) + 0.035, n.z, n.y, n.heading);
    if (this.state === 'select') for (const r of this.rigs) C.person(r.root.position.x, Math.max(0.05, r.root.position.y) + 0.035, r.root.position.z, 0, 0);
    else if (this.player && !this.player.vehicle) { const p = this.player; C.person(p.x, Math.max(0.05, p.lift || 0) + 0.035, p.z, p.y, p.heading); }
    C.end();
    this.beams.update(this.allVehicles(), eye, this.col, onScreen, this.time, this.q > 0 && this.beams.on);
  }
  titleCam(dt) { this.time += dt; const a = this.time * 0.05; this.camera.position.set(Math.cos(a) * 140, 70, Math.sin(a) * 140); this.camera.lookAt(0, 0, 0); }
  updateSelect(dt) {
    this.time += dt; this.selT += dt;
    for (let i = 0; i < 2; i++) { const r = this.rigs[i]; const on = i === this.char; r.root.rotation.y = damp(r.root.rotation.y, on ? Math.sin(this.selT * 0.6) * 0.5 : (i === 0 ? 0.5 : -0.5), 3, dt); r.root.position.z = damp(r.root.position.z, SPAWN.z - 4 + (on ? 0.45 : 0), 6, dt); r.animate(dt, { speed: 0 }); rigExtras(r, dt, 0); }
    const portrait = innerHeight > innerWidth;
    this.camera.position.set(SPAWN.x, 1.25, SPAWN.z - 4 + (portrait ? 5.6 : 4.6)); this.camera.lookAt(SPAWN.x, portrait ? 0.75 : 0.72, SPAWN.z - 4); this.camera.fov = 45; this.camera.updateProjectionMatrix();
    this.placeSun(SPAWN.x, SPAWN.z);
    this.wheels.begin(); for (const v of this.allVehicles()) v.sync(this.time, this.wheels); this.wheels.end();
    this.peds.renderer.update([]);
  }
  updateWorldIdle(dt) {
    this.time += dt; const p = this.player; if (!p) return;
    this.updateVehiclesAI(dt); this.effects.update(dt, this.time);
    this.peds.update(dt, { px: p.x, pz: p.z, vehicles: this.allVehicles().filter(v => !v.inactive), camFx: 0, camFz: 1 });
    this.cam.yaw += dt * 0.15; this.updateCamera(dt, true);
  }
  allVehicles() { return this.parked.concat(this.traffic.cars.filter(v => !v.inactive), this.traffic.police.filter(v => !v.inactive)); }
  placeSun(x, z) { aimSun(this.sun, this.sunDir, x, z); }

  update(dt) {
    this.time += dt; const run = this.run; run.t += dt; const p = this.player;
    let inp = this.input.read(); if (this.forced) inp = Object.assign(inp, this.forced, { jump: this.forced.jump && !(this.forced.jump = false) });
    if (inp.pause) { this.pause(true); return; }
    if (inp.touch && $('touch').classList.contains('hide') && TOUCH) $('touch').classList.remove('hide');
    // camera look input
    const sens = inp.touch ? 0.0062 : 0.0045;
    if (inp.lookDx || inp.lookDy) { this.cam.yaw -= inp.lookDx * sens; this.cam.pitch = clamp(this.cam.pitch + inp.lookDy * sens, -0.35, 1.15); this.cam.lastDrag = this.time; }
    if (inp.zoom) this.cam.dist = clamp(this.cam.dist + inp.zoom * 0.9, 3, 14);
    run.fireCd -= dt; run.policeCd -= dt;
    if (p.vehicle) this.updateDriving(dt, inp); else this.updateOnFoot(dt, inp);
    // vehicles, peds, effects
    this.updateVehiclesAI(dt);
    this.vehicleCollisions(dt);
    const vs = this.allVehicles();
    const camF = this._camF || (this._camF = new THREE.Vector3()); this.camera.getWorldDirection(camF);
    const visible = this.peds.update(dt, { px: p.x, pz: p.z, vehicles: vs, camFx: camF.x, camFz: camF.z });
    this.npcVehicleHits(vs);
    for (const n of this.peds.list) if (n.justStunned) { n.justStunned = false; this.effects.dizzy(n, 3, 4.5); }
    this.effects.update(dt, this.time); this.pickups.update(dt, this.time);
    // pickups
    for (const k of this.pickups.collect(p.x, p.z, p.vehicle ? 2.6 : 1.5)) {
      if (k === 'orange') { run.oranges++; this.addScore(100, 'Nagpur orange'); } else { run.reserve = Math.min(144, run.reserve + 36); this.hud.feed('Foam darts +36', this.time); }
      this.sfx.pickup();
    }
    this.updateWanted(dt);
    // health regen when calm
    if (run.stars === 0 && this.time - run.lastHurt > 5) run.health = Math.min(100, run.health + dt * 6);
    run.hurt = Math.max(0, run.hurt - dt * 1.5);
    if (run.health <= 0) { this.caught('ko'); }
    run.left -= dt; if (run.left <= 0) { run.left = 0; this.endRun('time'); return; }
    this.updateCamera(dt);
    // wheels
    this.wheels.begin(); for (const v of vs) { if (v.group.visible) v.sync(this.time, this.wheels); } this.wheels.end();
    // sound
    const pv = p.vehicle; this.sfx.setEngine(!!pv, pv ? pv.speed : 0, pv ? pv.T.max : 1);
    let nearCop = 999; for (const c of this.traffic.police) if (!c.inactive && c.siren) nearCop = Math.min(nearCop, Math.hypot(c.pos.x - p.x, c.pos.z - p.z)); this.sfx.setSiren(nearCop < 140, nearCop);
    // HUD
    const v = p.vehicle;
    this.hud.update({ dt, time: this.time, health: run.health, stars: run.stars, flash: run.stars > 0 && run.unseen > 0.6, score: run.score, mag: run.mag, reserve: run.reserve, reloading: run.reloadT > 0, driving: !!v, speed: v ? v.speed : 0, prompt: this.prompt, aim: this.aiming || (inp.touch && !v), crossHit: this.crossHit, x: p.x, z: p.z, hurt: run.hurt, left: run.left, nitro: run.nitro, vhp: v ? v.health : -1 });
    this.mmT = (this.mmT || 0) + dt; if (this.mmT > (MOBILE ? 1 / 15 : 1 / 30)) { this.mmT = 0; this.hud.minimap(p.x, p.z, this.cam.yaw, { driving: !!v, pickups: this.pickups.items, police: this.traffic.police, heading: v ? v.heading : p.heading }); }
    { const f = this.camera.getWorldDirection(this._fwd || (this._fwd = new THREE.Vector3())), k = this.sun.shadow.camera.right * 0.45 / Math.max(0.3, Math.hypot(f.x, f.z)); this.placeSun(p.x + f.x * k, p.z + f.z * k); } // most of the shadow map lies ahead of the camera
    this.blob.position.set(p.x, 0.06, p.z); this.blob.visible = QUALITY[this.q].shadow === 0 && !v;
  }
  // ---------------- player on foot ----------------
  updateOnFoot(dt, inp) {
    const p = this.player, run = this.run, rig = p.rig;
    const aiming = this.aiming = inp.aim && p.stumble <= 0;
    // movement relative to camera
    const fx = Math.sin(this.cam.yaw), fz = Math.cos(this.cam.yaw), rx = -fz, rz = fx;
    let mx = inp.mx, my = inp.my; let wantX = fx * my + rx * mx, wantZ = fz * my + rz * mx; const mag = Math.min(1, Math.hypot(wantX, wantZ));
    const sprint = inp.sprint && !aiming; const maxSp = aiming ? 2.4 : sprint ? 7.0 : 3.3;
    const tsp = mag * maxSp; p.speed = damp(p.speed, p.stumble > 0 ? 0 : tsp, 10, dt);
    if (mag > 0.05) { const h = Math.atan2(wantX, wantZ); if (!aiming) p.heading = dampAngle(p.heading, h, 12, dt); p.mdx = wantX / mag; p.mdz = wantZ / mag; }
    if (aiming || p.aimT > 0) p.heading = dampAngle(p.heading, this.cam.yaw, 20, dt);
    const mdx = p.mdx || 0, mdz = p.mdz || 0;
    let nx = p.x + mdx * p.speed * dt + p.kx * dt, nz = p.z + mdz * p.speed * dt + p.kz * dt; p.kx *= Math.exp(-4 * dt); p.kz *= Math.exp(-4 * dt);
    // jump & gravity
    if (inp.jump && p.onGround && p.stumble <= 0) { p.vy = 5.6; p.onGround = false; }
    p.vy -= 16 * dt; p.y += p.vy * dt; if (p.y <= 0) { p.y = 0; p.vy = 0; p.onGround = true; }
    const o = this.col.resolve(nx, nz, 0.33); nx = o.x; nz = o.z;
    // vehicles block the player
    for (const v of this.allVehicles()) { for (const off of v.circles) { const cx = v.pos.x + v.fx * off, cz = v.pos.z + v.fz * off; const dx = nx - cx, dz = nz - cz, d = Math.hypot(dx, dz), m = v.radius + 0.33; if (d < m && d > 1e-4) { nx = cx + dx / d * m; nz = cz + dz / d * m; } } }
    // push pedestrians
    for (const n of this.peds.list) { if (!n.active || n.state === 'knock') continue; const dx = n.x - nx, dz = n.z - nz, d = Math.hypot(dx, dz); if (d < 0.6 && d > 1e-4) { n.x = nx + dx / d * 0.6; n.z = nz + dz / d * 0.6; if (p.speed > 5 && n.state === 'walk') this.peds.scare(n.x, n.z, 1, { x: nx, z: nz }); } }
    p.x = nx; p.z = nz; p.stumble -= dt; p.aimT -= dt;
    // shooting
    run.reloadT = Math.max(0, run.reloadT - dt);
    if (run.reloadT === 0 && run.reloading) { const need = 12 - run.mag; const take = Math.min(need, run.reserve); run.mag += take; run.reserve -= take; run.reloading = false; }
    if (inp.reload && !run.reloading && run.mag < 12 && run.reserve > 0) this.startReload();
    if ((inp.fire || (inp.fireHeld && run.fireCd <= 0)) && p.stumble <= 0) this.fire(aiming, inp.touch);
    // animation
    p.lift = damp(p.lift || 0, this.city.groundAt(p.x, p.z), 14, dt); rig.root.position.set(p.x, p.y + p.lift, p.z); rig.root.rotation.set(0, p.heading, 0);
    rig.blaster.visible = aiming || p.aimT > 0 || run.reloading;
    rig.animate(dt, { speed: p.speed, run: clamp((p.speed - 3.3) / 3.7, 0, 1), air: !p.onGround, aim: aiming || p.aimT > 0, aimPitch: -this.cam.pitch + 0.25, reload: run.reloading ? 1 - run.reloadT / 1.3 : 0, stunned: p.stumble > 0.3 });
    rigExtras(rig, dt, p.speed);
    // enter vehicle prompt
    let best = null, bd = 99;
    for (const v of this.allVehicles()) { if (v.disabled) continue; const d = Math.hypot(v.pos.x - p.x, v.pos.z - p.z) - v.T.len / 2; if (d < 1.6 && d < bd) { bd = d; best = v; } }
    const tch = inp.touch || (TOUCH && MOBILE);
    this.prompt = best ? `${tch ? 'Tap E' : 'Press E'} to ${best.driver === 'ai' || best.driver === 'police' ? 'take the' : 'ride the'} ${best.type === 'bike' ? 'bike' : best.type === 'auto' ? 'auto-rickshaw' : best.type === 'police' ? 'police car' : 'car'}` : (run.mag === 0 && run.reserve > 0 && !run.reloading ? (tch ? 'Tap R to reload' : 'Press R to reload') : '');
    // chai tapri and santra stalls
    let shop = null; const isGF = this.char === 1;
    for (const [x, z] of CHAI) if (Math.hypot(x - p.x, z - p.z) < 3.2) shop = { kind: 'chai', x, z };
    if (!shop) for (const [x, z] of ORANGE_STALLS) if (Math.hypot(x - p.x, z - p.z) < 3) shop = { kind: 'santra', x, z };
    if (shop && !best) {
      const key = shop.kind + shop.x + ',' + shop.z; const ready = (run.cool[key] || 0) < this.time;
      this.prompt = shop.kind === 'chai' ? (ready ? `Chaiwala: "Garam chai, saab!" ${tch ? 'Tap E' : 'Press E'} for chai (+health)` : 'Chaiwala: "Abhi abhi to pi thi!"') : (ready ? `Santra wala: "Nagpur ke santre!" ${tch ? 'Tap E' : 'Press E'} to eat one (+health)` : 'Santra wala: "Thodi der mein aur!"');
      if (inp.enter && ready) {
        run.cool[key] = this.time + 25;
        if (shop.kind === 'chai') { run.chai++; run.health = Math.min(100, run.health + 35); this.addScore(10, 'Chai pi li'); }
        else { run.eaten++; run.health = Math.min(100, run.health + (isGF ? 40 : 20)); this.addScore(isGF ? 40 : 20, isGF ? 'Santra khaaya (bonus health)' : 'Santra khaaya'); }
        this.sfx.pickup(); inp.enter = false;
      }
    }
    if (inp.enter && best) this.enterVehicle(best);
    run.dist += 0;
  }
  startReload() { const run = this.run; run.reloading = true; run.reloadT = 1.3; this.sfx.reload(); }
  fire(aiming, touch) {
    const run = this.run, p = this.player;
    if (run.reloading) return;
    if (run.mag <= 0) { this.sfx.click(); if (run.reserve > 0) this.startReload(); run.fireCd = 0.3; return; }
    if (run.fireCd > 0) return; run.fireCd = 0.2; run.mag--; p.aimT = Math.max(p.aimT, 0.7); this.sfx.pew();
    const cam = this.camera; const o = cam.position.clone(); const d = new THREE.Vector3(); cam.getWorldDirection(d);
    // aim assist when firing from the hip (and always a little on touch)
    {
      let best = null, bs = aiming ? (touch ? 0.12 : 0.06) : touch ? 0.5 : 0.32;
      const consider = (x, y, z, obj) => { const tx = x - o.x, ty = y - o.y, tz = z - o.z; const L = Math.hypot(tx, ty, tz); if (L > 45 || L < 1) return; const dot = (tx * d.x + ty * d.y + tz * d.z) / L; const ang = Math.acos(clamp(dot, -1, 1)); if (ang < bs && this.col.los(p.x, p.z, x, z, 1.2)) { bs = ang; best = [x, y, z]; } };
      for (const n of this.peds.list) if (n.active && n.visible && n.state !== 'stun') consider(n.x, 1.1 * n.look.height + n.y, n.z, n);
      for (const v of this.traffic.police) if (!v.inactive && !v.disabled) consider(v.pos.x, 0.9, v.pos.z, v);
      if (best) d.set(best[0] - o.x, best[1] - o.y, best[2] - o.z).normalize();
    }
    // nearest hit: NPCs, vehicles, world
    let tHit = 120, hit = null;
    const nh = this.peds.raycast(o, d, tHit); if (nh) { tHit = nh.t; hit = { npc: nh.npc }; }
    for (const v of this.allVehicles()) { if (v === p.vehicle) continue; for (const off of v.circles) { const cx = v.pos.x + v.fx * off - o.x, cy = 0.85 - o.y, cz = v.pos.z + v.fz * off - o.z; const tc = cx * d.x + cy * d.y + cz * d.z; if (tc < 0 || tc > tHit) continue; const d2 = cx * cx + cy * cy + cz * cz - tc * tc; const r = v.radius + 0.25; if (d2 < r * r) { tHit = tc - Math.sqrt(r * r - d2); hit = { veh: v }; } } }
    for (let t = 1.5; t < tHit; t += 0.7) { const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t; if (y <= 0) { tHit = t; hit = null; break; } if (this.col.pointBlocked(x, z, y)) { tHit = t; hit = null; break; } }
    const end = o.clone().addScaledVector(d, tHit);
    const rig = p.rig; rig.root.updateMatrixWorld(true); const muzzle = rig.blaster.userData.muzzle.clone(); rig.blaster.visible = true; rig.blaster.localToWorld(muzzle);
    this.effects.tracer(muzzle, end, 0xff8a1f); this.effects.puff(end, 0xffa040, 4, 0.12, 2, 1);
    this.crossHit = !!hit; clearTimeout(this._chT); this._chT = setTimeout(() => this.crossHit = false, 150);
    if (hit && hit.npc) {
      const n = hit.npc;
      if (this.peds.stun(n, 4.5)) { this.effects.dizzy(n, 3, 4.5); this.sfx.boing(); run.stunned++; this.addHeat(n.role === 'traffic' ? 125 : 35); this.addScore(n.role === 'traffic' ? 80 : 50, n.role === 'traffic' ? 'Traffic police stunned!' : 'Stunned!');
        if (n.role !== 'traffic') for (const f of this.peds.fixed) if (f.role === 'traffic' && f.state === 'idle' && Math.hypot(f.x - p.x, f.z - p.z) < 28) { this.addHeat(25); this.hud.feed('Traffic police saw that! *whistle*', this.time); this.sfx.tone('sine', 2400, 2200, 0.4, 0.08); break; } }
      this.peds.scare(n.x, n.z, 16, p);
    } else if (hit && hit.veh) {
      const v = hit.veh; this.effects.puff(end, v.type === 'police' ? 0x6aa0ff : 0xffffff, 5, 0.18, 2, 1);
      if (v.driver === 'police' && !v.disabled) { v.health -= 12; this.addHeat(12); if (v.health <= 0) { v.disabled = true; v.siren = false; run.copsStopped++; this.addHeat(60); this.addScore(150, 'Police car stopped!'); this.sfx.thud(1); } }
      else if (v.driver === 'ai') { this.addHeat(6); this.peds.scare(v.pos.x, v.pos.z, 12, p); }
    } else this.peds.scare(end.x, end.z, 8, p);
    this.peds.scare(p.x, p.z, 9, p);
  }
  // ---------------- vehicles ----------------
  enterVehicle(v) {
    const p = this.player; const run = this.run;
    if (v.driver === 'ai') { // carjack: driver hops out and flees
      const slot = this.peds.list.slice(0, this.peds.count).sort((a, b) => Math.hypot(b.x - p.x, b.z - p.z) - Math.hypot(a.x - p.x, a.z - p.z))[0];
      if (slot) { const side = v.fz, sidez = -v.fx; Object.assign(slot, { active: true, x: v.pos.x + side * 1.6, z: v.pos.z + sidez * 1.6, y: 0, state: 'flee', timer: 6, tx: p.x, tz: p.z, dead: false }); slot.rig.root.scale.setScalar(slot.look.height); }
      run.carjacks++; this.addHeat(22); this.addScore(25, 'Carjack'); this.hud.feed(v.type === 'auto' ? 'Auto driver: "Arre bhaiya, kahan jaana hai?!"' : 'Driver: "Arre bhai! Meri gaadi!"', this.time);
    } else if (v.driver === 'police') { this.addHeat(90); this.addScore(100, 'Took a police car!'); v.siren = false; }
    v.driver = 'player'; v.ai && (v.ai.wasPolice = v.type === 'police'); p.vehicle = v; if (v.dummy) v.dummy.visible = false;
    const rig = p.rig; v.body.add(rig.root); const s = v.T.seat; rig.root.position.set(s[0], s[1] - (v.type === 'bike' ? 0.0 : 0.0), s[2]); rig.root.rotation.set(0, 0, 0); rig.blaster.visible = false;
    rig.animate(0.016, { drive: v.type === 'bike' || v.type === 'auto' ? (v.type === 'bike' ? 'bike' : 'car') : 'car', snap: true });
    this.sfx.door(); this.cam.dist = Math.max(this.cam.dist, v.type === 'bike' ? 6 : 8); this.updateTouchMode(true); this.aiming = false; this.input.resetTouchAim();
  }
  exitVehicle(silent) {
    const p = this.player; const v = p.vehicle; if (!v) return;
    const rig = p.rig; v.body.remove(rig.root); this.scene.add(rig.root);
    // choose a free spot beside the vehicle
    const c = Math.cos(v.heading), s = Math.sin(v.heading); const cands = [[c, -s], [-c, s], [s, c], [-s, -c]];
    let ox = v.pos.x + cands[0][0] * 1.8, oz = v.pos.z + cands[0][1] * 1.8;
    for (const [dx, dz] of cands) { const x = v.pos.x + dx * (v.radius + 1.0), z = v.pos.z + dz * (v.radius + 1.0); if (!this.col.pointBlocked(x, z, 0.5)) { ox = x; oz = z; break; } }
    p.x = ox; p.z = oz; p.y = 0; p.vy = 0; p.heading = v.heading; p.speed = 0; p.vehicle = null;
    v.driver = v.ai && v.ai.wasPolice ? null : null; if (v.type === 'police') { v.driver = null; v.siren = false; }
    // a stolen traffic car stays parked where you leave it
    if (this.traffic.cars.includes(v)) { v.driver = null; v.parkedByPlayer = true; }
    if (!silent) this.sfx.door(); this.updateTouchMode(false);
  }
  updateDriving(dt, inp) {
    const p = this.player, v = p.vehicle, run = this.run;
    this.aiming = false;
    let throttle = 0; if (inp.gas) throttle = 1; if (inp.brake) throttle = -1; if (!inp.touch && inp.my !== 0) throttle = inp.my;
    if (this.exitPending) { throttle = Math.abs(v.speed) > 0.8 ? (v.speed > 0 ? -1 : 1) : 0; if (Math.abs(v.speed) < 1.5) { this.exitPending = false; this.exitVehicle(); return; } }
    const nitroOn = (inp.sprint || inp.nitro) && run.nitro > 0.02 && throttle > 0 && !v.disabled;
    run.nitro = clamp(run.nitro + (nitroOn ? -0.32 : 0.07) * dt, 0, 1);
    if (nitroOn && Math.random() < dt * 30) this.effects.puff(new THREE.Vector3(v.pos.x - v.fx * (v.T.len / 2 + 0.2), 0.5, v.pos.z - v.fz * (v.T.len / 2 + 0.2)), Math.random() < 0.5 ? 0x5ab4ff : 0xffa040, 1, 0.22, 0.6, 0.3);
    if (inp.horn) { this.sfx.horn(v.type); this.peds.scare(v.pos.x, v.pos.z, 11, p); }
    const ctl = { throttle, steer: inp.mx, handbrake: inp.hand, nitro: nitroOn };
    const impact = v.update(dt, ctl, this.col);
    if (impact > 6) { this.sfx.thud(impact / 15); this.effects.puff(new THREE.Vector3(v.pos.x + v.fx * 2, 0.6, v.pos.z + v.fz * 2), 0xdddddd, 5, 0.3, 2, 1); this.cam.shake = Math.min(0.4, impact / 40); v.health -= impact * 1.6; if (impact > 12) this.damage(impact * 0.3, true); }
    if (v.health < 45 && Math.random() < dt * (v.health < 20 ? 14 : 6)) this.particles.puff(v.pos.x + v.fx * (v.T.len / 2 - 0.4), 1, v.pos.z + v.fz * (v.T.len / 2 - 0.4), v.vx * 0.5, 1.6, v.vz * 0.5, 1.6, 0.25, 1.1, 0, 0.6, v.health < 20 ? 0.35 : 0.95); // engine smoke
    if (v.health <= 0 && !v.disabled) { v.disabled = true; this.hud.feed('Gaadi kharab! Find another ride or the garage', this.time); }
    // wheelie style points
    if (v.type === 'bike' && v.wheelie > 0.6) { run.wheelieT += dt; if (run.wheelieT > 1 && !run.wheelieCounted) { run.wheelieCounted = true; run.wheelies++; this.addScore(60, 'Wheelie!'); } if (run.wheelieT > 1) run.score += Math.round(dt * 20); }
    else { run.wheelieT = 0; run.wheelieCounted = false; }
    // garage: repair + new paint; loses the cops if none can see you
    const G = LANDMARKS.garage; if (Math.hypot(v.pos.x - G.x, v.pos.z - G.z) < 6.5 && Math.abs(v.speed) < 4 && (run.cool.garage || 0) < this.time) {
      run.cool.garage = this.time + 10; v.health = 100; v.disabled = false;
      if (v.type === 'car' || v.type === 'bike') { v.paint = PAINTS[Math.floor(Math.random() * PAINTS.length)]; v.respray(v.paint); }
      if (run.stars > 0 && run.unseen > 0.3) { run.stars = 0; run.heat = 0; run.unseen = 0; for (const c of this.traffic.police) if (!c.inactive) { c.retire = true; c.siren = false; } this.addScore(150, 'Garage: new look, cops lost you!'); }
      else this.hud.feed('Garage: repaired and repainted', this.time); this.sfx.pickup();
    }
    run.dist += Math.abs(v.speed) * dt;
    p.x = v.pos.x; p.z = v.pos.z; p.heading = v.heading;
    const rig = p.rig; rig.animate(dt, { drive: v.type === 'bike' ? 'bike' : 'car', steer: v.steer }); rigExtras(rig, dt, 0);
    if (v.type === 'auto') rig.root.position.set(v.T.seat[0], v.T.seat[1], v.T.seat[2]);
    const tch = inp.touch || (TOUCH && MOBILE);
    this.prompt = v.disabled ? `${tch ? 'Tap E' : 'Press E'} to get out, this ride is wrecked` : Math.abs(v.speed) < 2 ? `${tch ? 'Tap E' : 'Press E'} to get out` : (v.type === 'bike' && run.wheelieT === 0 && Math.abs(v.speed) > 8 && this.time < 60 ? (tch ? 'Hold DRIFT with GAS for a wheelie' : 'Hold Space with W for a wheelie') : '');
    if (inp.enter) { if (Math.abs(v.speed) < 1.5) this.exitVehicle(); else this.exitPending = true; }
    if (inp.fire && !tch) {} // no drive-by
  }
  updateVehiclesAI(dt) {
    const p = this.player; const peds = this.peds.list; const all = this.allVehicles();
    const target = p ? { x: p.x, z: p.z, vx: p.vehicle ? p.vehicle.vx : (p.mdx || 0) * p.speed, vz: p.vehicle ? p.vehicle.vz : (p.mdz || 0) * p.speed, speed: p.vehicle ? Math.abs(p.vehicle.speed) : p.speed } : null;
    const camF = this._camF || new THREE.Vector3();
    for (const v of this.traffic.cars) {
      if (v.inactive || v.driver === 'player') continue;
      if (v.driver !== 'ai') { // parked/abandoned: just settle
        v.update(dt, { throttle: 0, steer: 0, handbrake: true }, this.col);
        if (p && Math.hypot(v.pos.x - p.x, v.pos.z - p.z) > 160 && !p.vehicle) { v.driver = 'ai'; v.parkedByPlayer = false; if (v.dummy) v.dummy.visible = true; this.traffic.placeOnRoad(v, p.x, p.z, 90, 170, camF.x, camF.z); }
        continue;
      }
      if (p && Math.hypot(v.pos.x - p.x, v.pos.z - p.z) > 210) { this.traffic.placeOnRoad(v, p.x, p.z, 90, 170, camF.x, camF.z); continue; }
      const ctl = this.traffic.updateAI(v, dt, { vehicles: all, peds, player: p && !p.vehicle ? p : null });
      if (ctl.honk && Math.random() < dt * 0.5 && p && Math.hypot(v.pos.x - p.x, v.pos.z - p.z) < 25) this.sfx.tone('square', 420, 400, 0.25, 0.06);
      v.update(dt, ctl, this.col);
      if (v.ai.blocked > 9) this.traffic.placeOnRoad(v, p.x, p.z, 90, 170, camF.x, camF.z);
    }
    for (const v of this.parked) if (v.driver !== 'player') v.update(dt, { throttle: 0, steer: 0, handbrake: true }, this.col);
    // police
    for (const v of this.traffic.police) {
      if (v.inactive || v.driver === 'player') continue;
      const d = p ? Math.hypot(v.pos.x - p.x, v.pos.z - p.z) : 999;
      if (v.retire || v.disabled || v.driver !== 'police') {
        v.update(dt, { throttle: v.retire && !v.disabled ? 0.6 : 0, steer: 0.2, handbrake: false }, this.col);
        if (v.disabled && Math.random() < dt * 8) this.particles.puff(v.pos.x + v.fx * 1.6, 1, v.pos.z + v.fz * 1.6, 0, 1.6, 0, 1.8, 0.3, 1.3, 0, 0.6, 0.4);
        if (d > 90 || (v.retire && d > 50)) { v.inactive = true; v.group.visible = false; v.retire = false; }
        continue;
      }
      if (this.state !== 'play') { v.update(dt, { throttle: 0, steer: 0, handbrake: true }, this.col); continue; }
      const ctl = this.traffic.policeAI(v, dt, target, {}); v.update(dt, ctl, this.col);
      if (d > 190 || (v.ai.noProg > 7 && d > 30)) { v.ai.lost += dt; if (v.ai.lost > 3 || v.ai.noProg > 7) { v.ai.noProg = 0; v.ai.bestD = 1e9; this.traffic.placeOnRoad(v, p.x, p.z, 70, 130, camF.x, camF.z); v.heading = Math.atan2(p.x - v.pos.x, p.z - v.pos.z); v.ai.lost = 0; } } else v.ai.lost = 0;
      // foam darts from the passenger seat at 2+ stars
      if (this.run.stars >= 2 && d < 32) {
        v.ai.shoot -= dt;
        if (v.ai.shoot <= 0) {
          v.ai.shoot = 1.5 - this.run.stars * 0.12 + Math.random() * 0.5;
          if (this.col.los(v.pos.x, v.pos.z, p.x, p.z, 1.3)) {
            const from = new THREE.Vector3(v.pos.x + v.fz * 0.6, 1.35, v.pos.z - v.fx * 0.6); const pv = p.vehicle;
            const hitChance = (pv ? 0.45 : 0.55) * (target.speed > 6 ? 0.6 : 1) * (d < 15 ? 1.2 : 1);
            const hitIt = Math.random() < hitChance; const to = new THREE.Vector3(p.x + (hitIt ? 0 : (Math.random() - 0.5) * 4), 1.1 + (hitIt ? 0 : Math.random()), p.z + (hitIt ? 0 : (Math.random() - 0.5) * 4));
            this.effects.tracer(from, to, 0x3b7bff); this.sfx.tone('square', 700, 300, 0.1, 0.05);
            if (hitIt) { this.damage(pv ? 3 : 6); this.effects.puff(to, 0x6aa0ff, 4, 0.12, 2, 1); }
          }
        }
      }
    }
  }
  vehicleCollisions(dt) {
    const vs = this.allVehicles(); const p = this.player;
    for (let i = 0; i < vs.length; i++) for (let j = i + 1; j < vs.length; j++) {
      const a = vs[i], b = vs[j]; if (Math.abs(a.pos.x - b.pos.x) > 6 || Math.abs(a.pos.z - b.pos.z) > 6) continue;
      for (const oa of a.circles) for (const ob of b.circles) {
        const ax = a.pos.x + a.fx * oa, az = a.pos.z + a.fz * oa, bx = b.pos.x + b.fx * ob, bz = b.pos.z + b.fz * ob;
        const dx = bx - ax, dz = bz - az, d = Math.hypot(dx, dz), m = a.radius + b.radius;
        if (d < m && d > 1e-4) {
          const nx = dx / d, nz = dz / d, pen = m - d; const ma = a.T.mass, mb = b.T.mass, s = ma + mb;
          a.pos.x -= nx * pen * mb / s; a.pos.z -= nz * pen * mb / s; b.pos.x += nx * pen * ma / s; b.pos.z += nz * pen * ma / s;
          const rv = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
          if (rv < 0) {
            const jimp = -(1.3) * rv / (1 / ma + 1 / mb); a.vx -= jimp * nx / ma; a.vz -= jimp * nz / ma; b.vx += jimp * nx / mb; b.vz += jimp * nz / mb;
            const imp = -rv;
            if (p && (a.driver === 'player' || b.driver === 'player') && imp > 4) {
              const other = a.driver === 'player' ? b : a; this.sfx.thud(imp / 14); this.cam.shake = Math.min(0.5, imp / 30);
              if (other.driver === 'police') { this.damage(imp * 0.5, true); } else if (other.driver === 'ai') { this.addHeat(imp > 8 ? 10 : 4); }
            }
          }
        }
      }
    }
    // police/traffic hitting player on foot
    if (p && !p.vehicle) for (const v of vs) {
      if (v.driver === 'player' || Math.abs(v.speed) < 4.5) continue;
      for (const off of v.circles) { const cx = v.pos.x + v.fx * off, cz = v.pos.z + v.fz * off; const d = Math.hypot(p.x - cx, p.z - cz); if (d < v.radius + 0.55 && v.hitT <= 0) { v.hitT = 1; const sp = Math.abs(v.speed); p.kx = v.vx * 0.9 + (p.x - cx) / d * 4; p.kz = v.vz * 0.9 + (p.z - cz) / d * 4; p.vy = 4; p.y = 0.01; p.onGround = false; p.stumble = 0.9; this.damage(sp * (v.driver === 'police' ? 1.3 : 0.7)); this.sfx.thud(sp / 15); } }
    }
  }
  npcVehicleHits(vs) {
    for (const v of vs) {
      const sp = Math.abs(v.speed); if (sp < 3.5) continue;
      for (let i = 0; i < this.peds.count; i++) {
        const n = this.peds.list[i]; if (!n.active || n.state === 'knock') continue;
        for (const off of v.circles) {
          const cx = v.pos.x + v.fx * off, cz = v.pos.z + v.fz * off; const dx = n.x - cx, dz = n.z - cz, d = Math.hypot(dx, dz);
          if (d < v.radius + 0.4) {
            const nx = dx / (d || 1), nz = dz / (d || 1); this.peds.knock(n, v.vx * 0.7 + nx * 4, v.vz * 0.7 + nz * 4, sp); this.sfx.boing();
            v.vx *= 0.92; v.vz *= 0.92;
            if (v.driver === 'player') { this.addHeat(40); this.addScore(30, 'Bonk!'); this.run.stunned++; this.peds.scare(n.x, n.z, 14, this.player); }
            break;
          }
        }
      }
    }
  }
  // ---------------- wanted / police ----------------
  addHeat(h) {
    const run = this.run; const before = run.stars; run.heat = Math.min(900, run.heat + h);
    let s = 0; for (let i = 1; i < HEAT.length; i++) if (run.heat >= HEAT[i]) s = i; run.stars = Math.max(run.stars, s);
    if (run.stars > before) { this.sfx.star(); this.hud.feed(run.stars === 1 ? 'Wanted! The toy police are coming' : `Wanted level ${run.stars}`, this.time); run.maxStars = Math.max(run.maxStars, run.stars); run.policeCd = Math.min(run.policeCd, 0.5); }
    run.unseen = Math.min(run.unseen, 0.5);
  }
  updateWanted(dt) {
    const run = this.run, p = this.player;
    if (run.stars === 0) { run.bust = 0; return; }
    const cops = this.traffic.police.filter(v => !v.inactive && !v.disabled && !v.retire && v.driver === 'police');
    // sight check (cheap, every frame is fine for <=4 cops)
    let seen = false;
    for (const c of cops) { const d = Math.hypot(c.pos.x - p.x, c.pos.z - p.z); if (d < 28 || (d < 80 && this.col.los(c.pos.x, c.pos.z, p.x, p.z, 1.5, 3))) { seen = true; break; } }
    if (seen) run.unseen = 0; else run.unseen += dt;
    const escapeT = 7 + run.stars * 2.5;
    if (run.unseen > escapeT) {
      const bonus = 250 * run.stars; run.escapes++; this.addScore(bonus, 'Escaped!'); this.hud.toast('ESCAPED!', `+${bonus} bonus`); this.sfx.escape();
      run.stars = 0; run.heat = 0; run.unseen = 0; for (const c of this.traffic.police) if (!c.inactive) { c.retire = true; c.siren = false; }
      return;
    }
    // spawn police
    const want = Math.min(this.policeMax || 4, [0, 1, 2, 3, 4, 4][run.stars]);
    if (cops.length < want && run.policeCd <= 0) { const f = this._camF || new THREE.Vector3(0, 0, 1); this.traffic.spawnPolice(p.x, p.z, f.x, f.z); run.policeCd = 3; }
    // busted check
    const v = p.vehicle; const slow = v ? Math.abs(v.speed) < 2.5 : p.speed < 2.6 || p.stumble > 0;
    let close = false; for (const c of cops) { const d = Math.hypot(c.pos.x - p.x, c.pos.z - p.z); if (d < (v ? 8.5 : 7.5) && Math.abs(c.speed) < 7) close = true; }
    if (close && slow) run.bust += dt; else run.bust = Math.max(0, run.bust - dt * 1.5);
    if (run.bust > 0.25) this.prompt = `Police closing in! Move! ${Math.max(0, 2.2 - run.bust).toFixed(1)}`;
    if (run.bust > 2.2) this.caught('busted');
  }
  caught(kind) {
    const run = this.run, p = this.player; const loss = Math.round(run.score * 0.2);
    run.score -= loss; run.busted++; run.stars = 0; run.heat = 0; run.bust = 0; run.unseen = 0; run.health = 100; run.hurt = 0;
    this.hud.toast(kind === 'busted' ? 'BUSTED' : 'KNOCKED OUT', loss ? `-${loss} score · back to Zero Mile` : 'back to Zero Mile'); this.sfx.busted();
    if (p.vehicle) this.exitVehicle(true);
    this.traffic.clearPolice(); p.x = SPAWN.x; p.z = SPAWN.z; p.y = 0; p.vy = 0; p.heading = SPAWN.h; p.kx = p.kz = 0; p.stumble = 0; this.cam.yaw = SPAWN.h; this.introT = 1.2;
    run.mag = 12; run.reloading = false; run.reloadT = 0; run.policeCd = 2;
  }
  addScore(base, label) {
    const run = this.run; const pts = Math.round(base * (1 + 0.5 * run.stars)); run.score += pts;
    this.hud.gain(`+${pts} ${label}`); this.hud.feed(`${label} +${pts}`, this.time);
  }
  damage(n, inVehicle) { const run = this.run; run.health -= n; run.lastHurt = this.time; run.hurt = Math.min(1, run.hurt + n / 25); }
  // ---------------- camera ----------------
  updateCamera(dt, idle) {
    const p = this.player, cam = this.cam, v = p.vehicle;
    const aiming = this.aiming && !v;
    if (v && !idle && this.time - cam.lastDrag > 1.3 && Math.abs(v.speed) > 1.5) { const behind = v.speed >= -0.5 ? v.heading : v.heading + Math.PI; cam.yaw = dampAngle(cam.yaw, behind, 2.5, dt); cam.pitch = damp(cam.pitch, 0.22, 2, dt); }
    const baseD = aiming ? 2.4 : v ? Math.max(cam.dist, v.type === 'bike' ? 5.5 : 7.5) : cam.dist;
    cam.d = damp(cam.d, baseD, 8, dt);
    const th = v ? 1.7 : (aiming ? 1.55 : 1.45) + p.y * 0.5;
    const tx = p.x, tz = p.z;
    const side = aiming ? 0.6 : 0; const rx = -Math.cos(cam.yaw), rz = Math.sin(cam.yaw);
    const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    let dist = cam.d;
    // pull in if a building is between player and camera
    const bx = tx + rx * side - Math.sin(cam.yaw) * cp * dist, bz = tz + rz * side - Math.cos(cam.yaw) * cp * dist, by = th + sp * dist;
    const f = this.col.firstHit(tx, tz, bx, bz, Math.min(by, th + 1), 0.6); if (f < 1) dist = Math.max(1.2, dist * f - 0.3);
    const x = tx + rx * side - Math.sin(cam.yaw) * cp * dist, z = tz + rz * side - Math.cos(cam.yaw) * cp * dist, y = Math.max(0.4, th + sp * dist);
    const k = 1 - Math.exp(-(v ? 14 : 20) * dt);
    if (!this._camInit || idle === 'snap') { this.camera.position.set(x, y, z); this._camInit = true; } else this.camera.position.lerp(_cv.set(x, y, z), k);
    if (this.introT < 2.6 && !idle) { this.introT += dt; const u = clamp(this.introT / 2.6, 0, 1), e = 1 - Math.pow(1 - u, 3); this.camera.position.set(x + (1 - e) * 60, y + (1 - e) * 70, z + (1 - e) * 60); }
    let shake = cam.shake || 0; cam.shake = Math.max(0, shake - dt * 1.5);
    this.camera.lookAt(tx + rx * side + (Math.random() - 0.5) * shake, th + (aiming ? 0.05 : 0) + (Math.random() - 0.5) * shake, tz + rz * side);
    const fov = aiming ? 50 : v ? 62 + clamp(Math.abs(v.speed) / v.T.max, 0, 1) * 10 : 60;
    if (Math.abs(this.camera.fov - fov) > 0.05) { this.camera.fov = damp(this.camera.fov, fov, 6, dt); this.camera.updateProjectionMatrix(); }
  }
}

const _cv = new THREE.Vector3();
// ---------------- boot + test hooks ----------------
const game = new Game();
window.ocr = {
  game, ready: false,
  stats() { const g = game, a = g.frameMs.slice(-120), sorted = [...a].sort((x, y) => x - y); const info = g.renderer.info; return { state: g.state, quality: QUALITY[g.q].name, updMs: g.updMs, renMs: g.renMs, fps: a.length ? 1000 / (a.reduce((x, y) => x + y, 0) / a.length) : 0, p95ms: sorted[Math.floor(sorted.length * 0.95)] || 0, cpuMs: g.cpuMs, calls: g.post.drawn.calls, tris: g.post.drawn.triangles, geos: info.memory.geometries, textures: info.memory.textures, pr: g.renderer.getPixelRatio() }; },
  player() { const p = game.player, r = game.run; return p ? { x: p.x, z: p.z, y: p.y, heading: p.heading, speed: p.speed, vehicle: p.vehicle ? { type: p.vehicle.type, speed: p.vehicle.speed, x: p.vehicle.pos.x, z: p.vehicle.pos.z } : null, ...r, area: (areaAt(p.x, p.z) || ['-'])[0], prompt: game.prompt } : null; },
  force(o) { game.forced = o; }, teleport(x, z, h = 0) { const p = game.player; if (p.vehicle) { p.vehicle.place(x, z, h); } p.x = x; p.z = z; p.heading = h; game.cam.yaw = h; },
  heat(h) { game.addHeat(h); }, setQuality(q) { game.qAuto = q === 'auto'; if (q !== 'auto') { game.q = q; game.applyQuality(); } },
  peds() { return game.peds.list.slice(0, game.peds.count).map(n => ({ x: n.x, z: n.z, state: n.state, active: n.active })); },
  police() { return game.traffic.police.filter(v => !v.inactive).map(v => ({ x: v.pos.x, z: v.pos.z, speed: v.speed, disabled: v.disabled, retire: !!v.retire })); },
  vehicles() { return game.allVehicles().map(v => ({ type: v.type, driver: v.driver, x: +v.pos.x.toFixed(1), z: +v.pos.z.toFixed(1), speed: +v.speed.toFixed(1) })); },
  look(yaw, pitch) { game.cam.yaw = yaw; if (pitch !== undefined) game.cam.pitch = pitch; game.cam.lastDrag = game.time; },
};
// keep the chosen character across a page refresh (claude.ai hot reload)
try { const h = window.claude?.hot; h?.snapshot?.(() => ({ char: game.char })); if (h?.ready) h.ready(d => { if (d && (d.char === 0 || d.char === 1)) game.char = d.char; }); } catch (e) { }
