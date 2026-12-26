// Your weigh-ins, from shared-body.json: the file the maker's AI runner fills
// from the scale (house standard 27). This app only ever reads it.
import { isoDay } from '../i18n.js';

const DAY = 86400000;
const at = (day) => Date.parse(day + 'T00:00:00');

// The file is outside data: keep only known fields with believable values.
export function parseBody(doc) {
  const days = Array.isArray(doc?.days) ? doc.days : [];
  const seen = new Map();
  for (const d of days) {
    const kg = Number(d?.weight_kg), fat = Number(d?.body_fat_pct);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d?.date) || !Number.isFinite(at(d.date)) || !(kg >= 30 && kg <= 250)) continue;
    seen.set(d.date, { date: d.date, kg: Math.round(kg * 10) / 10, ...(fat >= 2 && fat <= 70 ? { fat: Math.round(fat * 10) / 10 } : {}) });
  }
  return [...seen.values()].sort((a, b) => (a.date < b.date ? -1 : 1)).slice(-400);
}

// A newer weigh-in replaces the player's weight; a number typed since stays.
// Returns whether anything changed.
export function applyWeighIn(player, body) {
  const last = body[body.length - 1];
  if (!player?.isMe || !last || last.date <= (player.weightDate || '')) return false;
  Object.assign(player, { weightKg: last.kg, weightDate: last.date, weightFrom: 'scale' });
  return true;
}
export const typedWeight = (player, kg) => Object.assign(player, { weightKg: kg, weightDate: isoDay(Date.now()), weightFrom: 'typed' });

// The weight to use for a past ride: what was saved with it, else the nearest
// weigh-in within two months, else today's (an estimate).
export function weightOn(ride, player, body) {
  if (ride.weightKg) return { kg: ride.weightKg };
  const t = Date.parse(ride.date);
  const near = player?.isMe ? body.reduce((b, d) => (!b || Math.abs(at(d.date) - t) < Math.abs(at(b.date) - t) ? d : b), null) : null;
  return near && Math.abs(at(near.date) - t) < 60 * DAY ? { kg: near.kg } : { kg: player?.weightKg || 75, est: true };
}
