// What makes Mirror Island itself: its landmarks, what moves there, and the light each place has.
import * as THREE from 'three';
import { profileAt } from '../routes/virtualRoute.js';
import { PaintMaterial, canvasTexture, paintTime } from './paint.js';
import { cone, cylinder, sphere, torus } from './poly.js';
import { bake } from './scatter.js';
import { buildCreature } from './creatures.js';
import { buildReal, houseSites } from './isles.js';
import { beyondSites, buildBeyond } from './beyond.js';

// light: how bright; tint: multiplies the sky; fog: its colour (null: the sky's own); haze: how thick
const DAY = { light: 1, tint: 0xffffff, fog: null, haze: 1 };
const MOODS = {
  nightquarter: { light: 0.3, tint: 0x4a4f92, fog: 0x3a3a68, haze: 1.1, stars: 1 },
  undersea: { light: 0.62, tint: 0x3f9aa0, fog: 0x2f8f98, haze: 5 },
  mushroom: { light: 0.55, tint: 0xa088c0, fog: 0x8a7aa8, haze: 2 },
  mirrorfield: { light: 0.4, tint: 0x59607c, fog: 0x3a4056, haze: 1.8, stars: 1 },
  chessboard: { light: 0.95, tint: 0xf0e4e8, fog: 0xe6dcd8, haze: 1.6 },
  sakura: { light: 1.04, tint: 0xffeef2, fog: 0xf2dce2, haze: 1.2 }, sunflower: DAY, autumnforest: { light: 0.95, tint: 0xffdcb0, fog: 0xe0b888, haze: 1.5 }, snowforest: { light: 0.92, tint: 0xd4e4f4, fog: 0xd0deea, haze: 1.7 },
  giantroom: { light: 0.95, tint: 0xfff0d8, fog: 0xe8d8b8, haze: 0.22 }, staircarpet: { light: 0.95, tint: 0xfff0d8, fog: 0xe8d8b8, haze: 0.22 }, volcanic: { light: 0.96, tint: 0xffe4d0, fog: 0xc8a890, haze: 0.6 }, bookshelf: { light: 0.95, tint: 0xfff0d8, fog: 0xe8d8b8, haze: 0.22 }, crystal: { light: 0.5, tint: 0x6a8cb8, fog: 0x35486a, haze: 1.3, stars: 1 },
};
export const moodOf = (st) => (st.built === 'tunnel' || st.built === 'cave' ? DAY : MOODS[st.biomeId] || DAY);

const TAU = Math.PI * 2, CREAM = 0xf0e2c0, IRON = 0x2f6a62, GOLD = 0xe0b040, RED = 0xb8402b, INK = 0x26304a;
const M = (color, more = {}) => new PaintMaterial({ color, size: 1.6, ...more });
const lit = (color) => new THREE.MeshBasicMaterial({ color });
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
// Collects parts, then joins those of one material into one mesh.
export function kit() {
  const g = new THREE.Group(), add = (geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); g.add(m); return m; };
  return { add, done() { const out = new THREE.Group(); for (const { geometry, material } of bake(g)) { const m = new THREE.Mesh(geometry, material); m.castShadow = m.receiveShadow = true; out.add(m); } return out; } };
}
const clockFace = () => canvasTexture(256, 256, (x) => { x.fillStyle = '#b8402b'; x.fillRect(0, 0, 256, 256); x.fillStyle = '#f7ecd0'; x.beginPath(); x.arc(128, 128, 112, 0, 7); x.fill(); x.strokeStyle = '#26304a'; x.lineWidth = 9; x.stroke(); for (let i = 0; i < 12; i++) { const a = (i * TAU) / 12; x.beginPath(); x.moveTo(128 + Math.cos(a) * 82, 128 + Math.sin(a) * 82); x.lineTo(128 + Math.cos(a) * 100, 128 + Math.sin(a) * 100); x.stroke(); } x.lineWidth = 11; x.beginPath(); x.moveTo(128, 128); x.lineTo(128 - 44, 128 - 34); x.moveTo(128, 128); x.lineTo(128 + 58, 128 - 52); x.stroke(); });

// A train hall of iron and glass, its great fan window to the front (+z), between two clock towers.
function station() {
  const { add, done } = kit(), stone = M(CREAM), iron = M(IRON), glass = M(0x9cc8c4, { shine: 0.25, side: THREE.DoubleSide }), W = 14, L = 58;
  const roof = new THREE.CylinderGeometry(W, W, L, 40, 1, true, 0, Math.PI); roof.rotateZ(Math.PI / 2); roof.rotateY(Math.PI / 2); roof.scale(1, 0.85, 1); add(roof, glass, 0, 8, -L / 2);
  for (let i = 0; i <= 8; i++) { const r = new THREE.TorusGeometry(W + 0.1, 0.28, 6, 36, Math.PI); r.scale(1, 0.85, 1); add(r, iron, 0, 8, -(i * L) / 8); }
  for (const s of [1, -1]) { add(box(1, 8, L), stone, s * W, 4, -L / 2); for (let i = 0; i < 9; i++) add(box(0.5, 5, 3), M(0x6f9aa6), s * (W + 0.35), 4, -4 - i * 6.2); }
  add(box(W * 2 + 2, 8, 1.4), stone, 0, 4, 0); for (const x of [-8, -4, 0, 4, 8]) add(box(2.6, 5.6, 1.7), M(0x5a3a2e), x, 2.8, 0);
  const fan = new THREE.CircleGeometry(W - 0.4, 36, 0, Math.PI); fan.scale(1, 0.85, 1); add(fan, glass, 0, 8, 0.1); const back = fan.clone(); back.rotateY(Math.PI); add(back, glass, 0, 8, -L);
  for (let i = 1; i < 10; i++) { const a = (i / 10) * Math.PI, l = Math.hypot(Math.cos(a) * W, Math.sin(a) * W * 0.85) - 0.5; add(box(l, 0.24, 0.3), iron, (Math.cos(a) * W) / 2, 8 + (Math.sin(a) * W * 0.85) / 2, 0.25, 0, 0, Math.atan2(Math.sin(a) * 0.85, Math.cos(a))); }
  for (const k of [0.35, 0.68, 1]) { const r = new THREE.TorusGeometry((W - 0.2) * k, 0.22, 6, 36, Math.PI); r.scale(1, 0.85, 1); add(r, iron, 0, 8, 0.3); }
  for (const s of [1, -1]) { const x = s * (W + 4.5); add(box(7, 24, 7), stone, x, 12, -1); add(box(8, 0.8, 8), M(0xd8c090), x, 24, -1); add(box(8, 0.8, 8), M(0xd8c090), x, 15, -1); add(cone(5.6, 8, 4), M(0x5fa08c), x, 28.4, -1, 0, Math.PI / 4); add(sphere(0.7), M(GOLD, { shine: 0.4 }), x, 32.8, -1); const face = new THREE.CircleGeometry(2.6, 28); for (const [dx, dz, ry] of [[0, 3.56, 0], [s * 3.56, 0, (s * Math.PI) / 2], [0, -3.56, Math.PI]]) add(face, M(0xffffff, { map: clockFace(), amount: 0.2 }), x + dx, 19.6, -1 + dz, 0, ry); }
  add(box(W * 2 + 16, 3, L + 6), M(0xc2b08c), 0, -1.45, -L / 2 + 1); return done();
}
// Round it goes: the frame turns, the cabins hang.
function wheel() {
  const g = new THREE.Group(), R = 30, H = R + 5, a = kit(), b = kit(), n = 20, red = M(RED), iron = M(CREAM), cabins = [];
  for (const s of [1, -1]) { for (const x of [-13, 13]) { const len = Math.hypot(13, H); a.add(cylinder(0.45, 0.8, len, 9), red, x / 2, H / 2, s * 4.6, 0, 0, Math.atan2(x, H)); } a.add(box(34, 1, 3), M(0xc2b08c), 0, 0, s * 4.6); } a.add(cylinder(0.9, 0.9, 12, 14), M(GOLD, { shine: 0.4 }), 0, H, 0, Math.PI / 2);
  for (const s of [2.6, -2.6]) { for (const r of [R, R * 0.72]) b.add(new THREE.TorusGeometry(r, 0.28, 6, 60), iron, 0, 0, s); for (let i = 0; i < n; i++) b.add(cylinder(0.07, 0.07, R, 5), iron, (Math.cos((i / n) * TAU) * R) / 2, (Math.sin((i / n) * TAU) * R) / 2, s, 0, 0, (i / n) * TAU - Math.PI / 2); }
  const frame = b.done(); frame.position.y = H; g.add(a.done(), frame);
  const colours = [RED, 0x2f7a86, GOLD, 0x5a8a5a]; for (const c of colours) { const k = kit(); k.add(cylinder(1.5, 1.3, 1.5, 12), M(c), 0, -2.4, 0); k.add(cone(1.8, 1, 12), M(CREAM), 0, 0, 0); for (let i = 0; i < 4; i++) k.add(cylinder(0.06, 0.06, 1.8, 5), M(INK), Math.cos(i * 1.571) * 1.3, -1.1, Math.sin(i * 1.571) * 1.3); cabins.push(k.done()); }
  const hang = Array.from({ length: n }, (_, i) => { const c = cabins[i % 4].clone(); g.add(c); return c; });
  return { g, move(t) { const w = t * 0.055; frame.rotation.z = w; hang.forEach((c, i) => { const u = w + (i / n) * TAU; c.position.set(Math.cos(u) * R, H + Math.sin(u) * R, 0); }); } };
}
function lighthouse() {
  const { add, done } = kit(), H = 24; for (let i = 0; i < 6; i++) { const r = (k) => 3.4 - k * 0.28; add(cylinder(r(i + 1), r(i), H / 6, 24), M(i % 2 ? RED : CREAM), 0, 2 + (i + 0.5) * (H / 6), 0); }
  add(cylinder(6, 7, 3, 20), M(0x9a8f8a), 0, 0.5, 0); add(cylinder(2.8, 2.6, 0.5, 20), M(INK), 0, H + 2.2, 0); add(cylinder(1.4, 1.4, 2.4, 14), lit(0xffeab0), 0, H + 3.6, 0); for (let i = 0; i < 8; i++) add(cylinder(0.07, 0.07, 2.6, 5), M(INK), Math.cos(i * 0.785) * 1.7, H + 3.7, Math.sin(i * 0.785) * 1.7); add(cone(2.3, 2, 20), M(RED), 0, H + 6, 0); add(sphere(0.35), M(GOLD), 0, H + 7.2, 0); return done();
}
function observatory() {
  const { add, done } = kit(), stone = M(CREAM), copper = M(0x5fa08c, { shine: 0.25 }); add(cylinder(11, 12.5, 5, 32), M(0xb8a894), 0, 0, 0); add(cylinder(9, 9, 8, 32), stone, 0, 6, 0); add(cylinder(9.7, 9.7, 0.7, 32), M(0xd8c090), 0, 10.2, 0);
  add(new THREE.SphereGeometry(9, 36, 16, 0, TAU, 0, Math.PI / 2), copper, 0, 10.4, 0); for (let i = 0; i < 12; i++) { const r = new THREE.TorusGeometry(9.05, 0.12, 5, 16, Math.PI / 2); add(r, M(IRON), 0, 10.4, 0, 0, i * 0.5236); add(box(1.1, 3.4, 0.4), M(0x4f6f7d), Math.sin(i * 0.5236) * 9, 6.4, Math.cos(i * 0.5236) * 9, 0, i * 0.5236); }
  add(box(2.6, 9.4, 1), M(INK), 0, 14.6, 6.6, -0.75); add(cylinder(0.9, 1.1, 9, 16), M(GOLD, { shine: 0.5 }), 0, 18.4, 8, 0.75); add(cylinder(1.25, 1.25, 0.8, 16), M(INK), 0, 21.6, 11, 0.75);
  add(box(3, 4, 2), stone, 0, 4.2, 9.4); add(box(1.7, 3, 0.3), M(0x6a4632), 0, 4, 10.5); return done();
}
function cog(R, colour, spokes = 6) {
  const { add, done } = kit(), m = M(colour, { shine: 0.35, local: true }), n = Math.round(R * 3.4), D = 0.9; add(new THREE.TorusGeometry(R * 0.86, R * 0.1, 4, 48), m, 0, 0, 0); add(cylinder(R * 0.2, R * 0.2, D * 1.6, 20), m, 0, 0, 0, Math.PI / 2);
  for (let i = 0; i < spokes; i++) add(box(R * 0.75, R * 0.12, D * 0.6), m, Math.cos((i / spokes) * TAU) * R * 0.48, Math.sin((i / spokes) * TAU) * R * 0.48, 0, 0, 0, (i / spokes) * TAU); for (let i = 0; i < n; i++) { const a = (i / n) * TAU; add(box(R * 0.14, (R * 2.6) / n, D), m, Math.cos(a) * R, Math.sin(a) * R, 0, 0, 0, a); } return done();
}
function works() { // a brick hall with a clock, chimneys and a saw-tooth roof
  const { add, done } = kit(), brick = M(0xb8664a), W = 40, D = 18; add(box(W, 11, D), brick, 0, 5.5, 0); for (let i = 0; i < 5; i++) { const s = new THREE.Shape([[0, 0], [8, 0], [0, 4.5]].map(([x, y]) => new THREE.Vector2(x, y))); add(new THREE.ExtrudeGeometry(s, { depth: D, bevelEnabled: false }), M(0x5f7f86), -W / 2 + i * 8, 11, -D / 2); }
  for (let i = 0; i < 6; i++) if (i !== 2 && i !== 3) { add(new THREE.CircleGeometry(1.5, 18, 0, Math.PI), M(0xf0c060), -16.6 + i * 6.6, 6.5, D / 2 + 0.06); add(box(3, 4, 0.1), M(0xf0c060), -16.6 + i * 6.6, 4.5, D / 2 + 0.05); }
  add(box(9, 19, 4), brick, 0, 9.5, D / 2); add(box(10, 0.8, 5), M(CREAM), 0, 19, D / 2); add(cone(6.6, 5, 4), M(0x5fa08c), 0, 21.9, D / 2, 0, Math.PI / 4); add(new THREE.CircleGeometry(3.2, 30), M(0xffffff, { map: clockFace(), amount: 0.2 }), 0, 14, D / 2 + 2.1); add(box(4, 5.5, 0.3), M(0x4a3228), 0, 2.7, D / 2 + 2.1);
  for (const x of [-15, 15]) { add(cylinder(1.1, 1.7, 24, 16), brick, x, 12, -D / 2 - 2); add(cylinder(1.5, 1.3, 1, 16), M(CREAM), x, 24, -D / 2 - 2); } add(box(W + 4, 3, D + 8), M(0xa8947a), 0, -1.45, 0); return done();
}
function airship() {
  const { add, done } = kit(), skin = M(0xe8d2a0, { local: true, size: 3 }), body = new THREE.SphereGeometry(1, 36, 20); body.scale(26, 7, 7); add(body, skin); for (let i = 0; i < 12; i++) { const r = new THREE.TorusGeometry(1, 0.012, 4, 44, Math.PI); r.scale(26.05, 7.05, 1); add(r, M(RED), 0, 0, 0, (i * TAU) / 12); }
  add(box(13, 2.4, 2.6), M(0x7a4f32), 1, -8, 0); add(box(12, 0.9, 2.7), lit(0xffe2a0), 1, -7.7, 0); for (const [x, z] of [[-4, 1], [-4, -1], [6, 1], [6, -1]]) add(cylinder(0.06, 0.06, 3, 5), M(INK), x, -6.2, z); for (let i = 0; i < 4; i++) { const a = (i * TAU) / 4, f = new THREE.Shape([[0, 0], [-7, 0], [-8, 6], [-4, 5]].map(([x, y]) => new THREE.Vector2(x, y))); add(new THREE.ExtrudeGeometry(f, { depth: 0.3, bevelEnabled: false }), M(RED), -17, 0, 0, a).translateY(3); } return done();
}
function mast() { const { add, done } = kit(); for (const [x, z] of [[2, 2], [2, -2], [-2, 2], [-2, -2]]) add(cylinder(0.18, 0.3, 30, 6), M(IRON), x * 0.7, 15, z * 0.7, z * -0.035, 0, x * 0.035); for (let i = 1; i < 9; i++) add(box(3.6 - i * 0.18, 0.2, 3.6 - i * 0.18), M(IRON), 0, i * 3.4, 0); add(cylinder(2.6, 2.2, 0.5, 14), M(CREAM), 0, 30, 0); add(sphere(0.5), M(GOLD), 0, 31, 0); return done(); }
// Banked boards round the track, a green in the middle, and flags.
function stands(track, ground, skip) {
  const n = track.length - 1, pos = [], col = [], index = [], cols = [[0.86, 0.72, 0.5], [0.72, 0.25, 0.17], [0.93, 0.86, 0.7], [0.72, 0.25, 0.17], [0.86, 0.72, 0.5]].map((c) => c.map((v) => v * 0.85));
  const cx = track.reduce((m, p) => m + p[0], 0) / track.length, cz = track.reduce((m, p) => m + p[1], 0) / track.length, step = [[2.7, 0.05], [3.6, 0.9], [3.7, 1.7], [6.4, 2.9], [9.2, 4.6], [12, 6.4], [12.1, -2]];
  track.forEach(([x, z, y], i) => { const a = track[(i + n - 1) % n], b = track[(i + 1) % n], h = Math.atan2(b[1] - a[1], b[0] - a[0]); let nx = -Math.sin(h), nz = Math.cos(h); if ((x - cx) * nx + (z - cz) * nz < 0) { nx = -nx; nz = -nz; } step.forEach(([o, u], k) => { pos.push(x + nx * o, y + u, z + nz * o); col.push(...cols[Math.min(4, k)]); }); if (i && !skip(x, z)) for (let k = 1; k < step.length; k++) { const q = i * step.length + k, p = q - step.length; index.push(p - 1, q - 1, p, p, q - 1, q); } });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(index); g.computeVertexNormals(); const m = new THREE.Mesh(g, new PaintMaterial({ vertexColors: true, side: THREE.DoubleSide, size: 1.2 })); m.castShadow = m.receiveShadow = true; return m;
}

// clear: circles where nothing else may grow, for the scenery. Known before anything is built.
export function sites(city) {
  if (city.raw.real) return { clear: houseSites(city) };
  const P = Object.fromEntries(city.places.map((p) => [p.key || p.name, p])), at = (k, dx, dz) => ({ x: P[k].x + dx, z: P[k].z + dz });
  const track = city.edges.find((e) => e.a === e.b && e.spans[0][1] === 'velodrome'), mid = track.pts.reduce((m, p) => ({ x: m.x + p[0] / track.pts.length, z: m.z + p[1] / track.pts.length }), { x: 0, z: 0 });
  const s = {
    station: { ...at('Grand Station', 28, 32), turn: 3.75, r: 0 }, wheel: { ...at('World’s Fair', -85, -150), turn: 0.5, r: 40 }, lighthouse: { ...at('Lighthouse', 8, 62), turn: 0, r: 14 }, observatory: { ...at('Observatory', -34, -38), turn: 0.75, r: 20 },
    works: { ...at('Clockwork Works', 92, 34), turn: -0.9, r: 34 }, mast: { ...at('Clockwork Works', -70, 60), turn: 0, r: 12 }, track: { ...mid, r: 0 }
  };
  s.clear = [...['wheel', 'lighthouse', 'observatory', 'works', 'mast'].map((k) => s[k]), { x: s.station.x + 16, z: s.station.z + 23, r: 40 }, { ...at('Grand Station', 0, 0), r: 17 }, ...track.pts.filter((_, i) => i % 3 === 0).map(([x, z]) => ({ x, z, r: 16 }))];
  s.clear.push(...beyondSites());
  s.points = track.pts; s.lane = P.Velodrome; return s;
}

export function buildIsland(scene, city, whole, ground, runs, spot, colour) {
  if (city.raw.real) return buildReal(city, whole, ground, colour);
  const group = new THREE.Group(), moving = [], y = (p) => ground.heightAt(p.x, p.z) ?? 0;
  const put = (o, p, up = 0, turn = p.turn || 0) => { o.position.set(p.x, y(p) + up, p.z); o.rotation.y = turn; group.add(o); return o; }, attempt = (f) => { try { f(); } catch (e) { console.warn('Left out of the island:', e.message); } };
  attempt(() => { const s = put(station(), spot.station); s.position.y = city.nodes[0].at[2] - 0.1; });
  attempt(() => { const w = wheel(); put(w.g, spot.wheel); moving.push(w.move); });
  attempt(() => put(lighthouse(), spot.lighthouse, -0.5)); attempt(() => put(observatory(), spot.observatory)); attempt(() => put(works(), spot.works));
  attempt(() => { put(mast(), spot.mast); const a = put(airship(), spot.mast, 33); moving.push((t) => { a.position.x = spot.mast.x + 27; a.position.y = y(spot.mast) + 33 + Math.sin(t * 0.4) * 0.7; a.rotation.z = Math.sin(t * 0.31) * 0.02; }); });
  attempt(() => group.add(stands(spot.points, ground, (x, z) => Math.hypot(x - spot.lane.x, z - spot.lane.z) < 26)));
  // the road runs between great wheels on the way into the works
  attempt(() => { const pts = whole.points.filter((p) => p.biomeId === 'clockwork'); let last = -99, k = 0; for (const p of pts) { if (p.s - last < 34 || Math.hypot(p.x - spot.works.x, p.z - spot.works.z) < 46 || Math.hypot(p.x - city.places.find((q) => q.key === 'Clockwork Works').x, p.z - city.places.find((q) => q.key === 'Clockwork Works').z) < 24) continue; last = p.s; for (const s of [1, -1]) { const R = 4.5 + ((k * 7) % 4) * 1.3, c = cog(R, [0xc99a3c, 0xb07a4a, 0x8a9a94][k % 3], 5 + (k % 3)), o = 7.5 + (k % 2) * 2, x = p.x - Math.sin(p.heading) * o * s, z = p.z + Math.cos(p.heading) * o * s, h = new THREE.Group(); if (ground.roadDistance(x, z) < 6) continue; h.position.set(x, (ground.heightAt(x, z) ?? p.y) + R * 0.55, z); h.rotation.y = -p.heading; h.add(c); group.add(h); const v = (s * 1.6) / R; moving.push((t) => { c.rotation.z = t * v; }); k++; } } });
  attempt(() => { for (let i = 0; i < 5; i++) { const b = buildCreature('balloon', i), a = i * 1.3 + 0.4, x = spot.wheel.x + Math.cos(a) * (90 + i * 26), z = spot.wheel.z + Math.sin(a) * (70 + i * 22), h = 42 + ((i * 17) % 40); b.group.scale.setScalar(1.7); group.add(b.group); moving.push((t, dt) => { b.group.position.set(x + Math.sin(t * 0.05 + i) * 14, h + Math.sin(t * 0.2 + i * 2) * 3, z + Math.cos(t * 0.04 + i) * 14); b.update(dt, 0, t); }); } });
  // the cave railway: a little train that runs to and fro beside the road
  attempt(() => {
    const cave = runs.find((r) => r.kind === 'cave'), a = cave.from + 34, b = cave.to - 34, at = (s, o, u) => { const p = profileAt(whole, s); return [p.x - Math.sin(p.heading) * o, p.y + u, p.z + Math.cos(p.heading) * o, p]; }, OFF = 5.7, n = Math.round((b - a) / 2), iron = new PaintMaterial({ color: 0x8a8f98, size: 0.5 }), ties = new THREE.InstancedMesh(box(0.28, 0.14, 2), M(0x5a4030, { size: 0.6 }), n + 1), o = new THREE.Object3D();
    for (const g of [-0.62, 0.62]) { const c = new THREE.CatmullRomCurve3(Array.from({ length: n + 1 }, (_, i) => new THREE.Vector3(...at(a + ((b - a) * i) / n, OFF + g, 0.24).slice(0, 3)))); group.add(new THREE.Mesh(new THREE.TubeGeometry(c, n, 0.06, 5), iron)); }
    for (let i = 0; i <= n; i++) { const [x, yy, z, p] = at(a + ((b - a) * i) / n, OFF, 0.1); o.position.set(x, yy, z); o.rotation.set(0, -p.heading, 0); o.updateMatrix(); ties.setMatrixAt(i, o.matrix); } ties.frustumCulled = false; group.add(ties);
    const t = buildCreature('train'), room = b - a - 34, lap = 2 * (room / 5 + 8); t.group.scale.setScalar(0.8); group.add(t.group); let was = 0;
    moving.push((time, dt) => { const u = time % lap, half = lap / 2, w = u % half, f = Math.min(1, w / (half - 8)), e = f * f * (3 - 2 * f), s = u < half ? e : 1 - e, d = a + 22 + room * s, [x, yy, z, p] = at(d, OFF, 0.3); t.group.position.set(x, yy, z); t.group.rotation.set(0, -p.heading, Math.atan(p.gradient)); t.update(dt, dt ? (d - was) / dt : 0, time); was = d; });
  });
  // the bay: a whale going round, and shoals of fish
  attempt(() => {
    const sea = runs.filter((r) => r.kind === 'glass').map((r) => [profileAt(whole, r.from + 60), profileAt(whole, (r.from + r.to) / 2), profileAt(whole, r.to - 60)])[0], c = sea[1], whale = buildCreature('whale'); group.add(whale.group);
    moving.push((t, dt) => { const a = t * 0.045, rx = 210, rz = 34; whale.group.position.set(c.x + Math.cos(a) * rx, -5.5 + Math.sin(a * 3), c.z + Math.sin(a) * rz); whale.group.rotation.set(0, Math.atan2(-Math.cos(a) * rz, -Math.sin(a) * rx), 0); whale.update(dt, 2, t); });
    const body = new THREE.SphereGeometry(0.4, 9, 6); body.scale(1.5, 0.7, 0.35); const N = 26, o = new THREE.Object3D();
    for (let k = 0; k < 6; k++) { const m = new THREE.InstancedMesh(body, M([0xf0a040, 0xe8e0c8, 0xd8503a][k % 3], { local: true }), N), p = sea[k % 3], side = k < 3 ? 1 : -1; m.frustumCulled = false; group.add(m); moving.push((t) => { for (let i = 0; i < N; i++) { const a = t * 0.22 * side + k * 2 + i * 0.11, r = 11 + ((i * 7) % 5) * 0.8; o.position.set(p.x + Math.cos(a) * r * 2.2, -8.5 + ((i * 13) % 7) * 0.45 + Math.sin(t + i) * 0.3, p.z + side * 21 + Math.sin(a) * r); o.rotation.set(0, -a - (side * Math.PI) / 2, Math.sin(t * 6 + i) * 0.06); o.updateMatrix(); m.setMatrixAt(i, o.matrix); } m.instanceMatrix.needsUpdate = true; }); }
  });
  const beyond = buildBeyond(whole, ground); group.add(beyond.group);
  // stars, for where it is evening
  const N = 700, sky = new Float32Array(N * 3); for (let i = 0; i < N; i++) { const a = Math.random() * TAU, e = 0.12 + Math.random() * 1.3; sky.set([Math.cos(a) * Math.cos(e) * 3000, Math.sin(e) * 3000, Math.sin(a) * Math.cos(e) * 3000], i * 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(sky, 3)); const stars = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xfff2d0, size: 2.4, sizeAttenuation: false, fog: false, transparent: true, opacity: 0, depthWrite: false })); stars.frustumCulled = false; group.add(stars);
  return { group, update(st, dt) { const want = moodOf(st).stars || 0; stars.material.opacity += (want - stars.material.opacity) * Math.min(1, dt / 1.6); stars.visible = stars.material.opacity > 0.01; stars.position.set(st.x, 0, st.z); for (const f of moving) f(paintTime.value, dt); beyond.update(st, dt); } };
}
