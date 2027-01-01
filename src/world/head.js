// What goes on the rider's head: eyes, brows, hair, beards, helmets and hats,
// all measured from the head itself so they fit every face.

import * as THREE from 'three';
import { faceSizes } from './human.js';
import { faceValue } from '../profile/face.js';

const sat = (x) => Math.min(1, Math.max(0, x)), smooth = (a, b, x) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const seeded = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;

// A tapering lock of hair (or a horn, a strap) along some points. r(t) is its thickness, flat squashes it.
function lock(points, r, { steps = 10, sides = 6, flat = 1 } = {}) {
  const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), steps, 1, sides), p = g.attributes.position, c = g.parameters.path, a = new THREE.Vector3(), v = new THREE.Vector3(), { normals } = g, n = new THREE.Vector3();
  for (let i = 0; i <= steps; i++) { c.getPointAt(i / steps, a); const k = r(i / steps); for (let j = 0; j <= sides; j++) { const e = i * (sides + 1) + j; v.fromBufferAttribute(p, e).sub(a); n.copy(normals[i]); const d = v.dot(n); v.addScaledVector(n, d * (flat - 1)).multiplyScalar(k).add(a); p.setXYZ(e, v.x, v.y, v.z); } }
  g.computeVertexNormals(); return g;
}

export function dressHead(T, rider, face) {
  const { pos, J, B } = T, f = rider.face, clo = rider.clothing, helmet = clo.helmet?.item || 'none', hat = clo.hat?.item || 'none', [ex, ey, ez0] = J['eye.R'], ez = Math.abs(ez0), tune = T.P.tune, F = faceSizes(T.P), own = (k) => faceValue(f, k);
  // the skull, above the ears
  let x0 = 9, x1 = -9, zw = 0, top = 0, ear = [0, 0, 0, 0];
  for (let i = 0; i < B.lashFrom; i++) { if (T.place.head[i] < 0.5) continue; const x = pos[i * 3], y = pos[i * 3 + 1], z = Math.abs(pos[i * 3 + 2]); if (y > ey + 0.035) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); zw = Math.max(zw, z); top = Math.max(top, y); } }
  for (let i = 0; i < B.lashFrom; i++) { const z = Math.abs(pos[i * 3 + 2]); if (T.place.head[i] > 0.5 && z > zw * 1.02 && Math.abs(pos[i * 3 + 1] - ey) < 0.06) { ear[0] += pos[i * 3]; ear[1] += pos[i * 3 + 1]; ear[2] += z; ear[3]++; } }
  ear = ear.slice(0, 3).map((v) => v / (ear[3] || 1));
  const cx = (x0 + x1) / 2, a = (x1 - x0) / 2, line = ey + 0.04, high = top - line, on = (set, g, color, bone = 'head') => T.hang(set, g, color, bone);

  // The surface of the face at (y, z), for things that lie on it.
  const near = []; for (let n = 0; n < B.skin.length; n += 3) { const i = B.skin[n]; if (T.place.head[i] > 0.5 && pos[i * 3] > ex - 0.06 && pos[i * 3 + 1] < ey + 0.07) near.push(n); }
  const skinAt = (y, z) => {
    let best = -9;
    for (const n of near) {
      const i = B.skin[n] * 3, j = B.skin[n + 1] * 3, k = B.skin[n + 2] * 3, y0 = pos[i + 1] - y, y1 = pos[j + 1] - y, y2 = pos[k + 1] - y; if ((y0 > 0 && y1 > 0 && y2 > 0) || (y0 < 0 && y1 < 0 && y2 < 0)) continue;
      const z0 = pos[i + 2] - z, z1 = pos[j + 2] - z, z2 = pos[k + 2] - z, A = y1 * z2 - z1 * y2, Bq = y2 * z0 - z2 * y0, C = y0 * z1 - z0 * y1, S = A + Bq + C;
      if (Math.abs(S) > 1e-12 && A / S >= 0 && Bq / S >= 0 && C / S >= 0) best = Math.max(best, (A * pos[i] + Bq * pos[j] + C * pos[k]) / S);
    }
    return best > -5 ? best : ex;
  };

  // ---- eyes ----
  const r = T.P.eye, white = new THREE.Color('#efe8dc'), iris = new THREE.Color(), c = new THREE.Color();
  for (const s of [-1, 1]) {
    iris.set(own(s < 0 ? 'eyeColor' : 'eyeColor2'));
    const g = new THREE.SphereGeometry(r, 26, 34), C = new Float32Array(g.attributes.position.count * 3), p = g.attributes.position, gaze = new THREE.Vector3(1, -0.05, s * 0.02).normalize(), v = new THREE.Vector3(); g.rotateZ(-Math.PI / 2);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).divideScalar(r); const d = Math.acos(Math.min(1, v.dot(gaze))) * 57.3;
      c.copy(white); if (d < 26) c.copy(iris).lerp(white, 0.06).lerp(new THREE.Color('#1a1210'), smooth(18.5, 24, d) * 0.75); if (d < 18) c.copy(iris).multiplyScalar(1.15 + 1.1 * smooth(0.12, -0.22, v.y)); if (d < 10.5) c.set('#0b0708');
      if (d >= 26) c.lerp(new THREE.Color('#b8685a'), smooth(34, 62, d) * 0.4); c.multiplyScalar(1 - 0.45 * smooth(0.1, 0.55, v.y)); c.toArray(C, i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(C, 3)); const e = J[s < 0 ? 'eye.L' : 'eye.R']; g.translate(e[0], e[1], e[2]); on('flesh', g, '#ffffff');
    const glint = new THREE.SphereGeometry(0.0013, 8, 6); glint.translate(e[0] + r * 0.965, e[1] + r * 0.24, e[2] - r * 0.2); on('flesh', glint, '#ffffff');
  }
  T.piece('hair', T.field((v) => v.y - ey + 0.0015), { tris: B.lash, off: () => 0, color: '#1c1210', hem: false });
  for (const s of [-1, 1]) for (let i = 0, n = Math.round(tune.lashes * 14); i < n; i++) { const u = n > 1 ? i / (n - 1) : 0, z = s * (ez - 0.009 + u * 0.023), y = ey + 0.0062 - 0.004 * (u * 2 - 0.9) ** 2, x = skinAt(y, z); on('hair', lock([[x - 0.001, y, z], [x + 0.005, y + 0.0005, z + s * 0.001 * (u * 3)], [x + 0.009, y + 0.005, z + s * 0.003 * (u * 3 - 0.5)]], (t) => 0.00055 * (1 - t) + 0.00012, { steps: 4, sides: 4 }), '#120c0c'); }
  if (tune.liner) for (const s of [-1, 1]) for (const [up, w] of [[1, 1], [-1, 0.5]]) { const P = (u) => { const z = s * (ez - 0.0125 + u * 0.029), y = ey + (up > 0 ? 0.0068 - 0.0062 * (u * 2 - 0.95) ** 2 + 0.005 * smooth(0.85, 1.1, u) * tune.liner : -0.0078 + 0.0055 * (u * 2 - 1) ** 2); return [skinAt(y, z) + 0.0006, y, z]; }; on('hair', lock(Array.from({ length: 9 }, (_, i) => P(i / 8 * (up > 0 ? 1 + 0.18 * tune.liner : 1))), () => (0.0004 + 0.0011 * tune.liner) * w, { steps: 16, sides: 5, flat: 0.5 }), '#15101a'); }

  // ---- brows: short strokes laid along the bone ----
  const R = seeded(71), B0 = { flat: { tilt: 0, lift: 0.0, thick: 1 }, angled: { tilt: 0.34, lift: -0.002, thick: 1 }, raised: { tilt: -0.12, lift: 0.006, thick: 0.9 }, bushy: { tilt: 0.06, lift: -0.001, thick: 1.7 }, arched: { tilt: 0.05, lift: 0.002, thick: 0.9, arch: 1.9 }, thin: { tilt: 0.02, lift: 0.002, thick: 0.55, arch: 1.2 } }[f.browType] || { tilt: 0, lift: 0, thick: 1 }, browC = new THREE.Color(f.browColor); B0.thick *= (1 - 0.25 * T.P.fem) * (1 + tune.browThick * 0.65); B0.lift += 0.0025 * T.P.fem;
  for (const s of [-1, 1]) for (let i = 0; i < 26; i++) {
    const u = (i % 13) / 12, row = i < 13 ? -1 : 1, z = ez - 0.0165 + tune.browGap * 0.0055 * (1 - u) + u * 0.039 * (1 + tune.browLength * 0.22), arch = F.browIn + (F.browOut - F.browIn) * u - (T.P.fem * (u < 0.5 ? 0.003 : 0)) + 0.0075 * (B0.arch || 1) * Math.sin(Math.min(1, u * 1.12) * Math.PI * 0.72) - 0.004 * u * u, y = ey + 0.0205 + B0.lift + arch + B0.tilt * (u - 0.45) * 0.036 + row * 0.0013 * B0.thick * (1 - u * 0.7) + (R() - 0.5) * 0.0012, len = 0.0085, up = (0.55 - u * 0.95) * len, P = (q) => { const zz = z + q * len * (1 - 0.2 * u), yy = y + up * q; return [skinAt(yy, zz * s) + 0.0012, yy, zz * s]; };
    on('hair', lock([P(-0.5), P(0), P(0.5)], (t) => (0.0017 * B0.thick * (1 - 0.35 * u)) * Math.sin(Math.PI * (0.12 + 0.8 * t)) + 0.0002, { steps: 4, sides: 5, flat: 0.6 }), c.copy(browC).multiplyScalar(0.8 + R() * 0.45).getHex());
  }

  // ---- hair ----
  const hair = new THREE.Color(f.hairColor), style = f.hairStyle || 'bald', covered = helmet !== 'none' || ['beanie', 'cowboy', 'tophat', 'viking', 'cap', 'boater'].includes(hat), grey = new THREE.Color(own('streakColor')), limit = helmet !== 'none' ? line + 0.012 : ['none'].includes(hat) ? 9 : line + (hat === 'boater' ? 0.03 : 0.014);
  const strand = () => { c.copy(hair); if (tune.streaks) c.lerp(grey, R() < tune.streaks ? 0.85 : tune.streaks * 0.35); return c; }, full = 1 + tune.hairVolume * 0.45, lengthen = 1 + tune.hairLength * 0.6, brow0 = tune.foreheadHeight * 0.012 + tune.hairline * 0.014; // hairline and volume
  const round = (v) => Math.atan2(Math.abs(v.z), v.x - cx); // 0 at the brow, pi at the back
  const low = (q, front) => { const K = [[0, ey + front + brow0], [0.5, ey + front + 0.005 * (1 - T.P.fem) + brow0], [0.95, ey + front - 0.013 + brow0 * 0.6], [1.22, ey - 0.006], [1.42, ey - 0.014], [1.62, ey + 0.022], [2.0, ey + 0.012], [2.35, ey - 0.03], [3.15, ey - 0.066]]; for (let i = 1; i < K.length; i++) if (q <= K[i][0]) { const [q0, h0] = K[i - 1], [q1, h1] = K[i]; return h0 + (h1 - h0) * smooth(q0, q1, q); } return ey - 0.066; };
  const tone = (v, col) => { const q = round(v); if (tune.streaks) col.lerp(grey, tune.streaks * (0.4 + 0.6 * Math.sin(q * 53 + v.y * 20) ** 2)); col.multiplyScalar(0.82 + 0.3 * Math.sin(q * 37 + v.y * 60 + Math.sin(v.y * 90) * 0.8) ** 2); };
  const shell = (front, thick, { strands = 0.0016, only = () => 1, drop = 0 } = {}) => {
    const cover = T.field((v) => (v.head < 0.5 ? -1 : Math.min(v.y - low(round(v), front) + drop * smooth(1.2, 2, round(v)), limit - v.y, only(v), Math.hypot(v.x - ear[0], (v.y - ear[1]) * 0.8) - (Math.abs(v.z) > zw * 0.985 ? 0.031 : 0))));
    T.piece('hair', cover, { off: (v) => 0.0006 + thick(v) * full * smooth(0, 0.02, v.in) + strands * Math.sin(round(v) * 46 + v.y * 70) * smooth(0, 0.02, v.in), color: hair, tint: tone, hem: false });
  };
  const crown = (v) => smooth(ey + 0.03, top - 0.01, v.y), long = ['long', 'topknot', 'ponytail', 'bob', 'bun', 'braids'].includes(style);
  // Locks combed over the shell from a parting: q round the head, w up it, l how long, lift off the skull.
  const comb = (n, { from = 0.35, to = 1.2, l = 0.05, lift = 0.016, w = 0.0085, part = -0.25, back = false }) => { lift *= full; for (let i = 0; i < n; i++) { const q = (R() * 2 - 1) * 3.0, lo = Math.abs(q) < 1 ? Math.max(from, 0.75) : from, e = lo + (to - lo) * Math.sqrt(R()), at = (E2, Q2, up0) => { const up = up0 * (0.35 + 0.65 * Math.max(0, Math.sin(E2))), C = Math.cos(E2), y = line + Math.sin(E2) * (high + up); return [cx + Math.cos(Q2) * C * (a + up), y, Math.sin(Q2) * C * (zw + up)]; }, side = (back ? Math.sin(q) > 0 : Math.sin(q) > part) ? 1 : -1, dq = side * (0.16 + 0.5 * Math.cos(e)) * (back ? 1.1 : Math.abs(q) < 1.2 ? 1 : 0.5), de = -l / high * (Math.abs(q) < 0.9 ? -0.1 : 0.55); const p = [at(e, q, lift * 0.5), at(e + de * 0.5, q + dq * 0.5, lift * (0.92 + 0.16 * R())), at(e + de, q + dq, lift * 0.55)]; if (p.every((x) => x[1] < limit - 0.004)) on('hair', lock(p, (t) => w * Math.sin(Math.PI * (0.1 + 0.85 * t)) + 0.0004, { steps: 6, sides: 5, flat: 0.26 }), strand().multiplyScalar(0.7 + R() * 0.65).getHex()); } };
  const ball = (x, y, z, k) => { const g = new THREE.IcosahedronGeometry(k, 1); g.translate(x, y, z); on('hair', g, strand().multiplyScalar(0.72 + R() * 0.5).getHex()); };
  const sweep = (tall, over, n = 30) => { for (let i = 0; i < n; i++) { const u = i / (n - 1) * 2 - 1, z = u * zw * 0.7, x = x1 - 0.008 - 0.03 * u * u, y = ey + 0.058 + brow0 - 0.004 * u * u, e = tall * full * (0.85 + R() * 0.3); on('hair', lock([[x - 0.008, y, z], [x + 0.004, y + e, z + over * 0.3], ...[0.6, 1.0].map((q) => { const C = Math.cos(q + 0.25), zz = Math.max(-0.66, Math.min(0.66, (z * 0.9 + over * q) / zw)), k = Math.sqrt(1 - zz * zz); const up = q < 1 ? 1 : 0.1; return [cx + C * (a + 0.012 * full * up) * k, line + Math.sin(q + 0.25) * (high + (0.012 + tall * 0.35 * (1.1 - q)) * full * up) * k, zz * (zw + 0.01 * up)]; })], (t) => 0.0098 * Math.sin(Math.PI * (0.16 + 0.78 * t)) + 0.0004, { steps: 9, sides: 5, flat: 0.45 }), strand().multiplyScalar(0.72 + R() * 0.55).getHex()); } };
  if (style === 'thinning') { shell(0.056, (v) => 0.005, { strands: 0.001, only: (v) => Math.max((round(v) - 1.15) * 0.06, -0.02) + Math.max(0, line + 0.012 - v.y) * 0.5 - Math.max(0, v.y - line - 0.022) * 1.1 }); }
  else if (style === 'part') { shell(0.055, (v) => 0.005 + 0.011 * crown(v)); if (!covered) { comb(90, { lift: 0.0155, l: 0.055, part: 0.45 }); sweep(0.02, 0.03); } }
  else if (style === 'slick') { shell(0.056, (v) => 0.005 + 0.007 * crown(v), { strands: 0.0022 }); if (!covered) { comb(70, { lift: 0.0115, back: true, from: 0.3, to: 1.05 }); sweep(0.014, 0, 26); } }
  else if (style === 'undercut') { shell(0.056, (v) => 0.0018 + 0.012 * smooth(line + 0.028, line + 0.046, v.y), { strands: 0.0005 }); if (!covered) { comb(60, { from: 0.72, lift: 0.017 }); sweep(0.034, 0.024); } }
  else if (style === 'curly') { shell(0.056, (v) => 0.01 + 0.014 * crown(v), { strands: 0 }); if (!covered) for (let i = 0; i < 190; i++) { const u = (R() * 2 - 1) * 3.14, w = Math.acos(1 - R() * 1.02), d = [Math.sin(w) * Math.cos(u), Math.cos(w), Math.sin(w) * Math.sin(u)], k = 0.0085 + R() * 0.006, y = line + d[1] * (high + 0.021 * full); if (d[0] > 0.5 && y < ey + 0.062 + brow0) continue; ball(cx + d[0] * (a + 0.014 * full), y, d[2] * (zw + 0.014 * full), k); } }
  else if (style === 'dreads') { shell(0.055, (v) => 0.006 + 0.006 * crown(v), { strands: 0.003, drop: 0.012 }); for (let i = 0; i < 44; i++) { const q = 1.35 + 1.79 * ((i % 22) / 21), s = i < 22 ? -1 : 1, y = Math.min(limit - 0.006, line + (i % 2) * 0.03), k = i % 2 ? 0.97 : 1.03, x = cx + Math.cos(q) * a * k, z = s * Math.sin(q) * zw * k, l = (0.16 + R() * 0.05) * lengthen, wob = (R() - 0.5) * 0.02; on('hair', lock([[x * 0.5 + cx * 0.5, y + 0.016, z * 0.6], [x - 0.006, y + 0.006, z * 1.08], [x - 0.016 + wob, y - l * 0.5, z * 1.06], [x - 0.02 - wob, y - l, z * 0.92]], (t) => 0.0062 + 0.0009 * Math.sin(t * 60) - 0.002 * t, { steps: 16, sides: 6 }), strand().multiplyScalar(0.7 + R() * 0.45).getHex()); } }
  else if (style === 'short') { shell(0.055, (v) => 0.004 + 0.01 * crown(v) + 0.006 * crown(v) * smooth(cx, x1, v.x)); if (!covered) { comb(90, { lift: 0.0155 }); for (let i = 0; i < 22; i++) { const u = i / 21 * 2 - 1, z = u * zw * 0.72, x = x1 - 0.006 - 0.03 * u * u, y = ey + 0.06 - 0.004 * u * u; on('hair', lock([[x - 0.006, y, z], [x + 0.008, y + 0.02 + R() * 0.006, z + 0.006], [x - 0.006, y + 0.041 + R() * 0.005, z + 0.018], [x - 0.04, y + 0.05, z * 0.9 + 0.026]], (t) => 0.0095 * Math.sin(Math.PI * (0.14 + 0.8 * t)) + 0.0004, { steps: 8, sides: 5, flat: 0.5 }), strand().multiplyScalar(0.72 + R() * 0.6).getHex()); } } }
  else if (style === 'buzz') shell(0.056, () => 0.003, { strands: 0.0005 });
  else if (style === 'afro') { shell(0.056, (v) => 0.026 + 0.03 * crown(v), { strands: 0 }); if (!covered) for (let i = 0; i < 170; i++) { const u = R() * 6.283, w = Math.acos(1 - R() * 1.15), d = [Math.sin(w) * Math.cos(u), Math.cos(w), Math.sin(w) * Math.sin(u)], g = new THREE.IcosahedronGeometry(0.017 + R() * 0.009, 1); if (d[0] > 0.55 && d[1] < 0.42) continue; g.translate(cx - 0.008 + d[0] * (a + 0.034), line + 0.012 + d[1] * (high + 0.034), d[2] * (zw + 0.034)); on('hair', g, strand().multiplyScalar(0.75 + R() * 0.5).getHex()); } }
  else if (style === 'mohawk') { shell(0.056, () => 0.0015, { strands: 0 }); if (!covered) for (let i = 0; i < 34; i++) { const u = i / 33, q = 0.3 + brow0 * 6 + u * (1.95 - brow0 * 6), x = cx + Math.cos(q) * a * 0.97, y = line + Math.sin(q) * high * 0.97, out = [Math.cos(q), Math.sin(q)], l = 0.075 * Math.sin(Math.PI * (0.16 + 0.74 * u)), z = ((i % 3) - 1) * 0.008; on('hair', lock([[x - out[0] * 0.01, y - out[1] * 0.01, z], [x + out[0] * l * 0.5, y + out[1] * l * 0.5, z * 1.1], [x + out[0] * l - 0.022, y + out[1] * l, z * 0.5]], (t) => 0.0125 * (1 - t) ** 0.7 + 0.0008, { steps: 6, flat: 0.7 }), strand().multiplyScalar(0.75 + R() * 0.5).getHex()); } }
  else if (long) {
    shell(0.054, (v) => 0.006 + 0.01 * crown(v), { drop: 0.018 }); if (!covered) comb(style === 'topknot' ? 70 : 110, { lift: 0.0165, l: 0.06, w: 0.0095, part: 0.12 });
    const lk = (pts, w, n = 10) => on('hair', lock(pts, (t) => w * Math.sin(Math.PI * (0.22 + 0.72 * t)) ** 0.8 + 0.0008, { steps: n, flat: 0.55 }), strand().multiplyScalar(0.72 + R() * 0.5).getHex());
    if (style === 'long' || style === 'bob') { const L = style === 'bob' ? 0.1 : 0.24; for (let i = 0; i < 46; i++) { const q = 1.3 + 1.84 * ((i % 23) / 22), s = i < 23 ? -1 : 1, rr = 0.94 + R() * 0.12, x = cx + Math.cos(q) * a * rr, z = s * Math.sin(q) * zw * rr, y = Math.min(limit - 0.008, line + 0.012 - R() * 0.02), l = L * lengthen * (0.82 + R() * 0.3), blow = style === 'bob' ? 0.015 : 0.05; lk([[x * 1, y, z], [x - 0.012, y - l * 0.35, z * 1.04], [x - 0.016 - blow * 0.5, y - l * 0.7, z * 0.98], [x - 0.006 - blow, y - l, z * 0.8]], 0.0145, 9); } }
    else if (style === 'ponytail') for (let i = 0; i < 16; i++) { const z = (R() - 0.5) * 0.03, l = (0.24 + R() * 0.06) * lengthen, x = x0 - 0.006, y = ey + 0.022; lk([[x + 0.02, y, z * 0.4], [x - 0.028, y + 0.004, z], [x - 0.062, y - l * 0.4, z * 1.5], [x - 0.07 - R() * 0.03, y - l, z * 1.1]], 0.012, 10); }
    else if (style === 'bun') { const b = [x0 - 0.016, ey + 0.004, 0], g = new THREE.SphereGeometry(0.03 * (0.8 + 0.2 * full), 18, 14); g.translate(...b); on('hair', g, hair.getHex()); for (let i = 0; i < 12; i++) { const q = i / 12 * 6.283, p = (o, k, h2) => [b[0] - h2, b[1] + Math.cos(q + o) * k, b[2] + Math.sin(q + o) * k]; lk([p(0, 0.03, -0.006), p(0.7, 0.031, 0.014), p(1.6, 0.014, 0.029)], 0.0095, 6); } }
    else if (style === 'braids') for (const s of [-1, 1]) for (let k = 0, n = Math.round(11 * lengthen); k < n; k++) for (const o of [-1, 1]) { const y = ey - 0.022 - k * 0.019, w = 0.0125 * (1 - 0.35 * k / n), x = cx - 0.046 - 0.02 * Math.min(1, k / 5) , z = s * (zw + 0.004 - 0.012 * Math.min(1, k / 6)); lk([[x + o * w, y + 0.013, z], [x + o * w * 0.9, y, z + s * 0.007], [x - o * w * 0.7, y - 0.016, z]], 0.0098, 6); }
    else if (!covered) { const g = new THREE.SphereGeometry(0.033, 18, 14); g.scale(1, 0.85, 1); g.translate(cx - 0.02, top + 0.03, 0); on('hair', g, hair.getHex()); for (let i = 0; i < 9; i++) { const q = i / 9 * 6.283; lk([[cx - 0.02 + Math.cos(q) * 0.032, top + 0.018, Math.sin(q) * 0.032], [cx - 0.02 + Math.cos(q + 0.9) * 0.034, top + 0.036, Math.sin(q + 0.9) * 0.034], [cx - 0.02 + Math.cos(q + 1.9) * 0.016, top + 0.057, Math.sin(q + 1.9) * 0.016]], 0.009, 6); } }
  }

  // ---- beards and moustaches ----
  const bc = new THREE.Color(f.facialHairColor), mouthY = ey + F.mouthY, wide = F.wide, bulk = 1 + tune.beardVolume * 0.5, whisker = (pts, w, flat = 0.7) => on('hair', lock(pts, (t) => w * (1 - t) ** 0.65 * smooth(-0.15, 0.12, t) + 0.0006, { steps: 7, flat }), c.copy(bc).multiplyScalar(0.72 + R() * 0.55).getHex());
  const lip = (z, y) => [skinAt(y, z) + 0.003, y, z], kindOf = f.facialHair;
  if (['mustache', 'beard', 'goatee', 'long', 'walrus'].includes(kindOf)) for (const s of [-1, 1]) for (let i = 0; i < 9; i++) { const u = i / 8, z = s * (0.002 + u * 0.016) * wide, y = mouthY + 0.0165 - u * 0.004; whisker([lip(z, y), lip(z + s * 0.007, y - 0.005), lip(z + s * 0.014, y - (kindOf === 'walrus' ? 0.021 : 0.0125) - u * (kindOf === 'walrus' ? 0.012 : 0.004))], (kindOf === 'walrus' ? 0.0062 : 0.0044) * bulk); }
  if (kindOf === 'handlebar') for (const s of [-1, 1]) for (let i = 0; i < 5; i++) { const y = mouthY + 0.0155 - i * 0.0018, o = i * 0.0011, p = lip(s * 0.001, y), m = lip(s * 0.018, y - 0.0045), q = lip(s * 0.031, y - 0.003 + o); on('hair', lock([p, [m[0] + 0.0035, m[1], m[2]], [q[0] + 0.007, q[1] - 0.002, q[2]], [q[0] + 0.004, y + 0.008, s * 0.045], [q[0] + 0.008, y + 0.018 - o, s * 0.041]], (t) => 0.0046 * Math.sin(Math.PI * (0.25 + 0.72 * t)) + 0.0005, { steps: 14, flat: 0.8 }), c.copy(bc).multiplyScalar(0.72 + R() * 0.5).getHex()); }
  if (['beard', 'goatee', 'long', 'strap', 'mutton', 'soul'].includes(kindOf)) {
    const all = kindOf === 'beard' || kindOf === 'long', part = { goatee: (u) => 0.021 - u.az, soul: (u, v) => Math.min(0.0085 - u.az, v.y - mouthY + 0.034 * F.deep), strap: (u, v) => 0.017 - (v.y - (ey - 0.112 * F.deep + Math.max(0, u.az - 0.02) * 1.55)), mutton: (u) => u.az - 0.034 }[kindOf];
    const cover = T.field((v) => { if (v.head < 0.35) return -1; const u = face(v); return Math.min((u.jaw - 0.3) * 0.05, B.lips[v.i] > 40 ? -0.01 : 1, all ? 1 : part(u, v), Math.hypot(u.az * 0.9, v.y - mouthY) - 0.0125, v.x - (ear[0] + 0.006)); });
    T.piece('hair', cover, { off: (v) => 0.001 + (all ? 0.013 : kindOf === 'strap' || kindOf === 'soul' ? 0.005 : 0.01) * bulk * smooth(0, 0.014, v.in) * (0.6 + 0.4 * smooth(mouthY, mouthY - 0.045, v.y)) + 0.0018 * Math.sin(v.z * 420 + v.y * 130), color: bc, tint: (v, col) => col.multiplyScalar(0.78 + 0.36 * Math.sin(v.z * 300 + v.y * 190) ** 2), hem: false });
    if (kindOf === 'long') for (let i = 0; i < 46; i++) { const u = (i % 23) / 11 - 1, z = u * 0.05, back = i < 23 ? 0 : 0.016, y = T.P.at.chin[1] + 0.02 + 0.022 * u * u, x = T.P.at.chin[0] + 0.02 - 0.03 * u * u - back, l = (0.1 + R() * 0.03) * bulk * (1 - 0.4 * u * u); on('hair', lock([[x - 0.006, y, z], [x + 0.008, y - l * 0.4, z * 0.95], [x + 0.006, y - l, z * 0.7]], (t) => 0.0088 * Math.sin(Math.PI * (0.2 + 0.74 * t)) + 0.0005, { steps: 8, flat: 0.6 }), c.copy(bc).multiplyScalar(0.72 + R() * 0.5).getHex()); }
  }

  adorn({ T, f, own, tune, F, on, skinAt, ear, ex, ey, ez, zw, mouthY, kindOf });

  // ---- headwear ----
  // A surface round the skull: profile points [out, up], out 1 = the widest part of the head; each may be changed by f(angle, x, y, z).
  const spin = (profile, { grow = 0, n = 40, shape: f2 = null, y = line, colour = null } = {}) => {
    const P = [], I = [], C = [], m = profile.length; profile.forEach(([o, u], i) => { for (let j = 0; j <= n; j++) { const q = (j / n) * Math.PI * 2; let v = [Math.cos(q) * (a + grow) * o, u, Math.sin(q) * (zw + grow) * o]; if (f2) v = f2(v, q, i / (m - 1)) || v; P.push(cx + v[0], y + v[1], v[2]); if (colour) c.set(colour(q, i / (m - 1), v)).toArray(C, C.length); if (i && j) { const e = (i - 1) * (n + 1) + j - 1; I.push(e, e + n + 1, e + 1, e + 1, e + n + 1, e + n + 2); } } });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); if (colour) g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); g.computeVertexNormals();
    const N = g.attributes.normal; for (let i = 0; i < m; i++) { const p = i * (n + 1), q = p + n, x = N.getX(p) + N.getX(q), y2 = N.getY(p) + N.getY(q), z = N.getZ(p) + N.getZ(q), l = Math.hypot(x, y2, z) || 1; N.setXYZ(p, x / l, y2 / l, z / l); N.setXYZ(q, x / l, y2 / l, z / l); }
    return g;
  };
  const dome = (h, o = {}) => spin(Array.from({ length: 15 }, (_, i) => { const t = (i / 14) * Math.PI / 2; return [Math.cos(t), Math.sin(t) * h]; }), o), H = high + 0.004, tip = (g, by, side = 0) => { g.translate(-cx, -line, 0); g.rotateZ(by); g.rotateX(side); g.translate(cx, line, 0); return g; };
  const strap = () => { for (const s of [-1, 1]) for (const fwd of [0.022, -0.026]) on('cloth', lock([[ear[0] + fwd * 1.5, line + 0.006, s * (zw + 0.004)], [ear[0] + 0.012 + fwd * 0.5, ey - 0.045, s * (zw - 0.002)], [ex - 0.045, ey - 0.112, s * 0.026], [ex - 0.042, ey - 0.119, 0]], () => 0.0035, { steps: 14, sides: 4, flat: 0.35 }), '#22242c'); };
  const col = clo.helmet?.color || '#eeeeee', ink = '#14161c';
  if (helmet === 'road' || helmet === 'mtb') {
    const wide = zw + 0.024, g = dome(H + 0.03, { grow: 0.024, n: 72, y: line - 0.004, shape: (v, q, t) => { const back = Math.max(0, -Math.cos(q)), ridge = Math.cos((v[2] / wide) * 11), up = smooth(0.12, 0.35, t) * smooth(1.02, 0.9, t); return [v[0] * (1 + 0.1 * back * (1 - t)), v[1] - 0.016 * back * (1 - t) + 0.004 * ridge * up, v[2] * (1 - 0.06 * back)]; }, colour: (q, t) => (t < 0.07 ? ink : col) });
    for (const u of [-0.57, -0.285, 0, 0.285, 0.57]) for (const [e, l] of [[0.62, 0.2], [1.12, 0.2], [1.72, 0.24], [2.3, 0.2]]) { const C = Math.sqrt(1 - u * u), p = (q) => [cx + Math.cos(q) * (a + 0.02) * C * (q > 1.57 ? 1.04 : 1), line - 0.004 + Math.sin(q) * (H + 0.0265) * C, u * wide * 0.985]; if (C * Math.sin(e) > 0.38) on('cloth', tip(lock([p(e - l), p(e), p(e + l)], (t) => 0.0125 * Math.sin(Math.PI * (0.06 + 0.88 * t)) ** 0.6 + 0.0004, { steps: 10, sides: 8, flat: 0.5 }), -0.07), ink); }
    on('gloss', tip(g, -0.07), col); strap();
    if (helmet === 'mtb') on('gloss', spin([[1, 0], [1.38, 0.014], [1.38, 0.008], [1, -0.005]], { grow: 0.02, n: 26, y: line + 0.022, shape: (v, q) => { const u = (q > Math.PI ? q - 2 * Math.PI : q) / Math.PI * 0.85; return [Math.cos(u) * Math.hypot(v[0], v[2]), v[1], Math.sin(u) * Math.hypot(v[0], v[2]) * 0.82]; } }), col);
  } else if (helmet === 'aero' || helmet === 'tt') {
    const tail = helmet === 'tt' ? 0.9 : 0.24;
    on('gloss', tip(dome(H + 0.028, { grow: 0.02, n: 56, y: line - 0.012, shape: (v, q, t) => { const back = Math.max(0, -Math.cos(q)) ** 1.6; return [v[0] * (1 + tail * back * (1 - t * 0.7)), v[1] * (1 - 0.1 * back) - 0.012 * back * (1 - t), v[2] * (1 - 0.34 * back * Math.min(1, tail * 1.3))]; }, colour: (q, t) => (t < 0.06 ? ink : col) }), -0.06), col); strap();
    if (helmet === 'aero') for (const u of [-0.5, -0.17, 0.17, 0.5]) { const C = Math.sqrt(1 - u * u), p = (q) => [cx + Math.cos(q) * (a + 0.0175) * C, line - 0.012 + Math.sin(q) * (H + 0.0265) * C, u * (zw + 0.02)]; on('cloth', tip(lock([p(0.5), p(0.72), p(0.95)], (t) => 0.0085 * Math.sin(Math.PI * (0.06 + 0.88 * t)) ** 0.5 + 0.0004, { steps: 10, sides: 8, flat: 0.5 }), -0.06), ink === col ? '#3a4050' : '#0c0d12'); }
    if (helmet === 'tt') on('gloss', spin([[1, 0], [1.0, -0.055]], { grow: 0.016, n: 24, y: line + 0.008, shape: (v, q) => { const u = (q > Math.PI ? q - 2 * Math.PI : q) * 0.5, l = Math.hypot(v[0], v[2]); return [Math.cos(u) * (a + 0.02), v[1], Math.sin(u) * (zw + 0.012)]; } }), '#2c2438');
  } else if (helmet === 'leather') {
    on('leather', dome(H + 0.014, { grow: 0.01 }), '#57361e');
    for (let i = -2; i <= 2; i++) on('leather', lock(Array.from({ length: 9 }, (_, j) => { const q = 0.12 + (j / 8) * 2.9, w = i * 0.03 * Math.sin(q) ** 0.5; return [cx + Math.cos(q) * (a + 0.014), line + 0.002 + Math.sin(q) * (H + 0.016 - Math.abs(i) * 0.008), w]; }), () => 0.0155, { steps: 26, sides: 8, flat: 0.95 }), i % 2 ? '#6b4326' : '#84552f');
    on('leather', spin([[0.99, -0.014], [1.07, -0.006], [1.07, 0.012], [0.99, 0.02]], { grow: 0.01, y: line + 0.004 }), '#6b4326'); strap();
  }
  if (helmet !== 'none') return; // one thing on a head at a time
  const hc = clo.hat?.color || '#222222', rim = (w, lift, { thick = 0.005, curl = null } = {}) => spin([[1, 0], [1 + w * 0.5, lift * 0.3], [1 + w, lift], [1 + w, lift + thick], [1 + w * 0.5, lift * 0.3 + thick], [1, thick]], { grow: 0.006, n: 52, shape: curl });
  if (hat === 'boater') {
    const tilt = (g) => tip(g, 0.06, -0.07), up = 0.03, straw = new THREE.Color(hc), weave = (q, t) => c.copy(straw).multiplyScalar(0.9 + 0.1 * Math.sin(q * 90)).getHex();
    const y = line + up - 0.012;
    on('cloth', tilt(spin([[0.98, 0], [1.56, -0.002], [1.575, 0.001], [1.56, 0.006], [0.98, 0.007]], { grow: 0.006, n: 64, y, colour: weave })), hc); on('cloth', tilt(spin([[1, 0], [0.985, 0.062], [0.965, 0.071], [0.5, 0.074], [0, 0.0745]], { grow: 0.006, n: 64, y, colour: weave })), hc);
    on('cloth', tilt(spin([[1.02, 0.005], [1.022, 0.008], [1.012, 0.038], [1.0, 0.04]], { grow: 0.006, n: 64, y })), '#b8402b'); const b = new THREE.BoxGeometry(0.03, 0.022, 0.006); b.translate(cx - 0.005, y + 0.022, -(zw + 0.011)); on('cloth', tilt(b), '#98301f');
  } else if (hat === 'cap') {
    on('cloth', tip(dome(H + 0.014, { grow: 0.008, n: 48, shape: (v, q, t) => [v[0], v[1] + 0.003 * Math.sin(q * 3) ** 2 * (1 - t), v[2]], colour: (q, t, v) => (Math.abs(v[2]) < 0.012 ? '#f2ead8' : hc) }), -0.02), hc);
    const peak = new THREE.BoxGeometry(2, 1, 1, 28, 1, 8), P = peak.attributes.position; // x: round the brow, z: how far out
    for (let i = 0; i < P.count; i++) { const u = P.getX(i), r = P.getZ(i) + 0.5, w = u * 0.98, out = r * 0.056 * Math.cos(u * 1.5) ** 0.6; P.setXYZ(i, cx + Math.cos(w) * (a + 0.004) + out, line + 0.007 + P.getY(i) * 0.004 - 0.012 * u * u * r - 0.1 * out, Math.sin(w) * (zw + 0.008)); }
    peak.computeVertexNormals(); on('cloth', peak, dark(hc, 0.85));
  } else if (hat === 'beanie') {
    on('cloth', dome(H + 0.03, { grow: 0.011, n: 90, y: line - 0.008, shape: (v, q, t) => { const w = 1 + 0.014 * Math.sin(q * 30); return [v[0] * w - 0.02 * t, v[1], v[2] * w]; } }), hc); on('cloth', spin([[1, -0.006], [1.06, 0], [1.06, 0.03], [1, 0.036]], { grow: 0.011, n: 90, y: line - 0.01, shape: (v, q) => { const w = 1 + 0.014 * Math.sin(q * 30); return [v[0] * w, v[1], v[2] * w]; } }), dark(hc, 0.82));
  } else if (hat === 'cowboy') {
    on('cloth', rim(0.95, 0.012, { thick: 0.005, curl: (v, q) => { const o = Math.hypot(v[0] / a, v[2] / zw) - 1; return [v[0], v[1] + 0.06 * o * Math.sin(q) ** 2 - 0.02 * o * Math.cos(q) ** 2, v[2] * (1 - 0.14 * o)]; } }), hc);
    on('cloth', spin([[1, 0], [0.97, 0.06], [0.88, 0.105], [0.7, 0.118], [0.3, 0.1], [0, 0.095]], { grow: 0.006, n: 52, shape: (v, q, t) => { const pinch = smooth(0.25, 0.8, t) * Math.max(0, Math.cos(q)); return [v[0], v[1], v[2] * (1 - 0.34 * pinch)]; } }), hc); on('leather', spin([[1.01, 0.003], [1.012, 0.02]], { grow: 0.007, n: 40 }), '#5a3820');
  } else if (hat === 'tophat') {
    on('cloth', rim(0.42, 0.006, { thick: 0.004, curl: (v, q) => { const o = Math.hypot(v[0] / a, v[2] / zw) - 1; return [v[0], v[1] + 0.045 * o * Math.sin(q) ** 2, v[2]]; } }), hc);
    on('gloss', spin([[1, 0], [0.95, 0.06], [0.97, 0.12], [1.05, 0.165], [1.03, 0.17], [0, 0.17]], { grow: 0.006, n: 52 }), hc); on('cloth', spin([[1.01, 0.003], [0.985, 0.03]], { grow: 0.008, n: 40 }), '#8a2c24');
  } else if (hat === 'viking') {
    on('gloss', dome(H + 0.03, { grow: 0.014, n: 44, y: line - 0.002 }), '#9a958c'); on('gloss', spin([[1.02, -0.004], [1.06, 0.002], [1.06, 0.024], [1.02, 0.03]], { grow: 0.014, n: 44, y: line - 0.006 }), '#b08a46');
    for (const s of [-1, 1]) on('cloth', lock([[cx, line + 0.03, s * (zw + 0.008)], [cx + 0.004, line + 0.045, s * (zw + 0.06)], [cx + 0.014, line + 0.095, s * (zw + 0.088)], [cx + 0.03, line + 0.15, s * (zw + 0.072)]], (t) => 0.021 * (1 - t) ** 0.8 + 0.001, { steps: 14, sides: 10 }), '#e8dcc0');
  }
}
const dark = (c, k = 0.78) => '#' + new THREE.Color(c).multiplyScalar(k).getHexString();

// What is worn or painted on the face: freckles, scars, paint, rings and glasses.
function adorn({ T, own, tune, on, skinAt, ear, ex, ey, ez, zw, mouthY }) {
  const R = seeded(977), skin = new THREE.Color(own('skinTone')), nose = T.P.at.nose, chinY = T.P.at.chin[1], metal = own('metal');
  // a patch lying on the skin: edge(angle) gives its outline as [up, out]
  const patch = (y0, z0, edge, color, { rings = 1, n = 10, set = 'flesh', lift = 0.0007 } = {}) => {
    const P = [skinAt(y0, z0) + lift, y0, z0], I = [];
    for (let k = 1; k <= rings; k++) for (let j = 0; j < n; j++) { const [u, o] = edge(j / n * Math.PI * 2), y = y0 + u * k / rings, z = z0 + o * k / rings; P.push(skinAt(y, z) + lift, y, z); }
    for (let j = 0; j < n; j++) { const q = (j + 1) % n; I.push(0, 1 + j, 1 + q); for (let k = 1; k < rings; k++) { const e = 1 + (k - 1) * n; I.push(e + j, e + n + j, e + q, e + q, e + n + j, e + n + q); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals();
    if (g.attributes.normal.getX(0) < 0) { g.setIndex(I.map((_, i) => I[i - (i % 3) + [0, 2, 1][i % 3]])); g.computeVertexNormals(); }
    on(set, g, color);
  };
  const disc = (r, k = 1) => (q) => [Math.sin(q) * r * k, Math.cos(q) * r], spot = new THREE.Color();
  for (let i = 0, n = Math.round(tune.freckles * 130); i < n; i++) { const z = (R() + R() - 1) * 0.05, y = ey - 0.014 - R() * 0.034 + Math.abs(z) * 0.12, r = 0.0008 + R() * 0.0011; patch(y, z, disc(r), spot.copy(skin).multiply(new THREE.Color(0.6, 0.36, 0.26)).lerp(skin, R() * 0.4).getHex(), { n: 6 }); }
  const SPOTS = [[mouthY + 0.013, 0.021], [ey - 0.035, -0.043], [ey + 0.045, 0.03], [mouthY - 0.016, -0.026], [ey - 0.022, 0.05]];
  for (let i = 0, n = Math.round(tune.moles * SPOTS.length); i < n; i++) { const [y, z] = SPOTS[i], g = new THREE.SphereGeometry(0.0015, 8, 6); g.scale(0.6, 1, 1); g.translate(skinAt(y, z) + 0.0003, y, z); on('flesh', g, '#3a2018'); }

  const line = (pts, w, color, set = 'flesh') => on(set, lock(pts.map(([y, z]) => [skinAt(y, z) + 0.0004, y, z]), (t) => w * Math.sin(Math.PI * (0.08 + 0.84 * t)) ** 0.6, { steps: 14, sides: 6, flat: 0.5 }), color), healed = spot.copy(skin).multiply(new THREE.Color(1.08, 0.5, 0.46)).getHex(), scar = own('scar');
  if (scar === 'cheek') { line([[ey - 0.026, 0.05], [ey - 0.043, 0.042], [ey - 0.062, 0.039]], 0.0021, healed); for (const k of [0.25, 0.5, 0.75]) line([[ey - 0.026 - 0.036 * k, 0.05 - 0.011 * k - 0.005], [ey - 0.024 - 0.036 * k, 0.05 - 0.011 * k + 0.005]], 0.0012, healed); }
  else if (scar === 'brow') line([[ey + 0.04, -(ez + 0.002)], [ey + 0.024, -(ez + 0.006)], [ey + 0.012, -(ez + 0.007)]], 0.0023, healed);
  else if (scar === 'chin') line([[mouthY - 0.016, -0.012], [mouthY - 0.026, -0.008], [chinY + 0.012, -0.009]], 0.0021, healed);
  else if (scar === 'nose') line([[ey - 0.014, -0.02], [ey - 0.017, 0], [ey - 0.012, 0.022]], 0.0021, healed);

  const paint = own('paint'), pc = own('paintColor');
  if (paint === 'zinc') patch(ey - 0.019, 0, (q) => [Math.sin(q) * 0.0085, Math.cos(q) * 0.036], pc, { rings: 6, n: 28, lift: 0.001 });
  else if (paint === 'stripes') for (const s of [-1, 1]) for (const k of [0, 1]) line([[ey - 0.03 - k * 0.011, s * 0.026], [ey - 0.029 - k * 0.011, s * 0.04], [ey - 0.025 - k * 0.011, s * 0.054]], 0.0052, pc);
  else if (paint === 'dots') for (const s of [-1, 1]) for (let i = 0; i < 6; i++) { const u = i / 5; patch(ey + 0.034 - 0.06 * u + 0.01 * Math.sin(u * 3), s * (ez + 0.012 + 0.017 * Math.sin(u * 3)), disc(0.0026 - 0.0008 * Math.abs(u - 0.5)), pc, { lift: 0.0009 }); }
  else if (paint === 'mask') for (const s of [-1, 1]) {
    const n = 44, m = 7, P = [], I = []; // a ring of skin round the eye, from the lids out
    for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) { const q = j / n * Math.PI * 2, k = i / (m - 1), y = ey - 0.001 + Math.sin(q) * (0.0105 + k * 0.0085), z = s * (ez + Math.cos(q) * (0.0175 + k * 0.0085)); P.push(skinAt(y, z) + 0.0009, y, z); if (i) { const e = (i - 1) * n + j, e1 = (i - 1) * n + (j + 1) % n; I.push(...(s > 0 ? [e, e1, e + n, e1, e1 + n, e + n] : [e, e + n, e1, e1, e + n, e1 + n])); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); if (g.attributes.normal.getX(n * 3) < 0) { g.setIndex(I.map((_, i) => I[i - (i % 3) + [0, 2, 1][i % 3]])); g.computeVertexNormals(); } on('flesh', g, pc);
  }
  else if (paint === 'moon') line(Array.from({ length: 9 }, (_, i) => { const q = -1.9 + i / 8 * 3.8; return [ey + 0.037 + Math.sin(q) * 0.0115, 0.004 - Math.cos(q) * 0.0115]; }), 0.004, pc);

  // rings and studs
  const ring = (at, R1, r, turn = 0) => { const g = new THREE.TorusGeometry(R1, r, 8, 26); g.rotateY(turn); g.translate(...at); on('gloss', g, metal); }, bead = (at, r, k = 1) => { const g = new THREE.SphereGeometry(r, 12, 10); g.scale(1, k, 1); g.translate(...at); on('gloss', g, metal); };
  const worn = own('earrings'), pierce = own('piercing');
  if (worn !== 'none') T.P.at.lobes.forEach((p, i) => { const s = i ? 1 : -1, at = [p[0] + 0.001, p[1] + 0.004, p[2] + s * 0.002]; if (worn === 'stud') bead([at[0], at[1], at[2] + s * 0.001], 0.0032); else if (worn === 'hoop') ring([at[0], at[1] - 0.0125, at[2]], 0.0135, 0.0011, 0.25 * s); else { bead(at, 0.0022); bead([at[0], at[1] - 0.016, at[2] + s * 0.001], 0.0038, 1.8); on('gloss', lock([at, [at[0], at[1] - 0.006, at[2]], [at[0], at[1] - 0.012, at[2]]], () => 0.0006, { steps: 3, sides: 5 }), metal); } });
  const wing = nose[1] - 0.004, wz = 0.0125 + tune.noseWidth * 0.002;
  if (pierce === 'stud') bead([skinAt(wing, wz) + 0.0006, wing, wz], 0.0016); else if (pierce === 'ring') ring([nose[0] - 0.008, nose[1] - 0.0135, 0], 0.0058, 0.0011, Math.PI / 2); else if (pierce === 'brow') for (const d of [0.006, -0.006]) { const y = ey + 0.023 + d, z = ez + 0.017; bead([skinAt(y, z) + 0.0012, y, z], 0.0018); }

  // glasses: each lens an outline round the eye, the arms back to the ears
  const kind = own('glasses'); if (kind === 'none') return;
  const gc = own('glassesColor'), darkLens = own('lens') === 'dark', yc = ey - 0.002, x = Math.max(skinAt(ey + 0.016, ez), skinAt(ey + 0.02, ez - 0.012), skinAt(ey - 0.018, ez), ex + T.P.eye) + 0.006, bridge = skinAt(ey - 0.006, 0) + 0.002;
  const SHAPE = { round: [0.0215, 0.0215, 1], monocle: [0.022, 0.022, 1], square: [0.0245, 0.0175, 0.42], aviator: [0.0255, 0.022, 0.8], cat: [0.0255, 0.0165, 0.75], sport: [0.034, 0.0185, 0.6] }[kind] || [0.0215, 0.0215, 1], [w, hgt, pow] = SHAPE, cz = Math.max(ez, w + 0.0045);
  const out = (q, s) => { const C = Math.cos(q), N = Math.sin(q), u = Math.sign(C) * Math.abs(C) ** pow * w, v = Math.sign(N) * Math.abs(N) ** pow * hgt; let y = v, z = u; if (kind === 'aviator') { z *= 1 - 0.16 * smooth(0, -hgt, v); y -= 0.002; if (v < 0) z += 0.0035 * v / hgt; } if (kind === 'cat') y += 0.008 * smooth(0, w, u) * (v > 0 ? 1 : 0.5); if (kind === 'sport') { z = Math.max(z, -cz + 0.001); y -= 0.006 * smooth(-w * 0.4, -w, u) * (v < 0 ? -1 : 0); } const zz = s * (cz + z); return [x - 3.4 * Math.max(0, Math.abs(zz) - 0.03) ** 1.55 - (kind === 'sport' ? 3 * zz * zz : 0), yc + y, zz]; };
  for (const s of kind === 'monocle' ? [1] : [-1, 1]) {
    const rim = Array.from({ length: 32 }, (_, i) => out(i / 32 * Math.PI * 2, s)), curve = new THREE.CatmullRomCurve3(rim.map((p) => new THREE.Vector3(...p)), true), thick = { square: 0.0017, cat: 0.0018, sport: 0.0013 }[kind] || 0.001;
    on('gloss', new THREE.TubeGeometry(curve, 48, thick, 7, true), gc);
    if (darkLens) { const mid = rim.reduce((m, p) => m.map((v, i) => v + p[i] / 32), [0, 0, 0]), P = [mid[0] + 0.003, mid[1], mid[2], ...rim.flat()], I = rim.flatMap((_, i) => { const j = (i + 1) % 32; return s > 0 ? [0, j + 1, i + 1] : [0, i + 1, j + 1]; }), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex([...I, ...I.map((_, i) => I[i - (i % 3) + [0, 2, 1][i % 3]])]); g.setAttribute('normal', new THREE.Float32BufferAttribute(Array(33).fill([0.98, 0.1, 0.15]).flat(), 3)); on('gloss', g, kind === 'sport' ? '#2b3350' : '#1d1a22'); }
    if (kind === 'monocle') { on('gloss', lock([out(-0.9, 1), [x - 0.03, ey - 0.07, 0.062], [x - 0.05, ey - 0.15, 0.058]], () => 0.0005, { steps: 14, sides: 4 }), gc); continue; }
    const hinge = out(0.28, s); on('gloss', lock([hinge, [hinge[0] - 0.012, hinge[1] + 0.001, s * (Math.abs(hinge[2]) + 0.004)], [ear[0] + 0.02, ear[1] + 0.022, s * (zw + 0.003)], [ear[0] - 0.006, ear[1] + 0.012, s * (zw + 0.002)], [ear[0] - 0.014, ear[1] - 0.01, s * (zw - 0.002)]], () => Math.max(0.0011, thick * 0.9), { steps: 22, sides: 6 }), gc);
  }
  if (kind !== 'monocle') { const A = out(Math.PI * 0.86, 1), B2 = out(Math.PI * 0.86, -1), up = kind === 'aviator' ? [0.006, 0] : [0]; for (const u of up) on('gloss', lock([[A[0], A[1] + u, A[2]], [Math.max(bridge, A[0] + 0.001), A[1] + 0.003 + u, 0], [B2[0], B2[1] + u, B2[2]]], () => 0.0012, { steps: 10, sides: 6 }), gc); }
}
