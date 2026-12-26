// Matching rides here to Garmin and Strava activities, on made-up data.
// Run: node scripts/matchtest.mjs
import { parseFeed, matchFeed, gapsOf, stravaUrl } from '../src/game/matching.js';
import { notesRequest, parseNotes } from '../src/cloud/brief.js';
import { ridesToTcx } from '../src/game/tcx.js';

let fails = 0;
const assert = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) fails++; };
const act = (id, start, minutes, o = {}) => ({ ids: ['strava:' + id], start, minutes, kind: 'ride', type: 'VirtualRide', km: 20, avg_hr: 140, max_hr: 170, sources: ['Strava'], ...o });
let n = 0;
const ride = (start, mins, o = {}) => ({ id: 'a' + ++n, routeId: 'r', routeName: 'Loop', source: 'Bike', durationS: mins * 60, distanceM: mins * 500, avgPower: 150, date: new Date(Date.parse(start) + mins * 60000).toISOString(), ...o });
const feed = (...a) => parseFeed({ activities: a });
const show = (gs) => gs.map((g) => `${g.act.ids[0]}:${g.rides.map((r) => r.id)}|${g.maybe.map((r) => r.id)}`).join(' ');

// three rides inside one 70 minute recording
let R = [ride('2026-11-01T10:02:00Z', 20), ride('2026-11-01T10:25:00Z', 15), ride('2026-11-01T10:44:00Z', 25)];
let g = matchFeed(R, feed(act(1, '2026-11-01T10:00:00Z', 70)));
assert(g.length === 1 && g[0].rides.length === 3 && !g[0].maybe.length, `three rides, one activity (${show(g)})`);
const gap = gapsOf(g[0]);
assert(gap.breaks.join() === '180,240' && gap.ridden === 3600 && gap.other === 180, `breaks and unexplained time (${gap.breaks} / ${gap.other})`);
// one ride, two activities
g = matchFeed([ride('2026-11-01T10:00:00Z', 60)], feed(act(1, '2026-11-01T10:00:00Z', 28), act(2, '2026-11-01T10:31:00Z', 29)));
assert(g.length === 2 && g.every((x) => x.rides.length === 1), `one ride split in two (${show(g)})`);
// clocks apart, midnight, a time zone written another way
assert(matchFeed([ride('2026-11-01T10:04:00Z', 30)], feed(act(1, '2026-11-01T10:00:00Z', 31)))[0]?.rides.length === 1, 'clocks four minutes apart');
assert(matchFeed([ride('2026-11-01T23:40:00Z', 40)], feed(act(1, '2026-11-01T23:39:00Z', 42)))[0]?.rides.length === 1, 'a ride across midnight');
assert(matchFeed([ride('2026-11-01T10:00:00Z', 40)], feed(act(1, '2026-11-01T19:00:00+09:00', 41)))[0]?.rides.length === 1, 'another time zone');
// doubtful, unrelated, outdoors, practice
g = matchFeed([ride('2026-11-01T10:20:00Z', 40)], feed(act(1, '2026-11-01T10:00:00Z', 40)));
assert(g[0].maybe.length === 1 && !g[0].rides.length, 'half overlapping: asked, not linked');
assert(matchFeed([ride('2026-11-01T10:00:00Z', 40)], feed(act(1, '2026-11-01T10:00:00Z', 41, { kind: 'other', type: 'Workout' })))[0].maybe.length === 1, 'the watch called it something else: asked');
assert(!matchFeed([ride('2026-11-01T12:00:00Z', 40)], feed(act(1, '2026-11-01T10:00:00Z', 60))).length, 'two hours later: not related');
assert(!matchFeed([ride('2026-11-01T10:00:00Z', 40, { source: 'Simulator (manual)' })], feed(act(1, '2026-11-01T10:00:00Z', 41))).length, 'practice never matches');
// the reader's answer wins
const r1 = ride('2026-11-01T10:00:00Z', 40, { notLinked: ['strava:1'] }), r2 = ride('2026-11-01T10:20:00Z', 40, { linked: ['strava:1'] });
g = matchFeed([r1, r2], feed(act(1, '2026-11-01T10:00:00Z', 40)));
assert(g[0].rides.map((r) => r.id).join() === r2.id && !g[0].maybe.length, 'your own answer beats the clock');
// outside data
assert(parseFeed(null).length === 0 && feed({ ids: ['javascript:1'], start: '2026-11-01T10:00:00Z', minutes: 5, kind: 'ride' }, act(1, 'x', 5), act(2, '2026-11-01T10:00:00Z', 1e9), act(3, '2026-11-01T10:00:00Z', 5, { kind: 'run' })).length === 0, 'nonsense in the file is dropped');
assert(stravaUrl({ ids: ['garmin:5', 'strava:77'] }) === 'https://www.strava.com/activities/77' && stravaUrl({ ids: ['strava:x-1'] }) === null, 'links only to a plain number');

// the description channel
const state = { players: [{ id: 'p', ftpW: 200 }], activePlayerId: 'p', activities: R, feed: feed(act(1, '2026-11-01T10:00:00Z', 70)) }, now = Date.parse('2026-11-02T00:00:00Z');
const q = notesRequest(state, now);
assert(q.activities.length === 1 && q.activities[0].rides.length === 3 && q.activities[0].breaksS.length === 2, 'one question for one activity');
const p = parseNotes({ notes: [{ activityId: 'strava:1', title: 'Three loops', text: 'x' }, { activityId: 'strava:1', title: 'again' }, { activityId: 'strava:9', title: 'no' }], matches: [{ rideId: R[0].id, activityId: 'strava:1', same: false }] }, state);
assert(p.notes.length === 1 && p.notes[0].rideId === R[0].id && p.matches.length === 0, 'a reply can only answer what was asked');
assert(!notesRequest({ ...state, activities: [{ ...R[0], note: { activityId: 'strava:1' } }, R[1], R[2]] }, now).activities.length, 'not asked twice');

// one file for several rides
const S = (d) => [0, 60, 120].map((t) => ({ t, d: t * 5, s: 5, p: 150 }));
const two = [ride('2026-11-01T10:00:00Z', 2, { samples: S(), distanceM: 600 }), ride('2026-11-01T10:10:00Z', 2, { samples: S(), distanceM: 600 })];
const x = ridesToTcx(two.map((r) => ({ ride: r, profile: null }))), d = [...x.matchAll(/<Trackpoint>[\s\S]*?<DistanceMeters>([\d.]+)/g)].map((m) => +m[1]);
assert((x.match(/<Activity /g) || []).length === 1 && (x.match(/<Lap /g) || []).length === 2 && d.join() === '0,300,600,600,900,1200' && x.includes('10:10:00.000Z'), `two rides in one file, distance carries on, break kept (${d})`);

console.log(`\n${fails === 0 ? '✅ ALL MATCHING CHECKS PASSED' : '❌ ' + fails + ' MATCHING CHECK(S) FAILED'}`);
process.exit(fails === 0 ? 0 : 1);
