import './style.css';
import { Router, fromHash } from './ui/router.js';
import { houseKeys } from './ui/keys.js';
import { migrateTheme } from './ui/themes.js';
import { toast } from './ui/dom.js';
import { getState, getRoute, getActivity, save, mergeBundledRoutes, addActivity, openRides } from './state.js';
import { openRideStore } from './rideStore.js';
import { loadBundledRoutes } from './routes/bundled.js';
import * as state from './state.js';
import { loadBody } from './world/body.js';
import { sensors } from './sensors/sensorManager.js';
import { renderDevices } from './ui/devices.js';
import * as sync from './cloud/sync.js';
import { startCowork } from './cloud/cowork.js';
import { createActivity } from './game/activity.js';
import { formatTime } from './game/units.js';
import { renderMenu } from './ui/menuScreen.js';
import { renderForm } from './ui/trainingUi.js';
import { renderRoutes, renderCourse } from './ui/routesScreen.js';
import { renderCity } from './ui/cityUi.js';
import { renderPlan } from './ui/planScreen.js';
import { renderAwards } from './ui/awardsScreen.js';
import { renderCompany } from './ui/companyScreen.js';
import { renderVirtualBuilder } from './ui/builderScreen.js';
import { renderGpxImport } from './ui/gpxScreen.js';
import { renderGarage } from './ui/garageScreen.js';
import { renderSettings } from './ui/settingsScreen.js';
import { renderHistory } from './ui/historyScreen.js';
import { renderSkyboxes } from './ui/skyboxScreen.js';
import { renderWorkouts, renderWorkoutEdit } from './ui/workoutsScreen.js';
import { renderRide, AUTOSAVE_KEY } from './ui/rideScreen.js';
import { i18nReady, t } from './i18n.js';

if (migrateTheme(getState().settings.theme, window.appFont)) { delete getState().settings.theme; save(); }

const app = document.getElementById('app');
const router = new Router(app);

router
  .register('menu', renderMenu)
  .register('routes', renderRoutes)
  .register('course', renderCourse)
  .register('city', renderCity)
  .register('company', renderCompany)
  .register('awards', renderAwards)
  .register('plan', renderPlan)
  .register('form', renderForm)
  .register('builder', renderVirtualBuilder)
  .register('real', renderGpxImport)
  .register('garage', renderGarage)
  .register('settings', renderSettings)
  .register('devices', renderDevices)
  .register('history', renderHistory)
  .register('skyboxes', renderSkyboxes)
  .register('workouts', renderWorkouts)
  .register('workoutEdit', renderWorkoutEdit)
  .register('ride', renderRide);

const ridesOpen = openRides(openRideStore());
loadBody().catch(() => {}); // on its way while the first screen is read; asked for again where it is needed
await Promise.all([i18nReady(), Promise.race([ridesOpen, new Promise((r) => setTimeout(r, 1500))])]); // rides first, but never hang on them; and draw the first screen in the reader's language
{ // the address says where to start: a reload, a link or a home-screen shortcut
  const { name, params } = fromHash(location.hash), last = getState().activities.find((a) => getRoute(a.routeId));
  if (name === 'again' && last) { router.go('menu'); router.go('ride', { routeId: last.routeId, reverse: last.reverse }); }
  else router.go(router.routes[name] && name !== 'ride' ? name : 'menu', params);
}
houseKeys(router);

// A ride snapshot left behind means the last session never got to finish
// (crash, killed tab, dead battery). Land it in History rather than lose it.
try {
  const raw = localStorage.getItem(AUTOSAVE_KEY);
  if (raw) {
    let snap = null;
    try { snap = JSON.parse(raw); } catch { /* cut off mid-write */ }
    await ridesOpen;
    if (snap?.samples?.length > 5 && !/^Simulator/.test(snap.source || '') && !(snap.id && getActivity(snap.id))) {
      const act = createActivity({ ...snap, route: { id: snap.routeId, name: snap.routeName, version: snap.routeV } });
      act.date = new Date(snap.savedAt || Date.now()).toISOString();
      await addActivity(act);
      toast(t('Recovered an unfinished ride on {route} ({time}) into History.', { route: snap.routeName, time: formatTime(snap.summary?.time || 0) }));
      if (router.current === 'menu') router.go('menu');
    }
    localStorage.removeItem(AUTOSAVE_KEY);
  }
} catch { /* nothing usable */ }

// Merge routes shipped with the app (public/routes/). Refresh passive screens
// only — never re-render mid-ride.
loadBundledRoutes().then((routes) => {
  if (mergeBundledRoutes(routes) && ['menu', 'routes'].includes(router.current)) router.go(router.current);
});

// Keep in step with the reader's other devices (never prompts). A screen that
// only shows things is drawn again when something new arrived.
const refresh = () => { if (['menu', 'routes', 'history'].includes(router.current)) router.go(router.current, router.params); };
addEventListener('bmbr-pulled', () => { refresh(); state.fillIdeal(); });
addEventListener('bmbr-cowork', () => { if (router.current === 'history') refresh(); });
ridesOpen.then((ok) => {
  if (!ok) toast(t('Your ride database could not be opened. New rides are still saved, but older ones may be missing until you reload.'), 12000);
  else {
    const n = state.sweepPractice();
    if (n) toast(t.n('{n} practice ride moved out of History. You can bring it back for 30 days.', '{n} practice rides moved out of History. You can bring them back for 30 days.', n), 12000);
    refresh(); sync.startAutoSync();
    setTimeout(async () => { if (await state.fillIdeal() && router.current === 'history') refresh(); }, 1500);
  }
  if (navigator.onLine !== false) startCowork(); // its schedule runs while the app is open
});

// Service worker: makes the app installable and usable offline. Production only,
// so dev never serves a stale bundle from cache.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {});
  });
}

// The home-screen install is recorded by font.js (portal-installed) for every app.

// Expose for quick debugging in the console.
// Bikes and sensors: remember what connects, and look for it at launch.
sensors.prefer = getState().settings.sources;
sensors.onRemember = state.rememberDevice;
if (getState().settings.autoPair) sensors.autoConnect(getState().devices);

window.__bmbr = { router, state, sync, sensors }; // sync-recipe.mjs drives the two-device test through this
