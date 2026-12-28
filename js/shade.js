// Soft shadows. A shadow is crisp where it touches its owner and gets softer the further it falls (percentage-closer soft shadows),
// and tree crowns let round spots of light through.
import * as THREE from 'three';

const DEPTH = 259; // metres between the near and far plane of the sun's shadow camera
export const SOFT = { evening: 0.05, night: 0.04 }; // metres of blur per metre between an object and its shadow

const GET_SHADOW = /* glsl */`
  bool facesAway = false; // surfaces turned away from the sun are dark anyway, so their shadow is not looked up
  // points spread evenly over a disc, turned by a different angle in every pixel
  vec2 shadeDisc(float i, float n, float turn) { float a = i * 2.39996 + turn; return sqrt((i + 0.5) / n) * vec2(cos(a), sin(a)); }
  // shadowRadius: blur (share of the map) for a gap of the full depth range
  float getShadow(sampler2D shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord) {
    vec3 p = shadowCoord.xyz / shadowCoord.w, px = dFdx(p), py = dFdy(p);
    // how the depth of this surface changes across the map, so that a wide blur does not shade a slope with itself
    float det = px.x * py.y - px.y * py.x; vec2 slope = abs(det) > 1e-12 ? vec2(py.y * px.z - px.y * py.z, px.x * py.z - py.x * px.z) / det : vec2(0.0);
    slope *= min(1.0, 1.6 / max(length(slope), 1e-4));
    p.z += shadowBias; vec2 edge = abs(p.xy - 0.5) * 2.0; float rim = max(edge.x, edge.y), shadow = 1.0;
    if (rim < 1.0 && p.z <= 1.0 && !facesAway) {
      float texel = 1.0 / shadowMapSize.x, turn = 6.28318 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
      float reach = SEARCH * shadowRadius, gap = 0.0, hits = 0.0; bool fine = shadowMapSize.x > 1500.0; float m = fine ? 5.0 : 4.0;
      for (float i = 0.0; i < m; i++) { vec2 o = shadeDisc(i, m, turn) * reach; float d = p.z + dot(slope, o) - unpackRGBAToDepth(texture2D(shadowMap, p.xy + o)); if (d > 0.0) { gap += d; hits++; } }
      if (hits > 0.0) {
        float r = clamp(gap / hits * shadowRadius, 1.3 * texel, reach), n = fine ? 12.0 : 8.0; shadow = 0.0;
        for (float i = 0.0; i < n; i++) { vec2 o = shadeDisc(i, n, turn + 1.7) * r; shadow += texture2DCompare(shadowMap, p.xy + o, p.z + dot(slope, o)); }
        shadow /= n;
      }
    }
    // average with the neighbouring pixels of the same 2x2 block: four times the samples for free
    vec2 odd = mod(floor(gl_FragCoord.xy), 2.0) - 0.5; float dx = dFdx(shadow), dy = dFdy(shadow); shadow = clamp(shadow - dx * odd.x - dy * odd.y, 0.0, 1.0);
    return mix(1.0, shadow, shadowIntensity * (1.0 - smoothstep(0.78, 0.98, rim))); // fades out at the end of the map instead of stopping at a line
  }
`;

// replaces three.js' own filter in every material; call before the first material is compiled
export function installSoftShadows() {
  const K = 'shadowmap_pars_fragment', src = THREE.ShaderChunk[K], a = src.indexOf('float getShadow('), b = src.indexOf('// cubeToUV()');
  if (a < 0 || b < 0) return; // unknown three.js version: keep the built-in shadows
  THREE.ShaderChunk[K] = src.slice(0, a) + GET_SHADOW.replace('SEARCH', (18 / DEPTH).toFixed(5)) + src.slice(b);
  THREE.ShaderChunk.lights_fragment_begin = THREE.ShaderChunk.lights_fragment_begin.replace('directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap', 'facesAway = dot( geometryNormal, directLight.direction ) <= 0.0;\n\t\t$&');
}

export function setSoftness(light, half, mood) { light.shadow.radius = SOFT[mood] * DEPTH / (2 * half); }

// Places the sun so that its shadow map covers (x, z). Moves in whole map pixels, otherwise shadow edges crawl while driving.
const _r = new THREE.Vector3(), _u = new THREE.Vector3(), _t = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
export function aimSun(light, dir, x, z) {
  const c = light.shadow.camera, px = (c.right - c.left) / light.shadow.mapSize.x; _t.set(x, 0, z); _r.crossVectors(UP, dir).normalize(); _u.crossVectors(dir, _r).normalize();
  const a = _t.dot(_r), b = _t.dot(_u); _t.addScaledVector(_r, Math.round(a / px) * px - a).addScaledVector(_u, Math.round(b / px) * px - b);
  light.target.position.copy(_t); light.position.copy(_t).addScaledVector(dir, 120 / dir.length());
}

// what a tree crown writes into the shadow map: the crown with round gaps between the leaves
export function leafShade() {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vLeaf;').replace('#include <project_vertex>', `#include <project_vertex>
      { vec4 w = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        w = instanceMatrix * w;
      #endif
      vLeaf = (mat3(viewMatrix) * (modelMatrix * w).xyz).xy; } // seen from the sun, so one gap goes through all layers of leaves`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec2 vLeaf;
      vec3 leafRand(vec2 c) { vec3 q = fract(vec3(c.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }
      bool leafGap(vec2 q) { vec2 c = floor(q); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 k = c + vec2(x, y); vec3 h = leafRand(k); if (distance(q, k + 0.2 + 0.6 * h.xy) < 0.12 + 0.38 * h.z) return true; } return false; }`)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (leafGap(vLeaf / 0.95)) discard;');
  };
  return m;
}
