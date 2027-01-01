// Numbers worked out from the live telemetry for the ride screen: averages over the
// last seconds and minutes, the lap so far, heart rate zones, training load, what is
// left in the tank, and so on. Fed once a second; adds its fields to the telemetry.
import { zoneOf } from './workouts.js';

export const SPANS = [5, 10, 30, 60, 300, 1200, 3600];
export const HR_ZONES = [[0.6, '#8a93a8'], [0.7, '#4cc2ff'], [0.8, '#43d17a'], [0.9, '#ffd24a'], [Infinity, '#ff5b5b']];
export const hrZone = (bpm, max) => (bpm && max ? HR_ZONES.findIndex(([to]) => bpm / max < to) + 1 : null);
// Tanaka's estimate; a higher heart rate seen during the ride replaces it.
export const maxHrOf = (age) => Math.round(208 - 0.7 * (age || 40));
const RESERVE = 20000; // joules above FTP a trained rider can spend before having to ease off

export class Meters {
  constructor({ kg = 75, age = 40, ftp = 200 } = {}) { Object.assign(this, { kg, ftp, hrMax: maxHrOf(age) }); this.reset(); }
  reset() {
    Object.assign(this, { t: -1, sum: [0], alt: [], best: {}, hrSum: 0, hrN: 0, hrTop: 0, cadSum: 0, cadN: 0, cadTop: 0, idle: 0, n: 0, left: RESERVE, inZone: new Array(8).fill(0), lap: null, out: {} });
  }

  // The average of the last `s` seconds; null until there are that many.
  over(s) { const n = this.sum.length - 1; return n >= s ? (this.sum[n] - this.sum[n - s]) / s : null; }

  feed(x) {
    const now = Math.floor(x.time || 0);
    if (now < this.t) this.reset(); // gone back in a replay
    if (now === this.t) return this.out;
    const secs = this.t < 0 ? 1 : Math.min(5, now - this.t); this.t = now;
    const w = x.power || 0, ftp = x.ftp || this.ftp, o = (this.out = {});
    for (let i = 0; i < secs; i++) this.sum.push(this.sum[this.sum.length - 1] + w);
    this.n += secs; if (!(x.cadence > 0) && w < 5) this.idle += secs; this.inZone[zoneOf(w, ftp)] += secs;
    this.left = Math.max(0, w > ftp ? this.left - (w - ftp) * secs : this.left + ((ftp - w) * (RESERVE - this.left) / RESERVE) * secs);
    if (x.heartRate) { this.hrSum += x.heartRate; this.hrN++; this.hrTop = Math.max(this.hrTop, x.heartRate); this.hrMax = Math.max(this.hrMax, x.heartRate); }
    if (x.cadence > 0) { this.cadSum += x.cadence; this.cadN++; this.cadTop = Math.max(this.cadTop, x.cadence); }

    for (const s of SPANS) { const v = this.over(s); o['power' + s] = v; if (v != null) this.best[s] = Math.max(this.best[s] || 0, v); }
    for (const s of [5, 60, 300, 1200]) o['best' + s] = this.best[s] ?? null;
    if (x.power != null) { o.pctFtp = w / ftp; o.reserve = this.left / RESERVE; }
    o.avgHr = this.hrN ? this.hrSum / this.hrN : null; o.maxHr = this.hrTop || null;
    if (x.heartRate) { o.pctHr = x.heartRate / this.hrMax; o.hrZoneNum = hrZone(x.heartRate, this.hrMax); o.hrZone = `Z${o.hrZoneNum}`; }
    o.avgCad = this.cadN ? this.cadSum / this.cadN : null; o.maxCad = this.cadTop || null;
    o.avgWkg = x.avgPower ? x.avgPower / this.kg : null;
    if (x.normPower > 0 && this.n > 60) {
      o.intensity = x.normPower / ftp; o.load = (this.n * o.intensity ** 2) / 36; o.steadiness = x.avgPower ? x.normPower / x.avgPower : null; o.perBeat = o.avgHr ? x.normPower / o.avgHr : null;
    }
    o.pedalTime = this.n - this.idle; o.coasting = this.n ? this.idle / this.n : null; o.zoneTime = this.inZone[zoneOf(w, ftp)];
    if (x.targetPower != null) o.offTarget = w - x.targetPower;

    this.alt.push([now, x.ascent || 0]); while (this.alt.length > 1 && now - this.alt[0][0] > 60) this.alt.shift();
    const [t0, a0] = this.alt[0]; o.climbRate = now - t0 >= 15 ? (((x.ascent || 0) - a0) / (now - t0)) * 3600 : null;
    if (x.climb) { const done = Math.min(1, Math.max(0, x.climbAt ?? 0)); o.climbLeft = x.climb.length * (1 - done); o.climbUp = (x.climb.ascent || 0) * (1 - done); }

    if (x.lapTime != null) { // the lap so far, from where it began
      let L = this.lap; if (!L || x.lapTime < L.last) L = this.lap = { from: Math.max(0, this.sum.length - 1 - Math.round(x.lapTime)), up: x.ascent || 0, hr: 0, hrN: 0, cad: 0, cadN: 0 };
      L.last = x.lapTime; if (x.heartRate) { L.hr += x.heartRate; L.hrN++; } if (x.cadence > 0) { L.cad += x.cadence; L.cadN++; }
      const n = this.sum.length - 1 - L.from; o.lapPower = n > 0 ? (this.sum[this.sum.length - 1] - this.sum[L.from]) / n : null;
      o.lapSpeed = x.lapTime > 1 ? x.lapDistance / x.lapTime : null; o.lapHr = L.hrN ? L.hr / L.hrN : null; o.lapCad = L.cadN ? L.cad / L.cadN : null; o.lapAscent = (x.ascent || 0) - L.up;
    }
    const ahead = x.roadAhead?.('gradient'), mean = (k) => { const g = ahead?.slice(0, k).filter((v) => v != null); return g?.length ? g.reduce((a, b) => a + b, 0) / g.length : null; };
    o.ahead500 = mean(13); o.ahead1000 = mean(25);
    const r = x.others?.race ? x.others : null; if (r) { o.racePlace = `${r.place}/${r.of}`; o.gapAhead = r.ahead ? r.ahead.gap : null; o.gapBehind = r.behind ? -r.behind.gap : null; }
    return o;
  }
}
