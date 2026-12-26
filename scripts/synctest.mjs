// Two pretend devices sharing a pretend cloud, plus moving old rides into the
// database. This is what stands between two devices and a lost ride.
// Run: node scripts/synctest.mjs
let fails = 0;
const assert = (cond, msg) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${msg}`); if (!cond) fails++; };
const DAY = 86400000;

// The rule of appFont.cloud.mergeRecords (font.js, not in this repo): the latest
// change wins, ties are settled the same way on both sides.
const mergeRecords = (a, b) => {
  const out = new Map();
  for (const r of [...b, ...a]) {
    const o = out.get(r.id), d = o ? (r.updatedAt || 0) - (o.updatedAt || 0) : 1;
    if (d > 0 || (d === 0 && JSON.stringify(r) > JSON.stringify(o))) out.set(r.id, r);
  }
  return [...out.values()];
};
const memStore = () => {
  const rides = new Map(), samples = new Map();
  return { all: async () => structuredClone([...rides.values()]), samples: async (id) => samples.get(id) || null, sampleIds: async () => [...samples.keys()],
    put: async (list) => list.forEach(({ samples: s, ...r }) => { rides.set(r.id, structuredClone(r)); if (s) samples.set(r.id, s); }),
    putSamples: async (id, s) => { samples.set(id, s); }, removeRide: async (id) => { rides.delete(id); }, removeSamples: async (ids) => ids.forEach((id) => samples.delete(id)) };
};
let devices = 0;
async function device(saved = null, store = memStore()) {
  const data = new Map(saved ? [['bmbr.state.v1', JSON.stringify(saved)]] : []);
  const ls = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), removeItem: (k) => data.delete(k) };
  const on = () => { globalThis.localStorage = ls; };
  on();
  const m = await import(`../src/state.js?device=${devices++}`); // each device gets its own copy of the app's state
  const d = { m, store, disk: () => JSON.parse(data.get('bmbr.state.v1')), do: async (f) => { on(); return f(m, m.getState()); } };
  d.opened = await d.do(() => m.openRides(store));
  return d;
}
let cloud = null;
const sync = (d) => d.do(async (m) => { // what syncDoc does
  if (cloud) await m.importSyncable(structuredClone(cloud), mergeRecords);
  cloud = JSON.parse(JSON.stringify(m.exportSyncable()));
});
const tick = () => new Promise((r) => setTimeout(r, 3)); // so change times differ
const ride = (id, daysAgo = 1, o = {}) => ({ id, routeId: 'r1', routeName: 'Test', reverse: false, date: new Date(Date.now() - daysAgo * DAY).toISOString(), durationS: 600, distanceM: 5000, total: 5000, lapTimeS: 600, samples: [{ t: 0, d: 0, p: 150 }, { t: 300, d: 2500, p: 150 }, { t: 600, d: 5000, p: 150 }], ...o });

// ---- old rides move into the database ----
{
  const old = { activities: Array.from({ length: 200 }, (_, i) => ride('a' + i, i)), settings: { units: { distance: 'mi' } }, players: [{ id: 'player-1', name: 'Me', weightKg: 81 }] };
  const d = await device(old);
  assert(d.opened && d.m.getState().activities.length === 200 && !d.m.getState().activities[0].samples, 'all 200 old rides are in the database, the list without their recordings');
  assert((await d.do((m) => m.samplesOf('a199'))).length === 3, 'every recording can be read back');
  assert(d.disk().activities.length === 0, 'and the old copy is let go');
  await d.do((m) => m.addActivity(ride('new', 0)));
  assert(d.m.getState().activities.length === 201 && (await d.store.all()).length === 201, 'the 201st ride no longer pushes out the oldest');
  assert(d.m.getState().settings.units.altitude === 'ft', 'readers in miles see climbs in feet');

  const bad = memStore(); bad.sampleIds = async () => [];
  const e = await device(old, bad);
  assert(!e.opened && e.m.getState().activities.length === 200 && e.m.getState().activities[0].samples, 'if a recording did not arrive, nothing is removed from the old place');
  const f = await device(null, { then: (_, no) => no(new Error('blocked')) });
  await f.do((m) => m.addActivity(ride('x', 0)));
  assert(!f.opened && f.disk().activities[0].samples.length === 3, 'with no database a new ride is still saved');
  const again = await device(f.disk());
  assert(again.opened && (await again.store.all()).length === 1 && again.disk().activities.length === 0, 'and moves in once the database opens');
  await d.do((m) => m.resetState());
  assert(d.m.getState().activities.length === 201, 'resetting the settings keeps every ride');
}

// ---- practice rides leave History ----
{
  const d = await device({ activities: [ride('real', 1, { source: 'Bike' }), ride('sim', 2, { source: 'Simulator (manual)' }), ride('old', 3)] });
  const ids = () => d.m.getState().activities.map((a) => a.id).join();
  assert(await d.do((m) => m.sweepPractice()) === 1 && ids() === 'real,old', 'simulator rides go to the trash; rides with no known source stay');
  await d.do((m) => m.restore('activities', 'sim'));
  assert(await d.do((m) => m.sweepPractice()) === 0 && ids() === 'real,sim,old' && !d.m.isBestRide(d.m.getState().activities[1]), 'one you bring back stays, but is never a best time');
  await d.do((m) => m.setBody([{ date: '2020-01-01', kg: 70 }]));
  assert(d.m.getState().players[0].weightKg === 75, 'a weigh-in changes nobody who is not marked as you');
  assert(await d.do((m) => m.fillIdeal()) === 2 && d.m.getState().activities[0].ideal.est && (await d.store.all()).find((a) => a.id === 'old').ideal.mid > 0, 'older rides get an ideal distance, marked as an estimate');
}

// ---- two devices ----
{
  const phone = await device(), desk = await device({ players: [{ id: 'player-1', name: 'Me', weightKg: 81 }], garage: { bikes: [{ id: 'default-road', name: 'Mine' }], activeBikeId: 'default-road' } });
  await sync(phone); await sync(desk); await sync(phone);
  assert(phone.m.getState().players[0].weightKg === 81 && phone.m.getState().garage.bikes[0].name === 'Mine', 'your own details win over the untouched defaults of a new device');

  await phone.do((m) => m.addActivity(ride('p')));
  await desk.do((m) => m.addActivity(ride('d', 2)));
  await sync(phone); await sync(desk); await sync(phone);
  assert([phone, desk].every((x) => x.m.getState().activities.map((a) => a.id).join() === 'p,d'), 'rides from both devices are on both, newest first');
  assert(!JSON.stringify(cloud).includes('samples'), 'recordings stay out of the shared document');

  await tick(); await desk.do((m, s) => { s.garage.bikes[0].name = 'Faster'; m.save(); });
  await tick(); await phone.do((m, s) => { s.players[0].ftpW = 250; s.settings.rideLaps = 5; m.save(); });
  await sync(desk); await sync(phone); await sync(desk);
  assert([phone, desk].every((x) => x.m.getState().garage.bikes[0].name === 'Faster' && x.m.getState().players[0].ftpW === 250 && x.m.getState().settings.rideLaps === 5), 'an edit on either device reaches the other, settings too');

  const held = desk.m.getState().garage.bikes[0];
  await tick(); await phone.do((m, s) => { s.garage.bikes[0].name = 'Fastest'; m.save(); });
  await sync(phone); await sync(desk);
  assert(held.name === 'Fastest' && desk.m.getState().garage.bikes[0] === held, 'a screen that is editing a bike keeps hold of the same one');

  await tick(); await phone.do((m) => { m.deleteActivity('d'); m.addWorkout({ id: 'w1', name: 'W' }); });
  await sync(phone); await sync(desk); await sync(phone);
  assert([phone, desk].every((x) => x.m.getState().activities.map((a) => a.id).join() === 'p'), 'a deleted ride is gone everywhere and stays gone');
  assert(desk.m.getState().workouts[0]?.id === 'w1', 'imported workouts sync');
  await tick(); await desk.do((m) => m.restore('activities', 'd'));
  await sync(desk); await sync(phone);
  assert(phone.m.getState().activities.map((a) => a.id).join() === 'p,d' && (await desk.do((m) => m.samplesOf('d'))).length === 3, 'Undo brings it back on both, recording and all');

  await tick(); await desk.do((m, s) => { s.routes.push({ id: 'b1', bundled: true, segments: [] }); m.save(); m.deleteRoute('b1'); });
  await sync(desk); await sync(phone);
  assert(phone.m.getState().settings.dismissedRouteIds.includes('b1'), 'a removed built-in route stays removed on the other device');
  await tick(); await desk.do((m) => m.undeleteRoute({ id: 'b1', bundled: true, segments: [] }));
  await sync(desk); await sync(phone);
  assert(!phone.m.getState().settings.dismissedRouteIds.includes('b1'), 'until it is brought back');

  // the reader changes something while the cloud is still answering
  const slow = structuredClone(cloud);
  await tick(); await phone.do((m, s) => { s.players[0].ftpW = 260; m.save(); });
  await phone.do((m) => m.importSyncable(slow, mergeRecords));
  assert(phone.m.getState().players[0].ftpW === 260, 'a change made during a sync is not lost');

  const quiet = JSON.stringify(phone.m.exportSyncable()); await phone.do((m) => m.save());
  assert(JSON.stringify(phone.m.exportSyncable()) === quiet, 'saving with nothing changed changes nothing');
}

// ---- the older cloud file ----
{
  const d = await device();
  await d.do((m) => m.addActivity(ride('mine')));
  await d.do((m) => m.deleteActivity('mine'));
  await d.do((m) => m.importV1({ app: 'bmbr', v: 1, activities: [ride('v1a', 3), ride('mine')], players: [{ id: 'player-1', name: 'Old', weightKg: 77 }], dismissedRouteIds: ['gone'] }, mergeRecords));
  const s = d.m.getState();
  assert(s.activities.map((a) => a.id).join() === 'v1a' && (await d.do((m) => m.samplesOf('v1a'))).length === 3, 'rides in the old cloud file arrive with their recordings, deleted ones stay deleted');
  assert(s.players[0].weightKg === 77 && s.settings.dismissedRouteIds.includes('gone'), 'and so does the rest of it');
}

// ---- a browser that dropped the ride database ----
{
  const KEY = 'maker-sync:BlackMirrorBikeRide:bmbr-doc.json';
  const data = new Map([['bmbr.state.v1', JSON.stringify({ settings: { sync: { auto: true, rides: 2 } } })], [KEY, '{"version":"7"}'], ['maker-sync:Other:x.json', '{}']]);
  globalThis.localStorage = { get length() { return data.size; }, key: (i) => [...data.keys()][i], getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), removeItem: (k) => data.delete(k) };
  let read = null;
  const doc = { app: 'bmbr', v: 2, activities: ['a', 'b'].map((id) => { const { samples, ...r } = ride(id); return { ...r, updatedAt: 5 }; }) };
  globalThis.appFont = { cloud: { mergeRecords, signedIn: () => true, stat: async () => null, whenFree: async () => {}, list: async () => [], read: async () => null, write: async () => {},
    syncDoc: async (name, h) => { read = !data.has(KEY); if (read) await h.save(h.merge(h.load(), doc)); return { pulled: read }; } } };
  const state = await import('../src/state.js'), { syncNow } = await import('../src/cloud/sync.js');
  await state.openRides(memStore());
  await syncNow();
  assert(read && state.getState().activities.length === 2 && data.has('maker-sync:Other:x.json'), 'a device whose rides went missing reads the cloud first and gets them back');
  data.set(KEY, '{"version":"7"}'); state.deleteActivity('a');
  await syncNow();
  assert(read === false, 'an ordinary deletion does not set that off');
}

// ---- the trash empties ----
{
  const { fade } = await import('../src/cloud/merge.js');
  const now = Date.now(), at = (d) => fade({ id: 'x', name: 'n', deleted: true, updatedAt: now - d * DAY }, now);
  assert(at(29).name === 'n' && at(31).name === undefined && at(31).deleted && at(91) === null, 'a deleted item can be restored for 30 days and is forgotten after 90');
}

console.log(`\n${fails === 0 ? '✅ ALL SYNC CHECKS PASSED' : '❌ ' + fails + ' CHECK(S) FAILED'}`);
process.exit(fails === 0 ? 0 : 1);
