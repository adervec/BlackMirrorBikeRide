// The training plan: choose an aim and your days, then see what to ride and when.
import { div, el, h, btn, screen, tiles, sheet, toast } from './dom.js';
import { getState, getWorkout, save } from '../state.js';
import { AIM_IDS, applyChanges, cleanPlan, dayOf, makePlan, planState, restart, workoutIdOf } from '../game/plan.js';
import { addDays, startOf } from '../game/summary.js';
import { workoutSheet } from './workoutUi.js';
import { t, num, fmtDate, isoDay } from '../i18n.js';

const AIMS = () => ({ fitter: [t('Get fitter'), t('Long steady blocks and a few hard ones')], climb: [t('Climb better'), t('Slow, heavy pedalling and long blocks')], faster: [t('Get faster'), t('Short, hard efforts')], habit: [t('Make it a habit'), t('Mostly easy riding, one harder ride a week')] });
export const nameOf = (x) => getWorkout(workoutIdOf(x)).name;
export const planNow = () => cleanPlan(getState().settings.plan);
export function setPlan(p) { getState().settings.plan = p; save(); }
const weekday = (d) => globalThis.appFont?.fmt?.custom?.(d, { weekday: 'long' }) || fmtDate(d);
const ride = (ctx, x) => workoutSheet(ctx, getWorkout(workoutIdOf(x)), getState().activities[0]?.routeId);

// On the main screen: what the plan has for today, if anything is left to do.
export function planToday(ctx, now = new Date()) {
  const p = planNow(), x = p && planState(p, getState().activities, now).find((k) => k.state === 'today'); if (!x) return null;
  return el('button', { class: 'btn start-btn plan-today', onclick: () => ride(ctx, x) }, [el('span', { class: 'start-text' }, [el('strong', {}, t('Today in your plan')), el('span', {}, nameOf(x))])]);
}

function setup(ctx) {
  const want = { aim: 'fitter', weeks: 8, days: [2, 4, 6], minutes: 45 }, first = startOf('week'), short = Array.from({ length: 7 }, (_, i) => addDays(first, i)), go = btn(t('Make the plan'), () => { setPlan(makePlan(want)); ctx.router.go('plan'); });
  const ask = (label, control) => div({ class: 'field' }, [el('label', {}, label), control]);
  return screen(t('Training plan'), ctx, [
    div({ class: 'card' }, [
      ask(t('What for'), tiles(Object.entries(AIMS()).map(([value, [label, hint]]) => ({ value, label, hint })), want.aim, (v) => { want.aim = v; })),
      ask(t('Days you can ride'), tiles(short.map((d) => ({ value: d.getDay(), label: weekday(d) })), want.days, (v) => { want.days = v; go.disabled = !v.length; }, { max: 7 })),
      ask(t('A usual ride'), tiles([30, 45, 60, 90].map((n) => ({ value: n, label: t('{n} min', { n: num(n) }) })), want.minutes, (v) => { want.minutes = v; })),
      ask(t('How long'), tiles([4, 8, 12].map((n) => ({ value: n, label: t.n('{n} week', '{n} weeks', n) })), want.weeks, (v) => { want.weeks = v; })),
      go
    ]),
    div({ class: 'hint' }, t('Hard days never follow each other, and every fourth week is easier. The targets follow your FTP. You can move or change any day later.'))
  ], { backTo: 'workouts' });
}

export function renderPlan(ctx) {
  const p = planNow(); if (!p) return setup(ctx);
  const s = getState(), now = new Date(), today = isoDay(now), rows = planState(p, s.activities, now), again = () => ctx.router.go('plan');
  const change = (next, said) => { setPlan(next); again(); toast(said, 8000, { label: t('Undo'), onClick: () => { setPlan(p); again(); } }); };
  const put = (x, y, said) => change(applyChanges(p, [{ day: x.day, goal: 'rest' }, ...(y ? [y] : [])]), said);
  const free = (from) => { let d = dayOf(from); do d = addDays(d, 1); while (p.items.some((k) => k.day === isoDay(d))); return isoDay(d); }; // the next day with nothing planned
  const more = (x) => { const next = free(x.day < today ? isoDay(addDays(now, -1)) : x.day); sheet(nameOf(x), [
    { label: t('Ride it now'), onClick: () => ride(ctx, x) },
    x.state === 'done' ? null : { label: t('Move it to {date}', { date: fmtDate(dayOf(next)) }), onClick: () => put(x, { ...x, day: next }, t('Moved to {date}', { date: fmtDate(dayOf(next)) })) },
    x.state === 'done' || x.goal === 'recovery' ? null : { label: t('Make it an easy spin'), onClick: () => put(x, { day: x.day, goal: 'recovery', minutes: Math.min(45, x.minutes) }, t('Changed to an easy spin')) },
    x.state === 'done' ? null : { label: t('Take the day off'), onClick: () => put(x, null, t('Taken out of the plan')) }
  ].filter(Boolean)); };
  const word = { done: t('Done'), missed: t('Missed'), today: t('Today'), ahead: '' };
  const tile = (x) => el('button', { class: `plan-day ${x.state}`, onclick: () => more(x) }, [el('span', { class: 'dim' }, [weekday(dayOf(x.day)), ' ', el('span', { class: 'nowrap' }, fmtDate(dayOf(x.day)))]), el('strong', {}, nameOf(x)), word[x.state] ? el('span', {}, word[x.state]) : null]);
  const weeks = new Map(); for (const x of rows) { const k = +startOf('week', dayOf(x.day)); weeks.set(k, [...(weeks.get(k) || []), x]); }
  const thisWeek = +startOf('week', now), past = [...weeks].filter(([k]) => k < thisWeek), ahead = [...weeks].filter(([k]) => k > thisWeek), grid = (list) => div({ class: 'plan-grid' }, list.map(tile));
  const recent = rows.filter((x) => x.day < today).slice(-3), stuck = recent.length === 3 && recent.every((x) => x.state === 'missed'), done = rows.filter((x) => x.state === 'done').length, over = !rows.some((x) => x.day >= today);
  const fold = (label, list) => (list.length ? el('details', {}, [el('summary', {}, label), ...list.flatMap(([k, items]) => [h(3, t('Week from {date}', { date: fmtDate(new Date(k)) })), grid(items)])]) : null);
  return screen(t('Training plan'), ctx, [
    div({ class: 'hint' }, `${AIMS()[p.aim][0]}. ${t('{done} of {all} rides done.', { done: num(done), all: num(rows.length) })}`),
    p.note ? div({ class: 'card' }, [h(3, t('From your coach')), div({ 'data-clamp': '4' }, p.note)]) : null,
    over ? div({ class: 'card' }, [div({}, t('The plan is finished.')), btn(t('Make a new one'), () => change(null, t('Plan ended')))]) : null,
    stuck && !over ? div({ class: 'card' }, [div({}, t('A few rides were missed. That happens. Pick up where you left off, and the rest moves along.')), btn(t('Pick it up from this week'), () => change(restart(p, s.activities, now), t('The plan starts again this week')))]) : null,
    over ? null : h(2, t('This week')), over ? null : weeks.has(thisWeek) ? grid(weeks.get(thisWeek)) : div({ class: 'hint' }, t('Nothing more planned for this week.')),
    ahead.length ? h(2, t('Next week')) : null, ahead.length ? grid(ahead[0][1]) : null,
    fold(t('Weeks to come'), ahead.slice(1)), fold(t('Weeks behind you'), past),
    div({ class: 'hint' }, t('Any ride that lasts most of the planned time counts as done. The AI coach can adjust the plan to how your rides went: open History, AI coach.')),
    over ? null : div({ class: 'row' }, [btn(t('End this plan'), () => change(null, t('Plan ended')), 'btn ghost')])
  ].filter(Boolean), { backTo: 'workouts' });
}
