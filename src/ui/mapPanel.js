// The controls under the enlarged map, the names of its styles, and what its
// colours mean.
import { div, el, btn, tiles } from './dom.js';
import { getState, save } from '../state.js';
import { MAP_VIEWS, GRADES, surfaceOf } from '../world/minimap.js';
import { t } from '../i18n.js';

export const viewName = (v) => ({ simple: t('Plain'), painted: t('Painted'), satellite: t('From above'), steepness: t('Steepness'), surface: t('Surface') })[v];
export const viewHint = (v) => ({ simple: t('Just the course'), painted: t('Like an old illustrated map'), satellite: t('A picture of the world from straight above'), steepness: t('Coloured by how steep it is'), surface: t('Coloured by kind of road') })[v];

// Marks follow the reader's own distance unit.
export const markUnit = (units) => ({ m: units.distance === 'mi' ? 1609.344 : 1000, text: (n) => String(Math.round(n * 10) / 10) });

export function mapControls(minimap, onClose) {
  const m = getState().settings.map, key = div({ class: 'map-key' });
  const set = (k, v) => { m[k] = v; save(); minimap.setOptions({ [k]: v, turn: m.turn }); drawKey(); };
  function drawKey() {
    const v = minimap.view(), list = v === 'steepness' ? GRADES : v === 'surface' ? [...new Map(minimap.profile.points.map((p) => surfaceOf(p.surfaceId)).map((x) => [x[1], [0, ...x]])).values()] : [];
    key.replaceChildren(...list.map(([, color, name, ticks]) => el('span', {}, [el('i', { style: { background: ticks ? `repeating-linear-gradient(90deg, ${color} 0 ${Math.round(14 / ticks)}px, #05070c 0 ${Math.round(14 / ticks) + 2}px)` : color } }), t(name)])));
  }
  drawKey();
  return div({ class: 'map-controls' }, [
    key,
    tiles(MAP_VIEWS.map((v) => ({ value: v, label: viewName(v) })), minimap.view(), (v) => set('view', v)),
    tiles([{ value: 'all', label: t('Whole course') }, { value: 'north', label: t('Close up, north at the top') }, { value: 'turn', label: t('Close up, turning with me') }], minimap.options.near ? (m.turn ? 'turn' : 'north') : 'all', (v) => { m.turn = v === 'turn'; set('near', v !== 'all'); }),
    btn(t('Close'), onClose, 'btn')
  ]);
}

// Drag the picture to look around; the camera swings back by itself.
export function lookAround(host, rig) {
  let from = null;
  host.style.touchAction = 'none';
  host.addEventListener('pointerdown', (e) => { from = [e.clientX, e.clientY]; host.setPointerCapture?.(e.pointerId); });
  host.addEventListener('pointermove', (e) => { if (!from) return; rig.drag((e.clientX - from[0]) * 0.006, (e.clientY - from[1]) * 0.004); from = [e.clientX, e.clientY]; });
  for (const e of ['pointerup', 'pointercancel']) host.addEventListener(e, () => { from = null; });
}
