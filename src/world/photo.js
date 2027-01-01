// Pictures from the 3D world: one still from any place and angle, a choice of
// the best ones along a ride or a course by plain scoring, and frames for them.
// Everything happens on the device.
import * as THREE from 'three';
import { profileAt } from '../routes/virtualRoute.js';
import { detectClimbs } from '../routes/climbs.js';
import { CameraRig } from './cameras.js';

const SHOTS = ['front', 'side', 'helicopter', 'wheel', 'drone', 'chase', 'rear'];

// moment: { pos, dir, shot, side, free, speed, legs }. Leaves the world as it was, except what is on its canvas.
export function still(world, moment, w, h) {
  const { renderer, camera } = world, was = { rig: world.rig, ratio: renderer.getPixelRatio(), aspect: camera.aspect, pace: world._pace };
  const rig = new CameraRig({ calm: true }, () => (moment.side < 0 ? 0 : 1)); rig.setMode(moment.shot || 'chase'); rig._start(moment.shot || 'chase'); rig.free = moment.free || null; rig.age = 3;
  world.rig = rig; world._pace = { at: 0, sum: 0, n: 0 };
  renderer.setPixelRatio(1); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); world.picture.setSize();
  if (moment.legs != null) world.avatar.pedalTo?.(moment.legs);
  world.update(0, moment.pos, { speed: moment.speed ?? 8, cadence: 0, yaw: moment.dir < 0 ? Math.PI : 0, time: moment.t, dt: moment.t != null ? 0.05 : 0 });
  const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(renderer.domElement, 0, 0); // in the same turn, while the drawing is still there
  const info = seen(world, moment);
  world.rig = was.rig; world._pace = was.pace; renderer.setPixelRatio(was.ratio); world.resize();
  return { canvas: c, info };
}

// Where the rider and the landmarks are in the picture: x and y from -1 to 1.
function seen(world, { pos, shot }) {
  const { camera } = world, st = profileAt(world.profile, pos), on = (x, y, z) => new THREE.Vector3(x, y, z).project(camera), foot = on(st.x, st.y, st.z), head = on(st.x, st.y + 1.85 * (world.tall || 1), st.z);
  const near = (world.profile.landmarks || []).filter((l) => { const p = profileAt(world.profile, l.at), v = on(p.x, p.y + 4, p.z); return v.z < 1 && Math.abs(v.x) < 0.9 && Math.abs(v.y) < 0.9 && Math.hypot(p.x - camera.position.x, p.z - camera.position.z) < 160; });
  const roofed = world.runs?.some((r) => r.kind !== 'bridge' && pos > r.from && pos < r.to), hill = roofed ? ['helicopter', 'drone', 'roadside', 'side'].includes(shot) : Array.from({ length: 12 }, (_, i) => (i + 1) / 12).some((k) => { const c = camera.position; return world.groundAt?.(st.x + (c.x - st.x) * k, st.z + (c.z - st.z) * k) > st.y + 1.4 + (c.y - st.y - 1.4) * k; });
  return { x: (foot.x + head.x) / 2, top: head.y, bottom: foot.y, front: foot.z < 1 && head.z < 1, clear: hill ? 0 : Math.min(world.props?.clear ? world.props.clear(st, camera.position) : 1, world.company?.clear(st, camera.position) ?? 1), landmark: near.length > 0 };
}

// ---- how good a picture is ----
// px: small RGBA pixels, 32 x 18. Light, contrast, colour, and something in it besides road and sky.
export const SMALL = [32, 18];
export function looks(px) {
  const n = px.length / 4, hues = new Set(); let light = 0, light2 = 0, sat = 0, busy = 0;
  const lum = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const r = px[i * 4] / 255, g = px[i * 4 + 1] / 255, b = px[i * 4 + 2] / 255, hi = Math.max(r, g, b), lo = Math.min(r, g, b), l = 0.3 * r + 0.59 * g + 0.11 * b;
    lum[i] = l; light += l; light2 += l * l; const s = hi ? (hi - lo) / hi : 0; sat += s;
    if (s > 0.2 && hi > 0.2) { const d = hi - lo, k = hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4; hues.add(Math.floor(k * 2)); }
  }
  for (let y = 0; y < SMALL[1]; y++) for (let x = 1; x < SMALL[0]; x++) busy += Math.abs(lum[y * SMALL[0] + x] - lum[y * SMALL[0] + x - 1]);
  const mean = light / n, spread = Math.sqrt(Math.max(0, light2 / n - mean * mean));
  return { mean, spread, sat: sat / n, hues: hues.size, busy: busy / n };
}
// A few colours that say what a picture looks like from afar, to keep two alike apart.
export function signature(px) {
  const out = [], [w] = SMALL;
  for (let j = 0; j < 3; j++) for (let i = 0; i < 4; i++) { const s = [0, 0, 0]; let n = 0; for (let y = j * 6; y < j * 6 + 6; y++) for (let x = i * 8; x < i * 8 + 8; x++) { const k = (y * w + x) * 4; s[0] += px[k]; s[1] += px[k + 1]; s[2] += px[k + 2]; n++; } out.push(...s.map((v) => Math.round(v / n))); }
  return out;
}
export const unlike = (a, b) => (a?.length === b?.length && a.length ? Math.sqrt(a.reduce((n, v, i) => n + (v - b[i]) ** 2, 0) / a.length) / 60 : 1); // 0 = the same, about 1 = different
const bell = (v, want, wide) => Math.exp(-(((v - want) / wide) ** 2));

export function score(info, look, weight = 0) {
  const tall = (info.top - info.bottom) / 2; // share of the picture's height
  if (!info.front || info.clear < 0.98 || info.top > 0.95 || info.bottom < -1 || Math.abs(info.x) > 0.8 || tall < 0.07) return 0;
  const rider = bell(tall, 0.36, 0.24), placed = Math.max(bell(Math.abs(info.x), 0.3, 0.25), 0.75 * bell(info.x, 0, 0.2));
  return 2 * rider + placed + (info.landmark ? 1.2 : 0) + bell(look.mean, 0.5, 0.22) + Math.min(1, look.spread * 5) + Math.min(1, look.sat * 2) + 1.5 * Math.min(1, look.hues / 9) + 1.5 * Math.min(1, look.busy * 9) + weight;
}

// ---- where to look ----
const hash = (n) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };
// Along a course: landmarks, summits, high points, bends, then an even spread.
export function courseMoments(profile, most = profile.sights ? 24 : 14) {
  const L = profile.totalLength, out = [], add = (pos, weight) => { pos = Math.max(15, Math.min(L - 15, pos)); if (out.length < most && !out.some((m) => Math.abs(m.pos - pos) < L / 40)) out.push({ pos, dir: 1, weight }); };
  for (const l of profile.landmarks || []) add(l.at - 14, 0.5);
  for (const l of profile.sights || []) { add(l.at - 70, 0.8); add(l.at + 110, 0.8); }
  const n = 200, at = (i) => profileAt(profile, (i / n) * L), pts = Array.from({ length: n + 1 }, (_, i) => at(i));
  const deep = pts.flatMap((p, i) => (p.biomeId === 'crystal' && !p.built ? [i] : [])); for (const k of [0.15, 0.4, 0.65]) if (deep.length) add((deep[Math.floor(k * deep.length)] / n) * L, 4); // dark, so it would never win on light alone
  for (const c of detectClimbs(pts.slice(1).map((p) => ({ length: L / n, gradient: p.gradient })))) add(c.end - 20, 0.3);
  add((pts.reduce((best, p, i) => (p.y > pts[best].y ? i : best), 0) / n) * L, 0.2);
  const turn = (i) => Math.abs(pts[Math.min(n, i + 2)].heading - pts[Math.max(0, i - 2)].heading);
  for (const i of [...pts.keys()].sort((a, b) => turn(b) - turn(a)).slice(0, 3)) if (turn(i) > 0.2) add((i / n) * L, 0.2);
  for (let i = 0; i < most * 2; i++) add(((i + 0.5) / most) * L * (i < most ? 1 : hash(i)), 0);
  return out;
}
// Where a famous sight can be seen from the course, with the camera turned so that it stands behind the rider.
const TALL = { eiffel: 330, arc: 50, pyramid: 22, sacrecoeur: 83, notredame: 69, moulin: 12, obelisk: 23, goldengate: 227, transamerica: 260, coit: 64, palace: 49, ferry: 75, sutro: 298, westertoren: 87, windmill: 27, tokyotower: 333, yagura: 15, lighthouse: 24, redchurch: 18 };
export function sightMoments(world, sights = []) {
  const { profile } = world, out = [];
  for (const [kind, x, z, y] of sights) {
    const H = TALL[kind]; if (!H) continue; const want = 40 + H * 1.5, seen = [];
    for (let pos = 15; pos < profile.totalLength - 15; pos += 20) { const p = profileAt(profile, pos), d = Math.hypot(x - p.x, z - p.z); if (d > 20 + H * 0.5 && d < 150 + H * 3) seen.push({ pos, p, d }); }
    const open = ({ p, d }) => { const n = Math.ceil(d / 50), at = (i) => ({ x: p.x + ((x - p.x) * i) / n, y: p.y + 2 + ((y + H * 0.55 - p.y - 2) * i) / n, z: p.z + ((z - p.z) * i) / n }); for (let i = 1; i < n; i++) if (world.props.clear(at(i - 1), at(i)) < 1) return false; return true; };
    const best = seen.sort((a, b) => Math.abs(a.d - want) - Math.abs(b.d - want)).filter((m) => open(m)).slice(0, 2);
    for (const { pos, p, d } of best) for (const off of [0.28, -0.28]) out.push({ pos, dir: 1, weight: kind === 'goldengate' ? 5 : 2.5, free: { yaw: Math.atan2(z - p.z, x - p.x) - p.heading + Math.PI + off, up: 1, away: 6.5, lift: Math.min(1, (H / d) * 1.6), tilt: 0, fov: 58 } });
  }
  return out;
}
// Along a ride: the moments the rider marked, then the ones worth remembering.
export function rideMoments(act, samples, profile, most = 12) {
  const out = [], T = samples[samples.length - 1]?.t || 1, add = (i, weight, marked) => {
    const s = samples[Math.max(1, Math.min(samples.length - 2, i))]; if (!s || s.x == null) return;
    if ((out.length < most || marked) && !out.some((m) => Math.abs(m.t - s.t) < T / 40)) out.push({ t: s.t, pos: s.x, dir: samples[Math.min(samples.length - 1, i + 1)].x >= s.x ? 1 : -1, speed: s.s, weight });
  };
  const when = (t) => samples.findIndex((s) => s.t >= t), most1 = (k) => samples.reduce((b, s, i) => ((s[k] || 0) > (samples[b][k] || 0) ? i : b), 0);
  for (const t of act.photos || []) add(when(t), 2, true);
  for (const m of act.met || []) add(when(m.t + 6), 1.4, true); // someone rode along
  for (const l of [...(profile.landmarks || []), ...(profile.sights || [])]) { const i = samples.findIndex((s) => s.x != null && Math.abs(s.x - l.at) < 25); if (i > 0) add(i, 0.5); }
  let top = 0; samples.forEach((s, i) => { if (s.x != null && profileAt(profile, s.x).y > profileAt(profile, samples[top].x ?? 0).y) top = i; }); add(top, 0.3);
  add(most1('s'), 0.3); add(most1('p'), 0.3);
  for (const l of act.laps || []) if (l.ok && l.t1 - l.t0 === act.lapTimeS) add(when(l.t1) - 3, 0.3);
  for (let i = 0; i < most * 2; i++) add(Math.floor(samples.length * (i < most ? (i + 0.5) / most : hash(i))), 0);
  return out;
}

// ---- choosing ----
const toSmall = (() => { let c; return (canvas) => { c ||= document.createElement('canvas'); [c.width, c.height] = SMALL; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(canvas, 0, 0, ...SMALL); return g.getImageData(0, 0, ...SMALL).data; }; })();
const encode = (canvas, q) => { const u = canvas.toDataURL('image/webp', q); return u.startsWith('data:image/webp') ? u : canvas.toDataURL('image/jpeg', q); };

// Tries each moment from a few angles, one picture per turn so the page stays
// alive, and draws the best `n` properly. past: signatures of pictures not to repeat.
// key: any text; it settles which angle is preferred for the first, so a wall of pictures varies.
// Returns [{ img: data URL, sig, pos, dir, shot, side }], best first. alive() false stops it.
export async function bestPictures(world, moments, { n = 4, angles = 3, past = [], key = '', size = [640, 360], quality = 0.72, alive = () => true, rest = () => new Promise((r) => setTimeout(r)) } = {}) {
  const tried = [], like = SHOTS[[...key].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % SHOTS.length];
  for (const [i, m] of moments.entries()) for (let a = 0; a < (m.free ? 1 : angles); a++) {
    await rest(); if (!alive()) return [];
    const shot = SHOTS[(i * 2 + a * 3) % SHOTS.length], side = hash(i * 7 + a) < 0.5 ? -1 : 1, moment = { ...m, shot, side, legs: hash(i + a * 11) * 6.28 };
    const { canvas, info } = still(world, moment, 256, 144), px = toSmall(canvas), sig = signature(px), worth = score(info, looks(px), m.weight || 0);
    if (worth) tried.push({ moment, sig, worth });
  }
  const chosen = [];
  while (chosen.length < n && tried.length) {
    // each choice looks for the best picture that is not like the ones already there
    const fresh = (x) => Math.min(1, ...past.map((s) => unlike(s, x.sig))) * 1.5 + Math.min(1, ...chosen.map((c) => unlike(c.sig, x.sig))) * 2 + (!chosen.length && x.moment.shot === like ? 2.2 : 0) - (chosen.some((c) => c.moment.pos === x.moment.pos) ? 2 : 0) - (chosen.some((c) => c.moment.shot === x.moment.shot) ? 0.6 : 0);
    tried.sort((a, b) => b.worth + fresh(b) - a.worth - fresh(a)); chosen.push(tried.shift());
  }
  const out = [];
  for (const { moment, sig } of chosen) { await rest(); if (!alive()) return []; out.push({ img: encode(still(world, moment, ...size).canvas, quality), sig, pos: moment.pos, dir: moment.dir, shot: moment.shot, side: moment.side }); }
  return out;
}

// ---- frames ----
// frame: '' | 'border' | 'poster'. blur 0 to 1: everything away from the rider softens.
export function compose(picture, { frame = '', blur = 0, title = '', sub = '', stats = [], focus = { x: 0.5, y: 0.6 } } = {}) {
  const w = picture.width, h = picture.height, edge = Math.round(Math.min(w, h) * (frame === 'poster' ? 0.05 : frame ? 0.035 : 0)), foot = frame === 'poster' ? Math.round(Math.min(w, h) * 0.2) : 0;
  const c = document.createElement('canvas'); c.width = w + edge * 2; c.height = h + edge * 2 + foot; const g = c.getContext('2d');
  g.fillStyle = '#f1e6c8'; g.fillRect(0, 0, c.width, c.height); g.drawImage(picture, edge, edge);
  if (blur > 0) {
    // ponytail: softens by distance from the rider in the picture, not by depth in the world; use the depth buffer if it ever looks wrong.
    const soft = document.createElement('canvas'); soft.width = w; soft.height = h; const s = soft.getContext('2d'); s.filter = `blur(${(blur * Math.min(w, h)) / 90}px)`; s.drawImage(picture, 0, 0); s.filter = 'none';
    const r = Math.min(w, h), hole = s.createRadialGradient(focus.x * w, focus.y * h, r * 0.2, focus.x * w, focus.y * h, r * 0.62); hole.addColorStop(0, '#000'); hole.addColorStop(1, 'transparent');
    s.globalCompositeOperation = 'destination-out'; s.fillStyle = hole; s.fillRect(0, 0, w, h); g.drawImage(soft, edge, edge);
  }
  const fit = (text, size, width, font) => { do g.font = `${font.replace('$', size)}`; while (g.measureText(text).width > width && (size *= 0.94) > 8); return size; };
  if (frame) { g.strokeStyle = '#1c2b45'; g.lineWidth = Math.max(2, edge * 0.12); g.strokeRect(edge, edge, w, h); if (frame === 'poster') g.strokeRect(edge * 0.45, edge * 0.45, c.width - edge * 0.9, c.height - edge * 0.9); }
  if (stats.length) {
    const size = Math.round(Math.min(w, h) * 0.034), line = stats.join('   '); g.textAlign = 'left'; g.textBaseline = 'middle'; const real = fit(line, size, w * 0.92, '700 $px "Atkinson Hyperlegible", sans-serif'), wide = g.measureText(line).width;
    g.fillStyle = 'rgba(10,13,20,.66)'; g.fillRect(edge + w * 0.02, edge + h - real * 2.6, wide + real * 1.4, real * 2); g.fillStyle = '#fff'; g.fillText(line, edge + w * 0.02 + real * 0.7, edge + h - real * 1.55);
  }
  if (frame === 'poster') {
    g.fillStyle = '#b8402b'; g.textAlign = 'center'; g.textBaseline = 'middle'; fit(title.toUpperCase(), foot * 0.42, w * 0.94, '700 $px Fraunces, Georgia, serif'); g.fillText(title.toUpperCase(), c.width / 2, h + edge + foot * 0.42);
    g.fillStyle = '#1c2b45'; fit(sub, foot * 0.19, w * 0.9, '500 $px Fraunces, Georgia, serif'); g.fillText(sub, c.width / 2, h + edge + foot * 0.8);
  }
  return c;
}
export const pictureUrl = encode;
