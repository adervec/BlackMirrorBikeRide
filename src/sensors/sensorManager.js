// One object the rest of the app asks for live rider data, whether it comes from
// real devices or the simulator.
//
// Four slots, one device each: the bike or trainer, a separate power meter, a
// cadence sensor, a heart rate strap or watch. Each reading comes from the best
// slot that has it, unless the reader chose one (settings.sources).

import { attach, pickDevice, knownDevices, canAutoConnect, bleSupported, SLOTS } from './ble.js';
import { Simulator } from './simulator.js';

const CRANK_MS = 2000; // no new pedal turn for this long: the feet have stopped
const STALE_MS = 3000; // a sensor quiet this long: no watts, unknown heart rate
const RETRY_S = [1, 2, 4, 8, 15, 15, 30, 30, 60, 60, 60]; // about five minutes of trying to get a dropped device back
const LOOK_MS = 120000; // how long to look for your devices at launch
const ORDER = { power: ['power', 'bike'], cadence: ['cadence', 'power', 'bike'], heartRate: ['hr', 'bike'] };
export { SLOTS };

const now = () => performance.now();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export class SensorManager {
  constructor() {
    this.slots = Object.fromEntries(SLOTS.map((s) => [s, { name: null, vals: {} }]));
    this.simulator = null;
    this._sim = {};
    this.prefer = {};                 // reading -> slot, the reader's choice
    this.onRemember = () => null;     // told about every device that connects; may answer with the reader's own name for it
    this.listeners = new Set();
  }

  onStatus(cb) { this.listeners.add(cb); return () => this.listeners.delete(cb); }
  _emit() { const st = this.status(); for (const cb of this.listeners) cb(st); }
  get simulatorActive() { return !!this.simulator; }

  // ---- readings ----
  _slotFor(reading) {
    const order = this.prefer[reading] ? [this.prefer[reading], ...ORDER[reading]] : ORDER[reading];
    return order.find((s) => this.slots[s].handle && this.slots[s].vals[reading]) || null;
  }
  _read(reading, staleMs, stale) {
    if (this.simulator) return this._sim[reading] ?? null;
    const s = this._slotFor(reading), v = s && this.slots[s].vals[reading];
    return !v ? null : now() - v.at > staleMs ? stale : v.v;
  }
  get power() { return this._read('power', STALE_MS, 0) ?? 0; } // quiet means the rider stopped; never coast on an old number
  get cadence() { return this._read('cadence', CRANK_MS, 0); }  // null: nothing here measures it
  get heartRate() { return this._read('heartRate', STALE_MS, null); }

  // ---- who gives what ----
  get powerSlot() { return this._slotFor('power') || ['bike', 'power'].find((s) => this.slots[s].handle) || null; }
  get powerSource() { return this.simulator ? `Simulator (${this.simulator.mode})` : this.powerSlot ? this.slots[this.powerSlot].name : null; }
  get lost() { return !this.simulator && !this.powerSlot && ['bike', 'power'].some((s) => this.slots[s].lost); } // not the same as a rider who stopped
  get controllable() { return !!this.slots.bike.handle?.control; }
  sources() {
    if (this.simulator) return null;
    const out = {};
    for (const r of Object.keys(ORDER)) { const s = this._slotFor(r); if (s) out[r] = this.slots[s].name; }
    if (this.controllable) out.resistance = this.slots.bike.name;
    return out;
  }
  status() {
    const slots = Object.fromEntries(SLOTS.map((s) => {
      const x = this.slots[s];
      return [s, { name: x.name, id: x.device?.id, connected: !!x.handle, live: Object.keys(x.vals).length > 0, busy: !!x.busy, looking: x.looking || null, lost: !!x.lost, error: x.error || null, battery: x.battery ?? null }];
    }));
    return { slots, simulator: this.simulatorActive, powerSource: this.powerSource, lost: this.lost, controllable: this.controllable, bleSupported: bleSupported() };
  }

  // ---- connecting ----
  // One slot, one device. `token` marks the connection that counts: anything a
  // replaced or closed one still says is ignored.
  async _open(slot, device) {
    const x = this.slots[slot], token = {};
    let gone = false;
    const drop = () => { gone = true; if (x.token === token && x.handle) this._dropped(slot, device); };
    device.addEventListener('gattserverdisconnected', drop, { once: true });
    const vals = {};
    const handle = await attach(device, slot, (d) => {
      const first = !Object.keys(vals).length;
      for (const [k, v] of Object.entries(d)) vals[k] = { v, at: now() };
      if (first && Object.keys(vals).length && x.token === token) this._emit();
    }, (b) => { if (x.token === token) { x.battery = b; this._emit(); } });
    if (gone) throw new Error('disconnected');
    const old = x.handle;
    Object.assign(x, { token, handle, device, vals, name: device.name || handle.info.model || handle.info.maker || slot, lost: false, looking: null, error: null, battery: handle.info.battery });
    if (old && old !== handle) { try { old.close(); } catch { /* already gone */ } }
    x.name = this.onRemember({ slot, id: device.id, name: x.name, ...handle.info }) || x.name;
    if (slot === 'bike' || slot === 'power') this.stopSimulator();
    this._emit();
  }
  async connect(slot, name = null) {
    const x = this.slots[slot];
    if (x.busy) return;
    x.busy = true; x.error = null; this._emit();
    try {
      const device = await pickDevice(slot, name);
      // the same device again: close it first, or it counts as its own replacement
      if (x.device && x.device === device) this._release(slot);
      await this._open(slot, device);
    } catch (e) {
      if (e?.name !== 'NotFoundError') x.error = e?.message || String(e); // NotFoundError: the reader closed the browser's list
    } finally { x.busy = false; this._emit(); }
  }
  _release(slot) {
    const x = this.slots[slot], h = x.handle;
    Object.assign(x, { token: null, handle: null, device: null, name: null, vals: {}, lost: false, looking: null, battery: null, error: null });
    try { h?.close(); } catch { /* already gone */ }
  }
  disconnect(slot) { this._release(slot); this._emit(); }

  // It dropped out by itself: keep trying, without the browser's list.
  async _dropped(slot, device) {
    const x = this.slots[slot], token = {};
    Object.assign(x, { token, handle: null, vals: {}, lost: true });
    this._emit();
    for (const s of RETRY_S) {
      await wait(s * 1000 * (this.retryScale ?? 1));
      if (x.token !== token) return; // connected again, replaced or given up
      try { await this._open(slot, device); return; } catch { /* still away */ }
    }
  }

  // At launch: look for the devices this computer knows. Never opens a list.
  async autoConnect(remembered) {
    if (!canAutoConnect()) return;
    const known = await knownDevices().catch(() => []);
    await Promise.all(SLOTS.map(async (slot) => {
      const mine = remembered.filter((d) => d.slot === slot).sort((a, b) => (b.lastSeen || 0) - (a.lastSeen || 0));
      for (const m of mine.slice(0, 1)) {
        const device = known.find((d) => d.id === m.id) || known.find((d) => d.name && d.name === m.name);
        if (device) await this._lookFor(slot, device, m.name);
      }
    }));
  }
  async _lookFor(slot, device, name) {
    const x = this.slots[slot];
    if (x.handle || x.busy) return;
    x.looking = name; this._emit();
    const stop = new AbortController(), until = now() + LOOK_MS;
    let heard; const seen = new Promise((r) => { heard = r; });
    if (device.watchAdvertisements) {
      device.addEventListener('advertisementreceived', heard, { once: true });
      device.watchAdvertisements({ signal: stop.signal }).catch(() => heard());
    } else heard();
    await Promise.race([seen, wait(LOOK_MS)]);
    while (!x.handle && !x.busy && x.looking && now() < until) {
      try { await this._open(slot, device); } catch { await wait(4000 * (this.retryScale ?? 1)); }
    }
    stop.abort();
    if (x.looking) { x.looking = null; this._emit(); }
  }

  // ---- trainer control ----
  // Hold the rider at `w`. The simulator follows the same target.
  setTargetPower(w) { this.simulator?.setTarget(w); this.slots.bike.handle?.control?.setTargetPower(w); }
  // Make the trainer feel the road.
  setSimulation(gradePct, crr) { this.slots.bike.handle?.control?.setSimulation(gradePct, crr); }

  // ---- simulator ----
  startSimulator(mode = 'manual') {
    if (!this.simulator) this.simulator = new Simulator((d) => { this._sim = d; });
    this.simulator.start(mode);
    this._emit();
  }
  setSimulatorTarget(w) { this.simulator?.setTarget(w); }
  stopSimulator() { if (!this.simulator) return; this.simulator.stop(); this.simulator = null; this._sim = {}; this._emit(); }
}

// App-wide singleton.
export const sensors = new SensorManager();
