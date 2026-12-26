import { rideImage } from './pictures.js';
import { div, h, el, btn } from './dom.js';
import { getState, activePlayer, getRoute } from '../state.js';
import { formatString, formatTime } from '../game/units.js';
import { startOf, endOf, ridesIn, totals, weekOf, effortWord } from '../game/summary.js';
import { progress, weeksInARow } from '../game/progress.js';
import { planToday } from './planScreen.js';
import { streakText } from './awardsScreen.js';
import { deviceLine } from './devices.js';
import { t, num, fmtDate, isoDay } from '../i18n.js';

export const effortText = (hard) => ({ easy: t('Easy'), steady: t('Steady'), hard: t('Hard'), 'very hard': t('Very hard') }[effortWord(hard)] || '–');
const big = (value, label) => div({ class: 'sum-stat' }, [el('strong', {}, value), el('span', {}, label)]);
const outdoorLine = (from, to, u) => {
  const list = getState().feed.filter((x) => x.out && x.at >= +from && x.at < +to);
  return list.length ? div({ class: 'sum-note' }, t.n('Outdoors: {n} ride, {dist}', 'Outdoors: {n} rides, {dist}', list.length, { dist: formatString('distance', list.reduce((s, x) => s + x.km * 1000, 0), u) })) : null;
};

// Progress towards the weekly target, when there is one.
export function targetBar(week) {
  const g = getState().settings.weekTarget, u = getState().settings.units;
  if (!g.kind) return null;
  const done = g.kind === 'time' ? week.time : week.distance, goal = g.kind === 'time' ? g.hours * 3600 : g.metres;
  const show = (v) => (g.kind === 'time' ? formatTime(v) : formatString('distance', v, u));
  return div({ class: 'sum-target' }, [
    div({ class: 'bar', role: 'progressbar', 'aria-valuenow': Math.min(100, Math.round(done / goal * 100)), 'aria-valuemin': 0, 'aria-valuemax': 100 }, [div({ style: { width: `${Math.min(100, done / goal * 100)}%` } })]),
    div({ class: 'sum-note' }, done >= goal ? t('Weekly target reached: {goal}', { goal: show(goal) }) : t('{done} of {goal} this week', { done: show(done), goal: show(goal) }))
  ]);
}

// A bar for each day; the tallest is the longest day.
export function weekBars(week, now = new Date()) {
  const top = Math.max(1, ...week.days.map((d) => d.time)), today = +startOf('day', now);
  const names = globalThis.appFont?.fmt?.weekdays?.('narrow') || [];
  return div({ class: 'week-bars', 'aria-hidden': 'true' }, week.days.map((d, i) => div({ class: 'week-day' + (+d.from === today ? ' today' : '') }, [
    div({ class: 'week-track' }, [div({ style: { height: `${d.time ? Math.max(6, d.time / top * 100) : 0}%` } })]), el('span', {}, names[i] || '')
  ])));
}

export function changeText(week) {
  if (!week.before.rides) return null;
  const d = week.time - week.before.time, by = formatTime(Math.abs(d));
  return Math.abs(d) < 60 ? t('Level with this point last week') : d > 0 ? t('{time} more than by this point last week', { time: by }) : t('{time} less than by this point last week', { time: by });
}

export function renderMenu(ctx) {
  const s = getState(), u = s.settings.units, ftp = activePlayer().ftpW, now = new Date();
  const day0 = startOf('day', now), week0 = startOf('week', now);
  const today = totals(ridesIn(s.activities, day0, endOf('day', day0)), ftp), week = weekOf(s.activities, week0, now, ftp);
  const row = weeksInARow(s.activities, s.settings.weekTarget, now), level = progress(s.activities);
  const last = s.activities.reduce((a, b) => (!a || Date.parse(b.date) > Date.parse(a.date) ? b : a), null);
  const open = (unit, from) => ctx.router.go('history', { span: { unit, from: isoDay(from) } });

  const todayPanel = el('button', { class: 'sum-panel', onclick: () => open('day', day0) }, [
    h(2, t('Today')),
    today.rides ? div({ class: 'sum-stats' }, [
      big(formatTime(today.time), t('Time')), big(formatString('distance', today.distance, u), t('Distance')),
      today.ideal ? big(formatString('distance', today.ideal, u), t('Ideal distance')) : null,
      big(formatString('energy', today.energy, u), t('Energy')), big(effortText(today.hard), t('Effort'))
    ]) : div({ class: 'sum-empty' }, last ? t('No ride yet today. Your last was {route}, {date}.', { route: last.routeName, date: fmtDate(last.date) }) : t('No rides yet. Your first one will show here.')),
    outdoorLine(day0, endOf('day', day0), u)
  ]);
  const weekPanel = el('button', { class: 'sum-panel', onclick: () => open('week', week0) }, [
    h(2, t('This week')),
    div({ class: 'sum-stats' }, [
      big(formatTime(week.time), t('Time')), big(formatString('distance', week.distance, u), t('Distance')),
      week.ideal ? big(formatString('distance', week.ideal, u), t('Ideal distance')) : null,
      big(num(week.daysRidden), t('Days ridden'))
    ]),
    weekBars(week, now), targetBar(week), row > 1 ? div({ class: 'sum-note' }, streakText(row)) : null,
    changeText(week) ? div({ class: 'sum-note' }, changeText(week)) : null,
    outdoorLine(week0, endOf('week', week0), u)
  ]);

  const again = last && getRoute(last.routeId);
  const due = planToday(ctx, now), quiet = due ? ' ghost' : ''; // one button stands out
  const start = div({ class: 'start-row' }, [
    again ? el('button', { class: 'btn start-btn' + quiet, onclick: () => ctx.router.go('ride', { routeId: again.id, reverse: last.reverse }) }, [rideImage(last), el('span', { class: 'start-text' }, [el('strong', {}, t('Ride again')), el('span', {}, again.name)])]) : null,
    el('button', { class: 'btn start-btn' + (again ? ' ghost' : quiet), onclick: () => ctx.router.go('routes') }, [el('strong', {}, again ? t('Pick a route') : t('Ride')), again ? null : el('span', {}, t('Pick a route'))])
  ]);

  const grid = div({ class: 'menu-grid' }, [
    ['workouts', t('Workouts'), t('Intervals and fitness tests')],
    ['history', t('History'), t('Past rides, best times and replays')],
    ['awards', t('Level and badges'), level.badges.size ? t.n('Level {level}, {n} badge', 'Level {level}, {n} badges', level.badges.size, { level: num(level.level) }) : t('What your rides add up to')],
    ['builder', t('Build a route'), t('Draw a course of your own')],
    ['real', t('Import a GPX file'), t('Ride a real road in 3D')],
    ['garage', t('Garage & Rider'), t('Your bike, body and look')],
    ['devices', t('Devices'), t('Bike, heart rate and other sensors')],
    ['settings', t('Settings'), t('Ride screen, sound, units and more')]
  ].map(([go, title, sub]) => el('button', { class: 'menu-tile', onclick: () => ctx.router.go(go) }, [h(2, title), div({ class: 'menu-sub' }, sub)])));

  return div({ class: 'screen menu-screen' }, [
    div({ class: 'menu-head' }, [h(1, 'Black Mirror Bike Ride'), document.createElement('app-account')]),
    div({ class: 'sum-panels' }, [todayPanel, weekPanel]),
    due, start,
    deviceLine(ctx),
    grid,
    div({ class: 'menu-footer' }, [el('a', { href: 'https://adervec.github.io', target: '_blank', rel: 'noopener noreferrer' }, t('More apps by this maker'))])
  ]);
}
