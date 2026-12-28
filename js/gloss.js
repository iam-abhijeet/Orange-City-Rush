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
  if (skyline > 0.0) c = mix(vec3(0.16, 0.125, 0.12), c, smoothstep(-0.25 * skyline, skyline, h + 0.02 * sin(r.x * 23.0) + 0.02 * sin(r.z * 31.0)));
  float a = max(rough * rough, 0.02), p = 0.5 / (a * a); p = min(p, 900.0);
  c += vec3(1.0, 0.72, 0.42) * min((p + 1.0) * 0.4, 26.0) * pow(max(dot(r, sun), 0.0), p) * lit;
  return vec4(c, F);
}`;
// goes just before three writes the pixel; needs float shineRough, shineF0 and shineLine in scope
export const GLOSS_APPLY = `
  if (shineRough < 0.92) {
    float lit = 0.0;
    #if NUM_DIR_LIGHTS > 0
      lit = clamp(reflectedLight.directDiffuse.r / max(1e-4, diffuseColor.r * directionalLights[0].color.r * RECIPROCAL_PI * max(dot(normal, directionalLights[0].direction), 0.0)), 0.0, 1.0);
    #endif
    vec4 g = gloss(normal, normalize(vViewPosition), shineRough, shineF0, lit, shineLine); outgoingLight = mix(outgoingLight, g.rgb, g.a); diffuseColor.a = mix(diffuseColor.a, 1.0, g.a);
  }
  #include <opaque_fragment>`;
export function addGloss(sh) { Object.assign(sh.uniforms, SKY); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + GLOSS_GLSL).replace('#include <opaque_fragment>', GLOSS_APPLY); }
// Lambert material with one roughness, or one per vertex (attribute "rough")
export function glossMaterial(params, { rough = 0.05, f0 = 0.05, perVertex = false } = {}) {
  const m = new THREE.MeshLambertMaterial(params);
  m.onBeforeCompile = sh => {
    if (perVertex) sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float rough; varying float vRough;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRough = rough;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + (perVertex ? 'varying float vRough;' : '')).replace('#include <map_fragment>', `#include <map_fragment>\nfloat shineRough = ${perVertex ? 'vRough' : rough.toFixed(3)}, shineF0 = ${f0.toFixed(3)}, shineLine = 0.1;`); addGloss(sh);
  };
  m.customProgramCacheKey = () => 'gloss' + rough + f0 + perVertex; return m;
}
