// Other riders on an ordinary ride. All of them are computer riders with made-up
// names, and the app says so. Only those within a few hundred metres of the player
// exist: they turn up and leave out of sight. They ride on the same physics as the
// player at their own watts, and never speed up or slow down to stay near.
//
// On a set course they follow the course, both ways. In a free ride each group has a
// road of its own through the same streets (the Roam the player's road is made with),
// so they cross in front of you and turn off.
import { ahead, profileAt } from '../routes/virtualRoute.js';
import { nearest, Roam } from '../routes/city.js';
import { surfaceCrr } from '../physics/surfaces.js';
import { createPhysics, computeCdA, totalMass } from '../physics/engine.js';
import { computeBikeSpec, defaultBike } from '../profile/garage.js';
import { makeRiders, rng } from './field.js';

export const AMOUNT = { off: 0, some: 0.5, busy: 1 };
const REACH = 460, STREETS = 420, BEHIND = 0.8; // what someone in the slipstream needs
// REACH, STREETS: metres round the player where riders exist: on a course, and in streets
const HALF = 2.25, GAP = 2.3;         // the outermost place on the road; metres from wheel to wheel in a group
const TICK = 0.25;                    // seconds between looks around
const swing = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// The same 200 people every time, so that you get to know some. Each world has its own seventy regulars.
let everyone = null;
export const people = () => (everyone ||= named(makeRiders({ seed: 4711, size: 200 })));
function named(list) { const had = new Set(); for (const p of list) { const [first, ...last] = p.name.split(' '); for (let k = 0; had.has(p.name); k++) p.name = `${first} ${'BDJLMRSTV'[(p.id + k) % 9]}. ${last.join(' ')}`; had.add(p.name); } return list; }
export function regulars(place) {
  let h = 7; for (const ch of String(place)) h = (Math.imul(h, 31) + ch.charCodeAt(0)) | 0;
  const r = rng(h); return people().map((p) => [r(), p]).sort((a, b) => a[0] - b[0]).slice(0, 70).map((x) => x[1]);
}
// Busiest after work and at weekends, quiet at night: a share of the full number, by the reader's own clock.
export function busyAt(date) {
  const h = date.getHours(), free = date.getDay() % 6 === 0;
  return h < 5 ? 0.5 : h >= 17 && h < 21 ? 1 : free && h >= 7 && h < 17 ? 1 : 0.75;
}

export class Traffic {
  // course: { profile, type, total } or, in a free ride, city: its streets. place: which world, for its regulars.
  // max: how many at the busiest. w20: the player's best 20 minutes in W/kg.
  constructor({ course = null, city = null, place = '', max = 25, w20 = 2.8, now = new Date(), random = Math.random }) {
    Object.assign(this, { course, city, max, w20, random, groups: [], gone: new Map(), time: 0, wait: 0, look: 0, thin: 1 });
    this.busy = busyAt(now); this.locals = regulars(place); this.spec = computeBikeSpec(defaultBike());
  }
  get size() { return this.groups.reduce((n, g) => n + g.riders.length, 0); }
  get want() { return Math.round(this.max * this.busy * this.thin); }

  // me: { x, y, z, heading: the way the player faces, v, pos, dir, road: the player's own Roam, others: [{ x, y, z, h, v }] to keep off }
  step(dt, me) {
    this.time += dt; const m = this.me, leapt = !m || Math.hypot(me.x - m.x, me.z - m.z) > 60; this.me = me;
    if (leapt) { this.groups = []; for (let i = 0; i < 90 && this.size < this.want; i++) this._arrive(me, true); } // the start, or through a doorway: everyone is new
    for (const g of this.groups) this._ride(g, dt, me);
    if ((this.look -= dt) > 0) return; this.look = TICK;
    this._giveWay(me);
    const far = this.city ? STREETS : REACH, over = this.size - this.want;
    const was = this.groups; this.groups = was.filter((g) => g.away < (over > 4 ? far * 0.45 : far) || (g.away < far + 60 && g.riders.some((x) => Math.hypot(x.at.x - me.x, x.at.z - me.z) < far)));
    for (const g of was) if (!this.groups.includes(g)) for (const x of g.riders) this.gone.set(x.person.id, this.time);
    if ((this.wait -= TICK) <= 0 && this.size < this.want) { this.wait = 0.5; this._arrive(me, false); }
  }

  // ---- who, and where they come from ----
  _pick(n) {
    const taken = new Set(this.groups.flatMap((g) => g.riders.map((x) => x.person.id))), free = (list) => list.filter((p) => !taken.has(p.id) && !(this.time - this.gone.get(p.id) < 180)), r = this.random;
    const from = free(r() < 0.7 ? this.locals : people()); if (from.length < n) return null;
    // a few more near the player's own level, so there is someone to chase
    const first = Array.from({ length: r() < 0.35 ? 6 : 1 }, () => from[Math.floor(r() * from.length)]).sort((a, b) => Math.abs(a.w20 - this.w20) - Math.abs(b.w20 - this.w20))[0];
    return [first, ...from.filter((p) => p !== first).sort((a, b) => Math.abs(a.w20 - first.w20) - Math.abs(b.w20 - first.w20)).slice(0, n - 1)]; // people of one strength ride together
  }
  _arrive(me, fresh) {
    const r = this.random, k = r(), list = this._pick(Math.min(k < 0.62 ? 1 : k < 0.8 ? 2 : 3 + Math.floor(r() * 4), Math.max(1, this.want - this.size))); if (!list) return;
    const lead = list[0], cda = computeCdA({ shoulderWidthCm: 45, ...lead }, this.spec), base = lead.w20 * (0.6 + r() * 0.32) * lead.weightKg; // anything from an easy spin to a hard tempo
    const g = { base, f: 1, v: 0, pos: 0, dir: 1, back: 0, mood: 'ride', until: 15 + r() * 80, cap: Infinity, phys: createPhysics({ massKg: totalMass(lead, this.spec), cda, airDensity: this.course?.airDensity || 1.22, drivetrainEfficiency: this.spec.drivetrainEfficiency }) };
    const two = list.length === 2 && r() < 0.5, lane = 1.2 + r() * 0.65;
    g.riders = list.map((person, i) => ({ id: 1000 + person.id, person, slot: i, off: (two ? i * 0.4 : i * GAP), lane: two ? 1.05 + i * 0.85 : list.length > 1 ? 1.75 : lane, home: two ? 1.05 + i * 0.85 : list.length > 1 ? 1.75 : lane, wave: 0, shy: r() }));
    g.two = two; g.length = Math.max(...g.riders.map((x) => x.off));
    const against = r() < 0.34;
    if (!(this.city ? this._onStreet(g, me, fresh, against) : this._onCourse(g, me, fresh, against))) return;
    const st = this._place(g, 0); for (let i = 0; i < 60; i++) g.v = g.phys.step(g.v || 5, this._watts(g, st.gradient * g.dir), st.gradient * g.dir, this._crr(st), 1).v; // already at speed
    g.watts = g.shown = g.base; for (const x of g.riders) { x.v = g.v; x.now = x.lane; }
    this._put(g); this.groups.push(g);
  }
  // How far along: anywhere at the start; later those who are slower ahead, those who are faster behind, always far off.
  _dist(g, me, fresh, against, far) {
    const r = this.random; if (fresh) { const d = 18 + r() ** 1.6 * (far - 50); return against || r() < 0.55 ? d : -d; }
    if (against) return far - 15 - r() * 100;
    const v = 7 + (g.base / g.phys.config.massKg - 1.6) * 2.4; // near enough, on the flat
    return v > me.v ? -(210 + r() * (far - 235)) : 290 + r() * (far - 310);
  }
  _onCourse(g, me, fresh, against) {
    const { type, total: L } = this.course, d = this._dist(g, me, fresh, against, REACH); let p = me.pos + me.dir * d;
    if (type === 'loop') { if (Math.abs(d) > L * 0.45) return false; p = ((p % L) + L) % L; } else if (p < 40 || p > L - 40) return false;
    g.pos = p; g.dir = against ? -me.dir : me.dir; g.riders.forEach((x) => { x.home = x.lane; }); return true;
  }
  _onStreet(g, me, fresh, against) {
    const r = this.random, P = me.road?.profile, legs = me.road?.legs; let at = null, d = 1;
    if (P && r() < 0.65) { // on the player's own road
      const s = me.pos + this._dist(g, me, fresh, against, STREETS); if (s > 5 && s < P.totalLength - 5) {
        const p = P.points.find((q) => q.s >= s && q.at != null), l = p && legs[p.leg];
        if (l) { d = against ? -l.d : l.d; at = { e: l.e, at: against ? this.city.edges[l.e].len - p.at : p.at }; }
      }
    }
    if (!at) { // or any street round about
      const a = r() * Math.PI * 2, far = (fresh ? 30 : 250) + r() * (STREETS - (fresh ? 60 : 280)), x = me.x + Math.cos(a) * far, z = me.z + Math.sin(a) * far;
      at = nearest(this.city, x, z); d = r() < 0.5 ? 1 : -1; if (!at) return false; if (d < 0) at = { ...at, at: this.city.edges[at.e].len - at.at };
    }
    if (this.city.edges[at.e].door) return false;
    g.road = new Roam(this.city, { e: at.e, at: Math.max(0, at.at), d }); g.road.random = r; g.road.surprise = r() < 0.6; g.pos = g.length + 1;
    const q = profileAt(g.road.profile, g.pos), away = Math.hypot(q.x - me.x, q.z - me.z); return away > (fresh ? 18 : 215) && away < STREETS;
  }

  // ---- riding ----
  _profile(g) { return g.road ? g.road.profile : this.course.profile; }
  _place(g, on) { return ahead(this._profile(g), g.pos, on * g.dir, !g.road && this.course.type === 'loop'); }
  _crr(st) { return Math.max(0.0015, surfaceCrr(st.surfaceId) + this.spec.crr - 0.004); }
  _watts(g, grade) { return g.v > 15 && grade < -0.04 ? g.base * 0.1 : g.base * g.f * (1 + Math.max(-0.3, Math.min(0.25, grade * 4))); }

  _ride(g, dt, me) {
    const r = this.random, st = this._place(g, 0), grade = st.gradient * g.dir;
    if ((g.until -= dt) <= 0) this._mood(g, st);
    const watts = g.mood === 'stop' ? 0 : this._watts(g, grade); let v = g.phys.step(g.v, watts, grade, this._crr(st), dt).v;
    if ((g.peek = (g.peek || 0) - dt) <= 0) { g.peek = 0.3; g.bend = this._bend(g); }
    const cap = Math.min(g.cap, g.bend, g.mood === 'stop' ? 0 : Infinity); if (v > cap) v = Math.max(cap, g.v - 2.6 * dt); g.v = Math.max(0, v); g.watts = v >= cap && cap < Infinity ? watts * 0.2 : watts; g.shown += (g.watts - g.shown) * Math.min(1, dt / 8);
    g.pos += g.v * dt * g.dir; if (g.v > 0.2) g.turn = (g.turn ?? 25 + r() * 50) - dt;
    if (g.road) { if (g.road.profile.totalLength < g.pos + 250) g.road.grow(g.pos); }
    else if (this.course.type === 'loop') { const L = this.course.total; g.pos = ((g.pos % L) + L) % L; }
    else if ((g.dir > 0 ? this.course.total - g.pos : g.pos) < 25 && g.mood !== 'stop') { g.mood = 'stop'; g.until = Infinity; } // the end of the road
    // the front rider drops to the back of the line now and then
    if (g.turn <= 0 && g.riders.length > 2) { g.turn = 30 + r() * 50; for (const x of g.riders) { x.slot = (x.slot + g.riders.length - 1) % g.riders.length; x.drop = x.slot === g.riders.length - 1; } }
    const split = g.two && (g.mood === 'stop' || g.riders.some((x) => x.lane !== x.home)); // side by side only while there is room
    for (const x of g.riders) {
      const to = g.two ? x.slot * (split ? GAP : 0.4) : x.slot * GAP, step = Math.max(-0.9 * dt, Math.min(0.9 * dt, to - x.off)); x.off += step; if (Math.abs(to - x.off) < 0.5) x.drop = false;
      const lane = g.mood === 'stop' ? HALF : x.drop ? 1.05 : x.lane; x.now = (x.now ?? lane) + Math.max(-0.7 * dt, Math.min(0.7 * dt, lane - (x.now ?? lane)));
      x.v = Math.max(0, g.v - step / Math.max(dt, 1e-3)); x.wave = Math.max(0, x.wave - dt);
    }
    this._put(g, dt);
    for (const x of g.riders) { // a wave for about one in three, once
      if (x.greeted || g.mood === 'stop') continue; const dx = x.at.x - me.x, dz = x.at.z - me.z; if (dx * dx + dz * dz > 700) continue;
      const on = Math.cos(x.at.heading + (g.dir < 0 ? Math.PI : 0) - me.heading); if (Math.abs(on) < 0.7) continue; x.greeted = true; if (x.shy < 0.35) x.wave = 2.2;
    }
  }
  _put(g, dt = null) {
    const P = this._profile(g), L = P.totalLength, round = !g.road && this.course.type === 'loop'; g.away = Infinity;
    for (const x of g.riders) {
      let s = g.pos - x.off * g.dir; if (round) s = ((s % L) + L) % L; x.at = profileAt(P, s);
      const turn = dt == null ? 0 : swing(x.at.heading - x.h), most = 2.6 * dt; x.h = Math.abs(turn) > most ? x.h + Math.sign(turn) * most : x.at.heading; x.at.heading = x.h; // nobody spins round on the spot
      g.away = Math.min(g.away, Math.hypot(x.at.x - this.me.x, x.at.z - this.me.z));
    }
  }
  // What they do next: mostly ride on, a little harder or easier; at times a sprint, or a stop at the roadside.
  _mood(g, st) {
    const k = this.random(), ok = !st.built && Math.abs(st.gradient) < 0.05;
    if (g.mood !== 'stop' && k < 0.07 && ok) { g.mood = 'stop'; g.until = 20 + this.random() * 40; }
    else if (k > 0.9 && g.riders.length < 3 && st.gradient * g.dir < 0.03) { g.mood = 'sprint'; g.f = 2.1; g.until = 9 + this.random() * 8; }
    else { g.mood = 'ride'; g.f = 0.9 + this.random() * 0.2; g.until = 40 + this.random() * 90; }
  }
  // As fast as the bends ahead allow.
  _bend(g) {
    let cap = Infinity, last = this._place(g, 0), from = 0;
    for (const to of [6, 12, 20, 32, 48]) { const q = this._place(g, to), turn = Math.abs(swing(q.heading - last.heading)); if (turn > 0.15) cap = Math.min(cap, Math.sqrt(Math.max(3.2, Math.sqrt(3.4 * (to - from) / turn)) ** 2 + 5 * from)); last = q; from = to; }
    return cap;
  }

  // Look around: pass somebody slower where there is room, wait behind where there is not,
  // and let whoever comes from the side go first.
  _giveWay(me) {
    const all = [{ me: true, x: me.x, z: me.z, y: me.y, h: me.heading, v: me.v, lane: 0 }]; for (const o of me.others || []) all.push({ ...o, me: true });
    for (const g of this.groups) for (const x of g.riders) { const h = x.at.heading + (g.dir < 0 ? Math.PI : 0); all.push({ g, r: x, x: x.at.x - Math.sin(h) * x.now, z: x.at.z + Math.cos(h) * x.now, y: x.at.y, h, v: x.v, id: x.id }); }
    for (const a of all) {
      if (!a.r) continue; const { g, r } = a, first = r === g.riders.reduce((p, q) => (q.off < p.off ? q : p)); if (first) g.cap = Infinity; if (g.mood === 'stop' || r.drop) continue;
      const fx = Math.cos(a.h), fz = Math.sin(a.h), near = [];
      for (const b of all) {
        if (b.g === g) continue; const dx = b.x - a.x, dz = b.z - a.z; if (Math.abs(dx) > 60 || Math.abs(dz) > 60 || Math.abs(b.y - a.y) > 4) continue;
        const along = dx * fx + dz * fz, out = dz * fx - dx * fz, same = Math.cos(b.h - a.h), on = b.v * same;
        if (Math.abs(same) < 0.8) { // crossing
          const side = b.v * Math.sin(b.h - a.h); if (first && along > 0 && along < 5 + a.v * 1.8 && out * side < 0 && Math.abs(out) < 3 + Math.abs(side) * 1.6 && (b.me || b.id < a.id)) g.cap = Math.min(g.cap, along < 7 ? 0.5 : 3); continue;
        }
        if (along > -2.5 && along < 3 + Math.max(0, a.v - on) * 3) near.push({ along, out, on });
      }
      const shut = (lane) => near.filter((b) => Math.abs(b.out - (lane - r.now)) < 0.72); let to = null;
      for (const lane of [r.home, 1.15, 1.95, -1]) if (!shut(lane).length) { to = lane; break; }
      if (to == null) { to = r.now; if (first) for (const b of shut(r.now)) if (b.along > 0) g.cap = Math.min(g.cap, Math.max(0, b.on)); }
      r.lane = to;
    }
  }

  // ---- for the screen ----
  // Everyone: { id, pos, dir, lane, v, watts, rider, color, at, waving }.
  onRoad() {
    return this.groups.flatMap((g) => g.riders.map((x) => ({ id: x.id, pos: g.pos, dir: g.dir, lane: x.now, v: x.v, watts: x.off > 1 ? g.watts * BEHIND : g.watts, rider: x.person.rider, color: x.person.color, at: x.at, waving: x.wave > 0.4, name: x.person.name })));
  }
  // Those going your way, the nearest few, from the one farthest ahead to the one farthest behind. gap in metres, + is ahead.
  nearby(n = 4, far = 300) {
    const me = this.me; if (!me) return []; const out = [];
    for (const g of this.groups) for (const x of g.riders) {
      const h = x.at.heading + (g.dir < 0 ? Math.PI : 0); if (Math.cos(h - me.heading) < (g.road ? 0.5 : -2) || (!g.road && g.dir !== me.dir)) continue;
      let gap; if (g.road) { const dx = x.at.x - me.x, dz = x.at.z - me.z; gap = Math.hypot(dx, dz) * (dx * Math.cos(me.heading) + dz * Math.sin(me.heading) < 0 ? -1 : 1); if (Math.abs(-dx * Math.sin(me.heading) + dz * Math.cos(me.heading)) > 40) continue; }
      else { const L = this.course.total; gap = (x.at.s - me.pos) * me.dir; if (this.course.type === 'loop') gap = ((((gap + L / 2) % L) + L) % L) - L / 2; }
      if (Math.abs(gap) <= far) out.push({ id: x.id, name: x.person.name, land: x.person.land, color: x.person.color, wkg: (x.off > 1 ? BEHIND : 1) * g.shown / x.person.weightKg, gap });
    }
    return out.sort((a, b) => Math.abs(a.gap) - Math.abs(b.gap)).slice(0, n).sort((a, b) => b.gap - a.gap);
  }
}
