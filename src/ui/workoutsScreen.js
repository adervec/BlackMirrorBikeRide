import { trashButton } from './trash.js';
import { div, el, btn, screen, tiles, toast, sheet } from './dom.js';
import { getState, activePlayer, addWorkout, getWorkout, deleteWorkout, restore, save } from '../state.js';
import { BUILTIN_WORKOUTS, GOALS, parseZwo, totalDuration, ZONES } from '../game/workouts.js';
import { blocksOf, stepsOf } from '../game/fit.js';
import { blockGraph, workoutSheet } from './workoutUi.js';
import { formatTime } from '../game/units.js';
import { t, num } from '../i18n.js';

// Which tile the reader is on: a goal, the tests, or their own.
export function renderWorkouts(ctx) {
  const s = getState(), ftp = activePlayer().ftpW, routeId = ctx.params.routeId || s.activities[0]?.routeId || s.routes[0]?.id, route = s.routes.find((r) => r.id === routeId);
  let group = ctx.params.goal || (s.workouts.length ? 'mine' : 'endurance');
  const go = (extra = {}) => ctx.router.go('workouts', { ...(ctx.params.routeId ? { routeId: ctx.params.routeId } : {}), goal: group, ...extra });

  const fileInput = el('input', { type: 'file', accept: '.zwo,.xml,application/xml,text/xml', multiple: true, style: { display: 'none' }, onchange: async (e) => {
    const bad = [];
    for (const f of e.target.files) { try { addWorkout(parseZwo(await f.text())); } catch { bad.push(f.name); } }
    group = 'mine'; go(); if (bad.length) toast(t('Not a Zwift workout: {files}', { files: bad.join(', ') }));
  } });
  const copy = (w) => { const made = addWorkout({ id: `wo-${crypto.randomUUID()}`, name: t('{name}, my copy', { name: w.name }), description: w.description || '', steps: structuredClone(w.steps) }); ctx.router.go('workoutEdit', { workoutId: made.id }); };
  const remove = (w) => { deleteWorkout(w.id); go(); toast(t('{name} deleted', { name: w.name }), 8000, { label: t('Undo'), onClick: () => { restore('workouts', w.id); go(); } }); };

  const card = (w) => div({ class: 'card wo-card' }, [
    div({ class: 'wo-card-head' }, [el('strong', {}, w.name), el('span', { class: 'dim' }, formatTime(totalDuration(w)))]),
    blockGraph(w.steps, ftp),
    w.description ? div({ class: 'hint', 'data-clamp': '3' }, w.description) : null,
    div({ class: 'row' }, [btn(t('Ride'), () => workoutSheet(ctx, w, routeId)),
      w.test ? null : btn(t('More'), () => sheet(w.name, [
        w.builtin ? null : { label: t('Edit'), onClick: () => ctx.router.go('workoutEdit', { workoutId: w.id }) },
        { label: t('Copy and change'), onClick: () => copy(w) },
        w.builtin ? null : { label: t('Delete'), danger: true, onClick: () => remove(w) }
      ]), 'btn ghost')])
  ]);
  const list = div({ class: 'wo-list' });
  const fill = () => {
    const all = group === 'mine' ? s.workouts : BUILTIN_WORKOUTS.filter((w) => (group === 'tests' ? w.test : w.goal === group)).map((w) => getWorkout(w.id));
    list.replaceChildren(...(all.length ? all.map(card) : [div({ class: 'empty' }, [t('Build your own workout, copy one of the others, or import a Zwift file.'), ' ', btn(t('Build a workout'), () => create())])]));
  };
  const create = () => { const w = addWorkout({ id: `wo-${crypto.randomUUID()}`, name: t('My workout'), description: '', steps: stepsOf([{ type: 'ramp', min: 5, lo: 0.5, hi: 0.75 }, { type: 'intervals', n: 4, on: 180, off: 120, onP: 1, offP: 0.55 }, { type: 'ramp', min: 5, lo: 0.6, hi: 0.4 }]) }); ctx.router.go('workoutEdit', { workoutId: w.id }); };
  fill();
  return screen(t('Workouts'), ctx, [
    div({ class: 'row' }, [btn(getState().settings.plan ? t('My training plan') : t('Make a training plan'), () => ctx.router.go('plan'), getState().settings.plan ? 'btn' : 'btn ghost')]),
    route && ctx.params.routeId ? div({ class: 'hint' }, t('For {route}. You can change the course before you start.', { route: route.name })) : null,
    tiles([{ value: 'mine', label: t('My workouts'), hint: num(s.workouts.length) }, ...GOALS.map((g) => ({ value: g.id, label: t(g.name), hint: t(g.description) })), { value: 'tests', label: t('Fitness tests'), hint: t('Find your FTP: the most watts you can hold for an hour') }], group, (v) => { group = v; go(); }),
    list,
    div({ class: 'row' }, [btn(t('Build a workout'), create, 'btn ghost'), btn(t('Import a Zwift file'), () => fileInput.click(), 'btn ghost'), fileInput, trashButton('workouts', (d) => d.name, () => go())]),
    div({ class: 'hint' }, t('The targets follow your FTP, now {ftp} W. A trainer that can be set holds the target for you. On other bikes the target is on screen and you turn the knob. Finish a fitness test and the app offers to save the result.', { ftp: num(ftp) }))
  ]);
}

// ---- the builder ----
const KINDS = () => [
  { value: 'warm', label: t('Warm-up'), make: () => ({ type: 'ramp', min: 8, lo: 0.5, hi: 0.75 }) },
  { value: 'steady', label: t('Steady'), make: () => ({ type: 'steady', min: 10, lo: 0.7, hi: 0.7 }) },
  { value: 'intervals', label: t('Intervals'), make: () => ({ type: 'intervals', n: 5, on: 60, off: 60, onP: 1.1, offP: 0.5 }) },
  { value: 'ramp', label: t('Ramp'), make: () => ({ type: 'ramp', min: 6, lo: 0.7, hi: 1 }) },
  { value: 'free', label: t('Ride as you like'), make: () => ({ type: 'free', min: 5 }) },
  { value: 'cool', label: t('Cool-down'), make: () => ({ type: 'ramp', min: 6, lo: 0.6, hi: 0.4 }) }
];
const titleOf = (b) => (b.type === 'free' ? t('Ride as you like') : b.type === 'steady' ? t('Steady') : b.type === 'intervals' ? t('Intervals') : b.hi >= b.lo ? t('Building up') : t('Easing off'));

export function renderWorkoutEdit(ctx) {
  const w = getState().workouts.find((x) => x.id === ctx.params.workoutId);
  if (!w) { queueMicrotask(() => ctx.router.go('workouts')); return div(); }
  const ftp = activePlayer().ftpW, abs = w.steps.length > 0 && w.steps.every((x) => x.abs || x.lo == null) && w.steps.some((x) => x.abs), blocks = blocksOf(w.steps), graph = div(), total = el('span', { class: 'dim' }), list = div({ class: 'wo-list' });
  let inWatts = abs || !!w.inWatts;
  const toShown = (p) => Math.round(abs ? p : inWatts ? p * ftp : p * 100), fromShown = (v) => (abs ? v : inWatts ? v / ftp : v / 100);
  const keep = () => { w.steps = stepsOf(blocks, abs); save(); graph.replaceChildren(blockGraph(w.steps, ftp)); total.textContent = formatTime(totalDuration(w)); };
  const number = (label, value, set, { min = 0, max = 9999, step = 1 } = {}) => el('label', { class: 'wo-num' }, [el('span', {}, label), el('input', { type: 'number', inputmode: step < 1 ? 'decimal' : 'numeric', min, max, step, value, onchange: (e) => { const v = parseFloat(e.target.value); if (!Number.isFinite(v)) { e.target.value = value; return; } const c = Math.min(max, Math.max(min, v)); e.target.value = c; set(c); keep(); } })]);
  const unit = () => (inWatts ? 'W' : t('% of FTP'));
  // A zone fills in its middle, so nobody has to know the numbers.
  const power = (label, b, key) => div({ class: 'wo-power' }, [number(`${label}, ${unit()}`, toShown(b[key]), (v) => { b[key] = fromShown(v); if (b.type === 'steady') b.hi = b.lo; }, { min: 10, max: inWatts ? 2000 : 300 }),
    btn(t('By zone'), () => sheet(t('Pick a zone'), ZONES.map((z, i) => { const from = i ? ZONES[i - 1].max : 0.4, mid = z.max === Infinity ? 1.7 : (from + z.max) / 2; return { label: `Z${z.z} ${t(z.name)}`, hint: `${num(mid * ftp)} W`, onClick: () => { b[key] = abs ? Math.round(mid * ftp) : Math.round(mid * 100) / 100; if (b.type === 'steady') b.hi = b.lo; draw(); keep(); } }; })), 'btn small ghost')]);
  const cadence = (b) => number(t('Turns a minute, 0 for any'), b.cadence || 0, (v) => { b.cadence = v || null; }, { max: 200 });
  const minutes = (b) => number(t('Minutes'), b.min, (v) => { b.min = v; }, { min: 0.1, max: 300, step: 0.5 });
  const draw = () => list.replaceChildren(...blocks.map((b, i) => div({ class: 'card wo-card' }, [
    div({ class: 'wo-card-head' }, [el('strong', {}, `${num(i + 1)}. ${titleOf(b)}`), div({ class: 'row' }, [
      i ? btn(t('Up'), () => { blocks.splice(i - 1, 0, blocks.splice(i, 1)[0]); draw(); keep(); }, 'btn small ghost') : null, i < blocks.length - 1 ? btn(t('Down'), () => { blocks.splice(i + 1, 0, blocks.splice(i, 1)[0]); draw(); keep(); }, 'btn small ghost') : null,
      blocks.length > 1 ? btn(t('Remove'), () => { const [gone] = blocks.splice(i, 1); draw(); keep(); toast(t('Block removed'), 8000, { label: t('Undo'), onClick: () => { blocks.splice(i, 0, gone); draw(); keep(); } }); }, 'btn small ghost') : null
    ])]),
    div({ class: 'wo-fields' }, b.type === 'intervals' ? [number(t('Times'), b.n, (v) => { b.n = Math.round(v); }, { min: 2, max: 60 }), number(t('Hard, seconds'), b.on, (v) => { b.on = v; }, { min: 5, max: 7200 }), power(t('Hard'), b, 'onP'), number(t('Easy, seconds'), b.off, (v) => { b.off = v; }, { min: 5, max: 7200 }), power(t('Easy'), b, 'offP'), cadence(b)]
      : b.type === 'free' ? [minutes(b)] : b.type === 'steady' ? [minutes(b), power(t('Power'), b, 'lo'), cadence(b)] : [minutes(b), power(t('From'), b, 'lo'), power(t('To'), b, 'hi')])
  ])));
  draw(); keep();
  return screen(t('Build a workout'), ctx, [
    div({ class: 'card' }, [
      div({ class: 'field' }, [el('label', {}, t('Name')), el('input', { type: 'text', value: w.name, maxlength: 80, enterkeyhint: 'done', oninput: (e) => { w.name = e.target.value.trim() || t('My workout'); save(); } })]),
      div({ class: 'wo-card-head' }, [el('span', {}, t('Saved as you go')), total]), graph,
      abs ? null : tiles([{ value: false, label: t('% of FTP'), hint: t('Follows you as you get fitter') }, { value: true, label: t('Watts') }], inWatts, (v) => { inWatts = v; w.inWatts = v; draw(); keep(); })
    ]),
    list,
    div({ class: 'field' }, [el('label', {}, t('Add a block')), div({ class: 'pick-tiles' }, KINDS().map((k) => el('button', { type: 'button', class: 'pick-tile', onclick: () => { const b = k.make(); if (abs) for (const x of ['lo', 'hi', 'onP', 'offP']) if (b[x]) b[x] = Math.round(b[x] * ftp); blocks.push(b); draw(); keep(); list.lastChild.scrollIntoView({ block: 'center' }); } }, el('strong', {}, k.label))))]),
    div({ class: 'row' }, [btn(t('Ride it'), () => workoutSheet(ctx, getWorkout(w.id)))])
  ], { backTo: 'workouts' });
}
