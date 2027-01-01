// A city as an illustrated map: water, parks, buildings and streets. Used under
// the small map, and for choosing where to start.
import { unpack } from '../routes/city.js';

const shapes = new WeakMap();
const boxed = (p) => ({ p, x0: Math.min(...p.map((q) => q[0])), x1: Math.max(...p.map((q) => q[0])), z0: Math.min(...p.map((q) => q[1])), z1: Math.max(...p.map((q) => q[1])) });
function shapesOf(city) {
  if (!shapes.has(city)) shapes.set(city, { water: city.raw.water.map((w) => boxed(unpack(w.slice(1), 2))), green: city.raw.green.map((g) => boxed(unpack(g, 2))), built: city.raw.buildings.map((b) => ({ ...boxed(unpack(b.slice(4), 2)), tall: b[2] / 10 })), land: (city.raw.land || []).map((l) => boxed(unpack(l, 2))), relief: city.made && relief(city), streets: city.edges.filter((e) => !e.door).map((e) => ({ ...boxed(e.pts), wide: e.wide, park: e.park, id: e.id })) });
  return shapes.get(city);
}
// The hills of an invented world in colour, lit from the north-west: a small picture stretched over the land.
function relief(city) {
  const D = city.raw.dem, c = document.createElement('canvas'), k = 2; c.width = D.w * k; c.height = D.h * k; const g = c.getContext('2d'), pic = g.createImageData(c.width, c.height), step = D.step / k;
  const steps = [[0, 232, 212, 158], [6, 206, 200, 132], [30, 158, 184, 104], [160, 122, 160, 88], [380, 150, 146, 110], [540, 196, 184, 160], ...((city.raw.snow ?? 560) > 2000 ? [[1400, 226, 212, 184]] : [[600, 246, 240, 226]])];
  for (let j = 0; j < c.height; j++) for (let i = 0; i < c.width; i++) {
    const x = D.x + i * step, z = D.z + j * step, y = Math.max(0, city.dem(x, z)), n = Math.max(1, steps.findIndex((v) => v[0] > y)), a = steps[n > 0 && steps[n][0] > y ? n - 1 : steps.length - 1], b = steps[n > 0 && steps[n][0] > y ? n : steps.length - 1], f = b[0] > a[0] ? (y - a[0]) / (b[0] - a[0]) : 0;
    const lit = 1 + Math.max(-0.28, Math.min(0.2, (city.dem(x + 40, z + 40) - city.dem(x - 40, z - 40)) / 160)), q = (j * c.width + i) * 4; for (let m = 0; m < 3; m++) pic.data[q + m] = (a[m + 1] + (b[m + 1] - a[m + 1]) * f) * lit; pic.data[q + 3] = 255;
  }
  g.putImageData(pic, 0, 0); return c;
}
const PAINTED = { land: '#dccba2', green: '#93b35f', water: '#4aa3a8', built: '#c79a72', tall: '#a9785c', street: '#f8edcf', edge: 'rgba(90,60,50,.35)' }, PLAIN = { land: '#1b2231', green: '#23382f', water: '#1e4350', built: null, street: '#66728f' };

// f: { scale: pixels per metre, x0, z0: the corner, W, H }. ridden: street numbers already ridden, tinted.
export function paintCity(g, f, city, { plain = false, ridden = null } = {}) {
  const S = shapesOf(city), C = plain ? PLAIN : PAINTED, X = (x) => (x - f.x0) * f.scale, Y = (z) => (z - f.z0) * f.scale, x1 = f.x0 + f.W / f.scale, z1 = f.z0 + f.H / f.scale;
  const seen = (b) => b.x1 > f.x0 && b.x0 < x1 && b.z1 > f.z0 && b.z0 < z1, trace = (p) => { p.forEach((q, i) => g[i ? 'lineTo' : 'moveTo'](X(q[0]), Y(q[1]))); };
  const fill = (list, colour, edge) => { g.beginPath(); for (const b of list) if (seen(b)) { trace(b.p); g.closePath(); } g.fillStyle = colour; g.fill(); if (edge) { g.strokeStyle = edge; g.lineWidth = 0.7; g.stroke(); } };
  g.fillStyle = S.land.length ? C.water : C.land; g.fillRect(0, 0, f.W, f.H);
  if (S.land.length) {
    if (!plain) { g.lineJoin = 'round'; g.lineWidth = Math.min(14, 90 * f.scale + 3); fill(S.land, '#7cc0b4'); g.strokeStyle = '#7cc0b4'; g.stroke(); } fill(S.land, C.land, C.edge); // shallows, then the land
    if (!plain) { const D = city.raw.dem; g.save(); g.clip(); g.imageSmoothingEnabled = true; g.drawImage(S.relief, X(D.x), Y(D.z), S.relief.width * (D.step / 2) * f.scale, S.relief.height * (D.step / 2) * f.scale); g.restore(); }
  }
  fill(S.green, C.green); fill(S.water, C.water, city.raw.cut ? C.water : C.edge);
  if (C.built && f.scale > 0.06) { const edge = f.scale > 0.4 ? C.edge : null; fill(S.built.filter((b) => b.tall < 60), C.built, edge); fill(S.built.filter((b) => b.tall >= 60), C.tall, edge); }
  g.lineCap = 'round'; g.lineJoin = 'round'; g.setLineDash([]);
  const line = (list, colour, width) => { g.beginPath(); for (const e of list) if (seen(e)) trace(e.p); g.strokeStyle = colour; g.lineWidth = width; g.stroke(); };
  const bold = city.made && !plain ? 1.6 : 1, w = bold * (plain ? Math.max(0.8, Math.min(2.5, 5 * f.scale)) : Math.max(0.9, Math.min(6, 9 * f.scale)));
  if (!plain) line(S.streets, C.edge, w + bold * 1.4 - 0.4); line(S.streets, C.street, w);
  if (ridden?.size) line(S.streets.filter((e) => ridden.has(e.id)), '#ff8f5a', Math.max(1.4, w * 0.8));
}
// The whole city in a box W by H, for paintCity; or only `part` of it: [west, north, east, south].
export function cityFrame(city, W, H, pad = 14, part = null) {
  const l = shapesOf(city).land, far = (k, f) => f(city.bounds[k[1]], ...l.map((q) => q[k[0]])), b = part ? { minX: part[0], minZ: part[1], maxX: part[2], maxZ: part[3] } : { minX: far(['x0', 'minX'], Math.min), maxX: far(['x1', 'maxX'], Math.max), minZ: far(['z0', 'minZ'], Math.min), maxZ: far(['z1', 'maxZ'], Math.max) }, bw = b.maxX - b.minX, bh = b.maxZ - b.minZ, scale = Math.min((W - pad * 2) / bw, (H - pad * 2) / bh);
  return { scale, W, H, x0: b.minX - (W / scale - bw) / 2, z0: b.minZ - (H / scale - bh) / 2 };
}
