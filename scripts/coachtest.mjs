// The coach: when it speaks, what it says, and that it never changes a number. Run: node scripts/coachtest.mjs
import { Coach, COACHES, spokenTime } from '../src/game/coach.js';
let fails = 0;
const assert = (cond, msg) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${msg}`); if (!cond) fails++; };
const make = (level, who = 'neutral') => { const shown = [], spoken = []; const c = new Coach({ who, level, volume: 1 }, { show: (x) => shown.push(x), units: { distance: 'km' }, say: (x) => spoken.push(x) }); return { c, shown, spoken }; };
const ride = (c, secs, f, from = 0) => { for (let s = from; s < from + secs; s++) c.update({ mode: 'ride', time: s, distance: s * 9, progress: 0, power: 200, ...f(s) }, 1); };

for (const [level, want] of [['off', 0], ['key', 1], ['normal', 2], ['chatty', 2]]) {
  const x = make(level); const said = [x.c.event('start', 'A.'), x.c.event('climb', 'B.')].filter(Boolean).length;
  assert(said === want && x.spoken.length === want, `${level}: ${want} of a start and a climb`);
}
const fact = '250 watts for 4 minutes.';
assert(COACHES.every((k) => { const x = make('chatty', k.id); x.c.event('work', fact); return x.spoken[0].endsWith(fact); }), 'every coach gives the same numbers');
assert(COACHES.slice(1).every((k) => ['start', 'work', 'easy', 'low', 'high', 'climb', 'top', 'half', 'best', 'finish'].every((e) => k.say()[e]?.length)), 'every character has a phrase for every moment');
{ const x = make('normal'); ride(x.c, 200, () => ({ targetPower: 250 }));
  assert(x.spoken.length >= 2 && x.spoken.length <= 4 && /200 watts.*250/.test(x.spoken[0]), `well under the target: reminded, not nagged (${x.spoken.length} times in 200 s)`); }
{ const x = make('normal'); ride(x.c, 200, (s) => ({ targetPower: 200, power: s % 20 < 10 ? 190 : 210 })); assert(x.spoken.length === 0, 'close to the target: silence'); }
{ const x = make('normal'); ride(x.c, 1000, (s) => ({ progress: s / 1000, effortDone: s / 3000 })); assert(x.spoken.length === 1 && /17%/.test(x.spoken[0]), 'halfway is said once, with the work still to come'); }
{ const x = make('chatty'); ride(x.c, 1200, () => ({})); assert(x.spoken.length === 2 && /5\.00 km|5 km/.test(x.spoken[0]), 'chatty: every 5 km'); }
{ const x = make('normal'); x.c.muted = true; x.c.event('start', 'A.'); assert(x.shown.length === 1 && x.spoken.length === 0, 'muted: still on screen'); }
assert(spokenTime(0) === '0 seconds' && spokenTime(61) === '1 minute 1 second' && spokenTime(3725) === '1 hour 2 minutes', 'times are read out in words');
console.log(fails ? `\n❌ ${fails} CHECK(S) FAILED` : '\n✅ ALL COACH CHECKS PASSED');
process.exit(fails ? 1 : 0);
