// Computer riders: how strong they are, that they ride like people, and pacers
// that hold their watts. Run: node scripts/fieldtest.mjs
import { makeRiders, Field, pacerField, POPULATION, CATEGORIES, PACERS, draftFactor, holdFor, flatSpeed } from '../src/game/field.js';
import { sampleRoutes } from '../src/routes/sampleRoutes.js';
import { buildProfile } from '../src/routes/virtualRoute.js';
import { courseType, lapLength } from '../src/routes/course.js';

let fails = 0;
const assert = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) fails++; };
const courseOf = (r, reverse = false) => { const profile = buildProfile(r, { reverse }); return { profile, type: courseType(r), total: profile.totalLength, lapLen: lapLength(r), airDensity: 1.25 }; };
const routes = sampleRoutes(), loop = routes.find((r) => courseType(r) === 'loop'), hilly = routes.reduce((a, b) => { const up = (r) => r.segments.reduce((s, x) => s + Math.max(0, x.gradient) * x.length, 0) / lapLength(r); return up(b) > up(a) ? b : a; });

// 10,000 riders against the published figures, for one group and across all
const many = makeRiders({ seed: 5, size: 10000 }), q = (list, p) => [...list].sort((a, b) => a - b)[Math.floor(list.length * p)];
let worst = 0;
for (const sex of ['m', 'f']) for (const age of [20, 30, 40, 50, 60, 70]) {
  const w = makeRiders({ seed: age + sex.charCodeAt(0), size: 6000, who: 'age', me: { age, sex: sex === 'm' ? 'male' : 'female' } }).map((x) => x.w20), [lo, mid, hi] = POPULATION[sex][age];
  worst = Math.max(worst, Math.abs(q(w, 0.1) - lo), Math.abs(w.reduce((a, b) => a + b) / w.length - mid), Math.abs(q(w, 0.9) - hi));
}
assert(worst <= 0.06, `every age and sex matches the published 10%, average and 90% (worst ${worst.toFixed(3)} W/kg off)`);
assert(many.every((x) => x.weightKg > 34 && x.weightKg < 130 && x.name.includes(' ')) && new Set(many.slice(0, 100).map((x) => x.name)).size > 98, 'believable weights, and mostly different names');
for (const c of ['a', 'b', 'c', 'd']) assert(makeRiders({ seed: 1, size: 100, who: c }).every((x) => x.w20 >= CATEGORIES[c][0] && x.w20 <= CATEGORIES[c][1]), `category ${c.toUpperCase()} stays inside its limits`);
assert(makeRiders({ seed: 1, size: 50, who: 'level', me: { w20: 2.6 } }).every((x) => Math.abs(x.w20 - 2.6) <= 0.451) && makeRiders({ seed: 1, size: 20, who: 'level', me: { w20: 7.5 } }).length === 20, 'near your level, also for a very strong rider');
assert(JSON.stringify(makeRiders({ seed: 9, size: 20 })) === JSON.stringify(makeRiders({ seed: 9, size: 20 })), 'the same race can be ridden again');
assert(holdFor(3, 1200) === 3 && holdFor(3, 3600) < 3 && draftFactor(2) < 0.7 && draftFactor(11) === 1 && draftFactor(null) === 1, 'less power for longer; drafting only close behind');

// a race: the player rides at the pace of the middle rider
for (const [name, opts] of [['bunch race', { kind: 'mass', draft: true }], ['time trial', { kind: 'tt' }]]) {
  const course = courseOf(loop), t0 = performance.now(), f = new Field({ ...opts, course, laps: 2, riders: makeRiders({ seed: 3, size: 100 }), seed: 3 });
  const ghost = f.riders.slice().sort((a, b) => a.w20 - b.w20)[50], speed = f.length / (f.length / 8.2);
  let d = 0, t = 0, back = false; const seen = f.riders.map(() => 0);
  while (d < f.length) { d += speed * 0.1; t += 0.1; f.step(0.1, d); f.riders.forEach((x, i) => { if (x.d < seen[i]) back = true; seen[i] = x.d; }); }
  const mid = f.standing(f.length, speed), res = f.result(t), ms = performance.now() - t0;
  assert(!back && res.of === 101 && res.rows.every((x, i) => !i || (x.time ?? 1e9) >= (res.rows[i - 1].time ?? 1e9)) && res.place === mid.place, `${name}: place ${res.place} of 101 on the road and in the results`);
  const wins = res.rows.filter((x) => !x.me).slice(0, 20).reduce((s, x) => s + x.wkg, 0) / 20, last = res.rows.filter((x) => !x.me).slice(-20).reduce((s, x) => s + x.wkg, 0) / 20;
  assert(wins > last + 0.8 && ms < 9000, `${name}: the strong finish first (${wins.toFixed(2)} against ${last.toFixed(2)} W/kg), ${ms.toFixed(0)} ms for the whole race`);
}

// pacers: an hour on a flat and on a hilly course
for (const r of [loop, hilly]) for (const wkg of [PACERS[0], 3, PACERS[6]]) {
  const f = pacerField({ wkg, player: { weightKg: 75, heightCm: 178 }, course: courseOf(r) }); f.rejoin(0, 1);
  for (let t = 0; t < 3600; t += 0.5) f.step(0.5, 0);
  const x = f.riders[0], avg = x.energy / x.t / 75;
  assert(Math.abs(avg / wkg - 1) < 0.02, `pacer ${wkg} on ${r.name}: ${avg.toFixed(3)} W/kg over an hour`);
}
const flat = [1.5, 3, 4.5].map((w) => flatSpeed(w, { weightKg: 75, heightCm: 178 }) * 3.6);
assert(flat[0] > 20 && flat[1] > 30 && flat[1] < 37 && flat[2] < 45, `flat speeds make sense (${flat.map((v) => v.toFixed(1)).join(', ')} km/h)`);
for (const type of ['loop', 'outback', 'oneway']) {
  const c = { ...courseOf(loop), type }, f = pacerField({ wkg: 3, player: { weightKg: 75, heightCm: 178 }, course: c });
  f.rejoin(c.total - 1, 1); f.step(2, 0); const near = f.gap(c.total - 1, 1);
  f.rejoin(500, -1, 8); f.step(5, 0);
  assert(Math.abs(near) < 20 && f.gap(500, -1) > 5 && f.gap(500, -1) < 60 && (type === 'outback' || f.gap(500, 1) === null), `pacer on a ${type} course: gaps right across the end, and after a U-turn`);
}
console.log(`\n${fails === 0 ? '✅ ALL FIELD CHECKS PASSED' : '❌ ' + fails + ' FIELD CHECK(S) FAILED'}`);
process.exit(fails === 0 ? 0 : 1);
