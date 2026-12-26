// A city as an illustrated map: water, parks, buildings and streets. Used under
// the small map, and for choosing where to start.
import { unpack } from '../routes/city.js';

const shapes = new WeakMap();
const boxed = (p) => ({ p, x0: Math.min(...p.map((q) => q[0])), x1: Math.max(...p.map((q) => q[0])), z0: Math.min(...p.map((q) => q[1])), z1: Math.max(...p.map((q) => q[1])) });
function shapesOf(city) {
  if (!shapes.has(city)) shapes.set(city, { water: city.raw.water.map((w) => boxed(unpack(w.slice(1), 2))), green: city.raw.green.map((g) => boxed(unpack(g, 2))), built: city.raw.buildings.map((b) => ({ ...boxed(unpack(b.slice(4), 2)), tall: b[2] / 10 })), streets: city.edges.map((e) => ({ ...boxed(e.pts), wide: e.wide, park: e.park })) });
  return shapes.get(city);
}
const PAINTED = { land: '#dccba2', green: '#93b35f', water: '#4aa3a8', built: '#c79a72', tall: '#a9785c', street: '#f8edcf', edge: 'rgba(90,60,50,.35)' }, PLAIN = { land: '#1b2231', green: '#23382f', water: '#1e4350', built: null, street: '#66728f' };

// f: { scale: pixels per metre, x0, z0: the corner, W, H }. ridden: street numbers already ridden, tinted.
export function paintCity(g, f, city, { plain = false, ridden = null } = {}) {
  const S = shapesOf(city), C = plain ? PLAIN : PAINTED, X = (x) => (x - f.x0) * f.scale, Y = (z) => (z - f.z0) * f.scale, x1 = f.x0 + f.W / f.scale, z1 = f.z0 + f.H / f.scale;
  const seen = (b) => b.x1 > f.x0 && b.x0 < x1 && b.z1 > f.z0 && b.z0 < z1, trace = (p) => { p.forEach((q, i) => g[i ? 'lineTo' : 'moveTo'](X(q[0]), Y(q[1]))); };
  const fill = (list, colour, edge) => { g.beginPath(); for (const b of list) if (seen(b)) { trace(b.p); g.closePath(); } g.fillStyle = colour; g.fill(); if (edge) { g.strokeStyle = edge; g.lineWidth = 0.7; g.stroke(); } };
  g.fillStyle = C.land; g.fillRect(0, 0, f.W, f.H); fill(S.green, C.green); fill(S.water, C.water, C.edge);
  if (C.built && f.scale > 0.06) { const edge = f.scale > 0.4 ? C.edge : null; fill(S.built.filter((b) => b.tall < 60), C.built, edge); fill(S.built.filter((b) => b.tall >= 60), C.tall, edge); }
  g.lineCap = 'round'; g.lineJoin = 'round'; g.setLineDash([]);
  const line = (list, colour, width) => { g.beginPath(); for (const e of list) if (seen(e)) trace(e.p); g.strokeStyle = colour; g.lineWidth = width; g.stroke(); };
  const w = plain ? Math.max(0.8, Math.min(2.5, 5 * f.scale)) : Math.max(0.9, Math.min(6, 9 * f.scale));
  if (!plain) line(S.streets, C.edge, w + 1); line(S.streets, C.street, w);
  if (ridden?.size) line(S.streets.filter((_, i) => ridden.has(i)), '#ff8f5a', Math.max(1.4, w * 0.8));
}
// The whole city in a box W by H, for paintCity.
export function cityFrame(city, W, H, pad = 14) {
  const b = city.bounds, bw = b.maxX - b.minX, bh = b.maxZ - b.minZ, scale = Math.min((W - pad * 2) / bw, (H - pad * 2) / bh);
  return { scale, W, H, x0: b.minX - (W / scale - bw) / 2, z0: b.minZ - (H / scale - bh) / 2 };
}
