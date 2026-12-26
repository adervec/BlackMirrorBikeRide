// The 3D world. Builds a road ribbon + rolling terrain from the route profile,
// a gradient sky dome with biome fog, scatters artifacts, places the rider
// avatar, and drives the camera rig. Chunky but lit — OG-Xbox tier: shadows,
// PBR-ish materials, tone-mapped, full-res.

import * as THREE from 'three';
import { profileAt } from '../routes/virtualRoute.js';
import { SURFACES, DEFAULT_SURFACE } from '../physics/surfaces.js';
import { BIOMES } from '../routes/biomes.js';
import { SKYBOXES, DEFAULT_SKYBOX } from '../routes/skyboxes.js';
import { buildAvatar } from './avatar.js';
import { buildArtifacts, buildLandmarks } from './artifacts.js';
import { CameraRig } from './cameras.js';
import { getState } from '../state.js';
import { resolveQuality } from './quality.js';
import { gradientEnvironment, applyAnisotropy, maxAnisotropyFor, makeBloomComposer } from './gfx.js';
import { surfaceTexture, groundTexture, gridTexture } from './textures.js';
import { buildGround } from './terrain.js';

const ROAD_HALF = 2.6;        // metres each side of centreline
const TEX_M = 2.4;            // metres per road-texture tile
const TERRAIN_TEX_M = 9;      // metres per ground-texture tile
const SEE = 1600;             // ground further off than this is lost in the haze

export class WorldScene {
  constructor(container) {
    this.container = container;
    this.q = resolveQuality(getState().settings.graphicsQuality);
    this.renderer = new THREE.WebGLRenderer({ antialias: this.q.antialias !== false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.q.pixelRatioCap));
    this.renderer.setSize(container.clientWidth, container.clientHeight, false);
    this.renderer.shadowMap.enabled = this.q.shadows !== false;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);
    this.composer = null;   // bloom post-processing chain (when quality enables it)
    this.envTex = null;     // PMREM environment map (image-based lighting)

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(70, container.clientWidth / container.clientHeight, 0.1, 6000);
    this.rig = new CameraRig();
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
    this.profile = profile;
    this.scene = new THREE.Scene();
    this._dynamic = [];

    const sky = view.skyboxDef || SKYBOXES[route.skybox] || SKYBOXES[DEFAULT_SKYBOX];
    this.renderer.toneMappingExposure = sky.lamp ? 0.9 : 1.05;
    const horizon = this._horizon(profile, sky);
    this._buildSky(sky, horizon);
    // Image-based lighting from the sky gradient: PBR materials pick up realistic
    // ambient + reflections (especially metallic / clearcoat bike paint).
    if (this.q.env) {
      this.envTex = gradientEnvironment(this.renderer, this._skyLight(sky), sky.bottom);
      this.scene.environment = this.envTex;
      this.scene.environmentIntensity = 0.75;
    }
    this._buildLights(sky);
    this.scene.fog = new THREE.FogExp2(horizon, this._biomeFogDensity(profile));

    this._buildTerrain(profile);
    this._buildRoad(profile);

    this.scene.add(buildArtifacts(profile, this.ground));
    if (profile.landmarks?.length) this.scene.add(buildLandmarks(profile, this.ground));

    this.avatar = buildAvatar({ rider: view.rider, bike: view.bike, player: view.player, decals: view.decals || [] });
    this.scene.add(this.avatar.group);

    this._buildSkySpecials(sky);
    this._buildWeather(sky);
    this.lamp = null;
    this._buildLamp(sky);

    // Sharpen every texture in the freshly-built scene.
    applyAnisotropy(this.scene, maxAnisotropyFor(this.renderer, this.q));

    // Bloom post-processing. The scene is recreated each build(), so the composer
    // (which holds a RenderPass bound to scene+camera) is rebuilt alongside it.
    if (this.q.bloom) {
      this.composer = makeBloomComposer(
        this.renderer, this.scene, this.camera, this.q,
        this.container.clientWidth, this.container.clientHeight
      );
    }
  }

  // Fog and the lowest band of sky are one colour, or a stripe shows between
  // them. It is the sky's own, tinted by the biome's haze but never brighter.
  _horizon(profile, sky) {
    const c = new THREE.Color(sky.bottom), haze = new THREE.Color((BIOMES[profile.points[0]?.biomeId] || BIOMES.mojave).fog);
    const light = (k) => k.r * 0.21 + k.g * 0.72 + k.b * 0.07;
    return c.lerp(haze.multiplyScalar(Math.min(1, light(c) / (light(haze) || 1))), 0.4);
  }
  _biomeFogDensity(profile) {
    const b = BIOMES[profile.points[0]?.biomeId] || BIOMES.mojave;
    return b.fogDensity;
  }

  _buildSky(sky, horizon) {
    const geo = new THREE.SphereGeometry(4000, 24, 32);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        top: { value: new THREE.Color(sky.top) },
        bottom: { value: new THREE.Color(sky.bottom) },
        horizon: { value: horizon }
      },
      vertexShader: `varying vec3 vPos; void main(){ vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      // The last two lines give the sky the same tone and colour handling as everything else.
      fragmentShader: `varying vec3 vPos; uniform vec3 top; uniform vec3 bottom; uniform vec3 horizon;
        void main(){ float h = normalize(vPos).y;
          vec3 c = mix(bottom, top, smoothstep(0.0, 0.65, h));
          gl_FragColor = vec4(mix(horizon, c, smoothstep(0.01, 0.16, h)), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    });
    this.sky = new THREE.Group(); // travels with the camera, so a long ride never leaves it
    this.sky.add(new THREE.Mesh(geo, mat));
    this.scene.add(this.sky);
    this.renderer.setClearColor(horizon);
  }

  // The light a sky gives is much paler than its deepest blue; using that blue
  // straight turned grey roads blue.
  _skyLight(sky) { return new THREE.Color(sky.top).lerp(new THREE.Color(sky.bottom), 0.65); }

  // Sky presets give intensities around 1. three.js divides light by PI, so they
  // are multiplied up here; with no environment map (Low) the sky light does more.
  _buildLights(sky) {
    const hemi = new THREE.HemisphereLight(this._skyLight(sky), 0x6b5a3a, (sky.ambientIntensity ?? 0.6) * (this.q.env ? 1.2 : 3.2));
    this.scene.add(hemi);
    const sun = new THREE.DirectionalLight(sky.sun, (sky.sunIntensity ?? 1.0) * 3);
    this._sunDir = new THREE.Vector3(...(sky.sunPos || [0.5, 0.8, 0.2])).normalize();
    sun.castShadow = true;
    sun.shadow.mapSize.set(this.q.shadowMapSize, this.q.shadowMapSize);
    // Tight ortho frustum that we keep centred on the rider each frame, so we
    // get crisp contact shadows without trying to shadow the whole route.
    const d = 22;
    sun.shadow.camera.left = -d; sun.shadow.camera.right = d;
    sun.shadow.camera.top = d; sun.shadow.camera.bottom = -d;
    sun.shadow.camera.near = 1; sun.shadow.camera.far = 120;
    sun.shadow.bias = -0.0006;
    this.scene.add(sun);
    this.scene.add(sun.target);
    this.sun = sun;
    this.scene.add(new THREE.AmbientLight(sky.ambient ?? 0x404040, 0.35));
  }

  _moveSun(center) {
    if (!this.sun) return;
    const off = this._sunDir.clone().multiplyScalar(60);
    this.sun.position.set(center.x + off.x, center.y + off.y, center.z + off.z);
    this.sun.target.position.set(center.x, center.y, center.z);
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
      tmp.set(surf.color);
      // subtle per-vertex dither for the rough look
      const d = 1 + (Math.random() - 0.5) * surf.rough * 0.4;
      colors.set([tmp.r * d, tmp.g * d, tmp.b * d, tmp.r * d, tmp.g * d, tmp.b * d], i * 6);
    }
    const idx = [];
    for (let i = 0; i < n - 1; i++) {
      const a = i * 2, b = i * 2 + 1, c = (i + 1) * 2, dd = (i + 1) * 2 + 1;
      idx.push(a, c, b, b, c, dd);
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
      mats.push(new THREE.MeshStandardMaterial({
        map: surfaceTexture(surfaceId),
        vertexColors: true,
        // Stay diffuse. The scene has an image-based-lighting environment map,
        // so anything glossy mirrors the sky and turns the road blue — keep this
        // near the original 0.95 and let the texture carry the detail instead.
        roughness: 0.88 + surf.rough * 0.1,
        metalness: 0.0,
        flatShading: true,
      }));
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
    const W = 0.12;
    let v = 0;
    for (let i = 0; i < n; i++) {
      const p = pts[i];
      const latX = -Math.sin(p.heading), latZ = Math.cos(p.heading);
      const y = p.y + 0.09;
      positions.push(p.x + latX * W, y, p.z + latZ * W, p.x - latX * W, y, p.z - latZ * W);
      if (i < n - 1 && (i % 4 < 2)) { // dashes
        const a = v, b = v + 1, c = v + 2, d = v + 3;
        idx.push(a, c, b, b, c, d);
      }
      v += 2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(idx);
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xf0d24a }));
    this.scene.add(mesh);
  }

  // Ground tiles (terrain.js) and the verge that ties the road to them.
  _buildTerrain(profile) {
    const pts = profile.points;
    const biomeOf = (p) => BIOMES[p.biomeId] || BIOMES.mojave;
    const colours = new Map();
    const pair = (p) => {
      const b = biomeOf(p);
      if (!colours.has(b)) colours.set(b, [new THREE.Color(b.groundLow), new THREE.Color(b.ground)]);
      return colours.get(b);
    };
    const mat = new THREE.MeshStandardMaterial({ map: groundTexture(), vertexColors: true, roughness: 1, metalness: 0, flatShading: true });
    // Neon worlds: glowing lines painted on the ground, so they follow the hills.
    if (pts.some((p) => biomeOf(p).grid)) { mat.emissive.set(0xffffff); mat.emissiveMap = gridTexture(); }
    const add = (positions, points, index) => {
      const n = points.length, uv = new Float32Array(n * 2), col = new Float32Array(n * 3), c = new THREE.Color();
      for (let i = 0; i < n; i++) {
        const x = positions[i * 3], z = positions[i * 3 + 2], [low, high] = pair(pts[points[i]]);
        uv[i * 2] = x / TERRAIN_TEX_M; uv[i * 2 + 1] = z / TERRAIN_TEX_M;
        c.lerpColors(low, high, 0.5 + this.ground.roll(x, z) * 0.5).toArray(col, i * 3);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      geo.setIndex(index);
      const mesh = new THREE.Mesh(geo, mat); // flat shading works out its own normals
      mesh.receiveShadow = true;
      this.scene.add(mesh);
      return mesh;
    };
    this.ground = buildGround(pts, (p) => (biomeOf(p).grid ? 0 : 1));
    this.tiles = this.ground.tiles.map((t) => { const m = add(t.positions, t.points, t.index); m.geometry.computeBoundingSphere(); return m; });

    // The ground lies a little below the road; a shoulder slopes from one to the other.
    const EDGE = [[ROAD_HALF, 0.05], [ROAD_HALF + 1.2, -0.12], [ROAD_HALF + 4, -2.5]];
    for (const side of [1, -1]) {
      const pos = [], points = [], index = [];
      pts.forEach((p, i) => {
        for (const [out, up] of EDGE) { pos.push(p.x - Math.sin(p.heading) * out * side, p.y + up, p.z + Math.cos(p.heading) * out * side); points.push(i); }
        if (!i) return;
        for (let k = 0; k < 2; k++) {
          const a = i * 3 + k, b = a + 1, c = a - 3, d = b - 3; // c, d: the row behind
          if (side > 0) index.push(c, d, a, a, d, b); else index.push(c, a, d, d, a, b);
        }
      });
      add(pos, points, index);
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
      const m = new THREE.PointsMaterial({ color: 0xffffff, size: 14, sizeAttenuation: true, fog: false });
      const stars = new THREE.Points(g, m);
      this.sky.add(stars);
      this._dynamic.push((t) => { m.opacity = 0.7 + Math.sin(t * 2) * 0.3; m.transparent = true; });
    }
    if (sky.special === 'gridSun') {
      const sun = new THREE.Mesh(new THREE.CircleGeometry(600, 32), new THREE.MeshBasicMaterial({ color: 0xffd24a, fog: false }));
      sun.position.set(0, 500, -3000);
      this.sky.add(sun);
    }
    if (sky.special === 'eye') {
      const eye = new THREE.Group();
      const sclera = new THREE.Mesh(new THREE.SphereGeometry(700, 24, 16), new THREE.MeshBasicMaterial({ color: 0xf0e6d0, fog: false }));
      const iris = new THREE.Mesh(new THREE.CircleGeometry(320, 32), new THREE.MeshBasicMaterial({ color: 0x8a1010, fog: false }));
      const pupil = new THREE.Mesh(new THREE.CircleGeometry(140, 24), new THREE.MeshBasicMaterial({ color: 0x000000, fog: false }));
      iris.position.z = 690; pupil.position.z = 700;
      eye.add(sclera, iris, pupil);
      eye.position.set(0, 1400, -3200);
      this.sky.add(eye);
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
    const kind = sky.weather;
    if (kind === 'fog') { if (this.scene.fog) this.scene.fog.density *= 4; return; }
    if (kind !== 'rain' && kind !== 'snow') return;
    const rain = kind === 'rain';
    const N = rain ? 2600 : 1800, BOX = 70, H = 40;
    const pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) pos.set([(Math.random() - 0.5) * BOX, Math.random() * H, (Math.random() - 0.5) * BOX], i * 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const m = new THREE.PointsMaterial({
      color: rain ? 0xa9c4e0 : 0xffffff, size: rain ? 0.07 : 0.22, sizeAttenuation: true,
      transparent: true, opacity: rain ? 0.55 : 0.9, depthWrite: false
    });
    const pts = new THREE.Points(g, m);
    pts.frustumCulled = false;
    this.scene.add(pts);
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
    const lamp = new THREE.SpotLight(0xfff2d0, 170, 90, 0.6, 0.8, 1.4);
    lamp.position.set(0.5, 0.85, 0);
    lamp.target.position.set(16, -0.4, 0);
    lamp.castShadow = false;
    this.lamp = new THREE.Group(); // its own group, so it still shines when the rider is hidden
    this.lamp.add(lamp, lamp.target);
    this.scene.add(this.lamp);
  }

  setCameraMode(m) { this.rig.setMode(m); }
  cycleCamera(dir = 1) { return this.rig.cycle(dir); }
  cameraMode() { return this.rig.mode; }

  // distance in metres along the route; telem provides speed/cadence for anim, and
  // yaw: how far round the rider has swung (PI = riding back along the line).
  update(dt, distance, telem = {}) {
    const st = profileAt(this.profile, distance), heading = st.heading + (telem.yaw || 0);
    this._moveSun(st);
    if (this.avatar) {
      this.avatar.group.position.set(st.x, st.y, st.z);
      // Orient: yaw to heading, then pitch to gradient.
      const qYaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -heading);
      const localZ = new THREE.Vector3(0, 0, 1).applyQuaternion(qYaw);
      const qPitch = new THREE.Quaternion().setFromAxisAngle(localZ, Math.atan(st.gradient * Math.cos(telem.yaw || 0)));
      this.avatar.group.quaternion.copy(qPitch.multiply(qYaw));
      this.avatar.group.visible = !this.forceHideAvatar && this.rig.avatarVisible();
      this.avatar.update({ speed: telem.speed || 0, cadence: telem.cadence, power: telem.power || 0, dt });
    }
    if (this.lamp && this.avatar) { this.lamp.position.copy(this.avatar.group.position); this.lamp.quaternion.copy(this.avatar.group.quaternion); }
    this.rig.update(this.camera, { pos: st, heading }, dt);

    this.sky?.position.copy(this.camera.position);
    for (const m of this.tiles || []) m.visible = m.geometry.boundingSphere.center.distanceTo(this.camera.position) < SEE + m.geometry.boundingSphere.radius;

    const t = this.clock.getElapsedTime();
    for (const fn of this._dynamic) fn(t);

    if (this.composer) this.composer.render(dt);
    else this.renderer.render(this.scene, this.camera);
  }

  resize() {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    if (!w || !h) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    if (this.composer) this.composer.setSize(w, h);
  }

  dispose(full = true) {
    if (this.scene) {
      this.scene.traverse((o) => {
        if (o.geometry) o.geometry.dispose?.();
        if (o.material) {
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          mats.forEach((m) => m.dispose?.());
        }
      });
      this.scene.environment = null;
    }
    if (this.envTex) { this.envTex.dispose?.(); this.envTex = null; }
    if (this.composer) { this.composer.dispose?.(); this.composer = null; }
    if (full) {
      window.removeEventListener('resize', this._onResize);
      this.renderer.dispose();
      if (this.renderer.domElement.parentNode) this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
    }
  }
}
