// Computer riders: a race field, or one pacer. They ride on the same physics as
// the player and never speed up or slow down to stay near. Every name is made up.
import { profileAt } from '../routes/virtualRoute.js';
import { lapPos } from '../routes/course.js';
import { surfaceCrr } from '../physics/surfaces.js';
import { createPhysics, computeCdA, totalMass } from '../physics/engine.js';
import { computeBikeSpec, defaultBike } from '../profile/garage.js';
import { defaultRider } from '../profile/customize.js';
import { OUTFITS, applyOutfit } from '../profile/clothing.js';
import { randomFace } from '../profile/face.js';

// Best 20 minutes in W/kg from a year of Zwift riding, by sex and age:
// [lowest 10%, average, top 10%]. Zwift Insider, 2026-08-27,
// https://zwiftinsider.com/gcn-power-data-video/ (it covers every rider, not
// only racers, and says true best efforts are probably a little higher).
export const POPULATION = {
  m: { 20: [1.95, 3.09, 4.32], 30: [1.86, 2.93, 4.05], 40: [1.83, 2.84, 3.89], 50: [1.73, 2.67, 3.63], 60: [1.61, 2.45, 3.32], 70: [1.36, 2.16, 2.97] },
  f: { 20: [1.69, 2.65, 3.70], 30: [1.57, 2.51, 3.50], 40: [1.55, 2.47, 3.42], 50: [1.48, 2.34, 3.22], 60: [1.38, 2.18, 3.00], 70: [1.19, 1.92, 2.69] }
};
// How many of each: our own guess, since the article gives no counts.
const AGE_SHARE = [[20, 0.14], [30, 0.24], [40, 0.29], [50, 0.21], [60, 0.09], [70, 0.03]], MEN = 0.8;
export const CATEGORIES = { a: [4, 9], b: [3.2, 4], c: [2.5, 3.2], d: [0, 2.5] };
export const PACERS = [1.5, 2, 2.5, 3, 3.5, 4, 4.5];
const PACER_NAMES = ['Odile', 'Bruno', 'Inès', 'Casimir', 'Philippa', 'Anselm', 'Valentine'];

const NAMES = {
  FR: [['Lucien', 'Armand', 'Théo', 'Basile'], ['Odette', 'Manon', 'Élise', 'Colette'], ['Rouvelan', 'Batignol', 'Pédalier', 'Montverne']],
  GB: [['Alfie', 'Rupert', 'Callum', 'Owen'], ['Harriet', 'Poppy', 'Isla', 'Freya'], ['Wheelwright', 'Oakhurst', 'Pennyfield', 'Thistlewood']],
  DE: [['Emil', 'Jonas', 'Falk', 'Henrik'], ['Greta', 'Lotte', 'Frieda', 'Antje'], ['Radmacher', 'Lindental', 'Speichert', 'Bergwald']],
  IT: [['Matteo', 'Dario', 'Elio', 'Renzo'], ['Chiara', 'Bianca', 'Ornella', 'Ilaria'], ['Bellavento', 'Pedaletti', 'Montefosco', 'Ruotani']],
  ES: [['Mateo', 'Íñigo', 'Joaquín', 'Rafael'], ['Lucía', 'Carmela', 'Inés', 'Marisol'], ['Cuestarriba', 'Piñonero', 'Valdeviento', 'Llanera']],
  US: [['Wyatt', 'Caleb', 'Marcus', 'Dale'], ['Savannah', 'Maya', 'Joanna', 'Tess'], ['Spokely', 'Brightwater', 'Crankshaw', 'Fairlane']],
  JP: [['Haruto', 'Kenji', 'Sota', 'Riku'], ['Yui', 'Hana', 'Sakura', 'Mio'], ['Sakamichi', 'Kazehaya', 'Yamanobe', 'Wadachi']],
  PL: [['Kacper', 'Witold', 'Bartek', 'Oskar'], ['Zofia', 'Hanna', 'Jagoda', 'Ewa'], ['Kółkowski', 'Górnowicz', 'Szprychalski', 'Wiatrak']],
  HR: [['Luka', 'Borna', 'Tin', 'Jakov'], ['Petra', 'Lana', 'Mirta', 'Nika'], ['Pedalić', 'Brdarić', 'Kotačević', 'Vjetrović']],
  BR: [['Thiago', 'Caio', 'Davi', 'Renan'], ['Larissa', 'Beatriz', 'Yara', 'Helena'], ['Ladeira', 'Pedalada', 'Ventania', 'Serrano']]
};
const COUNTRIES = Object.keys(NAMES);
// Poster colours, so a bunch belongs in the painted world.
const JERSEYS = ['#b8402b', '#d9793a', '#e0b04a', '#8a9a4b', '#3f7561', '#2f8a8f', '#33466f', '#5f7fae', '#7a4a6b', '#a65568', '#8a4f2c', '#efe2c0', '#2b2f3a', '#c9a27a'];

// The same seed always gives the same riders, so a race can be ridden again.
export function rng(seed) {
  let a = seed >>> 0;
  const next = () => { a = (a + 0x6d2b79f5) | 0; let x = Math.imul(a ^ (a >>> 15), 1 | a); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
  next.of = (list) => list[Math.floor(next() * list.length)];
  next.bell = () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());
  return next;
}
const share = (r) => { let x = r(); for (const [age, p] of AGE_SHARE) { if ((x -= p) < 0) return age; } return 40; };
// A bell curve through the published middle, with the spread its two ends give.
function strength(r, sex, age) { const [lo, mid, hi] = POPULATION[sex][age]; return Math.max(0.8, mid + r.bell() * (hi - lo) / 2.563); }

// who: 'all', 'age', 'level' (near yours) or 'a' to 'd'.
export function makeRiders({ seed, size, who = 'all', me = {} }) {
  const r = rng(seed), age = Math.min(70, Math.max(20, Math.floor((me.age || 40) / 10) * 10)), out = [], names = new Set();
  const [lo, hi] = CATEGORIES[who] || (who === 'level' ? [me.w20 - 0.45, me.w20 + 0.45] : [0, 9]);
  for (let tries = 0; out.length < size; tries++) {
    const sex = who === 'age' && (me.sex === 'male' || me.sex === 'female') ? me.sex[0] : r() < MEN ? 'm' : 'f', at = who === 'age' ? age : share(r);
    let w20 = strength(r, sex, at);
    if (w20 < lo || w20 > hi) { if (tries < size * 400) continue; w20 = Math.max(0.8, lo) + r() * (Math.min(hi, 6) - Math.max(0.8, lo)); } // very strong or weak riders have few near their level
    let p; for (let k = 0; k < 9; k++) { p = person(r, { id: out.length, sex, age: at, w20 }); if (!names.has(p.name)) break; }
    names.add(p.name); out.push(p);
  }
  return out;
}
function person(r, base) {
  const land = r.of(COUNTRIES), [men, women, last] = NAMES[land], man = base.sex === 'm', type = r.of(['climber', 'sprinter', 'steady', 'steady']);
  const heightCm = Math.round((man ? 178 : 165) + r.bell() * 6.5), bmi = (man ? 23.8 : 22.6) + r.bell() * 1.8 + { climber: -1.4, sprinter: 1.2, steady: 0 }[type];
  const rider = defaultRider();
  rider.snapToPlayer = false; rider.clothing = applyOutfit(r.of(Object.keys(OUTFITS).filter((k) => k !== 'mad-max')));
  Object.assign(rider.clothing.jersey, { color: r.of(JERSEYS), accent: r.of(['#f4e6c4', '#ffffff', '#1c2b45', '#e8b83a']), pattern: r.of(['solid', 'stripes', 'blocks', 'dots']) });
  Object.assign(rider.face, { skinTone: r.of(['#f1cba8', '#d8a07a', '#b97d56', '#8d5a3b', '#5f3b28']), hairStyle: man ? r.of(['short', 'short', 'bald', 'long']) : r.of(['long', 'topknot', 'short']), hairColor: r.of(['#2a1c12', '#5a3a1e', '#b98a4a', '#a33d1f', '#8b8b8b']), facialHair: man ? r.of(['none', 'none', 'stubble', 'mustache', 'handlebar', 'beard']) : 'none' });
  rider.body = { heightCm, build: r.of(['slim', 'regular', 'regular', 'stocky']), shoulderWidthCm: man ? 46 : 41, figure: man ? 'a' : 'b' };
  rider.face.features = land === 'JP' ? 'three' : ['#8d5a3b', '#5f3b28'].includes(rider.face.skinTone) ? 'two' : rider.face.skinTone === '#f1cba8' ? 'one' : 'mix';
  // a face of their own, from a second row of chance so that the race itself stays as it was
  let n = heightCm * 7919 + (base.id + 1) * 104729, own; const chance = () => (n = (n * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 6; i++) chance();
  own = randomFace(rider.face, { rand: chance, beards: 0 });
  for (const k of ['faceShape', 'noseType', 'browType', 'mouthType', 'eyeColor', 'age', 'glasses', 'lens', 'glassesColor']) rider.face[k] = own[k];
  rider.face.browColor = rider.face.facialHairColor = rider.face.hairColor; rider.face.tune = { ...own.tune, lipTint: 0, liner: 0, eyeShadow: 0 };
  return { ...base, name: `${r.of(man ? men : women)} ${r.of(last)}`, land, type, habit: r.of(['steady', 'steady', 'early', 'late', 'attack']), heightCm, weightKg: Math.round(Math.max(18, bmi) * (heightCm / 100) ** 2), rider, lane: 0, color: rider.clothing.jersey.color };
}

// Watts per kg a rider can hold for `seconds`, from their best 20 minutes.
export const holdFor = (w20, seconds) => w20 * (Math.min(4 * 3600, Math.max(240, seconds)) / 1200) ** -0.07;

// Riding close behind someone saves up to a third of the air drag.
export const draftFactor = (gap) => (gap == null || gap < 0.3 || gap > 10 ? 1 : 1 - 0.32 * Math.min(1, 1 - (gap - 2) / 8));

const EDGE = 2.1; // metres from the middle of the road to its outermost rider
const DT = 0.25, REF_TYRE_CRR = 0.004;

export class Field {
  // course: { profile, type, total, lapLen, airDensity }. laps: the race length.
  // kind: 'mass', 'tt' (starts 15 s apart, no drafting) or 'pacer'.
  constructor({ kind, course, riders, laps = 1, draft = false, seed = 1 }) {
    Object.assign(this, { kind, course, laps, draft: draft && kind === 'mass' });
    this.length = kind === 'pacer' ? Infinity : laps * course.lapLen;
    const spec = computeBikeSpec(defaultBike()), r = rng(seed ^ 0x9e37);
    this.riders = riders.map((p, i) => {
      const cda = computeCdA({ shoulderWidthCm: 45, ...p }, spec);
      return { ...p, d: 0, v: 0, t: 0, energy: 0, wander: 0, finish: null, draftBy: 1, cda, lane: p.lane || [-1.9, -1.15, 1.15, 1.9][i % 4], row: 1 + (i >> 2), crr: spec.crr - REF_TYRE_CRR,
        head: kind === 'tt' ? (Math.floor(riders.length / 2) - i) * 15 : 0, trace: kind === 'tt' ? [0] : null,
        phys: createPhysics({ massKg: totalMass(p, spec), cda, airDensity: course.airDensity, drivetrainEfficiency: spec.drivetrainEfficiency }), r: rng((r() * 2 ** 32) >>> 0) };
    });
    this.time = 0; this._left = 0; this.me = { d: 0, draftBy: 1 };
    if (kind !== 'pacer') this._setTargets();
    if (kind === 'tt') for (const x of this.riders) for (let t = 0; t < x.head; t += DT) this._ride(x); // those who started earlier; the later ones are only shown late
  }

  // What each can hold depends on how long the race takes them: found by riding a middling rider over it first.
  _setTargets() {
    const mid = [...this.riders].sort((a, b) => a.w20 - b.w20)[this.riders.length >> 1], ghost = { ...mid, habit: 'none', target: holdFor(mid.w20, 2400) * mid.weightKg };
    while (ghost.d < this.length && ghost.t < 6 * 3600) this._ride(ghost, 1);
    for (const x of this.riders) x.target = holdFor(x.w20, ghost.t * (mid.w20 / x.w20) ** 0.6) * x.weightKg;
  }

  at(d) { // along the race -> a place on the line; a lap may go against it
    const { type, total, lapLen } = this.course;
    if (type === 'oneway') return { pos: Math.min(total, d), dir: 1 };
    return lapPos(type, total, d >= this.length ? lapLen : ((d % lapLen) + lapLen) % lapLen);
  }

  _watts(x, grade, dt) {
    const uphill = Math.max(-0.3, Math.min(0.18, grade * 4));
    if (x.pacer) { // a little harder uphill, and evened out over the next minute, so the average holds
      const owed = (x.target * x.t - x.energy) / 60;
      return Math.max(0, x.target * (1 + uphill) + Math.max(-0.5, Math.min(0.5, owed / x.target)) * x.target);
    }
    x.wander += (-x.wander * 0.05 + (x.r() - 0.5) * 0.09) * dt;
    const done = x.d / this.length, left = this.length - x.d;
    let f = 1 + uphill * (x.type === 'climber' ? 1.2 : 1) + x.wander;
    if (x.habit === 'early') f *= 1.1 - 0.17 * done; else if (x.habit === 'late') f *= 0.95 + 0.1 * done;
    else if (x.habit === 'attack') f *= grade > 0.03 ? 1.12 : 0.97;
    if (left < 250 && Number.isFinite(left)) f *= x.type === 'sprinter' ? 1.8 : 1.35;
    if (x.v > 15 && grade < -0.04) f = 0.1;
    return x.target * Math.max(0, f);
  }

  _ride(x, dt = DT) {
    const { pos, dir } = x.track ? x.track(x.d) : this.at(x.d), st = profileAt(this.course.profile, pos), grade = st.gradient * dir;
    const watts = this._watts(x, grade, dt), before = x.d;
    x.phys.config.cda = x.cda * x.draftBy;
    for (let left = dt; left > 0; left -= 0.1) { const h = Math.min(0.1, left); x.v = x.phys.step(x.v, watts, grade, Math.max(0.0015, surfaceCrr(st.surfaceId) + x.crr), h).v; x.d += x.v * h; }
    x.t += dt; x.energy += watts * dt; x.watts = watts;
    if (x.finish == null && x.d >= this.length) x.finish = x.t - dt + dt * (this.length - before) / Math.max(0.01, x.d - before);
    if (x.trace && x.t >= x.trace.length) x.trace.push(x.d);
  }

  // dt of race time; myD: how far the player is.
  step(dt, myD) {
    this.time += dt; this.me.d = myD; this._left += dt;
    while (this._left >= DT) {
      this._left -= DT;
      if (this.draft) this._drafts();
      if (this.kind !== 'pacer') this._spread();
      for (const x of this.riders) if (x.d < this.length + 200) this._ride(x);
    }
  }
  // Keep riders from riding through one another, or through the player in the middle.
  _spread() {
    const all = [...this.riders, this.me].sort((a, b) => b.d - a.d);
    for (let i = 1; i < all.length; i++) for (let j = i - 1; j >= 0 && all[j].d - all[i].d < 2; j--) {
      const a = all[i], b = all[j], ga = a.lane ?? 0, gb = b.lane ?? 0, near = 0.7 - Math.abs(ga - gb);
      if (near <= 0) continue;
      const way = ga === gb ? (a.id % 2 ? 1 : -1) : Math.sign(ga - gb), push = Math.min(near, 0.12);
      if (a !== this.me) a.lane = ga + way * push; if (b !== this.me) b.lane = gb - way * push;
    }
    for (const x of this.riders) { if (Math.abs(x.lane) > EDGE) x.lane = Math.sign(x.lane) * EDGE; else if (Math.abs(x.lane) < 0.7) x.lane += (x.lane < 0 ? -1 : 1) * 0.02; }
  }
  _drafts() {
    const all = [...this.riders, this.me].sort((a, b) => b.d - a.d);
    all.forEach((x, i) => { x.draftBy = i && all[i - 1].d < this.length ? draftFactor(all[i - 1].d - x.d) : 1; });
  }

  // How far a rider had come after `t` seconds of their own race.
  _dAt(x, t) { if (!x.trace) return x.d + (t - x.t) * x.v; const i = Math.max(0, Math.floor(t)); return i + 1 < x.trace.length ? x.trace[i] + (x.trace[i + 1] - x.trace[i]) * (t - i) : x.d + (t - x.t) * x.v; }

  // Your place now, and the riders next to you: gaps in seconds.
  standing(mine = this.me.d, speed = 8) {
    const list = this.riders.map((x) => ({ x, d: x.finish != null && x.finish <= this.time ? this.length + 1e6 - x.finish : this._dAt(x, this.time) }));
    let ahead = null, behind = null, place = 1;
    for (const e of list) { if (e.d > mine) { place++; if (!ahead || e.d < ahead.d) ahead = e; } else if (!behind || e.d > behind.d) behind = e; }
    const gap = (e) => e && { name: e.x.name, color: e.x.color, gap: Math.min(3600, Math.abs(Math.min(e.d, this.length) - mine) / Math.max(3, speed)) };
    return { place, of: this.riders.length + 1, ahead: gap(ahead), behind: gap(behind) };
  }

  // The player is home in `time`: let the others finish, and rank everyone.
  result(time, me = {}) {
    for (const x of this.riders) while (x.finish == null && x.t < time * 2 + 600) { x.draftBy = 1; this._ride(x, 0.5); }
    const rows = [...this.riders.map((x) => ({ name: x.name, land: x.land, time: x.finish, wkg: x.energy / x.t / x.weightKg })), { ...me, me: true, time }]
      .sort((a, b) => (a.time ?? 1e9) - (b.time ?? 1e9)).map((x, i) => ({ ...x, place: i + 1 }));
    const place = rows.find((x) => x.me).place, of = rows.length;
    return { rows, place, of, beat: of > 1 ? Math.round(((of - place) / (of - 1)) * 100) : 100 };
  }

  // Everyone on the road now: { id, pos, dir, lane, v, rider, color }.
  onRoad() {
    return this.riders.filter((x) => this.time + x.head >= 0 && this._dAt(x, this.time + x.head) < this.length + 120).map((x) => {
      // a bunch stands in rows of four before the start; the rows are only drawn, and close up in the first minute
      const row = this.kind === 'mass' ? x.row * 2 * Math.max(0, 1 - this.time / 60) : 0;
      const d = this._dAt(x, this.time + x.head) + row, { pos, dir } = x.track ? x.track(d) : this.at(d);
      return { id: x.id, pos, dir, lane: x.lane, v: x.v, watts: x.watts, rider: x.rider, color: x.color };
    });
  }
}

// ---- pacers -----------------------------------------------------------------
// One rider who holds steady watts per kg at the player's own weight, so what
// the player pushes compares directly. They start beside the player wherever
// that is, and `rejoin` brings them back.
export function pacerField({ wkg, player, course }) {
  const i = PACERS.indexOf(wkg), r = rng(700 + (i < 0 ? 99 : i)), p = person(r, { id: 0, sex: i % 2 ? 'm' : 'f', age: 30, w20: wkg });
  p.name = PACER_NAMES[i] || 'Celestine'; p.rider.clothing.jersey.color = p.color = '#e8b83a'; p.lane = 1.3;
  const f = new Field({ kind: 'pacer', course, riders: [{ ...p, weightKg: player.weightKg, heightCm: player.heightCm }] }), x = f.riders[0];
  Object.assign(x, { pacer: true, target: wkg * player.weightKg, wkg, with: 0 });
  f.rejoin = (pos, dir, speed = 0) => {
    const { type, total: L } = course, from = type === 'outback' ? (dir > 0 ? pos : 2 * L - pos) : dir > 0 ? pos : L - pos, round = type === 'outback' ? 2 * L : L;
    x.d = 0; x.v = speed; x.facing = dir;
    x.track = (d) => {
      const u = type === 'oneway' ? Math.min(course.total, from + 2 + d) : (from + 2 + d) % round; // two metres ahead, on your right
      if (type === 'outback') return lapPos(type, L, u);
      return dir > 0 ? { pos: u, dir: 1 } : { pos: L - u, dir: -1 };
    };
  };
  // Metres the pacer is ahead (+) or behind (-); null when riding the other way.
  f.gap = (pos, dir) => {
    const at = x.track(x.d), { type, total: L } = course;
    if (type !== 'outback' && at.dir !== dir) return null;
    const line = (p, d) => (type === 'outback' ? (d > 0 ? p : 2 * L - p) : d > 0 ? p : L - p), round = type === 'outback' ? 2 * L : L, g = line(at.pos, at.dir) - line(pos, dir);
    return type === 'oneway' ? g : ((((g + round / 2) % round) + round) % round) - round / 2;
  };
  return f;
}
// Speed on a flat, dry road in m/s for a player holding these watts per kg.
export function flatSpeed(wkg, player) {
  const spec = computeBikeSpec(defaultBike()), phys = createPhysics({ massKg: totalMass(player, spec), cda: computeCdA({ shoulderWidthCm: 45, ...player }, spec), airDensity: 1.2, drivetrainEfficiency: spec.drivetrainEfficiency });
  let v = 5; for (let i = 0; i < 1200; i++) v = phys.step(v, wkg * player.weightKg, 0, surfaceCrr('asphalt') + spec.crr - REF_TYRE_CRR, 0.25).v;
  return v;
}
export const pacerName = (wkg) => PACER_NAMES[PACERS.indexOf(wkg)] || 'Celestine';
