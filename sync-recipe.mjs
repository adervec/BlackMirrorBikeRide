// How the house two-device sync test (CoworkSyncHub/sync-check.mjs) drives this
// app. The test supplies a pretend cloud; nothing here touches a real one.
const ready = (page) => page.waitForFunction(() => window.__bmbr?.state.rideStoreOpen(), null, { timeout: 20000 });

export async function signIn(page) {
  await ready(page);
  await page.evaluate(() => window.__bmbr.sync.signIn());
}

// one made-up ride, named after the tag, then an immediate sync
export async function edit(page, tag) {
  await ready(page);
  await page.evaluate(async (name) => {
    const { state, sync } = window.__bmbr;
    await state.addActivity({ id: 'sync-' + name, routeId: 'none', routeName: name, reverse: false, date: new Date().toISOString(), durationS: 60, distanceM: 500, total: 500, lapTimeS: 60, samples: [{ t: 0, d: 0 }, { t: 60, d: 500 }] });
    await sync.autoSync();
  }, tag);
}

// is that ride here, recording included?
export async function has(page, tag) {
  await ready(page);
  return page.evaluate(async (name) => {
    const { state, sync } = window.__bmbr;
    await sync.autoSync();
    return state.getState().activities.some((a) => a.id === 'sync-' + name) && !!(await state.samplesOf('sync-' + name));
  }, tag);
}
