// The same keys as in the maker's other apps (house standard 43). The ride
// screen handles its own while riding; this lists them too.
import { el, div, sheet } from './dom.js';
import { t } from '../i18n.js';

function showKeys(riding) {
  const row = ([k, what]) => div({ class: 'key-row' }, [el('kbd', {}, k), el('span', {}, what)]);
  const all = [[t('Esc'), t('Back, or close what is open')], ['/', t('Search')], ['?', t('This list')]];
  const ride = [[t('Space'), t('Pause or carry on')], ['← →', t('Free ride: turn left or right at the next junction')], ['S', t('Stop, or go')], ['U', t('Turn round')], ['L', t('Mark a lap')], ['P', t('Mark a moment for a picture, or photo mode in a replay')], ['C, 0–9', t('Camera')], ['V', t('Map style')], ['X', t('Next ride screen')], ['H', t('Hide the numbers, or show them again')], ['T', t('Speak a command, when voice commands are on')], ['M', t('Sound on or off')], ['N', t('Next workout step')], ['[ ]', t('Workout easier or harder')], ['↑ ↓', t('Practice watts')]];
  sheet(t('Keys'), [], div({ class: 'key-list' }, [...(riding ? ride : []), ...all, ...(riding ? [] : [[t('While riding'), ''], ...ride])].map(row)));
}

export function houseKeys(router) {
  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented || document.querySelector('dialog[open]')) return;
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) || e.target.isContentEditable) return;
    const riding = router.current === 'ride';
    if (e.key === '?') showKeys(riding);
    else if (e.key === '/') { const box = document.querySelector('input[type=search]'); if (box) { e.preventDefault(); box.focus(); } else if (!riding) { e.preventDefault(); router.go('routes'); document.querySelector('input[type=search]')?.focus(); } }
    else if (e.key === 'Escape' && !riding && router.current !== 'menu') document.querySelector('.topbar .back')?.click();
  });
}
