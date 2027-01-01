// The map: the course drawn over one of five backgrounds, the whole course at
// once or close up around the rider. The background, the course line and its marks
// change slowly, so they are drawn once onto a layer and only the riders are drawn
// every time.
//
// The course always runs along the profile: position 0 is where a lap starts.
import { profileAt } from '../routes/virtualRoute.js';
import { detectClimbs } from '../routes/climbs.js';
import { BIOMES } from '../routes/biomes.js';
import { CITIES, worldAt } from '../routes/city.js';
import { paintCity, cityFrame } from './cityMap.js';
import { GHOST_COLORS, GHOST_LETTERS } from '../game/activity.js';

export const COURSE_COLOR = '#ffb52e';
export const MAP_VIEWS = ['simple', 'painted', 'satellite', 'steepness', 'surface'];
export const DEFAULT_MAP = { view: '', near: false, turn: false, marks: true };
const NEAR_M = 260;             // close up: metres from the rider to the edge
const DARK = '#05070c', BEHIND = 'rgba(24,29,42,.62)';

// Colours tell steepness and surface apart, and so do the marks across the line.
// i18n-keys: Down | Flat | Easy | Moderate | Steep | Very steep | Paved | Cobbles | Gravel and dirt | Sand | Grass | Boards
export const GRADES = [[-0.02, '#5aa9ff', 'Down', 0], [0.01, '#5fc97e', 'Flat', 0], [0.04, '#ffe066', 'Easy', 1], [0.07, '#ff9f3f', 'Moderate', 2], [0.1, '#f2574a', 'Steep', 3], [Infinity, '#b565e6', 'Very steep', 4]];
export const gradeOf = (g) => GRADES.find(([to]) => g < to);
const PAVED = ['#5aa9ff', 'Paved', 0], DIRT = ['#ff9f3f', 'Gravel and dirt', 2];
const SURFACE = { cobbles: ['#c79bff', 'Cobbles', 3], gravel: DIRT, hardpack: DIRT, sand: ['#ffe066', 'Sand', 1], grass: ['#5fc97e', 'Grass', 4], 'wood-boards': ['#e07a5f', 'Boards', 1] };
export const surfaceOf = (id) => SURFACE[id] || PAVED;

// How far apart to put the distance marks: round numbers, never closer than `min`
// pixels. unit: metres in one km or mile. Every fifth is long and carries its number.
export function markStep(unit, scale, min = 11) {
  for (const n of [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50]) if (n * unit * scale >= min) return n * unit;
  return 100 * unit;
}
// Marks for one lap: [{ s: place on the line, d: distance from the start, side, long }].
// The way home on an out and back carries on counting, on the other side of the line.
export function lapMarks(L, type, unit, scale) {
  const step = markStep(unit, scale, type === 'outback' ? 14 : 11), out = [], len = type === 'outback' ? 2 * L : L;
  for (let i = 1; i * step < len - step * 0.3; i++) { const d = i * step; out.push({ s: d <= L ? d : 2 * L - d, d, side: d <= L ? 1 : -1, long: i % 5 === 0 }); }
  return out;
}

// Where the road passes well above another stretch of itself: [[from, to]], as places in points.
export function overpasses(points) {
  const CELL = 12, cells = new Map(), key = (i, j) => i * 100003 + j, out = [];
  points.forEach((p, n) => { const k = key(Math.floor(p.x / CELL), Math.floor(p.z / CELL)); cells.has(k) ? cells.get(k).push(n) : cells.set(k, [n]); });
  points.forEach((p, n) => {
    const i = Math.floor(p.x / CELL), j = Math.floor(p.z / CELL); let over = false;
    for (let a = i - 1; a <= i + 1 && !over; a++) for (let b = j - 1; b <= j + 1 && !over; b++) over = (cells.get(key(a, b)) || []).some((m) => p.y - points[m].y > 3 && Math.hypot(p.x - points[m].x, p.z - points[m].z) < 5);
    if (!over) return;
    const last = out[out.length - 1]; if (last && n - last[1] < 4) last[1] = n; else out.push([n, n]);
  });
  return out;
}

export class Minimap {
  constructor(canvas) { this.canvas = canvas; this.ctx = canvas.getContext('2d'); this.options = { ...DEFAULT_MAP }; this.unit = { m: 1000, text: (n) => String(n) }; }

  // world: the 3D scene, for the ground's shape and the picture from above
  // roam: a free ride (routes/city.js), whose road grows; before: streets ridden on other days
  setProfile(profile, iconColor = '#ffcc00', type = 'outback', world = null, roam = null) {
    Object.assign(this, { profile, iconColor, type, world, roam }); this.city = world?.city || roam?.city || null;
    this.climbs = detectClimbs(profile.segments); this.over = overpasses(profile.points);
    if (type === 'outback') this.climbs.push(...detectClimbs([...profile.segments].reverse().map((s) => ({ ...s, gradient: -(s.gradient || 0) }))).map((c) => ({ start: profile.totalLength - c.start })));
    this.resize();
  }
  setOptions(o) { Object.assign(this.options, o); this._layer = null; this._last = 0; }
  view() { return this.options.view || (globalThis.matchMedia?.('(max-width: 700px)').matches ? 'simple' : 'painted'); }

  resize() {
    const c = this.canvas, dpr = (this.dpr = Math.min(3, globalThis.devicePixelRatio || 1)), w = c.clientWidth || 200, h = c.clientHeight || 200;
    c.width = w * dpr; c.height = h * dpr; this.ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.W = w; this.H = h; this._layer = null; this._last = 0;
  }

  // The stretch of world on a layer: scale in pixels per metre, and its corner.
  _frame(at) {
    if (this.options.near) { const scale = Math.min(this.W, this.H) / 2 / NEAR_M, size = Math.hypot(this.W, this.H) * 1.5; return { scale, W: size, H: size, x0: at.x - size / 2 / scale, z0: at.z - size / 2 / scale, x: at.x, z: at.z }; }
    if (this.roam) { const id = this.city.id, world = CITIES[id] && worldAt(id, at.x, at.z); return { ...cityFrame(this.city, this.W, this.H, 14, (world || CITIES[id])?.box), x: 0, z: 0, world }; }
    const b = this.profile.bounds, pad = 18, bw = Math.max(1, b.maxX - b.minX), bh = Math.max(1, b.maxZ - b.minZ), scale = Math.min((this.W - pad * 2) / bw, (this.H - pad * 2) / bh);
    return { scale, W: this.W, H: this.H, x0: b.minX - (this.W / scale - bw) / 2, z0: b.minZ - (this.H / scale - bh) / 2, x: 0, z: 0 };
  }

  _draw(at) {
    const f = this._frame(at), c = document.createElement('canvas'), g = c.getContext('2d'); if (!g) return null;
    c.width = Math.round(f.W * this.dpr); c.height = Math.round(f.H * this.dpr); g.scale(this.dpr, this.dpr);
    const px = (p) => [(p.x - f.x0) * f.scale, (p.z - f.z0) * f.scale], view = this.view();
    g.fillStyle = '#1b2231'; g.fillRect(0, 0, f.W, f.H);
    if (this.city && !(view === 'satellite' && this.options.near)) paintCity(g, f, this.city, { plain: view !== 'painted' && view !== 'satellite', ridden: this.roam && this.before });
    else if (view === 'painted') this._paint(g, f);
    if (view === 'satellite' && !(this.city && !this.options.near)) { const pic = this.world?.overhead?.(f.x0 + f.W / 2 / f.scale, f.z0 + f.H / 2 / f.scale, f.W / 2 / f.scale, f.H / 2 / f.scale, Math.min(640, Math.round(f.W * 1.5))); if (pic) g.drawImage(pic, 0, 0, f.W, f.H); else this._paint(g, f); }

    if (this.roam) return { ...f, canvas: c };
    // ---- the course, over everything else
    const P = this.profile.points, L = this.profile.totalLength, step = this.options.near ? 1 : Math.max(1, Math.floor(P.length / 1200));
    const seen = (p, m = 40) => { const [x, y] = px(p); return x > -m && y > -m && x < f.W + m && y < f.H + m; };
    const line = P.filter((p, i) => i % step === 0 || i === P.length - 1 || p.gap || P[i + 1].gap);
    const stroke = (color, width, keep = () => true, pts = line, cap = 'round', c = g) => {
      c.strokeStyle = color; c.lineWidth = width; c.lineCap = cap; c.lineJoin = 'round'; c.beginPath(); let on = false;
      pts.forEach((p, i) => { if (!seen(p) || !keep(p)) { on = false; return; } if (p.gap) c.moveTo(...px(p)); else { if (!on) c.moveTo(...px(pts[Math.max(0, i - 1)])); c.lineTo(...px(p)); } on = true; });
      c.stroke();
    };
    // a dotted thread joins the two ends of a doorway
    g.setLineDash([2, 6]); g.lineCap = 'round'; for (const [color, w] of [[DARK, 4], ['#f1e6c8', 2]]) { g.strokeStyle = color; g.lineWidth = w; g.beginPath(); P.forEach((p, i) => { if (p.gap && i) { g.moveTo(...px(P[i - 1])); g.lineTo(...px(p)); } }); g.stroke(); } g.setLineDash([]);
    const wide = this.options.near ? 7 : Math.min(this.W, this.H) > 260 ? 5 : 4;
    stroke(DARK, wide + 3.5);
    const kinds = view === 'steepness' ? GRADES.map((k) => [k[1], (p) => gradeOf(p.gradient) === k, k[3]]) : view === 'surface' ? [PAVED, ...new Set(Object.values(SURFACE))].map((k) => [k[0], (p) => surfaceOf(p.surfaceId) === k, k[2]]) : [[COURSE_COLOR, () => true, 0]];
    for (const [color, keep] of kinds) stroke(color, wide, keep);
    // where the road crosses over itself, the upper one is drawn again on top (done: which part is behind you)
    const above = (c, done = () => false) => { for (const [a, b] of this.over) { const more = Math.ceil((wide + 3) / f.scale / 4), top = P.slice(Math.max(0, a - more), b + more + 1); stroke(DARK, wide + 3.5, undefined, top, 'butt', c); for (const [color, keep] of kinds) stroke(color, wide, keep, top, 'butt', c); stroke(BEHIND, wide, done, top, 'butt', c); } };
    above(g);

    const across = (s, a, b, color, width) => { const p = profileAt(this.profile, s), [x, y] = px(p), nx = -Math.sin(p.heading), ny = Math.cos(p.heading); g.strokeStyle = color; g.lineWidth = width; g.lineCap = 'butt'; g.beginPath(); g.moveTo(x + nx * a, y + ny * a); g.lineTo(x + nx * b, y + ny * b); g.stroke(); return [x, y, nx, ny]; };
    // dark ticks inside the line: the more, the steeper or the rougher
    if (kinds.length > 1) for (let s = 0; s < L; s += 30 / f.scale) { const p = profileAt(this.profile, s), n = kinds.find((k) => k[1](p))?.[2] || 0; if (seen(p)) for (let i = 0; i < n; i++) across(s + (i * 4) / f.scale, -wide / 2, wide / 2, DARK, 1.4); }
    // arrows the way the course runs; an out and back runs both ways
    else if (this.type !== 'outback') for (let s = 25 / f.scale; s < L; s += 46 / f.scale) { const p = profileAt(this.profile, s); if (!seen(p)) continue; const [x, y] = px(p); g.save(); g.translate(x, y); g.rotate(p.heading); g.strokeStyle = DARK; g.lineWidth = 1.5; g.beginPath(); g.moveTo(-1.6, -wide / 2); g.lineTo(1.6, 0); g.lineTo(-1.6, wide / 2); g.stroke(); g.restore(); }

    if (this.options.marks) {
      g.font = '700 10px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      for (const m of lapMarks(L, this.type, this.unit.m, f.scale)) {
        const p = profileAt(this.profile, m.s); if (!seen(p)) continue;
        const from = (wide / 2) * m.side, to = (wide / 2 + (m.long ? 8 : 4)) * m.side;
        across(m.s, from, to, DARK, 4); const [x, y, nx, ny] = across(m.s, from, to, '#fff', 2);
        if (m.long) { const at = (wide / 2 + 16) * m.side, n = this.unit.text(m.d / this.unit.m); g.lineWidth = 3; g.lineJoin = 'round'; g.strokeStyle = DARK; g.strokeText(n, x + nx * at, y + ny * at); g.fillStyle = '#fff'; g.fillText(n, x + nx * at, y + ny * at); }
      }
    }
    for (const c2 of this.climbs) { const [x, y] = px(profileAt(this.profile, c2.start)); g.beginPath(); g.moveTo(x, y - 6); g.lineTo(x + 6, y + 5); g.lineTo(x - 6, y + 5); g.closePath(); g.fillStyle = '#f2574a'; g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 1.4; g.stroke(); }
    const flag = (p, color) => { const [x, y] = px(p); g.beginPath(); g.arc(x, y, 4.5, 0, 7); g.fillStyle = color; g.fill(); g.strokeStyle = DARK; g.lineWidth = 1.5; g.stroke(); };
    if (this.type !== 'loop') flag(P[P.length - 1], this.type === 'outback' ? '#4cc2ff' : '#ff5b5b');
    flag(P[0], '#43d17a');
    return { ...f, canvas: c, above };
  }

  // An illustrated map: ground, hills, water, woods and houses.
  _paint(g, f) {
    const P = this.profile.points, land = this.world?.ground, few = P.filter((_, i) => i % Math.max(1, Math.floor(P.length / 260)) === 0), n = 44, small = document.createElement('canvas'), q = small.getContext('2d'); if (!q) return;
    small.width = small.height = n; const cell = f.W / n / f.scale, cellZ = f.H / n / f.scale, near = [], pic = q.createImageData(n, n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = f.x0 + (i + 0.5) * cell, z = f.z0 + (j + 0.5) * cellZ, wx = x + Math.sin(j * 0.9) * cell * 1.6, wz = z + Math.sin(i * 0.8 + j * 0.3) * cellZ * 1.6; let best = few[0], d = Infinity;
      for (const p of few) { const e = (p.x - wx) ** 2 + (p.z - wz) ** 2; if (e < d) { d = e; best = p; } }
      const b = BIOMES[best.biomeId] || BIOMES.mojave, y = land?.heightAt(x, z), wet = land?.sea && y != null && y < land.sea.level, up = y == null ? 0 : Math.max(-1, Math.min(1, (y - (land.heightAt(x + 25, z + 25) ?? y)) / 8));
      const col = wet ? 0x3f9fa8 : b.ground, k = wet ? 1 : 0.9 + up * 0.1;
      for (let c = 0; c < 3; c++) pic.data[(j * n + i) * 4 + c] = Math.min(255, (((col >> (16 - c * 8)) & 255) * 0.8 + [243, 226, 184][c] * 0.2) * k); pic.data[(j * n + i) * 4 + 3] = 255;
      near.push({ b, d: Math.sqrt(d), wet });
    }
    q.putImageData(pic, 0, 0); g.imageSmoothingEnabled = true; g.drawImage(small, 0, 0, f.W, f.H);
    // little trees and houses, always in the same places
    const gap = 13, sure = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5; return v - Math.floor(v); };
    const x1 = Math.floor((f.x0 * f.scale) / gap), z1 = Math.floor((f.z0 * f.scale) / gap);
    for (let j = z1; j * gap < f.z0 * f.scale + f.H; j++) for (let i = x1; i * gap < f.x0 * f.scale + f.W; i++) {
      const x = (i + sure(i, j) * 0.8) * gap - f.x0 * f.scale, y = (j + sure(j, i + 9) * 0.8) * gap - f.z0 * f.scale, at = near[Math.min(n - 1, Math.max(0, Math.floor((y / f.H) * n))) * n + Math.min(n - 1, Math.max(0, Math.floor((x / f.W) * n)))];
      if (at.wet || at.d * f.scale < 9) continue;
      const { woods, houses, color } = growing(at.b), r = sure(i + 3, j + 5);
      if (r < houses && at.d * f.scale < 40) { g.fillStyle = '#f0dfba'; g.fillRect(x - 3, y - 1, 6, 4.5); g.fillStyle = '#c4502f'; g.beginPath(); g.moveTo(x - 4, y - 1); g.lineTo(x, y - 4.5); g.lineTo(x + 4, y - 1); g.fill(); }
      else if (r > 1 - woods) { g.fillStyle = 'rgba(20,34,40,.35)'; g.beginPath(); g.arc(x + 1, y + 1, 3, 0, 7); g.fill(); g.fillStyle = color; g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill(); }
    }
  }

  // Free ride: the streets of this ride filled in, the road ahead bright, and the ways out of the next junction lit.
  _free(ctx, f, pos, px, junction, near) {
    const P = this.profile.points, w = near ? 7 : 3, line = (pts, colour, width) => { if (pts.length < 2) return; ctx.beginPath(); pts.forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](...px(p))); ctx.strokeStyle = colour; ctx.lineWidth = width; ctx.stroke(); }, edge = (e, colour, width) => line(this.city.edges[e].pts.map(([x, z]) => ({ x, z })), colour, width);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round'; let k = 0; while (k < P.length - 1 && P[k].s < pos) k++;
    for (const e of junction?.ridden.keys() || []) edge(e, '#ff8f5a', w * 0.75);
    const me = profileAt(this.profile, pos), end = junction ? pos + junction.dist : pos, on = P.slice(k).filter((p) => p.s <= end + (near ? NEAR_M * 1.2 : 700));
    if (junction) for (const x of junction.exits) { const E = this.city.edges[x.e], pts = (x.d > 0 ? E.pts : [...E.pts].reverse()).map(([a, b]) => ({ x: a, z: b })); let d = 0; const short = pts.filter((p, i) => { if (i) d += Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z); return i < 2 || d < 130; }); if (short.length === 2 && d > 130) { const [a, b] = short, g = 110 / Math.hypot(b.x - a.x, b.z - a.z); short[1] = { x: a.x + (b.x - a.x) * g, z: a.z + (b.z - a.z) * g }; } if (near) { line(short, DARK, w + 3); line(short, '#8fe3ff', w); } }
    line([me, ...on], DARK, w + 3.5); const steep = this.view() === 'steepness'; if (steep) [me, ...on].forEach((p, i, all) => i && line([all[i - 1], p], gradeOf(all[i - 1].gradient)[1], w)); else line([me, ...on], COURSE_COLOR, w);
    if (this.options.marks && near) for (let i = Math.max(1, Math.ceil(((pos - 900) / this.unit.m) * 10)), s; (s = (i * this.unit.m) / 10) < pos; i++) { const p = profileAt(this.profile, s), [x, y] = px(p), long = i % 5 === 0, a = -Math.sin(p.heading), b = Math.cos(p.heading), n = long ? 9 : 5; ctx.beginPath(); ctx.moveTo(x - a * n, y - b * n); ctx.lineTo(x + a * n, y + b * n); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke(); }
    const goal = this.roam.target; if (goal) { const [x, y] = px(goal); ctx.beginPath(); ctx.arc(x, y, near ? 8 : 5, 0, 7); ctx.fillStyle = '#ff5b5b'; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke(); }
  }

  // ghosts: [{ kind, pos }]. back: riding against the line. practice: an unfinished marker.
  render(pos, ghosts = [], back = false, practice = false, others = null, blocks = null, junction = null) {
    if (!this.profile || !this.ctx) return;
    const near = this.options.near, now = globalThis.performance?.now() ?? 0; if (now - (this._last || -1e9) < (near ? 30 : 90)) return; this._last = now;
    const { ctx, W, H } = this, me = profileAt(this.profile, pos), head = me.heading + (back ? Math.PI : 0);
    if (this._layer && this.roam && !near && CITIES[this.city.id] && worldAt(this.city.id, me.x, me.z) !== this._layer.world) this._layer = null; // through a doorway
    if (!this._layer || (near && Math.hypot(me.x - this._layer.x, me.z - this._layer.z) * this._layer.scale > Math.min(W, H) * 0.3)) this._layer = this._draw(me);
    const f = this._layer; if (!f) return;
    ctx.save(); ctx.clearRect(0, 0, W, H);
    if (near) { ctx.translate(W / 2, H * (this.options.turn ? 0.66 : 0.5)); if (this.options.turn) ctx.rotate(-Math.PI / 2 - head); ctx.translate(-(me.x - f.x0) * f.scale, -(me.z - f.z0) * f.scale); }
    ctx.drawImage(f.canvas, 0, 0, f.W, f.H);
    const px = (p) => [(p.x - f.x0) * f.scale, (p.z - f.z0) * f.scale], turned = near && this.options.turn ? Math.PI / 2 + head : 0;

    if (this.roam) this._free(ctx, f, pos, px, junction, near); else {
    // what is behind you, faded
    const P = this.profile.points, home = this.type === 'outback' && back, step = near ? 1 : Math.max(1, Math.floor(P.length / 500)), cut = (a, b) => this.profile.gaps?.some((s) => s >= a && s < b);
    ctx.strokeStyle = BEHIND; ctx.lineWidth = near ? 7 : 4; ctx.lineCap = 'butt'; ctx.lineJoin = 'round'; ctx.beginPath(); let on = false;
    for (let i = 0; i < P.length; i += step) { const p = P[i], done = home ? p.s >= pos : p.s <= pos; if (!done || (near && Math.hypot(p.x - me.x, p.z - me.z) > NEAR_M * 1.6)) { on = false; continue; } if (on && (p.gap || cut(P[i - step].s, p.s))) on = false; on ? ctx.lineTo(...px(p)) : ctx.moveTo(...px(p)); on = true; }
    ctx.stroke(); f.above(ctx, (p) => (home ? p.s >= pos : p.s <= pos));
    }

    // hard workout blocks still to come
    for (const [a, b] of blocks || []) { ctx.strokeStyle = '#ff4d3d'; ctx.lineWidth = near ? 5 : 3; ctx.beginPath(); for (let i = 0, n = Math.max(1, Math.ceil((b - a) / 25)); i <= n; i++) { const s = a + ((b - a) * i) / n; ctx[i && !cut(s - (b - a) / n, s) ? 'lineTo' : 'moveTo'](...px(profileAt(this.profile, s))); } ctx.stroke(); }

    // computer riders, as plain dots in their own colours
    for (const r of others || []) { const [x, y] = px(r.at || profileAt(this.profile, r.pos)); ctx.beginPath(); ctx.arc(x, y, near ? 5 : 3, 0, 7); ctx.fillStyle = r.color; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.stroke(); }

    // ghosts (on the map only, per spec), under the rider
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = 'bold 9px sans-serif';
    for (const g of [...ghosts].reverse()) {
      const [x, y] = px(profileAt(this.profile, g.pos)); ctx.save(); ctx.translate(x, y); ctx.rotate(turned);
      ctx.beginPath(); ctx.arc(0, 0, 6.5, 0, 7); ctx.fillStyle = GHOST_COLORS[g.kind] || '#fff'; ctx.fill(); ctx.strokeStyle = DARK; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = DARK; ctx.fillText(GHOST_LETTERS[g.kind] || '*', 0, 0.5); ctx.restore();
    }
    const [x, y] = px(me); ctx.translate(x, y); ctx.rotate(head);
    ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(-7, -7.5); ctx.lineTo(-3.5, 0); ctx.lineTo(-7, 7.5); ctx.closePath();
    ctx.lineWidth = 5; ctx.strokeStyle = DARK; ctx.lineJoin = 'round'; ctx.stroke();
    if (practice) { ctx.fillStyle = 'rgba(200,235,225,.45)'; ctx.fill(); ctx.setLineDash([3, 2]); } else { ctx.fillStyle = this.iconColor; ctx.fill(); }
    ctx.lineWidth = 1.6; ctx.strokeStyle = '#fff'; ctx.stroke();
    ctx.restore();
  }
}

// How wooded and how built-up a biome is, from what stands beside its roads.
const grown = new Map();
function growing(b) {
  if (!grown.has(b)) {
    let trees = 0, built = 0, dark = 0;
    for (const a of b.artifacts) { if (/tree|palm|pine|wood|cypress|bamboo|acacia|mangrove|deciduous/.test(a.type)) { trees += a.density || 1; if (/pine|wood|cypress/.test(a.type)) dark += a.density || 1; } if (/house|building|cottage|chalet|barn|hut|shop/.test(a.type)) built += a.every ? 1 : (a.density || 0) * 0.6; }
    const kind = b.artifacts.map((a) => a.type).join();
    grown.set(b, { woods: Math.min(0.75, trees * 0.14), houses: Math.min(0.8, built * 0.6), color: /cherry/.test(kind) ? '#e79bb2' : /autumn/.test(kind) ? '#c9632a' : dark > trees / 2 ? '#2f5d46' : '#5a8a3c' });
  }
  return grown.get(b);
}
