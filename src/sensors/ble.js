// Web Bluetooth readers for the standard fitness services.
//
//   Cycling Power      0x1818  0x2A63  watts, crank turns
//   Fitness Machine    0x1826  0x2AD2  watts, cadence, heart rate; 0x2AD9 sets the resistance
//   Speed and Cadence  0x1816  0x2A5B  crank turns
//   Heart Rate         0x180D  0x2A37
//   Device Information 0x180A          maker and model
//   Battery            0x180F  0x2A19
//
// One device can offer several of these, so `attach` listens to all that matter
// for its slot and takes each reading from the best one it has.

import { t } from '../i18n.js';

const S = { power: 0x1818, ftms: 0x1826, csc: 0x1816, hr: 0x180d, info: 0x180a, battery: 0x180f };
const C = { power: 0x2a63, bike: 0x2ad2, control: 0x2ad9, csc: 0x2a5b, hr: 0x2a37, maker: 0x2a29, model: 0x2a24, battery: 0x2a19 };
// These bikes are found by name as well: not all of them advertise a service.
const BIKE_NAMES = ['IC Bike', 'Schwinn', 'SCHWINN', 'BFX', 'Bowflex'];

const bt = () => globalThis.navigator?.bluetooth;
export const bleSupported = () => !!bt();
// Whether this browser lets a page reconnect to a device it already knows.
export const canAutoConnect = () => typeof bt()?.getDevices === 'function';

const FILTERS = {
  bike: [{ services: [S.ftms] }, { services: [S.power] }, ...BIKE_NAMES.map((namePrefix) => ({ namePrefix }))],
  power: [{ services: [S.power] }],
  cadence: [{ services: [S.csc] }, { services: [S.power] }],
  hr: [{ services: [S.hr] }]
};
export const SLOTS = Object.keys(FILTERS);

// Opens the browser's list. `name` narrows it to one remembered device.
export async function pickDevice(slot, name = null) {
  if (!bt()) throw new Error(t('This browser cannot connect to bikes. Use Chrome or Edge.'));
  return bt().requestDevice({ filters: name ? [{ name }] : FILTERS[slot], optionalServices: Object.values(S) });
}
export const knownDevices = async () => (canAutoConnect() ? bt().getDevices() : []);

// ---- parsers (exported for the tests) ----
// Crank turns arrive as a running count and the time of the last one; both wrap.
export function crankCadence(prev, turns, time) {
  let cadence = null;
  if (prev.turns !== undefined) {
    const dRev = (turns - prev.turns) & 0xffff, dt = (time - prev.time) & 0xffff; // time in 1/1024 s
    if (dt > 0) cadence = (dRev * 1024 * 60) / dt;
  }
  prev.turns = turns; prev.time = time;
  return cadence != null && cadence < 250 ? cadence : null;
}
export function parseCyclingPower(dv, prev) {
  const flags = dv.getUint16(0, true);
  let o = 4;
  if (flags & 0x01) o += 1;             // pedal balance
  if (flags & 0x04) o += 2;             // torque
  if (flags & 0x10) o += 6;             // wheel turns
  return { power: dv.getInt16(2, true), cadence: flags & 0x20 ? crankCadence(prev, dv.getUint16(o, true), dv.getUint16(o + 2, true)) : null };
}
export function parseCsc(dv, prev) {
  const flags = dv.getUint8(0), o = flags & 0x01 ? 7 : 1;
  return { cadence: flags & 0x02 ? crankCadence(prev, dv.getUint16(o, true), dv.getUint16(o + 2, true)) : null };
}
export function parseIndoorBike(dv) {
  const flags = dv.getUint16(0, true), out = { power: null, cadence: null, heartRate: null };
  let o = 2;
  if (!(flags & 0x0001)) o += 2;                                                      // speed (ours comes from the watts)
  if (flags & 0x0002) o += 2;                                                         // average speed
  if (flags & 0x0004) { out.cadence = dv.getUint16(o, true) / 2; o += 2; }
  if (flags & 0x0008) o += 2;                                                         // average cadence
  if (flags & 0x0010) o += 3;                                                         // distance
  if (flags & 0x0020) o += 2;                                                         // resistance level
  if (flags & 0x0040) { out.power = dv.getInt16(o, true); o += 2; }
  if (flags & 0x0080) o += 2;                                                         // average power
  if (flags & 0x0100) o += 5;                                                         // energy: total, per hour, per minute
  if (flags & 0x0200 && o < dv.byteLength) out.heartRate = dv.getUint8(o) || null;
  return out;
}
export const parseHeartRate = (dv) => ({ heartRate: (dv.getUint8(0) & 0x01 ? dv.getUint16(1, true) : dv.getUint8(1)) || null }); // 0: not on the skin yet

// ---- connecting ----
// Which services each slot listens to, best first.
const SOURCES = {
  bike: [[S.power, C.power, parseCyclingPower], [S.ftms, C.bike, parseIndoorBike], [S.csc, C.csc, parseCsc], [S.hr, C.hr, parseHeartRate]],
  power: [[S.power, C.power, parseCyclingPower]],
  cadence: [[S.csc, C.csc, parseCsc], [S.power, C.power, (dv, prev) => ({ cadence: parseCyclingPower(dv, prev).cadence })]],
  hr: [[S.hr, C.hr, parseHeartRate]]
};

// Connect `device` and pass readings on: onData({ power, cadence, heartRate }).
// Resolves with { info: { maker, model, battery }, control, close }.
export async function attach(device, slot, onData, onBattery = () => {}) {
  const server = await device.gatt.connect();
  const best = {}; // reading -> rank of the service it comes from
  const chars = [];
  const listen = async (service, id, handler) => {
    const c = await (await server.getPrimaryService(service)).getCharacteristic(id);
    c.addEventListener('characteristicvaluechanged', (e) => handler(e.target.value));
    await c.startNotifications();
    chars.push(c);
  };
  // One at a time: many devices refuse overlapping requests.
  let works = 0;
  for (const [rank, [service, id, parse]] of SOURCES[slot].entries()) {
    const prev = {};
    try {
      await listen(service, id, (dv) => {
        const out = {};
        for (const [k, v] of Object.entries(parse(dv, prev))) {
          if (v == null || rank > (best[k] ?? 9)) continue;
          best[k] = rank; out[k] = v;
        }
        onData(out);
      });
      works++;
    } catch { /* this device does not have that one */ }
  }
  if (!works) { device.gatt.disconnect(); throw new Error(t('This device does not send its numbers in a way the app can read yet.')); }

  const read = async (service, id) => { try { return await (await (await server.getPrimaryService(service)).getCharacteristic(id)).readValue(); } catch { return null; } };
  const text = (dv) => (dv ? new TextDecoder().decode(dv).replace(/[^\x20-\x7e]/g, '').trim().slice(0, 40) : '');
  const info = { maker: text(await read(S.info, C.maker)), model: text(await read(S.info, C.model)), battery: (await read(S.battery, C.battery))?.getUint8(0) ?? null };
  listen(S.battery, C.battery, (dv) => onBattery(dv.getUint8(0))).catch(() => {});

  // Setting the resistance, when the bike allows it. Many cannot; that is fine.
  let control = null;
  if (slot === 'bike') { try { control = await attachControl(server); } catch { /* read-only bike */ } }
  return {
    info, control,
    close() { control?.release(); for (const c of chars) c.stopNotifications().catch(() => {}); device.gatt.disconnect(); }
  };
}

// --- Fitness Machine Control Point (0x2AD9) ----------------------------------
// 0x00 ask for control, 0x01 reset, 0x05 hold these watts, 0x07 start, 0x11 feel
// this road. Written one at a time: a trainer rejects a second while it answers.
async function attachControl(server) {
  const cp = await (await server.getPrimaryService(S.ftms)).getCharacteristic(C.control);
  try { await cp.startNotifications(); } catch { /* some trainers answer without asking */ }
  let queue = Promise.resolve();
  const write = (bytes) => (queue = queue
    .then(() => (cp.writeValueWithResponse ? cp.writeValueWithResponse(bytes) : cp.writeValue(bytes)))
    .catch(() => {}));
  await write(Uint8Array.of(0x00));
  await write(Uint8Array.of(0x07));
  return {
    setTargetPower: (w) => write(encodeTargetPower(w)),
    setSimulation: (gradePct, crr, cw) => write(encodeSimulation(gradePct, crr, cw)),
    release: () => write(Uint8Array.of(0x01))
  };
}

export function encodeTargetPower(watts) {
  const b = new DataView(new ArrayBuffer(3));
  b.setUint8(0, 0x05);
  b.setInt16(1, Math.round(Math.max(0, Math.min(4000, watts))), true);
  return b.buffer;
}

// grade in %, Crr dimensionless, Cw = wind resistance coefficient in kg/m
// (½·ρ·CdA; 0.51 is the figure the big apps send). Wind speed is always 0.
export function encodeSimulation(gradePct, crr = 0.004, cw = 0.51) {
  const b = new DataView(new ArrayBuffer(7));
  b.setUint8(0, 0x11);
  b.setInt16(1, 0, true);                                                       // wind speed, 0.001 m/s
  b.setInt16(3, Math.round(Math.max(-40, Math.min(40, gradePct)) * 100), true); // grade, 0.01 %
  b.setUint8(5, Math.round(Math.max(0, Math.min(0.0255, crr)) * 10000));        // Crr, 0.0001
  b.setUint8(6, Math.round(Math.max(0, Math.min(2.55, cw)) * 100));             // Cw, 0.01 kg/m
  return b.buffer;
}
