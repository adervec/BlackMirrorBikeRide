// A pretend navigator.bluetooth with made-up devices, for tests and screenshots.
// Self-contained on purpose: a browser test passes the function's source in.
export function fakeBluetooth({ remember = false } = {}) {
  const enc = (s) => new DataView(new TextEncoder().encode(s).buffer);
  const bytes = (...b) => new DataView(Uint8Array.from(b).buffer);
  const u16 = (n) => [n & 255, (n >> 8) & 255];
  const all = [];
  let gets = 0;
  function make(id, name, services) {
    const chars = {}, d = new EventTarget();
    for (const [svc, cs] of Object.entries(services)) for (const [cid, value] of Object.entries(cs)) {
      const c = new EventTarget();
      Object.assign(c, { on: false, value, written: [], startNotifications: async () => { if (!d.gatt.connected) throw new Error('not connected'); c.on = true; }, stopNotifications: async () => { c.on = false; }, readValue: async () => value,
        writeValueWithResponse: async (b) => { c.written.push([...new Uint8Array(b.buffer || b)]); } });
      (chars[svc] ||= {})[cid] = c;
    }
    Object.assign(d, { id, name, away: false, chars,
      gatt: { connected: false,
        connect: async () => { if (d.away) throw new Error('out of range'); d.gatt.connected = true; return { getPrimaryService: async (s) => { if (!chars[s]) throw new Error('no service'); return { getCharacteristic: async (c) => { if (!chars[s][c]) throw new Error('no characteristic'); return chars[s][c]; } }; } }; },
        disconnect: () => { if (!d.gatt.connected) return; d.gatt.connected = false; for (const s of Object.values(chars)) for (const c of Object.values(s)) c.on = false; d.dispatchEvent(new Event('gattserverdisconnected')); } },
      watchAdvertisements: async () => { setTimeout(() => { if (!d.away) d.dispatchEvent(new Event('advertisementreceived')); }, 5); },
      send(svc, cid, dv) { const c = chars[svc][cid]; if (!c.on) return; c.value = dv; const e = new Event('characteristicvaluechanged'); c.dispatchEvent(e); },
      drop() { d.away = true; d.gatt.disconnect(); }, back() { d.away = false; }
    });
    all.push(d); return d;
  }
  const FTMS = 0x1826, CPS = 0x1818, HR = 0x180d, CSC = 0x1816, INFO = 0x180a, BATT = 0x180f;
  const bike = make('b1', 'IC Bike', { [FTMS]: { [0x2ad2]: null }, [INFO]: { [0x2a29]: enc('Schwinn') } });
  const trainer = make('t1', 'KICKR 1234', { [CPS]: { [0x2a63]: null }, [FTMS]: { [0x2ad2]: null, [0x2ad9]: null } });
  const pedals = make('p1', 'ASSIOMA', { [CPS]: { [0x2a63]: null }, [BATT]: { [0x2a19]: bytes(81) } });
  const cadence = make('c1', 'CAD 7', { [CSC]: { [0x2a5b]: null } });
  const strap = make('h1', 'Polar H10', { [HR]: { [0x2a37]: null }, [INFO]: { [0x2a24]: enc('H10') }, [BATT]: { [0x2a19]: bytes(64) } });
  const scale = make('x1', 'Mystery', {});
  const api = {
    next: null, asked: [],
    requestDevice: async (o) => { api.asked.push(o); if (!api.next) { const e = new Error('closed'); e.name = 'NotFoundError'; throw e; } return api.next; }
  };
  if (remember) api.getDevices = async () => { gets++; return all; };
  let turns = 0, time = 0;
  return { api, bike, trainer, pedals, cadence, strap, scale, gets: () => gets,
    ftms: (d, watts, rpm) => d.send(FTMS, 0x2ad2, bytes(...u16(0x0044), ...u16(3000), ...u16(rpm * 2), ...u16(watts))),
    cps: (d, watts) => d.send(CPS, 0x2a63, bytes(0, 0, ...u16(watts))),
    csc: (d, rpm) => { if (rpm) { turns = (turns + 1) & 0xffff; time = (time + Math.round(61440 / rpm)) & 0xffff; } d.send(CSC, 0x2a5b, bytes(2, ...u16(turns), ...u16(time))); },
    hr: (d, bpm) => d.send(HR, 0x2a37, bytes(0, bpm)) };
}
