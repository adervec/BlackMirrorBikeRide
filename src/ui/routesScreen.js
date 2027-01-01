import { trashButton } from './trash.js';
import { div, el, btn, screen, table, sheet, toast, tiles, h, select, sortRows, askName } from './dom.js';
import { getState, save, undeleteRoute, deleteRoute, upsertRoute, getPB, getRoute, activityCountForRoute, activePlayer } from '../state.js';
import { courseType, endsMeet, lapLength } from '../routes/course.js';
import { detectClimbs, climbId } from '../routes/climbs.js';
import { pbForRoute } from '../game/activity.js';
import { totalDistance } from '../routes/virtualRoute.js';
import { SKYBOXES } from '../routes/skyboxes.js';
import { BIOMES } from '../routes/biomes.js';
import { formatTime, formatString, toUnit, unitSymbol } from '../game/units.js';
import { exportRoute, exportAllRoutes, parseRoutesFile, cloneRoute } from '../routes/io.js';
import { raceSheet, pacerSheet } from './raceUi.js';
import { courseImage, coursePictures, fillCoursePictures, routeShape } from './pictures.js';
import { cityCards } from './cityUi.js';
import { Minimap } from '../world/minimap.js';
import { markUnit } from './mapPanel.js';
import { hillPicture, onCourse } from './workoutUi.js';
import { courseSeconds } from '../game/fit.js';
import { buildProfile } from '../routes/virtualRoute.js';
import { t, num } from '../i18n.js';

const times = new Map(); // course and rider -> seconds a steady lap takes
// What both the picker and a course's own page need to know and can do.
function courseTools(ctx) {
  const s = getState();
  // One lap's distance and climbing: both ways on an out and back.
  const both = (r) => courseType(r) === 'outback';
  const ascentOf = (r) => r.segments.reduce((m, seg) => m + (seg.gradient > 0 || both(r) ? Math.abs(seg.gradient) * seg.length : 0), 0);
  const terrainOf = (r) => [...new Set(r.segments.map((seg) => BIOMES[seg.biome]?.label || seg.biome))];
  const typeName = { loop: t('Loop'), outback: t('Out and back'), oneway: t('One way') };
  const u = s.settings.units;
  const lastRidden = new Map();
  for (const a of s.activities) { const at = Date.parse(a.date); if (!(lastRidden.get(a.routeId) >= at)) lastRidden.set(a.routeId, at); }
  // The best lap either way round; failing that, a time from when it was ridden one way only.
  const bestOf = (r) => {
    const times = [false, true].map((rev) => getPB(r.id, rev)?.lapTimeS).filter((x) => x != null);
    if (times.length) return { time: Math.min(...times) };
    const one = both(r) && pbForRoute(s.activities, r.id, false, { len: totalDistance(r), v: r.version || 1 });
    return one ? { time: one.lapTimeS, oneWay: true } : null;
  };
  const ride = (r, extra = {}) => ctx.router.go('ride', { routeId: r.id, reverse: false, ...extra });

  // One climb on its own, made easier or harder by changing its height.
  function pickClimb(r, go = ride) {
    sheet(t('Which climb?'), detectClimbs(r.segments).map((c, n) => ({ label: t('{len} at {grade}%', { len: formatString('distance', c.length, u), grade: num(c.avgGrade * 100, 1) }), hint: t('{up} up, starts at {dist}', { up: formatString('altitude', c.ascent, u), dist: formatString('distance', c.start, u) }),
      onClick: () => sheet(t('How steep?'), [50, 75, 100, 125].map((pct) => { const best = pbForRoute(s.activities, climbId(r.id, n, pct), false); return { label: `${num(pct)}%`, hint: [formatString('altitude', (c.ascent * pct) / 100, u), best ? t('best {time}', { time: formatTime(best.lapTimeS) }) : null].filter(Boolean).join(', '), onClick: () => go(getRoute(climbId(r.id, n, pct))) }; })) })));
  }

  function more(r) {
    const ridden = activityCountForRoute(r.id) > 0;
    const setType = (type) => { upsertRoute({ ...r, course: type }); ctx.router.go('routes'); };
    sheet(r.name, [
      { label: t('Preview'), hint: t('Watch a fly-through. No pedalling, nothing saved.'), onClick: () => ride(r, { mode: 'preview' }) },
      { label: t('Ride in reverse'), hint: t('The same course the other way.'), onClick: () => ride(r, { reverse: true }) },
      { label: t('Set the number of laps'), hint: t('The ride ends by itself.'), onClick: () => sheet(t('How many laps?'), [1, 2, 3, 5, 10, 20].map((n) => ({ label: t.n('{n} lap', '{n} laps', n), hint: formatString('distance', lapLength(r) * n, u), onClick: () => ride(r, { laps: n }) }))) },
      { label: t('Race computer riders'), hint: t('10 to 100 of them, as strong as you choose.'), onClick: () => raceSheet(r, (x) => ride(r, x)) },
      { label: t('Ride with a pacer'), hint: t('Someone to follow at steady watts.'), onClick: () => pacerSheet(null, (pacer) => ride(r, { pacer })) },
      { label: t('Do a workout here'), hint: t('At its own length or fitted to this course.'), onClick: () => ctx.router.go('workouts', { routeId: r.id }) },
      { label: later(r) ? t('Remove from Ride later') : t('Ride later'), hint: t('Keep it on a list for another day.'), onClick: () => { toggleLater(r); ctx.router.go(ctx.router.current, ctx.params); } },
      detectClimbs(r.segments).length ? { label: t('Ride one of its climbs'), hint: t('Just the climb, at half to one and a quarter of its height.'), onClick: () => pickClimb(r) } : null,
      detectClimbs(r.segments).length ? { label: t('Race up one of its climbs'), hint: t('Computer riders, on just the climb.'), onClick: () => pickClimb(r, (c) => raceSheet(c, (x) => ride(c, x))) } : null,
      { label: t('Practice with the simulator'), hint: t('Ride with made-up watts.'), onClick: () => ride(r, { practice: true }) },
      ridden ? { label: t('History'), hint: t('Your rides on this course.'), onClick: () => ctx.router.go('history', { routeId: r.id }) } : null,
      ...(r.bundled ? [] : ['loop', 'outback', 'oneway'].filter((x) => x !== courseType(r) && (x !== 'loop' || endsMeet(r))).map((x) => ({ label: t('Make it: {type}', { type: typeName[x] }), hint: t('Now: {type}', { type: typeName[courseType(r)] }), onClick: () => setType(x) }))),
      r.city && !r.bundled ? { label: t('Rename'), onClick: () => askName(t('Rename'), r.name, (name) => { upsertRoute({ ...r, name }); ctx.router.go('routes'); }) } : null,
      r.city ? null : { label: t('Edit'), hint: ridden ? t('Locked, because you have rides on it. Copy it to change it.') : null, disabled: ridden, onClick: () => ctx.router.go(r.type === 'real' ? 'real' : 'builder', { routeId: r.id }) },
      { label: t('Copy'), onClick: () => { upsertRoute(cloneRoute(r)); ctx.router.go('routes'); } },
      { label: t('Save to file'), onClick: () => exportRoute(r) },
      { label: t('Delete'), danger: true, onClick: () => {
        deleteRoute(r.id); ctx.router.go('routes');
        toast(t('{name} deleted', { name: r.name }), 8000, { label: t('Undo'), onClick: () => { undeleteRoute(r); ctx.router.go('routes'); } });
      } }
    ]);
  }

  const later = (r) => s.settings.later.includes(r.id);
  const toggleLater = (r) => { s.settings.later = later(r) ? s.settings.later.filter((id) => id !== r.id) : [...s.settings.later, r.id]; save(); };
  const lapTime = (r) => {
    const p = activePlayer(), key = [r.id, r.version, p.ftpW, p.weightKg].join();
    if (!times.has(key)) times.set(key, courseSeconds(onCourse(r), 0.7 * p.ftpW));
    return times.get(key);
  };
  return { s, u, both, ascentOf, terrainOf, typeName, lastRidden, bestOf, ride, pickClimb, more, later, toggleLater, lapTime };
}

const SORTS = () => ({ last: t('Last ridden'), name: t('Name'), distance: t('Distance'), climb: t('Climbing'), steep: t('Steepness'), time: t('Time it takes you'), rides: t('Times ridden'), best: t('Best time'), new: t('Newest') });
const NONE = { length: '', climb: '', time: '', place: '', later: false };

export function renderRoutes(ctx) {
  const x = courseTools(ctx), { s, u, ascentOf, terrainOf, typeName, lastRidden, bestOf, ride, more, later, lapTime } = x, pk = s.settings.picker, open = (r) => ctx.router.go('course', { routeId: r.id });
  // hidden file input for import
  const fileInput = el('input', {
    type: 'file', accept: '.json,application/json', style: { display: 'none' },
    onchange: async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const routes = parseRoutesFile(await file.text());
        if (!routes.length) throw new Error(t('No valid routes found in file.'));
        routes.forEach((r) => upsertRoute(r));
        ctx.router.go('routes');
      } catch (err) { toast(t('Import failed: {error}', { error: err.message })); }
    }
  });

  const steepest = (r) => Math.max(0, ...r.segments.filter((seg) => seg.length >= 100).map((seg) => (x.both(r) ? Math.abs(seg.gradient) : seg.gradient) || 0));
  // The list and the tiles sort alike; courses with nothing to sort on go last.
  const value = { last: (r) => lastRidden.get(r.id) ?? null, name: (r) => r.name, distance: lapLength, climb: ascentOf, steep: steepest, time: lapTime, rides: (r) => activityCountForRoute(r.id) || null, best: (r) => bestOf(r)?.time ?? null, new: (r) => s.routes.indexOf(r) };
  const COLS = [
    { id: 'name', sort: value.name, label: t('Route'), cell: (r) => div({ class: 't-name' }, [
      el('button', { class: 'link', onclick: () => open(r) }, r.name),
      el('span', { class: 'badge badge-virtual' }, typeName[courseType(r)]),
      div({ class: 't-sub' }, terrainOf(r).slice(0, 3).join(', '))
    ]) },
    { id: 'distance', sort: value.distance, label: t('Distance'), align: 'right', cell: (r) => formatString('distance', lapLength(r), u) },
    { id: 'climb', sort: value.climb, label: t('Climb'), align: 'right', cell: (r) => formatString('altitude', ascentOf(r), u) },
    { id: 'last', desc: true, sort: value.last, label: t('Rides'), align: 'right', cell: (r) => num(activityCountForRoute(r.id)) },
    { id: 'best', sort: value.best, label: t('Best'), align: 'right', cell: (r) => {
      const b = bestOf(r);
      return b ? div({}, [formatTime(b.time), b.oneWay ? div({ class: 't-sub' }, t('one way')) : null]) : '–';
    } },
    { label: '', cell: (r) => div({ class: 't-actions' }, [btn(t('Ride'), () => ride(r), 'btn'), btn(t('More'), () => more(r), 'btn ghost')]) }
  ];
  for (const id of ['steep', 'time', 'rides', 'new']) COLS.push({ id, sort: value[id], hidden: true }); // sorts the tiles offer without a column

  const card = (r) => {
    const b = bestOf(r), rides = activityCountForRoute(r.id);
    return div({ class: 'course-card' }, [
      el('button', { class: 'course-open', onclick: () => open(r), 'aria-label': t('{name}: pictures, map and climbs', { name: r.name }) }, [courseImage(r), later(r) ? el('span', { class: 'badge badge-pb course-later' }, t('Ride later')) : null]),
      div({ class: 'course-text' }, [
        el('strong', {}, r.name),
        el('span', {}, t('{dist}, {up} up', { dist: formatString('distance', lapLength(r), u), up: formatString('altitude', ascentOf(r), u) })),
        el('span', { class: 'dim' }, [typeName[courseType(r)], rides ? t.n('ridden {n} time', 'ridden {n} times', rides) : null, b ? t('best {time}', { time: formatTime(b.time) }) : null].filter(Boolean).join(', '))
      ]),
      div({ class: 'row' }, [btn(t('Ride'), () => ride(r), 'btn'), btn(t('More'), () => more(r), 'btn ghost')])
    ]);
  };

  // ---- the route finder ----
  const round = (kind, n) => `${num(Math.round(toUnit(kind, n, u[kind])))} ${unitSymbol(kind, u[kind])}`, km = (n) => round('distance', n * 1000), m = (n) => round('altitude', n), span = (list, f) => [{ value: '', label: t('Any') }, ...list.map(([lo, hi], i) => ({ value: String(i), label: lo === 0 ? t('Under {x}', { x: f(hi) }) : hi === Infinity ? t('Over {x}', { x: f(lo) }) : t('{a} to {b}', { a: f(lo), b: f(hi) }) }))];
  const LEN = [[0, 10], [10, 25], [25, 50], [50, Infinity]], UP = [[0, 100], [100, 400], [400, 1000], [1000, Infinity]], MIN = [[0, 30], [30, 60], [60, 90], [90, Infinity]], within = (v, [lo, hi]) => v >= lo && v < hi;
  const passes = (r) => (!pk.length || within(lapLength(r) / 1000, LEN[pk.length])) && (!pk.climb || within(ascentOf(r), UP[pk.climb])) && (!pk.time || within(lapTime(r) / 60, MIN[pk.time])) && (!pk.place || terrainOf(r).includes(pk.place)) && (!pk.later || later(r));
  const active = () => ['length', 'climb', 'time', 'place', 'later'].filter((k) => pk[k]).length;
  const finder = () => {
    const field = (label, control) => div({ class: 'field' }, [el('label', {}, label), control]), set = (k) => (v) => { pk[k] = v; save(); renderList(); finderBtn(); };
    const body = div({ class: 'race-setup' }), fill = () => body.replaceChildren(
      field(t('One lap'), tiles(span(LEN, km), pk.length, set('length'))), field(t('Climbing'), tiles(span(UP, m), pk.climb, set('climb'))),
      field(t('Time it takes you at a steady effort'), tiles(span(MIN, (n) => t('{n} min', { n: num(n) })), pk.time, set('time'))),
      field(t('Place'), select([{ value: '', label: t('Any') }, ...[...new Set(s.routes.flatMap(terrainOf))].sort().map((v) => ({ value: v, label: v }))], pk.place, set('place'))),
      field(t('Ride later'), tiles([{ value: false, label: t('All courses') }, { value: true, label: t('Only my Ride later list'), hint: num(s.settings.later.length) }], pk.later, set('later'))),
      btn(t('Clear all'), () => { Object.assign(pk, NONE); save(); fill(); renderList(); finderBtn(); }, 'btn ghost'));
    fill(); sheet(t('Find a route'), [], body);
  };
  const filterBtn = btn('', finder, 'btn ghost'), finderBtn = () => { filterBtn.textContent = active() ? t('Filters ({n})', { n: active() }) : t('Filters'); };
  const sortBtn = btn('', () => sheet(t('Sort by'), Object.entries(SORTS()).map(([by, label]) => ({ label, hint: s.settings.sort.routes?.by === by ? t('Tap again to turn it round') : null, onClick: () => { const now = s.settings.sort.routes; s.settings.sort.routes = { by, desc: now?.by === by ? !now.desc : ['last', 'rides', 'new'].includes(by) }; save(); renderList(); } }))), 'btn ghost');
  const viewBtn = btn('', () => { pk.view = pk.view === 'list' ? 'tiles' : 'list'; save(); renderList(); }, 'btn ghost');

  const list = div(), count = div({ class: 'table-note' }); let q = '';
  function renderList() {
    const needle = q.trim().toLowerCase(), sort = s.settings.sort.routes || { by: 'last', desc: true };
    const shown = s.routes.filter((r) => passes(r) && (!needle || r.name.toLowerCase().includes(needle) || terrainOf(r).some((name) => name.toLowerCase().includes(needle)))).sort((a, b) => a.name.localeCompare(b.name));
    const none = needle ? t('No route matches “{q}”.', { q }) : t('No route fits these filters.');
    list.replaceChildren(pk.view === 'list' ? table(COLS.filter((c) => !c.hidden), sortRows(COLS, shown, sort), { empty: none, sort: COLS.some((c) => !c.hidden && c.id === sort.by) ? sort : null, onSort: (v) => { s.settings.sort.routes = v; save(); renderButtons(); } })
      : shown.length ? div({ class: 'course-grid' }, sortRows(COLS, shown, sort).map(card)) : div({ class: 'empty' }, none));
    count.textContent = shown.length < s.routes.length ? t.n('{shown} of {n} route', '{shown} of {n} routes', s.routes.length, { shown: shown.length }) : t.n('{n} route', '{n} routes', s.routes.length);
    renderButtons();
  }
  function renderButtons() { const sort = s.settings.sort.routes || { by: 'last' }; sortBtn.textContent = t('Sort: {by}', { by: SORTS()[sort.by] || SORTS().name }); viewBtn.textContent = pk.view === 'list' ? t('Show pictures') : t('Show as a list'); }
  const search = el('input', { type: 'search', enterkeyhint: 'search', placeholder: t('Search by name or terrain'), oninput: (e) => { q = e.target.value; renderList(); } });
  finderBtn(); renderList();
  if (s.routes.some((r) => !r.bundled)) fillCoursePictures(() => { if (ctx.router.current === 'routes' && !document.querySelector('dialog[open]')) renderList(); });

  return screen(t('Choose a route'), ctx, [
    div({ class: 'city-cards' }, cityCards(ctx)),
    s.routes.length ? div({ class: 'field' }, [search, div({ class: 'row' }, [filterBtn, sortBtn, viewBtn]), count]) : null,
    s.routes.length ? list : div({ class: 'empty' }, t('No routes yet. Build one below.')),
    div({ class: 'row' }, [
      btn(t('Build a route'), () => ctx.router.go('builder')),
      btn(t('Import a GPX file'), () => ctx.router.go('real'), 'btn ghost'),
      btn(t('Import from file'), () => fileInput.click(), 'btn ghost'),
      s.routes.length ? btn(t('Save all to a file'), () => exportAllRoutes(s.routes), 'btn ghost') : null,
      trashButton('routes', (d) => d.name, () => ctx.router.go('routes')),
      fileInput
    ]),
    div({ class: 'hint' }, t('Your routes are kept in this browser. Save them to a file to back them up or share them.'))
  ]);
}

// ---- one course: pictures along the way, map, hills, climbs, best times ----
export function renderCourse(ctx) {
  const x = courseTools(ctx), { s, u } = x, r = getRoute(ctx.params.routeId);
  if (!r) { queueMicrotask(() => ctx.router.go('routes')); return div(); }
  const gallery = div({ class: 'gallery' }, [div({ class: 'pic' }, [routeShape(r)])]), map = el('canvas', { class: 'course-map', role: 'img', 'aria-label': t('Map of the course') }), hills = el('canvas', { class: 'wo-hills', 'aria-hidden': 'true' });
  coursePictures(r).then((all) => { if (all.length) gallery.replaceChildren(...all.map((src, i) => div({ class: 'pic has' }, [el('img', { src, alt: t('{name}, picture {n}', { name: r.name, n: i + 1 }), width: 640, height: 360 })]))); });
  requestAnimationFrame(() => {
    if (!map.isConnected || !map.getContext?.('2d')) return;
    const profile = buildProfile(r), mini = new Minimap(map); mini.unit = markUnit(u); mini.setOptions({ ...s.settings.map, near: false, view: 'steepness' }); mini.setProfile(profile, '#ffcc00', courseType(r)); mini.render(0);
    const on = onCourse(r); hillPicture(hills, on, { steps: [], length: on.course.lapLen });
  });
  const fact = (label, v) => div({ class: 'summary-stat' }, [div({ class: 'summary-val' }, v), div({ class: 'summary-lab' }, label)]), climbs = detectClimbs(r.segments);
  const best = [false, true].map((rev) => [rev, getPB(r.id, rev)?.lapTimeS]).filter(([, v]) => v != null);
  const laterBtn = btn('', () => { x.toggleLater(r); label(); }, 'btn ghost'), label = () => { laterBtn.textContent = x.later(r) ? t('Remove from Ride later') : t('Ride later'); }; label();
  return screen(r.name, ctx, [
    gallery,
    div({ class: 'row' }, [btn(t('Ride'), () => x.ride(r)), btn(t('Preview'), () => x.ride(r, { mode: 'preview' }), 'btn ghost'), laterBtn, btn(t('More'), () => x.more(r), 'btn ghost')]),
    div({ class: 'summary-grid' }, [
      fact(t('One lap'), formatString('distance', lapLength(r), u)), fact(t('Climbing'), formatString('altitude', x.ascentOf(r), u)), fact(t('Course'), x.typeName[courseType(r)]),
      fact(t('A steady lap takes you'), formatTime(x.lapTime(r))), fact(t('Times ridden'), num(activityCountForRoute(r.id))),
      ...best.map(([rev, v]) => fact(rev ? t('Best lap, reversed') : t('Best lap'), formatTime(v)))
    ]),
    div({ class: 'course-maps' }, [map, hills]),
    div({ class: 'hint' }, x.terrainOf(r).join(', ')),
    climbs.length ? div({}, [h(2, t('Climbs')), div({ class: 'sheet-items' }, climbs.map((c) => el('button', { class: 'sheet-item', onclick: () => x.pickClimb(r) }, [el('strong', {}, t('{len} at {grade}%', { len: formatString('distance', c.length, u), grade: num(c.avgGrade * 100, 1) })), el('span', {}, t('{up} up, starts at {dist}', { up: formatString('altitude', c.ascent, u), dist: formatString('distance', c.start, u) }))])))]) : null
  ], { backTo: 'routes' });
}
