// Central persistent application state. Everything that should survive a reload
// (players, riders, garage, routes, activities, decals, skyboxes, settings)
// lives here and is mirrored to localStorage. Transient ride state does not.

import { freeRoute } from './routes/city.js';
import { DEFAULT_UNIT_PREFS } from './game/units.js';
import { BUILTIN_WORKOUTS } from './game/workouts.js';
import { defaultPlayer } from './profile/player.js';
import { defaultBike } from './profile/garage.js';
import { defaultRider } from './profile/customize.js';
import { defaultDecalLibrary } from './profile/decals.js';
import { sampleRoutes } from './routes/sampleRoutes.js';
import { pbForRoute, lapKind, repairLapDistance, isPractice } from './game/activity.js';
import { lapLength } from './routes/course.js';
import { climbRoute } from './routes/climbs.js';
import { t } from './i18n.js';
import { completeScreens } from './game/screens.js';
import { DEFAULT_QUALITY } from './world/quality.js';
import { matchFeed } from './game/matching.js';
import { idealDistance, IDEAL_V } from './game/ideal.js';
import { applyWeighIn, weightOn } from './profile/body.js';
import { KINDS, DAY, TRASH_DAYS, mergeSyncable, upgradeV1, markOld, fade } from './cloud/merge.js';

const MAX_ACTIVITIES = 200; // only where the ride database cannot open (see openRides)
const STORAGE_KEY = 'bmbr.state.v1';

export const defaultSettings = () => ({
  units: structuredClone(DEFAULT_UNIT_PREFS),
  screens: completeScreens(), // ride screens (game/screens.js); the first is the usual one
  screenId: 'main',
  rideLaps: 0,            // 0 = keep lapping until Finish; most rides end when the rider says so
  stopMode: 'coast',      // 'stop' = brake when the pedals stop; coasting is what a real bike does
  ghost: { enabled: true, kinds: ['all', 'prevLap'], pace: 'watts', watts: 180, speed: 8.33 }, // the best you have done, and something to chase on every lap
  sort: {},               // table id -> { by, desc }
  previewSpeedMs: 40,
  replaySpeedMul: 4,
  graphicsQuality: DEFAULT_QUALITY,
  graphics: {},           // parts set apart from that preset, see world/quality.js
  graphicsAuto: true,     // a ride that runs slowly lowers its own sharpness
  trainerDifficulty: 1,   // share of the road gradient sent to a controllable trainer
  autoPause: true,        // stop the clock when a real trainer goes quiet at a standstill
  audio: { enabled: true, volume: 0.5 },
  coach: { who: 'neutral', level: 'key', voice: '', volume: 0.8, guide: true }, // key moments: useful without talking all the time
  dismissedRouteIds: [],  // bundled routes the user deleted; never re-merged
  sync: { auto: false, lastAt: 0 },
  camera: { view: 'chase', mix: null, every: 12, calm: false }, // mix: null = the usual shots; motion settings of the device always make it calm
  map: { view: '', near: false, turn: false, marks: true }, // view: '' = plain on a phone, painted on a desktop
  practiceLook: true,     // practice rides drawn as an unfinished sketch
  courseBar: 'progress',  // what the bar under the map shows: progress, climbDone or effortDone
  weekTarget: { kind: '', hours: 3, metres: 100000 }, // kind: '' off, 'time' or 'distance'
  autoPair: true,         // look for this computer's devices at launch
  coachNote: '',          // the AI coach's latest advice
  picker: { view: 'tiles', length: '', climb: '', time: '', place: '', later: false }, // the route picker and its filters
  traffic: 'some',        // computer riders on ordinary rides: 'off', 'some' or 'busy'
  company: 'some',        // animals and contraptions beside the road: 'off', 'some' or 'often'
  voice: { mode: 'off', online: false }, // 'push', 'junction' or 'always'; online: the reader agreed to speech being sent to the browser's maker
  city: { x: 32, z: -79, surprise: false }, // where the last free ride set out from, and who picks the turns; starts: { id: { x, z } } for the other places
  plan: null,             // the training plan (game/plan.js)
  openAll: false,         // every ornament for the bike, whatever the level
  later: [],              // courses kept for another day
  race: { kind: 'mass', size: 25, who: 'level', laps: 1, draft: true }, // the last choices for a race
  sources: {}             // reading -> slot, where the reader chose one
});

function freshState() {
  return {
    players: [defaultPlayer()],
    activePlayerId: 'player-1',
    riders: [defaultRider()],
    activeRiderId: 'rider-1',
    garage: { bikes: [defaultBike()], activeBikeId: 'default-road' },
    routes: sampleRoutes(),
    activities: [],
    decals: defaultDecalLibrary(),
    customSkyboxes: [],
    workouts: [],             // imported .zwo files (built-ins live in game/workouts.js)
    settings: defaultSettings(),
    deleted: {},              // kind -> [{ ...record, deleted: true, updatedAt }], kept so a deletion syncs and can be undone
    devices: [],              // bikes and sensors this computer has used: { slot, id, name, alias, maker, model, battery, lastSeen }
    feed: [],                 // rides in Garmin and Strava, from shared-activities.json (game/matching.js); stays on this device
    body: [],                 // weigh-ins read from shared-body.json; stays on this device
    stamps: {}                // when each synced setting last changed
  };
}

let store = null;   // the ride database, once open
let onChange = null; // told after a change worth syncing
let state, base;     // filled in at the foot of this file; base = the synced records as last saved

// Convert an old single `avatar` blob into a rider.
function riderFromAvatar(av) {
  const r = defaultRider();
  if (av) {
    r.face.skinTone = av.skinTone || r.face.skinTone;
    r.clothing.jersey.color = av.jerseyColor || r.clothing.jersey.color;
    r.clothing.jersey.accent = av.jerseyAccent || r.clothing.jersey.accent;
    r.clothing.jersey.pattern = av.jerseyPattern || r.clothing.jersey.pattern;
    r.clothing.shorts.color = av.shortsColor || r.clothing.shorts.color;
    r.clothing.helmet.color = av.helmetColor || r.clothing.helmet.color;
    r.body.build = av.build || r.body.build;
    r.mapIconColor = av.mapIconColor || r.mapIconColor;
  }
  return r;
}

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return freshState();
    const parsed = JSON.parse(raw);
    const base = freshState();

    // Migrate v1 (single profile/avatar) -> players/riders.
    const players = parsed.players || [{ ...defaultPlayer(), ...(parsed.profile || {}), id: 'player-1' }];
    const riders = parsed.riders || [riderFromAvatar(parsed.avatar)];

    if (parsed.settings?.units?.distance === 'mi' && !parsed.settings.units.altitude) parsed.settings.units.altitude = 'ft';
    delete parsed.settings?.sync?.driveClientId;
    delete parsed.outdoor; // now part of `feed`
    const oldNote = localStorage.getItem('bmbr-coach-reply'); // the coach's advice, kept apart before schema 5
    if (oldNote && parsed.settings && !parsed.settings.coachNote) parsed.settings.coachNote = oldNote;
    delete parsed.settings?.sessionEndMode; // each course now has a type that decides what its end does
    const loaded = {
      ...base,
      ...parsed,
      players,
      activePlayerId: parsed.activePlayerId || players[0].id,
      riders,
      activeRiderId: parsed.activeRiderId || riders[0].id,
      garage: { ...base.garage, ...parsed.garage },
      routes: parsed.routes || base.routes,
      activities: (parsed.activities || []).map(repairLapDistance),
      decals: parsed.decals && parsed.decals.length ? parsed.decals : base.decals,
      customSkyboxes: parsed.customSkyboxes || [],
      workouts: parsed.workouts || [],
      settings: {
        ...base.settings,
        ...parsed.settings,
        units: { ...base.settings.units, ...(parsed.settings?.units || {}) },
        screens: completeScreens(parsed.settings),
        ghost: { ...base.settings.ghost, ...(parsed.settings?.ghost || {}) },
        audio: { ...base.settings.audio, ...(parsed.settings?.audio || {}) },
        coach: { ...base.settings.coach, ...(parsed.settings?.coach || {}) },
        camera: { ...base.settings.camera, ...(parsed.settings?.camera || {}) },
        map: { ...base.settings.map, ...(parsed.settings?.map || {}) },
        picker: { ...base.settings.picker, ...(parsed.settings?.picker || {}) },
        voice: { ...base.settings.voice, ...(parsed.settings?.voice || {}) },
        city: { ...base.settings.city, ...(parsed.settings?.city || {}) },
        race: { ...base.settings.race, ...(parsed.settings?.race || {}) },
        weekTarget: { ...base.settings.weekTarget, ...(parsed.settings?.weekTarget || {}) },
        sync: { ...base.settings.sync, ...(parsed.settings?.sync || {}) }
      }
    };
    for (const k of ['hud', 'hudAuto', 'hills']) delete loaded.settings[k]; // one layout, before schema 11; now in screens
    // Anything from before change times existed counts as changed long ago, so it
    // beats the untouched defaults of another device.
    const defaults = defaultLists();
    for (const k of KINDS) {
      if (k === 'prefs') { for (const r of prefsOf(loaded)) if (!r.updatedAt && markOld(r, defaults.prefs).updatedAt) loaded.stamps[r.id] = 1; continue; }
      for (const r of listOf(loaded, k)) if (r && !r.updatedAt && markOld(r, defaults[k]).updatedAt) r.updatedAt = 1;
      if (loaded.deleted[k]) loaded.deleted[k] = loaded.deleted[k].map((r) => fade(r)).filter(Boolean);
    }
    return loaded;
  } catch (err) {
    console.warn('Failed to load saved state, starting fresh:', err);
    return freshState();
  }
}

// ---- what syncs, and when it changed ----
// Screens edit records in place and call save(). So save() compares each record
// with how it was last time, stamps what changed, and notes what is gone.
const SYNCED_PREFS = ['rideLaps', 'stopMode', 'ghost', 'trainerDifficulty', 'autoPause', 'audio', 'previewSpeedMs', 'replaySpeedMul', 'coachNote', 'weekTarget', 'company', 'traffic', 'openAll', 'plan'];
const DISMISSED = 'dismissed:';
const prefsOf = (st) => [
  ...SYNCED_PREFS.map((id) => ({ id, value: st.settings[id] })),
  ...st.settings.dismissedRouteIds.map((id) => ({ id: DISMISSED + id, value: true }))
].map((r) => (st.stamps[r.id] ? { ...r, updatedAt: st.stamps[r.id] } : r));
// Bundled routes ship with the app, so they are not part of it.
const listOf = (st, kind) => ({
  bikes: () => st.garage.bikes, routes: () => st.routes.filter((r) => !r.bundled), prefs: () => prefsOf(st)
}[kind] || (() => st[kind]))();
const textOf = ({ updatedAt, ...r }) => JSON.stringify(r);

function snapshot() {
  return Object.fromEntries(KINDS.filter((k) => k !== 'activities').map((k) => [k, new Map(listOf(state, k).map((r) => [r.id, textOf(r)]))]));
}
function stampChanges(now = Date.now()) {
  let changed = false;
  for (const [kind, was] of Object.entries(base)) {
    const here = new Set();
    for (const r of listOf(state, kind)) {
      here.add(r.id);
      const text = textOf(r);
      if (was.get(r.id) === text) continue;
      if (kind === 'prefs') state.stamps[r.id] = now; else r.updatedAt = now;
      state.deleted[kind] = (state.deleted[kind] || []).filter((d) => d.id !== r.id);
      was.set(r.id, text); changed = true;
    }
    for (const [id, text] of was) {
      if (here.has(id)) continue;
      (state.deleted[kind] ||= []).push({ ...JSON.parse(text), deleted: true, updatedAt: now });
      if (kind === 'prefs') delete state.stamps[id];
      was.delete(id); changed = true;
    }
  }
  return changed;
}
export function setOnChange(fn) { onChange = fn; }

// Returns false if the write failed (localStorage stops at about 5 MB). Rides
// are in the database; one stays here only until it has been stored there.
export function save() {
  if (stampChanges()) onChange?.();
  return persist();
}
function persist() {
  const kept = store ? { ...state, activities: state.activities.filter((a) => a.samples) } : state;
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(kept)); return true; }
  catch (err) { console.warn('Failed to persist state:', err); return false; }
}

export function getState() { return state; }
// Back to the defaults for everything except the rides.
// Returns a function that puts everything back.
export function resetState() {
  const old = state, { activities, deleted, devices, body, feed } = state;
  state = { ...freshState(), activities, deleted, devices, body, feed }; save();
  return () => { state = { ...old, activities: state.activities, deleted: state.deleted }; save(); };
}

// ---- the ride database (rideStore.js) ----
// Moves rides out of localStorage the first time, and only lets go of the old
// copy once the database has shown it holds them. If it cannot open, the app
// carries on with localStorage as before and tries again next time.
export async function openRides(opened) {
  try {
    const db = await opened;
    const kept = new Map((await db.all()).map((a) => [a.id, a]));
    const moving = state.activities.filter((a) => a.id && !((kept.get(a.id)?.updatedAt || 0) > (a.updatedAt || 0)));
    if (moving.length) {
      await db.put(moving);
      const ids = new Set(await db.sampleIds());
      for (const a of await db.all()) kept.set(a.id, a);
      if (moving.some((a) => !kept.has(a.id) || (a.samples && !ids.has(a.id)))) throw new Error('rides did not arrive');
    }
    store = db;
    const gone = new Set((state.deleted.activities || []).map((d) => d.id));
    state.activities = byDate([...kept.values()].filter((a) => !gone.has(a.id)));
    const old = (state.deleted.activities || []).filter((d) => Date.now() - d.updatedAt > TRASH_DAYS * DAY).map((d) => d.id);
    if (old.length) { await db.removeSamples(old); await db.removePics?.(old.map((id) => 'ride:' + id)); }
    persist();
    return true;
  } catch (err) { console.warn('Ride database unavailable:', err); return false; }
}
// Rides from the simulator are practice. Older versions saved them, so they go
// to the trash (30 days) unless the reader brought them back. Returns how many.
export function sweepPractice() {
  const list = state.activities.filter((a) => isPractice(a) && !a.kept);
  for (const a of list) deleteActivity(a.id);
  return list.length;
}
// Work out the ideal distance of rides that lack it, a few at a time.
export async function fillIdeal() {
  let done = 0;
  for (const { id } of [...state.activities]) {
    const a = getActivity(id);
    if (!a || a.ideal?.v === IDEAL_V || isPractice(a)) continue;
    const samples = await samplesOf(id); if (!samples) continue;
    const player = activePlayer(), w = weightOn(a, player, state.body);
    const ideal = idealDistance(samples, { weightKg: w.kg, heightCm: a.heightCm || player.heightCm });
    if (!ideal) continue;
    a.ideal = w.est ? { ...ideal, est: true } : ideal;
    await store?.put([a]);
    if (++done % 5 === 0) await new Promise((r) => setTimeout(r)); // let the screen breathe
  }
  if (done) persist();
  return done;
}
// New weigh-ins from the shared file (cloud/sync.js reads it).
export function setFeed(list) { state.feed = list; persist(); }
export const feedMatches = () => matchFeed(state.activities, state.feed);
export function setCoachNote(text) { state.settings.coachNote = text; save(); }
export function setBody(body) {
  if (JSON.stringify(body) === JSON.stringify(state.body)) return;
  state.body = body;
  for (const p of state.players) applyWeighIn(p, body);
  save();
}
export const rideStoreOpen = () => !!store;
const byDate = (list) => list.sort((x, y) => (Date.parse(y.date) || 0) - (Date.parse(x.date) || 0));

// A ride's recording, or null when this device does not have it (yet).
// Pictures of rides ('ride:<id>') and of the reader's own courses ('route:<id>'), kept on this device.
export const picOf = async (key) => { try { return (await store?.pic(key)) || null; } catch { return null; } };
export const setPic = async (key, rec) => { try { await store?.putPic({ ...rec, id: key }); } catch (e) { console.warn('Picture not kept:', e.message); } };
export async function samplesOf(id) {
  const a = getActivity(id);
  if (a?.samples) return a.samples;
  return store ? store.samples(id).catch(() => null) : null;
}
export const recordings = { ids: () => store.sampleIds(), get: (id) => store.samples(id), put: (id, samples) => store.putSamples(id, samples) };

// Erase this app's data from the device. Every app on adervec.github.io shares
// one origin, so never clear the whole store: only keys this app owns go, plus
// its own entry in the portal's install registry. Returns the removed keys.
// The caller reloads afterwards, or the in-memory state would be saved back.
export function eraseLocalKeys(ls = localStorage) {
  const mine = [];
  for (let i = 0; i < ls.length; i++) { const k = ls.key(i); if (/^bmbr[.-]|^maker-sync:[^:]*:bmbr-/.test(k)) mine.push(k); } // the second: what sync last saw, or a wiped device could overwrite the cloud
  mine.forEach((k) => ls.removeItem(k));
  try {
    const reg = JSON.parse(ls.getItem('portal-installed') || '{}');
    if ('BlackMirrorBikeRide' in reg) { delete reg.BlackMirrorBikeRide; ls.setItem('portal-installed', JSON.stringify(reg)); }
  } catch { /* not ours to repair */ }
  return mine;
}

export const STORAGE_LOCATION = `localStorage["${STORAGE_KEY}"] (this browser profile)`;

// ---- players ----
export function activePlayer() {
  return state.players.find((p) => p.id === state.activePlayerId) || state.players[0];
}
export function setActivePlayer(id) { state.activePlayerId = id; save(); }
export function upsertPlayer(p) {
  const i = state.players.findIndex((x) => x.id === p.id);
  if (i >= 0) state.players[i] = p; else state.players.push(p);
  save();
}
export function deletePlayer(id) {
  if (state.players.length <= 1) return;
  state.players = state.players.filter((p) => p.id !== id);
  if (state.activePlayerId === id) state.activePlayerId = state.players[0].id;
  save();
}

// ---- riders ----
export function activeRider() {
  return state.riders.find((r) => r.id === state.activeRiderId) || state.riders[0];
}
export function setActiveRider(id) { state.activeRiderId = id; save(); }
export function upsertRider(r) {
  const i = state.riders.findIndex((x) => x.id === r.id);
  if (i >= 0) state.riders[i] = r; else state.riders.push(r);
  save();
}
export function deleteRider(id) {
  if (state.riders.length <= 1) return;
  state.riders = state.riders.filter((r) => r.id !== id);
  if (state.activeRiderId === id) state.activeRiderId = state.riders[0].id;
  save();
}

// ---- garage ----
export function activeBike() {
  return state.garage.bikes.find((b) => b.id === state.garage.activeBikeId) || state.garage.bikes[0];
}
export function upsertBike(bike) {
  const i = state.garage.bikes.findIndex((b) => b.id === bike.id);
  if (i >= 0) state.garage.bikes[i] = bike; else state.garage.bikes.push(bike);
  save();
}
export function deleteBike(id) {
  if (state.garage.bikes.length <= 1) return;
  state.garage.bikes = state.garage.bikes.filter((b) => b.id !== id);
  if (state.garage.activeBikeId === id) state.garage.activeBikeId = state.garage.bikes[0].id;
  save();
}

// ---- routes ----
export function getRoute(id) {
  const find = (x) => state.routes.find((r) => r.id === x);
  return find(id) || freeRoute(id) || climbRoute(id, find, (route, n, pct) => t('{route}, climb {n} at {pct}%', { route, n, pct }));
}
export function upsertRoute(route) {
  const i = state.routes.findIndex((r) => r.id === route.id);
  if (i >= 0) state.routes[i] = route; else state.routes.push(route);
  save();
}
export function deleteRoute(id) {
  const r = state.routes.find((x) => x.id === id);
  if (r?.bundled && !state.settings.dismissedRouteIds.includes(id)) {
    state.settings.dismissedRouteIds.push(id); // deletion sticks across reloads/redeploys
  }
  state.routes = state.routes.filter((r) => r.id !== id);
  save();
}

export function undeleteRoute(r) {
  state.settings.dismissedRouteIds = state.settings.dismissedRouteIds.filter((id) => id !== r.id);
  upsertRoute(r);
}

// Merge routes shipped in public/routes/ (see routes/bundled.js). Skips ids the
// user already has or has deleted. Returns how many were added.
export function mergeBundledRoutes(routes) {
  let added = 0;
  for (const r of routes) {
    if (!r || !r.id || !Array.isArray(r.segments)) continue;
    const at = state.routes.findIndex((x) => x.id === r.id);
    if (at >= 0) { // a redrawn course replaces the copy that shipped before it, never one of the reader's own
      if (state.routes[at].bundled && (r.version || 1) > (state.routes[at].version || 1)) { state.routes[at] = { ...r, bundled: true }; added++; }
      continue;
    }
    if (state.settings.dismissedRouteIds.includes(r.id)) continue;
    state.routes.push({ ...r, bundled: true });
    added++;
  }
  if (added) save();
  return added;
}

// ---- activities / history / PBs ----
// Resolves true once the ride is safely stored.
export async function addActivity(activity) {
  activity.updatedAt = Date.now();
  globalThis.appFont?.logSession({ kind: 'ride', minutes: (activity.durationS || 600) / 60, id: activity.id }); // the hub's session ledger (standard 25)
  const at = state.activities.findIndex((a) => a.id === activity.id);
  if (at >= 0) state.activities[at] = activity; else state.activities.unshift(activity);
  if (!store) {
    if (state.activities.length > MAX_ACTIVITIES) state.activities.length = MAX_ACTIVITIES;
    return persist();
  }
  try {
    await store.put([activity]);
    const { samples, ...ride } = activity;
    state.activities = state.activities.map((a) => (a === activity ? ride : a));
    onChange?.();
    return true;
  } catch (err) { console.warn('Ride kept outside the database for now:', err); return persist(); }
}
export function deleteActivity(id) {
  const a = getActivity(id); if (!a) return;
  (state.deleted.activities ||= []).push({ ...a, deleted: true, updatedAt: Date.now() });
  state.activities = state.activities.filter((x) => x !== a);
  store?.removeRide(id); // its recording stays until the trash is emptied
  persist(); onChange?.();
}
// Bring back something deleted (Undo).
export function restore(kind, id) {
  const d = (state.deleted[kind] || []).find((x) => x.id === id); if (!d) return;
  state.deleted[kind] = state.deleted[kind].filter((x) => x !== d);
  const { deleted, ...r } = d;
  if (kind === 'activities') {
    r.updatedAt = Date.now(); r.kept = true;
    state.activities = byDate([...state.activities, r]);
    store?.put([r]); persist(); onChange?.();
  } else { listOf(state, kind).push(r); save(); }
}
// The AI ride review sits beside the app's own numbers; null removes it (undo).
export function setActivityReview(id, review) {
  const a = getActivity(id); if (!a) return;
  if (review) a.aiReview = review; else delete a.aiReview;
  touchRide(a);
}
const touchRide = (a) => { a.updatedAt = Date.now(); store?.put([a]); persist(); onChange?.(); };
// A title and description for the Strava activity this ride is (the first) part
// of. Returns what was there before, for undo.
export function setActivityNote(id, note) {
  const a = getActivity(id); if (!a) return null;
  const old = a.note || null;
  if (note) a.note = note; else delete a.note;
  touchRide(a);
  return old;
}
// The reader's answer to "is this ride part of that activity?". `old` puts an
// earlier answer back. Returns the answer before this one.
export function answerMatch(id, ids, yes, old = null) {
  const a = getActivity(id); if (!a) return null;
  const was = { linked: a.linked || [], notLinked: a.notLinked || [] };
  const next = old || {
    linked: [...was.linked.filter((x) => !ids.includes(x)), ...(yes ? ids : [])],
    notLinked: [...was.notLinked.filter((x) => !ids.includes(x)), ...(yes ? [] : ids)]
  };
  Object.assign(a, next);
  touchRide(a);
  return was;
}
export function getActivity(id) { return state.activities.find((a) => a.id === id); }
export function getActivitiesForRoute(routeId, reverse) {
  return state.activities.filter((a) => a.routeId === routeId && (reverse === undefined || a.reverse === !!reverse));
}
export function activityCountForRoute(routeId) { return state.activities.filter((a) => a.routeId === routeId).length; }
// The best full lap of a course as it is today. Times from before it became an
// out and back, or was redrawn, are kept but not compared with it.
export function getPB(routeId, reverse) {
  const r = getRoute(routeId);
  return pbForRoute(state.activities, routeId, reverse, r ? { len: lapLength(r), v: r.version || 1 } : null);
}
// Is this ride the best among rides of its own kind (same lap, same version)?
export const isBestRide = (a) => pbForRoute(state.activities, a.routeId, a.reverse, lapKind(a))?.id === a.id;

// ---- cloud sync (see cloud/sync.js) ----
// The document that follows the reader between devices: records with change
// times, deletions included (cloud/merge.js). Recordings travel separately.
// Units, screen layout, theme and graphics stay on each device on purpose.
export function exportSyncable() {
  const out = { app: 'bmbr', v: 2 };
  for (const k of KINDS) out[k] = [...listOf(state, k), ...(state.deleted[k] || [])];
  out.activities = out.activities.map(({ samples, ...a }) => a);
  return structuredClone(out);
}

// Take in a merged document. It is merged once more with what is here now, since
// the reader may have changed something while the cloud was answering.
export async function importSyncable(doc, mergeRecords = globalThis.appFont.cloud.mergeRecords) {
  const merged = mergeSyncable(exportSyncable(), doc, mergeRecords);
  const live = (k) => merged[k].filter((r) => !r.deleted);
  // Screens may be holding a record they are editing: keep the same object.
  const into = (k) => {
    const old = new Map(listOf(state, k).map((r) => [r.id, r]));
    return live(k).map((r) => { const o = old.get(r.id); if (!o) return r; for (const x of Object.keys(o)) if (!(x in r)) delete o[x]; return Object.assign(o, r); });
  };
  const before = new Map(state.activities.map((a) => [a.id, a]));
  const rides = live('activities').filter((a) => (before.get(a.id)?.updatedAt || 0) !== (a.updatedAt || 0) || !before.has(a.id));
  if (store && rides.length) await store.put(rides);
  const gone = merged.activities.filter((a) => a.deleted && before.has(a.id));
  for (const a of gone) await store?.removeRide(a.id);

  for (const k of ['players', 'riders', 'decals', 'customSkyboxes', 'workouts']) { const list = into(k); if (list.length || !['players', 'riders'].includes(k)) state[k] = list; }
  const bikes = into('bikes'); if (bikes.length) state.garage.bikes = bikes;
  const bundled = state.routes.filter((r) => r.bundled);
  state.routes = [...bundled, ...into('routes').filter((r) => !bundled.some((b) => b.id === r.id))];
  const took = new Set(rides.map((a) => a.id)), lost = new Set(gone.map((a) => a.id)), now = new Set(state.activities.map((a) => a.id));
  state.activities = byDate([...state.activities.filter((a) => !lost.has(a.id)).map((a) => (took.has(a.id) ? { ...rides.find((r) => r.id === a.id), ...(a.samples && { samples: a.samples }) } : a)), ...rides.filter((a) => !now.has(a.id))]);
  const prefs = live('prefs');
  for (const { id, value, updatedAt } of prefs) {
    if (updatedAt) state.stamps[id] = updatedAt;
    if (!SYNCED_PREFS.includes(id) || value === undefined) continue;
    const cur = state.settings[id];
    if (cur && value && typeof cur === 'object' && typeof value === 'object') Object.assign(cur, value); else state.settings[id] = value;
  }
  state.settings.dismissedRouteIds = prefs.filter((r) => r.id.startsWith(DISMISSED)).map((r) => r.id.slice(DISMISSED.length));
  state.routes = state.routes.filter((r) => !r.bundled || !state.settings.dismissedRouteIds.includes(r.id));
  for (const k of KINDS) state.deleted[k] = merged[k].filter((r) => r.deleted);

  // Active selections are device-local; make sure they still point at something.
  if (!state.players.some((p) => p.id === state.activePlayerId)) state.activePlayerId = state.players[0].id;
  if (!state.riders.some((r) => r.id === state.activeRiderId)) state.activeRiderId = state.riders[0].id;
  if (!state.garage.bikes.some((b) => b.id === state.garage.activeBikeId)) state.garage.activeBikeId = state.garage.bikes[0].id;
  base = snapshot();
  return persist();
}

// The cloud file of older versions, recordings inside. Returns whether it had anything.
export async function importV1(doc, mergeRecords) {
  const known = new Set([...state.activities, ...(state.deleted.activities || [])].map((a) => a.id));
  const rides = (Array.isArray(doc.activities) ? doc.activities : []).filter((a) => a?.id && !known.has(a.id)).map(repairLapDistance);
  if (store) await store.put(rides.filter((a) => Array.isArray(a.samples)));
  const up = upgradeV1({ ...doc, activities: rides.map(({ samples, ...a }) => a) }, defaultLists());
  await importSyncable(up, mergeRecords);
  return true;
}
const defaultLists = () => { const f = freshState(); return Object.fromEntries(KINDS.map((k) => [k, listOf(f, k)])); };

// ---- decals ----
export function addDecal(decal) { state.decals.push(decal); save(); }
export function deleteDecal(id) {
  const d = state.decals.find((x) => x.id === id);
  if (!d || d.removable === false) return;
  state.decals = state.decals.filter((x) => x.id !== id);
  save();
}

// ---- workouts (imported .zwo; built-ins are code) ----
export function getWorkout(id) {
  const w = BUILTIN_WORKOUTS.find((x) => x.id === id);
  if (w) return { ...w, name: w.minutes ? t('{name}, {n} min', { name: t(w.name), n: w.minutes }) : t(w.name), description: t(w.description) };
  return state.workouts.find((x) => x.id === id) || null;
}
export function addWorkout(w) { state.workouts.push(w); save(); return w; }
export function deleteWorkout(id) { state.workouts = state.workouts.filter((w) => w.id !== id); save(); }

// ---- custom skyboxes ----
export function addCustomSkybox(sky) { state.customSkyboxes.push(sky); save(); }
export function deleteCustomSkybox(id) { state.customSkyboxes = state.customSkyboxes.filter((s) => s.id !== id); save(); }

// ---- devices this computer knows (never synced: another computer has its own) ----
// Returns the reader's own name for it, if any.
export function rememberDevice(info) {
  const d = state.devices.find((x) => x.slot === info.slot && (x.id === info.id || x.name === info.name));
  const seen = { ...info, lastSeen: Date.now() };
  if (d) Object.assign(d, seen); else state.devices.push(seen);
  persist();
  return d?.alias || null;
}
export function renameDevice(d, alias) { d.alias = alias || undefined; persist(); }
export function forgetDevice(d) { state.devices = state.devices.filter((x) => x !== d); persist(); return () => { state.devices.push(d); persist(); }; }

state = load();
base = snapshot();
