import { div, h, el, btn, tiles, sheet } from './dom.js';
import { getState, getRoute, activeBike, activePlayer, activeRider, getActivity, getPB, addActivity, samplesOf, save, getWorkout, upsertPlayer } from '../state.js';
import { resolveSkybox } from '../routes/skyboxes.js';
import { sensors } from '../sensors/sensorManager.js';
import { WorldScene } from '../world/scene.js';
import { Minimap, MAP_VIEWS } from '../world/minimap.js';
import { HUD } from '../game/hud.js';
import { screenName, wear } from '../game/screens.js';
import { loadBody } from '../world/body.js';
import { Session } from '../game/session.js';
import { CAMERA_MODES, CAMERA_LABELS, viewsFor } from '../world/cameras.js';
import { hillBar } from './hillBar.js';
import { mapControls, markUnit, viewName, lookAround } from './mapPanel.js';
import { formatString, formatTime, idealText } from '../game/units.js';
import { idealDistance } from '../game/ideal.js';
import { sendAfterRide } from '../cloud/cowork.js';
import { RideAudio } from '../game/audio.js';
import { ZONES } from '../game/workouts.js';
import { activityToTcx, tcxFilename } from '../game/tcx.js';
import { downloadText } from '../routes/io.js';
import { t, num, fmtDate, signed } from '../i18n.js';
import { courseType, lapLength } from '../routes/course.js';
import { ghostFromHistory, lapsOf, lapTable, bestLap, lapSamples, GHOST_KINDS } from '../game/activity.js';
import { paceGhost } from '../game/paceGhost.js';
import { ghostOptions, ghostLabel } from './ghosts.js';
import { ridePanel } from './devices.js';
import { Listener, understand } from '../game/voice.js';
import { COMPANY } from '../game/company.js';
import { met } from './companyScreen.js';
import { earned } from './awardsScreen.js';
import { profileAt } from '../routes/virtualRoute.js';
import { Guide } from '../game/guide.js';
import { awaitCity, junctionPanel, saveAsCourse, startOf, streetsRidden, sharedKm } from './cityUi.js';
import { cityNow } from '../routes/city.js';
import { planned, intervalRows, blockColor } from './workoutUi.js';
import { nameTags, nearbyBox, othersBox, pacerSheet, raceResults, trafficSheet } from './raceUi.js';
import { Coach, spokenTime } from '../game/coach.js';
import { openPhotoMode } from './photoMode.js';
import { afterRide } from './trainingUi.js';
import { pickRidePictures, pictureChoice } from './pictures.js';
import { targetWatts } from '../game/workouts.js';
// Camera labels (world/cameras.js) and zone names (game/workouts.js) are translated where shown:

// An in-progress ride is snapshotted here every few seconds; main.js turns a
// leftover snapshot (a crash, a killed tab) into a History entry on launch.
export const AUTOSAVE_KEY = 'bmbr.ride.inprogress';

export function renderRide(ctx) {
  const s = getState();
  const route = getRoute(ctx.params.routeId);
  if (!route) { ctx.router.go('routes'); return div(); }

  if (route.city && !cityNow(route.city)) return awaitCity(ctx, route.city, () => ctx.router.go('ride', ctx.params));
  const mode = ctx.params.mode || 'ride', free = route.course === 'free', city = free ? cityNow(route.city) : null;
  const reverse = !!ctx.params.reverse;
  // whoever opens a replay reads the recording first (see historyScreen.js)
  const replayActivity = mode === 'replay' ? { ...getActivity(ctx.params.activityId), samples: ctx.params.samples } : null;
  if (mode === 'replay' && !replayActivity) { ctx.router.go('history', { routeId: route.id }); return div(); }
  const chosenWorkout = mode === 'ride' && ctx.params.workoutId ? getWorkout(ctx.params.workoutId) : null, { fit = '', workoutLaps = null } = ctx.params;
  const workout = chosenWorkout && (planned(chosenWorkout, route, fit, workoutLaps) || chosenWorkout);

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
  if (mode !== 'preview' && !free) {
    const others = s.activities.filter((a) => a.id !== ctx.params.activityId);
    ghostsReady = Promise.all(GHOST_KINDS.map((k) => {
      const g = k === 'watts' ? (mode === 'ride' ? paceGhost({ route, reverse, player: activePlayer(), bike: activeBike(), watts: s.settings.ghost.watts, speed: s.settings.ghost.pace === 'speed' ? s.settings.ghost.speed : null }) : null)
        : k === 'prevLap' || k === 'today' ? null : ghostFromHistory(others, k, route.id, reverse, lapKindNow);
      return addGhost(g, k);
    }));
    const lap = chosen && bestLap(lapsOf(chosen), reverse);
    if (lap) addGhost({ kind: 'pick', id: chosen.id, date: chosen.date, time: lap.t1 - lap.t0, lap }, 'pick');
  }
  const race = mode === 'ride' && ctx.params.race || null;
  const ghostKinds = () => race || free ? [] : (!s.settings.ghost.enabled && !chosen ? [] : [...(chosen ? ['pick'] : []), ...(s.settings.ghost.enabled ? s.settings.ghost.kinds : [])].slice(0, 3));

  const sceneContainer = div({ class: 'scene-container' });
  const hudDocks = Object.fromEntries(['tl', 'tc', 'tr', 'bl', 'bc', 'br'].map((d) => [d, div({ class: `hud dock-${d}` })]));
  const minimapCanvas = el('canvas', { class: 'minimap' });
  const camPanel = el('details', { class: 'cam-panel' });
  const ghostReadout = div({ class: 'ghost-readout', style: { display: 'none' } });
  const climbReadout = div({ class: 'climb-readout', style: { display: 'none' } });
  const overlay = div({ class: 'ride-overlay', style: { display: 'none' } });
  const banner = div({ class: 'ride-banner' });
  const controlsRegion = div({ class: 'ride-controls-region' });
  const workoutBar = workout ? buildWorkoutBar(workout) : null;

  // The course's name, and how much of it is done. Tap to count by distance, climbing or effort.
  const COUNTS = ['progress', 'climbDone', 'effortDone'];
  // i18n-keys: {pct}% of the roads ridden | {pct}% of the streets ridden
  const courseFill = div(), courseText = el('span'), courseName = el('strong', {}, reverse ? t('{route}, reversed', { route: route.name }) : route.name), before = free ? streetsRidden(route.city) : null;
  const courseBar = el('button', { class: 'course-bar', title: t('Tap to count by distance, climbing or effort'), onclick: () => {
    s.settings.courseBar = COUNTS[(COUNTS.indexOf(s.settings.courseBar) + 1) % COUNTS.length]; save();
  } }, [courseName, div({ class: 'bar' }, [courseFill]), courseText]);
  function drawCourseBar(telem) {
    if (free) { const j = telem.roam; if (!j) { courseText.textContent = ''; return; } courseName.textContent = `${route.name}: ${j.street || t('Path')}`; courseFill.parentNode.style.display = 'none'; courseText.textContent = j.target ? t('{dist} to {place}', { dist: formatString('distance', j.left, s.settings.units), place: j.target }) : t(city.made ? '{pct}% of the roads ridden' : '{pct}% of the streets ridden', { pct: num(sharedKm(city, new Set([...before, ...j.ridden.keys()]))) }); return; }
    const kind = s.settings.courseBar, v = telem[kind], pct = v == null ? '–' : num(v * 100);
    courseFill.style.width = `${typeof v === 'number' ? v * 100 : 0}%`;
    courseText.textContent = v === 'flat' ? t('No climbing here') : kind === 'climbDone' ? t('Climbing {pct}%', { pct }) : kind === 'effortDone' ? t('Effort {pct}%, estimated', { pct }) : t('Distance {pct}%', { pct });
  }

  // Tap the map to make it large and change how it looks.
  const mapBox = div({ class: 'minimap-wrap' }, [minimapCanvas]);
  minimapCanvas.setAttribute('role', 'button'); minimapCanvas.tabIndex = 0; minimapCanvas.setAttribute('aria-label', t('Map. Tap to enlarge.'));
  let mapPanel = null;
  function toggleMap() {
    if (mapPanel) { mapPanel.remove(); mapPanel = null; }
    else { mapPanel = mapControls(minimap, toggleMap); mapBox.append(mapPanel); }
    mapBox.classList.toggle('large', !!mapPanel); root.classList.toggle('map-open', !!mapPanel);
    minimap.resize();
  }
  minimapCanvas.addEventListener('click', toggleMap);
  minimapCanvas.addEventListener('keydown', (e) => { if (e.key === 'Enter') toggleMap(); });
  const unit = markUnit(s.settings.units), hills = hillBar({ units: s.settings.units, unit, marks: () => s.settings.map.marks });

  // Which course this is, large, for the first few seconds.
  const junction = free && mode === 'ride' ? junctionPanel({ session: () => session, city, onLead: (p) => flashBanner(t('On the way to {place}', { place: p.name }), 2500) }) : null;
  const lapClimb = route.segments.reduce((m, x) => m + (courseType(route) === 'outback' ? Math.abs(x.gradient || 0) : Math.max(0, (reverse ? -1 : 1) * (x.gradient || 0))) * x.length, 0);
  const title = div({ class: 'ride-title', 'aria-hidden': 'true' }, [el('strong', {}, route.name), reverse ? el('span', {}, t('Reversed')) : null, el('span', {}, free ? t('Free ride') : t('{dist}, {climb} of climbing', { dist: formatString('distance', lapLength(route), s.settings.units), climb: formatString('altitude', lapClimb, s.settings.units) }))]);

  const devicesHost = div(), others = othersBox({ onRejoin: () => session.rejoin() }), nearby = nearbyBox(s.settings.units), tags = nameTags();
  const topRight = div({ class: 'ride-top-right' }, [
    mapBox,
    courseBar,
    hudDocks.tr,
    others.root,
    nearby.root,
    ghostReadout,
    climbReadout,
    devicesHost
  ]);

  // Ride screens: the next one, and a view with nothing on it.
  const screenBtn = btn('', () => nextScreen(), 'btn ghost screen-btn');
  function nextScreen(d = 1) { if (!hud?.screen) return; hud.picker.step(hud.screen, d); save(); clean(false); }
  function clean(on = !root.classList.contains('clean')) { if (root.classList.contains('clean') === on) return; root.classList.toggle('clean', on); flashBanner(on ? t('Press H or tap the picture to bring the numbers back') : t('Numbers back on'), 1800); }
  function wearScreen(screen) {
    const first = !root._worn; if (wear(root, screen)) minimap?.resize(); const many = s.settings.screens.length > 1; screenBtn.style.display = many ? '' : 'none'; screenBtn.textContent = t('Screen: {name}', { name: screenName(screen) });
    if (!first && many) flashBanner(screenName(screen), 1200);
  }
  let idle = 0; const awake = () => { root.classList.remove('idle'); clearTimeout(idle); idle = setTimeout(() => root.classList.add('idle'), 4000); };

  const doorway = div({ class: 'doorway', 'aria-hidden': 'true' });
  const practiceBadge = div({ class: 'mode-badge practice', style: { display: 'none' } }, t('Practice: not saved'));
  const root = div({ class: 'ride-root' }, [
    sceneContainer,
    tags.root,
    doorway,
    div({ class: 'ride-top-left' }, [
      mode !== 'ride' ? div({ class: 'mode-badge ' + mode }, mode === 'preview' ? t('PREVIEW') : t('REPLAY')) : practiceBadge,
      hudDocks.tl
    ]),
    hudDocks.tc,
    topRight,
    div({ class: 'ride-low' }, [div({ class: 'hud-low' }, [hudDocks.bl, hudDocks.bc, hudDocks.br]), div({ class: 'ride-bottom' }, [div({ class: 'ride-side' }, [screenBtn, camPanel]), workoutBar || junction ? div({ class: 'ride-mid' }, [workoutBar?.root, junction?.root, hills?.root].filter(Boolean)) : hills?.root, controlsRegion])]),
    banner,
    overlay
  ]);

  let world, minimap, hud, session, pauseBtn, stopBtn, ghostPicker = null;
  let savedActivityId = null;
  const audio = mode === 'ride' && s.settings.audio?.enabled ? new RideAudio(s.settings.audio.volume) : null;

  // ---------- panels ----------
  const devices = mode !== 'ride' ? null : ridePanel({ simulatorPart: (st) => {
    if (sensors.simulatorActive) return [
      div({ class: 'sensor-row sim-target' }, [el('span', {}, t('Practice watts')), el('strong', { id: 'sim-target' }, `${sensors.simulator.targetWatts} W`)]),
      div({ class: 'sensor-buttons' }, [
        btn('−25 W', () => sensors.setSimulatorTarget(sensors.simulator.targetWatts - 25), 'btn small ghost'),
        btn('+25 W', () => sensors.setSimulatorTarget(sensors.simulator.targetWatts + 25), 'btn small ghost'),
        btn(sensors.simulator.mode === 'manual' ? t('Vary the watts by itself') : t('Hold steady watts'), () => sensors.startSimulator(sensors.simulator.mode === 'manual' ? 'auto' : 'manual'), 'btn small ghost')
      ])];
    // practice never takes over a real ride
    return !st.powerSource && !st.lost && (!session || session.practice || session.distance < 30) ? [btn(t('Practise without a bike'), () => sensors.startSimulator('manual'), 'btn small ghost')] : [];
  } });
  const renderSensorPanel = () => devices?.draw();

  function renderCamPanel() {
    camPanel.innerHTML = '';
    const cur = world ? world.cameraMode() : 'chase';
    camPanel.append(el('summary', {}, t('Camera (C to cycle)')),
      div({ class: 'cam-buttons' }, viewsFor(mode === 'preview').map((m) => { const i = CAMERA_MODES.indexOf(m); // keys 1 to 9, then 0
        return btn(i < 10 ? t('{n}. {camera}', { n: (i + 1) % 10, camera: t(CAMERA_LABELS[m]) }) : t(CAMERA_LABELS[m]), () => { world.setCameraMode(m); renderCamPanel(); }, 'btn small' + (m === cur ? '' : ' ghost')); })),
      btn(t('Hide the numbers'), () => { camPanel.open = false; clean(true); }, 'btn small ghost'));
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
          btn(t('-200 m'), () => session.skip(-200), 'btn small ghost'),
          btn(t('+200 m'), () => session.skip(200), 'btn small ghost'),
          btn(t('Restart'), () => { session.seekFraction(0); session.previewAtEnd = false; }, 'btn small ghost'),
          btn(t('‹ Exit'), () => leaveRide(), 'btn small ghost')
        ])
      ]));
    } else if (mode === 'replay') {
      const mult = el('input', { type: 'range', min: 1, max: 30, step: 1, value: session.replaySpeedMul, oninput: (e) => { session.setReplaySpeed(+e.target.value); multLbl.textContent = `${e.target.value}×`; } });
      const multLbl = el('strong', {}, `${session.replaySpeedMul}×`);
      const scrub = el('input', { type: 'range', min: 0, max: 1000, value: 0, class: 'scrub', id: 'scrub', oninput: (e) => session.seekFraction(+e.target.value / 1000) });
      pauseBtn = btn(t('Pause'), () => session.togglePause());
      controlsRegion.append(div({ class: 'ride-controls replay-controls' }, [
        h(3, t('Replay, {date}', { date: fmtDate(replayActivity.date) })),
        div({ class: 'pc-row' }, [el('label', {}, t('Speed')), mult, multLbl]),
        div({ class: 'pc-row' }, [el('label', {}, t('Scrub')), scrub]),
        div({ class: 'row' }, [pauseBtn, btn(t('Photo mode'), () => photoMode(), 'btn small ghost'), btn(t('‹ Exit'), () => leaveRide(), 'btn small ghost')])
      ]));
    } else {
      pauseBtn = btn(t('Pause'), () => session.togglePause());
      controlsRegion.append(div({ class: 'ride-controls' }, [
        pauseBtn,
        (stopBtn = btn(t('Stop'), () => stopOrGo(), 'btn ghost')),
        race ? null : btn(t('U-turn'), () => session.uTurn(), 'btn ghost'),
        race ? null : btn(t('Ride with'), () => rideWith(), 'btn ghost'),
        btn(t('Photo'), () => session.markPhoto(), 'btn ghost'),
        listening ? mic : null,
        btn(t('Finish'), () => finish(), 'btn ghost'),
        btn(t('‹ Exit'), () => leaveRide(), 'btn ghost')
      ].filter(Boolean)));
    }
  }

  let photo = null;
  function photoMode() { photo = openPhotoMode({ world, session, act: replayActivity, route, root }, () => { photo = null; }); }
  function stopOrGo() { session.hold ? session.go() : session.hardStop(); }
  function finish() { if (session && !session.finished) { session.finished = true; session.stop(); showSummary(session.summary()); } }

  // Company and targets, kept behind one button so the road stays in view.
  function rideWith() {
    sheet(t('Ride with'), [
      free ? null : { label: t('Ghosts'), hint: t('Chase your own best laps'), onClick: () => { if (!ghostPicker) toggleGhostPicker(); } },
      { label: t('Pacer'), hint: t('A computer rider who holds steady watts'), onClick: () => pacerSheet(session.field?.riders[0].wkg, (w) => session.setPacer(w)) },
      race ? null : { label: t('Other riders'), hint: t('Computer riders on the road around you'), onClick: () => trafficSheet(s.settings.traffic, (v) => { s.settings.traffic = v; save(); session.setTraffic(v); }) },
      workout ? null : { label: t('Hold these watts'), hint: t('Set a target for as long as you like'), onClick: holdSheet }
    ]);
  }
  function holdSheet() {
    const ftp = activePlayer().ftpW, now = Math.round(session.roll30), opt = (w, hint) => ({ value: w, label: `${num(w)} W`, hint }), at = (k) => Math.round(ftp * k);
    const d = sheet(t('Hold these watts'), [], div({ class: 'race-setup' }, [
      div({ class: 'hint' }, t('A trainer that can set its own resistance does it for you. On any other bike the coach tells you when you drift.')),
      tiles([now >= 30 ? opt(now, t('What you ride now')) : null, opt(at(0.55), t('Very easy')), opt(at(0.68), t('Easy, for a long ride')), opt(at(0.83), t('Steady')), opt(at(0.95), t('Hard')), opt(at(1.05), t('Very hard'))].filter(Boolean), session.targetW, (w) => { session.setHold(w); d.close(); })
    ]));
  }
  // Shown while a target is held on a free ride.
  const step = (n, label) => el('button', { class: 'btn small ghost', 'aria-label': label, title: label, onclick: () => session.setHold(session.targetW + n) }, n < 0 ? '−5' : '+5');
  const holdText = el('strong'), holdBox = div({ class: 'hold-box', style: { display: 'none' } }, [holdText, div({ class: 'row' }, [
    step(-5, t('5 W less')), step(5, t('5 W more')), btn(t('Let go'), () => session.setHold(null), 'btn small ghost')])]);
  topRight.insertBefore(holdBox, devicesHost);
  function drawHold(telem) { const w = workout ? null : telem.targetPower; holdBox.style.display = w == null ? 'none' : ''; if (w != null) holdText.textContent = t('Hold {watts} W', { watts: num(w) }); }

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
    const u = s.settings.units, practice = !sum.replay && session.practice;
    const ideal = sum.replay ? replayActivity.ideal : practice ? null : idealDistance(session.samples, activePlayer());
    overlay.style.display = '';
    overlay.innerHTML = '';
    const isPB = !sum.replay && savedActivityId && getPB(route.id, reverse)?.id === savedActivityId;
    const zt = sum.zoneTime || [];
    const zMax = Math.max(1, ...zt);
    const zTotal = zt.reduce((a, b) => a + b, 0) || 1;
    const coachLine = sum.replay || practice ? '' : coach.phrase('finish');
    if (!sum.replay && !practice && session.distance >= 30) { coach.turn.finish = -1; say('finish', t('{dist} in {time}.', { dist: formatString('distance', sum.distance, u), time: spokenTime(sum.time) })); }
    const card = div({ class: 'summary-card' }, [
      h(1, sum.replay ? t('Replay Finished') : practice ? t('Practice finished') : t('Ride complete')),
      coachLine ? div({ class: 'coach-line' }, coachLine) : null,
      sum.race ? raceResults(sum.race) : race && !sum.replay ? div({ class: 'hint' }, t('You left before the finish, so there is no result.')) : null,
      practice ? div({ class: 'hint' }, t('Practice rides are not saved and do not count for best times.')) : null,
      isPB ? div({ class: 'pb-flash' }, t('New personal best')) : null,
      h(2, sum.routeName), sum.workoutName ? div({}, sum.workoutName) : null,
      div({ class: 'summary-grid' }, [
        stat(t('Distance'), formatString('distance', sum.distance, u)),
        ideal ? stat(t('Ideal distance'), idealText(ideal, u).text) : null,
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
    if (ideal) card.querySelector('.summary-grid').after(div({ class: 'hint' }, t('Ideal distance: how far these watts would take you on a freshly waxed aero bike, on a flat smooth road with no wind.') + ` (${idealText(ideal, u).range})`));
    if (sum.ftpEstimate && !practice) {
      const ftpBox = div({ class: 'ftp-estimate' }, [
        div({}, [t('Estimated FTP:'), ' ', el('strong', {}, `${sum.ftpEstimate} W`), ' ', el('span', { class: 'dim' }, t('(currently {ftp} W)', { ftp: sum.ftp }))]),
        btn(t('Set as my FTP'), (e) => { upsertPlayer({ ...activePlayer(), ftpW: sum.ftpEstimate }); e.target.textContent = t('FTP set to {ftp} W', { ftp: sum.ftpEstimate }); e.target.disabled = true; }, 'btn small')
      ]);
      card.append(ftpBox);
    }
    const samples = sum.replay ? replayActivity.samples : session.samples;
    if (sum.intervals?.length) card.append(intervalRows(sum.intervals));
    if (sum.marks?.length) card.append(div({ class: 'summary-sub' }, t('Laps you marked')), lapRows(sum.marks.map((m) => ({ ...m, ok: true })), samples));
    if (sum.laps?.length) card.append(lapRows(sum.laps, samples));
    card.append(div({ class: 'row' }, [
      !sum.replay ? btn(race ? t('Race them again') : t('Ride Again'), () => ctx.router.go('ride', { routeId: route.id, reverse, workoutId: workout?.id, fit, workoutLaps, race })) : null,
      savedActivityId ? btn(t('Save as a TCX file'), () => {
        const a = getActivity(savedActivityId) && { ...getActivity(savedActivityId), samples: session.samples };
        if (a) downloadText(tcxFilename(a), activityToTcx(a, session.profile), 'application/vnd.garmin.tcx+xml');
      }, 'btn ghost') : null,
      free && savedActivityId ? btn(t('Save as a course'), () => saveAsCourse(getActivity(savedActivityId), session.samples), 'btn ghost') : null,
      btn(t('History'), () => ctx.router.go('history', { routeId: route.id }), 'btn ghost'),
      btn(t('Back to Routes'), () => ctx.router.go('routes'), 'btn ghost')
    ]));
    if (savedActivityId) { const got = earned(getActivity(savedActivityId)); if (got) card.querySelector('h2').before(got); }
    overlay.append(card);
    if (savedActivityId && session.samples.length > 30) { choosePicture(card); afterRide(getActivity(savedActivityId), session.samples).then((x) => { if (x) card.insertBefore(x, card.lastChild); }).catch((e) => console.warn('No curve:', e.message)); }
  }
  // The world is still there, so the ride's pictures can be drawn behind the summary.
  async function choosePicture(card) {
    const wait = div({ class: 'hint' }, t('Choosing a picture from your ride…')); card.querySelector('h1').after(wait); sceneContainer.style.visibility = 'hidden';
    const rec = await pickRidePictures(world, getActivity(savedActivityId), session.samples, () => card.isConnected).catch((e) => (console.warn('No picture:', e.message), null));
    if (!card.isConnected) return;
    sceneContainer.style.visibility = ''; session._render(0);
    if (rec?.pics.length) wait.replaceWith(pictureChoice(getActivity(savedActivityId), rec)); else wait.remove();
  }

  function flashBanner(text, ms = 2600, big = false) {
    banner.classList.toggle('big', big);
    banner.textContent = text; banner.style.opacity = '1';
    clearTimeout(flashBanner._t);
    flashBanner._t = setTimeout(() => { banner.style.opacity = '0'; }, ms);
  }

  const metBefore = new Set(Object.keys(met()));
  // ---------- cues from the session (workout steps, zones, climbs, pauses) ----------
  function onCue(kind, payload) {
    audio?.cue(kind);
    switch (kind) {
      case 'step': {
        const p = payload, time = spokenTime(p.step.dur), watts = p.frac == null ? null : num(targetWatts(p, session.ftp, session.intensity));
        const fact = p.step.text || (watts == null ? t('Ride as you like for {time}.', { time }) : t('{watts} watts for {time}.', { watts, time }));
        say(p.frac != null && p.frac < 0.65 ? 'easy' : 'work', fact);
        break;
      }
      case 'soon': {
        const w = targetWatts({ step: payload.next, frac: payload.next.lo }, session.ftp, session.intensity);
        if (payload.n <= 3) flashBanner(num(payload.n), 1000, true);
        else say('mark', w == null ? t('In ten seconds: ride as you like.') : t('In ten seconds: {watts} watts for {time}.', { watts: num(w), time: spokenTime(payload.next.dur) }));
        break;
      }
      case 'workoutDone': flashBanner(t('Workout complete. Ride on as you like.'), 4000); break;
      case 'climbStart': say('climb', climbText(payload)); break;
      case 'climbEnd': {
        const time = spokenTime(payload.time), d = payload.pb == null ? null : Math.round(payload.time - payload.pb), secs = d == null ? '' : spokenTime(Math.abs(d));
        say('top', d == null ? t('Climb done in {time}.', { time }) : d < 0 ? t('Climb done in {time}, {secs} faster than your ghost.', { time, secs }) : t('Climb done in {time}, {secs} slower than your ghost.', { time, secs }));
        break;
      }
      case 'drift': say('race', t('{name} is getting away. A little more, or press Rejoin.', { name: payload })); break;
      case 'count': if (payload > 0) flashBanner(num(payload), 1100, true); else { flashBanner(t('Go!'), 1200, true); say('race', ''); } break;
      case 'autoPause': flashBanner(t('Paused. Pedal to carry on.'), 4000); break;
      case 'lap': {
        const n = payload.n, time = spokenTime(payload.time), d = payload.delta == null ? null : Math.round(payload.delta);
        if (payload.best) say('best', t('Lap {n}: {time}, your best today.', { n, time }));
        else say('lap', d == null || d <= 0 ? t('Lap {n}: {time}.', { n, time }) : t('Lap {n}: {time}, {secs} off your best today.', { n, time, secs: spokenTime(d) }));
        break;
      }
      case 'photo': flashBanner(t('Marked for a picture after the ride'), 2000); break;
      case 'mark': flashBanner(t('Lap {n}: {time}', { n: payload.n, time: formatTime(payload.time) }), 3000); break;
      case 'company': { const name = COMPANY[payload].name(), first = !metBefore.has(payload); metBefore.add(payload); if (first) say('company', t('New company: {name}.', { name })); else if (coach?.settings.level === 'chatty') say('company', t('Company: {name}.', { name })); break; }
      case 'arrived': say('mark', ''); flashBanner(t('You are there: {place}', { place: payload }), 5000); break;
      case 'turn': case 'uturn': flashBanner(t('Turning round'), 1600); break;
      case 'resume': flashBanner(t('Resumed'), 1200); break;
      default: break;
    }
  }
  const climbText = (c) => t('Climb: {dist} at {grade}%.', { dist: formatString('distance', c.length, s.settings.units), grade: num(c.avgGrade * 100, 1) });
  // The coach's words when they have something to say; otherwise the plain fact, on screen only.
  const coach = mode === 'ride' ? new Coach(s.settings.coach, { show: flashBanner, duck: (on) => audio?.duck(on), units: s.settings.units }) : null;
  const say = (kind, fact, ms) => { if (!coach?.event(kind, fact, ms) && fact) flashBanner(fact, ms ?? 4000); };

  // Your place, said now and then: each quarter of the race.
  let calledAt = 0;
  function callRace(o) {
    if (!o?.race || session.finished) return;
    const quarter = Math.floor((session.distance / (session.targetLaps * session.lapLen)) * 4);
    if (quarter <= calledAt || quarter > 3) return;
    calledAt = quarter;
    const place = num(o.place), total = num(o.of);
    say('race', o.ahead ? t('You are {place} of {total}. {name} is {s} seconds ahead.', { place, total, name: o.ahead.name, s: num(o.ahead.gap) }) : t('You are leading.'));
  }

  // ---------- per-frame UI updates ----------
  const climbLabel = el('span'), climbTime = el('span', { class: 'dim' }), climbDelta = el('span');
  climbReadout.append(climbLabel, ' ', climbTime, ' ', climbDelta);

  const guide = mode === 'ride' && route.city && s.settings.coach.guide ? new Guide(cityNow(route.city).places, s.activities.length) : null;
  function tellOf(dt) {
    const p = profileAt(session.profile, session.pos), x = guide.update(dt, { x: p.x, z: p.z, heading: p.heading + (session.dir < 0 ? Math.PI : 0) }); if (!x) return;
    say('guide', (x.side < 0 ? t('On your left: {place}.', { place: x.name }) : x.side > 0 ? t('On your right: {place}.', { place: x.name }) : t('Ahead of you: {place}.', { place: x.name })) + ' ' + x.fact, 9000);
  }
  function onFrame(telem, dt) {
    if (guide && !telem.paused) tellOf(dt);
    coach?.update(telem, dt);
    const sense = world?.sense; audio?.update({ speed: telem.speed, cadence: telem.cadence, fall: sense?.fall, inside: sense?.inside, company: sense?.company && { ...sense.company, sound: COMPANY[sense.company.id].sound }, dt });
    doorway.classList.toggle('on', sense?.toGap < 0.45);
    if (sensors.simulatorActive) {
      const tgt = document.getElementById('sim-target');
      if (tgt) tgt.textContent = `${sensors.simulator.targetWatts} W`;
    }
    practiceBadge.style.display = mode === 'ride' && session.practice ? '' : 'none';
    if (pauseBtn) pauseBtn.textContent = telem.paused ? t('Resume') : t('Pause');

    if (stopBtn) { const label = telem.hold ? t('Go') : t('Stop'); if (stopBtn.textContent !== label) stopBtn.textContent = label; }

    const gaps = telem.ghosts.filter((g) => g.delta != null);
    others.update(telem.others); nearby.update(telem.nearby); tags.update(session.traffic ? world.tags() : []);
    callRace(telem.others);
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

    if (telem.climb && root.classList.contains('no-hills')) {
      climbReadout.style.display = '';
      climbLabel.textContent = climbText(telem.climb);
      climbTime.textContent = formatTime(telem.climbElapsed);
      const d = telem.climbDelta;
      climbDelta.textContent = d == null ? '' : `${signed(d)} s`;
      climbDelta.className = d == null ? '' : (d > 0 ? 'behind' : 'ahead');
    } else climbReadout.style.display = 'none';

    workoutBar?.update(telem);
    drawCourseBar(telem); drawHold(telem);
    junction?.update(telem.roam); listening?.update(V.mode === 'always' || (V.mode === 'junction' && telem.roam?.dist < 150 && !telem.paused), !!globalThis.speechSynthesis?.speaking); hills?.update(session, telem.climb ? [formatTime(telem.climbElapsed), telem.climbDelta == null ? '' : `${signed(telem.climbDelta)} s`].filter(Boolean).join(', ') : '');
    root.classList.toggle('from-bike', !world.rig.avatarVisible());
    root.classList.toggle('practising', mode === 'ride' && session.practice && s.settings.practiceLook !== false);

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
  const rideInProgress = () => mode === 'ride' && session && !session.finished && !session.practice && session.distance >= 30;

  const onBeforeUnload = (e) => {
    if (!rideInProgress()) return;
    e.preventDefault();
    e.returnValue = ''; // some browsers still require this to show the prompt
  };
  const onPageHide = (e) => { if (!e.persisted && rideInProgress()) session.stop(); };

  function leaveRide(to = 'routes', params = {}) {
    if (!rideInProgress()) { ctx.router.go(to, params); return; }
    sheet(t('Leave this ride?'), [{ label: t('End and save it'), hint: t('It goes to History.'), onClick: () => ctx.router.go(to, params) }]);
  }

  ctx.onBack(() => { if (!rideInProgress()) return false; leaveRide(); return true; });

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
      if (b.level <= lvl && !warned.has(lvl)) { warned.add(lvl); flashBanner(t('Battery at {pct}%', { pct: Math.round(b.level * 100) }), 4000); audio?.cue('battery'); }
    }
  };
  let battery = null;
  if (mode === 'ride') {
    lockScreen();
    document.addEventListener('visibilitychange', onVisibility);
    navigator.getBattery?.().then((b) => { battery = b; b._bmbr = onBattery(b); b.addEventListener('levelchange', b._bmbr); b._bmbr(); }).catch(() => {});
  }

  // Free ride: a turn, or the same one again to go straight on after all.
  function steer(side, said = false) {
    const n = session.roam.next(session.pos), again = !said && (session.wish === side || n.taken?.side === side), x = session.steer(again ? 'straight' : side);
    flashBanner(x ? (x.side === 'left' ? t('Left: {street}', { street: x.name || t('Path') }) : x.side === 'right' ? t('Right: {street}', { street: x.name || t('Path') }) : t('Straight on: {street}', { street: x.name || t('Path') })) : session.wish === 'left' ? t('Left at the next junction that has one') : session.wish === 'right' ? t('Right at the next junction that has one') : t('Straight on'), 1800);
  }

  // ---------- voice ----------
  // Every command here has a key or a button too.
  const V = s.settings.voice, listening = mode === 'ride' && V.mode !== 'off' ? new Listener({ online: V.online, hear: (all) => heard(all), show: (st) => { mic.classList.toggle('on', st === 'on'); if (st === 'denied') flashBanner(t('The microphone could not be used, so voice commands are off for this ride.'), 5000); } }) : null;
  const mic = el('button', { class: 'btn ghost mic-mark', 'aria-label': t('Speak a command'), title: t('Speak a command (T)'), onclick: () => listening.ask() }, [el('i', { 'aria-hidden': 'true' }), el('span', {}, t('Speak'))]);
  let asking = 0; // until when a "yes" ends the ride
  if (listening) { listening.open().then((ok) => { if (!ok) { mic.remove(); flashBanner(t('Voice commands are not ready on this device. See Settings, Voice commands.'), 5000); } }); }
  const answer = (text) => { flashBanner(text, 4000); if (!coach.muted) coach.sayAloud(text, { ...s.settings.coach, volume: s.settings.coach.volume || 0.8 }, (on) => audio?.duck(on)); };
  function heard(all) {
    const ask = performance.now() < listening.until || performance.now() < asking, known = all.map((x) => understand(x, { awake: V.mode === 'always' && !ask, places: city?.places })), x = known.find(Boolean);
    if (!x) { if (V.mode !== 'always' || ask) flashBanner(t('Heard: {words}', { words: all[0].trim() }), 1800); return; }
    if (performance.now() < asking) { asking = 0; if (x.cmd === 'yes') { finish(); return; } if (x.cmd === 'no') { flashBanner(t('Riding on.'), 1500); return; } }
    obey(x);
  }
  function obey({ cmd, place }) {
    const u = s.settings.units, m = session;
    if (junction && ['left', 'right', 'straight'].includes(cmd)) steer(cmd, true);
    else if (junction && cmd === 'surprise') { m.setSurprise(true); flashBanner(t('Surprise me'), 1500); }
    else if (junction && cmd === 'take') { m.leadTo(place); answer(t('On the way to {place}', { place: place.name })); }
    else if (cmd === 'cancel') { if (junction) { m.steer(null); if (m.roam.target) m.leadTo(null); } flashBanner(t('Cancelled'), 1200); }
    else if (cmd === 'uturn') m.uTurn();
    else if (cmd === 'stop') m.hardStop(); else if (cmd === 'go') { m.go(); if (m.paused) m.togglePause(); }
    else if (cmd === 'pause') { if (!m.paused) m.togglePause(); } else if (cmd === 'resume') { if (m.paused) m.togglePause(); }
    else if (cmd === 'camera') { world.cycleCamera(1); renderCamPanel(); }
    else if (cmd === 'lap') m.markLap();
    else if (cmd === 'howFar') answer(t('{dist} done.', { dist: formatString('distance', m.distance, u) }));
    else if (cmd === 'howLong') { const x = m._telemetry(); answer(m.stepInfo ? t('{time} left in this block.', { time: spokenTime(m.stepInfo.remaining) }) : x.distanceRemaining == null ? t('There is no end to a free ride. Go as long as you like.') : t('{dist} to go.', { dist: formatString('distance', x.distanceRemaining, u) })); }
    else if (cmd === 'heart') answer(m.curHR ? t('Your heart rate is {n}.', { n: num(m.curHR) }) : t('No heart rate is coming in.'));
    else if (workout && cmd === 'skip') m.skipStep();
    else if (cmd === 'easier' || cmd === 'harder') { const d = cmd === 'easier' ? -1 : 1; if (workout) flashBanner(t('Intensity {pct}%', { pct: Math.round(m.adjustIntensity(d * 0.05) * 100) }), 1500); else if (m.targetW) { m.setHold(m.targetW + d * 10); flashBanner(t('Hold {watts} W', { watts: num(m.targetW) }), 1500); } }
    else if (cmd === 'mute') muteAll();
    else if (cmd === 'finish') { asking = performance.now() + 9000; listening.ask(9000); answer(t('End the ride? Say yes or no.')); }
  }
  function muteAll() {
    coach.muted = !coach.muted; if (coach.muted) coach.hush();
    audio?.setVolume(coach.muted ? 0 : s.settings.audio.volume || 0.5);
    flashBanner(coach.muted ? t('Muted') : t('Sound on'), 1200);
  }

  // ---------- keyboard ----------
  const keyHandler = (e) => {
    if (['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return;
    if (!world || !session) return;
    const k = e.key;
    if (photo) { if (k === 'Escape' && !document.querySelector('dialog[open]')) photo.close(); return; }
    if (k === 'c' || k === 'C') { const m = world.cycleCamera(1); renderCamPanel(); flashBanner(t('Camera: {camera}', { camera: t(CAMERA_LABELS[m]) }), 1200); }
    else if (k === ' ') { e.preventDefault(); session.togglePause(); }
    else if (k === 'x' || k === 'X') nextScreen();
    else if (k === 'h' || k === 'H') clean();
    else if (k === 'Escape') leaveRide();
    else if (mode === 'ride' && (k === 'u' || k === 'U')) session.uTurn();
    else if (mode === 'ride' && (k === 'l' || k === 'L')) session.markLap();
    else if (k === 'p' || k === 'P') { if (mode === 'ride') session.markPhoto(); else if (mode === 'replay') photoMode(); }
    else if (mode === 'ride' && (k === 's' || k === 'S')) stopOrGo();
    else if (k === 'v' || k === 'V') { s.settings.map.view = MAP_VIEWS[(MAP_VIEWS.indexOf(minimap.view()) + 1) % MAP_VIEWS.length]; save(); minimap.setOptions({ view: s.settings.map.view }); flashBanner(t('Map: {view}', { view: viewName(s.settings.map.view) }), 1200); }
    else if (k >= '0' && k <= '9') { const m = CAMERA_MODES[(+k + 9) % 10]; if (viewsFor(mode === 'preview').includes(m)) { world.setCameraMode(m); renderCamPanel(); } }
    else if (junction && (k === 'ArrowLeft' || k === 'ArrowRight')) { e.preventDefault(); steer(k === 'ArrowLeft' ? 'left' : 'right'); }
    else if (mode === 'preview' && k === 'ArrowLeft') session.skip(-200);
    else if (mode === 'preview' && k === 'ArrowRight') session.skip(200);
    else if (workout && k === '[') flashBanner(t('Intensity {pct}%', { pct: Math.round(session.adjustIntensity(-0.05) * 100) }), 1200);
    else if (workout && k === ']') flashBanner(t('Intensity {pct}%', { pct: Math.round(session.adjustIntensity(0.05) * 100) }), 1200);
    else if (workout && (k === 'n' || k === 'N')) session.skipStep();
    else if (coach && (k === 'm' || k === 'M')) muteAll();
    else if (listening && (k === 't' || k === 'T')) listening.ask();
  };

  // ---------- deferred init (needs layout for canvas sizing) ----------
  let left = false;
  requestAnimationFrame(async () => {
    await loadBody().catch((e) => console.warn(e.message)); if (left) return; // without it the bike rides alone
    world = new WorldScene(sceneContainer);
    minimap = new Minimap(minimapCanvas); minimap.unit = unit; minimap.setOptions(s.settings.map);
    lookAround(sceneContainer, world.rig);
    const rider = activeRider();
    const player = activePlayer();
    hud = new HUD(hudDocks, { kg: player.weightKg, age: player.age, ftp: player.ftpW }, wearScreen);
    sceneContainer.addEventListener('click', () => { if (root.classList.contains('clean')) clean(false); }); for (const e of ['pointermove', 'pointerdown', 'keydown']) window.addEventListener(e, awake, { passive: true }); awake();
    session = new Session({
      route, reverse, player, bike: activeBike(), rider,
      decals: s.decals, skyboxDef: resolveSkybox(route.skybox, s.customSkyboxes),
      sensors, world, minimap, hud, settings: s.settings,
      mode, replayActivity, ghosts, ghostKinds: ghostKinds(),
      laps: workout?.fit ? workoutLaps : ctx.params.laps ?? s.settings.rideLaps, onEndOfRoad: showEndOfRoad,
      workout, ftp: player.ftpW, race, start: free ? startOf(route.city) : null,
      onEnd: (sum) => showSummary(sum),
      onFrame,
      onCue,
      onAutosave: mode === 'ride' ? autosave : null,
      onRecord: (act) => {
        savedActivityId = act.id;
        addActivity(act).then((ok) => { if (ok) autosave(null); sendAfterRide(); });
      }
    });
    if (window.__bmbr) window.__bmbr.session = session; // for page tests
    if (ctx.params.pacer) session.setPacer(ctx.params.pacer);
    session.start();
    root.append(title); setTimeout(() => title.remove(), 6500); // only now: building the world takes a moment
    audio?.start();

    if (mode === 'ride' && (!sensors.powerSource || ctx.params.practice)) {
      sensors.startSimulator('manual');
      if (innerWidth < 700 || innerHeight < 760) devices?.fold(); // on a small screen the open box covers the rider or the buttons
      flashBanner(workout ? t('Simulator on. It follows the workout.') : t('Practice, without a bike. Change the watts with the up and down keys.'), 6000);
    } else if (mode === 'ride') {
      say('start', workout ? t('{workout} on {route}.', { workout: workout.name, route: route.name }) : free ? t('{city}, free ride.', { city: route.name }) : t('{route}, {dist}.', { route: route.name, dist: formatString('distance', session.lapLen, s.settings.units) }), 5000);
      ghostsReady.then(() => {
        const g = ghosts.find((x) => x.want === ghostKinds()[0]);
        if (g && g.kind === 'all' && g.want === 'd90') setTimeout(() => flashBanner(t('No ride here in 90 days, so you are chasing your all-time best.'), 4500), 5200);
      });
    }
    if (workout) workoutBar.bind(session);

    renderControls();
    renderCamPanel();
    if (devices) { devicesHost.append(devices.root); renderSensorPanel(); }
    world.resize();
    if (mode === 'replay') world.met = replayActivity.met || null;
    minimap.before = before; if (free) minimap.setOptions({ ...s.settings.map, near: true }); minimap.setProfile(session.profile, rider.mapIconColor, session.type, world, session.roam);
  });

  let wasLost = false;
  let hadBike = !!sensors.powerSource && !sensors.simulatorActive;
  const unsub = sensors.onStatus((st) => {
    if (mode !== 'ride') return;
    const bike = !!st.powerSource && !st.simulator;
    if (bike && !hadBike) {
      if (session?.practice && !session.finished) { session.restart(); coach.reset(); say('start', t('{name} connected. Your ride starts now, from zero.', { name: st.powerSource }), 5000); }
      else say('back', t('{name}: connected', { name: st.powerSource }), 2500);
    }
    if (st.lost && !wasLost) say('lost', t('Lost the connection to your bike. Trying to get it back...'), 5000);
    wasLost = st.lost;
    hadBike = bike;
    renderSensorPanel();
  });
  window.addEventListener('keydown', keyHandler);
  window.addEventListener('beforeunload', onBeforeUnload);
  window.addEventListener('pagehide', onPageHide);

  ctx.onCleanup(() => {
    left = true; clearTimeout(idle); for (const e of ['pointermove', 'pointerdown', 'keydown']) window.removeEventListener(e, awake);
    window.removeEventListener('keydown', keyHandler);
    window.removeEventListener('beforeunload', onBeforeUnload);
    window.removeEventListener('pagehide', onPageHide);
    document.removeEventListener('visibilitychange', onVisibility);
    if (battery?._bmbr) battery.removeEventListener('levelchange', battery._bmbr);
    try { wakeLock?.release(); } catch {}
    release?.();
    unsub();
    devices?.destroy();
    coach?.hush(); listening?.close();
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
    return div({ class: 'wo-block' + (x.lo == null ? ' free' : ''), style: { flexBasis: `${(x.dur / total) * 100}%`, height: `${Math.max(8, frac * 100)}%`, background: x.lo == null ? null : blockColor(x, activePlayer().ftpW) } });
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
    btn(t('Skip'), () => session?.skipStep(), 'btn small ghost')
  ]);
  const next = div({ class: 'dim small' });
  const root = div({ class: 'workout-bar' }, [
    div({ class: 'wo-head' }, [text, remaining]),
    div({ class: 'wo-head' }, [target, next]),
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
      target.style.color = si.frac == null ? '' : blockColor({ ...si.step, lo: si.frac, hi: si.frac }, activePlayer().ftpW);
      const pct = si.frac == null ? '' : (si.step.abs ? '' : `${Math.round(si.frac * telem.intensity * 100)}%`);
      target.replaceChildren(telem.targetPower == null ? t('Free ride') : `${telem.targetPower} W`, ...(telem.targetPower != null && pct ? [el('small', {}, t('{pct} FTP', { pct }))] : []));
      remaining.textContent = t('{left} left of {total}', { left: formatTime(si.remaining), total: formatTime(Math.max(0, total - telem.workoutTime)) });
      const w = si.next && targetWatts({ step: si.next, frac: si.next.lo }, activePlayer().ftpW, telem.intensity);
      next.textContent = !si.next ? t('Last block') : w == null ? t('Next: ride as you like') : t('Next: {watts} W, {time}', { watts: num(w), time: formatTime(si.next.dur) });
      fill.style.width = `${Math.min(100, (si.elapsed / si.step.dur) * 100)}%`;
    }
  };
}
