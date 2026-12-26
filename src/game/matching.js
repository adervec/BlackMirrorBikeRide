// Which rides here are part of which Garmin or Strava activity, from
// shared-activities.json (the AI runner's file, only read here). One watch
// recording can hold several rides, and one ride can be split over two.
import { isPractice } from './activity.js';

const MIN = 60000;
export const SLACK = 5 * MIN; // how far two clocks may be apart

// The file is outside data: keep known fields with believable values.
export function parseFeed(json) {
  const n = (v, lo, hi) => (typeof v === 'number' && v >= lo && v <= hi ? v : null);
  return (Array.isArray(json?.activities) ? json.activities : []).flatMap((a) => {
    const at = Date.parse(a?.start), min = n(a?.minutes, 1, 2880);
    const ids = (Array.isArray(a?.ids) ? a.ids : []).filter((x) => /^(strava|garmin):[\w-]{1,40}$/.test(x));
    if (!Number.isFinite(at) || !min || !ids.length || !['ride', 'other'].includes(a.kind)) return [];
    return [{ ids, at, end: at + min * MIN, min, km: n(a.km, 0, 2000), kind: a.kind,
      out: a.kind === 'ride' && !/virtual|indoor/i.test(String(a.type || '')) && a.km > 0,
      hr: n(a.avg_hr, 30, 230), maxHr: n(a.max_hr, 30, 240), kcal: n(a.kcal, 0, 20000) }];
  }).slice(-2000);
}

export const spanOf = (ride) => { const end = Date.parse(ride.date); return { at: end - (ride.durationS || 0) * 1000, end }; };
const shared = (a, b) => Math.max(0, Math.min(a.end, b.end) - Math.max(a.at, b.at));

// How sure one ride is part of one activity: 'yes', 'maybe' or null.
// The feed gives moving time, so an activity with breaks ends later than its
// minutes say. Only the reader can tell then, unless other rides fill the gap.
function sure(ride, act) {
  const r = spanOf(ride), len = r.end - r.at;
  if (len <= 0) return null;
  const roomy = { at: act.at - SLACK, end: act.end + SLACK };
  const part = shared(r, act) / Math.min(len, act.end - act.at);
  if (act.kind === 'ride' && !act.out && shared(r, roomy) >= len * 0.9 && part > 0.5) return 'yes';
  if (act.kind === 'ride' && !act.out && act.at >= r.at - SLACK && act.end <= r.end + SLACK && part > 0.8) return 'yes'; // half of a split ride
  return shared(r, roomy) > len * 0.3 ? 'maybe' : null;
}
const same = (x, y) => x.ids.some((id) => y.includes(id));

// ride.linked and ride.notLinked are the reader's own answers and always win.
// Returns [{ act, rides, maybe }] for activities with at least one of either.
export function matchFeed(rides, feed) {
  const real = rides.filter((r) => !isPractice(r) && Number.isFinite(Date.parse(r.date)));
  const from = real.map((r) => spanOf(r)), out = [];
  for (const act of feed) {
    const g = { act, rides: [], maybe: [] };
    real.forEach((r, i) => {
      if (same(act, r.linked || [])) { g.rides.push(r); return; }
      if (from[i].end < act.at - 3 * 60 * MIN || from[i].at > act.end + 3 * 60 * MIN || same(act, r.notLinked || [])) return;
      const s = sure(r, act);
      if (s) g[s === 'yes' ? 'rides' : 'maybe'].push(r);
    });
    if (g.rides.length || g.maybe.length) out.push(g);
  }
  const early = (a, b) => spanOf(a).at - spanOf(b).at;
  for (const g of out) { g.rides.sort(early); g.maybe.sort(early); }
  return out.sort((a, b) => b.act.at - a.act.at);
}

// Breaks between the rides, and activity time no ride explains (seconds).
export function gapsOf({ act, rides }) {
  const spans = rides.map(spanOf);
  const breaks = spans.slice(1).map((s, i) => Math.max(0, (s.at - spans[i].end) / 1000));
  const ridden = rides.reduce((s, r) => s + (r.durationS || 0), 0);
  const within = breaks.reduce((s, b) => s + b, 0);
  return { ridden, breaks, other: Math.max(0, act.min * 60 - ridden - within) };
}
export const stravaUrl = (act) => { const id = act.ids.find((x) => /^strava:\d+$/.test(x)); return id ? `https://www.strava.com/activities/${id.slice(7)}` : null; };
export const garminUrl = (act) => { const id = act.ids.find((x) => /^garmin:\d+$/.test(x)); return id ? `https://connect.garmin.com/modern/activity/${id.slice(7)}` : null; };
