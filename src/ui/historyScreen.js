import { div, el, h, btn, screen, table, tiles, field, numberInput, sheet, toast } from './dom.js';
import { getState, activePlayer, getRoute, deleteActivity, restore, samplesOf, isBestRide, save, setActivityReview } from '../state.js';
import { formatTime, formatString, idealText, toUnit, fromUnit, unitSymbol } from '../game/units.js';
import { trashButton } from './trash.js';
import { startOf, endOf, addDays, ridesIn, weekOf, totals } from '../game/summary.js';
import { effortText, weekBars, targetBar, changeText } from './menuScreen.js';
import { lapsOf } from '../game/activity.js';
import { buildProfile } from '../routes/virtualRoute.js';
import { activityToTcx, tcxFilename } from '../game/tcx.js';
import { downloadText } from '../routes/io.js';
import { COWORK_APP, coworkManifest, parseReviews } from '../cloud/brief.js';
import { loadCowork, pushCoworkFolder, filesNow } from '../cloud/coworkFolder.js';
import { t, fmtDate, fmtDateTime, isoDay } from '../i18n.js';


// Folder cowork through the maker's shared panel (https://adervec.github.io/cowork.js, fs mode):
// the panel drives a folder you pick; we hand it the brief digest + the ride history (see
// cloud/brief.js) and show whatever an agent writes to coach/reply.json. Nothing here talks to a
// network. The same files are rewritten headlessly after every ride (cloud/coworkFolder.js).
function coworkReplyText(reply) {
  return typeof reply === "string" ? reply : (reply && (reply.reply || (reply.payload && reply.payload.reply))) || JSON.stringify(reply, null, 2);
}
function coachSection(s) {
  const host = div({ class: 'coach-host' });
  const out = el('pre', { class: 'coach-reply hint', style: 'white-space:pre-wrap;display:none;margin-top:10px' });
  const show = (text) => { out.textContent = text; out.style.display = text ? '' : 'none'; };
  try { show(localStorage.getItem('bmbr-coach-reply') || ''); } catch { /* private mode */ }
  Promise.all([loadCowork(), filesNow(s)]).then(([cw, files]) => {
    if (!cw || host.childElementCount) return;
    cw.mount(host, {
      app: COWORK_APP, manifest: coworkManifest(),
      // each channel writes only its own files, so its declared requestHash is its own
      files: (ch) => Object.fromEntries(Object.entries(files).filter(([p]) => ch === 'coach' ? !p.startsWith('ride-review/') : p.startsWith(ch + '/'))),
      // cowork v2 (house standard): review before the advice replaces the current one; undo from the history.
      // BRIEF.md stays ours (coworkFiles writes it, and so does the headless push after every ride).
      channels: {
        coach: {
          label: t('Ride coach'),
          preview: (reply) => [{ id: 'reply', label: t('Show this advice (replaces the current one)'), detail: coworkReplyText(reply).slice(0, 400) }],
          apply: (reply) => {
            let prev = ''; try { prev = localStorage.getItem('bmbr-coach-reply') || ''; } catch { /* private mode */ }
            const text = coworkReplyText(reply);
            try { localStorage.setItem('bmbr-coach-reply', text); } catch { /* quota */ }
            show(text);
            return { summary: t('new coaching advice shown'), undo: { prev } };
          },
          undo: (data) => { try { localStorage.setItem('bmbr-coach-reply', data.prev || ''); } catch { /* quota */ } show(data.prev || ''); }
        },
        'ride-review': {
          label: t('Ride review (AI grade per ride)'),
          schedule: 'daily', // and the folder push after every ride rewrites the request
          preview: (reply) => parseReviews(reply, s.activities.map((a) => a.id)).map((r) => {
            const a = s.activities.find((x) => x.id === r.sessionId);
            return { id: r.sessionId, label: t('{route}, {date}: {grade}', { route: a.routeName, date: fmtDate(a.date), grade: r.grade }), detail: r.summary };
          }),
          apply: (reply, acceptedIds) => {
            const ok = new Set(acceptedIds), prev = {}, at = new Date().toISOString();
            for (const r of parseReviews(reply, s.activities.map((a) => a.id))) {
              if (!ok.has(r.sessionId)) continue;
              prev[r.sessionId] = s.activities.find((a) => a.id === r.sessionId).aiReview || null;
              setActivityReview(r.sessionId, { ...r, at });
            }
            pushCoworkFolder();
            return { summary: t.n('{n} ride review added', '{n} ride reviews added', Object.keys(prev).length), undo: { prev } };
          },
          undo: (data) => { for (const [id, r] of Object.entries(data.prev || {})) setActivityReview(id, r); pushCoworkFolder(); }
        }
      }
    });
  });
  return div({ class: 'coach' }, [
    div({ class: 'hint' }, t('Hand your rides to your AI helper for coaching. The reply shows here.')),
    host, out
  ]);
}

// The AI's grade, shown under the ride, beside (never replacing) the app's own numbers.
function aiReviewBlock(r) {
  const li = (items) => (items?.length ? el('ul', {}, items.map((x) => el('li', {}, x))) : null);
  return div({ class: 'ai-review', 'data-clamp': '6' }, [
    div({}, [el('span', { class: 'badge' }, t('AI review {grade}', { grade: r.grade || '' })), ' ', r.summary || '']),
    r.strengths?.length ? div({ class: 'dim small' }, t('Strengths')) : null, li(r.strengths),
    r.fixes?.length ? div({ class: 'dim small' }, t('To fix')) : null, li(r.fixes),
    r.next ? div({ class: 'small' }, t('Next: {next}', { next: r.next })) : null
  ]);
}

const noRecording = () => t('The recording of this ride is still on your other device. It arrives with the next sync.');

// TCX with altitude when the route still exists; without it when it doesn't.
async function exportTcx(ride) {
  const samples = await samplesOf(ride.id);
  if (!samples) { toast(noRecording()); return; }
  const a = { ...ride, samples };
  const r = getRoute(a.routeId);
  downloadText(tcxFilename(a), activityToTcx(a, r ? buildProfile(r, { reverse: a.reverse }) : null), 'application/vnd.garmin.tcx+xml');
}

// A day or a week: step back and forth, its totals, and for a week the target.
function spanCard(ctx, s, span, from, to, acts) {
  const u = s.settings.units, ftp = activePlayer().ftpW, now = new Date(), week = span.unit === 'week';
  const T = week ? weekOf(s.activities, from, now, ftp) : totals(acts, ftp), current = +startOf(span.unit, now) === +from;
  const step = (n) => ctx.router.go('history', { span: { unit: span.unit, from: isoDay(addDays(from, n * (week ? 7 : 1))) } });
  const stat = (label, v) => div({ class: 'sum-stat' }, [el('strong', {}, v), el('span', {}, label)]);
  const g = s.settings.weekTarget, target = div();
  const drawTarget = () => {
    const bar = targetBar(T), units = u.distance;
    target.replaceChildren(...[bar, div({ class: 'field' }, [el('label', {}, t('Weekly target')), tiles([
      { value: '', label: t('None') }, { value: 'time', label: t('Hours') }, { value: 'distance', label: t('Distance') }
    ], g.kind, (v) => { g.kind = v; save(); drawTarget(); })]),
    g.kind === 'time' ? field(t('Hours a week'), numberInput(g.hours, (v) => { if (v > 0 && v < 100) { g.hours = v; save(); } }, { min: 0.5, max: 60, step: 0.5 })) : null,
    g.kind === 'distance' ? field(unitSymbol('distance', units), numberInput(Math.round(toUnit('distance', g.metres, units)), (v) => { const m = fromUnit('distance', v, units); if (m > 0) { g.metres = m; save(); } }, { min: 1, step: 1 })) : null].filter(Boolean));
  };
  if (week && current) drawTarget();
  return div({ class: 'card' }, [
    div({ class: 'span-head' }, [
      el('button', { class: 'btn ghost', 'aria-label': t('Earlier'), onclick: () => step(-1) }, '‹'),
      h(2, current ? (week ? t('This week') : t('Today')) : week ? t('{from} to {to}', { from: fmtDate(from), to: fmtDate(addDays(to, -1)) }) : fmtDate(from)),
      el('button', { class: 'btn ghost', 'aria-label': t('Later'), disabled: current, onclick: () => step(1) }, '›')
    ]),
    div({ class: 'sum-stats' }, [
      stat(t('Time'), formatTime(T.time)), stat(t('Distance'), formatString('distance', T.distance, u)),
      T.ideal ? stat(t('Ideal distance'), formatString('distance', T.ideal, u)) : null,
      stat(t('Climb'), formatString('altitude', T.ascent, u)), stat(t('Energy'), formatString('energy', T.energy, u)), stat(t('Effort'), effortText(T.hard))
    ]),
    week ? weekBars(T, now) : null,
    week && current && changeText(T) ? div({ class: 'hint' }, changeText(T)) : null,
    target
  ]);
}

export function renderHistory(ctx) {
  const s = getState();
  const routeId = ctx.params.routeId || null;
  const route = routeId ? getRoute(routeId) : null;
  const u = s.settings.units;
  pushCoworkFolder(s); // keep the folder current whenever someone looks at history

  // One day or one week, opened from the main screen: { unit, from }
  const span = ctx.params.span || null, from = span && new Date(span.from + 'T00:00:00'), to = span && endOf(span.unit, from);
  const acts = span ? ridesIn(s.activities, from, to) : s.activities.filter((a) => !routeId || a.routeId === routeId);
  const best = new Set(acts.filter(isBestRide).map((a) => a.id));
  const isPB = (a) => best.has(a.id);
  const lapCount = (a) => lapsOf(a).filter((l) => l.ok).length;
  const open = (a, extra) => ctx.router.go('ride', { routeId: a.routeId, reverse: a.reverse, ...extra });
  const replay = async (a) => { const samples = await samplesOf(a.id); if (samples) open(a, { mode: 'replay', activityId: a.id, samples }); else toast(noRecording()); };
  const remove = (a) => {
    const redraw = () => { pushCoworkFolder(); ctx.router.go('history', ctx.params); };
    deleteActivity(a.id); redraw();
    toast(t('Ride deleted'), 8000, { label: t('Undo'), onClick: () => { restore('activities', a.id); redraw(); } });
  };
  const more = (a) => sheet(`${a.routeName}, ${fmtDate(a.date)}`, [
    getRoute(a.routeId) ? { label: t('Ride again'), hint: t('The same course and direction.'), onClick: () => open(a, {}) } : null,
    getRoute(a.routeId) && lapCount(a) ? { label: t('Chase this ride'), hint: t('Its best lap rides with you on the map.'), onClick: () => open(a, { ghostId: a.id }) } : null,
    { label: t('Save as a TCX file'), hint: t('For Strava, Garmin Connect and others.'), onClick: () => exportTcx(a) },
    { label: t('Delete'), danger: true, onClick: () => remove(a) }
  ]);

  const COLS = [
    { id: 'date', desc: true, sort: (a) => Date.parse(a.date), label: t('Ride'), cell: (a) => div({ class: 't-name' }, [
      el('span', {}, a.reverse ? t('{route}, reversed', { route: a.routeName }) : a.routeName),
      isPB(a) ? el('span', { class: 'badge badge-pb' }, t('Best')) : null,
      a.workoutName ? el('span', { class: 'badge badge-virtual', title: t('Structured workout') }, a.workoutName) : null,
      div({ class: 't-sub' }, fmtDateTime(a.date) + ([...new Set([a.source, ...Object.values(a.sources || {})])].filter(Boolean).map((x) => `, ${x}`).join(''))),
      a.aiReview ? aiReviewBlock(a.aiReview) : null
    ]) },
    { id: 'laps', desc: true, sort: lapCount, label: t('Laps'), align: 'right', cell: (a) => String(lapCount(a)) },
    { id: 'lap', sort: (a) => a.lapTimeS, label: t('Best lap'), align: 'right', cell: (a) => (a.lapTimeS != null ? formatTime(a.lapTimeS) : '–') },
    { id: 'time', desc: true, sort: (a) => a.durationS, label: t('Duration'), align: 'right', cell: (a) => formatTime(a.durationS) },
    { id: 'distance', desc: true, sort: (a) => a.distanceM, label: t('Distance'), align: 'right', cell: (a) => formatString('distance', a.distanceM, u) },
    { id: 'ideal', desc: true, sort: (a) => a.ideal?.mid, label: t('Ideal distance'), align: 'right', cell: (a) => { if (!a.ideal) return '–'; const i = idealText(a.ideal, u); return el('span', {}, [i.text + (a.ideal.est ? ' *' : ''), div({ class: 't-sub' }, i.range)]); } },
    { id: 'power', desc: true, sort: (a) => a.avgPower, label: t('Avg Power'), align: 'right', cell: (a) => formatString('power', a.avgPower, u) },
    { id: 'speed', desc: true, sort: (a) => a.avgSpeed, label: t('Avg Speed'), align: 'right', cell: (a) => formatString('speed', a.avgSpeed, u) },
    { id: 'climb', desc: true, sort: (a) => a.ascentM, label: t('Climb'), align: 'right', cell: (a) => formatString('altitude', a.ascentM, u) },
    { label: '', cell: (a) => {
      const missing = !getRoute(a.routeId);
      return div({ class: 't-actions' }, [
        missing ? el('span', { class: 'dim small' }, t('route deleted')) : btn(t('Replay'), () => replay(a), 'btn'),
        btn(t('More'), () => more(a), 'btn ghost')
      ]);
    } }
  ];

  const rows = acts.map((a) => ({ ...a, _rowClass: isPB(a) ? 'is-pb' : null }));

  return screen(route ? route.name : t('History'), ctx, [
    span ? spanCard(ctx, s, span, from, to, acts) : null,
    route ? div({ class: 'hint' }, t('Your best is your fastest full lap in each direction.')) : null,
    acts.length && !span ? div({ class: 'table-note' }, t.n('{n} ride, {dist} in all', '{n} rides, {dist} in all', acts.length, { dist: formatString('distance', acts.reduce((sum, a) => sum + a.distanceM, 0), u) })) : null,
    table(COLS, rows, { empty: span ? t('No rides then.') : t('Your rides will show up here. Pick a route to start one.'), sort: s.settings.sort.history || { by: 'date', desc: true }, onSort: (v) => { s.settings.sort.history = v; save(); } }),
    acts.some((a) => a.ideal?.est) ? div({ class: 'hint' }, t('* Worked out with your weight today, since none was saved with this ride.')) : null,
    route || span ? null : trashButton('activities', (d) => d.routeName && `${d.routeName}, ${fmtDateTime(d.date)}`, () => ctx.router.go('history', ctx.params)),
    route || span ? null : coachSection(s)
  ], { backTo: route ? 'routes' : 'menu' });
}
