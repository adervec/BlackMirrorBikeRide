// The graphics settings, with the world itself beside them: a short piece of a
// course that rolls by and is drawn again, at once, whenever a part is changed.
import { div, h, el, btn, checkbox, tiles } from './dom.js';
import { getState, save, activeRider, activeBike, activePlayer } from '../state.js';
import { PARTS, levelsOf, levelName, qualityOptions } from '../world/quality.js';
import { buildProfile } from '../routes/virtualRoute.js';
import { resolveSkybox } from '../routes/skyboxes.js';
import { t, num } from '../i18n.js';

const SCENES = [ // course, metres in, view
  ['bundled-coastal-cruise', 880, 'chase'], ['bundled-alpine-hairpins', 3200, 'rear'], ['bundled-demo-countryside', 760, 'side'], ['bundled-redwood-run', 1200, 'chase'],
];

export function graphicsCard(ctx) {
  const s = getState(), S = s.settings; let world = null, raf = 0, gone = false, wait = 0, turn = 0, scene = 0, slow = 0;
  const box = div({ class: 'gfx-view' }), fps = el('strong', { class: 'gfx-fps', role: 'status' }), parts = div({ class: 'gfx-parts' }), presets = div();

  async function build() {
    const mine = ++turn, [{ WorldScene }, { loadBody }] = await Promise.all([import('../world/scene.js'), import('../world/body.js')]);
    await loadBody().catch(() => {}); if (gone || mine !== turn || !box.clientWidth) return;
    cancelAnimationFrame(raf); world?.dispose(); box.replaceChildren(fps); fps.textContent = '';
    const pick = SCENES[scene % SCENES.length], course = s.routes.find((r) => r.id === pick[0]) || s.routes.find((r) => !r.city); if (!course) return;
    const profile = buildProfile(course), from = Math.min(pick[1], profile.totalLength * 0.5); let at = from, last = 0, n = 0, since = 0;
    world = new WorldScene(box); world.build(profile, course, { rider: activeRider(), bike: activeBike(), player: activePlayer(), decals: s.decals, skyboxDef: resolveSkybox(course.skybox, s.customSkyboxes) }); world.setCameraMode(pick[2]);
    const frame = (now) => {
      if (gone) return; raf = requestAnimationFrame(frame); if (document.hidden) { last = 0; return; }
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 0; last = now; at = at > from + 260 ? from : at + dt * 7;
      world.update(dt, at, { speed: 7, cadence: 82, power: 170 });
      if (!since) since = now; n++; if (now - since > 1000) { slow = (n * 1000) / (now - since); fps.textContent = t('{n} pictures a second here', { n: num(slow) }); since = now; n = 0; }
    };
    raf = requestAnimationFrame(frame);
  }
  const again = () => { clearTimeout(wait); wait = setTimeout(() => build().catch((e) => console.warn('No preview:', e.message)), 250); };
  const changed = () => { save(); again(); };

  function draw() {
    const now = levelsOf(S), base = levelsOf({ graphicsQuality: S.graphicsQuality }), own = Object.keys(PARTS).filter((k) => now[k] !== base[k]);
    presets.replaceChildren(tiles(qualityOptions(), S.graphicsQuality, (v) => { S.graphicsQuality = v; S.graphics = {}; changed(); draw(); }),
      own.length ? div({ class: 'row' }, [el('span', { class: 'hint' }, t.n('{n} part set by you', '{n} parts set by you', own.length)), btn(t('Put all back'), () => { S.graphics = {}; changed(); draw(); }, 'btn ghost')]) : '');
    parts.replaceChildren(...Object.entries(PARTS).map(([k, p]) => div({ class: 'field gfx-part' }, [
      div({ class: 'setting-head' }, [el('label', {}, t(p.label)), now[k] !== base[k] ? btn(t('Changed. Put back'), () => { delete S.graphics[k]; changed(); draw(); }, 'reset-one') : null]),
      div({ class: 'hint' }, t(p.hint)),
      tiles(Object.keys(p.levels).map((id) => ({ value: id, label: levelName(id) })), now[k], (v) => { S.graphics = { ...S.graphics, [k]: v }; if (v === base[k]) delete S.graphics[k]; changed(); draw(); })
    ])));
  }
  draw(); setTimeout(again);
  ctx.onCleanup(() => { gone = true; clearTimeout(wait); cancelAnimationFrame(raf); world?.dispose(); world = null; });

  return div({ class: 'card gfx' }, [
    div({ class: 'gfx-stick' }, [box, btn(t('Another place'), () => { scene++; again(); }, 'btn ghost')]),
    h(3, t('Everything at once')), presets,
    div({ class: 'hint' }, t('More detail needs a stronger graphics card. Below about 30 pictures a second, choose less. The ride itself is larger than this preview, so it runs a little slower.')),
    checkbox(t('Lower the sharpness by itself when a ride runs slowly'), S.graphicsAuto !== false, (v) => { S.graphicsAuto = v; save(); }),
    h(3, t('Part by part')), parts
  ]);
}
