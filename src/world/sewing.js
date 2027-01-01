// Dresses the computer riders in the background (sewingWorker.js): one takes a tenth
// of a second, which would stop the picture each time somebody new comes near.
import * as THREE from 'three';

let worker, next = 0; const waiting = new Map(), V = (a) => new THREE.Vector3(...a);

// -> what human.js sew() makes, or null where it cannot be done in the background.
export function sewAway(rider) {
  if (worker === undefined) {
    try {
      worker = new Worker(new URL('./sewingWorker.js', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }) => { const done = waiting.get(data.id); waiting.delete(data.id); done?.(data.sets ? unpack(data) : null); };
      worker.onerror = (e) => { console.warn('Sewing:', e.message); worker = null; for (const done of waiting.values()) done(null); waiting.clear(); };
    } catch { worker = null; }
  }
  if (!worker) return Promise.resolve(null);
  return new Promise((done) => { waiting.set(++next, done); worker.postMessage({ id: next, rider }); });
}

export function pack({ sets, hand, sole }) {
  const give = [], flat = (g) => { const all = [...Object.entries(g.attributes), ['index', g.index]].map(([k, a]) => { give.push(a.array.buffer); return [k, a.array, a.itemSize, a.normalized]; }); return all; };
  return { give, data: { sets: sets.map(([set, g]) => [set, flat(g)]), sole, hand: Object.fromEntries(Object.entries(hand).map(([S, h]) => [S, { F: h.F.toArray(), P: h.P.toArray(), size: h.size }])) } };
}
export function unpack({ sets, hand, sole }) {
  return { sole, hand: Object.fromEntries(Object.entries(hand).map(([S, h]) => [S, { F: V(h.F), P: V(h.P), size: h.size }])), sets: sets.map(([set, all]) => {
    const g = new THREE.BufferGeometry(); for (const [k, a, n, norm] of all) { const b = new THREE.BufferAttribute(a, n, norm); k === 'index' ? g.setIndex(b) : g.setAttribute(k, b); } return [set, g];
  }) };
}
