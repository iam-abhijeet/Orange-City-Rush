// GPU instancing for repeated scenery: one geometry per detail level, drawn many times in a single call.
// Every frame the visible items are packed into the instance buffers, each at the detail its distance needs.
import * as THREE from 'three';

export const view = { frustum: new THREE.Frustum(), eye: new THREE.Vector3(), shadow: new THREE.Vector3(), detail: 1, ready: false };
const _pm = new THREE.Matrix4(), _s = new THREE.Sphere(), _last = new THREE.Matrix4(); let stamp = 0, lastDetail = 0;
// call once per frame after the camera has moved; sunDir points from the ground towards the sun
export function setView(camera, sunDir, detail = 1) {
  camera.updateMatrixWorld(); _pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  if (view.ready && detail === lastDetail && _pm.equals(_last)) return; _last.copy(_pm); lastDetail = detail; stamp++;
  view.frustum.setFromProjectionMatrix(_pm); view.eye.setFromMatrixPosition(camera.matrixWorld); view.detail = detail; view.ready = true;
  view.shadow.set(-sunDir.x / sunDir.y, 0, -sunDir.z / sunDir.y); // where a shadow lands per metre of height
}
// is a sphere, or the shadow of something `h` tall standing there, on screen?
export function onScreen(x, y, z, r, h = 0) {
  _s.radius = r; _s.center.set(x, y, z); if (view.frustum.intersectsSphere(_s)) return true;
  if (h) { _s.center.set(x + view.shadow.x * h, 0, z + view.shadow.z * h); return view.frustum.intersectsSphere(_s); } return false;
}

export class Field {
  // levels: [{ to: metres, meshes: [{ geo, material, shadow, tint, variant }] }], nearest first; variant limits a mesh to items with that number
  constructor(parent, name, levels, { radius, height = 0, receive = true }) {
    Object.assign(this, { parent, name, levels, radius, height, receive }); this.items = []; this.on = true; this.built = false;
  }
  add(matrix, { color = null, variant = 0, scale = 1, lift = 0 } = {}) { const e = matrix.elements; this.items.push({ m: Float32Array.from(e), x: e[12], y: e[13] + lift, z: e[14], r: this.radius * scale, h: this.height * scale, color, variant, lod: -1 }); }
  build() {
    for (const L of this.levels) for (const p of L.meshes) {
      const n = this.items.filter(o => p.variant === undefined || o.variant === p.variant).length;
      const im = p.im = new THREE.InstancedMesh(p.geo, p.material, Math.max(1, n)); im.name = 'inst_' + this.name; im.count = 0; im.visible = false; im.frustumCulled = false; im.matrixAutoUpdate = false; im.castShadow = !!p.shadow; im.receiveShadow = this.receive;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); if (p.tint) { im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, n) * 3), 3); im.instanceColor.setUsage(THREE.DynamicDrawUsage); } this.parent.add(im);
    }
    this.stamp = -1; this.built = true; return this;
  }
  setShadows(on) { for (const L of this.levels) for (const p of L.meshes) p.im.castShadow = on && !!p.shadow; }
  update() {
    if (!this.built || !view.ready || this.stamp === stamp) return; this.stamp = stamp; const n = this.levels.length;
    for (const L of this.levels) for (const p of L.meshes) p.im.count = 0;
    for (const o of this.items) {
      const d = Math.hypot(o.x - view.eye.x, o.y - view.eye.y, o.z - view.eye.z); let l = 0; while (l < n && d > this.levels[l].to * view.detail * (o.lod >= 0 && o.lod <= l ? 1.08 : 1)) l++; // 8% overlap stops flicker at the border
      o.lod = l; if (l === n || !onScreen(o.x, o.y, o.z, o.r, l === 0 ? o.h : 0)) continue;
      for (const p of this.levels[l].meshes) { if (p.variant !== undefined && p.variant !== o.variant) continue; const i = p.im.count++; p.im.instanceMatrix.array.set(o.m, i * 16); if (p.tint) p.im.instanceColor.setXYZ(i, o.color.r, o.color.g, o.color.b); }
    }
    for (const L of this.levels) for (const p of L.meshes) {
      const im = p.im; im.visible = im.count > 0; if (!im.count) continue;
      for (const [a, k] of [[im.instanceMatrix, 16], [im.instanceColor, 3]]) if (a) { a.clearUpdateRanges(); a.addUpdateRange(0, im.count * k); a.needsUpdate = true; }
    }
  }
}
