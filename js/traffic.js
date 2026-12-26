// Traffic (keeps left, like Indian roads) and toy police pursuit AI.
import * as THREE from 'three';
import { Vehicle, PAINTS } from './vehicles.js';
import { SEGS, GRAPH, NODES, nodeWidth } from './map.js';
import { rng, clamp, wrapAngle, segDist } from './util.js';

const R = rng(99);
function laneOf(seg, dir) { // returns start/end of the left lane for travel direction
  const ax = dir > 0 ? seg.ax : seg.bx, az = dir > 0 ? seg.az : seg.bz, bx = dir > 0 ? seg.bx : seg.ax, bz = dir > 0 ? seg.bz : seg.az;
  const dx = (bx - ax) / seg.len, dz = (bz - az) / seg.len; const off = seg.w / 4; const lx = dz * off, lz = -dx * off;
  return { ax: ax + lx, az: az + lz, bx: bx + lx, bz: bz + lz, dx, dz };
}

export class Traffic {
  constructor(scene, col) {
    this.scene = scene; this.col = col; this.cars = []; this.police = []; this.count = 0;
  }
  makeCar() {
    const roll = R(); const type = roll < 0.18 ? 'auto' : roll < 0.32 ? 'bike' : 'car';
    const v = new Vehicle(this.scene, type, R.pick(PAINTS)); v.ai = { seg: null, dir: 1, stuck: 0, rev: 0, cruise: R.range(9, 13) }; v.driver = 'ai'; return v;
  }
  setCount(n) {
    this.count = n;
    while (this.cars.length < n) this.cars.push(this.makeCar());
    for (let i = 0; i < this.cars.length; i++) { const v = this.cars[i]; const on = i < n || v.driver === 'player'; v.group.visible = on; v.inactive = !on; }
  }
  placeOnRoad(v, px, pz, minD, maxD, camFx, camFz) {
    for (let k = 0; k < 40; k++) {
      const s = SEGS[R.int(0, SEGS.length - 1)]; if (s.len < 30) continue; const dir = R() < 0.5 ? 1 : -1; const L = laneOf(s, dir);
      const t = R.range(10, s.len - 10); const x = L.ax + L.dx * t, z = L.az + L.dz * t; const d = Math.hypot(x - px, z - pz);
      if (d < minD || d > maxD) continue;
      if (camFx !== undefined && d < 120 && ((x - px) * camFx + (z - pz) * camFz) > d * 0.2) continue;
      let clear = true; for (const o of [...this.cars, ...this.police]) if (o !== v && !o.inactive && Math.hypot(o.pos.x - x, o.pos.z - z) < 9) clear = false; if (!clear) continue;
      v.place(x, z, Math.atan2(L.dx, L.dz)); v.ai.seg = s; v.ai.dir = dir; v.ai.stuck = 0; v.ai.rev = 0; v.disabled = false; v.health = 100; return true;
    }
    return false;
  }
  populate(px, pz) { for (let i = 0; i < this.count; i++) { const v = this.cars[i]; if (v.driver === 'ai') this.placeOnRoad(v, px, pz, 25, 170); } }
  steerTo(v, tx, tz) { const des = Math.atan2(tx - v.pos.x, tz - v.pos.z); const err = wrapAngle(des - v.heading); return { err, steer: clamp(-err * 2.2, -1, 1) }; }
  obstacleAhead(v, others, peds, player) {
    let near = 99; const fx = v.fx, fz = v.fz; const look = 6 + Math.abs(v.speed) * 0.9;
    const check = (x, z, r) => { const rx = x - v.pos.x, rz = z - v.pos.z; const ahead = rx * fx + rz * fz; if (ahead < 0.5 || ahead > look) return; const lat = Math.abs(rx * fz - rz * fx); if (lat < 1.2 + r) near = Math.min(near, ahead); };
    for (const o of others) if (o !== v && !o.inactive) check(o.pos.x, o.pos.z, o.radius);
    for (const p of peds) if (p.active && p.visible) check(p.x, p.z, 0.3);
    if (player) check(player.x, player.z, 0.6);
    return near;
  }
  updateAI(v, dt, ctx) {
    const ai = v.ai; if (!ai.seg) return { throttle: 0, steer: 0 };
    const s = ai.seg; const L = laneOf(s, ai.dir);
    let t = (v.pos.x - L.ax) * L.dx + (v.pos.z - L.az) * L.dz;
    const endClear = nodeWidth(ai.dir > 0 ? s.b : s.a) / 2;
    if (t > s.len - endClear) { // pick next road
      const node = ai.dir > 0 ? s.b : s.a; const opts = GRAPH[node].filter(e => e.seg !== s);
      if (opts.length) { const e = opts[R.int(0, opts.length - 1)]; ai.seg = e.seg; ai.dir = e.seg.a === node ? 1 : -1; }
      else ai.dir = -ai.dir;
      return this.updateAI(v, dt, ctx);
    }
    const look = 7 + Math.abs(v.speed) * 0.6; const tt = Math.min(s.len, t + look);
    let tx = L.ax + L.dx * tt, tz = L.az + L.dz * tt;
    const { err, steer } = this.steerTo(v, tx, tz);
    let target = ai.cruise * (v.type === 'auto' ? 0.8 : 1);
    if (s.len - t < 18) target = Math.min(target, 7);
    if (Math.abs(err) > 0.6) target = Math.min(target, 5);
    const ob = this.obstacleAhead(v, ctx.vehicles, ctx.peds, ctx.player);
    if (ob < 99) target = Math.min(target, Math.max(0, (ob - 4) * 1.2));
    let throttle = clamp((target - v.speed) * 0.6, -1, 1);
    // stuck recovery
    if (ai.rev > 0) { ai.rev -= dt; return { throttle: -0.8, steer: -steer }; }
    if (throttle > 0.3 && Math.abs(v.speed) < 0.6 && ob >= 99) { ai.stuck += dt; if (ai.stuck > 1.6) { ai.rev = 1.2; ai.stuck = 0; } } else ai.stuck = Math.max(0, ai.stuck - dt);
    if (ob < 99 && v.speed < 0.5) ai.blocked = (ai.blocked || 0) + dt; else ai.blocked = 0;
    return { throttle, steer, honk: ai.blocked > 2.5 };
  }
  // ---------- police ----------
  spawnPolice(px, pz, camFx, camFz) {
    let v = this.police.find(p => p.inactive);
    if (!v) { v = new Vehicle(this.scene, 'police', '#ffffff'); v.ai = { stuck: 0, rev: 0, shoot: R.range(1, 2) }; v.driver = 'police'; v.siren = true; this.police.push(v); }
    v.inactive = false; v.group.visible = true; v.disabled = false; v.health = 100; v.smoke = 0; v.siren = true;
    if (!this.placeOnRoad(v, px, pz, 70, 140, camFx, camFz)) this.placeOnRoad(v, px, pz, 60, 180);
    // face the player
    v.heading = Math.atan2(px - v.pos.x, pz - v.pos.z); v.ai.lost = 0; v.ai.noProg = 0; v.ai.bestD = 1e9; return v;
  }
  clearPolice() { for (const v of this.police) { v.inactive = true; v.group.visible = false; v.vx = v.vz = 0; } }
  policeAI(v, dt, target, ctx) {
    const ai = v.ai; const dx = target.x - v.pos.x, dz = target.z - v.pos.z; const dist = Math.hypot(dx, dz);
    const lead = clamp(dist / 25, 0, 1.2); const tx = target.x + target.vx * lead, tz = target.z + target.vz * lead;
    let { err, steer } = this.steerTo(v, tx, tz);
    // whiskers
    const probe = (ang, d) => { const h = v.heading + ang; return this.col.pointBlocked(v.pos.x + Math.sin(h) * d, v.pos.z + Math.cos(h) * d, 0.8); };
    const fd = 5 + Math.abs(v.speed) * 0.45;
    const c = probe(0, fd), l = probe(0.45, fd * 0.8), r = probe(-0.45, fd * 0.8);
    if (c || l || r) { if (l && !r) steer = clamp(steer + 0.9, -1, 1); else if (r && !l) steer = clamp(steer - 0.9, -1, 1); else if (c) steer = steer >= 0 ? 1 : -1; }
    let throttle = 1;
    if (dist < 14 && target.speed < 6) throttle = clamp((dist - 3.2) / 6, -0.6, 1);
    if (Math.abs(err) > 1.6 && dist < 25) { throttle = -0.7; steer = -steer; }
    if (ai.rev > 0) { ai.rev -= dt; return { throttle: -1, steer: -steer, boost: 1 }; }
    if (throttle > 0.4 && Math.abs(v.speed) < 0.8) { ai.stuck += dt; if (ai.stuck > 1.1) { ai.rev = 0.9; ai.stuck = 0; } } else ai.stuck = Math.max(0, ai.stuck - dt * 0.5);
    // progress watchdog: if not closing in for a while, the caller respawns us nearer
    if (dist < (ai.bestD ?? 1e9) - 4) { ai.bestD = dist; ai.noProg = 0; } else ai.noProg = (ai.noProg || 0) + dt;
    if (dist < 15) { ai.noProg = 0; ai.bestD = dist; }
    const boost = dist > 70 ? 1.12 : 1.0;
    return { throttle, steer, handbrake: Math.abs(err) > 1.1 && v.speed > 12, boost };
  }
}
