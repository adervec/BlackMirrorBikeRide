// The rider as a person: a real human body (body.js) with cut and sewn clothes,
// hair, a painted face, hands that close round the bars and joints that bend.
//
// Everything is made in the body's own resting pose (arms a little out, facing +X)
// and then moved by bones, so cloth and brush strokes stay where they belong.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { bodyData, measure, shape } from './body.js';
import { faceValue, tuneOf } from '../profile/face.js';
import { PaintMaterial, canvasTexture } from './paint.js';
import { dressHead } from './head.js';

const V = (a) => new THREE.Vector3(...a), sat = (x) => Math.min(1, Math.max(0, x)), smooth = (a, b, x) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const SIDES = [['L', -1], ['R', 1]];

// ---- who it is ----
const BUILD = { slim: { slim: 0.75, muscle: 0.12 }, regular: { slim: 0.3, muscle: 0.38 }, stocky: { muscle: 0.85, heavy: 0.18 }, hefty: { heavy: 0.8, muscle: 0.3 } };
export function person(rider, body) {
  const f = rider.face || {}, fem = { a: 0, b: 1, mid: 0.5 }[rider.body?.figure] ?? 0, kin = { one: 'kin1', two: 'kin2', three: 'kin3' }[f.features];
  const shares = { ...BUILD[body.build] || BUILD.regular, fem, shoulders: sat(((body.shoulderWidthCm || 45) / (body.heightCm || 178) - 0.253) * 14 + 0.5) - 0.5, older: { young: 0, middle: 0.35, old: 0.8 }[f.age] ?? 0.08 };
  if (kin) shares[kin] = 1;
  for (const k of [f.faceShape, f.noseType, f.mouthType]) if (k) shares[k] = (shares[k] || 0) + 1; // those without a morph of that name are the plain face
  const tune = tuneOf(f); Object.assign(shares, tune);
  const { pos, J, eye } = shape(shares), k = Math.min(1.25, Math.max(0.75, (body.heightCm || 178) / 178)) * 1.78 / J.crown[1];
  const len = (a, b) => V(J[a]).distanceTo(V(J[b])) * k;
  return { pos, J, k, fem, tune, eye: eye * (1 + tune.eyeSize * 0.05), at: measure(pos, J), legLen: len('thigh.L', 'shin.L') + len('shin.L', 'foot.L'), armLen: len('arm.L', 'fore.L') + len('fore.L', 'hand.L'), ankleUp: J['foot.L'][1] * k };
}

// ---- cutting cloth ----
// Keep the part of a surface where `field` (one number per point) is above 0, cut
// clean along the edge. Points of the result are [i, j, t]: between i and j.
function cut(tris, field) {
  const points = [], index = [], hem = [], seen = new Map();
  const point = (i, j, t) => { const key = j === i ? i : (i < j ? i * 65536 + j : j * 65536 + i) + 65536; let k = seen.get(key); if (k === undefined) { k = points.length; points.push([i, j, t]); seen.set(key, k); } return k; };
  for (let n = 0; n < tris.length; n += 3) {
    const t = [tris[n], tris[n + 1], tris[n + 2]], up = t.map((i) => field[i] > 0), c = up[0] + up[1] + up[2];
    if (!c) continue;
    if (c === 3) { index.push(...t.map((i) => point(i, i, 0))); continue; }
    const poly = [], edge = [];
    for (let e = 0; e < 3; e++) {
      const i = t[e], j = t[(e + 1) % 3];
      if (up[e]) poly.push(point(i, i, 0));
      if (up[e] !== up[(e + 1) % 3]) { const a = Math.min(i, j), b = Math.max(i, j), p = point(a, b, field[a] / (field[a] - field[b])); poly.push(p); edge.push(p); }
    }
    for (let e = 1; e < poly.length - 1; e++) index.push(poly[0], poly[e], poly[e + 1]);
    hem.push(up[0] && !up[1] || up[1] && !up[2] && !up[0] || up[2] && !up[0] && up[1] ? edge : edge.reverse());
  }
  return { points, index, hem };
}

class Tailor {
  constructor(P) {
    const B = bodyData(), N = B.N;
    Object.assign(this, { P, B, N, pos: P.pos, J: P.J, sets: new Map(), bones: [] });
    this.grip();
    this.normal = normals(this.pos, B.skin, N);
    this.place = this._places();
  }

  // Close the hands: the fingers are moved once, here, and from then on belong to the hand.
  grip() {
    const { B, J, pos, N } = this, M = B.bones.map(() => new THREE.Matrix4()); this.hand = {};
    for (const [S, s] of SIDES) {
      const w = V(J[`hand.${S}`]), F = V(J[`f31.${S}`]).sub(w).normalize(), P = V(J[`f21.${S}`]).sub(w).cross(V(J[`f51.${S}`]).sub(w)).normalize(); if (P.dot(V([0, -0.3, -s])) < 0) P.negate();
      this.hand[S] = { F, P, size: V(J[`f31.${S}`]).distanceTo(w) };
      for (let f = 1; f <= 5; f++) {
        const at = [1, 2, 3].map((j) => V(J[`f${f}${j}.${S}`])).concat(V(J[`tip${f}.${S}`])), bend = f === 1 ? [0.55, 0.35, 0.55] : [0.85 + f * 0.05, 1.1, 0.7], total = new THREE.Matrix4();
        for (let j = 0; j < 3; j++) {
          const d = at[j + 1].clone().sub(at[j]).normalize(), axis = (f === 1 ? d.clone().cross(P.clone().addScaledVector(F, 0.6)) : d.clone().cross(P)).normalize();
          const turn = new THREE.Matrix4().makeTranslation(at[j]).multiply(new THREE.Matrix4().makeRotationAxis(axis, bend[j])).multiply(new THREE.Matrix4().makeTranslation(at[j].clone().negate()));
          total.multiply(turn); M[B.bones.indexOf(`f${f}${j + 1}.${S}`)].copy(total);
        }
      }
    }
    const fingers = B.bones.map((b) => /^f\d\d/.test(b)), hands = B.bones.map((b) => B.bones.indexOf('hand.' + b.slice(-1))), p = new THREE.Vector3(), q = new THREE.Vector3(), sum = new THREE.Vector3();
    this.bi = B.bi.slice();
    for (let i = 0; i < N; i++) {
      let any = false; for (let c = 0; c < 4; c++) if (B.bw[i * 4 + c] && fingers[B.bi[i * 4 + c]]) any = true;
      if (!any) continue;
      p.fromArray(pos, i * 3); sum.set(0, 0, 0);
      for (let c = 0; c < 4; c++) { const b = B.bi[i * 4 + c], w = B.bw[i * 4 + c] / 255; if (w) sum.addScaledVector(q.copy(p).applyMatrix4(M[b]), w); if (fingers[b]) this.bi[i * 4 + c] = hands[b]; }
      sum.toArray(pos, i * 3);
    }
  }

  // Where each point is along its limb: arm 0 shoulder, 1 elbow, 2 wrist; leg 0 hip, 1 knee, 2 ankle.
  _places() {
    const { N, B, J, pos } = this, arm = new Float32Array(N).fill(-9), armed = new Float32Array(N), leg = new Float32Array(N).fill(-9), head = new Float32Array(N), p = new THREE.Vector3();
    const of = (re) => B.bones.map((b) => re.test(b)), isArm = of(/^(arm|fore|twist|hand|f\d\d)/), isHead = of(/^head$/);
    for (let i = 0; i < N; i++) {
      p.fromArray(pos, i * 3); const S = p.z < 0 ? 'L' : 'R';
      for (let c = 0; c < 4; c++) { const w = B.bw[i * 4 + c] / 255, b = B.bi[i * 4 + c]; if (isArm[b]) armed[i] += w; if (isHead[b]) head[i] += w; }
      if (armed[i] > 0.01) { const a = V(J[`arm.${S}`]), e = V(J[`fore.${S}`]), w = V(J[`hand.${S}`]), u = e.clone().sub(a), f = w.clone().sub(e), t = p.clone().sub(a).dot(u) / u.lengthSq(); arm[i] = t < 1 ? t : 1 + Math.max(0, p.clone().sub(e).dot(f) / f.lengthSq()); }
      const h = J['thigh.L'][1], k = J['shin.L'][1], a = J['foot.L'][1]; if (armed[i] < 0.3 && p.y < h + 0.12) leg[i] = p.y > k ? (h - p.y) / (h - k) : 1 + (k - p.y) / (k - a);
    }
    return { arm, armed, leg, head };
  }
  field(f) { const a = new Float32Array(this.N), { arm, armed, leg, head } = this.place, p = this.pos; for (let i = 0; i < this.N; i++) a[i] = f({ x: p[i * 3], y: p[i * 3 + 1], z: p[i * 3 + 2], arm: arm[i], armed: armed[i], leg: leg[i], head: head[i], i }); return a; }

  // Sew one piece: what it covers, how far it stands off the skin, its colour and its cloth.
  //   off(v) metres, tint(v, colour) changes the colour point by point, uv(v)
  piece(set, covers, { off = () => 0.004, color = '#ffffff', tint = null, uv = null, hem = true, tris = this.B.skin } = {}) {
    const { points, index, hem: edges } = cut(tris, covers), n = points.length, { pos, normal, bi, B } = this; if (!n) return;
    const P = new Float32Array(n * 3), C = new Float32Array(n * 3), U = new Float32Array(n * 2), I = new Uint16Array(n * 4), W = new Float32Array(n * 4), base = new THREE.Color(color), c = new THREE.Color(), place = this.place, at = (a, i, j, t) => a[i] + (a[j] - a[i]) * t;
    const inner = new Map(), more = []; // the hem turns back to the skin
    points.forEach(([i, j, t], k) => {
      const v = { x: at(pos, i * 3, j * 3, t), y: at(pos, i * 3 + 1, j * 3 + 1, t), z: at(pos, i * 3 + 2, j * 3 + 2, t), arm: at(place.arm, i, j, t), armed: at(place.armed, i, j, t), leg: at(place.leg, i, j, t), head: at(place.head, i, j, t), in: at(covers, i, j, t), lips: at(B.lips, i, j, t) / 255, nx: normal[i * 3], ny: normal[i * 3 + 1], nz: normal[i * 3 + 2] }, o = off(v);
      P[k * 3] = v.x + at(normal, i * 3, j * 3, t) * o; P[k * 3 + 1] = v.y + at(normal, i * 3 + 1, j * 3 + 1, t) * o; P[k * 3 + 2] = v.z + at(normal, i * 3 + 2, j * 3 + 2, t) * o;
      c.copy(base); tint?.(v, c); c.toArray(C, k * 3); if (uv) U.set(uv(v), k * 2);
      const w = new Map(); for (const [q, s] of [[i, 1 - t], [j, t]]) for (let e = 0; e < 4; e++) if (s && B.bw[q * 4 + e]) w.set(bi[q * 4 + e], (w.get(bi[q * 4 + e]) || 0) + s * B.bw[q * 4 + e]);
      const top = [...w].sort((a, b) => b[1] - a[1]).slice(0, 4), sum = top.reduce((a, b) => a + b[1], 0); top.forEach(([b, x], e) => { I[k * 4 + e] = b; W[k * 4 + e] = x / sum; });
      v.k = k; if (hem && i !== j) inner.set(k, [v.x - normal[i * 3] * 0.002, v.y - normal[i * 3 + 1] * 0.002, v.z - normal[i * 3 + 2] * 0.002]);
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setIndex(index); g.computeVertexNormals();
    for (const [k, a, s] of [['color', C, 3], ['uv', U, 2], ['skinIndex', I, 4], ['skinWeight', W, 4]]) g.setAttribute(k, new THREE.BufferAttribute(a, s));
    this.add(set, g);
    if (hem && edges.length) {
      const ids = new Map(), src = [], idx = []; // a strip from the edge of the cloth down to the skin
      const id = (k, low) => { const key = k * 2 + low; if (!ids.has(key)) { ids.set(key, src.length); src.push([k, low]); } return ids.get(key); };
      for (const [a, b] of edges) if (a !== undefined && b !== undefined) { const p = id(a, 0), q = id(b, 0), r = id(a, 1), s = id(b, 1); idx.push(p, q, r, r, q, s, p, r, q, r, s, q); }
      const h = new THREE.BufferGeometry(), pick = (A, s) => { const o = new A.constructor(src.length * s); src.forEach(([k], e) => { for (let c2 = 0; c2 < s; c2++) o[e * s + c2] = A[k * s + c2]; }); return o; }, hp = pick(P, 3), hc = pick(C, 3); src.forEach(([k, low], e) => { if (low) { hp.set(inner.get(k), e * 3); for (let q = 0; q < 3; q++) hc[e * 3 + q] *= 0.6; } });
      const nn = pick(g.attributes.normal.array, 3); h.setAttribute('position', new THREE.BufferAttribute(hp, 3)); h.setAttribute('normal', new THREE.BufferAttribute(nn, 3)); h.setIndex(idx);
      for (const [k, a, s] of [['color', hc, 3], ['uv', pick(U, 2), 2], ['skinIndex', pick(I, 4), 4], ['skinWeight', pick(W, 4), 4]]) h.setAttribute(k, new THREE.BufferAttribute(a, s));
      this.add(set, h);
    }
  }
  add(set, g) { if (!this.sets.has(set)) this.sets.set(set, []); this.sets.get(set).push(g); }

  // Anything else, made in the resting pose, that hangs on one bone.
  hang(set, geo, color, bone) {
    const n = geo.attributes.position.count, b = this.B.bones.indexOf(bone), c = new THREE.Color(color), g = new THREE.BufferGeometry(), C = geo.attributes.color?.array || new Float32Array(n * 3), I = new Uint16Array(n * 4), W = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { if (!geo.attributes.color) c.toArray(C, i * 3); I[i * 4] = b; W[i * 4] = 1; }
    if (!geo.attributes.normal) geo.computeVertexNormals();
    g.setAttribute('position', geo.attributes.position); g.setAttribute('normal', geo.attributes.normal); g.setIndex(geo.index || [...Array(n).keys()]);
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2)); g.setAttribute('color', new THREE.BufferAttribute(C, 3)); g.setAttribute('skinIndex', new THREE.BufferAttribute(I, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(W, 4));
    this.add(set, g);
  }
}

function normals(pos, tris, N) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(new THREE.BufferAttribute(tris, 1)); g.computeVertexNormals(); return g.attributes.normal.array;
}

// ---- cloth ----
// Hoops, blocks or dots; one square is 0.6 m of cloth.
function printed(j) {
  if (!j.pattern || j.pattern === 'solid') return null;
  const map = canvasTexture(512, 512, (x) => {
    x.fillStyle = j.color; x.fillRect(0, 0, 512, 512); x.fillStyle = j.accent || '#ffffff';
    if (j.pattern === 'stripes') for (let i = 0; i < 10; i++) x.fillRect(0, i * 51.2 + 10, 512, 25);
    else if (j.pattern === 'blocks') x.fillRect(0, 130, 512, 120);
    else for (let i = 0; i < 12; i++) for (let k = 0; k < 12; k++) { x.beginPath(); x.arc(i * 42.67 + (k % 2) * 21 + 10, k * 42.67 + 21, 9, 0, 7); x.fill(); }
  });
  if (map) map.wrapS = map.wrapT = THREE.RepeatWrapping;
  return map;
}

const dark = (c, k) => '#' + new THREE.Color(c).multiplyScalar(k).getHexString();
// Soft folds: cloth is never quite flat.
const fold = (v, a) => a * (Math.sin(v.y * 95 + Math.sin(v.z * 31 + v.x * 17) * 1.7) * 0.6 + Math.sin((v.x + v.z) * 60 + v.y * 41) * 0.4);

function dress(T, rider) {
  const clo = rider.clothing, { J, P } = T, neck = J.neck, hipY = J['thigh.L'][1], skin = rider.face.skinTone, bare = []; // bare: every garment's field, so nothing is skin twice
  const wear = (set, f, o) => { const a = T.field(f); T.piece(set, a, o); bare.push(a); };
  // Distance outside the neck opening: a ring round the neck, which leans forward; lower at the throat.
  const lean = (J.head[0] - neck[0]) / (J.head[1] - neck[1]), collar = (v, up = 0) => { const y = v.y - neck[1], dx = v.x - neck[0] - lean * y; return Math.min(0.045 - y, (0.3 - v.head) * 0.1, Math.max(Math.hypot(dx * (dx > 0 ? 0.74 : 0.82), v.z) - 0.0715 + up, (-0.062 - y - Math.max(0, -dx) * 0.6 + up) * 0.9)); };
  const jersey = clo.jersey || {}, race = jersey.item === 'classic' || jersey.item === 'team', long = !race && jersey.item !== 'hawaiian', sleeve = long ? 1.93 : 0.66, slack = race ? 0.003 : jersey.item === 'hawaiian' ? 0.016 : 0.008;
  const map = printed(jersey), shirt = map ? 'print' : 'cloth', hemY = hipY + (jersey.item === 'hawaiian' ? -0.06 : 0.015);
  const loose = (v) => slack + fold(v, slack * 0.45) + (race ? 0 : 0.014 * smooth(hemY + 0.16, hemY + 0.03, v.y) * (v.armed < 0.3 ? 1 : 0)) + (long && v.arm > 0.5 ? 0.005 * Math.sin(Math.min(1, v.arm - 0.5) * 9) ** 2 + 0.006 * smooth(1.5, 1.8, v.arm) * smooth(1.93, 1.84, v.arm) : 0);
  const body = (v) => Math.min(collar(v), v.armed > 0.5 ? 1 : (v.y - hemY) * (v.armed > 0.05 ? 20 : 1), (v.armed > 0.05 ? sleeve - v.arm : 1) * 0.3);
  const uv = (v) => (v.armed > 0.5 ? [(v.x + v.z) / 0.6, (v.arm * 0.29 + 0.05) / 0.6] : [(v.x * 0.6 + v.z) / 0.6, (1.45 - v.y) / 0.6]);
  const split = (on) => (v) => Math.min(body(v), (on ? v.armed - 0.5 : 0.5 - v.armed) * 0.04);
  for (const on of [false, true]) wear(shirt, split(on), { off: loose, color: map ? '#ffffff' : jersey.color, uv, hem: false });
  T.piece('cloth', T.field((v) => Math.min(collar(v, 0.005), 0.012 - collar(v))), { off: () => slack * 0.5 + 0.0045, color: jersey.accent && jersey.pattern !== 'solid' ? jersey.accent : dark(jersey.color, 0.8) }); // collar band
  T.piece('cloth', T.field((v) => (v.armed > 0.3 ? 0.012 - Math.abs(v.arm - (sleeve - 0.03)) * 0.28 : -1)), { off: (v) => loose(v) * 0.9 + 0.002, color: jersey.accent && jersey.pattern !== 'solid' ? jersey.accent : dark(jersey.color, 0.8) }); // cuffs
  if (clo.gilet && clo.gilet.item !== 'none') {
    const puff = clo.gilet.item === 'puffer', open = (v) => (v.x > 0.03 ? Math.abs(v.z) - 0.006 : 1);
    T.piece('cloth', T.field((v) => Math.min(collar(v, 0.012), (v.y - hemY + 0.005) * (v.armed > 0.05 ? 20 : 1), 0.42 - v.armed, open(v))), { off: (v) => slack + 0.006 + (puff ? 0.008 + 0.014 * Math.abs(Math.sin(v.y * 48)) : fold(v, 0.002)), color: clo.gilet.color, tint: clo.gilet.item === 'hiviz' ? (v, c) => { if (Math.abs(v.y - 1.13) < 0.022) c.set('#e8edf0'); } : null });
  }

  // legs
  const kind = clo.shorts?.item || 'bib', to = { bib: 0.72, baggy: 0.97, jorts: 0.9, knickers: 1.2, tights: 1.86 }[kind] ?? 0.72, wide = { baggy: 0.022, jorts: 0.014, knickers: 0.03 }[kind] || 0.0025, waist = hemY + (kind === 'bib' || kind === 'tights' ? 0.1 : 0.045);
  const legs = clo.shorts?.color || '#111111', cloth = (v) => (v.leg < 0 ? 0.5 * smooth(-0.12, 0, v.leg) + 0.1 : 1) * wide * (kind === 'knickers' ? 0.25 + 0.75 * smooth(0.0, 0.75, v.leg) * smooth(1.2, 1.06, v.leg) : 0.3 + 0.7 * smooth(0, 0.5, v.leg)) * (v.leg < 0.25 ? sat(0.35 + Math.abs(v.z) * 6) : 1) + fold(v, wide * 0.13);
  const trousers = (v) => Math.min((waist - v.y), (to - v.leg) * 0.42, v.armed > 0.3 ? -1 : 1);
  wear('cloth', trousers, { off: cloth, color: legs });
  if (kind === 'bib' || kind === 'knickers') T.piece('cloth', T.field((v) => 0.014 - Math.abs(v.leg - to + 0.035) * 0.42), { off: (v) => cloth(v) + 0.0015, color: dark(legs, kind === 'knickers' ? 0.72 : 1.5) }); // the gripper or the knee band

  // socks and shoes
  const sock = clo.socks?.item || 'none', high = { ankle: 1.78, tall: 1.42, wool: 1.5, rainbow: 1.42 }[sock], R = ['#d8432f', '#e8902f', '#e8c93a', '#3f9a5a', '#3a6ab0', '#7a4aa0'];
  const shoe = clo.shoes?.item || 'road', shoeTop = { boots: 1.72, road: 1.93, mtb: 1.9, sneakers: 1.92, sandals: 1.97 }[shoe] ?? 1.93;
  if (high) wear('cloth', (v) => Math.min(v.leg - high, 2.06 - v.leg) * 0.4, { off: (v) => (sock === 'wool' ? 0.005 : 0.002) + 0.003 * smooth(high + 0.07, high + 0.02, v.leg), color: clo.socks.color, tint: sock === 'rainbow' ? (v, c) => c.set(R[Math.floor(sat((v.leg - high) * 1.6) * 5.99)]) : null });
  for (const [S, s] of SIDES) footwear(T, S, s, shoe, clo.shoes?.color || '#dddddd', shoeTop);
  if (shoe === 'boots') wear('leather', (v) => Math.min(v.leg - shoeTop, 2.02 - v.leg) * 0.4, { off: () => 0.007, color: clo.shoes.color });

  // gloves
  const gl = clo.gloves?.item || 'none';
  if (gl !== 'none') {
    const ends = gl === 'long' ? 9 : 0.055; // from the knuckles to where short fingers stop
    wear('cloth', (v) => { if (v.armed < 0.5) return -1; const S = v.z < 0 ? 'L' : 'R', k = V(J[`f31.${S}`]), d = (v.x - k.x) * T.hand[S].F.x + (v.y - k.y) * T.hand[S].F.y + (v.z - k.z) * T.hand[S].F.z; return Math.min((v.arm - 1.97) * 0.25, ends === 9 ? 1 : 0.02 - d + 0.004); }, { off: () => 0.002, color: clo.gloves.color });
  }

  // skin, wherever nothing covers it (and a little under every hem)
  const show = new Float32Array(T.N); for (let i = 0; i < T.N; i++) { let m = 1; for (const a of bare) m = Math.min(m, 0.012 - a[i]); show[i] = m; }
  for (let i = 0; i < T.N; i++) if (T.place.leg[i] > 1.985) show[i] = -1; // feet are in the shoes
  const eyes = ['L', 'R'].map((S) => J[`eye.${S}`]), old = { middle: 0.4, old: 1 }[rider.face.age] || 0, own = new THREE.Color(skin), lipC = own.clone().multiply(new THREE.Color(0.97, 0.66, 0.64)).lerp(own.clone().multiply(new THREE.Color(0.98, 0.48, 0.48)), T.P.fem * 0.6), rose = own.clone().multiply(new THREE.Color(1.12, 0.45, 0.35)), shade = new THREE.Color('#5a2a38'), beard = new THREE.Color(rider.face.facialHairColor), stubble = { stubble: 0.5, beard: 0.5, goatee: 0.12, mustache: 0.08, handlebar: 0.08 }[rider.face.facialHair] || 0;
  const face = T.face = faceMap(J, eyes, T.P), pale = new THREE.Color(skin).getHSL({}).l, blush = (0.16 + pale * 0.34) * (1 + T.P.tune.blush * 1.6), stub = Math.max(stubble, T.P.tune.shadow * 0.9), lipstick = new THREE.Color(faceValue(rider.face, 'lipColor')), lid = new THREE.Color(faceValue(rider.face, 'shadowColor'));
  T.piece('flesh', show, { off: () => 0, color: skin, hem: false, tint: (v, c) => {
    if (v.head > 0.4) {
      const u = face(v), warm = Math.max(u.cheek * 0.95, u.nose * 0.7, u.ear);
      c.lerp(rose, warm * blush); c.lerp(shade, u.socket * (0.26 + old * 0.12)); if (T.P.tune.eyeShadow) c.lerp(lid, u.lid * T.P.tune.eyeShadow * 0.8); if (stub) c.lerp(beard, u.jaw * stub * 0.55); c.lerp(lipC, smooth(0.16, 0.5, v.lips)); if (T.P.tune.lipTint) c.lerp(lipstick, smooth(0.16, 0.5, v.lips) * T.P.tune.lipTint * 0.9);
      c.lerp(shade, smooth(0.0045, 0.0, Math.abs(v.y - u.mouthY)) * v.lips * 0.3);
    } else { const joint = v.armed > 0.5 ? Math.exp(-(((v.arm - 1) / 0.12) ** 2)) * 0.8 + smooth(2.1, 2.4, v.arm) : Math.exp(-(((v.leg - 1) / 0.1) ** 2)); c.lerp(rose, joint * blush * 0.7); }
  } });
  return face;
}

// Soft areas of a face, measured from the eyes: where blood shows, where shadow gathers, where a beard grows.
function faceMap(J, eyes, P) {
  const ex = eyes[0][0], ey = eyes[0][1], ez = Math.abs(eyes[0][2]), mouthY = ey + mouthOf(P), low = mouthOf(P) / -0.0715, deep = (ey - P.at.chin[1]) / plain().chin, noseY = P.at.nose[1] - ey, g = (d, r) => Math.exp(-(d * d) / (r * r));
  return (v) => { const az = Math.abs(v.z), fx = v.x - ex, fy = v.y - ey; return {
    cheek: g(Math.hypot(az - ez * 1.45, fy + 0.043 * low), 0.026) * smooth(-0.07, -0.01, fx), nose: g(Math.hypot(az * 1.1, fy - noseY), 0.017) * smooth(0.0, 0.02, fx), ear: smooth(0.066, 0.076, az) * smooth(-0.03, -0.06, fx) * smooth(0.03, 0.01, Math.abs(fy + 0.02)),
    socket: g(Math.hypot((az - ez) * 0.8, (fy - 0.002) * 1.35), 0.016) * smooth(-0.02, 0, fx), lid: g(Math.hypot((az - ez) * 0.75, (fy - 0.011) * 1.5), 0.0145) * smooth(-0.02, 0, fx) * smooth(0, 0.005, fy),
    jaw: smooth(ey - 0.052 * low, ey - 0.07 * low, v.y - Math.max(0, az - 0.03) * 1.25) * smooth(ey - 0.155 * deep, ey - 0.13 * deep, v.y) * smooth(-0.1, -0.055, fx), mouthY, fx, fy, az
  }; };
}
// Where the lips meet, from the eyes; and the plain face to compare with.
let _plain = null;
const plain = () => { if (_plain?.B === bodyData()) return _plain; const { pos, J } = shape({}), m = measure(pos, J); return (_plain = { B: bodyData(), mouth: m.mouth, mouthW: m.mouthW, chin: J['eye.R'][1] - m.chin[1], browIn: m.browIn, browOut: m.browOut }); };
const mouthOf = (P) => P.at.mouth - plain().mouth - 0.0715;
export const faceSizes = (P) => ({ mouthY: mouthOf(P), wide: P.at.mouthW / plain().mouthW, deep: (P.J['eye.R'][1] - P.at.chin[1]) / plain().chin, browIn: P.at.browIn - plain().browIn, browOut: P.at.browOut - plain().browOut });

// A shoe shaped round the foot, with a sole.
function footwear(T, S, s, kind, color, top) {
  const { pos, N, J } = T, toe = J[`toes.${S}`], heel = J[`foot.${S}`]; let x0 = 9, x1 = -9;
  const foot = []; for (let i = 0; i < T.B.lashFrom; i++) if (pos[i * 3 + 1] < heel[1] * 1.15 && pos[i * 3 + 2] * s > 0 && T.place.armed[i] < 0.1) { foot.push(i); x0 = Math.min(x0, pos[i * 3]); x1 = Math.max(x1, pos[i * 3]); }
  const n = 22, m = 20, L = x1 - x0, rows = []; // rings along the foot, each as wide and high as the foot is there
  for (let r = 0; r < n; r++) {
    const u = r / (n - 1), x = x0 + u * L, near = foot.filter((i) => Math.abs(pos[i * 3] - x) < L * 0.06), zs = near.map((i) => pos[i * 3 + 2]), ys = near.map((i) => pos[i * 3 + 1]);
    rows.push({ u, x, z0: Math.min(...zs), z1: Math.max(...zs), h: Math.min(Math.max(...ys), heel[1] * 1.02) });
  }
  for (let pass = 0; pass < 3; pass++) for (let r = 1; r < n - 1; r++) for (const k of ['z0', 'z1', 'h']) rows[r][k] = (rows[r - 1][k] + 2 * rows[r][k] + rows[r + 1][k]) / 4;
  const sole = kind === 'boots' || kind === 'sneakers' || kind === 'mtb' ? 0.016 : 0.009, ring = (grow, y0, hOf, sq) => {
    const P = [], I = []; rows.forEach(({ u, x, z0, z1, h }) => {
      const end = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u * 2 - 1), 5)), 0.5), c = (z0 + z1) / 2, w = ((z1 - z0) / 2 + grow) * (0.25 + 0.75 * end), H = hOf(h, u) * (0.35 + 0.65 * end), X = x + (u - 0.5) * (0.018 + grow);
      for (let a = 0; a < m; a++) { const t = a / m * Math.PI * 2, cs = Math.cos(t), sn = Math.sin(t); P.push(X, y0 + H * (0.5 + 0.5 * Math.sign(sn) * Math.pow(Math.abs(sn), sq)), c + w * Math.sign(cs) * Math.pow(Math.abs(cs), sq * (sn > 0 ? 1 : 0.55))); }
    });
    for (let r = 0; r < n - 1; r++) for (let a = 0; a < m; a++) { const b = (a + 1) % m, p = r * m + a, q = r * m + b; I.push(p, q, p + m, q, q + m, p + m); }
    for (const [r, flip] of [[0, 1], [n - 1, 0]]) { const c = P.length / 3; P.push(rows[r].x + (r ? 0.5 : -0.5) * 0.02, y0 + 0.5 * hOf(rows[r].h, r / (n - 1)) * 0.35, (rows[r].z0 + rows[r].z1) / 2); for (let a = 0; a < m; a++) { const b = (a + 1) % m; flip ? I.push(c, r * m + b, r * m + a) : I.push(c, r * m + a, r * m + b); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); return g;
  };
  const bone = `foot.${S}`, set = kind === 'sneakers' || kind === 'sandals' ? 'cloth' : 'leather';
  T.hang('cloth', ring(0.006, -sole, () => sole + 0.006, 0.35), kind === 'sneakers' ? '#f4efe2' : '#2a2430', bone);
  T.hang(set, ring(0.004, -0.001, (h) => h + 0.009, 0.72), kind === 'sandals' ? '#7a5230' : color, bone);
  T.sole = sole;
  const mid = rows[Math.round(n * 0.56)], lace = kind === 'road' ? dark(color, 0.6) : '#f0e6cc', zc = (mid.z0 + mid.z1) / 2;
  for (let q = 0; q < (kind === 'sandals' ? 0 : 3); q++) { const r = rows[Math.round(n * (0.44 + q * 0.085))], w = (r.z1 - r.z0) * 0.34, c = (r.z0 + r.z1) / 2, curve = new THREE.CatmullRomCurve3([-1, -0.5, 0, 0.5, 1].map((e) => new THREE.Vector3(r.x + e * s * 0.004, r.h + 0.0115 - e * e * 0.014, c + e * w))); T.hang('cloth', new THREE.TubeGeometry(curve, 10, kind === 'road' ? 0.0055 : 0.0026, 5), lace, bone); }
  void toe; void zc; void top; void N;
}

// ---- joints ----
const _m = new THREE.Matrix4(), _x = new THREE.Vector3(), _z = new THREE.Vector3();
const basis = (dir, pole) => { const y = dir.clone().normalize(), z = new THREE.Vector3().crossVectors(y, pole).normalize(), x = new THREE.Vector3().crossVectors(z, y); return new THREE.Matrix4().makeBasis(x.negate(), y, z); };
const turnOf = (d0, p0, d1, p1) => new THREE.Quaternion().setFromRotationMatrix(_m.multiplyMatrices(basis(d1, p1), basis(d0, p0).invert()));
const around = (a) => new THREE.Quaternion().setFromAxisAngle(_z.set(0, 0, 1), a);
// Where a knee or elbow goes: two lengths between a and b, bent towards `to`.
export function bend(a, b, l1, l2, to) {
  const d = b.clone().sub(a), l = Math.min(d.length(), (l1 + l2) * 0.9995); d.normalize();
  const along = (l1 * l1 - l2 * l2 + l * l) / (2 * l), off = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  return a.clone().addScaledVector(d, along).addScaledVector(_x.copy(to).addScaledVector(d, -_x.dot(d)).normalize(), off);
}

const SETS = { flesh: { flesh: true, size: 0.22, amount: 0.5 }, cloth: { size: 0.34, amount: 0.62 }, print: { size: 0.34, amount: 0.5 }, leather: { size: 0.3, amount: 0.6, shine: 0.3 }, hair: { size: 0.1, amount: 0.9, stretch: [1, 0.35] }, gloss: { size: 0.5, amount: 0.4, shine: 0.5 } };

// The slow part, a tenth of a second: everything worn, one geometry per kind of cloth. sewing.js does it in the background.
export function sew(who, rider) {
  const T = new Tailor(who), face = dress(T, rider); dressHead(T, rider, face);
  const sets = [...T.sets].map(([set, list]) => { const g = mergeGeometries(list); for (const q of list) q.dispose(); return [set, g]; });
  return { sets, hand: T.hand, sole: T.sole };
}

// who: from person(). hold: { hip: [x, y], bb, crank, grips: { kind, at: [x, y], z } }
export function buildHuman(g, who, rider, { hip, bb, crank, grips, stance = 0.06, sketch = null, sewn = null }) {
  const T = sewn || sew(who, rider), { J, k } = who, B = bodyData();
  const bones = B.bones.map((name) => { const b = new THREE.Bone(); b.name = name; b.matrixAutoUpdate = false; g.add(b); return b; }), at = Object.fromEntries(B.bones.map((n, i) => [n, bones[i]])), rest = (n) => V(J[n]);
  const skeleton = new THREE.Skeleton(bones, B.bones.map((n) => new THREE.Matrix4().makeTranslation(rest(n).negate()))), map = printed(rider.clothing.jersey || {});
  for (const [set, geo] of T.sets) {
    const mesh = new THREE.SkinnedMesh(geo, new PaintMaterial({ color: 0xffffff, vertexColors: true, local: true, sketch, side: set === 'hair' ? THREE.DoubleSide : THREE.FrontSide, ...SETS[set], map: set === 'print' ? map : null }));
    mesh.frustumCulled = false; mesh.bind(skeleton, new THREE.Matrix4()); mesh.name = set; g.add(mesh);
  }

  const P = {}, Q = {}, set = (n) => { at[n].matrix.compose(P[n], Q[n], _x.setScalar(k)); at[n].matrixWorldNeedsUpdate = true; };
  const follow = (child, parent) => (P[child] = rest(child).sub(rest(parent)).multiplyScalar(k).applyQuaternion(Q[parent]).add(P[parent]));
  const seat = new THREE.Vector3(hip[0], hip[1], 0), mid = rest('thigh.L').setZ(0);

  // The trunk at a lean, in radians; sway rolls the shoulders a little.
  function trunk(lean, { roll = 0, drop = 0, breath = 0, look = 0, nod = 0, up = null } = {}) {
    const r = (a, s = 1) => around(-a).multiply(new THREE.Quaternion().setFromAxisAngle(_z.set(1, 0, 0), roll * s));
    Q.pelvis = r(lean * 0.62 - 0.05, 1); P.pelvis = rest('pelvis').sub(mid).multiplyScalar(k).applyQuaternion(Q.pelvis).add(up || seat); P.pelvis.y += drop;
    Q.belly = r(lean * 0.92, 0.3); follow('belly', 'pelvis'); Q.chest = r(lean * 1.12 + breath, -0.5); follow('chest', 'belly');
    Q.neck = r(lean * 0.66, -0.2); follow('neck', 'chest'); Q.head = r(lean * 0.16 + 0.03 + nod, 0).premultiply(new THREE.Quaternion().setFromAxisAngle(_z.set(0, 1, 0), look)); follow('head', 'neck');
    for (const [S, s] of SIDES) { Q[`clav.${S}`] = Q.chest.clone().multiply(new THREE.Quaternion().setFromAxisAngle(_z.set(0, 1, 0), s * 0.16)); follow(`clav.${S}`, 'chest'); follow(`arm.${S}`, `clav.${S}`); }
  }

  // How each kind of bar is held: the way the fingers point (F), where the palm faces (P) and where the elbows go.
  const HOLD = {
    swept: (s) => ({ F: [0.72, -0.5, -s * 0.48], P: [-0.5, -0.78, -s * 0.25], el: [-0.35, -0.75, s * 0.62], reach: 0.93 }),
    drop: (s) => ({ F: [0.9, -0.38, -s * 0.05], P: [-0.28, -0.55, -s * 0.8], el: [-0.25, -1, s * 0.5], reach: 0.955 }),
    drops: (s) => ({ F: [0.72, -0.68, 0], P: [-0.45, -0.3, -s * 0.85], el: [-0.35, -0.75, s * 0.62], reach: 0.93 }),
    aero: (s) => ({ F: [0.86, 0.34, -s * 0.06], P: [0.0, -0.25, -s], el: [0.1, -1, s * 0.3], reach: 0.8 })
  }[grips.kind];
  const arms = SIDES.map(([S, s]) => {
    const h = T.hand[S], how = HOLD(s), F = V(how.F).normalize(), Pn = V(how.P); Pn.addScaledVector(F, -Pn.dot(F)).normalize();
    const a = rest(`arm.${S}`), e = rest(`fore.${S}`), w = rest(`hand.${S}`), tw = rest(`twist.${S}`), line = w.clone().sub(a), pole = e.clone().sub(a).addScaledVector(line, -e.clone().sub(a).dot(line) / line.lengthSq()); if (pole.length() < 0.004) pole.set(-1, 0, 0);
    const wrist = new THREE.Vector3(grips.at[0], grips.at[1], s * grips.z).addScaledVector(F, -h.size * 0.94 * k).addScaledVector(Pn, -0.026 * k); // the bar lies where the fingers begin
    return { S, s, h, F, Pn, a, e, w, tw, pole: pole.normalize(), el: V(how.el), wrist, l1: a.distanceTo(e) * k, l2: e.distanceTo(w) * k };
  });
  const grip = arms.map((A) => ({ wrist: A.wrist, F: A.F, Pn: A.Pn, el: A.el }));
  // wave: 0 to 1, the left hand up and out beside the head; swing: its to and fro
  function lift(w, swing) {
    const A = arms[0], G = grip[0]; if (!w) { Object.assign(A, G); return; }
    const sh = P['arm.L'], up = new THREE.Vector3(sh.x + 0.16 * k, sh.y + 0.3 * k, sh.z - (0.3 + 0.07 * swing) * k), to = (a, b) => a.clone().lerp(b, w).normalize();
    const F = to(G.F, V([0.1, 1, -0.35 * swing])), Pn = to(G.Pn, V([1, 0, 0])); Pn.addScaledVector(F, -Pn.dot(F)).normalize();
    Object.assign(A, { wrist: G.wrist.clone().lerp(up, w), F, Pn, el: to(G.el, V([-0.1, -0.9, -0.5])) });
  }
  function reachOut() {
    for (const A of arms) {
      const { S } = A, sh = P[`arm.${S}`], el = bend(sh, A.wrist, A.l1, A.l2, A.el), d1 = el.clone().sub(sh), d2 = A.wrist.clone().sub(el);
      Q[`arm.${S}`] = turnOf(A.e.clone().sub(A.a), A.pole, d1, A.el); Q[`fore.${S}`] = turnOf(A.w.clone().sub(A.e), A.pole, d2, A.el); P[`fore.${S}`] = el; P[`hand.${S}`] = A.wrist;
      Q[`hand.${S}`] = turnOf(A.h.F, A.h.P, A.F, A.Pn); // and the forearm twists part of the way to the hand
      const full = turnOf(A.w.clone().sub(A.e), A.h.P, d2, A.Pn); Q[`twist.${S}`] = Q[`fore.${S}`].clone().slerp(full, 0.6); follow(`twist.${S}`, `fore.${S}`);
    }
  }

  // Lean until the arms are as straight as this position asks for.
  const want = HOLD(1).reach * who.armLen; let lo = -0.12, hi = 1.3;
  for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2; trunk(m); if (P['arm.R'].distanceTo(arms[1].wrist) > want) lo = m; else hi = m; }
  const lean = (lo + hi) / 2;

  const legs = SIDES.map(([S, s], i) => {
    const t = rest(`toes.${S}`), f = rest(`foot.${S}`), ball = new THREE.Vector3(t.x - 0.012, -T.sole, f.z); // over the pedal
    return { S, s, i, up: f.clone().sub(ball).multiplyScalar(k), toe: t.clone().sub(f), hip0: rest(`thigh.${S}`), knee0: rest(`shin.${S}`), foot0: f, l1: rest(`thigh.${S}`).distanceTo(rest(`shin.${S}`)) * k, l2: rest(`shin.${S}`).distanceTo(f) * k };
  });
  const pedals = [new THREE.Vector3(), new THREE.Vector3()], FORE = new THREE.Vector3(1, 0, 0);
  function pedal(angle) {
    for (const L of legs) {
      const a = (L.s < 0 ? 0 : Math.PI) - angle, p = pedals[L.i].set(bb[0] + crank * Math.cos(a), bb[1] + crank * Math.sin(a), L.s * (stance + 0.055 * k)), tip = -0.2 + 0.16 * Math.cos(a) - 0.1 * Math.sin(a); // toes down behind and over the top
      Q[`foot.${L.S}`] = around(tip); const ankle = P[`foot.${L.S}`] = L.up.clone().applyQuaternion(Q[`foot.${L.S}`]).add(p).add(new THREE.Vector3(0, 0.012, 0));
      const H = follow(`thigh.${L.S}`, 'pelvis'), out = new THREE.Vector3(1, 0.3, L.s * 0.1), K = bend(H, ankle, L.l1, L.l2, out);
      Q[`thigh.${L.S}`] = turnOf(L.knee0.clone().sub(L.hip0), FORE, K.clone().sub(H), out); Q[`shin.${L.S}`] = turnOf(L.foot0.clone().sub(L.knee0), FORE, ankle.clone().sub(K), out); P[`shin.${L.S}`] = K;
      Q[`toes.${L.S}`] = Q[`foot.${L.S}`]; follow(`toes.${L.S}`, `foot.${L.S}`);
    }
  }
  let hidden = false;
  const moved = B.bones.filter((n) => !/^f\d\d/.test(n)), fingers = B.bones.filter((n) => /^f\d\d/.test(n));
  for (const n of fingers) { P[n] = new THREE.Vector3(); Q[n] = new THREE.Quaternion(); set(n); }

  return {
    pedals, lean, bones: at, arms,
    // angle of the cranks; how: see trunk(), stand 0 to 1 = out of the saddle
    pose(angle, how = {}) {
      const st = how.stand || 0, up = st ? new THREE.Vector3(seat.x + 0.24 * st * k, seat.y + 0.085 * st * k + 0.018 * st * Math.cos(angle * 2), Math.sin(angle) * 0.035 * st) : null;
      trunk(lean * (1 - 0.12 * st), { ...how, up }); lift(how.wave || 0, how.swing || 0); reachOut(); pedal(angle); for (const n of moved) set(n); if (hidden) at.head.matrix.scale(_x.setScalar(0)); // no face in front of your own eyes
    },
    joint: (n) => P[n],
    headless(v) { hidden = v; }
  };
}
