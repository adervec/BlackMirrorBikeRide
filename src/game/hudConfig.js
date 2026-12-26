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
  bestLap:         { label: 'Best Lap',        type: 'time',        field: 'bestLap' }
};

// Ready-made layouts, in the order shown.
export const LAYOUTS = {
  minimal: ['power', 'speed', 'time', 'distance'],
  everyday: ['power', 'heartRate', 'speed', 'cadence', 'distance', 'time', 'gradient', 'idealDistance', 'lap', 'lapTime'],
  workout: ['targetPower', 'power', 'heartRate', 'cadence', 'zone', 'time', 'workoutStep', 'energy'],
  climb: ['power', 'wkg', 'gradient', 'climbDone', 'altitude', 'heartRate', 'speed', 'time'],
  everything: Object.keys(READINGS)
};
// Turn a layout on: its readings first, in its order. Units, sizes and trend lines stay as they were.
export function applyLayout(hud, id) {
  const want = LAYOUTS[id], of = (x) => hud.find((l) => l.id === x) || { id: x, unit: null };
  return [...want.map((x) => ({ ...of(x), visible: true })), ...hud.filter((l) => !want.includes(l.id)).map((l) => ({ ...l, visible: false }))];
}

// One entry per reading, in order: { id, visible, unit, size, spark }.
//   unit   overrides the unit chosen for the whole app
//   size   'l' = double width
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
