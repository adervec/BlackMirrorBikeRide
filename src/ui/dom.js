// Tiny DOM helper so screens stay declarative without a framework.
import { t } from '../i18n.js';

export function el(tag, props = {}, children = []) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null) continue;
    if (k === 'class') e.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
    else if (k === 'html') e.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'value') e.value = v;
    else if (k === 'checked' || k === 'selected' || k === 'disabled' || k === 'multiple') { if (v) e.setAttribute(k, ''); e[k] = !!v; }
    else e.setAttribute(k, v);
  }
  for (const c of [].concat(children)) {
    if (c == null || c === false) continue;
    e.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return e;
}

export const div = (p, c) => el('div', p, c);
export const span = (p, c) => el('span', p, c);
export const h = (level, text, p = {}) => el('h' + level, p, text);
export const btn = (text, onClick, cls = 'btn') => el('button', { class: cls, onclick: onClick }, text);

export function field(labelText, control) {
  return div({ class: 'field' }, [el('label', {}, labelText), control]);
}

export function select(options, value, onChange) {
  const s = el('select', { 'data-tiles': '', onchange: (e) => onChange(e.target.value) },
    options.map((o) => el('option', { value: o.value, selected: o.value === value }, o.label)));
  s.value = value;
  return s;
}

export function numberInput(value, onChange, { step = 'any', min, max } = {}) {
  return el('input', {
    type: 'number', value, step, min, max,
    oninput: (e) => onChange(parseFloat(e.target.value))
  });
}

export function textInput(value, onChange, placeholder = '') {
  return el('input', { type: 'text', value, placeholder, oninput: (e) => onChange(e.target.value) });
}

export function colorInput(value, onChange) {
  return el('input', { type: 'color', value, oninput: (e) => onChange(e.target.value) });
}

// A labelled on/off switch.
export function checkbox(labelText, checked, onChange) {
  return div({ class: 'row' }, [
    el('input', { type: 'checkbox', checked, onchange: (e) => onChange(e.target.checked) }),
    el('span', {}, labelText)
  ]);
}

// A scannable data table. `cols` is [{ label, align?, cell(row) }]; anything a
// cell returns (node, string, number) is placed as-is. Wrapped in a scroller so
// a wide table never forces the page itself to scroll sideways on a phone.
//
// A column with `sort(row)` (a number or a string) gets a heading that sorts:
// click for the first order, again to reverse. Rows with nothing to sort on
// (null) always go last. `sort` = { by, desc } is where it starts; null keeps
// the rows as given. onSort(sort) lets the caller remember the choice.
// `page` rows show at first, with a button for more.
export function sortRows(cols, rows, sort) {
  const c = sort && cols.find((x) => x.id === sort.by && x.sort);
  if (!c) return rows;
  const words = new Intl.Collator(globalThis.appFont?.lang?.() || undefined, { numeric: true, sensitivity: 'base' });
  const none = (v) => v == null || v === '' || Number.isNaN(v);
  return rows.map((r) => [c.sort(r), r]).sort(([a], [b]) => {
    if (none(a) || none(b)) return none(a) - none(b);
    return (typeof a === 'string' ? words.compare(a, b) : a - b) * (sort.desc ? -1 : 1);
  }).map(([, r]) => r);
}
export function table(cols, rows, { empty, sort = null, onSort, page = Infinity } = {}) {
  if (!rows.length) return div({ class: 'empty' }, empty ?? t('Nothing here yet.'));
  const cls = (c) => (c.align === 'right' ? 'num' : null);
  const heads = cols.map((c) => {
    if (!c.sort) return el('th', { class: cls(c) }, c.label);
    const arrow = el('span', { class: 'sort-arrow', 'aria-hidden': 'true' });
    return el('th', { class: cls(c) }, el('button', { class: 'th-sort', onclick: () => {
      sort = { by: c.id, desc: sort?.by === c.id ? !sort.desc : !!c.desc };
      onSort?.(sort); fill();
    } }, [el('span', {}, c.label), arrow]));
  });
  const body = el('tbody');
  const fill = () => {
    cols.forEach((c, i) => {
      if (!c.sort) return;
      const on = sort?.by === c.id;
      heads[i].setAttribute('aria-sort', on ? (sort.desc ? 'descending' : 'ascending') : 'none');
      heads[i].querySelector('.sort-arrow').textContent = on ? (sort.desc ? '▼' : '▲') : '';
    });
    body.replaceChildren(...sortRows(cols, rows, sort).slice(0, page).map((r) => el('tr', { class: r._rowClass || null },
      cols.map((c) => el('td', { class: cls(c), 'data-label': c.label || null }, c.cell(r))))));
  };
  fill();
  const more = rows.length > page ? btn(t('Show more ({n} left)', { n: rows.length - page }), () => {
    page += 100; fill();
    if (page >= rows.length) more.remove(); else more.textContent = t('Show more ({n} left)', { n: rows.length - page });
  }, 'btn ghost table-more') : null;
  return div({ class: 'table-wrap' }, [
    el('table', { class: 'data-table' }, [el('thead', {}, [el('tr', {}, heads)]), body]), more
  ].filter(Boolean));
}

// A list of named actions that slides up. items: [{ label, hint, onClick, danger }].
export function sheet(title, items, extra = null) {
  const d = el('dialog', { class: 'sheet', onclick: (e) => { if (e.target === d) d.close(); }, onclose: () => d.remove() }, [
    h(2, title),
    div({ class: 'sheet-items' }, items.filter(Boolean).map((it) =>
      el('button', { class: 'sheet-item' + (it.danger ? ' danger' : ''), disabled: !!it.disabled, onclick: () => { d.close(); it.onClick(); } },
        [el('strong', {}, it.label), it.hint ? el('span', {}, it.hint) : null]))),
    extra,
    btn(t('Close'), () => d.close(), 'btn ghost')
  ]);
  document.body.append(d);
  d.showModal();
  return d;
}

// Ask for a name; done(name) only when there is one.
export function askName(title, value, done) {
  const input = el('input', { type: 'text', value, maxlength: 60, enterkeyhint: 'done', 'aria-label': title }), ok = (e) => { e?.preventDefault(); const v = input.value.trim(); if (!v) return; d.close(); done(v); };
  const d = el('dialog', { class: 'sheet', onclose: () => d.remove() }, [h(2, title), el('form', { onsubmit: ok }, [input]), div({ class: 'row' }, [btn(t('Save'), ok), btn(t('Cancel'), () => d.close(), 'btn ghost')])]);
  document.body.append(d); d.showModal(); input.select();
}

// A row of tiles to choose from. value: one id, or an array when `max` is set
// (up to that many, in the order picked).
export function tiles(options, value, onChange, { max = 0 } = {}) {
  let v = max ? [...value] : value;
  const root = div({ class: 'pick-tiles', role: max ? 'group' : 'radiogroup' });
  const draw = () => root.replaceChildren(...options.map((o) => {
    const on = max ? v.includes(o.value) : v === o.value;
    return el('button', { type: 'button', class: 'pick-tile' + (on ? ' on' : ''), 'aria-pressed': String(on), onclick: () => {
      if (!max) v = o.value;
      else if (on) v = v.filter((x) => x !== o.value);
      else v = [...v, o.value].slice(-max);
      onChange(v); draw();
    } }, [el('strong', {}, [o.mark ? el('span', { class: 'pick-mark', style: { background: o.mark } }, o.letter || '') : null, o.label]), o.hint ? el('span', {}, o.hint) : null]);
  }));
  draw();
  return root;
}

// Standard screen scaffold with a title bar + back button.
export function screen(title, ctx, bodyChildren, { backTo = 'menu' } = {}) {
  const root = div({ class: 'screen' });
  const bar = div({ class: 'topbar' }, [
    backTo ? btn(t('‹ Back'), () => ctx.router.back(backTo), 'btn ghost back') : null,
    h(1, title, { class: 'screen-title' }),
    // house standard: the signed-in Google picture on every screen's title bar (font.js <app-account>)
    document.createElement('app-account')
  ]);
  root.append(bar, div({ class: 'screen-body' }, bodyChildren));
  return root;
}

// A transient notice at the bottom of the page (survives screen changes).
// action: { label, onClick }, for example Undo
export function toast(text, ms = 6000, action = null) {
  document.querySelectorAll('.toast').forEach((x) => x.remove());
  const note = div({ class: 'toast', role: 'status' }, [text, action ? btn(action.label, () => { note.remove(); action.onClick(); }, 'btn small') : null]);
  document.body.appendChild(note);
  setTimeout(() => note.remove(), ms);
  return note;
}
