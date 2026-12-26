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

// Extra options on top of a toon material:
//   size    metres per brush patch       amount  how far the pigments differ (0 to 1)
//   stretch [x, y] pulls strokes long    local   strokes stick to the object (for things that move)
//   sway    how much it bends with height     shine   a hard highlight, for metal and lacquer
//   far     { value } where it grows in  kind    'road' or 'water'
//   faint   barely inked, for grass and pebbles
//   sketch   { value } shared by a practice rider: 1 = unfinished sketch
export class PaintMaterial extends THREE.MeshToonMaterial {
  constructor(opts = {}) {
    super();
    this.gradientMap = ramp;
    this.flatShading = false;
    Object.assign(this, { size: 1.4, amount: 1, stretch: [1, 1], local: false, sway: 0, shine: 0, kind: '', sketch: null, far: paintFar, faint: false });
    this.setValues(opts);
  }

  copy(m) {
    super.copy(m);
    for (const k of ['flatShading', 'size', 'amount', 'stretch', 'local', 'sway', 'shine', 'kind', 'sketch', 'far', 'faint']) this[k] = m[k];
    return this;
  }

  customProgramCacheKey() { return ['paint', this.local, this.sway > 0, this.shine > 0, this.kind, !!this.sketch, this.faint].join(); }

  onBeforeCompile(sh) {
    Object.assign(sh.uniforms, {
      uNoise: { value: noiseTexture() }, uTime: paintTime, uFar: this.far,
      uBrush: { value: new THREE.Vector4(this.stretch[0] / this.size / 4, this.stretch[1] / this.size / 4, this.amount, this.shine) },
      uSway: { value: this.sway }, uSketch: this.sketch || { value: 0 },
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
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vAt; varying vec3 vUpN; uniform sampler2D uNoise; uniform vec4 uBrush; uniform float uTime, uSketch;`)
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
        ${has(this.sketch, 'outgoingLight += uSketch * vec3(.25, .75, .68) * pow(1. - abs(dot(normalize(normal), normalize(vViewPosition))), 2.5) * (.75 + .25 * sin(uTime * 4. + vAt.y * 3.));')}
        #include <opaque_fragment>
        ${has(this.faint, 'gl_FragColor.a = .5;')}`); // the picture reads this as "little ink"
    if (this.kind === 'water') sh.fragmentShader = sh.fragmentShader.replace('#include <fog_fragment>', THREE.ShaderChunk.fog_fragment.replaceAll('vFogDepth', '(vFogDepth * .42)'));
  }
}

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

// Ink follows breaks in depth. A flat surface is a straight line in raw depth, so
// its second difference is zero: only outlines and creases are left.
const FINISH = `varying vec2 u; uniform sampler2D t, uNoise; uniform vec3 ink, warm; uniform float far, sat, line, eye; ${DEPTH} ${NOISE}
  float bend(vec2 v, vec2 o, float d){ return texture2D(tDepth, v + o).r + texture2D(tDepth, v - o).r - 2. * d; }
  void main(){ vec2 sc = u / px / line; vec2 v = u + (vec2(vn(sc * .035), vn(sc * .035 + 50.)) - .5) * 1.8 * px * line;
    v = (floor(v / px) + .5) * px; // whole pixels only: depth read between them draws lines on flat ground
    vec4 src = texture2D(t, u); vec3 c = src.rgb * eye; float d = texture2D(tDepth, v).r, z = metres(d), w = max(1., floor(line * (z < 25. ? 1. : .75) + .5)), h = max(1., floor(w * .7 + .5));
    float k = max(max(abs(bend(v, vec2(px.x, 0.) * w, d)), abs(bend(v, vec2(0., px.y) * w, d))), .8 * max(abs(bend(v, px * h, d)), abs(bend(v, vec2(px.x, -px.y) * h, d))));
    float gap = k * z * (range.y - range.x) / (range.x * range.y); // as a share of the distance
    float e = max(smoothstep(.012, .05, gap) * (1. - smoothstep(far * .35, far * 1.6, z)), .55 * smoothstep(.0035, .009, gap) * (1. - smoothstep(8., 30., z)));
    float a = min(min(texture2D(t, u + px).a, texture2D(t, u - px).a), min(texture2D(t, u + vec2(px.x, -px.y)).a, texture2D(t, u + vec2(-px.x, px.y)).a));
    if (a > .3) e *= mix(.22, 1., smoothstep(.55, .95, a));
    e *= mix(.6, 1., vn(sc * .05 + 7.));
    c = mix(c, ink, e * .9) * warm;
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
    this.renderer = renderer;
    const gl = renderer.extensions;
    const type = gl.has('EXT_color_buffer_float') || gl.has('EXT_color_buffer_half_float') ? THREE.HalfFloatType : THREE.UnsignedByteType;
    this.view = new THREE.WebGLRenderTarget(4, 4, { type, samples: quality.samples, depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) });
    this.px = { value: new THREE.Vector2() }; this.range = { value: new THREE.Vector2(0.1, 6000) };
    const shared = { tDepth: { value: this.view.depthTexture }, px: this.px, range: this.range };
    const pass = (fragmentShader, uniforms) => new THREE.ShaderMaterial({ vertexShader: QUAD, fragmentShader, uniforms: { ...shared, ...uniforms }, depthTest: false, depthWrite: false, blending: THREE.NoBlending });
    if (quality.brush) {
      this.dabs = new THREE.WebGLRenderTarget(4, 4, { type, depthBuffer: false });
      this.brush = pass(brush(quality.brush), { t: { value: this.view.texture } });
    }
    this.finish = pass(FINISH, {
      t: { value: (this.dabs || this.view).texture }, uNoise: { value: noiseTexture() },
      ink: { value: new THREE.Color(look.ink ?? 0x1c2b45) }, warm: { value: new THREE.Vector3(...(look.warm || [1.03, 1, 0.95])) },
      far: { value: look.far ?? 110 }, sat: { value: look.sat ?? 1.13 }, line: { value: 1 }, eye: { value: 1 },
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false;
    this.flat = new THREE.Scene(); this.flat.add(this.quad);
    this.eye = new THREE.Camera();
  }

  setSize() {
    const s = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.view.setSize(s.x, s.y); this.dabs?.setSize(s.x, s.y);
    this.px.value.set(1 / s.x, 1 / s.y);
    this.finish.uniforms.line.value = Math.max(1, s.y / 850); // the same pen on any screen
  }

  _pass(material, to) { this.quad.material = material; this.renderer.setRenderTarget(to); this.renderer.render(this.flat, this.eye); }

  render(scene, camera) {
    this.range.value.set(camera.near, camera.far);
    this.renderer.setRenderTarget(this.view); this.renderer.render(scene, camera);
    const shadows = this.renderer.shadowMap.autoUpdate; this.renderer.shadowMap.autoUpdate = false;
    if (this.brush) this._pass(this.brush, this.dabs);
    this._pass(this.finish, null);
    this.renderer.shadowMap.autoUpdate = shadows;
  }

  dispose() {
    this.view.depthTexture.dispose(); this.view.dispose(); this.dabs?.dispose(); this.brush?.dispose(); this.finish.dispose(); this.quad.geometry.dispose();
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
