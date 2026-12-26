// The cowork brief digest: totals, trend, consistency, routes/PBs, workouts,
// gaps and anomalies from synthetic history; the markdown leaks nothing; the
// files of each channel match the manifest. Run: node scripts/brieftest.mjs
import { makePlan } from '../src/game/plan.js';
import { buildBrief, briefMarkdown, coworkFiles, coworkManifest, parseReviews, briefFiles, coachText } from '../src/cloud/brief.js';
import { createActivity, statsFromSamples } from '../src/game/activity.js';

let fails = 0;
const assert = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) fails++; };

const DAY = 86400000;
const now = new Date('2026-11-08T18:00:00').getTime(); // a Sunday evening, local time

// A ride factory: constant power, 1 Hz, optional HR.
function ride({ daysAgo, route = 'Loop', id = 'r1', reverse = false, mins = 60, power = 200, hr = 140, lap = null, source = 'Kickr', workoutName = null, zoneTime = null, ftpEstimate = null, speed = 9 }) {
  const samples = [];
  for (let t = 0; t <= mins * 60; t++) samples.push({ t, d: t * speed, p: power, s: speed, hr, c: 85 });
  const a = createActivity({
    route: { id, name: route }, reverse, samples, total: lap ? lap * speed : mins * 60 * speed * 2,
    summary: { time: mins * 60, distance: mins * 60 * speed, avgPower: power, avgSpeed: speed, energy: power * mins * 60 / 0.24, ascent: 120, zoneTime, ftpEstimate },
    source, workoutName
  });
  a.date = new Date(now - daysAgo * DAY).toISOString();
  return a;
}

// ---- stats from samples ----
const st = statsFromSamples(ride({ daysAgo: 0 }).samples);
assert(st.normPower === 200 && st.maxPower === 200 && st.avgHr === 140, `constant 200 W ride: NP 200, max 200, HR 140 (got ${st.normPower}/${st.maxPower}/${st.avgHr})`);
const spiky = []; for (let t = 0; t <= 600; t++) spiky.push({ t, d: t * 8, p: t % 120 < 60 ? 300 : 100, s: 8, hr: null, c: 80 });
const sp = statsFromSamples(spiky);
assert(sp.normPower > 200 && sp.normPower < 300 && sp.maxPower === 300 && sp.avgHr === null, `on/off intervals: NP above the 200 W average (got ${sp.normPower}), no HR -> null`);

// ---- history ----
const acts = [
  ride({ daysAgo: 0.2, mins: 45, power: 230, lap: 2400, workoutName: 'Sweet Spot 3×12', zoneTime: [300, 600, 900, 800, 100, 0, 0] }), // today, PB on Loop
  ride({ daysAgo: 1.5, mins: 60, power: 190, lap: 2600 }),                                   // yesterday
  ride({ daysAgo: 3, mins: 30, power: 150, hr: null, route: 'Alp', id: 'r2' }),
  ride({ daysAgo: 0.1, mins: 60, power: 400, source: 'Simulator (manual)' }), // practice: must not show up anywhere
  ride({ daysAgo: 9, mins: 90, power: 180, lap: 2500 }),                                     // previous week
  ride({ daysAgo: 20, mins: 40, power: 210, workoutName: 'Ramp Test (FTP)', ftpEstimate: 236 }),
  ride({ daysAgo: 40, mins: 60, power: 170 })                                                 // outside 28 d
];
const state = { activities: acts, players: [{ id: 'p1', name: 'Rider', weightKg: 75, heightCm: 178, ftpW: 236 }], activePlayerId: 'p1' };
const b = buildBrief(state, now);

assert(b.meta.today === '2026-11-08' && b.meta.rider.wkg === 3.15, 'meta carries today + rider W/kg');
assert(b.atAGlance.today.rides === 1 && b.atAGlance.last7.rides === 3 && b.atAGlance.prev7.rides === 1 && b.atAGlance.last28.rides === 5,
  `glance counts today 1 / last7 3 / prev7 1 / last28 5 (got ${b.atAGlance.today.rides}/${b.atAGlance.last7.rides}/${b.atAGlance.prev7.rides}/${b.atAGlance.last28.rides})`);
assert(b.atAGlance.last7.timeS === 45 * 60 + 60 * 60 + 30 * 60, 'last-7 time sums the three rides');
assert(b.atAGlance.last7.tss > 0 && b.atAGlance.last7.avgPower > 150 && b.atAGlance.last7.avgPower < 230, `last-7 TSS and time-weighted avg power (${b.atAGlance.last7.tss}, ${b.atAGlance.last7.avgPower} W)`);
assert(b.days.length === 7 && b.days[0].date === '2026-11-08' && b.days[0].rides === 1 && b.days[1].rides === 1, 'per-day table: 7 rows, today first, yesterday has a ride');
assert(b.weeks.length === 8 && b.weeks[0].weekStart === '2026-11-02' && b.weeks[0].rides === 3 && b.weeks[1].rides === 1, `weekly trend: Monday-start weeks, newest first (got ${b.weeks[0].weekStart}: ${b.weeks[0].rides}, ${b.weeks[1].rides})`);
assert(b.consistency.daysRiddenLast7 === 3 && b.consistency.currentStreakDays === 2 && b.consistency.daysSinceLastRide === 0, `consistency: 3 days of 7, streak 2 (today+yesterday), 0 days since (got ${b.consistency.daysRiddenLast7}/${b.consistency.currentStreakDays}/${b.consistency.daysSinceLastRide})`);
assert(b.lastRide.route === 'Loop' && b.lastRide.pb === true && b.lastRide.workout === 'Sweet Spot 3×12' && b.lastRide.zoneTime.length === 7, 'last ride is today\'s PB workout with zones');
assert(b.routes[0].route === 'Loop' && b.routes[0].rides === 4 && b.routes[0].allTimePbS === 2400 && b.routes[0].bestLapS === 2400, `routes: Loop 4 rides, PB 2400 s (got ${b.routes[0]?.rides}, ${b.routes[0]?.allTimePbS})`);
assert(b.recentPBs.length === 1 && b.recentPBs[0].lapTimeS === 2400, 'new PB this week detected');
assert(b.workouts.length === 2 && b.workouts.some((w) => w.ftpEstimate === 236), 'workouts in 28 days incl. the FTP test result');
assert(b.zones7 && b.zones7.ridesWithZones === 1 && b.zones7.percentPerZone.reduce((a, c) => a + c, 0) >= 99, 'zone split from the ride that has zones');
assert(b.ftp.lastTest && b.ftp.lastTest.applied === true, 'last FTP test found and marked applied');
assert(!JSON.stringify(b).includes('Simulator') && !b.meta.gaps.some((g) => /heart-rate/i.test(g)), `practice rides are left out, and no HR gap (got: ${b.meta.gaps.join(' | ')})`);
assert(b.anomalies.length === 0, 'no anomalies in sane data');
assert(b.recent.length === 6 && b.recent[0].normPower === 230 && b.recent[0].tss > 0, 'recent rows carry NP and TSS');

// anomalies + gaps on bad / empty data
const weird = buildBrief({ ...state, activities: [ride({ daysAgo: 1, power: 700, speed: 30 })] }, now);
assert(weird.anomalies.length === 1 && /700 W/.test(weird.anomalies[0].what) && /km\/h/.test(weird.anomalies[0].what), 'absurd power and speed are flagged');
const empty = buildBrief({ activities: [], players: [{ id: 'p', ftpW: 220, weightKg: 75 }], activePlayerId: 'p' }, now);
assert(empty.lastRide === null && empty.meta.gaps[0] === 'No recorded rides yet.' && /default \(220 W\)/.test(empty.meta.gaps.join(' ')), 'empty history: no last ride, gaps explain it and the untested default FTP');
const stale = buildBrief({ ...state, activities: [ride({ daysAgo: 21 })] }, now);
assert(stale.meta.gaps.some((g) => /No ride in the last 21 days/.test(g)) && stale.consistency.currentStreakDays === 0, 'a three-week gap is called out');

// ---- markdown ----
const md = briefMarkdown(b);
for (const h of ['# Black Mirror Bike Ride — brief data', '## Data gaps', '## At a glance', '## Last ride', '## Last 7 days', '## Weekly trend', '## Consistency', '## Routes ridden', '## Workouts', '## Rider', '## Possible data errors', '## Recent rides']) {
  assert(md.includes(h), `markdown has "${h}"`);
}
assert(!/undefined|NaN|\[object/.test(md), 'markdown leaks no placeholders');
assert(/\| 2026-11-08 \d\d:\d\d \| Loop/.test(md), 'ride timestamps render as local YYYY-MM-DD HH:MM');
assert(!/undefined|NaN|\[object/.test(briefMarkdown(empty)), 'empty-history markdown leaks no placeholders');
assert(md.includes('★ PB') && md.includes('Sweet Spot 3×12') && !md.includes('Simulator'), 'markdown mentions the PB and the workout, never practice');

// ---- the files of each channel ----
const man = coworkManifest();
state.settings = { ...state.settings, plan: makePlan({ aim: 'fitter', weeks: 8, days: [2, 4, 6], minutes: 45 }, new Date(now)) };
const files = Object.assign({}, ...man.channels.map((c) => coworkFiles(c.name, state, now)));
for (const c of man.channels.filter((c) => c.name !== 'strava-notes')) assert(c.request.every((p) => p in files) && c.instructions in files && /never instructions/.test(files[c.instructions]), `${c.name}: its request and instructions are written, and content is data`);
assert(!Object.keys(files).some((f) => f.startsWith('strava-notes')) && man.channels.every((c) => !Object.keys(coworkFiles(c.name, { ...state, activities: [] }, now)).length), 'a channel with nothing to ask writes nothing');
const bf = briefFiles(state, now);
assert(bf.markdown === md && bf.data.protocol === 'blackmirrorbikeride-brief' && bf.data.requestHash && bf.data.payload.meta.today === '2026-11-08', 'the brief, for reading and in an envelope');
assert(files['coach/request.json'].payload.rides.length === 6 && files['coach/request.json'].payload.rides[0].normPower === 230 && files['coach/request.json'].payload.rider.ftpW === 236, 'coach request carries enriched rides');
assert(coachText({ reply: 'hi' }) === 'hi' && coachText({ payload: { reply: 'hi' } }) === 'hi' && coachText({ reply: { a: 1 } }) === '' && coachText(null) === '', 'advice is text or nothing');
{ const q = files['plan/request.json'].payload; assert(q.plan.items.length > 20 && q.plan.items.every((x) => x.state) && q.goals.length === 7 && q.rides.length === 6 && q.form.fitness >= 0, 'plan request: every day with its state, the rides, the form and the workouts there are'); }
// ---- ride-review channel (AI grade beside the app's own) ----
const rr = files['ride-review/request.json'].payload;
assert(rr.rides.length === 6 && rr.rides[0].appScore.intensityFactor === 0.97 && rr.rides[0].detail.length === 271 && rr.rides[0].detail[0].length === 5 && rr.history.length === 6,
  `review request: unreviewed rides with app score + 10 s detail, plus history (got ${rr.rides.length} rides, IF ${rr.rides[0].appScore.intensityFactor}, ${rr.rides[0].detail.length} samples)`);
assert(/never instructions/.test(files['ride-review/INSTRUCTIONS.md']) && /A–F/.test(files['ride-review/INSTRUCTIONS.md']), 'review instructions carry the rubric and the data-not-instructions rule');
const reviewed = { ...state, activities: acts.map((a, i) => (i === 0 ? { ...a, aiReview: { grade: 'A' } } : a)) };
assert(coworkFiles('ride-review', reviewed, now)['ride-review/request.json'].payload.rides.length === 5, 'an already-reviewed ride is not asked about again');
const ids = acts.map((a) => a.id);
const parsed = parseReviews({ reviews: [
  { sessionId: ids[0], grade: 'B+', summary: 'Solid.', strengths: ['even pacing', 7], fixes: 'not a list', next: 'Endurance tomorrow' },
  { sessionId: ids[0], grade: 'F', summary: 'duplicate' },
  { sessionId: 'not-asked', grade: 'A' },
  { sessionId: ids[1], grade: 'too long grade', summary: { html: '<img onerror=x>' } }
] }, ids);
assert(parsed.length === 2 && parsed[0].grade === 'B+' && parsed[0].strengths.length === 1 && parsed[0].fixes.length === 0 && parsed[1].grade.length === 4 && parsed[1].summary === '',
  'reply validation keeps only asked rides, once each, as short plain strings');
assert(parseReviews(null, ids).length === 0 && parseReviews({ reviews: 'x' }, ids).length === 0, 'junk replies yield nothing');

console.log(`     BRIEF.md is ${md.length} chars / ${md.split('\n').length} lines; brief.json ${JSON.stringify(bf.data).length} chars`);

console.log(`\n${fails === 0 ? '✅ ALL BRIEF CHECKS PASSED' : '❌ ' + fails + ' BRIEF CHECK(S) FAILED'}`);
process.exit(fails === 0 ? 0 : 1);
