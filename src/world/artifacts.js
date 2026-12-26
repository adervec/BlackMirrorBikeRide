// Roadside artifacts. Each biome lists artifact types + densities (items per
// 100 m per side); they fill in around the rider as the course goes by.
// The painted trees, rocks and houses are in scenery.js.

import * as THREE from 'three';
import { profileAt } from '../routes/virtualRoute.js';
import { BIOMES } from '../routes/biomes.js';
import { circle, cone, cylinder, dodeca, icosa, octa, sphere, torus } from './poly.js';
import { M, chapel, cottageRow, groundCover, scenery, summit } from './scenery.js';
import { Scatter, bake } from './scatter.js';

// --- builders: each returns an Object3D whose base sits at y = 0 ---
const builders = {
  ...scenery,
  cactus() {
    const g = new THREE.Group();
    const body = M(0x4f7a3a);
    const trunk = new THREE.Mesh(cylinder(0.18, 0.22, 2.2, 7), body);
    trunk.position.y = 1.1; g.add(trunk);
    for (const s of [1, -1]) {
      const arm = new THREE.Mesh(cylinder(0.1, 0.12, 0.9, 6), body);
      arm.position.set(s * 0.3, 1.3, 0); arm.rotation.z = s * 0.9; g.add(arm);
      const up = new THREE.Mesh(cylinder(0.09, 0.1, 0.5, 6), body);
      up.position.set(s * 0.5, 1.7, 0); g.add(up);
    }
    return g;
  },
  skull() {
    const g = new THREE.Group();
    const s = M(0xe8e2d0);
    const skull = new THREE.Mesh(sphere(0.18, 8, 6), s);
    skull.position.y = 0.18; g.add(skull);
    const horn = new THREE.Mesh(cone(0.05, 0.4, 5), s);
    horn.position.set(0.18, 0.3, 0); horn.rotation.z = -1.1; g.add(horn);
    const horn2 = horn.clone(); horn2.position.x = -0.18; horn2.rotation.z = 1.1; g.add(horn2);
    return g;
  },
  tumbleweed() {
    const m = new THREE.Mesh(icosa(0.45, 1), M(0x9c7a3a, { wireframe: true }));
    m.position.y = 0.45; return m;
  },
  roadsign() {
    const g = new THREE.Group();
    const post = new THREE.Mesh(cylinder(0.05, 0.05, 2.4, 6), M(0x8a8a8a));
    post.position.y = 1.2; g.add(post);
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.6, 0.05), M(0xf2c14e));
    board.position.y = 2.0; g.add(board);
    return g;
  },
  pylon() {
    const g = new THREE.Group();
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.3, 4, 0.3), new THREE.MeshBasicMaterial({ color: 0x00ffd0 }));
    m.position.y = 2; g.add(m);
    return g;
  },
  crystal() {
    const m = new THREE.Mesh(octa(0.7, 0), new THREE.MeshBasicMaterial({ color: 0xff3ce0 }));
    m.position.y = 0.9; return m;
  },
  neonring() {
    const r = 1.6 + Math.random() * 1.8;
    const m = new THREE.Mesh(torus(r, 0.11, 6, 16),
      new THREE.MeshBasicMaterial({ color: Math.random() < 0.5 ? 0x00ffd0 : 0xff2fb0 }));
    m.position.y = r + 0.3; m.rotation.y = Math.random() * Math.PI; return m;
  },
  haybale() {
    const m = new THREE.Mesh(cylinder(0.6, 0.6, 1.1, 10), M(0xd2b04a));
    m.rotation.z = Math.PI / 2; m.position.y = 0.6; return m;
  },
  fence() {
    const g = new THREE.Group();
    const wood = M(0x7a5c3a);
    for (let i = 0; i < 3; i++) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.1, 0.1), wood);
      post.position.set(i * 1.4 - 1.4, 0.55, 0); g.add(post);
    }
    for (const y of [0.5, 0.9]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.08, 0.06), wood);
      rail.position.y = y; g.add(rail);
    }
    return g;
  },

  // ---- coastal ----
  driftwood() {
    const g = new THREE.Group();
    const w = M(0xb8ad98);
    const log = new THREE.Mesh(cylinder(0.16, 0.2, 2.4, 5), w);
    log.rotation.set(0, Math.random() * 3, Math.PI / 2 + (Math.random() - 0.5) * 0.3);
    log.position.y = 0.2; g.add(log);
    const branch = new THREE.Mesh(cylinder(0.07, 0.09, 1.1, 4), w);
    branch.position.set(0.5, 0.45, 0.2); branch.rotation.z = 0.9; g.add(branch);
    return g;
  },

  // ---- cold ----
  icespike() {
    const g = new THREE.Group();
    const ice = M(0xbfe4f0, { transparent: true, opacity: 0.85 });
    for (let i = 0; i < 3; i++) {
      const h = 1.2 + Math.random() * 1.8;
      const s = new THREE.Mesh(cone(0.22, h, 5), ice);
      s.position.set((Math.random() - 0.5) * 0.8, h / 2, (Math.random() - 0.5) * 0.8);
      s.rotation.z = (Math.random() - 0.5) * 0.25;
      g.add(s);
    }
    return g;
  },

  // ---- tropical ----
  termitemound() {
    const h = 1.6 + Math.random() * 1.4;
    const m = new THREE.Mesh(cone(0.55, h, 6), M(0xa06a42));
    m.position.y = h / 2; return m;
  },

  // ---- volcanic ----
  steamvent() {
    const g = new THREE.Group();
    const vent = new THREE.Mesh(cylinder(0.5, 0.75, 0.6, 7), M(0x3a302e));
    vent.position.y = 0.3; g.add(vent);
    const steam = M(0xdcd6d0, { transparent: true, opacity: 0.4 });
    for (let i = 0; i < 3; i++) {
      const p = new THREE.Mesh(sphere(0.42 + i * 0.16, 6, 5), steam);
      p.position.set((Math.random() - 0.5) * 0.5, 0.9 + i * 0.8, (Math.random() - 0.5) * 0.5);
      g.add(p);
    }
    return g;
  },

  // ---- moor / farm ----

  // ---- built-up ----
  container() {
    const cols = [0xb4553a, 0x3a6bb4, 0x4a9c5a, 0xc4a03a];
    const g = new THREE.Group();
    const n = 1 + Math.floor(Math.random() * 2);
    for (let i = 0; i < n; i++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(6, 2.6, 2.4), M(cols[Math.floor(Math.random() * cols.length)]));
      b.position.set((Math.random() - 0.5) * 0.6, 1.3 + i * 2.6, 0);
      g.add(b);
    }
    return g;
  },
  factory() {
    const g = new THREE.Group();
    const shed = new THREE.Mesh(new THREE.BoxGeometry(12, 6, 9), M(0x7a7e82));
    shed.position.y = 3; g.add(shed);
    for (let i = 0; i < 2; i++) {
      const stack = new THREE.Mesh(cylinder(0.7, 0.9, 9, 7), M(0x9c5a4a));
      stack.position.set(i * 3 - 1.5, 7.5, -2.5); g.add(stack);
    }
    return g;
  },
  mailbox() {
    const g = new THREE.Group();
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.1, 0.08), M(0x6a5a4a));
    post.position.y = 0.55; g.add(post);
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.3, 0.26), M(0x4a5a7a));
    box.position.y = 1.2; g.add(box);
    return g;
  },

  // ---- canyon ----

  // ---- swamp ----
  lilypad() {
    const g = new THREE.Group();
    const c = M(0x4a7a44);
    for (let i = 0; i < 4; i++) {
      const p = new THREE.Mesh(circle(0.3 + Math.random() * 0.25, 7), c);
      p.rotation.x = -Math.PI / 2;
      p.position.set((Math.random() - 0.5) * 1.6, 0.04, (Math.random() - 0.5) * 1.6);
      g.add(p);
    }
    return g;
  },

  // ---- graveyard ----
  headstone() {
    const g = new THREE.Group();
    const s = M(0x9a978e);
    const slab = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.95, 0.14), s);
    slab.position.y = 0.48; g.add(slab);
    const top = new THREE.Mesh(cylinder(0.325, 0.325, 0.14, 8, 1, false, 0, Math.PI), s);
    top.rotation.set(Math.PI / 2, 0, 0); top.position.y = 0.95; g.add(top);
    g.rotation.z = (Math.random() - 0.5) * 0.16; // settled crooked
    return g;
  },
  crypt() {
    const g = new THREE.Group();
    const s = M(0x8f8b82);
    const body = new THREE.Mesh(new THREE.BoxGeometry(3, 2.8, 3.6), s);
    body.position.y = 1.4; g.add(body);
    const roof = new THREE.Mesh(cone(2.6, 1.2, 4), s);
    roof.position.y = 3.4; roof.rotation.y = Math.PI / 4; g.add(roof);
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.7, 0.12), M(0x3a352f));
    door.position.set(0, 0.85, 1.82); g.add(door);
    return g;
  },
  ironfence() {
    const g = new THREE.Group();
    const iron = M(0x2f3238);
    for (let i = 0; i < 6; i++) {
      const bar = new THREE.Mesh(cylinder(0.045, 0.045, 1.5, 4), iron);
      bar.position.set(i * 0.38 - 0.95, 0.75, 0); g.add(bar);
      const tip = new THREE.Mesh(cone(0.075, 0.22, 4), iron);
      tip.position.set(i * 0.38 - 0.95, 1.6, 0); g.add(tip);
    }
    const rail = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.07, 0.07), iron);
    rail.position.y = 1.25; g.add(rail);
    return g;
  },

  // ---- the void ----
  monolith() {
    const h = 5 + Math.random() * 7;
    const m = new THREE.Mesh(new THREE.BoxGeometry(1.2, h, 0.4), new THREE.MeshBasicMaterial({ color: 0x05050a }));
    m.position.y = h / 2; m.rotation.y = Math.random() * 3; return m;
  },
  obelisk() {
    const h = 6 + Math.random() * 5;
    const g = new THREE.Group();
    const mat = M(0x1a1a24);
    const shaft = new THREE.Mesh(cylinder(0.28, 0.55, h, 4), mat);
    shaft.position.y = h / 2; g.add(shaft);
    const tip = new THREE.Mesh(cone(0.3, 0.9, 4), mat);
    tip.position.y = h + 0.45; g.add(tip);
    return g;
  },
  floatcube() {
    const s = 0.6 + Math.random() * 1.1;
    const m = new THREE.Mesh(new THREE.BoxGeometry(s, s, s), new THREE.MeshBasicMaterial({ color: 0x6a5acd, wireframe: true }));
    m.position.y = 2 + Math.random() * 5;
    m.rotation.set(Math.random(), Math.random(), Math.random());
    return m;
  },

  // ---- flesh ----
  fleshpillar() {
    const g = new THREE.Group();
    const h = 2.5 + Math.random() * 3;
    const mat = M(0xa8544e);
    const body = new THREE.Mesh(cylinder(0.45, 0.7, h, 7), mat);
    body.position.y = h / 2; g.add(body);
    const bulb = new THREE.Mesh(sphere(0.62, 7, 5), mat);
    bulb.position.y = h; g.add(bulb);
    return g;
  },
  eyestalk() {
    const g = new THREE.Group();
    const h = 1.8 + Math.random() * 1.8;
    const stalk = new THREE.Mesh(cylinder(0.14, 0.22, h, 6), M(0x8a4a48));
    stalk.position.y = h / 2; g.add(stalk);
    const ball = new THREE.Mesh(sphere(0.36, 8, 6), M(0xf0e6d8));
    ball.position.y = h + 0.2; g.add(ball);
    const iris = new THREE.Mesh(sphere(0.17, 7, 5), new THREE.MeshBasicMaterial({ color: 0x1a0a0a }));
    iris.position.set(0, h + 0.2, 0.28); g.add(iris);
    return g;
  },
  ribarch() {
    const g = new THREE.Group();
    const bone = M(0xe4d8c4);
    for (let i = 0; i < 4; i++) {
      const rib = new THREE.Mesh(torus(2.2 + i * 0.35, 0.16, 5, 9, Math.PI), bone);
      rib.position.set(0, 0, i * 0.9 - 1.4);
      g.add(rib);
    }
    return g;
  },

  // ---- big timber ----
  bamboo() {
    const g = new THREE.Group();
    const cane = M(0x9cb04a);
    const n = 4 + Math.floor(Math.random() * 4);
    for (let i = 0; i < n; i++) {
      const h = 5 + Math.random() * 4;
      const c = new THREE.Mesh(cylinder(0.09, 0.11, h, 5), cane);
      c.position.set((Math.random() - 0.5) * 1.4, h / 2, (Math.random() - 0.5) * 1.4);
      c.rotation.z = (Math.random() - 0.5) * 0.12;
      g.add(c);
      const tuft = new THREE.Mesh(cone(0.5, 1.1, 4), M(0x6f8f36));
      tuft.position.set(c.position.x, h + 0.3, c.position.z); g.add(tuft);
    }
    return g;
  },

  // ---- arid ----
  saltcrust() {
    const g = new THREE.Group();
    const s = M(0xf4f2ea);
    for (let i = 0; i < 5; i++) {
      const p = new THREE.Mesh(cylinder(0.5 + Math.random() * 0.4, 0.5, 0.12, 6), s);
      p.position.set((Math.random() - 0.5) * 2, 0.06, (Math.random() - 0.5) * 2);
      g.add(p);
    }
    return g;
  },
  saltcairn() {
    const g = new THREE.Group();
    const s = M(0xe8e4d6);
    let y = 0;
    for (let i = 0; i < 5; i++) {
      const r = 0.42 - i * 0.06;
      const b = new THREE.Mesh(dodeca(r, 0), s);
      b.position.set((Math.random() - 0.5) * 0.12, y + r * 0.7, (Math.random() - 0.5) * 0.12);
      g.add(b); y += r * 1.3;
    }
    return g;
  },

  // ---- plains & farm ----
  grainsilo() {
    const g = new THREE.Group();
    const h = 9 + Math.random() * 4;
    const body = new THREE.Mesh(cylinder(2.2, 2.2, h, 12), M(0xc4c8cc));
    body.position.y = h / 2; g.add(body);
    const roof = new THREE.Mesh(cone(2.5, 1.8, 12), M(0x8a8f94));
    roof.position.y = h + 0.9; g.add(roof);
    return g;
  },
  windpump() {
    const g = new THREE.Group();
    const metal = M(0x9aa0a6);
    const h = 6.5;
    for (const [dx, dz] of [[0.5, 0.5], [-0.5, 0.5], [0.5, -0.5], [-0.5, -0.5]]) {
      const leg = new THREE.Mesh(cylinder(0.05, 0.08, h, 4), metal);
      leg.position.set(dx, h / 2, dz);
      leg.rotation.set(dz * 0.1, 0, -dx * 0.1);
      g.add(leg);
    }
    const hub = new THREE.Mesh(cylinder(0.22, 0.22, 0.2, 8), metal);
    hub.rotation.x = Math.PI / 2; hub.position.y = h + 0.3; g.add(hub);
    for (let i = 0; i < 8; i++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.4, 0.04), metal);
      const a = (i / 8) * Math.PI * 2;
      b.position.set(Math.cos(a) * 0.8, h + 0.3 + Math.sin(a) * 0.8, 0.14);
      b.rotation.z = a; g.add(b);
    }
    return g;
  },
  cratestack() {
    const g = new THREE.Group();
    const wood = M(0xb08a52);
    const n = 2 + Math.floor(Math.random() * 4);
    for (let i = 0; i < n; i++) {
      const c = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.55, 0.8), wood);
      c.position.set((Math.random() - 0.5) * 0.25, 0.28 + i * 0.56, (Math.random() - 0.5) * 0.25);
      c.rotation.y = (Math.random() - 0.5) * 0.3;
      g.add(c);
    }
    return g;
  },
  ladder() {
    const g = new THREE.Group();
    const wood = M(0xc0a068);
    for (const dx of [-0.22, 0.22]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 3.2, 0.07), wood);
      rail.position.set(dx, 1.6, 0); g.add(rail);
    }
    for (let i = 0; i < 7; i++) {
      const rung = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.05, 0.05), wood);
      rung.position.y = 0.35 + i * 0.42; g.add(rung);
    }
    g.rotation.z = 0.22; // leaning against something unseen
    return g;
  },

  // ---- cold ----
  serac() {
    const g = new THREE.Group();
    const ice = M(0xcfe8f4, { transparent: true, opacity: 0.9 });
    const n = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) {
      const h = 2.5 + Math.random() * 4;
      const b = new THREE.Mesh(new THREE.BoxGeometry(1.4 + Math.random(), h, 1.2 + Math.random()), ice);
      b.position.set((Math.random() - 0.5) * 2.2, h / 2, (Math.random() - 0.5) * 2.2);
      b.rotation.set((Math.random() - 0.5) * 0.2, Math.random() * 3, (Math.random() - 0.5) * 0.2);
      g.add(b);
    }
    return g;
  },

  // ---- old town / harbour ----
  well() {
    const g = new THREE.Group();
    const stone = M(0x9a958a);
    const ring = new THREE.Mesh(cylinder(0.9, 0.95, 1.0, 10), stone);
    ring.position.y = 0.5; g.add(ring);
    const wood = M(0x6b5334);
    for (const dx of [-0.8, 0.8]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.8, 0.12), wood);
      p.position.set(dx, 1.9, 0); g.add(p);
    }
    const roof = new THREE.Mesh(cone(1.3, 0.8, 4), M(0x7a4a3a));
    roof.position.y = 3.1; roof.rotation.y = Math.PI / 4; g.add(roof);
    return g;
  },
  bollard() {
    const g = new THREE.Group();
    const m = new THREE.Mesh(cylinder(0.22, 0.28, 0.7, 8), M(0x3a3f45));
    m.position.y = 0.35; g.add(m);
    const cap = new THREE.Mesh(sphere(0.24, 8, 5), M(0x3a3f45));
    cap.scale.y = 0.6; cap.position.y = 0.72; g.add(cap);
    return g;
  },
  crane() {
    const g = new THREE.Group();
    const steel = M(0xd4a03a);
    const h = 14 + Math.random() * 8;
    const mast = new THREE.Mesh(new THREE.BoxGeometry(1.1, h, 1.1), steel);
    mast.position.y = h / 2; g.add(mast);
    const jib = new THREE.Mesh(new THREE.BoxGeometry(14, 0.7, 0.7), steel);
    jib.position.set(4, h, 0); g.add(jib);
    const counter = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.2, 1.2), M(0x6a6f75));
    counter.position.set(-2.6, h, 0); g.add(counter);
    const cable = new THREE.Mesh(cylinder(0.05, 0.05, 6, 4), M(0x2a2a2a));
    cable.position.set(9, h - 3, 0); g.add(cable);
    return g;
  },

  // ---- fungal ----
  giantmushroom() {
    const g = new THREE.Group();
    const h = 2.5 + Math.random() * 3;
    const stem = new THREE.Mesh(cylinder(0.28, 0.45, h, 7), M(0xe8dcc0));
    stem.position.y = h / 2; g.add(stem);
    const capCol = [0xc04a3a, 0xa85ac0, 0xd08a3a][Math.floor(Math.random() * 3)];
    const cap = new THREE.Mesh(sphere(1.5, 9, 6, 0, Math.PI * 2, 0, Math.PI / 2), M(capCol));
    cap.scale.y = 0.7; cap.position.y = h; g.add(cap);
    return g;
  },
  toadstool() {
    const g = new THREE.Group();
    const n = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) {
      const h = 0.4 + Math.random() * 0.5;
      const x = (Math.random() - 0.5) * 0.9, z = (Math.random() - 0.5) * 0.9;
      const stem = new THREE.Mesh(cylinder(0.06, 0.09, h, 5), M(0xf0e8d8));
      stem.position.set(x, h / 2, z); g.add(stem);
      const cap = new THREE.Mesh(sphere(0.26, 7, 5, 0, Math.PI * 2, 0, Math.PI / 2), M(0xc03a34));
      cap.scale.y = 0.6; cap.position.set(x, h, z); g.add(cap);
    }
    return g;
  },

  // ---- machines & screens ----
  gear() {
    const g = new THREE.Group();
    const r = 1.2 + Math.random() * 1.8;
    const brass = M(0xb08a3a);
    const body = new THREE.Mesh(cylinder(r, r, 0.28, 14), brass);
    body.rotation.x = Math.PI / 2; body.position.y = r + 0.2; g.add(body);
    const teeth = 10;
    for (let i = 0; i < teeth; i++) {
      const a = (i / teeth) * Math.PI * 2;
      const t = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.36, 0.28), brass);
      t.position.set(Math.cos(a) * r, r + 0.2 + Math.sin(a) * r, 0);
      t.rotation.z = a; g.add(t);
    }
    const hub = new THREE.Mesh(cylinder(0.22, 0.22, 0.36, 8), M(0x6a5320));
    hub.rotation.x = Math.PI / 2; hub.position.y = r + 0.2; g.add(hub);
    return g;
  },
  pendulum() {
    const g = new THREE.Group();
    const brass = M(0xb08a3a);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.16, 5, 0.16), M(0x5a4a2a));
    frame.position.y = 2.5; g.add(frame);
    const arm = new THREE.Mesh(cylinder(0.05, 0.05, 3.4, 5), brass);
    arm.position.set(0, 2.9, 0); arm.rotation.z = 0.28; g.add(arm);
    const bob = new THREE.Mesh(cylinder(0.55, 0.55, 0.14, 12), brass);
    bob.rotation.x = Math.PI / 2; bob.position.set(0.95, 1.3, 0); g.add(bob);
    return g;
  },
  serverrack() {
    const g = new THREE.Group();
    const h = 2.2;
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.9, h, 1.1), M(0x24272c));
    body.position.y = h / 2; g.add(body);
    const led = [0x35d17a, 0x4cc2ff, 0xffb648];
    for (let i = 0; i < 9; i++) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.05, 0.04),
        new THREE.MeshBasicMaterial({ color: led[Math.floor(Math.random() * led.length)] }));
      strip.position.set(0, 0.25 + i * 0.22, 0.57); g.add(strip);
    }
    return g;
  },
  cablecoil() {
    const g = new THREE.Group();
    const c = M(0x1e2126);
    for (let i = 0; i < 3; i++) {
      const t = new THREE.Mesh(torus(0.55 - i * 0.11, 0.09, 5, 10), c);
      t.rotation.x = Math.PI / 2; t.position.y = 0.1 + i * 0.16; g.add(t);
    }
    return g;
  },
  crt() {
    const g = new THREE.Group();
    const shell = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.85, 0.9), M(0xb8b2a0));
    shell.position.y = 0.42; g.add(shell);
    // the screen is emissive so it glows like a dead channel
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.56),
      new THREE.MeshBasicMaterial({ color: Math.random() < 0.5 ? 0x9aa6b0 : 0x6a7a88 }));
    screen.position.set(0, 0.46, 0.46); g.add(screen);
    const ant = new THREE.Mesh(cylinder(0.02, 0.02, 1.1, 4), M(0x8a8a8a));
    ant.position.set(0.2, 1.35, 0); ant.rotation.z = -0.4; g.add(ant);
    g.rotation.y = Math.random() * Math.PI * 2;
    return g;
  },
  antenna() {
    const g = new THREE.Group();
    const metal = M(0x8f959b);
    const h = 7 + Math.random() * 5;
    const mast = new THREE.Mesh(cylinder(0.07, 0.12, h, 5), metal);
    mast.position.y = h / 2; g.add(mast);
    for (let i = 0; i < 4; i++) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(2.2 - i * 0.35, 0.05, 0.05), metal);
      bar.position.y = h * 0.55 + i * 0.7; g.add(bar);
    }
    return g;
  },
  blackmirror() {
    const g = new THREE.Group();
    const h = 2.6 + Math.random() * 3.4;
    const w = h * 0.62;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(w + 0.16, h + 0.16, 0.16), M(0x0a0a0e));
    frame.position.y = h / 2; g.add(frame);
    // A near-black, polished face.
    const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
      M(0x0b0d16, { shine: 0.5, size: 3 }));
    face.position.set(0, h / 2, 0.09); g.add(face);
    g.rotation.y = Math.random() * Math.PI * 2;
    return g;
  },

  // ---- seasonal woodland ----

  // ---- field crops ----
  sunflower() {
    const g = new THREE.Group();
    const stem = M(0x4a7a30);
    for (let i = 0; i < 5; i++) {
      const h = 1.5 + Math.random() * 0.6;
      const x = (Math.random() - 0.5) * 1.3, z = (Math.random() - 0.5) * 1.3;
      const s = new THREE.Mesh(cylinder(0.04, 0.05, h, 4), stem);
      s.position.set(x, h / 2, z); g.add(s);
      const head = new THREE.Mesh(cylinder(0.3, 0.3, 0.09, 9), M(0xe8c22a));
      head.rotation.x = Math.PI / 2.6; head.position.set(x, h + 0.1, z); g.add(head);
      const core = new THREE.Mesh(cylinder(0.14, 0.14, 0.11, 8), M(0x6a4a20));
      core.rotation.x = Math.PI / 2.6; core.position.set(x, h + 0.1, z + 0.04); g.add(core);
    }
    return g;
  },
  cornstalk() {
    const g = new THREE.Group();
    const c = M(0x7a9c3a);
    for (let i = 0; i < 6; i++) {
      const h = 1.9 + Math.random() * 0.6;
      const x = (Math.random() - 0.5) * 1.2, z = (Math.random() - 0.5) * 1.2;
      const s = new THREE.Mesh(cylinder(0.045, 0.06, h, 4), c);
      s.position.set(x, h / 2, z); g.add(s);
      for (let k = 0; k < 2; k++) {
        const leaf = new THREE.Mesh(cone(0.1, 0.9, 3), c);
        leaf.position.set(x, h * 0.6 + k * 0.35, z);
        leaf.rotation.set(0.5, k * 2.2, k ? 0.8 : -0.8);
        g.add(leaf);
      }
    }
    return g;
  },
  paddyterrace() {
    const g = new THREE.Group();
    const bund = M(0x6a5a3a);
    const water = M(0x8aa8b4, { transparent: true, opacity: 0.75 });
    for (let i = 0; i < 3; i++) {
      const w = 7 - i * 1.2;
      const pad = new THREE.Mesh(new THREE.BoxGeometry(w, 0.1, 3.4), water);
      pad.position.set(0, 0.5 + i * 0.7, i * 1.1); g.add(pad);
      const wall = new THREE.Mesh(new THREE.BoxGeometry(w, 0.7, 0.28), bund);
      wall.position.set(0, 0.2 + i * 0.7, i * 1.1 - 1.7); g.add(wall);
    }
    return g;
  },

  // ---- works & machinery ----
  excavator() {
    const g = new THREE.Group();
    const yellow = M(0xd8a82a);
    const dark = M(0x3a3f45);
    const tracks = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.8, 1.6), dark);
    tracks.position.y = 0.4; g.add(tracks);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.5, 1.5), yellow);
    cab.position.set(-0.4, 1.6, 0); g.add(cab);
    const boom = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.4, 0.4), yellow);
    boom.position.set(1.4, 2.4, 0); boom.rotation.z = -0.5; g.add(boom);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.35, 0.35), yellow);
    arm.position.set(3.0, 1.5, 0); arm.rotation.z = 0.7; g.add(arm);
    const bucket = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.7, 1.0), dark);
    bucket.position.set(3.7, 0.5, 0); g.add(bucket);
    return g;
  },
  windturbine() {
    const g = new THREE.Group();
    const white = M(0xeef0f2);
    const h = 26 + Math.random() * 16;
    const tower = new THREE.Mesh(cylinder(0.5, 1.1, h, 9), white);
    tower.position.y = h / 2; g.add(tower);
    const nacelle = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.9, 0.9), white);
    nacelle.position.y = h + 0.4; g.add(nacelle);
    for (let i = 0; i < 3; i++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.5, 13, 0.14), white);
      const a = (i / 3) * Math.PI * 2 + Math.random();
      blade.position.set(0.9, h + 0.4 + Math.sin(a) * 6.5, Math.cos(a) * 6.5);
      blade.rotation.x = -a;
      g.add(blade);
    }
    return g;
  },

  // ---- geothermal ----
  hotspring() {
    const g = new THREE.Group();
    const r = 1.6 + Math.random() * 1.6;
    const rim = new THREE.Mesh(torus(r, 0.28, 6, 12), M(0xc4a878));
    rim.rotation.x = Math.PI / 2; rim.position.y = 0.14; g.add(rim);
    const pool = new THREE.Mesh(circle(r, 14),
      M(0x4ac4d0, { transparent: true, opacity: 0.85 }));
    pool.rotation.x = -Math.PI / 2; pool.position.y = 0.16; g.add(pool);
    const steam = M(0xe4e8ea, { transparent: true, opacity: 0.3 });
    for (let i = 0; i < 3; i++) {
      const p = new THREE.Mesh(sphere(0.5 + i * 0.2, 6, 5), steam);
      p.position.set((Math.random() - 0.5) * 0.8, 0.9 + i * 0.8, (Math.random() - 0.5) * 0.8);
      g.add(p);
    }
    return g;
  },
  mudpot() {
    const g = new THREE.Group();
    const mud = M(0x6a5a48);
    const bowl = new THREE.Mesh(cylinder(0.9, 0.6, 0.35, 9), mud);
    bowl.position.y = 0.18; g.add(bowl);
    for (let i = 0; i < 3; i++) {
      const b = new THREE.Mesh(sphere(0.18 + Math.random() * 0.14, 6, 5), M(0x7d6a52));
      b.position.set((Math.random() - 0.5) * 0.7, 0.4, (Math.random() - 0.5) * 0.7);
      g.add(b);
    }
    return g;
  },

  // ---- fjord ----
  waterfall() {
    const g = new THREE.Group();
    const h = 14 + Math.random() * 14;
    const water = M(0xdcecf4, { transparent: true, opacity: 0.72 });
    const fall = new THREE.Mesh(new THREE.BoxGeometry(1.6, h, 0.35), water);
    fall.position.y = h / 2; g.add(fall);
    const pool = new THREE.Mesh(circle(2.2, 12), water);
    pool.rotation.x = -Math.PI / 2; pool.position.y = 0.06; g.add(pool);
    return g;
  },

  // ---- antiquity ----
  column() {
    const g = new THREE.Group();
    const h = 3 + Math.random() * 3.5;
    const stone = M(0xd8d0b8);
    const shaft = new THREE.Mesh(cylinder(0.34, 0.4, h, 10), stone);
    shaft.position.y = h / 2 + 0.2; g.add(shaft);
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.4, 1.1), stone);
    base.position.y = 0.2; g.add(base);
    if (Math.random() < 0.6) {                 // some still carry a capital
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.35, 1.0), stone);
      cap.position.y = h + 0.55; g.add(cap);
    }
    g.rotation.z = (Math.random() - 0.5) * 0.1;
    return g;
  },
  rubble() {
    const g = new THREE.Group();
    const stone = M(0xc0b89c);
    for (let i = 0; i < 6; i++) {
      const s = 0.25 + Math.random() * 0.5;
      const b = new THREE.Mesh(new THREE.BoxGeometry(s, s * 0.7, s * 0.9), stone);
      b.position.set((Math.random() - 0.5) * 2, s * 0.35, (Math.random() - 0.5) * 2);
      b.rotation.set(Math.random() * 0.4, Math.random() * 3, Math.random() * 0.4);
      g.add(b);
    }
    return g;
  },
  brokenarch() {
    const g = new THREE.Group();
    const stone = M(0xd0c8b0);
    for (const dx of [-1.8, 1.8]) {
      const h = dx < 0 ? 4.5 : 3.2;           // one side collapsed lower
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.9, h, 0.9), stone);
      p.position.set(dx, h / 2, 0); g.add(p);
    }
    const span = new THREE.Mesh(torus(1.8, 0.42, 5, 9, Math.PI * 0.62), stone);
    span.position.set(-0.3, 4.5, 0); span.rotation.z = 0.4; g.add(span);
    return g;
  },
  torii() {
    const g = new THREE.Group();
    const red = M(0xc0392b);
    for (const dx of [-1.5, 1.5]) {
      const p = new THREE.Mesh(cylinder(0.18, 0.22, 4.2, 8), red);
      p.position.set(dx, 2.1, 0); g.add(p);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.3, 0.4), red);
    lintel.position.y = 3.6; g.add(lintel);
    const top = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.34, 0.5), red);
    top.position.y = 4.25; g.add(top);
    return g;
  },
  pagoda() {
    const g = new THREE.Group();
    const wall = M(0xd8ccb4);
    const roof = M(0x8a3a30);
    let y = 0;
    for (let i = 0; i < 4; i++) {
      const w = 3.4 - i * 0.6;
      const body = new THREE.Mesh(new THREE.BoxGeometry(w, 1.6, w), wall);
      body.position.y = y + 0.8; g.add(body);
      const r = new THREE.Mesh(cone(w * 0.95, 0.8, 4), roof);
      r.position.y = y + 2.0; r.rotation.y = Math.PI / 4; g.add(r);
      y += 2.2;
    }
    return g;
  },

  // ---- airfield ----
  hangar() {
    const g = new THREE.Group();
    const shell = M(0xa8adb2);
    const body = new THREE.Mesh(cylinder(6, 6, 14, 12, 1, false, 0, Math.PI), shell);
    body.rotation.z = Math.PI / 2; body.rotation.y = Math.PI / 2; g.add(body);
    const back = new THREE.Mesh(circle(6, 12, 0, Math.PI), M(0x8a9096));
    back.position.z = -7; back.rotation.z = 0; g.add(back);
    return g;
  },
  windsock() {
    const g = new THREE.Group();
    const pole = new THREE.Mesh(cylinder(0.06, 0.09, 4.2, 6), M(0x9aa0a6));
    pole.position.y = 2.1; g.add(pole);
    const sock = new THREE.Mesh(cylinder(0.45, 0.22, 1.8, 8, 1, true), M(0xe86a1f));
    sock.rotation.z = Math.PI / 2; sock.position.set(1.0, 4.0, 0); g.add(sock);
    return g;
  },
  runwaylight() {
    const g = new THREE.Group();
    const post = new THREE.Mesh(cylinder(0.05, 0.06, 0.5, 5), M(0x6a6f75));
    post.position.y = 0.25; g.add(post);
    const lamp = new THREE.Mesh(sphere(0.13, 6, 5),
      new THREE.MeshBasicMaterial({ color: Math.random() < 0.5 ? 0x4cc2ff : 0xffd24a }));
    lamp.position.y = 0.55; g.add(lamp);
    return g;
  },

  // ---- bone, paper, chess ----
  femur() {
    const g = new THREE.Group();
    const bone = M(0xe8dcc4);
    const shaft = new THREE.Mesh(cylinder(0.11, 0.11, 1.5, 6), bone);
    shaft.rotation.z = Math.PI / 2; shaft.position.y = 0.14; g.add(shaft);
    for (const dx of [-0.78, 0.78]) {
      const knob = new THREE.Mesh(sphere(0.2, 6, 5), bone);
      knob.position.set(dx, 0.16, 0); g.add(knob);
    }
    g.rotation.y = Math.random() * Math.PI * 2;
    return g;
  },
  papercrane() {
    const g = new THREE.Group();
    const paper = M(0xf4f0e8, { side: THREE.DoubleSide });
    const body = new THREE.Mesh(cone(0.4, 0.9, 4), paper);
    body.rotation.z = Math.PI / 2; body.position.y = 0.5; g.add(body);
    for (const s of [1, -1]) {
      const wing = new THREE.Mesh(cone(0.34, 1.2, 3), paper);
      wing.position.set(0, 0.72, s * 0.32);
      wing.rotation.set(s * 1.1, 0, Math.PI / 2.2);
      g.add(wing);
    }
    const neck = new THREE.Mesh(cone(0.1, 0.7, 4), paper);
    neck.position.set(0.55, 0.85, 0); neck.rotation.z = -0.9; g.add(neck);
    return g;
  },
  paperfold() {
    const g = new THREE.Group();
    const paper = M(0xeae4d8, { side: THREE.DoubleSide });
    for (let i = 0; i < 3; i++) {
      const p = new THREE.Mesh(cone(0.45 + Math.random() * 0.3, 0.9, 4), paper);
      p.position.set((Math.random() - 0.5) * 1.2, 0.45, (Math.random() - 0.5) * 1.2);
      p.rotation.set((Math.random() - 0.5) * 0.5, Math.random() * 3, (Math.random() - 0.5) * 0.5);
      g.add(p);
    }
    return g;
  },
  chesspawn() {
    const g = new THREE.Group();
    const mat = M(Math.random() < 0.5 ? 0xf0ece4 : 0x24242a);
    const base = new THREE.Mesh(cylinder(0.55, 0.75, 0.3, 12), mat);
    base.position.y = 0.15; g.add(base);
    const body = new THREE.Mesh(cylinder(0.22, 0.45, 1.3, 12), mat);
    body.position.y = 1.0; g.add(body);
    const head = new THREE.Mesh(sphere(0.36, 10, 7), mat);
    head.position.y = 1.9; g.add(head);
    return g;
  },
  chessrook() {
    const g = new THREE.Group();
    const mat = M(Math.random() < 0.5 ? 0xf0ece4 : 0x24242a);
    const base = new THREE.Mesh(cylinder(0.7, 0.9, 0.35, 12), mat);
    base.position.y = 0.18; g.add(base);
    const body = new THREE.Mesh(cylinder(0.6, 0.7, 1.9, 12), mat);
    body.position.y = 1.3; g.add(body);
    for (let i = 0; i < 5; i++) {              // crenellations
      const a = (i / 5) * Math.PI * 2;
      const c = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.4, 0.24), mat);
      c.position.set(Math.cos(a) * 0.46, 2.45, Math.sin(a) * 0.46);
      g.add(c);
    }
    return g;
  }
};

export function buildArtifact(type) { return builders[type] ? builders[type]() : null; }

// ---- landmarks: named points along a route (enriched GPX routes) ----------
// Every landmark gets a labelled signpost by the road; some kinds add a bigger
// prop further off-side so the real-world feature reads at riding speed.

function labelBoard(text) {
  const canvas = document.createElement('canvas');
  canvas.width = 256; canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#1d3b2a'; ctx.fillRect(0, 0, 256, 64);
  ctx.strokeStyle = '#e8e2d0'; ctx.lineWidth = 4; ctx.strokeRect(2, 2, 252, 60);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 30px sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 34, 240); // maxWidth squeezes long labels to fit
  const tex = new THREE.CanvasTexture(canvas);
  return new THREE.Mesh(
    new THREE.PlaneGeometry(2.4, 0.6),
    new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide })
  );
}

// ---- what only Mirror Island has ----
Object.assign(builders, {
  beachhut() { // striped, on a low step, facing the road
    const g = new THREE.Group(), c = [0xc8482f, 0x2f7a86, 0xe0a83a, 0x5a8a5a][Math.floor(Math.random() * 4)], w = M(0xf6ecd4), s = M(c), W = 2.4, H = 2.3;
    const put = (geo, m, x, y, z) => { const q = new THREE.Mesh(geo, m); q.position.set(x, y, z); g.add(q); return q; };
    put(new THREE.BoxGeometry(W, H, 2.2), w, 0, H / 2 + 0.2, 0); put(new THREE.BoxGeometry(W + 0.3, 0.2, 3), M(0xb98a5a), 0, 0.1, 0.3);
    for (let i = 0; i < 4; i++) put(new THREE.BoxGeometry(0.3, H, 2.24), s, -0.9 + i * 0.6, H / 2 + 0.2, 0);
    const r = new THREE.Shape([[-W / 2 - 0.2, 0], [W / 2 + 0.2, 0], [0, 1]].map(([x, y]) => new THREE.Vector2(x, y))), roof = new THREE.ExtrudeGeometry(r, { depth: 2.7, bevelEnabled: false }); put(roof, s, 0, H + 0.2, -1.3);
    put(new THREE.BoxGeometry(0.85, 1.75, 0.06), M(0x6a4632), 0, 1.1, 1.13); return g;
  },
  parasol() {
    const g = new THREE.Group(), c = [0xc8482f, 0x2f7a86, 0xe0a83a][Math.floor(Math.random() * 3)], pole = new THREE.Mesh(cylinder(0.03, 0.03, 2.2, 6), M(0x8a5a36)); pole.position.y = 1.1; g.add(pole);
    for (let i = 0; i < 8; i++) { const m = new THREE.Mesh(new THREE.ConeGeometry(1.3, 0.55, 3, 1, true, (i * Math.PI) / 4, Math.PI / 4), M(i % 2 ? 0xf6ecd4 : c, { side: THREE.DoubleSide })); m.position.y = 2.1; g.add(m); }
    const bed = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.12, 1.7), M(0xf0dcb2)); bed.position.set(1, 0.35, 0); g.add(bed); return g;
  },
  flagpole() {
    const g = new THREE.Group(), pole = new THREE.Mesh(cylinder(0.05, 0.08, 7, 7), M(0xf0e4c4)), ball = new THREE.Mesh(sphere(0.16), M(0xe0b040, { shine: 0.4 })); pole.position.y = 3.5; ball.position.y = 7.1; g.add(pole, ball);
    const f = new THREE.Shape([[0, 0], [0, 1.1], [2.4, 0.55]].map(([x, y]) => new THREE.Vector2(x, y))), flag = new THREE.Mesh(new THREE.ShapeGeometry(f), M([0xc8482f, 0x2f7a86, 0xe0a83a, 0x5a4a8a][Math.floor(Math.random() * 4)], { side: THREE.DoubleSide, sway: 0.02 })); flag.position.y = 5.8; g.add(flag); return g;
  },
  pavilion() { // a little iron and glass palace under a dome
    const g = new THREE.Group(), R = 5 + Math.random() * 2, glass = M([0x9cc8c4, 0xb4d0b8, 0xe4c890][Math.floor(Math.random() * 3)], { shine: 0.25 }), iron = M(0x2f6a62), gold = M(0xe0b040, { shine: 0.4 }), n = 12;
    const add = (geo, m, x, y, z) => { const q = new THREE.Mesh(geo, m); q.position.set(x, y, z); g.add(q); return q; };
    add(cylinder(R + 0.8, R + 1.2, 0.8, 24), M(0xe6d6b0), 0, 0.4, 0); add(cylinder(R, R, 5, 24), glass, 0, 3.2, 0); add(cylinder(R + 0.4, R + 0.4, 0.5, 24), M(0xf4e6c4), 0, 5.8, 0);
    add(new THREE.SphereGeometry(R, 28, 12, 0, 6.2832, 0, Math.PI / 2), glass, 0, 6, 0); add(cylinder(1, 1.1, 1.6, 12), M(0xf4e6c4), 0, R + 6.6, 0); add(cone(1.3, 1.8, 12), gold, 0, R + 8.3, 0);
    for (let i = 0; i < n; i++) { const a = (i / n) * 6.2832; add(cylinder(0.16, 0.2, 5.4, 7), iron, Math.cos(a) * R, 3.1, Math.sin(a) * R); const rib = add(new THREE.TorusGeometry(R + 0.05, 0.1, 5, 14, Math.PI / 2), iron, 0, 6, 0); rib.rotation.y = a; }
    return g;
  },
  kelp() {
    const g = new THREE.Group(); for (let i = 0; i < 6; i++) { const h = 3 + Math.random() * 5, m = new THREE.Mesh(new THREE.PlaneGeometry(0.35, h, 1, 8), M([0x3f7a4a, 0x5a8a3c, 0x2f6a56][i % 3], { side: THREE.DoubleSide, sway: 0.06 })); m.geometry.translate(0, h / 2, 0); m.position.set((Math.random() - 0.5) * 2, 0, (Math.random() - 0.5) * 2); m.rotation.y = Math.random() * 6; g.add(m); } return g;
  },
  coral() {
    const g = new THREE.Group(), c = [0xe0705a, 0xf0a878, 0xd87a9a, 0xe8c060][Math.floor(Math.random() * 4)], mat = M(c);
    const arm = (x, y, z, a, b, l, r, n) => { const X = x + Math.cos(b) * Math.sin(a) * l, Y = y + Math.cos(a) * l, Z = z + Math.sin(b) * Math.sin(a) * l, m = new THREE.Mesh(cylinder(r * 0.75, r, l, 6), mat); m.position.set((x + X) / 2, (y + Y) / 2, (z + Z) / 2); m.quaternion.setFromUnitVectors(_up, new THREE.Vector3(X - x, Y - y, Z - z).normalize()); g.add(m); if (n) for (let i = 0; i < 3; i++) arm(X, Y, Z, a * 0.5 + 0.35 + Math.random() * 0.3, b + (i * 6.28) / 3 + Math.random(), l * 0.72, r * 0.72, n - 1); };
    arm(0, -0.2, 0, 0.05, 0, 0.9, 0.2, 3); return g;
  },
});
// Every prop type a biome may reference. buildArtifacts skips unknown types
// silently, so scripts/biometest.mjs checks biome data against this list.
export const ARTIFACT_TYPES = Object.keys(builders);

const landmarkProps = {
  town: cottageRow,
  peak: summit,
  water() {
    const m = new THREE.Mesh(circle(19, 24), M(0x2f9a96, { kind: 'water' }));
    m.geometry.rotateX(-Math.PI / 2); return m; // the shape lies flat, so turning it to face the road keeps it level
  },
  church: chapel,
  bridge() {
    // Portal frame over the road at the landmark itself (not off-side).
    const g = new THREE.Group();
    const grey = M(0x6f6a64);
    for (const s of [1, -1]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.8, 5, 0.8), grey);
      pillar.position.set(s * 3.4, 2.5, 0); g.add(pillar);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(8.4, 0.7, 1.2), grey);
    beam.position.y = 5.1; g.add(beam);
    return g;
  }
};

export function buildLandmarks(profile, ground = null) {
  const root = new THREE.Group();
  for (const lm of profile.landmarks || []) {
    const st = profileAt(profile, lm.at);
    const latX = -Math.sin(st.heading), latZ = Math.cos(st.heading);
    // Board normal faces back along the direction of travel, so it reads on
    // approach; the profile heading already flips for reverse rides.
    const faceRider = -(st.heading + Math.PI / 2);

    const sign = new THREE.Group();
    const post = new THREE.Mesh(cylinder(0.06, 0.06, 2.4, 6), M(0x8a8a8a));
    post.position.y = 1.2; sign.add(post);
    const board = labelBoard(lm.label);
    board.position.y = 2.1; sign.add(board);
    sign.position.set(st.x - latX * 6, st.y, st.z - latZ * 6);
    sign.rotation.y = faceRider;
    root.add(sign);

    const buildProp = landmarkProps[lm.kind];
    if (buildProp) {
      const prop = buildProp();
      const off = lm.kind === 'bridge' ? 0 : (lm.kind === 'peak' ? 60 : 25);
      const x = st.x - latX * off, z = st.z - latZ * off;
      const y = off ? (ground?.heightAt(x, z) ?? st.y) + (lm.kind === 'water' ? 0.12 : 0) : st.y; // a bridge sits on the road
      prop.position.set(x, y, z);
      prop.rotation.y = faceRider;
      prop.traverse((o) => { if (o.isMesh && lm.kind !== 'water') o.castShadow = true; });
      root.add(prop);
    }
  }
  return root;
}

// ---- standing things beside the road ----
// How far from the road's edge each kind stands, for those that need a place of
// their own. Everything else spreads out by its size.
const NEAR = {
  building: [7.4, 7.6], timberhouse: [6.5, 8.5], house: [9, 20], suburban: [9, 20], villa: [22, 60], barn: [18, 50], boathouse: [16, 40],
  beachhut: [6, 7], parasol: [10, 24], flagpole: [2, 2.6], pavilion: [16, 60], kelp: [5, 40], coral: [4, 24],
  streetlamp: [1.6, 1.8], lantern: [1.8, 2.6], bollard: [1.4, 1.6], runwaylight: [1.2, 1.4], seapost: [1.4, 1.4],
  fence: [2.4, 4], hedge: [2.6, 7], stonewall: [2.2, 6], mailbox: [1.6, 2], ironfence: [2.6, 5], vinerow: [4, 60], lavenderrow: [3.4, 45], wheat: [2, 32], sunflower: [2, 34], cornstalk: [2, 34], factory: [16, 50], container: [5, 18],
  sailboat: [60, 420], fjordcliff: [45, 120], karsttower: [35, 160], mesa: [60, 240], windturbine: [40, 200], quarryface: [22, 60],
};
// These stand in line with the road, their front towards it.
const FACING = new Set(['beachhut', 'building', 'timberhouse', 'house', 'villa', 'boathouse', 'streetlamp', 'fence', 'hedge', 'stonewall', 'ironfence', 'vinerow', 'lavenderrow', 'seapost', 'factory', 'container', 'headstone', 'quarryface', 'torii']);
const TREES = new Set(['deciduous', 'autumntree', 'cherrytree', 'olivetree', 'fruittree', 'jungletree', 'acacia', 'mangrove', 'cypresstree', 'palm', 'pine', 'snowpine', 'redwood', 'cypress', 'bamboo']);
const FIELD = new Set(['wheat', 'sunflower', 'cornstalk', 'lavenderrow', 'vinerow']); // sown close, right up to the road
const VARIANTS = 4, STRETCH = 40, ROAD_HALF = 2.6;
const _box = new THREE.Box3(), _up = new THREE.Vector3(0, 1, 0);

// Four versions of each kind, built the first time it is needed.
export function library() {
  const made = new Map(), sizes = new Map();
  return {
    parts(name) {
      if (made.has(name)) return made.get(name);
      const parts = bake(builders[name.split('#')[0]]()); made.set(name, parts); return parts;
    },
    size(name) { // how tall, and how far it spreads from its middle
      if (!sizes.has(name)) { _box.makeEmpty(); for (const { geometry } of this.parts(name)) { geometry.computeBoundingBox(); _box.union(geometry.boundingBox); } sizes.set(name, { tall: Math.max(0.3, _box.max.y), wide: Math.max(_box.max.x, -_box.min.x, _box.max.z, -_box.min.z), thin: Math.min(_box.max.x, -_box.min.x, _box.max.z, -_box.min.z) }); }
      return sizes.get(name);
    },
  };
}

export function matrixAt(x, y, z, turn, scale) { return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(_up, turn), new THREE.Vector3(scale, scale, scale)); }

// Things for one stretch of road. sea: { level, side } from the ground, where there is water.
function standing(profile, ground, lib, more) {
  // nothing in front of a tunnel, a doorway or a waterfall
  const keep = [...(profile.gaps || []).map((g) => [g, 7]), ...(profile.landmarks || []).filter((l) => l.kind === 'waterfall').map((l) => [l.at, 26]), ...profile.points.filter((p, i, all) => i && !!p.built !== !!all[i - 1].built).map((p) => [p.s, 9])], nearMouth = (s) => keep.some(([at, d]) => Math.abs(s - at) < d);
  const taken = (x, z) => profile.clear?.some((c) => Math.hypot(c.x - x, c.z - z) < c.r); // a landmark stands there
  return (index, rnd) => {
    const out = [], from = Math.max(6, index * STRETCH), to = Math.min(profile.totalLength, (index + 1) * STRETCH);
    const st0 = profileAt(profile, (from + to) / 2), biome = BIOMES[st0.biomeId] || BIOMES.mojave;
    const list = ground?.sea && biome.water ? [...biome.artifacts, { type: 'sailboat', density: 0.25 }, { type: 'seapost', every: 5 }] : biome.artifacts;
    list.forEach((a, kind) => {
      if (!builders[a.type]) return;
      // thick here, thin there: things in nature stand in groups
      const crowd = a.every ? 1 : (TREES.has(a.type) ? 3 : FIELD.has(a.type) ? 7 : 2.4) * (1 + 0.85 * Math.sin(from * 0.021 + kind * 2.1) * Math.sin(from * 0.0083 + kind * 1.3));
      for (const side of [1, -1]) {
        const spots = [];
        if (a.every) for (let s = Math.ceil(from / a.every) * a.every; s < to; s += a.every) spots.push(s);
        else { let n = a.density * (STRETCH / 100) * crowd * more; n = Math.floor(n) + (rnd() < n % 1 ? 1 : 0); for (let i = 0; i < n; i++) spots.push(from + rnd() * (to - from)); }
        for (const s of spots) {
          const name = `${a.type}#${Math.floor(rnd() * VARIANTS)}`, wet = a.type === 'sailboat', facing = FACING.has(a.type), scale = a.every || NEAR[a.type] ? (wet ? 1 + rnd() : 1) : (TREES.has(a.type) ? 1.35 : 0.85) + rnd() * 0.75;
          if ((wet || a.type === 'seapost') && ground.sea.side && side !== ground.sea.side) continue;
          const st = profileAt(profile, s), under = st.built === 'glass'; if ((st.built && !under) || nearMouth(s)) continue;
          const lx = -Math.sin(st.heading), lz = Math.cos(st.heading), near = NEAR[a.type], size = lib.size(name), tall = size.tall * scale, room = size.wide * scale * (TREES.has(a.type) ? 0.5 : 1) + 0.7;
          const off = ROAD_HALF + (near ? near[0] + rnd() * (near[1] - near[0]) : Math.max(room, Math.min(1.6 + tall * 0.4, 9)) + Math.pow(rnd(), 1.7) * Math.min(130, 8 + tall * 13)), x = st.x + lx * off * side, z = st.z + lz * off * side; if (taken(x, z)) continue;
          if (ground && ground.roadDistance(x, z) < Math.min(off - 0.6, near ? near[0] + 1 : 6)) continue; // the course comes past here again
          // Stand on the lowest ground under it, so nothing hovers on a slope.
          const r = Math.min(3, tall / 3);
          let y = off < ROAD_HALF + 3 ? st.y - 0.05 : ground ? Math.min(...[[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].map(([p, q]) => ground.heightAt(x + p, z + q) ?? st.y)) : st.y;
          if (ground?.sea) { if (wet) { if (y > ground.sea.level - 1.5) continue; y = ground.sea.level - 0.25; } else if (y < ground.sea.level + 0.15 && !under) continue; }
          out.push({ model: name, matrix: matrixAt(x, y, z, facing ? Math.atan2(side * Math.sin(st.heading), -side * Math.cos(st.heading)) : rnd() * Math.PI * 2, scale), x, y, z, tall, thick: size.thin * scale, tree: TREES.has(a.type) });
        }
      }
    });
    return out;
  };
}

const spotsAlong = (profile, step) => Array.from({ length: Math.max(1, Math.ceil(profile.totalLength / step)) }, (_, i) => profileAt(profile, (i + 0.5) * step));

// Returns { update(position) }. reach: metres; more: how thick the world is.
export function buildArtifacts(scene, profile, ground = null, { reach = 700, cover = 60, more = 1.4, shadow = true } = {}) {
  const lib = library();
  const big = new Scatter(scene, { spots: spotsAlong(profile, STRETCH), reach, shadow, fill: standing(profile, ground, lib, more), model: (n) => lib.parts(n) });

  // Tufts, flowers, pebbles and leaves, close by only.
  const STEP = 8, kinds = new Map(), models = new Map();
  const kindOf = (id) => {
    if (!kinds.has(id)) { const b = BIOMES[id] || BIOMES.mojave, c = groundCover(b.cover, b.ground); if (c) c.models.forEach((m, i) => models.set(`${id}#${i}`, m)); kinds.set(id, c); }
    return kinds.get(id);
  };
  const small = cover && new Scatter(scene, {
    spots: spotsAlong(profile, STEP), reach: cover, model: (n) => models.get(n)(),
    fill(index, rnd) {
      const id = profileAt(profile, (index + 0.5) * STEP).biomeId, k = kindOf(id), out = [];
      if (!k) return out;
      const all = k.odds.reduce((a, b) => a + b, 0);
      for (let i = 0; i < k.n * 2; i++) {
        const side = i % 2 ? 1 : -1, o = 0.12 + Math.pow(rnd(), 1.8) * 13, st = profileAt(profile, (index + rnd()) * STEP), off = (ROAD_HALF + o) * side;
        if (st.built) continue;
        const x = st.x - Math.sin(st.heading) * off, z = st.z + Math.cos(st.heading) * off;
        if (ground && ground.roadDistance(x, z) < ROAD_HALF) continue;
        const y = Math.max(o < 1.3 ? st.y + 0.04 - o * 0.14 : -Infinity, ground?.heightAt(x, z) ?? st.y - 0.2);
        if (ground?.sea && y < ground.sea.level) continue;
        let r = rnd() * all, m = 0; while ((r -= k.odds[m]) > 0) m++;
        out.push({ model: `${id}#${m}`, matrix: matrixAt(x, y - 0.02, z, rnd() * 6.283, 0.75 + rnd() * 0.7) });
      }
      return out;
    },
  });
  return {
    update(p) { big.update(p); if (small) small.update(p); },
    clear: clearance(big), things: standingNear(big)
  };
}
// What stands within r metres: [{ x, z, r: how thick it is at the foot }].
export const standingNear = (big) => (p, r) => { const out = []; big.spots.forEach((s, i) => { if (big.made.has(i) && Math.hypot(s.x - p.x, s.z - p.z) < r + 30) for (const o of big.made.get(i)) if (Math.hypot(o.x - p.x, o.z - p.z) < r) out.push({ x: o.x, z: o.z, r: o.tree ? 0.4 : o.thick, tall: o.tall }); }); return out; };
// How much of the way from the rider to a camera is free of trees and walls, 0 to 1.
export const clearance = (big) => (from, to) => {
      const near = []; big.spots.forEach((s, i) => { if (Math.hypot(s.x - from.x, s.z - from.z) < 60 && big.made.has(i)) near.push(...big.made.get(i)); });
      for (let k = 1; k <= 10; k++) {
        const x = from.x + (to.x - from.x) * k / 10, y = from.y + 1 + (to.y - from.y - 1) * k / 10, z = from.z + (to.z - from.z) * k / 10;
        for (const o of near) { const up = (y - o.y) / o.tall; if (up > -0.1 && up < 1.05 && Math.hypot(o.x - x, o.z - z) < 0.35 + (o.tree ? (up < 0.3 ? 0.25 : Math.max(o.thick, o.tall * 0.25)) : o.thick)) return (k - 1) / 10; }
      }
      return 1;
};
