// Planar reflections: the city is drawn a second time, small, from a camera mirrored below the water surface.
// Puddles and the lake look their reflection up in that picture.
import * as THREE from 'three';
import { SKY } from './sky.js';

export const FLAT = 1; // layer for things that lie on the ground or are made of light: seen by the player, not by the mirror
export const flat = o => { o.layers.set(FLAT); return o; };
// gives a material with addGloss() the lookup; the flat surface it covers is at SKY.mirrorY
export function mirrored(m) { m.defines = { ...m.defines, MIRROR: 1 }; return m; }

const _n = new THREE.Vector3(), _p = new THREE.Plane(), _c = new THREE.Vector4(), _q = new THREE.Vector4(), UP = new THREE.Vector3(0, 1, 0), _look = new THREE.Vector3(), _o = new THREE.Vector3();
export class Mirror {
  constructor(renderer) { this.renderer = renderer; this.on = true; this.cam = new THREE.PerspectiveCamera(); this.size = new THREE.Vector2(); this.turn = 0; this.target = null; this.seen = new THREE.Vector3(1e6, 0, 0); /* where the last picture was taken from */ }
  // hide(eye, far) switches off what is too far away or too fine for a small rippled picture, and returns a function that brings it back
  // scale = size of the picture compared with the screen, 0 = off; every = redraw on each nth frame
  render(scene, camera, y, scale, every, far, hide) {
    const r = this.renderer; if (!this.on || !scale || camera.position.y < y + 0.05 || camera.position.y > 45) { SKY.mirrorOn.value = 0; return; }
    r.getDrawingBufferSize(this.size); const w = Math.max(64, Math.round(this.size.x * scale)), h = Math.max(64, Math.round(this.size.y * scale));
    if (!this.target || this.target.width !== w || this.target.height !== h) {
      this.free(); this.target = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter }); this.seen.x = 1e6;
    }
    camera.updateMatrixWorld(); _o.setFromMatrixPosition(camera.matrixWorld); const jump = _o.distanceToSquared(this.seen) > 4; this.turn = jump ? 1 : this.turn + 1;
    if (!jump && this.turn % every !== 1 % every) return; // the old picture is looked up with the camera it was drawn with, so it does not swim
    this.seen.copy(_o); const c = this.cam, e = c.position; e.setFromMatrixPosition(camera.matrixWorld); _look.set(0, 0, -1).transformDirection(camera.matrixWorld).add(e); _look.y = 2 * y - _look.y; e.y = 2 * y - e.y;
    c.up.set(0, 1, 0).transformDirection(camera.matrixWorld).reflect(UP); c.lookAt(_look); c.near = camera.near; c.far = camera.far; c.updateMatrixWorld(); c.projectionMatrix.copy(camera.projectionMatrix); c.projectionMatrix.elements[0] *= 0.9; c.projectionMatrix.elements[5] *= 0.9; // a little wider than the screen, for waves and quick turns
    SKY.mirrorView.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse); SKY.mirrorY.value = y;
    // near plane laid into the water, so nothing below it shows (Lengyel, oblique view frustum)
    _p.setFromNormalAndCoplanarPoint(_n.copy(UP), _o.set(0, y, 0)).applyMatrix4(c.matrixWorldInverse); _c.set(_p.normal.x, _p.normal.y, _p.normal.z, _p.constant); const m = c.projectionMatrix.elements;
    _q.set((Math.sign(_c.x) + m[8]) / m[0], (Math.sign(_c.y) + m[9]) / m[5], -1, (1 + m[10]) / m[14]); _c.multiplyScalar(2 / _c.dot(_q)); m[2] = _c.x; m[6] = _c.y; m[10] = _c.z + 1 - 0.003; m[14] = _c.w; c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    const auto = r.shadowMap.autoUpdate, back = r.getRenderTarget(); r.shadowMap.autoUpdate = false; SKY.mirrorOn.value = 0; // shadows of the last frame are good enough here
    const show = hide(camera.position, far); r.setRenderTarget(this.target); r.render(scene, c); r.setRenderTarget(back); show(); r.shadowMap.autoUpdate = auto; SKY.mirrorMap.value = this.target.texture; SKY.mirrorOn.value = 1; this.calls = r.info.render.calls; this.tris = r.info.render.triangles;
  }
  free() { if (this.target) { this.target.dispose(); this.target = null; SKY.mirrorMap.value = null; SKY.mirrorOn.value = 0; } }
}
