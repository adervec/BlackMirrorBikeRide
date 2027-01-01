// The ride screen editor: a picture of a ride with the ride's own stats on top, in a
// frame as wide as a real phone or desktop, so it looks exactly as it will on the
// road. Above it the reader's screens; below it the stats, the look and the rest.
import { div, h, el, btn, tiles, checkbox, sheet, field, select, toast, askName } from './dom.js';
import { getState, save, activePlayer } from '../state.js';
import { HUD } from '../game/hud.js';
import { READINGS, GROUPS, rangeOf, sparkSpan } from '../game/hudConfig.js';
import { DOCKS, PANELS, FONTS, INKS, WHENS, LOOKS, SHOWN, TEMPLATES, lookOf, makeScreen, newId, screenName, wear } from '../game/screens.js';
import { unitOptions } from '../game/units.js';
import { zoneOf, ZONES } from '../game/workouts.js';
import { t, num } from '../i18n.js';

const SIZES = { desktop: [1280, 800], phone: [390, 760] };
const wave = (s, len, amp, k = 0) => Math.sin(s / len + k) * amp;

// A made-up moment of a ride, `s` seconds in.
function sample(s, ftp, kg) {
  const power = Math.round(ftp * 0.78 + wave(s, 23, 24) + wave(s, 7, 12)), z = zoneOf(power, ftp), gradient = 0.021 + wave(s, 60, 0.018);
  return {
    ftp, time: s, power, power3s: power, avgPower: ftp * 0.72, normPower: ftp * 0.76, maxPower: ftp * 2.4, wkg: power / kg, zoneNum: z, zone: `Z${z} ${t(ZONES[z - 1].name)}`,
    speed: 8.9 + wave(s, 31, 0.8), avgSpeed: 8.4, maxSpeed: 15.2, cadence: Math.round(88 + wave(s, 11, 3)), heartRate: Math.round(142 + wave(s, 90, 8)),
    distance: 14200 + s * 8.9 - 1500 * 8.9, idealDistance: 15600 + s * 9.6 - 1500 * 9.6, distanceRemaining: 5800, timeRemaining: 652, gradient, altitude: 212 + wave(s, 60, 14), ascent: 184, descent: 131,
    energy: 1.9e6, surface: t('Smooth Asphalt'), temperature: 19, nextTurn: t('Left in {m} m', { m: 240 }), targetPower: Math.round(ftp * 0.8), workoutStep: '3/8', lap: '2', lapTime: 431 + (s - 1500), lapDistance: 3900, lastLap: 902, bestLap: 887,
    ghostGap: wave(s, 80, 6), progress: 0.42, climbDone: 0.31, effortDone: 0.38,
    climb: { length: 2400, avgGrade: 0.05, ascent: 120 }, climbAt: 0.4, others: { race: true, place: 7, of: 24, ahead: { gap: 3.2 }, behind: { gap: 5.6 } },
    roadAhead: (id) => Array.from({ length: 50 }, (_, i) => (id === 'altitude' ? 212 : 0) + Math.sin(i / 8) * (id === 'altitude' ? 20 : 0.03) + i * (id === 'altitude' ? 0.6 : 0))
  };
}


export function hudEditor(ctx) {
  const s = getState(), S = s.settings, root = div(), p = activePlayer();
  let view = matchMedia('(max-width: 700px)').matches ? 'phone' : 'desktop', scene = 'day', part = 'stats', hud = null, doc = null, clock = 1500;
  let cur = S.screens.find((x) => x.id === S.screenId) || S.screens[0];
  const stage = div({ class: 'hud-stage' }), list = div(), panel = div();

  function mount() {
    const [w, hgt] = SIZES[view];
    const frame = el('iframe', { title: t('Preview of the ride screen'), class: 'hud-frame', width: w, height: hgt });
    frame.addEventListener('load', () => {
      doc = frame.contentDocument; hud = null;
      if (!doc) return;
      for (const a of document.documentElement.attributes) doc.documentElement.setAttribute(a.name, a.value);
      for (const n of document.head.querySelectorAll('style, link[rel=stylesheet]')) doc.head.append(n.cloneNode(true));
      const D = Object.fromEntries(Object.keys(DOCKS).map((d) => [d, div({ class: `hud editing dock-${d}`, 'data-place': t(DOCKS[d]), 'data-dock': d })])), sham = (cls, text, style) => div({ class: `${cls} stand-in`, style }, text);
      doc.body.replaceChildren(div({ class: 'ride-root' }, [
        el('img', { class: 'hud-scene', src: new URL(`${import.meta.env?.BASE_URL || '/'}preview/${scene}.webp`, location.href).href, alt: '' }),
        div({ class: 'ride-top-left' }, [D.tl]), D.tc,
        div({ class: 'ride-top-right' }, [div({ class: 'minimap-wrap' }, [el('span', { class: 'map-stand-in' }, t('Map'))]), sham('course-bar', t('Course')), D.tr, sham('others', t('Race')), sham('nearby', t('Computer riders nearby')), sham('ghost-readout', t('Ghosts')), sham('sensor-panel', t('Devices'))]),
        div({ class: 'ride-low' }, [div({ class: 'hud-low' }, [D.bl, D.bc, D.br]), div({ class: 'ride-bottom' }, [div({ class: 'ride-side' }, [sham('cam-panel', t('Camera'))]), sham('hill-bar', t('Hill profile')), div({ class: 'ride-controls-region' }, [sham('ride-controls', t('Pause, Stop, Finish…'))])])])
      ]));
      hud = new HUD(D, { kg: p.weightKg, age: p.age, ftp: p.ftpW });
      for (let k = 200; k < 1500; k++) { const x = sample(k, p.ftpW, p.weightKg); if (k < 1200) hud.meters.feed(x); else hud.render(x, only()); } // twenty minutes behind us, five of them drawn
      drag(D);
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
  const only = () => ({ ...S, screens: [{ ...cur, when: null }], screenId: cur.id });
  const draw = () => { if (!hud) return; wear(doc.querySelector('.ride-root'), cur); hud.picker = null; hud.render(sample(clock, p.ftpW, p.weightKg), only()); };
  const changed = (again = true) => { save(); draw(); if (again) drawPanel(); };

  // ---- one stat ----
  const entry = (id) => cur.hud.find((l) => l.id === id), dockOf = (l) => l.dock || 'tl';
  function move(id, before) { // place `id` where the shown stat `before` is
    const L = cur.hud, from = L.findIndex((l) => l.id === id), to = L.findIndex((l) => l.id === before);
    if (from < 0 || to < 0 || from === to) return;
    const dock = L[to].dock; L.splice(to, 0, L.splice(from, 1)[0]); entry(id).dock = dock;
  }
  function step(id, d) {
    const shown = cur.hud.filter((l) => l.visible && dockOf(l) === dockOf(entry(id))).map((l) => l.id), other = shown[shown.indexOf(id) + d];
    if (other) { move(id, other); changed(false); }
  }
  // Colours to choose from; `extra` are choices without a colour of their own.
  const inks = (value, extra, onPick) => { const box = div({ class: 'ink-row' }); const paint = () => box.replaceChildren(...[...extra, ...Object.entries(INKS).map(([id, [label, c]]) => ({ value: id, label: t(label), c }))].map((o) => el('button', { type: 'button', class: 'ink' + (!o.c || o.value === 'ink' ? ' dark' : ''), style: { background: o.c || '#3a4257' }, 'aria-pressed': String(o.value === value), onclick: () => { value = o.value; onPick(value); paint(); } }, o.label))); paint(); return box; };
  const row = (label, control, hint) => div({ class: 'field' }, [el('label', {}, label), control, hint ? div({ class: 'hint' }, hint) : null]);
  function edit(id) {
    const item = entry(id), def = READINGS[id], wide = view === 'desktop', set = (k, v) => { if (v === '' || v == null) delete item[k]; else item[k] = v; changed(false); };
    const units = ['power', 'speed', 'distance', 'altitude', 'energy', 'temperature', 'gradient', 'cadence', 'heartRate'].includes(def.type) ? unitOptions(def.type) : [], full = !!rangeOf(id, {});
    sheet(item.name || t(def.label), [
      { label: t('Hide it'), onClick: () => { item.visible = false; changed(); } }
    ], div({}, [
      row(t('Place'), tiles(Object.entries(DOCKS).map(([value, label]) => ({ value, label: t(label) })), dockOf(item), (v) => set('dock', v))),
      row(t('Order'), div({ class: 'row' }, [btn(t('Earlier'), () => step(id, -1), 'btn ghost'), btn(t('Later'), () => step(id, 1), 'btn ghost')])),
      row(t('Size'), tiles([{ value: 's', label: t('Small') }, { value: '', label: t('Normal') }, { value: 'l', label: t('Large') }, { value: 'xl', label: t('Huge') }], item.size || '', (v) => set('size', v))),
      full ? row(t('Style'), tiles([{ value: '', label: t('Number') }, { value: 'bar', label: t('Number and bar') }, { value: 'ring', label: t('Dial') }], item.style || '', (v) => set('style', v))) : null,
      row(t('Colour'), inks(item.ink || '', [{ value: '', label: t('As the screen') }, /^(power|best|pctFtp|avgPower|normPower|maxPower|lapPower)/.test(id) || ['heartRate', 'gradient'].includes(def.type) || ['pctHr', 'hrZone'].includes(id) ? { value: 'zone', label: t('By zone') } : null].filter(Boolean), (v) => set('ink', v))),
      def.trend ? row(t('Trend line'), tiles([
        { value: 'off', label: t('Off') }, { value: 60, label: t('1 minute') }, { value: 300, label: t('5 minutes') }, { value: 1200, label: t('20 minutes') }, { value: 'all', label: t('Whole ride') },
        id === 'gradient' || id === 'altitude' ? { value: 'ahead', label: t('The road ahead') } : null
      ].filter(Boolean), sparkSpan(item, wide) || 'off', (v) => set('spark', v))) : null,
      units.length > 1 ? field(t('Unit'), select([{ value: '', label: t('Same as everywhere') }, ...units.map((x) => ({ value: x.id, label: x.label }))], item.unit || '', (v) => set('unit', v))) : null,
      !['time', 'clock', 'text', 'gap', 'signedW', 'vam'].includes(def.type) ? row(t('Decimals'), tiles([{ value: '', label: t('Usual') }, ...[0, 1, 2].map((n) => ({ value: n, label: num(n) }))], item.dec ?? '', (v) => set('dec', v))) : null,
      row(t('Your own name for it'), el('input', { type: 'text', value: item.name || '', maxlength: 24, placeholder: t(def.label), enterkeyhint: 'done', oninput: (e) => set('name', e.target.value.trim()) }))
    ]));
  }

  // Tap a stat to change it; drag it to move it, also to another place.
  function drag(D) {
    let id = null, at = null, moved = false;
    const all = Object.values(D), tilesOf = () => all.flatMap((d) => [...d.children]), under = (e) => doc.elementFromPoint(e.clientX, e.clientY);
    const near = (e) => all.find((d) => { const r = d.getBoundingClientRect(); return e.clientX > r.left - 30 && e.clientX < r.right + 30 && e.clientY > r.top - 30 && e.clientY < r.bottom + 30; });
    for (const d of all) d.addEventListener('pointerdown', (e) => { id = under(e)?.closest('.hud-tile')?.dataset.id || null; at = [e.clientX, e.clientY]; moved = false; });
    doc.addEventListener('pointermove', (e) => {
      if (!id) return;
      if (!moved && Math.hypot(e.clientX - at[0], e.clientY - at[1]) < 10) return;
      moved = true;
      const over = under(e)?.closest?.('.hud-tile')?.dataset.id, dock = near(e)?.dataset.dock;
      if (over && over !== id) { move(id, over); draw(); } else if (!over && dock && dock !== dockOf(entry(id))) { entry(id).dock = dock; draw(); }
      for (const d of all) d.classList.toggle('target', d.dataset.dock === dockOf(entry(id)));
      for (const x of tilesOf()) x.classList.toggle('dragging', x.dataset.id === id);
    });
    const stop = () => { const was = id; id = null; if (!was) return; for (const d of all) d.classList.remove('target'); if (moved) { for (const x of tilesOf()) x.classList.remove('dragging'); changed(); } else edit(was); };
    doc.addEventListener('pointerup', stop); doc.addEventListener('pointercancel', () => { moved = true; stop(); });
  }

  // ---- the screens ----
  function drawList() {
    const at = S.screens.indexOf(cur);
    list.replaceChildren(
      tiles([...S.screens.map((x) => ({ value: x.id, label: screenName(x), hint: [x.id === S.screenId && S.screens.length > 1 ? t('Usual') : '', x.when ? t(WHENS[x.when]) : ''].filter(Boolean).join(', ') || null })), { value: '+', label: t('+ New screen') }], cur.id, (id) => { if (id === '+') { addSheet(); drawList(); } else { cur = S.screens.find((x) => x.id === id); drawList(); changed(); } }),
      div({ class: 'row' }, [
        btn(t('Rename'), () => askName(t('Name of this screen'), screenName(cur), (v) => { cur.name = v; save(); drawList(); }), 'btn ghost'),
        btn(t('Copy'), () => { const c = { ...structuredClone(cur), id: newId(), name: t('{name}, copy', { name: screenName(cur) }).slice(0, 40), when: null }; S.screens.splice(at + 1, 0, c); cur = c; drawList(); changed(); }, 'btn ghost'),
        S.screens.length > 1 && cur.id !== S.screenId ? btn(t('Make it the usual one'), () => { S.screenId = cur.id; save(); drawList(); }, 'btn ghost') : null,
        S.screens.length > 1 ? btn(t('Delete'), () => {
          const gone = cur, usual = S.screenId; S.screens.splice(at, 1); if (usual === gone.id) S.screenId = S.screens[0].id; cur = S.screens[Math.min(at, S.screens.length - 1)]; drawList(); changed();
          toast(t('{name} deleted', { name: screenName(gone) }), 8000, { label: t('Undo'), onClick: () => { S.screens.splice(at, 0, gone); S.screenId = usual; cur = gone; save(); if (root.isConnected) { drawList(); changed(); } } });
        }, 'btn ghost danger') : null
      ].filter(Boolean)));
  }
  function addSheet() {
    // i18n-keys: Enough for a ride, without covering the road | Four numbers | Target, a power dial and the block | Gradient, height and what is left | Your place and the gaps, top middle | A large map and little else | Many numbers in four columns, no map | Only the view, with three numbers at the bottom | Every stat there is
    const about = { everyday: 'Enough for a ride, without covering the road', minimal: 'Four numbers', workout: 'Target, a power dial and the block', climb: 'Gradient, height and what is left', race: 'Your place and the gaps, top middle', explore: 'A large map and little else', numbers: 'Many numbers in four columns, no map', cinema: 'Only the view, with three numbers at the bottom', everything: 'Every stat there is' };
    const d = sheet(t('Start from'), Object.entries(TEMPLATES).map(([kind, label]) => ({ label: t(label), hint: t(about[kind]), onClick: () => { const x = makeScreen(kind); S.screens.push(x); cur = x; drawList(); changed(); } })));
    return d;
  }

  // ---- stats, look, everything else ----
  function drawPanel() {
    const L = cur.look, P = cur.parts, look = (k) => (v) => { L[k] = v; changed(false); }, piece = (k) => (v) => { P[k] = v; changed(false); };
    const slide = (label, k, min, max, by, show) => { const out = el('strong', {}, show(L[k])); return row(label, div({ class: 'range-row' }, [el('input', { type: 'range', min, max, step: by, value: L[k], 'aria-label': label, oninput: (e) => { L[k] = +e.target.value; out.textContent = show(L[k]); changed(false); } }), out])); };
    const body = part === 'stats' ? [
      div({ class: 'hint' }, t('Tap a stat in the picture to change its size, style, colour or place. Drag it to move it. Tap one here to show or hide it.')),
      ...Object.entries(GROUPS).map(([g, ids]) => { const on = ids.filter((id) => entry(id).visible); return el('details', { class: 'stat-group', open: opened.has(g), ontoggle: (e) => { e.target.open ? opened.add(g) : opened.delete(g); } }, [el('summary', {}, `${t(g)} (${t('{n} of {total}', { n: num(on.length), total: num(ids.length) })})`), tiles(ids.map((id) => ({ value: id, label: t(READINGS[id].label) })), on, (v) => { for (const id of ids) entry(id).visible = v.includes(id); save(); draw(); }, { max: ids.length })]); })
    ] : part === 'look' ? [
      row(t('Ready-made looks'), tiles(Object.entries(LOOKS).map(([value, x]) => ({ value, label: t(x.label) })), Object.keys(LOOKS).find((id) => JSON.stringify(lookOf(id)) === JSON.stringify(L)), (id) => { cur.look = lookOf(id); changed(); })),
      row(t('Behind the numbers'), tiles(Object.entries(PANELS).map(([value, label]) => ({ value, label: t(label) })), L.panel, look('panel'))),
      slide(t('How solid'), 'opacity', 0, 100, 5, (v) => `${num(v)}%`), slide(t('Size of everything'), 'scale', 60, 200, 5, (v) => `${num(v)}%`),
      row(t('Columns'), tiles([1, 2, 3, 4, 5, 6].map((n) => ({ value: n, label: num(n) })), L.cols, look('cols')), t('At the sides. A phone shows two at most.')),
      row(t('Lettering'), tiles(Object.entries(FONTS).map(([value, [label]]) => ({ value, label: t(label) })), L.font, look('font'))),
      row(t('Colour of the numbers'), inks(L.ink, [], look('ink'))),
      checkbox(t('Colour power by its zone'), L.zones, look('zones')),
      row(t('Names of the stats'), tiles([{ value: 'below', label: t('Below') }, { value: 'above', label: t('Above') }, { value: 'beside', label: t('Beside') }, { value: 'off', label: t('Hidden') }], L.label, look('label'))),
      checkbox(t('Names in capitals'), L.caps, look('caps')),
      row(t('Space between'), tiles([{ value: 'tight', label: t('Tight') }, { value: 'normal', label: t('Normal') }, { value: 'airy', label: t('Airy') }], L.gap, look('gap'))),
      row(t('Corners'), tiles([{ value: 'square', label: t('Square') }, { value: 'round', label: t('Rounded') }, { value: 'pill', label: t('Very round') }], L.corner, look('corner')))
    ] : [
      row(t('Show'), tiles(Object.entries(SHOWN).map(([value, label]) => ({ value, label: t(label) })), Object.keys(SHOWN).filter((k) => P[k]), (v) => { for (const k of Object.keys(SHOWN)) P[k] = v.includes(k); changed(false); }, { max: 20 })),
      row(t('Size of the map'), tiles([{ value: 's', label: t('Small') }, { value: 'm', label: t('Normal') }, { value: 'l', label: t('Large') }, { value: 'xl', label: t('Huge') }], P.mapSize, piece('mapSize'))),
      row(t('Shape of the map'), tiles([{ value: 'square', label: t('Square') }, { value: 'round', label: t('Round') }, { value: 'wide', label: t('Wide') }], P.mapShape, piece('mapShape'))),
      row(t('Size of the hill profile'), tiles([{ value: 's', label: t('Small') }, { value: 'm', label: t('Normal') }, { value: 'l', label: t('Large') }], P.hillSize, piece('hillSize'))),
      checkbox(t('Map on the left, stats on the right'), P.flip, piece('flip')),
      checkbox(t('Hide the buttons when nothing is touched for 4 seconds'), P.fade, piece('fade')),
      div({ class: 'hint' }, t('Keys work even when the buttons are hidden: Space pauses, Esc leaves, ? lists them all.'))
    ];
    panel.replaceChildren(
      row(t('Show this screen by itself'), tiles([{ value: null, label: t('Never') }, ...Object.entries(WHENS).map(([value, label]) => ({ value, label: t(label) }))], cur.when, (v) => { for (const x of S.screens) if (v && x.when === v) x.when = null; cur.when = v; save(); drawList(); }), S.screens.length > 1 ? t('It goes away again afterwards. While riding, X or the Screen button changes screens, and H hides everything.') : t('For this, make a second screen first, so there is one to go back to.')),
      tiles([{ value: 'stats', label: t('Stats') }, { value: 'look', label: t('Look') }, { value: 'parts', label: t('Map and the rest') }], part, (v) => { part = v; drawPanel(); }), ...body);
  }
  const opened = new Set(['Power']);
  drawList(); drawPanel();

  root.append(
    div({ class: 'field' }, [el('label', {}, t('Your screens')), list]),
    div({ class: 'row preview-row' }, [
      tiles([{ value: 'desktop', label: t('Desktop') }, { value: 'phone', label: t('Phone') }], view, (v) => { view = v; mount(); }),
      tiles([{ value: 'day', label: t('Bright scene') }, { value: 'night', label: t('Night scene') }], scene, (v) => { scene = v; mount(); })
    ]),
    stage, panel
  );
  mount();
  const timer = setInterval(() => { clock++; draw(); }, 1000), onResize = () => fit();
  addEventListener('resize', onResize);
  ctx.onCleanup(() => { clearInterval(timer); removeEventListener('resize', onResize); });
  return root;
}
