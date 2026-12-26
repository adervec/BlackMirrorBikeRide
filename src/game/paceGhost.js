// A made-up ghost: one lap ridden at steady watts on this course, with your own
// weight and bike and the same physics, so it climbs and descends like you would.
import { buildProfile, profileAt } from '../routes/virtualRoute.js';
import { courseType, lapLength, lapPos } from '../routes/course.js';
import { surfaceCrr } from '../physics/surfaces.js';
import { createPhysics, computeCdA, totalMass } from '../physics/engine.js';
import { computeBikeSpec } from '../profile/garage.js';

export function paceGhost({ route, reverse, player, bike, watts, speed = null }) {
  if (speed) { // the steady watts that average this speed over the lap
    let lo = 20, hi = 1500, best = null;
    const want = lapLength(route) / speed;
    for (let i = 0; i < 12; i++) {
      const mid = (lo + hi) / 2, g = paceGhost({ route, reverse, player, bike, watts: mid });
      if (g && g.time <= want) { hi = mid; best = g; } else lo = mid;
    }
    return best;
  }
  const spec = computeBikeSpec(bike), profile = buildProfile(route, { reverse }), type = courseType(route), len = lapLength(route);
  const phys = createPhysics({ massKg: totalMass(player, spec), cda: computeCdA(player, spec), airDensity: route.airDensity || 1.25, drivetrainEfficiency: spec.drivetrainEfficiency });
  const samples = [{ t: 0, d: 0 }], DT = 0.2;
  let d = 0, v = 0, time = 0;
  while (d < len && time < 86400) {
    const at = lapPos(type, profile.totalLength, d), st = profileAt(profile, at.pos);
    v = phys.step(v, watts, st.gradient * at.dir, Math.max(0.0015, surfaceCrr(st.surfaceId) + spec.crr - 0.004), DT).v;
    d += v * DT; time += DT;
    if (Math.floor(time) > samples[samples.length - 1].t) samples.push({ t: time, d });
    if (time > 60 && v < 0.05) return null; // these watts never get up the hill
  }
  samples.push({ t: time, d: len });
  return { kind: 'watts', time, samples };
}
