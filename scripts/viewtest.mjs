// Cameras, map marks, hill profile and single climbs. Run: node scripts/viewtest.mjs
import * as THREE from 'three';
import { readdirSync, readFileSync } from 'node:fs';
import { CameraRig, CAMERA_MODES, SHOT_IDS, MIX, suited, viewsFor } from '../src/world/cameras.js';
import { lapMarks, markStep, gradeOf } from '../src/world/minimap.js';
import { lapAt } from '../src/ui/hillBar.js';
import { climbRoute, climbId, detectClimbs, wholeClimb } from '../src/routes/climbs.js';
import { buildProfile, profileAt } from '../src/routes/virtualRoute.js';
let fails = 0; const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) fails++; };
const seeded = (s = 7) => () => (s = (s * 16807) % 2147483647) / 2147483647;

const route = { id: 'x', name: 'X', segments: [{ length: 400, gradient: 0, turn: 60 }, { length: 1500, gradient: 0.07, turn: -120 }, { length: 100, gradient: 0 }, { length: 700, gradient: 0.05, turn: 90 }, { length: 900, gradient: -0.06, turn: -40 }] };
const P = buildProfile(route), cam = new THREE.PerspectiveCamera(60, 1.6, 0.1, 5000);
const rider = (d, speed = 9, extra = {}) => { const st = profileAt(P, d); return { pos: st, heading: st.heading, speed, gradient: st.gradient, distance: d, along: (a) => profileAt(P, d + a), ground: () => st.y - 0.1, ...extra }; };
const run = (rig, secs, extra, each = () => {}) => { let d = 60; for (let i = 0; i < secs * 30; i++) { d += 9 / 30; const r = rider(d, 9, extra); rig.update(cam, r, 1 / 30); cam.updateMatrixWorld(); each(r, i); } };

for (const shot of SHOT_IDS) {
  const rig = new CameraRig({}, seeded()); rig.setMode(shot); let low = 0, off = 0, n = 0, bad = 0;
  run(rig, 20, {}, (r) => {
    n++; if (![...cam.position.toArray(), cam.fov].every(Number.isFinite)) bad++; if (cam.position.y < r.pos.y + 0.2) low++;
    const s = new THREE.Vector3(r.pos.x, r.pos.y + (shot === 'drivetrain' ? 0.42 : 1), r.pos.z).project(cam); if (s.z > 1 || Math.abs(s.x) > 1 || Math.abs(s.y) > 1) off++;
  });
  const first = !rig.avatarVisible();
  ok(!bad && !low && (first || off / n < 0.02), `${shot}: above the ground${first ? '' : `, rider in the picture (${Math.round((1 - off / n) * 100)}%)`}`);
}
{ // right is right: looking along the bike, screen right is +z when heading is +x
  const rig = new CameraRig({}, seeded()), r = { ...rider(0), heading: 0, pos: { x: 0, y: 0, z: 0 }, along: (a) => ({ x: a, y: 0, z: 0 }), ground: () => 0 };
  const look = (m) => { rig.setMode(m); rig.update(cam, r, 0.1); return cam.getWorldDirection(new THREE.Vector3()); };
  look('chase'); cam.updateMatrixWorld(); const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
  ok(look('right').dot(right) > 0.5 && look('left').dot(right) < -0.5, 'Look right looks to the rider\'s right, Look left to the left');
}
{
  const rig = new CameraRig({ every: 10 }, seeded(3)); rig.setMode('cinematic'); const cuts = []; let last = rig.shot, at = 0;
  run(rig, 180, {}, (r, i) => { if (rig.shot !== last) { cuts.push((i - at) / 30); at = i; last = rig.shot; } });
  ok(cuts.length >= 12 && cuts.slice(1).every((c) => c > 7 && c < 13), `cinematic: ${cuts.length} cuts in 3 minutes, each 7 to 13 s apart`);
  const calm = new CameraRig({ calm: true }, seeded()); calm.setMode('cinematic'); const seen = new Set(); run(calm, 60, {}, () => seen.add(calm.shot)); ok(seen.size === 1 && seen.has('chase'), 'calm: no cuts');
  const hard = new CameraRig({}, seeded()); hard.setMode('cinematic'); const s2 = new Set(); run(hard, 60, { hard: true }, () => s2.add(hard.shot)); ok(s2.size === 1, 'no cuts during a hard block');
  const pre = new CameraRig({}, seeded()); pre.setMode('cinematic'); const s3 = new Set(); run(pre, 180, { hidden: true }, () => s3.add(pre.shot)); ok([...s3].every((x) => viewsFor(true).includes(x)), 'a preview never shows a shot of the missing rider');
  const wall = new CameraRig({}, seeded()); wall.setMode('cinematic'); const s4 = new Set(); run(wall, 120, { clear: (a, b) => (Math.hypot(a.x - b.x, a.z - b.z) > 6.6 ? 0.3 : 1) }, (r, i) => { if (i > 180) s4.add(wall.shot); }); ok(!s4.has('helicopter') && !s4.has('drone'), 'shots with a wall in the way are not used');
  const w = suited(MIX, { speed: 5, gradient: 0.06 }); ok(w.helicopter > w.side, 'climbs get the high, wide shots');
  const d = new CameraRig({}, seeded()); run(d, 2); const before = cam.position.clone(); d.drag(1.5, 0); run(d, 0.8); ok(before.distanceTo(cam.position) > 1, 'dragging looks around'); run(d, 8); ok(Math.abs(d.look.yaw) < 0.01, 'and it swings back');
}
ok(CAMERA_MODES.length === SHOT_IDS.length + 1 && CAMERA_MODES[9] === 'cinematic', 'keys 1 to 9 and 0');

{
  const m = lapMarks(10000, 'outback', 1000, 0.05);
  ok(m.every((x, i) => i === 0 || (x.d - m[i - 1].d) * 0.05 >= 14 - 1e-9), 'marks never crowd');
  ok(m.some((x) => x.d > 10000 && x.side === -1 && Math.abs(x.s - (20000 - x.d)) < 1e-6), 'the way home counts on, on the other side');
  ok(m.filter((x) => x.long).length === Math.floor(m.length / 5), 'every fifth mark is long');
  ok(markStep(1609.344, 0.012) === 1609.344 && markStep(1000, 0.0002) === 100000, 'marks follow the unit and the zoom');
  ok(gradeOf(-0.05)[2] === 'Down' && gradeOf(0.08)[2] === 'Steep' && gradeOf(0.3)[2] === 'Very steep', 'steepness bands');
  ok(lapAt('outback', 1000, 300, -1) === 1700 && lapAt('loop', 1000, 300, -1) === 300, 'place in the lap');
}
{
  const c = detectClimbs(route.segments)[0], make = (pct) => climbRoute(climbId('x', 0, pct), (id) => (id === 'x' ? route : undefined), (n, i, p) => `${n} ${i} ${p}`), sum = (r, f) => r.segments.reduce((a, s) => a + f(s), 0);
  const full = make(100), half = make(50);
  ok(Math.abs(sum(full, (s) => s.length) - c.length) < 1 && Math.abs(sum(full, (s) => s.length * s.gradient) - c.ascent) < 1, 'a climb on its own has the climb\'s length and height');
  ok(Math.abs(sum(half, (s) => s.length * s.gradient) * 2 - c.ascent) < 1 && half.course === 'oneway' && half.name === 'X 1 50', 'at 50% it is half as high');
  ok(wholeClimb(half.segments).end > c.length - 1, 'and all of it still counts as the climb');
  ok(climbRoute('climb~9~100~x', () => route, () => '') === undefined && climbRoute('x', () => route, () => '') === undefined && climbRoute(climbId('gone', 0, 50), () => undefined, () => '') === undefined, 'an id for no climb gives nothing');
  let n = 0; for (const f of readdirSync('public/routes').filter((x) => x !== 'index.json')) { const r = JSON.parse(readFileSync('public/routes/' + f)); detectClimbs(r.segments).forEach((k, i) => { const q = climbRoute(climbId(r.id, i, 125), () => r, () => 'n'); n++; if (Math.abs(buildProfile(q).totalLength - k.length) > 5) ok(false, `${r.name}, climb ${i + 1}`); }); }
  ok(n > 5, `${n} climbs in the built-in courses can be ridden alone`);
}
// ---- pictures ----
{
  const { looks, signature, unlike, score, courseMoments, rideMoments } = await import('../src/world/photo.js');
  const px = (f) => Uint8ClampedArray.from({ length: 32 * 18 * 4 }, (_, i) => { const k = i >> 2; return i % 4 === 3 ? 255 : f(k % 32, Math.floor(k / 32))[i % 4]; });
  const dull = px(() => [120, 120, 120]), lively = px((x, y) => (y < 8 ? [60, 160, 200] : x % 6 < 3 ? [200, 90, 40] : [70, 150, 60])), good = { front: true, clear: 1, x: 0.3, top: 0.35, bottom: -0.4, landmark: false };
  ok(score(good, looks(lively)) > score(good, looks(dull)) + 1, 'a colourful picture scores above a grey one');
  ok(score({ ...good, clear: 0.5 }, looks(lively)) === 0 && score({ ...good, front: false }, looks(lively)) === 0, 'a picture with the rider hidden is never chosen');
  ok(score({ ...good, landmark: true }, looks(lively)) > score(good, looks(lively)), 'a landmark helps');
  ok(unlike(signature(lively), signature(lively)) === 0 && unlike(signature(lively), signature(dull)) > 0.5, 'two pictures can be told apart');
  const p = buildProfile({ ...route, landmarks: [{ at: 900, label: 'X', kind: 'town' }] }), S = Array.from({ length: 600 }, (_, t) => ({ t, x: t * 5, d: t * 5, s: 5, p: 150 }));
  ok(courseMoments(p).length === 14 && courseMoments(p).every((m) => m.pos > 0 && m.pos < p.totalLength) && Math.abs(courseMoments(p)[0].pos - 886) < 1, 'pictures along a course start at its landmarks');
  ok(Math.abs(rideMoments({ photos: [333] }, S, p)[0].t - 333) <= 1 && rideMoments({}, S, p).length === 12 && rideMoments({}, [{ t: 0, d: 0 }], p).length === 0, 'a moment you marked comes first');
}
console.log(fails ? `${fails} FAILED` : '\n✅ ALL VIEW CHECKS PASSED'); process.exit(fails ? 1 : 0);
