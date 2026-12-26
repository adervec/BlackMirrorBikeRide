// Simplified top-down map drawn on a 2D canvas — the overhead view that matches
// the ground-level world. Plots the course line, start / far end markers, ghosts
// and a player icon oriented to heading.

import { profileAt } from '../routes/virtualRoute.js';
import { GHOST_COLORS, GHOST_LETTERS } from '../game/activity.js';

export const COURSE_COLOR = '#ffb52e';

export class Minimap {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.iconColor = '#ffcc00';
  }

  setProfile(profile, iconColor = '#ffcc00', type = 'outback') {
    this.profile = profile;
    this.iconColor = iconColor;
    this.type = type;
    this._bg = null;
    this._fit();
  }

  _fit() {
    const c = this.canvas;
    const dpr = window.devicePixelRatio || 1;
    const w = c.clientWidth || 200, h = c.clientHeight || 200;
    c.width = w * dpr; c.height = h * dpr;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.W = w; this.H = h;
    const b = this.profile.bounds;
    const pad = 16;
    const bw = Math.max(1, b.maxX - b.minX);
    const bh = Math.max(1, b.maxZ - b.minZ);
    this.scale = Math.min((w - pad * 2) / bw, (h - pad * 2) / bh);
    this.ox = (w - bw * this.scale) / 2 - b.minX * this.scale;
    this.oy = (h - bh * this.scale) / 2 - b.minZ * this.scale;
  }

  _px(x, z) { return [x * this.scale + this.ox, z * this.scale + this.oy]; }

  // The course line never changes during a ride, so it is drawn once and reused.
  // It is always bright with a dark edge: drawn in the road's own colour, asphalt
  // vanished into the dark map.
  _line() {
    const c = document.createElement('canvas'); c.width = this.canvas.width; c.height = this.canvas.height;
    const g = c.getContext('2d'); if (!g) return null;
    g.scale(this.canvas.width / this.W, this.canvas.height / this.H);
    g.fillStyle = 'rgba(16,20,30,0.86)'; g.fillRect(0, 0, this.W, this.H);
    g.lineCap = g.lineJoin = 'round';
    const pts = this.profile.points, step = Math.max(1, Math.floor(pts.length / 1500));
    const path = () => {
      g.beginPath();
      for (let i = 0; i < pts.length; i += step) { const [x, y] = this._px(pts[i].x, pts[i].z); i ? g.lineTo(x, y) : g.moveTo(x, y); }
      const e = pts[pts.length - 1]; g.lineTo(...this._px(e.x, e.z));
    };
    path(); g.strokeStyle = '#05070c'; g.lineWidth = 7.5; g.stroke();
    path(); g.strokeStyle = COURSE_COLOR; g.lineWidth = 4; g.stroke();
    return c;
  }

  // ghosts: [{ kind, pos }]. back: riding against the line.
  render(pos, ghosts = [], back = false) {
    if (!this.profile) return;
    const { ctx, W, H } = this;
    this._bg ||= this._line();
    ctx.clearRect(0, 0, W, H);
    if (this._bg) ctx.drawImage(this._bg, 0, 0, W, H);

    const pts = this.profile.points;
    const start = this._px(pts[0].x, pts[0].z), end = this._px(pts[pts.length - 1].x, pts[pts.length - 1].z);
    if (this.type !== 'loop') this._flag(end[0], end[1], this.type === 'outback' ? '#4cc2ff' : '#ff5b5b');
    this._flag(start[0], start[1], '#43d17a');

    // ghosts (overhead map ONLY, per spec), drawn under the rider
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = 'bold 9px sans-serif';
    for (const g of [...ghosts].reverse()) {
      const q = profileAt(this.profile, g.pos), [gx, gy] = this._px(q.x, q.z);
      ctx.beginPath(); ctx.arc(gx, gy, 6.5, 0, Math.PI * 2);
      ctx.fillStyle = GHOST_COLORS[g.kind] || '#fff'; ctx.fill();
      ctx.strokeStyle = '#05070c'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = '#05070c'; ctx.fillText(GHOST_LETTERS[g.kind] || '*', gx, gy + 0.5);
    }

    // player
    const st = profileAt(this.profile, pos);
    const [px, py] = this._px(st.x, st.z);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(st.heading + (back ? Math.PI : 0)); // screen +y is world +z; heading measured x->z
    ctx.fillStyle = this.iconColor;
    ctx.strokeStyle = '#05070c'; ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(9, 0); ctx.lineTo(-6, -6.5); ctx.lineTo(-6, 6.5); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  _flag(x, y, color) {
    const { ctx } = this;
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#000'; ctx.lineWidth = 1; ctx.stroke();
  }
}
