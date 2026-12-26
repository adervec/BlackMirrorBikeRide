// Totals for a day or a week of rides, for the main screen and History.
import { isPractice, activityStats } from './activity.js';

export const weekStart = () => globalThis.appFont?.weekStart?.() ?? 1; // 0 Sunday, 1 Monday, 6 Saturday
export const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); // by calendar, so clock changes do not matter
// The local midnight a day or week starts on.
export function startOf(unit, at = new Date(), first = weekStart()) {
  const d = addDays(new Date(at), 0);
  return unit === 'week' ? addDays(d, -((d.getDay() - first + 7) % 7)) : d;
}
export const endOf = (unit, start) => addDays(start, unit === 'week' ? 7 : 1);
export const ridesIn = (acts, from, to) => acts.filter((a) => { const x = Date.parse(a.date); return !isPractice(a) && x >= +from && x < +to; });

export function totals(acts, ftp = 200) {
  const T = { rides: acts.length, time: 0, distance: 0, ideal: 0, energy: 0, ascent: 0, load: 0 };
  for (const a of acts) {
    const h = (a.durationS || 0) / 3600, x = (activityStats(a).normPower ?? a.avgPower ?? 0) / ftp;
    T.time += a.durationS || 0; T.distance += a.distanceM || 0; T.ideal += a.ideal?.mid || 0;
    T.energy += a.energyJ || 0; T.ascent += a.ascentM || 0; T.load += h * x * x;
  }
  // share of the power you could hold for an hour, over all of it
  T.hard = T.time > 0 ? Math.sqrt(T.load / (T.time / 3600)) : null;
  return T;
}
export const effortWord = (hard) => (hard == null ? null : hard < 0.6 ? 'easy' : hard < 0.76 ? 'steady' : hard < 0.9 ? 'hard' : 'very hard');

// One week: totals, a total per day, and the same stretch of the week before.
export function weekOf(acts, start, now, ftp) {
  const days = Array.from({ length: 7 }, (_, i) => { const from = addDays(start, i); return { from, ...totals(ridesIn(acts, from, addDays(start, i + 1)), ftp) }; });
  const end = addDays(start, 7), before = addDays(start, -7);
  // up to the same day and clock time last week
  const n = new Date(now), i = Math.round((addDays(n, 0) - start) / 864e5);
  const upTo = now >= end ? start : new Date(before.getFullYear(), before.getMonth(), before.getDate() + i, n.getHours(), n.getMinutes(), n.getSeconds());
  return { ...totals(ridesIn(acts, start, end), ftp), days, daysRidden: days.filter((d) => d.rides).length, before: totals(ridesIn(acts, before, upTo), ftp) };
}

// Outdoor rides from shared-activities.json (the AI runner's file, only read here).
export function parseOutdoor(json) {
  const list = Array.isArray(json?.activities) ? json.activities : [];
  return list.filter((a) => a && a.kind === 'ride' && !/virtual|indoor/i.test(String(a.type || '')) && Number.isFinite(Date.parse(a.start)) && a.km > 0 && a.km < 2000)
    .slice(-2000).map((a) => ({ at: Date.parse(a.start), km: +a.km, min: Number.isFinite(+a.minutes) ? +a.minutes : 0 }));
}
