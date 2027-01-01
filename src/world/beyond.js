// The three worlds beyond Mirror Island's newer doorways: the Four Seasons, the Giant's House and the Hollow Mountain.
// Their roads and ground come from scripts/make-island.mjs; S, G and V are their middles there.
import * as THREE from 'three';
import { PaintMaterial, canvasTexture, paintTime } from './paint.js';
import { cone, cylinder, sphere } from './poly.js';
import { bake } from './scatter.js';

const S = [0, 7000], G = [8000, 7000], V = [8200, -200], TAU = Math.PI * 2, FLOOR = 32, UP = 322;
const SEASON = [['sakura', -90], ['summer', 0], ['autumnforest', 90], ['snowforest', 180]];
const M = (color, more = {}) => new PaintMaterial({ color, size: 1.6, ...more }), lit = (color) => new THREE.MeshBasicMaterial({ color }), box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const rnd = (n) => { const x = Math.sin(n * 127.1 + 3.7) * 43758.5453; return x - Math.floor(x); };
const polar = (c, r, deg) => ({ x: c[0] + Math.cos((deg * Math.PI) / 180) * r, z: c[1] + Math.sin((deg * Math.PI) / 180) * r });
const feature = (i) => polar(S, 835, SEASON[i][1] + 4); // the maypole, the sandcastle, the pumpkin and the lit tree
export const beyondSites = () => [0, 1, 2, 3].map((i) => ({ ...feature(i), r: 24 }));

function kit() { const g = new THREE.Group(); return { add(geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); g.add(m); return m; }, done() { const out = new THREE.Group(); for (const { geometry, material } of bake(g)) { const m = new THREE.Mesh(geometry, material); m.castShadow = m.receiveShadow = true; out.add(m); } return out; } }; }
// Many of one shape: [{ x, y, z, turn: [x, y, z], size: [x, y, z], colour }]
function many(geo, mat, list) {
  const m = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length)), o = new THREE.Object3D(), c = new THREE.Color(); m.count = list.length;
  list.forEach((q, i) => { o.position.set(q.x, q.y, q.z); o.rotation.set(...(q.turn || [0, 0, 0])); o.scale.set(...(q.size || [1, 1, 1])); o.updateMatrix(); m.setMatrixAt(i, o.matrix); if (q.colour != null) m.setColorAt(i, c.set(q.colour)); });
  m.castShadow = m.receiveShadow = true; m.computeBoundingSphere(); return m;
}
// The paint fades small things by where they stand in the world, so those in the house are given world places.
const crowd = (geo, mat, list) => many(geo, mat, list.map((q) => ({ ...q, x: q.x + G[0], z: q.z + G[1] })));
const repeat = (w, h, draw, sx, sz) => { const t = canvasTexture(w, h, draw); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(sx, sz); return t; };

// ---------------------------------------------------------------- the Giant's House
const BRIGHT = [0xd8432f, 0x2f7fb8, 0xe8b030, 0x4a9a58, 0xe87a3a, 0x8a5aa8];
function house(whole, ground, moving) {
  const all = new THREE.Group(), w = new THREE.Group(), g = new THREE.Group(), cream = M(0xf0e6d0), oak = M(0x9a6a40, { size: 4 }), dark = M(0x6a4630, { size: 4 }); g.position.set(G[0], 0, G[1]); all.add(g, w);
  const put = (o, x, y, z, turn = 0) => { o.position.set(x, y, z); o.rotation.y = turn; g.add(o); return o; };
  // the floor, the rug and the walls
  const boards = (sx, sz) => M(0xffffff, { size: 5, map: repeat(256, 256, (c) => { for (let i = 0; i < 8; i++) { const k = 150 + Math.round(rnd(i) * 26); c.fillStyle = `rgb(${k + 20},${k - 14},${k - 52})`; c.fillRect(0, i * 32, 256, 32); c.fillStyle = 'rgba(70,40,20,.55)'; c.fillRect(0, i * 32, 256, 1.5); c.fillRect(rnd(i + 9) * 250, i * 32, 1.5, 32); } }, sx, sz) });
  const flat = (w, d, mat, x, y, z) => { const p = new THREE.PlaneGeometry(w, d); p.rotateX(-Math.PI / 2); const m = new THREE.Mesh(p, mat); m.receiveShadow = true; return put(m, x, y, z); };
  flat(1500, 1220, boards(12, 10), 0, FLOOR - 0.14, -10); flat(700, 318, boards(6, 3), 0, UP - 0.14, -1561); // upstairs the boards begin at z -1402, where both roads have reached the top
  flat(600, 420, M(0xffffff, { size: 4, map: canvasTexture(512, 360, (c) => { c.fillStyle = '#8f2f2a'; c.fillRect(0, 0, 512, 360); [['#e8d3a0', 16, 6], ['#2f5f6a', 30, 16], ['#e8d3a0', 54, 4]].forEach(([s, o, w]) => { c.strokeStyle = s; c.lineWidth = w; c.strokeRect(o, o, 512 - 2 * o, 360 - 2 * o); }); for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) { const x = 104 + i * 76, y = 104 + j * 76; c.fillStyle = (i + j) % 2 ? '#e0b050' : '#2f5f6a'; for (let k = 0; k < 8; k++) { c.beginPath(); c.ellipse(x + Math.cos((k * TAU) / 8) * 14, y + Math.sin((k * TAU) / 8) * 14, 13, 6, (k * TAU) / 8, 0, 7); c.fill(); } } }) }), -20, FLOOR - 0.1, 30);
  const paper = (w, h) => M(0xffffff, { side: THREE.DoubleSide, size: 6, map: repeat(128, 128, (c) => { c.fillStyle = '#b9cdb4'; c.fillRect(0, 0, 128, 128); c.fillStyle = '#a9c0a6'; for (let i = 0; i < 2; i++) c.fillRect(i * 64, 0, 32, 128); for (const [x, y] of [[48, 32], [112, 96]]) { c.fillStyle = '#d98a78'; for (let k = 0; k < 5; k++) { c.beginPath(); c.arc(x + Math.cos(k * 1.257) * 6, y + Math.sin(k * 1.257) * 6, 5, 0, 7); c.fill(); } c.fillStyle = '#f0dca0'; c.beginPath(); c.arc(x, y, 4, 0, 7); c.fill(); } }, w / 110, h / 110) });
  const wall = (x0, z0, x1, z1, y0 = 0) => { const w = Math.hypot(x1 - x0, z1 - z0), turn = -Math.atan2(z1 - z0, x1 - x0), m = new THREE.Mesh(new THREE.PlaneGeometry(w, 590 - y0), paper(w, 590 - y0)); m.receiveShadow = true; put(m, (x0 + x1) / 2, (590 + y0) / 2, (z0 + z1) / 2, turn); put(new THREE.Mesh(box(w, 22, 5), cream), (x0 + x1) / 2, Math.max(FLOOR, y0) + 11, (z0 + z1) / 2, turn); put(new THREE.Mesh(box(w, 9, 9), cream), (x0 + x1) / 2, 586, (z0 + z1) / 2, turn); };
  wall(-750, -620, -750, 600); wall(-750, 600, 750, 600); wall(750, 600, 750, -620); wall(750, -620, 350, -620); wall(-350, -620, -750, -620); wall(350, -620, 350, -1720); wall(-350, -1720, -350, -620); wall(350, -1720, -350, -1720, UP);
  for (const [w1, d1, z] of [[1500, 1220, -10], [700, 1100, -1170]]) { const p = new THREE.PlaneGeometry(w1, d1); p.rotateX(Math.PI / 2); put(new THREE.Mesh(p, M(0xe8dcc0, { size: 8 })), 0, 590, z); } // the ceiling, seen only from below and no shade to the floor
  { // windows full of morning, a door, a lamp
    const k = kit(), sky = lit(0xd8ecec); for (const [x, z, ry] of [[-330, 597, 0], [330, 597, 0], [747, 60, Math.PI / 2], [0, -1717, 0]]) { const c = Math.cos(ry), s = Math.sin(ry), at = (u, v, y, geo, m, out = 0) => k.add(geo, m, x + u * c + out * s, y, z - u * s + out * c * (z < 0 ? -1 : 1) * -1, 0, ry); at(0, 0, 360, box(190, 250, 3), sky); for (const u of [-98, 0, 98]) at(u, 0, 360, box(9, 264, 9), cream); for (const y of [232, 360, 488]) at(0, 0, y, box(206, 9, 9), cream); at(0, 0, 226, box(230, 7, 30), cream); }
    k.add(box(6, 330, 150), M(0xe8dcc0), -747, FLOOR + 165, 60); for (const y of [90, 240]) k.add(box(9, 110, 100), cream, -746, FLOOR + y, 60); k.add(sphere(7), M(0xe0b040, { shine: 0.5 }), -736, FLOOR + 160, 118);
    k.add(cylinder(1.2, 1.2, 130, 6), dark, 0, 545, 0); k.add(cone(95, 60, 28), M(0xd8903c, { side: THREE.DoubleSide }), 0, 480, 0); k.add(sphere(24), lit(0xfff0c0), 0, 452, 0); g.add(k.done());
  }
  { // a table to ride under, and its chair
    const k = kit(); k.add(box(470, 8, 290), oak, 380, FLOOR + 124, 330); k.add(box(430, 16, 250), dark, 380, FLOOR + 112, 330); for (const x of [-215, 215]) for (const z of [-125, 125]) { k.add(cylinder(8, 5, 104, 12), oak, 380 + x, FLOOR + 52, 330 + z); k.add(sphere(9.5), oak, 380 + x, FLOOR + 84, 330 + z); }
    for (const x of [-34, 34]) for (const z of [-34, 34]) k.add(cylinder(4, 3, z < 0 ? 170 : 72, 9), dark, 250 + x, FLOOR + (z < 0 ? 85 : 36), -130 + z); k.add(box(82, 7, 82), M(0xb8402b), 250, FLOOR + 74, -130); for (const y of [110, 135, 160]) k.add(box(70, 9, 4), dark, 250, FLOOR + y, -164); g.add(k.done());
  }
  { // the piano, which plays by itself
    const k = kit(), black = M(0x2a2430, { shine: 0.35 }); k.add(box(70, 205, 250), black, -655, FLOOR + 102, -300); k.add(box(84, 7, 262), black, -652, FLOOR + 207, -300); k.add(box(44, 12, 250), black, -602, FLOOR + 66, -300); for (const z of [-118, 118]) k.add(box(12, 62, 9), black, -586, FLOOR + 31, -300 + z); k.add(box(3, 52, 90), M(0xf4ecd6), -616, FLOOR + 128, -300, 0, 0, 0.2); for (const z of [-90, 90]) { k.add(cylinder(2, 2, 24, 8), M(0xe0b040, { shine: 0.5 }), -610, FLOOR + 150, -300 + z); k.add(cone(3, 9, 8), lit(0xffe6a0), -610, FLOOR + 168, -300 + z); } g.add(k.done());
    const whites = Array.from({ length: 52 }, (_, i) => ({ x: -597, y: FLOOR + 74, z: -422 + i * 4.7, colour: 0xf8f2e0 })), blacks = whites.slice(1).filter((_, i) => ![1, 4].includes(i % 7)).map((q) => ({ x: -603, y: FLOOR + 76.4, z: q.z - 2.35 }));
    const keys = crowd(box(32, 3, 4.3), M(0xffffff), whites), o = new THREE.Object3D(); w.add(keys, crowd(box(19, 3, 2.6), black, blacks));
    moving.push((t) => { const beat = Math.floor(t * 3); for (let i = 0; i < 52; i++) { const q = whites[i], down = [0, 1, 2, 3].some((n) => Math.floor(rnd(beat * 3.1 + n * 17) * 52) === i) ? 1 - ((t * 3) % 1) : 0; o.position.set(q.x + G[0], q.y - down * 1.6, q.z + G[1]); o.updateMatrix(); keys.setMatrixAt(i, o.matrix); } keys.instanceMatrix.needsUpdate = true; });
  }
  { // the dolls' house, open at the front
    const k = kit(), W = 150, D = 66, H = 46, pink = M(0xe8a8a0), rooms = [0xf0d890, 0xa8c8c0, 0xe0b8c8, 0xc8d0a0, 0xd8c0e0, 0xf0c8a0]; k.add(box(W + 8, 5, D + 8), cream, 0, 2, 0); for (let f = 0; f < 2; f++) for (let r = 0; r < 3; r++) { const x = (r - 1) * (W / 3), y = 5 + f * H; k.add(box(W / 3 - 3, H - 4, 2), M(rooms[f * 3 + r]), x, y + H / 2, -D / 2 + 2); k.add(box(13, 15, 1), lit(0xffeebb), x, y + 27, -D / 2 + 3.4); k.add(box(20, 9, 13), M(BRIGHT[f * 3 + r]), x + 6, y + 6, -10); k.add(box(9, 15, 8), oak, x - 13, y + 9, -14); k.add(sphere(2.4), lit(0xfff0c0), x, y + H - 8, 0); }
    for (let f = 0; f < 3; f++) k.add(box(W, 3, D), cream, 0, 5 + f * H, 0); for (let r = 0; r < 4; r++) k.add(box(3, H * 2, D), pink, (r - 1.5) * (W / 3), 5 + H, 0); k.add(box(W, H * 2, 2), pink, 0, 5 + H, -D / 2);
    const s = new THREE.Shape([[-W / 2 - 8, 0], [W / 2 + 8, 0], [0, 56]].map(([x, y]) => new THREE.Vector2(x, y))), roof = new THREE.ExtrudeGeometry(s, { depth: D + 10, bevelEnabled: false }); roof.translate(0, 0, -D / 2 - 5); k.add(roof, M(0xb8503c), 0, 7 + H * 2, 0); k.add(box(13, 46, 13), pink, 42, H * 2 + 44, -8); k.add(new THREE.CircleGeometry(10, 20), lit(0xffeebb), 0, H * 2 + 27, D / 2 + 5.4); put(k.done(), 615, FLOOR, -420, -0.5);
  }
  { // the cat, asleep
    const k = kit(), fur = M(0xe09a50, { local: true, size: 4 }), pale = M(0xf4e0c0, { local: true }), ink = M(0x4a3428), b = (r, x, y, z, sx, sy, sz, m = fur) => k.add(new THREE.SphereGeometry(r, 28, 18), m, x, y, z).scale.set(sx, sy, sz); b(40, 0, 27, 0, 1.45, 0.85, 1.05); b(22, 52, 21, 20, 1.05, 0.9, 1); b(9, 64, 16, 35, 1.1, 0.7, 0.8, pale); k.add(sphere(2.3), M(0xc8665a), 68, 19, 41);
    for (const z of [0, 22]) { k.add(cone(7, 15, 4), fur, 47 + z * 0.35, 43, 12 + z * 0.55, 0, 0.6, 0.1); } for (const [x, z] of [[72, 27], [57, 39]]) k.add(new THREE.TorusGeometry(3.4, 0.6, 5, 12, Math.PI), ink, x, 24, z, 0, x > 60 ? 1.1 : 0.2, Math.PI); for (const a of [0, 1, 2]) k.add(box(4, 3, 62), M(0xb8702c), -30 + a * 20, 58 - Math.abs(a - 1) * 2, 0); const tail = new THREE.TorusGeometry(52, 7, 10, 40, 2.5); tail.rotateX(Math.PI / 2); k.add(tail, fur, 0, 8, -2, 0, Math.PI, 0);
    const cat = put(k.done(), 20, FLOOR, 110, 0.5); moving.push((t) => { const s = 1 + Math.sin(t * 1.3) * 0.018; cat.scale.set(1, s, 1); });
  }
  { // the nursery: a bear, a top, a ball
    const k = kit(), fur = M(0x9a6a44, { local: true, size: 3 }), pale = M(0xd8b488), ink = M(0x2a2028, { shine: 0.4 }); const b = (r, x, y, z, m = fur, sy = 1) => { k.add(sphere(r), m, x, y, z).scale.y = sy; }; b(24, 0, 24, 0, fur, 1.1); b(15, 0, 24, 12, pale, 1.1); b(18, 0, 62, 2); b(8, 0, 58, 17, pale, 0.8); b(2.6, 0, 61, 24.5, ink); for (const s of [1, -1]) { b(7, s * 15, 78, 0); b(2.2, s * 7, 66, 18.5, ink); b(9, s * 26, 36, 8, fur, 1.5); b(11, s * 17, 9, 26); b(7, s * 17, 10, 35, pale); } k.add(box(20, 7, 5), M(0xb8402b), 0, 46, 19); put(k.done(), 0, UP, -1590);
    const q = kit(); q.add(cone(16, 20, 24), M(0xb8402b), 0, 10, 0, Math.PI); q.add(cylinder(16, 16, 5, 24), M(0xe8b030), 0, 22, 0); q.add(cone(14, 9, 24), M(0x2f7fb8), 0, 29, 0); q.add(cylinder(1.6, 1.6, 15, 8), cream, 0, 38, 0); const top = put(q.done(), -262, UP, -1640); moving.push((t) => { top.rotation.set(Math.sin(t * 1.1) * 0.12, t * 7, Math.cos(t * 1.1) * 0.12); });
    put(new THREE.Mesh(sphere(26), M(0xffffff, { size: 2, map: canvasTexture(256, 64, (c) => BRIGHT.forEach((v, i) => { c.fillStyle = i % 2 ? '#f4ecd6' : '#' + v.toString(16).padStart(6, '0'); c.fillRect((i * 256) / 6, 0, 43, 64); })) })), 262, UP + 26, -1640);
  }
  { // the giant's own steps either side of the ramp, and a banister
    const steps = [], caps = [], posts = [], knobs = []; for (let k = 1; k <= 10; k++) for (const s of [1, -1]) { const z = -635 - k * 70, y = FLOOR + k * 29; if (k < 10) { steps.push({ x: s * 292, y: y / 2, z, size: [116, y, 70], colour: 0xf0e6d0 }); caps.push({ x: s * 292, y: y + 1.5, z: z + 3, size: [118, 4, 76], colour: 0x9a6a40 }); } posts.push({ x: s * 240, y: y + 24, z: z + 35, size: [1, 1, 1] }); knobs.push({ x: s * 240, y: y + 62, z: z + 35 }); }
    w.add(crowd(box(1, 1, 1), M(0xffffff, { size: 4, landmark: true }), [...steps, ...caps]), crowd(cylinder(3.4, 4.6, 76, 12), M(0x9a6a40, { landmark: true }), posts), crowd(sphere(6), M(0x9a6a40, { landmark: true }), knobs)); for (const s of [1, -1]) { const L = Math.hypot(700, 290), rail = new THREE.Mesh(box(7, 6, L), oak); rail.rotation.x = Math.atan2(290, 700); put(rail, s * 240, FLOOR + 62 + 145 + 14, -970); rail.rotation.x = Math.atan2(290, 700); }
  }
  shelf(whole, g, w); toys(whole, ground, w); return all;
}
// The bookshelf along the walls: the board the road runs on, its brackets, and the books.
function shelf(whole, g, w) {
  const P = whole.points.filter((p) => p.biomeId === 'bookshelf'), pos = [], index = [], col = [], books = [], bands = [], brackets = []; if (!P.length) return;
  const at = (p, l, y) => [p.x - Math.sin(p.heading) * l - G[0], p.y + y, p.z + Math.cos(p.heading) * l - G[1]], ring = [[5, 0.02], [5, -3], [-37, -3], [-37, 0.02], [5, 0.02]];
  P.forEach((p, i) => { ring.forEach(([l, y]) => { pos.push(...at(p, l, y)); col.push(0.62, 0.42, 0.26); }); if (i) for (let k = 1; k < 5; k++) { const a = i * 5 + k; index.push(a - 6, a - 1, a - 5, a - 5, a - 1, a); } });
  const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); b.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); b.setIndex(index); b.computeVertexNormals(); const board = new THREE.Mesh(b, new PaintMaterial({ vertexColors: true, side: THREE.DoubleSide, size: 4 })); board.receiveShadow = board.castShadow = true; g.add(board);
  const inks = [0x8a2f2a, 0x2f5f6a, 0x3a5a3a, 0xc89a40, 0x4a3a6a, 0xa85a30, 0x26304a, 0xd8c8a0, 0x7a3a4a]; let next = P[0].s + 30, last = -99, n = 0;
  for (const p of P) {
    if (p.s - last > 75) { last = p.s; const [x, y, z] = at(p, -19, -14); brackets.push({ x, y, z, turn: [0, -p.heading, 0], size: [3, 22, 34] }); }
    if (p.s < next || p.s > P[P.length - 1].s - 150) continue; n++; const wide = 4 + rnd(n) * 5, tall = 24 + rnd(n + 50) * 22, [x, , z] = at(p, -22.5, 0), lean = rnd(n + 7) < 0.1 ? 0.13 : 0; books.push({ x, y: p.y + tall / 2, z, turn: [0, -p.heading, lean], size: [wide, tall, 25], colour: inks[Math.floor(rnd(n + 20) * 9)] }); if (rnd(n + 31) < 0.7) for (const f of [0.28, -0.32]) { const [u, , w] = at(p, -9.9, 0); bands.push({ x: u, y: p.y + tall * (0.5 + f), z: w, turn: [0, -p.heading, lean], size: [wide * 1.01, 1.3, 0.4] }); }
    next = p.s + wide + 0.9 + (rnd(n + 77) < 0.07 ? 18 + rnd(n) * 30 : 0) + (lean ? 4 : 0);
  }
  w.add(crowd(box(1, 1, 1), M(0xffffff, { size: 2.4, landmark: true }), books), crowd(box(1, 1, 1), M(0xe0b850, { shine: 0.4, landmark: true }), bands), crowd(box(1, 1, 1), M(0xe0b040, { shine: 0.4, landmark: true }), brackets));
}
// What has been left lying on the floor, beside the road.
function toys(whole, ground, g) {
  const L = { block: [], pencil: [], tip: [], coin: [], marble: [], domino: [], button: [], crayon: [], point: [], pips: [] }; let last = -99, n = 0;
  for (const p of whole.points) {
    if (p.biomeId !== 'giantroom' || (Math.abs(p.y - FLOOR) > 1 && Math.abs(p.y - UP) > 1)) continue; if (p.s - last < 15 && p.s >= last) continue; last = p.s; n++;
    const kind = Math.floor(rnd(n) * 7), side = n % 2 ? 1 : -1, off = 11 + rnd(n + 40) * 34, x = p.x - Math.sin(p.heading) * side * off, z = p.z + Math.cos(p.heading) * side * off, need = [7, 19, 6, 6, 9, 6, 14][kind]; if (ground.roadDistance(x, z) < need + 3.2) continue;
    const turn = rnd(n + 60) * TAU, q = { x: x - G[0], z: z - G[1] }, c = BRIGHT[Math.floor(rnd(n + 80) * 6)], y = p.y;
    if (kind === 0) for (let k = 0; k < 1 + Math.floor(rnd(n + 90) * 3); k++) L.block.push({ ...q, y: y + 3.5 + k * 7, turn: [0, turn + k * 0.3, 0], size: [7, 7, 7], colour: BRIGHT[(n + k) % 6] });
    else if (kind === 1 || kind === 6) { const len = kind === 1 ? 30 : 18, r = kind === 1 ? 0.95 : 1.3, e = { x: q.x + Math.cos(turn) * (len / 2 + r * 1.4), z: q.z - Math.sin(turn) * (len / 2 + r * 1.4) }; (kind === 1 ? L.pencil : L.crayon).push({ ...q, y: y + r, turn: [0, turn, Math.PI / 2], size: [r, len, r], colour: kind === 1 ? 0xe8b030 : c }); (kind === 1 ? L.tip : L.point).push({ ...e, y: y + r, turn: [0, turn, -Math.PI / 2], size: [r, r * 2.8, r], colour: kind === 1 ? 0xe8cfa0 : c }); }
    else if (kind === 2) for (let k = 0; k < 1 + Math.floor(rnd(n + 3) * 4); k++) L.coin.push({ ...q, x: q.x + k * 0.5, y: y + 0.25 + k * 0.5, size: [3.4, 0.45, 3.4] });
    else if (kind === 3) L.marble.push({ ...q, y: y + 1.9, size: [1.9, 1.9, 1.9], colour: c });
    else if (kind === 4) for (let k = 0; k < 5; k++) { const d = { x: q.x + Math.cos(turn) * (k - 2) * 4.2, z: q.z - Math.sin(turn) * (k - 2) * 4.2 }; L.domino.push({ ...d, y: y + 4.5, turn: [0, turn, 0], size: [1.3, 9, 4.5], colour: 0xf4ecd6 }); }
    else L.button.push({ ...q, y: y + 0.45, size: [3.6, 0.7, 3.6], colour: c });
  }
  const white = M(0xffffff), rod = cylinder(1, 1, 1, 6), tip = cone(1, 1, 8), disc = cylinder(1, 1, 1, 22);
  g.add(crowd(box(1, 1, 1), white, [...L.block, ...L.domino]), crowd(rod, white, L.pencil), crowd(cylinder(1, 1, 1, 14), white, L.crayon), crowd(tip, white, [...L.tip, ...L.point]), crowd(disc, M(0xe0b040, { shine: 0.5 }), L.coin), crowd(sphere(1), M(0xffffff, { shine: 0.6 }), L.marble), crowd(disc, white, L.button));
}

// ---------------------------------------------------------------- the Hollow Mountain: crystals by the road and in the lake
function hollow(whole, ground) {
  const g = new THREE.Group(), list = [], geo = new THREE.CylinderGeometry(0.72, 0.9, 1, 6).toNonIndexed(), tipGeo = new THREE.ConeGeometry(0.72, 0.38, 6).toNonIndexed(); geo.translate(0, 0.5, 0); tipGeo.translate(0, 1.19, 0);
  // each face its own brightness: they glow, so no light falls on them
  for (const b of [geo, tipGeo]) { const c = []; for (let i = 0; i < b.attributes.position.count; i++) { const nx = b.attributes.position, j = i - (i % 3), a = Math.atan2(nx.getZ(j) + nx.getZ(j + 1) + nx.getZ(j + 2), nx.getX(j) + nx.getX(j + 1) + nx.getX(j + 2)), v = (b === geo ? 0.5 : 0.72) + 0.28 * Math.abs(Math.sin(Math.round(a * 1.91) * 2.3)) + nx.getY(i) * 0.12; c.push(v, v, v); } b.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); }
  const cols = [0x8ff0dc, 0x9ab8ff, 0xd89aff, 0x6fd8f0]; let last = -99, n = 0;
  const grow = (x, y, z, big, k) => { for (let i = 0; i < 4; i++) { const r = rnd(k * 9 + i), a = r * TAU; list.push({ x: x + Math.cos(a) * big * 0.5, y: y - 0.5, z: z + Math.sin(a) * big * 0.5, turn: [Math.sin(a) * 0.45, a, -Math.cos(a) * 0.45], size: [big * (0.16 + r * 0.14), big * (0.7 + rnd(k + i * 3) * 0.9), big * (0.16 + r * 0.14)], colour: cols[(k + i) % 4] }); } };
  for (const p of whole.points) { if (p.biomeId !== 'crystal' || p.built || p.s - last < 11) continue; last = p.s; n++; for (const s of [1, -1]) { const off = 7 + rnd(n * 2 + s) * 20, x = p.x - Math.sin(p.heading) * s * off, z = p.z + Math.cos(p.heading) * s * off, y = ground.heightAt(x, z); if (y == null || ground.roadDistance(x, z) < 6) continue; grow(x, y, z, 1.4 + rnd(n + 5) ** 2 * 7, n * 2 + (s > 0 ? 1 : 0)); } }
  for (let i = 0; i < 9; i++) { const q = polar(V, i ? 22 + rnd(i) * 26 : 0, i * 47); grow(q.x, -6, q.z, i ? 12 + rnd(i + 4) * 16 : 46, 500 + i); }
  const glow = new THREE.MeshBasicMaterial({ vertexColors: true }); for (const b of [geo, tipGeo]) { const m = many(b, glow, list); m.castShadow = m.receiveShadow = false; g.add(m); } return g;
}

// ---------------------------------------------------------------- the Four Seasons
function seasons(whole, ground, moving) {
  const g = new THREE.Group(), y = (x, z) => ground.heightAt(x, z) ?? 0, put = (o, p, turn = 0) => { o.position.set(p.x, y(p.x, p.z), p.z); o.rotation.y = turn; g.add(o); return o; };
  { // spring: a maypole, and kites
    const k = kit(); k.add(cylinder(0.3, 0.45, 20, 10), M(0xf4ecd6), 0, 10, 0); k.add(sphere(0.9), M(0xe0b040, { shine: 0.5 }), 0, 20.5, 0); put(k.done(), feature(0)); const r = kit(); for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU, L = Math.hypot(9, 17); r.add(box(0.35, L, 0.06), M(BRIGHT[i % 6]), Math.cos(a) * 4.5, 11, Math.sin(a) * 4.5, 0, -a, Math.atan2(9, 17)); } r.add(new THREE.TorusGeometry(1.5, 0.3, 6, 20), M(0x5a9a58), 0, 19.4, 0, Math.PI / 2); const rib = put(r.done(), feature(0)); moving.push((t) => { rib.rotation.y = t * 0.35; });
    for (let i = 0; i < 9; i++) { const q = kit(), s = new THREE.Shape([[0, 3.4], [2.2, 0.8], [0, -3], [-2.2, 0.8]].map(([a, b]) => new THREE.Vector2(a, b))); q.add(new THREE.ShapeGeometry(s), M(BRIGHT[i % 6], { side: THREE.DoubleSide })); q.add(box(4.2, 0.14, 0.14), M(0x6a4630), 0, 0.8, 0.05); q.add(box(0.14, 6.2, 0.14), M(0x6a4630), 0, 0.2, 0.05); for (let b = 1; b < 7; b++) q.add(box(0.9, 0.3, 0.1), M(BRIGHT[(i + b) % 6]), Math.sin(b * 1.2) * 0.5, -3 - b * 1.1, 0); const kite = q.done(), p = polar(S, 960 + rnd(i) * 300, -90 - 22 + i * 5.5), h = y(p.x, p.z) + 24 + rnd(i + 3) * 16; g.add(kite); moving.push((t) => { kite.position.set(p.x + Math.sin(t * 0.5 + i) * 6, h + Math.sin(t * 0.8 + i * 2) * 3, p.z + Math.cos(t * 0.4 + i) * 5); kite.rotation.set(-0.5, i, Math.sin(t * 0.9 + i) * 0.35); }); }
  }
  const beside = (test, every, fn) => { let last = -99, n = 0; for (const p of whole.points) if (test(p) && (p.s - last >= every || p.s < last)) { last = p.s; n++; fn(p, n, (s, off) => { const x = p.x - Math.sin(p.heading) * s * off, z = p.z + Math.cos(p.heading) * s * off; return { x, z, y: y(x, z), ok: ground.roadDistance(x, z) > Math.min(off, 60) - 1.5 && y(x, z) > 0.8 }; }); } };
  const near = (i) => (p) => Math.hypot(p.x - S[0], p.z - S[1]) < 1500 && Math.abs(((((Math.atan2(p.z - S[1], p.x - S[0]) * 180) / Math.PI - SEASON[i][1] + 540) % 360) + 360) % 360 - 180) < 27 && !p.built;
  { // summer: parasols and towels, beach huts, a sandcastle
    const poles = [], tops = [], towels = [], huts = [], roofs = []; beside(near(1), 13, (p, n, at) => { for (const s of [1, -1]) { const q = at(s, 9 + rnd(n + s) * 9); if (!q.ok || q.y > 9) continue; const c = BRIGHT[Math.floor(rnd(n * 3 + s) * 6)]; if (n % 4 === 0) { huts.push({ x: q.x, y: q.y + 1.5, z: q.z, turn: [0, -p.heading, 0], size: [2.4, 3.4, 2.6], colour: c }); roofs.push({ x: q.x, y: q.y + 4, z: q.z, turn: [0, -p.heading + Math.PI / 4, 0], size: [2.2, 1.7, 2.2], colour: 0xf4ecd6 }); } else { poles.push({ x: q.x, y: q.y + 1.3, z: q.z }); tops.push({ x: q.x, y: q.y + 2.7, z: q.z, turn: [0.1, n, 0.08], size: [1.9, 0.8, 1.9], colour: c }); towels.push({ x: q.x + 1.6, y: q.y + 0.12, z: q.z + 0.6, turn: [0, n, 0], size: [1.1, 0.08, 2.1], colour: BRIGHT[(n + 2) % 6] }); } } });
    g.add(many(cylinder(0.05, 0.05, 2.8, 6), M(0xf4ecd6), poles), many(cone(1, 1, 10), M(0xffffff), tops), many(box(1, 1, 1), M(0xffffff), [...towels, ...huts]), many(cone(1, 1, 4), M(0xffffff), roofs));
    const k = kit(), sand = M(0xe0c48a, { size: 1 }); k.add(box(16, 5, 16), sand, 0, 2.2, 0); k.add(box(9, 6, 9), sand, 0, 7, 0); for (const x of [-8, 8]) for (const z of [-8, 8]) { k.add(cylinder(2.4, 2.8, 9, 14), sand, x, 4.5, z); k.add(cone(2.9, 4, 14), sand, x, 11, z); } k.add(cylinder(2.6, 3, 7, 14), sand, 0, 13, 0); k.add(cone(3.2, 5, 14), sand, 0, 19, 0); k.add(cylinder(0.08, 0.08, 5, 5), M(0x6a4630), 0, 23.5, 0); k.add(box(2.6, 1.5, 0.08), M(0xb8402b), 1.3, 25, 0); k.add(new THREE.CircleGeometry(2, 16), M(0x6a4a30), 0, 2.2, 8.06); put(k.done(), feature(1), 1.6);
  }
  { // autumn: pumpkins, hay, and one pumpkin as big as a house
    const pump = (k, r) => { for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU; k.add(new THREE.SphereGeometry(r * 0.62, 12, 10), M(i % 2 ? 0xe0782a : 0xe88a34, { local: true }), Math.cos(a) * r * 0.5, r * 0.62, Math.sin(a) * r * 0.5).scale.y = 1.1; } k.add(cylinder(r * 0.07, r * 0.13, r * 0.5, 7), M(0x5a7a3a), 0, r * 1.45, 0, 0.2); }; const k = kit(); pump(k, 9); k.add(box(3, 5.5, 1), M(0x6a4630), 0, 2.7, 10.3); for (const x of [-4.2, 4.2]) k.add(box(2, 2, 0.8), lit(0xffe2a0), x, 7.4, 9.6, 0, x * 0.1); k.add(cylinder(0.7, 0.8, 5, 8), M(0xb8664a), 3.5, 15, -2); put(k.done(), feature(2), 2.9);
    const fruit = [], stalk = [], hay = []; beside(near(2), 12, (p, n, at) => { for (const s of [1, -1]) { const q = at(s, 6 + rnd(n * 2 + s) * 9); if (!q.ok) continue; if (n % 5 === 0) hay.push({ x: q.x, y: q.y + 0.9, z: q.z, turn: [0, n, Math.PI / 2], size: [0.95, 1.5, 0.95] }); else if (rnd(n + s * 5) < 0.7) { const r = 0.35 + rnd(n + 9) * 0.6; fruit.push({ x: q.x, y: q.y + r * 0.7, z: q.z, size: [r, r * 0.8, r], colour: n % 3 ? 0xe0782a : 0xe8a040 }); stalk.push({ x: q.x, y: q.y + r * 1.55, z: q.z, size: [r * 0.5, r * 0.6, r * 0.5] }); } } });
    g.add(many(sphere(1), M(0xffffff, { local: true }), fruit), many(cylinder(0.2, 0.3, 1, 6), M(0x5a7a3a), stalk), many(cylinder(1, 1, 1, 18), M(0xd8b45a), hay));
  }
  { // winter: a lit tree, and snowmen
    const k = kit(), green = M(0x2f5f4a), snow = M(0xf0f4f8), glow = []; k.add(cylinder(1.3, 1.7, 5, 10), M(0x6a4630), 0, 2, 0); for (let i = 0; i < 6; i++) { const r = 10.5 - i * 1.6, h = 5 + i * 4.2; k.add(cone(r, 8, 20), green, 0, h + 3, 0); k.add(cone(r * 0.55, 3.8, 18), snow, 0, h + 5.6, 0); for (let j = 0; j < 14 - i * 2; j++) { const a = (j / (14 - i * 2)) * TAU + i; glow.push({ x: Math.cos(a) * r * 0.95, y: h - 0.7, z: Math.sin(a) * r * 0.95, colour: [0xffd060, 0xff7a5a, 0x8fe0ff, 0xfff4d0][(i + j) % 4] }); } } k.add(new THREE.OctahedronGeometry(2), lit(0xffe680), 0, 36.5, 0); const tree = put(k.done(), feature(3)); tree.add(many(sphere(0.5), new THREE.MeshBasicMaterial({ color: 0xffffff }), glow));
    const balls = [], hats = [], noses = [], coal = []; beside(near(3), 42, (p, n, at) => { const s = n % 2 ? 1 : -1, q = at(s, 6.5 + rnd(n) * 4); if (!q.ok) return; const r = 0.8 + rnd(n + 2) * 0.35, a = -p.heading + (s > 0 ? Math.PI : 0), f = [Math.sin(a), Math.cos(a)]; for (const [u, v] of [[1, 0.8], [0.72, 2.2], [0.5, 3.2]]) balls.push({ x: q.x, y: q.y + r * v, z: q.z, size: [r * u, r * u, r * u] }); hats.push({ x: q.x, y: q.y + r * 3.9, z: q.z, size: [r * 0.36, r * 0.6, r * 0.36] }, { x: q.x, y: q.y + r * 3.6, z: q.z, size: [r * 0.6, r * 0.08, r * 0.6] }); noses.push({ x: q.x + f[0] * r * 0.65, y: q.y + r * 3.2, z: q.z + f[1] * r * 0.65, turn: [Math.PI / 2, 0, -a], size: [r * 0.1, r * 0.5, r * 0.1] }); for (const [d, v] of [[0.18, 3.35], [-0.18, 3.35], [0, 2.4], [0, 2.05]]) coal.push({ x: q.x + f[0] * r * (v > 3 ? 0.44 : 0.7) + f[1] * d * r, y: q.y + r * v, z: q.z + f[1] * r * (v > 3 ? 0.44 : 0.7) - f[0] * d * r, size: [r * 0.07, r * 0.07, r * 0.07] }); });
    g.add(many(sphere(1), M(0xf4f6fa, { local: true }), balls), many(cylinder(1, 1, 1, 14), M(0x26242c), hats), many(cone(1, 1, 7), M(0xe87a3a), noses), many(sphere(1), M(0x26242c), coal));
  }
  return g;
}
// Petals, leaves or snow in the air round the rider.
const FALLING = { sakura: [0xf6c4d4, 0.16, 0.9], autumnforest: [0xd87a30, 0.2, 1.3], snowforest: [0xffffff, 0.14, 1.6] };
function falling() {
  const N = 420, pos = new Float32Array(N * 3), g = new THREE.BufferGeometry(), B = 44; g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); const m = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.15, transparent: true, opacity: 0, depthWrite: false })); m.frustumCulled = false; let is = null;
  return { mesh: m, update(st, dt) {
    const want = !st.built && Math.hypot(st.x - S[0], st.z - S[1]) < 2000 ? FALLING[st.biomeId] : null, o = m.material; if (want && want !== is && o.opacity < 0.02) { is = want; o.color.set(want[0]); o.size = want[1]; }
    o.opacity += ((want && want === is ? 0.9 : 0) - o.opacity) * Math.min(1, dt * 1.2); m.visible = o.opacity > 0.015; if (!m.visible || !is) return; const t = paintTime.value;
    for (let i = 0; i < N; i++) { const wrap = (v, c) => c + ((((v - c) % B) + B * 1.5) % B) - B / 2; pos[i * 3] = wrap(rnd(i) * B + Math.sin(t * 0.7 + i) * 1.2 + t * 0.8, st.x); pos[i * 3 + 1] = st.y + 13 - ((rnd(i + 500) * 14 + t * is[2] * (0.7 + rnd(i + 900) * 0.6)) % 14); pos[i * 3 + 2] = wrap(rnd(i + 200) * B + Math.cos(t * 0.6 + i * 2) * 1.2, st.z); } g.attributes.position.needsUpdate = true;
  } };
}

export function buildBeyond(whole, ground) {
  const group = new THREE.Group(), moving = [], air = falling(), attempt = (f) => { try { group.add(f()); } catch (e) { console.warn('Left out beyond the doorways:', e.message); } };
  const parts = [[S, () => seasons(whole, ground, moving)], [G, () => house(whole, ground, moving)], [V, () => hollow(whole, ground)]].map(([at, make]) => { const n = moving.length, before = group.children.length; attempt(make); return { at, o: group.children[before], moves: moving.slice(n) }; }); group.add(air.mesh);
  // only the world the rider is in is drawn and moved
  return { group, update(st, dt) { for (const { at, o, moves } of parts) { const on = Math.hypot(st.x - at[0], st.z - at[1]) < 2800; if (o) o.visible = on; if (on) for (const f of moves) f(paintTime.value, dt); } air.update(st, dt); } };
}
