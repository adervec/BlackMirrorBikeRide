// Fills in the world around the rider. The course is cut into short stretches;
// what stands beside each is worked out once, always the same, and only the
// stretches near you are drawn. Things of one model share a draw call, so a
// 160 km course is as full, and as cheap, as a 2 km one.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// A repeatable run of random numbers for one stretch.
export function seeded(n) {
  let s = (Math.imul(n + 1, 2654435761) >>> 0) % 2147483646 + 1;
  const next = () => (s = (s * 16807) % 2147483647) / 2147483647;
  next(); next();
  return next;
}

const materialKey = (m) => [m.type, m.transparent, m.opacity, m.side, !!m.wireframe, !!m.flatShading, m.map?.uuid ?? '', m.size, m.amount, m.sway, m.shine, m.kind, m.faint].join('|');

// One object made of many little meshes -> one mesh per kind of material, the
// colours moved into the corners.
export function bake(object) {
  object.updateMatrixWorld(true);
  const buckets = new Map();
  object.traverse((o) => {
    if (!o.isMesh) return;
    const m = o.material, geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    geo.applyMatrix4(o.matrixWorld);
    for (const name of Object.keys(geo.attributes)) if (name !== 'position' && name !== 'normal' && !(name === 'uv' && m.map)) geo.deleteAttribute(name);
    const n = geo.attributes.position.count, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) m.color.toArray(col, i * 3);
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.clearGroups();
    const k = materialKey(m); if (!buckets.has(k)) buckets.set(k, { m, geos: [] });
    buckets.get(k).geos.push(geo); o.geometry.dispose();
  });
  return [...buckets.values()].map(({ m, geos }) => {
    const material = m.clone(); material.color.setRGB(1, 1, 1); material.vertexColors = true;
    return { geometry: geos.length > 1 ? mergeGeometries(geos) : geos[0], material };
  });
}

export class Scatter {
  // spots: [{ x, z }] the middle of each stretch
  // fill(index, random) -> [{ model, matrix }]    model(name) -> [{ geometry, material }]
  constructor(scene, { spots, reach, fill, model, shadow = false }) {
    Object.assign(this, { scene, spots, reach, fill, model, shadow });
    this.made = new Map(); this.meshes = new Map(); this.at = null;
  }

  update(p) {
    if (this.at && Math.hypot(p.x - this.at.x, p.z - this.at.z) < this.reach * 0.04) return;
    this.at = { x: p.x, z: p.z };
    const lists = new Map();
    this.spots.forEach((s, i) => {
      if (Math.hypot(s.x - p.x, s.z - p.z) > this.reach * 1.05) return;
      if (!this.made.has(i)) this.made.set(i, this.fill(i, seeded(i)));
      for (const it of this.made.get(i)) { const l = lists.get(it.model); if (l) l.push(it.matrix); else lists.set(it.model, [it.matrix]); }
    });
    for (const [name, meshes] of this.meshes) if (!lists.has(name)) for (const m of meshes) m.count = 0;
    for (const [name, list] of lists) {
      let meshes = this.meshes.get(name);
      if (!meshes || meshes[0].instanceMatrix.count < list.length) {
        for (const m of meshes || []) { this.scene.remove(m); m.dispose(); }
        meshes = (meshes ? meshes.map((m) => ({ geometry: m.geometry, material: m.material })) : this.model(name)).map(({ geometry, material }) => {
          const m = new THREE.InstancedMesh(geometry, material, Math.ceil(list.length * 1.5) + 4);
          m.frustumCulled = false; m.castShadow = this.shadow; m.receiveShadow = true; this.scene.add(m); return m;
        });
        this.meshes.set(name, meshes);
      }
      for (const m of meshes) { list.forEach((mat, i) => m.setMatrixAt(i, mat)); m.count = list.length; m.instanceMatrix.needsUpdate = true; }
    }
  }
}
