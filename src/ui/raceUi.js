// Choosing a race or a pacer, the box that shows them during the ride, and the
// results. The riders themselves are in game/field.js.
import { div, el, h, btn, tiles, sheet } from './dom.js';
import { getState, save, activePlayer } from '../state.js';
import { PACERS, pacerName, flatSpeed } from '../game/field.js';
import { courseType, lapLength } from '../routes/course.js';
import { formatString, formatTime } from '../game/units.js';
import { t, num } from '../i18n.js';

const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];
const wkg = (v) => t('{n} W/kg', { n: num(v, 1) });
const kinds = () => [{ value: 'mass', label: t('Race'), hint: t('Everyone starts together') }, { value: 'tt', label: t('Time trial'), hint: t('Starts 15 seconds apart, no slipstream') }];
export const raceKind = (id) => kinds().find((x) => x.value === id)?.label || '';

export function raceSheet(route, start) {
  const s = getState(), p = activePlayer(), r = s.settings.race, once = courseType(route) === 'oneway', at20 = p.ftpW / 0.95 / p.weightKg;
  const pick = (label, options, key) => div({ class: 'field' }, [el('label', {}, label), tiles(options, r[key], (v) => { r[key] = v; save(); })]);
  const cats = [['a', t('A, 4.0 and up')], ['b', t('B, 3.2 to 4.0')], ['c', t('C, 2.5 to 3.2')], ['d', t('D, below 2.5')]];
  const d = sheet(t('Race computer riders'), [], div({ class: 'race-setup' }, [
    div({ class: 'hint' }, t('Made-up riders, as strong as real Zwift riders are. They keep their own pace and never wait for you.')),
    pick(t('Kind'), kinds(), 'kind'),
    pick(t('Riders'), [10, 25, 50, 100].map((n) => ({ value: n, label: num(n) })), 'size'),
    pick(t('Against'), [{ value: 'level', label: t('Near your level'), hint: t('Yours is about {wkg}', { wkg: wkg(at20) }) }, { value: 'all', label: t('Everyone') }, { value: 'age', label: t('Your age group') }, ...cats.map(([value, label]) => ({ value, label, hint: t('W/kg for 20 minutes') }))], 'who'),
    once ? null : pick(t('Laps'), [1, 2, 3, 5, 10].map((n) => ({ value: n, label: num(n), hint: formatString('distance', lapLength(route) * n, s.settings.units) })), 'laps'),
    pick(t('Slipstream'), [{ value: true, label: t('On'), hint: t('Riding close behind someone is easier. Laps do not count as best times.') }, { value: false, label: t('Off') }], 'draft'),
    btn(t('To the start line'), () => { d.close(); start({ race: { ...r, seed: newSeed() } }); })
  ]));
}

// An easy, a steady or a hard ride for this rider, so the levels mean something.
export function pacerOptions() {
  const p = activePlayer(), mine = p.ftpW / p.weightKg, near = (share) => PACERS.reduce((a, b) => (Math.abs(b - mine * share) < Math.abs(a - mine * share) ? b : a));
  const says = new Map([[near(0.85), t('hard for you')], [near(0.72), t('steady for you')], [near(0.58), t('easy for you')]]);
  const about = (v) => t('{watts} W for you, {speed} on the flat', { watts: num(v * p.weightKg), speed: formatString('speed', flatSpeed(v, p), getState().settings.units) }), own = Math.round(mine * 72) / 100;
  return [...PACERS.map((v) => ({ value: v, label: `${pacerName(v)}, ${wkg(v)}`, hint: [about(v), says.get(v)].filter(Boolean).join(', ') })), { value: own, label: t('{name}, at your level', { name: pacerName(own) }), hint: about(own) }];
}
export function pacerSheet(current, choose) {
  const d = sheet(t('Ride with a pacer'), [], div({ class: 'race-setup' }, [
    div({ class: 'hint' }, t('A computer rider who holds steady watts and never stops. They push a little harder uphill.')),
    tiles([{ value: 0, label: t('No pacer') }, ...pacerOptions()], current || 0, (v) => { d.close(); choose(v || null); })
  ]));
}

// The box under the map.
export function othersBox({ onRejoin }) {
  const root = div({ class: 'ghost-readout others', style: { display: 'none' } }), place = el('strong', { class: 'race-place' });
  const row = () => div({ class: 'ghost-row' }, [el('span', { class: 'pick-mark' }), el('span'), el('strong')]), a = row(), b = row();
  const fill = (r, x, cls, text) => { r.style.display = x ? '' : 'none'; if (!x) return; r.className = `ghost-row ${cls}`; const [m, l, g] = r.children; m.style.background = x.color || '#e8b83a'; l.textContent = x.name; g.textContent = text; };
  const again = btn(t('Rejoin'), onRejoin, 'btn small ghost');
  const time = div({ class: 'hint', style: { display: 'none' } });
  root.append(place, a, b, time, again);
  const off = (sign, g) => (g < 0.5 ? t('{s} s', { s: num(0) }) : `${sign}${t('{s} s', { s: num(g) })}`);
  let last = 0;
  return { root, update(o) {
    root.style.display = o ? '' : 'none'; if (!o || performance.now() - last < 250) return; last = performance.now();
    place.style.display = o.race ? '' : 'none'; again.style.display = !o.race && (o.gap == null || Math.abs(o.seconds) > 5) ? '' : 'none';
    if (o.race) {
      place.textContent = t('{place} of {total}', { place: num(o.place), total: num(o.of) });
      fill(a, o.ahead, 'behind', o.ahead ? off('+', o.ahead.gap) : ''); fill(b, o.behind, 'ahead', o.behind ? off('−', o.behind.gap) : '');
    } else {
      fill(a, o, o.seconds > 3 ? 'behind' : 'ahead', o.gap == null ? t('riding the other way') : Math.abs(o.seconds) < 1.5 ? t('with you') : o.seconds > 0 ? t('{s} s ahead of you', { s: num(o.seconds) }) : t('{s} s behind you', { s: num(-o.seconds) }));
      fill(b, null); time.style.display = o.together >= 60 ? '' : 'none'; time.textContent = t('{time} together', { time: formatTime(o.together) });
    }
  } };
}

// On an ordinary ride: who is just ahead and behind, and names over the nearest.
export function nearbyBox(units) {
  const head = el('span', { class: 'nearby-head' }, t('Computer riders nearby')), rows = Array.from({ length: 3 }, () => div({ class: 'ghost-row' }, [el('span', { class: 'pick-mark' }), el('span'), el('strong')]));
  const root = div({ class: 'ghost-readout nearby', style: { display: 'none' } }, [head, ...rows]); let last = 0;
  return { root, update(list) {
    if (performance.now() - last < 500) return; last = performance.now(); root.style.display = list?.length ? '' : 'none'; if (!list) return;
    rows.forEach((row, i) => {
      const x = list[i]; row.style.display = x ? '' : 'none'; if (!x) return; const [m, l, g] = row.children, dist = formatString('altitude', Math.abs(x.gap), units); m.style.background = x.color; row.classList.toggle('up', x.gap >= 0);
      l.replaceChildren(el('span', {}, `${x.name} ${x.land}`), el('small', {}, wkg(x.wkg))); g.textContent = x.gap >= 0 ? t('{dist} ahead', { dist }) : t('{dist} behind', { dist });
    });
  } };
}
export function nameTags() {
  const root = div({ class: 'name-tags', 'aria-hidden': 'true' }), all = [0, 1, 2].map(() => el('span')); root.append(...all);
  return { root, update(list) { all.forEach((e, i) => { const x = list[i]; e.style.display = x ? '' : 'none'; if (!x) return; if (e.textContent !== x.name) e.textContent = x.name; e.style.left = `${x.x * 100}%`; e.style.top = `${x.y * 100}%`; e.style.opacity = Math.min(1, (46 - x.away) / 12); }); } };
}
export const trafficOptions = () => [{ value: 'off', label: t('None') }, { value: 'some', label: t('Some') }, { value: 'busy', label: t('Busy') }];
export function trafficSheet(current, choose) {
  const d = sheet(t('Other riders'), [], div({ class: 'race-setup' }, [div({ class: 'hint' }, t('Computer riders with made-up names. They ride at their own pace, never wait for you, and are not in races.')), tiles(trafficOptions(), current, (v) => { d.close(); choose(v); })]));
}

// The first three, the riders around you and the last: the whole list on request.
export function raceResults(res) {
  const mine = res.rows.find((x) => x.me), box = div({ class: 'table-wrap lap-table' }), first = res.rows[0].time;
  const line = (x) => el('tr', { class: x.me ? 'is-pb' : null }, [el('td', { class: 'num' }, num(x.place)), el('td', {}, x.me ? t('{name} (you)', { name: x.name }) : `${x.name}, ${x.land}`),
    el('td', { class: 'num' }, x.time == null ? t('still riding') : formatTime(x.time)), el('td', { class: 'num' }, x.time == null || x.place === 1 ? '' : `+${formatTime(x.time - first)}`), el('td', { class: 'num' }, num(x.wkg, 1))]);
  const draw = (all) => box.replaceChildren(...[el('table', { class: 'data-table' }, [
    el('thead', {}, el('tr', {}, [t('Place'), t('Rider'), t('Time'), t('Gap'), 'W/kg'].map((x, i) => el('th', { class: i === 1 ? null : 'num' }, x)))),
    el('tbody', {}, res.rows.filter((x) => all || x.place <= 3 || Math.abs(x.place - mine.place) <= 2).map(line))
  ]), all || res.rows.length < 9 ? null : btn(t('Show all {n}', { n: num(res.of) }), () => draw(true), 'btn small ghost')].filter(Boolean));
  draw(false);
  return div({}, [h(2, t('{place} of {total}', { place: num(res.place), total: num(res.of) })), div({ class: 'hint' }, t('You beat {pct}% of the computer riders.', { pct: num(res.beat) })), box]);
}
