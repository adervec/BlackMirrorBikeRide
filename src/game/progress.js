// What your rides add up to: a level, a badge for every course you finished, and
// weeks in a row. All of it is worked out from the saved rides, so nothing extra
// is stored and a ride that syncs in from another device counts at once.
import { isPractice, lapsOf } from './activity.js';
import { addDays, startOf } from './summary.js';
import { TRIMS } from '../profile/garage.js';

// A kilometre is a point, and so are ten metres of climbing.
export const pointsOf = (a) => (a.distanceM || 0) / 1000 + (a.ascentM || 0) / 10;
export const needed = (level) => 10 * level * (level - 1); // level 2 at 20 points, 5 at 200, 10 at 900
export function levelOf(points) { let level = 1; while (points >= needed(level + 1)) level++; return level; }

export const BLOCKS = [25, 100, 400, 1000]; // blocks of a city ridden, each a badge

export function progress(acts) {
  let points = 0; const badges = new Map(), blocks = new Map(), rides = acts.filter((a) => !isPractice(a)).sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  for (const a of rides) {
    points += pointsOf(a);
    const laps = lapsOf(a).filter((l) => l.ok).length;
    if (laps) { const b = badges.get(a.routeId) || { routeId: a.routeId, name: a.routeName, date: a.date, laps: 0 }; b.laps += laps; badges.set(a.routeId, b); }
    if (a.streets?.length) {
      const c = blocks.get(a.routeId) || { seen: new Set(), at: {} }; blocks.set(a.routeId, c); for (const s of a.streets) c.seen.add(s);
      for (const n of BLOCKS) if (c.seen.size >= n && !c.at[n]) { c.at[n] = a.date; badges.set(`${a.routeId} ${n}`, { routeId: a.routeId, name: a.routeName, date: a.date, blocks: n }); }
    }
  }
  const level = levelOf(points);
  return { points, level, from: needed(level), to: needed(level + 1), badges, next: Object.entries(TRIMS).filter(([, x]) => x.level > level).sort((a, b) => a[1].level - b[1].level)[0]?.[0] || null };
}
// What one ride brought: { badges: [...], level or null, trims: [ids] }.
export function broughtBy(act, acts) {
  const was = progress(acts.filter((a) => a.id !== act.id)), is = progress(acts);
  return { badges: [...is.badges].filter(([k]) => !was.badges.has(k)).map(([, b]) => b), level: is.level > was.level ? is.level : null, trims: Object.keys(TRIMS).filter((k) => TRIMS[k].level > was.level && TRIMS[k].level <= is.level) };
}

// Weeks in a row, this one included once it counts: with a weekly target, weeks that reached it, otherwise weeks with a ride.
export function weeksInARow(acts, target, now = new Date()) {
  const by = new Map();
  for (const a of acts) if (!isPractice(a)) { const k = +startOf('week', new Date(a.date)), w = by.get(k) || { rides: 0, time: 0, distance: 0 }; w.rides++; w.time += a.durationS || 0; w.distance += a.distanceM || 0; by.set(k, w); }
  const counts = (w) => !!w && (target?.kind === 'time' ? w.time >= target.hours * 3600 : target?.kind === 'distance' ? w.distance >= target.metres : w.rides > 0);
  let n = 0, d = startOf('week', now); if (counts(by.get(+d))) n++;
  for (d = addDays(d, -7); counts(by.get(+d)); d = addDays(d, -7)) n++;
  return n;
}
