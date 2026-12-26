import { btn, sheet } from './dom.js';
import { getState, restore } from '../state.js';
import { t, fmtDate } from '../i18n.js';

// A button listing what was deleted in the last 30 days, or null when nothing was.
export function trashButton(kind, name, redraw) {
  const gone = (getState().deleted[kind] || []).filter((d) => name(d)).sort((a, b) => b.updatedAt - a.updatedAt);
  if (!gone.length) return null;
  return btn(t('Deleted ({n})', { n: gone.length }), () => sheet(t('Deleted in the last 30 days'), gone.slice(0, 100).map((d) => ({
    label: name(d), hint: t('Deleted {date}. Tap to bring it back.', { date: fmtDate(d.updatedAt) }),
    onClick: () => { restore(kind, d.id); redraw(); }
  }))), 'btn ghost');
}
