// Voice commands with made-up input: no microphone, no sound.
// Run: node scripts/voicetest.mjs
import { COMMANDS, Listener, understand, voiceSupport, wakeWord } from '../src/game/voice.js';
let fails = 0; const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) fails++; };
const places = ['Times Square', 'Bethesda Fountain', 'Museum of the Moon', 'Metropolitan Museum of Art', 'Grand Central Terminal'].map((name) => ({ name }));
const is = (said, cmd, o = {}) => { const x = understand(said, { places, ...o }); ok((x?.cmd ?? null) === cmd, `"${said}" -> ${x?.cmd ?? 'nothing'}`); return x; };
is('Left', 'left'); is('turn right please', 'right'); is('go straight on', 'straight'); is('turn round', 'uturn'); is('U-turn', 'uturn'); is('go back', 'uturn'); is('go', 'go'); is('stop!', 'stop'); is("how long left", 'howLong'); is('how far', 'howFar'); is('end the ride', 'finish');
is('left right', null) ; is('what a lovely day', null); is('the leftovers', null); is('', null);
ok(is('take me to the Metropolitan Museum', 'take').place.name === 'Metropolitan Museum of Art', 'the right museum'); ok(is('take me to bethesda fountain', 'take').place.name === 'Bethesda Fountain', 'a place by name'); is('take me to the pub', null);
is('left', null, { awake: true }); is('Bike left', 'left', { awake: true }); is('hey bike, next camera', 'camera', { awake: true });
for (const [cmd, ways] of Object.entries(COMMANDS())) for (const w of ways.split('/')) if (understand(w, { places })?.cmd !== cmd) ok(false, `"${w.trim()}" means ${understand(w)?.cmd}, not ${cmd}`);

// every language: each phrase means its own command, also after the wake word
{
  const { readFileSync, readdirSync } = await import('node:fs');
  for (const f of readdirSync('public/locales').filter((f) => f.endsWith('.json') && f !== 'en.json')) {
    const L = JSON.parse(readFileSync('public/locales/' + f, 'utf8')); let bad = [];
    globalThis.appFont = { t: (k, p) => (L[k] || k).replace(/\{(\w+)\}/g, (m, x) => p?.[x] ?? m) };
    for (const [cmd, ways] of Object.entries(COMMANDS())) for (const w of ways.split('/')) { const x = understand(`${wakeWord()} ${w}`, { awake: true, places }); if (x?.cmd !== cmd) bad.push(`"${w.trim()}" (${cmd}) means ${x?.cmd}`); }
    if (understand(appFont.t('take me to {place}', { place: 'Times Square' }), { places })?.place?.name !== 'Times Square') bad.push('take me to a place');
    ok(!bad.length, `${f.slice(0, -5)}: every command is understood ${bad.join('; ')}`);
  }
  delete globalThis.appFont;
}

// when it listens
let clock = 1000, made = []; performance.now = () => clock;
class Fake { constructor() { made.push(this); } start() { this.live = true; this.onstart?.(); } stop() { this.live = false; this.onend?.(); } abort() { this.stop(); } }
ok(await voiceSupport() === 'none', 'no speech in this browser: says so');
globalThis.SpeechRecognition = Fake; ok(await voiceSupport() === 'online', 'a browser that cannot do it on the device');
{ const l = new Listener({ hear() {} }); ok(!(await l.open()), 'and then nothing listens without a yes'); l.update(true, false); ok(!made.length, 'not even when asked to listen all the time'); }
Fake.available = async () => 'available'; const got = [], l = new Listener({ hear: (a) => got.push(a[0]) }); await l.open(); l.update(false, false); ok(!made.length, 'silent until wanted');
l.ask(); l.update(false, false); ok(made[0]?.live && made[0].processLocally === true, 'listens after a press, on the device'); const say = (r, w) => r.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: w }], { isFinal: true })] });
say(made[0], 'left'); ok(got.join() === 'left', 'hears'); l.update(false, true); ok(!made[0].live, 'stops while the coach speaks'); clock += 400; l.update(true, false); ok(made.length === 1, 'and a moment after');
clock += 7000; l.update(false, false); ok(made.length === 1, 'and does not start again when the time is up'); l.update(true, false); ok(made.length === 2, 'all the time: starts by itself'); made[1].stop(); clock += 400; l.update(true, false); ok(made.length === 3, 'and again when the browser gives up'); made[2].onerror({ error: 'not-allowed' }); made[2].stop(); clock += 999; l.update(true, false); ok(made.length === 3, 'no microphone allowed: gives up');
console.log(fails ? `\n${fails} FAILED` : '\nALL VOICE CHECKS PASSED'); process.exit(fails ? 1 : 0);
