// Photo mode: stop a replay and take a picture of it from any side, then choose
// a frame, save it, share it, or make it the ride's or the course's picture.
import { el, div, btn, tiles, select, sheet, toast } from './dom.js';
import { getState } from '../state.js';
import { allSkyboxOptions, resolveSkybox } from '../routes/skyboxes.js';
import { still, compose, pictureUrl } from '../world/photo.js';
import { useAsRidePicture, useAsCoursePicture } from './pictures.js';
import { downloadBlob } from '../routes/io.js';
import { formatString, formatTime } from '../game/units.js';
import { t, fmtDate, isoDay } from '../i18n.js';

// width and height of the finished picture
const SHAPES = { wide: [1920, 1080], square: [1440, 1440], upright: [1080, 1350] };
const DEG = 180 / Math.PI;

// The poster's lettering, from the house's own fonts. Georgia stands in for it offline.
let poster = null;
const posterFont = () => (poster ||= new FontFace('Fraunces', 'url(https://adervec.github.io/fonts/fraunces-latin-opsz-normal.woff2)', { weight: '100 900' }).load().then((f) => document.fonts.add(f), () => { poster = null; }));

// at: { world, session, act, route, root }. Returns { close }.
export function openPhotoMode({ world, session, act, route, root }, onClose) {
  const s = getState(), sky0 = world.view.skyboxDef, wasPaused = session.paused; session.pause();
  const cam = { yaw: 0.6, up: 1.4, away: 7, lift: -0.1, tilt: 0, fov: 45 }; world.rig.free = cam; world.rig._cut = true;
  let shape = 'wide';

  const view = div({ class: 'photo-view' }), box = div({ class: 'photo-box' }), sliders = {};
  const fit = () => { const [w, h2] = SHAPES[shape], W = view.clientWidth, H = view.clientHeight, k = Math.min((W * 0.94) / w, (H * 0.94) / h2); box.style.width = `${w * k}px`; box.style.height = `${h2 * k}px`; };
  const slider = (key, label, min, max, step) => { const i = el('input', { type: 'range', min, max, step, value: cam[key], oninput: () => { cam[key] = +i.value; } }); sliders[key] = i; return el('label', { class: 'pc-row' }, [el('span', {}, label), i]); };
  const show = () => { for (const [k, i] of Object.entries(sliders)) i.value = cam[k]; };

  // Drag to go round the rider; two fingers or the wheel to come closer.
  const held = new Map(), spread = () => { const [a, b] = [...held.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); }, closer = (k) => { cam.away = Math.max(1.5, Math.min(30, cam.away * k)); show(); };
  view.addEventListener('pointerdown', (e) => { held.set(e.pointerId, [e.clientX, e.clientY]); view.setPointerCapture(e.pointerId); });
  view.addEventListener('pointermove', (e) => {
    const from = held.get(e.pointerId); if (!from) return; const apart = held.size === 2 ? spread() : 0; held.set(e.pointerId, [e.clientX, e.clientY]);
    if (held.size === 2) return closer(apart / Math.max(1, spread()));
    cam.yaw = ((cam.yaw + (e.clientX - from[0]) * 0.008 + 3 * Math.PI) % (2 * Math.PI)) - Math.PI; cam.up = Math.max(0.3, Math.min(20, cam.up + (e.clientY - from[1]) * 0.004 * cam.away)); show();
  });
  for (const n of ['pointerup', 'pointercancel']) view.addEventListener(n, (e) => held.delete(e.pointerId));
  view.addEventListener('wheel', (e) => { e.preventDefault(); closer(Math.exp(e.deltaY * 0.001)); }, { passive: false });

  const step = (dt) => { session.replayTo(session.replayTime + dt); }, marks = act.photos || [];
  const nextMark = () => { const m = marks.find((x) => x > session.replayTime + 0.5) ?? marks[0]; session.replayTo(m); };
  // Another sky means building the world again, which takes a moment.
  const setSky = (id) => { const work = new Promise((ok) => setTimeout(() => { world.build(world.profile, world.route, { ...world.view, skyboxDef: id ? resolveSkybox(id, s.customSkyboxes) : sky0 }); world.resize(); ok(); }, 60)); return globalThis.appFont?.busy?.(work, t('Changing the sky')) ?? work; };

  const panel = div({ class: 'photo-panel' }, [
    div({ class: 'row' }, [btn(t('Take picture'), () => take()), btn(t('Back to the replay'), () => close(), 'btn ghost')]),
    div({ class: 'photo-sliders' }, [
      slider('yaw', t('Turn'), -Math.PI, Math.PI, 0.01), slider('up', t('Height'), 0.3, 20, 0.05), slider('away', t('Distance'), 1.5, 30, 0.1),
      slider('fov', t('Width of view'), 15, 95, 1), slider('lift', t('Look up or down'), -3, 6, 0.05), slider('tilt', t('Tilt'), -0.5, 0.5, 0.01)
    ]),
    div({ class: 'row' }, [btn(t('Back half a second'), () => step(-0.5), 'btn small ghost'), btn(t('On half a second'), () => step(0.5), 'btn small ghost'), marks.length ? btn(t('Next moment you marked'), nextMark, 'btn small ghost') : null]),
    tiles([{ value: 'wide', label: t('Wide') }, { value: 'square', label: t('Square') }, { value: 'upright', label: t('Upright') }], shape, (v) => { shape = v; fit(); }),
    el('label', { class: 'pc-row' }, [el('span', {}, t('Sky')), select([{ value: '', label: t('As it was') }, ...allSkyboxOptions(s.customSkyboxes).map((o) => ({ value: o.id, label: o.label }))], '', setSky)])
  ]);

  // The picture shows exactly what is in the box, whatever the shape of the screen.
  function take() {
    const [w, h2] = SHAPES[shape], share = box.clientHeight / view.clientHeight, fov = 2 * Math.atan(Math.tan(cam.fov / 2 / DEG) * share) * DEG;
    const { canvas, info } = still(world, { pos: session.pos, dir: session.dir, speed: session.speed, free: { ...cam, fov } }, w, h2);
    finish(canvas, { x: (info.x + 1) / 2, y: 1 - ((info.top + info.bottom) / 2 + 1) / 2 });
  }

  function finish(raw, focus) {
    const u = s.settings.units, o = { frame: '', blur: 0, stats: false }, img = el('img', { class: 'photo-result', alt: t('Your picture') }); let out = raw;
    const draw = async () => {
      if (o.frame === 'poster') await posterFont();
      out = compose(raw, { ...o, focus, title: route.name, sub: `${fmtDate(act.date)}, ${formatString('distance', act.distanceM, u)}`, stats: o.stats ? [formatString('speed', session.curSpeed, u), formatString('power', session.curPower, u), session.curHR ? formatString('heartRate', session.curHR, u) : null, formatTime(session.replayTime)].filter(Boolean) : [] });
      img.src = pictureUrl(out, 0.9);
    };
    const file = () => new Promise((ok) => out.toBlob(ok, 'image/jpeg', 0.93)), name = `bike-ride-${isoDay(new Date(act.date))}.jpg`;
    const share = async () => { const f = new File([await file()], name, { type: 'image/jpeg' }); try { await navigator.share({ files: [f] }); } catch (e) { if (e.name !== 'AbortError') toast(t('Sharing did not work. Save it instead.')); } };
    const canShare = !!navigator.canShare?.({ files: [new File([], name, { type: 'image/jpeg' })] });
    draw();
    sheet(t('Your picture'), [
      { label: t('Save'), hint: t('To this device'), onClick: async () => downloadBlob(name, await file()) },
      canShare ? { label: t('Share'), onClick: share } : null,
      { label: t('Use as this ride’s picture'), hint: t('In History and on the main screen'), onClick: async () => { await useAsRidePicture(act, raw); toast(t('This ride has a new picture')); } },
      { label: t('Use as the course’s picture'), hint: t('When you choose a route'), onClick: async () => { await useAsCoursePicture(route, raw); toast(t('This course has a new picture')); } }
    ], div({ class: 'race-setup' }, [
      img,
      div({ class: 'field' }, [el('label', {}, t('Frame')), tiles([{ value: '', label: t('None') }, { value: 'border', label: t('Border') }, { value: 'poster', label: t('Poster'), hint: t('With the course and the date') }], '', (v) => { o.frame = v; draw(); })]),
      div({ class: 'field' }, [el('label', {}, t('Background')), tiles([{ value: 0, label: t('Sharp') }, { value: 0.5, label: t('Soft') }, { value: 1, label: t('Softer') }], 0, (v) => { o.blur = v; draw(); })]),
      div({ class: 'field' }, [el('label', {}, t('Your numbers')), tiles([{ value: false, label: t('Hidden') }, { value: true, label: t('Shown') }], false, (v) => { o.stats = v; draw(); })])
    ]));
  }

  function close() {
    removeEventListener('resize', fit); view.remove(); panel.remove(); root.classList.remove('photographing'); world.resize();
    world.rig.free = null; world.rig._cut = true;
    if (world.view.skyboxDef !== sky0) setSky('');
    if (!wasPaused) session.resume(); onClose();
  }
  view.append(box); root.append(view, panel); root.classList.add('photographing'); world.resize(); addEventListener('resize', fit); fit();
  return { close, take };
}
