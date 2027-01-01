// The computer riders on the road. The few nearest the camera are drawn like
// the player, legs turning; everyone else is one simple painted figure, all
// drawn in a single go, so a hundred of them cost little.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { profileAt } from '../routes/virtualRoute.js';
import { defaultBike } from '../profile/garage.js';
import { defaultRider } from '../profile/customize.js';
import { PaintMaterial } from './paint.js';
import { buildAvatar } from './avatar.js';

const NEAR = 38, UP = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const q = new THREE.Quaternion(), tilt = new THREE.Quaternion(), pos = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), M = new THREE.Matrix4(), side = new THREE.Vector3();
const BIKES = ['#c0392b', '#1c2b45', '#2f6f5e', '#b8402b', '#e8b83a', '#4a5f9a'];

// Faces +X like the avatar. White parts take the rider's own colour.
function figure() {
  const parts = [], add = (g, color, place) => {
    const n = g.toNonIndexed(), c = new THREE.Color(color), a = new Float32Array(n.attributes.position.count * 3);
    for (let i = 0; i < a.length; i += 3) c.toArray(a, i);
    n.setAttribute('color', new THREE.BufferAttribute(a, 3)); n.applyMatrix4(place); parts.push(n);
  };
  const at = (x, y, z = 0, rz = 0, s = [1, 1, 1]) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(Z, rz), new THREE.Vector3(...s));
  const limb = (a, b, z, r, color) => { const dx = b[0] - a[0], dy = b[1] - a[1]; add(new THREE.CylinderGeometry(r, r, Math.hypot(dx, dy), 6), color, at((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, z, Math.atan2(dy, dx) - Math.PI / 2)); };
  for (const x of [-0.5, 0.52]) add(new THREE.TorusGeometry(0.32, 0.02, 5, 16), '#22252e', at(x, 0.34));
  for (const [a, b] of [[[-0.06, 0.33], [-0.17, 0.84]], [[-0.17, 0.84], [0.35, 0.88]], [[-0.06, 0.33], [0.38, 0.75]], [[-0.17, 0.8], [-0.5, 0.34]], [[0.37, 0.8], [0.52, 0.34]]]) limb(a, b, 0, 0.022, '#7a4a3a');
  const real = farPerson(); if (real) { parts.push(real); return mergeGeometries(parts); }
  limb([-0.18, 1.08], [0.18, 1.42], 0, 0.16, '#ffffff');
  for (const s of [-1, 1]) {
    limb([0.16, 1.42], [0.45, 1.04], s * 0.17, 0.045, '#ffffff');
    const p = s > 0 ? [0.02, 0.22] : [-0.12, 0.5], knee = s > 0 ? [0.22, 0.72] : [0.27, 0.92];
    limb([-0.15, 1.05], knee, s * 0.1, 0.075, '#232734'); limb(knee, p, s * 0.11, 0.05, '#d8a07a');
  }
  add(new THREE.SphereGeometry(0.12, 10, 8), '#d8a07a', at(0.31, 1.66)); add(new THREE.SphereGeometry(0.14, 10, 6, 0, 7, 0, Math.PI / 2), '#ffffff', at(0.3, 1.7));
  return mergeGeometries(parts);
}

// The same person as up close, with every point within a few centimetres drawn into
// one: about two thousand triangles, and the same outline.
function farPerson(step = 0.042) {
  const rider = defaultRider(), clo = rider.clothing; Object.assign(clo.jersey, { item: 'classic', color: '#ffffff', pattern: 'solid' }); Object.assign(clo.shorts, { item: 'bib', color: '#232734' }); clo.hat.item = 'none'; Object.assign(clo.helmet, { item: 'aero', color: '#ffffff' });
  const a = buildAvatar({ rider, bike: defaultBike() }); if (!a.man) return null;
  a.group.updateMatrixWorld(true); const cells = new Map(), tris = [], v = new THREE.Vector3();
  a.group.traverse((o) => { if (!o.isSkinnedMesh) return; const C = o.geometry.attributes.color, ids = []; for (let i = 0; i < C.count; i++) { o.getVertexPosition(i, v); const k = [v.x, v.y, v.z].map((x) => Math.round(x / step)).join(); let c = cells.get(k); if (!c) cells.set(k, c = { p: new THREE.Vector3(), c: new THREE.Color(0), n: 0 }); c.p.add(v); c.c.r += C.getX(i); c.c.g += C.getY(i); c.c.b += C.getZ(i); c.n++; ids.push(c); } const I = o.geometry.index; for (let i = 0; i < I.count; i += 3) { const t = [0, 1, 2].map((e) => ids[I.getX(i + e)]); if (t[0] !== t[1] && t[1] !== t[2] && t[0] !== t[2]) tris.push(...t); } });
  drop(a.group); const P = [], K = []; for (const t of tris) { P.push(t.p.x / t.n, t.p.y / t.n, t.p.z / t.n); K.push(t.c.r / t.n, t.c.g / t.n, t.c.b / t.n); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(tris.length * 2).fill(0), 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(K, 3)); g.computeVertexNormals(); return g;
}

export class Peloton {
  constructor(scene, { count, near = 5, shadows = true }) {
    this.scene = scene; this.near = near; this.shadows = shadows; this.close = new Map(); this.built = new Map(); // rider id -> avatar; those built are kept, up to 14
    this.far = new THREE.InstancedMesh(figure(), new PaintMaterial({ color: 0xffffff, vertexColors: true, size: 0.5, amount: 0.6 }), count);
    this.far.frustumCulled = false; this.far.castShadow = false; this.far.count = 0;
    this.far.setColorAt(0, new THREE.Color(1, 1, 1)); // so the shader is made with it
    scene.add(this.far);
  }

  _make(r) {
    const a = buildAvatar({ rider: r.rider, bike: { ...defaultBike(), color: BIKES[r.id % BIKES.length] } });
    if (!this.shadows) a.group.traverse((o) => { o.castShadow = false; });
    return a;
  }

  dispose() { for (const a of this.built.values()) drop(a.group); this.built.clear(); }

  _stand(r, profile) {
    const st = profileAt(profile, r.pos), h = st.heading + (r.dir < 0 ? Math.PI : 0);
    side.set(-Math.sin(h), 0, Math.cos(h));
    q.setFromAxisAngle(UP, -h); tilt.setFromAxisAngle(side, Math.atan(st.gradient * r.dir)); q.premultiply(tilt);
    pos.set(st.x, st.y, st.z).addScaledVector(side, r.lane);
  }

  // list: Field.onRoad()
  update(list, profile, camera, dt) {
    const c = new THREE.Color(), here = [];
    for (const r of list) { this._stand(r, profile); here.push({ r, away: pos.distanceTo(camera.position) }); }
    const closest = here.filter((x) => x.away < NEAR * (this.close.has(x.r.id) ? 1.25 : 1)).sort((a, b) => a.away - b.away).slice(0, this.near), want = new Set(closest.map((x) => x.r.id));
    for (const [id, a] of this.close) if (!want.has(id)) { this.scene.remove(a.group); this.close.delete(id); }
    // One new one a frame, so the picture does not stop. While nobody moves (the countdown), build more ahead of time.
    const next = closest.find((x) => !this.close.has(x.r.id));
    const spare = !next && !dt && this.built.size < 12 && here.sort((a, b) => a.away - b.away).find((x) => !this.built.has(x.r.id));
    if (spare) this.built.set(spare.r.id, this._make(spare.r));
    if (next) {
      const { r } = next, a = this.built.get(r.id) || this._make(r);
      this.built.delete(r.id); this.built.set(r.id, a);
      for (const [id, old] of this.built) { if (this.built.size <= 14) break; if (!this.close.has(id)) { drop(old.group); this.built.delete(id); } }
      this.close.set(r.id, a); this.scene.add(a.group);
    }
    let n = 0;
    for (const { r } of here) {
      this._stand(r, profile);
      const a = this.close.get(r.id);
      if (a) { a.group.position.copy(pos); a.group.quaternion.copy(q); a.update({ speed: r.v, cadence: r.watts > 5 && dt ? 74 + (r.id * 7) % 22 : 0, power: r.watts, dt }); }
      else { this.far.setMatrixAt(n, M.compose(pos, q, one)); this.far.setColorAt(n++, c.set(r.color)); }
    }
    this.far.count = n; this.far.instanceMatrix.needsUpdate = true; this.far.instanceColor.needsUpdate = true;
  }
}
function drop(group) { group.traverse((o) => { o.geometry?.dispose(); if (o.material) { o.material.map?.dispose(); o.material.dispose(); } }); }
