// Voice commands. Off until the reader turns them on. Speech is turned into
// words on the device itself; where a browser can only do that by sending the
// sound to its maker, nothing listens unless the reader has agreed to that.
// The sound is never kept.
import { t } from '../i18n.js';

// What to say, each with a few ways to say it, split by "/". Translated whole, so
// every language has words of its own rather than translations of ours.
export const COMMANDS = () => ({
  left: t('left / go left / turn left'), right: t('right / go right / turn right'), straight: t('straight / straight on / go straight'), uturn: t('u-turn / turn round / turn around / go back'),
  surprise: t('surprise me'), cancel: t('cancel / never mind'), stop: t('stop / brake'), go: t('go / set off'), pause: t('pause'), resume: t('resume / carry on / continue'),
  camera: t('next camera / change camera'), lap: t('lap / mark a lap'), howFar: t('how far / how far have I gone'), howLong: t('how long left / how much is left'), heart: t('heart rate / what is my heart rate'),
  skip: t('skip block / next block'), easier: t('easier / make it easier'), harder: t('harder / make it harder'), mute: t('mute / be quiet'), finish: t('finish / end ride / end the ride'), yes: t('yes'), no: t('no')
});
export const wakeWord = () => t('Bike');
const takeMe = () => t('take me to {place}', { place: '|' });

const plain = (s) => (s || '').normalize('NFD').replace(/\p{M}/gu, (m) => (/[\u0300-\u036f]/.test(m) ? '' : m)).toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
const spaced = (s) => !/[\u3040-\u30ff\u4e00-\u9fff]/.test(s); // Chinese is written without spaces between words
const within = (text, words) => { const at = spaced(words) ? ` ${text} `.indexOf(` ${words} `) : text.replace(/ /g, '').indexOf(words.replace(/ /g, '')); return at; };

// Words heard -> { cmd, place } or null. awake: the wake word must come first. places: [{ name }].
export function understand(heard, { awake = false, places = [] } = {}) {
  let text = plain(heard); if (!text) return null;
  if (awake) { const w = plain(wakeWord()), at = within(text, w); if (at < 0) return null; text = text.slice(at + w.length).trim(); }
  const [before, after] = takeMe().split('|').map(plain); // the place may stand first, last or in the middle
  if ((before || after) && (!before || within(text, before) >= 0) && (!after || within(text, after) >= 0)) {
    const said = new Set(text.replace(before, ' ').replace(after || '\0', ' ').split(' ').filter((w) => w.length > 3)); let best = null, top = 0;
    for (const p of places) { const name = plain(p.name).split(' ').filter((w) => w.length > 3), hit = name.filter((w) => said.has(w)).length / name.length, all = [...said].filter((w) => name.includes(w)).length; if (hit * all > top) { top = hit * all; best = p; } }
    if (best) return { cmd: 'take', place: best };
  }
  // The longest phrase wins, so "how long left" is not "left". Anything else still in what is left over makes it a guess, so nothing.
  const all = Object.entries(COMMANDS()).flatMap(([cmd, ways]) => ways.split('/').map((w) => ({ cmd, w: plain(w) }))).filter((x) => x.w).sort((a, b) => b.w.length - a.w.length);
  const best = all.find((x) => within(text, x.w) >= 0); if (!best) return null;
  const own = new Set(all.filter((x) => x.cmd === best.cmd).flatMap((x) => x.w.split(' ')));
  const rest = spaced(best.w) ? text.split(' ').filter((w) => !own.has(w)).join(' ') : text.replace(/ /g, '').replace(best.w.replace(/ /g, ''), ' ');
  return all.some((x) => x.cmd !== best.cmd && within(rest, x.w) >= 0) ? null : { cmd: best.cmd };
}

const LOCALES = { en: 'en-US', fr: 'fr-FR', es: 'es-ES', pt: 'pt-BR', it: 'it-IT', hr: 'hr-HR', de: 'de-DE', zh: 'cmn-Hans-CN', uk: 'uk-UA', eo: 'eo', sw: 'sw-KE', hi: 'hi-IN', bn: 'bn-BD', id: 'id-ID', ur: 'ur-PK', fa: 'fa-IR', ar: 'ar-SA' };
const locale = () => { const l = globalThis.appFont?.lang?.() || 'en', own = globalThis.navigator?.language || ''; return own.toLowerCase().startsWith(l + '-') ? own : LOCALES[l] || l; };
const Recogniser = () => globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;

// 'device' (ready), 'download' (this device can, after a download), 'online' (only through the browser's maker) or 'none'
export async function voiceSupport() {
  const R = Recogniser(); if (!R) return 'none';
  try { const a = await R.available?.({ langs: [locale()], processLocally: true }); if (a === 'available') return 'device'; if (a === 'downloadable' || a === 'downloading') return 'download'; } catch { /* an older browser */ }
  return 'online';
}
export const fetchVoice = async () => { try { return !!(await Recogniser().install({ langs: [locale()], processLocally: true })); } catch { return false; } };

// Listens when asked. hear(text); show(state) with 'on', 'off' or 'denied'.
export class Listener {
  constructor({ online = false, hear, show = () => {} }) { Object.assign(this, { online, hear, show, wanted: false, rec: null, dead: false, until: 0, quietAt: 0 }); }
  async open() { this.support = await voiceSupport(); this.dead = !(this.support === 'device' || (this.support !== 'none' && this.online)); return !this.dead; }
  // For a few seconds, after a press.
  ask(ms = 6000) { this.until = performance.now() + ms; }
  // Once a frame or so. always: keep listening. talking: the coach is, so do not listen to it.
  update(always, talking) {
    const now = performance.now(); if (talking) this.quietAt = now + 500;
    const want = !this.dead && now > this.quietAt && (always || now < this.until);
    if (want && !this.rec && !(now < this.waitTill)) this._start(); else if (!want && this.rec && !this.closing) { this.closing = true; talking ? this.rec.abort() : this.rec.stop(); }
  }
  _start() {
    const r = (this.rec = new (Recogniser())()); this.closing = false; r.lang = locale(); r.continuous = true; r.interimResults = false; r.maxAlternatives = 3; if (this.support === 'device') r.processLocally = true;
    r.onstart = () => this.show('on');
    r.onresult = (e) => { if (performance.now() < this.quietAt) return; for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) this.hear([...e.results[i]].map((a) => a.transcript)); };
    r.onerror = (e) => { if (['not-allowed', 'service-not-allowed', 'audio-capture', 'language-not-supported'].includes(e.error)) { this.dead = true; this.show('denied'); } };
    r.onend = () => { this.rec = null; this.waitTill = performance.now() + 300; if (!this.dead) this.show('off'); }; // browsers stop by themselves after a silence
    try { r.start(); } catch { this.rec = null; this.waitTill = performance.now() + 1000; }
  }
  close() { this.dead = true; try { this.rec?.abort(); } catch { /* already gone */ } }
}
