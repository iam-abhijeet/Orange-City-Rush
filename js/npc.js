// Pedestrians: walk the sidewalks, flee from chaos, get stunned (dizzy stars) by foam darts, tumble when bumped by cars.
import * as THREE from 'three';
import { Rig, NPCRenderer } from './characters.js';
import { SEGS, GRAPH, NODES, nodeWidth, areaAt } from './map.js';
import { rng, clamp, damp, dampAngle, segDist, wrapAngle } from './util.js';

const R = rng(77);
export class Pedestrians {
  constructor(scene, col, max, fixtures = []) {
    this.col = col; this.max = max; this.renderer = new NPCRenderer(scene, max + fixtures.length); this.list = []; this.count = 0; this.fixed = [];
    for (const [role, x, z, h] of fixtures) { const look = this.renderer.makeLook(R, role); const f = { id: 1000 + this.fixed.length, rig: new Rig(), look, active: true, visible: true, x, z, y: 0, heading: h, speed: 0, state: 'idle', timer: 0, headY: 1.62 * look.height, animAcc: 0, fixed: true, homeX: x, homeZ: z, homeH: h, role }; f.rig.root.scale.setScalar(look.height); this.fixed.push(f); }
    for (let i = 0; i < max; i++) this.list.push({ id: i, rig: new Rig(), look: this.renderer.makeLook(R), active: false, visible: true, x: 0, z: 0, y: 0, heading: 0, speed: 0, state: 'walk', timer: 0, headY: 1.6, animAcc: 0 });
    this._o = { x: 0, z: 0, hit: false, nx: 0, nz: 0 };
  }
  setCount(n) { this.count = Math.min(n, this.max); for (let i = this.count; i < this.max; i++) this.list[i].active = false; }
  segPoint(s, t, side) { const off = s.w / 2 + 1.6; return [s.ax + s.dx * t + s.dz * side * off, s.az + s.dz * t - s.dx * side * off]; }
  spawn(p, px, pz, minD, maxD, camFx, camFz) {
    for (let tries = 0; tries < 30; tries++) {
      const s = SEGS[R.int(0, SEGS.length - 1)]; const t = R.range(4, s.len - 4); const side = R() < 0.5 ? -1 : 1;
      const [x, z] = this.segPoint(s, t, side); const d = Math.hypot(x - px, z - pz);
      if (d < minD || d > maxD) continue;
      if (camFx !== undefined && d < 70 && ((x - px) * camFx + (z - pz) * camFz) > d * 0.3) continue; // avoid popping in view
      if (this.col.pointBlocked(x, z, 0.5)) continue;
      Object.assign(p, { active: true, x, z, y: 0, seg: s, t, side, dir: R() < 0.5 ? 1 : -1, state: 'walk', timer: 0, walkSpeed: R.range(1.1, 1.6), jit: R.range(-0.6, 0.6), vy: 0, vx: 0, vz: 0, spin: 0, roll: 0, dead: false });
      p.heading = Math.atan2(s.dx * p.dir, s.dz * p.dir); const ar = areaAt(x, z); const studentish = ar && ['Futala Lake', 'Dharampeth', 'Civil Lines'].includes(ar[0]); p.look = this.renderer.makeLook(R, R() < (studentish ? 0.5 : 0.12) ? 'student' : 'walker'); p.rig.root.scale.setScalar(p.look.height); p.headY = 1.62 * p.look.height;
      return true;
    }
    p.active = false; return false;
  }
  populate(px, pz) { for (let i = 0; i < this.count; i++) this.spawn(this.list[i], px, pz, 8, 120); }
  // re-attach to nearest sidewalk after fleeing
  attach(p) {
    let best = null, bd = 1e9, bt = 0; for (const s of SEGS) { const r = segDist(p.x, p.z, s.ax, s.az, s.bx, s.bz); if (r.d < bd) { bd = r.d; best = s; bt = r.t; } }
    p.seg = best; p.t = bt * best.len; const cross = (p.x - best.ax) * best.dz - (p.z - best.az) * best.dx; p.side = cross >= 0 ? 1 : -1;
    const fwd = Math.sin(p.heading) * best.dx + Math.cos(p.heading) * best.dz; p.dir = fwd >= 0 ? 1 : -1;
  }
  stun(p, time = 4.5) { if (p.state === 'stun') { p.timer = Math.max(p.timer, time * 0.6); return false; } p.state = 'stun'; p.timer = time; p.speed = 0; return true; }
  knock(p, vx, vz, power) { p.state = 'knock'; p.vx = vx; p.vz = vz; p.vy = 3 + power * 0.25; p.spin = 6 + power * 0.4; p.timer = 0; }
  all() { return this.list.slice(0, this.count).concat(this.fixed); }
  scare(x, z, r, src) { for (const p of this.all()) if (p.active && (p.state === 'walk' || p.state === 'flee' || p.state === 'idle' || p.state === 'return') && Math.hypot(p.x - x, p.z - z) < r) { p.state = 'flee'; p.timer = 5 + R() * 3; p.tx = src ? src.x : x; p.tz = src ? src.z : z; } }
  update(dt, ctx) {
    const { px, pz, vehicles, camFx, camFz } = ctx;
    const everyone = this.all();
    for (const p of everyone) {
      if (!p.active) { this.spawn(p, px, pz, 50, 115, camFx, camFz); continue; }
      const dPlayer = Math.hypot(p.x - px, p.z - pz);
      if (p.fixed && dPlayer > 120) { p.visible = false; continue; }
      if (!p.fixed && dPlayer > 135 && p.state !== 'knock') { this.spawn(p, px, pz, 55, 115, camFx, camFz); continue; }
      let moving = 0, run = 0, air = false, stunned = false;
      if (p.state === 'walk') {
        const s = p.seg; p.t += p.dir * p.walkSpeed * dt;
        const endT = p.dir > 0 ? s.len - nodeWidth(s.b) / 2 - 2 : nodeWidth(s.a) / 2 + 2;
        if ((p.dir > 0 && p.t > endT) || (p.dir < 0 && p.t < endT)) {
          const node = p.dir > 0 ? s.b : s.a; const opts = GRAPH[node].filter(e => e.seg !== s); const e = opts.length ? opts[R.int(0, opts.length - 1)] : { seg: s, to: p.dir > 0 ? s.a : s.b };
          if (e.seg === s) { p.dir = -p.dir; } else { p.seg = e.seg; p.dir = e.seg.a === node ? 1 : -1; p.t = p.dir > 0 ? nodeWidth(node) / 2 + 2 : e.seg.len - nodeWidth(node) / 2 - 2; }
        }
        const [tx, tz] = this.segPoint(p.seg, clamp(p.t + p.dir * 2, 0, p.seg.len), p.side);
        const ox = p.seg.dz * p.side * p.jit, oz = -p.seg.dx * p.side * p.jit;
        const dx = tx + ox - p.x, dz = tz + oz - p.z; const d = Math.hypot(dx, dz) || 1;
        p.x += dx / d * p.walkSpeed * dt; p.z += dz / d * p.walkSpeed * dt; p.heading = dampAngle(p.heading, Math.atan2(dx, dz), 6, dt); moving = p.walkSpeed;
        // dodge cars coming at us
        for (const v of vehicles) { if (Math.abs(v.speed) < 6) continue; const rx = p.x - v.pos.x, rz = p.z - v.pos.z; const dist = Math.hypot(rx, rz); if (dist > 9) continue; const ahead = rx * v.fx + rz * v.fz; if (ahead > 0 && Math.abs(rx * v.fz - rz * v.fx) < 2.2 && R() < dt * 6) { p.state = 'dodge'; p.timer = 0.55; const side = (rx * v.fz - rz * v.fx) >= 0 ? 1 : -1; p.vx = v.fz * side * 5.5; p.vz = -v.fx * side * 5.5; p.vy = 3.5; p.y = 0.01; break; } }
      } else if (p.state === 'idle') {
        p.heading = dampAngle(p.heading, p.homeH + (p.role === 'traffic' ? Math.sin(performance.now() / 1500) * 0.8 : 0), 3, dt);
      } else if (p.state === 'return') {
        const dx = p.homeX - p.x, dz = p.homeZ - p.z, d = Math.hypot(dx, dz);
        if (d < 0.3) { p.state = 'idle'; } else { p.x += dx / d * 1.4 * dt; p.z += dz / d * 1.4 * dt; p.heading = dampAngle(p.heading, Math.atan2(dx, dz), 6, dt); moving = 1.4; }
      } else if (p.state === 'flee') {
        p.timer -= dt; let dx = p.x - p.tx, dz = p.z - p.tz; const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
        const sp = 4.6; p.x += dx * sp * dt; p.z += dz * sp * dt; p.heading = dampAngle(p.heading, Math.atan2(dx, dz), 8, dt); moving = sp; run = 1;
        if (p.timer <= 0) { if (p.fixed) p.state = 'return'; else { p.state = 'walk'; this.attach(p); } }
      } else if (p.state === 'stun') {
        p.timer -= dt; stunned = true; if (p.timer <= 0) { p.state = 'flee'; p.timer = 4; p.tx = px; p.tz = pz; }
      } else if (p.state === 'knock' || p.state === 'dodge') {
        p.vy -= 18 * dt; p.y += p.vy * dt; p.x += p.vx * dt; p.z += p.vz * dt; air = true; p.roll += (p.spin || 0) * dt;
        if (p.y <= 0 && p.vy < 0) { p.y = 0; p.vx = p.vz = 0; p.roll = 0; if (p.state === 'knock') { this.stun(p, 4.5); p.justStunned = true; } else if (p.fixed) p.state = 'return'; else { p.state = 'walk'; this.attach(p); } }
      }
      if (p.state !== 'stun') { const o = this.col.resolve(p.x, p.z, 0.3, this._o); p.x = o.x; p.z = o.z; }
      // visibility culling & animation LOD
      p.visible = dPlayer < 110;
      const rt = p.rig.root; p.lift = damp(p.lift || 0, this.groundAt(p.x, p.z), 14, dt); rt.position.set(p.x, p.y + p.lift, p.z); // feet on the paving, not in it
      rt.rotation.set(p.state === 'knock' ? p.roll : 0, p.heading, 0, 'YXZ');
      p.animAcc += dt; const step = dPlayer < 40 ? 0 : dPlayer < 80 ? 1 / 20 : 1 / 10;
      if (p.animAcc >= step) { p.rig.animate(p.animAcc, { speed: moving, run, air, stunned }); p.animAcc = 0; }
      p.speed = moving;
    }
    return this.renderer.update(everyone);
  }
  // ray hit test against NPC capsules (approx spheres)
  raycast(o, d, maxD) {
    let best = null, bt = maxD;
    for (const p of this.all()) {
      if (!p.active || !p.visible) continue;
      const h = p.look.height; const ys = p.state === 'stun' ? [0.55 * h] : [1.0 * h, 1.45 * h];
      for (const y of ys) {
        const cx = p.x - o.x, cy = p.y + y - o.y, cz = p.z - o.z; const tc = cx * d.x + cy * d.y + cz * d.z; if (tc < 0 || tc > bt) continue;
        const d2 = cx * cx + cy * cy + cz * cz - tc * tc; const r = y > 1.2 ? 0.3 : 0.42; if (d2 < r * r) { bt = tc - Math.sqrt(r * r - d2); best = p; }
      }
    }
    return best ? { npc: best, t: bt } : null;
  }
}
