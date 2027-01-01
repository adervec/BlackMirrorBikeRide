// Ride screens: each is a set of stats with places, a look, and which other parts of
// the ride are shown. A reader can have several, switch between them while riding,
// and let one appear by itself in a workout, on a climb, in a race and so on.
import { READINGS, LAYOUTS, applyLayout, completeHudLayout, DEFAULT_HUD_LAYOUT } from './hudConfig.js';
import { t } from '../i18n.js';

// i18n-keys: Top left | Top middle | Top right | Bottom left | Bottom middle | Bottom right
export const DOCKS = { tl: 'Top left', tc: 'Top middle', tr: 'Top right', bl: 'Bottom left', bc: 'Bottom middle', br: 'Bottom right' };
// i18n-keys: Dark glass | Solid | Paper | No background | One panel
export const PANELS = { glass: 'Dark glass', solid: 'Solid', paper: 'Paper', bare: 'No background', one: 'One panel' };
// i18n-keys: House font | Poster | Narrow | Typewriter
export const FONTS = { house: ['House font', 'inherit'], poster: ['Poster', 'Georgia, "Times New Roman", serif'], narrow: ['Narrow', '"Arial Narrow", "Roboto Condensed", "Helvetica Neue Condensed", sans-serif-condensed, sans-serif'], mono: ['Typewriter', 'ui-monospace, Consolas, "DejaVu Sans Mono", monospace'] };
// i18n-keys: White | Cream | Gold | Orange | Coral | Pink | Violet | Sky | Aqua | Lime | Ink
export const INKS = { white: ['White', '#f3f6fc'], cream: ['Cream', '#f6e7c1'], gold: ['Gold', '#ffd24a'], orange: ['Orange', '#ff9b3d'], coral: ['Coral', '#ff8272'], pink: ['Pink', '#ff9fd0'], violet: ['Violet', '#c9a6ff'], sky: ['Sky', '#7cc8ff'], aqua: ['Aqua', '#6fe3d0'], lime: ['Lime', '#b9e86a'], ink: ['Ink', '#1c2b45'] };
// i18n-keys: In a workout | On a climb | In a race | On a free ride | On a fast descent
export const WHENS = { race: 'In a race', workout: 'In a workout', climb: 'On a climb', descent: 'On a fast descent', roam: 'On a free ride' };

export const DEFAULT_LOOK = { panel: 'glass', opacity: 74, scale: 100, cols: 2, gap: 'normal', corner: 'round', label: 'below', caps: true, font: 'house', ink: 'white', zones: true };
// i18n-keys: Glass | Old poster | Broadcast | Bare | Instrument | Big and plain
export const LOOKS = {
  glass: { label: 'Glass' },
  poster: { label: 'Old poster', panel: 'paper', opacity: 94, font: 'poster', ink: 'ink', corner: 'square', zones: false },
  broadcast: { label: 'Broadcast', panel: 'solid', font: 'narrow', corner: 'square', gap: 'tight', label_: 'above', ink: 'white' },
  bare: { label: 'Bare', panel: 'bare', scale: 110, ink: 'cream', gap: 'airy' },
  instrument: { label: 'Instrument', panel: 'one', font: 'mono', ink: 'aqua', gap: 'tight', opacity: 82 },
  big: { label: 'Big and plain', panel: 'solid', scale: 140, cols: 1, label_: 'beside', caps: false },
};
export const lookOf = (id) => { const { label, label_, ...l } = LOOKS[id]; return { ...DEFAULT_LOOK, ...l, ...(label_ ? { label: label_ } : {}) }; };

// i18n-keys: Map | Course and how much is done | Ghosts and climb times | Places and gaps in a race | Computer riders nearby | Hill profile | Devices | Camera button | Ride buttons
export const SHOWN = { map: 'Map', course: 'Course and how much is done', hills: 'Hill profile', ghosts: 'Ghosts and climb times', others: 'Places and gaps in a race', nearby: 'Computer riders nearby', devices: 'Devices', camera: 'Camera button', buttons: 'Ride buttons' };
export const DEFAULT_PARTS = { map: true, course: true, hills: true, ghosts: true, others: true, nearby: true, devices: true, camera: true, buttons: true, mapSize: 'm', mapShape: 'square', hillSize: 'm', flip: false, fade: false };
const CHOICES = { gap: ['tight', 'normal', 'airy'], corner: ['square', 'round', 'pill'], label: ['below', 'above', 'beside', 'off'], mapSize: ['s', 'm', 'l', 'xl'], mapShape: ['square', 'round', 'wide'], hillSize: ['s', 'm', 'l'] };

const clean = (base, got = {}) => Object.fromEntries(Object.entries(base).map(([k, d]) => {
  const v = got?.[k], ok = k === 'panel' ? Object.hasOwn(PANELS, v) : k === 'font' ? Object.hasOwn(FONTS, v) : k === 'ink' ? Object.hasOwn(INKS, v) : k === 'opacity' ? v >= 0 && v <= 100 : k === 'scale' ? v >= 60 && v <= 200 : k === 'cols' ? v >= 1 && v <= 6 : CHOICES[k] ? CHOICES[k].includes(v) : typeof v === typeof d;
  return [k, ok ? v : d];
}));

let made = 0;
export const newId = () => `s${Date.now().toString(36)}${(made++).toString(36)}`;
// i18n-keys: Minimal | Everyday | Workout | Climb | Everything | Race | Explore | Numbers | Cinema
export const TEMPLATES = { everyday: 'Everyday', minimal: 'Minimal', workout: 'Workout', climb: 'Climb', race: 'Race', explore: 'Explore', numbers: 'Numbers', cinema: 'Cinema', everything: 'Everything' };
export function makeScreen(kind = 'everyday', hud = DEFAULT_HUD_LAYOUT) {
  const s = { id: newId(), name: '', kind, hud: applyLayout(hud.map((l) => ({ ...l })), kind), look: { ...DEFAULT_LOOK }, parts: { ...DEFAULT_PARTS }, when: null }, set = (id, o) => Object.assign(s.hud.find((l) => l.id === id), o);
  if (kind === 'cinema') { Object.assign(s.look, { panel: 'bare', ink: 'cream', label: 'off' }); Object.assign(s.parts, { map: false, course: false, hills: false, devices: false, camera: false, fade: true }); for (const l of s.hud) if (l.visible) l.dock = 'bc'; }
  if (kind === 'numbers') { Object.assign(s.parts, { map: false, hills: false }); Object.assign(s.look, { cols: 4, opacity: 90 }); set('power', { size: 'xl' }); set('heartRate', { size: 'l' }); }
  if (kind === 'race') { set('racePlace', { dock: 'tc', size: 'l' }); set('gapAhead', { dock: 'tc' }); set('gapBehind', { dock: 'tc' }); }
  if (kind === 'workout') { set('power', { size: 'l', style: 'ring' }); }
  if (kind === 'explore') Object.assign(s.parts, { mapSize: 'l' });
  return s;
}
export const screenName = (s) => s.name || t(TEMPLATES[s.kind] || 'Everyday');

// Saved screens, made whole; from before there were several, the one layout becomes the first.
export function completeScreens(settings = {}) {
  let list = Array.isArray(settings.screens) ? settings.screens.filter((s) => s && typeof s === 'object' && Array.isArray(s.hud)) : [];
  if (!list.length) {
    const first = { ...makeScreen('everyday'), id: 'main' }; if (Array.isArray(settings.hud)) first.hud = settings.hud; if (settings.hills === false) first.parts.hills = false; list = [first];
    for (const k of ['workout', 'climb']) if (settings.hudAuto?.[k]) list.push({ ...makeScreen(k, completeHudLayout(first.hud)), id: k, when: k, parts: { ...first.parts } });
  }
  return list.map((s, i) => ({ id: String(s.id || 's' + i), name: typeof s.name === 'string' ? s.name.slice(0, 40) : '', kind: Object.hasOwn(TEMPLATES, s.kind) ? s.kind : 'everyday', hud: completeHudLayout(s.hud), look: clean(DEFAULT_LOOK, s.look), parts: clean(DEFAULT_PARTS, s.parts), when: Object.hasOwn(WHENS, s.when) ? s.when : null }));
}

// Which screen is on. One with a `when` comes up by itself while that is so, a few
// seconds after it starts, and goes again after; a choice by hand holds until the next such change.
export class ScreenPicker {
  constructor(settings) { this.settings = settings; this.auto = null; this.since = 0; this.next = null; this.hand = null; }
  static now(x) { // what is going on, the most important first
    return { race: !!x.others?.race, workout: x.targetPower != null && !!x.stepInfo, climb: !!x.climb, descent: x.gradient < -0.025 && x.speed > 11, roam: !!x.roam };
  }
  pick(x) {
    const list = this.settings.screens, is = ScreenPicker.now(x), want = Object.keys(WHENS).filter((w) => is[w]).map((w) => list.find((s) => s.when === w)).find(Boolean)?.id || null, now = x.time || 0;
    if (want !== this.next) { this.next = want; this.since = now; }
    if (this.auto !== want && (now - this.since >= 2 || now < this.since || now < 3)) { this.auto = want; this.hand = null; }
    return list.find((s) => s.id === (this.hand || this.auto)) || this.home();
  }
  home() { const list = this.settings.screens; return list.find((s) => s.id === this.settings.screenId) || list[0]; }
  // By hand: the next one. Kept as the usual one unless a screen came up by itself.
  step(from, d = 1) { const list = this.settings.screens, s = list[(list.indexOf(from) + d + list.length) % list.length]; this.hand = s.id; if (!this.auto) this.settings.screenId = s.id; return s; }
}

const GAPS = { tight: '.2em', normal: '.38em', airy: '.8em' }, CORNERS = { square: '2px', round: '.6em', pill: '1.4em' };
// Puts a screen's look and parts on the ride. Returns true when the map changed size.
export function wear(root, screen) {
  const sig = JSON.stringify([screen.look, screen.parts]); if (root._worn === sig) return false; root._worn = sig;
  const L = screen.look, P = screen.parts, css = { '--hud-scale': L.scale / 100, '--hud-alpha': `${L.panel === 'solid' ? 100 : L.opacity}%`, '--hud-cols': L.cols, '--hud-gap': GAPS[L.gap], '--hud-r': CORNERS[L.corner], '--hud-font': FONTS[L.font][1], '--hud-ink': INKS[L.ink][1] };
  for (const [k, v] of Object.entries(css)) root.style.setProperty(k, v);
  const was = root.dataset.map; Object.assign(root.dataset, { panel: L.panel, label: L.label, caps: L.caps ? '1' : '', zones: L.zones ? '1' : '', map: `${P.mapSize} ${P.mapShape}`, hill: P.hillSize });
  for (const k of Object.keys(SHOWN)) root.classList.toggle('no-' + k, !P[k]);
  root.classList.toggle('flip', P.flip); root.classList.toggle('fading', P.fade);
  return was !== root.dataset.map;
}
