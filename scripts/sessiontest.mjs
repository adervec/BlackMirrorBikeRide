// Drives the Session class headlessly (stub world/minimap/hud) to verify ride
// recording, preview, replay and ghost logic without WebGL. Run: node scripts/sessiontest.mjs
import { Session } from '../src/game/session.js';
import { sampleRoutes } from '../src/routes/sampleRoutes.js';
import { defaultPlayer } from '../src/profile/player.js';
import { defaultBike } from '../src/profile/garage.js';
import { defaultRider } from '../src/profile/customize.js';
import { courseType, lapLength } from '../src/routes/course.js';
import { buildProfile } from '../src/routes/virtualRoute.js';
import { nextBend } from '../src/game/bends.js';
import { activityToTcx } from '../src/game/tcx.js';
import { ghostFromHistory, repairLapDistance, lapTable } from '../src/game/activity.js';

let fails = 0;
const assert = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) fails++; };

const stubWorld = () => ({ hidden: false, build() {}, setHideAvatar(v) { this.hidden = v; }, update() {}, setCameraMode() {}, cycleCamera() {}, resize() {}, dispose() {} });
const stubMap = () => ({ setProfile() {}, render() {} });
const stubHud = () => ({ render() {} });
const baseSettings = { previewSpeedMs: 100, replaySpeedMul: 5, ghost: { enabled: true } };

const route = sampleRoutes()[0];
const player = defaultPlayer(), bike = defaultBike(), rider = defaultRider();
const common = (extra) => ({ route, reverse: false, player, bike, rider, decals: [], world: stubWorld(), minimap: stubMap(), hud: stubHud(), settings: baseSettings, ...extra });

const drive = (sess, steps, dt = 0.1) => { for (let i = 0; i < steps && !sess.finished; i++) sess._tick(dt); };

// ---- RIDE: records an activity, shows avatar ----
let recorded = null, ended = null;
const sensors = { power: 600, cadence: 85, heartRate: 150, simulatorActive: false, powerSource: 'Bike', stopSimulator() {} };
const ride = new Session(common({ mode: 'ride', laps: 1, sensors, onRecord: (a) => { recorded = a; }, onEnd: (s) => { ended = s; } }));
assert(ride.world.hidden === false, 'ride mode shows the avatar');
drive(ride, 8000);                              // 3 km each way
assert(ride.finished, 'ride completes the route');
assert(ended && ended.distance > 5900, 'a set number of laps ends the ride after the full there-and-back');
assert(recorded && recorded.samples.length > 5, 'ride recorded ~1 Hz samples');
assert(recorded.lapTimeS != null && recorded.lapTimeS > 0, 'recorded activity has a lap time');
console.log(`     recorded: ${recorded.samples.length} samples, lap ${recorded.lapTimeS.toFixed(1)} s, ${(recorded.distanceM/1000).toFixed(2)} km`);

// ---- PREVIEW: hides avatar, auto-advances, no recording ----
let prevRecorded = false;
const preview = new Session(common({ mode: 'preview', sensors: { power: 0, stopSimulator() {} }, onRecord: () => { prevRecorded = true; } }));
assert(preview.world.hidden === true, 'preview mode hides the avatar');
drive(preview, 50);
assert(preview.distance > 100, 'preview auto-advances along the route');
assert(Math.abs(preview.curSpeed - preview.previewSpeed) < 1e-6, 'preview speed = configured preview speed');
preview.stop();
assert(prevRecorded === false, 'preview does NOT record an activity');

// ---- REPLAY: plays the recorded ride back ----
const replay = new Session(common({ mode: 'replay', replayActivity: recorded, ghost: null, sensors: { stopSimulator() {} } }));
const d0 = replay.distance;
drive(replay, 40);
assert(replay.distance > d0, 'replay advances distance from recorded samples');
assert(replay.curSpeed >= 0, 'replay produces a speed from samples');

// ---- a ride on a made-up course ----
const seg = (o) => ({ surface: 'asphalt', biome: 'farmland', gradient: 0, length: 100, turn: 0, ...o });
const circle = { id: 'circle', name: 'Circle', segments: Array.from({ length: 20 }, () => seg({ length: 50, turn: 18 })) };      // 1 km, closes
const line = { id: 'line', name: 'Line', segments: [seg({ length: 500 }), seg({ length: 500, gradient: 0.05 })] };
const bike2 = (o = {}) => ({ power: 200, cadence: 85, heartRate: 140, simulatorActive: false, powerSource: 'Bike', stopSimulator() {}, ...o });
const go = (r, o = {}) => { let act = null; const cues = [];
  const x = new Session(common({ route: r, mode: 'ride', sensors: o.sensors || bike2(), onRecord: (a) => { act = a; }, onCue: (k, v) => cues.push([k, v]), ...o, settings: { ...baseSettings, ...o.settings } }));
  return { x, cues, act: () => act }; };
const until = (x, f, max = 40000) => { let i = 0; while (!f(x) && !x.finished && i++ < max) x._tick(0.05); return i < max; };

assert(courseType(circle) === 'loop' && Math.abs(lapLength(circle) - 1000) < 1e-6, 'a course whose ends meet is a loop; a lap is once round');
assert(courseType(line) === 'outback' && Math.abs(lapLength(line) - 2000) < 1e-6, 'other courses are out and back; a lap is both ways');
assert(courseType({ ...line, course: 'oneway' }) === 'oneway', 'a saved type wins');

{ // five laps, stopped just after the line
  const r = go(circle); until(r.x, (x) => x.distance > 5010); r.x.stop();
  const a = r.act();
  assert(a && a.laps.length === 5 && a.laps.every((l) => l.ok), `five laps saved (${a?.laps.length})`);
  assert(Math.abs(a.distanceM - 5010) < 3, `the whole distance is saved (${a.distanceM.toFixed(0)} m)`);
  assert(a.lapTimeS === Math.min(...a.laps.map((l) => l.t1 - l.t0)) && a.lapTimeS < a.laps[0].t1, 'the best lap counts, not only the first');
  assert(a.samples.every((p, i) => !i || p.d >= a.samples[i - 1].d), 'recorded distance never goes backwards');
  assert(r.cues.filter(([k]) => k === 'lap').length === 5, 'a lap message at every line');
  const tcx = activityToTcx(a, buildProfile(circle));
  assert((tcx.match(/<Lap /g) || []).length === 6, 'the exported file has five laps and the bit after');
  const rows = lapTable(a.laps, a.samples);
  assert(rows.length === 5 && rows.every((q) => Math.abs(q.power - 200) < 2 && Math.abs(q.distance - 1000) < 0.5), 'lap table: watts and distance per lap');
  const rp = new Session(common({ route: circle, mode: 'replay', replayActivity: a, sensors: { stopSimulator() {} } }));
  let bad = 0, prev = rp.pos;
  for (let i = 0; i < 4000 && !rp.finished; i++) { rp._tick(0.02); const j = Math.abs(rp.pos - prev); if (Math.min(j, 1000 - j) > 25 || rp.dir !== 1) bad++; prev = rp.pos; }
  assert(!bad, 'a replay goes round and round without jumping');
}
{ // there and back, with a climb out: ascent equals descent, and the road eases before the turn
  const r = go(line); let turnV = null, yaw = 0;
  until(r.x, (x) => { if (x.dir < 0 && turnV == null) turnV = x.speed; yaw = Math.max(yaw, x.yaw); return x.doneLaps() === 1; });
  assert(turnV < 2.7, `slows for the turn (${turnV?.toFixed(1)} m/s)`);
  assert(Math.abs(yaw - Math.PI) < 1e-6 && r.x.dir === 1, 'swings right round and is facing out again');
  assert(Math.abs(r.x.ascent - 25) < 0.5 && Math.abs(r.x.descent - 25) < 0.5, `climbing counted once (${r.x.ascent.toFixed(1)} up, ${r.x.descent.toFixed(1)} down)`);
  assert(r.x.laps[0].ok && Math.abs(r.x.laps[0].d1 - 2000) < 0.5, 'one lap there and back');
}
{ // one way: stops at the end, then rides back if asked
  let ended2 = 0; const r = go({ ...line, course: 'oneway' }, { onEndOfRoad: () => ended2++ });
  until(r.x, (x) => x.paused); assert(ended2 === 1 && r.x.pos === 1000 && r.x.speed === 0, 'a one-way course stops at its end');
  r.x.rideBack(); until(r.x, (x) => x.paused);
  assert(r.x.laps.length === 2 && r.x.laps[1].r === true && r.x.laps[1].ok, 'riding back is a lap in the other direction');
  assert(Math.abs(r.x.distance - 2000) < 1, 'both ways are in the total');
}
{ // U-turns
  const r = go(circle); until(r.x, (x) => x.distance > 300); const before = r.x.distance; r.x.uTurn(); until(r.x, (x) => x.dir < 0);
  assert(r.x.distance >= before, 'distance keeps counting through a U-turn');
  until(r.x, (x) => x.laps.length === 1);
  assert(!r.x.laps[0].ok && r.x.doneLaps() === 0 && r.x.distance < 700, 'a turned lap does not count');
  until(r.x, (x) => x.laps.length === 2);
  assert(r.x.laps[1].ok && r.x.laps[1].r === true, 'the next lap counts, in the other direction');
  r.x.stop(); assert(r.act().lapTimeS == null, 'and it is no best time for the direction the ride started in');
  const q = go(circle); until(q.x, (x) => x.pos > 998); q.x.uTurn(); until(q.x, (x) => x.distance > 1200); q.x.uTurn(); until(q.x, (x) => x.distance > 2600);
  assert(q.x.laps.every((l) => !l.ok || Math.abs(l.d1 - l.d0 - 1000) < 1), 'turning right on the line makes no false lap');
}
{ // stopping
  const hill = (g) => ({ id: 'h' + g, name: 'H', course: 'oneway', segments: [seg({ length: 6000, gradient: g })] });
  const test = (g, v, stopMode, o = {}) => { const sensors = bike2(o); const r = go(hill(g), { sensors, settings: { stopMode } }); r.x.speed = v; sensors.power = 0; sensors.cadence = 0; let time = 0;
    while (r.x.speed > 0.05 && time < 60) { r.x._tick(0.05); time += 0.05; } return time; };
  assert(test(0, 9, 'coast') > 40, 'coasting on the flat rolls on and on');
  const flat = test(0, 9, 'stop'); assert(flat > 4 && flat < 11, `"stop with me" brakes on the flat (${flat.toFixed(0)} s)`);
  assert(test(0.05, 5, 'stop') < 8, 'and uphill'); assert(test(0.004, 1.4, 'stop') < 5, 'and at walking pace');
  assert(test(-0.08, 19, 'stop') >= 60, 'but keeps flying down a steep hill'); 
  assert(test(0, 9, 'stop', { lost: true }) > 40, 'a lost sensor coasts, it does not brake');
  const s2 = bike2(); const r = go(hill(-0.12), { sensors: s2 }); r.x.speed = 19; r.x.hardStop(); let time = 0;
  while (r.x.speed > 0 && time < 20) { r.x._tick(0.05); time += 0.05; }
  assert(time < 5, `a hard stop at 70 km/h downhill takes ${time.toFixed(1)} s`);
  for (let i = 0; i < 100; i++) r.x._tick(0.05); assert(r.x.speed === 0, 'and holds, even if the feet never stopped');
  s2.power = 0; s2.cadence = 0; r.x._tick(0.05); s2.power = 150; s2.cadence = 80; for (let i = 0; i < 40; i++) r.x._tick(0.05);
  assert(r.x.speed > 1, 'pedalling again sets off');
}
{ // ghosts
  const day = 86400000, now = new Date(2026, 5, 15, 12).getTime();
  const ride = (id, ago, lap, o = {}) => ({ id, routeId: 'circle', reverse: false, date: new Date(now - ago * day).toISOString(), total: 1000, lapLen: 1000, lapTimeS: lap, source: 'Bike',
    samples: [{ t: 0, d: 0 }, { t: lap, d: 1000 }], laps: [{ t0: 0, t1: lap, d0: 0, d1: 1000, r: false, ok: true }], ...o });
  const acts = [ride('new', 2, 130), ride('in90', 90, 110), ride('out90', 91, 100), ride('old', 400, 90), ride('sim', 1, 50, { source: 'Simulator (manual)' }), ride('v2', 1, 60, { routeV: 2 })];
  const pick = (k, list = acts) => ghostFromHistory(list, k, 'circle', false, { len: 1000, v: 1 }, now);
  assert(pick('all').id === 'old', 'all-time best ghost, never the simulator or another version of the course');
  assert(pick('d90').id === 'in90', '90-day ghost: day 90 counts, day 91 does not');
  assert(pick('d90', [acts[3]]).kind === 'all', 'with nothing in 90 days it falls back, and says so');
  assert(pick('last').id === 'new' && pick('year').id === 'out90', 'last ride and best this year');
  assert(ghostFromHistory(acts, 'all', 'circle', true, { len: 1000, v: 1 }, now) === null, 'none for a direction never ridden');
  const r = go(circle, { ghosts: [{ ...pick('all'), want: 'all' }], ghostKinds: ['all', 'prevLap'] });
  until(r.x, (x) => x.distance > 500);
  assert(r.x.ghostMarks.length === 1, 'no previous-lap ghost on lap 1');
  until(r.x, (x) => x.distance > 1500); const m = Object.fromEntries(r.x.ghostMarks.map((g) => [g.kind, g]));
  const lapT = r.x.time - r.x.lap.t0;
  assert(m.prevLap && Math.abs(m.all.delta - (lapT - 45)) < 0.6, `ghosts restart at the lap line (${m.all?.delta?.toFixed(1)} s behind)`);
}
{ // rides saved before laps were kept
  const raw = []; let t2 = 0; for (let lap = 0; lap < 3; lap++) for (let d = 3; d < 1000; d += 10) raw.push({ t: (t2 += 1), d, p: 200, s: 10, hr: null, c: 90 });
  raw.push({ t: ++t2, d: 5 });
  const fixed = repairLapDistance({ id: 'x', routeId: 'circle', reverse: false, total: 1000, durationS: t2, distanceM: 5, samples: raw, lapTimeS: 100 });
  assert(Math.abs(fixed.distanceM - 3005) < 1e-6 && fixed.laps.length === 3, `an old looped ride gets its distance back (${fixed.distanceM} m, ${fixed.laps.length} laps)`);
  const plain = { total: 1000, samples: [{ t: 0, d: 0 }, { t: 1, d: 5 }, { t: 2, d: 9 }] };
  assert(repairLapDistance(plain) === plain && repairLapDistance(fixed) === fixed, 'rides with nothing wrong are left alone');
}
{ // turn messages
  const p = buildProfile(circle); let n = 0; for (let d = 0; d < 1000; d += 5) for (const dir of [1, -1]) if (nextBend(p, d, dir, true)) n++;
  assert(n === 0, 'a steady circle never says "bear right"');
  const straight = buildProfile({ segments: [seg({ length: 2000 })] }); assert(!nextBend(straight, 100, 1), 'nor does a straight');
  const bend = buildProfile({ segments: [seg({ length: 600 }), seg({ length: 80, turn: 70 }), seg({ length: 600 })] });
  let runs = 0, was = false, dists = []; for (let d = 0; d < 1200; d += 5) { const b = nextBend(bend, d, 1); if (b && !was) runs++; if (b) dists.push([d + b.dist, b.right]); was = !!b; }
  assert(runs === 1 && dists.every(([at, right]) => right && Math.abs(at - 600) < 30), 'one real bend: one message, counting down to its start');
  const back = nextBend(bend, 900, -1); assert(back && !back.right, 'ridden the other way the same bend goes left');
}

console.log(`\n${fails === 0 ? '✅ ALL SESSION CHECKS PASSED' : '❌ ' + fails + ' SESSION CHECK(S) FAILED'}`);
process.exit(fails === 0 ? 0 : 1);
