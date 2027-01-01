// The 3D world. Builds a road ribbon + rolling terrain from the route profile, a
// painted sky, water where there is a coast, and the scenery around the rider;
// places the rider and drives the camera. Every surface is a PaintMaterial and
// every frame goes through Picture, which paints and inks it (paint.js).

import * as THREE from 'three';
import { cityNow, dress, wholeProfile } from '../routes/city.js';
import { buildCity } from './cityWorld.js';
import { profileAt, ahead } from '../routes/virtualRoute.js';
import { SURFACES, DEFAULT_SURFACE } from '../physics/surfaces.js';
import { BIOMES } from '../routes/biomes.js';
import { SKYBOXES, DEFAULT_SKYBOX } from '../routes/skyboxes.js';
import { Companions } from './creatures.js';
import { buildIsland, moodOf, sites } from './island.js';
import { HILLS, aurora, landColour } from './isles.js';
import { LIFT, buildStructures, builtRuns, covered, lightAt, mouthPatches, roomAt } from './structures.js';
import { buildAvatar } from './avatar.js';
import { Peloton } from './peloton.js';
import { buildArtifacts, buildLandmarks } from './artifacts.js';
import { CameraRig, MIX, viewsFor } from './cameras.js';
import { courseType } from '../routes/course.js';
import { getState } from '../state.js';
import { resolveQuality } from './quality.js';
import { applyAnisotropy, maxAnisotropyFor } from './gfx.js';
import { PaintMaterial, Picture, canvasTexture, paintFar, paintNear, paintSun, paintTime } from './paint.js';
import { brightness, buildSky } from './sky.js';
import { surfaceTexture, gridTexture } from './textures.js';
import { buildGround } from './terrain.js';

const ROAD_HALF = 2.6;        // metres each side of centreline
const TEX_M = 2.4;            // metres per road-texture tile
const GRID_M = 9;             // metres per square of the neon grid
const SEE = 1600;             // ground further off than this is lost in the haze
const PAINTED_ROAD = new THREE.Color(0x9d9298);
const PAVED = new Set(['smooth-asphalt', 'asphalt', 'chipseal', 'concrete']);

export class WorldScene {
  constructor(container) {
    this.container = container;
    this.q = resolveQuality(getState().settings);
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.q.pixelRatioCap));
    this.renderer.setSize(container.clientWidth, container.clientHeight, false);
    this.renderer.shadowMap.enabled = this.q.shadows !== false;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);
    this.picture = null;
    this.still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    this._pace = { at: 0, sum: 0, n: 0 };

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(70, container.clientWidth / container.clientHeight, 0.1, 6000);
    const cam = getState().settings.camera || {};
    this.rig = new CameraRig({ mix: cam.mix || MIX, every: cam.every || 12, calm: !!cam.calm || !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches });
    this.rig.setMode(cam.view || 'chase');
    this.clock = new THREE.Clock();

    this._dynamic = [];   // per-frame animated specials
    this.forceHideAvatar = false; // preview mode hides the rider entirely
    this.sun = null;
    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);
  }

  setHideAvatar(v) { this.forceHideAvatar = !!v; }

  // view = { rider, bike, player, decals, skyboxDef }
  build(profile, route, view) {
    this.dispose(false);
    this.view = view; this.route = route; // to build it again under another sky
    this.profile = profile; this.round = courseType(route) === 'loop';
    this.scene = new THREE.Scene();
    this._dynamic = [];

    const sky = view.skyboxDef || SKYBOXES[route.skybox] || SKYBOXES[DEFAULT_SKYBOX];
    this.city = route.city && cityNow(route.city); const biome = this._mainBiome(profile);
    this.sky = buildSky(sky, { far: biome.far || 'hills', land: biome.ground, detail: this.q.sky });
    this.scene.add(this.sky.group);
    this.renderer.setClearColor(this.sky.low);
    this._buildLights(sky);
    this.scene.fog = new THREE.FogExp2(this.sky.low, this._biomeFogDensity(profile));
    paintFar.value = this.q.reach; paintNear.value = this.q.cover;

    // The road is drawn on past both ends, so it does not stop at your back wheel.
    const drawn = this.round ? profile : { ...profile, points: leadInOut(profile.points) };
    const city = this.city, whole = city?.made ? wholeProfile(city) : profile; if (city?.made && !profile.rev) { dress(profile.points, city); profile.sights = sightsOn(profile, city); }
    const spot = city?.made && sites(city); if (spot) whole.clear = spot.clear;
    this.runs = builtRuns(profile); this.rev = profile.rev; this.allRuns = city?.made ? builtRuns(whole) : this.runs; this.sense = { inside: 0, fall: 0, toGap: Infinity }; this._eye = 0;
    this.tiles = null; this.water = null; this.island = null; this.mood = null;
    if (city?.made) { this._buildTerrain(whole, city); this._buildRoad(whole); this.props = buildArtifacts(this.scene, whole, this.ground, this.q); }
    else if (city) { this.props = buildCity(this.scene, city, this.q); this.ground = this.props.ground; }
    else { this._buildTerrain(drawn); this._buildRoad(drawn); this.props = buildArtifacts(this.scene, profile, this.ground, this.q); }
    if (route.course !== 'free') this.scene.add(startBanner(profile, route.name));
    this.built = buildStructures(whole, this.ground, this.allRuns); this.scene.add(this.built.group);
    if (city?.made) { this.island = buildIsland(this.scene, city, whole, this.ground, this.allRuns, spot, this.landColour); this.scene.add(this.island.group); }
    if (profile.landmarks?.length) this.scene.add(buildLandmarks(profile, this.ground));

    this.sketch = { value: 0 };
    this.avatar = buildAvatar({ rider: view.rider, bike: view.bike, player: view.player, decals: view.decals || [], sketch: this.sketch });
    this.scene.add(this.avatar.group);
    this.tall = Math.max(1, new THREE.Box3().setFromObject(this.avatar.group).max.y / 1.85);
    this.trail = looseStrokes(); this.avatar.group.add(this.trail);
    this.others = null; this.thin = 1; // thin: the share of the other riders this device can keep up with
    this.company = new Companions(this.scene, { ground: this.ground, things: this.props.things, often: getState().settings.company, city: !!city && !city.made, road: ROAD_HALF }); this.met = null;

    this._buildSkySpecials(sky);
    this._buildWeather(sky);
    this.lamp = null;
    this._buildLamp(sky);

    // Sharpen every texture in the freshly-built scene.
    applyAnisotropy(this.scene, maxAnisotropyFor(this.renderer, this.q));

    const night = brightness(sky.bottom) < 0.12, cool = night || sky.weather;
    this.picture = new Picture(this.renderer, this.q, { ink: night ? 0x050a18 : 0x1c2b45, warm: cool ? [0.99, 1, 1.01] : [1.03, 1, 0.95] });
    this.picture.setSize();
  }

  // The biome with the most road sets the horizon.
  _mainBiome(profile) {
    if (this.city?.made) return { ...BIOMES.coastal, far: 'none' };
    if (this.route.city) return BIOMES.urban;
    const metres = new Map();
    for (const seg of profile.segments) metres.set(seg.biome, (metres.get(seg.biome) || 0) + (seg.length || 0));
    return BIOMES[[...metres].sort((a, b) => b[1] - a[1])[0]?.[0]] || BIOMES.mojave;
  }
  _biomeFogDensity(profile) {
    const b = this.city?.made ? BIOMES.coastal : BIOMES[profile.points[0]?.biomeId] || BIOMES.mojave;
    return b.fogDensity * (this.city?.raw.real ? 0.42 : 0.95); // mountains are to be seen
  }

  // Sun in steps, and coloured shade: the sky's tint from above, a warm mauve
  // from below, so nothing in shadow goes grey or black.
  _buildLights(sky) {
    const light = brightness(sky.bottom), dim = Math.min(1, 0.6 + light * 1.2);
    const above = new THREE.Color(sky.bottom); above.multiplyScalar(1 / Math.max(above.r, above.g, above.b, 0.01)).lerp(new THREE.Color(0xffffff), 0.35).multiplyScalar(dim);
    this.shade = new THREE.HemisphereLight(above, new THREE.Color(0x8c6a96).multiplyScalar(dim), 0.9 + (sky.ambientIntensity ?? 0.6) * 1.0); this.scene.add(this.shade);
    const sun = new THREE.DirectionalLight(sky.sun, (sky.sunIntensity ?? 1.0) * 3.1);
    this._sunDir = new THREE.Vector3(...(sky.sunPos || [0.5, 0.8, 0.2])).normalize();
    sun.castShadow = true;
    sun.shadow.mapSize.set(this.q.shadowMapSize, this.q.shadowMapSize);
    // Tight ortho frustum that we keep centred on the rider each frame, so we
    // get crisp contact shadows without trying to shadow the whole route.
    const d = this.q.shadowReach;
    sun.shadow.camera.left = -d; sun.shadow.camera.right = d;
    sun.shadow.camera.top = d; sun.shadow.camera.bottom = -d;
    sun.shadow.camera.near = 1; sun.shadow.camera.far = 320;
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.05;
    this.scene.add(sun);
    this.scene.add(sun.target);
    const clear = light > 0.12 && !sky.weather; // bare sunlight: no beams or cloud shadows at night or in rain
    paintSun.dir.value.copy(this._sunDir); paintSun.colour.value.set(sky.sun).multiplyScalar((sky.sunIntensity ?? 1) * (clear ? 1 : 0.3)); paintSun.haze.value.copy(this.sky.low); this._clear = clear && !['gridSun', 'eye'].includes(sky.special) ? 1 : 0;
    this.sun = sun; this._bright = [sun.intensity, this.shade.intensity];
  }

  // Shadows cover the road ahead rather than a circle round the rider. The light
  // moves in whole shadow dots, or their edges would crawl.
  _moveSun(st, heading) {
    const d = this.q.shadowReach, dot = (d * 2) / this.q.shadowMapSize * 8, snap = (v) => Math.round(v / dot) * dot;
    const x = snap(st.x + Math.cos(heading) * d * 0.6), z = snap(st.z + Math.sin(heading) * d * 0.6), y = snap(st.y);
    this.sun.position.set(x, y, z).addScaledVector(this._sunDir, 160);
    this.sun.target.position.set(x, y, z);
  }

  _buildRoad(profile) {
    const pts = profile.points;
    const n = pts.length;
    const positions = new Float32Array(n * 2 * 3);
    const colors = new Float32Array(n * 2 * 3);
    const uvs = new Float32Array(n * 2 * 2);
    const tmp = new THREE.Color();
    // One texture tile every TEX_M metres, in both directions, so the grain is
    // the same physical size across the road as it is along it.
    const uRight = (ROAD_HALF * 2) / TEX_M;
    for (let i = 0; i < n; i++) {
      const p = pts[i];
      const latX = -Math.sin(p.heading), latZ = Math.cos(p.heading);
      const lx = p.x + latX * ROAD_HALF, lz = p.z + latZ * ROAD_HALF;
      const rx = p.x - latX * ROAD_HALF, rz = p.z - latZ * ROAD_HALF;
      const y = p.y + 0.06;
      positions.set([lx, y, lz, rx, y, rz], i * 6);
      const v = p.s / TEX_M;
      uvs.set([0, v, uRight, v], i * 4);
      const surf = SURFACES[p.surfaceId] || SURFACES[DEFAULT_SURFACE];
      tmp.set(surf.color); if (PAVED.has(p.surfaceId)) tmp.lerp(PAINTED_ROAD, 0.6); else if (p.surfaceId === 'cobbles') tmp.lerp(PAINTED_ROAD, 0.75);
      // subtle per-vertex dither for the rough look
      const lit = p.built && lightAt(this.allRuns, p.s); if (lit) { tmp.r *= lit[0]; tmp.g *= lit[1]; tmp.b *= lit[2]; }
      const d = 1 + (Math.random() - 0.5) * surf.rough * 0.4;
      colors.set([tmp.r * d, tmp.g * d, tmp.b * d, tmp.r * d, tmp.g * d, tmp.b * d], i * 6);
    }
    const idx = [];
    for (let i = 0; i < n - 1; i++) {
      const a = i * 2, b = i * 2 + 1, c = (i + 1) * 2, dd = (i + 1) * 2 + 1;
      if (pts[i + 1].gap) idx.push(a, a, a, a, a, a); else idx.push(a, c, b, b, c, dd); // no road through a doorway
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();

    // Cobbles have to actually look like cobbles, so each run of a surface gets
    // its own draw group + material rather than one texture tinted per-vertex.
    // Runs are contiguous, so a typical route is a handful of groups.
    const mats = [];
    const matIndex = new Map();
    const materialFor = (surfaceId) => {
      if (matIndex.has(surfaceId)) return matIndex.get(surfaceId);
      const surf = SURFACES[surfaceId] || SURFACES[DEFAULT_SURFACE];
      const mat = new PaintMaterial({ map: surfaceTexture(surfaceId), vertexColors: true, kind: 'road', size: 2.6, stretch: [1, 1], amount: 0.8 });
      mat.opacity = PAVED.has(surfaceId) ? 1 : 0; // paint.js reads this as "paved"
      mats.push(mat);
      matIndex.set(surfaceId, mats.length - 1);
      return mats.length - 1;
    };
    let runStart = 0;
    for (let i = 0; i < n - 1; i++) {
      const here = pts[i].surfaceId;
      const next = i + 1 < n - 1 ? pts[i + 1].surfaceId : null;
      if (next !== here) {
        geo.addGroup(runStart * 6, (i - runStart + 1) * 6, materialFor(here));
        runStart = i + 1;
      }
    }

    const mesh = new THREE.Mesh(geo, mats);
    mesh.receiveShadow = true;
    this.scene.add(mesh);
    this._buildCenterLine(profile);
  }

  _buildCenterLine(profile) {
    const pts = profile.points;
    const n = pts.length;
    const positions = [];
    const idx = [];
    const W = 0.055;
    let v = 0;
    for (let i = 0; i < n; i++) {
      const p = pts[i];
      const latX = -Math.sin(p.heading), latZ = Math.cos(p.heading);
      const y = p.y + 0.09;
      positions.push(p.x + latX * W, y, p.z + latZ * W, p.x - latX * W, y, p.z - latZ * W);
      if (i < n - 1 && (i % 4 < 2) && !pts[i + 1].gap && !p.meets && PAVED.has(p.surfaceId)) { // dashes
        const a = v, b = v + 1, c = v + 2, d = v + 3;
        idx.push(a, c, b, b, c, d);
      }
      v += 2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(idx); geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, new PaintMaterial({ color: 0xf3e0a8, size: 0.6 }));
    this.scene.add(mesh);
  }

  // Ground tiles (terrain.js) and the verge that ties the road to them.
  _buildTerrain(profile, city = null) {
    const pts = profile.points; if (city) crossings(pts);
    const biomeOf = (p) => BIOMES[p.biomeId] || BIOMES.mojave;
    const colours = new Map();
    const pair = (p) => {
      const b = biomeOf(p);
      if (!colours.has(b)) colours.set(b, [new THREE.Color(b.groundLow), new THREE.Color(b.ground)]);
      return colours.get(b);
    };
    const mat = new PaintMaterial({ vertexColors: true, size: 5 });
    // Neon worlds: glowing lines painted on the ground, so they follow the hills.
    if (pts.some((p) => biomeOf(p).grid)) { mat.emissive.set(0xffffff); mat.emissiveMap = gridTexture(); }
    const paving = new THREE.Color(0xcbb99c), sand = new THREE.Color(0xe6d3a0), snow = new THREE.Color(0xf0ece2);
    const add = (positions, points, index, paved = null) => {
      const n = points.length, uv = new Float32Array(n * 2), col = new Float32Array(n * 3), c = new THREE.Color();
      for (let i = 0; i < n; i++) {
        const x = positions[i * 3], z = positions[i * 3 + 2], [low, high] = pair(pts[points[i]]);
        uv[i * 2] = x / GRID_M; uv[i * 2 + 1] = z / GRID_M;
        (paved?.(i) ? paving : this.landColour ? this.landColour(x, z, positions[i * 3 + 1]) : city && positions[i * 3 + 1] < 2.4 && positions[i * 3 + 1] > -6 ? sand : city && positions[i * 3 + 1] > 560 ? snow : c.lerpColors(low, high, 0.5 + this.ground.roll(x, z) * 0.5)).toArray(col, i * 3);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      geo.setIndex(index); geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.receiveShadow = true;
      this.scene.add(mesh);
      return mesh;
    };
    const wet = pts.some((p) => biomeOf(p).water) ? (p) => !!biomeOf(p).water : null;
    const mouths = this.allRuns.filter(covered).flatMap((r) => [[r.from, 0], [r.to, Math.PI]].map(([s, turn]) => { const st = profileAt(profile, s), { half, top } = roomAt([r], s); return { x: st.x, y: st.y, z: st.z, heading: st.heading + turn, half, top }; }));
    this.ground = buildGround(pts, (p) => (biomeOf(p).grid || biomeOf(p).level ? 0 : city?.raw.real ? HILLS : 1), city ? null : wet, { lift: LIFT, mouths, ...(city?.raw.real ? { reach: 420 } : {}), ...(city ? { base: city.dem, dig: (x, z, y, d) => { const h = city.dem(x, z), k = Math.max(Math.min(1, Math.max(0, (h - 1) / 14)), 1 - Math.min(1, Math.max(0, (d - 24) / 36))); return h + (y - h) * k; } } : {}) });
    this.groundAt = city?.raw.real ? (x, z) => this.ground.heightAt(x, z) ?? city.dem(x, z) : this.ground.heightAt;
    if (city) this.ground.sea = { level: 0, side: 0 }; this.landColour = city ? landColour(city, this.ground.roll) : null;
    this.tiles = this.ground.tiles.map((t) => { const m = add(t.positions, t.points, t.index); m.geometry.computeBoundingSphere(); return m; });
    joinNormals(this.tiles);
    for (const { rows, s, flip } of mouthPatches(profile, this.allRuns, this.ground.heightAt)) {
      const w = rows[0].length, n = Math.max(0, pts.findIndex((p) => p.s >= s)), index = [];
      rows.forEach((row, i) => row.forEach((_, k) => { if (!i || !k) return; const a = i * w + k, q = [a - w - 1, a - w, a - 1, a - 1, a - w, a]; index.push(...(flip ? q.reverse() : q)); }));
      add(rows.flat(2), rows.flat().map(() => n), index);
    }
    this.water = null;
    if (this.ground.sea) {
      const sheet = city ? seaRound(profile, this.allRuns) : new THREE.CircleGeometry(3000, 48); sheet.rotateX(-Math.PI / 2);
      this.water = new THREE.Mesh(sheet, new PaintMaterial({ color: 0x1f9e97, kind: 'water' }));
      this.water.position.y = this.ground.sea.level; this.scene.add(this.water);
    }
    if (city) this.scene.add(squares(city, this.ground));

    // The ground lies a little below the road; a shoulder slopes from one to the
    // other, or in towns a kerb and a pavement. Four corners across: [out, up].
    const VERGE = [[ROAD_HALF, 0.05], [ROAD_HALF + 1.2, -0.12], [ROAD_HALF + 3.2, -0.34], [ROAD_HALF + 4.4, -1.1]];
    const KERB = [[ROAD_HALF, 0.05], [ROAD_HALF + 0.12, 0.2], [ROAD_HALF + 3.1, 0.2], [ROAD_HALF + 5.4, -2.5]];
    for (const side of [1, -1]) {
      const pos = [], points = [], index = [];
      pts.forEach((p, i) => {
        for (const [out, up] of biomeOf(p).kerb ? KERB : VERGE) { pos.push(p.x - Math.sin(p.heading) * out * side, p.y + up, p.z + Math.cos(p.heading) * out * side); points.push(i); }
        if (!i || p.gap || p.built || pts[i - 1].built || p.meets) return;
        for (let k = 0; k < 3; k++) {
          const a = i * 4 + k, b = a + 1, c = a - 4, d = b - 4; // c, d: the row behind
          if (side > 0) index.push(c, d, a, a, d, b); else index.push(c, a, d, d, a, b);
        }
      });
      add(pos, points, index, (i) => i % 4 < 3 && biomeOf(pts[points[i]]).kerb);
    }
  }

  _buildSkySpecials(sky) {
    if (sky.special === 'stars') {
      const N = 1400;
      const pos = new Float32Array(N * 3);
      for (let i = 0; i < N; i++) {
        const v = new THREE.Vector3().randomDirection().multiplyScalar(3500);
        if (v.y < 0) v.y = -v.y; // upper hemisphere mostly
        pos.set([v.x, v.y, v.z], i * 3);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const m = new THREE.PointsMaterial({ color: 0xffffff, size: 14, sizeAttenuation: true, fog: false, depthWrite: false });
      const stars = new THREE.Points(g, m);
      this.sky.group.add(stars);
      this._dynamic.push((t) => { m.opacity = 0.7 + Math.sin(t * 2) * 0.3; m.transparent = true; });
    }
    if (sky.special === 'aurora') this.sky.group.add(aurora());
    if (sky.special === 'gridSun') {
      const sun = new THREE.Mesh(new THREE.CircleGeometry(600, 32), new THREE.MeshBasicMaterial({ color: 0xffd24a, fog: false }));
      sun.position.set(0, 500, -3000);
      this.sky.group.add(sun);
    }
    if (sky.special === 'eye') {
      const eye = new THREE.Group();
      const sclera = new THREE.Mesh(new THREE.SphereGeometry(700, 24, 16), new THREE.MeshBasicMaterial({ color: 0xf0e6d0, fog: false }));
      const iris = new THREE.Mesh(new THREE.CircleGeometry(320, 32), new THREE.MeshBasicMaterial({ color: 0x8a1010, fog: false }));
      const pupil = new THREE.Mesh(new THREE.CircleGeometry(140, 24), new THREE.MeshBasicMaterial({ color: 0x000000, fog: false }));
      iris.position.z = 690; pupil.position.z = 700;
      eye.add(sclera, iris, pupil);
      eye.position.set(0, 1400, -3200);
      this.sky.group.add(eye);
      this._dynamic.push((t) => { const s = 1 + Math.sin(t * 0.7) * 0.04; eye.scale.set(s, 0.7 + Math.abs(Math.sin(t * 0.3)) * 0.3, s); });
    }
    if (sky.special === 'breathe') {
      this._dynamic.push((t) => { /* sky dome breathing handled via fog density pulse */
        if (this.scene.fog) this.scene.fog.density = this._biomeFogDensity(this.profile) * (1 + Math.sin(t * 0.5) * 0.25);
      });
    }
  }

  // Rain / snow: one Points cloud in a box that rides along with the camera and
  // wraps each particle back to the top as it falls. Thick fog just turns the
  // biome fog up.
  _buildWeather(sky) {
    const kind = sky.weather; this.weather = null;
    if (kind === 'fog') { if (this.scene.fog) this.scene.fog.density *= 4; return; }
    if (kind !== 'rain' && kind !== 'snow') return;
    const rain = kind === 'rain';
    const N = rain ? 2600 : 1800, BOX = 70, H = 40;
    const pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) pos.set([(Math.random() - 0.5) * BOX, Math.random() * H, (Math.random() - 0.5) * BOX], i * 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const m = new THREE.PointsMaterial({
      color: rain ? 0xa9c4e0 : 0xffffff, size: rain ? 0.07 : 0.16, sizeAttenuation: true, map: dot(),
      transparent: true, opacity: rain ? 0.55 : 0.9, depthWrite: false
    });
    const pts = new THREE.Points(g, m);
    pts.frustumCulled = false;
    this.scene.add(pts); this.weather = pts;
    const vy = rain ? 15 : 1.6;
    let last = 0;
    this._dynamic.push((t) => {
      const dt = last ? Math.min(0.1, t - last) : 0.016; last = t;
      const c = this.camera.position;
      pts.position.set(c.x, c.y - H * 0.5, c.z);
      const a = g.attributes.position.array;
      for (let i = 0; i < N; i++) {
        let y = a[i * 3 + 1] - vy * dt;
        if (!rain) a[i * 3] += Math.sin(t * 1.3 + i) * dt * 0.7; // flakes drift
        if (y < 0) { y += H; a[i * 3] = (Math.random() - 0.5) * BOX; a[i * 3 + 2] = (Math.random() - 0.5) * BOX; }
        a[i * 3 + 1] = y;
      }
      g.attributes.position.needsUpdate = true;
    });
  }

  // A headlamp on the bars, pointing down the road (the avatar faces +X).
  _buildLamp(sky) {
    if (!sky.lamp) return;
    const lamp = new THREE.SpotLight(0xfff2d0, 55, 90, 0.6, 0.8, 1.4);
    lamp.position.set(0.5, 0.85, 0);
    lamp.target.position.set(16, -0.4, 0);
    lamp.castShadow = false;
    this.lamp = new THREE.Group(); // its own group, so it still shines when the rider is hidden
    this.lamp.add(lamp, lamp.target);
    this.scene.add(this.lamp);
  }

  setCameraMode(m) { this.rig.setMode(m); }
  cycleCamera(dir = 1) { return this.rig.cycle(dir, viewsFor(this.forceHideAvatar)); }
  cameraMode() { return this.rig.mode; }

  // distance in metres along the route; telem provides speed/cadence for anim, and
  // yaw: how far round the rider has swung (PI = riding back along the line).
  update(dt, distance, telem = {}) {
    const st = profileAt(this.profile, distance), heading = st.heading + (telem.yaw || 0);
    this._moveSun(st, heading);
    if (!this.still) paintTime.value += dt;
    const drawn = telem.practice && getState().settings.practiceLook !== false ? 1 : 0;
    this.sketch.value += (drawn - this.sketch.value) * Math.min(1, dt * 3); if (Math.abs(drawn - this.sketch.value) < 0.002) this.sketch.value = drawn;
    this.props.update(st); if (this.profile.rev !== this.rev) { this.rev = this.profile.rev; this.runs = builtRuns(this.profile); }
    if (this.island) { this.island.update(st, this.still ? 0 : dt); this._setMood(st, dt); }
    if (this.avatar) {
      this.avatar.group.position.set(st.x, st.y, st.z);
      // Orient: yaw to heading, then pitch to gradient.
      const qYaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -heading);
      const localZ = new THREE.Vector3(0, 0, 1).applyQuaternion(qYaw);
      const qPitch = new THREE.Quaternion().setFromAxisAngle(localZ, Math.atan(st.gradient * Math.cos(telem.yaw || 0)));
      this.avatar.group.quaternion.copy(qPitch.multiply(qYaw));
      this.avatar.group.visible = !this.forceHideAvatar && (this.rig.avatarVisible() || this.rig.shot === 'cockpit'); this.avatar.man?.headless(!this.rig.avatarVisible()); // from the saddle you see your own hands
      this.avatar.update({ speed: telem.speed || 0, cadence: telem.cadence, power: telem.power || 0, dt, grade: st.gradient * Math.cos(telem.yaw || 0) });
    }
    if (this.lamp && this.avatar) { this.lamp.position.copy(this.avatar.group.position); this.lamp.quaternion.copy(this.avatar.group.quaternion); }
    if (this.trail) { this.trail.visible = this.sketch.value > 0.02; this.trail.children.forEach((m, i) => { m.material.opacity = this.sketch.value * (0.6 - i * 0.07); m.position.y = m.userData.y + Math.sin(paintTime.value * 3 + i * 1.7) * 0.05; m.position.x = m.userData.x - (this.still ? 0 : ((paintTime.value * 0.8 + i * 0.37) % 1) * 0.5) - Math.min(1, (telem.speed || 0) * 0.04); }); }
    const way = Math.cos(telem.yaw || 0) < 0 ? -1 : 1, L = this.profile.totalLength, place = (d) => ahead(this.profile, distance, way * d, this.round), room = this.runs.length ? (d) => roomAt(this.runs, distance + way * d) : null;
    this._feel(distance, way, L, telem.speed || 0, st, dt);
    const on = place(9).heading - st.heading, landmark = this.profile.landmarks?.some((l) => Math.abs(l.at - distance) < 90);
    this.rig.update(this.camera, { pos: st, heading, distance: way * distance, speed: telem.speed || 0, gradient: st.gradient * way, turn: Math.abs(on) < 1 ? (on * way) / 9 : 0, tall: this.tall, hidden: this.forceHideAvatar, landmark,
      company: this.sense.company?.near > 0.6, bend: telem.bend, hard: telem.hard, sprint: telem.sprint, along: place, room, ground: this.groundAt, clear: this.props.clear, beside: (a, b) => this.company.clear(a, b) }, dt);

    if (telem.others) {
      this.others ||= new Peloton(this.scene, { count: Math.max(1, telem.others.length, telem.field || 0), near: this.q.crowd, shadows: this.q.shadows !== false });
      if (this.thin < 1) this.others.near = Math.min(this.q.crowd, 2);
      this.others.update(telem.others, this.profile, this.camera, telem.stopped ? 0 : dt);
    }

    this._keepCompany(dt, distance, st, way, place, telem);
    this.sky.group.position.copy(this.camera.position); this.sky.update(paintTime.value);
    if (this.water && !this.island) { this.water.position.x = this.camera.position.x; this.water.position.z = this.camera.position.z; }
    for (const m of this.tiles || []) m.visible = m.geometry.boundingSphere.center.distanceTo(this.camera.position) < SEE + m.geometry.boundingSphere.radius;

    const t = this.clock.getElapsedTime();
    for (const fn of this._dynamic) fn(t);

    this.picture.render(this.scene, this.camera);
    this._keepPace();
  }

  // Animals and contraptions beside the road. telem.company: a ride in progress; telem.time with this.met: a past one drawn again.
  _keepCompany(dt, distance, st, way, place, telem) {
    const view = Math.tan((this.camera.fov * Math.PI) / 360) * this.camera.aspect, w = { pos: st, place, way, at: distance }, x = telem.company, L = this.profile.totalLength; this.meets = null;
    if (x) { const id = this.company.update(dt, w, { speed: telem.speed || 0, biome: st.biomeId, hard: telem.hard, race: x.race, junction: x.junction, turning: x.turning, left: this.round || x.junction ? Infinity : way > 0 ? L - distance : distance, lost: st.gap, view }); if (id) this.meets = id; }
    else if (this.met) { const m = this.met.find((k) => telem.time >= k.t - 1 && telem.time < k.t + 24); this.company.stage(m?.id, m?.side, telem.dt ?? dt, w, telem.speed || 0, view); }
    const n = this.company.logic.now; this.sense.company = n && n.phase !== 'wait' && n.phase !== 'fade' ? { id: n.id, near: Math.max(0, 1 - Math.hypot(n.rel, n.off) / 45), v: n.v } : null;
  }

  // Some places on the island have a light of their own: evening in the night quarter, green water under the bay.
  _setMood(st, dt) {
    const w = moodOf(st), fog = this.scene.fog, M = (this.mood ||= { light: 1, tint: new THREE.Color(1, 1, 1), fog: this.sky.low.clone(), dense: fog.density, day: fog.density, base: this.sky.group.children.filter((o) => o.material?.color).map((o) => [o.material, o.material.color.clone()]), fresh: true });
    const k = M.fresh || Math.hypot(st.x - M.x, st.z - M.z) > 200 ? 1 : Math.min(1, dt / 1.6); M.fresh = false; M.x = st.x; M.z = st.z;
    M.light += (w.light - M.light) * k; M.tint.lerp(new THREE.Color(w.tint), k); M.fog.lerp(w.fog == null ? this.sky.low : new THREE.Color(w.fog), k); M.dense += (M.day * w.haze * (1 - 0.6 * Math.min(1, Math.max(0, st.y) / 450)) - M.dense) * k;
    fog.color.copy(M.fog); fog.density = M.dense; this.renderer.setClearColor(M.fog); for (const [m, c] of M.base) m.color.copy(c).multiply(M.tint);
  }

  // What the rider notices: being indoors, a waterfall close by, a doorway coming up.
  _feel(distance, way, L, speed, st, dt) {
    const inside = roomAt(this.runs, distance), k = inside ? Math.min(1, inside.deep / 9 + 0.15) : 0, S = this.sense;
    S.inside = k; S.fall = this.built.falls.reduce((m, f) => Math.max(m, 1 - Math.hypot(f.x - st.x, f.z - st.z) / 110), 0);
    S.toGap = Math.min(Infinity, ...(this.profile.gaps || []).map((g) => { let d = (g - distance) * way; if (this.round && d < 0) d += L; return d < 0 || speed < 1 ? Infinity : d / speed; }));
    const mood = this.mood?.light ?? 1; this.sun.intensity = this._bright[0] * (1 - 0.45 * k) * mood; this.shade.intensity = this._bright[1] * (1 - 0.4 * k) * (0.35 + 0.65 * mood);
    this._eye = dt ? this._eye + (k - this._eye) * Math.min(1, dt / 0.9) : k; // eyes take a moment, going in and coming out
    this.picture.finish.uniforms.eye.value = 1 + 0.55 * Math.max(0, this._eye - k) - 0.3 * Math.max(0, k - this._eye) + 0.12 * k;
    const open = (1 - k) * Math.min(1, mood); paintSun.k.value = this.q.air ? open : 0; paintSun.clear.value = this._clear * open; paintSun.low.value = st.y; paintSun.haze.value.copy(this.scene.fog.color);
    this.built.update(); if (this.weather) this.weather.visible = !inside;
  }

  // The nearest few riders and where they are in the picture (0 to 1), for their names.
  tags(n = 3) {
    const out = []; for (const s of this.others?.seen || []) {
      if (out.length >= n) break; if (!s.r.name) continue; const p = new THREE.Vector3(s.x, s.y, s.z), away = p.distanceTo(this.camera.position);
      if (away < 2.5 || away > 45) continue; if (this.props.clear && this.props.clear(this.camera.position, p) < 1) continue; p.project(this.camera); if (p.z > 1 || Math.abs(p.x) > 0.96 || Math.abs(p.y) > 0.96 || out.some((o) => Math.abs(o.x - p.x / 2 - 0.5) < 180 / (this.container.clientWidth || 1) && Math.abs(o.y - 0.5 + p.y / 2) < 22 / (this.container.clientHeight || 1))) continue; out.push({ id: s.r.id, name: s.r.name, x: p.x / 2 + 0.5, y: 0.5 - p.y / 2, away });
    } return out;
  }

  // A picture from straight above, for the map: middle and half size in metres.
  overhead(x, z, halfW, halfH, w) {
    const r = this.renderer, h = Math.max(1, Math.round((w * halfH) / halfW)), b = this.profile.bounds, top = b.maxY + 500;
    const cam = new THREE.OrthographicCamera(-halfW, halfW, halfH, -halfH, 1, b.maxY - b.minY + 1200); cam.position.set(x, top, z); cam.up.set(0, 0, -1); cam.lookAt(x, 0, z);
    const target = new THREE.WebGLRenderTarget(w, h, { samples: 4 }), data = new Uint8Array(w * h * 4), was = [this.scene.fog.density, paintFar.value, paintNear.value, this.avatar.group.visible, (this.tiles || []).map((m) => m.visible)];
    this.scene.fog.density = 0; paintFar.value = paintNear.value = 1e6; this.avatar.group.visible = this.sky.group.visible = false; for (const m of this.tiles || []) m.visible = true;
    const sea = this.water, away = new THREE.Color(); r.getClearColor(away); r.setClearColor(this._mainBiome(this.profile).ground);
    if (sea && !this.island) { sea.scale.setScalar(20); sea.updateMatrixWorld(); }
    r.setRenderTarget(target); r.clear(); r.render(this.scene, cam); r.readRenderTargetPixels(target, 0, 0, w, h, data); r.setRenderTarget(null); target.dispose(); r.setClearColor(away); sea?.scale.setScalar(1);
    [this.scene.fog.density, paintFar.value, paintNear.value, this.avatar.group.visible] = was; this.sky.group.visible = true; (this.tiles || []).forEach((m, i) => { m.visible = was[4][i]; });
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), pic = g.createImageData(w, h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const p = ((h - 1 - j) * w + i) * 4, q = (j * w + i) * 4; for (let k = 0; k < 3; k++) pic.data[q + k] = 255 * Math.pow(data[p + k] / 255, 1 / 2.2); pic.data[q + 3] = 255; }
    g.putImageData(pic, 0, 0); return c;
  }

  // Too slow for this device? Draw a little less sharply, down to 60%.
  _keepPace() {
    const now = performance.now(), p = this._pace, ms = now - p.at; p.at = now;
    if (ms > 250) { p.sum = p.n = 0; return; } // just opened, or the tab was away
    p.sum += ms; if (++p.n < 90) return;
    const slow = p.sum / p.n > 27, full = Math.min(window.devicePixelRatio || 1, this.q.pixelRatioCap), at = this.renderer.getPixelRatio(); p.sum = p.n = 0;
    if (!slow || !this.q.auto) return;
    if (this.others && this.thin > 0.3) { this.thin *= 0.6; return; } // fewer riders first, then a softer picture
    if (at <= full * 0.6) return;
    this.renderer.setPixelRatio(Math.max(full * 0.6, at * 0.85)); this.resize();
  }

  resize() {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    if (!w || !h) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.picture?.setSize();
  }

  dispose(full = true) {
    this.others?.dispose();
    if (this.scene) {
      this.scene.traverse((o) => {
        if (o.geometry) o.geometry.dispose?.();
        if (o.material) {
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          mats.forEach((m) => m.dispose?.());
        }
      });
    }
    if (this.picture) { this.picture.dispose(); this.picture = null; }
    if (full) {
      window.removeEventListener('resize', this._onResize);
      this.renderer.dispose();
      if (this.renderer.domElement.parentNode) this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
    }
  }
}

function leadInOut(pts, far = 48) {
  const on = (p, d) => ({ ...p, s: p.s + d, x: p.x + Math.cos(p.heading) * d, z: p.z + Math.sin(p.heading) * d }), out = [...pts], a = pts[0], b = pts[pts.length - 1];
  for (let d = 4; d <= far; d += 4) { out.unshift(on(a, -d)); out.push(on(b, d)); }
  return out;
}

// A practice rider is an unfinished sketch: a few loose strokes trail behind.
function looseStrokes() {
  const g = new THREE.Group();
  for (let i = 0; i < 6; i++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.5 + (i % 3) * 0.25, 0.035 + (i % 2) * 0.02), new THREE.MeshBasicMaterial({ color: i % 2 ? 0xf3e6c4 : 0x8fd8c6, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
    m.userData = { x: -0.75 - (i % 3) * 0.2, y: 0.45 + i * 0.19 }; m.position.set(m.userData.x, m.userData.y, ((i * 7) % 5 - 2) * 0.09); m.rotation.set(0.5, 0, ((i % 3) - 1) * 0.12); g.add(m);
  }
  return g;
}

const dot = () => canvasTexture(32, 32, (x) => { x.fillStyle = '#fff'; x.beginPath(); x.arc(16, 16, 15, 0, 7); x.fill(); });

// Tiles meet edge to edge; corners in the same place must agree on which way is up.
function joinNormals(meshes) {
  const sum = new Map(), each = (f) => { for (const m of meshes) { const { position: p, normal: n } = m.geometry.attributes; for (let i = 0; i < p.count; i++) f(p.getX(i) + ',' + p.getZ(i), n, i); } };
  each((k, n, i) => { const s = sum.get(k); if (s) { s[0] += n.getX(i); s[1] += n.getY(i); s[2] += n.getZ(i); } else sum.set(k, [n.getX(i), n.getY(i), n.getZ(i)]); });
  each((k, n, i) => { const [x, y, z] = sum.get(k), l = Math.hypot(x, y, z) || 1; n.setXYZ(i, x / l, y / l, z / l); });
}

// An old race banner over the start, with the course's name on it.
function startBanner(profile, name) {
  const g = new THREE.Group(), p = profile.points[Math.min(3, profile.points.length - 1)], pole = new PaintMaterial({ color: 0x8a5a36, size: 0.4 });
  for (const s of [-1, 1]) { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 6.6, 9), pole), k = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), new PaintMaterial({ color: 0xe0b040, shine: 0.4 })); m.position.set(s * 3.9, 3.1, 0); k.position.set(s * 3.9, 6.4, 0); m.castShadow = true; g.add(m, k); }
  const map = canvasTexture(1024, 160, (x, w, h) => {
    x.fillStyle = '#f3e2b8'; x.fillRect(0, 0, w, h); x.fillStyle = '#b8402b'; x.fillRect(0, 0, w, 14); x.fillRect(0, h - 14, w, 14);
    for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) if ((i + j) % 2) for (const e of [0, w - 132]) { x.fillStyle = '#26304a'; x.fillRect(e + i * 22, 14 + j * 33, 22, 33); }
    x.fillStyle = '#26304a'; x.font = 'bold 74px Georgia, serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(name || '', w / 2, h / 2 + 4, w - 300);
  });
  const cloth = new THREE.PlaneGeometry(7.6, 1.12, 24, 1), c = cloth.attributes.position; for (let i = 0; i < c.count; i++) { const u = c.getX(i) / 3.6; c.setY(i, c.getY(i) - 0.22 * (1 - u * u)); c.setZ(i, 0.05 * Math.sin(u * 9)); }
  cloth.computeVertexNormals(); const back = cloth.clone(); back.rotateY(Math.PI);
  for (const [geo, z] of [[cloth, 0.01], [back, -0.01]]) { const m = new THREE.Mesh(geo, new PaintMaterial({ map, amount: 0.3, local: true })); m.position.set(0, 5.7, z); m.castShadow = true; g.add(m); }
  g.position.set(p.x, p.y, p.z); g.rotation.y = -(p.heading + Math.PI / 2); return g;
}

// Where roads meet: no verge and no line there. Marks the points with `meets`.
function crossings(pts) {
  const cells = new Map(), key = (x, z) => Math.floor(x / 8) * 65536 + Math.floor(z / 8); for (const p of pts) { const k = key(p.x, p.z); cells.has(k) ? cells.get(k).push(p) : cells.set(k, [p]); }
  for (const p of pts) for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const q of cells.get(key(p.x + a * 8, p.z + b * 8)) || []) if (q.e !== p.e && Math.hypot(q.x - p.x, q.z - p.z) < 7.5) p.meets = true;
}
// A round of paving where three or more roads come together, lying on the ground.
// The places a course comes past: { at }, for its pictures.
function sightsOn(profile, city) {
  return city.places.map((p) => profile.points.reduce((b, q) => { const d = Math.hypot(q.x - p.x, q.z - p.z); return d < b.d ? { d, at: q.s } : b; }, { d: 160 })).filter((x) => x.at != null);
}
function squares(city, ground) {
  const pos = [], index = [], R = 9, n = 28;
  for (const N of city.nodes) if (N.out.length > 2) {
    const [x, z] = N.at, y = (a, b) => (ground.heightAt(a, b) ?? N.at[2]) + 0.285, k = pos.length / 3; pos.push(x, y(x, z), z);
    for (const r of [R / 2, R]) for (let i = 0; i < n; i++) { const a = x + Math.cos((i / n) * 6.2832) * r, b = z + Math.sin((i / n) * 6.2832) * r; pos.push(a, y(a, b), b); }
    for (let i = 0; i < n; i++) { const j = (i + 1) % n, a = k + 1 + i, b = k + 1 + j, c = a + n, d = b + n; index.push(k, b, a, a, b, d, a, d, c); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(index); g.computeVertexNormals(); const m = new THREE.Mesh(g, new PaintMaterial({ color: 0xc4ab8c, size: 2.2 })); m.receiveShadow = true; return m;
}
// The sea round an island, left open where a tunnel goes down through its surface.
function seaRound(profile, runs) {
  const b = profile.bounds, sea = new THREE.Shape([[b.minX - 5000, b.minZ - 5000], [b.maxX + 5000, b.minZ - 5000], [b.maxX + 5000, b.maxZ + 5000], [b.minX - 5000, b.maxZ + 5000]].map(([x, z]) => new THREE.Vector2(x, -z)));
  for (const r of runs) if (r.kind === 'tunnel') { const p = profile.points.filter((q) => q.s >= r.from && q.s <= r.to && q.y < 1 && q.y > -8), side = (k) => p.map((q) => new THREE.Vector2(q.x - Math.sin(q.heading) * 5 * k, -(q.z + Math.cos(q.heading) * 5 * k))); if (p.length > 1) sea.holes.push(new THREE.Path([...side(1), ...side(-1).reverse()])); }
  const g = new THREE.ShapeGeometry(sea); return g;
}
