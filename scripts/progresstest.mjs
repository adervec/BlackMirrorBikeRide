// Level, badges, weeks in a row, and the city guide. No screen.
// Run: node scripts/progresstest.mjs
import fs from 'node:fs';
import { broughtBy, levelOf, needed, progress, weeksInARow } from '../src/game/progress.js';
import { Guide, factsOf } from '../src/game/guide.js';
import { TRIMS, computeBikeSpec, defaultBike } from '../src/profile/garage.js';
let fails = 0; const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) fails++; };
const now = new Date(2026, 10, 18, 12), daysAgo = (n) => new Date(2026, 10, 18 - n, 9).toISOString(), lap = { t0: 0, t1: 900, d0: 0, d1: 8000, ok: true };
const ride = (id, days, more = {}) => ({ id, routeId: 'r1', routeName: 'Lake Loop', date: daysAgo(days), durationS: 1800, distanceM: 15000, ascentM: 100, laps: [], source: 'My Bike', ...more });

ok(levelOf(0) === 1 && levelOf(19.9) === 1 && levelOf(20) === 2 && levelOf(needed(10)) === 10, 'levels start at 1 and rise where they should');
const a = ride('a', 20, { laps: [lap, lap] }), b = ride('b', 8), c = ride('c', 1, { routeId: 'r2', routeName: 'Hill', laps: [lap] }), p = progress([c, b, a]);
ok(p.points === 75 && p.level === 3 && p.next === 'pennant', `three rides: ${p.points} points, level ${p.level}, next the ${p.next}`);
ok(p.badges.size === 2 && p.badges.get('r1').laps === 2 && p.badges.get('r1').date === a.date, 'a badge for each course finished, not for one left halfway');
ok(progress([ride('s', 1, { source: 'Simulator (manual)', laps: [lap] })]).points === 0, 'practice brings nothing');
const x = broughtBy(c, [a, b, c]); ok(x.badges.length === 1 && x.badges[0].name === 'Hill' && x.level === 3 && x.trims.join() === 'basket', 'after a ride: its badge, the level and what it opens');
ok(!broughtBy(b, [a, b, c]).badges.length, 'no badge twice');
const city = [ride('n1', 5, { routeId: 'city~newyork', routeName: 'New York', streets: Array.from({ length: 20 }, (_, i) => i) }), ride('n2', 3, { routeId: 'city~newyork', routeName: 'New York', streets: Array.from({ length: 20 }, (_, i) => i + 10) })];
ok([...progress(city).badges.values()].map((k) => k.blocks).join() === '25', 'blocks of a city count once, over all rides');
// Monday 16 November 2026 starts the week
ok(weeksInARow([ride('w1', 1), ride('w2', 7), ride('w3', 14)], {}, now) === 3 && weeksInARow([ride('w2', 7), ride('w3', 14)], {}, now) === 2 && weeksInARow([ride('w1', 1), ride('w3', 14)], {}, now) === 1, 'weeks in a row: this week does not break them until it is over');
ok(weeksInARow([ride('w1', 1), ride('w2', 7, { durationS: 7300 }), ride('w3', 14, { durationS: 7300 })], { kind: 'time', hours: 2 }, now) === 2, 'with a target, a week counts when it is reached');
ok(Object.values(TRIMS).every((k) => k.level > 1) && JSON.stringify(computeBikeSpec({ ...defaultBike(), trims: Object.keys(TRIMS) })) === JSON.stringify(computeBikeSpec(defaultBike())), 'ornaments weigh nothing and drag nothing');

const many = Array.from({ length: 1800 }, (_, i) => ride('m' + i, i, { laps: [lap], routeId: 'r' + (i % 40) })), t0 = performance.now(); progress(many); weeksInARow(many, {}, now); const ms = performance.now() - t0; ok(ms < 120, `five years of rides in ${ms.toFixed(0)} ms`);

const places = JSON.parse(fs.readFileSync(new URL('../public/cities/newyork.json', import.meta.url), 'utf8')).places;
ok(places.every(([name]) => factsOf(name).length === 2 && factsOf(name).every((f) => f.length < 110)), `something to say about all ${places.length} places in New York`);
const g = new Guide([{ name: 'Times Square', x: 100, z: 40 }, { name: 'MoMA', x: 130, z: -40 }, { name: 'Nowhere', x: 0, z: 0 }]), told = []; for (let s = 0; s < 60; s++) { const k = g.update(1, { x: s * 4, z: 0, heading: 0 }); if (k) told.push([s, k.name, k.side]); }
ok(told.length === 2 && told[0][1] === 'Times Square' && told[0][2] === 1 && told[1][1] === 'MoMA' && told[1][2] === -1 && told[1][0] - told[0][0] >= 25, `one at a time, each once, on the right side: ${JSON.stringify(told)}`);
console.log(fails ? `\n${fails} FAILED` : '\nALL PROGRESS CHECKS PASSED'); process.exit(fails ? 1 : 0);
