// Stylized Nagpur layout. Origin = Zero Mile junction, north = -Z.
import { segDist } from './util.js';

export const WORLD = 400; // half-size
export const NODES = {
  Z0: [0, 0], W1: [0, 25], W2: [0, 60], W3: [0, 150], W4: [0, 260], W5: [0, 398],
  K1: [90, -90], K2: [185, -185], K3: [330, -330],
  A1: [-130, -45], A2: [-260, -90], F1: [-330, -114], A3: [-398, -138],
  C1: [0, -130], C2: [0, -260],
  S1: [-130, 25], D1: [-130, 60], D2: [-130, 240], WH0: [-260, 60],
  ST1: [130, 60], ST2: [260, 60],
  R1: [-110, -260], R2: [110, -260], R3: [260, -110], R4: [260, 110], R5: [110, 260], R6: [-110, 260], R7: [-260, 110], R8: [-260, -110],
  F2: [-330, -196],
};
// [name, devanagari, width, node list]
export const ROADS = [
  ['Wardha Road', 'वर्धा रोड', 18, ['Z0', 'W1', 'W2', 'W3', 'W4', 'W5']],
  ['Kamptee Road', 'कामठी रोड', 16, ['Z0', 'K1', 'K2', 'K3']],
  ['Amravati Road', 'अमरावती रोड', 16, ['Z0', 'A1', 'A2', 'F1', 'A3']],
  ['Kingsway', 'किंग्सवे', 12, ['Z0', 'C1', 'C2']],
  ['West High Court Road', 'वेस्ट हायकोर्ट रोड', 12, ['D1', 'WH0']],
  ['Central Avenue', 'सेंट्रल एव्हेन्यू', 12, ['W2', 'ST1', 'ST2']],
  ['Sitabuldi Main Road', 'सीताबर्डी मेन रोड', 10, ['W1', 'S1']],
  ['Dharampeth Road', 'धरमपेठ रोड', 10, ['A1', 'S1', 'D1', 'D2']],
  ['Civil Lines Road', 'सिव्हिल लाइन्स रोड', 10, ['C1', 'A1']],
  ['Mount Road', 'माउंट रोड', 10, ['C1', 'K1']],
  ['Futala Lake Road', 'फुटाला तलाव रोड', 9, ['F1', 'F2']],
  ['Inner Ring Road', 'इनर रिंग रोड', 14, ['R1', 'C2', 'R2', 'K2', 'R3', 'ST2', 'R4', 'R5', 'W4', 'R6', 'D2', 'R7', 'WH0', 'A2', 'R8', 'R1']],
];
// Areas: name, devanagari, center, radius
export const AREAS = [
  ['Sitabuldi', 'सीताबर्डी', -58, 30, 75],
  ['Zero Mile', 'शून्य मैल', -6, -8, 26],
  ['Civil Lines', 'सिव्हिल लाइन्स', -62, -150, 95],
  ['Sadar', 'सदर', 85, -170, 90],
  ['Dharampeth', 'धरमपेठ', -200, 80, 85],
  ['Nagpur Railway Station', 'नागपूर रेल्वे स्टेशन', 135, 10, 70],
  ['Futala Lake', 'फुटाला तलाव', -300, -250, 85],
  ['Dhantoli', 'धंतोली', 70, 165, 80],
  ['Ramdaspeth', 'रामदासपेठ', -70, 160, 75],
  ['MIHAN', 'मिहान', 40, 340, 70],
  ['Kamptee Road', 'कामठी रोड', 290, -290, 70],
  ['Santra Market', 'संत्रा मार्केट', 58, 92, 34],
];
export const LAKE = { x: -292, z: -258, rx: 58, rz: 40 };
export const LANDMARKS = {
  zeroMile: { x: -22, z: -30, r: 11 },
  market: { x: 58, z: 92, r: 22 },
  policeStn: { x: 30, z: -80, r: 15 },
  garage: { x: -152, z: 104, r: 14 },
  station: { x: 132, z: 8, r: 46 },
  highCourt: { x: -72, z: -88, r: 24 },
  fort: { x: -70, z: 44, r: 16 },
  mihan: { x: 26, z: 330, r: 14 },
  spawn: { x: -14, z: 36, r: 8 },
  spawn2: { x: -9, z: -30, r: 4 },
};
export const ORANGE_STALLS = [[-16, 44, 0], [-42, 16, 1.57], [-30, -50, 0], [44, 84, 0], [58, 80, 0], [72, 84, 0], [50, 100, 3.14], [66, 100, 3.14], [14, 100, -1.57], [-318, -194, 0], [-250, -200, 2.4], [142, 44, 0], [-150, 75, 1.57], [20, -60, -1.2], [-14, 200, 1.57]];

// Build segment list and graph
export const SEGS = []; // {a,b,ax,az,bx,bz,w,name,dev,len,dir}
export const GRAPH = {}; // node -> [{to, seg}]
for (const k in NODES) GRAPH[k] = [];
for (const [name, dev, w, list] of ROADS) {
  for (let i = 0; i < list.length - 1; i++) {
    const a = list[i], b = list[i + 1];
    const [ax, az] = NODES[a], [bx, bz] = NODES[b];
    const len = Math.hypot(bx - ax, bz - az);
    const s = { a, b, ax, az, bx, bz, w, name, dev, len, dx: (bx - ax) / len, dz: (bz - az) / len, id: SEGS.length };
    SEGS.push(s); GRAPH[a].push({ to: b, seg: s }); GRAPH[b].push({ to: a, seg: s });
  }
}
export function nodeWidth(k) { return Math.max(...GRAPH[k].map(e => e.seg.w)); }
// nearest road segment to a point
export function nearestRoad(x, z) {
  let best = null, bd = 1e9, bt = 0;
  for (const s of SEGS) { const r = segDist(x, z, s.ax, s.az, s.bx, s.bz); if (r.d < bd) { bd = r.d; best = s; bt = r.t; } }
  return { seg: best, d: bd, t: bt };
}
export function onRoad(x, z, pad = 0) { const n = nearestRoad(x, z); return n.d < n.seg.w / 2 + pad; }
export function areaAt(x, z) {
  let best = null, bs = 1e9;
  for (const a of AREAS) { const d = Math.hypot(x - a[2], z - a[3]) / a[4]; if (d < bs) { bs = d; best = a; } }
  return bs < 1.25 ? best : null;
}
export function inLake(x, z, pad = 0) { const dx = (x - LAKE.x) / (LAKE.rx + pad), dz = (z - LAKE.z) / (LAKE.rz + pad); return dx * dx + dz * dz < 1; }

// chai tapris: x, z, facing
export const CHAI = [[-28, 50, 0], [-312, -186, 0], [112, 44, 0], [-150, 40, 1.57]];
// traffic police posts (corner of busy junctions)
export const TRAFFIC_COPS = [[11, 11], [11, 71], [-120, -32], [96, -76], [-12, 136]];
// metro (Orange Line feel): polylines of pillar lines
export const METRO = [[[0, 18], [0, 392]], [[16, -16], [320, -320]]];
export const METRO_STATIONS = [[0, 105, 'Sitabuldi Metro', 'सीताबर्डी मेट्रो'], [0, 300, 'Wardha Road Metro', 'वर्धा रोड मेट्रो'], [120, -120, 'Kamptee Road Metro', 'कामठी रोड मेट्रो']];
