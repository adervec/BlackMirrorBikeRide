// Ideal distance: how far the same watts, second by second, would have carried
// you on a freshly waxed aero road bike, on a flat smooth course with no wind.
//
// Nobody can know your exact drag on a bike you are not riding, so the ride is
// run many times over believable values and the middle 90% is the range. Every
// ride uses the same set of values: rides compare fairly even when their ranges
// overlap. Raise IDEAL_V when a number here changes; all rides are redone then.
import { computeFrontalArea } from '../profile/player.js';

export const IDEAL_V = 1;
const G = 9.80665, AIR = 1.225;       // sea level, 15 C
// low, most likely, high
const RANGE = {
  cda: [0.21, 0.24, 0.27],            // m2, for the reference rider below; by far the biggest unknown
  crr: [0.0022, 0.0028, 0.0035],      // good race tyres
  eta: [0.970, 0.980, 0.987],         // waxed chain
  bike: [7.0, 7.6, 8.2]               // kg
};
const REF = computeFrontalArea({ heightCm: 178, weightKg: 75 });

const triangle = ([a, c, b], u) => { const f = (c - a) / (b - a); return u < f ? a + Math.sqrt(u * (b - a) * (c - a)) : b - Math.sqrt((1 - u) * (b - a) * (b - c)); };
// Evenly spread "random" numbers that are the same every time.
const halton = (i, base) => { let f = 1, r = 0; while (i > 0) { f /= base; r += f * (i % base); i = Math.floor(i / base); } return r; };
const CENTRE = Object.fromEntries(Object.entries(RANGE).map(([k, v]) => [k, v[1]]));
const TRIALS = Array.from({ length: 64 }, (_, i) => ({
  cda: triangle(RANGE.cda, halton(i + 1, 2)), crr: triangle(RANGE.crr, halton(i + 1, 3)),
  eta: triangle(RANGE.eta, halton(i + 1, 5)), bike: triangle(RANGE.bike, halton(i + 1, 7))
}));

// A flat ride, one step at a time: meter.add(watts, seconds) -> metres so far.
export function idealMeter({ weightKg, heightCm }, v = CENTRE) {
  const area = computeFrontalArea({ weightKg, heightCm }) / REF;
  const m = weightKg + v.bike, drag = 0.5 * AIR * v.cda * area, roll = v.crr * m * G, inertia = (m + 1.0) / 2;
  let speed = 0, metres = 0;
  return {
    add(watts, dt) {
      for (let left = Math.min(dt, 60); left > 0; left -= 1) {
        const h = Math.min(1, left), before = speed;
        const energy = inertia * speed * speed + (Math.max(0, watts) * v.eta - (drag * speed * speed + roll) * speed) * h;
        speed = Math.sqrt(Math.max(0, energy) / inertia);
        metres += (before + speed) / 2 * h;
      }
      return metres;
    },
    get metres() { return metres; }
  };
}

// samples [{ t, p }] -> { v, lo, mid, hi, kg, cm }, or null with nothing to go on.
export function idealDistance(samples, { weightKg, heightCm }) {
  if (!samples || samples.length < 2 || !(weightKg > 0) || !(heightCm > 0)) return null;
  const run = (v) => {
    const m = idealMeter({ weightKg, heightCm }, v);
    for (let i = 1; i < samples.length; i++) m.add(((samples[i - 1].p || 0) + (samples[i].p || 0)) / 2, samples[i].t - samples[i - 1].t);
    return m.metres;
  };
  const all = TRIALS.map(run).sort((a, b) => a - b);
  return { v: IDEAL_V, lo: Math.round(all[3]), mid: Math.round(run(CENTRE)), hi: Math.round(all[60]), kg: weightKg, cm: heightCm };
}
