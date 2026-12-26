// Fits a workout to a course: the hard intervals keep their length, the number
// of repeats and the easy riding change, and each block gets a place on the
// road. Also finds how a workout is built, so it can be stretched or edited.
import { profileAt } from '../routes/virtualRoute.js';
import { lapPos } from '../routes/course.js';
import { detectClimbs } from '../routes/climbs.js';
import { surfaceCrr } from '../physics/surfaces.js';
import { createPhysics, computeCdA, totalMass } from '../physics/engine.js';
import { computeBikeSpec } from '../profile/garage.js';

const top = (s) => (s.lo == null ? 0.65 : Math.max(s.lo, s.hi));
const mean = (s) => (s.lo == null ? 0.65 : (s.lo + s.hi) / 2);
const isHard = (s) => s.lo != null && top(s) >= 0.8;
const seconds = (list) => list.reduce((n, s) => n + s.dur, 0);
const same = (a, b) => ['dur', 'lo', 'hi', 'cadence'].every((k) => (a[k] ?? null) === (b[k] ?? null));

// The run of repeats that covers the most of a workout: { at, size, n }, or null.
export function repeats(steps) {
  let best = null;
  for (let size = 1; size <= steps.length / 2; size++) for (let at = 0; at + size * 2 <= steps.length; at++) {
    let n = 1; while (at + size * (n + 1) <= steps.length && steps.slice(at, at + size).every((s, i) => same(s, steps[at + size * n + i]))) n++;
    if (n > 1 && steps.slice(at, at + size).some(isHard) && (!best || size * n > best.size * best.n)) best = { at, size, n };
  }
  return best;
}

// The steady speed the rider would reach decides how far each block takes them.
// powerAt(t, d) -> watts. Returns the distance at every whole second until `length` or `time` is reached.
function trace({ course, player, bike }, powerAt, { length = Infinity, time = Infinity }) {
  const spec = computeBikeSpec(bike), phys = createPhysics({ massKg: totalMass(player, spec), cda: computeCdA(player, spec), airDensity: course.airDensity || 1.25, drivetrainEfficiency: spec.drivetrainEfficiency });
  const out = [0], { profile, type, total, lapLen } = course;
  for (let t = 0, d = 0, v = 0; d < length && t < Math.min(time, 8 * 3600); t++) {
    const at = lapPos(type, total, type === 'oneway' ? d : d % lapLen), st = profileAt(profile, at.pos), crr = Math.max(0.0015, surfaceCrr(st.surfaceId) + spec.crr - 0.004), w = powerAt(t, d);
    for (let k = 0; k < 4; k++) { v = Math.max(0.6, phys.step(v, w, st.gradient * at.dir, crr, 0.25).v); d += v * 0.25; }
    out.push(d);
  }
  return out;
}
const timeAt = (tr, d) => { let lo = 0, hi = tr.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (tr[m] < d) lo = m; else hi = m; } return tr[hi] <= d ? hi : lo + (d - tr[lo]) / Math.max(0.01, tr[hi] - tr[lo]); };
const distAt = (tr, t) => { const i = Math.min(tr.length - 1, Math.floor(t)), next = tr[Math.min(tr.length - 1, i + 1)]; return tr[i] + (next - tr[i]) * Math.min(1, t - i); };

export function wattsAt(steps, ftp, t) {
  let s = steps[steps.length - 1], f = 1, start = 0;
  for (const x of steps) { if (t < start + x.dur) { s = x; f = (t - start) / x.dur; break; } start += x.dur; }
  return s.lo == null ? 0.65 * ftp : (s.lo + (s.hi - s.lo) * f) * (s.abs ? 1 : ftp);
}
// Gives every step the distance where it ends.
function place(steps, tr) { let t = 0; return steps.map((s) => ({ ...s, to: distAt(tr, t += s.dur) })); }

// Its own length: where the blocks would land, for the picture.
export function byClock(w, on) {
  const tr = trace(on, (t) => wattsAt(w.steps, on.ftp, t), { time: seconds(w.steps) });
  return { steps: place(w.steps, tr), time: seconds(w.steps), length: tr[tr.length - 1] };
}

// The warm-up starts at the start line and the last block ends at the finish.
// Returns { steps, time, length, n } or { bad: 'short' | 'long' | 'test' }: the course is too short or too long.
export function fitCourse(w, on, laps = 1) {
  if (w.test) return { bad: 'test' };
  const length = on.course.lapLen * laps, rep = repeats(w.steps), abs = w.steps.some((s) => s.abs), hard = (s) => (abs ? mean(s) >= 0.8 * on.ftp : isHard(s));
  const before = rep ? w.steps.slice(0, rep.at) : w.steps, unit = rep ? w.steps.slice(rep.at, rep.at + rep.size) : [], after = rep ? w.steps.slice(rep.at + rep.size * rep.n) : [];
  const make = (n, k) => [...before, ...Array.from({ length: n }, () => unit).flat(), ...after].map((s) => (hard(s) ? { ...s } : { ...s, dur: s.dur * k, flex: true }));
  // Without repeats only the easy riding can change, so a steady ride may change a lot.
  const steady = !w.steps.some(hard), [kLo, kHi] = steady ? [0.3, 4] : [0.6, 1.7], nLo = rep ? Math.ceil(rep.n / 2) : 0, nHi = rep ? Math.max(rep.n + 1, Math.floor(rep.n * 1.6)) : 0;
  let steps = w.steps, n = rep?.n || 0, k = 1, time = 0;
  for (let i = 0; i < 4; i++) {
    const list = steps; time = timeAt(trace(on, (t) => wattsAt(list, on.ftp, t), { length }), length);
    let best = null;
    for (let m = nLo; m <= nHi; m++) {
      const all = make(m, 1), easy = seconds(all.filter((s) => s.flex)), kk = easy ? (time - seconds(all.filter((s) => !s.flex))) / easy : 0;
      const off = kk > 0 ? Math.abs(Math.log(kk)) + (rep ? Math.abs(m - rep.n) * 0.02 : 0) : 99;
      if (!best || off < best.off) best = { m, kk, off };
    }
    ({ m: n, kk: k } = best);
    if (k < kLo || k > kHi) return { bad: k < kLo ? 'short' : 'long', time };
    steps = make(n, k);
  }
  const list = steps, tr = trace(on, (t) => wattsAt(list, on.ftp, t), { length });
  steps = place(steps, tr); steps[steps.length - 1].to = length;
  return { steps, time: seconds(steps), length, n };
}

// The laps that suit a workout best, or null when none do.
export function bestLaps(w, on, max = 20) {
  if (w.test) return null;
  const lapTime = lapSeconds(on, w), guess = Math.round(seconds(w.steps) / lapTime);
  for (const laps of on.course.type === 'oneway' ? [1] : [guess, guess + 1, guess - 1, guess + 2]) if (laps >= 1 && laps <= max && !fitCourse(w, on, laps).bad) return laps;
  return null;
}
const lapSeconds = (on, w) => courseSeconds(on, averageWatts(w, on.ftp));
// One lap at steady watts, in seconds.
export const courseSeconds = (on, watts) => timeAt(trace(on, () => watts, { length: on.course.lapLen }), on.course.lapLen);
export const averageWatts = (w, ftp) => w.steps.reduce((n, s) => n + mean(s) * (s.abs ? 1 : ftp) * s.dur, 0) / Math.max(1, seconds(w.steps));

// The hills of one lap in riding order, the way back included.
export function lapClimbs({ profile, type, total, lapLen }) {
  const n = Math.max(1, Math.round(lapLen / 50)), len = lapLen / n;
  return detectClimbs(Array.from({ length: n }, (_, i) => { const at = lapPos(type, total, (i + 0.5) * len); return { length: len, gradient: profileAt(profile, at.pos).gradient * at.dir }; }));
}

// Hard blocks on the climbs and easy riding between; on a course without hills,
// one interval a lap. Every block ends at a place, whatever the clock says.
export function followRoad(w, on, laps = 1) {
  if (w.test) return { bad: 'test' };
  const { course, ftp } = on, rel = (s) => mean(s) / (s.abs ? ftp : 1), hards = w.steps.filter((s) => s.lo != null && rel(s) >= 0.8);
  if (!hards.length) return { bad: 'easy' };
  const length = course.lapLen * laps, budget = seconds(hards) * 1.25, want = hards.reduce((n, s) => n + rel(s) * s.dur, 0) / seconds(hards), each = seconds(hards) / hards.length;
  const climbs = lapClimbs(course), spots = [];
  for (let l = 0; l < laps; l++) for (const c of climbs) spots.push([l * course.lapLen + c.start, l * course.lapLen + c.end]);
  if (!spots.length) { if (laps < 2) return { bad: 'flat' }; const run = Math.min(course.lapLen * 0.6, each * 9); for (let l = 1; l < laps; l++) spots.push([l * course.lapLen, l * course.lapLen + run]); }
  // How hard: as the workout asks, but never more than can be held to the top.
  const ends = []; let from = 0, spent = 0;
  for (const [a, b] of spots) {
    if (a < 1500 && spots.length > 1) continue; // not before the legs are warm
    const long = timeAt(trace(on, () => 0.95 * ftp, { length: b }), b) - timeAt(trace(on, () => 0.95 * ftp, { length: a }), a), p = Math.min(want, Math.max(0.8, 1.05 * (Math.max(30, long) / 1200) ** -0.1));
    if (spent && spent + long > budget) continue;
    if (a > from + 1) ends.push({ to: a, lo: from ? 0.55 : 0.5, hi: from ? 0.55 : 0.75 });
    ends.push({ to: b, lo: p, hi: p }); from = b; spent += long;
  }
  if (!spent) return { bad: 'flat' };
  if (length > from + 1) ends.push({ to: length, lo: 0.6, hi: 0.45 });
  const at = (d) => { let start = 0; for (const s of ends) { if (d < s.to) return ftp * (s.lo + (s.hi - s.lo) * (d - start) / (s.to - start)); start = s.to; } return 0.5 * ftp; };
  const tr = trace(on, (t, d) => at(d), { length }); let t0 = 0;
  const steps = ends.map((s) => { const t1 = timeAt(tr, s.to), dur = Math.max(1, t1 - t0); t0 = t1; return { ...s, dur }; });
  return { steps, time: seconds(steps), length, n: steps.filter((s) => s.lo >= 0.8).length };
}

// ---- riding a fitted workout ----
// Where in the current block the rider is, 0 to 1. `on`: { d0, elapsed } since the block began.
export function blockShare(fit, step, last, d, on) {
  const clock = on.elapsed / step.dur;
  if (!fit || step.to == null) return clock;
  const road = step.to - on.d0 < 1 ? 1 : (d - on.d0) / (step.to - on.d0);
  if (fit === 'road' || last) return road;
  return step.flex ? Math.max(on.elapsed / (step.dur * 1.8), Math.min(road, on.elapsed / (step.dur * 0.5))) : clock;
}

// ---- the builder's blocks ----
// A block: { type: 'ramp' | 'steady' | 'free' | 'intervals', min, lo, hi, cadence, n, on, off, onP, offP, offCadence }
export function blocksOf(steps) {
  const out = [], min = (s) => Math.round(s.dur / 6) / 10;
  for (let i = 0; i < steps.length;) {
    const a = steps[i], b = steps[i + 1]; let n = 1;
    if (b && a.lo != null && a.lo === a.hi && b.lo != null && b.lo === b.hi) while (steps[i + 2 * n + 1] && same(a, steps[i + 2 * n]) && same(b, steps[i + 2 * n + 1])) n++;
    if (n > 1) { out.push({ type: 'intervals', n, on: a.dur, off: b.dur, onP: a.lo, offP: b.lo, cadence: a.cadence ?? null }); i += 2 * n; continue; }
    out.push(a.lo == null ? { type: 'free', min: min(a), text: a.text ?? null } : a.lo === a.hi ? { type: 'steady', min: min(a), lo: a.lo, hi: a.lo, cadence: a.cadence ?? null, text: a.text ?? null } : { type: 'ramp', min: min(a), lo: a.lo, hi: a.hi, cadence: a.cadence ?? null, text: a.text ?? null });
    i++;
  }
  return out;
}
export function stepsOf(blocks, abs = false) {
  const base = abs ? { abs: true } : {}, dur = (b) => Math.max(5, Math.round((b.min || 0) * 60));
  return blocks.flatMap((b) => (b.type === 'intervals'
    ? Array.from({ length: Math.max(1, Math.min(60, Math.round(b.n) || 1)) }, () => [{ dur: Math.max(5, b.on || 0), lo: b.onP, hi: b.onP, cadence: b.cadence ?? null, ...base }, { dur: Math.max(5, b.off || 0), lo: b.offP, hi: b.offP, ...base }]).flat()
    : [{ dur: dur(b), lo: b.type === 'free' ? null : b.lo, hi: b.type === 'free' ? null : b.type === 'steady' ? b.lo : b.hi, cadence: b.cadence ?? null, text: b.text ?? null, ...base }]));
}
