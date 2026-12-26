// Pure merge of two sync documents (no I/O, unit-tested).
//
// { app: 'bmbr', v: 2, <kind>: [records] }. Every record has an id and, once it
// has been changed on some device, an updatedAt; the latest change wins. A
// deletion is a record too ({ id, deleted: true, updatedAt }), so a device that
// was away cannot bring a deleted item back. `mergeRecords` is the house one,
// appFont.cloud.mergeRecords.
export const KINDS = ['players', 'riders', 'bikes', 'routes', 'activities', 'decals', 'customSkyboxes', 'workouts', 'prefs'];
export const DAY = 86400000;
export const TRASH_DAYS = 30;     // a deleted item can be brought back until then
export const TOMBSTONE_DAYS = 90; // after that, no device is expected to still hold it

export function mergeSyncable(local, remote, mergeRecords, now = Date.now()) {
  const out = { ...(remote || {}), app: 'bmbr', v: 2 };
  delete out.savedAt; // a time stamp would make every copy look different
  for (const k of KINDS) out[k] = mergeRecords(local?.[k] || [], remote?.[k] || []).filter((r) => r?.id).map((r) => fade(r, now)).filter(Boolean);
  return out;
}

// Deleted records lose their contents after a month and go entirely after three.
export function fade(r, now = Date.now()) {
  if (!r.deleted) return r;
  const age = (now - (r.updatedAt || 0)) / DAY;
  return age > TOMBSTONE_DAYS ? null : age > TRASH_DAYS ? { id: r.id, deleted: true, updatedAt: r.updatedAt } : r;
}

// The first version of the cloud file: whole lists with recordings inside and
// no change times. Anything not simply a default counts as changed long ago.
export function upgradeV1(doc, defaults = {}) {
  const out = { app: 'bmbr', v: 2 };
  for (const k of KINDS) out[k] = Array.isArray(doc?.[k]) ? doc[k].filter((r) => r?.id).map((r) => markOld(r, defaults[k])) : [];
  out.prefs = (Array.isArray(doc?.dismissedRouteIds) ? doc.dismissedRouteIds : []).filter((id) => typeof id === 'string').map((id) => ({ id: 'dismissed:' + id, value: true, updatedAt: 1 }));
  return out;
}
export function markOld(r, defaults = []) {
  if (r.updatedAt) return r;
  return defaults.some((d) => d.id === r.id && JSON.stringify(d) === JSON.stringify(r)) ? r : { ...r, updatedAt: 1 };
}
