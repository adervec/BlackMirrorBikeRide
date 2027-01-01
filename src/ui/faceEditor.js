// The face editor in the garage: part by part, with a randomizer for the whole
// face or one part, six faces to pick from, and Undo. What can be chosen is
// listed in profile/face.js.
import { div, h, el, btn, field, tiles } from './dom.js';
import { FACE_PARTS, SWATCHES, defaultFace, faceValue, randomFace, tuneOf } from '../profile/face.js';
import { t } from '../i18n.js';

// rider: changed in place. show(): bring the face into view. redraw(): show the change. save(): keep it.
export function faceEditor({ rider, preview, show, redraw, save }) {
  let part = 'head', wait = 0, dragging = false;
  const past = [], controls = div({ class: 'face-part' }), six = div({ class: 'face-six' }), undoBtn = btn(t('Undo'), undo, 'btn ghost');
  const beards = () => ({ a: 0.45, mid: 0.2, b: 0 }[rider.body.figure] ?? 0.45);
  const keep = () => { past.push(JSON.stringify(rider.face)); if (past.length > 50) past.shift(); undoBtn.disabled = false; };
  const soon = () => { wait ||= requestAnimationFrame(() => { wait = 0; redraw(); }); };
  const wear = (face) => { show(); keep(); rider.face = face; save(); redraw(); draw(); };
  const set = (key, v, final = true) => { show(); if (!dragging) keep(); dragging = !final; rider.face = { ...rider.face, [key]: v }; if (final) save(); soon(); };
  function undo() { if (!past.length) return; rider.face = JSON.parse(past.pop()); undoBtn.disabled = !past.length; save(); show(); redraw(); draw(); }
  undoBtn.disabled = true;

  function offer(how) { // six faces, drawn one after another
    show(); const faces = Array.from({ length: 6 }, () => randomFace(rider.face, { how, beards: beards() }));
    const cells = faces.map((f, i) => el('button', { type: 'button', class: 'face-pick', 'aria-label': t('Face {n}', { n: i + 1 }), onclick: () => wear(f) }));
    six.replaceChildren(...cells); requestAnimationFrame(() => preview()?.portraits(faces, (cv, i) => cells[i].append(cv)).catch((e) => console.warn(e.message)));
  }

  const colours = ([key, label, list]) => {
    const now = faceValue(rider.face, key), own = el('input', { type: 'color', value: now, 'aria-label': t(label), oninput: (e) => set(key, e.target.value, false), onchange: (e) => { set(key, e.target.value); mark(e.target.value); } });
    const dots = SWATCHES[list].map((c) => el('button', { type: 'button', class: 'swatch', style: { background: c }, 'aria-label': `${t(label)} ${c}`, onclick: () => { set(key, c); own.value = c; mark(c); } }));
    const mark = (v) => dots.forEach((d, i) => { const on = SWATCHES[list][i] === v; d.classList.toggle('on', on); d.setAttribute('aria-pressed', String(on)); });
    mark(now); return field(t(label), div({ class: 'swatches' }, [...dots, own]));
  };
  const slider = ([key, label, up]) => {
    const put = (final) => (e) => set('tune', { ...rider.face.tune, [key]: Number(e.target.value) }, final);
    return el('label', { class: 'face-slider' }, [el('span', {}, t(label)), el('input', { type: 'range', min: up ? 0 : -1, max: 1, step: 0.05, value: tuneOf(rider.face)[key], oninput: put(false), onchange: put(true) })]);
  };

  function draw() {
    const p = FACE_PARTS.find((x) => x.id === part), plain = defaultFace();
    controls.replaceChildren(
      div({ class: 'row' }, [
        btn(t('Surprise me with this part'), () => wear(randomFace(rider.face, { part, beards: beards() })), 'btn'),
        btn(t('Reset this part'), () => { const f = { ...rider.face, tune: { ...rider.face.tune } }; for (const [k] of [...p.picks, ...p.colors, ...(p.more || [])]) { if (k in plain) f[k] = plain[k]; else delete f[k]; } for (const [k] of p.sliders) delete f.tune[k]; wear(f); }, 'btn ghost')
      ]),
      ...p.picks.map(([key, label, choices]) => field(t(label), tiles(Object.entries(choices).map(([value, c]) => ({ value, label: t(c.label) })), faceValue(rider.face, key), (v) => set(key, v)))),
      ...p.colors.map(colours),
      ...p.sliders.map(slider),
      ...(p.more || []).map(colours)
    );
  }
  draw();

  const parts = tiles(FACE_PARTS.map((p) => ({ value: p.id, label: t(p.label) })), part, (v) => { part = v; show(); draw(); });
  return div({ class: 'card face-editor' }, [
    h(3, t('Face')),
    div({ class: 'face-dice' }, [
      btn(t('Random face'), () => wear(randomFace(rider.face, { beards: beards() })), 'btn'),
      btn(t('Small change'), () => wear(randomFace(rider.face, { how: 'nudge' })), 'btn ghost'),
      btn(t('Something wild'), () => wear(randomFace(rider.face, { how: 'wild', beards: 0.5 })), 'btn ghost'),
      btn(t('Six to choose from'), () => offer('face'), 'btn ghost'),
      btn(t('Six like this one'), () => offer('nudge'), 'btn ghost'),
      undoBtn
    ]),
    six, parts, controls
  ]);
}
