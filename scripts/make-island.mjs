// Lays out Mirror Island, the invented world for free ride, and writes public/cities/mirror.json
// in the same shape as a real city (src/routes/city.js), plus what a real city does not have:
// spans (what each stretch of road runs through and is built as), doors, land, falls.
// Run: node scripts/make-island.mjs   (then make-city-course.mjs and make-pictures.mjs)
// Metres, x to the east, z to the south, y up; the sea is at 0.
import { writeFileSync } from 'node:fs';
import * as THREE from 'three';
import { pack } from '../src/routes/city.js';

const N = {}, edges = [], node = (id, x, z, y, place) => { N[id] = { i: Object.keys(N).length, x, z, y, place }; };
node('station', 0, 600, 14, 'Grand Station');
node('prom', 60, 1720, 4, 'Seaside Promenade');
node('glass', 1500, 1800, -13, 'Glass Tunnel');
node('fair', 2700, 1250, 7, 'World’s Fair');
node('track', 2960, 930, 9, 'Velodrome');
node('night', -1750, 1600, 5, 'Night Quarter');
node('light', -950, 1830, 4, 'Lighthouse');
node('laven', -1900, 420, 32, 'Lavender Hill');
node('works', -2700, -1250, 26, 'Clockwork Works');
node('orch', -900, -420, 34);
node('foot', 560, -420, 38);
node('cave', 1130, -890, 0, 'Cave Railway');
node('falls', 1130, -1370, 0, 'Bridal Falls');
node('top', 1330, -2080, 0, 'Observatory');
node('sky', 2020, -2170, 0, 'Sky Bridge');
node('east', 3120, -260, 20);

// spans: [share of the way, biome, surface, built]; y: heights on the way as [share, height]
function road(name, a, b, via, spans, { y = [], door = false } = {}) {
  const A = N[a], B = N[b], c = new THREE.CatmullRomCurve3([[A.x, A.z], ...via, [B.x, B.z]].map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal'); c.arcLengthDivisions = 4000;
  const len = c.getLength(), n = Math.max(2, Math.round(len / 7)), flat = c.getSpacedPoints(n).map((p) => [p.x, p.z]), knots = [[0, A.y], ...y, [1, B.y]];
  let h = flat.map((_, i) => { const f = i / n; let k = 1; while (k < knots.length - 1 && knots[k][0] < f) k++; const [u, v] = [knots[k - 1], knots[k]]; return u[1] + (v[1] - u[1]) * ((f - u[0]) / (v[0] - u[0])); });
  for (let pass = 0; pass < 40; pass++) h = h.map((v, i) => (i && i < n ? (h[i - 1] + v * 2 + h[i + 1]) / 4 : v)); // no sudden change of slope
  edges.push({ name, a, b, len, door, pts: flat.map(([x, z], i) => [x, z, h[i]]), spans: spans.map(([f, ...r]) => [Math.round(f * len), ...r]) }); return len;
}
const asphalt = 'asphalt', smooth = 'smooth-asphalt';

// ---- the climb first: its length sets how high the mountain is
const legs = (from, to, z0, k0, k1) => { const out = []; for (let k = k0; k < k1; k++) { const z = z0 - k * 120, r = k % 2 === 0, a = r ? from : to, b = r ? to : from, d = r ? 1 : -1; out.push([a + d * 70, z], [(a + b) / 2, z - 22 * d + (k % 3) * 9], [b - d * 70, z], [b, z - 60]); } return out; };
const SLOPE = 0.06, all = legs(620, 1640, -590, 0, 8);
const near = (id) => all.reduce((b, p, i) => (Math.hypot(p[0] - N[id].x, p[1] - N[id].z) < Math.hypot(all[b][0] - N[id].x, all[b][1] - N[id].z) ? i : b), 0);
const lenOf = (pts) => { const c = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal'); c.arcLengthDivisions = 4000; return c.getLength(); };
const ci = near('cave'), fi = near('falls'); for (const [id, i] of [['cave', ci], ['falls', fi]]) [N[id].x, N[id].z] = all[i];
const up1 = all.slice(0, ci), up2 = all.slice(ci + 1, fi), up3 = [...all.slice(fi + 1), [760, -1690], [1090, -1870]];
const at = (id) => [N[id].x, N[id].z];
N.cave.y = N.foot.y + SLOPE * lenOf([at('foot'), ...up1, at('cave')]); N.falls.y = N.cave.y + SLOPE * lenOf([at('cave'), ...up2, at('falls')]); N.top.y = N.falls.y + SLOPE * lenOf([at('falls'), ...up3, at('top')]);
N.sky.y = N.top.y - 22;
const climb = road('Long Climb', 'foot', 'cave', up1, [[0.45, 'forest', asphalt], [0.93, 'alpine', asphalt], [1, 'alpine', asphalt, 'cave']])
  + road('Long Climb', 'cave', 'falls', up2, [[0.045, 'alpine', asphalt, 'cave'], [1, 'alpine', asphalt]])
  + road('Long Climb', 'falls', 'top', up3, [[0.8, 'alpine', asphalt], [1, 'fjord', asphalt]]);
road('Sky Road', 'top', 'sky', [[1560, -2230], [1800, -2200]], [[0.66, 'alpine', asphalt], [1, 'alpine', asphalt, 'bridge']]);
const down = []; for (let k = 0; k < 5; k++) { const x = 2420 + k * 140, d = k % 2 ? -1 : 1, z0 = d > 0 ? -2080 : -960, z1 = d > 0 ? -960 : -2080; down.push([x, z0 + d * 80], [x + 14 * d, (z0 + z1) / 2], [x, z1 - d * 80]); if (k < 4) down.push([x + 70, z1]); }
road('Sky Road', 'sky', 'east', [[2240, -2170], ...down, [3040, -700]], [[0.025, 'alpine', asphalt, 'bridge'], [0.55, 'alpine', asphalt], [0.9, 'forest', asphalt], [1, 'coastal', asphalt]]);

// ---- the flat and the rolling loops
road('Station Avenue', 'station', 'prom', [[-60, 900], [80, 1300]], [[0.55, 'park', smooth], [1, 'oldtown', 'cobbles']]);
road('Seaside Promenade', 'prom', 'light', [[-300, 1770], [-650, 1790]], [[1, 'promenade', smooth]]);
road('Seaside Promenade', 'light', 'night', [[-1250, 1790], [-1540, 1680]], [[0.7, 'promenade', smooth], [1, 'nightquarter', 'cobbles']]);
road('Glass Road', 'prom', 'glass', [[400, 1740], [760, 1760], [1100, 1790]], [[0.43, 'promenade', smooth], [0.655, 'coastal', smooth, 'tunnel'], [1, 'undersea', smooth, 'glass']], { y: [[0.44, 4], [0.7, -11.5]] });
road('Glass Road', 'glass', 'fair', [[1850, 1770], [2200, 1660], [2480, 1470]], [[0.4, 'undersea', smooth, 'glass'], [0.66, 'coastal', smooth, 'tunnel'], [1, 'fair', smooth]], { y: [[0.36, -11.5], [0.68, 5]] });
road('Bay Road', 'fair', 'station', [[2380, 960], [1800, 760], [1200, 690], [600, 560]], [[0.2, 'fair', smooth], [0.62, 'coastal', asphalt], [1, 'park', smooth]], { y: [[0.3, 6], [0.6, 12]] });
road('East Shore', 'east', 'fair', [[3180, 150], [3080, 600], [2830, 950]], [[0.7, 'coastal', asphalt], [1, 'fair', smooth]], { y: [[0.4, 10]] });
road('Velodrome Lane', 'fair', 'track', [[2840, 1110]], [[1, 'fair', smooth]]);
road('Velodrome', 'track', 'track', [[3010, 850], [3085, 815], [3150, 850], [3165, 930], [3150, 1010], [3085, 1045], [3010, 1010]], [[1, 'velodrome', 'wood-boards']]);
road('Cypress Road', 'night', 'laven', [[-2050, 1250], [-2130, 850]], [[0.12, 'nightquarter', 'cobbles'], [0.6, 'olivegrove', asphalt], [1, 'lavender', asphalt]], { y: [[0.6, 22]] });
road('Vineyard Road', 'station', 'laven', [[-420, 520], [-900, 660], [-1400, 470]], [[0.2, 'park', smooth], [0.85, 'vineyard', asphalt], [1, 'lavender', asphalt]], { y: [[0.3, 30], [0.5, 18], [0.75, 44]] });
road('Sunflower Road', 'laven', 'works', [[-2350, 300], [-2900, 60], [-3060, -400], [-2860, -850]], [[0.35, 'lavender', asphalt], [0.8, 'sunflower', asphalt], [1, 'clockwork', 'wood-boards']], { y: [[0.25, 52], [0.5, 24], [0.7, 40]] });
road('Orchard Road', 'works', 'orch', [[-2250, -1380], [-1750, -1050], [-1350, -760]], [[0.2, 'clockwork', 'wood-boards'], [0.7, 'orchard', asphalt], [1, 'farmland', asphalt]], { y: [[0.35, 48], [0.65, 28]] });
road('Mill Road', 'orch', 'station', [[-620, -100], [-250, 220]], [[0.75, 'farmland', asphalt], [1, 'park', smooth]], { y: [[0.5, 22]] });
road('Mountain Road', 'station', 'foot', [[130, 250], [330, -100]], [[0.35, 'park', smooth], [1, 'forest', asphalt]]);

// ---- three doorways, each to an islet of its own with a loop. The road goes on in the same direction.
function doorway(id, from, name, turn, stem, x, z, biome, surface) {
  const A = N[from], c = Math.cos(turn), s = Math.sin(turn), P = (o, d, r) => [o[0] + c * d - s * r, o[1] + s * d + c * r];
  const [dx, dz] = P([A.x, A.z], stem, 0); node(id + 'In', dx, dz, A.y); node(id + 'Out', x, z, A.y); const [jx, jz] = P([x, z], 90, 0); node(id, jx, jz, A.y + 1, name);
  const near = { night: 'nightquarter', works: 'clockwork', fair: 'fair' }[from];
  road(name, from, id + 'In', [P([A.x, A.z], stem / 2, 0)], [[1, near, smooth]]);
  road(name, id + 'In', id + 'Out', [], [[1, biome, surface]], { door: true });
  road(name, id + 'Out', id, [P([x, z], 45, 0)], [[1, biome, surface]]);
  road(name, id, id, [[60, -70], [170, -130], [290, -90], [330, 20], [270, 120], [150, 110], [50, 60]].map(([d, r]) => P([jx, jz], d, r)), [[1, biome, surface]], { y: [[0.3, A.y + 7], [0.6, A.y + 2]] });
}
doorway('mush', 'night', 'Mushroom Isle', Math.PI * 0.87, 70, -3250, 2350, 'mushroom', 'hardpack');
doorway('chess', 'works', 'Chess Isle', -Math.PI * 0.8, 70, -3000, -2650, 'chessboard', smooth);
doorway('mirror', 'fair', 'Mirror Isle', Math.PI * 0.2, 70, 3000, 2650, 'mirrorfield', smooth);

// ---- the coast
const ring = (list) => new THREE.CatmullRomCurve3(list.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'centripetal').getSpacedPoints(160).slice(0, -1).map((p) => [p.x, p.z]);
const main = ring([[-1000, 1960], [-300, 1900], [350, 1880], [800, 1900], [985, 1800], [960, 1660], [1100, 1350], [1500, 1080], [1950, 1150], [2150, 1500], [2165, 1700], [2330, 1720], [2700, 1480], [3050, 1230], [3380, 950], [3330, 350], [3420, -300], [3400, -1100], [3450, -1900], [3000, -2650], [2200, -2900], [1300, -2800], [500, -2300], [-100, -1500], [-900, -1250], [-1700, -1750], [-2600, -1750], [-3150, -1300], [-3420, -400], [-3200, 350], [-2550, 900], [-2400, 1400], [-2150, 1850], [-1600, 1880]]);
const islet = (id) => { const e = edges.find((q) => q.name === N[id].place && q.a === id && q.b === id), p = e.pts, cx = p.reduce((m, q) => m + q[0], 0) / p.length, cz = p.reduce((m, q) => m + q[1], 0) / p.length, o = N[id + 'Out'], out = Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * 6.2832, r = 285 + 25 * Math.sin(i * 2.3); return [cx + Math.cos(a) * r, cz + Math.sin(a) * r]; }); void o; return ring(out); };
const land = [main, islet('mush'), islet('chess'), islet('mirror')];
const inside = (p, x, z) => { let hit = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [a, b] = p[i], [c, d] = p[j]; if ((b > z) !== (d > z) && x < ((c - a) * (z - b)) / (d - b) + a) hit = !hit; } return hit; };
const off = (p, x, z) => { let m = Infinity; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [a, b] = p[j], [c, d] = p[i], t = Math.max(0, Math.min(1, ((x - a) * (c - a) + (z - b) * (d - b)) / ((c - a) ** 2 + (d - b) ** 2))); m = Math.min(m, Math.hypot(a + (c - a) * t - x, b + (d - b) * t - z)); } return m; };

// ---- the ground between: held at the roads, the coast and a few peaks, and drawn smoothly from one to the other
const STEP = 50, X0 = -4300, Z0 = -3700, W = 172, H = 146, hold = new Map(), g = new Float64Array(W * H), key = (x, z) => Math.round((z - Z0) / STEP) * W + Math.round((x - X0) / STEP);
for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const x = X0 + i * STEP, z = Z0 + j * STEP, k = j * W + i, on = land.find((p) => inside(p, x, z)), d = Math.min(...land.map((p) => off(p, x, z))); if (!on) hold.set(k, -Math.min(24, 1 + d * 0.13)); else if (d < 30) hold.set(k, 1.2 + d * 0.05); g[k] = hold.get(k) ?? 10; }
const road2 = new Map(); for (const e of edges) if (!e.door) e.pts.forEach((p, i) => { const s = (e.len * i) / (e.pts.length - 1), b = e.spans.find(([to]) => s <= to + 0.5)?.[3]; if (b === 'bridge') return; const k = key(p[0], p[1]), r = road2.get(k) || [0, 0]; r[0] += p[2] + (b === 'tunnel' ? 9 : b === 'cave' ? 16 : 0); r[1]++; road2.set(k, r); });
for (const [k, [s, n]] of road2) hold.set(k, s / n);
for (const [x, z, y] of [[1330, -2200, N.top.y + 6], [1050, -2150, N.top.y + 60], [900, -2000, N.top.y + 20], [1960, -2050, N.sky.y - 85], [1990, -2170, N.sky.y - 95], [2010, -2300, N.sky.y - 120], [1950, -1800, N.sky.y - 150], [1880, -1500, N.sky.y - 230], [2480, -2450, N.sky.y - 100], [-1500, -1450, 70], [-1500, -100, 75], [-700, 1100, 40], [900, 200, 60], [2200, -200, 120]]) hold.set(key(x, z), y);
for (const [k, v] of hold) g[k] = v;
for (let pass = 0; pass < 1500; pass++) for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) { const k = j * W + i; if (!hold.has(k)) g[k] += 1.7 * ((g[k - 1] + g[k + 1] + g[k - W] + g[k + W]) / 4 - g[k]); }

const d = []; [...g].map((v) => Math.round(v * 5)).reduce((a, v) => { d.push(v - a); return v; }, 0);
const ids = Object.keys(N), out = {
  schema: 1, id: 'mirror', name: 'Mirror Island', kind: 'island', credit: '', dem: { x: X0, z: Z0, step: STEP, w: W, h: H, d }, nodes: ids.length,
  edges: edges.map((e) => [e.name, N[e.a].i, N[e.b].i, 52, 0, pack(e.pts), [], e.spans.map((s) => s.filter((v) => v !== undefined)), e.door ? 1 : 0]),
  buildings: [], green: [], water: [], trees: [], places: ids.filter((k) => N[k].place).map((k) => [N[k].place, Math.round(N[k].x), Math.round(N[k].z)]), land: land.map(pack),
  falls: [[edges.findIndex((e) => e.b === 'falls'), Math.round(edges.find((e) => e.b === 'falls').len - 4), 1]]
};
writeFileSync('public/cities/mirror.json', JSON.stringify(out));
const steep = (e) => Math.max(...e.pts.slice(1).map((p, i) => Math.abs(p[2] - e.pts[i][2]) / Math.hypot(p[0] - e.pts[i][0], p[1] - e.pts[i][1])));
for (const e of edges) if (!e.door) console.log(e.name.padEnd(18), e.a.padEnd(9), e.b.padEnd(9), Math.round(e.len) + ' m', 'steepest', (steep(e) * 100).toFixed(1) + '%');
console.log('all', Math.round(edges.filter((e) => !e.door).reduce((m, e) => m + e.len, 0)), 'm; climb', Math.round(climb), 'm to', Math.round(N.top.y), 'm; file', Math.round(JSON.stringify(out).length / 1024), 'KB');
