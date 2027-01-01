// Ride screens: old layouts carried over, looks made safe, screens that come and go
// by themselves, and the numbers worked out on the way. Run: node scripts/hudtest.mjs
import { READINGS, GROUPS, LAYOUTS, rangeOf, DEFAULT_HUD_LAYOUT } from '../src/game/hudConfig.js';
import { completeScreens, makeScreen, ScreenPicker, LOOKS, TEMPLATES, lookOf, DEFAULT_LOOK } from '../src/game/screens.js';
import { Meters, hrZone } from '../src/game/metrics.js';
import { PARTS, QUALITY_PRESETS, levelsOf, resolveQuality } from '../src/world/quality.js';
let fails = 0; const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) fails++; };
const shown = (s) => s.hud.filter((l) => l.visible).map((l) => l.id).join();

{ // one layout from before
  const hud = structuredClone(DEFAULT_HUD_LAYOUT).slice(0, 20).reverse(); hud[0].visible = true; hud[0].size = 'l'; hud[1].unit = 'mph';
  const list = completeScreens({ hud, hudAuto: { climb: true, workout: false }, hills: false });
  ok(list.length === 2 && list[0].id === 'main' && shown(list[0]) === hud.filter((l) => l.visible).map((l) => l.id).join() && list[0].hud[0].size === 'l' && list[0].hud[1].unit === 'mph', 'an old layout becomes the first screen, in its order, with its sizes and units');
  ok(list[0].parts.hills === false && list[1].when === 'climb', 'the hill profile stays hidden, and the climb layout still comes by itself');
  ok(JSON.stringify(completeScreens({ screens: list })) === JSON.stringify(list), 'saved screens come back unchanged');
  ok(list.every((s) => Object.keys(READINGS).every((id) => s.hud.some((l) => l.id === id))), 'every stat is there to be chosen');
}
{
  const [s] = completeScreens({ screens: [{ id: 'x', hud: [], look: { panel: 'evil', scale: 9999, ink: '__proto__', cols: 3, caps: 'yes' }, parts: { map: 0, mapSize: 'xl' }, when: 'never' }, null, 7] });
  ok(s.look.panel === 'glass' && s.look.scale === 100 && s.look.ink === 'white' && s.look.cols === 3 && s.look.caps === true && s.parts.map === true && s.parts.mapSize === 'xl' && s.when === null, 'nonsense in a saved screen falls back, the rest is kept');
  ok(completeScreens({ screens: 'x' }).length === 1, 'never without a screen');
}
ok(Object.keys(TEMPLATES).every((k) => LAYOUTS[k]?.every((id) => READINGS[id]) && makeScreen(k).hud.filter((l) => l.visible).length === LAYOUTS[k].length), 'every ready-made screen can be made');
ok(Object.keys(LOOKS).every((k) => Object.keys(lookOf(k)).join() === Object.keys(DEFAULT_LOOK).join()), 'every look is whole');
{ const all = Object.values(GROUPS).flat(); ok(all.length === new Set(all).size && Object.keys(READINGS).every((id) => all.includes(id)) && all.every((id) => READINGS[id]), `all ${all.length} stats are in one group each`); }
ok(Object.keys(READINGS).every((id) => { const r = rangeOf(id, {}); return !r || r[1] > r[0]; }), 'dials run from low to high');

{ // which one is on
  const S = { screens: [{ id: 'a', when: null }, { id: 'b', when: 'climb' }, { id: 'c', when: 'race' }, { id: 'd', when: null }], screenId: 'a' }, P = new ScreenPicker(S), at = (time, x = {}) => P.pick({ time, gradient: 0, speed: 8, ...x }).id, climb = { climb: {} };
  ok(at(10) === 'a' && at(11, climb) === 'a' && at(14, climb) === 'b', 'the climb screen comes a moment after the climb starts');
  ok(at(15, { ...climb, others: { race: true } }) === 'b' && at(18, { ...climb, others: { race: true } }) === 'c', 'a race comes before a climb');
  P.step(S.screens[2]); ok(at(19, { ...climb, others: { race: true } }) === 'd' && S.screenId === 'a', 'a choice by hand holds while it lasts, and does not change the usual one');
  at(20); ok(at(23) === 'a', 'back to the usual one afterwards');
  P.step(S.screens[0], -1); ok(at(24) === 'd' && S.screenId === 'd', 'changed on the open road, it becomes the usual one');
}
{ // the numbers
  const M = new Meters({ kg: 70, age: 40, ftp: 200 }); let o, up = 0;
  for (let t = 0; t <= 1300; t++) { up += 0.25; o = M.feed({ time: t + 0.4, power: t < 700 ? 200 : 300, ftp: 200, heartRate: 150, cadence: 90, avgPower: 250, normPower: 250, ascent: up, lapTime: t >= 900 ? t - 900 : t, lapDistance: 8 * (t >= 900 ? t - 900 : t), targetPower: 280 }); M.feed({ time: t + 0.6 }); }
  const near = (a, b, e = 0.02) => Math.abs(a - b) <= Math.abs(b) * e;
  ok(o.power60 === 300 && near(o.power1200, 250) && o.power3600 === null, 'averages over the last minute and 20 minutes; none for an hour not yet ridden');
  ok(o.best5 === 300 && near(o.lapPower, 300) && near(o.lapSpeed, 8) && near(o.lapAscent, 100), 'best and lap numbers');
  ok(near(o.intensity, 1.25) && near(o.load, 1301 * 1.5625 / 36), `training load ${o.load.toFixed(1)}`);
  ok(near(o.climbRate, 900), 'climbing rate in metres an hour'); ok(o.offTarget === 20, 'off target');
  ok(o.reserve === 0 && hrZone(150, 180) === 4 && near(o.pctHr, 150 / 180), 'reserve spent, heart rate zone');
  for (let t = 1301; t < 1900; t++) o = M.feed({ time: t, power: 50, ftp: 200 }); ok(o.reserve > 0.9 && o.reserve < 1, 'the reserve fills again at an easy pace');
  ok(M.feed({ time: 3, power: 100 }).power5 === null, 'going back in a replay starts again');
}
ok(Object.values(QUALITY_PRESETS).every((p) => Object.entries(PARTS).every(([k, x]) => x.levels[p.levels[k]])), 'every graphics preset names a level for every part');
ok(levelsOf({ graphicsQuality: 'low', graphics: { shadows: 'high', sky: 'toString' } }).shadows === 'high' && resolveQuality({ graphicsQuality: 'low', graphics: { sky: 'toString' } }).sky === 0.5 && resolveQuality({ graphicsQuality: 'gone' }).brush >= 0, 'own levels sit on top of the preset, unknown ones are ignored');
console.log(fails ? `\n${fails} FAILED` : '\nRIDE SCREEN CHECKS PASSED'); process.exit(fails ? 1 : 0);
