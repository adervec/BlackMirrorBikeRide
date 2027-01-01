// The real cities' streets: every junction can be left every way, the road never jumps,
// an hour of random turns never stalls, and being led somewhere gets there.
// Run: node scripts/citytest.mjs [city ...]
import { readFileSync } from 'node:fs';
import { CITIES, decode, nearest, Roam, way } from '../src/routes/city.js';
import { profileAt } from '../src/routes/virtualRoute.js';
let fails = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${msg}`); if (!cond) fails++; };
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

// smooth: no leaps (round a very sharp corner two places may be closer than the road between them), and nothing is a cliff
function smooth(P, from, to) {
  let worst = 0, steep = 0, kink = 0, prev = null;
  for (let s = from; s < to; s += 2) { const q = profileAt(P, s); if (prev) { worst = Math.max(worst, Math.hypot(q.x - prev.x, q.z - prev.z) - 2); kink = Math.max(kink, Math.abs(q.heading - prev.heading)); } steep = Math.max(steep, Math.abs(q.gradient)); prev = q; }
  return { worst, steep, kink };
}
const STEEP = { newyork: 0.13, paris: 0.16, sanfrancisco: 0.45, amsterdam: 0.36, tokyo: 0.17 }; // San Francisco's are real; Amsterdam's is one short viaduct ramp
for (const id of process.argv.length > 2 ? process.argv.slice(2) : Object.keys(CITIES).filter((k) => STEEP[k])) {
console.log(`\n${CITIES[id].name}`); const city = decode(JSON.parse(readFileSync(`public/cities/${id}.json`, 'utf8'))), X = CITIES[id].start?.x || 0, Z = CITIES[id].start?.z || 0;
ok(city.nodes.every((n) => n.out.length >= 2), `every one of ${city.nodes.length} junctions has a way on`);
ok(city.edges.every((e) => e.len > 0.5 && e.pts.every((p) => p.every(Number.isFinite))), `${city.edges.length} streets, ${Math.round(city.edges.reduce((m, e) => m + e.len, 0) / 1000)} km, all with real places`);

{ let bad = 0, far = 0; // out of every street, both ways, by every exit
  for (const e of city.edges) for (const d of [1, -1]) {
    const r = new Roam(city, { e: e.id, at: 0, d }), n = r.next(0);
    for (const x of n.exits) { const q = new Roam(city, { e: e.id, at: 0, d }); if (!(n.taken?.e === x.e && n.taken?.d === x.d) && n.dist > 3 && !q.take(0, x)) bad++; const g = smooth(q.profile, 0, Math.min(q.profile.totalLength, n.dist + 60)); far = Math.max(far, g.worst); }
  }
  ok(bad === 0, `every exit of every junction can be taken (${bad} cannot)`); ok(far < 1.2, `and the road there has no gap (worst ${far.toFixed(2)} m in 2 m)`); }

{ const r = new Roam(city, nearest(city, X, Z)); r.random = rnd; let pos = 0, turns = 0, backs = 0, high = 0; // an hour at 30 km/h
  for (let i = 0; i < 3600; i++) {
    pos += 8.3; r.grow(pos); if (r.profile.totalLength - pos < 300) { ok(false, 'the road runs out'); break; }
    if (rnd() < 0.05) turns += r.turn(pos, ['left', 'right', 'straight'][Math.floor(rnd() * 3)]) ? 1 : 0;
    if (rnd() < 0.004) backs += r.back(pos) ? 1 : 0;
    high = Math.max(high, r.legs.length);
  }
  const g = smooth(r.profile, 0, pos); ok(g.steep < STEEP[id], `an hour of ${turns} turns and ${backs} U-turns: never steeper than ${(g.steep * 100).toFixed(0)}%`);
  ok(g.worst < 2.1 && turns > 60 && backs > 3, 'without a stall or a leap'); 
  let up = 0, plan = 0, prev = profileAt(r.profile, 0); for (let s = 1; s < pos; s++) { const q = profileAt(r.profile, s); up += Math.abs(q.y - prev.y); prev = q; } ok(Math.abs(r.profile.points.filter((p) => p.s <= pos).reduce((m, p, i, a) => m + (i ? Math.abs(p.y - a[i - 1].y) : 0), 0) - up) < up * 0.03, `the hills add up (${Math.round(up)} m)`); }

{ let there = 0; for (const place of city.places) { const r = new Roam(city, nearest(city, X + 100, Z + 300)); r.go(0, place); let pos = 0, left = r.left(0), rose = 0; while (r.target && pos < 20000) { pos += 8; r.grow(pos); const l = r.left(pos); if (l > left + 30) rose++; left = l ?? left; } if (r.arrived === place.name && !rose) there++; else console.log('   ', place.name, r.arrived, Math.round(pos), rose); } ok(there === city.places.length, `led to ${there} of ${city.places.length} places`); }
{ const r = new Roam(city, nearest(city, X, Z)); r.surprise = true; r.random = rnd; let pos = 0; while (pos < 20000) { pos += 8; r.grow(pos); } const seen = r.ridden.size; ok(seen > r._seen * 0.65, `surprise me avoids streets already ridden (${seen} different of ${r._seen + 1})`); }
{ const r = new Roam(city, nearest(city, X, Z)), n = r.next(0), other = n.exits.find((x) => x !== n.taken); r.take(0, other); const m = r.next(0); ok(m.taken.e === other.e && m.taken.d === other.d, 'the exit asked for is the one the road takes'); }
ok(way(city, 0, 0).length === 0, 'no way to go when already there');
// the path saved every few seconds is the same as one worked out in a single go
{
  const r = new Roam(city, { ...nearest(city, X + 32, Z - 79), d: 1 }); r.surprise = true; let slow = 0;
  for (let pos = 0, k = 0; pos < 60000; pos += 7, k++) { r.grow(pos); if (k % 900 === 899) r.back(pos); const t = performance.now(); if (k % 6 === 0) r.path(pos); slow = Math.max(slow, performance.now() - t); }
  const steps = r.path(59990); r.kept = null; ok(JSON.stringify(steps) === JSON.stringify(r.path(59990)), 'the recorded path grows as you ride and comes out the same'); console.log(`      slowest save in 60 km: ${slow.toFixed(1)} ms`);
}
}
console.log(fails ? `\n${fails} FAILED` : '\nALL CITY CHECKS PASSED'); process.exit(fails ? 1 : 0);
