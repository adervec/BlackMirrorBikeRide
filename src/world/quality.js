// Graphics quality presets for the painted world and the garage: how sharp the
// picture is, how carefully it is brushed (world/paint.js), how far shadows and
// scenery reach. Whatever is chosen, a ride that runs slowly lowers its own
// sharpness (world/scene.js).
//
// Quality is read when a renderer is built (entering a ride or the garage), so a
// change in Settings takes effect the next time you open one of those screens.

import { t } from '../i18n.js';

// i18n-keys: Low (phone) | Balanced (integrated GPU) | High (desktop default) | Ultra (discrete GPU)
//   brush: directions tried per dab (0 = none)   samples: edge smoothing
//   reach / cover: metres of scenery and of grass  more: how thick it stands
export const QUALITY_PRESETS = {
  low: { label: 'Low, for phones', pixelRatioCap: 1.25, shadows: false, shadowMapSize: 1024, shadowReach: 30, anisotropy: 2, samples: 2, brush: 0, reach: 380, cover: 28, more: 0.9, sky: 0.5 },
  balanced: { label: 'Medium, for laptops', pixelRatioCap: 1.25, shadows: true, shadowMapSize: 2048, shadowReach: 45, anisotropy: 4, samples: 4, brush: 4, reach: 600, cover: 45, more: 1.2, sky: 1 },
  high: { label: 'High, for desktops', pixelRatioCap: 2, shadows: true, shadowMapSize: 4096, shadowReach: 70, anisotropy: 8, samples: 4, brush: 8, reach: 850, cover: 70, more: 1.5, sky: 1 },
  ultra: { label: 'Highest, for a strong graphics card', pixelRatioCap: 2, shadows: true, shadowMapSize: 4096, shadowReach: 90, anisotropy: 16, samples: 8, brush: 8, reach: 1100, cover: 95, more: 2, sky: 1.5 },
};

// iPadOS reports a Mac UA; the touch-points check catches it.
export const IS_MOBILE = typeof navigator !== 'undefined' &&
  (/Android|iPhone|iPad|Mobi/i.test(navigator.userAgent) ||
   (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1));

export const DEFAULT_QUALITY = IS_MOBILE ? 'low' : 'high';

export function resolveQuality(id) {
  return QUALITY_PRESETS[id] || QUALITY_PRESETS[DEFAULT_QUALITY];
}

// [{ value, label }] for a <select>.
export function qualityOptions() {
  return Object.entries(QUALITY_PRESETS).map(([value, p]) => ({ value, label: t(p.label) }));
}
