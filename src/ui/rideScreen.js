import { div, h, el, btn, tiles } from './dom.js';
import { getState, getRoute, activeBike, activePlayer, activeRider, getActivity, getPB, addActivity, samplesOf, save, getWorkout, upsertPlayer } from '../state.js';
import { resolveSkybox } from '../routes/skyboxes.js';
import { sensors } from '../sensors/sensorManager.js';
import { WorldScene } from '../world/scene.js';
import { Minimap } from '../world/minimap.js';
import { HUD } from '../game/hud.js';
import { Session } from '../game/session.js';
import { CAMERA_MODES, CAMERA_LABELS } from '../world/cameras.js';
import { formatString, formatTime } from '../game/units.js';
import { pushCoworkFolder } from '../cloud/coworkFolder.js';
import { RideAudio } from '../game/audio.js';
import { ZONES } from '../game/workouts.js';
import { activityToTcx, tcxFilename } from '../game/tcx.js';
import { downloadText } from '../routes/io.js';
import { t, num, fmtDate, signed } from '../i18n.js';
import { lapLength } from '../routes/course.js';
import { ghostFromHistory, lapsOf, lapTable, bestLap, lapSamples, GHOST_KINDS } from '../game/activity.js';
import { paceGhost } from '../game/paceGhost.js';
import { ghostOptions, ghostLabel } from './ghosts.js';
// Camera labels (world/cameras.js) and zone names (game/workouts.js) are translated where shown:
// i18n-keys: Chase | Oncoming (rear) | Left Pan | Right Pan | Cockpit

// An in-progress ride is snapshotted here every few seconds; main.js turns a
// leftover snapshot (a crash, a killed tab) into a History entry on launch.
export const AUTOSAVE_KEY = 'bmbr.ride.inprogress';

export function renderRide(ctx) {
  const s = getState();
  const route = getRoute(ctx.params.routeId);
  if (!route) { ctx.router.go('routes'); return div(); }

  const mode = ctx.params.mode || 'ride';
  const reverse = !!ctx.params.reverse;
  // whoever opens a replay reads the recording first (see historyScreen.js)
  const replayActivity = mode === 'replay' ? { ...getActivity(ctx.params.activityId), samples: ctx.params.samples } : null;
  if (mode === 'replay' && !replayActivity) { ctx.router.go('history', { routeId: route.id }); return div(); }
  const workout = mode === 'ride' && ctx.params.workoutId ? getWorkout(ctx.params.workoutId) : null;

  // Up to three ghosts, each one lap (see game/activity.js). Every kind is looked
  // up once, so the reader can switch between them mid-ride.
  const lapKindNow = { len: lapLength(route), v: route.version || 1 };
  const chosen = ctx.params.ghostId ? getActivity(ctx.params.ghostId) : null;
  const ghosts = []; // filled as each recording arrives; the session reads the same list
  const addGhost = async (g, want) => {
    if (!g) return;
    if (!g.samples) { const all = await samplesOf(g.id); if (!all) return; g.samples = lapSamples(all, g.lap); }
    ghosts.push({ ...g, want });
  };
  let ghostsReady = Promise.resolve();
  if (mode !== 'preview') {
    const others = s.activities.filter((a) => a.id !== ctx.params.activityId);
    ghostsReady = Promise.all(GHOST_KINDS.map((k) => {
      const g = k === 'watts' ? (mode === 'ride' ? paceGhost({ route, reverse, player: activePlayer(), bike: activeBike(), watts: s.settings.ghost.watts, speed: s.settings.ghost.pace === 'speed' ? s.settings.ghost.speed : null }) : null)
        : k === 'prevLap' || k === 'today' ? null : ghostFromHistory(others, k, route.id, reverse, lapKindNow);
      return addGhost(g, k);
    }));
    const lap = chosen && bestLap(lapsOf(chosen), reverse);
    if (lap) addGhost({ kind: 'pick', id: chosen.id, date: chosen.date, time: lap.t1 - lap.t0, lap }, 'pick');
  }
  const ghostKinds = () => (!s.settings.ghost.enabled && !chosen ? [] : [...(chosen ? ['pick'] : []), ...(s.settings.ghost.enabled ? s.settings.ghost.kinds : [])].slice(0, 3));

  const sceneContainer = div({ class: 'scene-container' });
  const hudEl = div({ class: 'hud' });
  const minimapCanvas = el('canvas', { class: 'minimap' });
  const camPanel = el('details', { class: 'cam-panel' });
  const sensorPanel = el('details', { class: 'sensor-panel' });
  // On a phone the panels start folded, so they never cover the map or the stats.
  const roomy = matchMedia('(min-width: 701px) and (min-height: 501px)').matches;
  sensorPanel.open = camPanel.open = roomy;
  const ghostReadout = div({ class: 'ghost-readout', style: { display: 'none' } });
  const climbReadout = div({ class: 'climb-readout', style: { display: 'none' } });
  const overlay = div({ class: 'ride-overlay', style: { display: 'none' } });
  const banner = div({ class: 'ride-banner' });
  const controlsRegion = div({ class: 'ride-controls-region' });
  const workoutBar = workout ? buildWorkoutBar(workout) : null;

  const topRight = div({ class: 'ride-top-right' }, [
    div({ class: 'minimap-wrap' }, [minimapCanvas]),
    ghostReadout,
    climbReadout,
    mode === 'ride' ? sensorPanel : null
  ]);

  const root = div({ class: 'ride-root' }, [
    sceneContainer,
    div({ class: 'ride-top-left' }, [
      mode !== 'ride' ? div({ class: 'mode-badge ' + mode }, mode === 'preview' ? t('PREVIEW') : t('REPLAY')) : null,
      hudEl
    ]),
    topRight,
    div({ class: 'ride-bottom' }, [camPanel, controlsRegion]),
    workoutBar?.root,
    banner,
    overlay
  ]);

  let world, minimap, hud, session, pauseBtn, stopBtn, ghostPicker = null;
  let savedActivityId = null;
  const audio = mode === 'ride' && s.settings.audio?.enabled ? new RideAudio(s.settings.audio.volume) : null;

  // ---------- panels ----------
  // One device per slot. The words always say what is true now: nothing paired,
  // pairing, paired but silent, live, dropped or failed.
  const openSlots = new Set();
  function deviceSlot(st, { slot, name, connectLabel, connect, disconnect, extra }) {
    const busy = st.busy[slot], err = st.error[slot], sim = slot === 'power' && st.simulator;
    if (busy) return div({ class: 'device' }, [el('span', { class: 'device-state' }, t('Connecting...'))]);
    if (!name || sim) {
      const lost = slot === 'power' && st.lost;
      return div({ class: 'device' }, [
        err ? el('span', { class: 'device-state err' }, err) : lost ? el('span', { class: 'device-state err' }, t('Lost the connection to your bike')) : null,
        btn(err || lost ? t('Try again') : connectLabel, connect, 'btn small')
      ]);
    }
    const silent = slot === 'power' && st.silent;
    const d = el('details', { class: 'device on' }, [
      el('summary', {}, [el('span', { class: 'device-state' }, silent ? t('{name}: connected, start pedalling', { name }) : t('{name}: connected', { name })), el('span', { class: 'tick', 'aria-hidden': 'true' }, ' ✓')]),
      extra ? div({ class: 'small' }, extra) : null,
      div({ class: 'sensor-buttons' }, [btn(t('Change'), connect, 'btn small ghost'), btn(t('Disconnect'), disconnect, 'btn small ghost')])
    ]);
    if (openSlots.has(slot)) d.open = true;
    d.addEventListener('toggle', () => (d.open ? openSlots.add(slot) : openSlots.delete(slot)));
    return d;
  }
  function renderSensorPanel() {
    sensorPanel.innerHTML = '';
    const st = sensors.status();
    sensorPanel.append(el('summary', {}, t('Sensors')),
      deviceSlot(st, { slot: 'power', name: st.powerSource === 'Power Source' ? t('Power Source') : st.powerSource, connectLabel: t('Connect Trainer'),
        connect: () => sensors.connectPower(), disconnect: () => sensors.disconnectPower(),
        extra: st.controllable ? t('The app sets the resistance.') : t('You set the resistance on the bike.') }),
      deviceSlot(st, { slot: 'hr', name: st.hrSource === 'Heart Rate' ? t('Heart Rate') : st.hrSource, connectLabel: t('Connect heart rate'),
        connect: () => sensors.connectHeartRate(), disconnect: () => sensors.disconnectHeartRate() }));
    if (sensors.simulatorActive) {
      sensorPanel.append(
        div({ class: 'sensor-row sim-target' }, [el('span', {}, sensors.simulator.mode === 'auto' ? t('Simulator (auto)') : t('Simulator (manual)')),
          el('strong', { id: 'sim-target' }, `${sensors.simulator.targetWatts} W`)]),
        div({ class: 'sensor-buttons' }, [
          btn('−25 W', () => sensors.setSimulatorTarget(sensors.simulator.targetWatts - 25), 'btn small ghost'),
          btn('+25 W', () => sensors.setSimulatorTarget(sensors.simulator.targetWatts + 25), 'btn small ghost'),
          btn(sensors.simulator.mode === 'manual' ? t('Vary the watts by itself') : t('Hold steady watts'), () => sensors.startSimulator(sensors.simulator.mode === 'manual' ? 'auto' : 'manual'), 'btn small ghost')
        ]));
    } else if (!st.powerSource && !st.busy.power) {
      sensorPanel.append(btn(t('Use Simulator'), () => sensors.startSimulator('manual'), 'btn small ghost'));
    }
    if (!st.bleSupported) sensorPanel.append(div({ class: 'warn small' }, t('This browser cannot connect to bikes. Use Chrome or Edge.')));
  }

  function renderCamPanel() {
    camPanel.innerHTML = '';
    const cur = world ? world.cameraMode() : 'chase';
    camPanel.append(el('summary', {}, t('Camera (C to cycle)')),
      div({ class: 'cam-buttons' }, CAMERA_MODES.map((m, i) =>
        btn(t('{n}. {camera}', { n: i + 1, camera: t(CAMERA_LABELS[m]) }), () => { world.setCameraMode(m); renderCamPanel(); },
          'btn small' + (m === cur ? '' : ' ghost')))));
  }

  function renderControls() {
    controlsRegion.innerHTML = '';
    if (mode === 'preview') {
      const speed = el('input', { type: 'range', min: 5, max: 200, value: session.previewSpeed, oninput: (e) => session.setPreviewSpeed(+e.target.value) });
      const scrub = el('input', { type: 'range', min: 0, max: 1000, value: 0, class: 'scrub', oninput: (e) => session.seekFraction(+e.target.value / 1000) });
      scrub.id = 'scrub';
      controlsRegion.append(div({ class: 'ride-controls preview-controls' }, [
        h(3, t('Preview')),
        div({ class: 'pc-row' }, [el('label', {}, t('Speed')), speed]),
        div({ class: 'pc-row' }, [el('label', {}, t('Scrub')), scrub]),
        div({ class: 'row' }, [
          btn(t('⏪ -200m'), () => session.skip(-200), 'btn small ghost'),
          btn(t('+200m ⏩'), () => session.skip(200), 'btn small ghost'),
          btn(t('↺ Restart'), () => { session.seekFraction(0); session.previewAtEnd = false; }, 'btn small ghost'),
          btn(t('‹ Exit'), () => leaveRide(), 'btn small ghost')
        ])
      ]));
    } else if (mode === 'replay') {
      const mult = el('input', { type: 'range', min: 1, max: 30, step: 1, value: session.replaySpeedMul, oninput: (e) => { session.setReplaySpeed(+e.target.value); multLbl.textContent = `${e.target.value}×`; } });
      const multLbl = el('strong', {}, `${session.replaySpeedMul}×`);
      const scrub = el('input', { type: 'range', min: 0, max: 1000, value: 0, class: 'scrub', id: 'scrub', oninput: (e) => session.seekFraction(+e.target.value / 1000) });
      pauseBtn = btn(t('⏸ Pause'), () => session.togglePause());
      controlsRegion.append(div({ class: 'ride-controls replay-controls' }, [
        h(3, t('Replay · {date}', { date: fmtDate(replayActivity.date) })),
        div({ class: 'pc-row' }, [el('label', {}, t('Speed')), mult, multLbl]),
        div({ class: 'pc-row' }, [el('label', {}, t('Scrub')), scrub]),
        div({ class: 'row' }, [pauseBtn, btn(t('‹ Exit'), () => leaveRide(), 'btn small ghost')])
      ]));
    } else {
      pauseBtn = btn(t('⏸ Pause'), () => session.togglePause());
      controlsRegion.append(div({ class: 'ride-controls' }, [
        pauseBtn,
        (stopBtn = btn(t('Stop'), () => stopOrGo(), 'btn ghost')),
        btn(t('U-turn'), () => session.uTurn(), 'btn ghost'),
        btn(t('Ghosts'), () => toggleGhostPicker(), 'btn ghost'),
        btn(t('Finish'), () => finish(), 'btn ghost'),
        btn(t('‹ Exit'), () => leaveRide(), 'btn ghost')
      ]));
    }
  }

  function stopOrGo() { session.hold ? session.go() : session.hardStop(); }
  function finish() { if (session && !session.finished) { session.finished = true; session.stop(); showSummary(session.summary()); } }

  function toggleGhostPicker() {
    if (ghostPicker) { ghostPicker.remove(); ghostPicker = null; return; }
    ghostPicker = div({ class: 'ghost-picker' }, [
      h(3, t('Chase up to three')),
      tiles(ghostOptions(ghosts), s.settings.ghost.enabled ? s.settings.ghost.kinds : [], (kinds) => {
        s.settings.ghost.kinds = kinds; s.settings.ghost.enabled = kinds.length > 0; save();
        session.ghostKinds = ghostKinds();
      }, { max: 3 }),
      btn(t('Close'), () => toggleGhostPicker(), 'btn small ghost')
    ]);
    root.append(ghostPicker);
  }

  // A one-way course ended: finish, or ride back down the road.
  function showEndOfRoad(lap) {
    overlay.style.display = '';
    overlay.replaceChildren(div({ class: 'summary-card' }, [
      h(1, t('You reached the end')),
      lap ? h(2, formatTime(lap.t1 - lap.t0)) : null,
      div({ class: 'row' }, [
        btn(t('Finish'), () => finish()),
        btn(t('Turn round and ride back'), () => { overlay.style.display = 'none'; session.rideBack(); }, 'btn ghost')
      ])
    ]));
  }

  function lapRows(laps, samples) {
    const rows = lapTable(laps, samples), u = s.settings.units;
    const best = Math.min(...rows.filter((r) => r.ok).map((r) => r.time));
    const cell = (v, cls) => el('td', { class: cls || 'num' }, v);
    const head = [t('Lap'), t('Time'), t('Avg Power'), t('Heart Rate'), t('Cadence'), t('Avg Speed')];
    return div({ class: 'table-wrap lap-table' }, el('table', { class: 'data-table' }, [
      el('thead', {}, el('tr', {}, head.map((x, i) => el('th', { class: i ? 'num' : null }, x)))),
      el('tbody', {}, rows.map((r, i) => el('tr', { class: r.ok && r.time === best && rows.length > 1 ? 'is-pb' : null }, [
        cell(r.ok ? String(i + 1) : t('{n} (turned round)', { n: i + 1 }), 't-lap'),
        cell(formatTime(r.time)), cell(formatString('power', r.power, u)), cell(r.hr == null ? '–' : num(r.hr)), cell(r.cadence == null ? '–' : num(r.cadence)), cell(formatString('speed', r.speed, u))
      ])))
    ]));
  }

  function showSummary(sum) {
    release?.(); // the ride is over: sync may run
    const u = s.settings.units;
    overlay.style.display = '';
    overlay.innerHTML = '';
    const isPB = !sum.replay && savedActivityId && getPB(route.id, reverse)?.id === savedActivityId;
    const zt = sum.zoneTime || [];
    const zMax = Math.max(1, ...zt);
    const zTotal = zt.reduce((a, b) => a + b, 0) || 1;
    const card = div({ class: 'summary-card' }, [
      h(1, sum.replay ? t('Replay Finished') : t('Ride Complete')),
      isPB ? div({ class: 'pb-flash' }, t('★ NEW PERSONAL BEST ★')) : null,
      h(2, sum.routeName), sum.workoutName ? div({}, sum.workoutName) : null,
      div({ class: 'summary-grid' }, [
        stat(t('Distance'), formatString('distance', sum.distance, u)),
        stat(t('Time'), formatTime(sum.time)),
        stat(t('Avg Power'), formatString('power', sum.avgPower, u)),
        stat(t('Avg Speed'), formatString('speed', sum.avgSpeed, u)),
        stat(t('Ascent'), formatString('altitude', sum.ascent, u)),
        stat(t('Energy'), formatString('energy', sum.energy, u))
      ]),
      !sum.replay && zt.length ? div({ class: 'summary-sub' }, t('Time in zone (FTP {ftp} W)', { ftp: sum.ftp })) : null,
      !sum.replay && zt.length ? div({ class: 'zone-bars' }, ZONES.map((z, i) =>
        div({ class: 'zone-bar', title: t('{zone}: {time}', { zone: t(z.name), time: formatTime(zt[i]) }), style: { background: z.color, height: `${Math.max(3, (zt[i] / zMax) * 100)}%` } },
          [el('span', {}, `Z${z.z} ${Math.round((zt[i] / zTotal) * 100)}%`)]))) : null
    ]);
    if (sum.ftpEstimate) {
      const ftpBox = div({ class: 'ftp-estimate' }, [
        div({}, [t('Estimated FTP:'), ' ', el('strong', {}, `${sum.ftpEstimate} W`), ' ', el('span', { class: 'dim' }, t('(currently {ftp} W)', { ftp: sum.ftp }))]),
        btn(t('Set as my FTP'), (e) => { upsertPlayer({ ...activePlayer(), ftpW: sum.ftpEstimate }); e.target.textContent = t('FTP set to {ftp} W ✓', { ftp: sum.ftpEstimate }); e.target.disabled = true; }, 'btn small')
      ]);
      card.append(ftpBox);
    }
    const samples = sum.replay ? replayActivity.samples : session.samples;
    if (sum.marks?.length) card.append(div({ class: 'summary-sub' }, t('Laps you marked')), lapRows(sum.marks.map((m) => ({ ...m, ok: true })), samples));
    if (sum.laps?.length) card.append(lapRows(sum.laps, samples));
    card.append(div({ class: 'row' }, [
      !sum.replay ? btn(t('Ride Again'), () => ctx.router.go('ride', { routeId: route.id, reverse, workoutId: workout?.id })) : null,
      savedActivityId ? btn('⤓ TCX', () => {
        const a = getActivity(savedActivityId) && { ...getActivity(savedActivityId), samples: session.samples };
        if (a) downloadText(tcxFilename(a), activityToTcx(a, session.profile), 'application/vnd.garmin.tcx+xml');
      }, 'btn ghost') : null,
      btn(t('History'), () => ctx.router.go('history', { routeId: route.id }), 'btn ghost'),
      btn(t('Back to Routes'), () => ctx.router.go('routes'), 'btn ghost')
    ]));
    overlay.append(card);
  }

  function flashBanner(text, ms = 2600) {
    banner.textContent = text; banner.style.opacity = '1';
    clearTimeout(flashBanner._t);
    flashBanner._t = setTimeout(() => { banner.style.opacity = '0'; }, ms);
  }

  // ---------- cues from the session (workout steps, zones, climbs, pauses) ----------
  function onCue(kind, payload) {
    audio?.cue(kind);
    switch (kind) {
      case 'step': flashBanner(`▶ ${payload.step.text || (payload.frac == null ? t('Free ride') : t('{pct}% FTP for {time}', { pct: Math.round(payload.frac * 100), time: formatTime(payload.step.dur) }))}`); break;
      case 'workoutDone': flashBanner(t('Workout complete 🎉'), 4000); break;
      case 'climbStart': flashBanner(`⛰ ${payload.label}`, 3500); break;
      case 'climbEnd': {
        const time = formatTime(payload.time);
        if (payload.pb == null) { flashBanner(t('⛰ Climb done in {time}', { time }), 4000); break; }
        const delta = signed(payload.time - payload.pb);
        flashBanner(t('⛰ Climb done in {time} · vs PB {delta} s', { time, delta }), 4000); break;
      }
      case 'autoPause': flashBanner(t('Paused. Pedal to carry on.'), 4000); break;
      case 'lap': {
        const time = formatTime(payload.time);
        flashBanner(payload.best ? t('Lap {n}: {time}, your best today', { n: payload.n, time }) : payload.delta == null ? t('Lap {n}: {time}', { n: payload.n, time })
          : t('Lap {n}: {time} ({delta} s)', { n: payload.n, time, delta: signed(payload.delta) }), 4500);
        break;
      }
      case 'mark': flashBanner(t('Lap {n}: {time}', { n: payload.n, time: formatTime(payload.time) }), 3000); break;
      case 'turn': case 'uturn': flashBanner(t('Turning round'), 1600); break;
      case 'resume': flashBanner(t('Resumed'), 1200); break;
      default: break;
    }
  }

  // ---------- per-frame UI updates ----------
  const climbLabel = el('span'), climbTime = el('span', { class: 'dim' }), climbDelta = el('span');
  climbReadout.append(climbLabel, ' ', climbTime, ' ', climbDelta);

  function onFrame(telem, dt) {
    audio?.update({ speed: telem.speed, cadence: telem.cadence, dt });
    if (sensors.simulatorActive) {
      const tgt = document.getElementById('sim-target');
      if (tgt) tgt.textContent = `${sensors.simulator.targetWatts} W`;
    }
    if (pauseBtn) pauseBtn.textContent = telem.paused ? t('▶ Resume') : t('⏸ Pause');

    if (stopBtn) { const label = telem.hold ? t('Go') : t('Stop'); if (stopBtn.textContent !== label) stopBtn.textContent = label; }

    const gaps = telem.ghosts.filter((g) => g.delta != null);
    ghostReadout.style.display = gaps.length ? '' : 'none';
    while (ghostReadout.children.length < gaps.length) ghostReadout.append(div({}, [el('span', { class: 'pick-mark' }), el('span'), el('strong')]));
    [...ghostReadout.children].forEach((row, i) => {
      const g = gaps[i]; row.style.display = g ? '' : 'none'; if (!g) return;
      const [mark, label, gap] = row.children, o = ghostLabel(g.kind);
      row.className = 'ghost-row ' + (g.delta > 0 ? 'behind' : 'ahead');
      mark.textContent = o.letter; mark.style.background = o.mark;
      label.textContent = o.label;
      gap.textContent = g.delta >= 0 ? t('{s} s behind', { s: num(g.delta, 1) }) : t('{s} s ahead', { s: num(-g.delta, 1) });
    });

    if (telem.climb) {
      climbReadout.style.display = '';
      climbLabel.textContent = `⛰ ${telem.climb.label}`;
      climbTime.textContent = formatTime(telem.climbElapsed);
      const d = telem.climbDelta;
      climbDelta.textContent = d == null ? '' : `${signed(d)} s`;
      climbDelta.className = d == null ? '' : (d > 0 ? 'behind' : 'ahead');
    } else climbReadout.style.display = 'none';

    workoutBar?.update(telem);

    if (mode !== 'ride') {
      const scrub = document.getElementById('scrub');
      if (scrub && document.activeElement !== scrub) scrub.value = Math.round(session.progressFraction() * 1000);
    }
  }

  // ---------- don't lose a ride by accident ----------
  // Leaving through the app is already safe: cleanup calls session.stop(), which
  // records the activity. Closing or reloading the tab never runs cleanup at
  // all, though, so the whole ride would vanish — hence the unload guards, plus
  // the periodic autosave for the cases nothing can intercept (a crash).
  const rideInProgress = () => mode === 'ride' && session && !session.finished && session.distance >= 30;

  const onBeforeUnload = (e) => {
    if (!rideInProgress()) return;
    e.preventDefault();
    e.returnValue = ''; // some browsers still require this to show the prompt
  };
  const onPageHide = (e) => { if (!e.persisted && rideInProgress()) session.stop(); };

  function leaveRide(to = 'routes', params = {}) {
    if (rideInProgress() && !confirm(t('End this ride now? Everything so far is saved to History.'))) return;
    ctx.router.go(to, params);
  }

  const autosave = (snap) => {
    try { if (snap) localStorage.setItem(AUTOSAVE_KEY, JSON.stringify(snap)); else localStorage.removeItem(AUTOSAVE_KEY); }
    catch { /* quota — the pagehide path still records the ride */ }
  };

  // ---------- keep the screen on; warn when the battery is going ----------
  // Sync waits while a ride runs, so nothing changes under the rider.
  const release = mode === 'ride' ? globalThis.appFont?.cloud?.hold?.('ride', { awake: false }) : null;
  let wakeLock = null;
  const lockScreen = async () => { try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { /* denied / unsupported */ } };
  const onVisibility = () => { if (document.visibilityState === 'visible' && mode === 'ride') lockScreen(); };
  const warned = new Set();
  const onBattery = (b) => () => {
    if (b.charging) return;
    for (const lvl of [0.2, 0.1, 0.05]) {
      if (b.level <= lvl && !warned.has(lvl)) { warned.add(lvl); flashBanner(t('🔋 Battery at {pct}%', { pct: Math.round(b.level * 100) }), 4000); audio?.cue('battery'); }
    }
  };
  let battery = null;
  if (mode === 'ride') {
    lockScreen();
    document.addEventListener('visibilitychange', onVisibility);
    navigator.getBattery?.().then((b) => { battery = b; b._bmbr = onBattery(b); b.addEventListener('levelchange', b._bmbr); b._bmbr(); }).catch(() => {});
  }

  // ---------- keyboard ----------
  const keyHandler = (e) => {
    if (['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return;
    if (!world || !session) return;
    const k = e.key;
    if (k === 'c' || k === 'C') { const m = world.cycleCamera(1); renderCamPanel(); flashBanner(t('Camera: {camera}', { camera: t(CAMERA_LABELS[m]) }), 1200); }
    else if (k === ' ') { e.preventDefault(); session.togglePause(); }
    else if (k === 'Escape') leaveRide();
    else if (mode === 'ride' && (k === 'u' || k === 'U')) session.uTurn();
    else if (mode === 'ride' && (k === 'l' || k === 'L')) session.markLap();
    else if (mode === 'ride' && (k === 's' || k === 'S')) stopOrGo();
    else if (k >= '1' && k <= '5') { const m = CAMERA_MODES[+k - 1]; if (m) { world.setCameraMode(m); renderCamPanel(); } }
    else if (mode === 'preview' && k === 'ArrowLeft') session.skip(-200);
    else if (mode === 'preview' && k === 'ArrowRight') session.skip(200);
    else if (workout && k === '[') flashBanner(t('Intensity {pct}%', { pct: Math.round(session.adjustIntensity(-0.05) * 100) }), 1200);
    else if (workout && k === ']') flashBanner(t('Intensity {pct}%', { pct: Math.round(session.adjustIntensity(0.05) * 100) }), 1200);
    else if (workout && (k === 'n' || k === 'N')) session.skipStep();
    else if (audio && (k === 'm' || k === 'M')) { audio.setVolume(audio.volume ? 0 : s.settings.audio.volume || 0.5); flashBanner(audio.volume ? t('🔊 Sound on') : t('🔇 Muted'), 1200); }
  };

  // ---------- deferred init (needs layout for canvas sizing) ----------
  requestAnimationFrame(() => {
    world = new WorldScene(sceneContainer);
    minimap = new Minimap(minimapCanvas);
    hud = new HUD(hudEl);
    const rider = activeRider();
    const player = activePlayer();
    session = new Session({
      route, reverse, player, bike: activeBike(), rider,
      decals: s.decals, skyboxDef: resolveSkybox(route.skybox, s.customSkyboxes),
      sensors, world, minimap, hud, settings: s.settings,
      mode, replayActivity, ghosts, ghostKinds: ghostKinds(),
      laps: ctx.params.laps ?? s.settings.rideLaps, onEndOfRoad: showEndOfRoad,
      workout, ftp: player.ftpW,
      onEnd: (sum) => showSummary(sum),
      onFrame,
      onCue,
      onAutosave: mode === 'ride' ? autosave : null,
      onRecord: (act) => {
        savedActivityId = act.id;
        addActivity(act).then((ok) => { if (ok) autosave(null); pushCoworkFolder(); });
      }
    });
    session.start();
    audio?.start();

    if (mode === 'ride' && (!sensors.powerSource || ctx.params.practice)) {
      sensors.startSimulator('manual');
      flashBanner(workout ? t('Simulator on. It follows the workout.') : t('Simulator on. Use the up and down keys, or connect your trainer.'), 6000);
    } else if (mode === 'ride') {
      ghostsReady.then(() => {
        const g = ghosts.find((x) => x.want === ghostKinds()[0]);
        if (g && g.kind === 'all' && g.want === 'd90') flashBanner(t('No ride here in 90 days, so you are chasing your all-time best.'), 4500);
      });
    }
    if (workout) workoutBar.bind(session);

    renderControls();
    renderCamPanel();
    if (mode === 'ride') renderSensorPanel();
    world.resize();
    minimap.setProfile(session.profile, rider.mapIconColor, session.type);
  });

  let hadBike = !!sensors.powerSource && !sensors.simulatorActive;
  const unsub = sensors.onStatus((st) => {
    if (mode !== 'ride') return;
    const bike = !!st.powerSource && !st.simulator;
    if (bike && !hadBike) flashBanner(t('{name}: connected', { name: st.powerSource }), 2500); // replaces "connect your trainer"
    hadBike = bike;
    renderSensorPanel();
  });
  window.addEventListener('keydown', keyHandler);
  window.addEventListener('beforeunload', onBeforeUnload);
  window.addEventListener('pagehide', onPageHide);

  ctx.onCleanup(() => {
    window.removeEventListener('keydown', keyHandler);
    window.removeEventListener('beforeunload', onBeforeUnload);
    window.removeEventListener('pagehide', onPageHide);
    document.removeEventListener('visibilitychange', onVisibility);
    if (battery?._bmbr) battery.removeEventListener('levelchange', battery._bmbr);
    try { wakeLock?.release(); } catch {}
    release?.();
    unsub();
    if (session) session.stop();
    sensors.stopSimulator();
    audio?.stop();
    if (world) world.dispose();
  });

  return root;
}

function stat(label, value) { return div({ class: 'summary-stat' }, [div({ class: 'summary-val' }, value), div({ class: 'summary-lab' }, label)]); }

// The workout strip: block graph, live target, countdown, intensity & skip.
function buildWorkoutBar(workout) {
  const total = workout.steps.reduce((t, x) => t + x.dur, 0);
  const peak = Math.max(1.2, ...workout.steps.map((x) => (x.lo == null || x.abs ? 0 : Math.max(x.lo, x.hi))));
  const blocks = workout.steps.map((x) => {
    const frac = x.lo == null ? 0.5 : (x.abs ? Math.min(1, Math.max(x.lo, x.hi) / 500) : Math.max(x.lo, x.hi) / peak);
    return div({ class: 'wo-block' + (x.lo == null ? ' free' : ''), style: { flexBasis: `${(x.dur / total) * 100}%`, height: `${Math.max(8, frac * 100)}%` } });
  });
  const text = el('span', { class: 'wo-text' }, workout.name);
  const remaining = el('span', {}, formatTime(total));
  const target = div({ class: 'wo-target' }, '—');
  const fill = div();
  const intensity = el('span', { class: 'dim small' }, '100%');
  let session = null;
  const row = div({ class: 'wo-row' }, [
    btn('−5%', () => session && (intensity.textContent = `${Math.round(session.adjustIntensity(-0.05) * 100)}%`), 'btn small ghost'),
    intensity,
    btn('+5%', () => session && (intensity.textContent = `${Math.round(session.adjustIntensity(0.05) * 100)}%`), 'btn small ghost'),
    btn(t('Skip ▸'), () => session?.skipStep(), 'btn small ghost')
  ]);
  const root = div({ class: 'workout-bar' }, [
    div({ class: 'wo-head' }, [text, remaining]),
    target,
    div({ class: 'wo-graph' }, blocks),
    div({ class: 'wo-progress' }, [fill]),
    row
  ]);
  let lastIdx = -2;
  return {
    root,
    bind(sess) { session = sess; },
    update(telem) {
      const si = telem.stepInfo;
      if (telem.workoutDone) {
        if (lastIdx !== -1) { lastIdx = -1; blocks.forEach((b) => b.classList.add('done')); blocks.forEach((b) => b.classList.remove('cur')); text.textContent = t('Workout complete'); text.className = 'wo-text wo-done'; target.textContent = '—'; remaining.textContent = ''; fill.style.width = '100%'; row.style.display = 'none'; }
        return;
      }
      if (!si) return;
      if (si.idx !== lastIdx) {
        lastIdx = si.idx;
        blocks.forEach((b, i) => { b.classList.toggle('done', i < si.idx); b.classList.toggle('cur', i === si.idx); });
        text.textContent = si.step.text || (si.frac == null ? t('Free ride') : t('Block {n} of {total}', { n: si.idx + 1, total: workout.steps.length }));
      }
      const pct = si.frac == null ? '' : (si.step.abs ? '' : `${Math.round(si.frac * telem.intensity * 100)}%`);
      target.replaceChildren(telem.targetPower == null ? t('Free ride') : `${telem.targetPower} W`, ...(telem.targetPower != null && pct ? [el('small', {}, t('{pct} FTP', { pct }))] : []));
      remaining.textContent = t('{left} left · {total} total', { left: formatTime(si.remaining), total: formatTime(Math.max(0, total - telem.workoutTime)) });
      fill.style.width = `${Math.min(100, (si.elapsed / si.step.dur) * 100)}%`;
    }
  };
}
