// A small trend line. `points` are evenly spaced values, null where nothing was
// measured: a gap stays a gap. colorAt(value) colours by value (power zones);
// `level` draws a faint line across, for the average or a target.
export function drawSpark(canvas, points, { color = '#ffd24a', colorAt = null, level = null } = {}) {
  const w = canvas.width, h = canvas.height, c = canvas.getContext('2d');
  if (!c) return;
  c.clearRect(0, 0, w, h);
  const vals = points.filter((v) => v != null);
  if (vals.length < 2) return;
  const all = level == null ? vals : [...vals, level], lo = Math.min(...all), hi = Math.max(...all), span = hi - lo || 1;
  const x = (i) => (i / (points.length - 1)) * (w - 2) + 1, y = (v) => h - 2 - ((v - lo) / span) * (h - 4);
  if (level != null) { c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 1; c.beginPath(); c.moveTo(0, y(level)); c.lineTo(w, y(level)); c.stroke(); }
  c.lineWidth = Math.max(1.5, h / 14); c.lineJoin = 'round';
  for (let i = 1; i < points.length; i++) {
    if (points[i - 1] == null || points[i] == null) continue;
    c.strokeStyle = colorAt ? colorAt(points[i]) : color;
    c.beginPath(); c.moveTo(x(i - 1), y(points[i - 1])); c.lineTo(x(i), y(points[i])); c.stroke();
  }
}

// History [{ t, v }] -> `n` averages over the last `span` seconds up to `now`.
export function bucket(hist, now, span, n = 60) {
  const from = now - span, sum = new Array(n).fill(0), count = new Array(n).fill(0);
  for (let i = hist.length - 1; i >= 0 && hist[i].t > from; i--) {
    if (hist[i].v == null) continue;
    const k = Math.min(n - 1, Math.max(0, Math.floor(((hist[i].t - from) / span) * n)));
    sum[k] += hist[i].v; count[k]++;
  }
  return sum.map((v, k) => (count[k] ? v / count[k] : null));
}
