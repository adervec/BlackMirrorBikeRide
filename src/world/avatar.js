// Rider and vehicle, painted like the world around them. The rider is a real human
// body (human.js) whose feet stay on the pedals and hands on the bars; the vehicles
// have 1 to 4 wheels, from a carbon racer to a penny-farthing. Both face +X, the
// route's forward.
//
// buildAvatar({ rider, bike, player, decals, sketch, sewn }) -> { group, update({speed,cadence,dt}) }
// sketch: { value: 0..1 } draws the rider as an unfinished sketch (practice rides).
// Needs loadBody() (body.js) first; without it the vehicle rides alone.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { VEHICLE_TYPES, WHEELS, TIRES } from '../profile/garage.js';
import { resolveRiderBody } from '../profile/customize.js';
import { bodyReady } from './body.js';
import { buildHuman, person } from './human.js';
import { findDecal } from '../profile/decals.js';
import { PaintMaterial } from './paint.js';
import { cone, cylinder } from './poly.js';

const WHEEL_R = 0.34;

let sketching = null; // the rider being built; materials made meanwhile share it
const mat = (color, opts = {}) => new PaintMaterial({ color, size: 0.45, amount: 0.7, local: true, sketch: sketching, ...opts });
const shiny = (color, opts = {}) => mat(color, { shine: 0.35, ...opts });
const UP = new THREE.Vector3(0, 1, 0), _a = new THREE.Vector3(), _b = new THREE.Vector3();

// Lay a one-metre-tall part between two points.
function between(m, a, b) {
  _a.set(...a); _b.set(...b).sub(_a); const l = _b.length() || 0.001;
  m.position.copy(_a).addScaledVector(_b, 0.5); m.quaternion.setFromUnitVectors(UP, _b.divideScalar(l)); m.scale.y = l; return m;
}
const rod = (r1, r2, m, seg = 14) => new THREE.Mesh(new THREE.CylinderGeometry(r2, r1, 1, seg, 1), m);
const bar = (g, a, b, r1, r2, m, seg) => { const o = between(rod(r1, r2, m, seg), a, b); g.add(o); return o; };
const ball = (g, p, r, m, sx = 1, sy = 1, sz = 1) => { const o = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), m); o.position.set(...p); o.scale.set(sx, sy, sz); g.add(o); return o; };

// Draw parts that never move against each other in one go: same paint, colour per
// point. A rider is about 90 parts, and each costs time in every pass.
function bake(root, moving = new Set()) {
  root.updateMatrixWorld(true);
  const home = root.matrixWorld.clone().invert(), sets = new Map(), done = [];
  const look = (o) => {
    if (moving.has(o)) return;
    const m = o.material;
    if (o.isMesh && !o.isSkinnedMesh && m instanceof PaintMaterial && !m.transparent) { const key = [m.shine, m.size, m.amount, m.side, m.map?.uuid].join(); if (!sets.has(key)) sets.set(key, []); sets.get(key).push(o); }
    for (const c of o.children) look(c);
  };
  root.children.forEach(look);
  for (const list of sets.values()) {
    if (list.length < 2) continue;
    const parts = list.map((o) => {
      const s = o.geometry, n = s.attributes.position.count, g = new THREE.BufferGeometry(), c = new Float32Array(n * 3), M = home.clone().multiply(o.matrixWorld);
      for (const k of ['position', 'normal', 'uv']) g.setAttribute(k, s.attributes[k].clone());
      for (let i = 0; i < c.length; i += 3) o.material.color.toArray(c, i);
      g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setIndex(s.index ? s.index.clone() : [...Array(n).keys()]);
      return g.applyMatrix4(M);
    }), paint = list[0].material.clone();
    paint.color.set(0xffffff); paint.vertexColors = true;
    root.add(new THREE.Mesh(mergeGeometries(parts), paint)); done.push(...list);
  }
  for (const o of done) { o.removeFromParent(); o.geometry.dispose(); }
}

// The bunch rides on the same few wheels, so they are made once. `sketch` is theirs, the player's is another.
const spares = new Map();
function wheelOf(tread, rim, R) {
  const key = [tread, rim, R].join(), old = spares.get(key); if (old && old.sketch === sketching) return old.g.clone();
  const g = buildWheel(tread, rim, R); bake(g); if (sketching?.many) spares.set(key, { g: g.clone(), sketch: sketching }); return g;
}
// ---- a single wheel as a spinnable group (axle along z) ----
function buildWheel(tread, rimColor, R) {
  const g = new THREE.Group(), glow = tread === 'glow', wide = tread === 'knobby' || tread === 'spike';
  const tyre = glow ? new THREE.MeshBasicMaterial({ color: 0x35f0cf }) : mat(0x37323e, { amount: 0.5 }), metal = shiny(rimColor), steel = shiny(0xc9b98f);
  g.add(new THREE.Mesh(new THREE.TorusGeometry(R, wide ? 0.036 : 0.021, 10, 60), tyre), new THREE.Mesh(new THREE.TorusGeometry(R - 0.03, 0.013, 8, 60), metal));
  const spokes = []; for (let i = 0; i < 20; i++) { const a = i / 20 * Math.PI * 2, o = between(rod(0.0028, 0.0028, steel, 5), [0, 0, i % 2 ? 0.028 : -0.028], [Math.cos(a) * (R - 0.03), Math.sin(a) * (R - 0.03), 0]); o.updateMatrix(); spokes.push(o.geometry.applyMatrix4(o.matrix)); }
  g.add(new THREE.Mesh(mergeGeometries(spokes), steel));
  const hub = new THREE.Mesh(cylinder(0.024, 0.024, 0.11, 6), steel); hub.rotation.x = Math.PI / 2; g.add(hub);
  if (wide) for (let k = 0; k < 18; k++) {
    const a = k / 18 * Math.PI * 2, spike = tread === 'spike', knob = new THREE.Mesh(spike ? cone(0.026, 0.1, 4) : new THREE.BoxGeometry(0.03, 0.045, 0.075), spike ? steel : tyre);
    knob.position.set(Math.cos(a) * (R + 0.035), Math.sin(a) * (R + 0.035), 0); knob.rotation.z = a - Math.PI / 2; g.add(knob);
  }
  return g;
}

// ---- decal glyph as a canvas texture plane ----
function decalTexture(glyph, color) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 128, 128);
    ctx.fillStyle = color; ctx.font = '96px serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(glyph, 64, 70);
  }
  const tex = new THREE.CanvasTexture(c); tex.anisotropy = 4; return tex;
}
function decalPlane(decal, size = 0.18) {
  return new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: decalTexture(decal.glyph, decal.color), transparent: true }));
}

// Shoulders and hands for each riding position: [x, y] with a 178 cm rider's hips at 1.08.
const POSES = {
  upright: { chest: [0.05, 1.49], hands: [0.2, 1.08], bars: 'swept' },
  hoods: { chest: [0.2, 1.42], hands: [0.5, 1.0], bars: 'drop' },
  drops: { chest: [0.26, 1.34], hands: [0.42, 0.9], bars: 'drop' },
  aerobars: { chest: [0.3, 1.29], hands: [0.62, 1.07], bars: 'aero' },
};

// Ornaments (TRIMS in profile/garage.js), hung on the bars or behind the saddle.
const sheet = (g, pts, m) => { const geo = new THREE.BufferGeometry(), a = []; for (let i = 1; i < pts.length - 1; i++) a.push(...pts[0], ...pts[i], ...pts[i + 1]); geo.setAttribute('position', new THREE.Float32BufferAttribute(a, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((a.length / 3) * 2).fill(0), 2)); geo.computeVertexNormals(); g.add(new THREE.Mesh(geo, m)); };
const TRIM = {
  lantern(g, { hand, brass }) { const x = hand[0] + 0.1, y = hand[1] - 0.13; bar(g, [x, y - 0.06, 0], [x, y + 0.05, 0], 0.05, 0.05, mat(0xffe39a), 10); bar(g, [x, y + 0.05, 0], [x, y + 0.11, 0], 0.062, 0.02, brass, 10); bar(g, [x, y - 0.08, 0], [x, y - 0.055, 0], 0.06, 0.06, brass, 10); bar(g, [x - 0.12, y + 0.08, 0], [x, y + 0.1, 0], 0.008, 0.008, brass); },
  basket(g, { hand }) { const x = hand[0] + 0.13, y = hand[1] - 0.2, w = mat(0xb07a3e), rim = mat(0x7d5228); const b = bar(g, [x, y, 0], [x, y + 0.17, 0], 0.09, 0.125, w, 14); b.scale.z = 1.35; const r = bar(g, [x, y + 0.16, 0], [x, y + 0.185, 0], 0.13, 0.13, rim, 14); r.scale.z = 1.35; [[-0.04, 0.08, 0xd8432f], [0.03, -0.05, 0xf4ecd8], [0.05, 0.07, 0xe8b030], [-0.05, -0.09, 0xd8709a], [0, 0.01, 0xf4ecd8]].forEach(([dx, z, c]) => { bar(g, [x + dx, y + 0.15, z], [x + dx, y + 0.22, z], 0.006, 0.006, mat(0x5a8a3a)); ball(g, [x + dx, y + 0.235, z], 0.032, mat(c), 1, 0.7, 1); }); },
  pennant(g, { back, accent, leather }) { const x = back.x - 0.02, y = 1.75; bar(g, [x, 0.38, 0.09], [x - 0.1, y, 0.09], 0.008, 0.006, leather); sheet(g, [[x - 0.1, y, 0.09], [x - 0.1 + 0.013, y - 0.17, 0.09], [x - 0.5, y - 0.12, 0.13]], mat(accent.color, { side: THREE.DoubleSide })); },
  pinwheel(g, { hand, brass }) { const x = hand[0] + 0.02, y = hand[1] + 0.2, z = 0.27; bar(g, [x - 0.02, hand[1], z - 0.03], [x, y, z], 0.006, 0.006, mat(0xf4ecd8)); for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2, b = a + 0.75; sheet(g, [[x + 0.02, y, z], [x + 0.015, y + Math.cos(a) * 0.11, z + Math.sin(a) * 0.11], [x + 0.05, y + Math.cos(b) * 0.07, z + Math.sin(b) * 0.07]], mat(i % 2 ? 0xd8432f : 0xf4ecd8, { side: THREE.DoubleSide })); } ball(g, [x + 0.045, y, z], 0.014, brass); },
  bags(g, { back, leather }) { const x = back.x - 0.03; for (const s of [-1, 1]) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.26, 0.1), leather); m.position.set(x, 0.55, s * ((back.z ? Math.abs(back.z) : 0) + 0.12)); g.add(m); const f = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.08, 0.108), mat(0x6a3a20)); f.position.set(x, 0.655, m.position.z); g.add(f); } },
  balloons(g, { saddle }) { const x = saddle[0] - 0.14, y = saddle[1] - 0.02; [[-0.25, 0.95, 0.12, 0xd8432f], [-0.42, 0.8, -0.12, 0xe8b030], [-0.12, 1.12, -0.06, 0x3a7ab0]].forEach(([dx, dy, z, c]) => { bar(g, [x, y, 0], [x + dx, y + dy - 0.15, z], 0.003, 0.003, mat(0xf4ecd8), 5); ball(g, [x + dx, y + dy, z], 0.13, mat(c), 1, 1.18, 1); }); },
  wings(g, { saddle, leather }) { const x = saddle[0] - 0.1, y = saddle[1] + 0.02, m = mat(0xf0dfb4, { side: THREE.DoubleSide }); for (const s of [-1, 1]) { const at = [[0, 0, 0.05], [0.12, 0.2, 0.45], [-0.02, 0.3, 0.85], [-0.22, 0.14, 0.7], [-0.3, 0.02, 0.4], [-0.26, -0.06, 0.08]].map(([a, b, c]) => [x + a, y + b, s * c]); sheet(g, at, m); for (const p of at.slice(1, 5)) bar(g, at[0], p, 0.007, 0.005, leather, 5); } },
  propeller(g, { back, brass, leather }) { const x = back.x - 0.42, y = 0.62; bar(g, [back.x, 0.5, 0], [x, y, 0], 0.012, 0.012, brass); for (const s of [-1, 1]) { const b = bar(g, [x - 0.01, y, 0], [x - 0.01, y + s * 0.26, s * 0.1], 0.045, 0.03, leather, 8); b.scale.x = 0.25; } ball(g, [x - 0.02, y, 0], 0.045, brass); }
};

export function buildAvatar({ rider, bike, player, decals = [], sketch = null, sewn = null }) {
  sketching = sketch;
  const g = new THREE.Group();
  const type = VEHICLE_TYPES[bike.vehicleType] ? bike.vehicleType : 'bike', vt = VEHICLE_TYPES[type];
  const tread = (TIRES[bike.tires] || TIRES['allroad-28']).tread || (WHEELS[bike.wheels] || WHEELS['alloy-training']).tread || 'file';
  const old = type === 'safety' || type === 'penny', brass = shiny(0xd9a441), leather = mat(0x8a4f2c), accent = shiny(bike.accentColor || '#2c3e50');
  const paint = shiny(bike.color || '#c0392b'), trim = old ? brass : accent, steelDark = mat(0x4c4150);

  // ---- wheels ----
  const wheels = vt.wheels.map((w) => { const R = w.r || WHEEL_R, o = wheelOf(tread, old ? 0xd9a441 : bike.accentColor || '#2c3e50', R); o.position.set(w.x, R, w.z); g.add(o); return { o, R }; });

  // ---- the rider's size decides where the saddle goes ----
  const body = resolveRiderBody(rider, player), who = bodyReady() ? person(rider, body) : null, size = Math.min(1.25, Math.max(0.75, (body.heightCm || 178) / 178)), L = who?.legLen || 0.86 * size;
  const penny = type === 'penny', one = vt.wheels.length === 1;
  const pose = penny || one || old ? POSES.upright : POSES[bike.position] || POSES.hoods;
  const crank = penny ? 0.13 : 0.165, bb = penny ? [vt.wheels[0].x, vt.wheels[0].r, 0] : one ? [0, WHEEL_R, 0] : [-0.06, 0.33, 0];
  // The saddle stands where the leg is nearly straight with the pedal at the bottom.
  const hipX = (penny ? -0.12 : one ? -0.04 : -0.2) - (size - 1) * 0.15, ankle = [bb[0] - 0.12 * size, bb[1] - crank + 0.02 + (who?.ankleUp || 0.08) * 1.15];
  const hip = [hipX, ankle[1] + Math.sqrt((0.955 * L) ** 2 - (hipX - ankle[0]) ** 2), 0];
  const at = ([x, y], z = 0) => [hip[0] + 0.2 + x + (size - 1) * 0.3, hip[1] + (y - 1.08) * size, z];
  const hand = at(pose.hands), saddle = [hip[0] - 0.03, hip[1] - 0.1 * size, 0];

  // ---- frame ----
  const front = vt.wheels.reduce((a, w) => (w.x > a.x ? w : a)), back = vt.wheels.reduce((a, w) => (w.x < a.x ? w : a)), t = 0.019;
  ball(g, [saddle[0] - 0.02, saddle[1], 0], 0.1, old ? leather : accent, 1.35, 0.32, old ? 0.95 : 0.7);
  const swept = (x, y) => g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[hand[0] - 0.05, hand[1], -0.27], [x - 0.09, y + 0.03, -0.25], [x, y, -0.13], [x, y - 0.01, 0], [x, y, 0.13], [x - 0.09, y + 0.03, 0.25], [hand[0] - 0.05, hand[1], 0.27]].map((p) => new THREE.Vector3(...p))), 30, 0.012, 7), trim));
  if (penny) {
    const F = vt.wheels[0], B = vt.wheels[1], top = [F.x - 0.02, F.r * 2 + 0.06, 0];
    for (const z of [-0.06, 0.06]) bar(g, [F.x, F.r, z], [top[0], top[1], z * 0.4], 0.013, 0.013, paint);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([top, [F.x - 0.35, F.r * 1.92, 0], [F.x - 0.62, F.r * 1.35, 0], [B.x + 0.02, B.r + 0.18, 0], [B.x, B.r, 0]].map((p) => new THREE.Vector3(...p))), 30, 0.021, 9), paint));
    bar(g, [saddle[0], saddle[1] - 0.02, 0], [saddle[0] + 0.02, F.r * 2, 0], 0.012, 0.012, brass); bar(g, top, [top[0] + 0.02, hand[1] - 0.02, 0], 0.013, 0.013, brass); swept(top[0] + 0.04, hand[1]);
  } else if (one) { bar(g, [0, WHEEL_R * 2 + 0.05, 0], saddle, 0.02, 0.02, paint); for (const z of [-0.06, 0.06]) bar(g, [0, WHEEL_R, z], [0, WHEEL_R * 2 + 0.07, z * 0.6], 0.014, 0.014, paint); }
  else {
    const seat = [saddle[0] + 0.03, old ? 0.86 : Math.min(0.84, saddle[1] - 0.1), 0], hx = front.x - 0.17, neck = [hx, 0.88, 0], low = [hx + 0.04, 0.73, 0], drop = !old && (WHEELS[bike.wheels] || {}).label ? 0.024 : t;
    bar(g, bb, seat, t, t, paint); bar(g, seat, neck, t, t, paint); bar(g, bb, low, drop, drop, paint); bar(g, neck, low, 0.025, 0.025, paint); bar(g, seat, saddle, 0.014, 0.014, trim);
    for (const w of vt.wheels) { const rear = w.x < 0, R = w.r || WHEEL_R; for (const z of [-0.05, 0.05]) if (rear) { bar(g, [bb[0], bb[1], z * 0.8 + w.z * 0.5], [w.x, R, w.z + z], 0.011, 0.011, paint); bar(g, [seat[0], seat[1] - 0.04, z * 0.5], [w.x, R, w.z + z], 0.01, 0.01, paint); } else bar(g, [low[0], low[1], w.z * 0.6 + z], [w.x, R, w.z + z], 0.014, 0.011, paint); }
    const top = [hx - 0.01, Math.max(0.96, hand[1] - (pose.bars === 'swept' ? 0.05 : 0.02)), 0]; bar(g, neck, top, 0.014, 0.014, trim);
    if (pose.bars === 'swept') swept(top[0], top[1] + 0.01);
    else {
      const x = pose.bars === 'aero' ? top[0] + 0.02 : at(POSES.hoods.hands)[0], y = at(POSES.hoods.hands)[1] - 0.02, low = at(POSES.drops.hands); bar(g, top, [x - 0.07, y, 0], 0.013, 0.013, trim);
      for (const s of [-1, 1]) g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[x - 0.07, y, 0], [x - 0.06, y, s * 0.17], [x + 0.03, y - 0.01, s * 0.2], [x + 0.05, y - 0.08, s * 0.205], [low[0], low[1] - 0.01, s * 0.21], [low[0] - 0.11, low[1] - 0.02, s * 0.21]].map((p) => new THREE.Vector3(...p))), 24, 0.013, 7), accent));
      for (const s of [-1, 1]) { // hoods and brake levers
        const z = s * 0.203, hood = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[x + 0.005, y - 0.006, z], [x + 0.045, y + 0.008, z], [x + 0.085, y + 0.03, z], [x + 0.095, y + 0.052, z]].map((p) => new THREE.Vector3(...p))), 12, 0.0165, 9), mat(0x2a2733)); g.add(hood); ball(g, [x + 0.095, y + 0.052, z], 0.0168, mat(0x2a2733));
        g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[x + 0.088, y + 0.02, z], [x + 0.108, y - 0.03, z], [x + 0.1, y - 0.085, z], [x + 0.078, y - 0.125, z]].map((p) => new THREE.Vector3(...p))), 12, 0.0055, 6), steelDark));
      }
      if (pose.bars === 'aero') for (const s of [-1, 1]) bar(g, [x - 0.1, hand[1] - 0.04, s * 0.08], [hand[0] + 0.03, hand[1] - 0.02, s * 0.06], 0.012, 0.012, accent);
    }
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.008, 6, 30), trim); ring.position.set(bb[0], bb[1], 0.06); g.add(ring);
    for (const y of [0.083, -0.083]) bar(g, [bb[0], bb[1] + y, 0.06], [back.x, (back.r || WHEEL_R) + y * 0.4, 0.06], 0.004, 0.004, mat(0x4c4150), 5);
    if (old) bar(g, [hx + 0.01, 0.9, 0], [hx + 0.1, 0.955, 0], 0.009, 0.009, steelDark), ball(g, [hx + 0.12, 0.97, 0], 0.045, brass, 1.2, 1, 1);
  }
  (bike.sprays || []).slice(0, 3).forEach((id, i) => { const d = findDecal(decals, id); if (!d) return; for (const s of [-1, 1]) { const p = decalPlane(d, 0.15); p.position.set(0.12 - i * 0.16, 0.62, s * 0.035); if (s < 0) p.rotation.y = Math.PI; g.add(p); } });

  (bike.trims || []).slice(0, 3).forEach((id) => TRIM[id]?.(g, { hand, saddle, front, back, accent, brass, leather }));

  // ---- the rider, and the cranks their feet turn ----
  const turns = [-1, 1].map((s) => { const arm = rod(0.011, 0.009, trim, 8), pedal = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.016, 0.075), steelDark); g.add(arm, pedal); return { s, arm, pedal }; });
  const stance = penny ? 0.045 : 0.06, man = who && buildHuman(g, who, rider, { hip, bb, crank, stance, sketch, sewn, grips: { kind: pose.bars === 'swept' ? 'swept' : pose.bars === 'aero' ? 'aero' : pose === POSES.drops ? 'drops' : 'drop', at: pose === POSES.hoods ? [hand[0] + 0.035, hand[1] - 0.006] : [hand[0], hand[1]], z: pose.bars === 'aero' ? 0.06 : pose.bars === 'swept' ? 0.265 : 0.205 } });
  const step = (angle, how) => {
    man?.pose(angle, how);
    turns.forEach(({ s, arm, pedal }) => { const a = (s < 0 ? 0 : Math.PI) - angle, p = [bb[0] + crank * Math.cos(a), bb[1] + crank * Math.sin(a), s * (stance + 0.055 * (who?.k || 1))]; between(arm, [bb[0], bb[1], s * 0.055], [p[0], p[1], s * 0.065]); pedal.position.set(...p); pedal.rotation.z = -0.15; });
  };
  step(0.9);
  bake(g, new Set([...wheels.map((w) => w.o), ...turns.flatMap((x) => [x.arm, x.pedal])]));
  (rider.tattoos || []).slice(0, 2).forEach((id, i) => { const d = man && findDecal(decals, id), S = 'LR'[i]; if (!d) return; const p = decalPlane(d, 0.07), { e, w } = man.arms[i]; p.position.copy(e).lerp(w, 0.45).add(new THREE.Vector3(0.005, 0.012, (i ? 1 : -1) * 0.047)); if (!i) p.rotation.y = Math.PI; man.bones[`fore.${S}`].add(p); p.position.sub(e); });

  g.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
  sketching = null;

  let spin = 0, pedal = 0.9, turning = 0, time = 0, stand = 0, wave = 0;
  return {
    group: g,
    pedalTo(angle) { pedal = angle; step(angle); }, // for a picture
    hands: man && man.arms.map((a) => a.wrist), man,
    // grade: the slope of the road; a steep one brings the rider out of the saddle now and then
    update({ speed = 0, cadence = null, power = 0, dt = 0.016, grade = 0, waving = false }) {
      wave = Math.max(0, Math.min(1, wave + (waving ? dt : -dt) * 2.6));
      spin += speed * dt; time += dt;
      for (const { o, R } of wheels) o.rotation.z = -spin / R;
      // 0 rpm means the feet are still. Only guess when nothing measures cadence,
      // and then only while there is power. The legs ease in and out.
      const want = cadence == null ? (power > 5 ? 80 : 0) : cadence;
      turning += (want - turning) * Math.min(1, dt * 5);
      if (penny) pedal = spin / vt.wheels[0].r; else if (turning > 2 || want) pedal += (turning / 60) * Math.PI * 2 * dt; // no freewheel on a penny-farthing
      const up = grade > 0.055 && turning > 20 && pose !== POSES.aerobars && !one && Math.sin(time * 0.21) > 0.25 ? 1 : 0, work = Math.min(1, turning / 90); stand += (up - stand) * Math.min(1, dt * 1.8);
      step(pedal, { stand: stand > 0.01 ? stand : 0, roll: Math.sin(pedal) * (0.018 * work + 0.07 * stand), breath: Math.sin(time * 2.1) * 0.008, look: Math.sin(time * 0.37) * Math.sin(time * 0.13) * 0.22, nod: Math.sin(time * 0.29) * 0.03, wave: wave * wave * (3 - 2 * wave), swing: Math.sin(time * 9) });
    }
  };
}
