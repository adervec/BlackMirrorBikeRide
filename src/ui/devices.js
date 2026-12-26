// The Devices screen, and the small strip and panel on the ride screen.
import { div, h, el, btn, checkbox, screen, sheet, tiles, toast } from './dom.js';
import { getState, save, forgetDevice, renameDevice } from '../state.js';
import { sensors, SLOTS } from '../sensors/sensorManager.js';
import { canAutoConnect } from '../sensors/ble.js';
import { describeDevice } from '../sensors/models.js';
import { t, num, fmtDate } from '../i18n.js';

export const FLAG = 'chrome://flags/#enable-web-bluetooth-new-permissions-backend';
const slotLabel = (s) => ({ bike: t('Bike or trainer'), power: t('Power meter'), cadence: t('Cadence sensor'), hr: t('Heart rate') }[s]);
const slotIcon = { bike: '🚲', power: '⚡', cadence: '⟳', hr: '♥' };
const remembered = (slot) => (getState().devices || []).filter((d) => d.slot === slot).sort((a, b) => b.lastSeen - a.lastSeen);
const nameOf = (d) => d.alias || d.name;

// What is true about one slot right now, in words.
export function slotState(st, slot) {
  const x = st.slots[slot];
  if (x.busy) return { text: t('Connecting...'), cls: 'wait' };
  if (x.looking) return { text: t('Looking for {name}...', { name: x.looking }), cls: 'wait' };
  if (x.lost) return { text: t('{name} dropped out. Trying to get it back...', { name: x.name }), cls: 'wait' };
  if (x.error) return { text: x.error, cls: 'err' };
  if (x.connected) return { text: x.live ? t('{name}: connected', { name: x.name }) : slot === 'hr' ? t('{name}: connected, waiting for a heartbeat', { name: x.name }) : t('{name}: connected, start pedalling', { name: x.name }), cls: 'on' };
  return { text: t('Not connected'), cls: '' };
}

// Connect / Change / Disconnect for one slot. A remembered device comes first,
// so the browser's list shows only that one.
function slotButtons(st, slot) {
  const x = st.slots[slot], last = remembered(slot)[0];
  if (x.busy) return [];
  if (x.connected || x.lost || x.looking) return [btn(t('Change'), () => sensors.connect(slot), 'btn small ghost'), btn(x.connected ? t('Disconnect') : t('Stop trying'), () => sensors.disconnect(slot), 'btn small ghost')];
  return [
    last ? btn(t('Connect {name}', { name: nameOf(last) }), () => sensors.connect(slot, last.name), 'btn small') : null,
    btn(last ? t('Another device') : slot === 'hr' ? t('Connect heart rate') : slot === 'bike' ? t('Connect Trainer') : t('Connect'), () => sensors.connect(slot), 'btn small' + (last ? ' ghost' : ''))
  ];
}

// ---- on the ride screen ----
// A strip with one mark per device. It opens by itself only when something needs
// doing, and folds again once the bike is connected.
export function ridePanel({ simulatorPart }) {
  let open = false, timer = 0, moreSlots = false, hadBike = false;
  const strip = el('button', { class: 'sensor-strip', onclick: () => set(!open) });
  const body = div({ class: 'sensor-body' });
  const root = div({ class: 'sensor-panel' }, [strip, body]);
  const set = (v) => { open = v; draw(); clearTimeout(timer); if (v && sensors.powerSource && !sensors.simulatorActive) timer = setTimeout(() => set(false), 9000); };
  const outside = (e) => { if (open && sensors.powerSource && !root.contains(e.target)) set(false); };
  document.addEventListener('pointerdown', outside);

  function draw() {
    const st = sensors.status();
    const bike = !!st.powerSource && !st.simulator;
    if (bike && !hadBike) open = false;
    hadBike = bike;
    const inUse = SLOTS.filter((s) => { const x = st.slots[s]; return x.connected || x.lost || x.busy || x.looking || x.error; });
    strip.setAttribute('aria-expanded', String(open));
    strip.replaceChildren(...(inUse.length ? inUse.map((s) => {
      const x = st.slots[s], state = slotState(st, s);
      return el('span', { class: 'dev-mark ' + state.cls, title: `${slotLabel(s)}: ${state.text}` }, [`${slotIcon[s]} `, el('span', { class: 'dev-tick' }, x.connected ? '✓' : state.cls === 'err' ? '!' : '…'), el('span', { class: 'sr-only' }, state.text)]);
    }) : [t('Devices')]));
    body.style.display = open ? '' : 'none';
    if (!open) { root.querySelector('.add-hr')?.remove(); if (bike && !st.slots.hr.connected && !inUse.includes('hr') && !getState().settings.noHrPrompt) root.append(addHr()); return; }
    root.querySelector('.add-hr')?.remove();
    const shown = SLOTS.filter((s) => s === 'bike' || s === 'hr' || moreSlots || inUse.includes(s));
    body.replaceChildren(...[
      ...shown.map((s) => { const state = slotState(st, s); return div({ class: 'device' }, [el('strong', {}, slotLabel(s)), div({ class: 'device-state ' + state.cls }, state.text), div({ class: 'sensor-buttons' }, slotButtons(st, s))]); }),
      st.controllable ? div({ class: 'small' }, t('The app sets the resistance.')) : bike ? div({ class: 'small' }, t('You set the resistance on the bike.')) : null,
      shown.length < SLOTS.length ? btn(t('Power meter or cadence sensor'), () => { moreSlots = true; draw(); }, 'btn small ghost') : null,
      ...simulatorPart(st),
      st.bleSupported ? null : div({ class: 'warn small' }, t('This browser cannot connect to bikes. Use Chrome or Edge.'))
    ].filter(Boolean));
  }
  const addHr = () => div({ class: 'add-hr' }, [btn(t('Add heart rate'), () => sensors.connect('hr', remembered('hr')[0]?.name), 'btn small ghost'), el('button', { class: 'btn small ghost', 'aria-label': t('Hide this'), onclick: () => { getState().settings.noHrPrompt = true; save(); draw(); } }, '✕')]);
  open = !sensors.powerSource;
  return { root, draw, open: () => set(true), fold: () => set(false), destroy: () => { document.removeEventListener('pointerdown', outside); clearTimeout(timer); } };
}

// ---- the Devices screen ----
export function renderDevices(ctx) {
  const s = getState();
  const list = div({ class: 'device-tiles' }), choose = div(), live = {};
  const readings = { bike: ['power', 'cadence', 'heartRate'], power: ['power', 'cadence'], cadence: ['cadence'], hr: ['heartRate'] };
  const show = (slot) => readings[slot].map((r) => { const v = sensors.slots[slot].vals[r]?.v; return v == null ? null : r === 'power' ? `${num(v)} W` : r === 'cadence' ? `${num(v)} rpm` : `${num(v)} bpm`; }).filter(Boolean).join(', ');

  function tile(st, slot) {
    const x = st.slots[slot], state = slotState(st, slot), saved = remembered(slot);
    const mine = saved.find((d) => d.id === x.id) || saved[0], about = mine ? describeDevice(mine.name, mine) : null;
    live[slot] = div({ class: 'device-live' }, x.connected ? show(slot) : '');
    return div({ class: 'card device-tile' }, [
      h(2, `${slotIcon[slot]} ${slotLabel(slot)}`),
      div({ class: 'device-state ' + state.cls }, state.text),
      live[slot],
      mine ? div({ class: 'hint' }, [[about.maker, about.model].filter(Boolean).join(' ') || mine.name, x.battery ?? mine.battery, t('last used {date}', { date: fmtDate(mine.lastSeen) })]
        .map((v, i) => (i === 1 ? (v == null ? null : t('battery {pct}%', { pct: v })) : v)).filter(Boolean).join(', ')) : null,
      slot === 'bike' && about?.estimated ? div({ class: 'hint' }, t('This bike estimates its watts; it has no power meter.')) : null,
      slot === 'bike' && x.connected ? div({ class: 'hint' }, st.controllable ? t('The app sets the resistance.') : t('You set the resistance on the bike.')) : null,
      div({ class: 'sensor-buttons' }, [...slotButtons(st, slot), saved.length ? btn(t('More'), () => more(slot, saved), 'btn small ghost') : null])
    ]);
  }
  const more = (slot, saved) => sheet(slotLabel(slot), saved.flatMap((d) => [
    { label: t('Rename {name}', { name: nameOf(d) }), onClick: () => rename(d) },
    { label: t('Forget {name}', { name: nameOf(d) }), danger: true, onClick: () => {
      if (sensors.slots[slot].device?.id === d.id) sensors.disconnect(slot);
      const undo = forgetDevice(d); draw();
      toast(t('{name} forgotten', { name: nameOf(d) }), 8000, { label: t('Undo'), onClick: () => { undo(); draw(); } });
    } }
  ]));
  function rename(d) {
    const input = el('input', { type: 'text', value: nameOf(d), maxlength: 40, enterkeyhint: 'done' });
    const done = () => { renameDevice(d, input.value.trim()); if (sensors.slots[d.slot].device?.id === d.id) sensors.slots[d.slot].name = nameOf(d); dlg.close(); draw(); };
    const dlg = el('dialog', { class: 'sheet', onclose: () => dlg.remove() }, [h(2, t('Rename')), el('form', { onsubmit: (e) => { e.preventDefault(); done(); } }, [input]), div({ class: 'row' }, [btn(t('Save'), done), btn(t('Cancel'), () => dlg.close(), 'btn ghost')])]);
    document.body.append(dlg); dlg.showModal(); input.select();
  }

  // With several devices giving the same reading, the reader can say which counts.
  function sourceCard(st) {
    const rows = [['power', t('Power')], ['cadence', t('Cadence')], ['heartRate', t('Heart Rate')]].map(([r, label]) => {
      const from = SLOTS.filter((slot) => st.slots[slot].connected && sensors.slots[slot].vals[r]);
      if (from.length < 2) return null;
      return div({ class: 'field' }, [el('label', {}, label), tiles([{ value: '', label: t('Best one') }, ...from.map((slot) => ({ value: slot, label: st.slots[slot].name }))], s.settings.sources[r] || '', (v) => { s.settings.sources[r] = v; save(); })]);
    }).filter(Boolean);
    return rows.length ? [div({ class: 'card' }, [h(2, t('Where each number comes from')), ...rows])] : [];
  }

  function draw() {
    const st = sensors.status();
    list.replaceChildren(...SLOTS.map((slot) => tile(st, slot)));
    choose.replaceChildren(...sourceCard(st));
  }
  draw();
  const off = sensors.onStatus(draw);
  const timer = setInterval(() => { for (const slot of SLOTS) if (sensors.slots[slot].handle) live[slot].textContent = show(slot); }, 1000);
  ctx.onCleanup(() => { off(); clearInterval(timer); });

  const auto = canAutoConnect();
  return screen(t('Devices'), ctx, [
    sensors.status().bleSupported ? null : div({ class: 'warn' }, t('This browser cannot connect to bikes. Use Chrome or Edge.')),
    list, choose,
    div({ class: 'card' }, [
      h(2, t('Connect when the app opens')),
      checkbox(t('Look for my devices at launch'), s.settings.autoPair, (v) => { s.settings.autoPair = v; save(); }),
      auto ? div({ class: 'hint' }, t('This browser can reconnect by itself. Wake the bike and it is found within a few seconds.'))
        : div({}, [
          div({ class: 'hint' }, t('This browser needs one setting before a page may reconnect by itself. Until then it takes one tap per device. Copy this address into the address bar, choose Enabled, and restart the browser:')),
          el('code', { class: 'flag' }, FLAG), ' ',
          btn(t('Copy'), (e) => { navigator.clipboard.writeText(FLAG).then(() => { e.target.textContent = t('Copied'); }).catch(() => {}); }, 'btn small ghost')
        ])
    ]),
    el('details', { class: 'card' }, [
      el('summary', {}, t('Heart rate from a Garmin watch')),
      div({ class: 'hint' }, t('On the watch open Sensors & Accessories, Wrist Heart Rate, Broadcast. Then connect it here as heart rate. If it stops, check that the watch still shows the broadcast screen or an activity. Older watches that only broadcast over ANT+ cannot reach a browser.'))
    ])
  ]);
}

// One line for the main screen: what is connected or being looked for.
export function deviceLine(ctx) {
  const line = el('button', { class: 'device-line', onclick: () => ctx.router.go('devices') });
  const draw = () => {
    const st = sensors.status(), on = SLOTS.filter((s) => { const x = st.slots[s]; return x.connected || x.looking || x.lost || x.busy; });
    line.replaceChildren(...(on.length ? on.map((s) => div({ class: 'device-state ' + slotState(st, s).cls }, `${slotIcon[s]} ${slotState(st, s).text}`)) : [t('Connect your bike and heart rate')]));
  };
  draw();
  ctx.onCleanup(sensors.onStatus(draw));
  return line;
}
