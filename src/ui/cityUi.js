// Free ride in a real city: the page to choose where to start, and the panel on
// the ride screen with the next junction's ways out.
import { div, h, el, btn, tiles, sheet, screen, toast, askName } from './dom.js';
import { getState, getRoute, getWorkout, save, upsertRoute } from '../state.js';
import { CITIES, freeId, worldAt, kindAt, lineRoute, loadCity, nearest, pathProfile, unpack } from '../routes/city.js';
import { BUILTIN_WORKOUTS } from '../game/workouts.js';
import { cityFrame, paintCity } from '../world/cityMap.js';
import { courseImage } from './pictures.js';
import { pacerSheet } from './raceUi.js';
import { formatString } from '../game/units.js';
import { t, num } from '../i18n.js';

export const cityCredit = (city) => `${city.credit} ${t('The walls and windows are made up.')}${city.id === 'tokyo' ? ' ' + t('Most building heights in Tokyo are estimates.') : ''}`;
// Every street of a city this reader has ridden, on any day: street numbers.
export const streetsRidden = (city) => new Set(getState().activities.filter((a) => a.routeId === freeId(city)).flatMap((a) => a.streets || []));
export const sharedKm = (city, seen, roads = city.edges) => Math.round((100 * roads.reduce((m, e) => m + (seen.has(e.id) ? e.len : 0), 0)) / roads.reduce((m, e) => m + e.len, 0));

// i18n-keys: You have ridden {pct}% of its {dist} of road. It is orange on the map. | You have ridden {pct}% of its {dist} of streets. They are orange on the map.
// Where the last free ride there set out from, and who picks the turns.
export function startOf(id) { const c = getState().settings.city, p = CITIES[id].start ? c.starts?.[id] || CITIES[id].start : c; return { x: p.x, z: p.z, surprise: c.surprise }; }
function keepStart(id, from) { const c = getState().settings.city, { x, z } = from; c.surprise = from.surprise; if (CITIES[id].start) c.starts = { ...c.starts, [id]: { x, z } }; else Object.assign(c, { x, z }); save(); }

const SAYS = {
  newyork: () => t('Free ride: the real streets, buildings and hills. Turn wherever you like.'),
  paris: () => t('Free ride: boulevards, the Seine, the hill of Montmartre and the woods in the west.'),
  sanfrancisco: () => t('Free ride: very steep streets, painted houses and the Golden Gate Bridge.'),
  amsterdam: () => t('Free ride: canals, narrow houses and dozens of little bridges. Flat.'),
  tokyo: () => t('Free ride: the palace moats, shop signs, and expressways overhead.'),
  mallorca: () => t('Free ride: the hairpins of Sa Calobra, the mountains, and the lighthouse at Formentor.'),
  lofoten: () => t('Free ride: red fishing huts, steep mountains, bridges and northern lights.'),
  seasons: () => t('Free ride: four islands joined by bridges, always spring, summer, autumn and winter. One lap is a year.'),
  house: () => t('Free ride: you are as small as a thumb. Under the table, up the stairs and along the bookshelf.'),
  hollow: () => t('Free ride: in through a crystal cave, round and round up the inside of a volcano, and out over the rim.'),
  mirror: () => t('Free ride: an island with a seaside, a world’s fair and one long climb. Turn wherever you like.')
};
// A course is in the world where it starts.
const coursesIn = (id, world) => getState().routes.filter((r) => r.city === id && worldAt(id, r.line?.[0] / 10, r.line?.[1] / 10) === world);
// At the top of the route picker: the cities and islands, and the worlds beyond an island's doorways.
export function cityCards(ctx) {
  const card = (id, name, says, world) => {
    const course = coursesIn(id, world).find((r) => r.bundled), open = () => { const from = startOf(id); if (worldAt(id, from.x, from.z) !== world) keepStart(id, { ...(world || CITIES[id]).start, surprise: from.surprise }); ctx.router.go('city', { city: id }); };
    return el('button', { class: 'city-card', onclick: open }, [course ? courseImage(course) : null, el('span', { class: 'city-text' }, [el('strong', {}, name), el('span', {}, says)])]);
  };
  return Object.entries(CITIES).flatMap(([id, c]) => [card(id, c.name, SAYS[id](), null), ...Object.entries(c.worlds || {}).map(([k, w]) => card(id, t(w.name), SAYS[k](), w))]);
}

// Tap the map, or pick a place, to start there.
export function renderCity(ctx) {
  const s = getState(), id = CITIES[ctx.params.city] ? ctx.params.city : Object.keys(CITIES)[0], from = startOf(id), made = CITIES[id].made, world = worldAt(id, from.x, from.z), part = world?.box || CITIES[id].box || null, name = world ? t(world.name) : CITIES[id].name, here = (x, z) => worldAt(id, x, z) === world, u = s.settings.units, seen = streetsRidden(id);
  const map = el('canvas', { class: 'city-map' + (made ? ' wide' : ''), role: 'img', 'aria-label': t('Map of {city}. Tap where you want to start.', { city: name }) }), where = el('strong'), body = div({}, [div({ class: 'hint' }, t('Loading the map…'))]);
  let city = null, f = null;
  const ride = (extra = {}) => ctx.router.go('ride', { routeId: freeId(id), ...extra });
  const place = () => { const at = nearest(city, from.x, from.z), e = city.edges[at.e], near = city.places.find((p) => Math.hypot(p.x - from.x, p.z - from.z) < 5); return near ? near.name : e.name || t('A path in the park'); };
  function draw() {
    if (!map.isConnected) return; const dpr = Math.min(3, devicePixelRatio || 1), W = map.clientWidth, H = map.clientHeight, g = map.getContext('2d'); if (!g || !W) return;
    if (map.width !== Math.round(W * dpr)) { map.width = Math.round(W * dpr); map.height = Math.round(H * dpr); } g.setTransform(dpr, 0, 0, dpr, 0, 0);
    f = cityFrame(city, W, H, 8, part); paintCity(g, f, city, { ridden: seen }); const px = (x, z) => [(x - f.x0) * f.scale, (z - f.z0) * f.scale];
    for (const p of city.places) { const [x, y] = px(p.x, p.z); g.beginPath(); g.arc(x, y, 4, 0, 7); g.fillStyle = '#33466f'; g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.stroke(); }
    const [x, y] = px(from.x, from.z); g.beginPath(); g.arc(x, y - 14, 9, Math.PI * 0.85, Math.PI * 0.15); g.lineTo(x, y); g.closePath(); g.fillStyle = '#d9402b'; g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke();
    where.textContent = t('Start: {place}', { place: place() });
  }
  const start = (x, z) => { from.x = Math.round(x); from.z = Math.round(z); keepStart(id, from); draw(); };
  map.addEventListener('click', (e) => { if (!f) return; const r = map.getBoundingClientRect(), at = nearest(city, (e.clientX - r.left) / f.scale + f.x0, (e.clientY - r.top) / f.scale + f.z0), E = city.edges[at.e], i = E.s.findIndex((v) => v >= at.at); start(...E.pts[Math.max(0, i)]); });
  const redraw = () => draw(); addEventListener('resize', redraw); ctx.onCleanup(() => removeEventListener('resize', redraw));
  const work = loadCity(id).then((c) => {
    city = c; const b = c.bounds; map.classList.toggle('wide', made || b.maxX - b.minX > b.maxZ - b.minZ); const courses = coursesIn(id, world), roads = c.edges.filter((e) => !e.door && here(e.pts[0][0], e.pts[0][1]));
    body.replaceChildren(...[
      where,
      div({ class: 'row' }, [btn(t('Free ride'), () => ride()), btn(t('Choose a place'), () => placeSheet({ places: city.places.filter((p) => here(p.x, p.z)) }, t('Where do you want to start?'), null, (p) => start(p.x, p.z)), 'btn ghost'), btn(t('Ride with a pacer'), () => pacerSheet(null, (pacer) => ride({ pacer })), 'btn ghost'), btn(t('Do a workout here'), () => sheet(t('Do a workout here'), [...s.workouts, ...BUILTIN_WORKOUTS.map((w) => getWorkout(w.id))].map((w) => ({ label: w.name, onClick: () => ride({ workoutId: w.id }) }))), 'btn ghost')]),
      div({ class: 'field' }, [el('label', {}, t('At each junction')), tiles([{ value: false, label: t('I choose'), hint: t('Straight on unless you say otherwise') }, { value: true, label: t('Surprise me'), hint: made ? t('Turns are picked for you, new roads first') : t('Turns are picked for you, new streets first') }], from.surprise, (v) => { from.surprise = v; keepStart(id, from); })]),
      div({ class: 'hint' }, roads.some((e) => seen.has(e.id)) ? t(made ? 'You have ridden {pct}% of its {dist} of road. It is orange on the map.' : 'You have ridden {pct}% of its {dist} of streets. They are orange on the map.', { pct: num(sharedKm(city, seen, roads)), dist: formatString('distance', roads.reduce((m, e) => m + e.len, 0), u) }) : made ? t('Every road you ride turns orange on this map.') : t('Every street you ride turns orange on this map.')),
      courses.length ? div({}, [h(2, t('Courses here')), div({ class: 'course-grid' }, courses.map((r) => el('button', { class: 'course-card course-open', onclick: () => ctx.router.go('course', { routeId: r.id }) }, [courseImage(r), el('strong', {}, r.name)])))]) : null,
      city.credit ? div({ class: 'hint' }, cityCredit(city)) : null
    ].filter(Boolean));
    draw();
  }).catch((e) => { console.warn('City not loaded:', e.message); body.replaceChildren(div({ class: 'hint' }, t('The map could not be loaded. Check your connection and try again.')), btn(t('Try again'), () => ctx.router.go('city', ctx.params))); });
  globalThis.appFont?.busy?.(work, t('Loading the map…'));
  return screen(name, ctx, [div({ class: 'city-page' }, [map, body])], { backTo: 'routes' });
}

// Landmarks, nearest first when we know where you are.
export function placeSheet(city, title, me, onPick, first = []) {
  const u = getState().settings.units, d = (p) => Math.hypot(p.x - me.x, p.z - me.z), list = me ? [...city.places].sort((a, b) => d(a) - d(b)) : city.places;
  return sheet(title, [...first, ...list.map((p) => ({ label: p.name, hint: me ? t('{dist} away', { dist: formatString('distance', d(p), u) }) : null, onClick: () => onPick(p) }))]);
}

// On the ride screen: the ways out of the next junction as large buttons, the chosen one lit.
export function junctionPanel({ session, city, onLead }) {
  const head = el('span', { class: 'junction-head' }), ways = div({ class: 'junction-ways' }), cancel = btn(t('Cancel'), () => session().steer(null), 'btn small ghost');
  const lead = btn(t('Take me there'), () => { const s = session(); if (s.roam.target) { s.leadTo(null); return; } const p = s.profile.points[0], me = s.roam.profile.points.find((q) => q.s >= s.pos) || p; placeSheet(city, t('Take me there'), me, (x) => { s.leadTo(x); onLead(x); }, [{ label: t('Back to the start'), onClick: () => { const x = { name: t('the start'), x: s.home.x, z: s.home.z }; s.leadTo(x); onLead(x); } }]); }, 'btn small ghost');
  const surprise = btn(t('Surprise me'), () => { const s = session(); s.setSurprise(!s.roam.surprise); }, 'btn small ghost');
  const root = div({ class: 'junction' }, [div({ class: 'junction-top' }, [head, cancel, lead, surprise]), ways]); let drawn = '';
  return { root, update(j) {
    if (!j) return; const u = getState().settings.units, metres = j.dist > 1500 ? formatString('distance', j.dist, u) : u.distance === 'mi' ? formatString('altitude', Math.round(j.dist / 10) * 10, { ...u, altitude: 'ft' }) : t('{n} m', { n: num(Math.round(j.dist / 10) * 10) });
    head.textContent = j.wish ? (j.wish === 'left' ? t('Left at the next junction that has one') : t('Right at the next junction that has one')) : t('Junction in {dist}', { dist: metres });
    cancel.style.display = j.wish ? '' : 'none'; lead.textContent = j.target ? t('Stop leading me') : t('Take me there'); surprise.setAttribute('aria-pressed', String(j.surprise)); surprise.classList.toggle('ghost', !j.surprise);
    ways.style.display = j.dist > 1500 && !j.wish ? 'none' : ''; // far off yet
    const key = [j.leg, j.taken?.e, j.taken?.d].join(); if (key === drawn) return; drawn = key;
    ways.replaceChildren(...j.exits.map((x) => { const name = x.name || t('Path'), label = x.side === 'left' ? t('Left: {street}', { street: name }) : x.side === 'right' ? t('Right: {street}', { street: name }) : x.side === 'back' ? t('Turn round') : t('Straight on: {street}', { street: name });
      return el('button', { class: 'junction-way' + (x === j.taken ? ' on' : ''), 'aria-pressed': String(x === j.taken), 'aria-label': label, onclick: () => session().takeExit(x) }, [el('span', { class: 'junction-arrow', 'aria-hidden': 'true', style: { transform: `rotate(${x.turn}rad)` } }, '↑'), el('span', {}, name)]); }));
  } };
}
// A free ride kept as a course of your own, to ride again for a time.
export async function saveAsCourse(act, samples) {
  const id = getRoute(act.routeId)?.city, path = samples?.[0]?.path; if (!id || !path) return;
  const city = await loadCity(id), line = unpack(path, 4).map((p) => p.slice(0, 3)); if (pathProfile(path).gaps.length) { toast(t('This ride went through a doorway, so it cannot be kept as a course.')); return; }
  askName(t('Name your course'), t('{city}: my course', { city: city.name }), (name) => { upsertRoute(lineRoute({ id: `city-${crypto.randomUUID()}`, name, city: id, line, kind: (p) => kindAt(city, p[0], p[1]) })); toast(t('Saved. {name} is in your routes.', { name })); });
}

// The ride screen needs the city before it can draw anything.
export function awaitCity(ctx, id, again) {
  const work = loadCity(id).then(() => { if (box.isConnected) again(); }).catch(() => { if (box.isConnected) { toast(t('The map could not be loaded. Check your connection and try again.')); ctx.router.go('routes'); } }), box = div({ class: 'screen' }, div({ class: 'screen-body hint' }, t('Loading the map…')));
  globalThis.appFont?.busy?.(work, t('Loading the map…')); return box;
}
