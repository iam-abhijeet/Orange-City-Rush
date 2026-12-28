// Shine from roughness: smooth surfaces mirror the sky and the sun sharply, rough ones not at all.
// The sky is a formula (the same one the sky dome draws), so a reflection costs a few sums and no extra picture or pass.
import * as THREE from 'three';

export const SKY = { top: { value: new THREE.Color('#6a8fd6') }, mid: { value: new THREE.Color('#f2b08e') }, hor: { value: new THREE.Color('#f9c491') }, sun: { value: new THREE.Vector3(-0.7, 0.5, 0.5).normalize() } };
export const GLOSS_GLSL = `
uniform vec3 top, mid, hor, sun;
// reflected light (rgb) and how much of it the surface returns (a); lit = share of sunlight that is not in shadow; skyline = how high the houses across the street hide the sky
vec4 gloss(vec3 n, vec3 toEye, float rough, float f0, float lit, float skyline) {
  float smoothness = 1.0 - rough, nv = clamp(dot(n, toEye), 0.0, 1.0);
  float F = (f0 + (1.0 - f0) * pow(1.0 - nv, 5.0) * smoothness) * smoothness * smoothness;
  vec3 r = (vec4(reflect(-toEye, n), 0.0) * viewMatrix).xyz; float h = max(r.y, 0.0), b = rough * 0.5; // rougher = blurrier sky
  vec3 c = mix(mix(hor, mid, smoothstep(-b, 0.18 + b, h)), top, smoothstep(0.18 - b, 0.7 + b, h));
  if (skyline > 0.0) c = mix(vec3(0.16, 0.125, 0.12), c, smoothstep(-0.25 * skyline, skyline, h + 0.02 * sin(r.x * 23.0) + 0.02 * sin(r.z * 31.0))) * mix(0.4, 1.0, smoothstep(-0.12 - b, 0.02 + b, r.y)); // houses, then the darker ground
  float a = max(rough * rough, 0.02), p = 0.5 / (a * a); p = min(p, 900.0);
  c += vec3(1.0, 0.72, 0.42) * min((p + 1.0) * 0.4, 26.0) * pow(max(dot(r, sun), 0.0), p) * lit;
  return vec4(c, F);
}`;
// goes just before three writes the pixel; needs float shineRough, shineF0 and shineLine in scope
export const GLOSS_APPLY = `
  #ifdef PBR
    outgoingLight *= vSurf.w; // ambient occlusion baked into the model
  #endif
  if (shineRough < 0.92) {
    float lit = 0.0;
    #if NUM_DIR_LIGHTS > 0
      lit = clamp(reflectedLight.directDiffuse.r / max(1e-4, diffuseColor.r * directionalLights[0].color.r * RECIPROCAL_PI * max(dot(normal, directionalLights[0].direction), 0.0)), 0.0, 1.0);
    #endif
    vec3 toEye = normalize(vViewPosition);
    #ifdef PBR
      // base layer plus, on paint and lenses, a hard clear coat on top
      float metal = vSurf.y, coat = vSurf.z; vec4 g = gloss(normal, toEye, mix(shineRough, 0.07, coat), mix(0.04, 0.045, coat), lit, shineLine);
      vec3 back = (vec4(reflect(-toEye, normal), 0.0) * viewMatrix).xyz;
      vec3 mirror = g.rgb * mix(diffuseColor.rgb, vec3(1.0), pow(1.0 - clamp(dot(normal, toEye), 0.0, 1.0), 5.0) * (1.0 - shineRough)); // metal: tinted by its own colour, no diffuse light
      outgoingLight *= 1.0 - 0.12 * coat; outgoingLight += coat * diffuseColor.rgb * vec3(1.0, 0.72, 0.42) * lit * 1.3 * pow(max(dot(back, sun), 0.0), 9.0); // soft glow of the paint under the coat
      outgoingLight = mix(mix(outgoingLight, g.rgb * vSurf.w, g.a), mirror * vSurf.w, metal);
    #else
    vec4 g = gloss(normal, toEye, shineRough, shineF0, lit, shineLine); outgoingLight = mix(outgoingLight, g.rgb, g.a); diffuseColor.a = mix(diffuseColor.a, 1.0, g.a);
    #endif
  }
  #include <opaque_fragment>`;
export function addGloss(sh) { Object.assign(sh.uniforms, SKY); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + GLOSS_GLSL).replace('#include <opaque_fragment>', GLOSS_APPLY); }
// Lambert material with one roughness
export function glossMaterial(params, { rough = 0.05, f0 = 0.05 } = {}) {
  const m = new THREE.MeshLambertMaterial(params);
  m.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>\nfloat shineRough = ${rough.toFixed(3)}, shineF0 = ${f0.toFixed(3)}, shineLine = 0.1;`); addGloss(sh); };
  m.customProgramCacheKey = () => 'gloss' + rough + f0; return m;
}
// Metal / roughness / clear-coat material; every vertex carries its own values in the attribute "surf"
export function pbrMaterial(params) {
  const m = new THREE.MeshLambertMaterial(params); m.defines = { PBR: 1 };
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 surf; varying vec4 vSurf;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurf = surf;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vSurf;').replace('#include <map_fragment>', '#include <map_fragment>\nfloat shineRough = vSurf.x, shineLine = 0.3;'); addGloss(sh);
  };
  m.customProgramCacheKey = () => 'pbr'; return m;
}
// Gives a merged model its "surf" attribute from a table { colour: [roughness, metal, clear coat] }; shade(x, y, z, ny) adds baked occlusion
export function setSurfaces(g, table, shade = () => 1, other = [0.8, 0, 0]) {
  const p = g.attributes.position, n = g.attributes.normal;
  const c = g.attributes.color, a = new Float32Array(c.count * 4), T = Object.entries(table).map(([k, v]) => [new THREE.Color(k), v]);
  for (let i = 0; i < c.count; i++) { const x = c.getX(i), y = c.getY(i), z = c.getZ(i), t = T.find(([k]) => Math.abs(k.r - x) + Math.abs(k.g - y) + Math.abs(k.b - z) < 0.002); a.set(t ? t[1] : other, i * 4); a[i * 4 + 3] = shade(p.getX(i), p.getY(i), p.getZ(i), n.getY(i)); }
  g.setAttribute('surf', new THREE.BufferAttribute(a, 4)); return g;
}
