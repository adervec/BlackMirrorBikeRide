// The ground under every built-in course: it must stay below the road, stay
// close to it, have no cracks, and build quickly. Run: node scripts/terraintest.mjs
import { readdirSync, readFileSync } from 'node:fs';
import { buildProfile } from '../src/routes/virtualRoute.js';
import { buildGround } from '../src/world/terrain.js';
let fails = 0;
const assert = (cond, msg) => { if (!cond || !msg.startsWith('.')) console.log(`${cond ? 'PASS' : 'FAIL'}  ${msg}`); if (!cond) fails++; };

// The drawn surface at (x, z), read from the triangles themselves.
function surface(ground) {
  const cells = new Map(), k = (x, z) => Math.floor(x / 8) + ',' + Math.floor(z / 8);
  for (const t of ground.tiles) for (let i = 0; i < t.index.length; i += 6) {
    const p = (n) => t.positions.slice(t.index[i + n] * 3, t.index[i + n] * 3 + 3);
    const a = p(0), c = p(1), b = p(2), d = p(5);
    if (b[0] - a[0] < 9) cells.set(k(a[0] + 1, a[2] + 1), [a, b, c, d]);
  }
  return (x, z) => {
    const q = cells.get(k(x, z)); if (!q) return null;
    const [a, b, c, d] = q, u = (x - a[0]) / 8, v = (z - a[2]) / 8;
    return u + v <= 1 ? a[1] + (b[1] - a[1]) * u + (c[1] - a[1]) * v : d[1] + (c[1] - d[1]) * (1 - u) + (b[1] - d[1]) * (1 - v);
  };
}

let worst = -Infinity, worstAt = '', slowest = 0, slowestAt = '', gaps = 0, loose = 0, checked = 0, cracks = 0;
for (const f of readdirSync('public/routes').filter((x) => x !== 'index.json')) {
  const pts = buildProfile(JSON.parse(readFileSync('public/routes/' + f))).points;
  const t0 = performance.now(), g = buildGround(pts), ms = performance.now() - t0;
  if (ms > slowest) { slowest = ms; slowestAt = f; }
  const at = surface(g);
  const self = (p, i) => pts.some((q, j) => Math.abs(j - i) > 15 && Math.abs(q.x - p.x) < 25 && Math.abs(q.z - p.z) < 25); // near another stretch the lower road wins
  for (let i = 0; i < pts.length; i += 3) {
    const p = pts[i];
    for (const side of [-2.6, 0, 2.6]) {
      const y = at(p.x - Math.sin(p.heading) * side, p.z + Math.cos(p.heading) * side);
      if (y === null) { gaps++; continue; }
      checked++;
      if (y - p.y > worst) { worst = y - p.y; worstAt = `${f} at ${Math.round(p.s)} m`; }
      if (p.y - y > 1.2 && !pts.slice(Math.max(0, i - 4), i + 5).some((q) => q.built === 'bridge') && !self(p, i)) loose++;
    }
  }
  // every corner shared by tiles or cells must have one height
  const seen = new Map();
  for (const t of g.tiles) for (let i = 0; i < t.positions.length; i += 3) {
    const k = t.positions[i] + ',' + t.positions[i + 2], y = t.positions[i + 1];
    if (seen.has(k) && Math.abs(seen.get(k) - y) > 1e-6) cracks++; else seen.set(k, y);
  }
  assert(g.tiles.every((t) => t.positions.every(Number.isFinite)), '. ' + f + ' has only real heights');
}
// A coast: water on one side only, always below the road, dry land on the other.
{
  const pts = buildProfile({ segments: [{ surface: 'asphalt', gradient: 0.03, length: 900, biome: 'coastal', turn: 40 }] }).points, g = buildGround(pts, () => 1, () => true), p = pts[120];
  const y = (off) => g.heightAt(p.x - Math.sin(p.heading) * off, p.z + Math.cos(p.heading) * off);
  assert(g.sea && pts.every((q) => q.y > g.sea.level + 1.5), 'the sea lies below the whole road');
  assert(y(120 * g.sea.side) < g.sea.level && y(-120 * g.sea.side) > g.sea.level, 'water on the outer side, land on the other');
  assert(Math.abs(y(6 * g.sea.side) - p.y) < 0.6, 'the shore starts beyond the roadside');
}
assert(worst < 0.06, `the ground never covers the road (closest ${worst.toFixed(2)} m, ${worstAt})`);
assert(gaps === 0, `there is ground under all ${checked} places checked (${gaps} without)`);
assert(loose === 0, `the road never floats more than 1.2 m above it (${loose} do)`);
assert(cracks === 0, `no cracks between pieces (${cracks})`);
assert(slowest < 6000, `the longest build takes ${Math.round(slowest)} ms (${slowestAt})`);
console.log(fails ? `\n❌ ${fails} CHECK(S) FAILED` : '\n✅ ALL GROUND CHECKS PASSED');
process.exit(fails ? 1 : 0);
