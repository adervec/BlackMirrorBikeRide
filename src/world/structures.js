// Bridges, tunnels, caves, waterfalls and doorways: everything the ground, which
// has one height per place, cannot be. A stretch of road says what it is built as
// (segment.built: 'bridge' | 'tunnel' | 'cave'); a segment with `jump` starts at
// the far side of a doorway; a waterfall is a landmark.
import * as THREE from 'three';
import { profileAt } from '../routes/virtualRoute.js';
import { PaintMaterial, canvasTexture, paintTime } from './paint.js';

const ROAD = 2.6, LAMP_M = 18;
export const LIFT = { tunnel: 8.8, cave: 13 };        // how far the hill's top is above the road inside
const rnd = (n) => { const x = Math.sin(n * 91.7 + 3.1) * 43758.5453; return x - Math.floor(x); };

// Runs of one kind along the course: [{ kind, from, to }] in metres.
export function builtRuns(profile) {
  const out = []; let run = null;
  for (const [i, p] of profile.points.entries()) {
    if (p.built && run?.kind === p.built && !p.gap) run.to = p.s;
    else { run = p.built ? { kind: p.built, from: profile.points[i - 1] && !p.gap ? profile.points[i - 1].s : p.s, to: p.s } : null; if (run) out.push(run); }
  }
  return out;
}

// How wide and high it is inside at s, or null out of doors.
// over: this kind of road has a hill on top, and so a mouth at each end
export const covered = (r) => LIFT[r.kind] > 0;
export function roomAt(runs, s) {
  const r = runs.find((x) => x.kind !== 'bridge' && s >= x.from && s <= x.to); if (!r) return null;
  if (r.kind !== 'cave') return { half: 4.6, top: 6.2, kind: r.kind, deep: Math.min(s - r.from, r.to - s) };
  const deep = Math.min(s - r.from, r.to - s), k = Math.min(1, deep / 28); return { half: 5 + 3.4 * k * k * (3 - 2 * k), top: 6.2 + 3.4 * k, kind: 'cave', deep };
}
// The inside, from one edge of the road over the top to the other: [out, up].
function crossSection(room, s, whole = true) {
  const { half, top, kind } = room, wall = kind === 'cave' ? 1 : 1.6, out = [[half, 0.1], [half, wall]], n = 12, rough = kind === 'cave' ? Math.min(1, room.deep / 6) : 0;
  for (let i = 1; i < n; i++) { const a = (i / n) * Math.PI, k = 1 + rough * 0.16 * (rnd(i * 7.3 + Math.round(s / 4) * 1.9) - 0.55); out.push([Math.cos(a) * half * k, wall + Math.sin(a) * (top - wall) * k]); }
  out.push([-half, wall], [-half, 0.1]); return whole ? [[ROAD, 0.03], ...out, [-ROAD, 0.03]] : out;
}

// Light painted on by hand, since the sun stops at the mouth: daylight near it, then a pool under each lamp.
export function lightAt(runs, s) {
  const room = roomAt(runs, s); if (!room) return null; if (room.kind === 'glass') return [0.66, 0.92, 0.94];
  const day = Math.exp(-room.deep / 11), d = Math.abs((((s % LAMP_M) + LAMP_M) % LAMP_M) - LAMP_M / 2), pool = Math.exp(-((d / 5.5) ** 2));
  const [warm, base] = room.kind === 'tunnel' ? [[1.05, 0.78, 0.42], [0.2, 0.17, 0.2]] : [[0.36, 0.74, 0.72], [0.17, 0.19, 0.3]];
  return base.map((b, i) => Math.min(1.1, b + day * 0.85 + pool * warm[i] * 0.75));
}

const frame = (st) => ({ f: [Math.cos(st.heading), Math.sin(st.heading)], l: [-Math.sin(st.heading), Math.cos(st.heading)] });
const place = (st, a, b, y) => { const { f, l } = frame(st); return [st.x + f[0] * a + l[0] * b, st.y + y, st.z + f[1] * a + l[1] * b]; };

// Rows of points joined into a surface. colours: one [r, g, b] a row.
function skin(rows, colours, mat) {
  const w = rows[0].length, pos = [], col = [], index = [];
  rows.forEach((row, i) => row.forEach((p, k) => { pos.push(...p); col.push(...(Array.isArray(colours[i][0]) ? colours[i][k] : colours[i])); if (i && k) { const a = i * w + k; index.push(a - w - 1, a - 1, a - w, a - w, a - 1, a); } }));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(index); g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; return m;
}
const steps = (from, to, step) => { const n = Math.max(1, Math.round((to - from) / step)); return Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n); };
const many = (geo, mat, spots) => { const m = new THREE.InstancedMesh(geo, mat, Math.max(1, spots.length)); m.count = spots.length; const o = new THREE.Object3D(); spots.forEach((s, i) => { o.position.set(...s.at); o.rotation.set(...(s.turn || [0, 0, 0])); o.scale.set(...(s.size || [1, 1, 1])); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }); m.frustumCulled = false; return m; };

function shell(profile, run, runs, group) {
  const cave = run.kind === 'cave', mat = new PaintMaterial({ vertexColors: true, side: THREE.DoubleSide, size: cave ? 2.4 : 1.2, amount: cave ? 1 : 0.7 });
  const at = steps(run.from, run.to, cave ? 4 : 3), stone = cave ? [0.62, 0.56, 0.6] : [0.8, 0.7, 0.58];
  const rows = [], colours = [];
  for (const s of at) {
    const st = profileAt(profile, Math.min(s, run.to - 0.001)), room = roomAt(runs, s), light = lightAt(runs, s);
    rows.push(crossSection(room, s).map(([b, y]) => place(st, 0, b, y))); colours.push(light.map((v, i) => v * stone[i]));
  }
  group.add(skin(rows, colours, mat));
  const glow = [], hang = [], bracket = [];
  for (let s = Math.ceil(run.from / LAMP_M) * LAMP_M - LAMP_M / 2; s < run.to - 3; s += LAMP_M) {
    if (s < run.from + 3) continue; const st = profileAt(profile, s), room = roomAt(runs, s);
    if (!cave) { glow.push({ at: place(st, 0, 0, room.top - 0.75) }); bracket.push({ at: place(st, 0, 0, room.top - 0.3) }); }
    else for (let i = 0; i < 9; i++) { const side = i % 2 ? 1 : -1, r = rnd(s + i); glow.push({ at: place(st, (rnd(s * 3 + i) - 0.5) * 5, side * (room.half - 0.5 - r * 0.6), 0.05 + r * 0.3), turn: [side * -(0.25 + r * 0.4), 0, (r - 0.5) * 0.9], size: [0.5 + r * 0.6, 0.6 + r * 1.9, 0.5 + r * 0.6] }); }
  }
  if (cave) for (let s = run.from + 6; s < run.to - 6; s += 1.7) { const st = profileAt(profile, s), room = roomAt(runs, s), b = (rnd(s) - 0.5) * 1.5 * room.half, r = rnd(s * 2.3), h = 0.6 + r * 1.7; hang.push({ at: place(st, 0, b, room.top * Math.sqrt(Math.max(0.1, 1 - (b / room.half) ** 2)) - h * 0.42), size: [0.5 + r * 0.5, h, 0.5 + r * 0.5] }); }
  if (cave) {
    const crystal = new THREE.ConeGeometry(0.3, 1.2, 5); crystal.translate(0, 0.55, 0); group.add(many(crystal, new THREE.MeshBasicMaterial({ color: 0x8ff0dc }), glow));
    const fang = new THREE.ConeGeometry(0.34, 1, 7); fang.rotateX(Math.PI); group.add(many(fang, new PaintMaterial({ color: 0x4e4a5c, size: 1 }), hang));
  } else {
    group.add(many(new THREE.SphereGeometry(0.24, 12, 9), new THREE.MeshBasicMaterial({ color: 0xffe2a0 }), glow));
    group.add(many(new THREE.CylinderGeometry(0.05, 0.16, 0.6, 7), new PaintMaterial({ color: 0x2c3a44 }), bracket));
  }
  for (const [s, dir] of [[run.from, 1], [run.to, -1]]) mouth(profile, s, dir, run.kind, runs, group);
}

// A tunnel of glass on the bed of the sea: panes, iron ribs and a stone kerb.
function glazed(profile, run, group) {
  const at = steps(run.from, run.to, 4), room = { half: 4.6, top: 6.2, kind: 'glass', deep: 9 }, st = (s) => profileAt(profile, Math.min(s, run.to - 0.001)), shape = crossSection(room, 0, false);
  const pane = skin(at.map((s) => shape.map(([b, y]) => place(st(s), 0, b, y))), at.map(() => [1, 1, 1]), new THREE.MeshBasicMaterial({ color: 0xbff0ec, transparent: true, opacity: 0.13, side: THREE.DoubleSide, depthWrite: false })); pane.castShadow = false; group.add(pane);
  const stone = new PaintMaterial({ vertexColors: true, side: THREE.DoubleSide, size: 1.2 }), iron = new PaintMaterial({ vertexColors: true, side: THREE.DoubleSide, size: 0.8 });
  for (const s of [1, -1]) group.add(skin(at.map((d) => [[ROAD * s, 0.03], [ROAD * s, 0.25], [4.7 * s, 0.25], [4.9 * s, -1.2]].map(([b, y]) => place(st(d), 0, b, y))), at.map(() => [0.72, 0.74, 0.66]), stone));
  const pos = [], col = [], index = [], q = shape.map(([b, y]) => [b * 1.03, y * 1.02]);
  for (const d of steps(run.from, run.to, 6)) { const o = st(d), k = pos.length / 3; for (const a of [-0.14, 0.14]) for (const [b, y] of q) pos.push(...place(o, a, b, y)); for (const a of [-0.14, 0.14]) for (const [b, y] of shape) pos.push(...place(o, a, b * 0.97, y * 0.97)); const n = shape.length; for (let i = 0; i < n * 4; i++) col.push(0.2, 0.44, 0.4); for (const [u, v] of [[0, n], [2 * n, 3 * n], [0, 2 * n], [n, 3 * n]]) for (let i = 1; i < n; i++) index.push(k + u + i - 1, k + u + i, k + v + i - 1, k + u + i, k + v + i, k + v + i - 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(index); g.computeVertexNormals(); group.add(new THREE.Mesh(g, iron));
  for (const [b, y] of [[0, 6.25], [3.9, 3.8], [-3.9, 3.8]]) group.add(skin(at.map((s) => [[0.07, 0], [0, 0.09], [-0.07, 0], [0, -0.09], [0.07, 0]].map(([u, v]) => place(st(s), 0, b + u, y + v))), at.map(() => [0.2, 0.44, 0.4]), iron));
}

// The front of a tunnel, and the rock round the mouth of a cave.
function mouth(profile, s, dir, kind, runs, group) {
  const st = profileAt(profile, s), g = new THREE.Group(), hole = crossSection({ ...roomAt(runs, s), deep: 0 }, s, false), H = LIFT[kind] + 1;
  g.position.set(st.x, st.y, st.z); g.rotation.y = -st.heading;
  const cave = kind === 'cave', wall = new THREE.Shape();
  const edge = cave ? Array.from({ length: 25 }, (_, i) => { const a = (i / 24) * Math.PI, k = 1 + 0.14 * (rnd(i + s) - 0.5); return [Math.cos(a) * 19 * k, Math.max(0, Math.sin(a)) ** 0.7 * (H + 1.5) * k]; }) : [[19, H - 5], [11, H - 0.6], [6.4, H - 0.6], [6.4, H + 0.5], [0, H + 2], [-6.4, H + 0.5], [-6.4, H - 0.6], [-11, H - 0.6], [-19, H - 5]];
  wall.moveTo(19, -4); for (const [b, y] of edge) wall.lineTo(b, y); wall.lineTo(-19, -4);
  wall.holes.push(new THREE.Path([[hole[0][0], -4], ...hole.slice(1, -1), [hole.at(-1)[0], -4]].map(([b, y]) => new THREE.Vector2(b, y))));
  const depth = cave ? 2.6 : 1.3, geo = new THREE.ExtrudeGeometry(wall, { depth, bevelEnabled: false }); geo.translate(0, 0, -depth / 2); geo.rotateY(Math.PI / 2);
  const face = new THREE.Mesh(geo, new PaintMaterial({ color: cave ? 0x7d7480 : 0xb9a68c, size: cave ? 3 : 1.4 })); face.castShadow = face.receiveShadow = true; g.add(face);
  if (cave) {
    const rocks = []; for (let i = 0; i < 30; i++) { const a = (i / 29) * Math.PI, r = rnd(i * 3 + s), out = 1.2 + r * 2.4; rocks.push({ at: [-dir * (1 + r), Math.max(0.2, Math.sin(a) * (7.4 + out)), Math.cos(a) * (6 + out)], turn: [r * 6, r * 9, r * 4], size: [1 + r * 1.3, 0.9 + rnd(i) * 1.4, 1 + rnd(i * 5) * 1.5] }); }
    const m = many(new THREE.IcosahedronGeometry(1, 1), new PaintMaterial({ color: 0x6d6674, size: 2 }), rocks); m.castShadow = true; g.add(m);
  } else {
    // a ring of cut stones round the arch, and a keystone
    const ring = hole.slice(1, -1).map(([b, y], i, all) => { const n = all[Math.min(all.length - 1, i + 1)], p = all[Math.max(0, i - 1)], turn = Math.atan2(n[1] - p[1], n[0] - p[0]); return { at: [-dir * 0.75, y + Math.sin(turn - Math.PI / 2) * 0.42, b + Math.cos(turn - Math.PI / 2) * 0.42], turn: [-turn, 0, 0], size: [1, i % 2 ? 1.1 : 0.85, 1] }; });
    const stones = many(new THREE.BoxGeometry(0.42, 0.85, 1.18), new PaintMaterial({ color: 0xe3cfa2, size: 0.8 }), ring); stones.castShadow = true; g.add(stones);
    const key = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.7, 1), new PaintMaterial({ color: 0xb8402b, size: 0.8 })); key.position.set(-dir * 0.8, 6.9, 0); g.add(key);
    for (const side of [1, -1]) { const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.26, 12, 9), new THREE.MeshBasicMaterial({ color: 0xffe2a0 })), arm = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 0.1), new PaintMaterial({ color: 0x2c3a44 })); lamp.position.set(-dir * 1.25, 4, side * 5.9); arm.position.set(-dir * 0.9, 3.8, side * 5.9); g.add(lamp, arm); }
  }
  group.add(g);
}

// Earth over a mouth, where the ground's own squares have been left out (terrain.js).
export function mouthPatches(profile, runs, heightAt) {
  const out = [];
  for (const run of runs) if (covered(run)) for (const [s, dir] of [[run.from, 1], [run.to, -1]]) {
    const st = profileAt(profile, s), up = LIFT[run.kind];
    const front = [-15, -7, 0.1].map((a) => [-19, -7, 0, 7, 19].map((b) => place(st, a * dir, b, -0.3 + st.gradient * a * dir)));
    const roof = [0.2, 5, 10, 15, 20].map((a) => { const top = (b) => { const [x, , z] = place(st, a * dir, b, 0); return Math.max((heightAt(x, z) ?? st.y) - st.y, up + st.gradient * a * dir - Math.max(0, Math.abs(b) - 9) * 0.35); }; return [[-19.5, -4], ...[-19.5, -13, -6.5, 0, 6.5, 13, 19.5].map((b) => [b, top(b)]), [19.5, -4]].map(([b, y]) => place(st, a * dir, b, y)); });
    out.push(...[front, roof].map((rows) => ({ rows, s, flip: dir < 0 })));
  }
  return out;
}

function bridge(profile, run, ground, group) {
  const stone = new PaintMaterial({ color: 0xcdb48a, size: 1.6 }), iron = new PaintMaterial({ color: 0x2f6a62, size: 0.8 }), at = steps(run.from, run.to, 4), sts = at.map((s) => profileAt(profile, Math.min(s, run.to - 0.001)));
  const deck = new PaintMaterial({ vertexColors: true, side: THREE.DoubleSide, size: 1.6 }), cream = [0.8, 0.68, 0.48], green = [0.14, 0.34, 0.31];
  group.add(skin(sts.map((st) => [[2.55, 0.04], [2.75, 0.18], [3.5, 0.18], [3.5, -0.75], [2.4, -1.25], [-2.4, -1.25], [-3.5, -0.75], [-3.5, 0.18], [-2.75, 0.18], [-2.55, 0.04]].map(([b, y]) => place(st, 0, b, y))), sts.map(() => cream), deck));
  const posts = [];
  for (const side of [3.3, -3.3]) {
    for (const y of [1.2, 0.72]) group.add(skin(sts.map((st) => [[0.05, 0.05], [0.05, -0.05], [-0.05, -0.05], [-0.05, 0.05], [0.05, 0.05]].map(([b, h]) => place(st, 0, side + b, y + h))), sts.map(() => green), deck));
    for (const [i, s] of steps(run.from, run.to, 2).entries()) { const st = profileAt(profile, Math.min(s, run.to - 0.001)); posts.push({ at: place(st, 0, side, 0.68), turn: [0, -st.heading, 0], size: i % 4 ? [1, 1, 1] : [2.4, 1.25, 2.4] }); }
    // iron arches under the deck, one between each pair of piers
    const rib = steps(run.from, run.to, 2); group.add(skin(rib.map((s) => { const u = (((s - run.from) % 28) / 28) * 2 - 1, st = profileAt(profile, Math.min(s, run.to - 0.001)); return [[0.1, -1], [0.1, -1.55 - 2.2 * u * u], [-0.1, -1.55 - 2.2 * u * u], [-0.1, -1]].map(([b, y]) => place(st, 0, side * 0.85 + b, y)); }), rib.map(() => green), deck));
  }
  const p = many(new THREE.BoxGeometry(0.09, 1.1, 0.09), iron, posts); p.castShadow = true; group.add(p);
  // piers stand where there is no road below; a solid block ends the bridge on each side
  const piers = [];
  for (let s = run.from + 14; s < run.to - 8; s += 28) for (const d of [0, 5, -5, 9, -9]) { const st = profileAt(profile, s + d), y = ground.heightAt(st.x, st.z); if (y == null || st.biomeId === 'bookshelf' || st.y - y < 2.5) break; if (ground.landDistance(st.x, st.z) < 6) continue; const h = st.y - 1.2 - y + 2; piers.push({ at: place(st, 0, 0, -1.2 - h / 2), turn: [0, -st.heading, 0], size: [1.7, h, 5] }, { at: place(st, 0, 0, -1.5), turn: [0, -st.heading, 0], size: [2.4, 0.6, 5.8] }); break; }
  for (const [s, a] of [[run.from, 1], [run.to, -1]]) { const st = profileAt(profile, s); piers.push({ at: place(st, a * 0.8, 0, -4.1), turn: [0, -st.heading, 0], size: [3, 8, 7.6] }); for (const side of [3.4, -3.4]) piers.push({ at: place(st, a * 0.4, side, 0.75), turn: [0, -st.heading, 0], size: [1, 1.9, 0.9] }); }
  const m = many(new THREE.BoxGeometry(1, 1, 1), stone, piers); m.castShadow = m.receiveShadow = true; group.add(m);
}

const HAZE = () => canvasTexture(64, 64, (x) => { const g = x.createRadialGradient(32, 32, 2, 32, 32, 31); g.addColorStop(0, 'rgba(255,255,255,.9)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); });
// Water over a rock face, a pool and drifting spray. Returns what moves it.
export const FALL_OFF = 15; // metres from the road to the foot
function waterfall(profile, lm, ground, group) {
  const st = profileAt(profile, lm.at), side = lm.side || 1, [x, , z] = place(st, 0, side * FALL_OFF, 0), foot = Math.max(st.y - 1.5, ground.heightAt(x, z) ?? st.y), g = new THREE.Group(), H = 24;
  g.position.set(x, foot, z); g.rotation.y = -st.heading + (side < 0 ? Math.PI : 0); // +z points away from the road
  const back = (u) => 2.5 + 9 * u * u + Math.sin(u * 9) * 0.6, rows = [], colours = [], mat = new PaintMaterial({ vertexColors: true, side: THREE.DoubleSide, size: 3.2 });
  for (let j = 0; j <= 9; j++) { const y = (j / 9) * H, row = [], c = []; for (let i = 0; i <= 18; i++) { const u = (i / 18) * 2 - 1, r = rnd(i * 13 + j * 7), low = 1 - 0.45 * Math.abs(u) ** 1.5; row.push([u * 23, -3 + (y + 3) * low + r * 1.2, back(u) + (Math.abs(u) > 0.2 ? (r - 0.5) * 3 : 0) + (j / 9) * 2.5 + (j === 9 ? 9 : 0)]); const k = 0.75 + r * 0.35; c.push(j > 7 ? [0.42 * k, 0.55 * k, 0.26 * k] : [0.56 * k, 0.5 * k, 0.5 * k]); } rows.push(row); colours.push(c); }
  g.add(skin(rows, colours, mat));
  const water = new PaintMaterial({ color: 0xbfe6e2, kind: 'fall', side: THREE.DoubleSide }), sheet = new THREE.PlaneGeometry(8, H - 1, 12, 10), p = sheet.attributes.position;
  for (let i = 0; i < p.count; i++) { const v = p.getY(i) / (H - 1) + 0.5; p.setXYZ(i, p.getX(i) * (1.12 - 0.3 * v), (H - 1) * v, 1.3 + 2.9 * v * v + Math.cos(p.getX(i) * 0.4) * -0.5); } sheet.computeVertexNormals(); g.add(new THREE.Mesh(sheet, water));
  const pool = new THREE.CircleGeometry(8.5, 26); pool.rotateX(-Math.PI / 2); const lake = new THREE.Mesh(pool, new PaintMaterial({ color: 0x2f9a96, kind: 'water' })); lake.position.set(0, 0.16, -1.5); lake.scale.z = 0.72; g.add(lake);
  const rim = []; for (let i = 0; i < 26; i++) { const a = (i / 26) * 6.283, r = rnd(i + 40); rim.push({ at: [Math.cos(a) * 8.7, 0.1, -1.5 + Math.sin(a) * 6.3], turn: [r * 6, r * 4, r], size: [0.7 + r * 0.9, 0.5 + r * 0.6, 0.7 + r * 0.7] }); }
  g.add(many(new THREE.IcosahedronGeometry(1, 1), new PaintMaterial({ color: 0x867b80, size: 1.4 }), rim));
  const N = 34, spray = new THREE.BufferGeometry(), pos = new Float32Array(N * 3); spray.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mist = new THREE.Points(spray, new THREE.PointsMaterial({ color: 0xffffff, size: 5, map: HAZE(), transparent: true, opacity: 0.32, depthWrite: false })); mist.frustumCulled = false; g.add(mist); group.add(g);
  return () => { for (let i = 0; i < N; i++) { const u = (paintTime.value * 0.16 + rnd(i)) % 1; pos[i * 3] = (rnd(i + 9) - 0.5) * 10 * (0.6 + u); pos[i * 3 + 1] = 0.6 + u * (2 + rnd(i + 5) * 5); pos[i * 3 + 2] = 1 - u * 5 * rnd(i + 2); } spray.attributes.position.needsUpdate = true; };
}

// A doorway: a gilded arch with a turning, painted surface in it. One at each end of a jump.
function doorway(st, group) {
  const g = new THREE.Group(); g.position.set(st.x, st.y, st.z); g.rotation.y = -st.heading + Math.PI / 2;
  const gold = new PaintMaterial({ color: 0xd9a83a, shine: 0.5, size: 0.7 }), stone = new PaintMaterial({ color: 0xe9dcc0, size: 1 });
  const arch = new THREE.Mesh(new THREE.TorusGeometry(3.3, 0.32, 10, 30, Math.PI), gold); arch.position.y = 2.6; g.add(arch);
  for (const x of [3.3, -3.3]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.36, 2.8, 12), stone), b = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.5, 1.1), gold), k = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 9), gold); c.position.set(x, 1.3, 0); b.position.set(x, 0.2, 0); k.position.set(x, 2.75, 0); c.castShadow = true; g.add(c, b, k); }
  const map = canvasTexture(256, 256, (x) => { const cols = ['#2f9a96', '#f1e6c8', '#b8402b', '#26304a', '#e0b040']; x.fillStyle = cols[3]; x.fillRect(0, 0, 256, 256); for (let r = 250; r > 4; r -= 5) for (let i = 0; i < 5; i++) { const a = r * 0.035 + (i * 6.283) / 5; x.fillStyle = cols[i]; x.beginPath(); x.moveTo(128, 128); x.arc(128, 128, r, a, a + 1.2566); x.fill(); } });
  const shape = new THREE.Shape();
  shape.moveTo(-3.2, 0); shape.lineTo(-3.2, 2.6); shape.absarc(0, 2.6, 3.2, Math.PI, 0, true); shape.lineTo(3.2, 0); const door = new THREE.ShapeGeometry(shape, 24), p = door.attributes.position, uv = door.attributes.uv; const face = new THREE.Mesh(door, new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide })); g.add(face); group.add(g);
  const spin = () => { const a = paintTime.value * 0.7, c = Math.cos(a) / 9.4, s = Math.sin(a) / 9.4; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i) - 2.6; uv.setXY(i, 0.5 + x * c - y * s, 0.5 + x * s + y * c); } uv.needsUpdate = true; }; spin(); return spin;
}

// Everything built along a course. Returns { group, runs, falls, update() }.
export function buildStructures(profile, ground, runs) {
  const group = new THREE.Group(), moving = [], falls = (profile.landmarks || []).filter((l) => l.kind === 'waterfall');
  // one that cannot be built is left out, and the ride goes on
  const attempt = (f) => { try { const move = f(); if (typeof move === 'function') moving.push(move); } catch (e) { console.warn('Left out of the world:', e.message); } };
  for (const r of runs) attempt(() => (r.kind === 'bridge' ? bridge(profile, r, ground, group) : r.kind === 'glass' ? glazed(profile, r, group) : shell(profile, r, runs, group)));
  for (const l of falls) attempt(() => waterfall(profile, l, ground, group));
  profile.points.forEach((p, i) => { if (p.gap === true && i) for (const q of [profile.points[i - 1], p]) attempt(() => doorway(q, group)); if (p.sill) attempt(() => doorway(p, group)); });
  return { group, runs, falls: falls.map((l) => { const st = profileAt(profile, l.at); const [x, y, z] = place(st, 0, (l.side || 1) * FALL_OFF, 0); return { x, y, z }; }), update() { for (const f of moving) f(); } };
}
