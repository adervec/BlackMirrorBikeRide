// The power curve and the fitness trend: under a finished ride, and on their own page.
import { el, div, h, screen } from './dom.js';
import { getState, activePlayer, samplesOf } from '../state.js';
import { SPANS, powerCurve, bestCurve, fitness } from '../game/training.js';
import { isPractice } from '../game/activity.js';
import { formatString } from '../game/units.js';
import { t, num, fmtDate } from '../i18n.js';

const NS = 'http://www.w3.org/2000/svg';
const s = (tag, attrs, text) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (text != null) e.textContent = text; return e; };
const spanName = (sec) => (sec < 60 ? t('{n} s', { n: num(sec) }) : t('{n} min', { n: num(sec / 60) }));

// series: [{ label, cls, values }], one scale for all. ticks: [[index, text]]. name(i): what a point is called.
function lineChart(series, { ticks, name, value, label }) {
  const W = innerWidth < 600 ? 360 : 600, H = W === 360 ? 190 : 230, L = 40, R = 12, T = 12, B = 28, n = series[0].values.length, all = series.flatMap((x) => x.values).filter((v) => v != null); if (!all.length) return null;
  const top = Math.max(...all), step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500].find((k) => top / k <= 4.5) || 1000, hi = Math.max(step, Math.ceil(top / step) * step), X = (i) => L + (i / Math.max(1, n - 1)) * (W - L - R), Y = (v) => T + (1 - v / hi) * (H - T - B);
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'line-chart', role: 'img', 'aria-label': label, tabindex: 0 });
  for (let v = 0; v <= hi; v += step) svg.append(s('line', { x1: L, x2: W - R, y1: Y(v), y2: Y(v), class: 'grid' }), s('text', { x: L - 6, y: Y(v) + 4, 'text-anchor': 'end' }, num(v)));
  for (const [i, text] of ticks) svg.append(s('text', { x: X(i), y: H - 8, 'text-anchor': i === 0 && text.length > 6 ? 'start' : i === n - 1 ? 'end' : 'middle' }, text));
  for (const x of series) { let d = '', on = false; x.values.forEach((v, i) => { if (v == null) { on = false; return; } d += `${on ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`; on = true; }); svg.append(s('path', { d, class: 'line ' + x.cls })); }
  const cross = s('line', { y1: T, y2: H - B, class: 'cross', visibility: 'hidden' }), read = div({ class: 'chart-read', 'aria-live': 'polite' }), dots = series.map((x) => s('circle', { r: 4.5, class: 'dot ' + x.cls, visibility: 'hidden' })); svg.append(cross, ...dots);
  let at = n - 1; while (at > 0 && series.every((x) => x.values[at] == null)) at--;
  const show = (i, mark = true) => {
    at = Math.max(0, Math.min(n - 1, i)); read.replaceChildren(el('strong', {}, name(at)), ...series.map((x) => el('span', { class: 'key ' + x.cls }, `${x.label}: ${x.values[at] == null ? '–' : value(x.values[at])}`)));
    if (!mark) return; cross.setAttribute('x1', X(at)); cross.setAttribute('x2', X(at)); cross.setAttribute('visibility', 'visible');
    series.forEach((x, k) => { const v = x.values[at]; dots[k].setAttribute('visibility', v == null ? 'hidden' : 'visible'); if (v != null) { dots[k].setAttribute('cx', X(at)); dots[k].setAttribute('cy', Y(v)); } });
  };
  const point = (e) => { const r = svg.getBoundingClientRect(); show(Math.round((((e.clientX - r.left) / r.width) * W - L) / (W - L - R) * (n - 1))); };
  svg.addEventListener('pointermove', point); svg.addEventListener('pointerdown', point);
  svg.addEventListener('keydown', (e) => { const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (by) { e.preventDefault(); show(at + by); } });
  show(at, false); return div({ class: 'chart' }, [read, svg]);
}

// Rides saved before the app kept a curve have it worked out from their recording, once per visit.
const worked = new Map();
async function curveOf(a) {
  if (a.curve) return a.curve;
  if (!worked.has(a.id)) worked.set(a.id, powerCurve(await samplesOf(a.id)));
  return worked.get(a.id);
}
const recent = (now = Date.now()) => getState().activities.filter((a) => !isPractice(a) && now - Date.parse(a.date) < 90 * 864e5);

function curveChart(best, mine) {
  const series = [mine ? { label: t('This ride'), cls: 'a', values: mine } : null, { label: t('Best in 90 days'), cls: mine ? 'b' : 'a', values: best }].filter(Boolean);
  return lineChart(series, { ticks: [0, 3, 5, 7, 9].map((i) => [i, spanName(SPANS[i])]), name: (i) => spanName(SPANS[i]), value: (v) => formatString('power', v, getState().settings.units), label: t('Best watts held for each length of time') });
}
const curveTable = (best) => el('details', {}, [el('summary', {}, t('As a table')), el('table', { class: 'data-table' }, el('tbody', {}, SPANS.map((x, i) => el('tr', {}, [el('td', {}, spanName(x)), el('td', { class: 'num' }, best[i] == null ? '–' : formatString('power', best[i], getState().settings.units))]))))]);

// Under a finished ride: this one against your best, and what it did for your fitness.
export async function afterRide(act, samples) {
  const mine = act.curve || powerCurve(samples); if (!mine || isPractice(act)) return null;
  const others = await Promise.all(recent().filter((a) => a.id !== act.id).map(curveOf)), old = bestCurve(others), best = bestCurve([...others, mine]);
  const beaten = others.length ? SPANS.map((x, i) => (mine[i] != null && old[i] != null && mine[i] > old[i] ? spanName(x) : null)).filter(Boolean) : [];
  const f = fitness(getState().activities, activePlayer().ftpW).pop();
  return div({ class: 'after-ride' }, [
    div({ class: 'summary-sub' }, t('Your best watts, by length of time')), curveChart(best, mine),
    beaten.length ? div({ class: 'hint' }, t('Best in 90 days for: {list}', { list: beaten.join(', ') })) : null,
    div({ class: 'hint' }, t('Fitness {fit}, tiredness {tired}.', { fit: num(f.fit), tired: num(f.tired) }))
  ]);
}

export function renderForm(ctx) {
  const rides = recent(), curveBox = div(), days = fitness(getState().activities, activePlayer().ftpW), now = days[days.length - 1], fresh = now.fit - now.tired;
  if (!getState().activities.some((a) => !isPractice(a))) return screen(t('Power and fitness'), ctx, [div({ class: 'empty' }, t('After your first ride on a real bike this shows your best watts and how your fitness changes. Practice rides do not count.'))], { backTo: 'history' });
  Promise.all(rides.map(curveOf)).then((all) => { const best = bestCurve(all); if (best.some((v) => v != null)) curveBox.replaceChildren(curveChart(best), curveTable(best)); else curveBox.replaceChildren(div({ class: 'hint' }, t('No rides in the last 90 days.'))); });
  const fact = (label, v, hint) => div({ class: 'summary-stat' }, [div({ class: 'summary-val' }, v), div({ class: 'summary-lab' }, label), div({ class: 'hint small' }, hint)]);
  return screen(t('Power and fitness'), ctx, [
    div({ class: 'summary-grid' }, [
      fact(t('Fitness'), num(now.fit), t('Your average load over about six weeks')), fact(t('Tiredness'), num(now.tired), t('Your average load over about a week')),
      fact(t('Freshness'), num(fresh), fresh > 5 ? t('Rested: a good day to go hard') : fresh < -15 ? t('Tired: take it easy for a day or two') : t('In balance: ride as you planned'))
    ]),
    h(2, t('Fitness over 90 days')),
    lineChart([{ label: t('Fitness'), cls: 'a', values: days.map((d) => d.fit) }, { label: t('Tiredness'), cls: 'b', values: days.map((d) => d.tired) }], { ticks: [0, 45, 89].map((i) => [i, fmtDate(days[i].day)]), name: (i) => fmtDate(days[i].day), value: (v) => num(v), label: t('Fitness over 90 days') }),
    div({ class: 'hint' }, t('An hour as hard as you can hold counts as 100. Easier riding counts for less. It is worked out with your FTP today, from rides in this app only.')),
    h(2, t('Your best watts, by length of time')), curveBox
  ], { backTo: 'history' });
}
