// Everything that can be chosen about a rider's face, and the randomizer.
// world/human.js and world/head.js turn a face into a real head. Sliders live in
// face.tune as -1..1 (0..1 for amounts); those named like a shape in
// public/body.bin move the bones and flesh, the rest are read by head.js.

const opt = (labels) => Object.fromEntries(Object.entries(labels).map(([k, label]) => [k, { label }]));
export const FACE_SHAPES = opt({ oval: 'Oval', round: 'Round', square: 'Square', long: 'Long', gaunt: 'Gaunt' });
export const BROW_TYPES = opt({ flat: 'Flat', angled: 'Angled', raised: 'Raised', arched: 'Arched', thin: 'Thin', bushy: 'Bushy' });
export const NOSE_TYPES = opt({ straight: 'Straight', button: 'Button', hawk: 'Aquiline', broad: 'Broad' });
export const MOUTH_TYPES = opt({ neutral: 'Neutral', smile: 'Smile', smirk: 'Smirk', frown: 'Frown', grimace: 'Grimace' });
export const FACIAL_HAIR = opt({ none: 'Clean Shaven', stubble: 'Stubble', mustache: 'Moustache', walrus: 'Walrus', handlebar: 'Handlebar Moustache', soul: 'Soul patch', goatee: 'Goatee', strap: 'Chin strap', mutton: 'Side whiskers', beard: 'Full Beard', long: 'Long beard' });
export const HAIR_STYLES = opt({ bald: 'Bald', buzz: 'Cropped', thinning: 'Thinning', short: 'Short', part: 'Side parting', slick: 'Combed back', undercut: 'Undercut', curly: 'Curls', afro: 'Afro', mohawk: 'Mohawk', bob: 'Bob', long: 'Long', ponytail: 'Ponytail', bun: 'Low bun', topknot: 'Top Knot', braids: 'Two plaits', dreads: 'Dreadlocks' });
// Families of features, for the bones of the face; no names, since none would be fair.
export const FEATURES = opt({ mix: 'A mix', one: 'One', two: 'Two', three: 'Three' });
export const AGES = opt({ young: 'Young', middle: 'Middle-aged', old: 'Older' });
export const SCARS = opt({ none: 'None', cheek: 'On the cheek', brow: 'Through the brow', chin: 'On the chin', nose: 'Across the nose' });
export const PAINTS = opt({ none: 'None', zinc: 'Sun cream on the nose', stripes: 'Cheek stripes', dots: 'Dots', mask: 'Eye mask', moon: 'Half moon' });
export const GLASSES = opt({ none: 'None', round: 'Round', square: 'Square', aviator: 'Aviator', cat: 'Cat-eye', sport: 'Sports glasses', monocle: 'Monocle' });
export const LENSES = opt({ clear: 'Clear lenses', dark: 'Dark lenses' });
export const EARRINGS = opt({ none: 'None', stud: 'Studs', hoop: 'Hoops', drop: 'Drop earrings' });
export const PIERCINGS = opt({ none: 'None', stud: 'Nose stud', ring: 'Nose ring', brow: 'Brow ring' });

export const SWATCHES = {
  skin: ['#fbe0cc', '#f1cba8', '#e3b088', '#d8a07a', '#c68a5e', '#b97d56', '#8d5a3b', '#74462c', '#5f3b28', '#4f3223'],
  hair: ['#17110e', '#2a1c12', '#3a2a1a', '#5a3a1e', '#7a4f2a', '#b98a4a', '#d9b877', '#a33d1f', '#c9c9c9', '#f0ece2'],
  eye: ['#2e1c12', '#5a3a22', '#8a6a34', '#6f7a3a', '#3f6b4a', '#5b7f95', '#3d6ea5', '#7d8a90'],
  bright: ['#d8352a', '#f08a24', '#f5cf3a', '#3fa34d', '#2f6fd0', '#7a3fb0', '#e86fa4', '#f4f0e6', '#1c1c22'],
  lip: ['#c96a5e', '#b5473f', '#a31f34', '#7a1f3a', '#d98a8a', '#e2557a', '#5a2a2a', '#3a1a3a'],
  metal: ['#d8b04a', '#c9ccd2', '#c98a6a', '#1c1c22', '#7a4f2a', '#d8352a', '#2f6fd0', '#f4f0e6']
};

// The editor, part by part. picks: [key, label, choices]; colors: [key, label, swatches];
// sliders: [key, label, 1 when it only goes up from nothing]. A label says what the right end does.
export const FACE_PARTS = [
  { id: 'head', label: 'Head', picks: [['features', 'Features', FEATURES], ['age', 'Age', AGES], ['faceShape', 'Face shape', FACE_SHAPES]], colors: [],
    sliders: [['headWidth', 'Wide head'], ['headLength', 'Long head'], ['headDepth', 'Deep head'], ['fullness', 'Full face'], ['foreheadHeight', 'High forehead'], ['foreheadSlope', 'Sloping forehead'], ['temples', 'Full temples'], ['neckWidth', 'Thick neck'], ['uneven', 'Uneven halves']] },
  { id: 'eyes', label: 'Eyes', picks: [], colors: [['eyeColor', 'Eye colour', 'eye'], ['eyeColor2', 'Other eye', 'eye']],
    sliders: [['eyeSize', 'Large eyes'], ['eyeOpen', 'Wide open'], ['eyeSpace', 'Far apart'], ['eyeHeight', 'High up'], ['eyeTilt', 'Outer corners up'], ['eyeLid', 'Heavy lids'], ['eyeInner', 'Inner fold'], ['eyeBags', 'Bags under the eyes'], ['lashes', 'Thick lashes', 1]] },
  { id: 'brows', label: 'Brows', picks: [['browType', 'Brows', BROW_TYPES]], colors: [['browColor', 'Brow colour', 'hair']],
    sliders: [['browHeight', 'High brows'], ['browTilt', 'Inner ends up'], ['browDepth', 'Strong brow bone'], ['browThick', 'Thick brows'], ['browLength', 'Long brows'], ['browGap', 'Wide gap']] },
  { id: 'nose', label: 'Nose', picks: [['noseType', 'Nose', NOSE_TYPES]], colors: [],
    sliders: [['noseLength', 'Long nose'], ['noseWidth', 'Wide nose'], ['noseDepth', 'Sticks out'], ['noseBridge', 'Wide bridge'], ['noseBump', 'Bump on the bridge'], ['noseTip', 'Tip up'], ['noseTipWidth', 'Wide tip'], ['nostrils', 'Wide nostrils']] },
  { id: 'mouth', label: 'Mouth', picks: [['mouthType', 'Mouth', MOUTH_TYPES]], colors: [['lipColor', 'Lipstick', 'lip']],
    sliders: [['lipTint', 'Strength of the lipstick', 1], ['mouthWidth', 'Wide mouth'], ['mouthHeight', 'High mouth'], ['mouthDepth', 'Mouth forward'], ['mouthCorners', 'Corners up'], ['upperLip', 'Full upper lip'], ['lowerLip', 'Full lower lip'], ['cupid', 'Bow in the upper lip'], ['laughLines', 'Laugh lines'], ['dimples', 'Dimples']] },
  { id: 'jaw', label: 'Cheeks and jaw', picks: [], colors: [],
    sliders: [['cheekBones', 'High cheekbones'], ['cheekFull', 'Round cheeks'], ['cheekHollow', 'Hollow cheeks'], ['jawWidth', 'Wide jaw'], ['jawDrop', 'Deep jaw'], ['chinHeight', 'Long chin'], ['chinWidth', 'Wide chin'], ['chinForward', 'Chin forward'], ['bite', 'Lower jaw forward'], ['cleft', 'Cleft chin'], ['doubleChin', 'Double chin']] },
  { id: 'ears', label: 'Ears', picks: [['earrings', 'Earrings', EARRINGS]], colors: [['metal', 'Colour of the jewellery', 'metal']],
    sliders: [['earSize', 'Large ears'], ['earOut', 'Ears stick out'], ['earHeight', 'High ears'], ['earTurn', 'Tilted back'], ['earLobe', 'Large lobes'], ['earPoint', 'Pointed ears']] },
  { id: 'hair', label: 'Hair', picks: [['hairStyle', 'Hair', HAIR_STYLES]], colors: [['hairColor', 'Hair colour', 'hair'], ['streakColor', 'Colour of the streaks', 'hair']],
    sliders: [['streaks', 'Streaks or grey', 1], ['hairVolume', 'Full hair'], ['hairline', 'High hairline'], ['hairLength', 'Long hair']] },
  { id: 'beard', label: 'Beard', picks: [['facialHair', 'Facial hair', FACIAL_HAIR]], colors: [['facialHairColor', 'Facial hair colour', 'hair']],
    sliders: [['shadow', 'Beard shadow', 1], ['beardVolume', 'Thick beard']] },
  { id: 'skin', label: 'Skin', picks: [['scar', 'Scar', SCARS]], colors: [['skinTone', 'Skin tone', 'skin']],
    sliders: [['freckles', 'Freckles', 1], ['moles', 'Beauty spots', 1], ['blush', 'Red cheeks', 1], ['liner', 'Eyeliner', 1], ['eyeShadow', 'Eye shadow', 1]], more: [['shadowColor', 'Colour of the eye shadow', 'bright']] },
  { id: 'extras', label: 'Glasses and paint', picks: [['glasses', 'Glasses', GLASSES], ['lens', 'Lenses', LENSES], ['piercing', 'Piercing', PIERCINGS], ['paint', 'Face paint', PAINTS]], colors: [['glassesColor', 'Colour of the glasses', 'metal'], ['paintColor', 'Colour of the paint', 'bright']], sliders: [] }
];
// i18n-keys: Oval | Round | Square | Long | Gaunt | Flat | Angled | Raised | Arched | Thin | Bushy | Button | Straight | Aquiline | Broad
// i18n-keys: Neutral | Smile | Smirk | Frown | Grimace | Clean Shaven | Stubble | Moustache | Walrus | Handlebar Moustache | Soul patch | Goatee | Chin strap | Side whiskers | Full Beard | Long beard
// i18n-keys: Bald | Short | Cropped | Thinning | Side parting | Combed back | Undercut | Curls | Mohawk | Bob | Ponytail | Low bun | Top Knot | Two plaits | Dreadlocks | Afro | Middle-aged | Older | Young | A mix | One | Two | Three
// i18n-keys: None | On the cheek | Through the brow | On the chin | Across the nose | Sun cream on the nose | Cheek stripes | Dots | Eye mask | Half moon | Aviator | Cat-eye | Sports glasses | Monocle | Clear lenses | Dark lenses | Studs | Hoops | Drop earrings | Nose stud | Nose ring | Brow ring
// i18n-keys: Head | Features | Age | Face shape | Wide head | Long head | Deep head | Full face | High forehead | Sloping forehead | Full temples | Thick neck | Uneven halves
// i18n-keys: Eyes | Eye colour | Other eye | Large eyes | Wide open | Far apart | High up | Outer corners up | Heavy lids | Inner fold | Bags under the eyes | Thick lashes
// i18n-keys: Brows | Brow colour | High brows | Inner ends up | Strong brow bone | Thick brows | Long brows | Wide gap | Nose | Long nose | Wide nose | Sticks out | Wide bridge | Bump on the bridge | Tip up | Wide tip | Wide nostrils
// i18n-keys: Mouth | Lipstick | Strength of the lipstick | Wide mouth | High mouth | Mouth forward | Corners up | Full upper lip | Full lower lip | Bow in the upper lip | Laugh lines | Dimples
// i18n-keys: Cheeks and jaw | High cheekbones | Round cheeks | Hollow cheeks | Wide jaw | Deep jaw | Long chin | Wide chin | Chin forward | Lower jaw forward | Cleft chin | Double chin
// i18n-keys: Ears | Earrings | Colour of the jewellery | Large ears | Ears stick out | High ears | Tilted back | Large lobes | Pointed ears | Hair | Hair colour | Colour of the streaks | Streaks or grey | Full hair | High hairline | Long hair
// i18n-keys: Beard | Facial hair | Facial hair colour | Beard shadow | Thick beard | Skin | Scar | Skin tone | Freckles | Beauty spots | Red cheeks | Eyeliner | Eye shadow | Colour of the eye shadow
// i18n-keys: Glasses and paint | Glasses | Lenses | Piercing | Face paint | Colour of the glasses | Colour of the paint

export function defaultFace() {
  return {
    features: 'mix',
    age: 'young',
    skinTone: '#d8a07a',
    faceShape: 'oval',
    eyeColor: '#5a3a22',
    browType: 'flat',
    browColor: '#2c1c12',
    noseType: 'straight',
    mouthType: 'smile',
    facialHair: 'none',
    facialHairColor: '#2c1c12',
    hairStyle: 'short',
    hairColor: '#3a2a1a',
    tune: {}
  };
}
// What a face saved before these existed stands for.
export const PLAIN = { features: 'mix', age: 'young', lens: 'clear', lipColor: '#b5473f', streakColor: '#c9c9c9', metal: '#d8b04a', shadowColor: '#7a3fb0', glassesColor: '#1c1c22', paintColor: '#f4f0e6', scar: 'none', paint: 'none', glasses: 'none', earrings: 'none', piercing: 'none' };
export const faceValue = (face, key) => face[key] ?? (key === 'eyeColor2' ? face.eyeColor : PLAIN[key]);

const SLIDERS = new Map(FACE_PARTS.flatMap((p) => p.sliders.map(([k, , up]) => [k, up ? 0 : -1])));
// The sliders as safe numbers; a face may come from a file.
export function tuneOf(face) {
  const out = {};
  for (const [k, lo] of SLIDERS) { const v = Number(face?.tune?.[k]); out[k] = Number.isFinite(v) ? Math.min(1, Math.max(lo, v)) : 0; }
  return out;
}

// ---- the randomizer ----
// how: 'face' (someone you could meet), 'nudge' (the same person, a little different) or 'wild'.
// part: one id of FACE_PARTS, or null for the whole face. beards: how likely facial hair is, 0 to 1.
export function randomFace(face, { how = 'face', part = null, beards = 0.45, rand = Math.random } = {}) {
  const f = { ...face, tune: { ...face.tune } }, wild = how === 'wild', nudge = how === 'nudge', parts = FACE_PARTS.filter((p) => !part || p.id === part);
  const of = (a) => a[Math.floor(rand() * a.length)], bell = () => (rand() + rand() + rand()) * 2 / 3 - 1, any = (o) => of(Object.keys(o)), round = (v) => Math.round(v * 100) / 100, has = (id) => parts.some((p) => p.id === id);
  for (const p of parts) for (const [k, , up] of p.sliders) {
    const was = Number(f.tune[k]) || 0;
    if (nudge) { if (!up) f.tune[k] = round(Math.min(1, Math.max(-1, was + bell() * 0.3))); } else f.tune[k] = up ? 0 : round(Math.min(1, Math.max(-1, bell() * (wild ? 1.4 : 0.75))));
  }
  if (nudge) return f;
  const T = f.tune, some = (p, lo = 0.2, hi = 0.8) => (rand() < p ? round(lo + rand() * (hi - lo)) : 0);
  const mine = (key, list, fixed) => { f[key] = wild && rand() < 0.5 ? of(SWATCHES.bright) : fixed ?? of(list); };
  if (!wild) for (const k of ['earPoint', 'doubleChin', 'uneven', 'foreheadHeight', 'mouthDepth', 'bite', 'browTilt', 'noseTip']) if (k in T && parts.some((p) => p.sliders.some((s) => s[0] === k))) T[k] = round(T[k] * 0.4);
  if (has('head')) { f.features = any(FEATURES); f.age = of(['young', 'young', 'middle', 'middle', 'old']); f.faceShape = any(FACE_SHAPES); }
  if (has('skin')) { f.skinTone = of(SWATCHES.skin); f.scar = rand() < (wild ? 0.5 : 0.06) ? of(Object.keys(SCARS).slice(1)) : 'none'; T.freckles = some(wild ? 0.5 : 0.25); T.moles = some(0.25, 0.2, 0.7); T.blush = some(0.4, 0.1, 0.6); T.liner = some(wild ? 0.5 : (1 - beards) * 0.3); T.eyeShadow = some(wild ? 0.5 : (1 - beards) * 0.2); f.shadowColor = of(SWATCHES.bright); }
  const pale = parseInt((f.skinTone || '#d8a07a').slice(1, 3), 16) > 205, dark = parseInt((f.skinTone || '#d8a07a').slice(1, 3), 16) < 150; // eyes and hair that often go with the skin
  if (has('eyes')) { f.eyeColor = of(wild ? [...SWATCHES.eye, ...SWATCHES.bright] : dark ? SWATCHES.eye.slice(0, 3) : pale ? SWATCHES.eye : SWATCHES.eye.slice(0, 5)); delete f.eyeColor2; if (rand() < (wild ? 0.3 : 0.02)) f.eyeColor2 = of(SWATCHES.eye); T.lashes = some(0.4); }
  if (has('hair')) { const H = SWATCHES.hair; f.hairStyle = any(HAIR_STYLES); mine('hairColor', f.age === 'old' ? H.slice(7) : dark ? H.slice(0, 3) : pale ? H.slice(0, 8) : H.slice(0, 5)); f.streakColor = wild ? of(SWATCHES.bright) : '#c9c9c9'; T.streaks = some({ young: 0.03, middle: 0.5, old: 0.6 }[f.age] ?? (wild ? 0.5 : 0.1)); }
  if (has('brows')) { f.browType = of(wild || part ? Object.keys(BROW_TYPES) : ['flat', 'flat', 'arched', 'arched', 'thin', 'bushy', 'raised', 'angled']); f.browColor = f.hairColor; }
  if (has('nose')) f.noseType = any(NOSE_TYPES);
  if (has('mouth')) { f.mouthType = of(wild ? Object.keys(MOUTH_TYPES) : ['neutral', 'smile', 'smile', 'smirk']); f.lipColor = of(wild ? [...SWATCHES.lip, ...SWATCHES.bright] : SWATCHES.lip); T.lipTint = some(wild ? 0.5 : (1 - beards) * 0.5, 0.3, 0.9); }
  if (has('beard')) { f.facialHair = rand() < (part ? 1 : beards) ? any(FACIAL_HAIR) : 'none'; mine('facialHairColor', null, f.hairColor); T.shadow = f.facialHair === 'none' ? some(beards * 0.5, 0.1, 0.5) : 0; }
  if (has('ears')) { f.earrings = rand() < (wild ? 0.6 : 0.25) ? of(Object.keys(EARRINGS).slice(1)) : 'none'; f.metal = of(wild ? SWATCHES.metal : SWATCHES.metal.slice(0, 3)); }
  if (has('extras')) { const more = (o, p) => (rand() < p ? of(Object.keys(o).slice(1)) : 'none'); f.glasses = more(GLASSES, part ? 0.7 : wild ? 0.5 : 0.22); f.lens = rand() < 0.4 ? 'dark' : 'clear'; f.piercing = more(PIERCINGS, part || wild ? 0.4 : 0.06); f.paint = more(PAINTS, part || wild ? 0.5 : 0); f.glassesColor = of(SWATCHES.metal); f.paintColor = of(SWATCHES.bright); }
  return f;
}
