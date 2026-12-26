import { div, el, h, btn, screen, table, tiles, field, numberInput, sheet, toast } from './dom.js';
import { pathProfile } from '../routes/city.js';
import { saveAsCourse } from './cityUi.js';
import { getState, activePlayer, getRoute, deleteActivity, restore, samplesOf, isBestRide, save, feedMatches, answerMatch } from '../state.js';
import { formatTime, formatString, idealText, toUnit, fromUnit, unitSymbol } from '../game/units.js';
import { trashButton } from './trash.js';
import { startOf, endOf, addDays, ridesIn, weekOf, totals } from '../game/summary.js';
import { effortText, weekBars, targetBar, changeText } from './menuScreen.js';
import { lapsOf } from '../game/activity.js';
import { buildProfile } from '../routes/virtualRoute.js';
import { matchFeed, gapsOf, spanOf, stravaUrl, garminUrl } from '../game/matching.js';
import { ridesToTcx, tcxFilename } from '../game/tcx.js';
import { downloadText } from '../routes/io.js';
import { intervalRows } from './workoutUi.js';
import { raceKind } from './raceUi.js';
import { showCowork } from '../cloud/cowork.js';
import { rideImage, fillRidePictures } from './pictures.js';
import { t, num, fmtDate, fmtDateTime, isoDay } from '../i18n.js';


// The AI coach: its latest advice, and the panel that asks for more.
function coachSection() {
  const host = div({ class: 'coach-host' });
  showCowork(host);
  const note = getState().settings.coachNote;
  return div({ class: 'coach' }, [
    h(2, t('AI coach')),
    div({ class: 'hint' }, t('Sends your rides to your own cloud, where the AI runner on your computer reads them and answers. Nothing is changed until you accept it.')),
    note ? div({ class: 'coach-reply', 'data-clamp': '' }, note) : null,
    host
  ]);
}

// What a watch or Strava recorded, and the rides from here that fall inside it.
const actId = (g) => g.act.ids.find((x) => x.startsWith('strava:')) || g.act.ids[0];
const copy = (text) => navigator.clipboard.writeText(text).then(() => toast(t('Copied')), () => toast(t('Your browser did not allow copying.')));
function feedCard(g, u, redraw) {
  const { act, rides, maybe } = g, { breaks, other } = gapsOf(g), strava = stravaUrl(act), garmin = garminUrl(act);
  const note = rides.map((r) => r.note).find((n) => n && act.ids.includes(n.activityId));
  const answer = (r, yes) => {
    const old = answerMatch(r.id, act.ids, yes); redraw();
    toast(yes ? t('Ride linked') : t('Ride not linked'), 8000, { label: t('Undo'), onClick: () => { answerMatch(r.id, null, null, old); redraw(); } });
  };
  const line = (r) => el('li', {}, [r.routeName, div({ class: 't-sub' }, `${fmtDateTime(spanOf(r).at)}, ${formatTime(r.durationS)}, ${formatString('distance', r.distanceM, u)}`)]);
  return div({ class: 'card feed-card' }, [
    h(3, fmtDateTime(act.at)),
    div({ class: 'hint' }, [formatTime(act.min * 60), act.km ? formatString('distance', act.km * 1000, u) : null, act.hr ? t('average heart rate {bpm}', { bpm: num(act.hr) }) : null, act.maxHr ? t('highest {bpm}', { bpm: num(act.maxHr) }) : null].filter(Boolean).join(', ')),
    el('ul', {}, rides.flatMap((r, i) => [line(r), breaks[i] > 60 ? el('li', { class: 'dim' }, t('Break, {time}', { time: formatTime(breaks[i]) })) : null].filter(Boolean))),
    other > 180 && rides.length ? div({ class: 'hint small' }, t('{time} of it was not ridden here.', { time: formatTime(other) })) : null,
    ...maybe.map((r) => div({ class: 'feed-ask' }, [
      div({}, [t('Was this ride part of it?'), el('ul', {}, line(r))]),
      div({ class: 'row' }, [btn(t('Yes'), () => answer(r, true)), btn(t('No'), () => answer(r, false), 'btn ghost')])
    ])),
    note ? div({ class: 'ai-review', 'data-clamp': '6' }, [el('strong', {}, note.title), div({}, note.text)]) : null,
    div({ class: 'row' }, [
      strava ? el('a', { class: 'btn ghost', href: strava, target: '_blank', rel: 'noopener noreferrer' }, t('Open on Strava')) : null,
      !strava && garmin ? el('a', { class: 'btn ghost', href: garmin, target: '_blank', rel: 'noopener noreferrer' }, t('Open on Garmin')) : null,
      note ? btn(t('Copy title and text'), () => copy(`${note.title}\n\n${note.text}`), 'btn ghost') : null,
      rides.length > 1 ? btn(t('Unlink a ride'), () => sheet(t('Which ride was not part of it?'), rides.map((r) => ({ label: r.routeName, hint: fmtDateTime(spanOf(r).at), onClick: () => answer(r, false) }))), 'btn ghost') : rides.length ? btn(t('Unlink'), () => answer(rides[0], false), 'btn ghost') : null,
      rides.length > 1 && !strava ? btn(t('Save as one TCX file'), () => exportTcx(rides), 'btn ghost') : null
    ])
  ]);
}
function feedSection(ctx, u) {
  const groups = feedMatches(); if (!groups.length) return null;
  const redraw = () => ctx.router.go('history', ctx.params), box = div({ class: 'feed-cards' });
  const draw = (n) => box.replaceChildren(...[...groups.slice(0, n).map((g) => feedCard(g, u, redraw)), groups.length > n ? btn(t('Show all {n}', { n: num(groups.length) }), () => draw(groups.length), 'btn ghost') : null].filter(Boolean));
  draw(3);
  return div({}, [h(2, t('On Garmin and Strava')), div({ class: 'hint' }, t('What your watch recorded while you rode here. It is not added to your totals, since it is the same riding.')), box]);
}

// The AI's grade, shown under the ride, beside (never replacing) the app's own numbers.
function aiReviewBlock(r) {
  const li = (items) => (items?.length ? el('ul', {}, items.map((x) => el('li', {}, x))) : null);
  return div({ class: 'ai-review', 'data-clamp': '6' }, [
    div({}, [el('span', { class: 'badge' }, t('AI review {grade}', { grade: r.grade || '' })), ' ', r.summary || '']),
    r.strengths?.length ? div({ class: 'dim small' }, t('Strengths')) : null, li(r.strengths),
    r.fixes?.length ? div({ class: 'dim small' }, t('To fix')) : null, li(r.fixes),
    r.next ? div({ class: 'small' }, t('Next: {next}', { next: r.next })) : null
  ]);
}

const noRecording = () => t('The recording of this ride is still on your other device. It arrives with the next sync.');

// TCX with altitude when the route still exists; without it when it doesn't.
// Several rides, oldest first, become one activity with the breaks kept.
async function exportTcx(rides) {
  const list = [];
  for (const ride of rides) {
    const samples = await samplesOf(ride.id), r = getRoute(ride.routeId);
    if (!samples) { toast(noRecording()); return; }
    list.push({ ride: { ...ride, samples }, profile: samples[0]?.path ? pathProfile(samples[0].path) : r ? buildProfile(r, { reverse: ride.reverse }) : null });
  }
  downloadText(tcxFilename(rides[0]), ridesToTcx(list), 'application/vnd.garmin.tcx+xml');
}

// A day or a week: step back and forth, its totals, and for a week the target.
function spanCard(ctx, s, span, from, to, acts) {
  const u = s.settings.units, ftp = activePlayer().ftpW, now = new Date(), week = span.unit === 'week';
  const T = week ? weekOf(s.activities, from, now, ftp) : totals(acts, ftp), current = +startOf(span.unit, now) === +from;
  const step = (n) => ctx.router.go('history', { span: { unit: span.unit, from: isoDay(addDays(from, n * (week ? 7 : 1))) } });
  const stat = (label, v) => div({ class: 'sum-stat' }, [el('strong', {}, v), el('span', {}, label)]);
  const g = s.settings.weekTarget, target = div();
  const drawTarget = () => {
    const bar = targetBar(T), units = u.distance;
    target.replaceChildren(...[bar, div({ class: 'field' }, [el('label', {}, t('Weekly target')), tiles([
      { value: '', label: t('None') }, { value: 'time', label: t('Hours') }, { value: 'distance', label: t('Distance') }
    ], g.kind, (v) => { g.kind = v; save(); drawTarget(); })]),
    g.kind === 'time' ? field(t('Hours a week'), numberInput(g.hours, (v) => { if (v > 0 && v < 100) { g.hours = v; save(); } }, { min: 0.5, max: 60, step: 0.5 })) : null,
    g.kind === 'distance' ? field(unitSymbol('distance', units), numberInput(Math.round(toUnit('distance', g.metres, units)), (v) => { const m = fromUnit('distance', v, units); if (m > 0) { g.metres = m; save(); } }, { min: 1, step: 1 })) : null].filter(Boolean));
  };
  if (week && current) drawTarget();
  return div({ class: 'card' }, [
    div({ class: 'span-head' }, [
      el('button', { class: 'btn ghost', 'aria-label': t('Earlier'), onclick: () => step(-1) }, '‹'),
      h(2, current ? (week ? t('This week') : t('Today')) : week ? t('{from} to {to}', { from: fmtDate(from), to: fmtDate(addDays(to, -1)) }) : fmtDate(from)),
      el('button', { class: 'btn ghost', 'aria-label': t('Later'), disabled: current, onclick: () => step(1) }, '›')
    ]),
    div({ class: 'sum-stats' }, [
      stat(t('Time'), formatTime(T.time)), stat(t('Distance'), formatString('distance', T.distance, u)),
      T.ideal ? stat(t('Ideal distance'), formatString('distance', T.ideal, u)) : null,
      stat(t('Climb'), formatString('altitude', T.ascent, u)), stat(t('Energy'), formatString('energy', T.energy, u)), stat(t('Effort'), effortText(T.hard))
    ]),
    week ? weekBars(T, now) : null,
    week && current && changeText(T) ? div({ class: 'hint' }, changeText(T)) : null,
    target
  ]);
}

export function renderHistory(ctx) {
  const s = getState();
  const routeId = ctx.params.routeId || null;
  const route = routeId ? getRoute(routeId) : null;
  const u = s.settings.units;

  // One day or one week, opened from the main screen: { unit, from }
  const span = ctx.params.span || null, from = span && new Date(span.from + 'T00:00:00'), to = span && endOf(span.unit, from);
  const acts = span ? ridesIn(s.activities, from, to) : s.activities.filter((a) => !routeId || a.routeId === routeId);
  const best = new Set(acts.filter(isBestRide).map((a) => a.id));
  const isPB = (a) => best.has(a.id);
  const lapCount = (a) => lapsOf(a).filter((l) => l.ok).length;
  const open = (a, extra) => ctx.router.go('ride', { routeId: a.routeId, reverse: a.reverse, ...extra });
  const replay = async (a) => { const samples = await samplesOf(a.id); if (samples) open(a, { mode: 'replay', activityId: a.id, samples }); else toast(noRecording()); };
  const remove = (a) => {
    const redraw = () => ctx.router.go('history', ctx.params);
    deleteActivity(a.id); redraw();
    toast(t('Ride deleted'), 8000, { label: t('Undo'), onClick: () => { restore('activities', a.id); redraw(); } });
  };
  const more = (a) => sheet(`${a.routeName}, ${fmtDate(a.date)}`, [
    getRoute(a.routeId) ? { label: t('Ride again'), hint: t('The same course and direction.'), onClick: () => open(a, {}) } : null,
    getRoute(a.routeId) && lapCount(a) ? { label: t('Chase this ride'), hint: t('Its best lap rides with you on the map.'), onClick: () => open(a, { ghostId: a.id }) } : null,
    getRoute(a.routeId)?.course === 'free' ? { label: t('Save as a course'), hint: t('The streets you took, to ride again for a time.'), onClick: async () => { const x = await samplesOf(a.id); if (x) saveAsCourse(a, x); else toast(noRecording()); } } : null,
    a.intervals?.length ? { label: t('Workout blocks'), hint: t('How well you held each one.'), onClick: () => sheet(a.workoutName, [], intervalRows(a.intervals)) } : null,
    { label: t('Save as a TCX file'), hint: matchFeed([a], s.feed).some((g) => g.rides.length && stravaUrl(g.act)) ? t('Strava already has this ride, so adding it would show it twice.') : t('For Strava, Garmin Connect and others.'), onClick: () => exportTcx([a]) },
    { label: t('Delete'), danger: true, onClick: () => remove(a) }
  ]);

  const COLS = [
    { id: 'date', desc: true, sort: (a) => Date.parse(a.date), label: t('Ride'), cell: (a) => div({ class: 't-name with-pic' }, [
      rideImage(a),
      el('span', {}, a.reverse ? t('{route}, reversed', { route: a.routeName }) : a.routeName),
      isPB(a) ? el('span', { class: 'badge badge-pb' }, t('Best')) : null,
      a.race ? el('span', { class: 'badge badge-virtual' }, t('{kind}: {place} of {total}', { kind: raceKind(a.race.kind), place: num(a.race.place), total: num(a.race.of) })) : null,
      a.workoutName ? el('span', { class: 'badge badge-virtual', title: t('Structured workout') }, a.workoutName) : null,
      div({ class: 't-sub' }, fmtDateTime(a.date) + ([...new Set([a.source, ...Object.values(a.sources || {})])].filter(Boolean).map((x) => `, ${x}`).join(''))),
      a.aiReview ? aiReviewBlock(a.aiReview) : null
    ]) },
    { id: 'laps', desc: true, sort: lapCount, label: t('Laps'), align: 'right', cell: (a) => String(lapCount(a)) },
    { id: 'lap', sort: (a) => a.lapTimeS, label: t('Best lap'), align: 'right', cell: (a) => (a.lapTimeS != null ? formatTime(a.lapTimeS) : '–') },
    { id: 'time', desc: true, sort: (a) => a.durationS, label: t('Duration'), align: 'right', cell: (a) => formatTime(a.durationS) },
    { id: 'distance', desc: true, sort: (a) => a.distanceM, label: t('Distance'), align: 'right', cell: (a) => formatString('distance', a.distanceM, u) },
    { id: 'ideal', desc: true, sort: (a) => a.ideal?.mid, label: t('Ideal distance'), align: 'right', cell: (a) => { if (!a.ideal) return '–'; const i = idealText(a.ideal, u); return el('span', {}, [i.text + (a.ideal.est ? ' *' : ''), div({ class: 't-sub' }, i.range)]); } },
    { id: 'power', desc: true, sort: (a) => a.avgPower, label: t('Avg Power'), align: 'right', cell: (a) => formatString('power', a.avgPower, u) },
    { id: 'speed', desc: true, sort: (a) => a.avgSpeed, label: t('Avg Speed'), align: 'right', cell: (a) => formatString('speed', a.avgSpeed, u) },
    { id: 'climb', desc: true, sort: (a) => a.ascentM, label: t('Climb'), align: 'right', cell: (a) => formatString('altitude', a.ascentM, u) },
    { label: '', cell: (a) => {
      const missing = !getRoute(a.routeId);
      return div({ class: 't-actions' }, [
        missing ? el('span', { class: 'dim small' }, t('route deleted')) : btn(t('Replay'), () => replay(a), 'btn'),
        btn(t('More'), () => more(a), 'btn ghost')
      ]);
    } }
  ];

  const rows = acts.map((a) => ({ ...a, _rowClass: isPB(a) ? 'is-pb' : null }));

  fillRidePictures((a) => { document.querySelector(`[data-ride="${CSS.escape(a.id)}"]`)?.replaceWith(rideImage(a)); });
  return screen(route ? route.name : t('History'), ctx, [
    span ? spanCard(ctx, s, span, from, to, acts) : null,
    route ? div({ class: 'hint' }, t('Your best is your fastest full lap in each direction.')) : null,
    acts.length && !span ? div({ class: 'table-note' }, t.n('{n} ride, {dist} in all', '{n} rides, {dist} in all', acts.length, { dist: formatString('distance', acts.reduce((sum, a) => sum + a.distanceM, 0), u) })) : null,
    route || span ? null : div({ class: 'row', style: { margin: '.6rem 0' } }, [btn(t('Power and fitness'), () => ctx.router.go('form'), 'btn ghost'), btn(t('Company on the road'), () => ctx.router.go('company'), 'btn ghost')]),
    table(COLS, rows, { page: 30, empty: span ? t('No rides then.') : t('Your rides will show up here. Pick a route to start one.'), sort: s.settings.sort.history || { by: 'date', desc: true }, onSort: (v) => { s.settings.sort.history = v; save(); } }),
    acts.some((a) => a.ideal?.est) ? div({ class: 'hint' }, t('* Worked out with your weight today, since none was saved with this ride.')) : null,
    route || span ? null : trashButton('activities', (d) => d.routeName && `${d.routeName}, ${fmtDateTime(d.date)}`, () => ctx.router.go('history', ctx.params)),
    route || span ? null : feedSection(ctx, u),
    route || span ? null : coachSection()
  ], { backTo: route ? 'routes' : 'menu' });
}
