// The hills of one lap, coloured by steepness, filled up to where you are. On a
// climb it closes in on that climb and says what is left of it.
import { el } from './dom.js';
import { profileAt } from '../routes/virtualRoute.js';
import { gradeOf, markStep } from '../world/minimap.js';
import { formatString } from '../game/units.js';
import { t, num } from '../i18n.js';

// Where in a lap the rider is: metres since its start line.
export const lapAt = (type, L, pos, dir) => (type === 'outback' && dir < 0 ? 2 * L - pos : pos);

export function hillText(d, climbs, units) {
  const on = climbs.find((c) => d >= c.start && d < c.end), next = !on && climbs.filter((c) => c.start > d).sort((a, b) => a.start - b.start)[0];
  if (on) return t('{dist} of this climb left', { dist: formatString('distance', on.end - d, units) });
  if (next) return t('Climb in {dist}: {len} at {grade}%', { dist: formatString('distance', next.start - d, units), len: formatString('distance', next.length, units), grade: num(next.avgGrade * 100, 1) });
  return '';
}

export function hillBar({ units, marks = () => true, unit }) {
  const canvas = el('canvas', { class: 'hill-canvas', 'aria-hidden': 'true' }), text = el('span', { class: 'hill-text' });
  let near = false, last = 0;
  const root = el('button', { class: 'hill-bar', title: t('Tap to see the whole lap or the next stretch'), onclick: () => { near = !near; last = 0; } }, [canvas, text]);
  return { root, update(session, extra = '') {
    const now = performance.now(); if (now - last < 200) return; last = now;
    const { profile, type, pos, dir } = session, L = profile.totalLength, len = type === 'outback' ? 2 * L : L, d = lapAt(type, L, pos, dir), climbs = session.climbs || [], on = climbs.find((c) => d >= c.start && d < c.end);
    text.textContent = [hillText(d, climbs, units), extra].filter(Boolean).join(', '); text.style.display = text.textContent ? '' : 'none';
    const c = canvas.getContext('2d'), dpr = Math.min(3, devicePixelRatio || 1), W = canvas.clientWidth, H = canvas.clientHeight; if (!c || !W) return;
    if (canvas.width !== Math.round(W * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
    const from = type === 'free' && !on ? Math.max(0, d - 200) : on ? Math.max(0, on.start - on.length * 0.08) : near ? Math.max(0, Math.min(len - 2000, d - 300)) : 0, to = type === 'free' && !on ? Math.min(len, d + 600) : on ? Math.min(len, on.end + on.length * 0.08) : near ? Math.min(len, from + 2000) : len;
    const n = Math.min(240, Math.round(W / 2)), at = (x) => { const s = x > L ? 2 * L - x : x, p = profileAt(profile, s); return { y: p.y, g: p.gradient * (x > L ? -1 : 1) }; }, pts = Array.from({ length: n + 1 }, (_, i) => at(from + ((to - from) * i) / n));
    // at least 40 m from bottom to top, so a flat road looks flat
    const lo = Math.min(...pts.map((p) => p.y)), hi = Math.max(lo + 40, ...pts.map((p) => p.y)), Y = (y) => H - 9 - ((y - lo) / (hi - lo)) * (H - 16), X = (x) => ((x - from) / (to - from)) * W;
    for (let i = 0; i < n; i++) { c.fillStyle = gradeOf(at(from + ((to - from) * (i + 0.5)) / n).g)[1]; c.beginPath(); c.moveTo((i / n) * W, H - 7); c.lineTo((i / n) * W, Y(pts[i].y)); c.lineTo(((i + 1) / n) * W + 0.6, Y(pts[i + 1].y)); c.lineTo(((i + 1) / n) * W + 0.6, H - 7); c.fill(); }
    const x = X(d); c.fillStyle = 'rgba(10,13,20,.55)'; c.fillRect(0, 0, Math.max(0, x), H - 7);
    if (marks()) { c.fillStyle = '#fff'; const k = W / (to - from), step = markStep(unit.m, k, 11); for (let i = Math.ceil(from / step) || 1; i * step < to; i++) c.fillRect(X(i * step) - 0.75, H - 6, 1.5, i % 5 ? 3 : 6); }
    c.fillStyle = '#fff'; c.strokeStyle = '#05070c'; c.lineWidth = 1.5; const y = Y(at(d).y); c.beginPath(); c.moveTo(x, y); c.lineTo(x - 5, y - 8); c.lineTo(x + 5, y - 8); c.closePath(); c.fill(); c.stroke();
  } };
}
