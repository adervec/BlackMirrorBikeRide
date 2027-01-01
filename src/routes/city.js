// Real cities. A city is one file (scripts/make-city.py): streets joined at
// junctions, buildings, water, trees and the height of the ground. In free ride
// there is no course: the road ahead is laid a few streets at a time and laid
// again whenever the rider picks another way (Roam).
// i18n-keys: Grand Station | Seaside Promenade | Glass Tunnel | World’s Fair | Velodrome | Night Quarter | Lighthouse | Lavender Hill | Clockwork Works | Cave Railway | Bridal Falls | Observatory | Sky Bridge | Mushroom Isle | Chess Isle | Mirror Isle | Station Avenue | Glass Road | Bay Road | East Shore | Velodrome Lane | Cypress Road | Vineyard Road | Sunflower Road | Orchard Road | Mill Road | Mountain Road | Long Climb | Sky Road | The Four Seasons | The Giant’s House | The Hollow Mountain | Spring Island | Summer Island | Autumn Island | Winter Island | The Rug | Grand Piano | Dolls’ House | Under the Table | Nursery | Lava Coast | Crystal Cave | Hidden Lake | Crater Rim | Year Road | Blossom Hill | Sunflower Hill | Harvest Hill | Snow Hill | Floorboard Lane | Giant Stairs | Nursery Ring | Bookshelf Road | The Spiral | Crater Descent
// Places are [x, z, y] in metres, x to the east and z to the south.
import { profileAt } from './virtualRoute.js';
import { t } from '../i18n.js';

export const CITIES = {
  newyork: { name: 'New York', v: 1, skybox: 'golden-hour' },
  paris: { name: 'Paris', v: 1, skybox: 'clear-day', start: { x: -1910, z: -900 } },
  sanfrancisco: { name: 'San Francisco', v: 1, skybox: 'golden-hour', start: { x: 1880, z: 30 } },
  amsterdam: { name: 'Amsterdam', v: 1, skybox: 'clear-day', start: { x: -700, z: -400 } },
  tokyo: { name: 'Tokyo', v: 1, skybox: 'clear-day', start: { x: 150, z: -100 } },
  mallorca: { name: 'Mallorca', v: 1, skybox: 'clear-day', made: true, real: true, start: { x: 7278, z: -3861 } }, // real islands: scripts/make-wild.py
  lofoten: { name: 'Lofoten', v: 1, skybox: 'northern-lights', made: true, real: true, start: { x: -5475, z: 6405 } },
  mirror: { name: 'Mirror Island', v: 2, skybox: 'golden-hour', made: true, start: { x: 40, z: 900 }, box: [-4200, -3600, 4000, 3500], // invented: scripts/make-island.mjs
    worlds: { // far out at sea, each through a doorway: [west, north, east, south]
      seasons: { name: 'The Four Seasons', box: [-1700, 5300, 1700, 8700], start: { x: 0, z: 6100 } },
      house: { name: 'The Giant’s House', box: [7100, 5100, 8900, 7800], start: { x: 7700, z: 7250 } },
      hollow: { name: 'The Hollow Mountain', box: [6550, -1850, 9850, 1450], start: { x: 9500, z: -200 } }
    } }
};
const inBox = ([a, b, c, d], x, z) => x >= a && x <= c && z >= b && z <= d;
// Which of a city's further worlds a place is in, or null.
export const worldAt = (id, x, z) => Object.values(CITIES[id].worlds || {}).find((w) => inBox(w.box, x, z)) || null;
export const freeId = (city) => 'city~' + city;
export const freeRoute = (id) => { const c = /^city~(\w+)$/.exec(id || '')?.[1], o = CITIES[c]; return o && { id, name: o.name, type: 'real', course: 'free', city: c, skybox: o.skybox, airDensity: 1.22, bundled: true, segments: [{ surface: 'asphalt', gradient: 0, length: 1000, biome: 'urban', turn: 0 }] }; };

const ready = new Map(), coming = new Map();
export const cityNow = (id) => ready.get(id);
export function loadCity(id) {
  if (!CITIES[id]) return Promise.reject(new Error('No such city'));
  if (!coming.has(id)) coming.set(id, fetch(`${import.meta.env?.BASE_URL || '/'}cities/${id}.json?v=${CITIES[id].v}`).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then((raw) => { const c = decode(raw); ready.set(id, c); return c; }).catch((e) => { coming.delete(id); throw e; }));
  return coming.get(id);
}

export function unpack(list, k) {
  const out = [], at = new Array(k).fill(0);
  for (let i = 0; i + k <= list.length; i += k) { for (let j = 0; j < k; j++) at[j] += list[i + j]; out.push(at.map((v) => v / 10)); }
  return out;
}
export function pack(points) {
  const out = []; let last = points[0].map(() => 0);
  for (const p of points) { const q = p.map((v) => Math.round(v * 10)); q.forEach((v, i) => out.push(v - last[i])); last = q; }
  return out;
}
const mix = (a, b, f) => a.map((v, i) => v + (b[i] - v) * f), gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const swing = (a, b) => { const d = (b - a) % (2 * Math.PI); return d > Math.PI ? d - 2 * Math.PI : d < -Math.PI ? d + 2 * Math.PI : d; };
const dir = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]);
// Rounds the corners inside a street, leaving its ends where they are.
function rounded(p, times = 2) {
  for (; times; times--) p = p.flatMap((q, i) => (!i || i === p.length - 1 || Math.abs(swing(dir(p[i - 1], q), dir(q, p[i + 1]))) < 0.05 ? [q] : [mix(q, p[i - 1], 0.25), mix(q, p[i + 1], 0.25)]));
  return p;
}

export function decode(raw) {
  const said = raw.kind === 'island' && !raw.real ? (k) => k && t(k) : (k) => k; // real names stay as they are, invented ones are in the reader's language
  const nodes = Array.from({ length: raw.nodes }, () => ({ at: null, out: [] }));
  const edges = raw.edges.map(([name, a, b, wide, park, p, air, spans, door], id) => {
    const rough = unpack(p, 3), high = air.map((i) => rough[i]), pts = rounded(rough), s = [0]; for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + gap(pts[i - 1], pts[i]));
    nodes[a].at = pts[0]; nodes[b].at = pts[pts.length - 1];
    nodes[a].out.push({ e: id, d: 1, to: b, heading: heading(pts, 1) }); nodes[b].out.push({ e: id, d: -1, to: a, heading: heading(pts, -1) });
    return { id, get name() { return said(name); }, a, b, wide: wide / 10, park: !!park, pts, s, len: door ? 0.1 : s[s.length - 1], door: !!door, spans: spans || [[Infinity, park ? 'park' : 'urban', 'asphalt']], air: pts.map((q) => high.some((h) => gap(h, q) < 8)) };
  });
  const D = raw.dem, high = []; D.d.reduce((v, d) => { high.push((v + d) / 5); return v + d; }, 0);
  const dem = (x, z) => {
    const u = Math.min(D.w - 1.001, Math.max(0, (x - D.x) / D.step)), v = Math.min(D.h - 1.001, Math.max(0, (z - D.z) / D.step)), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * D.w + i;
    return (high[k] * (1 - a) + high[k + 1] * a) * (1 - b) + (high[k + D.w] * (1 - a) + high[k + D.w + 1] * a) * b;
  };
  const xs = nodes.map((n) => n.at[0]), zs = nodes.map((n) => n.at[1]), ys = nodes.map((n) => n.at[2]);
  return { id: raw.id, name: raw.name, credit: raw.credit, made: raw.kind === 'island', raw, nodes, edges, dem, places: raw.places.map(([name, x, z]) => ({ get name() { return said(name); }, key: name, x, z })), // key: its name in English, whatever it is shown as
    bounds: { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs), minY: Math.min(...ys), maxY: Math.max(...ys) } };
}
// What a street is at a distance along it: [up to, biome, surface, built].
export const spanAt = (e, at) => e.spans.find((x) => at <= x[0] + 0.5) || e.spans[e.spans.length - 1];
// Which way a street sets off, measured a little way in so a kink at the corner does not decide.
function heading(pts, d) { const p = d > 0 ? pts : [...pts].reverse(); let i = 1; while (i < p.length - 1 && gap(p[0], p[i]) < 14) i++; return dir(p[0], p[i]); }

// The street nearest to a place: { e, at: metres along it }.
export function nearest(city, x, z) {
  let best = null, d = Infinity;
  for (const e of city.edges) if (!e.door) e.pts.forEach((p, i) => { const q = gap(p, [x, z]); if (q < d) { d = q; best = { e: e.id, at: e.s[i] }; } });
  return best;
}
// The shortest way over the streets from a node to another: [{ e, d }], or null. avoid: not back over this edge first.
export function way(city, from, to, avoid = -1) {
  const cost = new Map([[from, 0]]), came = new Map(), open = new Set([from]);
  while (open.size) { // ponytail: scans the open set; fine for hundreds of junctions, use a heap for a whole city
    let n = null; for (const k of open) if (n == null || cost.get(k) < cost.get(n)) n = k;
    open.delete(n); if (n === to) break;
    for (const o of city.nodes[n].out) {
      if (n === from && o.e === avoid) continue;
      const c = cost.get(n) + city.edges[o.e].len; if (c < (cost.get(o.to) ?? Infinity)) { cost.set(o.to, c); came.set(o.to, { n, o }); open.add(o.to); }
    }
  }
  if (from !== to && !came.has(to)) return null;
  const out = []; for (let n = to; n !== from;) { const { n: p, o } = came.get(n); out.unshift({ e: o.e, d: o.d }); n = p; }
  return out;
}

// A point at least every 5 m, so the bike's direction is right all the way along a straight.
const leap = (a, b) => b[3] - a[3] < 0.05 && gap(a, b) > 20; // [x, z, y, distance]: a doorway between two places
const dense = (list, step = 5) => list.flatMap((p, i) => { if (!i || leap(list[i - 1], p)) return [p]; const a = list[i - 1], n = Math.ceil(gap(a, p) / step); return Array.from({ length: Math.max(1, n) }, (_, k) => mix(a, p, (k + 1) / Math.max(1, n))); });
const AHEAD = 700, CUT = 12;
export class Roam {
  // start: { e, at, d }: a street, metres along it, and which way
  constructor(city, start) {
    Object.assign(this, { city, legs: [], plan: null, target: null, surprise: false, ridden: new Map(), random: Math.random });
    this.profile = { points: [], totalLength: 0, gaps: [], segments: [], landmarks: [], bounds: city.bounds, airDensity: 1.22 };
    this._leg(start.e, start.d || 1, start.at); this.grow(0);
  }

  // ---- laying road
  _add(x, z, y, E, at, d = 1) {
    const P = this.profile.points, q = P[P.length - 1], s = q ? q.s + Math.hypot(x - q.x, z - q.z) : 0;
    if (q && s - q.s < 0.05) return;
    const h = q ? (q.in == null ? Math.atan2(z - q.z, x - q.x) : q.in + swing(q.in, Math.atan2(z - q.z, x - q.x))) : null; // the direction of this bit of road
    if (q) { q.gradient = (y - q.y) / (s - q.s); if (!q.turned) q.heading = q.in == null ? h : (q.in + h) / 2; }
    const k = spanAt(E, at == null ? (d > 0 ? 0 : E.len) : d > 0 ? at : E.len - at);
    P.push({ s, x, y, z, in: h, heading: h ?? 0, gradient: q?.gradient || 0, surfaceId: k[2], biomeId: k[1], built: k[3], leg: this.legs.length - 1, at });
    this.profile.totalLength = s;
  }
  // The part of a street between two distances, as seen by somebody riding it in direction d.
  _body(e, d, from, to) {
    const E = this.city.edges[e], n = E.pts.length, out = [], at = (v) => { let i = 1; while (i < n - 1 && E.s[i] < v) i++; return mix(E.pts[i - 1], E.pts[i], (v - E.s[i - 1]) / (E.s[i] - E.s[i - 1] || 1)); };
    const a = d > 0 ? from : E.len - from, b = d > 0 ? to : E.len - to, idx = E.s.map((v, i) => [v, i]).filter(([v]) => (d > 0 ? v > a + 0.5 && v < b - 0.5 : v < a - 0.5 && v > b + 0.5)); if (d < 0) idx.reverse();
    out.push([...at(a), from]); for (const [v, i] of idx) out.push([...E.pts[i], d > 0 ? v : E.len - v]); out.push([...at(b), to]); return dense(out);
  }
  _leg(e, d, from = null) {
    const E = this.city.edges[e], c = Math.min(CUT, E.len * 0.4), last = this.legs[this.legs.length - 1], node = this.city.nodes[d > 0 ? E.a : E.b].at, P = this.profile.points;
    this.profile.rev = (this.profile.rev || 0) + 1;
    if (E.door) { // through a doorway: the road goes on elsewhere, same height, same direction, no distance
      const q = P[P.length - 1], [x, z, y] = d > 0 ? E.pts[E.pts.length - 1] : E.pts[0], k = spanAt(E, 0);
      this.legs.push({ e, d, to: d > 0 ? E.b : E.a, end: P.length }); P.push({ ...q, x, y, z, in: null, turned: true, gap: true, surfaceId: k[2], biomeId: k[1], leg: this.legs.length - 1, at: null }); this.profile.gaps.push(q.s); return;
    }
    const sill = (n) => this.city.nodes[n].out.some((o) => this.city.edges[o.e].door), a0 = sill(d > 0 ? E.a : E.b) ? 0 : c, b0 = sill(d > 0 ? E.b : E.a) ? 0 : c; // right up to a doorway
    const body = this._body(e, d, from == null ? a0 : Math.max(0, Math.min(E.len - c - 1, from)), E.len - b0);
    this.legs.push({ e, d, to: d > 0 ? E.b : E.a });
    if (last && from == null && a0) { // round the corner
      const a = P[P.length - 1], b = body[0], A = [a.x, a.z, a.y]; for (let i = 1; i < 8; i++) { const f = i / 8, [x, z, low] = mix(mix(A, node, f), mix(node, b, f), f), y = this.city.made ? low : f < 0.5 ? a.y + (node[2] - a.y) * 2 * f : node[2] + (b[2] - node[2]) * (2 * f - 1); this._add(x, z, y, E, null, d); } // real crossroads can be on a hilltop: stay on the streets, not under them
    }
    for (const [x, z, y, at] of body) this._add(x, z, y, E, at, d);
    this.legs[this.legs.length - 1].end = P.length - 1; // the last point before the next corner
  }
  // Which leg a place on the road belongs to; a corner belongs to the street after it.
  _at(pos) { const P = this.profile.points; let i = Math.max(0, (this._k || 0) - 1); while (i < this.legs.length - 1 && P[this.legs[i].end].s < pos) i++; this._k = i; return i; }

  // The ways out of the junction at the end of leg i: [{ e, d, turn: -PI..PI (+ is right), side }]
  _exits(i) {
    const l = this.legs[i], E = this.city.edges[l.e], arrive = heading(E.pts, -l.d) + Math.PI, all = this.city.nodes[l.to].out.filter((o) => !(o.e === l.e && o.d === -l.d)).map((o) => ({ ...o, name: this.city.edges[o.e].name, turn: swing(arrive, o.heading) }));
    if (!all.length) return [{ e: l.e, d: -l.d, to: l.d > 0 ? E.a : E.b, name: E.name, turn: Math.PI, side: 'back' }];
    // straight on: the least turn, or the same street carrying on round a bend
    const score = (o) => Math.abs(o.turn) - (o.name && o.name === E.name ? 0.45 : 0), on = all.reduce((a, b) => (score(b) < score(a) ? b : a));
    for (const o of all) o.side = o === on && Math.abs(o.turn) < 1.1 ? 'straight' : o.turn > 0 ? 'right' : 'left';
    // a road that ends in a turning loop: one way round it, and then back, with nothing to choose
    if (this.city.raw?.real && this.city.nodes[l.to].out.length === 3 && all.some((o) => this.city.edges[o.e].a === this.city.edges[o.e].b)) return E.a === E.b ? all.filter((o) => o.e !== l.e) : [on];
    return all.sort((a, b) => a.turn - b.turn);
  }
  _auto(i) {
    const exits = this._exits(i), l = this.legs[i];
    // being led, but no way on without turning round first (a dead end, or a track with one way in): ask again from here
    if (this.target && !this.plan?.length && !this.legs.slice(this._k || 0).some((q) => q.to === this.target.node)) this.plan = way(this.city, l.to, this.target.node, l.e);
    if (this.plan?.length) { const p = this.plan[0], x = exits.find((o) => o.e === p.e && o.d === p.d); if (x) { this.plan.shift(); return x; } this.plan = null; }
    if (this.surprise) { const worn = (o) => (this.ridden.get(o.e) || 0) + (this.legs.slice(i).some((l) => l.e === o.e) ? 1 : 0) + this.random() * 0.9; return exits.reduce((a, b) => (worn(b) < worn(a) ? b : a)); }
    return exits.find((o) => o.side === 'straight') || exits.reduce((a, b) => (Math.abs(b.turn) < Math.abs(a.turn) ? b : a));
  }
  grow(pos) {
    const k = this._at(pos); for (; (this._seen ??= -1) < k;) { const l = this.legs[++this._seen]; if (l) this.ridden.set(l.e, (this.ridden.get(l.e) || 0) + 1); }
    if (this.target && this._near(pos)) { this.arrived = this.target.name; this.target = null; this.plan = null; }
    for (let n = 0; n < 60 && this.profile.totalLength < pos + AHEAD; n++) { const x = this._auto(this.legs.length - 1); this._leg(x.e, x.d); }
  }
  _near(pos) { const p = this.profile.points[Math.min(this.profile.points.length - 1, this.legs[this._at(pos)].end)]; return p.s - pos < 40 && this.legs[this._at(pos)].to === this.target.node; }
  _cutAfter(i) { this.profile.points.length = this.legs[i].end + 1; this.legs.length = i + 1; const P = this.profile.points; this.profile.totalLength = P[P.length - 1].s; this.profile.gaps = this.profile.gaps.filter((g, n) => P.some((p) => p.gap && p.s === g)); this.profile.rev++; }

  // ---- what the rider can do
  // The next junction: { dist, exits, taken } with taken the exit the road takes now.
  next(pos) {
    let i = this._at(pos), exits = this._exits(i); while (exits.length === 1 && exits[0].side !== 'back' && this.legs[i + 1]) exits = this._exits(++i); // where the road only goes on, there is nothing to choose
    const dist = this.profile.points[this.legs[i].end].s - pos, n = this.legs[i + 1];
    return { dist: Math.max(0, dist), exits, taken: n && exits.find((o) => o.e === n.e && o.d === n.d), leg: i };
  }
  take(pos, exit) {
    const i = this.next(pos).leg; if (this.profile.points[this.legs[i].end].s - pos < 1) return false;
    this.plan = null; this._cutAfter(i); this._leg(exit.e, exit.d); if (this.target) this._route(i + 1); this.grow(pos); return true;
  }
  // 'left' | 'right' | 'straight': at the next junction that has one, close enough to be meant.
  turn(pos, side) {
    const { dist, exits, taken } = this.next(pos); if (dist < 3) return false;
    const list = exits.filter((o) => o.side === side); if (!list.length) return false;
    const want = side === 'straight' ? list[0] : list.reduce((a, b) => (Math.abs(Math.abs(b.turn) - Math.PI / 2) < Math.abs(Math.abs(a.turn) - Math.PI / 2) ? b : a));
    return want === taken || this.take(pos, want);
  }
  // Ride back the way you came. False in the middle of a corner: try again a moment later.
  back(pos) {
    const P = this.profile.points; let j = P.findIndex((p) => p.s >= pos); if (j < 1) return false;
    const a = P[j - 1], b = P[j]; if (a.at == null || b.at == null || a.leg !== b.leg) return false;
    const i = this._at(pos), l = this.legs[i], E = this.city.edges[l.e], f = (pos - a.s) / (b.s - a.s || 1), off = a.at + (b.at - a.at) * f;
    const here = { ...b, s: pos, x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, z: a.z + (b.z - a.z) * f, heading: a.heading + (b.heading - a.heading) * f, turned: false };
    this.profile.gaps = this.profile.gaps.filter((g) => g < pos); P.length = j; if (pos - a.s < 0.05) P.pop(); P.push(here); this.legs.length = i + 1; l.end = P.length - 1;
    P.push({ ...here, heading: here.heading + Math.PI, in: here.heading + Math.PI, turned: true, leg: i + 1 });
    this.plan = null; this._leg(l.e, -l.d, E.len - off); this._k = i + 1; if (this.target) this._route(i + 1); this.grow(pos); return true;
  }
  // Take me there. place: { name, x, z }, or null to stop being led.
  go(pos, place) {
    this.arrived = null; this.plan = null; this.target = place && { ...place, node: place.node ?? this._closest(place) };
    if (!place) return; const i = this._at(pos), late = this.profile.points[this.legs[i].end].s - pos < 25 && this.legs[i + 1], k = late ? i + 1 : i;
    this._route(k); this._cutAfter(k); this.grow(pos);
  }
  _closest(p) { return this.city.nodes.reduce((b, n, i) => (gap(n.at, [p.x, p.z]) < gap(this.city.nodes[b].at, [p.x, p.z]) ? i : b), 0); }
  _route(i) { const l = this.legs[i]; this.plan = way(this.city, l.to, this.target.node, l.e); if (this.legs.length > i + 1) this._cutAfter(i); }
  left(pos) { // metres still to go to where we are being led
    if (!this.target) return null; const i = this._at(pos); let d = this.profile.points[this.legs[i].end].s - pos;
    for (const l of this.legs.slice(i + 1)) { if (this.legs[this.legs.indexOf(l) - 1].to === this.target.node) return d; d += this.city.edges[l.e].len; }
    return d + (this.plan || []).reduce((m, p) => m + this.city.edges[p.e].len, 0);
  }
  // What was ridden, for the recording: [x, z, y, distance] packed, without the points a straight line does not need.
  path(pos) {
    const P = this.profile.points, end = profileAt(this.profile, pos), K = (this.kept ||= { out: [], at: 0 });
    // Called every few seconds of a ride: what was settled last time stays, and only the road since is looked at.
    const all = []; for (let i = K.at; i < P.length && P[i].s < pos; i++) all.push(P[i]); all.push(end); all.forEach((p, i) => { all[i] = [p.x, p.z, p.y, p.s]; });
    const out = K.out.length ? [...K.out] : [all[0]], base = K.at;
    for (let i = 1, from = 0; i < all.length; i++) {
      const a = all[from], b = all[i + 1]; if (b && b[3] - a[3] < 400 && !leap(all[i], b) && !leap(all[i - 1], all[i])) { let off = 0; for (let k = from + 1; k <= i; k++) { const q = mix(a, b, (all[k][3] - a[3]) / (b[3] - a[3] || 1)); off = Math.max(off, gap(q, all[k]), Math.abs(q[2] - all[k][2]) * 4); } if (off < 0.25) continue; }
      out.push(all[i]); from = i; if (i < all.length - 2) { K.out = [...out]; K.at = base + i; }
    }
    return pack(out);
  }
  street(pos) { return this.city.edges[this.legs[this._at(pos)].e].name; }
}

// ---- set courses in the same streets
// What a street is at a place: [biome, surface].
export function kindAt(city, x, z) { const at = nearest(city, x, z), k = spanAt(city.edges[at.e], at.at); return [k[1], k[2]]; }
// A line [[x, z, y]] with what it runs through, as a route the rest of the app understands.
export function lineRoute({ id, name, city, line, kind = () => ['urban', 'asphalt'], more = {} }) {
  const segments = []; let from = 0, len = 0;
  for (let i = 1; i < line.length; i++) {
    len += gap(line[i - 1], line[i]); if (len < 60 && i < line.length - 1) continue;
    const a = line[from], b = line[i], h = dir(line[from], line[Math.min(i, from + 1)]), [biome, surface] = kind(line[(from + i) >> 1]); segments.push({ surface, gradient: +((b[2] - a[2]) / len).toFixed(5), length: +len.toFixed(3), biome, turn: +((swing(h, dir(line[i - 1], line[i])) * 180) / Math.PI).toFixed(1) });
    from = i; len = 0;
  }
  return { id, name, type: 'real', city, skybox: CITIES[city].skybox, airDensity: 1.22, segments, line: pack(line), ...more };
}
// A road from its own recorded or surveyed line instead of from its segments.
export function linePoints(line, { reverse = false, biomes = null, at = null } = {}) {
  const L = dense((reverse ? [...line].reverse() : line).map((p, i) => [p[0], p[1], p[2], at ? at[i] : 0])), points = []; let s = 0;
  L.forEach((p, i) => {
    const door = i && at && leap(L[i - 1], p);
    if (i && !door) { const d = at ? p[3] - L[i - 1][3] : gap(L[i - 1], p); if (d < 0.05) return; s += d; }
    points.push({ s, x: p[0], y: p[2], z: p[1], heading: 0, gradient: 0, surfaceId: 'asphalt', biomeId: 'urban', ...(door ? { gap: true } : {}) });
  });
  let into = null; const n = points.length;
  points.forEach((p, i) => {
    const q = points[i + 1]; if (!q || q.gap) { p.heading = into ?? 0; p.gradient = points[i - 1]?.gradient || 0; return; }
    const raw = Math.atan2(q.z - p.z, q.x - p.x), out = into == null ? raw : into + swing(into, raw);
    p.heading = into == null ? out : (into + out) / 2; p.gradient = (q.y - p.y) / (q.s - p.s); into = out;
  });
  if (biomes) for (const p of points) p.biomeId = biomes(p.s);
  return points;
}
// A free ride seen again: its road as it was ridden (the first sample of a recording carries it).
export function pathProfile(path) {
  const line = unpack(path, 4), points = linePoints(line, { at: line.map((p) => p[3]) }), at = (k) => points.map((p) => p[k]), least = (k) => at(k).reduce((a, b) => Math.min(a, b)), most = (k) => at(k).reduce((a, b) => Math.max(a, b));
  return { points, totalLength: points[points.length - 1].s, gaps: points.filter((p) => p.gap).map((p) => p.s), segments: [], landmarks: [], airDensity: 1.22, bounds: { minX: least('x'), maxX: most('x'), minZ: least('z'), maxZ: most('z'), minY: least('y'), maxY: most('y') } };
}
// What the road runs through in an invented world, put back on a road that is only a line (a set course, or a ride seen again).
export function dress(points, city) {
  const C = 40, cells = new Map(), key = (x, z) => Math.floor(x / C) * 4096 + Math.floor(z / C);
  for (const e of city.edges) if (!e.door) e.pts.forEach((p, i) => { const k = key(p[0], p[1]), v = [p, e, e.s[i]]; cells.has(k) ? cells.get(k).push(v) : cells.set(k, [v]); });
  for (const p of points) {
    let best = null, d = 900; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const v of cells.get(key(p.x + a * C, p.z + b * C)) || []) { const q = (v[0][0] - p.x) ** 2 + (v[0][1] - p.z) ** 2 + (v[0][2] - p.y) ** 2; if (q < d) { d = q; best = v; } }
    if (best) [, p.biomeId, p.surfaceId, p.built] = spanAt(best[1], best[2]);
  }
}
// Every road of an invented world end to end, with a break between them: what the scene is built from.
export function wholeProfile(city) {
  const points = [], landmarks = [], gaps = [], sill = (n) => city.nodes[n].out.some((o) => city.edges[o.e].door); let s = 0, last = null;
  for (const e of city.edges) {
    if (e.door) continue;
    const on = last && last.b === e.a && city.nodes[e.a].out.length === 2; if (last && !on) s += 0.01; const from = s; last = e; // two roads that only lead into each other are one
    dense(e.pts).forEach((p, i, all) => {
      if (!i && on) return;
      const a = all[i - 1], b = all[i + 1], at = (i ? (s += gap(a, p)) : s) - from, k = spanAt(e, at), u = a || p, v = b || p;
      points.push({ s, x: p[0], z: p[1], y: p[2], heading: Math.atan2(v[1] - u[1], v[0] - u[0]), gradient: (v[2] - u[2]) / (gap(u, v) || 1), biomeId: k[1], surfaceId: k[2], built: k[3], e: e.id, ...(i ? {} : { gap: 'end' }) });
      if ((!i && sill(e.a)) || (!b && sill(e.b))) { points[points.length - 1].sill = true; gaps.push(s); }
    });
    for (const [id, m, side] of city.raw.falls || []) if (id === e.id) landmarks.push({ kind: 'waterfall', at: from + m, side });
  }
  points[0].gap = undefined; for (let i = 1; i < points.length; i++) { const h = points[i - 1].heading; if (!points[i].gap) points[i].heading = h + swing(h, points[i].heading); }
  return { points, totalLength: points[points.length - 1].s, gaps, segments: [], landmarks, airDensity: 1.22, bounds: city.bounds };
}
