// The real islands (make-wild.py): every road joins up, no slope is a cliff, tunnels and bridges are where the scene
// expects them, and a rider is led to every place and back. Run: node scripts/wildtest.mjs
import { readFileSync } from 'node:fs';
import { CITIES, decode, dress, nearest, pathProfile, Roam, unpack, wholeProfile } from '../src/routes/city.js';
import { profileAt } from '../src/routes/virtualRoute.js';
import { BIOMES } from '../src/routes/biomes.js';
import { SURFACES } from '../src/physics/surfaces.js';
import { builtRuns } from '../src/world/structures.js';
let fails = 0, seed = 7; const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) fails++; }, rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const WANT = { mallorca: { km: [70, 85], steep: 0.14, top: [660, 790], runs: 2 }, lofoten: { km: [50, 65], steep: 0.08, top: [40, 90], runs: 4 } };
for (const id of Object.keys(CITIES).filter((k) => CITIES[k].real)) {
  const W = WANT[id], city = decode(JSON.parse(readFileSync(`public/cities/${id}.json`, 'utf8'))), km = city.edges.reduce((m, e) => m + e.len, 0) / 1000; console.log('\n' + city.name);
  ok(km > W.km[0] && km < W.km[1], `${km.toFixed(1)} km of road`); ok(city.nodes.every((n) => n.out.length >= 2), 'no dead ends'); ok(city.credit.includes('OpenStreetMap') && city.credit.includes('CC BY'), 'says where the data comes from');
  ok(city.edges.every((e) => e.spans.every((s) => BIOMES[s[1]] && SURFACES[s[2]] && [undefined, 'tunnel', 'bridge'].includes(s[3]))), 'every stretch runs through a world the app has');
  let run = 0, from = 0, steep = 0, top = 0, low = Infinity; for (const e of city.edges) e.pts.forEach((p, i) => { top = Math.max(top, p[2]); low = Math.min(low, p[2]); if (!i) { run = 0; from = p[2]; return; } run += Math.hypot(p[0] - e.pts[i - 1][0], p[1] - e.pts[i - 1][1]); if (run >= 25) { steep = Math.max(steep, Math.abs(p[2] - from) / run); run = 0; from = p[2]; } });
  ok(steep < W.steep, `nowhere steeper than ${(steep * 100).toFixed(0)}%`); ok(top > W.top[0] && top < W.top[1] && low > 2.5, `from ${low.toFixed(0)} to ${top.toFixed(0)} m, all above the sea`);
  const whole = wholeProfile(city), runs = builtRuns(whole), tunnels = runs.filter((r) => r.kind === 'tunnel'); ok(tunnels.length >= W.runs && tunnels.every((r) => r.to - r.from > 60), `${tunnels.length} tunnels and ${runs.length - tunnels.length} bridges`);
  const on = new Roam(city, nearest(city, CITIES[id].start.x, CITIES[id].start.z)), homes = unpack(city.raw.houses, 7); ok(homes.length > 1000 && homes.every((h) => h[2] > 2 && h[3] > 2 && h[5] > 1), `${homes.length} houses`);
  { let hit = 0; const cells = new Set(whole.points.map((p) => Math.round(p.x / 2) + ',' + Math.round(p.z / 2))); for (const h of homes) if (cells.has(Math.round(h[0] / 2) + ',' + Math.round(h[1] / 2))) hit++; ok(!hit, 'none of them on the road'); }
  { let n = 0; for (const a of city.places) for (const b of city.places) for (const d of [1, -1]) if (a !== b) { const r = new Roam(city, { ...nearest(city, a.x, a.z), d }); let pos = 60; r.grow(pos); r.go(pos, b); while (r.target && pos < 130000) { pos += 20; r.grow(pos); } if (r.target) { n++; if (n < 4) console.log('   lost:', a.key, 'to', b.key); } } ok(!n, `led from each of ${city.places.length} places to every other`); }
  { let pos = 0, short = 0; on.random = rnd; on.surprise = true; for (let i = 0; i < 9000; i++) { pos += 9; on.grow(pos); if (on.profile.totalLength - pos < 300) short++; if (rnd() < 0.002) on.back(pos); } ok(!short, `${Math.round(pos / 1000)} km without running out of road`);
    const again = pathProfile(on.path(pos)); dress(again.points, city); let off = 0, other = 0; for (let s = 0; s < pos; s += 23) { const a = profileAt(on.profile, s), b = profileAt(again, s); off = Math.max(off, Math.hypot(a.x - b.x, a.z - b.z, a.y - b.y)); if (a.built !== b.built) other++; } ok(off < 1.5 && other < 40, `seen again it is the same ride (${off.toFixed(2)} m out, ${other} places differ)`); }
}
console.log(fails ? `\n${fails} FAILED` : '\nALL REAL ISLAND CHECKS PASSED'); process.exit(fails ? 1 : 0);
