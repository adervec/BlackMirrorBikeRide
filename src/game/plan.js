// A training plan: which workout on which day, for some weeks. Made here from a
// goal and the days you have; the AI coach may suggest changes (cloud/brief.js).
// Whether a day was done is read from the rides, never stored.
import { isPractice } from './activity.js';
import { addDays, startOf } from './summary.js';
import { GOALS, LENGTHS } from './workouts.js';
import { isoDay } from '../i18n.js';

export const dayOf = (str) => new Date(str + 'T00:00:00');
const AIMS = { // the hard sessions, in turn
  fitter: ['threshold', 'vo2'], climb: ['climbing', 'threshold'], faster: ['vo2', 'short', 'sprint'], habit: ['threshold']
};
export const AIM_IDS = Object.keys(AIMS);
const longer = (min, by) => LENGTHS[Math.max(0, Math.min(LENGTHS.length - 1, LENGTHS.indexOf(min) + by))];

// aim: one of AIM_IDS. days: weekdays you can ride (0 Sunday to 6 Saturday). minutes: a usual ride, one of LENGTHS.
export function makePlan({ aim, weeks, days, minutes }, now = new Date()) {
  const items = [], hardList = AIMS[aim], first = startOf('day', now); let turn = 0;
  for (let w = 0; w < weeks; w++) {
    const start = addDays(startOf('week', now), w * 7), all = Array.from({ length: 7 }, (_, i) => addDays(start, i)).filter((d) => days.includes(d.getDay())); if (!all.length) break;
    const easy = w % 4 === 3 || (weeks < 8 && w === weeks - 1 && w > 1), late = all.filter((d) => d.getDay() === 0 || d.getDay() === 6), long = (late.length ? late : all).at(-1); // the long ride at the weekend, if you ride then
    const most = easy || aim === 'habit' && w < 2 ? 0 : all.length >= 4 ? 2 : 1; let hard = 0, last = null;
    for (const d of all) {
      const gap = last == null || d - last > 1.5 * 864e5, isLong = +d === +long && all.length > 1;
      let goal = 'endurance', min = minutes;
      if (isLong) min = longer(minutes, easy ? 0 : (w % 4) >= 1 ? 1 : 0);
      else if (hard < most && gap) { goal = hardList[turn++ % hardList.length]; hard++; last = d; min = longer(minutes, 0); }
      else if (all.length >= 5 || easy) { goal = easy ? 'endurance' : 'recovery'; min = easy ? longer(minutes, -1) : Math.min(60, longer(minutes, -1)); }
      if (d >= first) items.push({ day: isoDay(d), goal, minutes: min });
    }
  }
  return { aim, weeks, days, minutes, start: isoDay(first), items, note: '' };
}

// Plans come back from the cloud and from backups: keep only what makes sense.
const okItem = (x) => x && /^\d{4}-\d\d-\d\d$/.test(x.day) && !Number.isNaN(+dayOf(x.day)) && GOALS.some((g) => g.id === x.goal) && LENGTHS.includes(x.minutes);
export const workoutIdOf = (x) => `${x.goal}-${x.goal === 'recovery' ? Math.min(60, x.minutes) : x.minutes}`;
export function cleanPlan(p) {
  if (!p || typeof p !== 'object' || !AIMS[p.aim] || !Array.isArray(p.items)) return null;
  const seen = new Set(), items = p.items.filter((x) => okItem(x) && !seen.has(x.day) && seen.add(x.day)).slice(0, 200).map(({ day, goal, minutes }) => ({ day, goal, minutes })).sort((a, b) => (a.day < b.day ? -1 : 1));
  return { ...p, items, note: typeof p.note === 'string' ? p.note.slice(0, 1000) : '' };
}

// Each planned day with what became of it: 'done', 'missed', 'today' or 'ahead'. A ride counts when it lasted most of the planned time.
export function planState(plan, acts, now = new Date()) {
  const today = isoDay(now), by = new Map();
  for (const a of acts) if (!isPractice(a)) { const k = isoDay(new Date(a.date)); by.set(k, (by.get(k) || 0) + (a.durationS || 0)); }
  return plan.items.map((x) => ({ ...x, state: (by.get(x.day) || 0) >= x.minutes * 60 * 0.6 ? 'done' : x.day < today ? 'missed' : x.day === today ? 'today' : 'ahead' }));
}

// Everything not ridden yet starts again this week: for after a holiday or an illness. Whole weeks, so weekdays stay the same.
export function restart(plan, acts, now = new Date()) {
  const rows = planState(plan, acts, now), firstMissed = rows.find((x) => x.state === 'missed' && !rows.some((y) => y.state === 'done' && y.day > x.day)); if (!firstMissed) return plan;
  const from = startOf('week', dayOf(firstMissed.day)), by = Math.round((startOf('week', now) - from) / 6048e5), today = isoDay(now);
  const moved = plan.items.filter((x) => x.day >= firstMissed.day).map((x) => ({ ...x, day: isoDay(addDays(dayOf(x.day), by * 7)) })).filter((x) => x.day >= today);
  return { ...plan, items: [...plan.items.filter((x) => x.day < firstMissed.day), ...moved] };
}

// The coach's changes: { day, goal ('rest' for a free day), minutes, why }, from today to four weeks on. Untrusted.
export function parseChanges(reply, plan, now = new Date()) {
  const from = isoDay(now), to = isoDay(addDays(startOf('day', now), 28)), seen = new Set(), was = new Map(plan.items.map((x) => [x.day, x]));
  return (Array.isArray(reply?.changes) ? reply.changes : []).slice(0, 60)
    .filter((c) => c && (c.goal === 'rest' ? /^\d{4}-\d\d-\d\d$/.test(c.day) && was.has(c.day) : okItem(c)) && c.day >= from && c.day <= to && !seen.has(c.day) && seen.add(c.day))
    .filter((c) => { const x = was.get(c.day); return c.goal === 'rest' || !x || x.goal !== c.goal || x.minutes !== c.minutes; })
    .map((c) => ({ day: c.day, goal: c.goal, minutes: c.goal === 'rest' ? 0 : c.minutes, why: typeof c.why === 'string' ? c.why.slice(0, 300) : '' }));
}
export function applyChanges(plan, changes, note = '') {
  const by = new Map(plan.items.map((x) => [x.day, x])); for (const c of changes) if (c.goal === 'rest') by.delete(c.day); else by.set(c.day, { day: c.day, goal: c.goal, minutes: c.minutes });
  return { ...plan, items: [...by.values()].sort((a, b) => (a.day < b.day ? -1 : 1)), note: note || plan.note };
}
