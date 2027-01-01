// Mirror Island: every road joins up, the climb is as promised, doorways lead there and back without
// adding distance, and a ride through one is the same when it is seen again. Run: node scripts/islandtest.mjs
import { readFileSync } from 'node:fs';
import { CITIES, decode, dress, nearest, pathProfile, Roam, spanAt, way, wholeProfile, worldAt } from '../src/routes/city.js';
import { ahead, profileAt } from '../src/routes/virtualRoute.js';
import { BIOMES } from '../src/routes/biomes.js';
import { SURFACES } from '../src/physics/surfaces.js';
import { builtRuns, roomAt } from '../src/world/structures.js';
let fails = 0; const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) fails++; };
const city = decode(JSON.parse(readFileSync('public/cities/mirror.json', 'utf8'))), roads = city.edges.filter((e) => !e.door), km = roads.reduce((m, e) => m + e.len, 0) / 1000;
let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

ok(km > 80 && km < 95, `${km.toFixed(1)} km of road`);
ok(city.edges.every((e) => e.spans.every((s) => BIOMES[s[1]] && SURFACES[s[2]] && [undefined, 'tunnel', 'cave', 'bridge', 'glass'].includes(s[3]))), 'every stretch runs through a world the app has');
ok(city.nodes.every((n) => n.out.length >= 2), 'no dead ends');
const climb = roads.filter((e) => e.name === 'Long Climb'), len = climb.reduce((m, e) => m + e.len, 0), up = climb.at(-1).pts.at(-1)[2] - climb[0].pts[0][2];
ok(len > 8500 && len < 10000 && Math.abs(up / len - 0.06) < 0.003, `the climb: ${(len / 1000).toFixed(1)} km at ${((100 * up) / len).toFixed(1)}%`);
let steep = 0; for (const e of roads) e.pts.slice(1).forEach((p, i) => { steep = Math.max(steep, Math.abs(p[2] - e.pts[i][2]) / Math.hypot(p[0] - e.pts[i][0], p[1] - e.pts[i][1])); }); ok(steep < 0.105, `nowhere steeper than ${(steep * 100).toFixed(0)}%`);
{ let near = Infinity; for (const a of roads) for (const b of roads) if (a.id < b.id && ![a.a, a.b].some((n) => n === b.a || n === b.b)) for (const p of a.pts) for (const q of b.pts) if (Math.abs(p[2] - q[2]) < 8) near = Math.min(near, Math.hypot(p[0] - q[0], p[1] - q[1])); ok(near > 30, `roads that do not meet stay ${near.toFixed(0)} m apart, or one is well above the other`); }
{ // the worlds beyond: every road lies wholly in one, and each has its start, its places and a road
  const split = roads.filter((e) => new Set(e.pts.map((p) => worldAt('mirror', p[0], p[1]))).size > 1); ok(!split.length, `every road is in one world ${split.map((e) => e.name)}`);
  for (const w of Object.values(CITIES.mirror.worlds)) ok(worldAt('mirror', w.start.x, w.start.z) === w && city.places.filter((p) => worldAt('mirror', p.x, p.z) === w).length >= 4 && nearest(city, w.start.x, w.start.z), `${w.name} has a start and places`);
}

const doors = city.edges.filter((e) => e.door); ok(doors.length === 6, `${doors.length} doorways`);
for (const d of doors) for (const way1 of [1, -1]) {
  const from = way1 > 0 ? d.a : d.b, stem = city.nodes[from].out.find((o) => o.e !== d.id), r = new Roam(city, { e: stem.e, at: city.edges[stem.e].len / 2, d: -stem.d }), P = r.profile.points, i = P.findIndex((p) => p.gap), a = P[i - 1], b = P[i], c = P[i + 1];
  ok(i > 0 && r.profile.gaps[0] === b.s && a.s === b.s && Math.abs(a.y - b.y) < 0.05 && Math.abs(a.heading - c.heading) < 0.02 && Math.abs(a.heading - b.heading) < 0.02 && Math.hypot(a.x - b.x, a.z - b.z) > 900, `${d.name}, ${way1 > 0 ? 'there' : 'back'}: no distance, no height, same direction`);
  const q = ahead(r.profile, b.s - 5, 10), here = profileAt(r.profile, b.s - 5); ok(Math.hypot(q.x - here.x, q.z - here.z) < 11, 'and nobody sees the far side early');
  const n = r.next(0); ok(n.exits.length > 1 || n.exits[0].side === 'back', 'the next choice is the first real junction beyond it');
}

{ // led from every place to every other, both ways out: nobody goes round and round
  let lost = [], far = 0; for (const a of city.places) for (const b of city.places) for (const d of [1, -1]) if (a !== b) { const r = new Roam(city, { ...nearest(city, a.x, a.z), d }); let pos = 60; r.grow(pos); r.go(pos, b); while (r.target && pos < 40000) { pos += 20; r.grow(pos); } if (r.target) lost.push(`${a.key} to ${b.key}`); else far = Math.max(far, pos); }
  ok(!lost.length, `led from every place to every other (longest ${(far / 1000).toFixed(1)} km) ${lost.slice(0, 5)}`);
}
{ // three hours of turns, U-turns and doorways, then the same ride seen again
  const r = new Roam(city, nearest(city, 2690, 1240)); r.random = rnd; r.surprise = true; let pos = 0, runs = 0, backs = 0, short = 0; const kinds = new Set();
  for (let i = 0; i < 10800; i++) { pos += 9; r.grow(pos); if (r.profile.totalLength - pos < 300) short++; if (rnd() < 0.004) r.turn(pos, ['left', 'right', 'straight'][Math.floor(rnd() * 3)]); if (rnd() < 0.002) backs += r.back(pos) ? 1 : 0; const q = profileAt(r.profile, pos); if (q.built) { runs++; kinds.add(q.built); } }
  ok(!short && backs > 3, `three hours, ${Math.round(pos / 1000)} km and ${backs} U-turns without running out of road`); ok(kinds.size >= 2, `through ${[...kinds].join(', ')}`);
  { const q = new Roam(city, nearest(city, 2690, 1240)); q.random = rnd; q.surprise = true; let at = 0; for (; at < 260000; at += 9) q.grow(at); ok(q.ridden.size === city.edges.length, `left to surprise you, 260 km take in ${q.ridden.size} of ${city.edges.length} roads`); }
  ok(r.profile.gaps.length === r.profile.points.filter((p) => p.gap).length && r.profile.gaps.filter((g) => g < pos).length > 0, `${r.profile.gaps.length} doorways ridden through, all accounted for`);
  let worst = 0; for (let s = 0; s < pos; s += 3) { const a = profileAt(r.profile, s), b = profileAt(r.profile, s + 3); if (!r.profile.gaps.some((g) => g >= s - 0.1 && g <= s + 3.1)) worst = Math.max(worst, Math.hypot(a.x - b.x, a.z - b.z)); } ok(worst < 3.3, `no leap anywhere else (${worst.toFixed(1)} m in 3 m)`);
  const again = pathProfile(r.path(pos)); dress(again.points, city); let off = 0, other = 0; for (let s = 0; s < pos; s += 11) { const a = profileAt(r.profile, s), b = profileAt(again, s); if (r.profile.gaps.some((g) => Math.abs(g - s) < 1)) continue; off = Math.max(off, Math.hypot(a.x - b.x, a.z - b.z, a.y - b.y)); if (a.built !== b.built) other++; }
  ok(off < 1.5 && again.gaps.length === r.profile.gaps.filter((g) => g <= pos).length, `seen again it is the same ride, doorways too (${off.toFixed(2)} m out)`); ok(other < 25, `and the same tunnels (${other} places differ)`);
}
{ let n = 0; for (const p of city.places) { const r = new Roam(city, nearest(city, 0, 900)); r.go(0, p); let pos = 0; while (r.target && pos < 40000) { pos += 8; r.grow(pos); } if (r.arrived === p.name) n++; } ok(n === city.places.length, `led to ${n} of ${city.places.length} places`); }
{ const track = city.edges.find((e) => e.name === 'Velodrome'), r = new Roam(city, { e: track.id, at: 10, d: 1 }); for (let p = 0; p < 5000; p += 50) r.grow(p); ok(r.legs.slice(0, 6).every((l) => l.e === track.id), 'the velodrome goes round and round until you turn off'); ok(r.turn(5000, 'left') || r.turn(5000, 'right'), 'and you can'); }
{ // the giant's floorboards (src/world/beyond.js) lie under every road, never over one
  const under = roads.flatMap((e) => e.pts.filter(([x, z, y]) => (z > 5280 && z < 5598 && Math.abs(x - 8000) < 350 && y < 321.9) || (z > 6380 && z < 7600 && Math.abs(x - 8000) < 750 && y < 31.9))); ok(!under.length, `no road under the giant's floor (${under.length})`);
}
const W = wholeProfile(city), R = builtRuns(W); ok(R.filter((r) => r.kind === 'tunnel').length === 2 && R.filter((r) => r.kind === 'glass').length >= 1 && R.every((r) => r.to - r.from > 60), `built: ${R.map((r) => `${r.kind} ${Math.round(r.to - r.from)} m`).join(', ')}`); ok(roomAt(R, (R[0].from + R[0].to) / 2) !== undefined, 'and the scene can find its way inside');
{ let wet = 0; for (const p of W.points) if (!['tunnel', 'glass'].includes(p.built) && p.y < 3) wet++; ok(!wet, 'every open road is above the sea'); }
console.log(fails ? `\n${fails} FAILED` : '\nALL ISLAND CHECKS PASSED'); process.exit(fails ? 1 : 0);
