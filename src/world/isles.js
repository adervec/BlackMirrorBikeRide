// The islands other than Mirror Island: the land beyond the road, its houses, and what stands only there.
import * as THREE from 'three';
import { unpack } from '../routes/city.js';
import { PaintMaterial, paintTime } from './paint.js';
import { cone, cylinder, sphere } from './poly.js';

const M = (color, more = {}) => new PaintMaterial({ color, size: 1.6, ...more }), box = (w, h, d) => new THREE.BoxGeometry(w, h, d), rgb = (c) => new THREE.Color(c);
const chance = (n) => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };

// ---- real islands: how the ground is coloured (by height, slope and a little chance), near and far alike
const LAND = {
  mallorca: { low: '#8c9058', high: '#a9a672', up: '#7d8a58', rock: '#c4b8a0' },
  lofoten: { low: '#5f7a46', high: '#87964f', up: '#6a7448', rock: '#7c8084' }
};
const sand = rgb(0xe6d3a0), snow = rgb(0xf0f0ee);
export function landColour(city, roll) {
  const L = LAND[city.id]; if (!L) return null; const low = rgb(L.low), high = rgb(L.high), up = rgb(L.up), rock = rgb(L.rock), c = new THREE.Color();
  return (x, z, y) => {
    if (y < 2.4 && y > -6) return c.copy(sand);
    const s = Math.hypot(city.dem(x + 30, z) - city.dem(x - 30, z), city.dem(x, z + 30) - city.dem(x, z - 30)) / 60, r = 0.5 + roll(x, z) * 0.5;
    c.lerpColors(low, high, r).lerp(up, Math.min(1, y / 400)).lerp(rock, Math.min(1, Math.max(0, (s - (city.id === 'mallorca' ? 0.34 : 0.55) + r * 0.12) * 2.6)));
    if (y > city.raw.snow) c.lerp(snow, Math.min(1, (y - city.raw.snow) / 90) * Math.min(1, Math.max(0, 1.7 - s)));
    return c;
  };
}
export const HILLS = 0.3; // how much the made-up small hills add to a surveyed island
// All the land, coarse: the mountains beyond the strip along the road, and under that strip for where it is too far away to be drawn.
export function farLand(city, ground, colour, whole) {
  const D = city.raw.dem, T = 96, W = Math.floor(((D.w - 1) * D.step) / T), H = Math.floor(((D.h - 1) * D.step) / T), x0 = Math.ceil(D.x / T) * T, z0 = Math.ceil(D.z / T) * T, group = new THREE.Group(), mat = new PaintMaterial({ vertexColors: true, size: 9 }), N = 32, inside = new Set(), cell = (x, z) => Math.floor((x - x0) / T) * 4096 + Math.floor((z - z0) / T);
  for (const p of whole.points) if (p.built && p.built !== 'bridge') for (const a of [-20, 20]) for (const b of [-20, 20]) inside.add(cell(p.x + a, p.z + b)); // nothing may hang in a tunnel
  const under = (x, z) => { let y = Infinity; for (const a of [-48, 0, 48]) for (const b of [-48, 0, 48]) y = Math.min(y, ground.heightAt(x + a, z + b) ?? city.dem(x + a, z + b)); return y - 3; };
  for (let J = 0; J < H; J += N) for (let I = 0; I < W; I += N) { // in tiles, so what is behind you is not drawn
    const w = Math.min(N, W - I), h = Math.min(N, H - J), pos = [], col = [], index = [], ys = [];
    for (let j = 0; j <= h; j++) for (let i = 0; i <= w; i++) { const x = x0 + (I + i) * T, z = z0 + (J + j) * T, d = city.dem(x, z), here = ground.heightAt(x, z), y = here == null ? d + (d > 1 ? ground.roll(x, z) * 38 * HILLS * Math.min(1, d / 15) : 0) : under(x, z); ys.push(y); pos.push(x, y, z); colour(x, z, y).toArray(col, col.length); }
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const k = j * (w + 1) + i, q = [k, k + 1, k + w + 1, k + w + 2]; if (q.every((v) => ys[v] < -2) || inside.has((I + i) * 4096 + J + j)) continue; index.push(k, k + w + 1, k + 1, k + 1, k + w + 1, k + w + 2); }
    if (!index.length) continue;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(index); g.computeVertexNormals(); group.add(new THREE.Mesh(g, mat));
  }
  return group;
}

// ---- houses where the real ones stand: a body, a gabled roof, doors and windows. [x, z, length, depth, turn, height, kind]
const WALLS = { mallorca: [['#d8c49c', '#e4d4b0', '#cbb288', '#ecdfc4', '#c8a880'], ['#d8c49c'], ['#c4b494']], lofoten: [['#e8e4d8', '#d8b860', '#e8e4d8', '#b84a34', '#88a0a0', '#e8e4d8'], ['#b03a2a', '#a83426', '#bc4630', '#c89a3c'], ['#a84432', '#8a8478', '#d8d4c8']] };
const ROOFS = { mallorca: ['#b8704c', '#c07e56', '#a86848'], lofoten: ['#5a6268', '#6c6a66', '#4c5a5c'] };
function houses(city, ground) {
  const list = unpack(city.raw.houses, 7).map((h) => h.map((v, i) => (i === 4 ? v / 10 : i === 6 ? Math.round(v * 10) : v))), group = new THREE.Group(), cells = new Map(), o = new THREE.Object3D(), c = new THREE.Color();
  const body = box(1, 1, 1); body.translate(0, 0.5, 0); const s = new THREE.Shape([[-0.5, 0], [0.5, 0], [0, 1]].map(([x, y]) => new THREE.Vector2(x, y))), roof = new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false }); roof.translate(0, 0, -0.5); roof.rotateY(Math.PI / 2);
  const pane = box(1, 1, 1), walls = M(0xffffff), tiles = M(0xffffff), glass = M(0x4a5a64), trim = M(0xf0ece0);
  list.forEach((h, i) => { const k = Math.floor(h[0] / 900) + ',' + Math.floor(h[1] / 900); cells.has(k) ? cells.get(k).push([h, i]) : cells.set(k, [[h, i]]); });
  for (const mine of cells.values()) {
    const W = new THREE.InstancedMesh(body, walls, mine.length), R = new THREE.InstancedMesh(roof, tiles, mine.length), panes = [];
    mine.forEach(([[x, z, l, d, turn, tall, kind], i], n) => {
      const y = Math.min(...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) => ground.heightAt(x + (Math.cos(turn) * a * l - Math.sin(turn) * b * d) / 2, z + (Math.sin(turn) * a * l + Math.cos(turn) * b * d) / 2) ?? Infinity)), low = Number.isFinite(y) ? Math.max(y, 0.9) : city.dem(x, z), set = WALLS[city.id][kind] || WALLS[city.id][0];
      const top = low + tall + Math.min(3, d * 0.12); // on a slope the lower side shows more wall
      o.position.set(x, low - 1, z); o.rotation.set(0, -turn, 0); o.scale.set(l, top - low + 1, d); o.updateMatrix(); W.setMatrixAt(n, o.matrix); W.setColorAt(n, c.set(set[Math.floor(chance(i) * set.length)]));
      o.position.y = top; o.scale.set(l + 0.7, Math.min(4.5, d * (city.id === 'lofoten' ? 0.5 : 0.24)), d + 0.9); o.updateMatrix(); R.setMatrixAt(n, o.matrix); R.setColorAt(n, c.set(ROOFS[city.id][Math.floor(chance(i + 7) * 3)]));
      if (kind === 2) return; const floors = Math.max(1, Math.round(tall / 3)), across = Math.max(1, Math.min(8, Math.floor(l / 3.2)));
      for (const side of [1, -1]) for (let f = 0; f < floors; f++) for (let k = 0; k < across; k++) { const u = ((k + 0.5) / across - 0.5) * l, v = (side * d) / 2, door = !f && k === (across >> 1) && side > 0, yy = top - tall + f * 3 + (door ? 1.1 : 1.7); panes.push([x + Math.cos(turn) * u - Math.sin(turn) * v, yy, z + Math.sin(turn) * u + Math.cos(turn) * v, turn, door]); }
    });
    const P = new THREE.InstancedMesh(pane, glass, panes.length), T = new THREE.InstancedMesh(pane, trim, panes.length);
    panes.forEach(([x, y, z, turn, door], n) => { for (const [mesh, more, deep] of [[P, 0, 0.16], [T, 0.28, 0.1]]) { o.position.set(x, y, z); o.rotation.set(0, -turn, 0); o.scale.set(1 + more, (door ? 2.1 : 1.3) + more, deep); o.updateMatrix(); mesh.setMatrixAt(n, o.matrix); } });
    for (const m of [W, R, P, T]) { m.castShadow = m === W || m === R; m.receiveShadow = true; m.computeBoundingSphere(); group.add(m); }
  }
  return group;
}

// ---- what stands only there
function add(g, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = m.receiveShadow = true; g.add(m); return m; }
function whiteLight() { // Formentor: a white tower out of a low white house
  const g = new THREE.Group(), w = M(0xf2ece0), d = M(0x48606c); add(g, box(18, 5, 10), w, 0, 2.5, 0); add(g, box(19, 0.5, 11), M(0xc0845c), 0, 5.2, 0); for (let i = -3; i < 4; i++) add(g, box(1.1, 1.8, 0.2), d, i * 2.5, 2.6, 5.05); add(g, cylinder(2, 2.7, 17, 20), w, 0, 12, 0); add(g, cylinder(2.9, 2.6, 0.6, 20), w, 0, 20.6, 0); add(g, cylinder(1.5, 1.5, 2.6, 14), new THREE.MeshBasicMaterial({ color: 0xffeab0 }), 0, 22.1, 0); add(g, cone(2, 1.6, 16), d, 0, 24.2, 0); return g;
}
function redChurch() { // Flakstad: red boards and a little onion dome
  const g = new THREE.Group(), red = M(0xb03a2a), roof = M(0x4c5458), white = M(0xf0ece0), s = new THREE.Shape([[-5, 0], [5, 0], [0, 6]].map(([x, y]) => new THREE.Vector2(x, y))), gable = (l, k = 1) => { const q = new THREE.ExtrudeGeometry(s, { depth: l, bevelEnabled: false }); q.translate(0, 0, -l / 2); q.scale(k, k, 1); return q; };
  add(g, box(9, 5.5, 20), red, 0, 2.75, 0); add(g, gable(20.8), roof, 0, 5.5, 0); add(g, box(18, 5.5, 8), red, 0, 2.75, -2); add(g, gable(18.8, 0.86), roof, 0, 5.5, -2, 0, Math.PI / 2); add(g, box(3, 4, 3), red, 0, 12.2, 2); const dome = add(g, sphere(2.1), roof, 0, 15.6, 2); dome.scale.y = 1.15; add(g, cone(0.5, 3, 8), roof, 0, 18.6, 2); for (const z of [-7, -3, 1, 5]) for (const x of [-4.55, 4.55]) add(g, box(0.15, 2.4, 1.2), white, x, 3, z); add(g, box(1.8, 2.8, 0.2), white, 0, 1.5, 10.05); return g;
}
function rack() { // stockfish drying in the wind
  const g = new THREE.Group(), wood = M(0x8a7660), fish = M(0xc8b48c); for (const z of [-7, 0, 7]) for (const s of [1, -1]) add(g, cylinder(0.1, 0.12, 7, 5), wood, s * 1.6, 2.9, z, 0, 0, s * 0.5); for (let k = 0; k < 3; k++) for (const s of k ? [1, -1] : [0]) { add(g, cylinder(0.07, 0.07, 15, 5), wood, s * k * 0.95, 5.6 - k * 1.5, 0, Math.PI / 2); add(g, box(0.25, 0.8, 14), fish, s * k * 0.95, 5.1 - k * 1.5, 0); } return g;
}
function boat(hull) { const g = new THREE.Group(), s = new THREE.Shape([[-4, -1.3], [2.5, -1.3], [5, 0], [2.5, 1.3], [-4, 1.3]].map(([x, y]) => new THREE.Vector2(x, y))), b = new THREE.ExtrudeGeometry(s, { depth: 1.4, bevelEnabled: false }); b.rotateX(-Math.PI / 2); add(g, b, M(hull), 0, -0.4, 0); add(g, box(2.2, 1.7, 1.8), M(0xf2ece0), -1.5, 1.8, 0); add(g, cylinder(0.06, 0.09, 5, 5), M(0x6a5a48), 0.6, 3.4, 0); return g; }

const toLocal = (city, lat, lon) => ({ x: (lon - city.raw.lon) * 111320 * Math.cos((city.raw.lat * Math.PI) / 180), z: (lat - city.raw.lat) * -111132 });
const STANDS = {
  mallorca: (c, put) => { put(whiteLight(), 39.96155, 3.21225, 0.5); return [[39.9040, 3.0880, 18], [39.9255, 3.1380, 9], [39.9215, 3.0560, 5]]; },
  lofoten: (c, put) => { put(redChurch(), 68.10300, 13.29900, 0.6); for (const [a, b, n] of [[67.9335, 13.0905, 3], [67.9475, 13.1365, 3], [68.0905, 13.2350, 4], [67.8800, 12.9850, 4]]) for (let i = 0; i < n; i++) put(rack(), a + (i % 2) * 0.00022, b + i * 0.0003, 0.4, true); return [[67.9350, 13.0960, 9], [67.9440, 13.1230, 10], [67.8785, 12.9930, 7], [68.0335, 13.3515, 6], [68.0960, 13.1700, 5]]; }
};
// Everything a surveyed island has besides its roads and plants. clear: no plants in the houses.
export const houseSites = (city) => unpack(city.raw.houses || [], 7).filter((_, i) => i >= 0).map(([x, z, l, d]) => ({ x, z, r: Math.hypot(l, d) / 2 + 1.5 }));
export function buildReal(city, whole, ground, colour) {
  const group = new THREE.Group(), afloat = [], sights = [], put = (o, lat, lon, turn, dry) => { const p = toLocal(city, lat, lon); for (let k = 0; !dry && k < 40 && ground.roadDistance(p.x, p.z) < 15; k++) { const q = toLocal(city, lat, lon), a = k * 2.4; p.x = q.x + Math.cos(a) * k * 1.5; p.z = q.z + Math.sin(a) * k * 1.5; } const y = ground.heightAt(p.x, p.z) ?? city.dem(p.x, p.z); if (ground.roadDistance(p.x, p.z) < 7 || (dry && y < 1)) return; o.position.set(p.x, y, p.z); o.rotation.y = turn; group.add(o); if (!dry) sights.push([city.id === 'lofoten' ? 'redchurch' : 'lighthouse', p.x, p.z, y]); };
  const attempt = (f) => { try { f(); } catch (e) { console.warn('Left out of the island:', e.message); } };
  attempt(() => group.add(farLand(city, ground, colour, whole))); attempt(() => group.add(houses(city, ground)));
  attempt(() => { let n = 0; for (const [lat, lon, many] of STANDS[city.id]?.(city, put) || []) { const p = toLocal(city, lat, lon); for (let i = 0; i < many * 4 && afloat.length < 60; i++) { const x = p.x + (chance(n++) - 0.5) * 420, z = p.z + (chance(n++) - 0.5) * 420; if ((ground.heightAt(x, z) ?? city.dem(x, z)) > -1.3) continue; const b = boat([0xf0ece0, 0x3f7a9a, 0xb8402b, 0x4a8a6a][n % 4]); b.position.set(x, 0, z); b.rotation.y = chance(n) * 6.28; group.add(b); afloat.push(b); } } });
  return { group, sights, update() { const t = paintTime.value; afloat.forEach((b, i) => { b.position.y = Math.sin(t * 0.9 + i) * 0.12; b.rotation.z = Math.sin(t * 0.7 + i * 2) * 0.03; }); } };
}

// Curtains of green light, for a northern sky.
export function aurora() {
  const g = new THREE.Group(), mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false, uniforms: { t: paintTime },
    vertexShader: 'varying vec2 v; uniform float t; void main(){ v=uv; vec3 p=position; p.x+=sin(uv.x*9.+t*.12)*130.+sin(uv.x*23.-t*.2)*40.; p.z+=cos(uv.x*7.-t*.1)*150.; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }',
    fragmentShader: 'varying vec2 v; uniform float t; void main(){ float r=.55+.45*sin(v.x*70.+sin(v.x*17.+t*.3)*4.+t*.25), e=smoothstep(0.,.12,v.x)*smoothstep(1.,.88,v.x), h=smoothstep(0.,.1,v.y)*pow(1.-v.y,1.6); vec3 c=mix(vec3(.25,.95,.55),vec3(.55,.35,.85),smoothstep(.25,.8,v.y)); gl_FragColor=vec4(c,r*e*h*(.55+.2*sin(t*.17+v.x*5.))); }' });
  for (const [x, z, turn, w] of [[0, -2600, 0.15, 4200], [-900, -2000, 0.5, 3000], [1500, -2300, -0.4, 2600]]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 1100, 90, 1), mat); m.position.set(x, 1250, z); m.rotation.y = turn; m.frustumCulled = false; g.add(m); }
  return g;
}
