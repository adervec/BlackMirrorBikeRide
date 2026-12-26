// One object the rest of the app talks to for live rider data, regardless of
// whether values come from a real BLE trainer/HR strap or the simulator.

import { connectPower, connectHeartRate, BLE_SUPPORTED } from './ble.js';
import { Simulator } from './simulator.js';
import { t } from '../i18n.js';

const CRANK_MS = 2000; // no new pedal turn for this long: the feet have stopped
const STALE_MS = 3000; // if a real sensor goes quiet this long, treat power as 0

export class SensorManager {
  constructor() {
    this._power = 0;
    this._cadence = null;
    this._heartRate = null;
    this._lastPowerTs = 0;
    this._lastCadTs = 0;
    this._busy = {};       // slot -> 'connecting' while pairing
    this._error = {};      // slot -> what went wrong last time
    this.lost = false;     // the power device dropped out (not the same as the rider stopping)
    this._lastHrTs = 0;

    this.powerHandle = null;
    this.hrHandle = null;
    this.simulator = null;

    this.powerSource = null; // label
    this.hrSource = null;
    this.listeners = new Set();
  }

  get bleSupported() { return BLE_SUPPORTED; }
  get simulatorActive() { return !!this.simulator; }

  // Stale-aware power: a quiet real trainer means the rider stopped pedalling.
  get power() {
    if (this.simulator) return this._power;
    if (!this.powerSource || performance.now() - this._lastPowerTs > STALE_MS) return 0; // never coast on the last reading of a lost device
    return this._power;
  }
  get cadence() {
    if (this.simulator) return this._cadence;
    if (!this.powerSource || this._cadence == null) return null; // nothing here measures cadence
    return performance.now() - this._lastCadTs > CRANK_MS ? 0 : this._cadence;
  }
  get heartRate() {
    if (this.hrSource && performance.now() - this._lastHrTs > STALE_MS && !this.simulator) return null;
    return this._heartRate;
  }

  onStatus(cb) { this.listeners.add(cb); return () => this.listeners.delete(cb); }
  _emit() { for (const cb of this.listeners) cb(this.status()); }

  status() {
    return {
      powerSource: this.powerSource,
      hrSource: this.hrSource,
      simulator: this.simulatorActive,
      busy: { ...this._busy }, error: { ...this._error }, lost: this.lost,
      silent: !!this.powerSource && !this.simulatorActive && !this._live, // linked, but no numbers yet
      controllable: this.controllable,
      bleSupported: BLE_SUPPORTED
    };
  }

  _ingest(d) {
    if (d.power !== null && d.power !== undefined) { this._power = d.power; this._lastPowerTs = performance.now(); }
    if (d.cadence !== null && d.cadence !== undefined) { this._cadence = d.cadence; this._lastCadTs = performance.now(); }
    if (!this._live && this._lastPowerTs) { this._live = true; this._emit(); }
    if (d.heartRate !== null && d.heartRate !== undefined) { this._heartRate = d.heartRate; this._lastHrTs = performance.now(); }
  }

  // One slot, one device: pairing a new one closes the old one first, and a late
  // "disconnected" from the old one is ignored (its handle is no longer ours).
  async _connect(slot, open) {
    const HANDLE = slot === 'power' ? 'powerHandle' : 'hrHandle', SOURCE = slot === 'power' ? 'powerSource' : 'hrSource';
    if (this._busy[slot]) return;
    this._busy[slot] = true; delete this._error[slot]; this._emit();
    const token = {}; let gone = false;
    try {
      const handle = await open((d) => { if (this[`_${slot}Token`] === token || !this[HANDLE]) this._ingest(d); }, (state) => {
        if (state !== 'disconnected') return;
        gone = true;
        if (this[`_${slot}Token`] !== token) return;
        this[SOURCE] = null; this[HANDLE] = null;
        if (slot === 'power') this.lost = true;
        this._emit();
      });
      const old = this[HANDLE];
      this[`_${slot}Token`] = token;
      if (old && old.device !== handle.device) { try { old.disconnect(); } catch { /* already gone */ } }
      if (gone) throw new Error(t('The device disconnected. Try again.'));
      this[HANDLE] = handle; this[SOURCE] = handle.name;
      if (slot === 'power') { this.lost = false; this._live = false; this._lastPowerTs = 0; this._cadence = null; this.stopSimulator(); }
    } catch (e) {
      if (e?.name !== 'NotFoundError') this._error[slot] = e?.message || String(e); // NotFoundError: the reader closed the browser's list
    } finally { delete this._busy[slot]; this._emit(); }
  }
  connectPower() { return this._connect('power', connectPower); }
  connectHeartRate() { return this._connect('hr', connectHeartRate); }

  disconnectPower() { this._powerToken = null; this.lost = false; try { this.powerHandle?.disconnect(); } catch {} this.powerHandle = null; this.powerSource = null; this._emit(); }
  disconnectHeartRate() { this._hrToken = null; try { this.hrHandle?.disconnect(); } catch {} this.hrHandle = null; this.hrSource = null; this._emit(); }

  startSimulator(mode = 'manual') {
    this.disconnectPower();
    if (!this.simulator) this.simulator = new Simulator((d) => this._ingest(d));
    this.simulator.start(mode);
    this.powerSource = `Simulator (${mode})`;
    this._emit();
  }

  setSimulatorTarget(w) { this.simulator?.setTarget(w); }

  // ---- trainer control (FTMS control point, when the device has one) ----
  get controllable() { return !!this.powerHandle?.control; }
  // ERG: hold the rider at `w`. The simulator follows the same target so a
  // workout can be previewed without hardware.
  setTargetPower(w) {
    if (this.simulator) this.simulator.setTarget(w);
    this.powerHandle?.control?.setTargetPower(w);
  }
  // SIM: make the trainer feel the road.
  setSimulation(gradePct, crr) { this.powerHandle?.control?.setSimulation(gradePct, crr); }

  stopSimulator() {
    if (this.simulator) { this.simulator.stop(); this.simulator = null; if (this.powerSource?.startsWith('Simulator')) this.powerSource = null; this._emit(); }
  }
}

// App-wide singleton.
export const sensors = new SensorManager();
