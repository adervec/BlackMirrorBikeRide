// Graphics quality presets. These drive renderer resolution, shadow fidelity,
// image-based lighting (IBL) and bloom post-processing across the ride world and
// the garage preview. "high" is the sensible default: crisp, lit and bloomed, yet
// comfortably 60fps on a modern discrete GPU. "balanced" drops post-processing and
// resolution for integrated graphics; "ultra" pushes shadow + bloom fidelity.
//
// Quality is read when a renderer is built (entering a ride or the garage), so a
// change in Settings takes effect the next time you open one of those screens.

import { t } from '../i18n.js';

// i18n-keys: Low (phone) | Balanced (integrated GPU) | High (desktop default) | Ultra (discrete GPU)
export const QUALITY_PRESETS = {
  low: {
    label: 'Low, for phones',
    pixelRatioCap: 1,
    shadowMapSize: 1024,
    env: false,
    anisotropy: 2,
    bloom: false,
    antialias: false,
    shadows: false,
  },
  balanced: {
    label: 'Medium, for laptops',
    pixelRatioCap: 1.5,
    shadowMapSize: 2048,
    env: true,
    anisotropy: 4,
    bloom: false,
  },
  high: {
    label: 'High, for desktops',
    pixelRatioCap: 2,
    shadowMapSize: 3072,
    env: true,
    anisotropy: 8,
    bloom: true,
    bloomStrength: 0.45,
    bloomRadius: 0.4,
    bloomThreshold: 0.75,
  },
  ultra: {
    label: 'Highest, for a strong graphics card',
    pixelRatioCap: 2,
    shadowMapSize: 4096,
    env: true,
    anisotropy: 16,
    bloom: true,
    bloomStrength: 0.7,
    bloomRadius: 0.5,
    bloomThreshold: 0.62,
  },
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
