// AI cowork through the house panel (https://adervec.github.io/cowork.js): the
// requests and replies are files in the reader's own cloud, answered by the AI
// runner on their computer. One panel lives as long as the app does, so its
// schedule and the send after each ride work on every screen; History shows it.
import { getState, samplesOf, setCoachNote, setActivityReview, setActivityNote, answerMatch } from '../state.js';
import { applyChanges, cleanPlan, dayOf, parseChanges } from '../game/plan.js';
import { nameOf, planNow, setPlan } from '../ui/planScreen.js';
import { t, fmtDate } from '../i18n.js';
import { COWORK_APP, coworkManifest, coworkFiles, briefFiles, ridesToReview, parseReviews, parseNotes, coachText } from './brief.js';

const cloud = () => globalThis.appFont?.cloud;
const free = () => cloud()?.whenFree?.(); // never during a ride

// One channel's files, with the recordings of the rides that wait for a review.
export async function filesNow(channel, state = getState()) {
  const waiting = channel === 'ride-review' ? ridesToReview(state) : [];
  const samples = new Map(await Promise.all(waiting.map(async (a) => [a.id, await samplesOf(a.id)])));
  return coworkFiles(channel, { ...state, activities: state.activities.map((a) => (samples.get(a.id) ? { ...a, samples: samples.get(a.id) } : a)) });
}

const rideIds = () => getState().activities.map((a) => a.id);
const rideName = (id) => { const a = getState().activities.find((x) => x.id === id); return a ? t('{route}, {date}', { route: a.routeName, date: fmtDate(a.date) }) : ''; };
const changed = () => dispatchEvent(new Event('bmbr-cowork'));

const config = () => ({
  app: COWORK_APP, manifest: coworkManifest(),
  files: async (ch) => { await free(); return filesNow(ch); },
  brief: async () => briefFiles(getState()),
  channels: {
    coach: {
      label: t('Ride coach'), schedule: 'weekly',
      preview: (reply) => (coachText(reply) ? [{ id: 'reply', label: t('Show this advice (replaces the current one)'), detail: coachText(reply).slice(0, 400) }] : []),
      apply: async (reply, ids) => {
        await free();
        const prev = getState().settings.coachNote;
        if (ids && !ids.length) return { summary: t('Nothing changed') };
        setCoachNote(coachText(reply)); changed();
        return { summary: t('new coaching advice shown'), undo: { prev } };
      },
      undo: (data) => { setCoachNote(typeof data?.prev === 'string' ? data.prev : ''); changed(); }
    },
    'ride-review': {
      label: t('Ride review (AI grade per ride)'), schedule: 'daily', // and after every ride
      preview: (reply) => parseReviews(reply, rideIds()).map((r) => ({ id: r.sessionId, label: `${rideName(r.sessionId)}: ${r.grade}`, detail: r.summary })),
      apply: async (reply, ids) => {
        await free();
        const prev = {}, at = new Date().toISOString();
        for (const r of parseReviews(reply, ids || rideIds())) {
          prev[r.sessionId] = getState().activities.find((a) => a.id === r.sessionId)?.aiReview || null;
          setActivityReview(r.sessionId, { ...r, at });
        }
        changed();
        return { summary: t.n('{n} ride review added', '{n} ride reviews added', Object.keys(prev).length), undo: { prev } };
      },
      undo: (data) => { for (const [id, r] of Object.entries(data?.prev || {})) setActivityReview(id, r); changed(); }
    },
    plan: {
      label: t('Training plan'), schedule: 'weekly',
      preview: (reply) => { const p = planNow(); return p ? parseChanges(reply, p).map((c) => ({ id: c.day, label: `${fmtDate(dayOf(c.day))}: ${c.goal === 'rest' ? t('a day off') : nameOf(c)}`, detail: c.why })) : []; },
      apply: async (reply, ids) => {
        await free();
        const p = planNow(); if (!p) return { summary: t('Nothing changed') };
        const list = parseChanges(reply, p).filter((c) => !ids || ids.includes(c.day));
        setPlan(applyChanges(p, list, typeof reply?.note === 'string' ? reply.note.slice(0, 1000) : '')); changed();
        return { summary: t.n('{n} day of the plan changed', '{n} days of the plan changed', list.length), undo: { prev: p } };
      },
      undo: (data) => { const p = cleanPlan(data?.prev); if (p) setPlan(p); changed(); }
    },
    'strava-notes': {
      label: t('Titles and descriptions for Strava'), schedule: 'daily',
      preview: (reply) => { const p = parseNotes(reply, getState()); return [
        ...p.notes.map((n) => ({ id: n.rideId, label: n.title, detail: n.text })),
        ...p.matches.map((m) => ({ id: `${m.rideId} ${m.activityId}`, label: m.same ? t('Same ride: {ride}', { ride: rideName(m.rideId) }) : t('Not the same ride: {ride}', { ride: rideName(m.rideId) }) }))
      ]; },
      apply: async (reply, ids) => {
        await free();
        const p = parseNotes(reply, getState()), ok = (id) => !ids || ids.includes(id), undo = { notes: {}, links: {} };
        for (const n of p.notes) if (ok(n.rideId)) { undo.notes[n.rideId] = setActivityNote(n.rideId, { activityId: n.activityId, title: n.title, text: n.text }); }
        for (const m of p.matches) if (ok(`${m.rideId} ${m.activityId}`)) { const old = answerMatch(m.rideId, [m.activityId], m.same); undo.links[m.rideId] ||= old; }
        changed();
        return { summary: t.n('{n} description ready to copy', '{n} descriptions ready to copy', Object.keys(undo.notes).length), undo };
      },
      undo: (data) => {
        for (const [id, note] of Object.entries(data?.notes || {})) setActivityNote(id, note);
        for (const [id, old] of Object.entries(data?.links || {})) answerMatch(id, null, null, old);
        changed();
      }
    }
  }
});

// The shared panel script, loaded once.
let loading = null;
function loadCowork() {
  if (globalThis.cowork) return Promise.resolve(globalThis.cowork);
  return (loading ||= new Promise((res) => {
    const s = document.createElement('script'); s.src = 'https://adervec.github.io/cowork.js'; s.async = true;
    s.onload = () => res(globalThis.cowork || null); s.onerror = () => { loading = null; s.remove(); res(null); };
    document.head.append(s);
  }));
}

let panel = null, home = null;
export async function startCowork() {
  if (panel) return panel;
  const cw = await loadCowork();
  if (!cw || panel) return panel;
  home = document.createElement('div'); home.hidden = true; document.body.append(home);
  panel = cw.mount(home, config());
  return panel;
}
// Show the panel inside a screen; it goes home when that screen goes away.
export async function showCowork(host) {
  if (!(await startCowork()) || !host.isConnected) return;
  host.append(panel);
  const watch = new MutationObserver(() => { if (!host.isConnected) { watch.disconnect(); if (!panel.isConnected) home.append(panel); } });
  watch.observe(document.getElementById('app') || document.body, { childList: true, subtree: true });
}
// After a ride: ask for its review. Quiet, and nothing without a connected cloud.
export async function sendAfterRide() {
  try { if ((await startCowork())?._root && cloud()?.signedIn()) await panel.push('ride-review', true); } catch (e) { console.warn('Review request not sent:', e.message); }
}
export async function forgetCowork() {
  await panel?.forget().catch(() => {});
  for (const k of ['cowork-state:', 'cowork-transport:']) localStorage.removeItem(k + COWORK_APP);
}
