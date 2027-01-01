// Now and then something runs, flies or rolls beside the rider for a while.
// Who, how fast, when, and how they keep up. The 3D figures are in
// world/creatures.js; nothing here needs a screen.
import { t } from '../i18n.js';

const COUNTRY = ['farmland', 'vineyard', 'orchard', 'prairie', 'lavender', 'sunflower', 'cornfield', 'olivegrove', 'windfarm', 'airfield', 'terraces'], WOODS = ['forest', 'redwood', 'autumnforest', 'sakura', 'bamboo'], HILLS = ['alpine', 'tramuntana', 'moorland', 'karst', 'geothermal', 'volcanic', 'quarry'];
const TOWN = ['urban', 'village', 'suburban', 'oldtown', 'park', 'industrial', 'nightquarter', 'fair'], SEA = ['lakeside', 'coastal', 'promenade', 'mangrove', 'harbour', 'fjord', 'arcticshore'], SNOW = ['tundra', 'glacier', 'snowforest'], DRY = ['mojave', 'canyon', 'badlands', 'saltflat', 'dunes', 'oasis'], OLD = ['ruins', 'temple'];
const ODD = ['bonefield', 'origami', 'chessboard', 'mushroom', 'clockwork', 'servers', 'staticfield', 'mirrorfield', 'graveyard', 'void', 'flesh', 'neongrid'];
const ROADS = [...COUNTRY, ...TOWN, ...SEA, ...OLD, 'sakura', 'autumnforest'], OPEN = [...COUNTRY, ...DRY, ...SEA, 'savanna', 'moorland', 'alpine', 'sakura', 'ruins'];

// kmh: [an easy pace, one it can keep up, its fastest]; hold: seconds at its fastest before it tires.
// The paces are round figures for the kind. Horse, hare, pronghorn, ostrich, camel, gull and high-wheeler
// follow published ones (Texas Parks and Wildlife; Garland 1983; Stanford's "How Fast and High Do Birds Fly";
// the high-wheel hour record, 26 km/h); the rest are ordinary estimates, and the last group is made up.
// way: verge (beside the road), road (its edge), air (just above), high (far up and out), sea, rail. w: half its width.
export const COMPANY = {
  horse: { name: () => t('a horse'), worlds: [...COUNTRY, 'moorland', 'savanna', 'alpine', 'oldtown'], way: 'verge', kmh: [12, 24, 46], hold: 60, w: 0.45, sound: 'hooves' },
  deer: { name: () => t('two deer'), worlds: [...WOODS, ...SNOW, 'moorland', 'alpine', 'fjord', 'arcticshore', 'jungle', 'swamp'], way: 'verge', kmh: [10, 28, 60], hold: 20, w: 0.4, n: 2 },
  hare: { name: () => t('a hare'), worlds: [...COUNTRY, 'moorland', 'autumnforest', 'park', 'snowforest', 'tundra'], way: 'verge', kmh: [10, 32, 72], hold: 15, w: 0.2 },
  farmdog: { name: () => t('a farm dog'), worlds: [...COUNTRY, 'suburban', 'oldtown', 'park', 'harbour', 'lakeside'], way: 'verge', kmh: [8, 22, 40], hold: 25, w: 0.25, sound: 'bark' },
  sheepdog: { name: () => t('a sheepdog'), worlds: [...HILLS, ...COUNTRY, 'fjord', 'arcticshore'], way: 'verge', kmh: [8, 26, 48], hold: 40, w: 0.25, sound: 'bark' },
  goats: { name: () => t('three goats'), worlds: [...HILLS, 'olivegrove', 'fjord', 'arcticshore', 'ruins', 'canyon', 'temple'], way: 'verge', kmh: [4, 12, 25], hold: 20, w: 0.35, n: 3, sound: 'bell' },
  fox: { name: () => t('a fox'), worlds: [...WOODS, ...SNOW, 'moorland', 'vineyard', 'suburban', 'mushroom'], way: 'verge', kmh: [8, 20, 48], hold: 15, w: 0.22 },
  eagle: { name: () => t('an eagle'), worlds: [...HILLS, ...DRY, ...SNOW, 'fjord', 'arcticshore', 'prairie', 'redwood'], way: 'air', kmh: [22, 45, 80], hold: 60, w: 1, up: 4.6 },
  gulls: { name: () => t('gulls'), worlds: SEA, way: 'air', kmh: [18, 35, 55], hold: 90, w: 0.6, n: 5, up: 3.8, sound: 'gull' },
  parrots: { name: () => t('parrots'), worlds: ['jungle', 'swamp', 'mangrove', 'karst', 'oasis'], way: 'air', kmh: [18, 40, 60], hold: 90, w: 0.6, n: 4, up: 3.6, sound: 'gull' },
  pigeons: { name: () => t('pigeons'), worlds: [...TOWN, 'temple', 'bookshelf'], way: 'air', kmh: [18, 55, 85], hold: 90, w: 0.4, n: 6, up: 3.6 },
  dolphins: { name: () => t('dolphins'), worlds: ['coastal', 'harbour', 'fjord', 'arcticshore'], way: 'sea', rel: 30, kmh: [5, 12, 34], hold: 40, w: 1, n: 3 },
  rowers: { name: () => t('a rowing crew'), worlds: ['lakeside', 'harbour', 'fjord', 'arcticshore'], way: 'sea', rel: 30, kmh: [8, 17, 22], hold: 180, w: 3 },
  steamer: { name: () => t('a paddle steamer'), worlds: SEA, way: 'sea', kmh: [6, 16, 24], hold: 600, w: 6, rare: true, sound: 'chuff' },
  ostrich: { name: () => t('an ostrich'), worlds: ['savanna', ...DRY], way: 'verge', kmh: [8, 40, 65], hold: 60, w: 0.45 },
  camel: { name: () => t('a camel'), worlds: ['dunes', 'oasis', 'mojave', 'saltflat'], way: 'verge', kmh: [5, 20, 45], hold: 60, w: 0.5, sound: 'bell' },
  antelope: { name: () => t('two antelopes'), worlds: ['savanna', 'prairie', 'badlands', 'mojave', 'canyon'], way: 'verge', kmh: [10, 50, 85], hold: 60, w: 0.35, n: 2 },
  carriage: { name: () => t('a horse and carriage'), worlds: [...TOWN, 'vineyard', 'sakura', 'lavender', 'temple'], way: 'road', kmh: [6, 14, 26], hold: 60, w: 0.85, sound: 'hooves' },
  highwheel: { name: () => t('a high-wheeler'), worlds: ROADS, way: 'road', kmh: [8, 20, 34], hold: 60, w: 0.35, sound: 'bell' },
  motorcar: { name: () => t('an early motor car'), worlds: ROADS, way: 'road', kmh: [8, 28, 45], hold: 600, w: 0.75, sound: 'putter' },
  train: { name: () => t('a steam train'), worlds: OPEN, way: 'rail', kmh: [12, 40, 65], hold: 600, w: 1.6, rare: true, sound: 'chuff' },
  balloon: { name: () => t('a hot-air balloon'), worlds: OPEN, way: 'high', kmh: [4, 20, 35], hold: 600, w: 8, up: 24, out: 38 },
  flyer: { name: () => t('a wobbly flying machine'), worlds: OPEN, way: 'high', kmh: [22, 45, 60], hold: 600, w: 5, up: 13, out: 20, rare: true, sound: 'putter' },
  paperbirds: { name: () => t('paper birds'), worlds: ['giantroom', 'staircarpet', 'bookshelf', 'origami', 'mirrorfield', 'void', 'chessboard', 'sakura', 'temple'], way: 'air', kmh: [6, 28, 60], hold: 90, w: 0.5, n: 5, up: 3.6 },
  clockhorse: { name: () => t('a clockwork horse'), worlds: ['giantroom', 'staircarpet', 'clockwork', 'servers', 'chessboard', 'neongrid', 'staticfield', 'industrial'], way: 'verge', kmh: [8, 26, 42], hold: 600, w: 0.45, sound: 'tick' },
  lamppost: { name: () => t('a walking lamp post'), worlds: ['crystal', 'oldtown', 'mirrorfield', 'mushroom', 'graveyard', 'staticfield', 'void', 'servers'], way: 'verge', kmh: [4, 18, 34], hold: 60, w: 0.35, rare: true, sound: 'tick' },
  bonehorse: { name: () => t('a skeleton horse'), worlds: ['crystal', 'bonefield', 'graveyard', 'flesh', 'badlands', 'void'], way: 'verge', kmh: [8, 28, 55], hold: 600, w: 0.4, sound: 'hooves' },
  whale: { name: () => t('a whale in the sky'), worlds: [...ODD], way: 'high', kmh: [5, 24, 45], hold: 600, w: 6, up: 15, out: 24, rare: true, sound: 'whale' },
};
export const companyOf = (biome) => Object.keys(COMPANY).filter((k) => COMPANY[k].worlds.includes(biome));

// Where they settle, metres ahead of the rider: big far things well ahead, where they can be seen.
export const FAR = { verge: 2.2, road: 2.2, air: 5, rail: 42, sea: 48, high: 46 };
// off: metres out. view: half the picture's width at one metre, about 0.9 on a desktop and 0.27 on a phone held upright, where they have to be farther ahead to be seen.
export const placeOf = (c, off = 0, view = 0.9) => Math.max(c.rel ?? FAR[c.way], Math.min(110, off / (view * 0.8) - 5));
const OFTEN = { some: [300, 600], often: [80, 200] }, KMH = 3.6;

// Who suits this place and this speed (m/s): someone who neither crawls nor sprints to stay beside you.
export function suits(id, { biome, speed, race = false }) {
  const c = COMPANY[id], v = speed * KMH, [slow, cruise, top] = c.kmh;
  if (!c.worlds.includes(biome) || v < slow * 0.8 || v > cruise + (top - cruise) * 0.45 || (race && c.way === 'road')) return 0;
  return (c.rare ? 0.2 : 1) * (v > cruise ? 0.5 : 1);
}

export class Company {
  constructor({ often = 'some', random = Math.random } = {}) { this.random = random; this.often = often; this.now = null; this.last = null; this.wait = this._gap() * 0.35; }
  _gap() { const [a, b] = OFTEN[this.often] || [Infinity, Infinity]; return a + this.random() * (b - a); }

  // Once a frame. x: { speed, biome, hard, race, left: metres of road ahead, turning,
  //   clear(rel, off, w): nothing stands there; lane(id, side): a place far out, or null; sea: which side the water is, 0 for none }
  // Returns 'met' the moment someone is beside you, 'gone' when they leave the scene.
  update(dt, x) {
    if (this.now) return this._run(dt, x);
    if (this.often === 'off' || x.speed < 2) return null;
    this.wait -= dt * (x.hard ? 0.3 : 1);
    if (this.wait > 0) return null;
    this.wait = 15; // nobody suits this spot? look again a little further on
    this.start(this._pick(x), x); return null;
  }

  _pick(x) {
    const w = Object.keys(COMPANY).filter((id) => id !== this.last).map((id) => [id, suits(id, x)]).filter(([, n]) => n); let r = this.random() * w.reduce((n, [, k]) => n + k, 0);
    return (w.find(([, k]) => (r -= k) <= 0) || w[w.length - 1])?.[0];
  }

  // side: 1 or -1 of the rider. rel: metres ahead of the rider. off: metres out from the middle of the road.
  start(id, x) {
    if (!id || x.left < 350 || x.turning) return false;
    const c = COMPANY[id], ground = c.way === 'verge' || c.way === 'road', side = c.way === 'sea' ? x.sea : (x.sea && c.way !== 'road' && ground) ? -x.sea : this.random() < 0.5 ? 1 : -1; if (!side) return false;
    const ahead = ground && this.random() < 0.6 && !x.junction, wide = c.way === 'high' || c.way === 'sea', rel = ahead ? 95 : wide ? placeOf(c) + 70 : c.way === 'rail' ? -100 : -34;
    const n = { id, side, rel, off: 0, out: 0, v: ahead ? 0 : x.speed * (wide ? 0.7 : 1.1), puff: c.hold, phase: ahead ? 'wait' : 'join', age: 0, stay: 22 + this.random() * 25, met: false, grow: 0, look: 0 };
    n.off = ground ? this._lane(n, c, x) : c.way === 'air' ? 1.9 : x.lane(id, side); if (n.off == null) return false;
    this.now = n; return true;
  }

  // The nearest strip beside the road with nothing standing in it for the next second or two.
  _lane(n, c, x) {
    const first = c.way === 'road' ? Math.max(1.9, 1.1 + c.w) : x.race ? 3.4 : Math.max(2.3, 1.7 + c.w), at = n.off || first; let best = null, least = Infinity;
    for (let k = 0; k < 9; k++) {
      const off = first + k * 0.5, cost = Math.abs(off - at) + k * 0.12; if (cost >= least) continue;
      let ok = true; for (const d of [0, 3, 6, 10, 15]) if (d <= 6 + n.v * 1.4 && !x.clear(n.rel + d, off * n.side, c.w)) { ok = false; break; }
      if (ok) { best = off; least = cost; }
    }
    return best;
  }

  _run(dt, x) {
    const n = this.now, c = COMPANY[n.id], [slow, cruise, top] = c.kmh.map((k) => k / KMH), ground = c.way === 'verge' || c.way === 'road', far = placeOf(c, n.off, x.view);
    n.age += dt; n.grow = Math.min(1, n.grow + dt * 1.6);
    if (n.phase === 'wait') { if (n.rel < 6 + x.speed * 1.3) { n.phase = 'join'; n.age = 0; } }
    const fresh = n.puff > 0 ? top : cruise; let want = 0;
    if (n.phase === 'join' || n.phase === 'beside') want = Math.max(slow * (n.phase === 'beside' ? 0.4 : 0), Math.min(fresh, x.speed + Math.max(-4, Math.min(5, (far - n.rel) * 0.4))));
    else if (n.phase === 'go') want = Math.max(Math.min(fresh, x.speed + 7), slow);
    n.v += Math.max(-3.5 * dt, Math.min(4 * dt, want - n.v)); if (n.v < 0.05 && !want) n.v = 0;
    n.puff = Math.max(0, Math.min(c.hold, n.puff + (n.v > cruise * 1.02 ? -(n.v - cruise) / (top - cruise) : 0.4) * dt));
    n.rel += (n.v - x.speed) * dt;
    if (ground) { // round whatever stands in the way; no way round, then that was it
      if ((n.look -= dt) <= 0) { n.look = 0.2; const lane = n.v > 0.3 ? this._lane(n, c, x) : n.off; if (lane == null) { n.aim = n.off; if (n.phase !== 'wait') n.phase = 'stop'; } else n.aim = lane; }
      n.off += Math.max(-2.4 * dt, Math.min(2.4 * dt, (n.aim ?? n.off) - n.off));
    }
    let news = null;
    if (n.phase === 'join' && Math.abs(n.rel - far) < (far > 25 ? 12 : 5)) { n.phase = 'beside'; n.age = 0; if (!n.met) { n.met = true; news = 'met'; } }
    if (n.phase === 'beside' && (n.age > n.stay || n.rel < far - 16 || n.rel > far + 25)) n.phase = this.random() < 0.6 && !ground ? 'go' : top > x.speed + 3 && n.puff > 4 && this.random() < 0.5 ? 'go' : 'stop';
    if (n.phase === 'join' && n.age > 45) n.phase = 'stop';
    if (c.way === 'air' || c.way === 'high') { if (n.phase === 'stop') n.phase = 'go'; if (n.phase === 'go') n.out += dt * (c.way === 'air' ? 3 : 1.5); } // birds climb away
    if (x.left - n.rel < 60 && ground && n.phase !== 'stop') n.phase = 'stop';
    if (x.turning || x.lost || n.rel < -(c.way === 'rail' ? 170 : 45) || n.rel > 170 || n.out > 60 || n.age > 150) { n.phase = 'fade'; }
    if (n.phase === 'fade') { n.grow -= dt * 4; if (n.grow <= 0) { this.last = n.id; this.now = null; this.wait = n.met ? this._gap() : 40; return 'gone'; } }
    return news;
  }
}
