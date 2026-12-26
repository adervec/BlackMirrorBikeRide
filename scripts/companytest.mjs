// Animals and contraptions beside the road: who, how fast, how often. No screen.
// Run: node scripts/companytest.mjs
import { COMPANY, Company, companyOf, placeOf, suits } from '../src/game/company.js';
import { BIOMES } from '../src/routes/biomes.js';
import { seeded } from '../src/world/scatter.js';
let fails = 0; const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) fails++; };
const ids = Object.keys(COMPANY);
ok(ids.every((k) => { const [a, b, c] = COMPANY[k].kmh; return a < b && b < c && COMPANY[k].hold > 0 && COMPANY[k].worlds.every((w) => BIOMES[w]); }), `${ids.length} kinds, each with three paces and worlds that exist`);
const lonely = Object.keys(BIOMES).filter((b) => !['satellite', 'velodrome', 'undersea'].includes(b) && companyOf(b).length < 2); ok(!lonely.length, `two kinds or more in every world ${lonely}`);
const at = (biome, kmh) => ids.filter((k) => suits(k, { biome, speed: kmh / 3.6 }));
ok(at('alpine', 9).includes('goats') && !at('alpine', 9).includes('eagle'), `up a pass at 9 km/h: ${at('alpine', 9)}`); ok(at('farmland', 36).includes('hare') && !at('farmland', 36).includes('carriage'), `farmland at 36 km/h: ${at('farmland', 36)}`);

const open = { biome: 'farmland', left: 9e9, clear: () => true, lane: () => 25, sea: 0 };
for (const [often, least, most] of [['some', 5, 13], ['often', 14, 45], ['off', 0, 0]]) {
  const rnd = seeded(7), c = new Company({ often, random: rnd }); let met = 0, twice = 0, last = null, over = 0, beside = 0, ends = 0; const kinds = new Set();
  for (let i = 0; i < 3600 * 10; i++) {
    const speed = (26 + 8 * Math.sin(i / 900)) / 3.6, was = c.now?.id, news = c.update(0.1, { ...open, speed });
    if (news === 'met') { met++; if (c.now.id === last) twice++; last = c.now.id; kinds.add(last); }
    if (news === 'gone') ends++;
    if (c.now) { const [, , top] = COMPANY[c.now.id].kmh; if (c.now.v > top / 3.6 + 0.01) over++; if (c.now.phase === 'beside') beside++; if (COMPANY[c.now.id].way === 'verge' && c.now.off < 1.9) over++; }
    if (was && !c.now && news !== 'gone') over++;
  }
  ok(met >= least && met <= most && !twice && !over, `${often}: ${met} in an hour (${[...kinds].join(', ')}), beside you ${Math.round(beside / 10 / Math.max(1, met))} s each, never faster than they can go`);
}
{ // a goat cannot follow you down a hill, and drops back rather than cheating
  const c = new Company({ random: seeded(3) }); c.start('goats', { ...open, speed: 3 }); let x = { ...open, speed: 3 }, furthest = 0; for (let i = 0; i < 600 && c.now?.phase !== 'beside'; i++) c.update(0.1, x); ok(c.now?.phase === 'beside', 'goats come alongside on a climb');
  x = { ...x, speed: 14 }; for (let i = 0; i < 600 && c.now; i++) { c.update(0.1, x); if (c.now) furthest = Math.min(furthest, c.now.rel); } ok(!c.now && furthest < -35, 'and are dropped on the way down'); }
{ // things in the way: goes round them, and stops when there is no way round
  const c = new Company({ random: seeded(5) }), done = { d: 0 }; let hit = 0; const posts = Array.from({ length: 200 }, (_, i) => i * 19), clear = (rel, off, w) => posts.every((p) => Math.abs(p - done.d - rel) > 1.2 || Math.abs(Math.abs(off) - (p % 38 ? 2.6 : 4.2)) > w + 0.3);
  const x = { ...open, speed: 7, clear }; c.start('horse', x); for (let i = 0; i < 700 && c.now; i++) { done.d += 0.7; c.update(0.1, x); if (c.now?.v > 1 && !clear(c.now.rel, c.now.off, 0.1)) hit++; } ok(!hit, 'a horse runs round posts, not through them');
  const w = new Company({ random: seeded(5) }); w.start('horse', { ...open, speed: 7 }); for (let i = 0; i < 300 && w.now?.phase !== 'beside'; i++) w.update(0.1, { ...open, speed: 7 }); for (let i = 0; i < 40; i++) w.update(0.1, { ...open, speed: 7, clear: () => false }); ok(!w.now || w.now.phase === 'stop' || w.now.phase === 'fade', 'no way round: it stops and lets you go'); }
{ const c = new Company({ random: seeded(9) }); ok(!c.start('horse', { ...open, speed: 7, left: 200 }), 'nobody starts near the end of the road'); c.start('horse', { ...open, speed: 7 }); for (let i = 0; i < 20; i++) c.update(0.1, { ...open, speed: 7, turning: true }); ok(!c.now, 'turn round and they are gone'); }
ok(!suits('motorcar', { biome: 'farmland', speed: 8, race: true }) && suits('horse', { biome: 'farmland', speed: 6, race: true }), 'in a race the road is left to the riders');
ok(placeOf(COMPANY.horse, 2.6, 0.9) === 2.2 && placeOf(COMPANY.horse, 2.6, 0.27) > 6 && placeOf(COMPANY.horse, 2.6, 0.27) < 9, 'on a phone held upright they keep farther ahead, where they can be seen');
console.log(fails ? `\n${fails} FAILED` : '\nALL COMPANY CHECKS PASSED'); process.exit(fails ? 1 : 0);
