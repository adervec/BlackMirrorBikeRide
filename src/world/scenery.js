// Painted scenery: trees with leaf masses, rocks, houses and walls, and the
// small growth near the road. Each builder returns an Object3D with its base at
// y = 0; anything with a front has it facing +z.

import * as THREE from 'three';
import { PaintMaterial, canvasTexture, paintNear } from './paint.js';
import { cone, cylinder, sphere } from './poly.js';

const rr = (a, b) => a + (b - a) * Math.random();
const pick = (list) => list[Math.floor(Math.random() * list.length)];

export const M = (color, opts = {}) => new PaintMaterial({ color, ...opts });
const LEAF = { size: 0.75, sway: 0.012 }, WOOD = { size: 0.5, stretch: [1, 0.3] };
const put = (g, geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); g.add(m); return m; };
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);

// Push a shape out of true. Corners in the same place move together, so it never tears.
export function lump(geo, amt, freq = 1, { flat = false } = {}) {
  const g = geo.index && flat ? geo.toNonIndexed() : geo, p = g.attributes.position, o = Math.random() * 99;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) * freq, y = p.getY(i) * freq, z = p.getZ(i) * freq;
    p.setXYZ(i, p.getX(i) + amt * (Math.sin(y * 2.1 + z * 1.7 + o) + 0.5 * Math.sin(z * 4.3 + o * 2)), p.getY(i) + amt * 0.6 * Math.sin(x * 2.3 + z * 1.9 + o), p.getZ(i) + amt * (Math.sin(x * 1.9 + y * 2.3 + o * 3) + 0.5 * Math.sin(x * 4.1 + o)));
  }
  g.computeVertexNormals(); return g;
}

// A leaf mass: one lumpy ball lit as a whole, so light falls across it like paint.
export function crown(r, sy = 1, rough = 0.26, detail = 4) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, n = g.attributes.normal, o = Math.random() * 99;
  for (let i = 0; i < p.count; i++) {
    const l = Math.hypot(p.getX(i), p.getY(i), p.getZ(i)), x = p.getX(i) / l, y = p.getY(i) / l, z = p.getZ(i) / l;
    const k = r * (1 + rough * (Math.sin(x * 5 + o) * Math.sin(y * 4.3 + o * 2) * Math.sin(z * 5.2 + o) + 0.4 * Math.sin(x * 13 + o) * Math.sin(z * 12) * Math.sin(y * 11)));
    p.setXYZ(i, x * k, y * k * sy, z * k); n.setXYZ(i, x, y, z);
  }
  return g;
}

function limb(g, a, b, r1, r2, mat) {
  const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), m = put(g, new THREE.CylinderGeometry(r2, r1, d.length(), 9, 1), mat);
  m.position.copy(A).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); return m;
}

// A trunk that forks into the leaf masses it carries. crowns: [[x, y, z, r]...]
function tree({ bark, leaf, trunk, r, crowns, flat = 0.8, rough = 0.26, detail = 4 }) {
  const g = new THREE.Group(), wood = M(bark, WOOD), fork = trunk * 0.62;
  limb(g, [0, -0.3, 0], [0, fork, 0], r, r * 0.72, wood);
  crowns.forEach(([x, y, z, cr], i) => {
    limb(g, [0, fork - 0.05, 0], [x * 0.8, y, z * 0.8], r * 0.6, r * 0.28, wood);
    put(g, crown(cr, flat, rough, detail), M(Array.isArray(leaf) ? leaf[i % leaf.length] : leaf, LEAF), x, y, z);
  });
  return g;
}
const around = (n, spread, y, r, jitter = 0.4) => Array.from({ length: n }, (_, i) => { const a = (i / n) * 6.283 + Math.random(); return [Math.cos(a) * spread * rr(0.7, 1.1), y + rr(-jitter, jitter), Math.sin(a) * spread * rr(0.7, 1.1), r * rr(0.8, 1.15)]; });

// Conifer: tiers with ragged, drooping hems.
function conifer({ h, w, tiers, bark, needle, snow, trunk = 0.16 }) {
  const g = new THREE.Group(), leaf = M(needle, LEAF), cap = snow && M(snow, { size: 1.2, sway: LEAF.sway });
  limb(g, [0, -0.3, 0], [0, h * 0.4, 0], trunk, trunk * 0.7, M(bark, WOOD));
  for (let i = 0; i < tiers; i++) {
    const k = i / tiers, r = w * (1 - k * 0.82), th = (h * 1.15) / tiers + 0.3, y = h * (0.16 + 0.84 * k) + th * 0.3, spin = Math.random() * 6;
    const skirt = (rad, tall, mat, up) => {
      const c = new THREE.ConeGeometry(rad, tall, 22, 3, true), p = c.attributes.position;
      for (let v = 0; v < p.count; v++) { const low = 0.5 - p.getY(v) / tall, a = Math.atan2(p.getZ(v), p.getX(v)), f = 1 + low * low * 0.24 * Math.sin(a * 7 + spin); p.setXYZ(v, p.getX(v) * f, p.getY(v) - low * low * 0.18 * tall * (1 + Math.sin(a * 7 + spin)), p.getZ(v) * f); }
      c.computeVertexNormals(); mat.side = THREE.DoubleSide; put(g, c, mat, 0, y + up, 0);
    };
    skirt(r, th, leaf, 0); if (cap) skirt(r * 0.86, th * 0.72, cap, th * 0.2);
  }
  return g;
}

function stones(color, n, size, spread, opts = {}) {
  const g = new THREE.Group();
  for (let i = 0; i < n; i++) {
    const r = size * rr(0.55, 1.1) * (i ? 0.6 : 1), m = put(g, lump(new THREE.IcosahedronGeometry(r, 1), r * 0.16, 1.4 / r, { flat: true }), M(color, { size: 0.9, ...opts }), i ? rr(-1, 1) * spread : 0, r * 0.42, i ? rr(-1, 1) * spread : 0);
    m.scale.set(rr(1, 1.35), rr(0.65, 0.95), rr(0.9, 1.2)); m.rotation.y = rr(0, 6);
  }
  return g;
}

// Tall rock in layers. bands: colours from the ground up
function cliff({ h, r1, r2, bands, rough = 0.12, sides = 13, cap }) {
  const g = new THREE.Group(), n = bands.length;
  for (let i = 0; i < n; i++) {
    const a = i / n, b = (i + 1) / n, w = (k) => r1 + (r2 - r1) * k;
    put(g, lump(new THREE.CylinderGeometry(w(b) * rr(0.93, 1.05), w(a), h / n + 0.02 * h, sides, 2), w(a) * rough, 1.6 / w(a), { flat: true }), M(bands[i], { size: Math.max(1.5, r1 * 0.5), stretch: [0.6, 1.6] }), 0, h * (a + b) / 2, 0);
  }
  if (cap) put(g, crown(r2 * 1.12, 0.32), M(cap, { size: 2 }), 0, h, 0);
  return g;
}

// ---- walls and roofs ----
const INK = '#26304a', SIGNS = ['CAFÉ', 'VÉLOS', 'BOULANGERIE', 'TABAC', 'HÔTEL', 'LIBRAIRIE', 'FLEURS', 'AU TOUR'];
function front(wall, shut, floors, bays, shop) {
  return canvasTexture(512, 768, (x, w, h) => {
    const gh = shop ? 165 : 0, fh = (h - gh - 20) / floors, bw = w / bays, line = (a, b, c, d, t) => { x.lineWidth = t; x.beginPath(); x.moveTo(a, b); x.lineTo(c, d); x.stroke(); };
    x.fillStyle = wall; x.fillRect(0, 0, w, h); x.strokeStyle = INK;
    x.globalAlpha = 0.1; x.fillStyle = '#8c4a5a'; for (let i = 0; i < 40; i++) { x.beginPath(); x.ellipse(rr(0, w), rr(0, h), rr(15, 65), rr(4, 14), 0, 0, 7); x.fill(); }
    x.globalAlpha = 0.25; for (let y = 20; y < h - gh; y += 17) for (const e of [0, w - 22]) line(e, y, e + 22, y, 1.5); x.globalAlpha = 1;
    for (let f = 0; f < floors; f++) {
      const y0 = 20 + f * fh; x.fillStyle = 'rgba(255,240,205,.6)'; x.fillRect(0, y0 - 6, w, 7); line(0, y0 + 2, w, y0 + 2, 2);
      for (let b = 0; b < bays; b++) {
        const cx = (b + 0.5) * bw, ww = bw * 0.36, wh = fh * 0.66, wy = y0 + fh * 0.2, L = cx - ww / 2, lit = Math.random() < 0.25;
        x.fillStyle = 'rgba(255,240,205,.8)'; x.fillRect(L - 6, wy - 7, ww + 12, wh + 9); x.lineWidth = 1.5; x.strokeRect(L - 6, wy - 7, ww + 12, wh + 9);
        x.fillStyle = lit ? '#f4c65a' : '#2f5a6c'; x.fillRect(L, wy, ww, wh);
        if (!lit) { x.fillStyle = '#6fa3a6'; x.beginPath(); x.moveTo(L, wy + wh * 0.55); x.lineTo(L + ww * 0.7, wy); x.lineTo(L + ww, wy); x.lineTo(L, wy + wh * 0.8); x.fill(); }
        x.lineWidth = 2.5; x.strokeRect(L, wy, ww, wh); line(cx, wy, cx, wy + wh, 2.5); line(L, wy + wh * 0.3, L + ww, wy + wh * 0.3, 2);
        if (shut && Math.random() < 0.8) for (const s of [L - 6 - ww * 0.42, L + ww + 6]) { x.fillStyle = shut; x.fillRect(s, wy - 3, ww * 0.42, wh + 4); x.lineWidth = 1.5; x.strokeRect(s, wy - 3, ww * 0.42, wh + 4); x.globalAlpha = 0.45; for (let k = 5; k < wh; k += 6) line(s + 2, wy + k, s + ww * 0.42 - 2, wy + k, 1); x.globalAlpha = 1; }
      }
    }
    if (!shop) return;
    const y = h - gh; x.fillStyle = shop; x.fillRect(0, y, w, gh); line(0, y, w, y, 4); x.fillStyle = INK; x.fillRect(12, y + 7, w - 24, 31); x.fillStyle = '#f2d27a'; x.font = 'bold 24px Georgia, serif'; x.textAlign = 'center'; x.fillText(pick(SIGNS), w / 2, y + 31);
    for (let b = 0; b < 4; b++) { const q = (w - 30) / 4 - 9, a = 15 + b * (w - 30) / 4, door = b === 2; x.fillStyle = door ? '#7a3426' : '#f0bd58'; x.fillRect(a, y + 48, q, gh - 48 - (door ? 0 : 24)); x.lineWidth = 3; x.strokeRect(a, y + 48, q, gh - 48 - (door ? 0 : 24)); x.lineWidth = 2; x.beginPath(); x.arc(a + q / 2, y + 48 + q / 2, q / 2, Math.PI, 0); x.stroke(); }
  });
}
const flatSides = (geo, from = 0.02, to = 0.05) => { const uv = geo.attributes.uv; for (const f of [2, 3]) for (let i = 0; i < 4; i++) uv.setXY(f * 4 + i, from, to + 0.9); return geo; }; // top and bottom take plain wall

// A gable roof with eaves: ridge along x.
function gable(w, d, h) {
  const a = w / 2, b = d / 2, t = [[-a, 0, b], [a, 0, b], [a, h, 0], [-a, h, 0], [a, 0, -b], [-a, 0, -b]], g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 1, 2, 0, 2, 3, 4, 5, 3, 4, 3, 2, 1, 4, 2, 5, 0, 3, 0, 5, 4, 0, 4, 1].flatMap((i) => t[i]), 3)); g.computeVertexNormals(); return g;
}

function cottage({ w, d, h, wall, roof, pitch = 0.45, beams, shutters = '#3f7268', chimney = true, door = 0x7a3426, floors = 1 }) {
  const g = new THREE.Group(), glass = M(0x35606e, { size: 0.6, shine: 0.25 }), frame = M(0xf6ead0), trim = M(shutters), rh = d * pitch;
  put(g, box(w, h, d), M(wall, { size: 1.6 }), 0, h / 2, 0);
  put(g, gable(w + 0.7, d + 0.9, rh + 0.35), M(roof, { size: 0.7, stretch: [1, 2.2] }), 0, h - 0.18, 0);
  if (chimney) put(g, box(0.6, rh + 0.9, 0.6), M(0xb5714f, { size: 0.5 }), w * 0.28, h + rh * 0.5 + 0.2, -d * 0.12);
  const fh = h / floors, n = Math.max(2, Math.round(w / 2.3));
  for (const side of [1, -1]) for (let f = 0; f < floors; f++) for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) / n - 0.5) * w, y = fh * (f + 0.56), z = side * d / 2;
    if (side > 0 && !f && i === Math.floor(n / 2)) { put(g, box(1.0, 2.05, 0.16), M(door), x, 1.02, z); put(g, box(1.3, 0.14, 0.5), frame, x, 2.15, z + 0.15); continue; }
    put(g, box(0.92, 1.16, 0.1), frame, x, y, z); put(g, box(0.72, 0.96, 0.16), glass, x, y, z); put(g, box(0.05, 0.96, 0.2), frame, x, y, z);
    if (shutters) for (const s of [-1, 1]) put(g, box(0.36, 1.14, 0.14), trim, x + s * 0.68, y, z);
  }
  if (beams) { const m = M(beams, WOOD), z = d / 2 + 0.03; for (const s of [z, -z]) { for (let f = 0; f <= floors; f++) put(g, box(w, 0.2, 0.1), m, 0, Math.min(h - 0.1, 0.12 + f * fh), s); for (let i = 0; i <= n; i++) put(g, box(0.17, h, 0.1), m, (i / n - 0.5) * w * 0.98, h / 2, s); } }
  return g;
}

function row(n, step, make) { const g = new THREE.Group(); for (let i = 0; i < n; i++) { const o = make(i); o.position.x += (i - (n - 1) / 2) * step; g.add(o); } return g; }
function lamp(post, tall, arms) {
  const g = new THREE.Group(), iron = M(post, { size: 0.3, shine: 0.15 }), glow = new THREE.MeshBasicMaterial({ color: 0xffe2a0 });
  put(g, cylinder(0.13, 0.2, 0.7, 8), iron, 0, 0.35, 0); put(g, cylinder(0.045, 0.07, tall, 6), iron, 0, tall / 2, 0); put(g, sphere(0.09, 8, 6), iron, 0, tall * 0.62, 0);
  for (const x of arms) { if (x) limb(g, [0, tall - 0.5, 0], [x, tall - 0.12, 0], 0.03, 0.03, iron); put(g, cylinder(0.2, 0.12, 0.42, 6), glow, x, tall + 0.12, 0); put(g, cone(0.27, 0.24, 6), iron, x, tall + 0.45, 0); put(g, sphere(0.05, 6, 5), iron, x, tall + 0.6, 0); }
  return g;
}

// ---- small growth: blades with a bend, joined into one shape ----
function blades(n, h, w, spread, color, { lean = 0.35, sway = 0.13, tip = 1.55 } = {}) {
  const pos = [], nor = [], col = [], low = new THREE.Color(color).multiplyScalar(0.95), high = new THREE.Color(color).multiplyScalar(tip);
  for (let i = 0; i < n; i++) {
    const a = rr(0, 6.283), d = Math.sqrt(Math.random()) * spread, x = Math.cos(a) * d, z = Math.sin(a) * d, H = h * rr(0.6, 1.2), t = rr(0, 6.283), bx = Math.cos(t) * w * 1.7, bz = Math.sin(t) * w * 1.7, l = lean * H * rr(0.4, 1.3), lx = Math.cos(a) * l, lz = Math.sin(a) * l;
    const A = [x - bx, 0, z - bz], B = [x + bx, 0, z + bz], C = [x + lx * 0.35 - bx * 0.8, H * 0.6, z + lz * 0.35 - bz * 0.8], D = [x + lx * 0.35 + bx * 0.8, H * 0.6, z + lz * 0.35 + bz * 0.8], E = [x + lx, H, z + lz];
    for (const [v, hi] of [[A, 0], [B, 0], [D, 0.5], [A, 0], [D, 0.5], [C, 0.5], [C, 0.5], [D, 0.5], [E, 1]]) { pos.push(...v); nor.push(0, 1, 0); col.push(...low.clone().lerp(high, hi)); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return { geometry: g, material: M(0xffffff, { vertexColors: true, side: THREE.DoubleSide, sway, size: 0.5, amount: 0.5 }) };
}
const tuftObject = (n, h, w, spread, color, opts) => { const { geometry, material } = blades(n, h, w, spread, color, opts), g = new THREE.Group(); material.vertexColors = false; material.color.set(color); put(g, geometry, material); return g; };
function flower(color, h) {
  const parts = [blades(3, h, 0.012, 0.05, 0x5f8a3c, { lean: 0.12 })], g = new THREE.IcosahedronGeometry(0.055, 1);
  g.translate(0.02, h * 1.02, 0); parts.push({ geometry: g, material: M(color, { sway: 0.13, amount: 0.3 }) }); return parts;
}

// What grows or lies beside the road. n: how many per 8 m on each side
const COVER = {
  grass: { n: 15, make: (c) => [() => [blades(7, 0.42, 0.03, 0.16, c)], () => [blades(9, 0.28, 0.035, 0.2, c.clone().offsetHSL(0.02, 0.05, 0.05))], () => [blades(5, 0.62, 0.025, 0.12, c.clone().offsetHSL(-0.03, 0, 0.03))], () => flower(0xd8432e, 0.4), () => flower(0xf7ecd0, 0.32), () => flower(0xeeb32f, 0.36)], odds: [5, 5, 3, 1, 1, 1] },
  dry: { n: 11, make: (c) => [() => [blades(8, 0.5, 0.022, 0.18, c.clone().offsetHSL(0, 0.05, 0.08))], () => [blades(6, 0.3, 0.025, 0.2, c)], () => pebble(c, 0.12), () => flower(0xe9b13a, 0.3)], odds: [5, 4, 2, 1] },
  sand: { n: 6, make: (c) => [() => [blades(9, 0.65, 0.02, 0.16, 0xa3a95c, { lean: 0.6 })], () => pebble(c, 0.08), () => pebble(0xf2e2c4, 0.05)], odds: [3, 3, 2] },
  stones: { n: 7, make: (c) => [() => pebble(c, 0.16), () => pebble(c, 0.08), () => [blades(5, 0.25, 0.02, 0.15, c.clone().offsetHSL(0.05, 0.1, 0))]], odds: [3, 5, 2] },
  leaves: { n: 16, make: () => [0xc4621f, 0xd89a28, 0xa8341f].map((k) => () => litter(k)).concat(() => [blades(5, 0.32, 0.025, 0.16, 0x8a8a3c)]), odds: [4, 4, 3, 3] },
  petals: { n: 14, make: (c) => [() => litter(0xf3bccb), () => litter(0xf8dfe2), () => [blades(7, 0.35, 0.03, 0.16, c)]], odds: [3, 3, 5] },
  ferns: { n: 13, make: (c) => [() => [blades(9, 0.6, 0.06, 0.1, c.clone().offsetHSL(0.02, 0.08, 0.02), { lean: 0.9 })], () => [blades(7, 0.4, 0.04, 0.18, c)], () => litter(0x7a5a34), () => flower(0xf2ead8, 0.25)], odds: [3, 5, 3, 1] },
  snow: { n: 4, make: (c) => [() => pebble(c, 0.22), () => [blades(6, 0.35, 0.018, 0.14, 0xb39a68)]], odds: [3, 2] },
};
function pebble(c, r) { const g = lump(new THREE.IcosahedronGeometry(r, 1), r * 0.15, 1.5 / r, { flat: true }); g.scale(1.3, 0.7, 1); return [{ geometry: g, material: M(new THREE.Color(c).offsetHSL(0, -0.08, -0.04), { size: 0.4 }) }]; }
function litter(c) {
  const pos = [], nor = [];
  for (let i = 0; i < 6; i++) { const x = rr(-0.4, 0.4), z = rr(-0.4, 0.4), a = rr(0, 6), r = rr(0.05, 0.1), y = rr(0.01, 0.05); for (const [t, k] of [[0, 1.3], [1.7, 0.7], [3.14, 1.3], [0, 1.3], [3.14, 1.3], [4.6, 0.7]]) { pos.push(x + Math.cos(a + t) * r * k, y, z + Math.sin(a + t) * r * k); nor.push(0, 1, 0); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return [{ geometry: g, material: M(c, { side: THREE.DoubleSide, size: 0.3 }) }];
}
// -> { n, odds, models: [() => parts] } or null where nothing grows
export function groundCover(kind, ground) {
  const k = COVER[kind]; if (!k) return null;
  return { n: k.n, odds: k.odds, models: k.make(new THREE.Color(ground)).map((make) => () => { const parts = make(); for (const p of parts) { p.material.far = paintNear; p.material.faint = true; } return parts; }) };
}

const ROOFS = [0xc4553a, 0xb84a34, 0xcc6a42], WALLS = [0xf0dcb2, 0xe8c79a, 0xf4e4c8, 0xe2b48e, 0xd9d2b0];

export const scenery = {
  // ---- trees ----
  deciduous: () => { const h = rr(3.2, 4.6); return tree({ bark: 0x7a4d33, leaf: [0x5f8f3c, 0x4b7f42, 0x7aa03e], trunk: h, r: 0.2, crowns: [[0, h, 0, 1.75], ...around(3, 1.1, h - 0.7, 1.25)], flat: 0.88 }); },
  autumntree: () => { const h = rr(3.2, 4.8); return tree({ bark: 0x5f3f30, leaf: [0xc9561f, 0xe09a2a, 0xb23a22, 0xd9792a], trunk: h, r: 0.2, crowns: [[0, h, 0, 1.7], ...around(3, 1.15, h - 0.7, 1.25)], flat: 0.88 }); },
  cherrytree: () => { const h = rr(2.6, 3.4); return tree({ bark: 0x5a4040, leaf: [0xf2b8c6, 0xf8d4d6, 0xe99db2], trunk: h, r: 0.19, crowns: [[0, h + 0.2, 0, 1.3], ...around(4, 1.45, h - 0.4, 1.15)], flat: 0.7 }); },
  olivetree: () => { const h = rr(2, 2.8); return tree({ bark: 0x8a735c, leaf: [0x8fa27a, 0x7d9470, 0xa3b184], trunk: h, r: 0.3, crowns: around(4, 0.95, h, 1.1), flat: 0.72 }); },
  fruittree() {
    const h = 2.3, g = tree({ bark: 0x7a5236, leaf: [0x5c9440, 0x6fa544], trunk: h, r: 0.17, crowns: [[0, h, 0, 1.35], ...around(3, 0.75, h - 0.35, 0.95)], flat: 0.85 }), fruit = M(0xd8432e, { size: 0.4, sway: LEAF.sway });
    for (let i = 0; i < 12; i++) { const a = rr(0, 6.283); put(g, sphere(0.1, 5, 4), fruit, Math.cos(a) * 1.35, h + rr(-0.9, 0.4), Math.sin(a) * 1.35); } return g;
  },
  jungletree: () => { const h = rr(5.5, 9); return tree({ bark: 0x6f4e36, leaf: [0x2f7a3e, 0x3f8f3e, 0x226a45], trunk: h, r: 0.32, crowns: [[0, h, 0, 2.2], ...around(4, 1.9, h - 0.8, 1.6)], flat: 0.55 }); },
  acacia: () => { const h = rr(3.6, 4.8); return tree({ bark: 0x8a5f3e, leaf: [0x7d9640, 0x6c8a3c], trunk: h, r: 0.24, crowns: around(5, 1.9, h, 1.55, 0.2), flat: 0.24 }); },
  mangrove() {
    const h = rr(3.6, 4.8), g = tree({ bark: 0x6e5140, leaf: [0x3f7d4c, 0x57904a], trunk: h, r: 0.2, crowns: [[0, h, 0, 1.5], ...around(3, 1, h - 0.4, 1.1)], flat: 0.65 }), wood = M(0x6e5140, WOOD);
    for (let i = 0; i < 7; i++) { const a = i / 7 * 6.283; limb(g, [Math.cos(a) * 1.05, -0.2, Math.sin(a) * 1.05], [0, 1.7, 0], 0.07, 0.06, wood); } return g;
  },
  cypresstree() {
    const h = rr(5.5, 8), g = tree({ bark: 0x75604c, leaf: [0x5b7f50, 0x6f8c52], trunk: h, r: 0.6, crowns: [[0, h, 0, 1.8], ...around(3, 1.4, h - 0.6, 1.25)], flat: 0.5 }), moss = M(0x9aad7a, LEAF);
    for (let i = 0; i < 8; i++) { const a = rr(0, 6.283), m = put(g, cone(0.2, rr(1.2, 2), 5), moss, Math.cos(a) * 1.7, h - 1.5, Math.sin(a) * 1.7); m.rotation.x = Math.PI; } return g;
  },
  palm() {
    const g = new THREE.Group(), h = rr(5, 7.5), lean = rr(-0.9, 0.9), bark = M(0xb08758, { size: 0.4, stretch: [0.4, 2] });
    limb(g, [0, -0.3, 0], [lean * 0.35, h * 0.5, 0], 0.24, 0.17, bark); limb(g, [lean * 0.35, h * 0.5, 0], [lean, h, 0], 0.17, 0.13, bark);
    for (let i = 0; i < 11; i++) {
      const a = i / 11 * 6.283 + rr(-0.15, 0.15), len = rr(2.2, 2.9), up = i % 2 ? 0.75 : 0.25, f = new THREE.PlaneGeometry(len, 0.62, 7, 2), p = f.attributes.position;
      for (let v = 0; v < p.count; v++) { const k = p.getX(v) / len + 0.5, w = p.getY(v); p.setXYZ(v, k * len, up * Math.sin(k * 2.4) - k * k * 1.5 - Math.abs(w) * 0.55, w * Math.sin(Math.min(1, k * 3 + 0.12) * 1.57) * (1 - k * 0.7)); }
      f.computeVertexNormals(); put(g, f, M(i % 3 ? 0x4c8f4a : 0x79a443, { side: THREE.DoubleSide, size: 0.5, sway: 0.016 }), lean, h, 0).rotation.y = a;
    }
    put(g, sphere(0.22, 8, 6), M(0x8a5a2c), lean, h - 0.12, 0); return g;
  },
  pine: () => conifer({ h: rr(4.5, 7), w: 1.6, tiers: 5, bark: 0x7a4a30, needle: pick([0x2f6a4a, 0x3d7646, 0x27594a]) }),
  snowpine: () => conifer({ h: rr(4.5, 7), w: 1.6, tiers: 5, bark: 0x5f4336, needle: 0x2f5f56, snow: 0xf4f3ec }),
  redwood: () => conifer({ h: rr(24, 36), w: 4.6, tiers: 8, bark: 0xa0502f, needle: 0x34674a, trunk: 1.5 }),
  cypress() { const g = new THREE.Group(), h = rr(5.5, 9); limb(g, [0, -0.3, 0], [0, 1.2, 0], 0.16, 0.13, M(0x6b4a35)); const b = crown(0.85, 1, 0.2, 5), p = b.attributes.position; for (let i = 0; i < p.count; i++) { const k = (p.getY(i) / 0.85 + 1) / 2; p.setXYZ(i, p.getX(i) * (1.15 - 0.75 * k), 0.6 + k * h, p.getZ(i) * (1.15 - 0.75 * k)); } put(g, b, M(0x2f6049, { ...LEAF, stretch: [1.4, 0.35] })); return g; },
  deadtree() {
    const g = new THREE.Group(), w = M(0x7d6a60, WOOD), h = rr(2.8, 4.2); limb(g, [0, -0.3, 0], [0.15, h * 0.55, 0], 0.22, 0.14, w); limb(g, [0.15, h * 0.55, 0], [-0.1, h, 0.1], 0.14, 0.04, w);
    for (let i = 0; i < 6; i++) { const a = rr(0, 6.283), y = h * rr(0.4, 0.85), l = rr(0.7, 1.4), e = [Math.cos(a) * l, y + l * 0.7, Math.sin(a) * l]; limb(g, [0.08, y, 0], e, 0.07, 0.03, w); limb(g, e, [e[0] * 1.35, e[1] + 0.5, e[2] * 1.1 + 0.2], 0.03, 0.012, w); } return g;
  },

  // ---- low plants ----
  shrub() { const g = new THREE.Group(); for (let i = 0; i < 3; i++) put(g, crown(rr(0.4, 0.7), 0.75, 0.3, 4), M(pick([0x7c9a3c, 0x5f8a42, 0x93a645]), LEAF), rr(-0.55, 0.55), 0.3, rr(-0.55, 0.55)); return g; },
  heather() { const g = new THREE.Group(); for (let i = 0; i < 4; i++) put(g, crown(rr(0.28, 0.5), 0.6, 0.34, 3), M(pick([0x9a5f98, 0xb277a4, 0x7d5a8c]), LEAF), rr(-0.6, 0.6), 0.16, rr(-0.6, 0.6)); return g; },
  hedge() { const g = new THREE.Group(), m = M(0x4c8046, LEAF); for (let i = 0; i < 5; i++) { const c = crown(0.62, 1, 0.16, 4); put(g, c, m, i * 0.8 - 1.6, 0.68, 0).scale.set(0.95, 1.12, 0.72); } return g; },
  reeds: () => { const g = tuftObject(16, 1.7, 0.035, 0.4, 0x7d9a48, { lean: 0.18, sway: 0.05 }); for (let i = 0; i < 4; i++) put(g, cylinder(0.045, 0.045, 0.24, 5), M(0x7a4a2c, { sway: 0.05 }), rr(-0.3, 0.3), rr(1.3, 1.7), rr(-0.3, 0.3)); return g; },
  dunegrass: () => tuftObject(18, 0.95, 0.025, 0.3, 0xb0b566, { lean: 0.6, sway: 0.09 }),
  grasstuft: () => tuftObject(18, 1.05, 0.025, 0.32, 0xd2b45c, { lean: 0.4, sway: 0.08 }),
  fern: () => tuftObject(12, 1.05, 0.1, 0.12, 0x4d9446, { lean: 1.0, sway: 0.05 }),
  wheat() { const g = tuftObject(26, 1.1, 0.02, 0.75, 0xdeb84e, { lean: 0.12, sway: 0.08 }), ear = M(0xe9c765, { sway: 0.08, size: 0.3 }); for (let i = 0; i < 16; i++) put(g, cone(0.05, 0.26, 3), ear, rr(-0.7, 0.7), rr(1, 1.25), rr(-0.7, 0.7)); return g; },
  lavenderrow: () => row(6, 0.8, () => { const g = new THREE.Group(); put(g, crown(0.4, 0.8, 0.2, 3), M(0x7f8f62, LEAF), 0, 0.2, 0); const f = tuftObject(16, 0.72, 0.03, 0.34, 0x8d6fc0, { lean: 0.35, sway: 0.07 }); g.add(f); return g; }),
  vinerow() { const g = new THREE.Group(), post = M(0x8a6a4a, WOOD); for (let i = 0; i < 5; i++) { put(g, box(0.1, 1.7, 0.1), post, i * 1.3 - 2.6, 0.85, 0); if (i < 4) put(g, crown(0.72, 0.85, 0.3, 4), M(pick([0x6a9440, 0x82a344]), LEAF), i * 1.3 - 1.95, 1.15, 0).scale.z = 0.55; if (i < 4) put(g, sphere(0.13, 6, 5), M(0x6a3f7d, { size: 0.3 }), i * 1.3 - 1.8, 0.75, 0.34); } return g; },
  fallenleaves() { const g = new THREE.Group(); for (const c of [0xc4621f, 0xd89a28, 0xa8341f]) for (let i = 0; i < 2; i++) { const { geometry, material } = litter(c)[0]; put(g, geometry, material, rr(-0.7, 0.7), 0, rr(-0.7, 0.7)).scale.setScalar(1.6); } return g; },

  // ---- rock, snow and sand ----
  rock: () => stones(0xa89684, 2, 0.75, 0.8),
  boulder: () => stones(0xa39a94, 3, 1.5, 1.7),
  lavarock: () => stones(0x51404a, 3, 0.75, 0.9),
  gravelpile() { const g = new THREE.Group(), r = rr(1.6, 3); put(g, crown(r, 0.62, 0.12, 5), M(0xb5a892, { size: 0.6 })).scale.x = 1.25; return g; },
  snowdrift() { const g = new THREE.Group(), r = rr(0.9, 2); put(g, crown(r, 0.32, 0.16, 4), M(0xf3f1ea, { size: 1.6, amount: 0.6 })).scale.x = 1.5; return g; },
  sanddune() { const g = new THREE.Group(), r = rr(3, 6.5); put(g, crown(r, 0.26, 0.1, 5), M(0xecc583, { size: 2.4, stretch: [0.4, 1.6] })).scale.x = 1.6; return g; },
  redrock: () => cliff({ h: rr(1.8, 4.6), r1: rr(1.1, 1.7), r2: 0.9, bands: [0xb4522f, 0xcf7340, 0xa8462c] }),
  mesa: () => cliff({ h: rr(16, 30), r1: 15, r2: 10.5, bands: [0xc98350, 0xb9582f, 0xd38a54, 0xa94a2c, 0xc9693a], rough: 0.05, sides: 19 }),
  hoodoo() { const h = rr(3.5, 8.5), g = cliff({ h, r1: 1, r2: 0.55, bands: [0xc48a55, 0xe0b074, 0xb0683c, 0xd79a60] }); put(g, lump(new THREE.IcosahedronGeometry(1.05, 1), 0.12, 1.5, { flat: true }), M(0x9a5a36), 0, h + 0.25, 0).scale.y = 0.5; return g; },
  karsttower: () => cliff({ h: rr(20, 42), r1: 6.4, r2: 3.4, bands: [0x7d9a78, 0x9aa58c, 0x86957f, 0x6f9468], rough: 0.13, sides: 15, cap: 0x4f8a4a }),
  fjordcliff() { const g = new THREE.Group(), h = rr(26, 50), c = cliff({ h, r1: 13, r2: 9, bands: [0x7a8480, 0x8f9a92, 0x6d7a7c, 0x87958c], rough: 0.1, sides: 15, cap: 0x5c8a52 }); c.scale.z = 0.7; g.add(c); return g; },
  quarryface: () => row(4, 0, (i) => { const g = new THREE.Group(), h = 3 + i * 2.2; put(g, lump(new THREE.BoxGeometry(13 - i, h, 3, 6, 2, 1), 0.22, 0.6, { flat: true }), M(i % 2 ? 0xc4b69c : 0xb09f88, { size: 2 }), 0, h / 2, -i * 2.6); return g; }),
  stonewall: () => row(5, 0.62, () => { const g = new THREE.Group(); for (let k = 0; k < 3; k++) put(g, lump(new THREE.BoxGeometry(rr(0.5, 0.7), 0.28, 0.44, 2, 2, 2), 0.03, 3, { flat: true }), M(pick([0xa89c8a, 0x97907f, 0xb8a88c]), { size: 0.5 }), rr(-0.08, 0.08), 0.12 + k * 0.27, 0); return g; }),

  // ---- buildings ----
  building() {
    const floors = 3 + Math.floor(rr(0, 3)), w = 11.4, h = 3.6 + floors * 3.1, d = 9, g = new THREE.Group();
    const wall = pick(['#f0d9ac', '#e6bf92', '#f2e3c6', '#dca888', '#cfd2ae', '#e9cda0']), shut = pick(['#3f7268', '#b8553a', '#33566e', '#7a8f4a']), shop = pick(['#2f6a62', '#8f3a2c', '#2f4a68', '#6f7a3a']);
    const map = front(wall, shut, floors, 4, shop);
    put(g, flatSides(box(w, h, d)), M(map ? 0xffffff : wall, { map, size: 2.2, amount: 0.55 }), 0, h / 2, 0);
    put(g, box(w + 0.5, 0.35, d + 0.5), M(0xf3e2bf), 0, h, 0);
    const roof = new THREE.CylinderGeometry(0.62, 0.707, 1, 4, 1); roof.rotateY(Math.PI / 4); put(g, roof, M(0x5c7488, { size: 0.8, stretch: [1, 2.4] }), 0, h + 1.4, 0).scale.set(w, 2.6, d);
    for (const x of [-3.2, 0, 3.2]) { put(g, box(1.2, 1.5, 1), M(0xf3e2bf), x, h + 1.25, d / 2 - 0.75); put(g, box(0.75, 1, 0.2), M(0x35606e, { shine: 0.2 }), x, h + 1.25, d / 2 - 0.22); put(g, gable(1.5, 1.5, 0.5), M(0x5c7488), x, h + 2, d / 2 - 0.75); }
    for (const x of [-4.3, 4.3]) { put(g, box(0.9, 2.1, 1.8), M(0xc08058, { size: 0.5 }), x, h + 3, -0.6); for (const z of [-1.1, -0.3]) put(g, cylinder(0.12, 0.15, 0.5, 5), M(0xa94a2c), x, h + 4.3, z); }
    const cloth = canvasTexture(128, 8, (x) => { for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#f6ead0' : shop; x.fillRect(i * 16, 0, 16, 8); } }), awn = new THREE.PlaneGeometry(w - 1, 1.7);
    awn.rotateX(-1.05); put(g, awn, M(cloth ? 0xffffff : shop, { map: cloth, side: THREE.DoubleSide, amount: 0.4 }), 0, 2.75, d / 2 + 0.72);
    return g;
  },
  house: () => cottage({ w: rr(6.5, 9), d: rr(5.5, 7), h: 3.1, wall: pick(WALLS), roof: pick(ROOFS), shutters: pick([0x3f7268, 0x33566e, 0xb8553a]) }),
  villa() { const g = cottage({ w: 11, d: 7, h: 5.6, floors: 2, wall: 0xeec795, roof: 0xc4603c, pitch: 0.3, shutters: 0x4a7a5c }), t = cottage({ w: 3.6, d: 3.6, h: 8.4, floors: 3, wall: 0xf2d8a8, roof: 0xc4603c, pitch: 0.4, chimney: false, shutters: null }); t.position.set(-5.2, 0, -1); g.add(t); return g; },
  timberhouse: () => { const f = pick([2, 2, 3]); return cottage({ w: rr(6, 8), d: 6.5, h: f * 2.7, floors: f, wall: pick([0xf4e6c8, 0xf0d6a4, 0xe9c3a0]), roof: pick([0xa94a34, 0x8a4a3c, 0xc4603c]), pitch: 0.85, beams: 0x6a4030, shutters: null }); },
  barn() { const g = cottage({ w: 11, d: 7.5, h: 3.8, wall: 0xb5402c, roof: 0x6f5a5c, pitch: 0.6, chimney: false, shutters: null }), t = M(0xf4e6cc); put(g, box(3, 3, 0.2), M(0x8f2f24), 0, 1.5, 3.8); for (const s of [-1, 1]) { const b = put(g, box(4, 0.18, 0.26), t, 0, 1.5, 3.82); b.rotation.z = s * 0.785; put(g, box(0.18, 3, 0.26), t, s * 1.5, 1.5, 3.82); } return g; },
  boathouse() { const g = cottage({ w: 5, d: 5.4, h: 2.6, wall: 0xc4553a, roof: 0x5f6f78, pitch: 0.6, chimney: false, shutters: null }); for (let i = 0; i < 8; i++) put(g, box(1.7, 0.1, 0.42), M(0xb08d62, WOOD), 0, 0.5, 3.1 + i * 0.5); return g; },
  streetlamp: () => lamp(0x2f5a56, 3.7, [-0.55, 0.55]),
  lantern: () => lamp(0x3a4048, 2.7, [0]),
  watertank() { // on New York's roofs
    const g = new THREE.Group(), wood = M(0x9a6a48, WOOD), iron = M(0x5a5458, { size: 0.4 });
    for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) put(g, box(0.22, 3, 0.22), iron, x * 1.2, 1.4, z * 1.2);
    put(g, box(3.2, 0.2, 3.2), iron, 0, 2.9, 0); put(g, cylinder(1.75, 1.85, 3.4, 12), wood, 0, 4.7, 0); put(g, cone(2, 1.3, 12), M(0x7a4d3a, WOOD), 0, 7, 0); return g;
  },

  // ---- by the water ----
  seapost() { // one post and the chain to the next; they stand every 5 m
    const g = new THREE.Group(), stone = M(0xdcc9a6, { size: 0.5 }), iron = M(0x2f5a56, { size: 0.3 }); put(g, box(0.44, 0.95, 0.44), stone, 0, 0.42, 0); put(g, box(0.56, 0.12, 0.56), stone, 0, 0.9, 0); put(g, sphere(0.24, 9, 7), stone, 0, 1.15, 0);
    for (const y of [0.75, 0.42]) put(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([0, 1.25, 2.5, 3.75, 5].map((x) => new THREE.Vector3(x, y - 0.24 * Math.sin(x / 5 * Math.PI), 0))), 14, 0.032, 6), iron); return g;
  },
  sailboat() {
    const g = new THREE.Group(), hull = new THREE.SphereGeometry(1, 20, 8, 0, 6.283, Math.PI / 2, Math.PI / 2); put(g, hull, M(pick([0x2f4a5c, 0xb8402b, 0x2f6a62]), { side: THREE.DoubleSide }), 0, 0.75, 0).scale.set(3.6, 1.2, 1.15); put(g, new THREE.CircleGeometry(1, 20), M(0xc99a62, WOOD), 0, 0.72, 0).rotation.x = -Math.PI / 2; g.children[1].scale.set(3.5, 1.1, 1);
    limb(g, [0.3, 0.6, 0], [0.3, 9, 0], 0.09, 0.05, M(0x8a5a36)); const sail = (pts, c) => { const s = new THREE.BufferGeometry(); s.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3)); s.computeVertexNormals(); put(g, s, M(c, { side: THREE.DoubleSide, size: 2.2 })); }, c = pick([0xf4e2bc, 0xc8482f, 0xe9b04a, 0xf4e2bc]); sail([[0.15, 1.3, 0], [0.15, 8.6, 0], [-3.4, 1.4, 0.5]], c); sail([[0.5, 7.4, 0], [0.5, 1.2, 0], [3.7, 1.1, -0.3]], c); return g;
  },
};

// The church, houses and hilltop used for landmarks.
export const cottageRow = () => row(3, 8.5, () => { const h = scenery.house(); h.position.z = rr(-3, 3); return h; });
export const summit = () => cliff({ h: 45, r1: 30, r2: 3, bands: [0x7d8f84, 0x8f9a98, 0xa7adb0, 0xf1efe8], rough: 0.07, sides: 17 });
export function chapel() { const g = cottage({ w: 5, d: 9, h: 4.6, wall: 0xf2e4c6, roof: 0x9a4a38, pitch: 0.5, chimney: false, shutters: null }), t = M(0xf2e4c6), r = M(0x4f6f7d); put(g, box(3, 9, 3), t, 0, 4.5, 4.6); put(g, cone(2.2, 5, 4), r, 0, 11.5, 4.6).rotation.y = Math.PI / 4; put(g, box(0.12, 1.2, 0.12), M(0xe8bd58), 0, 14.4, 4.6); put(g, box(0.7, 0.12, 0.12), M(0xe8bd58), 0, 14.6, 4.6); return g; }
