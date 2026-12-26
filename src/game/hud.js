// Shows the live numbers as tiles. Which ones, their order, size, unit and trend
// line come from settings.hud; the units system formats the values. Tiles are
// built once per layout and only their text changes from frame to frame.

import { READINGS, LAYOUTS, sparkSpan } from './hudConfig.js';
import { ZONES, zoneOf } from './workouts.js';
import { drawSpark, bucket } from '../ui/spark.js';
import { format, formatTime } from './units.js';
import { t, num, signed } from '../i18n.js';

export class HUD {
  constructor(container) {
    this.container = container;
    this._sig = '';
    this._els = {};
    this.hist = {};      // reading -> [{ t, v }], one a second
    this._histT = -1;
  }

  // A workout or a climb can bring its own layout, when the reader asked for it.
  _layout(telemetry, settings) {
    const auto = settings.hudAuto || {}, id = auto.climb && telemetry.climb ? 'climb' : auto.workout && telemetry.targetPower != null ? 'workout' : null;
    if (!id) return settings.hud;
    return LAYOUTS[id].map((x) => ({ ...(settings.hud.find((l) => l.id === x) || { id: x }), visible: true }));
  }

  render(telemetry, settings) {
    const noLaps = telemetry.roam && telemetry.lapTime === telemetry.time; // a free ride has none until you mark one
    const layout = this._layout(telemetry, settings).filter((l) => l.visible && READINGS[l.id] && !(telemetry.roam && l.id === 'lap') && !(noLaps && l.id.startsWith('lap')));
    const wide = (this.container.ownerDocument?.defaultView?.innerWidth ?? 1280) > 700;
    const sig = layout.map((l) => `${l.id}:${l.size || ''}:${sparkSpan(l, wide) || ''}`).join('|');
    if (sig !== this._sig) { this._build(layout, wide); this._sig = sig; }

    const now = telemetry.time || 0, second = now < this._histT || now - this._histT >= 1, tick = second || this._drawNow;
    this._drawNow = false;
    if (second) {
      if (now < this._histT) this.hist = {};
      this._histT = now;
      for (const [id, def] of Object.entries(READINGS)) if (def.trend) (this.hist[id] ||= []).push({ t: now, v: telemetry[def.field] ?? null });
    }
    for (const item of layout) {
      const def = READINGS[item.id], el = this._els[item.id], raw = telemetry[def.field];
      const blank = raw == null && def.type !== 'text';
      const [value, unit] = blank ? ['—', ''] : this._fmt(def, raw, settings.units, item.unit);
      if (el.value.textContent !== value) el.value.textContent = value;
      if (el.unit.textContent !== unit) el.unit.textContent = unit;
      // live power tiles take the colour of the current zone
      if (def.field === 'power' || def.field === 'power3s') el.tile.dataset.zone = telemetry.zoneNum || '';
      if (tick && el.canvas) this._spark(el.canvas, item.id, el.span, telemetry, now);
    }
  }

  _spark(canvas, id, span, telemetry, now) {
    if (span === 'ahead') { drawSpark(canvas, telemetry.roadAhead?.(id) || [], { color: '#9fd0ff' }); return; }
    const hist = this.hist[id] || [], secs = span === 'all' ? Math.max(30, now) : span, pts = bucket(hist, now, secs);
    const power = id === 'power' || id === 'power3s', got = pts.filter((v) => v != null);
    const level = power && telemetry.targetPower != null ? telemetry.targetPower : got.length ? got.reduce((a, b) => a + b, 0) / got.length : null;
    drawSpark(canvas, pts, { level, color: id === 'heartRate' ? '#ff8f8f' : '#ffd24a', colorAt: power && telemetry.ftp ? (w) => ZONES[zoneOf(w, telemetry.ftp) - 1].color : null });
  }

  _fmt(def, raw, prefs, override) {
    if (def.type === 'time') return [formatTime(raw), ''];
    if (def.type === 'text') return [raw == null || raw === '' ? '—' : String(raw), ''];
    if (def.type === 'share') return raw === 'flat' ? [t('flat'), ''] : [num(raw * 100), '%'];
    if (def.type === 'gap') return [signed(raw), 's'];
    if (def.type === 'wkg') return Number.isNaN(raw) ? ['—', ''] : [num(raw, 2), 'W/kg'];
    const f = format(def.type, raw, prefs, override);
    return [f.value, f.symbol];
  }

  _build(layout, wide) {
    this.container.innerHTML = '';
    this._els = {};
    const make = (tag, cls) => { const e = document.createElement(tag); e.className = cls; return e; };
    for (const item of layout) {
      const def = READINGS[item.id], tile = make('div', 'hud-tile' + (item.size === 'l' ? ' large' : '')), row = make('div', 'hud-value-row');
      tile.dataset.id = item.id;
      const value = make('div', 'hud-value'), unit = make('span', 'hud-unit'), label = make('div', 'hud-label');
      label.textContent = t(def.label);
      row.append(value, unit);
      tile.append(row, label);
      const span = sparkSpan(item, wide);
      let canvas = null;
      if (span) { canvas = make('canvas', 'hud-spark'); canvas.width = 180; canvas.height = 40; canvas.setAttribute('aria-hidden', 'true'); tile.append(canvas); }
      this.container.appendChild(tile);
      this._els[item.id] = { value, unit, tile, canvas, span };
    }
    this._drawNow = true; // the lines too, without waiting for the next second
  }
}
