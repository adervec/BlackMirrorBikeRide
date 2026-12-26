// Cameras. Every shot is worked out relative to the rider: where the camera
// stands, what it looks at and how wide it sees. "Cinematic" cuts between shots by
// itself, choosing ones that suit the moment. first: seen from the bike, so the
// rider is not drawn. scenic: also makes sense in a preview, where nobody rides.
import * as THREE from 'three';

const SHOTS = {
  chase: { label: 'Chase', scenic: true }, rear: { label: 'From the front' }, left: { label: 'Look left', first: true, scenic: true }, right: { label: 'Look right', first: true, scenic: true }, cockpit: { label: 'Cockpit', first: true, scenic: true },
  drone: { label: 'Drone', scenic: true }, helicopter: { label: 'Helicopter', scenic: true }, side: { label: 'Alongside' }, roadside: { label: 'Roadside' }, wheel: { label: 'Low wheel' },
  front: { label: 'Front corner' }, orbit: { label: 'Slow circle' }, drivetrain: { label: 'Pedals and chain' }, face: { label: 'Rider close up' }
};
// i18n-keys: Cinematic | Chase | From the front | Look left | Look right | Cockpit | Drone | Helicopter | Alongside | Roadside | Low wheel | Front corner | Slow circle | Pedals and chain | Rider close up
export const SHOT_IDS = Object.keys(SHOTS);
export const CAMERA_MODES = [...SHOT_IDS.slice(0, 9), 'cinematic', ...SHOT_IDS.slice(9)]; // keys 1 to 9, then 0
export const CAMERA_LABELS = { cinematic: 'Cinematic', ...Object.fromEntries(SHOT_IDS.map((k) => [k, SHOTS[k].label])) };
// The shots a cinematic ride uses unless the reader picks: the ones that show the ride.
export const MIX = ['chase', 'rear', 'drone', 'helicopter', 'side', 'roadside', 'wheel', 'front', 'orbit', 'drivetrain'];
export const viewsFor = (preview) => CAMERA_MODES.filter((m) => !preview || m === 'cinematic' || SHOTS[m].scenic);

const UP = new THREE.Vector3(0, 1, 0), V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// Which shots suit the moment, best first in weight. now: { speed, gradient, bend, landmark, hard, sprint }
export function suited(shots, now) {
  const w = {};
  for (const s of shots) w[s] = 1;
  const like = (n, ...ids) => ids.forEach((id) => { if (w[id]) w[id] *= n; });
  if (now.sprint) like(5, 'wheel', 'drivetrain', 'side'); else like(0.5, 'drivetrain');
  if (now.gradient > 0.03) like(4, 'helicopter', 'drone', 'front', 'rear');
  if (now.bend) like(4, 'helicopter', 'roadside', 'drone');
  if (now.company) like(4, 'side', 'drone', 'front', 'rear', 'helicopter');
  if (now.landmark) like(5, 'orbit', 'helicopter');
  if (now.room?.(0)) like(0, 'helicopter', 'drone', 'roadside', 'left', 'right');
  if (now.speed < 2) { like(4, 'orbit'); like(0, 'roadside'); }
  return w;
}

export class CameraRig {
  // options: { mix: [shot ids], every: seconds between cuts, calm }
  constructor(options = {}, random = Math.random) {
    this.options = { mix: MIX, every: 12, calm: false, ...options }; this.random = random;
    this.mode = 'chase'; this.shot = 'chase'; this.age = 0; this.look = { yaw: 0, pitch: 0, idle: 9 };
    this.pos = V(); this.at = V(); this.wide = 62; this.roll = 0; this._cut = true;
  }

  setMode(m) { if (!CAMERA_MODES.includes(m) || m === this.mode) return; this.mode = m; this._start(m === 'cinematic' ? 'chase' : m); this.until = 4; }
  cycle(dir = 1, among = CAMERA_MODES) { const i = among.indexOf(this.mode); this.setMode(among[(i + dir + among.length) % among.length]); return this.mode; }
  // free: { yaw, up, away, lift, tilt, fov }, a camera set by hand for a photo.
  avatarVisible() { return !!this.free || !SHOTS[this.shot].first; }
  // Dragging looks around; it swings back a little after letting go.
  drag(dx, dy) { this.look.yaw += dx; this.look.pitch = Math.max(-0.5, Math.min(0.9, this.look.pitch + dy)); this.look.idle = 0; }

  _start(shot) { this.shot = shot; this.age = 0; this.stand = null; this.side = this.random() < 0.5 ? -1 : 1; this._cut = true; }

  // Where a shot stands and looks. r: the rider (see update). tall: 1 for a normal bike.
  _place(r, shot = this.shot) {
    const f = V(Math.cos(r.heading), 0, Math.sin(r.heading)), s = V(-f.z, 0, f.x), p = V(r.pos.x, r.pos.y, r.pos.z), tall = r.tall || 1, t = this.options.calm ? 0 : this.age, side = this.side || 1, v = Math.min(r.speed || 0, 20);
    const at = (a, b, c, from = p) => from.clone().addScaledVector(f, a).addScaledVector(s, b).addScaledVector(UP, c), road = (d, up) => { const q = r.along(d); return V(q.x, q.y + up, q.z); };
    if (this.free) { const c = this.free; return [at(Math.cos(c.yaw) * c.away, Math.sin(c.yaw) * c.away, c.up), at(0, 0, tall + (c.lift || 0)), c.fov]; }
    switch (shot) {
      case 'rear': return [at(6.5, 0.9 * side, 1.8 * tall), at(0, 0, tall), 56];
      case 'left': case 'right': { const k = shot === 'left' ? -1 : 1; return [at(0, -k * 0.6, 1.6 * tall), at(4, k * 12, 1), 62]; }
      case 'cockpit': return [at(0.25, 0, 1.5 * tall), road(14, 0.9), 66];
      case 'drone': return [at(-10, Math.sin(t * 0.25) * 2.5, 6.5), road(12, 0.5), 56];
      case 'helicopter': return [at(-15, Math.sin(t * 0.12 + side) * 9, 19), road(7, 0), 46];
      case 'side': return [at(0.5 + Math.sin(t * 0.3) * 0.7, side * 3, 1.05), at(0.15, 0, 0.92 * tall), 56];
      case 'roadside': { // stands still while you ride past
        const d = this.stand?.d - r.distance;
        if (!this.stand || d < -14 || d > 60) { const lead = Math.max(11, Math.min(40, v * 3.5)), q = r.along(lead); this.stand = { d: r.distance + lead, at: V(q.x - Math.sin(r.heading) * 3.3 * side, q.y + 1.15, q.z + Math.cos(r.heading) * 3.3 * side) }; this._cut = true; }
        const far = this.stand.at.distanceTo(p); return [this.stand.at.clone(), at(0, 0, 0.95 * tall), Math.max(20, Math.min(58, 2 * Math.atan(2.4 / far) * 57.3 + 8))];
      }
      case 'wheel': return [at(-2.7, 0.85 * side, 0.45), at(4, -0.25 * side, 1), 68];
      case 'front': return [at(3.4, 2 * side, 1.35), at(0, 0, 0.95 * tall), 50];
      case 'orbit': { const a = side * (t * 0.22 + 2.4), l = 4.4; return [at(Math.cos(a) * l, Math.sin(a) * l * 0.68, 1.7), at(0, 0, 0.9 * tall), 54]; }
      case 'drivetrain': return [at(-0.35, 1.35, 0.5), at(0.05, 0, 0.42), 44];
      case 'face': return [at(1.9, 0.8 * side, 1.72 * tall), at(0.2, 0, 1.5 * tall), 40];
      default: return [at(-5.4 - v * 0.09, 0, 2.5 * tall + v * 0.02), road(7 + v * 0.4, 0.85), 62 + v * 0.45];
    }
  }

  // Does anything stand between the rider and this camera?
  _free(r, shot) { const keep = this.stand, cut = this._cut; const [pos] = this._place(r, shot); this.stand = keep; this._cut = cut; return (!r.clear || r.clear(r.pos, pos) > 0.99) && !(r.beside?.(r.pos, pos) < 1); }

  _next(r) {
    const all = (this.options.mix.length ? this.options.mix : MIX).filter((s) => SHOTS[s] && (!r.hidden || SHOTS[s].scenic)), others = all.filter((s) => s !== this.shot);
    const w = suited(others.length ? others : ['chase'], r), pool = Object.entries(w).filter(([, n]) => n > 0);
    while (pool.length) {
      let x = this.random() * pool.reduce((n, [, k]) => n + k, 0), i = pool.findIndex(([, k]) => (x -= k) < 0); if (i < 0) i = pool.length - 1;
      const [shot] = pool.splice(i, 1)[0]; this._start(shot);
      if (this._free(r, shot)) break; else this._start('chase');
    }
    this.until = this.options.every * (0.75 + this.random() * 0.5);
  }

  // r: { pos, heading, speed, gradient, distance, along(metres ahead) -> point, ground(x, z), clear(from, to) -> 0..1,
  //      tall, hidden (preview), and for the cinematic choice bend, landmark, hard, sprint }
  update(camera, r, dt) {
    this.age += dt; const calm = this.options.calm;
    if (this._p && Math.hypot(r.pos.x - this._p.x, r.pos.z - this._p.z) > 40) { this.stand = null; this._cut = true; } // through a doorway
    if (this.mode === 'cinematic') {
      // steady while the legs are busy, and always for a reader who wants calm
      if (calm || r.hard) { if (this.shot !== 'chase') this._start('chase'); this.until = this.age + 2; }
      else if (this.age > this.until) this._next(r);
      else if (this.age > 1.5 && this.shot !== 'chase' && r.beside?.(r.pos, this.pos) < 1) this._next(r);
      else if (this.age > 1.5 && r.clear && this.shot !== 'chase' && r.clear(r.pos, this.pos) < 0.99) this._next(r);
    }
    const first = !this.free && SHOTS[this.shot].first, [pos, at, wide] = this._place(r), p = V(r.pos.x, r.pos.y, r.pos.z), l = this.look;
    l.idle += dt; if (l.idle > 2) { const k = Math.exp(-dt * 2); l.yaw *= k; l.pitch *= k; }
    if (Math.abs(l.yaw) + Math.abs(l.pitch) > 0.001) {
      const turn = (o, by) => { const v = o.sub(by); v.applyAxisAngle(UP, -l.yaw); const flat = V(-v.z, 0, v.x).normalize(); return v.applyAxisAngle(flat, first ? l.pitch : -l.pitch).add(by); };
      if (first) turn(at, pos.clone()); else { const mid = p.clone().addScaledVector(UP, 1); turn(pos, mid); at.lerp(mid, Math.min(1, Math.abs(l.yaw) * 1.5)); }
    }
    if (!first && !this.free && !this.stand && r.clear) { const f = r.clear(p, pos); if (f < 1) { const mid = p.clone().addScaledVector(UP, 1.2); pos.sub(mid).multiplyScalar(Math.max(0.25, f)).add(mid); } }
    // Indoors the camera stays between the walls and under the roof.
    if (r.room && !this.stand) {
      const f = V(Math.cos(r.heading), 0, Math.sin(r.heading)); let a = pos.clone().sub(p).dot(f); const here = r.room(0); if (here) a = Math.max(-6.5, Math.min(6.5, a));
      const room = r.room(a) || here;
      if (room) { const q = r.along(a), turn = q.heading + (Math.cos(q.heading - r.heading) < 0 ? Math.PI : 0), s = V(-Math.sin(turn), 0, Math.cos(turn)), o = V(q.x, q.y, q.z), b = Math.max(0.7 - room.half, Math.min(room.half - 0.7, pos.clone().sub(o).dot(s))), up = Math.min(room.top - 1.4, Math.max(0.35, pos.y - q.y)); pos.copy(o).addScaledVector(s, b).addScaledVector(UP, up); }
    }
    // Follow in the rider's own frame, so speed never leaves the camera behind.
    pos.sub(p); at.sub(p);
    const still = this.stand && this.shot === 'roadside', k = this._cut || still ? 1 : 1 - Math.exp(-dt * (first ? 12 : 5));
    this.pos.sub(this._p || p).lerp(pos, k); this.at.sub(this._p || p).lerp(at, this._cut ? 1 : still ? 1 - Math.exp(-dt * 9) : k); this.wide += ((calm && !this.free && this.shot === 'chase' ? 64 : wide) - this.wide) * (this._cut ? 1 : 1 - Math.exp(-dt * 3));
    this.pos.add(p); this.at.add(p); this._p = p; this._cut = false;
    const inside = r.room && (r.room(0) || r.room((this.pos.x - p.x) * Math.cos(r.heading) + (this.pos.z - p.z) * Math.sin(r.heading))), floor = inside ? null : r.ground?.(this.pos.x, this.pos.z); if (floor != null && this.pos.y < floor + 0.35) this.pos.y = floor + 0.35;
    camera.position.copy(this.pos); camera.lookAt(this.at);
    // Lean into a bend, a few degrees at most.
    const lean = calm || (this.shot !== 'chase' && this.shot !== 'cockpit') ? 0 : Math.max(-0.06, Math.min(0.06, (r.turn || 0) * (r.speed || 0) * 0.35));
    if (this.free) this.roll = this.free.tilt || 0; else this.roll += (lean - this.roll) * (1 - Math.exp(-dt * 2)); camera.rotateZ(-this.roll);
    if (Math.abs(camera.fov - this.wide) > 0.05) { camera.fov = this.wide; camera.updateProjectionMatrix(); }
  }
}
