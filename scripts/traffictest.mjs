// The other riders on ordinary rides: they arrive and leave out of sight, ride at
// believable speeds, never jump, keep off the player and off each other, and use
// real streets. Run: node scripts/traffictest.mjs [which ...]
import { readFileSync } from 'node:fs';
import { Traffic, people, regulars, busyAt } from '../src/game/traffic.js';
import { CITIES, decode, nearest, Roam } from '../src/routes/city.js';
import { buildProfile, profileAt } from '../src/routes/virtualRoute.js';
let fails = 0; const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) fails++; };
const dice = (n) => () => (n = (n * 16807) % 2147483647) / 2147483647, now = new Date(2026, 5, 6, 18);

ok(people().length === 200 && new Set(people().map((p) => p.name)).size === 200, '200 people, no two with one name');
ok(regulars('paris').length === 70 && regulars('paris')[0].id === regulars('paris')[0].id && regulars('paris').map((p) => p.id).join() !== regulars('tokyo').map((p) => p.id).join(), 'each world has its own regulars, the same every time');
ok(busyAt(new Date(2026, 5, 2, 18)) > busyAt(new Date(2026, 5, 2, 11)) && busyAt(new Date(2026, 5, 2, 11)) > busyAt(new Date(2026, 5, 2, 3)) && busyAt(new Date(2026, 5, 6, 11)) === 1, 'busiest in the evening and at weekends');

// minutes of riding at `speed`; move() gives the player's place
function ride(name, T, place, minutes, doors = []) {
  const met = new Set(), all = new Set(), was = new Map(); let least = 1e9, jump = 0, popped = 0, left = 0, through = 0, hits = 0, pairs = 0, out = 0, v = 0, n = 0, slow = 0, lanes = 0, dt = 0.05, crowd = 0, cost = 0, worst = 0;
  for (let t = 0; t < minutes * 60; t += dt) {
    const me = place(dt); if (me.leapt) was.clear(); const a = performance.now(); T.step(dt, me); const ms = performance.now() - a; cost += ms; if (t > 1) worst = Math.max(worst, ms); const list = T.onRoad(), here = new Set();
    const spots = list.map((r) => { const h = r.at.heading + (r.dir < 0 ? Math.PI : 0); return { r, h, x: r.at.x - Math.sin(h) * r.lane, z: r.at.z + Math.cos(h) * r.lane }; });
    for (const s of spots) {
      const { r } = s, d = Math.hypot(s.x - me.x, s.z - me.z), old = was.get(r.id); here.add(r.id); all.add(r.id); n++; v += r.v; if (!Number.isFinite(s.x + s.z + r.at.y + r.v + r.watts)) out++;
      if (Math.abs(r.lane) > 2.3) lanes++; if (r.v > 24) slow++;
      if (!old && t > 0 && !me.leapt && d < 200) popped++;
      if (old && !doors.some(([x, z]) => Math.hypot(old.x - x, old.z - z) < 15)) jump = Math.max(jump, Math.hypot(s.x - old.x, s.z - old.z) - Math.max(r.v, old.v) * dt * 1.6);
      if (d < 25 && Math.abs(r.at.y - me.y) < 3) met.add(r.id); if (d < 0.55 && Math.abs(r.at.y - me.y) < 2 && r.v + me.v > 1) { hits++; }
      was.set(r.id, { x: s.x, z: s.z, v: r.v, d });
    }
    for (const [id, o] of was) if (!here.has(id)) { if (o.d < 200 && !me.leapt && !doors.some(([x, z]) => Math.hypot(o.x - x, o.z - z) < 15)) left++; was.delete(id); } // whoever goes through a doorway may be gone at once
    if (Math.round(t / dt) % 10 === 0) for (let i = 0; i < spots.length; i++) for (let k = i + 1; k < spots.length; k++) { pairs++; if (Math.hypot(spots[i].x - spots[k].x, spots[i].z - spots[k].z) < 0.45 && Math.abs(spots[i].r.at.y - spots[k].r.at.y) < 2) through++; }
    crowd = Math.max(crowd, list.length); if (t > 60) least = Math.min(least, list.length);
  }
  const steps = (minutes * 60) / dt, mean = (v / n) * 3.6;
  ok(out === 0 && jump < 0.5, `${name}: nobody jumps (worst ${jump.toFixed(2)} m too far in one step)`);
  ok(crowd <= T.max && least >= T.max * 0.4, `${name}: ${least} to ${crowd} riders around, of at most ${T.max}; ${all.size} different ones in ${minutes} minutes, ${met.size} met close by`);
  ok(popped === 0 && left === 0, `${name}: nobody appears or vanishes within 200 m (${popped}, ${left})`);
  ok(mean > 15 && mean < 40 && slow === 0 && lanes === 0, `${name}: ${mean.toFixed(1)} km/h on average, all on the road`);
  ok(hits * dt < minutes * 0.5 && through / Math.max(1, pairs) < 0.0006, `${name}: hardly ever through the player (${(hits * dt).toFixed(1)} s) or each other (${through} of ${pairs} looks)`);
  ok(cost / steps < 2, `${name}: ${(cost / steps).toFixed(2)} ms a frame, at worst ${worst.toFixed(1)}`);
}

const which = process.argv.slice(2), on = (k) => !which.length || which.includes(k);
const seg = (length, gradient = 0, turn = 0) => ({ surface: 'asphalt', gradient, length, biome: 'farmland', turn });
const courses = { loop: Array.from({ length: 12 }, (_, i) => seg(400, [0, 0.03, -0.03][i % 3], 30)), oneway: [seg(3000), seg(1500, 0.06, 40), seg(1500, -0.07, 120), seg(3000, 0, -60)] };
for (const type of ['loop', 'oneway', 'outback']) if (on(type)) {
  const profile = buildProfile({ segments: courses[type === 'loop' ? 'loop' : 'oneway'] }), total = profile.totalLength, T = new Traffic({ course: { profile, type, total, airDensity: 1.2 }, place: type, max: 40, now, random: dice(11) }); let pos = 700, dir = 1;
  ride(type, T, (dt) => { pos += 8 * dt * dir; if (type === 'loop') pos %= total; else if (pos > total - 50 || pos < 50) dir = -dir; const p = profileAt(profile, pos); return { x: p.x, y: p.y, z: p.z, heading: p.heading + (dir < 0 ? Math.PI : 0), v: 8, pos, dir }; }, 8);
  const near = T.nearby(4); ok(near.length <= 4 && near.every((x, i) => !i || x.gap <= near[i - 1].gap) && near.every((x) => x.name && Math.abs(x.gap) <= 300), `${type}: the list of riders nearby goes from ahead to behind (${near.map((x) => Math.round(x.gap)).join(', ')} m)`);
}
for (const id of Object.keys(CITIES)) if (on(id)) {
  const city = decode(JSON.parse(readFileSync(`public/cities/${id}.json`, 'utf8'))), road = new Roam(city, { ...nearest(city, CITIES[id].start?.x || 0, CITIES[id].start?.z || 0), d: 1 }), T = new Traffic({ city, place: id, max: 40, now, random: dice(5) }); road.random = dice(9); road.surprise = true; let pos = 0, last = null;
  ride(CITIES[id].name, T, (dt) => { pos += 8 * dt; if (road.profile.totalLength < pos + 300) road.grow(pos); const p = profileAt(road.profile, pos), leapt = last && Math.hypot(p.x - last.x, p.z - last.z) > 60; last = p; return { x: p.x, y: p.y, z: p.z, heading: p.heading, v: 8, pos, dir: 1, road, leapt }; }, 6, city.edges.filter((e) => e.door).flatMap((e) => e.pts));
}
console.log(fails ? `\n${fails} FAILED` : '\nALL TRAFFIC CHECKS PASSED'); process.exit(fails ? 1 : 0);
