// The animals and contraptions you have met on the road, as a page of tiles.
import * as THREE from 'three';
import { div, el, btn, screen } from './dom.js';
import { getState } from '../state.js';
import { COMPANY } from '../game/company.js';
import { buildCreature } from '../world/creatures.js';
import { PaintMaterial, Picture } from '../world/paint.js';
import { resolveQuality } from '../world/quality.js';
import { format } from '../game/units.js';
import { t, num, fmtDate } from '../i18n.js';

// id -> { n: times met, first: date }
export function met() {
  const out = {}; for (const a of getState().activities) for (const m of a.met || []) if (COMPANY[m.id]) { const x = (out[m.id] ||= { n: 0, first: a.date }); x.n++; if (a.date < x.first) x.first = a.date; } return out;
}

const drawn = new Map(); // pictures drawn since the app opened
// Draws each figure once, in the ride's own style.
async function draw(ids, done, alive) {
  const todo = ids.filter((id) => { if (drawn.has(id)) done(id, drawn.get(id)); return !drawn.has(id); }); if (!todo.length) return;
  const w = 360, h = 240, r = new THREE.WebGLRenderer({ antialias: false }), q = resolveQuality(getState().settings.graphicsQuality); r.setSize(w, h, false); r.shadowMap.enabled = q.shadows !== false; r.setClearColor(0xbfd8d4);
  const pic = new Picture(r, q), cam = new THREE.PerspectiveCamera(30, w / h, 0.1, 400); pic.setSize();
  try {
    for (const id of todo) {
      await new Promise((ok) => setTimeout(ok)); if (!alive()) return;
      const s = new THREE.Scene(), sun = new THREE.DirectionalLight(0xfff0cc, 2.6), c = COMPANY[id], up = c.way === 'verge' || c.way === 'road' || c.way === 'rail', a = buildCreature(id, 0); s.add(new THREE.HemisphereLight(0xe6f0e4, 0xa07c98, 1.6), sun, a.group);
      for (let i = 0; i < 40; i++) a.update(0.05, (c.kmh[1] / 3.6) * 0.8, 2 + i * 0.05); a.group.updateMatrixWorld(true);
      const box = new THREE.Box3(); a.group.traverse((o) => { if (o.isMesh && o.parent.name !== 'smoke') box.expandByObject(o); }); const mid = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3()), far = Math.max(size.x * 0.95, size.y * 1.35, size.z * 0.8) / 0.62;
      if (id === 'train') mid.x = 0; cam.position.set(mid.x + far * 0.62, mid.y + far * (up ? 0.22 : c.way === 'air' ? 0.55 : 0.08), mid.z + far * 0.78); if (id === 'train') cam.position.set(9, 3.4, 10); cam.lookAt(mid); cam.updateProjectionMatrix();
      sun.position.set(mid.x + size.x, mid.y + size.y * 2 + 4, mid.z + size.x + 3); sun.target.position.copy(mid); s.add(sun.target);
      if (up || c.way === 'sea') { const floor = new THREE.Mesh(new THREE.CircleGeometry(300, 40), new PaintMaterial(up ? { color: 0x8fae5a, size: 1.2 } : { color: 0x1f9e97, kind: 'water' })); floor.rotation.x = -Math.PI / 2; s.add(floor); }
      pic.render(s, cam); const src = r.domElement.toDataURL('image/webp', 0.8); drawn.set(id, src); done(id, src);
      s.traverse((o) => { o.geometry?.dispose(); if (o.isMesh) o.material.dispose(); });
    }
  } finally { pic.dispose(); r.dispose(); r.forceContextLoss(); }
}

export function renderCompany(ctx) {
  const seen = met(), u = getState().settings.units, all = globalThis.__bmbrShowAll, ids = Object.keys(COMPANY).filter((id) => seen[id] || all), have = Object.keys(seen).length, kmh = (k) => { const x = format('speed', k / 3.6, u); return `${num(parseFloat(x.value))} ${x.symbol}`; }, pics = new Map(); let open = true; ctx.onCleanup(() => { open = false; });
  const tiles = ids.map((id) => {
    const m = seen[id], c = COMPANY[id], img = el('img', { alt: '', width: 360, height: 240 }); pics.set(id, img); const name = c.name();
    return div({ class: 'company-tile' }, [img, el('strong', {}, name[0].toLocaleUpperCase() + name.slice(1)), el('span', {}, m ? t.n('Met {n} time, first on {date}', 'Met {n} times, first on {date}', m.n, { date: fmtDate(m.first) }) : ''), el('span', {}, t('Keeps up {cruise}, at most {top}', { cruise: kmh(c.kmh[1]), top: kmh(c.kmh[2]) }))]);
  });
  draw(ids, (id, src) => { pics.get(id).src = src; }, () => open).catch((e) => console.warn('Not drawn:', e.message));
  return screen(t('Company on the road'), ctx, [
    div({ class: 'hint' }, have ? t('You have met {n} of {all}. Each belongs to certain worlds, and to certain speeds.', { n: num(have), all: num(Object.keys(COMPANY).length) }) : t('Now and then an animal or a contraption keeps you company for a while. The ones you meet are collected here. Go for a ride to meet the first.')),
    have ? null : btn(t('Choose a route'), () => ctx.router.go('routes')),
    div({ class: 'company-grid' }, tiles)
  ].filter(Boolean), { backTo: 'history' });
}
