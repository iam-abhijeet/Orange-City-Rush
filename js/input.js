// Keyboard + mouse + touch input, merged into one state object read by the game each frame.
import { clamp } from './util.js';

export class Input {
  constructor(canvas) {
    this.keys = new Set(); this.edges = new Set();
    this.look = { dx: 0, dy: 0 }; this.zoom = 0;
    this.mouse = { left: false, right: false, dragging: false, sx: 0, sy: 0, moved: 0, lastX: 0, lastY: 0 };
    this.touch = { active: false, joy: { id: null, x: 0, y: 0, bx: 0, by: 0 }, look: { id: null, x: 0, y: 0 }, buttons: {}, aimToggle: false };
    this.enabled = false; this.usingTouch = false; this.clickFire = false;
    addEventListener('keydown', e => {
      if (!this.enabled && e.code !== 'Escape') return;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
      if (!this.keys.has(e.code)) this.edges.add(e.code); this.keys.add(e.code); this.usingTouch = false;
    });
    addEventListener('keyup', e => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.mouse.left = this.mouse.right = false; });
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    canvas.addEventListener('pointerdown', e => {
      if (e.pointerType === 'touch') return; this.usingTouch = false;
      if (e.button === 0) { this.mouse.left = true; this.mouse.moved = 0; this.mouse.downT = performance.now(); if (this.mouse.right) this.edges.add('M_fire'); }
      if (e.button === 2) this.mouse.right = true;
      this.mouse.lastX = e.clientX; this.mouse.lastY = e.clientY; canvas.setPointerCapture?.(e.pointerId);
    });
    canvas.addEventListener('pointermove', e => {
      if (e.pointerType === 'touch') return;
      const dx = e.clientX - this.mouse.lastX, dy = e.clientY - this.mouse.lastY; this.mouse.lastX = e.clientX; this.mouse.lastY = e.clientY;
      if (this.mouse.left || this.mouse.right) { this.look.dx += dx; this.look.dy += dy; this.mouse.moved += Math.abs(dx) + Math.abs(dy); }
    });
    canvas.addEventListener('pointerup', e => {
      if (e.pointerType === 'touch') return;
      if (e.button === 0) { if (!this.mouse.right && this.mouse.moved < 8 && performance.now() - this.mouse.downT < 350) this.clickFire = true; this.mouse.left = false; }
      if (e.button === 2) this.mouse.right = false;
    });
    canvas.addEventListener('wheel', e => { e.preventDefault(); this.zoom += Math.sign(e.deltaY); }, { passive: false });
    // stop page gestures on iOS / Android
    for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(ev, e => e.preventDefault());
    document.addEventListener('touchmove', e => { if (this.enabled) e.preventDefault(); }, { passive: false });
    document.addEventListener('dblclick', e => e.preventDefault());
    this.setupTouch();
  }
  setupTouch() {
    const $ = id => document.getElementById(id); const T = this.touch;
    const lz = $('lz'), rz = $('rz'), joy = $('joy'), knob = joy.querySelector('i');
    this.joyEl = joy;
    const joyR = 52;
    lz.addEventListener('touchstart', e => { e.preventDefault(); this.usingTouch = true; const t = e.changedTouches[0]; if (T.joy.id !== null) return; T.joy.id = t.identifier; T.joy.bx = t.clientX; T.joy.by = t.clientY; T.joy.x = T.joy.y = 0; joy.style.left = t.clientX + 'px'; joy.style.top = t.clientY + 'px'; joy.style.bottom = 'auto'; knob.style.transform = ''; }, { passive: false });
    rz.addEventListener('touchstart', e => { e.preventDefault(); this.usingTouch = true; const t = e.changedTouches[0]; if (T.look.id !== null) return; T.look.id = t.identifier; T.look.x = t.clientX; T.look.y = t.clientY; }, { passive: false });
    const move = e => {
      for (const t of e.changedTouches) {
        if (t.identifier === T.joy.id) { let dx = t.clientX - T.joy.bx, dy = t.clientY - T.joy.by; const d = Math.hypot(dx, dy); if (d > joyR) { dx *= joyR / d; dy *= joyR / d; } T.joy.x = dx / joyR; T.joy.y = -dy / joyR; knob.style.transform = `translate(${dx}px,${dy}px)`; }
        else if (t.identifier === T.look.id) { this.look.dx += (t.clientX - T.look.x) * 1.15; this.look.dy += (t.clientY - T.look.y) * 1.15; T.look.x = t.clientX; T.look.y = t.clientY; }
      }
    };
    const end = e => {
      for (const t of e.changedTouches) {
        if (t.identifier === T.joy.id) { T.joy.id = null; T.joy.x = T.joy.y = 0; knob.style.transform = ''; joy.style.left = ''; joy.style.top = ''; joy.style.bottom = ''; }
        if (t.identifier === T.look.id) T.look.id = null;
      }
    };
    for (const el of [lz, rz]) { el.addEventListener('touchmove', move, { passive: false }); el.addEventListener('touchend', end); el.addEventListener('touchcancel', end); }
    const btn = (id, name) => {
      const el = $(id);
      el.addEventListener('touchstart', e => { e.preventDefault(); e.stopPropagation(); this.usingTouch = true; T.buttons[name] = true; this.edges.add('T_' + name); el.classList.add('on'); if (name === 'aim') { T.aimToggle = !T.aimToggle; el.classList.toggle('on', T.aimToggle); } }, { passive: false });
      const up = e => { e.preventDefault(); T.buttons[name] = false; if (name !== 'aim') el.classList.remove('on'); };
      el.addEventListener('touchend', up); el.addEventListener('touchcancel', up);
      // allow mouse testing of touch buttons
      el.addEventListener('mousedown', e => { T.buttons[name] = true; this.edges.add('T_' + name); if (name === 'aim') T.aimToggle = !T.aimToggle; });
      el.addEventListener('mouseup', e => { T.buttons[name] = false; });
    };
    btn('bLeft', 'left'); btn('bRight', 'right'); btn('bNitro', 'nitro'); btn('bHorn', 'horn'); btn('bShoot', 'fire'); btn('bAim', 'aim'); btn('bJump', 'jump'); btn('bReload', 'reload'); btn('bEnter', 'enter'); btn('bGas', 'gas'); btn('bBrake', 'brake'); btn('bHand', 'hand');
  }
  edge(code) { return this.edges.has(code); }
  // build a frame snapshot then clear per-frame accumulators
  read() {
    const k = this.keys, T = this.touch, B = T.buttons;
    let mx = 0, my = 0;
    if (k.has('KeyW') || k.has('ArrowUp')) my += 1; if (k.has('KeyS') || k.has('ArrowDown')) my -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) mx += 1; if (k.has('KeyA') || k.has('ArrowLeft')) mx -= 1;
    if (T.joy.id !== null && !this.driveMode) { mx = T.joy.x; my = T.joy.y; }
    if (this.driveMode && (B.left || B.right)) mx = (B.right ? 1 : 0) - (B.left ? 1 : 0);
    const mag = Math.hypot(mx, my); if (mag > 1) { mx /= mag; my /= mag; }
    const s = {
      mx, my, mag: Math.min(1, mag),
      sprint: k.has('ShiftLeft') || k.has('ShiftRight') || (T.joy.id !== null && Math.hypot(T.joy.x, T.joy.y) > 0.92),
      jump: this.edge('Space') || this.edge('T_jump'), space: k.has('Space'),
      aim: this.mouse.right || k.has('KeyQ') || T.aimToggle,
      fire: this.edge('T_fire') || this.clickFire || this.edge('M_fire'), fireHeld: B.fire || (this.mouse.left && this.mouse.right) || k.has('KeyF'),
      reload: this.edge('KeyR') || this.edge('T_reload'), enter: this.edge('KeyE') || this.edge('T_enter'),
      pause: this.edge('Escape') || this.edge('KeyP'),
      gas: B.gas || my > 0.35, brake: B.brake || my < -0.35, hand: B.hand || k.has('Space'),
      lookDx: this.look.dx, lookDy: this.look.dy, zoom: this.zoom, touch: this.usingTouch,
      fireKey: this.edge('KeyF'), horn: this.edge('KeyH') || this.edge('T_horn'), nitro: B.nitro,
    };
    if (s.fireKey) s.fire = true;
    this.look.dx = this.look.dy = 0; this.zoom = 0; this.edges.clear(); this.clickFire = false;
    return s;
  }
  setDriveMode(on) { this.driveMode = on; const T = this.touch; T.joy.id = null; T.joy.x = T.joy.y = 0; T.buttons.left = T.buttons.right = false; const k = this.joyEl.querySelector('i'); k.style.transform = ''; this.joyEl.style.left = this.joyEl.style.top = this.joyEl.style.bottom = ''; document.body.classList.toggle('driving', on); for (const id of ['bLeft', 'bRight']) document.getElementById(id).classList.remove('on'); }
  resetTouchAim() { this.touch.aimToggle = false; document.getElementById('bAim').classList.remove('on'); }
}
