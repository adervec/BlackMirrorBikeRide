// How much of a course is behind you: by distance, by climbing, and by the work
// of pedalling it. The work is worked out before the start by running a steady
// ride over the course, so your place on the course gives the share: it only
// goes up, ends at 100%, and does not jump when you surge or rest.
import { profileAt } from '../routes/virtualRoute.js';
import { lapPos } from '../routes/course.js';

const DS = 10, FLAT_M = 10, G = 9.80665;
const ease = (v) => Math.max(0, Math.min(1, (15 - v) / 4)); // riders stop pushing between 40 and 54 km/h

// ponytail: the speed settles towards steady over 60 m instead of a full physics run; it is an estimate.
export function lapPlan({ profile, type, against = false, physics, watts, crrOf }) {
  const L = profile.totalLength, len = type === 'outback' ? 2 * L : L, n = Math.max(1, Math.ceil(len / DS)), ds = len / n;
  const { massKg: m, cda, airDensity, eta = 0.97 } = physics;
  const climb = [0], work = [0];
  let v = 5, y = profileAt(profile, lapPos(type, L, 0, against).pos).y;
  for (let i = 1; i <= n; i++) {
    const at = lapPos(type, L, (i - 0.5) * ds, against), st = profileAt(profile, at.pos);
    const th = Math.atan(st.gradient * at.dir), hold = m * G * (Math.sin(th) + crrOf(st.surfaceId) * Math.cos(th));
    let lo = 0.8, hi = 25;
    for (let k = 0; k < 18; k++) { const x = (lo + hi) / 2; if (watts * ease(x) * eta / x > 0.5 * airDensity * cda * x * x + hold) lo = x; else hi = x; }
    v = lo + (v - lo) * Math.exp(-ds / 60);
    work.push(work[i - 1] + watts * ease(v) * ds / v);
    const y1 = profileAt(profile, lapPos(type, L, i * ds, against).pos).y;
    climb.push(climb[i - 1] + Math.max(0, y1 - y)); y = y1;
  }
  const share = (a, d) => { const x = Math.max(0, Math.min(n, d / ds)), i = Math.min(n - 1, Math.floor(x)); return (a[i] + (a[i + 1] - a[i]) * (x - i)) / a[n]; };
  const flat = climb[n] < FLAT_M;
  return {
    len, ascent: climb[n], flat,
    at: (d) => ({ progress: Math.max(0, Math.min(1, d / len)), climb: flat ? null : share(climb, d), effort: work[n] > 0 ? share(work, d) : Math.min(1, d / len) })
  };
}
