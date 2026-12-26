import { trashButton } from './trash.js';
import { div, el, btn, screen, table, select, field, toast } from './dom.js';
import { getState, activePlayer, addWorkout, deleteWorkout, restore } from '../state.js';
import { BUILTIN_WORKOUTS, parseZwo, totalDuration, avgIntensity } from '../game/workouts.js';
import { formatTime } from '../game/units.js';
import { t } from '../i18n.js';

export function renderWorkouts(ctx) {
  const s = getState();
  let routeId = ctx.params.routeId || s.routes[0]?.id;
  const all = [...BUILTIN_WORKOUTS, ...s.workouts];

  const fileInput = el('input', {
    type: 'file', accept: '.zwo,.xml,application/xml,text/xml', multiple: true, style: { display: 'none' },
    onchange: async (e) => {
      for (const f of e.target.files) {
        try { addWorkout(parseZwo(await f.text())); }
        catch (err) { alert(t('{file}: {error}', { file: f.name, error: err.message })); }
      }
      ctx.router.go('workouts', { routeId });
    }
  });

  const COLS = [
    { label: t('Workout'), cell: (w) => div({ class: 't-name' }, [
      el('span', {}, w.name),
      w.test ? el('span', { class: 'badge badge-pb' }, t('FTP test')) : null,
      !w.builtin ? el('span', { class: 'badge badge-real' }, 'zwo') : null,
      div({ class: 't-sub' }, w.description || '')
    ]) },
    { label: t('Duration'), align: 'right', cell: (w) => formatTime(totalDuration(w)) },
    { label: t('Avg %FTP'), align: 'right', cell: (w) => (w.test === 'ramp' ? '—' : `${Math.round(avgIntensity(w) * 100)}%`) },
    { label: t('Blocks'), align: 'right', cell: (w) => String(w.steps.length) },
    { label: '', cell: (w) => div({ class: 't-actions' }, [
      btn(t('Ride ▷'), () => ctx.router.go('ride', { routeId, reverse: false, workoutId: w.id }), 'btn small'),
      !w.builtin ? btn('✕', () => {
        const redraw = () => ctx.router.go('workouts', { routeId });
        deleteWorkout(w.id); redraw();
        toast(t('{name} deleted', { name: w.name }), 8000, { label: t('Undo'), onClick: () => { restore('workouts', w.id); redraw(); } });
      }, 'btn small icon danger') : null
    ]) }
  ];

  const ftp = activePlayer().ftpW;
  return screen(t('Workouts'), ctx, [
    div({ class: 'card' }, [
      field(t('Ride it on'), select(s.routes.map((r) => ({ value: r.id, label: r.name })), routeId, (v) => { routeId = v; })),
      div({ class: 'hint' }, t('Targets are shares of your FTP, now {ftp} W. Change it in Garage & Rider, under Players. If the app can set your trainer, it holds the target for you; otherwise the target shows on screen and you hold it.', { ftp }))
    ]),
    table(COLS, all, { empty: t('No workouts.') }),
    div({ class: 'row' }, [btn(t('Import a .zwo file'), () => fileInput.click(), 'btn ghost'), fileInput, trashButton('workouts', (d) => d.name, () => ctx.router.go('workouts', { routeId }))]),
    div({ class: 'hint' }, t('Zwift workout files import as-is: warm-ups, ramps, intervals, free-ride blocks and text cues. In the ride, [ and ] change intensity by 5% and N skips a block. Finish a test and the summary offers to set your FTP.'))
  ]);
}
