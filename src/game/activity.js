// An "activity" is a recorded ride: a series of ~1 Hz samples plus summary
// stats. Activities power the History screen, route PBs, replays, ghosts, the
// TCX export and the cowork brief.
//
// Sample shape: { t, d, x, p, s, hr, c }
//   t  elapsed seconds
//   d  distance ridden so far, metres (never restarts, whatever the lap)
//   x  position along the course line, metres (missing on old rides)
//   p  power W
//   s  speed m/s
//   hr heart rate bpm (or null)
//   c  cadence rpm (or null)
// The first sample of a free ride also has `path`, the road it took (routes/city.js).

import { idealDistance } from './ideal.js';

let _id = 0;
export const uid = () => `act-${Date.now().toString(36)}-${(_id++).toString(36)}`;

export function createActivity({ route, reverse, samples, summary, total, source = null, workoutName = null, laps = null, marks = null, lapLen = null, id = null, player = null, sources = null, race = null }) {
  const stats = statsFromSamples(samples);
  const best = bestLap(laps || [], !!reverse);
  return {
    id: id || uid(),
    routeId: route.id,
    routeName: route.name,
    routeV: route.version || 1,         // a redrawn course is a new version; its times are kept apart
    reverse: !!reverse,
    date: new Date().toISOString(),
    durationS: summary.time,
    distanceM: summary.distance,
    avgPower: summary.avgPower,
    avgSpeed: summary.avgSpeed,
    energyJ: summary.energy,
    ascentM: summary.ascent,
    total,                              // course length, one way, when recorded
    lapLen: lapLen || total,            // what one lap covered
    laps: laps || undefined,            // [{ t0, t1, d0, d1, r, ok }] (r: against the line, ok: counts for a best)
    marks: marks?.length ? marks : undefined, // laps marked by hand: [{ t0, t1, d0, d1 }]
    lapTimeS: laps ? (best ? best.t1 - best.t0 : null) : lapTime(samples, total), // best full lap
    // context a brief wants without re-deriving it
    source,                             // the name of what gave the watts
    sources: sources && Object.keys(sources).length ? sources : undefined, // reading -> device
    workoutName,
    zoneTime: Array.isArray(summary.zoneTime) ? summary.zoneTime.map((z) => Math.round(z)) : null,
    ftpEstimate: summary.ftpEstimate || null,
    normPower: stats.normPower,
    maxPower: stats.maxPower,
    avgHr: stats.avgHr,
    weightKg: player?.weightKg, heightCm: player?.heightCm, // as on the day, so later weigh-ins never change this ride
    ideal: player ? idealDistance(samples, player) || undefined : undefined,
    intervals: summary.intervals?.length ? summary.intervals : undefined, // each workout block: { s, w target, p watts, hr, in: share of it on target, ftp }
    photos: summary.photos?.length ? summary.photos : undefined, // seconds into the ride the reader marked for a picture
    streets: summary.streets?.length ? summary.streets : undefined, // free ride: which of the city's streets, by number
    met: summary.met?.length ? summary.met : undefined, // who came along beside the road (company.js): { id, t: seconds, side }
    curve: summary.curve || undefined, // best watts held for each of training.js's SPANS
    race: race || undefined,            // { place, of, beat, kind, draft, ... } against computer riders
    samples
  };
}
// Ridden on the simulator: practice, never a best time or a ghost.
export const isPractice = (a) => /^Simulator/.test(a?.source || '');
// Riding in another rider's slipstream is faster, so those laps are never a best time or a ghost.
export const isDrafted = (a) => !!a?.race?.draft;

// ---- laps -------------------------------------------------------------------
export function bestLap(laps, reverse) {
  return (laps || []).filter((l) => l.ok && !!l.r === !!reverse).reduce((b, l) => (!b || l.t1 - l.t0 < b.t1 - b.t0 ? l : b), null);
}

// Every ride's laps, including old ones that only kept the first lap's time.
export function lapsOf(a) {
  if (a.laps) return a.laps;
  return a.lapTimeS != null ? [{ t0: 0, t1: a.lapTimeS, d0: 0, d1: a.total, r: !!a.reverse, ok: true }] : [];
}

// Average power, heart rate, cadence and speed for each lap, for the lap table.
export function lapTable(laps, samples) {
  return (laps || []).map((l) => {
    const S = samples.filter((x) => x.t > l.t0 && x.t <= l.t1);
    const avg = (k) => { const v = S.map((x) => x[k]).filter((x) => x != null); return v.length ? v.reduce((p, q) => p + q, 0) / v.length : null; };
    const time = l.t1 - l.t0;
    return { ...l, time, distance: l.d1 - l.d0, power: avg('p'), hr: avg('hr'), cadence: avg('c'), speed: time > 0 ? (l.d1 - l.d0) / time : 0 };
  });
}

// Before laps were kept, the distance counter restarted at every lap, so the
// ride was saved with only its last part-lap. The recording still shows each
// restart: rebuild the running total and the laps from them. Returns the same
// object when there is nothing to repair.
export function repairLapDistance(a) {
  if (!a || a.laps || !a.total || !Array.isArray(a.samples) || a.samples.length < 3) return a;
  const S = a.samples, laps = [];
  let base = 0, t0 = 0, restarted = false;
  const samples = S.map((x, i) => {
    if (i && S[i - 1].d - x.d > a.total / 2) { // back to (about) the start line
      restarted = true;
      const p = S[i - 1], span = a.total - p.d + x.d;
      const at = p.t + (x.t - p.t) * (span > 0 ? Math.min(1, Math.max(0, (a.total - p.d) / span)) : 1);
      base += a.total;
      laps.push({ t0, t1: at, d0: base - a.total, d1: base, r: !!a.reverse, ok: true });
      t0 = at;
    }
    return { ...x, d: base + x.d, x: x.d };
  });
  if (!restarted) return a;
  const distanceM = samples[samples.length - 1].d, best = bestLap(laps, a.reverse);
  return { ...a, samples, laps, lapLen: a.total, distanceM, avgSpeed: a.durationS ? distanceM / a.durationS : a.avgSpeed, lapTimeS: best.t1 - best.t0 };
}

// Normalized power (30 s rolling mean, 4th-power mean, 4th root), max power and
// average heart rate from the sample series. Nulls when there's nothing to say.
export function statsFromSamples(samples) {
  if (!samples || samples.length < 2) return { normPower: null, maxPower: null, avgHr: null };
  const E = [0];
  let maxPower = 0, hrSum = 0, hrN = 0;
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1], b = samples[i];
    E.push(E[i - 1] + ((a.p || 0) + (b.p || 0)) / 2 * Math.max(0, b.t - a.t));
  }
  let np4 = 0, dur = 0, j = 0;
  for (let i = 1; i < samples.length; i++) {
    const s = samples[i];
    maxPower = Math.max(maxPower, s.p || 0);
    if (s.hr != null) { hrSum += s.hr; hrN++; }
    while (j < i && samples[j].t < s.t - 30) j++;
    const span = s.t - samples[j].t;
    const p30 = span > 0 ? (E[i] - E[j]) / span : (s.p || 0);
    const dt = Math.max(0, s.t - samples[i - 1].t);
    np4 += Math.pow(p30, 4) * dt; dur += dt;
  }
  if (samples[0].hr != null) { hrSum += samples[0].hr; hrN++; }
  return {
    normPower: dur > 0 ? Math.round(Math.pow(np4 / dur, 0.25)) : null,
    maxPower: Math.round(maxPower),
    avgHr: hrN ? Math.round(hrSum / hrN) : null
  };
}

// Stored stats when the activity has them (recorded after this field existed),
// otherwise derived from its samples.
export function activityStats(a) {
  if (!a) return { normPower: null, maxPower: null, avgHr: null };
  if (a.normPower != null || a.maxPower != null || a.avgHr != null) {
    return { normPower: a.normPower ?? null, maxPower: a.maxPower ?? null, avgHr: a.avgHr ?? null };
  }
  return statsFromSamples(a.samples);
}

// Time at which the ride first reached distance `target` (linear interp).
export function lapTime(samples, target) {
  if (!samples || samples.length < 2 || !target) return null;
  for (let i = 1; i < samples.length; i++) {
    if (samples[i].d >= target) {
      const a = samples[i - 1], b = samples[i];
      const span = b.d - a.d || 1;
      return a.t + (b.t - a.t) * ((target - a.d) / span);
    }
  }
  return null;
}

function bisectBy(samples, value, key) {
  let lo = 0, hi = samples.length - 1;
  while (lo < hi) { const m = (lo + hi) >> 1; if (samples[m][key] < value) lo = m + 1; else hi = m; }
  return lo;
}

// Distance covered at elapsed time t (clamped, interpolated).
export function distanceAtTime(samples, t) {
  if (!samples || !samples.length) return 0;
  if (t <= samples[0].t) return samples[0].d;
  const last = samples[samples.length - 1];
  if (t >= last.t) return last.d;
  const i = bisectBy(samples, t, 't');
  const a = samples[Math.max(0, i - 1)], b = samples[i];
  const span = b.t - a.t || 1;
  return a.d + (b.d - a.d) * ((t - a.t) / span);
}

// Elapsed time at which the ride had covered distance d (for ghost time-behind).
export function timeAtDistance(samples, d) {
  if (!samples || !samples.length) return null;
  if (d <= samples[0].d) return samples[0].t;
  const last = samples[samples.length - 1];
  if (d >= last.d) return last.t;
  const i = bisectBy(samples, d, 'd');
  const a = samples[Math.max(0, i - 1)], b = samples[i];
  const span = b.d - a.d || 1;
  return a.t + (b.t - a.t) * ((d - a.d) / span);
}

// Interpolated telemetry sample at elapsed time t (for replay playback).
export function sampleAtTime(samples, t) {
  if (!samples || !samples.length) return { d: 0, p: 0, s: 0, hr: null, c: null };
  if (t <= samples[0].t) return samples[0];
  const last = samples[samples.length - 1];
  if (t >= last.t) return last;
  const i = bisectBy(samples, t, 't');
  const a = samples[Math.max(0, i - 1)], b = samples[i];
  const span = b.t - a.t || 1;
  const f = (t - a.t) / span;
  const lerp = (x, y) => (x == null || y == null ? (y ?? x) : x + (y - x) * f);
  return { d: lerp(a.d, b.d), p: lerp(a.p, b.p), s: lerp(a.s, b.s), hr: lerp(a.hr, b.hr), c: lerp(a.c, b.c) };
}

// The ride holding the fastest full lap of a course in one direction. Times only
// compare like with like: the same lap length and the same version of the
// course. Without `lap` ({ len, v }) the newest ride's own kind of lap is used.
export function pbForRoute(activities, routeId, reverse, lap = null) {
  const all = (activities || []).filter((a) => a.routeId === routeId && !!a.reverse === !!reverse && a.lapTimeS != null && !isPractice(a) && !isDrafted(a));
  if (!all.length) return null;
  const kind = lap || lapKind(all.reduce((n, a) => (Date.parse(a.date) > Date.parse(n.date) ? a : n)));
  const cands = all.filter((a) => sameLap(a, kind));
  return cands.length ? cands.reduce((best, a) => (a.lapTimeS < best.lapTimeS ? a : best)) : null;
}
export const lapKind = (a) => ({ len: a.lapLen || a.total, v: a.routeV || 1 });
const sameLap = (a, k) => (a.routeV || 1) === (k.v || 1) && (!k.len || Math.abs((a.lapLen || a.total || k.len) - k.len) < 1);

// ---- ghosts -----------------------------------------------------------------
// A ghost is one lap: samples rebased so both time and distance start at 0.
export function lapSamples(samples, lap) {
  const at = (t) => ({ t, d: distanceAtTime(samples, t) });
  return [at(lap.t0), ...samples.filter((x) => x.t > lap.t0 && x.t < lap.t1), at(lap.t1)]
    .map((x) => ({ t: x.t - lap.t0, d: x.d - lap.d0 }));
}
export const GHOST_KINDS = ['prevLap', 'today', 'all', 'd90', 'year', 'last', 'typical', 'watts'];
export const GHOST_LETTERS = { prevLap: 'P', today: 'T', all: 'A', d90: '9', year: 'Y', last: 'L', typical: '=', watts: 'W' };
export const GHOST_COLORS = { prevLap: '#ff9b3d', today: '#ffd24a', all: '#ffffff', d90: '#4cc2ff', year: '#43d17a', last: '#d58bff', typical: '#c9b79a', watts: '#ff7a90' };

const localDay = (ms) => { const d = new Date(ms); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };

// The best lap from past rides for one kind of ghost, or null. 'd90' with no
// ride inside 90 days falls back to the all-time best and says so (`kind`).
export function ghostFromHistory(activities, kind, routeId, reverse, lap, now = Date.now()) {
  const rides = (activities || [])
    .filter((a) => a.routeId === routeId && sameLap(a, lap) && !isPractice(a) && !isDrafted(a))
    .map((a) => ({ a, at: Date.parse(a.date), best: bestLap(lapsOf(a), reverse) }))
    .filter((r) => r.best);
  if (!rides.length) return null;
  const time = (r) => r.best.t1 - r.best.t0;
  const fastest = (list) => (list.length ? list.reduce((b, r) => (time(r) < time(b) ? r : b)) : null);
  let pick = null;
  if (kind === 'd90') {
    const d = new Date(localDay(now)); d.setDate(d.getDate() - 90);
    pick = fastest(rides.filter((r) => r.at >= d.getTime()));
    if (!pick) kind = 'all';
  }
  if (kind === 'all') pick = fastest(rides);
  else if (kind === 'year') pick = fastest(rides.filter((r) => new Date(r.at).getFullYear() === new Date(now).getFullYear()));
  else if (kind === 'last') pick = rides.reduce((b, r) => (r.at > b.at ? r : b));
  else if (kind === 'typical') pick = [...rides].sort((p, q) => time(p) - time(q))[Math.floor(rides.length / 2)];
  if (!pick) return null;
  return { kind, id: pick.a.id, date: pick.a.date, time: time(pick), lap: pick.best, samples: pick.a.samples ? lapSamples(pick.a.samples, pick.best) : null };
}
