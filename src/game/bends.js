// "Bear right in 80 m", but only when it helps: a bend is a stretch of road
// that curves clearly more sharply than the road the rider is on now, and turns
// at least MIN_TURN in all. A velodrome or any steady circle never has one.
const WINDOW = 24;            // metres over which curvature is measured
const LOOK = 400;             // how far ahead to look
const MIN_CURVE = 0.0035;     // rad/m; gentler than a 285 m radius is just road
const MIN_TURN = 0.35;        // rad (20 degrees)

// pos: metres along the profile. dir: +1 or -1. loop: look on past the start line.
// Returns { dist, right } or null.
export function nextBend(profile, pos, dir = 1, loop = false) {
  const pts = profile.points, L = profile.totalLength;
  const round = pts[pts.length - 1].heading - pts[0].heading; // what one lap adds to the heading
  const clamp = (s) => (loop ? s : Math.max(0, Math.min(L, s)));
  const at = (s) => {
    let extra = 0;
    if (loop) { const n = Math.floor(s / L); s -= n * L; extra = n * round; }
    let lo = 0, hi = pts.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (pts[m].s < s) lo = m + 1; else hi = m; }
    const b = pts[lo], a = pts[Math.max(0, lo - 1)], f = b.s > a.s ? (s - a.s) / (b.s - a.s) : 0;
    return extra + a.heading + (b.heading - a.heading) * f;
  };
  // signed so that + is always the rider's right
  const curve = (d) => {
    const a = clamp(pos + dir * (d - WINDOW / 2)), b = clamp(pos + dir * (d + WINDOW / 2));
    return Math.abs(b - a) < 4 ? 0 : (at(b) - at(a)) / Math.abs(b - a);
  };
  const now = curve(0);
  let start = null, turned = 0, sign = 0;
  for (let d = 8; d <= LOOK + 120; d += 8) {
    const c = curve(d);
    const sharp = Math.abs(c) > MIN_CURVE && (c * now <= 0 || Math.abs(c) > Math.abs(now) * 1.6);
    if (sharp && (start == null || Math.sign(c) === sign)) {
      if (start == null) { if (d > LOOK) return null; start = d; sign = Math.sign(c); }
      turned += Math.abs(c) * 8;
      if (turned >= MIN_TURN) return { dist: start, right: sign > 0 };
    } else if (start != null) {
      start = null; turned = 0;
    }
  }
  return null;
}
