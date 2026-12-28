// Bloom: the scene is drawn into a high dynamic range picture first, then everything brighter than white
// is blurred at small sizes and laid softly over it.
import * as THREE from 'three';
import { GRADE, gradeUniforms, setGrade } from './grade.js';

const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const LEVELS = 4; // 1/4, 1/8, 1/16 and 1/32 of the screen
const pass = (uniforms, fragmentShader, extra = {}) => new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: 'varying vec2 vUv; uniform sampler2D src; uniform vec2 px;\n' + fragmentShader, depthTest: false, depthWrite: false, ...extra });

export class Post {
  constructor(renderer) {
    this.renderer = renderer; this.size = new THREE.Vector2(); this.samples = -1; this.graded = true;
    this.ok = !!(renderer.extensions.get('EXT_color_buffer_float') || renderer.extensions.get('EXT_color_buffer_half_float')); // otherwise the scene goes straight to the screen
    const U = () => ({ src: { value: null }, px: { value: new THREE.Vector2() } });
    // the picture holds display values (sRGB) so that glass and shade blend as on the screen; bloom works in linear light
    this.bright = pass(U(), `
      vec4 pick(vec2 o) { vec3 c = texture2D(src, vUv + o * px).rgb; float t = c.r + c.g + c.b; if (!(t >= 0.0 && t < 1e5)) return vec4(0.0); // a broken pixel must not spread
        c = pow(max(c, 0.0), vec3(2.2)); float b = max(c.r, max(c.g, c.b)); c *= max(b - 1.0, 0.0) / max(b, 1e-3); c = min(c, vec3(6.0)); return vec4(c, 1.0) / (1.0 + max(c.r, max(c.g, c.b))); } // single sparkling pixels count less
      void main() { vec4 s = pick(vec2(-1.0)) + pick(vec2(1.0, -1.0)) + pick(vec2(-1.0, 1.0)) + pick(vec2(1.0)); gl_FragColor = vec4(s.rgb / max(s.a, 1e-3), 1.0); }`);
    this.down = pass(U(), 'void main() { gl_FragColor = 0.25 * (texture2D(src, vUv + px) + texture2D(src, vUv - px) + texture2D(src, vUv + vec2(px.x, -px.y)) + texture2D(src, vUv - vec2(px.x, -px.y))); }');
    this.up = pass(U(), `void main() { vec2 q = px * 1.4; gl_FragColor = (texture2D(src, vUv) * 4.0 + 2.0 * (texture2D(src, vUv + vec2(q.x, 0.0)) + texture2D(src, vUv - vec2(q.x, 0.0)) + texture2D(src, vUv + vec2(0.0, q.y)) + texture2D(src, vUv - vec2(0.0, q.y)))
      + texture2D(src, vUv + q) + texture2D(src, vUv - q) + texture2D(src, vUv + vec2(q.x, -q.y)) + texture2D(src, vUv - vec2(q.x, -q.y))) / 16.0; }`, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
    this.final = pass({ ...U(), bloom: { value: null }, power: { value: 0 }, ...gradeUniforms() }, GRADE + `uniform sampler2D bloom; uniform float power;
      void main() {
        vec3 c = texture2D(src, vUv).rgb;
        if (power > 0.0) { vec3 b = texture2D(bloom, vUv).rgb * power; if (b.r + b.g + b.b > 0.002) c = pow(pow(max(c, 0.0), vec3(2.2)) + b, vec3(0.4545)); }
        if (graded > 0.5) c = grade(c, vUv);
        c += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0; // hides colour steps in the sky
        gl_FragColor = vec4(c, 1.0);
      }`);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.final); this.quad.frustumCulled = false; this.stage = new THREE.Scene(); this.stage.add(this.quad); this.eye = new THREE.Camera(); this.drawn = { calls: 0, triangles: 0 };
  }
  setMood(key) { setGrade(this.final.uniforms, key); }
  fit(samples, deep) {
    const s = this.renderer.getDrawingBufferSize(this._s || (this._s = new THREE.Vector2())); if (s.equals(this.size) && samples === this.samples && deep === this.deep) return; this.free(); this.size.copy(s); this.samples = samples; this.deep = deep;
    const make = (w, h, o) => new THREE.WebGLRenderTarget(Math.max(1, Math.ceil(w)), Math.max(1, Math.ceil(h)), { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, depthBuffer: false, ...o });
    this.scene = make(s.x, s.y, { depthBuffer: true, samples }); if (deep) { this.scene.depthTexture = new THREE.DepthTexture(s.x, s.y, THREE.UnsignedIntType); this.paths = make(s.x / 2, s.y / 2, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); this.moved = make(s.x, s.y); } this.scene.texture.colorSpace = THREE.SRGBColorSpace; this.scene.isXRRenderTarget = true; // three.js' switch for "write display colours into this target", fog included
    this.mips = []; for (let i = 0, k = 4; i < LEVELS; i++, k *= 2) this.mips.push(make(s.x / k, s.y / k));
  }
  free() { if (this.scene) { this.scene.dispose(); if (this.paths) { this.paths.dispose(); this.moved.dispose(); this.paths = this.moved = null; } this.mips.forEach(m => m.dispose()); this.scene = null; } this.size.set(0, 0); }
  run(material, src, target, step = 1) {
    if (src) { material.uniforms.src.value = src.texture; if (material.uniforms.px) material.uniforms.px.value.set(step / src.width, step / src.height); } this.quad.material = material; this.renderer.setRenderTarget(target); this.renderer.render(this.stage, this.eye);
  }
  // power 0 = no bloom; samples = anti-aliasing of the scene; blur = MotionBlur, or nothing when it is switched off
  render(scene, camera, power, samples, blur) {
    const r = this.renderer, note = () => { this.drawn.calls = r.info.render.calls; this.drawn.triangles = r.info.render.triangles; };
    if (!this.ok) { this.free(); r.render(scene, camera); note(); return; }
    this.fit(samples, !!blur); r.setRenderTarget(this.scene); r.render(scene, camera); note(); let shot = this.scene;
    if (blur && blur.amount > 0) {
      const B = blur.uniforms; B.depth.value = this.scene.depthTexture; B.paths.value = this.paths.texture; B.size.value.set(this.scene.width, this.scene.height); B.src.value = null;
      this.run(blur.path, null, this.paths); this.run(blur.smear, this.scene, this.moved); shot = this.moved;
    }
    const F = this.final.uniforms; F.power.value = power; F.graded.value = this.graded ? 1 : 0; F.wide.value = camera.aspect; F.seed.value = Math.random();
    if (power) {
      const M = this.mips, clear = r.autoClear; this.run(this.bright, shot, M[0]); for (let i = 1; i < LEVELS; i++) this.run(this.down, M[i - 1], M[i]);
      r.autoClear = false; for (let i = LEVELS - 1; i > 0; i--) this.run(this.up, M[i], M[i - 1]); r.autoClear = clear; F.bloom.value = M[0].texture;
    }
    this.run(this.final, shot, null);
  }
}
