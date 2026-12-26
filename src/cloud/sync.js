// Keeps this device and the reader's own cloud in step, through the house door
// (appFont.cloud in font.js: sign-in, files, safe merging). Nothing here talks
// to a vendor.
//
//   bmbr-doc.json        everything but recordings, merged record by record
//   bmbr-ride-<id>.json  one ride's recording; written once, never changed
//   bmbr-sync.json       the file older versions kept. Read, never written, so
//                        a device still on an old version loses nothing.
import { getState, save, exportSyncable, importSyncable, setBody, setFeed, importV1, rideStoreOpen, recordings, setOnChange, picOf, setPic } from '../state.js';
import { mergeSyncable, DAY, TRASH_DAYS } from './merge.js';
import { parseFeed } from '../game/matching.js';
import { parseBody } from '../profile/body.js';

const DOC = 'bmbr-doc.json', V1 = 'bmbr-sync.json', RIDE = 'bmbr-ride-';
const cloud = () => globalThis.appFont?.cloud || null;
const cfg = () => getState().settings.sync;

export const syncAvailable = () => !!cloud() && rideStoreOpen();
export const isSignedIn = () => !!cloud()?.signedIn();
export const cloudLabel = () => cloud()?.label() || '';
export const lastSync = () => cfg().lastAt || 0;

export async function signIn() {
  await cloud().signIn();
  cfg().auto = true; save();
  return syncNow();
}
export function signOut() { cloud()?.signOut(); }

let running = null, again = false;
export function syncNow() {
  if (running) { again = true; return running; }
  running = run().finally(() => { running = null; if (again) { again = false; autoSync(); } });
  return running;
}

async function run() {
  const c = cloud(), got = { pulled: false, rides: 0 };
  const old = await c.stat(V1);
  if (old && old.version !== cfg().v1) {
    const doc = globalThis.appFont.parseJSON(await c.read(V1));
    await c.whenFree();
    if (doc?.app === 'bmbr' && await importV1(doc, c.mergeRecords)) got.pulled = true;
    cfg().v1 = old.version; save();
  }
  // A browser can drop the ride database and keep the settings. Then this device
  // holds fewer rides than it last synced (deleted ones still count), and must
  // read the cloud first instead of uploading the shorter list over it.
  if (exportSyncable().activities.length < (cfg().rides || 0)) forgetSeen();
  const r = await c.syncDoc(DOC, {
    load: () => exportSyncable(),
    save: (doc) => importSyncable(doc),
    merge: (a, b) => (b?.app === 'bmbr' ? mergeDocs(a, b, c.mergeRecords) : a)
  });
  got.pulled ||= r.pulled;
  await syncRecordings(c);
  await readShared(c);
  cfg().lastAt = Date.now(); cfg().rides = exportSyncable().activities.length;
  save();
  got.rides = getState().activities.length;
  if (got.pulled) globalThis.dispatchEvent?.(new Event('bmbr-pulled'));
  return got;
}
const mergeDocs = (a, b, mergeRecords) => mergeSyncable(a, b, mergeRecords);

async function readShared(c) {
  try {
    const text = await c.read('shared-body.json');
    const days = text ? parseBody(globalThis.appFont.parseJSON(text)) : [];
    await c.whenFree();
    if (days.length) setBody(days);
  } catch (e) { console.warn('Weigh-ins not read:', e.message); }
  try {
    const text = await c.read('shared-activities.json');
    const rides = text ? parseFeed(globalThis.appFont.parseJSON(text)) : [];
    await c.whenFree();
    if (rides.length) setFeed(rides);
  } catch (e) { console.warn('Garmin and Strava rides not read:', e.message); }
}

// Only the chosen thumbnail travels, with the recording. What comes back is checked: a picture, and small.
const ridePicture = (rec) => { const p = rec?.pics?.[rec.pick || 0]; return p ? { img: p.img, sig: p.sig } : undefined; };
export const cleanPicture = (p) => (typeof p?.img === 'string' && p.img.length < 300000 && /^data:image\/(webp|jpeg);base64,[A-Za-z0-9+/=]+$/.test(p.img) ? { img: p.img, sig: Array.isArray(p.sig) ? p.sig.slice(0, 36).map(Number) : [] } : null);

function forgetSeen() {
  const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i));
  for (const k of keys) if (k?.startsWith('maker-sync:') && k.endsWith(':' + DOC)) localStorage.removeItem(k);
}

// Recordings go up and down one ride at a time, newest first, and wait while
// the reader rides. One that fails is simply tried again next time.
async function syncRecordings(c) {
  const there = new Set((await c.list(RIDE)).map((f) => f.name.slice(RIDE.length, -5)));
  const here = new Set(await recordings.ids());
  for (const { id } of getState().activities) {
    if (there.has(id) === here.has(id)) continue;
    await c.whenFree();
    try {
      if (here.has(id)) await c.write(RIDE + id + '.json', JSON.stringify({ id, samples: await recordings.get(id), pic: ridePicture(await picOf('ride:' + id)) }));
      else {
        const doc = globalThis.appFont.parseJSON(await c.read(RIDE + id + '.json'));
        if (doc?.id === id && Array.isArray(doc.samples)) { await recordings.put(id, doc.samples); if (cleanPicture(doc.pic)) await setPic('ride:' + id, { pics: [cleanPicture(doc.pic)], pick: 0 }); }
      }
    } catch (e) { console.warn('Recording not synced:', id, e.message); }
  }
  // a ride deleted more than a month ago takes its recording with it
  for (const d of getState().deleted.activities || []) {
    if (there.has(d.id) && Date.now() - d.updatedAt > TRASH_DAYS * DAY) await c.remove(RIDE + d.id + '.json').catch(() => {});
  }
}

// Start-up, coming back to the app, after a change: never prompts, never throws.
export async function autoSync() {
  if (!cfg().auto || !syncAvailable() || globalThis.navigator?.onLine === false) return null;
  try {
    if (!isSignedIn()) await cloud().signIn({ silent: true });
    return await syncNow();
  } catch (e) { console.warn('Sync skipped:', e.message); return null; }
}

export function startAutoSync() {
  let timer = 0, last = 0;
  const soon = (ms) => { clearTimeout(timer); timer = setTimeout(() => { last = Date.now(); autoSync(); }, ms); };
  setOnChange(() => soon(4000));
  addEventListener('online', () => soon(500));
  const back = () => { if (document.visibilityState === 'visible' && Date.now() - last > 60000) soon(300); };
  addEventListener('focus', back);
  document.addEventListener('visibilitychange', back);
  soon(0);
}
