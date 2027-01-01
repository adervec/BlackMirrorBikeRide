// A real city, painted: streets with pavements and crossings, every building at
// its true outline and height, the park's trees and water. The walls and windows
// are made up; the shapes are not. Built in 256 m squares, nearest first, and
// squares left behind are let go, so a long ride needs no more memory than a short one.
import * as THREE from 'three';
import { unpack } from '../routes/city.js';
import { buildGround } from './terrain.js';
import { PaintMaterial, canvasTexture } from './paint.js';
import { SURFACES } from '../physics/surfaces.js';
import { clearance, library, matrixAt, standingNear } from './artifacts.js';
import { Scatter, seeded } from './scatter.js';
import { groundCover } from './scenery.js';
import { BIOMES } from '../routes/biomes.js';
import { drawSigns, styleOf } from './cityStyle.js';
import { buildSights } from './landmarks.js';

const TILE = 256, BRICK = 0, STONE = 1, GLASS = 2, BROWN = 3;
const tileOf = (x, z) => Math.floor(x / TILE) + ',' + Math.floor(z / TILE);
const chance = (n) => { const x = Math.sin(n * 12.9898 + 4.1) * 43758.5453; return x - Math.floor(x); };
const inside = (p, x, z) => { let hit = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [a, b] = p[i], [c, d] = p[j]; if ((b > z) !== (d > z) && x < ((c - a) * (z - b)) / (d - b) + a) hit = !hit; } return hit; };
const box = (p) => ({ p, x0: Math.min(...p.map((q) => q[0])), x1: Math.max(...p.map((q) => q[0])), z0: Math.min(...p.map((q) => q[1])), z1: Math.max(...p.map((q) => q[1])) });
const holds = (b, x, z) => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1 && inside(b.p, x, z);

const repeat = (map) => { if (map) map.wrapS = map.wrapT = THREE.RepeatWrapping; return map; };
const windows = (style, kind) => repeat(canvasTexture(512, 512, (x) => { x.fillStyle = '#fff'; x.fillRect(0, 0, 512, 512); for (let i = 0; i < 16; i++) { x.save(); x.translate((i % 4) * 128, (i >> 2) * 128); style[kind].draw(x, 128, 128, Math.floor(chance(i + kind * 31) * 60), i >> 2); x.restore(); } }));
const shops = () => repeat(canvasTexture(1024, 256, (x) => {
  const awn = [['#b8402b', '#f4e6c4'], ['#2f7a72', '#f4e6c4'], ['#26304a', '#e0b040'], ['#d99a3a', '#f4e6c4']];
  for (let i = 0; i < 4; i++) {
    x.save(); x.translate(i * 256, 0); x.fillStyle = ['#4a3a38', '#2f4a4a', '#3a3f58', '#5a4434'][i]; x.fillRect(0, 0, 256, 256); x.fillStyle = '#e9d9a8'; x.fillRect(16, 92, 150, 128); x.fillStyle = '#7fa8a8'; x.fillRect(22, 98, 66, 116); x.fillRect(94, 98, 66, 116); x.fillStyle = '#e0b060'; x.fillRect(30, 160, 48, 54); x.fillStyle = '#c4584a'; x.fillRect(104, 170, 40, 44);
    x.fillStyle = '#d8c090'; x.fillRect(182, 88, 56, 168); x.fillStyle = '#5d7f86'; x.fillRect(190, 98, 40, 90); x.fillStyle = '#e9d9a8'; x.fillRect(0, 0, 256, 44); x.fillStyle = awn[i][0]; x.fillRect(12, 6, 232, 30);
    for (let k = 0; k < 14; k++) { x.fillStyle = awn[i][k % 2]; x.beginPath(); x.moveTo(8 + k * 12, 50); x.lineTo(20 + k * 12, 50); x.lineTo(20 + k * 12.4, 88); x.lineTo(8 + k * 12.4, 88); x.fill(); } x.restore();
  }
}));

// Collects four-cornered faces and turns them into one mesh.
class Faces {
  constructor(uv = false) { this.p = []; this.n = []; this.c = []; this.uv = uv ? [] : null; this.i = []; }
  quad(a, b, c, d, normal, col, uv) { const k = this.p.length / 3; this.p.push(...a, ...b, ...c, ...d); for (let j = 0; j < 4; j++) { this.n.push(...normal); this.c.push(...col); } if (this.uv) this.uv.push(...(uv || [0, 0, 0, 0, 0, 0, 0, 0])); this.i.push(k, k + 1, k + 2, k, k + 2, k + 3); }
  tris(points, index, normal, col) { const k = this.p.length / 3; for (const q of points) { this.p.push(...q); this.n.push(...normal); this.c.push(...col); if (this.uv) this.uv.push(0, 0); } for (const j of index) this.i.push(k + j); }
  mesh(material, shadow) {
    if (!this.i.length) return null; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); if (this.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2)); g.setIndex(this.i);
    const m = new THREE.Mesh(g, material); m.castShadow = shadow; m.receiveShadow = true; return m;
  }
}
const rgb = (c, k = 1) => { const q = new THREE.Color(c); return [q.r * k, q.g * k, q.b * k]; };
const COPPER = rgb('#5fa08c');

export function buildCity(scene, city, q) {
  const raw = city.raw, group = new THREE.Group(); scene.add(group);
  const PAVE = raw.pave || 4.4, FACADE = styleOf(raw), PALETTE = [0, 1, 2, 3].map((k) => FACADE[k].wall.map((c) => rgb(c))), ROOFS = FACADE.roofs.map((c) => rgb(c)), SLATE = rgb(FACADE.steep), FRAME = rgb(FACADE.windows || '#f2e6cc'), DARK = rgb('#4c6272'), RIDGE = FACADE.ridge && rgb(FACADE.ridge), POT = rgb('#c07050');
  // ---- samples of every street, for the ground and for what may stand where
  const road = [], near = new Map(), cell = (x, z) => Math.floor(x / 32) * 4096 + Math.floor(z / 32);
  const rows = city.edges.map((e) => {
    const n = Math.max(1, Math.round(e.len / 5)), out = []; let k = 1;
    for (let i = 0; i <= n; i++) {
      const at = (e.len * i) / n; while (k < e.pts.length - 1 && e.s[k] < at) k++; const a = e.pts[k - 1], b = e.pts[k], f = (at - e.s[k - 1]) / (e.s[k] - e.s[k - 1] || 1), h = Math.atan2(b[1] - a[1], b[0] - a[0]);
      const p = { x: a[0] + (b[0] - a[0]) * f, z: a[1] + (b[1] - a[1]) * f, y: a[2] + (b[2] - a[2]) * f, heading: h, gradient: (b[2] - a[2]) / (e.s[k] - e.s[k - 1] || 1), flat: e.wide / 2 + 11, half: e.wide / 2, e: e.id, at, built: e.air[k] && e.air[k - 1] ? 'bridge' : undefined };
      out.push(p); road.push(p); const c = cell(p.x, p.z); near.has(c) ? near.get(c).push(p) : near.set(c, [p]);
    }
    out.forEach((p, i) => { const a = out[Math.max(0, i - 1)], b = out[Math.min(n, i + 1)]; p.turn = Math.atan2(b.z - a.z, b.x - a.x); }); // the sides follow the bend
    return out;
  });
  const around = (x, z, f) => { const i = Math.floor(x / 32), j = Math.floor(z / 32); for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) for (const p of near.get(a * 4096 + b) || []) f(p, Math.hypot(p.x - x, p.z - z)); };
  // Is this spot on somebody else's roadway (at about this height)?
  const onRoad = (x, z, y, but, spare = 0) => { let hit = false; around(x, z, (p, d) => { if (p.e !== but && d < p.half + spare && Math.abs(p.y - y) < 3) hit = true; }); return hit; };

  const ponds = raw.water.map((w) => ({ ...box(unpack(w.slice(1), 2)), y: w[0] / 10 })), greens = raw.green.map((g) => box(unpack(g, 2))), woods = greens.slice(0, raw.woods ?? 1), wooded = (x, z) => woods.some((g) => holds(g, x, z));
  const isGreen = (x, z) => greens.some((g) => holds(g, x, z)), wetAt = (x, z) => ponds.find((w) => holds(w, x, z));
  const ground = buildGround(road, () => 0, null, { reach: 420, base: city.dem, wide: 3, lazy: true, dig: (x, z, y, d) => { const w = d > 9 && wetAt(x, z); return w ? Math.min(y, w.y - 1.2) : y; }, fine: (x, z) => ponds.some((w) => w.p.length > 4 && x > w.x0 - 32 && x < w.x1 + 32 && z > w.z0 - 32 && z < w.z1 + 32) });

  // ---- what each square holds
  const squares = new Map(), square = (k) => { if (!squares.has(k)) { const [i, j] = k.split(',').map(Number); squares.set(k, { k, x: (i + 0.5) * TILE, z: (j + 0.5) * TILE, buildings: [], streets: [], nodes: [], ground: null, meshes: null }); } return squares.get(k); };
  raw.buildings.forEach((b, i) => { square(tileOf(b[4] / 10, b[5] / 10)).buildings.push(i); });
  rows.forEach((r, e) => { for (let i = 1; i < r.length; i++) square(tileOf(r[i].x, r[i].z)).streets.push([e, i]); });
  city.nodes.forEach((n, i) => square(tileOf(n.at[0], n.at[1])).nodes.push(i));
  for (const t of ground.tiles) square(t.x + ',' + t.z).ground = t;

  const mats = Object.fromEntries([BRICK, STONE, GLASS, BROWN].map((k) => [k, new PaintMaterial({ map: windows(FACADE, k), vertexColors: true, size: 3.4, amount: k === GLASS ? 0.5 : 0.75, shine: k === GLASS ? 0.12 : 0 })]));
  const plain = new PaintMaterial({ vertexColors: true, size: 2.6, amount: 0.8 }), shop = new PaintMaterial({ map: shops(), vertexColors: true, size: 2, amount: 0.5 }), street = new PaintMaterial({ vertexColors: true, size: 2.8, amount: 0.7 }), earth = new PaintMaterial({ vertexColors: true, size: 5 }), sign = FACADE.signs && new PaintMaterial({ map: canvasTexture(1024, 420, (x) => drawSigns(x, 1024, 420, FACADE.signs)), vertexColors: true, size: 1, amount: 0.25 });
  const TAR = rgb('#9d9298'), DRIVE = rgb('#a89a94'), WALK = rgb('#d9cbb0'), KERB = rgb('#b8a894'), LINE = rgb('#f6ecd0'), YELLOW = rgb('#e8b848'), GRASS = [rgb(BIOMES.park.groundLow), rgb(BIOMES.park.ground)], TOWN = raw.style ? [rgb('#a8a294'), rgb('#c9c0ae')] : [rgb('#a59a8a'), rgb('#c2b49a')], UP = [0, 1, 0];

  // One wall ring. kinds: the material's faces; lift: how far outside the outline
  function walls(f, p, y0, y1, col, uv = null, out = 0) {
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const [ax, az] = p[j], [bx, bz] = p[i], len = Math.hypot(bx - ax, bz - az); if (len < 0.2) continue;
      const nx = (bz - az) / len, nz = -(bx - ax) / len, u = uv ? uv(len, i) : null, k = 1 + (nx * 0.06 - nz * 0.03), c = [col[0] * k, col[1] * k, col[2] * k], ox = nx * out, oz = nz * out, ex = ((bx - ax) / len) * out, ez = ((bz - az) / len) * out;
      f.quad([ax + ox - ex, y0, az + oz - ez], [ax + ox - ex, y1, az + oz - ez], [bx + ox + ex, y1, bz + oz + ez], [bx + ox + ex, y0, bz + oz + ez], [nx, 0, nz], c, u && [u[0], u[2], u[0], u[3], u[1], u[3], u[1], u[2]]);
    }
  }
  // A roof with slopes: mansard slates with a flat top, or a ridge along the longer side of a four-cornered house.
  const lid = (F, p, y, c) => { const flat = p.map(([x, z]) => new THREE.Vector2(x, z)), t = THREE.ShapeUtils.triangulateShape(flat, []); F.plain.tris(p.map(([x, z]) => [x, y, z]), t.flatMap(([a, c, d]) => (THREE.ShapeUtils.area([flat[a], flat[c], flat[d]]) > 0 ? [a, d, c] : [a, c, d])), UP, c); };
  function steep(p, shape, tall) {
    const n = p.length, side = (k) => { const a = p[(k + n - 1) % n], b = p[k], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return { a, b, l, nx: (b[1] - a[1]) / l, nz: -(b[0] - a[0]) / l }; }, S = p.map((_, k) => side(k));
    if (shape === 4 && n === 4) {
      const k = S[0].l + S[2].l > S[1].l + S[3].l ? 0 : 1, A = S[k], B = S[(k + 2) % 4], half = (S[(k + 1) % 4].l + S[(k + 3) % 4].l) / 4, rise = Math.min(half * 1.05, tall * 0.45, 7), mid = (u, v) => [(u[0] + v[0]) / 2, (u[1] + v[1]) / 2], r0 = mid(A.a, B.b), r1 = mid(A.b, B.a);
      return { rise, draw(F, _, y) { const at = (q, h) => [q[0], y + h, q[1]], len = Math.hypot(half, rise) || 1; for (const [s, u, v] of [[A, r0, r1], [B, r1, r0]]) F.plain.quad(at(s.a, 0), at(u, rise), at(v, rise), at(s.b, 0), [(s.nx * rise) / len, half / len, (s.nz * rise) / len], SLATE); for (const [s, r] of [[S[(k + 1) % 4], r1], [S[(k + 3) % 4], r0]]) F.plain.tris([at(s.a, 0), at(r, rise), at(s.b, 0)], [0, 1, 2], [s.nx, 0, s.nz], RIDGE || FRAME); } };
    }
    const inset = Math.min(1.5, Math.min(...S.map((s) => s.l)) * 0.4), q = p.map((c, k) => { const a = S[k], b = S[(k + 1) % n], m = Math.max(0.35, 1 + a.nx * b.nx + a.nz * b.nz); return [c[0] - ((a.nx + b.nx) * inset) / m, c[1] - ((a.nz + b.nz) * inset) / m]; });
    if (inset < 0.5 || tall < 8 || Math.sign(THREE.ShapeUtils.area(p.map(([x, z]) => ({ x, y: z })))) !== Math.sign(THREE.ShapeUtils.area(q.map(([x, z]) => ({ x, y: z }))))) return null;
    const rise = Math.min(3.6, tall * 0.25), len = Math.hypot(inset, rise);
    return { rise, draw(F, _, y, i) {
      S.forEach((s, k) => {
        const u = q[(k + n - 1) % n], v = q[k]; F.plain.quad([s.a[0], y, s.a[1]], [u[0], y + rise, u[1]], [v[0], y + rise, v[1]], [s.b[0], y, s.b[1]], [(s.nx * rise) / len, inset / len, (s.nz * rise) / len], SLATE);
        const m = Math.floor(s.l / 3.2); if (s.l > 5 && rise > 2.4) for (let j = 0; j < m; j++) { // dormers
          const f = (j + 0.5) / m, tx = -s.nz, tz = s.nx, P = (o, h, a) => [s.a[0] + (s.b[0] - s.a[0]) * f + tx * o * -1 + s.nx * a, y + h, s.a[1] + (s.b[1] - s.a[1]) * f + tz * o * -1 + s.nz * a];
          F.plain.quad(P(0.75, 0.35, -0.12), P(0.75, 2.3, -0.12), P(-0.75, 2.3, -0.12), P(-0.75, 0.35, -0.12), [s.nx, 0, s.nz], FRAME); F.plain.quad(P(0.5, 0.5, -0.08), P(0.5, 2.05, -0.08), P(-0.5, 2.05, -0.08), P(-0.5, 0.5, -0.08), [s.nx, 0, s.nz], DARK);
          F.plain.quad(P(0.85, 2.3, -0.02), P(0.85, 2.3, -1.3), P(-0.85, 2.3, -1.3), P(-0.85, 2.3, -0.02), UP, ROOFS[0]);
        }
      });
      lid(F, q, y + rise, ROOFS[Math.floor(chance(i + 7) * ROOFS.length)]);
      const c = q[Math.floor(chance(i + 9) * n)], e = q[(Math.floor(chance(i + 9) * n) + Math.floor(n / 2)) % n], w = 0.5; // chimney stacks with their row of pots
      for (const f of [0.12, 0.5]) { const x = c[0] + (e[0] - c[0]) * f, z = c[1] + (e[1] - c[1]) * f; walls(F.plain, [[x - w, z - 1.1], [x + w, z - 1.1], [x + w, z + 1.1], [x - w, z + 1.1]], y + rise - 0.5, y + rise + 1.9, FRAME); walls(F.plain, [[x - 0.25, z - 0.9], [x + 0.25, z - 0.9], [x + 0.25, z + 0.9], [x - 0.25, z + 0.9]], y + rise + 1.9, y + rise + 2.5, POT); }
    } };
  }
  function building(i, F, tanks) {
    const b = raw.buildings[i], p = unpack(b.slice(4), 2), kind = b[3] % 4, shape = b[3] >> 2, base = b[0] / 10, low = base + b[1] / 10, top = base + b[2] / 10, style = FACADE[kind], r = chance(i), col = PALETTE[kind][Math.floor(r * PALETTE[kind].length)].map((v) => v * (0.9 + chance(i + 0.5) * 0.2));
    let area = 0, cx = 0, cz = 0; p.forEach(([x, z], k) => { const [a, c] = p[(k + 1) % p.length]; area += x * c - a * z; cx += x / p.length; cz += z / p.length; }); area = Math.abs(area) / 2;
    const inner = shape > 2 ? steep(p, shape, top - low) : null, rise = inner ? inner.rise : shape > 2 ? 0 : shape ? Math.min((top - low) * 0.4, Math.sqrt(area) * (shape === 1 ? 0.6 : 0.5)) : 0, eave = top - rise, floors = Math.max(1, Math.round((eave - low) / style.h)), shift = Math.floor(r * 4) / 4;
    // shops face the wide streets
    const front = []; if (b[1] === 0 && (style.shops || F.sign) && eave - low > 7) p.forEach(([x, z], k) => { const [a, c] = p[(k + p.length - 1) % p.length], len = Math.hypot(x - a, z - c), mx = (x + a) / 2, mz = (z + c) / 2; if (len < 6) return; const nx = (z - c) / len, nz = -(x - a) / len; around(mx, mz, (s, d) => { if (!front.includes(k) && city.edges[s.e].wide >= (FACADE.signs || raw.pave < 3 ? 6.5 : 12) && !city.edges[s.e].park && d < s.half + 16 && ((s.x - mx) * nx + (s.z - mz) * nz) / d > 0.7) front.push(k); }); });
    if (!b[1]) walls(F.plain, p, base - 5, base, col.map((v) => v * 0.7));
    walls(F[kind], p, low, eave, col, (len) => { const n = Math.round(len / style.w); return n ? [shift, shift + n / 4, 0, floors / 4] : [0, 0, 0, 0]; });
    for (const k of front) { const e = [p[(k + p.length - 1) % p.length], p[k]], len = Math.hypot(e[1][0] - e[0][0], e[1][1] - e[0][1]), n = Math.max(1, Math.round(len / 6)); const [ax, az] = e[0], [bx, bz] = e[1], nx = (bz - az) / len, nz = -(bx - ax) / len, o = 0.16, y = Math.max(...e.map(([x, z]) => ground.heightAt(x, z) ?? base)); F.shop.quad([ax + nx * o, base - 0.5, az + nz * o], [ax + nx * o, y + 4.3, az + nz * o], [bx + nx * o, y + 4.3, bz + nz * o], [bx + nx * o, base - 0.5, bz + nz * o], [nx, 0, nz], [1, 1, 1], [shift, 0, shift, 1, shift + n / 4, 1, shift + n / 4, 0]); }
    if (F.sign && low === base && eave - low > 9 && eave - low < 70) for (const k of front) for (let m = Math.max(1, Math.floor(Math.hypot(p[k][0] - p[(k + p.length - 1) % p.length][0], p[k][1] - p[(k + p.length - 1) % p.length][1]) / 15)), q = 0; q < m; q++) { // signs stand out from the wall, one above the other
      const [ax, az] = p[(k + p.length - 1) % p.length], [bx, bz] = p[k], len = Math.hypot(bx - ax, bz - az), nx = (bz - az) / len, nz = -(bx - ax) / len, f = (q + (chance(i + k + q) < 0.5 ? 0.06 : 0.94)) / m, x = ax + (bx - ax) * f, z = az + (bz - az) * f;
      for (let y = low + 5, j = 0; y + 3.6 < Math.min(eave, low + 26) && j < 4; y += 4.1, j++) { if (chance(i * 3 + j + k + q * 11) < 0.25) continue; const u = Math.floor(chance(i * 7 + j * 5 + k + q * 3) * 8) / 8, a = [x + nx * 0.15, y, z + nz * 0.15], b = [x + nx * 1.25, y, z + nz * 1.25], up = (q) => [q[0], y + 3.6, q[2]], n = [(bx - ax) / len, 0, (bz - az) / len]; F.sign.quad(a, up(a), up(b), b, [-n[0], 0, -n[2]], [1, 1, 1], [u + 0.125, 0, u + 0.125, 1, u, 1, u, 0]); F.sign.quad(b, up(b), up(a), a, n, [1, 1, 1], [u + 0.125, 0, u + 0.125, 1, u, 1, u, 0]); }
    }
    if (kind !== GLASS && (!shape || inner) && area > 40 && eave - low > 6) { const c = col.map((v) => Math.min(1, v * 1.16)); walls(F.plain, p, eave - 0.9, eave + (inner ? 0.05 : 0.7), c, null, 0.45); }
    const roof = ROOFS[Math.floor(chance(i + 7) * ROOFS.length)];
    if (inner) inner.draw(F, p, eave, i);
    else if (shape && shape < 3) for (let s = 0, n = shape === 1 ? 1 : 5; s < n; s++) { // a point, or a dome in rings
      const at = (t) => (shape === 1 ? [1 - t, t] : [Math.cos((t * Math.PI) / 2), Math.sin((t * Math.PI) / 2)]), [w0, h0] = at(s / n), [w1, h1] = at((s + 1) / n), tint = shape === 2 || r < 0.5 ? COPPER : SLATE;
      p.forEach(([x, z], k) => { const [a, c] = p[(k + p.length - 1) % p.length], len = Math.hypot(x - a, z - c) || 1, nx = (z - c) / len, nz = -(x - a) / len, P = (X, Z, w, h) => [cx + (X - cx) * w, eave + rise * h, cz + (Z - cz) * w]; F.plain.quad(P(a, c, w0, h0), P(a, c, w1, h1), P(x, z, w1, h1), P(x, z, w0, h0), [nx * 0.75, 0.66, nz * 0.75], tint); });
    }
    else lid(F, p, eave, roof);
    // the city's wooden water tanks
    if (!shape && style.tank && eave - low > 24 && eave - low < 110 && area > 220 && chance(i + 3) < 0.45 && inside(p, cx, cz)) tanks.push(matrixAt(cx, eave, cz, r * 6, 0.9 + r * 0.5));
  }

  function streetPart(e, i, F) {
    const E = city.edges[e], a = rows[e][i - 1], b = rows[e][i], half = E.wide / 2, side = (p, o, y) => [p.x - Math.sin(p.turn) * o, p.y + y, p.z + Math.cos(p.turn) * o], lift = 0.004 + (e % 7) * 0.002;
    const strip = (f, o0, y0, o1, y1, c, n = UP) => f.quad(side(a, o0, y0), side(b, o0, y0), side(b, o1, y1), side(a, o1, y1), n, c);
    strip(F.street, half, lift, -half, lift, E.park ? DRIVE : TAR);
    for (const s of [1, -1]) {
      if (E.park) { strip(F.street, ...(s > 0 ? [half - 0.35, lift + 0.012, half - 0.5, lift + 0.012] : [-half + 0.5, lift + 0.012, -half + 0.35, lift + 0.012]), LINE); const g = GRASS[0]; strip(F.earth, ...(s > 0 ? [half + 3, -0.4, half, lift] : [-half, lift, -half - 3, -0.4]), g); if (a.built) strip(F.street, ...(s > 0 ? [half + 0.4, 0.9, half, 0.9] : [-half, 0.9, -half - 0.4, 0.9]), WALK); continue; }
      const mid = side(a, s * (half + PAVE / 2), 0), end = side(b, s * (half + PAVE / 2), 0); if (onRoad(mid[0], mid[2], a.y, e, 0.8) || onRoad(end[0], end[2], b.y, e, 0.8)) continue; // the cross street is here
      const n = [-Math.sin(a.turn) * -s, 0, Math.cos(a.turn) * -s];
      if (s > 0) { strip(F.street, half + PAVE, 0.2, half, 0.2, WALK); strip(F.street, half, 0.2, half, 0, KERB, n); strip(F.street, half + PAVE + 0.1, -1.6, half + PAVE, 0.2, KERB, [-n[0], 0, -n[2]]); }
      else { strip(F.street, -half, 0.2, -half - PAVE, 0.2, WALK); strip(F.street, -half, 0, -half, 0.2, KERB, n); strip(F.street, -half - PAVE, 0.2, -half - PAVE - 0.1, -1.6, KERB, [-n[0], 0, -n[2]]); }
    }
    if (a.built && b.built) { // a bridge: sides and railings
      const c = rgb('#cdb48a'); for (const s of [1, -1]) { const o = s * (half + 0.4), n = [-Math.sin(a.turn) * s, 0, Math.cos(a.turn) * s]; F.street.quad(side(a, o, -1.3), side(a, o, 0.9), side(b, o, 0.9), side(b, o, -1.3), n, c); F.street.quad(side(a, o, -1.3), side(b, o, -1.3), side(b, o, 0.9), side(a, o, 0.9), n, c); F.street.quad(side(a, s * half, 0), side(b, s * half, 0), side(b, s * half, 0.9), side(a, s * half, 0.9), [-n[0], 0, -n[2]], c); F.street.quad(side(a, s * half, 0), side(a, s * half, 0.9), side(b, s * half, 0.9), side(b, s * half, 0), [-n[0], 0, -n[2]], c); }
      F.street.quad(side(a, half + 0.4, -1.3), side(b, half + 0.4, -1.3), side(b, -half - 0.4, -1.3), side(a, -half - 0.4, -1.3), [0, -1, 0], rgb('#8a7f7c')); F.street.quad(side(a, half + 0.4, -1.3), side(a, -half - 0.4, -1.3), side(b, -half - 0.4, -1.3), side(b, half + 0.4, -1.3), [0, -1, 0], rgb('#8a7f7c'));
    }
    if (!!a.built !== !!b.built) { // it lands on a stone block, unless a road runs there
      const p = a.built ? a : b, o = half + 0.5; let free = true; around(p.x, p.z, (r, d) => { if (r.e !== e && p.y - r.y > 3 && d < r.half + 3) free = false; });
      if (free) { const c = rgb('#c2a880'), f = [Math.cos(p.turn), Math.sin(p.turn)], at = (u, v, y) => [p.x + f[0] * u - f[1] * v, p.y + y, p.z + f[1] * u + f[0] * v]; for (const [u0, v0, u1, v1] of [[-1.2, -o, 1.2, -o], [1.2, -o, 1.2, o], [1.2, o, -1.2, o], [-1.2, o, -1.2, -o]]) { const n = [f[0] * (v1 - v0) + f[1] * (u1 - u0), 0, f[1] * (v1 - v0) - f[0] * (u1 - u0)], l = Math.hypot(n[0], n[2]); F.plain.quad(at(u0, v0, -9), at(u0, v0, -0.1), at(u1, v1, -0.1), at(u1, v1, -9), [n[0] / l, 0, n[2] / l], c); } }
    }
    // lane lines, away from the crossings
    if (onRoad(a.x, a.z, a.y, e, 3) || onRoad(b.x, b.z, b.y, e, 3)) return;
    const lanes = E.park ? 1 : Math.max(2, Math.round((E.wide - 2) / 3.6)), w = E.park ? 0 : (E.wide - 2) / lanes;
    if (!E.park && i % 2) for (let k = 1; k < lanes; k++) { const o = -E.wide / 2 + 1 + k * w; strip(F.street, o + 0.07, lift + 0.014, o - 0.07, lift + 0.014, k * 2 === lanes ? YELLOW : LINE); }
  }
  // Zebra stripes across each arm of a junction.
  function crossing(n, F) {
    const N = city.nodes[n], wide = Math.max(...N.out.map((o) => city.edges[o.e].wide)); // a round patch joins the arms
    const c = [N.at[0], N.at[2] + 0.012, N.at[1]], r = wide / 2, all = N.out.every((o) => city.edges[o.e].park), pts = [c]; for (let i = 0; i <= 16; i++) { const x = c[0] + Math.cos((i / 16) * 6.283) * r, z = c[2] - Math.sin((i / 16) * 6.283) * r; let y = c[1], d = Infinity; around(x, z, (p, q) => { if (q < d && N.out.some((o) => o.e === p.e)) { d = q; y = p.y + 0.012 + p.gradient * ((x - p.x) * Math.cos(p.heading) + (z - p.z) * Math.sin(p.heading)); } }); pts.push([x, y, z]); } // as the streets slope
    F.street.tris(pts, Array.from({ length: 16 }, (_, i) => [0, i + 1, i + 2]).flat(), UP, all ? DRIVE : TAR);
    if (N.out.length < 3) return;
    for (const o of N.out) {
      const E = city.edges[o.e], row = o.d > 0 ? rows[o.e] : [...rows[o.e]].reverse(); if (E.park || E.len < 30) continue;
      const i = row.findIndex((p) => !onRoad(p.x, p.z, p.y, o.e, 1.5)); if (i < 0 || i > row.length / 2) continue;
      const p = row[i], h = p.turn, f = [Math.cos(h), Math.sin(h)], l = [-Math.sin(h), Math.cos(h)], y = p.y + 0.028, at = (u, v) => [p.x + f[0] * u + l[0] * v, y + p.gradient * u, p.z + f[1] * u + l[1] * v];
      for (let v = -E.wide / 2 + 0.6; v < E.wide / 2 - 0.5; v += 1.25) F.street.quad(at(-1.5, v + 0.6), at(1.5, v + 0.6), at(1.5, v), at(-1.5, v), UP, LINE);
    }
  }

  // In small steps, so a square is never a stutter: stops whenever its share of the frame is used up.
  function* make(sq) {
    const F = { [BRICK]: new Faces(true), [STONE]: new Faces(true), [GLASS]: new Faces(true), [BROWN]: new Faces(true), shop: new Faces(true), plain: new Faces(), street: new Faces(), earth: new Faces(), ...(sign ? { sign: new Faces(true) } : {}) }, tanks = [], meshes = [];
    const attempt = (f) => { try { f(); } catch (e) { console.warn('Left out of the city:', e.message); } };
    for (const i of sq.buildings) { attempt(() => building(i, F, tanks)); yield; }
    for (const [e, i] of sq.streets) { attempt(() => streetPart(e, i, F)); yield; }
    for (const n of sq.nodes) { attempt(() => crossing(n, F)); yield; }
    for (const [k, m] of [...Object.entries(mats), ['shop', shop], ['plain', plain], ['street', street], ['earth', earth], ...(sign ? [['sign', sign]] : [])]) { const x = F[k].mesh(m, k !== 'street' && k !== 'earth'); if (x) meshes.push(x); yield; }
    const t = sq.ground && { positions: [], points: [], index: [] }; if (t) for (const c of sq.ground.cells) { ground.add(t, c); yield; }
    if (t) attempt(() => {
      const n = t.positions.length / 3, col = new Float32Array(n * 3), g = new THREE.BufferGeometry();
      for (let i = 0; i < n; i++) { const x = t.positions[i * 3], z = t.positions[i * 3 + 2], [a, b] = isGreen(x, z) ? GRASS : TOWN, f = 0.5 + ground.roll(x, z) * 0.5; for (let j = 0; j < 3; j++) col[i * 3 + j] = a[j] + (b[j] - a[j]) * f; }
      g.setAttribute('position', new THREE.Float32BufferAttribute(t.positions, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(t.index); g.computeVertexNormals(); const m = new THREE.Mesh(g, earth); m.receiveShadow = true; meshes.push(m);
    });
    if (tanks.length) for (const { geometry, material } of lib.parts('watertank#0')) { const m = new THREE.InstancedMesh(geometry, material, tanks.length); tanks.forEach((t, i) => m.setMatrixAt(i, t)); m.castShadow = true; m.computeBoundingSphere(); m.userData.shared = true; meshes.push(m); }
    for (const m of meshes) group.add(m); sq.meshes = meshes;
  }
  function release(sq) { for (const m of sq.meshes) { group.remove(m); if (m.userData.shared) m.dispose(); else m.geometry.dispose(); } sq.meshes = null; }

  // ---- always there: the skyline beyond the squares, a little slimmer so it hides inside the real thing
  const lib = library(), F = new Faces();
  raw.buildings.forEach((b, i) => { if (b[2] < 800) return; const p = unpack(b.slice(4), 2), cx = p.reduce((m, q) => m + q[0], 0) / p.length, cz = p.reduce((m, q) => m + q[1], 0) / p.length, s = p.map(([x, z]) => [cx + (x - cx) * 0.9, cz + (z - cz) * 0.9]), kind = b[3] % 4, col = PALETTE[kind][Math.floor(chance(i) * PALETTE[kind].length)].map((v) => v * 0.8); walls(F, s, b[0] / 10 + b[1] / 10, (b[0] + b[2]) / 10 - 2, col); });
  for (const [wide, rail, ...d] of raw.decks || []) { // roads and railways overhead
    const pts = unpack(d, 3), half = wide / 20, c = rgb(rail ? '#b8a890' : '#c8c4b8'), low = c.map((v) => v * 0.72); let since = 20;
    const row = pts.map((q, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], h = Math.atan2(b[1] - a[1], b[0] - a[0]); return { q, l: (o, y) => [q[0] - Math.sin(h) * o, q[2] + y, q[1] + Math.cos(h) * o], n: [-Math.sin(h), 0, Math.cos(h)], h }; });
    row.forEach((r, i) => {
      if (!i) return; const a = row[i - 1], neg = r.n.map((v) => -v); F.quad(a.l(half, 0), r.l(half, 0), r.l(-half, 0), a.l(-half, 0), UP, rail ? low : TAR); F.quad(a.l(-half, -1.5), r.l(-half, -1.5), r.l(half, -1.5), a.l(half, -1.5), [0, -1, 0], low);
      for (const s of [1, -1]) { const o = half * s, n = s > 0 ? r.n : neg, Q = [a.l(o, -1.5), a.l(o, 1), r.l(o, 1), r.l(o, -1.5)]; if (s > 0) Q.reverse(); F.quad(...Q, n, c); const I = [a.l(o * 0.98, 0), a.l(o * 0.98, 1), r.l(o * 0.98, 1), r.l(o * 0.98, 0)]; if (s < 0) I.reverse(); F.quad(...I, n.map((v) => -v), c); }
      since += Math.hypot(r.q[0] - a.q[0], r.q[1] - a.q[1]); if (since < 32 || onRoad(r.q[0], r.q[1], city.dem(r.q[0], r.q[1]), -1, 1.5)) return; since = 0; // a pillar, where no street is in the way
      const [x, , z] = r.l(0, 0), g = city.dem(x, z) - 2, w = 0.9, P = [[x - w, z - w], [x + w, z - w], [x + w, z + w], [x - w, z + w]]; walls(F, P, g, r.q[2] - 1.5, low);
    });
  }
  const skyline = F.mesh(plain, false); if (skyline) group.add(skyline);
  const water = new PaintMaterial({ color: 0x3f9fa8, kind: 'water' });
  const sheet = { p: [], n: [], i: [] }; for (const w of ponds) { const g = new THREE.ShapeGeometry(new THREE.Shape(w.p.map(([x, z]) => new THREE.Vector2(x, -z)))), q = g.getAttribute('position'), k = sheet.p.length / 3; for (let i = 0; i < q.count; i++) { sheet.p.push(q.getX(i), w.y, -q.getY(i)); sheet.n.push(0, 1, 0); } for (const i of g.index.array) sheet.i.push(k + i); }
  if (sheet.i.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(sheet.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(sheet.n, 3)); g.setIndex(sheet.i); group.add(new THREE.Mesh(g, water)); }
  if (raw.style) { // the land beyond the streets, coarse and a little low, so that far hills are there
    const D = raw.dem, n = 3, W = Math.floor((D.w - 1) / n), H = Math.floor((D.h - 1) / n), pos = [], col = [], index = [], dry = (x, z) => !wetAt(x, z), step = D.step * n;
    for (let j = 0; j <= H; j++) for (let i = 0; i <= W; i++) { const x = D.x + i * step, z = D.z + j * step; let y = Infinity; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) y = Math.min(y, city.dem(x + (a * step) / 2, z + (b * step) / 2)); pos.push(x, y - 6, z); const c = (isGreen(x, z) ? GRASS : TOWN)[1]; col.push(...c.map((v) => v * 0.92)); }
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const k = j * (W + 1) + i, x = D.x + i * step, z = D.z + j * step; if (dry(x, z) && dry(x + step, z) && dry(x, z + step) && dry(x + step, z + step) && dry(x + step / 2, z + step / 2)) index.push(k, k + W + 1, k + 1, k + 1, k + W + 1, k + W + 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(index); g.computeVertexNormals(); group.add(new THREE.Mesh(g, earth));
  }
  const sights = buildSights(raw.sights || []); group.add(sights.group);

  // ---- trees, lamps and grass
  const CELL = 48, spots = [], seen = new Set(), trees = new Map(); for (const [x, z] of unpack(raw.trees, 2)) { const k = Math.floor(x / CELL) + ',' + Math.floor(z / CELL); trees.has(k) ? trees.get(k).push([x, z]) : trees.set(k, [[x, z]]); }
  for (const p of road) for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) { const i = Math.floor(p.x / CELL) + a, j = Math.floor(p.z / CELL) + b, k = i + ',' + j; if (seen.has(k)) continue; seen.add(k); spots.push({ x: (i + 0.5) * CELL, z: (j + 0.5) * CELL, k }); }
  const open = (x, z, r) => { let d = Infinity; around(x, z, (p, m) => { d = Math.min(d, m - p.half); }); return d > r; };
  const big = new Scatter(scene, { spots, reach: q.reach, shadow: q.shadows !== false, model: (n) => lib.parts(n), fill(i, rnd) {
    const s = spots[i], out = [], tree = (x, z, scale) => { const name = `deciduous#${Math.floor(rnd() * 4)}`, y = ground.heightAt(x, z), size = lib.size(name); if (y != null) out.push({ model: name, matrix: matrixAt(x, y - 0.1, z, rnd() * 6.28, scale), x, y, z, tall: size.tall * scale, thick: size.thin * scale, tree: true }); };
    for (const [x, z] of trees.get(s.k) || []) if (open(x, z, 1.2)) tree(x, z, 1.1 + rnd() * 0.8);
    const glade = Math.sin(s.x * 0.0093 + 1) + Math.sin(s.z * 0.0071 + s.x * 0.004); // lawns between the woods
    if (wooded(s.x, s.z)) for (let k = 0; k < (glade > 0.7 ? 1 : glade > -0.2 ? 4 : 8) * q.more; k++) { const x = s.x + (rnd() - 0.5) * CELL, z = s.z + (rnd() - 0.5) * CELL; if (open(x, z, 3.5) && wooded(x, z) && !wetAt(x, z)) tree(x, z, 1.3 + rnd() * 1.1); }
    around(s.x, s.z, (p) => { const E = city.edges[p.e]; if (Math.floor(p.x / CELL) + ',' + Math.floor(p.z / CELL) !== s.k || p.at < 14 || p.at > E.len - 14 || p.built) return; const n = Math.round(p.at / (E.len / Math.max(1, Math.round(E.len / 5)))), sd = n % 14 === 3 ? 1 : n % 14 === 10 ? -1 : 0, plant = !E.park && E.wide < 13 && (n % 4 === 1) && chance(p.e * 7 + n) < 0.55; if (!sd && !plant) return;
      const side = sd || (n % 8 < 4 ? 1 : -1), o = side * (p.half + (E.park ? 1.6 : 0.9)), x = p.x - Math.sin(p.turn) * o, z = p.z + Math.cos(p.turn) * o; if (onRoad(x, z, p.y, p.e, 1)) return;
      if (sd) { const name = 'streetlamp#0', size = lib.size(name); out.push({ model: name, matrix: matrixAt(x, p.y + (E.park ? -0.1 : 0.2), z, Math.atan2(side * Math.sin(p.turn), -side * Math.cos(p.turn)), 1), x, y: p.y, z, tall: size.tall, thick: 0.2 }); } else { const before = out.length; tree(x, z, 0.9 + rnd() * 0.4); if (out.length > before) out[before].matrix.elements[13] = p.y + 0.15; } });
    return out;
  } });
  const cover = q.cover && groundCover(BIOMES.park.cover, BIOMES.park.ground), G = 12, blades = new Map(), odds = cover ? cover.odds.reduce((a, b) => a + b, 0) : 0;
  const fillGrass = (key, rnd) => { const [i, j] = key.split(',').map(Number), out = []; for (let k = 0; k < cover.n * 4; k++) { const x = (i + rnd()) * G, z = (j + rnd()) * G; if (!open(x, z, 0.4) || !isGreen(x, z) || wetAt(x, z)) continue; let r = rnd() * odds, m = 0; while ((r -= cover.odds[m]) > 0) m++; const y = ground.heightAt(x, z); if (y != null) out.push({ model: String(m), matrix: matrixAt(x, y - 0.02, z, rnd() * 6.283, 0.75 + rnd() * 0.7) }); } return out; };
  // The grass follows the rider in 12 m patches (the park is too big to list). New patches are sown a few per frame, before they come into view.
  const sown = (k) => { const [i, j] = k.split(','); let s = Math.abs((i * 7919 + j * 104729) % 2147483646) + 1; const l = fillGrass(k, () => (s = (s * 16807) % 2147483647) / 2147483647); blades.set(k, l); return l; };
  const patches = (p, R) => { const out = []; for (let i = Math.floor((p.x - R) / G); i <= (p.x + R) / G; i++) for (let j = Math.floor((p.z - R) / G); j <= (p.z + R) / G; j++) out.push(i + ',' + j); return out; };
  let small = null, smallAt = null, toSow = [];
  function grass(p, until, leap) {
    if (!cover) return;
    if (leap || !smallAt || Math.hypot(p.x - smallAt.x, p.z - smallAt.z) >= 10) {
      smallAt = { x: p.x, z: p.z }; small ||= new Scatter(scene, { spots: [], reach: 1e9, model: (n) => cover.models[+n](), fill: null });
      const wide = patches(p, q.cover + 2 * G), near = patches(p, q.cover), keep = new Set(wide); for (const k of blades.keys()) if (!keep.has(k)) blades.delete(k);
      toSow = wide.filter((k) => !blades.has(k)); small.spots = near.map(() => p); small.made = new Map(near.map((k, n) => [n, blades.get(k) || (leap ? sown(k) : [])])); small.at = null; small.update(p);
    }
    while (toSow.length && performance.now() < until) { const k = toSow.pop(); if (!blades.has(k)) sown(k); }
  }

  // A camera may not go through a wall: how much of the way to it is clear, 0 to 1.
  const trees3d = clearance(big), shapes = new Map(), shape = (i) => { if (!shapes.has(i)) shapes.set(i, { ...box(unpack(raw.buildings[i].slice(4), 2)), low: (raw.buildings[i][0] + raw.buildings[i][1]) / 10, top: (raw.buildings[i][0] + raw.buildings[i][2]) / 10 }); return shapes.get(i); };
  const walls3d = (from, to) => {
    const list = []; for (const k of new Set([[from, 0], [to, 0], [to, 40], [to, -40]].flatMap(([p, o]) => [tileOf(p.x + o, p.z), tileOf(p.x, p.z + o)]))) list.push(...(squares.get(k)?.buildings || []));
    const x0 = Math.min(from.x, to.x), x1 = Math.max(from.x, to.x), z0 = Math.min(from.z, to.z), z1 = Math.max(from.z, to.z), near = list.map(shape).filter((b) => b.x1 > x0 && b.x0 < x1 && b.z1 > z0 && b.z0 < z1); if (!near.length) return 1;
    for (let k = 1; k <= 16; k++) { const f = k / 16, x = from.x + (to.x - from.x) * f, y = from.y + 1 + (to.y - from.y - 1) * f, z = from.z + (to.z - from.z) * f; if (near.some((b) => y < b.top + 0.5 && y > b.low - 0.5 && holds(b, x, z))) return (k - 1.5) / 16; }
    return 1;
  };

  const reach = q.reach * 0.85 + 180, all = [...squares.values()].filter((s) => s.buildings.length || s.streets.length || s.ground);
  let busy = null, soon = { x: 0, z: 0, list: [] };
  const city3d = {
    group, ground, tiles: [], reach,
    update(p) {
      sights.update();
      const far = (s) => Math.hypot(s.x - p.x, s.z - p.z), leap = !this.at || Math.hypot(p.x - this.at.x, p.z - this.at.z) > 60, until = performance.now() + (leap ? 1200 : 3); this.at = { x: p.x, z: p.z }; // the first moments may take their time
      for (;;) {
        if (!busy) { const want = all.filter((s) => !s.meshes && far(s) < reach).sort((a, b) => far(a) - far(b))[0]; if (!want) break; busy = { s: want, job: make(want) }; }
        let done = false; while (!(done = busy.job.next().done) && performance.now() < until); if (done) busy = null; if (performance.now() >= until) break;
      }
      for (const s of all) if (s.meshes && far(s) > reach * 1.4) release(s);
      // trees and lamps coming into view next are worked out ahead of time, a few at a time
      if (leap || Math.hypot(p.x - soon.x, p.z - soon.z) > 12) soon = { x: p.x, z: p.z, list: big.spots.flatMap((s, i) => (!big.made.has(i) && far(s) < q.reach * 1.05 + 70 ? [i] : [])).sort((a, b) => far(big.spots[b]) - far(big.spots[a])) };
      while (!leap && soon.list.length && performance.now() < until + 1) { const i = soon.list.pop(); if (!big.made.has(i)) big.made.set(i, big.fill(i, seeded(i))); }
      big.update(p); grass(p, until + 2, leap);
    },
    clear: (from, to) => Math.min(trees3d(from, to), walls3d(from, to)), things: standingNear(big), loaded: () => all.filter((s) => s.meshes).length, isGreen,
  };
  return city3d;
}
