// Rider + vehicle model, painted like the world around it: a detailed customizable
// face, real joints (the feet stay on the pedals, the hands on the bars), and
// vehicles with 1 to 4 wheels, from a carbon racer to a penny-farthing.
//
// IMPORTANT: the rider faces +X (the route's forward). Facial features are built
// pointing +Z and the whole head assembly is rotated +Z -> +X.
//
// buildAvatar({ rider, bike, player, decals, sketch }) -> { group, update({speed,cadence,dt}) }
// sketch: { value: 0..1 } draws the rider as an unfinished sketch (practice rides).

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { VEHICLE_TYPES, WHEELS, TIRES } from '../profile/garage.js';
import { BUILDS, resolveRiderBody } from '../profile/customize.js';
import { FACE_SHAPES, BROW_TYPES, NOSE_TYPES, MOUTH_TYPES } from '../profile/face.js';
import { findDecal } from '../profile/decals.js';
import { PaintMaterial, canvasTexture } from './paint.js';
import { cone, cylinder, sphere, torus } from './poly.js';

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
    if (o.isMesh && m instanceof PaintMaterial && !m.transparent) { const key = [m.shine, m.size, m.amount, m.side, m.map?.uuid].join(); if (!sets.has(key)) sets.set(key, []); sets.get(key).push(o); }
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

// ---- detailed face, built facing +Z, centred on the head's origin ----
function buildFace(face) {
  const g = new THREE.Group();
  const shape = FACE_SHAPES[face.faceShape] || FACE_SHAPES.oval;
  const skin = mat(face.skinTone);

  const head = new THREE.Mesh(sphere(0.14, 28, 22), skin);
  head.scale.set(shape.w, shape.h, 1.02);
  g.add(head);

  // neck
  const neck = new THREE.Mesh(cylinder(0.06, 0.07, 0.12, 14), skin);
  neck.position.set(0, -0.16, 0); g.add(neck);

  // ears
  for (const sx of [1, -1]) {
    const ear = new THREE.Mesh(sphere(0.032, 10, 8), skin);
    ear.scale.set(0.5, 1, 0.8);
    ear.position.set(0.14 * sx * shape.w, -0.01, 0); g.add(ear);
  }

  // brow ridge / cheeks subtle
  const cheekMat = mat(face.skinTone);
  for (const sx of [1, -1]) {
    const cheek = new THREE.Mesh(sphere(0.045, 10, 8), cheekMat);
    cheek.position.set(0.06 * sx, -0.04, 0.105); cheek.scale.set(1, 0.8, 0.5); g.add(cheek);
  }

  // eyes: socket + sclera + iris + pupil + upper lid
  const eyeWhite = mat(0xf6f6f4);
  const irisMat = mat(face.eyeColor);
  const pupilMat = mat(0x07090c);
  const lidMat = skin;
  for (const sx of [1, -1]) {
    
    const w = new THREE.Mesh(sphere(0.03, 14, 12), eyeWhite);
    w.position.set(0.056 * sx, 0.022, 0.116); w.scale.set(1.1, 0.8, 0.7); g.add(w);
    const ir = new THREE.Mesh(sphere(0.0155, 12, 10), irisMat);
    ir.position.set(0.056 * sx, 0.02, 0.138); g.add(ir);
    const pu = new THREE.Mesh(sphere(0.007, 8, 8), pupilMat);
    pu.position.set(0.056 * sx, 0.02, 0.146); g.add(pu);
    const lid = new THREE.Mesh(sphere(0.032, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), lidMat);
    lid.position.set(0.056 * sx, 0.028, 0.114); lid.scale.set(1.1, 0.7, 0.7); g.add(lid);
  }

  // brows
  const brow = BROW_TYPES[face.browType] || BROW_TYPES.flat;
  const browMat = mat(face.browColor);
  for (const sx of [1, -1]) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.014 * brow.thick, 0.022), browMat);
    b.position.set(0.056 * sx, 0.062, 0.128); b.rotation.z = brow.angle * sx; g.add(b);
  }

  // nose: bridge + tip + nostrils
  const nose = NOSE_TYPES[face.noseType] || NOSE_TYPES.straight;
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.03 * nose.w, 0.07 * nose.len, 0.04), skin);
  bridge.position.set(0, 0.0, 0.135); bridge.rotation.x = -0.15; g.add(bridge);
  const tip = new THREE.Mesh(sphere(0.026 * nose.w, 12, 10), skin);
  tip.position.set(0, -0.032, 0.152); g.add(tip);
  for (const sx of [1, -1]) {
    const nostril = new THREE.Mesh(sphere(0.008, 8, 8), mat(0x3a2a22));
    nostril.position.set(0.013 * sx, -0.042, 0.151); g.add(nostril);
  }

  // lips: upper + lower with curve
  const mouth = MOUTH_TYPES[face.mouthType] || MOUTH_TYPES.neutral;
  const lipMat = mat(0xb06a58);
  const upper = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.014, 0.02), lipMat);
  upper.position.set(0, -0.072, 0.13); g.add(upper);
  const lower = new THREE.Mesh(new THREE.BoxGeometry(0.066, 0.018, 0.022), lipMat);
  lower.position.set(0, -0.09, 0.128); g.add(lower);
  for (const sx of [1, -1]) {
    const corner = new THREE.Mesh(sphere(0.01, 8, 8), lipMat);
    corner.position.set(0.034 * sx, -0.082 + mouth.curve * 0.02, 0.126); g.add(corner);
  }

  // facial hair
  if (face.facialHair && face.facialHair !== 'none') {
    const fh = mat(face.facialHairColor);
    if (face.facialHair === 'stubble' || face.facialHair === 'beard') {
      const beard = new THREE.Mesh(sphere(0.13, 16, 12, 0, Math.PI * 2, Math.PI * 0.55, Math.PI * 0.45), fh);
      beard.position.set(0, -0.02, 0.0); beard.scale.set(1, face.facialHair === 'beard' ? 1.2 : 0.7, 1.05); g.add(beard);
    }
    if (face.facialHair === 'mustache' || face.facialHair === 'beard' || face.facialHair === 'goatee') {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.016, 0.03), fh); m.position.set(0, -0.058, 0.128); g.add(m);
    }
    if (face.facialHair === 'handlebar') for (const s of [-1, 1]) g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0, -0.052, 0.148], [s * 0.04, -0.062, 0.142], [s * 0.075, -0.056, 0.125], [s * 0.088, -0.03, 0.118]].map((p) => new THREE.Vector3(...p))), 14, 0.011, 7), fh));
    if (face.facialHair === 'goatee') { const chin = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.05, 0.03), fh); chin.position.set(0, -0.11, 0.11); g.add(chin); }
  }
  return g;
}

function buildHair(style, color) {
  if (!style || style === 'bald') return null;
  const g = new THREE.Group();
  const hairMat = mat(color);
  if (style === 'short') { const cap = new THREE.Mesh(sphere(0.145, 20, 14, 0, Math.PI * 2, 0, Math.PI / 1.7), hairMat); cap.position.set(0, 0.02, -0.012); cap.rotation.x = -0.5; g.add(cap); }
  else if (style === 'mohawk') { const strip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.13, 0.28), hairMat); strip.position.y = 0.13; g.add(strip); }
  else if (style === 'long') { const cap = new THREE.Mesh(sphere(0.15, 20, 14), hairMat); cap.position.y = 0.02; g.add(cap); const back = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.07), hairMat); back.position.set(0, -0.06, -0.11); g.add(back); }
  else if (style === 'afro') { const a = new THREE.Mesh(sphere(0.21, 18, 14), hairMat); a.position.y = 0.06; g.add(a); }
  else if (style === 'topknot') { const cap = new THREE.Mesh(sphere(0.145, 18, 12, 0, Math.PI * 2, 0, Math.PI / 1.8), hairMat); g.add(cap); const bun = new THREE.Mesh(sphere(0.05, 12, 10), hairMat); bun.position.y = 0.15; g.add(bun); }
  return g;
}

function buildHeadwear(clothing) {
  const g = new THREE.Group();
  const helmet = clothing.helmet || { item: 'none' };
  const hat = clothing.hat || { item: 'none' };
  const hm = shiny(helmet.color || '#eee');
  if (helmet.item === 'road' || helmet.item === 'mtb') {
    const dome = new THREE.Mesh(sphere(0.16, 22, 14, 0, Math.PI * 2, 0, Math.PI / 1.9), hm);
    dome.position.y = 0.03; g.add(dome);
    // vents
    for (const vz of [0.05, -0.05, 0]) { const vent = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.02, 0.08), mat(0x111418)); vent.position.set(0.02, 0.12, vz); g.add(vent); }
    if (helmet.item === 'mtb') { const visor = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.02, 0.09), hm); visor.position.set(0, 0.05, 0.13); g.add(visor); }
  } else if (helmet.item === 'aero' || helmet.item === 'tt') {
    const dome = new THREE.Mesh(sphere(0.165, 22, 14, 0, Math.PI * 2, 0, Math.PI / 1.9), hm);
    dome.scale.set(1, 1, 1.5); dome.position.set(0, 0.03, -0.05); g.add(dome);
    if (helmet.item === 'tt') { const tail = new THREE.Mesh(cone(0.06, 0.24, 10), hm); tail.rotation.x = -Math.PI / 2; tail.position.set(0, 0.0, -0.2); g.add(tail); }
  } else if (helmet.item === 'leather') {
    const dome = new THREE.Mesh(sphere(0.155, 18, 12, 0, Math.PI * 2, 0, Math.PI / 1.9), shiny('#6b4a2a')); g.add(dome);
  }
  const htm = mat(hat.color || '#222');
  if (hat.item === 'cap') { const brim = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.02, 0.12), htm); brim.position.set(0, 0.03, 0.13); g.add(brim); const dome = new THREE.Mesh(sphere(0.15, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), htm); g.add(dome); }
  else if (hat.item === 'beanie') { const d = new THREE.Mesh(sphere(0.155, 18, 12, 0, Math.PI * 2, 0, Math.PI / 1.7), htm); g.add(d); }
  else if (hat.item === 'cowboy') { const brim = new THREE.Mesh(cylinder(0.28, 0.28, 0.02, 24), htm); brim.position.y = 0.02; g.add(brim); const dome = new THREE.Mesh(cylinder(0.11, 0.13, 0.17, 16), htm); dome.position.y = 0.1; g.add(dome); }
  else if (hat.item === 'tophat') { const brim = new THREE.Mesh(cylinder(0.21, 0.21, 0.02, 24), htm); brim.position.y = 0.02; g.add(brim); const cyl = new THREE.Mesh(cylinder(0.12, 0.12, 0.28, 18), htm); cyl.position.y = 0.17; g.add(cyl); }
  else if (hat.item === 'boater') { const straw = mat(hat.color), band = mat(0xb8402b), brim = new THREE.Mesh(cylinder(0.235, 0.235, 0.016, 24), straw), top = new THREE.Mesh(cylinder(0.142, 0.146, 0.11, 24), straw), rib = new THREE.Mesh(cylinder(0.149, 0.151, 0.042, 24), band); brim.position.y = 0.075; top.position.y = 0.13; rib.position.y = 0.105; g.add(brim, top, rib); }
  else if (hat.item === 'viking') { const d = new THREE.Mesh(sphere(0.16, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2), shiny('#9a9a9a')); g.add(d); for (const sx of [1, -1]) { const horn = new THREE.Mesh(cone(0.04, 0.2, 10), mat('#e8e0c8')); horn.position.set(0.14 * sx, 0.12, 0); horn.rotation.z = sx * 1.0; g.add(horn); } }
  return g;
}

// Shirt cloth: hoops, blocks or dots, wrapped round the body and sleeves.
function cloth(j) {
  if (!j.pattern || j.pattern === 'solid') return null;
  return canvasTexture(256, 256, (x) => {
    x.fillStyle = j.color; x.fillRect(0, 0, 256, 256); x.fillStyle = j.accent || '#ffffff';
    if (j.pattern === 'stripes') for (let i = 0; i < 6; i++) x.fillRect(0, i * 43 + 10, 256, 19);
    else if (j.pattern === 'blocks') x.fillRect(0, 96, 256, 84);
    else for (let i = 0; i < 8; i++) for (let k = 0; k < 6; k++) { x.beginPath(); x.arc(i * 32 + (k % 2) * 16 + 8, k * 43 + 20, 9, 0, 7); x.fill(); }
  });
}

// Shoulders and hands for each riding position: [x, y] with a 178 cm rider's hips at 1.08.
const POSES = {
  upright: { chest: [0.05, 1.49], hands: [0.2, 1.08], bars: 'swept' },
  hoods: { chest: [0.2, 1.42], hands: [0.47, 1.03], bars: 'drop' },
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

export function buildAvatar({ rider, bike, player, decals = [], sketch = null }) {
  sketching = sketch;
  const g = new THREE.Group();
  const type = VEHICLE_TYPES[bike.vehicleType] ? bike.vehicleType : 'bike', vt = VEHICLE_TYPES[type];
  const tread = (TIRES[bike.tires] || TIRES['allroad-28']).tread || (WHEELS[bike.wheels] || WHEELS['alloy-training']).tread || 'file';
  const old = type === 'safety' || type === 'penny', brass = shiny(0xd9a441), leather = mat(0x8a4f2c), accent = shiny(bike.accentColor || '#2c3e50');
  const paint = shiny(bike.color || '#c0392b'), trim = old ? brass : accent;

  // ---- wheels ----
  const wheels = vt.wheels.map((w) => { const R = w.r || WHEEL_R, o = buildWheel(tread, old ? 0xd9a441 : bike.accentColor || '#2c3e50', R); o.position.set(w.x, R, w.z); g.add(o); return { o, R }; });

  // ---- the rider's size decides where the saddle goes ----
  const body = resolveRiderBody(rider, player), size = Math.min(1.25, Math.max(0.75, (body.heightCm || 178) / 178)), wide = (BUILDS[body.build] || BUILDS.regular).torsoScale;
  const penny = type === 'penny', one = vt.wheels.length === 1;
  const pose = penny || one || old ? POSES.upright : POSES[bike.position] || POSES.hoods;
  const crank = penny ? 0.13 : 0.165, bb = penny ? [vt.wheels[0].x, vt.wheels[0].r, 0] : one ? [0, WHEEL_R, 0] : [-0.06, 0.33, 0];
  const hip = [penny ? -0.12 : one ? -0.04 : -0.2, bb[1] + (penny ? 0.72 : 0.76) * size, 0];
  const at = ([x, y], z = 0) => [hip[0] + 0.2 + x + (size - 1) * 0.3, hip[1] + (y - 1.08) * size, z];
  const chest = at(pose.chest), hand = at(pose.hands), saddle = [hip[0], hip[1] - 0.12, 0];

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
      if (pose.bars === 'aero') for (const s of [-1, 1]) bar(g, [x - 0.1, hand[1] - 0.04, s * 0.08], [hand[0] + 0.03, hand[1] - 0.02, s * 0.06], 0.012, 0.012, accent);
    }
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.008, 6, 30), trim); ring.position.set(bb[0], bb[1], 0.06); g.add(ring);
    for (const y of [0.083, -0.083]) bar(g, [bb[0], bb[1] + y, 0.06], [back.x, (back.r || WHEEL_R) + y * 0.4, 0.06], 0.004, 0.004, mat(0x4c4150), 5);
    if (old) ball(g, [hx + 0.12, 0.97, 0], 0.045, brass, 1.2, 1, 1);
  }
  (bike.sprays || []).slice(0, 3).forEach((id, i) => { const d = findDecal(decals, id); if (!d) return; for (const s of [-1, 1]) { const p = decalPlane(d, 0.15); p.position.set(0.12 - i * 0.16, 0.62, s * 0.035); if (s < 0) p.rotation.y = Math.PI; g.add(p); } });

  (bike.trims || []).slice(0, 3).forEach((id) => TRIM[id]?.(g, { hand, saddle, front, back, accent, brass, leather }));

  // ---- the rider ----
  const clo = rider.clothing, skin = mat(rider.face.skinTone), map = cloth(clo.jersey), shirt = mat(map ? 0xffffff : clo.jersey.color, { map }), plain = mat(clo.jersey.color), k = size, w = wide;
  const kind = clo.shorts?.item, legs = mat(clo.shorts?.color || '#111111'), loose = kind === 'baggy' || kind === 'jorts' || kind === 'knickers' ? 1.18 : 1;
  ball(g, hip, 0.152 * k, legs, 1.02 * w, 0.88, 1.1 * w);
  const torso = bar(g, [hip[0] + 0.03, hip[1] + 0.03, 0], chest, 0.135 * k * w, 0.16 * k * w, shirt, 26); torso.scale.z = 1.16;
  ball(g, chest, 0.158 * k * w, map && clo.jersey.pattern !== 'stripes' ? plain : shirt, 1, 0.74, 1.18);
  if (clo.gilet && clo.gilet.item !== 'none') { const v = bar(g, [hip[0] + 0.05, hip[1] + 0.06, 0], [chest[0] - 0.005, chest[1] + 0.02, 0], 0.148 * k * w, 0.172 * k * w, mat(clo.gilet.color), 26); v.scale.z = 1.17; }
  const head = [chest[0] + 0.13 * k, chest[1] + 0.27 * k, 0]; bar(g, [chest[0] + 0.02, chest[1] + 0.05, 0], [head[0] - 0.02, head[1] - 0.08, 0], 0.056 * k, 0.05 * k, skin);

  // head assembly: built facing +Z, turned so it looks FORWARD (+X)
  const headAssembly = new THREE.Group();
  headAssembly.position.set(...head); headAssembly.rotation.y = Math.PI / 2; headAssembly.scale.setScalar(0.86 * k);
  headAssembly.add(buildFace(rider.face));
  const covered = (clo.helmet?.item && clo.helmet.item !== 'none') || ['beanie', 'cowboy', 'tophat', 'viking', 'cap'].includes(clo.hat?.item);
  const hair = !covered && buildHair(rider.face.hairStyle, rider.face.hairColor); if (hair) headAssembly.add(hair);
  headAssembly.add(buildHeadwear(clo)); g.add(headAssembly);

  // arms reach from shoulder to bar, elbows bent down and out
  const glove = clo.gloves && clo.gloves.item !== 'none' ? mat(clo.gloves.color) : skin, longSleeve = clo.jersey.item !== 'classic' && clo.jersey.item !== 'team' && clo.jersey.item !== 'hawaiian';
  for (const s of [-1, 1]) {
    const sh = [chest[0] - 0.01, chest[1] + 0.02, s * 0.17 * k * w], ha = [hand[0], hand[1] + 0.02, s * (pose.bars === 'aero' ? 0.06 : pose.bars === 'swept' ? 0.265 : 0.205)], el = joint(sh, ha, 0.3 * k, 0.28 * k, [-0.35, -1, s * 0.75]);
    ball(g, sh, 0.066 * k, shirt); bar(g, sh, el, 0.06 * k, 0.049 * k, shirt, 16); ball(g, el, 0.048 * k, longSleeve ? shirt : skin); bar(g, el, ha, 0.045 * k, 0.034 * k, longSleeve ? shirt : skin, 16); ball(g, ha, 0.042 * k, glove, 1.25, 0.8, 0.9);
    const d = findDecal(decals, (rider.tattoos || [])[s < 0 ? 0 : 1]); if (d) { const p = decalPlane(d, 0.08); p.position.set((el[0] + ha[0]) / 2, (el[1] + ha[1]) / 2, (el[2] + ha[2]) / 2 + s * 0.045); if (s < 0) p.rotation.y = Math.PI; g.add(p); }
  }

  // legs: hip and pedal are fixed, the knee follows
  const long = kind === 'tights', socks = clo.socks && clo.socks.item !== 'none', tall = socks && clo.socks.item !== 'ankle', sock = socks ? mat(clo.socks.color) : skin, shoe = mat(clo.shoes?.color || '#dddddd');
  const cuff = long ? 1 : kind === 'knickers' ? 1.22 : kind === 'baggy' || kind === 'jorts' ? 0.95 : 0.7; // how far down the cloth goes: 1 = the knee
  const leg = [0.1, -0.1].map((z) => {
    const part = (r1, r2, m, seg = 16) => { const o = rod(r1 * k, r2 * k, m, seg); g.add(o); return o; };
    return { z: z * k, thigh: part(0.098 * loose, 0.08 * loose, legs), bare: part(0.074, 0.062, cuff < 1 ? skin : legs), knee: ball(g, [0, 0, 0], 0.07 * k * (cuff > 1 ? loose : 1), cuff < 1 ? skin : legs), below: part(0.074 * (cuff > 1 ? loose : 1), 0.064 * (cuff > 1 ? loose * 0.92 : 1), long || cuff > 1 ? legs : skin), shin: part(0.058, 0.035, long ? legs : tall ? sock : skin), ankle: part(0.041, 0.038, sock), foot: ball(g, [0, 0, 0], 0.05 * k, shoe, 2.1, 0.75, 0.85), arm: part(0.01, 0.01, trim, 8), pedal: ball(g, [0, 0, 0], 0.03, trim, 1.5, 0.4, 1.3) };
  });
  const mix = (a, b, q) => a.map((v, i) => v + (b[i] - v) * q);
  const step = (angle) => leg.forEach((l, i) => {
    const a = i * Math.PI - angle, p = [bb[0] + crank * Math.cos(a), bb[1] + crank * Math.sin(a), l.z * 1.2], ankle = [p[0] - 0.05, p[1] + 0.1, p[2]], H = [hip[0] + 0.03, hip[1] - 0.03, l.z], K = joint(H, ankle, 0.43 * k, 0.43 * k, [1, 0.25, 0]);
    K[2] = l.z * 1.25; const c = mix(H, K, Math.min(1, cuff)), m = mix(K, ankle, 0.24);
    between(l.thigh, H, c); between(l.bare, c, cuff < 1 ? K : mix(H, K, 1.001)); l.knee.position.set(...K); between(l.below, K, m); between(l.shin, m, ankle); between(l.ankle, mix(K, ankle, 0.82), ankle); l.foot.position.set(p[0] + 0.02, p[1] + 0.045, p[2]); between(l.arm, bb.with(2, l.z * 0.75), p.with(2, l.z * 0.75)); l.pedal.position.set(...p);
  });
  step(0.9);
  for (const w of wheels) bake(w.o);
  bake(g, new Set([...wheels.map((w) => w.o), ...leg.flatMap((l) => Object.values(l))]));

  g.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
  sketching = null;

  let spin = 0, pedal = 0.9, turning = 0;
  return {
    group: g,
    pedalTo(angle) { pedal = angle; step(angle); }, // for a picture
    update({ speed = 0, cadence = null, power = 0, dt = 0.016 }) {
      spin += speed * dt;
      for (const { o, R } of wheels) o.rotation.z = -spin / R;
      // 0 rpm means the feet are still. Only guess when nothing measures cadence,
      // and then only while there is power. The legs ease in and out.
      const want = cadence == null ? (power > 5 ? 80 : 0) : cadence;
      turning += (want - turning) * Math.min(1, dt * 5);
      if (turning < 2 && !want) return;
      if (penny) pedal = spin / vt.wheels[0].r; else pedal += (turning / 60) * Math.PI * 2 * dt; // no freewheel on a penny-farthing
      step(pedal);
    }
  };
}

// Where a knee or elbow goes: two bones between a and b, bent towards `to`.
function joint(a, b, l1, l2, to) {
  const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), l = Math.min(d.length(), (l1 + l2) * 0.999); d.normalize();
  const along = (l1 * l1 - l2 * l2 + l * l) / (2 * l), off = Math.sqrt(Math.max(0, l1 * l1 - along * along)), side = new THREE.Vector3(...to); side.addScaledVector(d, -side.dot(d)).normalize();
  return A.addScaledVector(d, along).addScaledVector(side, off).toArray();
}
