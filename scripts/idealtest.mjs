// Ideal distance, weigh-ins and practice rides. Run: node scripts/idealtest.mjs
import { idealDistance, idealMeter } from '../src/game/ideal.js';
import { parseBody, applyWeighIn, typedWeight, weightOn } from '../src/profile/body.js';
import { Session } from '../src/game/session.js';
import { sampleRoutes } from '../src/routes/sampleRoutes.js';
import { defaultPlayer } from '../src/profile/player.js';
import { defaultBike } from '../src/profile/garage.js';
import { defaultRider } from '../src/profile/customize.js';
let fails = 0;
const assert = (cond, msg) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${msg}`); if (!cond) fails++; };
const me = { weightKg: 75, heightCm: 178 };
const hour = (w) => Array.from({ length: 3601 }, (_, t) => ({ t, p: typeof w === 'function' ? w(t) : w }));
const km = (m) => m / 1000;

const at = (w, who = me) => idealDistance(hour(w), who);
for (const [w, mid, lo, hi] of [[100, 29.2, 28.4, 30.0], [150, 34.0, 33.1, 35.0], [200, 37.8, 36.8, 38.9]]) {
  const r = at(w);
  assert(Math.abs(km(r.mid) - mid) < 0.5 && Math.abs(km(r.lo) - lo) < 0.6 && Math.abs(km(r.hi) - hi) < 0.6, `an hour at ${w} W: ${km(r.mid).toFixed(1)} km (${km(r.lo).toFixed(1)} to ${km(r.hi).toFixed(1)})`);
}
assert(at(150).mid === at(150).mid && at(151).mid > at(150).mid, 'the same ride always gives the same number, and more power goes further');
assert(at(150, { weightKg: 90, heightCm: 190 }).mid < at(150).mid, 'a bigger rider meets more air');
const surge = at((t) => (t % 60 < 30 ? 300 : 0));
assert(surge.mid < at(150).mid && surge.mid > at(150).mid * 0.93, 'the same average in surges goes a little less far');
const coarse = idealMeter(me); for (let i = 0; i < 360; i++) coarse.add(150, 10);
assert(Math.abs(coarse.metres - at(150).mid) < 60, 'recording gaps do not change the answer');
assert(idealDistance([], me) === null && idealDistance(hour(100), { weightKg: 0, heightCm: 178 }) === null, 'nothing to go on gives nothing');
const t0 = performance.now(); idealDistance(Array.from({ length: 6 * 3600 }, (_, t) => ({ t, p: 180 })), me);
assert(performance.now() - t0 < 1500, `a six-hour ride takes ${Math.round(performance.now() - t0)} ms`);

// ---- weigh-ins ----
const body = parseBody({ days: [{ date: '2026-12-20', weight_kg: 74.26, body_fat_pct: 18 }, { date: '2026-12-01', weight_kg: 76 }, { date: '2026-12-21', weight_kg: 7 }, { date: 'x', weight_kg: 75 }, { date: '2026-13-45', weight_kg: 75 }, null, { date: '2026-12-22', weight_kg: '<b>' }] });
assert(body.length === 2 && body[0].date === '2026-12-01' && body[1].kg === 74.3 && body[1].fat === 18, 'only believable weigh-ins are kept, oldest first');
assert(parseBody(null).length === 0 && parseBody({ days: 'no' }).length === 0, 'a broken file gives none');
const p = { ...me, isMe: true };
assert(applyWeighIn(p, body) && p.weightKg === 74.3 && !applyWeighIn(p, body), 'the newest weigh-in sets the weight once');
typedWeight(p, 80);
assert(p.weightKg === 80 && !applyWeighIn(p, body), 'a weight typed since then stays');
assert(applyWeighIn(p, [...body, { date: '2099-01-01', kg: 73 }]) && p.weightKg === 73, 'until a newer weigh-in arrives');
assert(weightOn({ date: '2026-12-03T10:00:00Z' }, p, body).kg === 76 && weightOn({ date: '2026-12-03T10:00:00Z', weightKg: 71 }, p, body).kg === 71 && weightOn({ date: '2024-01-01T10:00:00Z' }, p, body).est, 'past rides: saved weight first, then the nearest weigh-in, then an estimate');

// ---- practice ----
const stub = () => new Proxy({}, { get: () => () => {} });
const make = (sensors, saved = []) => {
  const recorded = [];
  const s = new Session({ route: sampleRoutes()[0], player: defaultPlayer(), bike: defaultBike(), rider: defaultRider(), sensors, world: stub(), minimap: stub(), hud: stub(),
    settings: { autoPause: true, trainerDifficulty: 1, ghost: {} }, mode: 'ride', onRecord: (a) => recorded.push(a), onAutosave: (x) => saved.push(x) });
  return { s, recorded, run: (secs) => { for (let i = 0; i < secs * 10; i++) { s._autoPause(0.1); if (!s.paused) s._tick(0.1); } } };
};
{
  const sensors = { power: 200, cadence: 85, heartRate: null, simulatorActive: true, powerSource: 'Simulator (manual)', stopSimulator() { this.simulatorActive = false; this.powerSource = null; } };
  const saved = [], a = make(sensors, saved); a.run(60);
  assert(a.s.practice && a.s.distance > 100 && !saved.some(Boolean), 'a simulator ride is practice, with no crash copy');
  sensors.simulatorActive = false; sensors.powerSource = 'Bike'; a.s.restart();
  assert(a.s.distance === 0 && !a.s.practice, 'connecting a bike starts a new ride from zero');
  a.run(60); sensors.powerSource = null; sensors.lost = true; sensors.power = 0;
  const before = a.s.distance; a.run(1);
  assert(a.s.distance > before && !a.s.paused, 'a lost bike lets you coast');
  a.run(400);
  assert(a.s.autoPaused, 'and the ride pauses once you have rolled to a stop');
  sensors.powerSource = 'Bike'; sensors.lost = false; sensors.power = 200; a.run(2);
  assert(!a.s.paused, 'it carries on when the bike is back');
  a.s.stop();
  assert(a.recorded.length === 1 && a.recorded[0].source === 'Bike' && a.recorded[0].weightKg === 75 && a.recorded[0].ideal.mid > 0, 'the real ride is saved with its bike, your weight and its ideal distance');
  const b = make({ power: 200, simulatorActive: true, powerSource: 'Simulator (manual)', stopSimulator() { this.simulatorActive = false; } }); b.run(60); b.s.stop();
  assert(b.recorded.length === 0, 'practice is never saved');
}
console.log(fails ? `\n❌ ${fails} CHECK(S) FAILED` : '\n✅ ALL IDEAL DISTANCE CHECKS PASSED');
process.exit(fails ? 1 : 0);
