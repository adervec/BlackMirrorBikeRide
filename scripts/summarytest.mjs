// Day and week totals, and how much of a course is done. Run: node scripts/summarytest.mjs
process.env.TZ = 'Europe/Zagreb'; // clocks change on 2026-10-25
const { startOf, endOf, ridesIn, totals, weekOf, effortWord } = await import('../src/game/summary.js');
const { parseFeed } = await import('../src/game/matching.js');
const { lapPlan } = await import('../src/game/effort.js');
const { sampleRoutes } = await import('../src/routes/sampleRoutes.js');
const { buildProfile } = await import('../src/routes/virtualRoute.js');
const { courseType } = await import('../src/routes/course.js');
const { isoDay } = await import('../src/i18n.js');
let fails = 0;
const assert = (cond, msg) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${msg}`); if (!cond) fails++; };

const at = (s) => new Date(s), ride = (date, mins, o = {}) => ({ date: at(date).toISOString(), durationS: mins * 60, distanceM: mins * 500, energyJ: 1e6, avgPower: 150, normPower: 150, ideal: { mid: mins * 520 }, source: 'Bike', ...o });
const now = at('2026-10-28T18:00:00'); // a Wednesday
assert(isoDay(startOf('week', now, 1)) === '2026-10-26' && isoDay(startOf('week', now, 0)) === '2026-10-25' && isoDay(startOf('week', now, 6)) === '2026-10-24', 'weeks start on the day you chose');
const acts = [ride('2026-10-28T00:05:00', 30), ride('2026-10-28T17:00:00', 60, { normPower: 200 }), ride('2026-10-26T09:00:00', 45), ride('2026-10-28T12:00:00', 99, { source: 'Simulator (manual)' }),
  ride('2026-10-21T17:30:00', 40), ride('2026-10-21T19:00:00', 500), ride('2026-10-25T23:59:00', 500)];
const w0 = startOf('week', now, 1), day = totals(ridesIn(acts, startOf('day', now), endOf('day', startOf('day', now))), 200), week = weekOf(acts, w0, now, 200);
assert(day.rides === 2 && day.time === 5400 && day.ideal === 46800, 'today: from just after midnight, without practice');
assert(week.rides === 3 && week.daysRidden === 2 && week.days[2].rides === 2 && week.days[0].time === 2700, 'this week, day by day');
assert(week.before.rides === 1 && week.before.time === 2400, 'last week counts only up to the same day and time, also when the clocks change');
assert(effortWord(day.hard) === 'very hard' && effortWord(totals([ride('2026-10-28T17:00:00', 60, { normPower: 100 })], 200).hard) === 'easy' && totals([], 200).hard === null, 'how hard it was, against your FTP');
const parseOutdoor = (j) => parseFeed(j).filter((x) => x.out);
const out = parseOutdoor({ activities: [{ ids: ['garmin:1'], kind: 'ride', type: 'road_biking', start: '2026-10-27T08:00:00+01:00', km: 42, minutes: 90 }, { ids: ['strava:2'], minutes: 40, kind: 'ride', type: 'VirtualRide', start: '2026-10-27T08:00:00Z', km: 20 }, { kind: 'run', start: '2026-10-27T08:00:00Z', km: 5 }, { kind: 'ride', start: 'x', km: 5 }, null] });
assert(out.length === 1 && out[0].km === 42 && parseOutdoor(null).length === 0, 'outdoor rides only, never the indoor ones Strava also has');

// ---- power curve and fitness ----
const { SPANS, powerCurve, bestCurve, fitness } = await import('../src/game/training.js');
const effort = Array.from({ length: 1501 }, (_, i) => ({ t: i, p: i > 300 && i <= 360 ? 400 : i > 600 && i <= 605 ? 900 : 150 })), curve = powerCurve(effort), by = (sec) => curve[SPANS.indexOf(sec)];
assert(by(5) === 900 && by(60) === 400 && by(30) === 400 && by(120) === 275 && by(1200) === Math.round((60 * 400 + 5 * 900 + 1135 * 150) / 1200) && by(1800) === null && powerCurve([]) === null, 'best watts for each length of time, and none for longer than the ride');
assert(bestCurve([curve, SPANS.map(() => 300), null])[0] === 900 && bestCurve([curve, SPANS.map(() => 300)])[9] === 300, 'the best of several rides');
const daily = Array.from({ length: 300 }, (_, i) => { const d = new Date(2026, 9, 28 - i, 9); return ride(d.toISOString(), 60, { normPower: 200 }); }), steady = fitness(daily, 200, now), rested = fitness(daily.slice(14), 200, now).pop();
assert(steady.length === 90 && Math.abs(steady[89].fit - 100) < 1 && Math.abs(steady[89].tired - 100) < 1 && rested.fit > rested.tired + 30, 'an hour at FTP every day is a fitness of 100; two weeks off leaves you fresh');
assert(fitness([ride('2026-10-28T12:00:00', 99, { source: 'Simulator (manual)' })], 200, now).pop().fit === 0, 'practice adds no fitness');

// ---- how much of the course is done ----
const physics = { massKg: 85, cda: 0.32, airDensity: 1.2, eta: 0.97 }, crrOf = () => 0.005;
let bad = [];
for (const r of sampleRoutes()) {
  const profile = buildProfile(r), type = courseType(r);
  for (const against of type === 'outback' ? [false] : [false, true]) {
    const p = lapPlan({ profile, type, against, physics, watts: 150, crrOf });
    let prev = { progress: 0, climb: 0, effort: 0 }, ok = true;
    for (let i = 0; i <= 200; i++) { const x = p.at(p.len * i / 200); for (const k of ['progress', 'climb', 'effort']) { if (x[k] == null) continue; if (!(x[k] >= prev[k] - 1e-9) || x[k] > 1 + 1e-9) ok = false; } prev = { ...prev, ...x }; }
    const e = p.at(p.len), s = p.at(0);
    if (!ok || Math.abs(e.effort - 1) > 1e-9 || s.effort !== 0 || (e.climb != null && Math.abs(e.climb - 1) > 1e-9)) bad.push(r.id);
  }
}
assert(bad.length === 0, `on every course, both ways, each share only goes up and ends at 100% ${bad}`);
// flat first, the climb at the end
const base = sampleRoutes()[0], road = (...parts) => buildProfile({ ...base, segments: parts.map(([length, gradient]) => ({ ...base.segments[0], length, gradient, curve: 0, curvature: 0 })) });
const plan = (...parts) => lapPlan({ profile: road(...parts), type: 'oneway', physics, watts: 150, crrOf });
const late = plan([5000, 0], [5000, 0.06]), half = late.at(late.len / 2);
assert(half.climb < 0.02 && half.effort > 0.2 && half.effort < 0.4, `with the climb still to come, half the distance is ${Math.round(half.effort * 100)}% of the effort`);
const down = plan([5000, 0], [5000, -0.08]); // coasting home
assert(down.at(down.len / 2).effort > 0.85 && down.flat && down.at(100).climb === null, 'a downhill finish costs almost nothing, and a course with no climbing says so');
console.log(fails ? `\n❌ ${fails} CHECK(S) FAILED` : '\n✅ ALL SUMMARY CHECKS PASSED');
process.exit(fails ? 1 : 0);
