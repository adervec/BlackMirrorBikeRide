// Where rides live: IndexedDB, which has room for years of them (localStorage
// stops at about 5 MB, some 25 hours of riding). Two stores, so the list of
// rides loads at once and a recording is read only when something needs it:
//   rides    { id, ...everything but the samples }
//   samples  { id, samples: [...] }
//   pics     { id: 'ride:<id>' or 'route:<id>', pics: [{ img: data URL, sig, ... }], pick, own, v }
const NAME = 'bmbr', VERSION = 2;

function open() {
  return new Promise((resolve, reject) => {
    const rq = indexedDB.open(NAME, VERSION);
    rq.onupgradeneeded = (e) => {
      // Keep every step: a restored old backup must still open.
      if (e.oldVersion < 1) { rq.result.createObjectStore('rides', { keyPath: 'id' }); rq.result.createObjectStore('samples', { keyPath: 'id' }); }
      if (e.oldVersion < 2) rq.result.createObjectStore('pics', { keyPath: 'id' });
    };
    rq.onsuccess = () => { rq.result.onversionchange = () => rq.result.close(); resolve(rq.result); };
    rq.onerror = () => reject(rq.error);
    rq.onblocked = () => reject(new Error('blocked'));
  });
}
const result = (rq) => new Promise((resolve, reject) => { rq.onsuccess = () => resolve(rq.result); rq.onerror = () => reject(rq.error); });

export async function openRideStore() {
  const db = await open();
  const read = (name, f) => result(f(db.transaction(name).objectStore(name)));
  const write = (names, f) => new Promise((resolve, reject) => {
    const tx = db.transaction(names, 'readwrite');
    tx.oncomplete = () => resolve(); tx.onabort = tx.onerror = () => reject(tx.error);
    f((name) => tx.objectStore(name));
  });
  return {
    all: () => read('rides', (s) => s.getAll()),
    samples: (id) => read('samples', (s) => s.get(id)).then((r) => r?.samples || null),
    sampleIds: () => read('samples', (s) => s.getAllKeys()),
    // rides may carry their samples; both go in together or not at all
    put: (rides) => write(['rides', 'samples'], (store) => rides.forEach(({ samples, ...ride }) => {
      store('rides').put(ride);
      if (samples) store('samples').put({ id: ride.id, samples });
    })),
    putSamples: (id, samples) => write('samples', (store) => store('samples').put({ id, samples })),
    pic: (id) => read('pics', (s) => s.get(id)),
    putPic: (rec) => write('pics', (store) => store('pics').put(rec)),
    removePics: (ids) => write('pics', (store) => ids.forEach((id) => store('pics').delete(id))),
    removeRide: (id) => write('rides', (store) => store('rides').delete(id)),
    removeSamples: (ids) => write('samples', (store) => ids.forEach((id) => store('samples').delete(id)))
  };
}

export const eraseRideStore = () => new Promise((resolve) => {
  if (typeof indexedDB === 'undefined') { resolve(); return; }
  const rq = indexedDB.deleteDatabase(NAME);
  rq.onsuccess = rq.onerror = rq.onblocked = () => resolve();
});
