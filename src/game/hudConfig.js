// Catalogue of every stat the HUD can show, plus the default layout.
//
// Each reading maps to a field on the live telemetry object (see session.js)
// and a measurement `type` used by the units system. A few readings use
// special types handled directly by the HUD renderer:
//   'time'  -> hh:mm:ss formatting
//   'wkg'   -> watts per kilogram (no unit conversion)
//   'gap'   -> seconds, with a sign
//   'share' -> 0 to 1, shown as a percentage
//   'text'  -> raw string (e.g. surface name)

// Labels stay English here (translations load after import); hud.js translates them when shown.
// i18n-keys: Power | Power (3s) | Avg Power | Norm. Power | Max Power | Speed | Avg Speed | Max Speed | Cadence | Heart Rate | Distance | Ideal distance | Dist. Remaining | Elapsed | Time Left (est) | Gradient | Altitude | Ascent | Descent | Energy | Surface | Air Temp | Gap to ghost | Course done | Climbing done | Effort done (est.) | Next Turn | Target | Workout | Zone | Lap | Lap Time | Lap Distance | Last Lap | Best Lap
// i18n-keys: Best Lap | W / kg | Power (5s) | Power (10s) | Power (30s) | Power (1 min) | Power (5 min) | Power (20 min) | Power (60 min) | Best 5s | Best 1 min | Best 5 min | Best 20 min | % of FTP | Avg W / kg | Lap Power | Avg Heart Rate | Max Heart Rate | % of max heart rate | Heart rate zone | Lap Heart Rate | Avg Cadence | Max Cadence | Lap Cadence | Lap Speed | Lap Ascent | Intensity | Training load | Variability | Watts per heartbeat | Reserve above FTP (est.) | Time in this zone | Off target | Climbing rate | Climb: distance left | Climb: height left | Gradient, next 500 m | Gradient, next 1 km | Time pedalling | Time coasting | Time of day | Finish at (est.) | Race place | Gap to rider ahead | Gap to rider behind
export const READINGS = {
  power:           { label: 'Power',          type: 'power',       field: 'power', trend: true },
  power3s:         { label: 'Power (3s)',      type: 'power',       field: 'power3s', trend: true },
  avgPower:        { label: 'Avg Power',       type: 'power',       field: 'avgPower' },
  normPower:       { label: 'Norm. Power',     type: 'power',       field: 'normPower' },
  maxPower:        { label: 'Max Power',       type: 'power',       field: 'maxPower' },
  wkg:             { label: 'W / kg',          type: 'wkg',         field: 'wkg', trend: true },
  speed:           { label: 'Speed',           type: 'speed',       field: 'speed', trend: true },
  avgSpeed:        { label: 'Avg Speed',       type: 'speed',       field: 'avgSpeed' },
  maxSpeed:        { label: 'Max Speed',       type: 'speed',       field: 'maxSpeed' },
  cadence:         { label: 'Cadence',         type: 'cadence',     field: 'cadence', trend: true },
  heartRate:       { label: 'Heart Rate',      type: 'heartRate',   field: 'heartRate', trend: true },
  distance:        { label: 'Distance',        type: 'distance',    field: 'distance' },
  idealDistance:   { label: 'Ideal distance',  type: 'distance',    field: 'idealDistance' },
  distanceRemaining:{ label: 'Dist. Remaining', type: 'distance',   field: 'distanceRemaining' },
  time:            { label: 'Elapsed',         type: 'time',        field: 'time' },
  timeRemaining:   { label: 'Time Left (est)', type: 'time',        field: 'timeRemaining' },
  gradient:        { label: 'Gradient',        type: 'gradient',    field: 'gradient', trend: true },
  altitude:        { label: 'Altitude',        type: 'altitude',    field: 'altitude', trend: true },
  ascent:          { label: 'Ascent',          type: 'altitude',    field: 'ascent' },
  descent:         { label: 'Descent',         type: 'altitude',    field: 'descent' },
  energy:          { label: 'Energy',          type: 'energy',      field: 'energy' },
  surface:         { label: 'Surface',         type: 'text',        field: 'surface' },
  temperature:     { label: 'Air Temp',        type: 'temperature', field: 'temperature' },
  ghostGap:        { label: 'Gap to ghost',    type: 'gap',         field: 'ghostGap', trend: true },
  progress:        { label: 'Course done',     type: 'share',       field: 'progress' },
  climbDone:       { label: 'Climbing done',   type: 'share',       field: 'climbDone' },
  effortDone:      { label: 'Effort done (est.)', type: 'share',    field: 'effortDone' },
  nextTurn:        { label: 'Next Turn',       type: 'text',        field: 'nextTurn' },
  targetPower:     { label: 'Target',          type: 'power',       field: 'targetPower' },
  workoutStep:     { label: 'Workout',         type: 'text',        field: 'workoutStep' },
  zone:            { label: 'Zone',            type: 'text',        field: 'zone' },
  lap:             { label: 'Lap',             type: 'text',        field: 'lap' },
  lapTime:         { label: 'Lap Time',        type: 'time',        field: 'lapTime' },
  lapDistance:     { label: 'Lap Distance',    type: 'distance',    field: 'lapDistance' },
  lastLap:         { label: 'Last Lap',        type: 'time',        field: 'lastLap' },
  bestLap:         { label: 'Best Lap',        type: 'time',        field: 'bestLap' },
  // worked out by metrics.js
  power5: { label: 'Power (5s)', type: 'power', field: 'power5' },
  power10: { label: 'Power (10s)', type: 'power', field: 'power10' },
  power30: { label: 'Power (30s)', type: 'power', field: 'power30' },
  power60: { label: 'Power (1 min)', type: 'power', field: 'power60' },
  power300: { label: 'Power (5 min)', type: 'power', field: 'power300' },
  power1200: { label: 'Power (20 min)', type: 'power', field: 'power1200' },
  power3600: { label: 'Power (60 min)', type: 'power', field: 'power3600' },
  best5: { label: 'Best 5s', type: 'power', field: 'best5' },
  best60: { label: 'Best 1 min', type: 'power', field: 'best60' },
  best300: { label: 'Best 5 min', type: 'power', field: 'best300' },
  best1200: { label: 'Best 20 min', type: 'power', field: 'best1200' },
  pctFtp: { label: '% of FTP', type: 'share', field: 'pctFtp', trend: true },
  avgWkg: { label: 'Avg W / kg', type: 'wkg', field: 'avgWkg' },
  lapPower: { label: 'Lap Power', type: 'power', field: 'lapPower' },
  avgHr: { label: 'Avg Heart Rate', type: 'heartRate', field: 'avgHr' },
  maxHr: { label: 'Max Heart Rate', type: 'heartRate', field: 'maxHr' },
  pctHr: { label: '% of max heart rate', type: 'share', field: 'pctHr', trend: true },
  hrZone: { label: 'Heart rate zone', type: 'text', field: 'hrZone' },
  lapHr: { label: 'Lap Heart Rate', type: 'heartRate', field: 'lapHr' },
  avgCad: { label: 'Avg Cadence', type: 'cadence', field: 'avgCad' },
  maxCad: { label: 'Max Cadence', type: 'cadence', field: 'maxCad' },
  lapCad: { label: 'Lap Cadence', type: 'cadence', field: 'lapCad' },
  lapSpeed: { label: 'Lap Speed', type: 'speed', field: 'lapSpeed' },
  lapAscent: { label: 'Lap Ascent', type: 'altitude', field: 'lapAscent' },
  intensity: { label: 'Intensity', type: 'n2', field: 'intensity' },
  load: { label: 'Training load', type: 'n0', field: 'load' },
  steadiness: { label: 'Variability', type: 'n2', field: 'steadiness' },
  perBeat: { label: 'Watts per heartbeat', type: 'n2', field: 'perBeat' },
  reserve: { label: 'Reserve above FTP (est.)', type: 'share', field: 'reserve', trend: true },
  zoneTime: { label: 'Time in this zone', type: 'time', field: 'zoneTime' },
  offTarget: { label: 'Off target', type: 'signedW', field: 'offTarget', trend: true },
  climbRate: { label: 'Climbing rate', type: 'vam', field: 'climbRate', trend: true },
  climbLeft: { label: 'Climb: distance left', type: 'distance', field: 'climbLeft' },
  climbUp: { label: 'Climb: height left', type: 'altitude', field: 'climbUp' },
  ahead500: { label: 'Gradient, next 500 m', type: 'gradient', field: 'ahead500' },
  ahead1000: { label: 'Gradient, next 1 km', type: 'gradient', field: 'ahead1000' },
  pedalTime: { label: 'Time pedalling', type: 'time', field: 'pedalTime' },
  coasting: { label: 'Time coasting', type: 'share', field: 'coasting' },
  clock: { label: 'Time of day', type: 'clock', field: 'clock' },
  arrive: { label: 'Finish at (est.)', type: 'clock', field: 'arrive' },
  racePlace: { label: 'Race place', type: 'text', field: 'racePlace' },
  gapAhead: { label: 'Gap to rider ahead', type: 'gap', field: 'gapAhead', trend: true },
  gapBehind: { label: 'Gap to rider behind', type: 'gap', field: 'gapBehind', trend: true },
};

// The same readings, grouped for choosing.
// i18n-keys: Power | Heart and legs | Speed and distance | Time | Hills | Laps | Workout and effort | Race and place
export const GROUPS = {
  Power: ['power', 'power3s', 'power5', 'power10', 'power30', 'power60', 'power300', 'power1200', 'power3600', 'avgPower', 'normPower', 'maxPower', 'best5', 'best60', 'best300', 'best1200', 'wkg', 'avgWkg', 'pctFtp', 'zone', 'zoneTime'],
  'Heart and legs': ['heartRate', 'avgHr', 'maxHr', 'pctHr', 'hrZone', 'cadence', 'avgCad', 'maxCad', 'perBeat', 'pedalTime', 'coasting'],
  'Speed and distance': ['speed', 'avgSpeed', 'maxSpeed', 'distance', 'idealDistance', 'distanceRemaining', 'progress', 'surface', 'nextTurn'],
  Time: ['time', 'timeRemaining', 'arrive', 'clock'],
  Hills: ['gradient', 'ahead500', 'ahead1000', 'altitude', 'ascent', 'descent', 'climbDone', 'climbRate', 'climbLeft', 'climbUp'],
  Laps: ['lap', 'lapTime', 'lapDistance', 'lastLap', 'bestLap', 'lapPower', 'lapSpeed', 'lapHr', 'lapCad', 'lapAscent'],
  'Workout and effort': ['targetPower', 'offTarget', 'workoutStep', 'intensity', 'load', 'steadiness', 'reserve', 'energy', 'effortDone', 'temperature'],
  'Race and place': ['racePlace', 'gapAhead', 'gapBehind', 'ghostGap']
};

// What a full ring or bar means: [empty, full] for a reading, from the moment's own numbers.
export function rangeOf(id, x) {
  const def = READINGS[id], ty = def.type;
  if (ty === 'power') return [0, x.targetPower ? x.targetPower * 1.25 : (x.ftp || 200) * 1.3];
  if (id === 'pctFtp') return [0, 1.3]; if (id === 'pctHr') return [0.4, 1];
  return { share: [0, 1], wkg: [0, 5], heartRate: [50, 190], cadence: [0, 120], speed: [0, 50 / 3.6], gradient: [-0.12, 0.12], vam: [0, 1500], n2: [0, 1.3], n0: [0, 150], signedW: [-60, 60], gap: [-30, 30] }[ty] || null;
}

// Ready-made layouts, in the order shown.
export const LAYOUTS = {
  minimal: ['power', 'speed', 'time', 'distance'],
  everyday: ['power', 'heartRate', 'speed', 'cadence', 'distance', 'time', 'gradient', 'idealDistance', 'lap', 'lapTime'],
  workout: ['targetPower', 'power', 'heartRate', 'cadence', 'zone', 'time', 'workoutStep', 'energy'],
  climb: ['power', 'wkg', 'gradient', 'climbDone', 'altitude', 'heartRate', 'speed', 'time'],
  race: ['racePlace', 'gapAhead', 'gapBehind', 'power', 'wkg', 'heartRate', 'speed', 'distanceRemaining', 'gradient', 'power300'],
  explore: ['speed', 'power', 'distance', 'time', 'clock', 'ascent'],
  numbers: ['power', 'heartRate', 'power300', 'normPower', 'cadence', 'speed', 'pctFtp', 'intensity', 'load', 'reserve', 'time', 'distance', 'lapPower', 'lapTime', 'avgHr', 'energy'],
  cinema: ['power', 'speed', 'time'],
  everything: Object.keys(READINGS)
};
// Turn a layout on: its readings first, in its order. Units, sizes and trend lines stay as they were.
export function applyLayout(hud, id) {
  const want = LAYOUTS[id], of = (x) => hud.find((l) => l.id === x) || { id: x, unit: null };
  return [...want.map((x) => ({ ...of(x), visible: true })), ...hud.filter((l) => !want.includes(l.id)).map((l) => ({ ...l, visible: false }))];
}

// One entry per reading, in order: { id, visible, unit, size, spark, dock, style, name, ink, dec }.
//   unit   overrides the unit chosen for the whole app
//   size   's' small, 'l' wide, 'xl' huge     dock  where it stands (screens.js DOCKS); none = top left
//   style  'ring' or 'bar' beside the number  name  the reader's own label
//   ink    a colour from screens.js INKS, or 'zone' / 'plain'   dec  decimals
//   spark  trend line: seconds back, 'all' the whole ride, 'ahead' the road to come, 'off', or null for the default
// Everyday is the default: enough for a ride, without covering the road.
export const DEFAULT_HUD_LAYOUT = applyLayout(Object.keys(READINGS).map((id) => ({ id, visible: false, unit: null })), 'everyday');

// The default trend lines: power and heart rate for five minutes, where there is room.
export function sparkSpan(item, wide) {
  if (!READINGS[item.id]?.trend || item.spark === 'off') return null;
  return item.spark || (wide && (item.id === 'power' || item.id === 'heartRate') ? 300 : null);
}

// Saved layouts predate readings added later; append whatever they lack.
export function completeHudLayout(saved) {
  const out = Array.isArray(saved) ? saved.filter((l) => READINGS[l.id]) : [];
  for (const d of DEFAULT_HUD_LAYOUT) if (!out.some((l) => l.id === d.id)) out.push({ ...d });
  return out;
}
