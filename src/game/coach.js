// Spoken and written coaching during a ride. Seven characters; each adds a short
// phrase of its own in front of the plain facts, so a coach never changes a
// number. Lines are spoken with the device's own voices only (a line can hold
// your route's name, so nothing is sent away); without a voice for the
// reader's language the line still shows as text.
import { t, num } from '../i18n.js';
import { formatString } from './units.js';

export const LEVELS = { off: 0, key: 1, normal: 2, chatty: 3 };
// How much a coach must be allowed to say before an event is worth a line.
const NEEDS = { start: 1, finish: 1, best: 1, work: 1, easy: 1, lost: 1, back: 1, low: 2, high: 2, half: 2, climb: 2, top: 2, lap: 2, mark: 3, company: 3, guide: 1, race: 1 };

export const COACHES = [
  { id: 'neutral', rate: 1, pitch: 1, label: () => t('Neutral'), about: () => t('Just the facts'), say: () => ({}) },
  { id: 'gruff', rate: 0.95, pitch: 0.7, label: () => t('Gruff Coach'), about: () => t('Few words, high standards'), say: () => ({
    start: [t('Right. Let us see what you have.'), t('No excuses today.')], work: [t('Work to do.'), t('Earn it.')], easy: [t('Breathe. It is not over.')],
    low: [t('That is not what we agreed.'), t('More.')], high: [t('Save it. You will need it.')], climb: [t('Hill. Get on with it.')], top: [t('Took you long enough.')], half: [t('Do not get comfortable.')], best: [t('Not bad. Do not tell anyone I said so.')], finish: [t('Fine. Same again tomorrow.')] }) },
  { id: 'hype', rate: 1.12, pitch: 1.2, label: () => t('Hype Coach'), about: () => t('Loud, and always on your side'), say: () => ({
    start: [t('Here we go!'), t('This is your day!')], work: [t('Time to fly!'), t('Give me everything!')], easy: [t('Lovely work, shake it out!')],
    low: [t('Come on, you have more!'), t('Dig in, dig in!')], high: [t('Whoa, easy, champion!')], climb: [t('Hill time! You love these!')], top: [t('Yes! You own that hill!')], half: [t('Halfway and flying!')], best: [t('New best! Unbelievable!')], finish: [t('What a ride! Take a bow!')] }) },
  { id: 'zen', rate: 0.88, pitch: 0.95, label: () => t('Zen Coach'), about: () => t('Calm, breath by breath'), say: () => ({
    start: [t('Settle in. Let the breath lead.'), t('Nothing to chase. Just begin.')], work: [t('Meet the effort softly.'), t('Loose shoulders, steady breath.')], easy: [t('Let it go.')],
    low: [t('Gently, a little more.'), t('Return to the rhythm.')], high: [t('Soften. There is time.')], climb: [t('The road rises. Stay with your breath.')], top: [t('And the road lets go.')], half: [t('Notice how far you have come.')], best: [t('You were never faster here.')], finish: [t('Be still for a moment. Well ridden.')] }) },
  { id: 'drill', rate: 1.08, pitch: 0.8, label: () => t('Drill Sergeant'), about: () => t('Shouts. Means it.'), say: () => ({
    start: [t('On your feet, rider!'), t('Move, move, move!')], work: [t('Drop and give me watts!'), t('Push those pedals!')], easy: [t('At ease! Do not enjoy it!')],
    low: [t('Did I say you could rest?'), t('My grandmother climbs faster!')], high: [t('Hold the line, hero!')], climb: [t('Take that hill!')], top: [t('Hill secured!')], half: [t('Half done is not done!')], best: [t('Outstanding, rider! A new record!')], finish: [t('Dismissed! Hit the showers!')] }) },
  { id: 'analyst', rate: 1.02, pitch: 1, label: () => t('The Analyst'), about: () => t('Loves a number'), say: () => ({
    start: [t('Data collection begins.'), t('Baseline established.')], work: [t('Load increasing.'), t('Next interval.')], easy: [t('Recovery phase. Heart rate should fall.')],
    low: [t('Output is below target.'), t('You are drifting under.')], high: [t('Output is above target.')], climb: [t('Gradient detected.')], top: [t('Climb complete. Logging it.')], half: [t('Midpoint.')], best: [t('Statistically, your best yet.')], finish: [t('End of data. Good sample.')] }) },
  { id: 'buddy', rate: 1.05, pitch: 1.1, label: () => t('Hype Buddy'), about: () => t('A friend on the next bike'), say: () => ({
    start: [t('Hey, good to see you! Off we go.'), t('Ready? Me too.')], work: [t('Okay, this bit together.'), t('We have got this one.')], easy: [t('Phew. Have a drink.')],
    low: [t('Stay with me!'), t('Come on, back on my wheel.')], high: [t('Hey, wait for me!')], climb: [t('Ooh, a hill. Chat later.')], top: [t('We made it! Great view.')], half: [t('Half already? That went quickly.')], best: [t('No way, your best ever!')], finish: [t('That was fun. Coffee?')] }) }
];
export const coachById = (id) => COACHES.find((c) => c.id === id) || COACHES[0];

export function spokenTime(s) {
  s = Math.max(0, Math.round(s));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return [h ? t.n('{n} hour', '{n} hours', h) : '', m ? t.n('{n} minute', '{n} minutes', m) : '', !h && (x || !m) ? t.n('{n} second', '{n} seconds', x) : ''].filter(Boolean).join(' ');
}

// ---- the device's voices ----
const synth = () => globalThis.speechSynthesis;
const lang = () => globalThis.appFont?.lang?.() || 'en';
export const voices = () => (synth()?.getVoices?.() || []).filter((v) => v.localService && v.lang.toLowerCase().replace('_', '-').split('-')[0] === lang());
// Every coach gets its own voice where the device has several.
const voiceFor = (coach, name) => { const all = voices(); return all.find((v) => v.name === name) || all[COACHES.indexOf(coach) % (all.length || 1)] || null; };

export function speak(text, { who, voice, volume = 1 }, onState = () => {}) {
  const coach = coachById(who), v = voiceFor(coach, voice);
  if (!v || !(volume > 0)) return false;
  const u = new SpeechSynthesisUtterance(text);
  Object.assign(u, { voice: v, lang: v.lang, rate: coach.rate, pitch: coach.pitch, volume });
  u.onstart = () => onState(true); u.onend = u.onerror = () => onState(false);
  synth().speak(u);
  return true;
}

// ---- during a ride ----
export class Coach {
  // settings: { who, level, voice, volume }; show(text, ms) puts a line on screen; duck(on) lowers the ride sounds
  constructor(settings, { show, duck = () => {}, units, say = speak }) {
    Object.assign(this, { settings, show, duck, units, sayAloud: say, muted: false });
    this.turn = {}; this.reset();
  }
  reset() { this.avg = null; this.offFor = 0; this.quietUntil = 15; this.saidHalf = false; this.mark = 0; }
  phrase(kind) {
    const list = coachById(this.settings.who).say()[kind];
    if (!list) return '';
    this.turn[kind] = (this.turn[kind] ?? -1) + 1;
    return list[this.turn[kind] % list.length];
  }
  // Returns true when it had something to say (so the caller shows no message of its own).
  event(kind, fact = '', ms = 4500) {
    if (LEVELS[this.settings.level] < NEEDS[kind]) return false;
    const text = [this.phrase(kind), fact].filter(Boolean).join(' ');
    if (!text) return false;
    this.show(text, ms);
    const busy = synth()?.speaking || synth()?.pending;
    if (!this.muted && !(busy && NEEDS[kind] > 1)) this.sayAloud(text, this.settings, this.duck); // small talk never queues up
    return true;
  }
  // Watches the ride itself, once a frame.
  update(x, dt) {
    if (x.mode !== 'ride' || x.paused) return;
    this.avg = this.avg == null ? x.power : this.avg + (x.power - this.avg) * Math.min(1, dt / 5);
    const target = x.targetPower, off = target > 0 ? this.avg / target - 1 : 0;
    if (target !== this.lastTarget) { this.lastTarget = target; this.quietUntil = Math.max(this.quietUntil, x.time + 15); this.offFor = 0; }
    this.offFor = Math.abs(off) > 0.1 && x.time > this.quietUntil ? this.offFor + dt : 0;
    if (this.offFor > 8) {
      this.offFor = 0; this.quietUntil = x.time + 45;
      this.event(off < 0 ? 'low' : 'high', t('You are at {watts} watts. The target is {target}.', { watts: num(this.avg), target: num(target) }));
    }
    if (!this.saidHalf && x.progress >= 0.5) {
      this.saidHalf = true;
      if (x.progress < 0.55 && x.time > 240) this.event('half', x.effortDone != null && Math.abs(x.effortDone - 0.5) > 0.1 ? t('Halfway by distance, with {pct}% of the work done.', { pct: num(x.effortDone * 100) }) : t('Halfway.'));
    }
    const step = this.units?.distance === 'mi' ? 5 * 1609.344 : 5000, n = Math.floor(x.distance / step);
    if (n > this.mark) { this.mark = n; this.event('mark', t('{dist} done.', { dist: formatString('distance', n * step, this.units) })); }
  }
  hush() { try { synth()?.cancel(); } catch { /* no voices here */ } this.duck(false); }
}
