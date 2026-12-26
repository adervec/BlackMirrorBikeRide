// Bridges, tunnels, caves and doorways: distance and climbing stay exact both ways,
// the road below a bridge is clear, and the hill over a tunnel leaves it open.
// Run: node scripts/worldtest.mjs
import { readFileSync } from 'node:fs';
import { buildProfile, profileAt, ahead, totalDistance } from '../src/routes/virtualRoute.js';
import { buildGround } from '../src/world/terrain.js';
import { LIFT, builtRuns, lightAt, mouthPatches, roomAt } from '../src/world/structures.js';
import { overpasses } from '../src/world/minimap.js';
import { climbRoute } from '../src/routes/climbs.js';
let fails = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${msg}`); if (!cond) fails++; };

const route = JSON.parse(readFileSync('public/routes/cascade-folly.json', 'utf8'));
const L = totalDistance(route), up = route.segments.reduce((m, s) => m + Math.max(0, s.gradient) * s.length, 0), down = route.segments.reduce((m, s) => m + Math.max(0, -s.gradient) * s.length, 0);
const there = buildProfile(route), back = buildProfile(route, { reverse: true });

for (const [name, p, climb] of [['forwards', there, up], ['backwards', back, down]]) {
  let y = 0, sum = 0, metres = 0, leaps = 0, prev = profileAt(p, 0);
  for (let s = 0.5; s <= p.totalLength; s += 0.5) { const q = profileAt(p, s), d = Math.hypot(q.x - prev.x, q.z - prev.z); if (d > 5) leaps++; else metres += d; y = q.y - prev.y; if (y > 0) sum += y; prev = q; }
  ok(Math.abs(p.totalLength - L) < 1e-6 && Math.abs(metres - L) < L * 0.002 + 1, `${name}: ${p.totalLength.toFixed(1)} m on the clock, ${metres.toFixed(1)} m on the ground`);
  ok(Math.abs(sum - climb) < 0.1, `${name}: ${sum.toFixed(2)} m climbed, ${climb.toFixed(2)} m on paper`);
  ok(leaps === 2 && p.gaps.length === 2, `${name}: two doorways and no other leap`);
}
// a lap the other way goes through the same places
{ const a = profileAt(there, 0), b = profileAt(back, L); ok(Math.hypot(a.x - b.x, a.z - b.z) < 0.5, 'ridden backwards the lap still closes'); 
  const pair = (s, t) => { const p = profileAt(there, s), q = profileAt(there, t), u = profileAt(back, L - s), v = profileAt(back, L - t); return Math.abs(Math.hypot(p.x - q.x, p.z - q.z) - Math.hypot(u.x - v.x, u.z - v.z)); };
  const off = Math.max(pair(300, 2400), pair(1700, 2300), pair(2300, 3000)); ok(off < 12, `and passes the same places (${off.toFixed(1)} m apart at most)`); }
{ const g = there.gaps[0], q = ahead(there, g - 2, 10), p = profileAt(there, g - 2); ok(Math.hypot(q.x - p.x, q.z - p.z) < 11, 'looking ahead stops at a doorway'); }

const runs = builtRuns(there); ok(runs.map((r) => r.kind).join() === 'tunnel,bridge,cave', 'a tunnel, a bridge and a cave');
const mouths = runs.filter((r) => r.kind !== 'bridge').flatMap((r) => [[r.from, 0], [r.to, Math.PI]].map(([s, turn]) => { const st = profileAt(there, s), { half, top } = roomAt(runs, s); return { x: st.x, y: st.y, z: st.z, heading: st.heading + turn, half, top }; }));
const ground = buildGround(there.points, () => 1, null, { lift: LIFT, mouths });

// every triangle near the road, against the room a rider needs
let blocked = 0, thin = Infinity;
const inside = (t, x, z) => { const s = (a, b) => (b[0] - a[0]) * (z - a[2]) - (b[2] - a[2]) * (x - a[0]), a = s(t[0], t[1]), b = s(t[1], t[2]), c = s(t[2], t[0]); return (a >= 0 && b >= 0 && c >= 0) || (a <= 0 && b <= 0 && c <= 0); };
const at = (t, x, z) => { const [a, b, c] = t, d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]), u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d, v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d; return u * a[1] + v * b[1] + (1 - u - v) * c[1]; };
const tris = ground.tiles.flatMap((t) => { const out = []; for (let i = 0; i < t.index.length; i += 3) out.push([0, 1, 2].map((k) => t.positions.slice(t.index[i + k] * 3, t.index[i + k] * 3 + 3))); return out; });
for (const { rows } of mouthPatches(there, runs, ground.heightAt)) rows.forEach((row, i) => row.forEach((_, k) => { if (i && k) tris.push([rows[i - 1][k - 1], rows[i - 1][k], rows[i][k - 1]], [rows[i][k - 1], rows[i - 1][k], rows[i][k]]); }));
for (let s = 0; s < L; s += 3) {
  const st = profileAt(there, s), room = roomAt(runs, s), top = room ? room.top : 5;
  for (const side of [-2.4, 0, 2.4]) {
    const x = st.x - Math.sin(st.heading) * side, z = st.z + Math.cos(st.heading) * side;
    for (const t of tris) { if (Math.abs(t[0][0] - x) > 40 || Math.abs(t[0][2] - z) > 40 || !inside(t, x, z)) continue; const y = at(t, x, z) - st.y; if (y > 0.06 && y < top - 0.05) { blocked++; if (blocked < 6) console.log(`   in the way at ${s} m: ${y.toFixed(1)} m up`); } if (room && y >= top - 0.05) thin = Math.min(thin, y - top); }
  }
}
ok(blocked === 0, `nothing stands in the road (${blocked} places)`);
ok(thin > 0, `the hill covers the roof (${thin.toFixed(1)} m at the thinnest)`);

const [[a, b], ...rest] = overpasses(there.points); ok(!rest.length && there.points[a].built === 'bridge' && there.points[b].built === 'bridge', 'the map knows the one place where the road crosses over itself');
{ const mid = there.points[(a + b) >> 1], low = there.points.filter((p) => Math.abs(p.s - mid.s) > 100 && Math.hypot(p.x - mid.x, p.z - mid.z) < 5); ok(low.length && low.every((p) => mid.y - 1.25 - p.y > 5), 'five clear metres under the bridge'); }
ok(lightAt(runs, 5) === null && lightAt(runs, (runs[0].from + runs[0].to) / 2).every((v) => v > 0 && v <= 1.1), 'light inside, daylight outside');
{ const c = climbRoute(`climb~0~100~${route.id}`, () => route, (n) => n); if (c) ok(buildProfile(c).totalLength > 0 && !c.segments[0].jump, 'a climb of its own starts on the road'); }
console.log(fails ? `\n${fails} FAILED` : '\nALL WORLD CHECKS PASSED'); process.exit(fails ? 1 : 0);
