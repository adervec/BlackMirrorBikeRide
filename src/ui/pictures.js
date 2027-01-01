// Pictures of courses and rides: made on the device after a ride or for the
// reader's own courses; the built-in courses come with theirs (scripts/make-pictures.mjs).
import { el, div, btn, toast } from './dom.js';
import { getState, samplesOf, picOf, setPic, activePlayer, activeRider, activeBike, getRoute } from '../state.js';
import { defaultRider } from '../profile/customize.js';
import { defaultBike } from '../profile/garage.js';
import { resolveSkybox } from '../routes/skyboxes.js';
import { outline } from '../routes/course.js';
import { buildProfile } from '../routes/virtualRoute.js';
import { loadCity, pathProfile } from '../routes/city.js';
import { bestPictures, courseMoments, sightMoments, rideMoments, pictureUrl } from '../world/photo.js';
import { t } from '../i18n.js';

const BASE = import.meta.env?.BASE_URL || '/';
let shipped = null; // { routeId: { n, sig } }
const builtIn = () => (shipped ||= fetch(BASE + 'pictures/index.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({})));

// The route from above with its hills under it: what a tile shows until a picture is there.
export function routeShape(route, cls = 'route-shape') {
  const { line, hills } = outline(route), xs = line.map((p) => p[0]), zs = line.map((p) => p[1]), x0 = Math.min(...xs), z0 = Math.min(...zs), w = Math.max(1, Math.max(...xs) - x0), h = Math.max(1, Math.max(...zs) - z0), k = Math.min(56 / w, 34 / h), NS = 'http://www.w3.org/2000/svg';
  const lo = Math.min(...hills), up = Math.max(40, Math.max(...hills) - lo), path = (d, c) => { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); p.setAttribute('class', c); return p; };
  const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 64 56'); svg.setAttribute('class', cls); svg.setAttribute('aria-hidden', 'true');
  svg.append(path(line.map(([x, z, afresh], i) => `${i && !afresh ? 'L' : 'M'}${(4 + (x - x0) * k + (56 - w * k) / 2).toFixed(1)} ${(4 + (z - z0) * k + (34 - h * k) / 2).toFixed(1)}`).join(''), 'shape-line'),
    path('M4 54L' + hills.map((y, i) => `${(4 + (i / Math.max(1, hills.length - 1)) * 56).toFixed(1)} ${(53 - ((y - lo) / up) * 11).toFixed(1)}`).join('L') + 'L60 54Z', 'shape-hills'));
  return svg;
}

const image = (src, alt = '') => el('img', { src, alt, loading: 'lazy', decoding: 'async', width: 640, height: 360 });
// Every picture of a course: [src]. The reader's own choice comes first.
export async function coursePictures(route) {
  const own = await picOf('route:' + route.id); if (own?.pics?.length && (own.own || own.v === (route.version || 1))) return own.pics.map((p) => p.img);
  const b = (await builtIn())[route.climbOf || route.id]; return b ? Array.from({ length: b.n }, (_, i) => `${BASE}pictures/${route.climbOf || route.id}${i ? '-' + (i + 1) : ''}.webp`) : [];
}
export function courseImage(route) {
  const box = div({ class: 'pic' }, [routeShape(route)]);
  coursePictures(route).then(([src]) => { if (src) { const i = image(src); i.onload = () => box.classList.add('has'); i.onerror = () => i.remove(); box.prepend(i); } });
  return box;
}
// A ride's picture; until it has one, its course's.
export function rideImage(a) {
  const route = getRoute(a.routeId), box = div({ class: 'pic', 'data-ride': a.id }, route ? [routeShape(route)] : []);
  picOf('ride:' + a.id).then(async (rec) => { const src = rec?.pics?.[rec.pick || 0]?.img || (route && (await coursePictures(route))[0]); if (src) { box.classList.add('has'); box.prepend(image(src)); } });
  return box;
}

// ---- making them ----
// A world of its own, off the screen, for as long as `use` needs it.
async function inWorld(route, { quality = null, plain = false, samples = null }, use) {
  if (route.city) await loadCity(route.city);
  await (await import('../world/body.js')).loadBody().catch((e) => console.warn(e.message));
  const [{ WorldScene }, s] = [await import('../world/scene.js'), getState()], was = [s.settings.graphicsQuality, s.settings.graphics];
  const host = div({ style: { position: 'fixed', left: '-9999px', width: '640px', height: '360px' } }); document.body.append(host);
  if (quality) Object.assign(s.settings, { graphicsQuality: quality, graphics: {} });
  const world = new WorldScene(host); [s.settings.graphicsQuality, s.settings.graphics] = was;
  try {
    const profile = samples?.[0]?.path ? pathProfile(samples[0].path) : buildProfile(route);
    world.build(profile, route, plain ? { rider: defaultRider(), bike: defaultBike(), player: null, decals: [], skyboxDef: resolveSkybox(route.skybox, s.customSkyboxes) } : { rider: activeRider(), bike: activeBike(), player: activePlayer(), decals: s.decals, skyboxDef: resolveSkybox(route.skybox, s.customSkyboxes) });
    return await use(world);
  } finally { world.dispose(); host.remove(); }
}
export const drawCourse = (route, { past = [], ...how } = {}) => inWorld(route, how, (world) => bestPictures(world, [...courseMoments(world.profile), ...sightMoments(world, world.island?.sights || (world.city && !world.city.made ? world.city.raw.sights : []))], { past, key: route.id }));

// One picture after another, only while the screen is still open and nothing is being touched.
// next() gives a job (a function to run) or null when all is done.
// A screen left behind stops within half a second, and then the next one's turn comes.
let turn = Promise.resolve();
const whenIdle = (hash, next) => (turn = turn.then(() => idleWork(hash, next)).catch((e) => console.warn('Pictures stopped:', e.message)));
async function idleWork(hash, next) {
  let touched = Date.now(); const touch = () => { touched = Date.now(); }; for (const e of ['pointerdown', 'keydown', 'wheel', 'touchmove']) addEventListener(e, touch, { passive: true });
  try {
    for (let job; (job = await next());) {
      while (Date.now() - touched < 2500 || document.hidden) { if (!location.hash.startsWith(hash)) return; await new Promise((ok) => setTimeout(ok, 500)); }
      if (!location.hash.startsWith(hash)) return;
      await job();
    }
  } finally { for (const e of ['pointerdown', 'keydown', 'wheel', 'touchmove']) removeEventListener(e, touch); }
}

export function fillCoursePictures(done) {
  const left = getState().routes.filter((x) => !x.bundled);
  return whenIdle('#/routes', async () => {
    for (let r; (r = left.shift());) {
      const have = await picOf('route:' + r.id); if (have && (have.own || have.v === (r.version || 1))) continue;
      return async () => { const pics = await drawCourse(r).catch((e) => (console.warn('No picture:', e.message), [])); await setPic('route:' + r.id, { pics, pick: 0, v: r.version || 1 }); if (pics.length) done(r); };
    }
    return null;
  });
}
// Rides without a picture of their own (from before, or when the app closed too soon): the newest few.
export function fillRidePictures(done, most = 12) {
  const left = getState().activities.filter((a) => getRoute(a.routeId)).sort((a, b) => Date.parse(b.date) - Date.parse(a.date)).slice(0, most);
  return whenIdle('#/history', async () => {
    for (let a; (a = left.shift());) {
      if (await picOf('ride:' + a.id)) continue; const samples = await samplesOf(a.id); if (!samples) continue;
      return async () => { const rec = await inWorld(getRoute(a.routeId), { samples }, (world) => pickRidePictures(world, a, samples)).catch((e) => (console.warn('No picture:', e.message), null)); if (rec) done(a); else await setPic('ride:' + a.id, { pics: [], pick: 0 }); };
    }
    return null;
  });
}

// After a ride: choose and keep four pictures. Never replaces the reader's own.
export async function pickRidePictures(world, act, samples, alive) {
  const have = await picOf('ride:' + act.id); if (have?.pics?.length > 1 || have?.own) return have;
  const past = (await Promise.all(getState().activities.filter((a) => a.id !== act.id).slice(0, 4).map((a) => picOf('ride:' + a.id)))).map((r) => r?.pics?.[r.pick || 0]?.sig).filter(Boolean);
  const moments = rideMoments(act, samples, world.profile); if (!moments.length) return have;
  const pics = await (world.met = act.met || null, bestPictures(world, moments, { past, alive, key: act.id })); if (!pics.length) return have;
  const rec = { pics, pick: 0 }; await setPic('ride:' + act.id, rec); return rec;
}

// The four on offer, for the summary: tap one to make it the ride's picture.
export function pictureChoice(act, rec) {
  const big = el('img', { class: 'ride-pic', alt: t('Picture of this ride'), src: rec.pics[rec.pick || 0].img, width: 640, height: 360 });
  const row = div({ class: 'pic-row' }); let pick = rec.pick || 0;
  const draw = () => row.replaceChildren(...rec.pics.map((p, i) => el('button', { type: 'button', class: 'pic-pick' + (i === pick ? ' on' : ''), 'aria-pressed': String(i === pick), 'aria-label': t('Use picture {n}', { n: i + 1 }), onclick: () => { pick = i; big.src = p.img; draw(); setPic('ride:' + act.id, { ...rec, pick, own: true }); } }, el('img', { src: p.img, alt: '' }))));
  // or a photo of your own
  const file = el('input', { type: 'file', accept: 'image/*', style: { display: 'none' }, onchange: async () => {
    try { const bmp = await createImageBitmap(file.files[0]); await useAsRidePicture(act, bmp); big.src = (await picOf('ride:' + act.id)).pics[0].img; row.remove(); } catch { toast(t('This file could not be read as a picture.')); }
  } });
  draw(); return div({ class: 'pic-choice' }, [big, rec.pics.length > 1 ? row : null, btn(t('Use a photo of your own'), () => file.click(), 'btn ghost small'), file]);
}
// The middle of any picture, as a thumbnail.
function small(p) { const c = document.createElement('canvas'), k = Math.max(640 / p.width, 360 / p.height); c.width = 640; c.height = 360; c.getContext('2d').drawImage(p, (640 - p.width * k) / 2, (360 - p.height * k) / 2, p.width * k, p.height * k); return c; }
export async function useAsRidePicture(act, canvas) {
  const rec = await picOf('ride:' + act.id), pics = [{ img: pictureUrl(small(canvas), 0.75), sig: [] }, ...(rec?.pics || [])].slice(0, 5);
  await setPic('ride:' + act.id, { pics, pick: 0, own: true });
}
export const useAsCoursePicture = async (route, canvas) => { const img = pictureUrl(small(canvas), 0.75), rec = await picOf('route:' + route.id), rest = rec?.pics?.length ? rec.pics : (await coursePictures(route)).map((src) => ({ img: src })); await setPic('route:' + route.id, { pics: [{ img, sig: [] }, ...rest].slice(0, 4), own: true, v: route.version || 1 }); };
