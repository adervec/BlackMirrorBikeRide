// Garmin TCX export of a recorded activity. Plain XML, no positions — Strava,
// Intervals.icu and friends import it as a virtual/indoor ride with power, HR,
// cadence and speed. (FIT would be ~200 lines of binary encoding for no gain.)

import { profileAt } from '../routes/virtualRoute.js';
import { distanceAtTime } from './activity.js';

const iso = (ms) => new Date(ms).toISOString();

// One ride, or several from one outing with the breaks between them kept: a list
// of { ride, profile }, oldest first.
export const activityToTcx = (ride, profile = null) => ridesToTcx([{ ride, profile }]);
export function ridesToTcx(list) {
  let before = 0;
  const parts = list.map(({ ride, profile }) => { const x = lapsOf(ride, profile, before); before += ride.distanceM || 0; return x; });
  const names = [...new Set(list.map(({ ride: a }) => `${a.routeName || 'Ride'}${a.reverse ? ' (reverse)' : ''}`))].join(', ');
  return `<?xml version="1.0" encoding="UTF-8"?>
<TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2" xmlns:ns3="http://www.garmin.com/xmlschemas/ActivityExtension/v2">
  <Activities>
    <Activity Sport="Biking">
      <Id>${parts[0].start}</Id>
${parts.map((p) => p.laps).join('\n')}
      <Notes>${escapeXml(names)}, Black Mirror Bike Ride</Notes>
    </Activity>
  </Activities>
</TrainingCenterDatabase>
`;
}

// before: metres ridden earlier in the same file, since its distance only grows.
function lapsOf(activity, profile, before) {
  const endMs = Date.parse(activity.date) || Date.now();
  const startMs = endMs - (activity.durationS || 0) * 1000;
  const S = activity.samples || [];
  const kcal = Math.round((activity.energyJ || 0) / 4184);

  const tp = (x) => {
    const alt = profile ? profileAt(profile, x.x ?? x.d).y : null;
    return `      <Trackpoint>
        <Time>${iso(startMs + x.t * 1000)}</Time>${alt != null ? `
        <AltitudeMeters>${alt.toFixed(1)}</AltitudeMeters>` : ''}
        <DistanceMeters>${(before + (x.d || 0)).toFixed(1)}</DistanceMeters>${x.hr != null ? `
        <HeartRateBpm><Value>${Math.round(x.hr)}</Value></HeartRateBpm>` : ''}${x.c != null ? `
        <Cadence>${Math.round(x.c)}</Cadence>` : ''}
        <Extensions><ns3:TPX><ns3:Speed>${(x.s || 0).toFixed(2)}</ns3:Speed><ns3:Watts>${Math.round(x.p || 0)}</ns3:Watts></ns3:TPX></Extensions>
      </Trackpoint>`;
  };

  // One <Lap> per lap ridden, plus whatever came after the last line.
  const end = activity.durationS || 0;
  const marks = [0, ...(activity.laps || []).map((l) => l.t1).filter((x) => x > 0 && x < end - 0.5), end];
  const lap = (t0, t1, last) => {
    const pts = S.filter((x) => (x.t >= t0 || t0 === 0) && (x.t < t1 || last));
    const mean = (k) => { const v = pts.map((x) => x[k]).filter((x) => x != null); return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null; };
    const whole = marks.length === 2, avgHr = mean('hr');
    const metres = whole ? activity.distanceM || 0 : distanceAtTime(S, t1) - distanceAtTime(S, t0);
    return `      <Lap StartTime="${iso(startMs + t0 * 1000)}">
        <TotalTimeSeconds>${(t1 - t0).toFixed(1)}</TotalTimeSeconds>
        <DistanceMeters>${metres.toFixed(1)}</DistanceMeters>
        <MaximumSpeed>${pts.reduce((m, x) => Math.max(m, x.s || 0), 0).toFixed(2)}</MaximumSpeed>
        <Calories>${Math.round(kcal * (end ? (t1 - t0) / end : 1))}</Calories>${avgHr != null ? `
        <AverageHeartRateBpm><Value>${avgHr}</Value></AverageHeartRateBpm>` : ''}
        <Intensity>Active</Intensity>
        <TriggerMethod>Manual</TriggerMethod>
        <Track>
${pts.map(tp).join('\n')}
        </Track>
        <Extensions><ns3:LX><ns3:AvgWatts>${whole ? Math.round(activity.avgPower || 0) : mean('p') || 0}</ns3:AvgWatts></ns3:LX></Extensions>
      </Lap>`;
  };

  return { start: iso(startMs), laps: marks.slice(1).map((t1, i) => lap(marks[i], t1, i === marks.length - 2)).join('\n') };
}

function escapeXml(s) {
  return String(s).replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]));
}

export function tcxFilename(activity) {
  const d = new Date(activity.date);
  const stamp = isNaN(d) ? 'ride' : d.toISOString().slice(0, 16).replace(/[:T]/g, '-');
  return `${(activity.routeName || 'ride').replace(/\W+/g, '_')}_${stamp}.tcx`;
}
