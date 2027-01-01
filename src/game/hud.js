// Shows the live numbers as tiles. Which ones, their places, order, size, unit and
// style come from the ride screen in force (game/screens.js); the units system
// formats the values. Tiles are built once per layout and only their text changes
// from frame to frame.

import { READINGS, rangeOf, sparkSpan } from './hudConfig.js';
import { INKS, ScreenPicker } from './screens.js';
import { HR_ZONES, Meters } from './metrics.js';
import { ZONES, zoneOf } from './workouts.js';
import { gradeOf } from '../world/minimap.js';
import { drawSpark, bucket } from '../ui/spark.js';
import { format, formatTime } from './units.js';
import { t, num, signed, fmtTime } from '../i18n.js';

export class HUD {
  // docks: { tl: element, tc, … }; a place that is missing falls back to the top left.
  // who: { kg, age, ftp }. onScreen(screen): a different one came up.
  constructor(docks, who = {}, onScreen = () => {}) {
    this.docks = docks; this.onScreen = onScreen; this.meters = new Meters(who);
    this._sig = '';
    this._els = {};
    this.hist = {};      // reading -> [{ t, v }], one a second
    this._histT = -1;
  }

  render(live, settings) {
    const got = this.meters.feed(live), telemetry = { ...live, ...got, clock: 0, arrive: live.timeRemaining };
    if (this.picker?.settings !== settings) this.picker = new ScreenPicker(settings);
    const screen = this.picker.pick(live); if (screen !== this.screen) { this.screen = screen; this.onScreen(screen); }
    const noLaps = live.roam && live.lapTime === live.time; // a free ride has none until you mark one
    const layout = screen.hud.filter((l) => l.visible && READINGS[l.id] && !(live.roam && l.id === 'lap') && !(noLaps && l.id.startsWith('lap')) && (live.others?.race || !/^(racePlace|gapAhead|gapBehind)$/.test(l.id)));
    const wide = (this.docks.tl.ownerDocument?.defaultView?.innerWidth ?? 1280) > 700;
    const win = this.docks.tl.ownerDocument?.defaultView, sig = [win?.innerWidth, win?.innerHeight, JSON.stringify(screen.look)].join() + layout.map((l) => [l.id, l.size, l.dock, l.style, l.name, sparkSpan(l, wide)].join(':')).join('|');
    if (sig !== this._sig) { this._build(layout, wide); this._sig = sig; }

    const now = live.time || 0, second = now < this._histT || now - this._histT >= 1, tick = second || this._drawNow;
    this._drawNow = false;
    if (second) {
      if (now < this._histT) this.hist = {};
      this._histT = now;
      for (const [id, def] of Object.entries(READINGS)) if (def.trend) (this.hist[id] ||= []).push({ t: now, v: telemetry[def.field] ?? null });
    }
    for (const item of layout) {
      const def = READINGS[item.id], el = this._els[item.id], raw = telemetry[def.field];
      const blank = raw == null && def.type !== 'text';
      const [value, unit] = blank ? ['—', ''] : this._fmt(def, raw, settings.units, item);
      if (el.value.textContent !== value) el.value.textContent = value;
      if (el.unit.textContent !== unit) el.unit.textContent = unit;
      const ink = this._ink(item, screen.look, raw, telemetry); if (el.ink !== ink) { el.ink = ink; el.tile.style.setProperty('--ink', ink || 'var(--hud-ink)'); }
      if (el.fill) { const [lo, hi] = rangeOf(item.id, telemetry), f = typeof raw === 'number' ? Math.round(Math.min(1, Math.max(0, (raw - lo) / (hi - lo))) * 200) / 200 : 0; if (el.f !== f) { el.f = f; el.fill.style.setProperty('--f', f); } }
      if (tick && el.canvas) this._spark(el.canvas, item.id, el.span, telemetry, now, ink);
    }
    if (this._refit) { this._refit = false; this._fit(); }
  }

  // The colour of a number: the reader's, or that of the zone it is in.
  _ink(item, look, raw, x) {
    if (INKS[item.ink]) return INKS[item.ink][1];
    if (item.ink === 'plain' || raw == null || !(item.ink === 'zone' || look.zones)) return '';
    const { type } = READINGS[item.id];
    if (type === 'power' && item.id !== 'targetPower' && (item.ink === 'zone' || /^power/.test(item.id)) && x.ftp) return ZONES[(item.id === 'power' && x.zoneNum ? x.zoneNum : zoneOf(raw, x.ftp)) - 1].color;
    if (item.ink !== 'zone') return '';
    if (type === 'heartRate' || item.id === 'pctHr' || item.id === 'hrZone') return x.hrZoneNum ? HR_ZONES[x.hrZoneNum - 1][1] : '';
    return type === 'gradient' ? gradeOf(raw)[1] : item.id === 'pctFtp' ? ZONES[zoneOf(raw, 1) - 1].color : '';
  }

  _spark(canvas, id, span, telemetry, now, ink) {
    const plain = ink || (this.screen.look.panel === 'paper' ? '#8a4f2c' : id === 'heartRate' ? '#ff8f8f' : '#ffd24a');
    if (span === 'ahead') { drawSpark(canvas, telemetry.roadAhead?.(id) || [], { color: '#9fd0ff' }); return; }
    const hist = this.hist[id] || [], secs = span === 'all' ? Math.max(30, now) : span, pts = bucket(hist, now, secs);
    const power = /^power/.test(id), got = pts.filter((v) => v != null);
    const level = power && telemetry.targetPower != null ? telemetry.targetPower : got.length ? got.reduce((a, b) => a + b, 0) / got.length : null;
    drawSpark(canvas, pts, { level, color: plain, colorAt: power && telemetry.ftp && this.screen.look.zones ? (w) => ZONES[zoneOf(w, telemetry.ftp) - 1].color : null });
  }

  _fmt(def, raw, prefs, { unit: override, dec } = {}) {
    const own = Number.isInteger(dec) ? dec : null;
    if (def.type === 'time') return [formatTime(raw), ''];
    if (def.type === 'clock') return [fmtTime(Date.now() + raw * 1000), ''];
    if (def.type === 'text') return [raw == null || raw === '' ? '—' : String(raw), ''];
    if (def.type === 'share') return raw === 'flat' ? [t('flat'), ''] : [num(raw * 100, own ?? 0), '%'];
    if (def.type === 'gap') return [signed(raw), 's'];
    if (def.type === 'signedW') return [signed(Math.round(raw), 0), 'W'];
    if (def.type === 'vam') return [num(raw), 'm/h'];
    if (def.type === 'n0' || def.type === 'n2') return [num(raw, own ?? +def.type[1]), ''];
    if (def.type === 'wkg') return Number.isNaN(raw) ? ['—', ''] : [num(raw, own ?? 2), 'W/kg'];
    const f = format(def.type, raw, prefs, override, own);
    return [f.value, f.symbol];
  }

  // Too many to stand above the buttons: first more columns, then smaller.
  _fit() {
    const d = this.docks.tl, room = (d.ownerDocument?.defaultView?.innerHeight || 0) - 130; if (!d.style || !d.getBoundingClientRect) return;
    d.style.removeProperty('--hud-cols'); d.style.fontSize = ''; const over = () => { const r = d.getBoundingClientRect(); return r.height > 0 && r.bottom > room; };
    const cols = this.screen.look.cols; for (let n = cols + 1; n <= 8 && over(); n++) d.style.setProperty('--hud-cols', n);
    for (let k = 0.92; k > 0.4 && over(); k -= 0.08) d.style.fontSize = `calc(${k.toFixed(2)}rem * var(--hud-scale, 1))`;
  }

  _build(layout, wide) {
    for (const d of Object.values(this.docks)) d.innerHTML = '';
    this._els = {};
    const make = (tag, cls) => { const e = document.createElement(tag); e.className = cls; return e; };
    for (const item of layout) {
      const def = READINGS[item.id], ring = item.style === 'ring' && rangeOf(item.id, {}), tile = make('div', 'hud-tile' + ({ s: ' small', l: ' large', xl: ' large huge' }[item.size] || '') + (ring ? ' ring' : '')), row = make('div', 'hud-value-row');
      tile.dataset.id = item.id;
      const value = make('div', 'hud-value'), unit = make('span', 'hud-unit'), label = make('div', 'hud-label');
      label.textContent = item.name || t(def.label);
      row.append(value, unit);
      let fill = null;
      if (ring) { fill = make('div', 'hud-ring'); tile.append(fill); }
      tile.append(row, label);
      if (item.style === 'bar' && rangeOf(item.id, {})) { fill = make('div', 'hud-bar'); tile.append(fill); }
      const span = ring ? null : sparkSpan(item, wide);
      let canvas = null;
      if (span) { canvas = make('canvas', 'hud-spark'); canvas.width = 180; canvas.height = 40; canvas.setAttribute('aria-hidden', 'true'); tile.append(canvas); }
      (this.docks[item.dock] || this.docks.tl).append(tile);
      this._els[item.id] = { value, unit, tile, canvas, span, fill };
    }
    this._refit = true; // once the numbers are in
    this._drawNow = true; // the lines too, without waiting for the next second
  }
}
