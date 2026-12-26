// What a ride says about you: the best watts you held for each length of time,
// and how fit and how tired the rides of the past weeks have left you.
import { isPractice } from './activity.js';
import { addDays, totals } from './summary.js';
import { isoDay } from '../i18n.js';

export const SPANS = [5, 15, 30, 60, 120, 300, 600, 1200, 1800, 3600]; // seconds

// Best average watts over each span, or null where the ride was shorter.
export function powerCurve(samples) {
  const S = (samples || []).filter((s) => s.t != null), n = S.length; if (n < 5) return null;
  const work = [0]; for (let i = 1; i < n; i++) work.push(work[i - 1] + (S[i].p || 0) * Math.max(0, S[i].t - S[i - 1].t)); // each sample stands for the time since the last
  return SPANS.map((span) => {
    let best = null;
    for (let i = 0, j = 0; j < n; j++) { while (i + 1 < j && S[j].t - S[i + 1].t >= span) i++; const d = S[j].t - S[i].t; if (d >= span) best = Math.max(best ?? 0, (work[j] - work[i]) / d); }
    return best == null ? null : Math.round(best);
  });
}
// The best of many rides, span by span.
export const bestCurve = (curves) => SPANS.map((_, i) => curves.reduce((b, c) => (c?.[i] != null && c[i] > (b ?? -1) ? c[i] : b), null));

// Per day, oldest first: { day, load, fit, tired }. An hour at your FTP is a load of 100.
// Fitness is that load averaged over about six weeks, tiredness over about one.
export function fitness(acts, ftp, now = new Date(), days = 90) {
  const rides = acts.filter((a) => !isPractice(a)), byDay = new Map();
  for (const a of rides) { const k = isoDay(new Date(a.date)); byDay.set(k, (byDay.get(k) || 0) + totals([a], ftp).load * 100); }
  const out = []; let fit = 0, tired = 0;
  for (let i = -(days + 180); i <= 0; i++) { // a run-up, so the first day shown is right
    const day = addDays(now, i), load = byDay.get(isoDay(day)) || 0;
    fit += (load - fit) / 42; tired += (load - tired) / 7; if (i > -days) out.push({ day, load, fit, tired });
  }
  return out;
}
