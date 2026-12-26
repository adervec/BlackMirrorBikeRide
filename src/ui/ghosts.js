// Names for the ghosts you can chase, shared by the ride screen and settings.
import { GHOST_KINDS, GHOST_COLORS, GHOST_LETTERS } from '../game/activity.js';
import { getState } from '../state.js';
import { formatTime, formatString } from '../game/units.js';
import { t } from '../i18n.js';

const paceName = () => {
  const { ghost, units } = getState().settings;
  return ghost.pace === 'speed' ? t('Average {speed}', { speed: formatString('speed', ghost.speed, units) }) : t('Steady {w} W', { w: ghost.watts });
};
const names = () => ({
  prevLap: t('Previous lap'), today: t('Best lap today'), all: t('All-time best'), d90: t('Best in 90 days'),
  year: t('Best this year'), last: t('Last ride'), typical: t('A typical lap'),
  watts: paceName(), pick: t('The ride you chose')
});
export const ghostLabel = (kind) => ({ label: names()[kind] || kind, mark: GHOST_COLORS[kind] || '#fff', letter: GHOST_LETTERS[kind] || '*' });

// Tiles for the picker. With `ghosts` (on the ride screen) each says its lap time.
export function ghostOptions(ghosts = null) {
  return GHOST_KINDS.map((k) => {
    const g = ghosts?.find((x) => x.want === k), live = k === 'prevLap' || k === 'today';
    return { value: k, ...ghostLabel(k), hint: !ghosts ? null : g ? formatTime(g.time) : live ? t('from this ride') : t('none yet') };
  });
}
