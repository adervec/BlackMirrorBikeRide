// Five made-up years of riding: the main screen, History and the coach's brief
// stay quick, and long lists come a page at a time. Run: node scripts/yearstest.mjs
import { JSDOM } from 'jsdom';
const dom = new JSDOM('<!DOCTYPE html><body><div id="app"></div></body>', { url: 'http://localhost/' });
Object.assign(global, { window: dom.window, document: dom.window.document, localStorage: dom.window.localStorage, HTMLElement: dom.window.HTMLElement, matchMedia: () => ({ matches: false }), addEventListener() {}, removeEventListener() {}, MutationObserver: dom.window.MutationObserver, requestAnimationFrame: () => 0, cancelAnimationFrame() {} });

let fails = 0;
const assert = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) fails++; };
const { getState } = await import('../src/state.js');
const { renderMenu } = await import('../src/ui/menuScreen.js');
const { renderHistory } = await import('../src/ui/historyScreen.js');
const { renderRoutes } = await import('../src/ui/routesScreen.js');
const { briefFiles, coworkFiles } = await import('../src/cloud/brief.js');
const { parseFeed } = await import('../src/game/matching.js');

const s = getState(), now = Date.now(), DAY = 86400000, routes = s.routes;
const bigHistory = Array.from({ length: 1300 }, (_, i) => {
  const r = routes[(i * 7) % routes.length], mins = 25 + (i * 13) % 70;
  return { id: 'y' + i, routeId: r.id, routeName: r.name, routeV: 1, reverse: i % 9 === 0, date: new Date(now - i * 1.4 * DAY).toISOString(), durationS: mins * 60, distanceM: mins * 480, avgPower: 130 + (i * 17) % 90, normPower: 140 + (i * 17) % 90, avgSpeed: 8, energyJ: mins * 40000, ascentM: 100, total: 5000, lapLen: 5000, lapTimeS: 600 + (i * 31) % 200, laps: [{ t0: 0, t1: 600 + (i * 31) % 200, d0: 0, d1: 5000, ok: true }], ideal: { mid: mins * 500, lo: mins * 480, hi: mins * 520, v: 1 }, zoneTime: [60, 60, 60, 60, 60, 60, 60], source: 'Bike' };
});
s.activities = bigHistory;
s.feed = parseFeed({ activities: bigHistory.slice(0, 290).map((a, i) => ({ ids: ['strava:' + (i + 1)], start: new Date(Date.parse(a.date) - a.durationS * 1000).toISOString(), minutes: a.durationS / 60, kind: 'ride', type: 'VirtualRide', km: 10 })) });

const ctx = { router: { go() {}, back() {} }, params: {}, onCleanup() {}, onBack() {} };
const timed = (fn) => { fn(); const t0 = performance.now(), out = fn(); return [performance.now() - t0, out]; }; // the second time, once warmed up
for (const [name, fn, limit] of [['main screen', () => renderMenu(ctx), 250], ['History', () => renderHistory(ctx), 700], ['route list', () => renderRoutes(ctx), 700], ['one week', () => renderHistory({ ...ctx, params: { span: { unit: 'week', from: '2026-03-02' } } }), 250], ['brief', () => briefFiles(s), 700], ['coach request', () => coworkFiles('coach', s), 700]]) {
  const [ms, out] = timed(fn);
  assert(ms < limit, `${name}: ${ms.toFixed(0)} ms (limit ${limit})`);
  if (name === 'History') assert(out.querySelectorAll('tbody tr').length === 30 && out.querySelectorAll('.feed-card').length === 3, 'History shows a page at a time');
}
console.log(`\n${fails === 0 ? '✅ ALL FIVE-YEAR CHECKS PASSED' : '❌ ' + fails + ' FIVE-YEAR CHECK(S) FAILED'}`);
process.exit(fails === 0 ? 0 : 1);
