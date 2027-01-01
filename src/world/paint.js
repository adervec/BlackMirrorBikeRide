// The painted look, after French cycling posters of the 1890s: flat pigments laid
// in strokes, light that falls in steps, ink lines, and paper. Two pieces:
//   PaintMaterial - every lit surface in the world
//   Picture       - turns the rendered view into the painting (brush, ink, paper)

import * as THREE from 'three';

// ---- brush noise: one small repeating picture, so a stroke costs one lookup and
// melts into flat colour far away instead of flickering ----
const N = 256;
let noise = null;
export function noiseTexture() {
  if (noise) return noise;
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const layer = (first, octaves) => {
    const out = new Float32Array(N * N);
    for (let o = 0, cells = first, amp = 1; o < octaves; o++, cells *= 2, amp *= 0.5) {
      const g = Float32Array.from({ length: cells * cells }, rnd), at = (x, y) => g[(y % cells) * cells + (x % cells)];
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const u = (x / N) * cells, v = (y / N) * cells, i = Math.floor(u), j = Math.floor(v);
        let a = u - i, b = v - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b);
        out[y * N + x] += amp * ((at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b);
      }
    }
    let lo = Infinity, hi = -Infinity;
    for (const v of out) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    return out.map((v) => (v - lo) / (hi - lo));
  };
  const L = [layer(8, 4), layer(8, 4), layer(16, 3), layer(128, 1)], data = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) for (let c = 0; c < 4; c++) data[i * 4 + c] = L[c][i] * 255;
  noise = new THREE.DataTexture(data, N, N);
  noise.wrapS = noise.wrapT = THREE.RepeatWrapping;
  noise.magFilter = THREE.LinearFilter; noise.minFilter = THREE.LinearMipmapLinearFilter;
  noise.generateMipmaps = true; noise.anisotropy = 4; noise.needsUpdate = true;
  return noise;
}

const ramp = new THREE.DataTexture(new Uint8Array([78, 150, 225, 255]), 4, 1, THREE.RedFormat);
ramp.needsUpdate = true;

export const paintTime = { value: 0 };     // shared clock for sway and water; stands still under reduced motion
export const paintFar = { value: 900 };    // scattered things grow in at this distance instead of popping up
export const paintNear = { value: 60 };    // the same for grass, flowers and pebbles

// The sun as every surface and the finished picture see it. k: how much of it gets
// here (0 indoors, or when switched off); clear: a bare sun in an open sky; low: the
// height mist lies at; haze: the colour of the air.
export const paintSun = { dir: { value: new THREE.Vector3(0.5, 0.8, 0.2) }, colour: { value: new THREE.Color(1, 0.94, 0.8) }, haze: { value: new THREE.Color(0.9, 0.85, 0.7) }, k: { value: 0 }, clear: { value: 0 }, low: { value: 0 } };

// Extra options on top of a toon material:
//   size    metres per brush patch       amount  how far the pigments differ (0 to 1)
//   stretch [x, y] pulls strokes long    local   strokes stick to the object (for things that move)
//   sway    how much it bends with height     shine   a hard highlight, for metal and lacquer
//   far     { value } where it grows in  kind    'road' or 'water'
//   faint   barely inked, for grass and pebbles
//   flesh   skin: soft steps of light, warm where it turns into shadow
//   crowd   many people in one go: each instance has its own jersey (instanceColor), aSkin, aBike and aLegs,
//           and each point says whose colour it takes (part: 0 its own, 1 to 4 those)
//   sketch   { value } shared by a practice rider: 1 = unfinished sketch
export class PaintMaterial extends THREE.MeshToonMaterial {
  constructor(opts = {}) {
    super();
    this.gradientMap = ramp;
    this.flatShading = false;
    Object.assign(this, { size: 1.4, amount: 1, stretch: [1, 1], local: false, sway: 0, shine: 0, kind: '', sketch: null, far: paintFar, faint: false, flesh: false, landmark: false, crowd: false });
    this.setValues(opts);
  }

  copy(m) {
    super.copy(m);
    for (const k of ['flatShading', 'size', 'amount', 'stretch', 'local', 'sway', 'shine', 'kind', 'sketch', 'far', 'faint', 'flesh', 'landmark', 'crowd']) this[k] = m[k];
    return this;
  }

  customProgramCacheKey() { return ['paint', this.local, this.sway > 0, this.shine > 0, this.kind, !!this.sketch, this.faint, this.flesh, !!this.landmark, this.crowd].join(); }

  onBeforeCompile(sh) {
    Object.assign(sh.uniforms, {
      uNoise: { value: noiseTexture() }, uTime: paintTime, uFar: this.far,
      uBrush: { value: new THREE.Vector4(this.stretch[0] / this.size / 4, this.stretch[1] / this.size / 4, this.amount, this.shine) },
      uSway: { value: this.sway }, uSketch: this.sketch || { value: 0 },
      uSun: paintSun.dir, uSunC: paintSun.colour, uSunK: paintSun.k,
    });
    const has = (on, code) => (on ? code : '');
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAt; varying vec3 vUpN; uniform float uTime, uSway, uFar;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 at = vec4(0., 0., 0., 1.); vec3 up = normal;
        #ifdef USE_INSTANCING
          at = instanceMatrix * at; up = mat3(instanceMatrix) * up;
          transformed *= smoothstep(uFar, uFar * .82, distance(at.xz, cameraPosition.xz));
        #endif
        ${has(this.sway > 0, 'transformed.xz += vec2(1., .6) * position.y * uSway * (sin(uTime * 1.4 + at.x * .11 + at.z * .07) + .4 * sin(uTime * 3.1 + at.x * .5));')}
        at = vec4(transformed, 1.);
        ${this.local ? 'vAt = position * 4.; vUpN = normal;' : `
        #ifdef USE_INSTANCING
          at = instanceMatrix * at;
        #endif
        vAt = (modelMatrix * at).xyz; vUpN = mat3(modelMatrix) * up;`}`);
    if (this.crowd) sh.vertexShader = 'attribute float part; attribute vec3 aSkin, aBike, aLegs;\n' + sh.vertexShader.replace('#include <color_vertex>', 'vColor = color * (part < .5 ? vec3(1.) : part < 1.5 ? instanceColor : part < 2.5 ? aSkin : part < 3.5 ? aBike : aLegs);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vAt; varying vec3 vUpN; uniform sampler2D uNoise; uniform vec4 uBrush; uniform float uTime, uSketch, uSunK; uniform vec3 uSun, uSunC;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 an = abs(vUpN); vec2 q = an.y > .6 * length(vUpN) ? vAt.xz : (an.x > an.z ? vAt.zy : vAt.xy);
        ${this.kind === 'water' ? WATER : this.kind === 'fall' ? FALL : `
        vec2 m = q * uBrush.xy; m += (texture2D(uNoise, m * .5).rg - .5) * .07;
        float off = smoothstep(9., 55., length(vViewPosition)); // far off, broader strokes: fine ones blur into a net
        float big = texture2D(uNoise, m.yx * .19 + .4).g;
        float n1 = mix(mix(texture2D(uNoise, m).r, texture2D(uNoise, m * .11).g, off), big, .4), n2 = mix(mix(texture2D(uNoise, m * 2.3 + .37).g, texture2D(uNoise, m * vec2(.07, .16) + .6).r, off), 1. - big, .35);
        vec3 pig = diffuseColor.rgb;
        vec3 deep = pig * vec3(.70, .72, .84), pale = pig * vec3(1.24, 1.16, .96);
        ${has(this.kind === 'road', ROAD)}
        diffuseColor.rgb = mix(pig, deep, smoothstep(.51, .58, n1) * .7 * uBrush.z);
        diffuseColor.rgb = mix(diffuseColor.rgb, pale, smoothstep(.53, .60, n2) * .75 * uBrush.z);`}
        ${has(this.sketch, `
        float str = texture2D(uNoise, gl_FragCoord.xy * vec2(.0022, .012) + vec2(uTime * .02, floor(uTime * 5.) * .13)).g;
        if (str < .29 * uSketch) discard;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.72, .86, .80), uSketch * .22);`)}`)
      .replace('#include <opaque_fragment>', `
        ${has(this.shine > 0, `outgoingLight += uBrush.w * smoothstep(.90, .93, dot(normalize(normal), normalize(normalize(vViewPosition) + vec3(-.25, .75, .2)))) * vec3(1., .95, .82);`)}
        { vec3 N_ = normalize(normal), V_ = normalize(vViewPosition), S_ = normalize((viewMatrix * vec4(uSun, 0.)).xyz); float back = max(0., -dot(V_, S_)); // looking into the sun
          ${this.kind === 'water' ? `vec3 H_ = normalize(V_ + S_ + vec3(w1 - .5, 0., w2 - .5) * .5); outgoingLight += uSunC * uSunK * smoothstep(.972, .985, dot(H_, N_)) * smoothstep(.5, .56, w2) * 1.5;` : `
          float rim = smoothstep(.55, .9, 1. - abs(dot(N_, V_))) * smoothstep(-.25, .35, dot(N_, S_)); outgoingLight += uSunC * diffuseColor.rgb * uSunK * rim * (.3 + 1.1 * back);
          ${has(this.sway > 0, 'outgoingLight += uSunC * diffuseColor.rgb * vec3(1.15, 1.1, .5) * uSunK * back * back * 1.3 * smoothstep(.15, -.35, dot(N_, S_));')}`} }
        ${has(this.sketch, 'outgoingLight += uSketch * vec3(.25, .75, .68) * pow(1. - abs(dot(normalize(normal), normalize(vViewPosition))), 2.5) * (.75 + .25 * sin(uTime * 4. + vAt.y * 3.));')}
        #include <opaque_fragment>
        ${has(this.faint, 'gl_FragColor.a = .5;')}`); // the picture reads this as "little ink"
    if (this.flesh) sh.fragmentShader = sh.fragmentShader.replace('#include <gradientmap_pars_fragment>', `
      vec3 getGradientIrradiance(vec3 normal, vec3 lightDirection) { // two soft steps, and blood glowing through between them
        float d = dot(normal, lightDirection) * .5 + .5, lit = .30 + .34 * smoothstep(.34, .52, d) + .36 * smoothstep(.60, .86, d);
        return vec3(lit) + vec3(.16, .015, -.02) * smoothstep(.26, .46, d) * smoothstep(.72, .50, d); }`);
    else if (this.kind !== 'water') sh.fragmentShader = sh.fragmentShader.replace('#include <fog_fragment>', this.landmark ? SIGHT_FOG : FAR_FOG);
    if (this.kind === 'water') sh.fragmentShader = sh.fragmentShader.replace('#include <fog_fragment>', THREE.ShaderChunk.fog_fragment.replaceAll('vFogDepth', '(vFogDepth * .42)'));
  }
}

// Hills in the haze keep a little of their shape until the land runs out.
// A landmark stands out of the haze for a few kilometres.
const SIGHT_FOG = THREE.ShaderChunk.fog_fragment.replace('gl_FragColor.rgb = mix(', 'fogFactor = min(fogFactor, mix(.34, 1., smoothstep(900., 7000., vFogDepth)));\n\tgl_FragColor.rgb = mix(');
const FAR_FOG = THREE.ShaderChunk.fog_fragment.replace('gl_FragColor.rgb = mix(', 'fogFactor = min(fogFactor, mix(.80, 1., smoothstep(600., 1450., vFogDepth)));\n\tgl_FragColor.rgb = mix(');

// Long flat strokes that slide past each other, with pale crests.
const WATER = `
  float w1 = texture2D(uNoise, q * vec2(.006, .021) + vec2(uTime * .0035, uTime * .002)).r;
  float w2 = texture2D(uNoise, q * vec2(.017, .071) - vec2(uTime * .006, uTime * .0015)).g;
  vec3 pig = diffuseColor.rgb;
  diffuseColor.rgb = mix(pig, pig * vec3(.55, .74, .82), smoothstep(.52, .60, w1) * .8);
  diffuseColor.rgb = mix(diffuseColor.rgb, pig * 1.35 + vec3(.05, .09, .07), smoothstep(.57, .62, w2) * .75);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.80, .86, .70), smoothstep(.70, .74, w1 * .5 + w2 * .5) * .8);`;

// Water coming down: long upright strokes, torn at the foot.
const FALL = `
  float along = vAt.x + vAt.z, y = vAt.y + uTime * 7.;
  float f1 = texture2D(uNoise, vec2(along * .16, y * .012)).r, f2 = texture2D(uNoise, vec2(along * .33 + .4, y * .024)).g;
  vec3 pig = diffuseColor.rgb;
  diffuseColor.rgb = mix(pig, pig * vec3(.42, .70, .76), smoothstep(.50, .57, f1) * .85);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1., 1., .96), smoothstep(.54, .60, f2) * .9);`;

// The road's own wear, measured from its middle (uv.x): lines worn smooth by tyres,
// mended patches, cracks and damp spots. Paved surfaces only; others have vRoad 0.
const ROAD = `
  #ifdef USE_MAP
  float mid = abs(vMapUv.x * 2.4 - 2.6), along = vMapUv.y * 2.4;
  float paved = opacity; diffuseColor.a = 1.;
  pig *= 1. + .10 * smoothstep(.45, 0., abs(mid - .95));
  vec2 cell = floor(vec2(along / 7., vMapUv.x * 2.4 / 2.6)); float pick = texture2D(uNoise, (cell + .5) * vec2(.137, .311)).a;
  vec2 in_ = abs(fract(vec2(along / 7., vMapUv.x * 2.4 / 2.6)) - .5);
  pig *= 1. - paved * .16 * step(.86, pick) * step(in_.x, .28) * step(in_.y, .36);
  float ridge = abs(texture2D(uNoise, vAt.xz * .021).g - .5);
  pig *= 1. - paved * .45 * smoothstep(.007, .001, ridge) * step(.52, texture2D(uNoise, vAt.xz * .006).r);
  pig = mix(pig, vec3(.93, .87, .70), paved * .85 * step(abs(mid - 2.36), .055) * smoothstep(.22, .34, n2));
  deep = pig * vec3(.80, .80, .90); pale = pig * vec3(1.13, 1.08, .97);
  #endif`;

// ---- the picture ----
const NOISE = `
  float vn(vec2 p){ return texture2D(uNoise, p / 128.).a; }`;
const QUAD = 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const DEPTH = `uniform sampler2D tDepth; uniform vec2 px, range;
  float metres(float d){ return range.x * range.y / (range.y - d * (range.y - range.x)); }`;

// Each spot takes the colour of its calmest neighbour, which leaves flat dabs with clean edges.
const brush = (dirs) => `varying vec2 u; uniform sampler2D t; ${DEPTH}
  void main(){ float z = metres(texture2D(tDepth, u).r), r = z < 13. ? .8 : 1.45; vec3 acc = vec3(0.); float wt = 0.;
    for (int k = 0; k < ${dirs}; k++) { float a = float(k) * ${(Math.PI * 2 / dirs).toFixed(4)}; vec2 d = vec2(cos(a), sin(a)), p = vec2(-d.y, d.x); vec3 m = vec3(0.), s = vec3(0.);
      for (int i = 0; i <= 3; i++) for (int j = -1; j <= 1; j++) { vec3 c = texture2D(t, u + (d * float(i) + p * float(j) * .35 * float(i)) * r * px).rgb; m += c; s += c * c; }
      m /= 12.; s = abs(s / 12. - m * m); float w = 1. / (1. + pow(900. * (s.r + s.g + s.b), 4.)); acc += m * w; wt += w; }
    gl_FragColor = vec4(acc / wt, texture2D(t, u).a); }`;

// What light does between things, worked out from the picture and its depth: shade in
// corners, haze that glows towards the sun, mist that lies low, clouds passing over.
// It comes before the brush, which turns the rough of it into dabs.
const LIGHT = ({ ao, air }) => `varying vec2 u; uniform sampler2D t, uNoise; uniform vec2 lens; uniform mat4 cam; uniform vec3 sun, sunC, haze; uniform float k, clear, low, time; ${DEPTH}
  vec3 at(vec2 v){ float z = metres(texture2D(tDepth, v).r); return vec3((v * 2. - 1.) * lens, -1.) * z; }
  void main(){ vec4 src = texture2D(t, u); vec3 c = src.rgb, P = at(u); float z = -P.z;
    ${ao ? `if (z < 90.) { vec3 a = at(u + vec2(px.x, 0.)) - P, b = P - at(u - vec2(px.x, 0.)), e = at(u + vec2(0., px.y)) - P, f = P - at(u - vec2(0., px.y));
      vec3 n = normalize(cross(abs(a.z) < abs(b.z) ? a : b, abs(e.z) < abs(f.z) ? e : f)); float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.2832, sum = 0.;
      for (int i = 0; i < ${ao}; i++) { float s = (float(i) + .5) / ${ao}., wide = mod(float(i), 2.) < .5 ? .45 : 2.2, an = turn + float(i) * 2.39996; vec2 o = vec2(cos(an), sin(an)) * sqrt(s) * wide / (z * lens); o *= min(1., .16 / length(o));
        vec3 d = at(u + o) - P; float dd = dot(d, d); sum += max(0., dot(d, n) - .012 * z - .03 * wide) / (sqrt(dd) + .02) * smoothstep(wide * 2.2, wide * .6, sqrt(dd)); }
      float shut = clamp(sum / ${ao}. * 4.5, 0., 1.) * smoothstep(90., 45., z); c *= mix(vec3(1.), vec3(.40, .34, .52), shut); }` : ''}
    ${air ? `vec3 ray = normalize(mat3(cam) * P), W = (cam * vec4(P, 1.)).xyz; float sky = step(5000., z), into = max(0., dot(ray, sun)), thick = 1. - exp(-z / 420.);
    ${air > 1 ? `if (sky < .5) { float cl = texture2D(uNoise, W.xz * .00115 + vec2(time * .0011, time * .0004)).r; c *= mix(vec3(1.), vec3(.50, .56, .80), smoothstep(.49, .56, cl) * clear * smoothstep(1100., 400., z)); }
    float lie = (1. - exp(-max(0., z - 25.) / 260.)) * exp(-max(0., W.y - low) / 9.) * (1. - sky); c = mix(c, haze * 1.04, lie * mix(.6, .25, clear) * k);` : ''}
    c += sunC * k * (pow(into, 4.) * thick * .26 + pow(into, 28.) * .26) * mix(1., .5, sky);` : ''}
    gl_FragColor = vec4(max(c, 0.), src.a); }`;

// Glow at a quarter of the size: what is brighter than paper, and the open sky round the
// sun (kept apart in alpha), blurred; then the sky's part drawn out from the sun in beams.
const BRIGHT = `varying vec2 u; uniform sampler2D t; uniform vec3 at; ${DEPTH}
  void main(){ vec3 c = vec3(0.); float s = 0.; for (int i = 0; i < 4; i++) { vec2 v = u + (vec2(mod(float(i), 2.), floor(float(i) / 2.)) - .5) * 2. * px; vec3 q = texture2D(t, v).rgb; c += min(q * smoothstep(.85, 1.5, max(q.r, max(q.g, q.b))), 3.); s += step(.99999, texture2D(tDepth, v).r); }
    vec2 d = (u - at.xy) * vec2(px.y / px.x, 1.); gl_FragColor = vec4(c / 4., s / 4. * exp(-dot(d, d) * 5.)); }`;
const BLUR = `varying vec2 u; uniform sampler2D t; uniform vec2 go;
  void main(){ vec4 c = texture2D(t, u) * .2; for (int i = 1; i < 6; i++) { float w = .16 * exp(-float(i * i) / 9.) * 1.25; c += (texture2D(t, u + go * float(i) * 1.6) + texture2D(t, u - go * float(i) * 1.6)) * w; } gl_FragColor = c; }`;
const BEAMS = `varying vec2 u; uniform sampler2D t, sky; uniform vec3 at, sunC; uniform float n;
  void main(){ vec3 c = texture2D(t, u).rgb; float s = 0., w = 1., all = 0.; vec2 v = u, go = (at.xy - u) / n * .9; for (float i = 0.; i < 48.; i++) { if (i >= n) break; v += go; s += texture2D(sky, v).a * w; all += w; w *= 1. - 1.6 / n; }
    gl_FragColor = vec4(c + sunC * s / all * at.z, 1.); }`;

// Ink follows breaks in depth. A flat surface is a straight line in raw depth, so
// its second difference is zero: only outlines and creases are left.
const FINISH = `varying vec2 u; uniform sampler2D t, uNoise; uniform vec3 ink, warm; uniform sampler2D tGlow; uniform float far, sat, line, eye, pen, tone, glow; ${DEPTH} ${NOISE}
  float bend(vec2 v, vec2 o, float d){ return texture2D(tDepth, v + o).r + texture2D(tDepth, v - o).r - 2. * d; }
  void main(){ vec2 sc = u / px / line; vec2 v = u + (vec2(vn(sc * .035), vn(sc * .035 + 50.)) - .5) * 1.8 * px * line;
    v = (floor(v / px) + .5) * px; // whole pixels only: depth read between them draws lines on flat ground
    vec4 src = texture2D(t, u); vec3 c = (src.rgb + texture2D(tGlow, u).rgb * glow) * eye; float d = texture2D(tDepth, v).r, z = metres(d), w = max(1., floor(line * (z < 25. ? 1. : .75) + .5)), h = max(1., floor(w * .7 + .5));
    float k = max(max(abs(bend(v, vec2(px.x, 0.) * w, d)), abs(bend(v, vec2(0., px.y) * w, d))), .8 * max(abs(bend(v, px * h, d)), abs(bend(v, vec2(px.x, -px.y) * h, d))));
    float gap = k * z * (range.y - range.x) / (range.x * range.y); // as a share of the distance
    float e = max(smoothstep(.012, .05, gap) * (1. - smoothstep(far * .35, far * 1.6, z)), .55 * smoothstep(.0035, .009, gap) * (1. - smoothstep(8., 30., z)));
    float a = min(min(texture2D(t, u + px).a, texture2D(t, u - px).a), min(texture2D(t, u + vec2(px.x, -px.y)).a, texture2D(t, u + vec2(-px.x, px.y)).a));
    if (a > .3) e *= mix(.22, 1., smoothstep(.55, .95, a));
    e *= mix(.6, 1., vn(sc * .05 + 7.));
    c = mix(c, ink, min(1., e * pen)) * warm;
    float lum = dot(c, vec3(.3, .59, .11)); c += tone * (vec3(.035, .012, -.035) * smoothstep(.25, .9, lum) + vec3(-.006, .004, .020) * smoothstep(.28, .0, lum)); // light leans to gold, shade to blue
    c = max(vec3(0.), mix(vec3(dot(c, vec3(.3, .59, .11))), c, sat));
    c = mix(c, .82 + (1. - exp(-(c - .82) * 2.2)) * .18, step(.82, c));
    c = pow(c, vec3(1. / 2.2));
    float grain = texture2D(uNoise, sc * .013).b - .5, speck = texture2D(uNoise, sc / 256.).a - .5;
    c += grain * .022 + speck * .045;
    vec2 b = abs(u - .5) * 2.; c *= 1. - .11 * pow(length(b * .75), 3.);
    a = max(smoothstep(0., .5, src.a), e); gl_FragColor = vec4(c * a, a); }`;

export class Picture {
  // look: { ink, warm: [r, g, b], sat, far: metres to which outlines reach }
  constructor(renderer, quality, look = {}) {
    this.renderer = renderer; this.q = quality;
    const gl = renderer.extensions;
    const type = gl.has('EXT_color_buffer_float') || gl.has('EXT_color_buffer_half_float') ? THREE.HalfFloatType : THREE.UnsignedByteType;
    const sheet = () => new THREE.WebGLRenderTarget(4, 4, { type, depthBuffer: false });
    this.view = new THREE.WebGLRenderTarget(4, 4, { type, samples: quality.samples, depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) });
    this.px = { value: new THREE.Vector2() }; this.range = { value: new THREE.Vector2(0.1, 6000) };
    const shared = { tDepth: { value: this.view.depthTexture }, px: this.px, range: this.range }, sun = paintSun, now = (v) => ({ value: v });
    const pass = (fragmentShader, uniforms) => new THREE.ShaderMaterial({ vertexShader: QUAD, fragmentShader, uniforms: { ...shared, ...uniforms }, depthTest: false, depthWrite: false, blending: THREE.NoBlending });
    let last = this.view; this.sheets = []; this.small = []; this.passes = [];
    const then = (fragment, uniforms) => { const m = pass(fragment, { t: now(last.texture), ...uniforms }); last = sheet(); this.sheets.push(last); this.passes.push([m, last]); return m; };
    if (quality.ao || quality.air) this.light = then(LIGHT(quality), { uNoise: now(noiseTexture()), lens: now(new THREE.Vector2()), cam: now(new THREE.Matrix4()), sun: sun.dir, sunC: sun.colour, haze: sun.haze, k: sun.k, clear: sun.clear, low: sun.low, time: paintTime });
    if (quality.brush) then(brush(quality.brush), {});
    const painted = last;
    if (quality.glow) {
      const [a, b, c] = this.small = [sheet(), sheet(), sheet()], at = this.sunAt = now(new THREE.Vector3()); this.go = [now(new THREE.Vector2()), now(new THREE.Vector2())];
      this.passes.push([pass(BRIGHT, { t: now(painted.texture), at }), a], [pass(BLUR, { t: now(a.texture), go: this.go[0] }), b], [pass(BLUR, { t: now(b.texture), go: this.go[1] }), c]);
      if (quality.glow > 1) this.passes.push([pass(BEAMS, { t: now(c.texture), sky: now(c.texture), at, sunC: sun.colour, n: now(quality.glow > 2 ? 40 : 22) }), a]);
    }
    this.finish = pass(FINISH, {
      t: now(painted.texture), uNoise: now(noiseTexture()), tGlow: now(!quality.glow ? noiseTexture() : this.small[quality.glow > 1 ? 0 : 2].texture), glow: now(quality.glow ? 0.55 : 0),
      ink: now(new THREE.Color(look.ink ?? 0x1c2b45)), warm: now(new THREE.Vector3(...(look.warm || [1.03, 1, 0.95]))), pen: now(quality.lines ?? 0.9), tone: now(quality.tone ?? 1),
      far: now(look.far ?? 110), sat: now(look.sat ?? quality.sat ?? 1.13), line: now(1), eye: now(1),
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false;
    this.flat = new THREE.Scene(); this.flat.add(this.quad);
    this.eye = new THREE.Camera();
  }

  setSize() {
    const s = this.renderer.getDrawingBufferSize(new THREE.Vector2()), w = Math.max(1, s.x >> 2), h = Math.max(1, s.y >> 2);
    this.view.setSize(s.x, s.y); for (const x of this.sheets) x.setSize(s.x, s.y); for (const x of this.small) x.setSize(w, h);
    this.px.value.set(1 / s.x, 1 / s.y); this.go?.[0].value.set(1 / w, 0); this.go?.[1].value.set(0, 1 / h);
    this.finish.uniforms.line.value = Math.max(1, s.y / 850); // the same pen on any screen
  }

  _pass(material, to) { this.quad.material = material; this.renderer.setRenderTarget(to); this.renderer.render(this.flat, this.eye); }

  render(scene, camera) {
    this.range.value.set(camera.near, camera.far);
    this.renderer.setRenderTarget(this.view); this.renderer.render(scene, camera);
    if (this.light) { const f = Math.tan((camera.fov * Math.PI) / 360) / (camera.zoom || 1); this.light.uniforms.lens.value.set(f * camera.aspect, f); this.light.uniforms.cam.value.copy(camera.matrixWorld); }
    if (this.sunAt) { // where the sun stands in the picture, and how strong its beams are
      const d = paintSun.dir.value, v = this.sunAt.value.copy(camera.position).addScaledVector(d, 1000), ahead = camera.getWorldDirection(new THREE.Vector3()).dot(d); v.project(camera);
      v.set(v.x / 2 + 0.5, v.y / 2 + 0.5, ahead > 0 ? paintSun.clear.value * Math.min(1, ahead * 2) * Math.max(0, 1 - Math.max(0, Math.hypot(v.x, v.y) - 1) * 0.8) * 0.9 : 0);
    }
    const shadows = this.renderer.shadowMap.autoUpdate; this.renderer.shadowMap.autoUpdate = false;
    for (const [m, to] of this.passes) this._pass(m, to);
    this._pass(this.finish, null);
    this.renderer.shadowMap.autoUpdate = shadows;
  }

  dispose() {
    this.view.depthTexture.dispose(); this.view.dispose(); for (const x of [...this.sheets, ...this.small]) x.dispose(); for (const [m] of this.passes) m.dispose(); this.finish.dispose(); this.quad.geometry.dispose();
  }
}

// A picture drawn by code. Tests run without a page, so there it is just absent.
export function canvasTexture(w, h, draw) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d'); if (x) draw(x, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
