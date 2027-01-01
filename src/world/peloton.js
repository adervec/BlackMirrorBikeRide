// The computer riders on the road. The few nearest the camera are drawn like
// the player; everyone else is one simple painted figure in eight positions of
// the pedals, each drawn in a single go, so a hundred of them cost little.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { profileAt } from '../routes/virtualRoute.js';
import { defaultBike } from '../profile/garage.js';
import { defaultRider } from '../profile/customize.js';
import { PaintMaterial } from './paint.js';
import { buildAvatar } from './avatar.js';
import { sewAway } from './sewing.js';

const NEAR = 38, SOON = 130, KEPT = 14, POSES = 8, UP = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const q = new THREE.Quaternion(), tilt = new THREE.Quaternion(), pos = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), M = new THREE.Matrix4(), side = new THREE.Vector3(), c = new THREE.Color();
const BIKES = ['#c0392b', '#1c2b45', '#2f6f5e', '#b8402b', '#e8b83a', '#4a5f9a'], SKIN = '#d8a07a', LEGS = '#232734';
const PLAIN = { value: 0, many: true }; // no sketch, but the same shaders as the player, who may be one
const OWN = 0, JERSEY = 1, FLESH = 2, BIKE = 3, SHORTS = 4; // whose colour a point takes, see `crowd` in paint.js

// Faces +X like the avatar: the same bike and person for everyone, in eight positions of the pedals.
let figures = null;
function makeFigures() {
  const parts = [], add = (g, color, part, place) => {
    const n = g.toNonIndexed(), m = n.attributes.position.count, k = new THREE.Color(color), a = new Float32Array(m * 3);
    for (let i = 0; i < a.length; i += 3) k.toArray(a, i);
    n.setAttribute('color', new THREE.BufferAttribute(a, 3)); n.setAttribute('part', new THREE.BufferAttribute(new Float32Array(m).fill(part), 1)); n.applyMatrix4(place); parts.push(n);
  };
  const at = (x, y, z = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(Z, rz), one);
  const limb = (a, b, z, r, color, part) => { const dx = b[0] - a[0], dy = b[1] - a[1]; add(new THREE.CylinderGeometry(r, r, Math.hypot(dx, dy), 6), color, part, at((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, z, Math.atan2(dy, dx) - Math.PI / 2)); };
  for (const x of [-0.5, 0.52]) add(new THREE.TorusGeometry(0.32, 0.02, 5, 16), '#22252e', OWN, at(x, 0.34));
  for (const [a, b] of [[[-0.06, 0.33], [-0.17, 0.84]], [[-0.17, 0.84], [0.35, 0.88]], [[-0.06, 0.33], [0.38, 0.75]], [[-0.17, 0.8], [-0.5, 0.34]], [[0.37, 0.8], [0.52, 0.34]]]) limb(a, b, 0, 0.022, '#ffffff', BIKE);
  const people = farPeople(); if (people) return people.map((g) => mergeGeometries([...parts, g]));
  limb([-0.18, 1.08], [0.18, 1.42], 0, 0.16, '#ffffff', JERSEY); // without the body file
  for (const s of [-1, 1]) {
    limb([0.16, 1.42], [0.45, 1.04], s * 0.17, 0.045, '#ffffff', JERSEY);
    const p = s > 0 ? [0.02, 0.22] : [-0.12, 0.5], knee = s > 0 ? [0.22, 0.72] : [0.27, 0.92];
    limb([-0.15, 1.05], knee, s * 0.1, 0.075, '#ffffff', SHORTS); limb(knee, p, s * 0.11, 0.05, '#ffffff', FLESH);
  }
  add(new THREE.SphereGeometry(0.12, 10, 8), '#ffffff', FLESH, at(0.31, 1.66)); add(new THREE.SphereGeometry(0.14, 10, 6, 0, 7, 0, Math.PI / 2), '#ffffff', JERSEY, at(0.3, 1.7));
  return [mergeGeometries(parts)];
}

// The same person as up close, with every point within a few centimetres drawn into
// one: about two thousand triangles, and the same outline. Which points go together is
// settled once, so nothing flickers as the legs go round.
function farPeople(step = 0.042) {
  const rider = defaultRider(), clo = rider.clothing; Object.assign(clo.jersey, { item: 'classic', color: '#ffffff', pattern: 'solid' }); Object.assign(clo.shorts, { item: 'bib', color: LEGS }); clo.hat.item = 'none'; Object.assign(clo.helmet, { item: 'aero', color: '#ffffff' }); rider.face.skinTone = SKIN;
  const a = buildAvatar({ rider, bike: defaultBike() }); if (!a.man) return null;
  const v = new THREE.Vector3(), cells = [], tris = [], skins = []; a.group.updateMatrixWorld(true); const grid = new Map();
  a.group.traverse((o) => { if (o.isSkinnedMesh) skins.push(o); });
  for (const o of skins) {
    const C = o.geometry.attributes.color, I = o.geometry.index, ids = o.userData.ids = [];
    for (let i = 0; i < C.count; i++) {
      o.getVertexPosition(i, v); const k = [v.x, v.y, v.z].map((x) => Math.round(x / step)).join(); let e = grid.get(k);
      if (!e) { c.fromBufferAttribute(C, i); cells.push(e = { i: cells.length, c: new THREE.Color(0), n: 0, part: o.name === 'flesh' ? FLESH : Math.min(c.r, c.g, c.b) > 0.55 ? JERSEY : o.name === 'cloth' && c.r < 0.08 ? SHORTS : OWN }); grid.set(k, e); }
      e.c.r += C.getX(i); e.c.g += C.getY(i); e.c.b += C.getZ(i); e.n++; ids.push(e.i);
    }
    for (let i = 0; i < I.count; i += 3) { const t = [0, 1, 2].map((e) => ids[I.getX(i + e)]); if (t[0] !== t[1] && t[1] !== t[2] && t[0] !== t[2]) tris.push(...t); }
  }
  const K = [], W = tris.map((t) => cells[t].part), by = { [FLESH]: new THREE.Color(SKIN), [SHORTS]: new THREE.Color(LEGS) };
  for (const t of tris) { const { c: k, n, part } = cells[t], d = by[part]; K.push(...[['r', k.r], ['g', k.g], ['b', k.b]].map(([x, s]) => Math.min(1.6, s / n / (d ? d[x] : 1)))); }
  const out = Array.from({ length: POSES }, (_, p) => {
    a.pedalTo((p / POSES) * Math.PI * 2); a.group.updateMatrixWorld(true); const S = new Float32Array(cells.length * 3), P = new Float32Array(tris.length * 3);
    for (const o of skins) o.userData.ids.forEach((e, i) => { o.getVertexPosition(i, v); S[e * 3] += v.x; S[e * 3 + 1] += v.y; S[e * 3 + 2] += v.z; });
    tris.forEach((t, i) => { for (let k = 0; k < 3; k++) P[i * 3 + k] = S[t * 3 + k] / cells[t].n; });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(tris.length * 2), 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(K, 3)); g.setAttribute('part', new THREE.Float32BufferAttribute(W, 1)); g.computeVertexNormals(); return g;
  });
  drop(a.group); return out;
}

const lookOf = new WeakMap(); // rider -> the three colours that do not change
const look = (r) => { let l = lookOf.get(r.rider); if (!l) lookOf.set(r.rider, l = { aSkin: new THREE.Color(r.rider.face?.skinTone || SKIN), aBike: new THREE.Color(BIKES[r.id % BIKES.length]), aLegs: new THREE.Color(r.rider.clothing?.shorts?.color || LEGS) }); return l; };

export class Peloton {
  constructor(scene, { count, near = 5, shadows = true }) {
    this.scene = scene; this.near = near; this.shadows = shadows; this.close = new Map(); this.built = new Map(); // rider id -> avatar; those built are kept, up to 14
    this.sewing = new Map(); this.turn = new Map(); this.count = count; this.seen = []; // what is being sewn; how far each one's pedals are; those drawn up close
    const paint = new PaintMaterial({ color: 0xffffff, vertexColors: true, size: 0.5, amount: 0.6, crowd: true });
    this.far = (figures ||= makeFigures()).map((f) => {
      const g = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(f.attributes)) g.setAttribute(k, a); if (f.index) g.setIndex(f.index);
      for (const k of ['aSkin', 'aBike', 'aLegs']) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3));
      const m = new THREE.InstancedMesh(g, paint, count); m.frustumCulled = false; m.castShadow = false; m.count = 0; m.setColorAt(0, c.set(0xffffff)); scene.add(m); return m; // coloured at once, so the shader is made with it
    });
  }

  _make(r, sewn) {
    const a = buildAvatar({ rider: r.rider, bike: { ...defaultBike(), color: BIKES[r.id % BIKES.length] }, sketch: PLAIN, sewn });
    if (!this.shadows) a.group.traverse((o) => { o.castShadow = false; });
    this.built.set(r.id, a); for (const [id, old] of this.built) { if (this.built.size <= KEPT) break; if (!this.close.has(id)) { drop(old.group); this.built.delete(id); } }
  }

  dispose() { this.gone = true; for (const a of this.built.values()) drop(a.group); this.built.clear(); }

  _stand(r, profile) {
    const st = r.at || profileAt(profile, r.pos), h = st.heading + (r.dir < 0 ? Math.PI : 0);
    side.set(-Math.sin(h), 0, Math.cos(h));
    q.setFromAxisAngle(UP, -h); tilt.setFromAxisAngle(side, Math.atan(st.gradient * r.dir)); q.premultiply(tilt);
    pos.set(st.x, st.y, st.z).addScaledVector(side, r.lane);
  }

  // list: Field.onRoad(), Traffic.onRoad()
  update(list, profile, camera, dt) {
    const here = [];
    for (const r of list) { this._stand(r, profile); here.push({ r, away: pos.distanceTo(camera.position) }); }
    here.sort((a, b) => a.away - b.away);
    const closest = here.filter((x) => x.away < NEAR * (this.close.has(x.r.id) ? 1.25 : 1)).slice(0, this.near), want = new Set(closest.map((x) => x.r.id));
    for (const [id, a] of this.close) if (!want.has(id)) { this.scene.remove(a.group); this.close.delete(id); }
    // Whoever is coming near is dressed in the background, and put together one a frame at most.
    const ready = here.find((x) => this.sewing.get(x.r.id)?.done);
    if (ready) { const { r } = ready, s = this.sewing.get(r.id); this.sewing.delete(r.id); this._make(r, s.sewn); }
    else for (const x of here.slice(0, Math.min(KEPT - 2, this.near * 2))) {
      const { r } = x; if (this.sewing.size > 1) break; if (this.built.has(r.id) || this.sewing.has(r.id) || (dt && x.away > SOON)) continue;
      const s = { done: false, sewn: null }; this.sewing.set(r.id, s); sewAway(r.rider).then((sewn) => { s.sewn = sewn; s.done = true; });
    }
    for (const [id, s] of this.sewing) if (s.done && !here.some((x) => x.r.id === id)) this.sewing.delete(id); // gone again meanwhile
    for (const { r } of closest) { const a = this.built.get(r.id); if (a && !this.close.has(r.id)) { this.built.delete(r.id); this.built.set(r.id, a); this.close.set(r.id, a); this.scene.add(a.group); } }

    if (this.shadows) closest.forEach((x, i) => { const a = this.close.get(x.r.id), on = i < 3; if (a && a.shade !== on) { a.shade = on; a.group.traverse((o) => { o.castShadow = on; }); } }); // the shadow of a rider costs half as much as the rider

    const n = this.far.map(() => 0); this.seen = [];
    for (const { r, away } of here) {
      this._stand(r, profile);
      const a = this.close.get(r.id), rpm = r.watts > 5 && dt && r.v > 0.3 ? 74 + (r.id * 7) % 22 : 0, turn = (this.turn.get(r.id) ?? r.id * 2.4) + (rpm / 60) * Math.PI * 2 * dt; this.turn.set(r.id, turn);
      if (away < 60) this.seen.push({ r, x: pos.x, y: pos.y + 2.05, z: pos.z });
      if (a) { a.group.position.copy(pos); a.group.quaternion.copy(q); a.update({ speed: r.v, cadence: rpm, power: r.watts, dt, waving: r.waving }); continue; }
      const p = Math.floor((turn / (Math.PI * 2)) * this.far.length) % this.far.length, m = this.far[p], i = n[p]++, l = look(r); if (i >= this.count) continue;
      m.setMatrixAt(i, M.compose(pos, q, one)); m.setColorAt(i, c.set(r.color)); for (const k in l) l[k].toArray(m.geometry.attributes[k].array, i * 3);
    }
    this.far.forEach((m, p) => { m.count = Math.min(n[p], this.count); if (!m.count) return; m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true; for (const k of ['aSkin', 'aBike', 'aLegs']) m.geometry.attributes[k].needsUpdate = true; });
    if (this.turn.size > 400) this.turn.clear();
  }
}
function drop(group) { group.traverse((o) => { o.geometry?.dispose(); o.skeleton?.dispose(); if (o.material) { o.material.map?.dispose(); o.material.dispose(); } }); }
