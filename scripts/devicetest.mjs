// Bikes and sensors, with pretend Bluetooth. Run: node scripts/devicetest.mjs
import { fakeBluetooth } from './fakeBluetooth.mjs';
import { crankCadence, parseIndoorBike } from '../src/sensors/ble.js';
import { describeDevice } from '../src/sensors/models.js';
import { SensorManager } from '../src/sensors/sensorManager.js';
globalThis.window ||= new EventTarget(); // the simulator listens for keys
let fails = 0;
const assert = (cond, msg) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${msg}`); if (!cond) fails++; };
const nap = (ms) => new Promise((r) => setTimeout(r, ms));
const use = (f) => Object.defineProperty(globalThis, 'navigator', { value: { bluetooth: f.api }, configurable: true });
const manager = () => { const m = new SensorManager(); m.retryScale = 0.02; m.saved = []; m.onRemember = (i) => { m.saved.push(i); return null; }; return m; };

// ---- several devices ----
{
  const f = fakeBluetooth(); use(f); const m = manager();
  await m.connect('bike');
  assert(!m.slots.bike.error && !m.powerSource, 'closing the browser\'s list is not an error');
  f.api.next = f.bike; await m.connect('bike');
  assert(m.powerSource === 'IC Bike' && m.power === 0 && m.cadence === null, 'a bike is connected before it sends numbers');
  f.ftms(f.bike, 150, 80);
  assert(m.power === 150 && m.cadence === 80 && !m.controllable, 'watts and cadence from a Schwinn, with no resistance control');
  f.api.next = f.pedals; await m.connect('power'); f.cps(f.pedals, 162);
  assert(m.power === 162 && m.cadence === 80, 'pedals give the watts, the bike still gives cadence');
  m.prefer = { power: 'bike' }; assert(m.power === 150, 'unless you choose the bike'); m.prefer = {};
  f.api.next = f.strap; await m.connect('hr'); f.hr(f.strap, 0);
  assert(m.heartRate === null, 'no heart rate until the strap feels one');
  f.hr(f.strap, 131);
  f.api.next = f.cadence; await m.connect('cadence'); f.csc(f.cadence, 90); f.csc(f.cadence, 90);
  assert(m.heartRate === 131 && Math.round(m.cadence) === 90, 'heart rate from the strap, cadence from its own sensor');
  assert(JSON.stringify(m.sources()) === JSON.stringify({ power: 'ASSIOMA', cadence: 'CAD 7', heartRate: 'Polar H10' }), 'every number names its device');
  assert(m.status().slots.hr.battery === 64 && m.saved.find((d) => d.slot === 'hr').model === 'H10', 'battery and model are read');
  m.startSimulator(); const w = m.power; m.stopSimulator();
  assert(w === 0 && m.power === 162 && m.heartRate === 131, 'practice does not overwrite what real sensors say');
  f.api.next = f.trainer; await m.connect('bike');
  assert(m.controllable && !f.bike.gatt.connected && f.trainer.gatt.connected, 'connecting another bike closes the first');
  f.cps(f.trainer, 210); f.ftms(f.trainer, 205, 88);
  assert(m.slots.bike.vals.power.v === 210 && m.slots.bike.vals.cadence.v === 88, 'one trainer, two services: the best watts, and the cadence from the other');
  m.setTargetPower(200); await nap(5);
  assert(f.trainer.chars[0x1826][0x2ad9].written.some((b) => b[0] === 5 && b[1] === 200), 'the app holds the watts on the trainer');
  assert(m.powerSource === 'ASSIOMA' && m.sources().resistance === 'KICKR 1234', 'pedals for watts, trainer for resistance');
  f.api.next = f.scale; await m.connect('cadence');
  assert(m.slots.cadence.error && m.slots.cadence.name === 'CAD 7' && m.slots.cadence.handle, 'a device that cannot be read says so, and the old one stays');
  for (const s of ['bike', 'power', 'cadence', 'hr']) m.disconnect(s);
  assert(!m.powerSource && !m.lost && !f.strap.gatt.connected, 'disconnecting is not losing');
}

// ---- dropouts ----
{
  const f = fakeBluetooth(); use(f); const m = manager();
  f.api.next = f.bike; await m.connect('bike'); f.ftms(f.bike, 200, 85);
  f.bike.drop();
  assert(m.lost && m.power === 0 && m.powerSource === null, 'a dropped bike reads as lost, at 0 W');
  await nap(60); assert(m.lost, 'it keeps trying while the bike is away');
  f.bike.back(); await nap(200); f.ftms(f.bike, 210, 85);
  assert(!m.lost && m.power === 210 && f.api.asked.length === 1, 'and takes it back without the browser\'s list');
  f.bike.drop(); m.disconnect('bike'); f.bike.back(); await nap(120);
  assert(!m.lost && !m.powerSource, 'giving up stops the trying');
}

// ---- at launch ----
{
  const known = [{ slot: 'bike', id: 'b1', name: 'IC Bike', lastSeen: 2 }, { slot: 'bike', id: 't1', name: 'KICKR 1234', lastSeen: 1 }, { slot: 'hr', id: 'changed', name: 'Polar H10', lastSeen: 1 }];
  const f = fakeBluetooth({ remember: true }); use(f); const m = manager();
  f.strap.away = true; m.autoConnect(known); await nap(60);
  assert(m.slots.bike.name === 'IC Bike' && !f.trainer.gatt.connected, 'the bike used last is found by itself');
  assert(m.slots.hr.looking === 'Polar H10' && f.api.asked.length === 0, 'the strap is still being looked for, with no list opened');
  m.disconnect('hr'); await nap(20); assert(!m.slots.hr.looking, 'you can stop the search');
  const g = fakeBluetooth(); use(g); const n = manager(); await n.autoConnect(known);
  assert(!n.powerSource && !n.slots.bike.looking, 'a browser that cannot do this is left alone');
  g.api.next = g.bike; await n.connect('bike', 'IC Bike');
  assert(JSON.stringify(g.api.asked[0].filters) === '[{"name":"IC Bike"}]', 'there, the list shows only your bike');
}

// ---- parsing ----
const p = {}; crankCadence(p, 65535, 65000);
assert(Math.round(crankCadence(p, 0, (65000 + 683) & 0xffff)) === 90 && crankCadence(p, 0, (65000 + 683) & 0xffff) === null, 'crank counts wrap, and a repeated one says nothing');
const energy = new DataView(Uint8Array.from([0x44, 0x03, 0, 0, 160, 0, 150, 0, 1, 0, 2, 0, 3, 140]).buffer);
assert(parseIndoorBike(energy).heartRate === 140 && parseIndoorBike(energy).power === 150, 'heart rate behind the energy fields is read');
assert(describeDevice('IC Bike').estimated && describeDevice('Forerunner 265').watch && describeDevice('X', { maker: 'Wahoo Fitness' }).maker === 'Wahoo' && describeDevice('Z').maker === '', 'makers are recognised');
console.log(fails ? `\n❌ ${fails} CHECK(S) FAILED` : '\n✅ ALL DEVICE CHECKS PASSED');
process.exit(fails ? 1 : 0);
