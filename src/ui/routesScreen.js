import { trashButton } from './trash.js';
import { div, el, btn, screen, table, sheet, toast } from './dom.js';
import { getState, save, undeleteRoute, deleteRoute, upsertRoute, getPB, getRoute, activityCountForRoute } from '../state.js';
import { courseType, endsMeet, lapLength } from '../routes/course.js';
import { detectClimbs, climbId } from '../routes/climbs.js';
import { pbForRoute } from '../game/activity.js';
import { totalDistance } from '../routes/virtualRoute.js';
import { SKYBOXES } from '../routes/skyboxes.js';
import { BIOMES } from '../routes/biomes.js';
import { formatTime, formatString } from '../game/units.js';
import { exportRoute, exportAllRoutes, parseRoutesFile, cloneRoute } from '../routes/io.js';
import { raceSheet, pacerSheet } from './raceUi.js';
import { t, num } from '../i18n.js';

export function renderRoutes(ctx) {
  const s = getState();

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
      } catch (err) { alert(t('Import failed: {error}', { error: err.message })); }
    }
  });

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
      detectClimbs(r.segments).length ? { label: t('Ride one of its climbs'), hint: t('Just the climb, at half to one and a quarter of its height.'), onClick: () => pickClimb(r) } : null,
      detectClimbs(r.segments).length ? { label: t('Race up one of its climbs'), hint: t('Computer riders, on just the climb.'), onClick: () => pickClimb(r, (c) => raceSheet(c, (x) => ride(c, x))) } : null,
      { label: t('Practice with the simulator'), hint: t('Ride with made-up watts.'), onClick: () => ride(r, { practice: true }) },
      ridden ? { label: t('History'), hint: t('Your rides on this course.'), onClick: () => ctx.router.go('history', { routeId: r.id }) } : null,
      ...(r.bundled ? [] : ['loop', 'outback', 'oneway'].filter((x) => x !== courseType(r) && (x !== 'loop' || endsMeet(r))).map((x) => ({ label: t('Make it: {type}', { type: typeName[x] }), hint: t('Now: {type}', { type: typeName[courseType(r)] }), onClick: () => setType(x) }))),
      { label: t('Edit'), hint: ridden ? t('Locked, because you have rides on it. Copy it to change it.') : null, disabled: ridden, onClick: () => ctx.router.go(r.type === 'real' ? 'real' : 'builder', { routeId: r.id }) },
      { label: t('Copy'), onClick: () => { upsertRoute(cloneRoute(r)); ctx.router.go('routes'); } },
      { label: t('Save to file'), onClick: () => exportRoute(r) },
      { label: t('Delete'), danger: true, onClick: () => {
        deleteRoute(r.id); ctx.router.go('routes');
        toast(t('{name} deleted', { name: r.name }), 8000, { label: t('Undo'), onClick: () => { undeleteRoute(r); ctx.router.go('routes'); } });
      } }
    ]);
  }

  const COLS = [
    { id: 'name', sort: (r) => r.name, label: t('Route'), cell: (r) => {
      const terrain = terrainOf(r);
      return div({ class: 't-name' }, [
        el('span', {}, r.name),
        el('span', { class: 'badge badge-virtual' }, typeName[courseType(r)]),
        r.type === 'real' ? el('span', { class: 'badge badge-real' }, 'GPX') : null,
        div({ class: 't-sub' }, terrain.slice(0, 3).join(', '))
      ]);
    } },
    { id: 'distance', sort: lapLength, label: t('Distance'), align: 'right', cell: (r) => formatString('distance', lapLength(r), u) },
    { id: 'climb', sort: ascentOf, label: t('Climb'), align: 'right', cell: (r) => formatString('altitude', ascentOf(r), u) },
    { id: 'last', desc: true, sort: (r) => lastRidden.get(r.id) ?? null, label: t('Rides'), align: 'right', cell: (r) => String(activityCountForRoute(r.id)) },
    { id: 'best', sort: (r) => bestOf(r)?.time ?? null, label: t('Best'), align: 'right', cell: (r) => {
      const b = bestOf(r);
      return b ? div({}, [formatTime(b.time), b.oneWay ? div({ class: 't-sub' }, t('one way')) : null]) : '–';
    } },
    { label: '', cell: (r) => div({ class: 't-actions' }, [
      btn(t('Ride'), () => ride(r), 'btn'),
      btn(t('More'), () => more(r), 'btn ghost')
    ]) }
  ];

  // The bundled library makes this list long, so filter it by name or terrain.
  const list = div();
  const count = div({ class: 'table-note' });
  function renderList(q = '') {
    const needle = q.trim().toLowerCase();
    const shown = s.routes.filter((r) => !needle ||
      r.name.toLowerCase().includes(needle) ||
      terrainOf(r).some((name) => name.toLowerCase().includes(needle)));
    list.innerHTML = '';
    // Courses you rode lately first, then the rest by name.
    const byName = [...shown].sort((a, b) => a.name.localeCompare(b.name));
    list.append(table(COLS, byName, { empty: t('No route matches “{q}”.', { q }), sort: s.settings.sort.routes || { by: 'last', desc: true }, onSort: (v) => { s.settings.sort.routes = v; save(); } }));
    count.textContent = needle
      ? t.n('{shown} of {n} route', '{shown} of {n} routes', s.routes.length, { shown: shown.length })
      : t.n('{n} route', '{n} routes', s.routes.length);
  }
  const search = el('input', {
    type: 'search', placeholder: t('Search by name or terrain'),
    oninput: (e) => renderList(e.target.value)
  });
  renderList();

  return screen(t('Choose a route'), ctx, [
    s.routes.length ? div({ class: 'field' }, [search, count]) : null,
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
