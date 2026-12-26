// The ride screen editor: a picture of a ride with the ride's own stats panel on
// top. The panel sits in a frame as wide as a real phone or desktop, so it looks
// exactly as it will on the road.
import { div, h, el, btn, tiles, checkbox, sheet, field, select } from './dom.js';
import { getState, save, activePlayer } from '../state.js';
import { HUD } from '../game/hud.js';
import { READINGS, LAYOUTS, applyLayout, sparkSpan } from '../game/hudConfig.js';
import { unitOptions } from '../game/units.js';
import { zoneOf, ZONES } from '../game/workouts.js';
import { t } from '../i18n.js';

const SIZES = { desktop: [1280, 800], phone: [390, 760] };
const wave = (s, len, amp, k = 0) => Math.sin(s / len + k) * amp;

// A made-up moment of a ride, `s` seconds in.
function sample(s, ftp, kg) {
  const power = Math.round(ftp * 0.78 + wave(s, 23, 24) + wave(s, 7, 12)), z = zoneOf(power, ftp), gradient = 0.021 + wave(s, 60, 0.018);
  return {
    ftp, time: s, power, power3s: power, avgPower: ftp * 0.72, normPower: ftp * 0.76, maxPower: ftp * 2.4, wkg: power / kg, zoneNum: z, zone: `Z${z} ${t(ZONES[z - 1].name)}`,
    speed: 8.9 + wave(s, 31, 0.8), avgSpeed: 8.4, maxSpeed: 15.2, cadence: Math.round(88 + wave(s, 11, 3)), heartRate: Math.round(142 + wave(s, 90, 8)),
    distance: 14200 + s * 8.9 - 1500 * 8.9, idealDistance: 15600 + s * 9.6 - 1500 * 9.6, distanceRemaining: 5800, timeRemaining: 652, gradient, altitude: 212 + wave(s, 60, 14), ascent: 184, descent: 131,
    energy: 1.9e6, surface: t('Smooth Asphalt'), temperature: 19, nextTurn: t('Left in {m} m', { m: 240 }), targetPower: Math.round(ftp * 0.8), workoutStep: '3/8', lap: '2', lapTime: 431, lapDistance: 3900, lastLap: 902, bestLap: 887,
    ghostGap: wave(s, 80, 6), progress: 0.42, climbDone: 0.31, effortDone: 0.38,
    roadAhead: (id) => Array.from({ length: 50 }, (_, i) => (id === 'altitude' ? 212 : 0) + Math.sin(i / 8) * (id === 'altitude' ? 20 : 0.03) + i * (id === 'altitude' ? 0.6 : 0))
  };
}

export function hudEditor(ctx) {
  const s = getState(), root = div(), p = activePlayer();
  let view = matchMedia('(max-width: 700px)').matches ? 'phone' : 'desktop', scene = 'day', hud = null, doc = null, clock = 1500;
  const stage = div({ class: 'hud-stage' }), hiddenBox = div();

  function mount() {
    const [w, hgt] = SIZES[view];
    const frame = el('iframe', { title: t('Preview of the ride screen'), class: 'hud-frame', width: w, height: hgt });
    frame.addEventListener('load', () => {
      doc = frame.contentDocument; hud = null;
      if (!doc) return;
      for (const a of document.documentElement.attributes) doc.documentElement.setAttribute(a.name, a.value);
      for (const n of document.head.querySelectorAll('style, link[rel=stylesheet]')) doc.head.append(n.cloneNode(true));
      const hudEl = div({ class: 'hud editing' });
      doc.body.replaceChildren(div({ class: 'ride-root' }, [
        el('img', { class: 'hud-scene', src: new URL(`${import.meta.env?.BASE_URL || '/'}preview/${scene}.webp`, location.href).href, alt: '' }),
        div({ class: 'ride-top-left' }, [hudEl]),
        div({ class: 'ride-top-right' }, [div({ class: 'minimap-wrap' }, [el('span', { class: 'map-stand-in' }, t('Map'))])])
      ]));
      hud = new HUD(hudEl);
      for (let k = 1200; k < 1500; k++) hud.render(sample(k, p.ftpW, p.weightKg), s.settings); // five minutes of history for the trend lines
      drag(hudEl);
      fit(); draw();
    });
    stage.replaceChildren(frame);
  }
  function fit() {
    const frame = stage.firstChild; if (!frame?.isConnected) return;
    const [w, hgt] = SIZES[view], k = Math.min(1, stage.clientWidth / w, (view === 'phone' ? 620 : 560) / hgt);
    frame.style.transform = `scale(${k})`; stage.style.height = `${hgt * k}px`;
    frame.style.insetInlineStart = `${(stage.clientWidth - w * k) / 2}px`;
  }
  const draw = () => { hud?.render(sample(clock, p.ftpW, p.weightKg), { ...s.settings, hudAuto: {} }); };
  const changed = () => { save(); draw(); drawHidden(); drawLayouts(); };

  // ---- one stat ----
  const entry = (id) => s.settings.hud.find((l) => l.id === id);
  function move(id, before) { // place `id` where the shown stat `before` is
    const list = s.settings.hud, from = list.findIndex((l) => l.id === id), to = list.findIndex((l) => l.id === before);
    if (from < 0 || to < 0 || from === to) return;
    list.splice(to, 0, list.splice(from, 1)[0]);
  }
  function step(id, d) {
    const shown = s.settings.hud.filter((l) => l.visible).map((l) => l.id), other = shown[shown.indexOf(id) + d];
    if (other) { move(id, other); changed(); }
  }
  function edit(id) {
    const item = entry(id), def = READINGS[id], wide = view === 'desktop';
    const units = !['time', 'text', 'wkg', 'share', 'gap'].includes(def.type) ? unitOptions(def.type) : [];
    const row = (label, control) => div({ class: 'field' }, [el('label', {}, label), control]);
    sheet(t(def.label), [
      { label: t('Hide it'), onClick: () => { item.visible = false; changed(); } }
    ], div({}, [
      row(t('Order'), div({ class: 'row' }, [btn(t('Earlier'), () => step(id, -1), 'btn ghost'), btn(t('Later'), () => step(id, 1), 'btn ghost')])),
      row(t('Size'), tiles([{ value: '', label: t('Normal') }, { value: 'l', label: t('Large') }], item.size || '', (v) => { item.size = v; changed(); })),
      def.trend ? row(t('Trend line'), tiles([
        { value: 'off', label: t('Off') }, { value: 60, label: t('1 minute') }, { value: 300, label: t('5 minutes') }, { value: 1200, label: t('20 minutes') }, { value: 'all', label: t('Whole ride') },
        id === 'gradient' || id === 'altitude' ? { value: 'ahead', label: t('The road ahead') } : null
      ].filter(Boolean), sparkSpan(item, wide) || 'off', (v) => { item.spark = v; changed(); })) : null,
      units.length > 1 ? field(t('Unit'), select([{ value: '', label: t('Same as everywhere') }, ...units.map((x) => ({ value: x.id, label: x.label }))], item.unit || '', (v) => { item.unit = v || null; changed(); })) : null
    ]));
  }

  // Tap a stat to change it; drag it to move it.
  function drag(hudEl) {
    let id = null, at = null, moved = false;
    const tileAt = (e) => (e.target.closest ? doc.elementFromPoint(e.clientX, e.clientY)?.closest('.hud-tile') : null);
    hudEl.addEventListener('pointerdown', (e) => { id = tileAt(e)?.dataset.id || null; at = [e.clientX, e.clientY]; moved = false; });
    doc.addEventListener('pointermove', (e) => {
      if (!id) return;
      if (!moved && Math.hypot(e.clientX - at[0], e.clientY - at[1]) < 10) return;
      moved = true;
      const over = tileAt(e)?.dataset.id;
      if (over && over !== id) { move(id, over); draw(); }
      for (const x of hudEl.children) x.classList.toggle('dragging', x.dataset.id === id);
    });
    doc.addEventListener('pointerup', () => { const was = id; id = null; if (!was) return; if (moved) { for (const x of hudEl.children) x.classList.remove('dragging'); changed(); } else edit(was); });
  }

  function drawHidden() {
    hiddenBox.replaceChildren(...s.settings.hud.filter((l) => !l.visible && READINGS[l.id]).map((l) =>
      el('button', { class: 'pick-tile', onclick: () => { l.visible = true; changed(); } }, [el('strong', {}, `+ ${t(READINGS[l.id].label)}`)])));
  }
  hiddenBox.className = 'pick-tiles';

  const layoutName = { minimal: t('Minimal'), everyday: t('Everyday'), workout: t('Workout'), climb: t('Climb'), everything: t('Everything') };
  const same = (id) => s.settings.hud.filter((l) => l.visible).map((l) => l.id).join() === LAYOUTS[id].join();
  const layoutTiles = div();
  const drawLayouts = () => layoutTiles.replaceChildren(tiles(Object.keys(LAYOUTS).map((id) => ({ value: id, label: layoutName[id] })), Object.keys(LAYOUTS).find(same), (id) => { s.settings.hud = applyLayout(s.settings.hud, id); changed(); }));
  drawLayouts(); drawHidden();

  root.append(
    div({ class: 'field' }, [el('label', {}, t('Ready-made layouts')), layoutTiles]),
    div({ class: 'row preview-row' }, [
      tiles([{ value: 'desktop', label: t('Desktop') }, { value: 'phone', label: t('Phone') }], view, (v) => { view = v; mount(); }),
      tiles([{ value: 'day', label: t('Bright scene') }, { value: 'night', label: t('Night scene') }], scene, (v) => { scene = v; mount(); })
    ]),
    stage,
    div({ class: 'hint' }, t('Tap a stat to hide it, resize it, or change its unit or trend line. Drag it to move it.')),
    h(3, t('Not shown')), hiddenBox,
    div({ class: 'field' }, [
      el('label', {}, t('Change by itself')),
      checkbox(t('Use the Workout layout during a workout'), s.settings.hudAuto.workout, (v) => { s.settings.hudAuto.workout = v; save(); }),
      checkbox(t('Use the Climb layout on a climb'), s.settings.hudAuto.climb, (v) => { s.settings.hudAuto.climb = v; save(); })
    ])
  );
  mount();
  const timer = setInterval(() => { clock++; draw(); }, 1000), onResize = () => fit();
  addEventListener('resize', onResize);
  ctx.onCleanup(() => { clearInterval(timer); removeEventListener('resize', onResize); });
  return root;
}
