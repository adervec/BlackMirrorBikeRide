// Addresses and the back button. Run: node scripts/routertest.mjs
import { JSDOM } from 'jsdom';
const { window } = new JSDOM('<!DOCTYPE html><body><div id="app"></div></body>', { url: 'http://localhost/' });
Object.assign(global, { window, document: window.document, history: window.history, location: window.location, addEventListener: window.addEventListener.bind(window) });
const { Router, toHash, fromHash } = await import('../src/ui/router.js');
let fails = 0;
const assert = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) fails++; };
const wait = () => new Promise((r) => setTimeout(r, 30));

const p = { routeId: 'a&b=c', span: { unit: 'week', from: '2026-12-21' } };
assert(JSON.stringify(fromHash(toHash('history', p))) === JSON.stringify({ name: 'history', params: p }), 'an address says what a screen shows');
assert(toHash('ride', { samples: [1], reverse: true }) === '#/ride' && fromHash('#/history?unit=week&from=x').params.span === undefined && fromHash('junk').name === '', 'only plain values, and nonsense is ignored');

const r = new Router(document.getElementById('app')); let riding = false, asked = 0;
for (const n of ['menu', 'routes', 'history', 'settings']) r.register(n, () => document.createElement('p'));
r.register('ride', (ctx) => { ctx.onBack(() => riding && !!++asked); return document.createElement('p'); });
r.go('menu'); r.go('routes'); r.go('ride', { routeId: 'x' }); riding = true;
history.back(); await wait(); assert(r.current === 'ride' && asked === 1 && location.hash === '#/ride', 'back in the middle of a ride asks first');
history.back(); await wait(); assert(r.current === 'ride' && asked === 2, 'and again');
riding = false; r.go('history'); assert(r.current === 'history' && location.hash === '#/history', 'after the ride, History takes its place');
history.back(); await wait(); assert(r.current === 'routes', 'back skips the finished ride');
r.go('settings'); r.go('settings', { group: 'units' }); history.back(); await wait(); assert(r.current === 'settings' && !r.params.group, 'back from a settings group leads to settings');
r.back('routes'); await wait(); assert(r.current === 'routes', 'the button in the title bar goes the same way');
r.back('menu'); await wait(); assert(r.current === 'menu', 'up to the main screen');
const d = document.createElement('dialog'); d.setAttribute('open', ''); d.close = () => d.remove(); document.body.append(d); r.go('routes');
history.back(); await wait(); assert(r.current === 'routes' && !d.isConnected, 'back closes an open sheet first');
console.log(`\n${fails === 0 ? '✅ ALL ROUTER CHECKS PASSED' : '❌ ' + fails + ' ROUTER CHECK(S) FAILED'}`);
process.exit(fails === 0 ? 0 : 1);
