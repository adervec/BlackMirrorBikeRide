// Workouts fitted to a course. Run: node scripts/fittest.mjs
import { fitCourse, followRoad, byClock, bestLaps, repeats, blocksOf, stepsOf, blockShare, lapClimbs } from '../src/game/fit.js';
import { BUILTIN_WORKOUTS, totalDuration, GOALS } from '../src/game/workouts.js';
import { sampleRoutes } from '../src/routes/sampleRoutes.js';
import { buildProfile } from '../src/routes/virtualRoute.js';
import { courseType, lapLength } from '../src/routes/course.js';
import { defaultPlayer } from '../src/profile/player.js';
import { defaultBike } from '../src/profile/garage.js';

let fails = 0;
const assert = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) fails++; };
const player = defaultPlayer(), onOf = (r) => { const profile = buildProfile(r); return { course: { profile, type: courseType(r), total: profile.totalLength, lapLen: lapLength(r), airDensity: 1.25 }, player, bike: defaultBike(), ftp: 220 }; };
const routes = sampleRoutes(), all = routes.map(onOf), loop = onOf(routes.find((r) => courseType(r) === 'loop')), hard = (s) => s.lo != null && !s.abs && Math.max(s.lo, s.hi) >= 0.8, get = (id) => BUILTIN_WORKOUTS.find((w) => w.id === id);

assert(new Set(BUILTIN_WORKOUTS.map((w) => w.id)).size === BUILTIN_WORKOUTS.length && BUILTIN_WORKOUTS.filter((w) => w.minutes).every((w) => totalDuration(w) === w.minutes * 60), `${BUILTIN_WORKOUTS.length} ready-made workouts, each as long as it says`);
assert(GOALS.every((g) => BUILTIN_WORKOUTS.some((w) => w.goal === g.id)), 'something for every goal');
assert(repeats(get('sweet-spot-3x12').steps).n === 3 && repeats(get('over-unders-3x9').steps).n === 3 && repeats(get('over-unders-3x9').steps).size === 7 && repeats(get('endurance-60').steps) === null, 'finds the repeats, nested ones too');

const lens = new Set(get('vo2-45').steps.filter(hard).map((s) => s.dur));
let fitted = 0, wrong = [];
for (const [i, on] of all.entries()) for (const id of ['vo2-45', 'threshold-60', 'endurance-60', 'sprint-30']) {
  const w = get(id), laps = bestLaps(w, on); if (!laps) continue; fitted++;
  const f = fitCourse(w, on, laps), end = f.steps[f.steps.length - 1];
  const kept = f.steps.filter(hard).every((s) => w.steps.some((x) => hard(x) && x.dur === s.dur)), order = f.steps.every((s, k) => !k || s.to >= f.steps[k - 1].to);
  if (!kept || !order || Math.abs(end.to - on.course.lapLen * laps) > 1 || f.steps[f.steps.length - 2].to > end.to - 100) wrong.push(`${routes[i].name} ${id}`);
}
assert(fitted > all.length && !wrong.length, `${fitted} fits: hard blocks keep their length and the cool-down ends at the finish ${wrong.slice(0, 3).join('; ')}`);
const short = { ...loop, course: { ...loop.course, lapLen: loop.course.lapLen / 8, type: 'oneway' } };
assert(fitCourse(get('threshold-90'), short).bad === 'short' && fitCourse(get('vo2-20'), loop, 12).bad === 'long' && fitCourse(get('ftp-20'), loop).bad === 'test', 'says when a course is too short or too long, and leaves tests alone');

// ride a fitted one faster and slower than planned: the finish must still line up
for (const pace of [0.93, 1, 1.07]) {
  const laps = bestLaps(get('vo2-45'), loop), f = fitCourse(get('vo2-45'), loop, laps); let i = 0, d = 0, t = 0, on = { d0: 0, elapsed: 0 }, doneAt = null; const hardTimes = [];
  while (d < f.length && t < 9000) {
    let from = 0, to = f.steps[0].to, tt = 0; for (let k = 0; k < f.steps.length; k++) { if (d < f.steps[k].to || k === f.steps.length - 1) { from = k ? f.steps[k - 1].to : 0; to = f.steps[k].to; tt = f.steps[k].dur; break; } }
    d += ((to - from) / tt) * pace; t++; on.elapsed++;
    if (i < f.steps.length && blockShare('course', f.steps[i], i === f.steps.length - 1, d, on) >= 1) { if (hard(f.steps[i])) hardTimes.push(on.elapsed); i++; on = { d0: d, elapsed: 0 }; if (i === f.steps.length) doneAt = d; }
  }
  assert(i >= f.steps.length - 1 && (doneAt == null || doneAt > f.length - 30) && hardTimes.every((x) => Math.abs(x - 180) <= 1), `ridden at ${Math.round(pace * 100)}% of the planned speed: all ${hardTimes.length} efforts are three minutes and it ends at the finish`);
}

const hilly = all.reduce((a, b) => (lapClimbs(b.course).length > lapClimbs(a.course).length ? b : a)), road = followRoad(get('threshold-60'), hilly, 1), cl = lapClimbs(hilly.course);
assert(road.steps.filter(hard).length > 0 && road.steps.filter(hard).every((s) => cl.some((c) => Math.abs(c.end - s.to) < 1)) && road.steps[road.steps.length - 1].to >= hilly.course.lapLen - 1, `follow the road: ${road.n} hard blocks, each ending at the top of a climb`);
const flat = { ...loop, course: { ...loop.course, profile: { ...loop.course.profile, points: loop.course.profile.points.map((p) => ({ ...p, gradient: 0, y: 0 })) } } };
assert(lapClimbs(flat.course).length === 0 && followRoad(get('vo2-45'), flat, 4).n === 3 && followRoad(get('vo2-45'), flat, 1).bad === 'flat' && followRoad(get('recovery-30'), loop).bad === 'easy', 'a flat course gets one interval a lap after the first');
assert(byClock(get('vo2-20'), loop).steps.every((s) => s.to > 0) && byClock(get('vo2-20'), loop).time === 1200, 'its own length: twenty minutes stays twenty minutes');

for (const w of BUILTIN_WORKOUTS.filter((x) => !x.test)) { const back = stepsOf(blocksOf(w.steps)); if (back.length !== w.steps.length || back.some((s, i) => Math.abs(s.dur - w.steps[i].dur) > 3 || s.lo !== w.steps[i].lo || s.hi !== w.steps[i].hi)) { assert(false, `editing keeps ${w.id}`); break; } }
assert(blocksOf(get('vo2-45').steps).some((b) => b.type === 'intervals' && b.onP === 1.15) && lens.size === 1, 'every ready-made workout survives the editor');
console.log(`\n${fails === 0 ? '✅ ALL FIT CHECKS PASSED' : '❌ ' + fails + ' FIT CHECK(S) FAILED'}`);
process.exit(fails === 0 ? 0 : 1);
