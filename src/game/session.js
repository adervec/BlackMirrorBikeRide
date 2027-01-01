// A session owns the per-frame loop and the live ride state. It runs in one of
// three modes:
//
//   ride    - sensors drive the physics; the ride is recorded to history.
//   preview - auto-advance / scrub through the route fast, with NO avatar.
//   replay  - play back a recorded activity at a speed multiplier.
//
// Two distances: `distance` is everything ridden and never restarts; `pos` is
// where the rider is on the course line, with `dir` +1 or -1 along it. Laps,
// U-turns and out-and-back courses only ever change pos and dir.
//
// Ride & replay can also show up to three GHOSTS, each one past lap: they appear
// only as markers on the overhead minimap with a time gap, never in the 3D world.
//
// A ride can also carry a structured WORKOUT: the step target becomes an ERG
// target for the trainer (and the simulator), zones are tallied from FTP, and
// categorised climbs on the route are timed against the ghost.

import { buildProfile, profileAt, totalDistance } from '../routes/virtualRoute.js';
import { detectClimbs, wholeClimb } from '../routes/climbs.js';
import { courseType, lapLength, lapPos } from '../routes/course.js';
import { surfaceCrr, surfaceLabel } from '../physics/surfaces.js';
import { createPhysics, computeCdA, totalMass } from '../physics/engine.js';
import { computeBikeSpec } from '../profile/garage.js';
import { createActivity, distanceAtTime, timeAtDistance, sampleAtTime, bestLap, lapSamples, lapsOf, uid } from './activity.js';
import { nextBend } from './bends.js';
import { cityNow, nearest, pathProfile, Roam } from '../routes/city.js';
import { blockShare } from './fit.js';
import { Field, makeRiders, pacerField } from './field.js';
import { AMOUNT, Traffic } from './traffic.js';
import { resolveQuality } from '../world/quality.js';
import { idealMeter } from './ideal.js';
import { lapPlan } from './effort.js';
import { powerCurve } from './training.js';
import { stepAt, targetWatts, zoneOf, ZONES, estimateFtp } from './workouts.js';
import { formatTime } from './units.js';
import { t } from '../i18n.js';

const R_AIR = 287.05;
const P_STD = 101325;
const HUMAN_EFFICIENCY = 0.24;
const AUTOSAVE_S = 5;
const CONTROL_S = 1;      // trainer control-point writes, at most this often
const G = 9.80665;
const REF_TYRE_CRR = 0.0040;   // the surfaces are rated for the race slick; other tyres add or remove the difference
const TURN_SPEED = 2.5;        // m/s: slow enough to swing the bike round
const STOP_AFTER_S = 3;        // "stop with me": this long without pedalling, then brake
const FLY_SPEED = 15 / 3.6;    // ...unless the hill alone would carry you at least this fast
const IDLE_PAUSE_S = 3;   // real sensor silent this long at a standstill -> auto-pause

const lapCache = new WeakMap(); // finished lap -> its ghost samples

export class Session {
  constructor(opts) {
    const {
      route, reverse, player, bike, rider, decals = [], skyboxDef = null,
      sensors, world, minimap, hud, settings,
      mode = 'ride', replayActivity = null, ghosts = [], ghostKinds = [],
      workout = null, ftp = null, race = null,
      laps = 0, start = null, onEnd, onFrame, onRecord, onCue, onAutosave, onEndOfRoad
    } = opts;

    this.route = route;
    this.reverse = !!reverse;
    this.startReverse = !!reverse;
    this.player = player;
    this.bike = bike;
    this.rider = rider;
    this.decals = decals;
    this.skyboxDef = skyboxDef;
    this.sensors = sensors;
    this.world = world;
    this.minimap = minimap;
    this.hud = hud;
    this.settings = settings;
    this.mode = mode;
    this.replayActivity = replayActivity;
    this.ghosts = ghosts;                 // [{ kind, time, samples, date }]
    this.ghostKinds = ghostKinds;         // the reader's choice, main one first; 'prevLap' and 'today' come from this ride
    this.targetLaps = laps || 0;          // 0 = keep lapping until Finish
    this.workout = mode === 'ride' ? workout : null;
    this.ftp = ftp || player?.ftpW || 200;
    this.intensity = 1;
    this.onEnd = onEnd || (() => {});
    this.onFrame = onFrame || (() => {});
    this.onRecord = onRecord || (() => {});
    this.onCue = onCue || (() => {});
    this.onAutosave = onAutosave || null;
    this.onEndOfRoad = onEndOfRoad || (() => {});

    this.paused = false;
    this.autoPaused = false;
    this.finished = false;
    this._raf = null;
    this._last = 0;
    this.practice = false;   // ridden on the simulator: never saved
    this.source = null;      // the bike's name; kept when it drops out
    this.rideId = uid(); // known from the start, so a ride recovered after a crash is never saved twice
    this._recorded = false;
    this._idleFor = 0;

    // mode params
    this.previewSpeed = settings.previewSpeedMs || 40;
    this.replaySpeedMul = settings.replaySpeedMul || 4;
    this.previewAtEnd = false;

    const bikeSpec = computeBikeSpec(bike);
    this.bikeSpec = bikeSpec;
    this.airDensity = route.airDensity || 1.25;
    this.temperatureC = P_STD / (R_AIR * this.airDensity) - 273.15;

    this.physics = createPhysics({
      massKg: totalMass(player, bikeSpec),
      cda: computeCdA(player, bikeSpec),
      airDensity: this.airDensity,
      drivetrainEfficiency: bikeSpec.drivetrainEfficiency
    });
    this._cda = this.physics.config.cda;

    this.from = start;       // free ride: { x, z, d, place, surprise }, see routes/city.js
    this._buildProfile();
    this._resetState();
    this.world.setHideAvatar(this.mode === 'preview');
    this.race = mode === 'ride' ? race : null; // { kind, size, who, laps, draft, seed }
    if (this.race) this._startRace();
    this.setTraffic(settings.traffic);
  }

  // ---- computer riders (field.js) ----
  // In a free ride the road, and so its length, grows.
  _course() { if (this.roam) { const s = this; return { get profile() { return s.profile; }, get total() { return s.total; }, type: 'oneway', lapLen: 0, airDensity: this.airDensity }; } return { profile: this.profile, type: this.type, total: this.total, lapLen: this.lapLen, airDensity: this.airDensity }; }
  _startRace() {
    const { kind, size, who, laps, draft, seed } = this.race, p = this.player;
    this.targetLaps = this.type === 'oneway' ? 1 : Math.max(1, laps || 1);
    this.field = new Field({ kind, course: this._course(), laps: this.targetLaps, draft, seed, riders: makeRiders({ seed, size, who, me: { age: p.age, sex: p.sex, w20: this.ftp / 0.95 / p.weightKg } }) });
    this.countdown = 5; this._count = 6;
  }
  // Others on the road, 'off', 'some' or 'busy' (traffic.js). Not in a race.
  setTraffic(amount) {
    const max = Math.round((AMOUNT[amount] || 0) * (resolveQuality(this.settings).riders || 0));
    this.traffic = this.race || this.mode !== 'ride' || !max ? null : new Traffic({ max, course: this.roam ? null : this._course(), city: this.roam?.city, place: this.route.city || this.route.id, w20: this.ftp / 0.95 / this.player.weightKg });
  }
  _traffic(dt) {
    const st = profileAt(this.profile, this.pos), heading = st.heading + (this.dir < 0 ? Math.PI : 0), n = this.world.company?.logic.now, fx = Math.cos(heading), fz = Math.sin(heading);
    const others = (this.field?.onRoad() || []).map((r) => { const q = profileAt(this.profile, r.pos), h = q.heading + (r.dir < 0 ? Math.PI : 0); return { x: q.x - Math.sin(h) * r.lane, z: q.z + Math.cos(h) * r.lane, y: q.y, h, v: r.v }; }); // the pacer
    if (n && Math.abs(n.off) < 4 && Math.abs(n.rel) < 70) others.push({ x: st.x + fx * n.rel - fz * n.off * n.side, z: st.z + fz * n.rel + fx * n.off * n.side, y: st.y, h: heading, v: n.v }); // an animal on the edge of the road
    this.traffic.thin = this.world.thin ?? 1;
    this.traffic.step(dt, { x: st.x, y: st.y, z: st.z, heading, v: this.speed, pos: this.pos, dir: this.dir, road: this.roam, others });
  }
  // A pacer to ride with, or none. Not in a race.
  setPacer(wkg) {
    if (this.race || this.mode !== 'ride') return;
    this.field = wkg ? pacerField({ wkg, player: this.player, course: this._course() }) : null;
    this.rejoin();
  }
  // Time spent beside the pacer, and one word from the coach when you drift off.
  _ridePacer(dt) {
    const x = this.field.riders[0], gap = this.field.gap(this.pos, this.dir), s = gap == null ? null : gap / Math.max(3, x.v);
    if (s != null && Math.abs(s) < 3) { x.with += dt; x.told = false; } else if (s > 8 && !x.told && x.with > 20) { x.told = true; this.onCue('drift', x.name); }
  }
  rejoin() { if (this.field && !this.race) this.field.rejoin(this.pos, this.dir, this.speed); }

  _buildProfile() {
    this.type = courseType(this.route);
    if (this.type === 'free') this._setOut(); else this.profile = buildProfile(this.route, { reverse: this.reverse });
    this.total = this.profile.totalLength; // one way along the line
    this.lapLen = lapLength(this.route);
    this.world.build(this.profile, this.route, {
      rider: this.rider, bike: this.bike, player: this.player,
      decals: this.decals, skyboxDef: this.skyboxDef
    });
    this.minimap.setProfile(this.profile, this.rider?.mapIconColor, this.type, this.world, this.roam);
  }
  // Free ride: the road is laid as you go. A replay has the road that was ridden.
  _setOut() {
    const path = this.replayActivity?.samples?.[0]?.path;
    if (path) { this.profile = pathProfile(path); return; }
    const city = cityNow(this.route.city), f = this.from || {}, at = nearest(city, f.x || 0, f.z || 0);
    this.roam = new Roam(city, { ...at, d: f.d || 1 }); this.roam.surprise = !!f.surprise; this.profile = this.roam.profile;
    this.wish = null;     // a turn asked for early: 'left' | 'right', kept for the next junction that has one
    if (f.place) this.roam.go(0, f.place);
    const p = this.profile.points[0]; this.home ||= { x: p.x, z: p.z };
  }

  _resetState() {
    this.sources = {};                    // reading -> the device that gave it
    this.ideal = idealMeter(this.player);
    this.distance = 0;
    this.pos = 0;
    this.dir = 1;
    this.yaw = 0;                         // 0 facing along the line, PI against it; eases during a U-turn
    this.laps = [];                       // finished laps, see activity.js
    this.marks = [];                      // laps the reader marked by hand: [{ t0, t1, d0, d1 }]
    this.lap = { t0: 0, d0: 0, r: this.startReverse, ok: this.type !== 'free' }; // free ride: no laps, no ghosts, no share done
    this._setClimbs();
    this.turning = false;                 // slowing for a U-turn
    this.hold = null;                     // null | 'braking' | 'held' (hard stop)
    this._relaxed = false;                // feet still since the hard stop
    this._coastFor = 0; this._easing = false;
    this.speed = 0;
    this.smoothSpeed = 0;
    this.time = 0;
    this.replayTime = 0;
    this.energyJ = 0;
    this.ascent = 0;
    this.descent = 0;
    this.prevY = profileAt(this.profile, 0).y;
    this.maxPower = 0;
    this.maxSpeed = 0;
    this.sumPowerTime = 0;
    this.power3s = 0;
    this.roll30 = 0;
    this.np4Sum = 0;
    this.np4Time = 0;
    // current instantaneous values (filled per mode)
    this.curPower = 0; this.curSpeed = 0; this.curCadence = null; this.curHR = null;
    // recording
    this.samples = [{ t: 0, d: 0, x: 0, p: 0, s: 0, hr: null, c: null }];
    this._recAccum = 0;
    this._saveAccum = 0;
    // ghost
    this.ghostMarks = [];                 // [{ kind, pos, delta }], main first
    // workout / ERG
    this.workoutTime = 0;
    this.photos = []; this.met = []; this._block = null; this.intervals = []; this.byClock = this.type === 'free';
    this.workoutDone = false;
    this.stepInfo = null;
    this.targetW = null;
    this._stepIdx = -1;
    this._ctlAccum = CONTROL_S;
    // zones
    this.zoneTime = ZONES.map(() => 0);
    this.zone = 1;
    this._zoneCueAt = -10;
    // climbs
    this.climb = null; this.climbStartT = 0; this.climbDelta = null; this.lastClimb = null;
  }

  // A real bike was connected during practice: a new ride, from zero.
  restart() {
    if (this.roam) { const p = profileAt(this.profile, this.pos), { surprise, target } = this.roam; this.from = { x: p.x, z: p.z, d: this.roam.legs[this.roam._at(this.pos)].d, place: target, surprise }; this._setOut(); this.total = this.profile.totalLength; this.minimap.setProfile(this.profile, this.rider?.mapIconColor, this.type, this.world, this.roam); this.world.profile = this.profile; }
    this._resetState();
    if (this.race) this._startRace(); else this.rejoin();
    this.practice = false; this.source = null; this.rideId = uid(); this._recorded = false;
    this.autoPaused = false; this.resume();
  }

  start() {
    this._last = performance.now();
    const loop = (now) => {
      this._raf = requestAnimationFrame(loop);
      let dt = (now - this._last) / 1000;
      this._last = now;
      if (dt > 0.25) dt = 0.25;
      if (this.mode === 'ride') this._autoPause(dt);
      if (!this.paused && !this.finished) this._tick(dt);
      this._render(dt);
    };
    this._raf = requestAnimationFrame(loop);
  }

  pause() { this.paused = true; }
  resume() { this.paused = false; this._last = performance.now(); }
  togglePause() { this.autoPaused = false; this.paused ? this.resume() : this.pause(); return this.paused; }

  // Stop pedalling on a real trainer and the clock stops with you; pedal and it
  // resumes. Never for the simulator (its power starts at zero on purpose).
  _autoPause(dt) {
    if (this.countdown > 0 || !this.settings.autoPause || this.sensors.simulatorActive || (!this.sensors.powerSource && !this.sensors.lost)) return;
    const p = this.sensors.power || 0;
    if (this.autoPaused) {
      if (p > 10) { this.autoPaused = false; this.resume(); this.onCue('resume'); }
      return;
    }
    if (this.paused) return; // a manual pause is the rider's business
    if (p < 5 && this.speed < 0.5) {
      this._idleFor += dt;
      if (this._idleFor > IDLE_PAUSE_S) { this.autoPaused = true; this.pause(); this.onCue('autoPause'); }
    } else this._idleFor = 0;
  }

  stop() {
    if (this._raf) cancelAnimationFrame(this._raf);
    this._raf = null;
    if (this.mode === 'ride') {
      this.sensors.stopSimulator();
      this.sensors.setSimulation?.(0, 0.004); // leave the trainer on a flat road, not holding 300 W
    }
    this._finalizeRecording();
    if (this.mode === 'ride' && !this._recorded) this.onAutosave?.(null); // a recorded ride clears it once it is stored
  }

  // Hold these watts, on a ride without a workout. Null lets go. A trainer that takes
  // orders sets them itself; on any other bike the coach says when you drift.
  setHold(w) { if (this.workout || this.race) return; this.targetW = w ? Math.max(30, Math.min(1500, Math.round(w))) : null; this._ctlAccum = CONTROL_S; }
  setCameraMode(m) { this.world.setCameraMode(m); }
  cycleCamera(d) { return this.world.cycleCamera(d); }

  // ---- workout controls ----
  adjustIntensity(d) { this.intensity = Math.round(Math.max(0.5, Math.min(1.5, this.intensity + d)) * 100) / 100; return this.intensity; }
  skipStep() {
    if (!this.stepInfo) return;
    this.workoutTime = this.stepInfo.start + this.stepInfo.step.dur;
    this._ctlAccum = CONTROL_S; // push the new target at once
  }

  // ---- preview / replay controls ----
  setPreviewSpeed(ms) { this.previewSpeed = Math.max(2, ms); }
  setReplaySpeed(mult) { this.replaySpeedMul = Math.max(0.25, mult); }
  skip(deltaMeters) {
    this.pos = this.distance = Math.max(0, Math.min(this.total, this.pos + deltaMeters));
    this.previewAtEnd = this.pos >= this.total;
  }
  seekFraction(f) {
    f = Math.max(0, Math.min(1, f));
    if (this.mode === 'replay') { this.replayTime = f * this.replayActivity.durationS; this._yawNow = true; return; }
    this.pos = this.distance = f * this.total;
    this.previewAtEnd = this.pos >= this.total;
  }
  // To one moment of a replay, also while it is paused.
  replayTo(time) { this.replayTime = Math.max(0, Math.min(this.replayActivity.durationS - 0.1, time)); this._yawNow = true; this._tickReplay(0); }
  // Preview: along the road. Replay: through the ride. Ride: through this lap,
  // or through the whole ride when a number of laps was set.
  progressFraction() {
    if (this.mode === 'replay') return this.replayTime / (this.replayActivity.durationS || 1);
    if (this.mode === 'preview') return this.total ? this.pos / this.total : 0;
    const whole = this.targetLaps ? this.targetLaps * this.lapLen : this.lapLen;
    const done = this.targetLaps ? this.doneLaps() * this.lapLen + this.lapDistance() : this.lapDistance();
    return whole ? Math.min(1, done / whole) : 0;
  }

  // Shares of this lap, or of the whole ride when a number of laps was set:
  // { progress, climb, effort }, each 0 to 1 or null. A lap broken by a U-turn has none.
  courseDone() {
    let lap = this.lap, d = this.pos;
    if (this.mode === 'replay') {
      const last = lapsOf(this.replayActivity).filter((l) => l.t1 <= this.replayTime).pop();
      lap = this.replayLap || { d0: last?.d1 ?? 0, r: last?.r ?? this.startReverse, ok: true };
    }
    if (this.mode !== 'preview') { if (!lap.ok) return {}; d = this.distance - lap.d0; }
    const n = this.mode === 'ride' && this.targetLaps ? this.targetLaps : 1, before = n > 1 ? this.doneLaps() : 0;
    const plan = this._plan(this.mode !== 'preview' && lap.r !== this.startReverse), at = plan.at(d);
    for (const k of Object.keys(at)) if (at[k] != null) at[k] = Math.min(1, (before + at[k]) / n);
    return { ...at, flat: plan.flat };
  }
  _plan(against) {
    const c = this.physics.config, type = this.mode === 'preview' ? 'oneway' : this.type;
    // ponytail: "usual power" is two thirds of FTP; the shares hardly move with it.
    return ((this._plans ||= {})[against] ||= lapPlan({ profile: this.profile, type, against, watts: this.ftp * 0.67, physics: c,
      crrOf: (id) => Math.max(0.0015, surfaceCrr(id) + this.bikeSpec.crr - REF_TYRE_CRR) }));
  }

  // ---- laps ----
  lapDistance() { return this.distance - this.lap.d0; }
  doneLaps() { return this.laps.filter((l) => l.ok).length; }
  _setClimbs() {
    // Climbs in the order this lap meets them, measured from the start of the lap.
    const fwd = this.profile.segments, back = [...fwd].reverse().map((x) => ({ ...x, gradient: -(x.gradient || 0) }));
    const against = this.lap.r !== this.startReverse;
    // a climb ridden on its own is all one climb, however gentle it was made
    this.climbs = this.route.climbOf ? (against ? [] : [wholeClimb(fwd)]) : detectClimbs(against ? back : fwd);
    if (this.type === 'outback') this.climbs.push(...detectClimbs(back).map((c) => ({ ...c, start: c.start + this.total, end: c.end + this.total })));
    this.climb = null; this.climbDelta = null;
  }
  // The start line was crossed `over` metres ago.
  _lapLine(over) {
    const back = this.speed > 0.1 ? over / this.speed : 0;
    const t1 = this.time - back, d1 = this.distance - over;
    const lap = { t0: this.lap.t0, t1, d0: this.lap.d0, d1, r: this.lap.r, ok: this.lap.ok };
    this._endClimb(true);
    const prevBest = bestLap(this.laps, lap.r);
    this.laps.push(lap);
    const against = this.type !== 'outback' && this.dir < 0;
    this.lap = { t0: t1, d0: d1, r: this.startReverse !== against, ok: true };
    this._setClimbs();
    if (!lap.ok) return;
    const n = this.doneLaps(), time = lap.t1 - lap.t0;
    if (this.targetLaps && n >= this.targetLaps) { this._finishRide(); return; }
    this.onCue('lap', { n, time, best: !!prevBest && time < prevBest.t1 - prevBest.t0, delta: prevBest ? time - (prevBest.t1 - prevBest.t0) : null });
  }
  // Keep this moment for a picture after the ride.
  markPhoto() { if (this.mode === 'ride' && !this.finished) { this.photos.push(Math.round(this.time)); this.onCue('photo'); } }
  markLap() {
    if (this.mode !== 'ride' || this.paused || this.finished) return;
    const last = this.marks[this.marks.length - 1], m = { t0: last?.t1 ?? 0, d0: last?.d1 ?? 0, t1: this.time, d1: this.distance };
    if (m.t1 - m.t0 < 2) return;
    this.marks.push(m);
    this.onCue('mark', { n: this.marks.length, time: m.t1 - m.t0 });
  }
  _finishRide() {
    this.finished = true;
    this.stop();
    this.onEnd(this.summary());
  }

  // Move along the line and deal with whatever is at the end of it.
  _advance(m) {
    this.distance += m;
    this.pos += this.dir * m;
    if (this.roam) { this._roam(); return; }
    const L = this.total;
    if (this.type === 'loop') {
      if (this.pos >= L) { this.pos -= L; this.prevY = null; this._lapLine(this.pos); }
      else if (this.pos < 0) { const over = -this.pos; this.pos += L; this.prevY = null; this._lapLine(over); }
    } else if (this.dir > 0 && this.pos >= L) {
      const over = this.pos - L;
      if (this.type === 'oneway') { this._roadEnds(over, L); return; }
      this.pos = L - over; this.dir = -1; // the far end: come home
      this.onCue('turn');
    } else if (this.dir < 0 && this.pos <= 0) {
      const over = -this.pos;
      if (this.type === 'oneway') { this._roadEnds(over, 0); return; }
      this.pos = over; this.dir = 1;
      this._lapLine(over);
    }
  }
  // Lay more road, and keep to the turns asked for.
  _roam() {
    const r = this.roam; r.grow(this.pos); if (this.wish && r.turn(this.pos, this.wish)) this.wish = null; this.total = this.profile.totalLength;
    if (r.arrived) { const name = r.arrived; r.arrived = null; this.onCue('arrived', name); }
  }
  // Left, right or straight on at the next junction that has one; null forgets it. Returns the exit if it is the next junction's.
  steer(side) {
    if (!this.roam || this.finished) return null;
    this.wish = null; if (side && !this.roam.turn(this.pos, side)) this.wish = side === 'straight' ? null : side;
    this.total = this.profile.totalLength; return this.wish ? null : this.roam.next(this.pos).taken;
  }
  takeExit(exit) { this.wish = null; this.roam.take(this.pos, exit); this.total = this.profile.totalLength; }
  leadTo(place) { this.wish = null; this.roam.surprise = false; this.roam.go(this.pos, place); this.total = this.profile.totalLength; }
  setSurprise(on) { if (on) this.roam.go(this.pos, null); this.roam.surprise = on; if (on) { const n = this.roam.next(this.pos); this.roam._cutAfter(n.leg); this.roam.grow(this.pos); this.total = this.profile.totalLength; } }

  // A one-way course is done, but the rider may want to ride back.
  _roadEnds(over, at) {
    this.pos = at; this.distance -= over;
    this._lapLine(0);
    if (this.finished) return;
    this.speed = 0; this.curSpeed = 0;
    this.pause(); this.atEnd = true;
    this.onEndOfRoad(this.laps[this.laps.length - 1]);
  }
  rideBack() {
    if (!this.atEnd) return;
    this.atEnd = false;
    this.dir = -this.dir;
    this.lap = { t0: this.time, d0: this.distance, r: this.startReverse !== (this.dir < 0), ok: true };
    this._setClimbs();
    this.resume();
  }

  // ---- ride commands ----
  uTurn() { if (this.mode === 'ride' && !this.race && !this.finished && !this.atEnd) this.turning = true; }
  hardStop() { if (this.mode === 'ride' && !this.hold) { this.hold = 'braking'; this._relaxed = false; } }
  go() { this.hold = null; this._coastFor = 0; }

  // How hard the brakes are on right now, m/s2.
  _brakes(dt, st, crr, power) {
    const pedalling = power > 5 || (this.sensors.cadence || 0) > 15;
    if (this.hold) {
      if (!pedalling) this._relaxed = true;
      if (this._relaxed && pedalling) this.go();
      else { if (this.speed < 0.05) this.hold = 'held'; return 6; }
    }
    if (this.turning) return this.speed > TURN_SPEED ? 3 : 0;
    // slow down in time for the turn at either end of an out and back
    if (this.type === 'outback' && this.speed > TURN_SPEED) {
      const left = this.dir > 0 ? this.total - this.pos : this.pos;
      if (left < (this.speed ** 2 - TURN_SPEED ** 2) / 6 + 1) return 3;
    }
    // A lost sensor is not a rider who stopped: just coast.
    if (this.settings.stopMode !== 'stop' || pedalling || this.sensors.lost || (!this.sensors.simulatorActive && !this.sensors.powerSource)) { this._coastFor = 0; this._easing = false; return 0; }
    this._coastFor += dt;
    if (this._coastFor < STOP_AFTER_S) return 0;
    // Look a little way ahead, so a short dip does not switch the brakes off and on.
    const ahead = [0, 20, 40, 60].reduce((m, d) => m + profileAt(this.profile, this.pos + this.dir * d).gradient * this.dir, 0) / 4;
    const c = this.physics.config, th = Math.atan(ahead);
    const push = c.massKg * G * (-Math.sin(th) - crr * Math.cos(th));
    const roll = push > 0 ? Math.sqrt(push / (0.5 * c.airDensity * c.cda)) : 0; // speed the slope alone would hold
    this._easing = roll < (this._easing ? FLY_SPEED * 1.3 : FLY_SPEED);
    return this._easing ? 1.5 : 0;
  }

  _tick(dt) {
    if (this.mode === 'preview') this._tickPreview(dt);
    else if (this.mode === 'replay') this._tickReplay(dt);
    else this._tickRide(dt);
    if (this.finished) return;
    // swing the bike round over about a second and a half
    const yaw = this.dir > 0 ? 0 : Math.PI, step = (Math.PI / 1.5) * dt * (this.mode === 'replay' ? this.replaySpeedMul : 1);
    this.yaw = this._yawNow ? yaw : this.yaw + Math.max(-step, Math.min(step, yaw - this.yaw));
    this._yawNow = false;
    this._updateGhosts();
  }

  _tickRide(dt) {
    if (this.countdown > 0) {
      this.countdown -= dt;
      const n = Math.ceil(this.countdown);
      if (n < this._count) { this._count = n; this.onCue('count', n); }
      return;
    }
    const power = Math.max(0, this.sensors.power || 0);
    if (this.sensors.simulatorActive) this.practice = true;
    this.source = this.sensors.powerSource || this.source;
    const from = this.sensors.sources?.(); if (from) Object.assign(this.sources, from);
    this.ideal.add(power, dt);
    const st = profileAt(this.profile, this.pos);
    const grade = st.gradient * this.dir;
    const crr = Math.max(0.0015, surfaceCrr(st.surfaceId) + this.bikeSpec.crr - REF_TYRE_CRR);
    const brake = this._brakes(dt, st, crr, power);

    if (this.field) {
      this.field.step(dt, this.distance);
      if (!this.race) this._ridePacer(dt);
      if (this.field.draft) this.physics.config.cda = this._cda * this.field.me.draftBy;
    }
    const res = this.physics.step(this.speed, this.hold ? 0 : power, grade, crr, dt);
    this.speed = Math.max(0, res.v - brake * dt);
    if (this.hold === 'held') this.speed = 0;
    if (this.turning && this.speed <= TURN_SPEED + 0.05) {
      if (this.roam) { if (this.roam.back(this.pos)) { this.turning = false; this.yaw = Math.PI; this.wish = null; this.total = this.profile.totalLength; this.onCue('uturn'); } } // the road is laid back the way you came; in a corner, a moment later
      else {
      this.turning = false; this.dir = -this.dir;
      this.lap.ok = false; this.byClock = true; this._setClimbs(); this.climbs = [];
      this.onCue('uturn');
      }
    }
    this.smoothSpeed += (this.speed - this.smoothSpeed) * Math.min(1, dt / 4);
    this.time += dt;
    if (this.traffic) this._traffic(dt);

    this.curPower = power;
    this.curSpeed = this.speed;
    this.curCadence = this.sensors.cadence;
    this.curHR = this.sensors.heartRate;

    this.energyJ += (power * dt) / HUMAN_EFFICIENCY;
    this.sumPowerTime += power * dt;
    this.maxPower = Math.max(this.maxPower, power);
    this.maxSpeed = Math.max(this.maxSpeed, this.speed);
    this.power3s += (power - this.power3s) * Math.min(1, dt / 3);
    this.roll30 += (power - this.roll30) * Math.min(1, dt / 30);
    this.np4Sum += Math.pow(this.roll30, 4) * dt;
    this.np4Time += dt;

    const dy = this.prevY == null ? 0 : st.y - this.prevY;
    if (dy > 0) this.ascent += dy; else this.descent += -dy;
    this.prevY = st.y;

    this._advance(this.speed * dt);
    if (this.finished) return;
    this._updateWorkout(dt);
    this._updateZone(dt);
    this._updateClimb();

    // trainer control: ERG target when a workout asks for one, else the road
    this._ctlAccum += dt;
    if (this._ctlAccum >= CONTROL_S) {
      this._ctlAccum = 0;
      if (this.targetW != null) this.sensors.setTargetPower?.(this.targetW);
      else this.sensors.setSimulation?.(brake ? 0 : grade * 100 * (this.settings.trainerDifficulty ?? 1), crr);
    }

    // record ~1 Hz
    this._recAccum += dt;
    if (this._recAccum >= 1) {
      this._recAccum -= 1;
      this._sample();
    }
    // crash insurance
    if (this.onAutosave && !this.practice) {
      this._saveAccum += dt;
      if (this._saveAccum >= AUTOSAVE_S && this.distance >= 30) { this._saveAccum = 0; this.onAutosave(this._snapshot()); }
    }
  }

  _sample() {
    const r2 = (v) => Math.round(v * 100) / 100;
    this.samples.push({ t: r2(this.time), d: r2(this.distance), x: r2(this.pos), p: Math.round(this.curPower), s: r2(this.speed), hr: this.curHR, c: this.curCadence == null ? null : Math.round(this.curCadence) });
  }

  _updateWorkout(dt) {
    if (!this.workout || this.workoutDone) return;
    if (this.speed < 0.5 && this.curPower < 5) return; // standing still: the block waits
    const before = this.stepInfo, b = this._block;
    if (before && b?.idx === before.idx) {
      b.elapsed += dt;
      if (this.targetW != null) { b.s += dt; b.w += this.targetW * dt; b.p += this.curPower * dt; if (this.curHR) { b.hrS += dt; b.hr += this.curHR * dt; } if (b.elapsed > 5 || before.step.dur < 20) { b.of += dt; if (Math.abs(this.power3s - this.targetW) <= Math.max(10, this.targetW * 0.05)) b.on += dt; } }
      // a block tied to the road is as long as the road says (fit.js)
      this.workoutTime = Math.max(this.workoutTime, before.start + Math.min(1, blockShare(this.byClock ? null : this.workout.fit, before.step, before.idx === this.workout.steps.length - 1, this.distance, b)) * before.step.dur);
      if (this.workoutTime >= before.start + before.step.dur - 1e-6) this.workoutTime = before.start + before.step.dur + 1e-6;
    } else this.workoutTime += dt;
    const at = stepAt(this.workout, this.workoutTime);
    if (at?.idx !== b?.idx) { this._endBlock(); this._block = at && { idx: at.idx, d0: this.distance, elapsed: 0, s: 0, w: 0, p: 0, hr: 0, hrS: 0, on: 0, of: 0 }; this._soon = 99; }
    if (at && at.next && at.step.dur >= 20) { const n = Math.ceil(at.remaining); if (n < this._soon && (n === 10 || n <= 3)) { this._soon = n; this.onCue('soon', { n, next: at.next, start: at.start + at.step.dur }); } }
    if (!at) {
      this.workoutDone = true; this.stepInfo = null; this.targetW = null;
      this._ctlAccum = CONTROL_S;
      this.onCue('workoutDone');
      return;
    }
    this.stepInfo = at;
    this.targetW = targetWatts(at, this.ftp, this.intensity);
    if (at.idx !== this._stepIdx) {
      if (this._stepIdx >= 0) this.onCue('step', at);
      this._stepIdx = at.idx;
      this._ctlAccum = CONTROL_S;
    }
  }

  _endBlock() {
    const b = this._block; this._block = null;
    if (b && b.s >= 8) this.intervals.push({ s: Math.round(b.s), w: Math.round(b.w / b.s), p: Math.round(b.p / b.s), hr: b.hrS ? Math.round(b.hr / b.hrS) : null, in: b.of ? Math.round((b.on / b.of) * 100) / 100 : 0, ftp: this.ftp });
  }
  // The hard blocks still to come on this lap, as [from, to] on the course line, for the map.
  _blocksAhead() {
    const si = this.stepInfo; if (!si) return null;
    const road = this.workout.fit && !this.byClock, lap0 = this.distance - this.lapDistance(), out = []; let d = this.distance;
    this.workout.steps.forEach((s, i) => {
      if (i < si.idx) return;
      const to = road ? s.to : d + (i === si.idx ? si.remaining : s.dur) * Math.max(4, this.smoothSpeed), a = d - lap0, z = Math.min(this.lapLen, to - lap0); d = Math.max(d, to);
      if (s.lo == null || Math.max(s.lo, s.hi) / (s.abs ? this.ftp : 1) < 0.8 || a >= this.lapLen) return;
      const cuts = this.type === 'outback' && a < this.total && z > this.total ? [[a, this.total - 0.1], [this.total + 0.1, z]] : [[a, z]];
      for (const [p, q] of cuts) out.push([lapPos(this.type, this.total, p, this.dir < 0 && this.type !== 'outback').pos, lapPos(this.type, this.total, q, this.dir < 0 && this.type !== 'outback').pos].sort((x, y) => x - y));
    });
    return out;
  }

  // Zones from 3 s power so a single noisy sample doesn't flicker the tile;
  // a cue fires on a change, with a short hold-off at boundaries.
  _updateZone(dt) {
    const z = zoneOf(this.power3s, this.ftp);
    this.zoneTime[z - 1] += dt;
    if (z !== this.zone && this.time - this._zoneCueAt > 3) {
      this.onCue(z > this.zone ? 'zoneUp' : 'zoneDown', z);
      this._zoneCueAt = this.time;
      this.zone = z;
    }
  }

  // Climbs are timed against the main ghost, in distance from the lap's start.
  _pbClimbTime(c) {
    const g = this._mainGhost();
    if (!g) return null;
    const a = timeAtDistance(g.samples, c.start), b = timeAtDistance(g.samples, c.end);
    return a == null || b == null || b <= a ? null : b - a;
  }
  _endClimb(finished) {
    if (!this.climb) return;
    this.lastClimb = { climb: this.climb, time: this.time - this.climbStartT, pb: this._pbClimbTime(this.climb), finished };
    if (finished) this.onCue('climbEnd', this.lastClimb);
    this.climb = null; this.climbDelta = null;
  }
  // ponytail: no climb timing for the rest of a lap broken by a U-turn; it is back from the next lap line.
  _updateClimb() {
    const d = this.lapDistance();
    if (this.climb) {
      const c = this.climb, g = this._mainGhost();
      if (d >= c.end || d < c.start) this._endClimb(d >= c.end);
      else if (g) {
        const g0 = timeAtDistance(g.samples, c.start), g1 = timeAtDistance(g.samples, d);
        this.climbDelta = g0 == null || g1 == null ? null : (this.time - this.climbStartT) - (g1 - g0);
      }
    }
    if (!this.climb) {
      const c = this.climbs.find((x) => d >= x.start && d < x.end && d - x.start < 60);
      if (c) { this.climb = c; this.climbStartT = this.time; this.climbDelta = null; this.onCue('climbStart', c); }
    }
  }

  _keepPath() { if (this.roam) this.samples[0].path = this.roam.path(this.pos); }
  _snapshot() { // enough to rebuild the ride after a crash
    this._keepPath();
    return {
      routeId: this.route.id, routeName: this.route.name, reverse: this.startReverse,
      samples: this.samples, laps: this.laps, marks: this.marks, id: this.rideId, lapLen: this.lapLen, routeV: this.route.version || 1,
      source: this.source, sources: this.sources, workoutName: this.workout?.name || null,
      player: { weightKg: this.player.weightKg, heightCm: this.player.heightCm },
      summary: this.summary(), total: this.total, savedAt: Date.now()
    };
  }

  _tickPreview(dt) {
    if (this.previewAtEnd) { this.curSpeed = 0; return; }
    this.pos += this.previewSpeed * dt;
    this.time += dt;
    this.curSpeed = this.previewSpeed;
    if (this.pos >= this.total) { this.pos = this.total; this.previewAtEnd = true; }
    this.distance = this.pos;
  }

  _tickReplay(dt) {
    const act = this.replayActivity;
    this.replayTime += dt * this.replaySpeedMul;
    if (this.replayTime >= act.durationS) {
      this.replayTime = act.durationS;
      this.finished = true;
      this.stop();
      this.onEnd({ ...this.summary(), replay: true });
      return;
    }
    const smp = sampleAtTime(act.samples, this.replayTime);
    this.distance = smp.d;
    this._replayPlace(smp);
    this.time = this.replayTime;
    this.curPower = smp.p || 0;
    this.curSpeed = smp.s || 0;
    this.speed = this.curSpeed;
    this.curCadence = smp.c;
    this.curHR = smp.hr;
    this.maxPower = Math.max(this.maxPower, this.curPower);
    this.maxSpeed = Math.max(this.maxSpeed, this.curSpeed);
  }

  // Where the replayed rider is, and which way they face.
  _replayPlace(smp) {
    const S = this.replayActivity.samples, L = this.total;
    const laps = lapsOf(this.replayActivity);
    this.replayLap = laps.find((l) => this.replayTime >= l.t0 && this.replayTime < l.t1) || null;
    if (smp.x == null) { // an old ride, saved before positions were
      const d = this.type === 'outback' ? smp.d % (2 * L) : smp.d <= L ? smp.d : smp.d % L;
      const at = lapPos(this.type, L, d); this.pos = at.pos; this.dir = at.dir; return;
    }
    let i = 0, hi = S.length - 1;
    while (i < hi) { const m = (i + hi) >> 1; if (S[m].t < this.replayTime) i = m + 1; else hi = m; }
    const b = S[i], a = S[Math.max(0, i - 1)], dx = (b.x ?? 0) - (a.x ?? 0);
    const wrapped = Math.abs(dx) > L / 2; // crossed the start line of a loop
    this.pos = wrapped ? b.x : smp.x;
    if (Math.abs(dx) > 0.05) this.dir = (dx > 0) !== wrapped ? 1 : -1;
  }

  // ---- ghosts ----
  // The reader's choice, main one first. Two kinds come from this very ride.
  _activeGhosts() {
    if (this.mode === 'preview') return [];
    if (this.mode === 'replay') return this.ghosts;
    return this.ghostKinds.map((k) => {
      if (k !== 'prevLap' && k !== 'today') return this.ghosts.find((g) => g.want === k || g.kind === k) || null;
      const mine = this.laps.filter((l) => l.ok && l.r === this.lap.r);
      const lap = k === 'prevLap' ? mine[mine.length - 1] : bestLap(mine, this.lap.r);
      if (!lap) return null;
      if (!lapCache.has(lap)) lapCache.set(lap, lapSamples(this.samples, lap));
      return { kind: k, r: lap.r, time: lap.t1 - lap.t0, samples: lapCache.get(lap) };
    }).filter(Boolean);
  }
  _mainGhost() { return this.lap.ok ? this._activeGhosts().find((g) => (g.r ?? this.startReverse) === this.lap.r) || null : null; }

  _updateGhosts() {
    const replay = this.mode === 'replay', lap = replay ? this.replayLap : this.lap;
    this.ghostMarks = [];
    if (!lap?.ok) return;
    const clock = (replay ? this.replayTime : this.time) - lap.t0, d = this.distance - lap.d0;
    for (const g of this._activeGhosts()) {
      if ((g.r ?? this.startReverse) !== lap.r) continue; // recorded the other way round
      const end = g.samples[g.samples.length - 1].d, t = timeAtDistance(g.samples, d);
      const at = lapPos(this.type, this.total, distanceAtTime(g.samples, clock), lap.r !== this.startReverse);
      this.ghostMarks.push({ kind: g.kind, time: g.time, pos: at.pos, delta: t == null || d > end + 1 ? null : clock - t }); // +ve: behind
    }
  }

  _finalizeRecording() {
    if (this.race && !this.raceResult) this.raceResult = this._raceResult();
    if (this.mode !== 'ride' || this._recorded || this.practice || this.distance < 30) return;
    this._recorded = true;
    this._sample(); this._keepPath();
    const activity = createActivity({
      id: this.rideId,
      route: this.route, reverse: this.startReverse,
      samples: this.samples, summary: this.summary(), total: this.total, laps: this.laps, marks: this.marks, lapLen: this.lapLen,
      source: this.source, sources: this.sources, workoutName: this.workout?.name || null, player: this.player,
      race: this.raceResult && { kind: this.race.kind, who: this.race.who, size: this.race.size, laps: this.targetLaps, draft: !!this.field.draft, seed: this.race.seed, place: this.raceResult.place, of: this.raceResult.of, beat: this.raceResult.beat }
    });
    this.onRecord(activity);
  }

  // Only for a race ridden to the line.
  _raceResult() {
    if (this.doneLaps() < this.targetLaps) return null;
    const time = this.laps[this.laps.length - 1].t1;
    return this.field.result(time, { name: this.player.name, wkg: this.sumPowerTime / this.time / this.player.weightKg });
  }
  _others() {
    if (!this.field) return null;
    if (this.race) return { race: true, ...this.field.standing(this.distance, this.smoothSpeed) };
    const x = this.field.riders[0], gap = this.field.gap(this.pos, this.dir);
    return { together: x.with, name: x.name, wkg: x.wkg, watts: Math.round(x.watts || x.target), gap, seconds: gap == null ? null : gap / Math.max(3, x.v) };
  }

  _telemetry() {
    const st = profileAt(this.profile, this.pos);
    const remaining = this.type === 'free' && this.mode === 'ride' ? this.roam.left(this.pos) : this.mode === 'ride' ? Math.max(0, (this.targetLaps ? (this.targetLaps - this.doneLaps()) * this.lapLen : this.lapLen) - this.lapDistance())
      : this.mode === 'replay' ? Math.max(0, this.replayActivity.distanceM - this.distance) : this.total - this.pos;
    const lapNow = this.mode === 'replay' ? this.replayLap : this.lap;
    const lapsDone = this.mode === 'replay' ? lapsOf(this.replayActivity).filter((l) => l.ok && l.t1 <= this.replayTime) : this.laps.filter((l) => l.ok);
    const best = bestLap(lapsDone, lapNow ? lapNow.r : this.startReverse), last = lapsDone[lapsDone.length - 1];
    const weight = this.player.weightKg;
    const isReplay = this.mode === 'replay';
    const isPreview = this.mode === 'preview';

    const avgPower = isReplay ? this.replayActivity.avgPower : (this.time > 1 ? this.sumPowerTime / this.time : 0);
    const avgSpeed = isReplay ? this.replayActivity.avgSpeed : (this.time > 1 ? this.distance / this.time : 0);
    const usableSpeed = Math.max(this.smoothSpeed, this.curSpeed, 0.1);
    const si = this.stepInfo, done = this.courseDone();

    return {
      mode: this.mode,
      power: isPreview ? null : Math.round(this.curPower || 0),
      power3s: this.power3s,
      avgPower,
      normPower: this.np4Time > 1 ? Math.pow(this.np4Sum / this.np4Time, 0.25) : 0,
      maxPower: this.maxPower,
      wkg: isPreview ? null : (this.curPower || 0) / weight,
      speed: this.curSpeed,
      avgSpeed,
      maxSpeed: this.maxSpeed,
      cadence: isPreview ? null : this.curCadence,
      heartRate: isPreview ? null : this.curHR,
      distance: this.distance,
      idealDistance: this.mode === 'ride' ? this.ideal.metres : this.replayActivity?.ideal ? this.replayActivity.ideal.mid * (this.replayTime / (this.replayActivity.durationS || 1)) : null,
      distanceRemaining: remaining,
      time: this.time,
      timeRemaining: usableSpeed > 0.3 && remaining != null ? remaining / usableSpeed : null,
      gradient: st.gradient * this.dir,
      altitude: st.y,
      ascent: this.ascent,
      descent: this.descent,
      energy: isReplay ? this.replayActivity.energyJ * (this.replayTime / (this.replayActivity.durationS || 1)) : this.energyJ,
      surface: surfaceLabel(st.surfaceId),
      temperature: this.temperatureC,
      ftp: this.ftp, ghostGap: this.ghostMarks[0]?.delta ?? null,
      // the next 2 km of road, for a trend line that looks forward
      roadAhead: (id) => Array.from({ length: 50 }, (_, i) => {
        let p = this.pos + this.dir * i * 40;
        if (this.type === 'loop') p = ((p % this.total) + this.total) % this.total; else if (p < 0 || p > this.total) return null;
        const x = profileAt(this.profile, p); return id === 'altitude' ? x.y : x.gradient * this.dir;
      }),
      progress: done.progress, climbDone: done.flat ? 'flat' : done.climb, effortDone: done.effort,
      nextTurn: this._bendText(),
      roam: this._junction(),
      lap: isPreview || this.type === 'free' ? null : this.targetLaps ? t('{n} of {total}', { n: Math.min(this.targetLaps, lapsDone.length + 1), total: this.targetLaps }) : String(lapsDone.length + 1),
      lapTime: isPreview || !lapNow ? null : (isReplay ? this.replayTime : this.time) - lapNow.t0,
      lapDistance: isPreview || !lapNow ? null : this.distance - lapNow.d0,
      lastLap: last ? last.t1 - last.t0 : null,
      bestLap: best ? best.t1 - best.t0 : null,
      hold: this.hold, turning: this.turning,
      // workout / zones
      targetPower: this.targetW,
      workoutStep: si ? t('{n}/{total}, {time} left', { n: si.idx + 1, total: this.workout.steps.length, time: formatTime(si.remaining) }) : (this.workoutDone ? t('Complete') : null),
      zone: isPreview ? null : `Z${this.zone} ${t(ZONES[this.zone - 1].name)}`,
      zoneNum: isPreview ? null : this.zone,
      // extras consumed by the ride screen, not the HUD tiles
      ghosts: this.ghostMarks,
      others: this._others(),
      nearby: this.traffic?.nearby(3),
      stepInfo: si,
      workoutTime: this.workoutTime,
      workoutDone: this.workoutDone,
      intensity: this.intensity,
      climb: this.climb, climbAt: this.climb ? (this.lapDistance() - this.climb.start) / (this.climb.end - this.climb.start) : null,
      climbElapsed: this.climb ? this.time - this.climbStartT : null,
      climbDelta: this.climbDelta,
      autoPaused: this.autoPaused,
      paused: this.paused
    };
  }

  // Only for a bend sharper than the road you are on; nothing on a steady curve.
  _bendText() {
    if (this.roam) { const n = this.roam.next(this.pos), x = n.taken, dist = Math.round(n.dist / 10) * 10; if (!x || x.side === 'straight') return null; const street = x.name || t('the next street'); return x.side === 'right' ? t('Right onto {street} in {dist} m', { street, dist }) : t('Left onto {street} in {dist} m', { street, dist }); }
    const b = nextBend(this.profile, this.pos, this.dir, this.type === 'loop');
    if (!b) return null;
    const dist = Math.round(b.dist / 10) * 10;
    return b.right ? t('Bear right in {dist} m', { dist }) : t('Bear left in {dist} m', { dist });
  }

  // Free ride, for the screen: this street, the next junction and where we are being led.
  _junction() {
    if (!this.roam) return null; const r = this.roam, n = r.next(this.pos);
    return { street: r.street(this.pos), ...n, wish: this.wish, surprise: r.surprise, target: r.target?.name || null, left: r.left(this.pos), ridden: r.ridden };
  }

  _render(dt) {
    const telem = this._telemetry();
    this.hud.render(telem, this.settings);
    const others = this.field || this.traffic ? [...(this.field?.onRoad() || []), ...(this.traffic?.onRoad() || [])] : undefined;
    this.world.update(dt, this.pos, { others, field: (this.field?.riders.length || 0) + (this.traffic?.max || 0), time: this.time, company: this.mode === 'ride' && !this.countdown ? { race: !!this.race, junction: !!this.roam, turning: this.turning || this.atEnd } : null, stopped: this.paused || this.countdown > 0, speed: this.paused ? 0 : this.curSpeed || 0, cadence: this.paused ? 0 : this.curCadence, power: this.curPower, yaw: this.yaw, practice: this.practice,
      bend: !!telem.nextTurn, sprint: this.curPower > this.ftp * 1.4, hard: telem.targetPower >= this.ftp }); // for the cinematic camera
    if (this.world.meets) { const id = this.world.meets, n = this.world.company.logic.now; this.met.push({ id, t: Math.round(this.time), side: n.side }); this.onCue('company', id); }
    this.minimap.render(this.pos, this.ghostMarks, this.dir < 0, this.practice, others, this._blocksAhead(), telem.roam);
    this.onFrame(telem, dt);
  }

  summary() {
    if (this.finished || this._recorded) this._endBlock();
    const isReplay = this.mode === 'replay';
    // ponytail: the FTP estimate assumes the workout clock stayed in step with
    // the ride clock, i.e. no blocks were skipped before the test window.
    const shift = this.workoutTime - this.time;
    const shifted = shift > 0.5 ? this.samples.map((x) => ({ ...x, t: x.t + shift })) : this.samples;
    return {
      routeName: this.route.name,
      distance: this.distance,
      time: this.time,
      avgPower: isReplay ? this.replayActivity.avgPower : (this.time > 1 ? this.sumPowerTime / this.time : 0),
      avgSpeed: isReplay ? this.replayActivity.avgSpeed : (this.time > 1 ? this.distance / this.time : 0),
      energy: isReplay ? this.replayActivity.energyJ : this.energyJ,
      ascent: isReplay ? this.replayActivity.ascentM : this.ascent,
      laps: isReplay ? lapsOf(this.replayActivity) : this.laps,
      marks: isReplay ? this.replayActivity.marks || [] : this.marks,
      met: isReplay ? this.replayActivity.met : this.met,
      streets: this.roam ? [...this.roam.ridden.keys()] : isReplay ? this.replayActivity.streets : undefined,
      race: this.raceResult || null, photos: this.photos, curve: powerCurve(this.samples),
      intervals: isReplay ? this.replayActivity.intervals : this.intervals,
      zoneTime: this.zoneTime,
      ftp: this.ftp,
      workoutName: this.workout?.name || null,
      ftpEstimate: this.workout ? estimateFtp(this.workout, shifted) : null
    };
  }
}

export { totalDistance };
