// What kind of course a route is, and what one lap of it means.
//   loop    ends where it starts; a lap is once round
//   outback ride to the far end, turn round, come home; a lap is there and back
//   free    a city's streets, wherever you like; no laps
//   oneway  start and finish are different places; the ride pauses at the end
// A route may carry `course`; otherwise it is worked out from its shape. A GPX
// that already goes out and back on the same road ends where it started, so it
// is a loop here and its distance is not doubled.
import { buildProfile } from './virtualRoute.js';

export const COURSE_TYPES = ['loop', 'outback', 'oneway'];
const JOIN_M = 30, JOIN_RISE_M = 8;

const cache = new WeakMap(); // route -> { segments, type, length }
function shapeOf(route) {
  const hit = cache.get(route);
  if (hit && hit.segments === route.segments && hit.n === route.segments.length) return hit;
  const p = buildProfile(route), a = p.points[0], b = p.points[p.points.length - 1];
  const joins = p.totalLength > 200 && Math.hypot(b.x - a.x, b.z - a.z) <= JOIN_M && Math.abs(b.y - a.y) <= JOIN_RISE_M;
  // a small outline and hill profile, for the picker's tiles
  const step = Math.max(1, Math.floor(p.points.length / 90)), few = p.points.filter((q, i, all) => i % step === 0 || i === all.length - 1 || q.gap || all[i + 1].gap);
  const out = { line: few.map((q) => [q.x, q.z, !!q.gap]), hills: few.map((q) => q.y), segments: route.segments, n: route.segments.length, type: joins ? 'loop' : 'outback', length: p.totalLength };
  cache.set(route, out);
  return out;
}

export const outline = (route) => shapeOf(route); // { line: [[x, z, starts afresh here]], hills: [y] }
export const endsMeet = (route) => shapeOf(route).type === 'loop';
// A saved "loop" only holds while the ends still meet: an edit may have opened it.
export function courseType(route) {
  if (route.course === 'free') return 'free'; // a city: no course at all
  if (route.course === 'loop') return shapeOf(route).type;
  return COURSE_TYPES.includes(route.course) ? route.course : shapeOf(route).type;
}
export function lapLength(route) {
  if (route.course === 'free') return 0;
  const L = shapeOf(route).length;
  return courseType(route) === 'outback' ? L * 2 : L;
}

// Distance into a lap -> { pos, dir } on the course line, whose length is L.
// `back` is a lap ridden against the direction the line was built in.
export function lapPos(type, L, d, back = false) {
  if (type === 'outback') { d = Math.max(0, Math.min(2 * L, d)); return d <= L ? { pos: d, dir: 1 } : { pos: 2 * L - d, dir: -1 }; }
  d = Math.max(0, Math.min(L, d));
  return back ? { pos: L - d, dir: -1 } : { pos: d, dir: 1 };
}
