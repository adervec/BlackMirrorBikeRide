// The painted sky: wavy bands of colour, a sun with rays, distant hills, and
// curling clouds on a sheet of their own that drifts slowly round.

import * as THREE from 'three';
import { canvasTexture } from './paint.js';

const UP = 66, DOWN = 6;                       // degrees of sky on the sheet, above and below the horizon
const css = (c) => '#' + c.getHexString();
const C = (v) => new THREE.Color(v);
export const brightness = (v) => { const c = C(v); return c.r * 0.21 + c.g * 0.72 + c.b * 0.07; };

// The colour where the sky meets the land. The haze is the same colour, so no stripe shows.
export function skyLow(sky) {
  if (sky.low !== undefined) return C(sky.low);
  const c = C(sky.bottom), light = brightness(sky.bottom);
  return c.lerp(C(0xf3d9a0).multiplyScalar(Math.min(1, light * 1.25)), light > 0.12 ? 0.45 : 0.1);
}

function seeded(seed) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }

// far: what stands on the horizon ('hills', 'peaks', 'mesas', 'city' or 'none'); land: its colour
export function buildSky(sky, { far = 'hills', land = 0x7fa08a, detail = 1 } = {}) {
  const top = C(sky.top), mid = C(sky.bottom), low = skyLow(sky), light = brightness(sky.bottom), night = light < 0.12;
  const [sx, sy, sz] = sky.sunPos || [0.5, 0.8, 0.2];
  const sunU = 0.5 - Math.atan2(sz, sx) / (Math.PI * 2), sunUp = Math.min(42, Math.max(7, THREE.MathUtils.radToDeg(Math.atan2(sy, Math.hypot(sx, sz)))));
  const W = 4096 * detail, H = Math.round(W * (UP + DOWN) / 360), deg = W / 360, yOf = (d) => (UP - d) * deg;
  const plain = sky.special === 'gridSun' || sky.special === 'eye' || sky.weather;
  const R = seeded(Math.round(Math.abs(brightness(sky.top) * 1e6)) + 17);

  const back = canvasTexture(W, H, (x, w, h) => {
    const bands = 13, c = new THREE.Color();
    for (let i = 0; i < bands; i++) {
      const k = i / (bands - 1); c.copy(top).lerp(mid, Math.min(1, k * 1.35)); if (k > 0.62) c.lerp(low, Math.min(1, (k - 0.62) / 0.33));
      x.fillStyle = css(c); x.beginPath(); x.moveTo(0, h);
      for (let u = 0; u <= w; u += 16) { const a = u / w * Math.PI * 2; x.lineTo(u, i ? yOf(UP * Math.pow(1 - k, 1.55) * 0.98) + deg * (1.5 * Math.sin(a * 5 + i * 1.3) + 0.7 * Math.sin(a * 11 + i * 2.1)) * (1 - k * k) : 0); }
      x.lineTo(w, h); x.fill();
    }
    if (!plain) for (const shift of [-w, 0, w]) {
      const X = sunU * w + shift, Y = yOf(sunUp), r = deg * (night ? 2.2 : 3.4), s = C(sky.sun);
      if (X < -w / 2 || X > w * 1.5) continue;
      x.fillStyle = css(s);
      if (!night) { x.save(); x.translate(X, Y); x.globalAlpha = 0.2; for (let i = 0; i < 26; i++) { x.rotate(Math.PI / 13); x.beginPath(); x.moveTo(r * 1.3, -r * 0.05); x.lineTo(r * 9, -r * 0.5); x.lineTo(r * 9, r * 0.5); x.lineTo(r * 1.3, r * 0.05); x.fill(); } x.restore(); }
      x.globalAlpha = 0.3; x.beginPath(); x.arc(X, Y, r * 1.4, 0, 7); x.fill(); x.globalAlpha = 1; x.beginPath(); x.arc(X, Y, r, 0, 7); x.fill();
    }
    // the land far away, in two or three washes, each nearer one a little stronger
    const washes = far === 'none' ? 0 : far === 'hills' ? 3 : 2;
    for (let n = 0; n < washes; n++) {
      const tone = low.clone().lerp(C(land).lerp(C(0x4a6a78), 0.45).multiplyScalar(Math.min(1, light * 1.6 + 0.05)), 0.26 + n * 0.17), p = R() * 9;
      const line = (a) => {
        const s = Math.sin, wave = 0.5 + 0.5 * s(a * 3 + p) * s(a * 5 + p * 2);
        if (far === 'peaks') { const f = (q) => Math.abs(((a * q / Math.PI + p) % 1) - 0.5) * 2; return 1.5 + (5.5 - n * 2) * (0.6 * f(9 + n * 4) + 0.3 * f(23) + 0.12 * f(51)) * (0.5 + 0.5 * wave); }
        if (far === 'mesas') { const f = s(a * 7 + p) + 0.6 * s(a * 13 + p * 3); return 1 + (f > 0.55 ? 3.4 : f > 0.2 ? 1.9 : 0) - n * 0.6 + 0.15 * s(a * 60); }
        if (far === 'city') { const i = Math.floor(a * 40), q = Math.abs(s(i * 12.9 + n * 7 + p) * 43758) % 1; return 1.2 + q * (3.2 - n) + (q > 0.93 ? 2 : 0); }
        return 1.1 + (4.6 - n * 1.35) * wave + 0.4 * s(a * 13 + p) - n * 0.3;
      };
      x.fillStyle = css(tone); x.beginPath(); x.moveTo(0, h);
      for (let u = 0; u <= w; u += 2) x.lineTo(u, yOf(Math.max(0.2, line(u / w * Math.PI * 2))));
      x.lineTo(w, h); x.fill();
    }
    x.fillStyle = css(low); x.fillRect(0, yOf(0), w, h); // under the horizon: haze
  });

  const group = new THREE.Group();
  const band = (r, map, extra) => new THREE.Mesh(new THREE.SphereGeometry(r, 64, 20, 0, Math.PI * 2, THREE.MathUtils.degToRad(90 - UP), THREE.MathUtils.degToRad(UP + DOWN)),
    new THREE.MeshBasicMaterial({ map, side: THREE.BackSide, fog: false, depthWrite: false, ...extra }));
  const cap = new THREE.Mesh(new THREE.SphereGeometry(4000, 32, 6, 0, Math.PI * 2, 0, THREE.MathUtils.degToRad(90 - UP + 0.3)), new THREE.MeshBasicMaterial({ color: top, side: THREE.BackSide, fog: false, depthWrite: false }));
  const sheet = band(4000, back);
  cap.renderOrder = -3; sheet.renderOrder = -3; group.add(cap, sheet);

  let clouds = null;
  if (!night && sky.weather !== 'fog' && sky.special !== 'gridSun') {
    const heavy = !!sky.weather || saturation(mid) < 0.12, w = Math.round(W * 1.5);
    const map = canvasTexture(w, Math.round(w * (UP + DOWN) / 360), (x) => drawClouds(x, w, { heavy, R, mid, low, light, sunU }));
    if (map) { map.wrapS = THREE.RepeatWrapping; clouds = band(3900, map, { transparent: true }); clouds.renderOrder = -2; group.add(clouds); }
  }
  return { group, low, update: (t) => { if (clouds) clouds.rotation.y = t * 0.0012; } };
}

const saturation = (c) => { const h = {}; c.getHSL(h); return h.s * (1 - Math.abs(2 * h.l - 1)); };

function drawClouds(x, w, { heavy, R, mid, low, light, sunU }) {
  const deg = w / 360, rr = (a, b) => a + (b - a) * R();
  const pale = C(0xfff8e6).lerp(low, heavy ? 0.55 : 0.18).multiplyScalar(Math.min(1, 0.45 + light));
  const shade = C(heavy ? 0x8f93a8 : 0xf0a878).lerp(mid, 0.35).multiplyScalar(Math.min(1, 0.5 + light)), ink = C(0x23405a).lerp(mid, 0.25);
  const count = heavy ? 15 : 10;
  for (let c = 0; c < count; c++) {
    const X = (c + rr(0.1, 0.9)) / count * w, W = deg * rr(16, heavy ? 44 : 34), Y = deg * (66 - rr(9, 40)), n = Math.max(4, Math.round(W / deg / 4.5)), cs = [];
    for (let i = 0; i < n; i++) { const k = i / (n - 1) - 0.5, r = Math.max(W * 0.045, W * ((heavy ? 0.11 : 0.15) * (1 - 2.8 * k * k) + rr(0.01, 0.04))); cs.push([k * W, -r * rr(0.35, 0.8), r]); }
    const side = Math.sin((sunU - X / w) * Math.PI * 2) > 0 ? 1 : -1;
    for (const shift of [-w, 0, w]) {
      if (X + shift < -W || X + shift > w + W) continue;
      x.save(); x.translate(X + shift, Y);
      const puffs = (g) => { x.beginPath(); for (const [a, b, r] of cs) { x.moveTo(a + r + g, b); x.arc(a, b, r + g, 0, 7); } x.fill(); };
      const tail = () => { x.beginPath(); x.moveTo(-W * 0.72, W * 0.02); x.bezierCurveTo(-W * 0.4, -W * 0.06, W * 0.3, -W * 0.05, W * 0.78, W * 0.012); x.bezierCurveTo(W * 0.3, W * 0.07, -W * 0.3, W * 0.08, -W * 0.72, W * 0.02); };
      const pen = deg * 0.16;
      x.fillStyle = x.strokeStyle = css(ink); x.lineCap = 'round'; puffs(pen); x.lineWidth = pen * 2; tail(); x.stroke();
      x.fillStyle = css(shade); puffs(0); tail(); x.fill();
      x.fillStyle = css(pale); x.save(); x.beginPath(); for (const [a, b, r] of cs) { x.moveTo(a + r, b); x.arc(a, b, r, 0, 7); } x.clip();
      for (const [a, b, r] of cs) { x.beginPath(); x.arc(a + side * r * 0.16, b - r * 0.2, r * 0.92, 0, 7); x.fill(); } x.restore();
      x.lineWidth = pen * 0.9; x.globalAlpha = 0.6;
      cs.forEach(([a, b, r], i) => {
        const q0 = Math.min(r * 0.62, W / (n - 1) * 0.46), d = i % 2 ? 1 : -1; if (q0 < deg * 0.7) return;
        x.beginPath(); for (let t = 0; t < 9.2; t += 0.15) { const q = q0 * (1 - t / 10.5); x.lineTo(a + d * q * Math.cos(t - 2.6), b - r * 0.12 + q * Math.sin(t - 2.6)); } x.stroke();
      });
      x.restore();
    }
  }
}
