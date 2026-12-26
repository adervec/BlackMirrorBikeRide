// Pieces the workout screens share: the block picture, the sheet that ties a
// workout to a course, and how well each interval was held.
import { div, el, btn, tiles, sheet, select } from './dom.js';
import { getState, activePlayer, activeBike } from '../state.js';
import { ZONES, zoneOf, totalDuration } from '../game/workouts.js';
import { fitCourse, followRoad, byClock, bestLaps } from '../game/fit.js';
import { buildProfile, profileAt } from '../routes/virtualRoute.js';
import { courseType, lapLength, lapPos } from '../routes/course.js';
import { effortText } from './menuScreen.js';
import { formatString, formatTime } from '../game/units.js';
import { t, num } from '../i18n.js';

const share = (s, ftp) => (s.lo == null ? 0.65 : Math.max(s.lo, s.hi) / (s.abs ? ftp : 1));
export const blockColor = (s, ftp) => (s.lo == null ? '#8a93a8' : ZONES[zoneOf(share(s, ftp) * ftp, ftp) - 1].color);

// The blocks as bars: wide = long, tall = hard.
export function blockGraph(steps, ftp) {
  const total = steps.reduce((n, s) => n + s.dur, 0), peak = Math.max(1.2, ...steps.map((s) => share(s, ftp)));
  return div({ class: 'wo-graph wo-colored', 'aria-hidden': 'true' }, steps.map((s) => div({ class: 'wo-block' + (s.lo == null ? ' free' : ''), style: { flexBasis: `${(s.dur / total) * 100}%`, height: `${Math.max(8, (share(s, ftp) / peak) * 100)}%`, background: s.lo == null ? null : blockColor(s, ftp) } })));
}

export const onCourse = (route) => {
  const profile = buildProfile(route);
  return { course: { profile, type: courseType(route), total: profile.totalLength, lapLen: lapLength(route), airDensity: route.airDensity || 1.25 }, player: activePlayer(), bike: activeBike(), ftp: activePlayer().ftpW };
};

// What the session needs to ride `w` the chosen way, or null when it does not fit.
export function planned(w, route, fit, laps) {
  if (!fit) return { ...w };
  const on = onCourse(route), f = (fit === 'road' ? followRoad : fitCourse)(w, on, laps);
  return f.bad ? null : { ...w, steps: f.steps, fit, laps };
}

// How hard the whole thing is, as the main screen says it.
const hardness = (steps, ftp) => effortText(Math.pow(steps.reduce((n, s) => n + ((s.lo == null ? 0.65 : (s.lo + s.hi) / 2 / (s.abs ? ftp : 1)) ** 4) * s.dur, 0) / steps.reduce((n, s) => n + s.dur, 0), 0.25));

// The blocks standing on the hills they fall on.
export function hillPicture(canvas, on, plan) {
  const dpr = Math.min(3, devicePixelRatio || 1), W = canvas.clientWidth, H = canvas.clientHeight, c = canvas.getContext('2d'); if (!W) return;
  canvas.width = W * dpr; canvas.height = H * dpr; c.scale(dpr, dpr);
  const { profile, type, total, lapLen } = on.course, y = (d) => profileAt(profile, lapPos(type, total, type === 'oneway' ? d : d % lapLen).pos).y, ys = Array.from({ length: W + 1 }, (_, i) => y((i / W) * plan.length)), lo = Math.min(...ys), hi = Math.max(lo + 40, ...ys);
  const peak = Math.max(1.2, ...plan.steps.map((s) => share(s, on.ftp))); let from = 0;
  for (const s of plan.steps) { const x = (from / plan.length) * W, w = Math.max(1, ((s.to - from) / plan.length) * W - 1), h = (share(s, on.ftp) / peak) * (H - 34); c.fillStyle = blockColor(s, on.ftp); c.globalAlpha = s.lo == null ? 0.4 : 0.9; c.fillRect(x, H - 30 - h, w, h); from = s.to; }
  c.globalAlpha = 1; c.fillStyle = getComputedStyle(canvas).color; c.beginPath(); c.moveTo(0, H); ys.forEach((v, i) => c.lineTo(i, H - 4 - ((v - lo) / (hi - lo)) * 24)); c.lineTo(W, H); c.fill();
  c.fillStyle = getComputedStyle(canvas).color; for (let d = lapLen; d < plan.length - 1; d += lapLen) c.fillRect((d / plan.length) * W, 0, 1, H);
}

const WHY = { short: () => t('This course is too short for it. Ride more laps, pick another course or use its own length.'), long: () => t('This course is too long for it. Ride fewer laps, pick another course or use its own length.'), test: () => t('A test keeps its own length, or the result would be wrong.'), flat: () => t('This course has no hill long enough. Ride two laps or more and there is one interval a lap.'), easy: () => t('This workout has no hard blocks to put on the hills.') };

export function workoutSheet(ctx, w, routeId) {
  const s = getState(), u = s.settings.units, routes = s.routes; let route = routes.find((r) => r.id === routeId) || routes[0], fit = '', laps = 1, on, d;
  const canvas = el('canvas', { class: 'wo-hills', 'aria-hidden': 'true' }), facts = div({ class: 'wo-facts' }), body = div({ class: 'race-setup' }), go = btn(t('Start'), () => { d.close(); ctx.router.go('ride', { routeId: route.id, workoutId: w.id, fit, workoutLaps: fit ? laps : null }); });
  const draw = () => {
    const f = !fit ? byClock(w, on) : (fit === 'road' ? followRoad : fitCourse)(w, on, laps), round = !fit && on.course.type !== 'oneway';
    go.disabled = !!f.bad; canvas.style.display = f.bad ? 'none' : '';
    facts.textContent = f.bad ? WHY[f.bad]() : [t('About {time} and {dist}.', { time: formatTime(f.time), dist: formatString('distance', f.length, u) }), t('Effort: {word}.', { word: hardness(f.steps, on.ftp) }), round ? t.n('That is {n} lap, more or less.', 'That is {n} laps, more or less.', Math.max(1, Math.round(f.length / on.course.lapLen))) : null, !fit && on.course.type === 'oneway' && f.length > on.course.lapLen ? t('The road ends before the workout does.') : null, fit === 'course' ? t('The hard blocks keep their length. The easy riding changes so it ends at the finish.') : fit === 'road' ? t('Each block ends at a place on the road, however long it takes you.') : null].filter(Boolean).join(' ');
    if (!f.bad) requestAnimationFrame(() => hillPicture(canvas, on, f));
  };
  // Enough laps to come near the workout's own length.
  const roadLaps = () => { const f = followRoad(w, on, 4); return f.bad ? 2 : Math.max(1, Math.min(20, Math.round((totalDuration(w) / f.time) * 4))); };
  const fill = () => {
    on = onCourse(route); const once = on.course.type === 'oneway', best = fit === 'course' ? bestLaps(w, on) : null; laps = once ? 1 : best || (fit === 'road' ? roadLaps() : 1);
    const counts = [...new Set([1, 2, 3, 5, 8, laps])].sort((a, b) => a - b);
    body.replaceChildren(...[
      div({ class: 'field' }, [el('label', {}, t('Course')), select(routes.map((r) => ({ value: r.id, label: r.name })), route.id, (v) => { route = routes.find((r) => r.id === v); fill(); }), btn(t('Find courses that fit it'), () => finder(), 'btn small ghost')]),
      div({ class: 'field' }, [el('label', {}, t('Length')), tiles([{ value: '', label: t('Its own length'), hint: t('{time}, by the clock', { time: formatTime(totalDuration(w)) }) }, { value: 'course', label: t('Fit the course'), hint: t('Starts at the start, ends at the finish') }, { value: 'road', label: t('Follow the road'), hint: t('Hard blocks on the climbs') }], fit, (v) => { fit = v; fill(); })]),
      fit && !once ? div({ class: 'field' }, [el('label', {}, t('Laps')), tiles(counts.map((n) => ({ value: n, label: num(n), hint: n === best ? t('fits best') : null })), laps, (v) => { laps = v; draw(); })]) : null,
      canvas, facts, go
    ].filter(Boolean)); draw();
  };
  // Courses this workout fits, closest to its own length first.
  const finder = async () => {
    const found = [], box = div({ class: 'hint' }, t('Looking...')), f = sheet(t('Courses that fit it'), [], box);
    const work = (async () => {
      for (const r of routes) {
        await new Promise((ok) => setTimeout(ok)); if (!f.open) return;
        const o = onCourse(r), n = bestLaps(w, o, 10); if (n) found.push({ r, n, off: Math.abs(fitCourse(w, o, n).time - totalDuration(w)) });
      }
      found.sort((a, b) => a.off - b.off);
      const pick = (x) => { route = x.r; fit = 'course'; f.close(); fill(); };
      box.replaceWith(found.length ? div({ class: 'sheet-items' }, found.slice(0, 8).map((x) => el('button', { class: 'sheet-item', onclick: () => pick(x) }, [el('strong', {}, x.r.name), el('span', {}, t.n('{n} lap', '{n} laps', x.n))]))) : div({ class: 'hint' }, t('No course fits. Use its own length.')));
    })();
    globalThis.appFont?.busy?.(work, t('Looking...')); await work;
  };
  d = sheet(w.name, [], div({}, [w.description ? div({ class: 'hint' }, w.description) : null, body])); fill();
}

// After the ride: every block with a target, what you did, and whether you held it.
export function intervalRows(list) {
  if (!list?.length) return null;
  const held = list.filter((x) => x.in >= 0.7).length;
  return div({}, [
    div({ class: 'summary-sub' }, t('You held {n} of {total} blocks', { n: num(held), total: num(list.length) })),
    div({ class: 'table-wrap lap-table' }, el('table', { class: 'data-table' }, [
      el('thead', {}, el('tr', {}, [t('Block'), t('Time'), t('Target'), t('Your watts'), t('On target'), t('Heart rate')].map((x) => el('th', { class: 'num' }, x)))),
      el('tbody', {}, list.map((x, i) => el('tr', { class: x.w >= x.ftp * 0.8 ? 'is-pb' : null }, [num(i + 1), formatTime(x.s), `${num(x.w)} W`, `${num(x.p)} W`, `${num(x.in * 100)}%`, x.hr ? num(x.hr) : '–'].map((v) => el('td', { class: 'num' }, v)))))
    ]))
  ]);
}
