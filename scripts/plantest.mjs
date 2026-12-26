// The training plan: what goes on which day, what counts as done, and what the coach may change. No screen.
// Run: node scripts/plantest.mjs
import { AIM_IDS, applyChanges, cleanPlan, dayOf, makePlan, parseChanges, planState, restart, workoutIdOf } from '../src/game/plan.js';
import { BUILTIN_WORKOUTS } from '../src/game/workouts.js';
let fails = 0; const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) fails++; };
const now = new Date(2026, 10, 18, 12), HARD = new Set(['threshold', 'climbing', 'vo2', 'short', 'sprint']), ids = new Set(BUILTIN_WORKOUTS.map((w) => w.id)); // a Wednesday

const all = []; for (const aim of AIM_IDS) for (const weeks of [4, 8, 12]) for (const days of [[0], [6], [2, 4, 6], [1, 2, 3, 4, 5], [0, 1, 2, 3, 4, 5, 6], [5, 6]]) for (const minutes of [30, 45, 60, 90]) all.push(makePlan({ aim, weeks, days, minutes }, now));
ok(all.every((p) => p.items.length && p.items.every((x) => ids.has(workoutIdOf(x)) && p.days.includes(dayOf(x.day).getDay()) && x.day >= '2026-11-18')), `${all.length} plans: every day is one you can ride, with a workout that exists`);
ok(all.every((p) => p.items.every((x, i) => !i || !(HARD.has(x.goal) && HARD.has(p.items[i - 1].goal) && dayOf(x.day) - dayOf(p.items[i - 1].day) < 1.5 * 864e5))), 'hard days never follow each other, over week ends too');
const p = makePlan({ aim: 'fitter', weeks: 8, days: [2, 4, 6], minutes: 45 }, now), wk = (n) => p.items.filter((x) => { const d = (dayOf(x.day) - dayOf('2026-11-16')) / 864e5; return d > n * 7 - 0.5 && d < n * 7 + 6.5; });
ok(!wk(3).some((x) => HARD.has(x.goal)) && wk(4).some((x) => HARD.has(x.goal)) && wk(1).at(-1).minutes === 60 && dayOf(wk(1).at(-1).day).getDay() === 6, 'the fourth week is easy, the long ride is at the weekend');
ok(wk(0).length === 2, 'started midweek, it leaves out the days already gone');

const at = (day, durationS, source = 'Bike') => ({ date: new Date(+dayOf(day) + 18 * 36e5).toISOString(), durationS, source }), later = new Date(2026, 10, 24, 12);
const st = planState(p, [at('2026-11-19', 1800), at('2026-11-21', 600), at('2026-11-24', 2700, 'Simulator (manual)')], later);
ok(st[0].state === 'done' && st[1].state === 'missed' && st[2].state === 'today' && st[3].state === 'ahead', `most of the time counts, a few minutes do not, practice does not: ${st.slice(0, 4).map((x) => x.state)}`);

const back = new Date(2026, 11, 9, 12), r = restart(p, [at('2026-11-19', 2700)], back);
ok(r.items[0].day === '2026-11-19' && r.items[1].day >= '2026-12-09' && r.items.every((x) => p.days.includes(dayOf(x.day).getDay())) && r.items.at(-1).day > p.items.at(-1).day, 'after time off the rest moves on by whole weeks');
ok(restart(p, [], now) === p, 'nothing missed, nothing moved');

const reply = { note: 'x', changes: [{ day: '2026-11-19', goal: 'recovery', minutes: 30, why: 'tired' }, { day: '2026-11-21', goal: 'rest' }, { day: '2026-11-20', goal: 'rest' }, { day: '2026-11-24', goal: 'hack', minutes: 45 }, { day: '2026-11-26', goal: 'vo2', minutes: 44 }, { day: '2026-11-17', goal: 'vo2', minutes: 45 }, { day: '2027-06-01', goal: 'vo2', minutes: 45 }, { day: '2026-11-19', goal: 'vo2', minutes: 45 }, null, 'x', { day: '__proto__', goal: 'vo2', minutes: 45 }] };
const c = parseChanges(reply, p, now); ok(c.map((x) => x.day).join() === '2026-11-19,2026-11-21', `from a messy reply only what makes sense: ${c.map((x) => `${x.day} ${x.goal}`)}`);
const q = applyChanges(p, c, 'note'); ok(q.items[0].goal === 'recovery' && q.items.length === p.items.length - 1 && q.note === 'note' && p.items[0].goal !== 'recovery', 'changes apply to a copy, so undo has the old one');
ok(!parseChanges({}, p, now).length && !parseChanges({ changes: [{ ...p.items[0] }] }, p, now).length, 'no change, nothing to accept');
ok(cleanPlan(null) === null && cleanPlan({ aim: 'x', items: [] }) === null && cleanPlan({ ...p, items: [...p.items, { day: 'x' }, p.items[0]], note: 5 }).items.length === p.items.length, 'a damaged plan is repaired or dropped');
console.log(fails ? `\n${fails} FAILED` : '\nALL PLAN CHECKS PASSED'); process.exit(fails ? 1 : 0);
