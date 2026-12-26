// The animals and contraptions that keep the rider company (game/company.js says
// who, when and how fast). Drawn from a few moving parts each, feet and wheels
// in step with the ground. Everything faces +X with its feet at y = 0.
import * as THREE from 'three';
import { COMPANY, Company, placeOf } from '../game/company.js';
import { BIOMES } from '../routes/biomes.js';
import { bake } from './scatter.js';
import { PaintMaterial, canvasTexture } from './paint.js';

// Rounder than they need to be only where it shows: a horse passes at a few metres, for half a minute.
const sides = (n) => (n <= 4 ? n : n + 4);
const cylinder = (a, b, h, n = 8, ...rest) => new THREE.CylinderGeometry(a, b, h, sides(n), ...rest), cone = (r, h, n = 8) => new THREE.ConeGeometry(r, h, sides(n));
const sphere = (r, w = 10, h = 8) => (r < 0.07 ? new THREE.SphereGeometry(r, 8, 6) : new THREE.SphereGeometry(r, w + 6, h + 3)), torus = (r, tube, a, b) => new THREE.TorusGeometry(r, tube, a, b + 8), capsule = (r, l, a, b) => new THREE.CapsuleGeometry(r, l, a, b + 6);

const G = 9.81, TAU = Math.PI * 2, mats = new Map();
const M = (color, more = {}) => { const k = color + JSON.stringify(more); if (!mats.has(k)) mats.set(k, new PaintMaterial({ color, size: 0.5, amount: 0.7, local: true, ...more })); return mats.get(k); };
const at = (geo, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, more) => { const m = new THREE.Mesh(geo, M(color, more)); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.scale.set(sx, sy, sz); return m; };
// Little meshes -> one moving part, placed at a joint.
function part(meshes, x = 0, y = 0, z = 0) { const src = new THREE.Group().add(...meshes), g = new THREE.Group(); for (const { geometry, material } of bake(src)) { const m = new THREE.Mesh(geometry, material); m.castShadow = true; g.add(m); } g.position.set(x, y, z); return g; }
// A rounded stick between two points.
function stick(a, b, r1, r2, color, more) { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), m = new THREE.Mesh(cylinder(r2, r1, d.length(), 7), M(color, more)); m.position.copy(A).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); return m; }
const ball = (x, y, z, r, color, sx = 1, sy = 1, sz = 1, more) => at(sphere(r, 10, 8), color, x, y, z, 0, 0, 0, sx, sy, sz, more);

// ---- legs ----
// How far on the stride is moves with the ground, so a foot on the floor stays where it is.
function gait(leg, v) { const f = (1.25 + 0.95 * Math.min(1, v / (3 * Math.sqrt(G * leg)))) / Math.sqrt(leg), stride = Math.max(0.9 * leg, v / f); return { stride, duty: Math.min(0.62, (1.15 * leg) / stride) }; }
// One foot at u (0 to 1) of its stride: hip angle and knee bend.
function step(u, leg, { stride, duty }) {
  const X = Math.min(0.95, (duty * stride) / 2 / leg);
  if (u < duty) return [Math.asin(X * (1 - (2 * u) / duty)), 0];
  const w = (u - duty) / (1 - duty), a = Math.asin(X); return [-a + 2 * a * (w * w * (3 - 2 * w)), Math.sin(w * Math.PI)];
}
export { gait as _gait, step as _step };
// legs: [{ hip, knee, phase }] on a group; returns how high the body sits so the standing foot touches the ground.
function walk(legs, u, leg, g, v, bend = 1.1) {
  let low = -Infinity;
  for (const l of legs) { const [a, k] = v < 0.05 ? [0, 0] : step(((u + l.phase) % 1 + 1) % 1, leg, g); l.hip.rotation.z = a; l.knee.rotation.z = -k * bend; const y = Math.cos(a) * leg * l.up + Math.cos(a - k * bend) * leg * (1 - l.up); low = Math.max(low, y); }
  return low - leg; // 0 standing, a little less mid-stride
}

// ---- four legs ----
// o: { leg, long, deep, coat, belly, dark, neck: [length, angle], head, snout, ear, tail, horns, mane, thin }
function beast(o) {
  const { leg: L, long, deep, coat } = o, dark = o.dark ?? coat, thin = o.thin ?? 0.055 * (0.5 + L), root = new THREE.Group(), body = new THREE.Group(), wide = o.wide ?? 0.8, mid = L + deep * 0.32; root.add(body);
  const trunk = o.bones ? [stick([-long / 2, mid, 0], [long / 2, mid + 0.05, 0], 0.04, 0.04, coat), ...Array.from({ length: 6 }, (_, i) => at(torus(deep * 0.42, 0.018, 5, 12), coat, long * (0.36 - i * 0.12), mid - deep * 0.3, 0, 0, Math.PI / 2, 0, wide, 1, 1)), ball(-long / 2, mid - 0.05, 0, deep * 0.25, coat)]
    : [at(capsule(deep / 2, long - deep * 0.6, 6, 12), coat, 0, mid, 0, 0, 0, Math.PI / 2, 1, 1, wide), ball(long * 0.36, mid + deep * 0.02, 0, deep * 0.52, coat, 1, 1.05, wide), ball(-long * 0.36, mid + deep * 0.04, 0, deep * 0.53, coat, 1, 1, wide * 1.02), ...(o.belly ? [ball(0, mid - deep * 0.16, 0, deep * 0.42, o.belly, long / deep * 0.9, 0.9, wide * 0.92)] : []), ...(o.extra?.(mid, deep, long) || [])];
  body.add(part(trunk));
  const [nl, na] = o.neck, neck = new THREE.Group(); neck.position.set(long * 0.42, mid + deep * 0.18, 0); body.add(neck);
  const nx = Math.cos(na) * nl, ny = Math.sin(na) * nl, h = o.head, sn = o.snout ?? h * 1.5, eye = 0x1d1a1c;
  const head = [stick([-deep * 0.12, -deep * 0.1, 0], [nx, ny, 0], deep * (o.bones ? 0.08 : 0.34), o.bones ? 0.035 : h * 0.72, coat), ball(nx + h * 0.25, ny + h * 0.15, 0, h, coat, 1.1, 0.95, 0.8), stick([nx + h * 0.4, ny + h * 0.08, 0], [nx + h * 0.4 + sn, ny - sn * 0.42, 0], h * 0.66, h * 0.4, o.face ?? coat), ball(nx + h * 0.42 + sn, ny - sn * 0.44, 0, h * 0.42, dark)];
  for (const s of [1, -1]) {
    head.push(ball(nx + h * 0.75, ny + h * 0.38, s * h * 0.6, h * 0.16, eye));
    if (o.ear) head.push(at(cone(h * 0.28, o.ear, 6), dark, nx - h * 0.1, ny + h * 0.85 + o.ear * 0.35, s * h * 0.5, s * 0.35, 0, o.lop ?? 0.25));
    if (o.horns) head.push(...o.horns(nx, ny + h * 0.8, s * h * 0.35, s));
  }
  if (o.mane) head.push(...Array.from({ length: 7 }, (_, i) => ball(nx * (i / 6) - 0.05, ny * (i / 6) + 0.06, 0, deep * 0.15, o.mane, 1.1, 1.2, 0.45)));
  neck.add(part(head));
  const tail = new THREE.Group(); tail.position.set(-long * 0.55, mid + deep * 0.22, 0); body.add(tail); if (o.tail) tail.add(part(o.tail));
  const legs = [];
  for (const [x, z, trot, run] of [[0.38, 1, 0, 0.05], [0.38, -1, 0.5, 0.2], [-0.4, 1, 0.5, 0.55], [-0.4, -1, 0, 0.68]]) {
    const hip = new THREE.Group(), knee = new THREE.Group(), up = 0.52; hip.position.set(long * x, L, z * deep * wide * 0.3); knee.position.y = -L * up;
    hip.add(part([stick([0, 0.08 * L, 0], [0, -L * up, 0], thin * (o.bones ? 0.7 : 1.9), thin * 0.95, coat), ball(0, -L * up, 0, thin * 1.02, coat)]), knee); knee.add(part([stick([0, 0, 0], [0, -L * (1 - up) + 0.03, 0], thin * 0.95, thin * 0.62, dark), ball(0.02, -L * (1 - up) + 0.035, 0, thin * 0.95, o.hoof ?? dark, 1.3, 0.6, 1)]));
    body.add(hip); legs.push({ hip, knee, up, trot, run, phase: trot });
  }
  let u = Math.random(), mix = 0;
  return { group: root, tall: mid + ny + h * 2 + (o.ear || 0), update(dt, v, time) {
    const g = gait(L, v), fast = (v * v) / (G * L) > 2.2 ? 1 : 0; mix += (fast - mix) * Math.min(1, dt * 2.5); u += (v * dt) / g.stride;
    for (const l of legs) l.phase = l.trot + (l.run - l.trot) * mix;
    const sink = walk(legs, u, L, g, v), beat = Math.sin(u * TAU), go = Math.min(1, v / 3);
    body.position.y = sink + mix * (o.hop ?? 0.09) * L * (1 + Math.sin(u * TAU + 1)) * go; body.rotation.z = mix * 0.07 * (o.hop ? 2 : 1) * Math.sin(u * TAU + 2.2);
    neck.rotation.z = v < 0.3 ? -0.5 * Math.max(0, Math.sin(time * 0.35)) ** 3 : -0.07 * beat * go; tail.rotation.set(Math.sin(time * (v < 0.3 ? 2 : 5)) * (o.wag ?? 0.15), 0, -0.5 * mix * go);
  } };
}
const antler = (x, y, z, s) => [stick([x, y, z], [x - 0.12, y + 0.26, z + s * 0.14], 0.018, 0.014, 0x8a6a48), stick([x - 0.12, y + 0.26, z + s * 0.14], [x + 0.02, y + 0.5, z + s * 0.2], 0.014, 0.007, 0x8a6a48), stick([x - 0.07, y + 0.16, z + s * 0.08], [x + 0.12, y + 0.26, z + s * 0.12], 0.012, 0.006, 0x8a6a48)];
const swept = (x, y, z, s) => [stick([x, y - 0.02, z], [x - 0.1, y + 0.13, z + s * 0.03], 0.026, 0.018, 0x5a4a3a), stick([x - 0.1, y + 0.13, z + s * 0.03], [x - 0.24, y + 0.15, z + s * 0.06], 0.018, 0.007, 0x5a4a3a)];
const lyre = (x, y, z, s) => [stick([x, y, z], [x - 0.05, y + 0.22, z + s * 0.1], 0.02, 0.014, 0x2f2620), stick([x - 0.05, y + 0.22, z + s * 0.1], [x + 0.03, y + 0.36, z + s * 0.05], 0.014, 0.006, 0x2f2620)];
const brush = (color, tip, l, r, fall = 0.5) => [stick([0, 0, 0], [-l * 0.6, -l * fall * 0.5, 0], r * 0.6, r, color), stick([-l * 0.6, -l * fall * 0.5, 0], [-l, -l * fall, 0], r, r * 0.25, tip)];
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const HORSE = { leg: 0.86, long: 1.45, deep: 0.62, neck: [0.78, 0.85], head: 0.15, snout: 0.38, ear: 0.13, hoof: 0x2a2220 };
const horse = (coat = pick([0x7a4a2a, 0x94602f, 0xd9cdb8, 0x3a2c28, 0xb98a52])) => beast({ ...HORSE, coat, dark: 0x33241d, mane: 0x2e211c, tail: brush(0x2e211c, 0x2e211c, 0.62, 0.075, 1.6) });

// ---- two legs ----
function strider({ leg: L, build, w = 0.13, r = 0.05, color, foot }) {
  const group = new THREE.Group(), body = new THREE.Group(), legs = []; group.add(body); body.add(...build(L));
  for (const s of [1, -1]) { const hip = new THREE.Group(), knee = new THREE.Group(), up = 0.48; hip.position.set(0, L, s * w); knee.position.y = -L * up; hip.add(part([stick([0, 0.05, 0], [0, -L * up, 0], r * 1.7, r, color)]), knee); knee.add(part([stick([0, 0, 0], [0, -L * (1 - up) + 0.03, 0], r, r * 0.7, color), ball(0.07, -L * (1 - up) + 0.03, 0, r * 1.3, foot ?? color, 2.1, 0.6, 1)])); body.add(hip); legs.push({ hip, knee, up, phase: s > 0 ? 0 : 0.5 }); }
  let u = 0; return { group, body, update(dt, v) { const g = gait(L, v); u += (v * dt) / g.stride; body.position.y = walk(legs, u, L, g, v, 1.3) + Math.min(1, v / 8) * 0.06 * L * (1 + Math.cos(u * TAU * 2)); return u; } };
}

// ---- wings ----
// style: { body, wing, tip, beak, span, long, beat: per second, glide: share of the time wings are held still }
function bird({ body, wing, tip = wing, beak = 0xe0a030, span = 1.2, long = 0.42, beat = 3, glide = 0.4, paper = false }) {
  const group = new THREE.Group(), r = long * 0.24, more = { side: THREE.DoubleSide }, off = Math.random() * 9;
  group.add(part(paper ? [at(cone(r * 0.9, long * 1.5, 4), body, 0, 0, 0, 0, 0, -Math.PI / 2, 1, 1, 0.5), at(cone(r * 0.5, long * 0.8, 4), body, long * 0.75, long * 0.3, 0, 0, 0, -0.9, 1, 1, 0.4), at(cone(r * 0.6, long * 0.9, 4), body, -long * 0.75, long * 0.25, 0, 0, 0, 0.8, 1, 1, 0.3)]
    : [at(capsule(r, long * 0.6, 5, 10), body, 0, 0, 0, 0, 0, Math.PI / 2), ball(long * 0.52, r * 0.4, 0, r * 0.72, body), at(cone(r * 0.28, r * 1.3, 6), beak, long * 0.52 + r * 1.1, r * 0.3, 0, 0, 0, -Math.PI / 2 - 0.15), ball(long * 0.6, r * 0.65, r * 0.5, r * 0.13, 0x1d1a1c), ball(long * 0.6, r * 0.65, -r * 0.5, r * 0.13, 0x1d1a1c), at(cone(r * 0.95, long * 0.65, 5), tip, -long * 0.72, 0, 0, 0, 0, -Math.PI / 2, 0.22, 1, 1.5)]));
  const wings = [1, -1].map((s) => {
    const flat = (pts, color) => { const g = new THREE.BufferGeometry(), a = []; for (let i = 1; i < pts.length - 1; i++) for (const p of [pts[0], pts[i], pts[i + 1]]) a.push(p[0], 0, p[1] * s); g.setAttribute('position', new THREE.Float32BufferAttribute(a, 3)); g.computeVertexNormals(); return new THREE.Mesh(g, M(color, more)); };
    const h = span / 2, c = long * (paper ? 0.55 : 0.42), inner = new THREE.Group(), outer = new THREE.Group(); inner.position.set(long * 0.08, r * 0.4, s * r * 0.5); outer.position.z = s * h * 0.45;
    inner.add(part([flat([[c * 0.55, 0], [c * 0.75, h * 0.45], [-c * 0.45, h * 0.45], [-c * 0.6, 0]], wing)]), outer); outer.add(part([flat([[c * 0.75, 0], [c * 0.3, h * 0.4], [-c * 0.15, h * 0.55], [-c * 0.45, 0]], tip)])); group.add(inner); return { inner, outer, s };
  });
  return { group, update(dt, v, time) { const t = time + off, on = Math.sin(t * 0.8) > glide * 2 - 1 ? 1 : 0.12, f = Math.sin(t * beat * TAU) * on; for (const w of wings) { w.inner.rotation.x = -w.s * (0.12 + f * 0.6); w.outer.rotation.x = -w.s * (-0.1 + Math.sin(t * beat * TAU - 0.9) * on * 0.55); } group.children[0].position.y = -f * 0.05 * span; } };
}

// ---- wheels ----
function wheel(R, color, spokes = 10, tyre = 0.035) { const m = [at(torus(R - tyre, tyre, 6, 20), 0x2a2a30), at(cylinder(tyre * 2, tyre * 2, 0.12, 8), color, 0, 0, 0, Math.PI / 2)]; for (let i = 0; i < spokes; i++) { const a = (i / spokes) * TAU; m.push(stick([0, 0, 0], [Math.cos(a) * (R - tyre), Math.sin(a) * (R - tyre), 0], tyre * 0.35, tyre * 0.35, color)); } return m; }
const rolls = (list) => (dt, v) => { for (const [g, R] of list) g.rotation.z -= (v * dt) / R; };
// Someone sitting: hips at (x, y). hat: 'top' | 'cap' | 'boater'
function sitter(x, y, z, coat, hat = 'top', reach = 0.42) {
  const skin = 0xe0ac84, ink = 0x26242c, m = [at(capsule(0.15, 0.3, 5, 10), coat, x, y + 0.28, z, 0, 0, -0.08), ball(x + 0.04, y + 0.74, z, 0.12, skin), stick([x, y + 0.05, z], [x + 0.36, y + 0.06, z], 0.1, 0.08, ink), stick([x + 0.36, y + 0.06, z], [x + 0.42, y - 0.36, z], 0.07, 0.06, ink)];
  for (const s of [1, -1]) m.push(stick([x + 0.02, y + 0.46, z + s * 0.16], [x + reach, y + 0.3, z + s * 0.12], 0.05, 0.04, coat));
  if (hat === 'top') m.push(at(cylinder(0.11, 0.1, 0.2, 9), ink, x + 0.03, y + 0.93, z), at(cylinder(0.18, 0.18, 0.02, 10), ink, x + 0.03, y + 0.83, z)); else if (hat === 'boater') m.push(at(cylinder(0.12, 0.12, 0.09, 9), 0xe8d08a, x + 0.03, y + 0.88, z), at(cylinder(0.2, 0.2, 0.02, 10), 0xe8d08a, x + 0.03, y + 0.83, z)); else m.push(ball(x + 0.03, y + 0.8, z, 0.125, 0x7a5a3a, 1.1, 0.6, 1.05));
  return m;
}
// Puffs of smoke or steam left behind.
function smoke(x, y, z, { size = 0.5, color = 0xf0ead8, n = 7, life = 2.6, rate = 0.38 } = {}) {
  const group = new THREE.Group(); group.name = 'smoke'; const mat = new PaintMaterial({ color, size: 0.9, transparent: true, opacity: 0.75, depthWrite: false }), geo = sphere(1, 8, 6), puffs = Array.from({ length: n }, () => { const m = new THREE.Mesh(geo, mat); m.visible = false; group.add(m); return { m, age: 99, back: 0 }; }); let next = 0;
  return { group, update(dt, v) { next -= dt * (0.4 + v / 6); if (next <= 0) { const p = puffs.reduce((a, b) => (b.age > a.age ? b : a)); p.age = 0; p.back = 0; next = rate; } for (const p of puffs) { p.age += dt; p.back += v * 0.85 * dt; const k = p.age / life; p.m.visible = k < 1; if (k < 1) { p.m.position.set(x - p.back, y + k * size * 4, z + Math.sin(p.age * 3) * 0.1); p.m.scale.setScalar(size * (0.35 + k) * (1 - k * k)); } } } };
}
const joined = (group, ...ups) => ({ group, update: (dt, v, time) => { for (const u of ups) u(dt, v, time); } });

const MAKE = {
  horse: () => horse(),
  deer: (i) => beast({ leg: 0.78, long: 1.05, deep: 0.42, coat: 0xa8693a, belly: 0xe0c090, dark: 0x5a3a26, neck: [0.55, 1.05], head: 0.1, snout: 0.2, ear: 0.17, thin: 0.04, horns: i ? null : antler, tail: [ball(-0.04, -0.02, 0, 0.07, 0xf4e8d0)], hop: 0.2 }),
  hare: () => beast({ leg: 0.2, long: 0.42, deep: 0.19, coat: 0xa88256, belly: 0xe8d8b8, neck: [0.12, 0.9], head: 0.075, snout: 0.05, ear: 0.24, lop: 0.5, thin: 0.02, tail: [ball(-0.02, 0, 0, 0.045, 0xf4ecd8)], hop: 0.5 }),
  farmdog: () => beast({ leg: 0.36, long: 0.68, deep: 0.27, coat: 0xc99a5a, belly: 0xf0dcb0, dark: 0x5a3e28, neck: [0.24, 0.9], head: 0.11, snout: 0.13, ear: 0.13, lop: 1.3, thin: 0.034, tail: brush(0xc99a5a, 0xf0dcb0, 0.34, 0.045, -0.9), wag: 0.5 }),
  sheepdog: () => beast({ leg: 0.37, long: 0.74, deep: 0.3, coat: 0x2c2a30, belly: 0xf0e8d8, dark: 0x2c2a30, face: 0xf0e8d8, neck: [0.24, 0.8], head: 0.11, snout: 0.14, ear: 0.11, lop: 0.7, thin: 0.034, tail: brush(0x2c2a30, 0xf0e8d8, 0.42, 0.065, 0.3), extra: (y, d, l) => [ball(l * 0.42, y + d * 0.05, 0, d * 0.5, 0xf0e8d8, 0.8, 1, 0.84)], wag: 0.3 }),
  goats: (i) => beast({ leg: 0.42, long: 0.78, deep: 0.36, coat: [0xf0e6d2, 0x8a6a4c, 0x4a4040][i % 3], dark: 0x4a3c32, neck: [0.32, 0.95], head: 0.1, snout: 0.16, ear: 0.12, lop: 1.4, thin: 0.036, horns: swept, tail: [stick([0, 0, 0], [-0.09, 0.1, 0], 0.04, 0.02, 0xf0e6d2)], extra: (y, d, l) => [at(cone(0.04, 0.16, 6), 0xe8dcc4, l * 0.42 + 0.44, y + 0.17, 0, Math.PI)] }),
  fox: () => beast({ leg: 0.27, long: 0.58, deep: 0.2, coat: 0xd0642a, belly: 0xf4e6d0, dark: 0x33241f, neck: [0.17, 0.75], head: 0.09, snout: 0.13, ear: 0.13, thin: 0.026, tail: brush(0xd0642a, 0xf8f0e0, 0.5, 0.08, 0.35), hop: 0.2 }),
  antelope: () => beast({ leg: 0.72, long: 0.95, deep: 0.4, coat: 0xc98a4a, belly: 0xf6ecd8, dark: 0x4a3224, neck: [0.45, 1.05], head: 0.09, snout: 0.18, ear: 0.13, thin: 0.034, horns: lyre, tail: [ball(-0.03, -0.03, 0, 0.07, 0xf6ecd8)], hop: 0.28 }),
  camel: () => beast({ leg: 1.12, long: 1.5, deep: 0.66, coat: 0xc99f64, dark: 0x8a6a40, neck: [1.05, 0.72], head: 0.15, snout: 0.27, ear: 0.08, thin: 0.075, hoof: 0x9a7a50, tail: brush(0xc99f64, 0x8a6a40, 0.45, 0.04, 1.8), extra: (y, d) => [ball(-0.05, y + d * 0.52, 0, 0.36, 0xb98e54, 1.15, 1.1, 0.7), at(cylinder(0.42, 0.5, 0.12, 9), 0xb8402b, -0.05, y + d * 0.52, 0, 0, 0, 0, 1, 1, 0.82)] }),
  clockhorse: () => { const b = beast({ ...HORSE, coat: 0xc99a3c, dark: 0x7a4f22, mane: 0x8a5a2a, hoof: 0x5a3a1c, tail: brush(0x8a5a2a, 0xd8b050, 0.5, 0.05, 1.5), extra: (y, d, l) => [-0.3, 0, 0.3].flatMap((x) => [1, -1].map((s) => at(torus(0.12, 0.03, 5, 10), 0x7a4f22, l * x, y, s * d * 0.4))) }), key = part([at(cylinder(0.02, 0.02, 0.3, 6), 0x5a3a1c, 0, 0.12, 0), at(torus(0.1, 0.03, 6, 12), 0xe0b84a, 0.11, 0.33, 0), at(torus(0.1, 0.03, 6, 12), 0xe0b84a, -0.11, 0.33, 0)], -0.1, 1.36, 0); b.group.children[0].add(key); return joined(b.group, b.update, (dt, v) => { key.rotation.y += dt * (1 + v * 0.5); }); },
  bonehorse: () => beast({ ...HORSE, coat: 0xeee6d0, dark: 0xd8ccb0, hoof: 0x3a3430, ear: 0, bones: true, thin: 0.045, tail: brush(0xe0d8c0, 0xe0d8c0, 0.5, 0.02, 1.4) }),
  ostrich: () => { const L = 1.15, neck = part([stick([0, 0, 0], [0.16, 0.55, 0], 0.07, 0.045, 0xe0a890), stick([0.16, 0.55, 0], [0.2, 0.95, 0], 0.045, 0.04, 0xe0a890), ball(0.24, 1, 0, 0.085, 0xe0a890, 1.2, 0.9, 0.9), at(cone(0.045, 0.16, 6), 0xd08a50, 0.38, 0.98, 0, 0, 0, -Math.PI / 2 - 0.1, 1, 1, 1.4), ball(0.27, 1.04, 0.07, 0.022, 0x1d1a1c), ball(0.27, 1.04, -0.07, 0.022, 0x1d1a1c)], 0.42, L + 0.28, 0);
    const b = strider({ leg: L, w: 0.14, r: 0.05, color: 0xe0a890, foot: 0xb08070, build: () => [part([ball(0, L + 0.24, 0, 0.42, 0x2c2a30, 1.3, 0.9, 0.85), ball(-0.5, L + 0.36, 0, 0.2, 0xf4ecdc, 1.3, 1, 0.9), ball(0, L + 0.2, 0.32, 0.24, 0x3a363e, 1.5, 0.9, 0.5), ball(0, L + 0.2, -0.32, 0.24, 0x3a363e, 1.5, 0.9, 0.5), ball(-0.18, L + 0.12, 0.36, 0.12, 0xf4ecdc, 1.6, 0.7, 0.4), ball(-0.18, L + 0.12, -0.36, 0.12, 0xf4ecdc, 1.6, 0.7, 0.4)]), neck] }); return joined(b.group, (dt, v) => { const u = b.update(dt, v); neck.rotation.z = -0.12 * Math.min(1, v / 8) + 0.05 * Math.sin(u * TAU * 2); }); },
  lamppost: () => { const L = 0.8, iron = 0x2c4038, b = strider({ leg: L, w: 0.16, r: 0.05, color: iron, build: () => [part([at(cylinder(0.14, 0.24, 0.22, 8), iron, 0, L + 0.08, 0), at(cylinder(0.055, 0.075, 1.9, 8), iron, 0, L + 1.1, 0), at(torus(0.08, 0.03, 5, 10), iron, 0, L + 1.6, 0, Math.PI / 2), at(cylinder(0.24, 0.15, 0.42, 6), 0xffe39a, 0, L + 2.28, 0, 0, 0, 0, 1, 1, 1, { emissive: 0xffc860, emissiveIntensity: 0.8 }), at(cone(0.32, 0.26, 6), iron, 0, L + 2.62, 0), ball(0, L + 2.8, 0, 0.06, iron), stick([-0.3, L + 1.9, 0], [0.3, L + 1.9, 0], 0.025, 0.025, iron)])] }); return joined(b.group, (dt, v, time) => { b.update(dt, v); b.body.rotation.x = Math.sin(time * 2.2) * 0.05; b.body.rotation.z = -Math.min(0.14, v * 0.014); }); },
  eagle: () => bird({ body: 0x5a3c26, wing: 0x6a4a2e, tip: 0x33241a, span: 2.1, long: 0.8, beat: 1.4, glide: 0.75 }),
  gulls: () => bird({ body: 0xf8f4ea, wing: 0xa8b4bc, tip: 0x3a3c44, span: 1.25, long: 0.48, beat: 2.6, glide: 0.5 }),
  parrots: (i) => bird({ body: [0xd8342a, 0x2a8ac0, 0x3aa84a][i % 3], wing: [0xe8b030, 0x2a6ab0, 0x2a8a4a][i % 3], tip: [0x2a6ab0, 0xe8b030, 0xd8342a][i % 3], beak: 0x33302c, span: 1, long: 0.5, beat: 4, glide: 0.2 }),
  pigeons: (i) => bird({ body: [0x7a8698, 0x9aa4b0, 0xe8e0d4][i % 3], wing: [0x94a0b0, 0x7a8698, 0xd8d0c4][i % 3], tip: 0x4a5264, beak: 0x8a6a5a, span: 0.68, long: 0.32, beat: 5.5, glide: 0.15 }),
  paperbirds: (i) => bird({ body: [0xf4ecdc, 0xe88a7a, 0x8ac0c8][i % 3], wing: [0xfbf6ea, 0xf0a090, 0xa0d4d8][i % 3], span: 1.15, long: 0.5, beat: 1.9, glide: 0.2, paper: true }),
  dolphins: (i) => { const c = 0x5a7a94, g = new THREE.Group(), body = part([at(capsule(0.27, 1.1, 6, 12), c, 0, 0, 0, 0, 0, Math.PI / 2, 1, 1, 0.9), ball(0.1, -0.08, 0, 0.25, 0xd8e0e0, 2.7, 0.9, 0.85), ball(0.78, 0, 0, 0.23, c, 1.2, 1, 0.95), stick([0.9, -0.04, 0], [1.24, -0.08, 0], 0.09, 0.05, c), at(cone(0.14, 0.38, 4), c, -0.1, 0.38, 0, 0, 0, 0.5, 1, 1, 0.3), stick([-0.6, 0, 0], [-1.3, 0, 0], 0.22, 0.06, c), at(cone(0.16, 0.5, 4), c, 0.4, -0.2, 0.3, 0.9, 0, 0.5, 1, 1, 0.3), at(cone(0.16, 0.5, 4), c, 0.4, -0.2, -0.3, -0.9, 0, 0.5, 1, 1, 0.3), at(cone(0.3, 0.3, 3), c, -1.42, 0, 0, 0, 0, -Math.PI / 2, 0.2, 1, 1.2)]); g.add(body); return joined(g, (dt, v, time) => { g.scale.setScalar(2.2); const u = time * 1.5 + i * 1.7, y = Math.sin(u); body.position.y = -0.5 + y * 1.25; body.rotation.z = Math.cos(u) * 0.65; }); },
  whale: () => { const c = 0x86a8c4, g = new THREE.Group(), tail = part([stick([0, 0, 0], [-2.4, 0.2, 0], 0.75, 0.2, c), at(cone(1, 1.3, 3), c, -2.9, 0.25, 0.7, 0, 0.5, -Math.PI / 2, 0.16, 1, 1), at(cone(1, 1.3, 3), c, -2.9, 0.25, -0.7, 0, -0.5, -Math.PI / 2, 0.16, 1, 1)], -3, 0.1, 0), fins = [1, -1].map((s) => part([at(cone(0.55, 2.6, 4), c, 0, 0, s * 1.2, s * Math.PI / 2, 0, 0, 1, 1, 0.25)], 1.6, -0.6, s * 1.1)); g.add(part([at(capsule(1.4, 4.4, 8, 14), c, 0, 0, 0, 0, 0, Math.PI / 2, 1, 1, 0.95), ball(0.8, -0.45, 0, 1.25, 0xe6e8e0, 2.4, 0.85, 0.92), ball(2.9, 0.1, 1.2, 0.12, 0x1d1a1c), ball(2.9, 0.1, -1.2, 0.12, 0x1d1a1c), at(cone(0.35, 0.7, 4), c, -2, 1.45, 0, 0, 0, 0.6, 1, 1, 0.3)]), tail, ...fins); const big = new THREE.Group(); g.scale.setScalar(1.7); big.add(g); return joined(big, (dt, v, time) => { const w = time * 0.9; tail.rotation.z = Math.sin(w) * 0.28; g.children[0].rotation.z = Math.cos(w) * 0.03; fins.forEach((f, i) => { f.rotation.x = Math.sin(w - 0.8) * 0.3 * (i ? 1 : -1); }); }); },
  highwheel: () => { const R = 0.7, g = new THREE.Group(), big = part(wheel(R, 0xb8bcc4, 16, 0.022), 0, R, 0), small = part(wheel(0.22, 0xb8bcc4, 8, 0.02), -0.92, 0.22, 0), crank = part([stick([0, 0, 0.09], [0, -0.15, 0.09], 0.015, 0.015, 0x7a7e86), stick([0, 0, -0.09], [0, 0.15, -0.09], 0.015, 0.015, 0x7a7e86)], 0, R, 0), coat = pick([0x7a3030, 0x2f5a50, 0x3a4a78]), legs = [1, -1].map((s) => { const hip = new THREE.Group(), knee = new THREE.Group(); hip.position.set(-0.2, R * 2 + 0.12, s * 0.12); knee.position.y = -0.44; hip.add(part([stick([0, 0, 0], [0, -0.44, 0], 0.08, 0.06, 0x2c2a34)]), knee); knee.add(part([stick([0, 0, 0], [0, -0.46, 0], 0.055, 0.04, 0xe8dcc0), ball(0.05, -0.47, 0, 0.05, 0x26242c, 1.8, 0.7, 1)])); g.add(hip); return { hip, knee, s }; });
    const b = sitter(-0.2, R * 2 + 0.1, 0, coat, 'top', 0.3); b.splice(2, 2); g.add(big, small, crank, part([...b, stick([0, R * 2 + 0.04, 0], [0, R + 0.02, 0.07], 0.018, 0.018, 0x2c2a34), stick([0, R * 2 + 0.04, 0], [-0.5, R * 1.75, 0], 0.025, 0.025, 0x2c2a34), stick([-0.5, R * 1.75, 0], [-0.92, 0.24, 0], 0.025, 0.02, 0x2c2a34), stick([0.08, R * 2 + 0.42, -0.3], [0.08, R * 2 + 0.42, 0.3], 0.014, 0.014, 0x2c2a34), stick([0, R * 2, 0], [0.08, R * 2 + 0.42, 0], 0.018, 0.014, 0x2c2a34), ball(-0.2, R * 2 + 0.05, 0, 0.12, 0x5a3a26, 1.3, 0.5, 1)]));
    let a = 0; const put = () => { for (const { hip, knee, s } of legs) { const px = Math.sin(a) * 0.15 * -s, py = R - Math.cos(a) * 0.15 * s, dx = px - hip.position.x, dy = py - hip.position.y, d = Math.min(0.895, Math.hypot(dx, dy)), k = Math.acos((0.44 ** 2 + d * d - 0.46 ** 2) / (2 * 0.44 * d)), base = Math.atan2(dx, -dy); hip.rotation.z = base + k; const kx = Math.sin(base + k) * 0.44, ky = -Math.cos(base + k) * 0.44; knee.rotation.z = Math.atan2(dx - kx, -(dy - ky)) - hip.rotation.z; } };
    return joined(g, rolls([[big, R], [small, 0.22]]), (dt, v) => { a -= (v * dt) / R; crank.rotation.z = a; put(); }); },
  motorcar: () => { const g = new THREE.Group(), c = pick([0xb03028, 0x2f5a50, 0x2a4a80]), gold = 0xd8a840, W = [[0.85, 0.37], [-0.75, 0.46]].flatMap(([x, R]) => [1, -1].map((s) => [part(wheel(R, 0xe8c070, 12, 0.05), x, R, s * 0.62), R])), body = new THREE.Group(), puff = smoke(-1.2, 0.4, 0.2, { size: 0.24, color: 0xd8d4cc, n: 5, life: 1.2 });
    const box = (w, h, d, col, x, y, z, rz = 0) => at(new THREE.BoxGeometry(w, h, d), col, x, y, z, 0, 0, rz); body.add(part([box(2.2, 0.12, 0.8, c, 0, 0.62, 0), box(0.7, 0.42, 0.72, c, 0.85, 0.85, 0), box(0.08, 0.4, 0.66, gold, 1.23, 0.85, 0), box(0.55, 0.5, 0.95, c, -0.5, 0.88, 0), box(0.14, 0.55, 0.95, 0x5a3426, -0.78, 1.28, 0, 0.12), box(0.5, 0.12, 0.88, 0x6a3e2c, -0.48, 1.16, 0), ball(1.15, 1.05, 0.42, 0.11, gold), ball(1.15, 1.05, -0.42, 0.11, gold), stick([0.42, 0.95, 0.2], [0.1, 1.42, 0.2], 0.02, 0.02, 0x2a2a30), at(torus(0.16, 0.018, 5, 14), 0x2a2a30, 0.09, 1.43, 0.2, 0, Math.PI / 2, 0.5), ...[1, -1].flatMap((s) => [box(0.8, 0.04, 0.24, c, 0.85, 0.82, s * 0.62), box(0.95, 0.04, 0.26, c, -0.75, 1, s * 0.63)]), ...sitter(-0.5, 1.2, 0.22, 0xd8c8a0, 'cap', 0.5), ...sitter(-0.5, 1.2, -0.22, 0x8a5a80, 'boater', 0.3)])); g.add(...W.map((w) => w[0]), body, puff.group); return joined(g, rolls(W), puff.update, (dt, v, time) => { body.position.y = Math.sin(time * 31) * 0.008 + Math.sin(time * 5) * 0.012 * Math.min(1, v); }); },
  carriage: () => { const g = new THREE.Group(), h = horse(0x5a3a28), c = 0x2c4a40, gold = 0xd8a840, W = [[-1.05, 0.46], [-2.55, 0.6]].flatMap(([x, R]) => [1, -1].map((s) => [part(wheel(R, 0xc8483a, 12, 0.04), x, R, s * 0.72), R])); h.group.position.x = 1.15; const box = (w, hh, d, col, x, y, z, rz = 0) => at(new THREE.BoxGeometry(w, hh, d), col, x, y, z, 0, 0, rz), body = part([box(1.5, 0.75, 1.05, c, -1.95, 1.15, 0), box(1.6, 0.08, 1.12, gold, -1.95, 1.52, 0), box(1.3, 0.1, 0.9, 0x26242c, -1.95, 0.75, 0), at(cylinder(0.62, 0.62, 1.08, 8, 1, false, 0, Math.PI), 0x33302e, -2.25, 1.55, 0, Math.PI / 2, 0, 0, 1, 1, 0.95), box(0.5, 0.5, 0.95, c, -1, 1.25, 0), ...sitter(-1.0, 1.55, 0, 0x26304a, 'top', 0.55), ...sitter(-2.2, 1.35, 0.24, 0xa04a6a, 'boater', 0.3), ...[1, -1].map((s) => stick([-0.9, 0.8, s * 0.4], [1.5, 1.05, s * 0.36], 0.03, 0.025, 0x6a4428)), stick([-0.45, 1.88, 0.1], [1.7, 1.55, 0.1], 0.008, 0.008, 0x26242c)]); g.add(h.group, body, ...W.map((w) => w[0])); return joined(g, h.update, rolls(W), (dt, v, time) => { body.position.y = Math.sin(time * 6) * 0.012 * Math.min(1, v); }); },
  balloon: () => { const map = canvasTexture(256, 64, (x, w, h) => { for (let i = 0; i < 16; i++) { x.fillStyle = i % 2 ? '#f1dfb0' : '#c0432f'; x.fillRect((i * w) / 16, 0, w / 16 + 1, h); } x.fillStyle = '#26304a'; x.fillRect(0, h * 0.42, w, h * 0.14); x.fillStyle = '#d8a840'; x.fillRect(0, h * 0.4, w, 3); x.fillRect(0, h * 0.57, w, 3); }), g = new THREE.Group(), pts = [[0.01, 11], [2.2, 10.7], [3.9, 9.4], [4.4, 7.4], [3.8, 5.2], [2.2, 3.2], [0.9, 1.9], [0.8, 1.7]].map(([r, y]) => new THREE.Vector2(r, y)).reverse(), bag = new THREE.Mesh(new THREE.LatheGeometry(new THREE.SplineCurve(pts).getPoints(24), 32), new PaintMaterial({ map, size: 1.6, local: true, side: THREE.DoubleSide })); bag.castShadow = true;
    const basket = [at(cylinder(0.62, 0.52, 0.75, 9), 0xa8753e, 0, -0.9, 0), at(torus(0.62, 0.06, 6, 14), 0x6a4428, 0, -0.52, 0, Math.PI / 2), ...sitter(-0.1, -1, 0.15, 0x3a4a78, 'top', 0.3)]; for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; basket.push(stick([Math.cos(a) * 0.6, -0.5, Math.sin(a) * 0.6], [Math.cos(a) * 0.85, 1.75, Math.sin(a) * 0.85], 0.015, 0.015, 0x6a4428)); } g.add(bag, part(basket)); return joined(g, (dt, v, time) => { g.children[0].rotation.y += dt * 0.05; g.children[0].rotation.z = Math.sin(time * 0.4) * 0.02; }); },
  flyer: () => { const g = new THREE.Group(), body = new THREE.Group(), cloth = 0xf0dfb4, wood = 0x8a5a32, box = (w, h, d, col, x, y, z, rx = 0, rz = 0) => at(new THREE.BoxGeometry(w, h, d), col, x, y, z, rx, 0, rz), m = [...sitter(0.1, 0.05, 0, 0x6a4a30, 'cap', 0.4), stick([1, 0, 0], [-3.4, 0.35, 0], 0.09, 0.05, wood), stick([0.6, -0.6, 0.5], [0.6, 1.6, 0.5], 0.03, 0.03, wood), stick([0.6, -0.6, -0.5], [0.6, 1.6, -0.5], 0.03, 0.03, wood), box(0.6, 0.35, 0.4, 0x5a5e66, 0.75, 0.1, 0), box(0.8, 0.03, 2.2, cloth, -3.2, 0.45, 0), box(0.8, 0.8, 0.03, 0xb8402b, -3.4, 0.8, 0), at(torus(0.26, 0.03, 5, 14), 0x2a2a30, 0.6, -0.75, 0.5), at(torus(0.26, 0.03, 5, 14), 0x2a2a30, 0.6, -0.75, -0.5)]; for (const y of [-0.15, 1.5]) for (const s of [1, -1]) m.push(box(1.25, 0.04, 3.6, cloth, 0.35, y + 0.12, s * 1.8, -s * 0.06)); for (const s of [1, -1]) for (const z of [1.6, 3.1]) m.push(stick([0.8, -0.1, s * z], [0.8, 1.6, s * z], 0.025, 0.025, wood), stick([-0.1, -0.1, s * z], [-0.1, 1.6, s * z], 0.025, 0.025, wood)); const prop = part([box(0.05, 2, 0.16, wood, 0, 0, 0), ball(0, 0, 0, 0.1, 0xd8a840)], 1.15, 0.12, 0); body.add(part(m), prop); g.add(body); return joined(g, (dt, v, time) => { prop.rotation.x += dt * 24; body.rotation.x = Math.sin(time * 1.3) * 0.16; body.rotation.z = Math.sin(time * 0.9) * 0.07; body.position.y = Math.sin(time * 0.8) * 0.7; }); },
  rowers: () => { const g = new THREE.Group(), hull = part([at(capsule(0.3, 7.4, 6, 10), 0x8a4a2a, 0, 0.05, 0, 0, 0, Math.PI / 2, 0.75, 1, 1), at(new THREE.BoxGeometry(6.6, 0.04, 0.4), 0xd8a860, 0, 0.26, 0)]), crew = [2.2, 0.9, -0.4, -1.7].map((x, i) => { const p = new THREE.Group(), s = i % 2 ? 1 : -1; p.position.set(x, 0.3, 0); const man = part([at(capsule(0.14, 0.32, 5, 9), 0xf4ecdc, 0, 0.3, 0), at(torus(0.145, 0.02, 5, 12), 0x3a5a90, 0, 0.36, 0, Math.PI / 2), ball(0, 0.74, 0, 0.115, 0xe0ac84), at(cylinder(0.17, 0.17, 0.02, 9), 0xe8d08a, 0, 0.83, 0), at(cylinder(0.11, 0.11, 0.08, 9), 0xe8d08a, 0, 0.87, 0), stick([0, 0.5, 0.12], [-0.42, 0.4, 0.08], 0.045, 0.035, 0xe0ac84), stick([0, 0.5, -0.12], [-0.42, 0.4, -0.08], 0.045, 0.035, 0xe0ac84)]), oar = part([stick([0, 0, 0], [0, -0.5, s * 2.8], 0.025, 0.025, 0xe0c080), at(new THREE.BoxGeometry(0.22, 0.03, 0.6), 0x3a5a90, 0, -0.55, s * 3)], -0.3, 0.42, 0); p.add(man, oar); return { p, man, oar, s }; }); g.add(hull, ...crew.map((c) => c.p)); return joined(g, (dt, v, time) => { const u = time * Math.min(3.8, 1 + v * 0.55); for (const c of crew) { c.man.rotation.z = Math.sin(u) * 0.35; c.oar.rotation.y = c.s * Math.sin(u) * 0.55; c.oar.rotation.x = -c.s * (Math.cos(u) > 0 ? 0 : 0.18); } hull.position.x = Math.sin(u) * 0.12; }); },
  steamer: () => { const g = new THREE.Group(), box = (w, h, d, c, x, y, z) => at(new THREE.BoxGeometry(w, h, d), c, x, y, z), white = 0xf6eedc, red = 0xb8402b, w = [1, -1].map((s) => part([at(torus(1.5, 0.08, 6, 18), red), ...Array.from({ length: 10 }, (_, i) => { const a = (i / 10) * TAU; return at(new THREE.BoxGeometry(0.75, 0.05, 0.9), 0xd8a860, Math.cos(a) * 1.3, Math.sin(a) * 1.3, 0, 0, 0, a); })], -0.6, 0.75, s * 2.6)), puff = smoke(1.5, 7.4, 0, { size: 1.3, color: 0x9a9498, n: 9, life: 4.5, rate: 0.7 });
    const m = [at(capsule(1.9, 11, 8, 12), 0x26304a, 0, 0.35, 0, 0, 0, Math.PI / 2, 0.55, 1, 1), box(13, 0.25, 3.7, red, 0, 1.4, 0), box(9.5, 1.5, 3, white, -0.6, 2.2, 0), box(10.5, 0.15, 3.6, 0xd8a860, -0.6, 3, 0), box(5.5, 1.2, 2.4, white, -0.4, 3.6, 0), box(6.2, 0.14, 3, red, -0.4, 4.25, 0), at(cylinder(0.42, 0.42, 3.4, 10), 0x26242c, 1.5, 5.6, 0), at(cylinder(0.45, 0.45, 0.5, 10), red, 1.5, 6.8, 0), box(1.6, 1.1, 1.8, white, 3.4, 3.6, 0), stick([-5.5, 1.5, 0], [-5.5, 5, 0], 0.06, 0.04, 0x8a5a32), at(new THREE.PlaneGeometry(1.3, 0.8), red, -6.2, 4.5, 0, 0, 0, 0, 1, 1, 1, { side: THREE.DoubleSide })]; for (const s of [1, -1]) { m.push(at(cylinder(1.75, 1.75, 0.9, 10, 1, false, -Math.PI / 2, Math.PI), white, -0.6, 0.95, s * 2.6, Math.PI / 2, 0, 0)); for (let i = 0; i < 7; i++) m.push(box(0.55, 0.6, 0.06, 0x5a8a98, -4.4 + i * 1.25, 2.3, s * 1.51)); for (let i = 0; i < 4; i++) m.push(box(0.5, 0.5, 0.06, 0x5a8a98, -2.4 + i * 1.3, 3.65, s * 1.21)); } g.add(part(m), ...w, puff.group); return joined(g, puff.update, (dt, v, time) => { for (const p of w) p.rotation.z -= (v * dt) / 1.2; g.children[0].rotation.x = Math.sin(time * 0.7) * 0.012; }); },
  train: () => { const g = new THREE.Group(), box = (w, h, d, c, x, y, z) => at(new THREE.BoxGeometry(w, h, d), c, x, y, z), green = 0x2f5a44, black = 0x2a2a30, red = 0xb03a2c, gold = 0xd8a840, W = [], puff = smoke(2.9, 3.9, 0, { size: 1, color: 0xece6da, n: 10, life: 3.4, rate: 0.5 }), rods = [1, -1].map((s) => part([box(2.6, 0.09, 0.07, 0xb8bcc4, 0, 0, 0)], 0.35, 0.7, s * 0.86));
    const add = (x, R, spokes) => { for (const s of [1, -1]) W.push([part(wheel(R, red, spokes, 0.06), x, R, s * 0.72), R]); }; add(-0.85, 0.7, 10); add(0.35, 0.7, 10); add(1.55, 0.7, 10); add(2.9, 0.4, 8); add(-3.3, 0.45, 8); add(-4.7, 0.45, 8);
    const m = [box(6.2, 0.22, 1.5, black, 0.3, 0.98, 0), at(cylinder(0.72, 0.72, 3.9, 12), green, 1.35, 1.85, 0, 0, 0, Math.PI / 2), at(cylinder(0.76, 0.76, 0.12, 12), gold, 0.3, 1.85, 0, 0, 0, Math.PI / 2), at(cylinder(0.76, 0.76, 0.12, 12), gold, 2.2, 1.85, 0, 0, 0, Math.PI / 2), at(cylinder(0.74, 0.74, 0.5, 12), black, 3.2, 1.85, 0, 0, 0, Math.PI / 2), at(cylinder(0.3, 0.2, 0.95, 10), black, 2.9, 2.95, 0), at(cylinder(0.36, 0.36, 0.1, 10), gold, 2.9, 3.4, 0), ball(1.4, 2.62, 0, 0.32, gold), box(1.6, 1.7, 1.8, green, -1.5, 1.95, 0), box(2, 0.12, 2.1, black, -1.5, 2.88, 0), box(0.6, 0.6, 0.05, 0xf0d890, -1.4, 2.35, 0.91), box(0.6, 0.6, 0.05, 0xf0d890, -1.4, 2.35, -0.91), box(0.2, 0.3, 1.9, red, 3.5, 1, 0), ball(3.45, 2.35, 0, 0.16, gold), box(2.5, 1.1, 1.7, green, -4, 1.55, 0), box(2.3, 0.35, 1.4, 0x1f1d22, -4, 2.2, 0)]; const cars = new THREE.Group(); // two carriages
    for (const k of [0, 1]) { const x = -8.6 - k * 6.6; m.push(box(6, 0.2, 1.5, black, x, 0.9, 0), box(5.9, 1.05, 1.95, k ? 0x7a3a2e : 0x8a4434, x, 1.5, 0), box(5.9, 0.95, 1.9, 0xf0dcae, x, 2.45, 0), box(6.2, 0.14, 2.2, black, x, 3, 0)); for (let i = 0; i < 6; i++) for (const s of [1, -1]) m.push(box(0.62, 0.62, 0.05, 0x5a8a98, x - 2.3 + i * 0.92, 2.45, s * 0.97)); add(x - 2, 0.42, 8); add(x + 2, 0.42, 8); }
    g.add(part(m), cars, puff.group, ...rods, ...W.map((w) => w[0])); let a = 0; return joined(g, rolls(W), puff.update, (dt, v) => { a -= (v * dt) / 0.7; for (const r of rods) { r.position.x = 0.35 + Math.cos(a) * 0.3; r.position.y = 0.7 + Math.sin(a) * 0.3; } }); },
};
// A speck of every kind of material the figures use.
function warmUp() {
  const g = part([ball(0, 0, 0, 0.01, 0xffffff), ball(0, 0, 0, 0.01, 0xfffffe, 1, 1, 1, { side: THREE.DoubleSide })]), map = canvasTexture(4, 4, () => {}), geo = sphere(0.01, 6, 4);
  g.add(new THREE.Mesh(geo, new PaintMaterial({ map, size: 1.6, local: true, side: THREE.DoubleSide })), new THREE.Mesh(geo, new PaintMaterial({ color: 0xffffff, size: 0.9, transparent: true, opacity: 0.75, depthWrite: false })), new THREE.InstancedMesh(geo, M(0xffffff), 1));
  g.traverse((o) => { o.frustumCulled = false; }); return g;
}
export const buildCreature = (id, i = 0) => MAKE[id](i);

// Places in a group: [metres back, metres out, metres up].
const FORM = { verge: (i) => [-i * 2.3, (i % 2) * 0.45, 0], air: (i) => [-Math.ceil(i / 2) * 1.2, (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.9, (i % 3) * 0.35], sea: (i) => [-i * 2.4, (i % 2) * 2.2, 0] };
const RAIL = [14, 17, 20, 24, 28]; // metres from the road to the train: the first clear one
const SMALL = new Set(['hare', 'fox', 'farmdog', 'sheepdog', 'goats']); // a camera sees over these
const _p = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), _side = new THREE.Vector3(), _q = new THREE.Quaternion();

// Puts the company of the moment into the world. One party at a time, so at most six figures.
export class Companions {
  constructor(scene, { ground, things, road = 2.6, often, city = false, random }) { Object.assign(this, { scene, ground, things, road, city }); this.logic = new Company({ often, random }); this.shown = null; this.time = 0; this.near = { at: null, list: [] };
    this.warm = warmUp(); scene.add(this.warm); // every kind of shader is made with the world, not when the first horse turns up
  }

  // w: { place(metres ahead) -> point on the road, way, pos } from the scene; x: what Company.update needs
  update(dt, w, x) {
    this.time += dt; const st = w.pos; this.warm?.position.set(st.x, st.y + 0.3, st.z);
    if (!this.near.at || Math.hypot(st.x - this.near.at.x, st.z - this.near.at.z) > 12) this.near = { at: { x: st.x, z: st.z }, list: this.things ? this.things(st, 150) : [] };
    const n0 = this.logic.now, news = x ? this.logic.update(dt, { ...x, clear: (rel, off, wide) => this._free(w, rel, off, wide), lane: (id, side) => this._far(w, id, side), sea: this._shore(w) }) : null;
    if (this.warm && this.time > 1) { this.scene.remove(this.warm); this.warm.traverse((o) => o.geometry?.dispose()); this.warm = null; }
    const n = this.logic.now; this._show(n, n !== n0 || !this.shown); if (n) this._put(dt, w, n);
    return news && news !== 'gone' ? n.id : null;
  }

  // A moment to draw again, for a replay or a picture: someone met earlier, beside the rider.
  stage(id, side, dt, w, speed, view) {
    if (!COMPANY[id]) { this._show(null); return; } this.time += dt;
    const way = COMPANY[id].way, n = (this.staged = this.staged?.id === id ? this.staged : { id, side, grow: 1, out: 0, rel: 0, off: way === 'air' ? 1.9 : way === 'verge' ? 2.6 : way === 'road' ? Math.max(1.9, 1.1 + COMPANY[id].w) : this._far(w, id, side) }); n.side = side; if (n.off == null) { this._show(null); return; }
    n.v = speed; n.rel = placeOf(COMPANY[id], n.off, view); this._show(n, this.shown?.n !== n); this._put(dt, w, n);
  }

  // Which side the water is on: the same all along a coast course, looked for now and then on an island.
  _shore(w) {
    const sea = this.ground.sea; if (!sea) return 0; if (sea.side) return sea.side * w.way; if (this.time < (this.look || 0)) return this.shore || 0; this.look = this.time + 1;
    const wet = (s) => [22, 40, 58].some((o) => { const p = this._spot(w, 20, o * s); return (this.ground.heightAt(p.x, p.z) ?? 9) < sea.level - 0.9; });
    return (this.shore = w.place(0).built ? 0 : wet(1) ? 1 : wet(-1) ? -1 : 0);
  }
  _spot(w, rel, off) { const q = w.place(rel), h = q.heading + (w.way < 0 ? Math.PI : 0); return { q, h, x: q.x - Math.sin(h) * off, z: q.z + Math.cos(h) * off }; }
  _free(w, rel, off, wide) { const { q, x, z } = this._spot(w, rel, off); if (q.built || q.gap) return false; const y = this.ground.heightAt(x, z); if (this.ground.sea && y != null && y < this.ground.sea.level + 0.1) return false; if (y != null && Math.abs(y - q.y) > 2.5) return false; return !this.near.list.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + wide + 0.15); }
  // Can the rider see over the bank to a point that far ahead and out?
  _seen(w, rel, off, y) { const to = this._spot(w, rel, off), a = w.pos; for (let k = 0.1; k < 0.95; k += 0.1) { const land = this.ground.heightAt(a.x + (to.x - a.x) * k, a.z + (to.z - a.z) * k); if (land != null && land > a.y + 2.6 + (y - a.y - 2.6) * k) return false; } return true; }
  // Water deep enough, or a clear line for the rails: metres out, or null.
  _far(w, id, side) {
    const c = COMPANY[id], list = c.way === 'rail' ? this.things(w.pos, 520).filter((o) => o.tall > 1.4) : null; // low things are lost under the wheels
    if (c.way === 'high') return this.city ? null : c.out;
    if (c.way === 'sea') { if (!this.ground.sea) return null; const deep = c.w > 4 ? 2.2 : 0.9; for (let off = 9; off < (c.w > 4 ? 90 : 60); off += 4) if ([-40, 0, 40, 90].every((d) => { const s = this._spot(w, d, off * side), y = this.ground.heightAt(s.x, s.z); return y == null || y < this.ground.sea.level - deep; }) && this._seen(w, placeOf(c), (off + c.w) * side, this.ground.sea.level + (c.w > 4 ? 1.4 : 0.5))) return off + c.w; return null; }
    if (this.city) return null;
    line: for (const off of RAIL) { let last = null; for (let d = -120; d <= 480; d += 8) { const s = this._spot(w, d, off * side), y = this.ground.heightAt(s.x, s.z); if (y == null || s.q.built || (last != null && Math.abs(y - last) > 1.1) || this.ground.roadDistance(s.x, s.z) < off - 4 || (this.ground.sea && y < this.ground.sea.level + 0.3)) continue line; last = y; if (list.some((o) => Math.hypot(o.x - s.x, o.z - s.z) < o.r + 2)) continue line; } return off; }
    return null;
  }

  // 0 when something as big as a horse stands between the rider and a camera, otherwise 1.
  clear(from, to) {
    const c = this.shown && COMPANY[this.shown.n.id]; if (!c || (c.way !== 'verge' && c.way !== 'road') || SMALL.has(this.shown.n.id)) return 1;
    const dx = to.x - from.x, dz = to.z - from.z, L = dx * dx + dz * dz || 1;
    return this.shown.all.some(({ group: { position: p } }) => { const k = Math.max(0, Math.min(1, ((p.x - from.x) * dx + (p.z - from.z) * dz) / L)); return Math.hypot(from.x + dx * k - p.x, from.z + dz * k - p.z) < c.w + 0.8; }) ? 0 : 1;
  }

  _show(n, fresh = false) {
    if (this.shown && (!n || fresh)) { this.scene.remove(this.shown.group); this.shown.group.traverse((o) => { o.geometry?.dispose(); if (o.material && ![...mats.values()].includes(o.material)) { o.material.map?.dispose(); o.material.dispose(); } }); this.shown = null; }
    if (n && !this.shown) { const group = new THREE.Group(), all = [buildCreature(n.id, 0)]; group.add(all[0].group); this.scene.add(group); this.shown = { group, all, n, rails: null }; if (COMPANY[n.id].way === 'rail') this._rails(); }
    else if (n && this.shown.all.length < (COMPANY[n.id].n || 1)) { const a = buildCreature(n.id, this.shown.all.length); this.shown.all.push(a); this.shown.group.add(a.group); } // the rest of a group, one a frame
  }
  _rails() { const m = [at(new THREE.BoxGeometry(2.02, 0.1, 0.09), 0x8a8078, 0, 0.12, 0.72), at(new THREE.BoxGeometry(2.02, 0.1, 0.09), 0x8a8078, 0, 0.12, -0.72), at(new THREE.BoxGeometry(0.26, 0.1, 2.3), 0x6a4c34, -0.5, 0.03, 0), at(new THREE.BoxGeometry(0.26, 0.1, 2.3), 0x6a4c34, 0.5, 0.03, 0)]; const [{ geometry, material }] = bake(new THREE.Group().add(...m)); const i = (this.shown.rails = new THREE.InstancedMesh(geometry, material, 170)); i.frustumCulled = false; i.receiveShadow = true; this.shown.group.add(i); this.shown.laid = null; }

  _put(dt, w, n) {
    const c = COMPANY[n.id], { all, rails } = this.shown, ground = c.way === 'verge' || c.way === 'road';
    all.forEach((a, i) => {
      const [back, out, up] = (FORM[c.way] || FORM.verge)(i), off = (n.off + out + n.out * 0.6) * n.side, s = this._spot(w, n.rel + back, off), y = this._height(s, Math.abs(off), c), g = a.group;
      let pitch = 0; if (ground || c.way === 'rail') { const f = this._spot(w, n.rel + back + 1.5, off); pitch = Math.atan2(this._height(f, Math.abs(off), c) - y, 1.5); }
      const to = _p.set(s.x, y + (c.up || 0) + up + n.out * 0.7, s.z); if (a.was && dt && a.was.distanceTo(to) > 5 + n.v * dt * 3) n.phase = 'fade'; // the road ahead changed under it
      (a.was ||= new THREE.Vector3()).copy(to); g.position.copy(to); g.quaternion.setFromAxisAngle(UP, -s.h); _side.set(-Math.sin(s.h), 0, Math.cos(s.h)); g.quaternion.premultiply(_q.setFromAxisAngle(_side, Math.max(-0.4, Math.min(0.4, pitch))));
      g.scale.setScalar(Math.max(0.001, n.grow)); a.update(dt, n.v, this.time + i * 0.7);
    });
    if (rails) this._lay(w, n, rails);
  }
  _height({ q, x, z }, off, c) { if (c.way === 'sea') return this.ground.sea.level; if (c.way === 'high' || c.way === 'air') return q.y; const kerb = BIOMES[q.biomeId]?.kerb, half = this.road; if (off <= half) return q.y + 0.06; const land = this.ground.heightAt(x, z) ?? q.y - 0.2; if (this.city) return Math.max(q.y + 0.02, land); return off < half + 3.2 ? q.y + (kerb ? 0.2 : 0.05 - ((off - half) / 3.2) * 0.39) : Math.max(land, off < half + 5 && !kerb ? q.y - 1 : -Infinity); }
  // Pieces of track two metres long, each staying where it was laid while the train passes.
  _lay(w, n, rails) {
    const at0 = Math.round((w.at + w.way * n.rel) / 2) * 2, way = w.way; if (this.shown.laid != null && Math.abs(at0 - this.shown.laid) < 8) return; this.shown.laid = at0; const m = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1);
    for (let i = 0; i < 170; i++) { const rel = ((at0 - w.at) * way) - 120 + i * 2, s = this._spot(w, rel, n.off * n.side), y = this._height(s, n.off, COMPANY[n.id]), f = this._spot(w, rel + 2, n.off * n.side), dy = this._height(f, n.off, COMPANY[n.id]) - y; _q.setFromAxisAngle(UP, -s.h); _side.set(-Math.sin(s.h), 0, Math.cos(s.h)); _q.premultiply(new THREE.Quaternion().setFromAxisAngle(_side, Math.atan2(dy, 2))); rails.setMatrixAt(i, m.compose(new THREE.Vector3(s.x, y, s.z), _q, one)); }
    rails.instanceMatrix.needsUpdate = true;
  }
}
