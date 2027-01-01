// Skyboxes range from the mundane to the existentially bizarre. world/sky.js paints
// bands from `top` through `bottom` to `low` (worked out when absent); the scene reads sun lighting params, an optional
// `special` animator id, a `weather` (rain / snow / thick fog) and `lamp` (a
// headlight on the bike for night rides) — all handled in world/scene.js.

import { t } from '../i18n.js';

// i18n-keys: Clear Day | Golden Hour | Overcast | Rainy Dusk | Snowfall | Pea-Souper | Night Ride | Northern Lights | Starfield | Vaporwave | The Eye That Watches | Sky of Quiet Flesh
export const SKYBOXES = {
  'clear-day': {
    label: 'Clear Day',
    top: 0x2389a0, bottom: 0x93cfc0, low: 0xf6e2ac,
    sun: 0xfff0cc, sunIntensity: 1.15, ambient: 0x8899aa, ambientIntensity: 0.55,
    sunPos: [0.6, 0.62, 0.45]
  },
  'golden-hour': {
    label: 'Golden Hour',
    top: 0x2f8a92, bottom: 0xb2cfa8, low: 0xfcd587,
    sun: 0xffdc98, sunIntensity: 1.35, ambient: 0x8a7a6a, ambientIntensity: 0.8,
    sunPos: [-0.7, 0.36, 0.45]
  },
  'overcast': {
    label: 'Overcast',
    top: 0x7f98a0, bottom: 0xc3ccc0, low: 0xe8dfc6,
    sun: 0xf2ead6, sunIntensity: 0.8, ambient: 0xaab0b6, ambientIntensity: 0.75,
    sunPos: [0.4, 0.8, 0.3]
  },
  'rainy-dusk': {
    label: 'Rainy Dusk',
    top: 0x2a3f55, bottom: 0x6f8288, low: 0xb09a8a,
    sun: 0x9aa6b8, sunIntensity: 0.6, ambient: 0x4a5566, ambientIntensity: 0.7,
    sunPos: [0.4, 0.6, 0.3], weather: 'rain'
  },
  'snowfall': {
    label: 'Snowfall',
    top: 0x7d95a6, bottom: 0xcbd7d8, low: 0xeee6d8,
    sun: 0xe8eef6, sunIntensity: 0.75, ambient: 0xb8c2cf, ambientIntensity: 0.8,
    sunPos: [0.4, 0.7, 0.3], weather: 'snow'
  },
  'pea-souper': {
    label: 'Pea-Souper',
    top: 0x98a19a, bottom: 0xc4c5b2, low: 0xd8d2b8,
    sun: 0xd0d4d8, sunIntensity: 0.5, ambient: 0xa0a6ad, ambientIntensity: 0.8,
    sunPos: [0.2, 0.9, 0.1], weather: 'fog'
  },
  'night-ride': {
    label: 'Night Ride',
    top: 0x07142c, bottom: 0x16375a, low: 0x24506a,
    sun: 0x6a80c0, sunIntensity: 0.5, ambient: 0x5a6c98, ambientIntensity: 0.25,
    sunPos: [0.3, 0.7, -0.5], special: 'stars', lamp: true
  },
  'northern-lights': {
    label: 'Northern Lights',
    top: 0x1d3f5c, bottom: 0x5a9a9c, low: 0xe6b69a,
    sun: 0xffc8a0, sunIntensity: 0.95, ambient: 0x7a8cae, ambientIntensity: 0.7,
    sunPos: [0.75, 0.3, 0.5], special: 'aurora'
  },
  'starfield': {
    label: 'Starfield',
    top: 0x0a1030, bottom: 0x232a66, low: 0x4a3f7a,
    sun: 0x9fb6ff, sunIntensity: 0.55, ambient: 0x20283f, ambientIntensity: 0.45,
    sunPos: [0.3, 0.7, -0.5], special: 'stars'
  },
  'vaporwave': {
    label: 'Vaporwave',
    top: 0x1b0033, bottom: 0xff2fb0,
    sun: 0xff8ad8, sunIntensity: 0.9, ambient: 0x4b1f6b, ambientIntensity: 0.7,
    sunPos: [0.0, 0.35, -0.9], special: 'gridSun'
  },
  'the-eye': {
    label: 'The Eye That Watches',
    top: 0x12010a, bottom: 0x3a0010,
    sun: 0xff3b3b, sunIntensity: 0.7, ambient: 0x2a0010, ambientIntensity: 0.4,
    sunPos: [0.0, 0.6, -0.8], special: 'eye'
  },
  'flesh-sky': {
    label: 'Sky of Quiet Flesh',
    top: 0x6b2b2b, bottom: 0xd99a8a,
    sun: 0xffcfc0, sunIntensity: 0.8, ambient: 0x5a3a3a, ambientIntensity: 0.6,
    sunPos: [0.4, 0.5, -0.3], special: 'breathe'
  }
};

export const DEFAULT_SKYBOX = 'clear-day';

export function skyboxList() {
  return Object.entries(SKYBOXES).map(([id, s]) => ({ id, label: t(s.label) }));
}

// Resolve a skybox id against built-ins + the user's custom skyboxes.
export function resolveSkybox(id, customs = []) {
  return SKYBOXES[id] || (customs || []).find((c) => c.id === id) || SKYBOXES[DEFAULT_SKYBOX];
}

// Selectable options including custom skyboxes (for route builders).
export function allSkyboxOptions(customs = []) {
  return [
    ...skyboxList(),
    ...(customs || []).map((c) => ({ id: c.id, label: `★ ${c.label}` }))
  ];
}

// A fresh editable custom skybox (clone of clear-day). Colours are hex strings
// for easy editing; THREE.Color accepts both strings and numbers, so the scene
// renders built-ins (numbers) and customs (strings) identically.
let _sid = 0;
export function makeCustomSkybox(name = 'My Sky') {
  return {
    id: `sky-${Date.now().toString(36)}-${(_sid++).toString(36)}`,
    label: name,
    top: '#3a7bd5', bottom: '#bfe3ff',
    sun: '#fff4e0', sunIntensity: 1.1, ambient: '#8899aa', ambientIntensity: 0.55,
    sunPos: [0.5, 0.8, 0.2], special: '', weather: '', lamp: false, custom: true
  };
}

// Labels are translated where rendered (skyboxScreen).
// i18n-keys: None | Starfield | Grid Sun | The Eye | Breathing Fog
export const SKYBOX_SPECIALS = [
  { value: '', label: 'None' },
  { value: 'stars', label: 'Starfield' },
  { value: 'gridSun', label: 'Grid Sun' },
  { value: 'eye', label: 'The Eye' },
  { value: 'breathe', label: 'Breathing Fog' }
];

// i18n-keys: Clear | Rain | Snow | Thick fog
export const WEATHERS = [
  { value: '', label: 'Clear' },
  { value: 'rain', label: 'Rain' },
  { value: 'snow', label: 'Snow' },
  { value: 'fog', label: 'Thick fog' }
];

// Convert a skybox colour (number or '#rrggbb') to a CSS string for swatches.
export function colorCss(v) {
  if (typeof v === 'number') return '#' + v.toString(16).padStart(6, '0');
  return v || '#000000';
}
