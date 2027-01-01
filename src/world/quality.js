// How much work the picture gets, part by part: sharpness, shadows, light and so
// on, each with its own levels. A preset names a level for every part; the reader
// can then change any one of them (settings.graphics holds only what differs).
//
// Read when a renderer is built (entering a ride or the garage), so a change in
// Settings takes effect the next time you open one of those screens; the preview
// beside the settings is built again at once.

import { t } from '../i18n.js';

// i18n-keys: Off | Low | Medium | High | Highest
const LEVELS = { off: 'Off', low: 'Low', medium: 'Medium', high: 'High', highest: 'Highest' };
export const levelName = (id) => t(LEVELS[id]);

// i18n-keys: Sharpness | Smooth edges | Shadows | Brush strokes | How far you see | Grass and trees | Sky | Texture sharpness | Shade in corners | Glow and sunbeams | Sunlight and air | Other riders up close | Riders on the road | Ink lines | Colour strength
// i18n-keys: How many dots the picture is made of. The biggest effect on speed. | Less jagged outlines | How fine they are and how far ahead they reach | How carefully each dab of paint is laid | Trees and buildings in the distance | How thickly they stand | How finely the sky is painted | Road and signs seen at a slant | Soft shade where things meet: under trees, in folds, beneath the bike | Bright things glow; from Medium up, beams where the sun comes through | Haze towards the sun and light through leaves; from Medium up, cloud shadows, mist and glitter on water | How many are drawn in full detail | How many others are around you at the busiest. Races have their own number. | How strongly things are outlined | From soft to vivid
//   brush: directions tried per dab (0 = none)   samples: edge smoothing
//   reach / cover: metres of scenery and of grass  more: how thick it stands
//   ao: looks around each dot   glow: 1 bloom, 2 beams too   air: 1 haze and rims, 2 clouds, mist and glitter too
export const PARTS = {
  sharp: { label: 'Sharpness', hint: 'How many dots the picture is made of. The biggest effect on speed.', levels: { low: { pixelRatioCap: 0.8 }, medium: { pixelRatioCap: 1.25 }, high: { pixelRatioCap: 2 } } },
  edges: { label: 'Smooth edges', hint: 'Less jagged outlines', levels: { off: { samples: 0 }, low: { samples: 2 }, medium: { samples: 4 }, high: { samples: 8 } } },
  shadows: { label: 'Shadows', hint: 'How fine they are and how far ahead they reach', levels: { off: { shadows: false, shadowMapSize: 1024, shadowReach: 30 }, low: { shadows: true, shadowMapSize: 1024, shadowReach: 32 }, medium: { shadows: true, shadowMapSize: 2048, shadowReach: 45 }, high: { shadows: true, shadowMapSize: 4096, shadowReach: 70 }, highest: { shadows: true, shadowMapSize: 4096, shadowReach: 90 } } },
  corners: { label: 'Shade in corners', hint: 'Soft shade where things meet: under trees, in folds, beneath the bike', levels: { off: { ao: 0 }, low: { ao: 6 }, medium: { ao: 10 }, high: { ao: 16 } } },
  air: { label: 'Sunlight and air', hint: 'Haze towards the sun and light through leaves; from Medium up, cloud shadows, mist and glitter on water', levels: { off: { air: 0 }, low: { air: 1 }, medium: { air: 2 }, high: { air: 3 } } },
  glow: { label: 'Glow and sunbeams', hint: 'Bright things glow; from Medium up, beams where the sun comes through', levels: { off: { glow: 0 }, low: { glow: 1 }, medium: { glow: 2 }, high: { glow: 3 } } },
  brush: { label: 'Brush strokes', hint: 'How carefully each dab of paint is laid', levels: { off: { brush: 0 }, medium: { brush: 4 }, high: { brush: 8 } } },
  reach: { label: 'How far you see', hint: 'Trees and buildings in the distance', levels: { low: { reach: 380 }, medium: { reach: 600 }, high: { reach: 850 }, highest: { reach: 1100 } } },
  plants: { label: 'Grass and trees', hint: 'How thickly they stand', levels: { low: { cover: 28, more: 0.9 }, medium: { cover: 45, more: 1.2 }, high: { cover: 70, more: 1.5 }, highest: { cover: 95, more: 2 } } },
  sky: { label: 'Sky', hint: 'How finely the sky is painted', levels: { low: { sky: 0.5 }, medium: { sky: 1 }, high: { sky: 1.5 } } },
  textures: { label: 'Texture sharpness', hint: 'Road and signs seen at a slant', levels: { low: { anisotropy: 2 }, medium: { anisotropy: 8 }, high: { anisotropy: 16 } } },
  crowd: { label: 'Other riders up close', hint: 'How many are drawn in full detail', levels: { low: { crowd: 2 }, medium: { crowd: 5 }, high: { crowd: 9 } } },
  riders: { label: 'Riders on the road', hint: 'How many others are around you at the busiest. Races have their own number.', levels: { low: { riders: 10 }, medium: { riders: 25 }, high: { riders: 50 } } },
  lines: { label: 'Ink lines', hint: 'How strongly things are outlined', taste: true, levels: { off: { lines: 0 }, low: { lines: 0.5 }, medium: { lines: 0.9 }, high: { lines: 1.15 } } },
  colour: { label: 'Colour strength', hint: 'From soft to vivid', taste: true, levels: { low: { sat: 0.92, tone: 0.5 }, medium: { sat: 1.13, tone: 1 }, high: { sat: 1.32, tone: 1.5 } } },
};

const preset = (label, levels) => ({ label, levels: { lines: 'medium', colour: 'medium', ...levels } });
// i18n-keys: Low, for phones | Medium, for laptops | High, for desktops | Highest, for a strong graphics card
export const QUALITY_PRESETS = {
  low: preset('Low, for phones', { sharp: 'medium', edges: 'low', shadows: 'off', corners: 'off', air: 'low', glow: 'off', brush: 'off', reach: 'low', plants: 'low', sky: 'low', textures: 'low', crowd: 'low', riders: 'low' }),
  balanced: preset('Medium, for laptops', { sharp: 'medium', edges: 'medium', shadows: 'medium', corners: 'low', air: 'medium', glow: 'low', brush: 'medium', reach: 'medium', plants: 'medium', sky: 'medium', textures: 'medium', crowd: 'medium', riders: 'medium' }),
  high: preset('High, for desktops', { sharp: 'high', edges: 'medium', shadows: 'high', corners: 'medium', air: 'high', glow: 'medium', brush: 'high', reach: 'high', plants: 'high', sky: 'medium', textures: 'medium', crowd: 'medium', riders: 'high' }),
  ultra: preset('Highest, for a strong graphics card', { sharp: 'high', edges: 'high', shadows: 'highest', corners: 'high', air: 'high', glow: 'high', brush: 'high', reach: 'highest', plants: 'highest', sky: 'high', textures: 'high', crowd: 'high', riders: 'high' }),
};

// iPadOS reports a Mac UA; the touch-points check catches it.
export const IS_MOBILE = typeof navigator !== 'undefined' &&
  (/Android|iPhone|iPad|Mobi/i.test(navigator.userAgent) ||
   (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1));

export const DEFAULT_QUALITY = IS_MOBILE ? 'low' : 'high';

// The level of every part in force: the preset's, with the reader's own on top.
export function levelsOf(settings = {}) {
  const base = (Object.hasOwn(QUALITY_PRESETS, settings.graphicsQuality) ? QUALITY_PRESETS[settings.graphicsQuality] : QUALITY_PRESETS[DEFAULT_QUALITY]).levels, own = settings.graphics || {};
  return Object.fromEntries(Object.entries(PARTS).map(([k, p]) => [k, Object.hasOwn(p.levels, own[k]) ? own[k] : base[k]]));
}
export function resolveQuality(settings) {
  return Object.assign({ auto: settings?.graphicsAuto !== false }, ...Object.entries(levelsOf(settings)).map(([k, l]) => PARTS[k].levels[l]));
}

// [{ value, label }] for a <select>.
export function qualityOptions() {
  return Object.entries(QUALITY_PRESETS).map(([value, p]) => ({ value, label: t(p.label) }));
}
