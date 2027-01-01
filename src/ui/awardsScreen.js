// Level, weeks in a row, and a badge for every course finished.
import { div, el, h, btn, screen } from './dom.js';
import { courseImage } from './pictures.js';
import { met } from './companyScreen.js';
import { getState, getRoute } from '../state.js';
import { COMPANY } from '../game/company.js';
import { TRIMS } from '../profile/garage.js';
import { broughtBy, progress, weeksInARow } from '../game/progress.js';
import { t, num, fmtDate } from '../i18n.js';
import { CITIES } from '../routes/city.js';

export const streakText = (n) => (getState().settings.weekTarget.kind ? t.n('Target reached {n} week in a row', 'Target reached {n} weeks in a row', n) : t.n('{n} week in a row with a ride', '{n} weeks in a row with a ride', n));
// i18n-keys: {n} roads of {city} | {n} blocks of {city}
export const badgeText = (b) => (b.blocks ? t(CITIES[b.routeId.slice(5)]?.made ? '{n} roads of {city}' : '{n} blocks of {city}', { n: num(b.blocks), city: b.name }) : b.name);

// Under a finished ride: what it brought, or nothing.
export function earned(act) {
  const x = broughtBy(act, getState().activities), rows = [
    ...x.badges.map((b) => t('New badge: {name}', { name: badgeText(b) })),
    x.level ? t('You reached level {n}', { n: num(x.level) }) : null,
    ...x.trims.map((k) => t('New for your bike: {thing}', { thing: t(TRIMS[k].label) }))
  ].filter(Boolean);
  return rows.length ? div({ class: 'earned' }, rows.map((r) => div({}, r))) : null;
}

export function renderAwards(ctx) {
  const s = getState(), p = progress(s.activities), weeks = weeksInARow(s.activities, s.settings.weekTarget), have = Object.keys(met()).length, part = (p.points - p.from) / (p.to - p.from), badges = [...p.badges.values()].reverse();
  const fact = (v, label) => div({ class: 'summary-stat' }, [div({ class: 'summary-val' }, v), div({ class: 'summary-lab' }, label)]);
  return screen(t('Level and badges'), ctx, [
    div({ class: 'summary-grid' }, [fact(num(p.level), t('Level')), fact(num(badges.length), t('Badges')), fact(num(weeks), t('Weeks in a row'))]),
    div({ class: 'sum-target' }, [
      div({ class: 'bar', role: 'progressbar', 'aria-label': t('Level'), 'aria-valuenow': Math.round(part * 100), 'aria-valuemin': 0, 'aria-valuemax': 100 }, [div({ style: { width: `${part * 100}%` } })]),
      div({ class: 'sum-note' }, t('{n} points to level {level}. Every kilometre is a point, and so are ten metres of climbing.', { n: num(Math.ceil(p.to - p.points)), level: num(p.level + 1) }))
    ]),
    p.next ? div({ class: 'hint' }, t('Next for your bike, at level {n}: {thing}', { n: num(TRIMS[p.next].level), thing: t(TRIMS[p.next].label) })) : null,
    div({ class: 'row' }, [btn(t('Garage'), () => ctx.router.go('garage', { tab: 'bikes' }), 'btn ghost'), btn(t('Company on the road'), () => ctx.router.go('company'), 'btn ghost'), have ? el('span', { class: 'hint' }, t('{n} of {all} met', { n: num(have), all: num(Object.keys(COMPANY).length) })) : null]),
    h(2, t('Badges')),
    badges.length ? null : div({ class: 'empty' }, [t('Finish a whole course, or one lap of a round one, and its badge appears here. Practice rides do not count.'), ' ', btn(t('Choose a route'), () => ctx.router.go('routes'))]),
    div({ class: 'company-grid' }, badges.map((b) => { const r = getRoute(b.routeId); return div({ class: 'company-tile' }, [r ? courseImage(r) : null, el('strong', {}, badgeText(b)), el('span', {}, t('Since {date}', { date: fmtDate(b.date) })), b.laps > 1 ? el('span', {}, t.n('Finished {n} time', 'Finished {n} times', b.laps)) : null]); }))
  ].filter(Boolean));
}
