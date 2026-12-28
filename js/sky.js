// High dynamic range skies, painted by the graphics card once when the game loads or the sky is changed.
// The same panorama is the backdrop, the reflection in water, glass and paint, and the source of the soft light on the city.
import * as THREE from 'three';

const V = (x, y, z) => new THREE.Vector3(x, y, z).normalize(), C = (r, g, b) => new THREE.Color().setRGB(r, g, b);
// all colours are linear; values above 1 are brighter than white
export const MOODS = {
  evening: { name: 'Monsoon evening', night: 0, lamps: 0.55, bloom: 0.35, sun: V(-0.7, 0.46, 0.5), light: C(1, 0.62, 0.36), power: 2.8, soft: 1.4, softMix: 0.45, fog: C(0.6, 0.4, 0.31), glow: C(0.8, 0.5, 0.28), town: C(0.13, 0.1, 0.1), ground: C(0.2, 0.16, 0.13), fallback: C(0.95, 0.8, 0.78) },
  night: { name: 'Moonlit night', night: 1, lamps: 1, bloom: 0.6, sun: V(-0.42, 0.55, -0.72), light: C(0.56, 0.7, 1), power: 1.8, soft: 0.85, softMix: 0.7, fog: C(0.035, 0.05, 0.095), glow: C(0.22, 0.29, 0.42), town: C(0.018, 0.02, 0.032), ground: C(0.09, 0.09, 0.12), fallback: C(0.4, 0.52, 0.95) },
};
// shared by the sky dome and every shiny material
export const SKY = { skyMap: { value: null }, sun: { value: V(-0.7, 0.46, 0.5) }, glow: { value: new THREE.Color() }, town: { value: new THREE.Color() }, night: { value: 0 }, lamps: { value: 0 }, mirrorMap: { value: null }, mirrorView: { value: new THREE.Matrix4() }, mirrorY: { value: 0.06 }, mirrorOn: { value: 0 } }; // lamps = how strongly windows, signs and lamps shine
export const SKY_UV = 'vec2 skyUv(vec3 d) { return vec2(atan(d.z, d.x) * 0.15915494 + 0.5, asin(clamp(d.y, -1.0, 1.0)) * 0.31830989 + 0.5); }';

const PAINT = `
uniform vec3 sun, fogCol; uniform float night; varying vec2 vUv;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 6; i++) { v += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3; a *= 0.5; } return v; }
float puffs(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * (1.0 - abs(noise(p) * 2.0 - 1.0)); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.1; a *= 0.5; } return v; } // rounded, heaped shapes
float cover(vec2 p) { vec2 w = vec2(fbm(p * 0.7), fbm(p * 0.7 + 9.0)); return smoothstep(night > 0.5 ? 0.5 : 0.4, night > 0.5 ? 0.78 : 0.62, 0.45 * fbm(p + w * 0.7) + 0.55 * puffs(p * 0.8 + w * 0.5)); }
void main() {
  float az = (vUv.x - 0.5) * 6.2831853, el = (vUv.y - 0.5) * 3.14159265; vec3 d = vec3(cos(el) * cos(az), sin(el), cos(el) * sin(az)); float h = max(d.y, 0.0);
  float toSun = max(dot(d, sun), 0.0), side = 0.5 + 0.5 * dot(normalize(d.xz + 1e-4), normalize(sun.xz));
  vec2 p = d.xz / (h + 0.16) * 1.15; float c = cover(p), deep = cover(p + normalize(sun.xz) * 0.16); c *= smoothstep(0.015, 0.16, h);
  vec3 sky, cloud;
  if (night < 0.5) { // rain clouds breaking up at sunset
    vec3 low = mix(vec3(0.5, 0.36, 0.38), vec3(1.15, 0.56, 0.26), side * side), high = vec3(0.2, 0.27, 0.46);
    sky = mix(low, mix(vec3(0.42, 0.37, 0.46), vec3(0.85, 0.5, 0.38), side), smoothstep(0.03, 0.22, h)); sky = mix(sky, high, smoothstep(0.16, 0.62, h)); sky += vec3(1.5, 0.75, 0.3) * pow(toSun, 14.0) + vec3(9.0, 5.5, 2.6) * pow(toSun, 420.0);
    cloud = mix(vec3(0.34, 0.3, 0.36), vec3(0.13, 0.135, 0.185), smoothstep(0.0, 0.9, c * 0.5 + deep * 0.5)); // slate-blue bellies
    cloud += vec3(1.25, 0.5, 0.24) * (1.0 - deep) * (0.12 + 0.5 * pow(side, 2.0) * (1.0 - smoothstep(0.1, 0.75, h)) + 0.8 * pow(toSun, 5.0)); // edges lit from below the deck
    cloud *= 0.85 + 0.3 * fbm(p * 5.0);
  } else {
    sky = mix(vec3(0.05, 0.068, 0.125), vec3(0.008, 0.015, 0.05), smoothstep(0.0, 0.6, h)); sky += vec3(0.085, 0.05, 0.028) * pow(1.0 - h, 14.0); // glow of the city along the horizon
    sky += vec3(0.16, 0.21, 0.34) * pow(toSun, 10.0) + vec3(0.35, 0.42, 0.55) * pow(toSun, 160.0);
    cloud = mix(vec3(0.075, 0.09, 0.14), vec3(0.018, 0.024, 0.045), smoothstep(0.0, 0.9, deep)); cloud += vec3(0.42, 0.52, 0.75) * (1.0 - deep) * (0.05 + 0.9 * pow(toSun, 7.0));
    cloud += vec3(0.05, 0.03, 0.02) * (1.0 - h) * (1.0 - h);
  }
  vec3 col = mix(sky, cloud, c * 0.94); col = mix(fogCol, col, smoothstep(0.0, 0.1, d.y)); // meets the haze at street level
  gl_FragColor = vec4(col, c); // cloud cover in alpha, so stars and moon hide behind it
}`;

export class SkyDome {
  constructor(renderer, scene, width) {
    this.renderer = renderer; this.width = width; this.targets = {};
    this.paint = new THREE.ShaderMaterial({ uniforms: { sun: SKY.sun, night: SKY.night, fogCol: { value: new THREE.Color() } }, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: PAINT, depthTest: false, depthWrite: false });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.paint); this.quad.frustumCulled = false; this.stage = new THREE.Scene(); this.stage.add(this.quad); this.eye = new THREE.Camera();
    const m = this.mesh = new THREE.Mesh(new THREE.SphereGeometry(100, 48, 24), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, uniforms: SKY,
      vertexShader: 'varying vec3 vp; void main() { vp = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w * 0.999999; } // always at the far plane, whatever the view distance',
      fragmentShader: `uniform sampler2D skyMap; uniform vec3 sun; uniform float night; varying vec3 vp; ${SKY_UV}
        float hash(vec3 p) { p = fract(p * vec3(0.1031, 0.103, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
        void main() {
          vec3 d = normalize(vp); vec4 s = textureLod(skyMap, skyUv(d), 0.0); vec3 c = s.rgb;
          if (night > 0.5) {
            float clear = 1.0 - smoothstep(0.05, 0.6, s.a), m = distance(d, sun) / 0.05; // the moon, with its grey seas
            vec3 q = d * 90.0, id = floor(q); float r = hash(id), tw = hash(id + 7.0); vec3 at = id + 0.3 + 0.4 * vec3(hash(id + 1.0), hash(id + 2.0), hash(id + 3.0));
            if (r > 0.93) c += mix(vec3(0.65, 0.78, 1.0), vec3(1.0, 0.86, 0.68), tw) * (0.35 + 1.4 * tw * tw) * smoothstep(0.15, 0.0, distance(q, at)) * clear * smoothstep(0.04, 0.3, d.y);
            if (m < 1.0) { vec3 e = (d - sun) * 20.0; float seas = 0.5 + 0.5 * sin(e.x * 5.0 + 2.0 * sin(e.y * 4.0 + 1.0)) * sin(e.y * 6.0 + e.z * 3.0); c = mix(c, vec3(1.15, 1.12, 1.0) * (0.72 + 0.28 * seas) * (0.8 + 0.2 * sqrt(1.0 - m * m)), smoothstep(1.0, 0.94, m) * mix(0.35, 1.0, clear)); }
          }
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
    }));
    m.renderOrder = 5; m.frustumCulled = false; scene.add(m);
  }
  render(target) { const r = this.renderer, old = r.getRenderTarget(); r.setRenderTarget(target); r.render(this.stage, this.eye); r.setRenderTarget(old); }
  // paints the sky (first time only) and returns the average colour of its upper half, which lights the shade
  use(key) {
    const M = MOODS[key]; SKY.sun.value.copy(M.sun); SKY.night.value = M.night; SKY.lamps.value = M.lamps; SKY.glow.value.copy(M.glow); SKY.town.value.copy(M.town); this.paint.uniforms.fogCol.value.copy(M.fog);
    for (const k in this.targets) if (k !== key) { this.targets[k].map.dispose(); delete this.targets[k]; } // one sky in memory at a time
    let t = this.targets[key];
    if (!t) {
      const make = (w, mips) => { const x = new THREE.WebGLRenderTarget(w, w / 2, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, generateMipmaps: mips, minFilter: mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter, magFilter: THREE.LinearFilter }); x.texture.wrapS = THREE.RepeatWrapping; return x; };
      const map = make(this.width, true); this.render(map); t = this.targets[key] = { map, soft: M.fallback.clone() };
      const W = 32, H = 16, small = make(W, false), px = new Uint16Array(W * H * 4); this.render(small);
      try { this.renderer.readRenderTargetPixels(small, 0, 0, W, H, px); let s = [0, 0, 0], n = 0; for (let y = H / 2; y < H; y++) { const w = Math.cos(((y + 0.5) / H - 0.5) * Math.PI); for (let x = 0; x < W; x++) { const o = (y * W + x) * 4; for (let i = 0; i < 3; i++) s[i] += Math.min(4, THREE.DataUtils.fromHalfFloat(px[o + i])) * w; n += w; } } const top = Math.max(...s) / n; if (top > 0.001) t.soft.setRGB(...s.map(v => v / n / top)); } catch (e) { } // some phones cannot read it back: keep the preset colour
      small.dispose();
    }
    SKY.skyMap.value = t.map.texture; return t.soft;
  }
}
