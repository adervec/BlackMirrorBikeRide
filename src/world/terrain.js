// The ground: one height for every place on the map, meshed on a square grid.
// (It used to be strips swept along the road, which folded over themselves on
// bends and hung in the sky on climbs.) No three.js here, so it can be tested.
//
// Cells are 32 m, and 8 m close to a road. They come in 256 m tiles, so the
// view draws only the tiles near you, and a tunnel or cave can later leave cells
// out of a tile without touching the rest.
const CELL = 32, SUB = 4, TILE = 8;    // metres, parts per side near a road, cells per tile side
const FINE = 40;                       // a cell with a corner this close to a road is split up
const FLAT = 14;                       // the ground follows the road exactly this far out
const UNDER = 0.25;                    // and lies this much below it, so it never pokes through
const key = (i, j) => (i + 32768) * 65536 + (j + 32768);
const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
// Rolling ground, -1 to 1.
const roll = (x, z) => (Math.sin(x * 0.011 + z * 0.006) + Math.cos(z * 0.013 - x * 0.004) + 0.6 * Math.sin(x * 0.027 - z * 0.022)) / 2.6;

// Points built as a bridge do not touch the ground, which stays well below them;
// over a tunnel or cave it rises `lift` metres above the road, and the squares that
// would close a mouth are left out (structures.js covers the gap).
// rollAt(point) scales the hills (0 keeps a biome flat); wet(point) says where the
// sea or a lake lies beside the road. All water is one level, just under the
// lowest point of the course, so a road high up gets a cliff.
// A city gives more: reach (how far the ground goes; fog hides the edge), base(x, z)
// (surveyed heights away from the road), point.flat (how far out it lies level),
// dig (holes for water), fine (more small cells), and lazy: tiles meshed when asked for.
export function buildGround(points, rollAt = () => 1, wet = null, { lift = {}, mouths = [], reach: REACH = 900, base: survey = null, wide = 3, lazy = false, dig = null, fine = null } = {}) {
  const P = points, Y = P.map((p) => { const up = lift[p.built] || 0, y = p.y + up; return up && survey ? Math.max(y, survey(p.x, p.z)) : y; }), air = P.map((p) => p.built === 'bridge'), hill = P.map((p) => !!lift[p.built]), buckets = new Map();
  const turned = P[P.length - 1].heading - P[0].heading; // the water goes on the outside of a loop
  const sea = wet && P.some(wet) ? { level: P.reduce((a, p) => Math.min(a, p.y), Infinity) - 2.2, side: turned > 0 ? -1 : 1 } : null;
  P.forEach((p, i) => {
    const k = key(Math.floor(p.x / CELL), Math.floor(p.z / CELL));
    const b = buckets.get(k); if (b) b.push(i); else buckets.set(k, [i]);
  });

  // ---- coarse grid: spread outwards from the road, each corner knowing its nearest road point
  const ids = new Map(), nx = [], nz = [], near = [], dist = [];
  const reach = (i, j, p) => {
    const d = Math.hypot(i * CELL - P[p].x, j * CELL - P[p].z), k = key(i, j), id = ids.get(k);
    if (d > REACH) return -1;
    if (id === undefined) { ids.set(k, nx.length); nx.push(i); nz.push(j); near.push(p); dist.push(d); return nx.length - 1; }
    if (d < dist[id] - 0.01) { near[id] = p; dist[id] = d; return id; }
    return -1;
  };
  let edge = [];
  P.forEach((p, n) => {
    if (air[n]) return;
    const i = Math.floor(p.x / CELL), j = Math.floor(p.z / CELL);
    for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) { const id = reach(i + a, j + b, n); if (id >= 0) edge.push(id); }
  });
  while (edge.length) {
    const next = [];
    for (const id of edge) for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) if (a || b) { const r = reach(nx[id] + a, nz[id] + b, near[id]); if (r >= 0) next.push(r); }
    edge = next;
  }
  // Away from the road, average the heights so two roads at different levels are joined by a slope.
  const N = nx.length, around = new Int32Array(N * 4);
  let base = Float64Array.from(near, (p) => Y[p]);
  for (let id = 0; id < N; id++) [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([a, b], n) => { around[id * 4 + n] = ids.get(key(nx[id] + a, nz[id] + b)) ?? id; });
  if (survey) base = Float64Array.from(nx, (i, id) => survey(i * CELL, nz[id] * CELL));
  else for (let pass = 0; pass < 24; pass++) {
    const out = base.slice();
    for (let id = 0; id < N; id++) if (dist[id] > FINE) out[id] = (base[around[id * 4]] + base[around[id * 4 + 1]] + base[around[id * 4 + 2]] + base[around[id * 4 + 3]]) / 4;
    base = out;
  }

  // ---- the exact ground near a road
  // Returns { d: metres to the nearest road, y } or null further than 64 m away.
  function road(x, z) {
    const ci = Math.floor(x / CELL), cj = Math.floor(z / CELL);
    let d2 = 4096, sum = 0, weight = 0, flat = Infinity, closest = -1, under = Infinity;
    for (let i = ci - 2; i <= ci + 2; i++) for (let j = cj - 2; j <= cj + 2; j++) {
      const list = buckets.get(key(i, j)); if (!list) continue;
      for (const n of list) {
        const p = P[n], dx = x - p.x, dz = z - p.z, q = dx * dx + dz * dz;
        if (q > 4096) continue;
        if (air[n]) { if (q < 900) under = Math.min(under, p.y - 1.6 + Math.max(0, Math.sqrt(q) - 7) * 0.6); continue; }
        const w = 1 / (q * q + 1); sum += w * Y[n]; weight += w;
        if (q < d2) { d2 = q; closest = n; }
        const level = p.flat || FLAT;
        if (q < level * level && !hill[n]) { // level with the road where the road passes; the lowest road wins
          const along = dx * Math.cos(p.heading) + dz * Math.sin(p.heading);
          if (Math.abs(along) < wide) flat = Math.min(flat, p.y + p.gradient * along);
        }
      }
    }
    return closest < 0 ? null : { d: Math.sqrt(d2), y: sum / weight, flat, under, n: closest };
  }
  // To the nearest road of any kind, up to 64 m; `land`: only those that stand on the ground.
  function toRoad(x, z, land = false) {
    const ci = Math.floor(x / CELL), cj = Math.floor(z / CELL); let d2 = 4096;
    for (let i = ci - 2; i <= ci + 2; i++) for (let j = cj - 2; j <= cj + 2; j++) for (const n of buckets.get(key(i, j)) || []) if (!land || !air[n]) d2 = Math.min(d2, (x - P[n].x) ** 2 + (z - P[n].z) ** 2);
    return Math.sqrt(d2);
  }

  const corner = (i, j) => ids.get(key(i, j));
  // The cell is given when a point lies on its far edge; both neighbours agree there.
  const deck = air.some(Boolean);
  function heightAt(x, z, i = Math.floor(x / CELL), j = Math.floor(z / CELL)) {
    const y = land(x, z, i, j); if (!deck || y == null) return y;
    const r = road(x, z); return r ? Math.min(y, r.under) : y;
  }
  function land(x, z, i, j) {
    const u = x / CELL - i, v = z / CELL - j;
    const c = [corner(i, j), corner(i + 1, j), corner(i, j + 1), corner(i + 1, j + 1)];
    if (c.includes(undefined)) return null;
    const mix = (a) => (a[c[0]] * (1 - u) + a[c[1]] * u) * (1 - v) + (a[c[2]] * (1 - u) + a[c[3]] * u) * v;
    const r = Math.min(dist[c[0]], dist[c[1]], dist[c[2]], dist[c[3]]) < 90 ? road(x, z) : null;
    if (r && r.flat < Infinity) return r.flat - UNDER;
    const d = r ? r.d : mix(dist), far = mix(base);
    const y = r ? r.y + (far - r.y) * smooth(24, 60, d) : far, p = P[r ? r.n : near[c[(u > 0.5 ? 1 : 0) + (v > 0.5 ? 2 : 0)]]];
    const top = y - UNDER + roll(x, z) * Math.min(38, Math.max(0, d - 10) * 0.045 + Math.max(0, d - 120) * 0.07) * rollAt(p);
    if (!sea) return dig ? dig(x, z, top, d) : top;
    if (wet(p) && ((z - p.z) * Math.cos(p.heading) - (x - p.x) * Math.sin(p.heading)) * sea.side > 0) return Math.min(top, top + (Math.max(sea.level - 5, p.y - (d - 12) * 0.8) - top) * smooth(FLAT, 26, d));
    return Math.max(top, sea.level + 0.8);
  }

  // ---- mesh
  const tiles = new Map(), add = (t, [i, j]) => addCell(t, i, j, isFine(i, j) ? SUB : 1);
  for (let id = 0; id < N; id++) {
    const i = nx[id], j = nz[id], c = [id, corner(i + 1, j), corner(i, j + 1), corner(i + 1, j + 1)];
    if (c.includes(undefined)) continue;
    const k = key(Math.floor(i / TILE), Math.floor(j / TILE));
    let t = tiles.get(k); if (!t) tiles.set(k, (t = { x: Math.floor(i / TILE), z: Math.floor(j / TILE), cells: [], positions: [], points: [], index: [] }));
    t.cells.push([i, j]); if (!lazy) add(t, [i, j]);
  }
  function isFine(i, j) {
    if (fine?.((i + 0.5) * CELL, (j + 0.5) * CELL)) return true;
    for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) { const c = corner(i + a, j + b); if (c !== undefined && dist[c] < FINE) return true; }
    return false;
  }
  function addCell(t, i, j, n) {
    const first = t.positions.length / 3, x0 = i * CELL, z0 = j * CELL, H = [];
    for (let b = 0; b <= n; b++) for (let a = 0; a <= n; a++) H.push(heightAt(x0 + (a / n) * CELL, z0 + (b / n) * CELL, i, j));
    if (n > 1) { // beside an unsplit cell, stay on its straight edge or a crack shows
      const at = (a, b) => b * (n + 1) + a;
      const straighten = (f) => { for (let s = 1; s < n; s++) H[f(s)] = H[f(0)] + (H[f(n)] - H[f(0)]) * (s / n); };
      if (!isFine(i, j - 1)) straighten((s) => at(s, 0));
      if (!isFine(i, j + 1)) straighten((s) => at(s, n));
      if (!isFine(i - 1, j)) straighten((s) => at(0, s));
      if (!isFine(i + 1, j)) straighten((s) => at(n, s));
    }
    const nearest = near[corner(i, j)];
    for (let b = 0; b <= n; b++) for (let a = 0; a <= n; a++) { t.positions.push(x0 + (a / n) * CELL, H[b * (n + 1) + a], z0 + (b / n) * CELL); t.points.push(nearest); }
    for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) {
      const q = first + b * (n + 1) + a;
      for (const tri of [[q, q + n + 1, q + 1], [q + 1, q + n + 1, q + n + 2]]) if (!mouths.length || !blocks(tri.map((v) => t.positions.slice(v * 3, v * 3 + 3)))) t.index.push(...tri);
    }
  }
  // Would this triangle close a mouth? mouths: [{ x, y, z, heading (inwards), half, top }]
  function blocks(tri) {
    return mouths.some((m) => {
      if (Math.hypot(tri[0][0] - m.x, tri[0][2] - m.z) > 44) return false;
      const c = Math.cos(m.heading), s = Math.sin(m.heading), a = tri.map((v) => (v[0] - m.x) * c + (v[2] - m.z) * s), b = tri.map((v) => (v[2] - m.z) * c - (v[0] - m.x) * s);
      if (Math.max(...a) < 0.1 || Math.min(...a) > 20 || Math.min(...b) > m.half + 1 || Math.max(...b) < -m.half - 1) return false;
      return Math.min(...tri.map((v) => v[1])) < m.y + m.top + 1.5;
    });
  }
  return { tiles: [...tiles.values()], add, sea, heightAt, roadDistance: toRoad, landDistance: (x, z) => toRoad(x, z, true), roll };
}
