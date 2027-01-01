// Settings, in groups. Every setting that differs from its default is marked and
// can be put back alone or with its group; defaults and the reason for each live
// in state.js.
import { CAMERA_MODES, CAMERA_LABELS, SHOT_IDS, MIX } from '../world/cameras.js';
import { MAP_VIEWS } from '../world/minimap.js';
import { viewName, viewHint } from './mapPanel.js';
import { div, h, el, field, select, textInput, numberInput, checkbox, btn, screen, tiles, sheet, toast } from './dom.js';
import { getState, save, resetState, eraseLocalKeys, defaultSettings } from '../state.js';
import { forgetCowork } from '../cloud/cowork.js';
import { MEASUREMENTS, unitOptions, applyPreset, toUnit, fromUnit, unitSymbol, formatString } from '../game/units.js';
import { graphicsCard } from './graphicsPreview.js';
import { eraseRideStore } from '../rideStore.js';
import { syncAvailable, isSignedIn, cloudLabel, lastSync, signIn, signOut, syncNow } from '../cloud/sync.js';
import { ghostOptions } from './ghosts.js';
import { trafficOptions } from './raceUi.js';
import { hudEditor } from './hudEditor.js';
import { COMMANDS, fetchVoice, voiceSupport, wakeWord } from '../game/voice.js';
import { COACHES, coachById, voices, speak } from '../game/coach.js';
import { t, num, fmtDateTime } from '../i18n.js';

const get = (o, path) => path.split('.').reduce((x, k) => x?.[k], o);

export function renderSettings(ctx) {
  const s = getState(), S = s.settings, D = defaultSettings();
  const put = (path, v) => { const ks = path.split('.'), last = ks.pop(); (ks.length ? get(S, ks.join('.')) : S)[last] = v; save(); };
  const isChanged = (path) => JSON.stringify(get(S, path)) !== JSON.stringify(get(D, path));
  const reopen = () => ctx.router.go('settings', { group: ctx.params.group });

  // One setting: its name, its control, and a way back to the default.
  function setting(path, label, make, hint = null) {
    const mark = el('button', { class: 'reset-one', onclick: () => { put(path, structuredClone(get(D, path))); draw(); } }, t('Changed. Put back'));
    const body = div();
    const draw = () => { body.replaceChildren(...[make()].flat().filter(Boolean)); show(); };
    const show = () => { mark.style.display = isChanged(path) ? '' : 'none'; };
    const root = div({ class: 'field setting' }, [div({ class: 'setting-head' }, [el('label', {}, label), mark]), body, hint ? div({ class: 'hint' }, hint) : null]);
    for (const e of ['input', 'change', 'click']) root.addEventListener(e, () => setTimeout(show));
    draw();
    return root;
  }
  const choose = (path, label, options, hint) => setting(path, label, () => tiles(options, get(S, path), (v) => put(path, v)), hint);
  const onOff = (path, label, text, hint) => setting(path, label, () => checkbox(text, get(S, path), (v) => put(path, v)), hint);
  const percent = (path, label, { max = 100, hint } = {}) => setting(path, label, () => {
    const show = el('strong', {}, `${num(get(S, path) * 100)}%`);
    return [div({ class: 'range-row' }, [el('input', { type: 'range', min: 0, max, step: 5, 'aria-label': label, value: Math.round(get(S, path) * 100), oninput: (e) => { put(path, +e.target.value / 100); show.textContent = `${num(+e.target.value)}%`; } }), show])];
  }, hint);
  const card = (...kids) => div({ class: 'card' }, kids);

  function voiceCard() {
    const status = div({ class: 'hint' }, t('Checking what this device can do…'));
    const look = () => voiceSupport().then((v) => status.replaceChildren(...({
      none: [t('This browser cannot listen for commands. Chrome and Edge on a computer can.')],
      device: [t('Ready. Your words are recognised on this device and nothing is sent anywhere.')],
      download: [div({}, t('This device can recognise your language by itself, after one download by the browser.')), btn(t('Get it'), async (e) => { e.target.disabled = true; e.target.textContent = t('Getting it…'); const ok = await fetchVoice(); if (!ok) toast(t('The download did not work. Try again later.')); look(); }, 'btn ghost')],
      online: [div({}, t('On this browser, recognising speech means sending the sound of your voice to the company that makes the browser. Voice commands stay off here unless you allow that.')), checkbox(t('Allow it'), S.voice.online, (on) => put('voice.online', on))]
    })[v].filter(Boolean)));
    look();
    return card(
      choose('voice.mode', t('When it listens'), [{ value: 'off', label: t('Never') }, { value: 'push', label: t('When I press'), hint: t('The T key or the Speak button') }, { value: 'junction', label: t('At junctions'), hint: t('By itself as one comes near, and when I press') }, { value: 'always', label: t('All the time'), hint: t('Say "{word}" first', { word: wakeWord() }) }]),
      status,
      h(3, t('What you can say')),
      el('ul', { class: 'say-list' }, [...Object.entries(COMMANDS()).filter(([k]) => k !== 'yes' && k !== 'no').map(([, words]) => words.split('/').map((x) => x.trim()).join(', ')), t('take me to {place}', { place: 'Times Square' })].map((x) => el('li', {}, x))),
      div({ class: 'hint' }, t('Ending a ride by voice always asks first. The sound is never saved.')));
  }

  const GROUPS = [
    { id: 'screen', title: t('Ride screen'), sub: t('Which stats you see, where, and how they look'), keys: ['screens', 'screenId', 'courseBar'], cards: () => [card(hudEditor(ctx))] },
    { id: 'rules', title: t('Ride rules'), sub: t('Laps, stopping, and how hard hills feel'), keys: ['rideLaps', 'stopMode', 'autoPause', 'trainerDifficulty'], cards: () => [card(
      choose('rideLaps', t('How long a ride lasts'), [{ value: 0, label: t('Until I finish'), hint: t('Laps keep coming') }, ...[1, 3, 5, 10].map((n) => ({ value: n, label: t.n('{n} lap', '{n} laps', n) }))]),
      choose('stopMode', t('When I stop pedalling'), [
        { value: 'coast', label: t('Coast'), hint: t('The bike rolls on until it slows by itself') },
        { value: 'stop', label: t('Stop with me'), hint: t('Brake after 3 seconds, except on fast downhills') }]),
      onOff('autoPause', t('Pause'), t('Stop the clock when I have stopped and am not pedalling'), t('Pedal to carry on.')),
      percent('trainerDifficulty', t('How hard hills feel'), { max: 150, hint: t('For trainers whose resistance the app can set. 100% feels like the real slope. Your speed on screen always uses the real slope.') }),
      div({ class: 'hint' }, t('While riding: U turns round, S stops or sets off again, L marks a lap.')),
      div({ class: 'hint' }, t('A ride is saved every few seconds, so a crash or an empty battery does not lose it.'))
    )] },
    { id: 'coach', title: t('Coach'), sub: t('Who talks to you, and how much'), keys: ['coach'], cards: () => [card(
      choose('coach.who', t('Your coach'), COACHES.map((c) => ({ value: c.id, label: c.label(), hint: c.about() }))),
      btn(t('Hear this coach'), hearCoach, 'btn ghost'), heard,
      choose('coach.level', t('How much they say'), [
        { value: 'off', label: t('Nothing') }, { value: 'key', label: t('Key moments'), hint: t('Start, workout blocks, best times, finish') },
        { value: 'normal', label: t('Normal'), hint: t('Also climbs, laps, halfway and drifting off target') }, { value: 'chatty', label: t('Chatty'), hint: t('Also every 5 km or miles') }]),
      onOff('coach.guide', t('City guide'), t('Tell me about the landmarks as I pass them'), t('In real cities and on the islands. Not when the coach says nothing.'))
    ), card(
      setting('coach.voice', t('Voice'), voiceControls, t('These are the voices on this device. Without one for your language, the coach writes instead.')),
      percent('coach.volume', t('How loud')),
      div({ class: 'hint' }, t('Ride sounds get quieter while the coach speaks. Press M during a ride to mute everything.'))
    )] },
    { id: 'voice', title: t('Voice commands'), sub: t('Turn, stop and ask without touching anything'), keys: ['voice'], cards: () => [voiceCard()] },
    { id: 'sound', title: t('Sound'), sub: t('Road, wind and signals'), keys: ['audio'], cards: () => [card(
      onOff('audio.enabled', t('Ride sounds'), t('Tyres, wind, chain, and signals for zones, workout blocks and climbs')),
      percent('audio.volume', t('Volume')),
      div({ class: 'hint' }, t('Press M during a ride to mute.'))
    )] },
    { id: 'ghosts', title: t('Ghosts and replays'), sub: t('Who you chase, and playback speed'), keys: ['ghost', 'previewSpeedMs', 'replaySpeedMul'], cards: () => [card(
      setting('ghost', t('Ghosts'), ghostControls, t('A ghost is a past lap that rides with you on the map. Pick up to three. You can change them while riding.'))
    ), card(
      choose('previewSpeedMs', t('Course preview speed'), [20, 40, 80, 150].map((v) => ({ value: v, label: `${num(toUnit('speed', v, S.units.speed))} ${unitSymbol('speed', S.units.speed)}` }))),
      choose('replaySpeedMul', t('Replay speed'), [1, 2, 4, 8, 16].map((v) => ({ value: v, label: `${num(v)}×` })))
    )] },
    { id: 'camera', title: t('Camera'), sub: t('Which view, and how often it changes'), keys: ['camera'], cards: () => [card(
      choose('camera.view', t('View at the start of a ride'), CAMERA_MODES.map((m) => ({ value: m, label: t(CAMERA_LABELS[m]), hint: m === 'cinematic' ? t('Cuts between views by itself, like a race on television') : null }))),
      div({ class: 'hint' }, t('While riding: C or a number changes the view, 0 is cinematic. Drag the picture to look around.'))
    ), card(
      setting('camera.mix', t('Views the cinematic camera uses'), () => tiles(SHOT_IDS.map((m) => ({ value: m, label: t(CAMERA_LABELS[m]) })), S.camera.mix || MIX, (v) => put('camera.mix', v.length ? v : null), { max: SHOT_IDS.length })),
      choose('camera.every', t('Cut to another view'), [8, 12, 20, 40].map((n) => ({ value: n, label: t('about every {n} seconds', { n }) }))),
      onOff('camera.calm', t('Calm camera'), t('No cuts, no leaning, no zoom'), t('Always on when your device asks for less motion. During a hard workout block the view keeps still too.'))
    )] },
    { id: 'map', title: t('Map'), sub: t('Map style and distance marks'), keys: ['map'], cards: () => [card(
      choose('map.view', t('Map style'), [{ value: '', label: t('Automatic'), hint: t('Plain on a phone, painted on a larger screen') }, ...MAP_VIEWS.map((v) => ({ value: v, label: viewName(v), hint: viewHint(v) }))]),
      choose('map.near', t('Zoom'), [{ value: false, label: t('Whole course') }, { value: true, label: t('Close up') }]),
      choose('map.turn', t('Close up, the top of the map is'), [{ value: false, label: t('North') }, { value: true, label: t('Where I am heading') }]),
      onOff('map.marks', t('Distance marks'), t('A mark across the line every kilometre or mile')),
      div({ class: 'hint' }, t('While riding: tap the map to make it large, or press V for the next style.'))
    )] },
    { id: 'graphics', title: t('Graphics'), sub: t('Light, shadows, detail and speed, with a preview'), keys: ['graphicsQuality', 'graphics', 'graphicsAuto'], cards: () => [graphicsCard(ctx)] },
    { id: 'look', title: t('Colours and scenery'), sub: t('Theme, other riders, animals and skies'), keys: ['practiceLook', 'traffic', 'company'], cards: () => [card(
      field(t('Colours'), el('app-theme-picker')),
      choose('traffic', t('Other riders on the road'), trafficOptions(), t('Computer riders with made-up names. They ride at their own pace, never wait for you, and are not in races.')),
      choose('company', t('Animals and contraptions beside the road'), [{ value: 'off', label: t('None') }, { value: 'some', label: t('Sometimes'), hint: t('Every 5 to 10 minutes') }, { value: 'often', label: t('Often'), hint: t('Every 2 or 3 minutes') }], t('They keep off your road, and only as long as they can hold your speed.')),
      onOff('practiceLook', t('Practice rides'), t('Draw the rider as an unfinished sketch'), t('The words "Practice: not saved" always stay on screen.')),
      btn(t('Edit skies'), () => ctx.router.go('skyboxes'), 'btn ghost')
    )] },
    { id: 'units', title: t('Units and language'), sub: t('Kilometres or miles, text and dates'), keys: ['units'], cards: () => [card(setting('units', t('Units'), unitControls)), card(
      h(2, t('Language, text and dates')), el('app-font-picker'), div({ class: 'hint' }, t('Shared with the other apps from this maker.')))] },
    { id: 'devices', title: t('Devices'), sub: t('Bike, heart rate and other sensors'), go: 'devices' },
    { id: 'data', title: t('Account and data'), sub: t('Sync between devices, reset, erase'), keys: ['sync.auto'], cards: () => [syncCard(), dataCard()] }
  ];

  const heard = div({ class: 'hint', role: 'status' });
  function hearCoach() {
    const c = coachById(S.coach.who).say(), text = [c.climb?.[0], t('Climb: {dist} at {grade}%.', { dist: formatString('distance', 1200, S.units), grade: num(6) }), c.best?.[0]].filter(Boolean).join(' ');
    globalThis.speechSynthesis?.cancel();
    heard.textContent = speak(text, { ...S.coach, volume: S.coach.volume || 0.8 }) ? text : `${text} (${t('no voice for your language on this device')})`;
  }
  function voiceControls() {
    const list = voices();
    return select([{ value: '', label: t('One for each coach') }, ...list.map((v) => ({ value: v.name, label: v.name }))], S.coach.voice, (v) => put('coach.voice', v));
  }

  function ghostControls() {
    const g = S.ghost, box = div();
    const draw = () => box.replaceChildren(
      tiles(ghostOptions(), g.enabled ? g.kinds : [], (kinds) => { g.kinds = kinds; g.enabled = kinds.length > 0; save(); draw(); }, { max: 3 }),
      ...(g.enabled && g.kinds.includes('watts') ? [div({ class: 'field' }, [el('label', {}, t('The pace you set')), tiles([{ value: 'watts', label: t('Steady watts') }, { value: 'speed', label: t('Average speed') }], g.pace, (v) => { g.pace = v; save(); draw(); }),
        g.pace === 'speed'
          ? field(unitSymbol('speed', S.units.speed), numberInput(Math.round(toUnit('speed', g.speed, S.units.speed) * 10) / 10, (v) => { const x = fromUnit('speed', Number(v), S.units.speed); if (x > 1 && x < 25) { g.speed = x; save(); } }, { step: 0.5 }))
          : field('W', numberInput(g.watts, (v) => { if (v >= 30 && v <= 1500) { g.watts = v; save(); } }, { min: 30, max: 1500, step: 5 }))])] : [])
    );
    draw();
    return box;
  }

  function unitControls() {
    const box = div(), preset = (n) => ['speed', 'distance', 'mass'].every((k) => applyPreset({}, n)[k] === S.units[k]); // small changes under "each one" keep the set marked
    const draw = () => box.replaceChildren(
      tiles([{ value: 'metric', label: t('Metric') }, { value: 'imperial', label: t('Imperial') }, { value: 'bizarre', label: t('Deeply Obscure') }], ['metric', 'imperial', 'bizarre'].find(preset), (v) => { S.units = applyPreset(S.units, v); save(); draw(); }),
      el('details', {}, [el('summary', {}, t('Choose each one')), div({ class: 'units-grid' }, Object.entries(MEASUREMENTS).map(([type, def]) =>
        field(t(def.label), select(unitOptions(type).map((u) => ({ value: u.id, label: u.symbol ? `${u.label} (${u.symbol})` : u.label })), S.units[type], (v) => { S.units[type] = v; save(); }))))])
    );
    draw();
    return box;
  }

  function syncCard() {
    const box = div({ class: 'card' });
    function draw(msg = '', msgCls = 'hint') {
      const work = (label, f) => async () => {
        draw(label);
        try { const r = await (globalThis.appFont.busy ? globalThis.appFont.busy(f(), label) : f()); draw(t('Synced. {rides} in all.', { rides: t.n('{n} ride', '{n} rides', r.rides) }), 'ok'); }
        catch (e) { draw(e.message, 'err'); }
      };
      box.replaceChildren(...[
        h(2, t('Sync between devices')),
        div({ class: 'hint' }, t('Keeps your rides, routes, riders, bikes and workouts the same on all your devices, in a private folder of your own cloud. Units, screen layout and graphics stay on each device.')),
        !syncAvailable() ? div({ class: 'warn' }, t('Sync is not available right now. Check your connection and reload.'))
          : !isSignedIn() ? div({ class: 'row' }, [btn(t('Connect {cloud}', { cloud: cloudLabel() }), work(t('Connecting...'), signIn))])
            : div({ class: 'row' }, [btn(t('Sync now'), work(t('Syncing...'), syncNow)), btn(t('Sign out'), () => { signOut(); draw(t('Signed out. Your data stays on this device.')); }, 'btn ghost')]),
        onOff('sync.auto', t('By itself'), t('Sync when the app opens and after changes, never during a ride')),
        lastSync() ? div({ class: 'hint small' }, t('Last synced: {when}', { when: fmtDateTime(lastSync()) })) : null,
        msg ? div({ class: msgCls }, msg) : null
      ].filter(Boolean));
    }
    draw();
    return box;
  }

  const erase = async () => {
    signOut();
    eraseLocalKeys();
    await eraseRideStore();
    await forgetCowork();
    try { for (const k of await caches.keys()) if (k.startsWith('bmbr-')) await caches.delete(k); } catch { /* no Cache API */ }
    location.reload();
  };
  const dataCard = () => card(
    h(2, t('Reset and erase')),
    div({ class: 'row' }, [
      btn(t('Reset everything but my rides'), () => {
        const undo = resetState(); reopen();
        toast(t('Riders, bikes, routes and settings are back to the defaults.'), 12000, { label: t('Undo'), onClick: () => { undo(); reopen(); } });
      }, 'btn ghost'),
      btn(t('Erase all data on this device'), () => sheet(t('Erase everything on this device?'), [
        { label: t('Erase it all'), hint: t('Every ride, route, workout, rider, bike and setting here. This cannot be undone.'), danger: true, onClick: erase }
      ]), 'btn danger')
    ]),
    div({ class: 'hint' }, t('Erasing touches only this app on this device. Your other apps and the copy in your cloud stay.'))
  );

  // ---- one group ----
  const group = GROUPS.find((x) => x.id === ctx.params.group && x.cards);
  if (group) {
    const dirty = group.keys.filter(isChanged);
    return screen(group.title, ctx, [
      ...group.cards(),
      dirty.length ? btn(t('Put this whole group back to the defaults'), () => {
        const old = group.keys.map((k) => [k, structuredClone(get(S, k))]);
        for (const k of group.keys) put(k, structuredClone(get(D, k)));
        reopen();
        toast(t('{group}: back to the defaults', { group: group.title }), 8000, { label: t('Undo'), onClick: () => { for (const [k, v] of old) put(k, v); reopen(); } });
      }, 'btn ghost') : null
    ], { backTo: 'settings' });
  }

  // ---- all groups, with a search ----
  const out = div();
  const tile = (g) => el('button', { class: 'menu-tile', onclick: () => ctx.router.go(...(g.go ? [g.go] : ['settings', { group: g.id }])) }, [
    h(2, g.title), div({ class: 'menu-sub' }, g.sub), g.keys?.some(isChanged) ? div({ class: 'hint' }, t('Changed from the defaults')) : null]);
  function find(q) {
    q = q.trim().toLocaleLowerCase();
    if (!q) { out.replaceChildren(div({ class: 'menu-grid' }, GROUPS.map(tile))); return; }
    const has = (node) => node.textContent.toLocaleLowerCase().includes(q);
    const groups = GROUPS.map(tile).filter(has);
    const found = GROUPS.filter((g) => g.cards && g.id !== 'screen').flatMap((g) => g.cards().filter(has).flatMap((c) => [h(3, g.title), c]));
    out.replaceChildren(...(groups.length || found.length ? [div({ class: 'menu-grid' }, groups), ...found] : [div({ class: 'empty' }, t('Nothing found for that.'))]));
  }
  find('');
  const search = textInput('', find, t('Search settings'));
  search.type = 'search'; search.setAttribute('aria-label', t('Search settings')); search.enterKeyHint = 'search';
  return screen(t('Settings'), ctx, [div({ class: 'field' }, [search]), out]);
}
