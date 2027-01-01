// Checks the rider and the bike: a person's proportions, eyes on the front of
// the face, hands on the bars and feet on the pedals all the way round, for
// every figure, build and riding position. Run: node scripts/avatartest.mjs
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { bodyData, readBody } from '../src/world/body.js';
import { person } from '../src/world/human.js';
import { buildAvatar } from '../src/world/avatar.js';
import { defaultRider, BUILDS, FIGURES } from '../src/profile/customize.js';
import { FACE_PARTS, defaultFace, randomFace, tuneOf } from '../src/profile/face.js';
import { defaultBike } from '../src/profile/garage.js';
import { defaultPlayer } from '../src/profile/player.js';

let fails = 0;
const assert = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) fails++; };
const make = (edit = () => {}) => { const rider = defaultRider(); rider.snapToPlayer = false; edit(rider); return buildAvatar({ rider, bike: defaultBike(), player: defaultPlayer(), decals: [] }); };

const alone = make();
assert(!alone.man && alone.group.children.length > 2, 'without the body file the bike is still built, and nothing breaks');
alone.update({ speed: 5, cadence: 80, dt: 0.1 });

await readBody(new Blob([readFileSync('public/body.bin')]));
const av = make(); let meshes = 0, triangles = 0;
av.group.updateMatrixWorld(true);
av.group.traverse((o) => { if (o.isMesh) { meshes++; triangles += (o.geometry.index?.count || o.geometry.attributes.position.count) / 3; } });
assert(triangles > 20000 && triangles < 160000 && meshes < 60, `detailed (${Math.round(triangles)} triangles) and drawn in few parts (${meshes})`);

const { J, pos } = person(defaultRider(), defaultRider().body), eye = J['eye.L'], head = J.head; let lo = 9, hi = -9, chin = 9;
for (let i = 1; i < pos.length; i += 3) { lo = Math.min(lo, pos[i]); hi = Math.max(hi, pos[i]); if (pos[i - 1] > head[0] + 0.05 && Math.abs(pos[i + 1]) < 0.012 && pos[i] > J.neck[1]) chin = Math.min(chin, pos[i]); }
assert(eye[0] > head[0] + 0.04, `the eyes are on the front of the face (${((eye[0] - head[0]) * 100).toFixed(1)} cm ahead of the top of the neck)`);
const heads = (hi - lo) / (hi - chin); assert(heads > 7 && heads < 8, `a person's proportions: ${heads.toFixed(1)} heads tall`);

let worstFoot = 0, worstHand = 0, bad = 0, n = 0;
for (const figure of Object.keys(FIGURES)) for (const build of Object.keys(BUILDS)) for (const heightCm of [155, 178, 198]) {
  const a = make((r) => { r.body = { heightCm, build, figure, shoulderWidthCm: 45 }; }), shins = { L: [], R: [] }; n++;
  for (let k = 0; k < 8; k++) {
    a.pedalTo(k * Math.PI / 4); a.update({ speed: 0, cadence: 0, dt: 0 }); a.group.updateMatrixWorld(true);
    a.group.traverse((o) => { if (o.isBone && !o.matrixWorld.elements.every(Number.isFinite)) bad++; });
    const j = a.man.joint; for (const A of a.man.arms) worstHand = Math.max(worstHand, j(`arm.${A.S}`).distanceTo(j(`hand.${A.S}`)) - A.l1 - A.l2);
    for (const side of 'LR') shins[side].push(j(`shin.${side}`).distanceTo(j(`foot.${side}`))); // a leg too short for the pedal shows as a stretched shin
  }
  for (const side of 'LR') worstFoot = Math.max(worstFoot, Math.max(...shins[side]) - Math.min(...shins[side]));
}
assert(!bad, `no broken joint in ${n} bodies through a turn of the pedals`);
assert(worstFoot < 0.03, `feet stay on the pedals (at most ${(worstFoot * 100).toFixed(1)} cm off)`);
assert(worstHand < 0.03, `hands stay on the bars (at most ${(worstHand * 100).toFixed(1)} cm off)`);

// ---- faces ----
const painted = new Set(['lashes', 'browThick', 'browLength', 'browGap', 'lipTint', 'streaks', 'hairVolume', 'hairline', 'hairLength', 'shadow', 'beardVolume', 'freckles', 'moles', 'blush', 'liner', 'eyeShadow']);
const keys = FACE_PARTS.flatMap((p) => p.sliders.map((s) => s[0])), idle = keys.filter((k) => !painted.has(k) && !bodyData().morphs[k]);
assert(!idle.length && new Set(keys).size === keys.length, `all ${keys.length} face sliders do something ${idle}`);
const odd = tuneOf({ tune: { noseLength: 99, eyeSize: 'x', freckles: -3, headWidth: null, toString: 1 } });
assert(odd.noseLength === 1 && odd.eyeSize === 0 && odd.freckles === 0 && Object.keys(odd).length === keys.length, 'a face from a file cannot push a slider out of range');
let sd = 5; const rand = () => (sd = (sd * 16807) % 2147483647) / 2147483647, seen = new Set(); let broken = 0;
for (let i = 0; i < 60; i++) {
  const a = make((r) => { r.body.figure = ['a', 'mid', 'b'][i % 3]; r.face = randomFace(r.face, { rand, how: i % 2 ? 'wild' : 'face' }); r.clothing.helmet.item = r.clothing.hat.item = 'none'; seen.add(JSON.stringify(r.face)); });
  a.group.traverse((o) => { if (o.isMesh) for (const k of ['position', 'normal', 'color']) { const v = o.geometry.attributes[k]?.array; if (v && !v.every(Number.isFinite)) broken++; } });
}
assert(!broken && seen.size === 60, '60 random faces, all different and all whole');
const was = { ...defaultFace(), tune: { eyeSize: 0.5, noseLength: 0.2 } }, now = randomFace(was, { part: 'nose', rand }), touched = Object.keys(now).filter((k) => JSON.stringify(now[k]) !== JSON.stringify(was[k]));
assert(touched.every((k) => ['noseType', 'tune'].includes(k)) && now.tune.eyeSize === 0.5 && was.tune.noseLength === 0.2, 'a random nose leaves the rest of the face, and the old one, alone');
const words = JSON.parse(readFileSync('public/locales/en.json', 'utf8')), all = JSON.stringify(words), missing = FACE_PARTS.flatMap((p) => [p.label, ...[...p.picks, ...p.colors, ...p.sliders, ...(p.more || [])].map((x) => x[1]), ...p.picks.flatMap((x) => Object.values(x[2]).map((c) => c.label))]).filter((l) => !all.includes(JSON.stringify(l)));
assert(!missing.length, `every name in the face editor can be translated ${missing}`);

const wheels = av.group.children.filter((o) => o.isGroup && Math.abs(o.position.y - 0.34) < 1e-3);
assert(wheels.length === 2, `default bicycle has 2 wheels (${wheels.length})`);
const z0 = wheels[0].rotation.z; av.update({ speed: 10, cadence: 80, dt: 0.1 });
assert(Math.abs(wheels[0].rotation.z - z0) > 1e-4, 'wheels turn');

console.log(fails ? `\n${fails} FAILED` : '\nAVATAR CHECKS PASSED');
process.exit(fails ? 1 : 0);
