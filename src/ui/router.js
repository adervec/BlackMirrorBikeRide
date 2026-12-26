// Minimal screen router. Each screen is a function (ctx) => HTMLElement, where
// ctx = { router, params, onCleanup(fn), onBack(fn) }. Cleanup fires when
// leaving a screen (the ride screen tears down its 3D session there).
//
// Every screen but a ride has an address (#/history?unit=week&from=2026-12-21),
// so back, reload and links work. A ride has none: reloading must not start
// another. Back closes what is open first; then the screen may keep the reader
// (onBack returning true, as in the middle of a ride); then it goes back.

// Only plain values make it into the address; `span` is spelled out.
export function toHash(name, params = {}) {
  const { span, ...rest } = params, q = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...rest, ...(span || {}) })) if (typeof v === 'string' || typeof v === 'number') q.set(k, v);
  return `#/${name}${[...q].length ? '?' + q : ''}`;
}
export function fromHash(hash) {
  const [, name = '', query = ''] = /^#\/([\w-]*)(?:\?(.*))?$/.exec(hash || '') || [];
  const { unit, from, ...params } = Object.fromEntries(new URLSearchParams(query));
  if (['day', 'week'].includes(unit) && /^\d{4}-\d{2}-\d{2}$/.test(from) && Number.isFinite(Date.parse(from))) params.span = { unit, from };
  return { name, params };
}

export class Router {
  constructor(root) {
    this.root = root;
    this.routes = {};
    this._cleanup = null;
    this.current = null;
    globalThis.addEventListener?.('popstate', () => this._popped());
  }

  register(name, fn) { this.routes[name] = fn; return this; }

  go(name, params = {}) {
    if (!this.routes[name]) { console.error('Unknown screen', name); return; }
    // drawn again, or a ride left behind: take that place instead of adding one
    const inside = params.group && params.group !== this.params?.group; // a settings group is a step further in
    const replace = !this.current || (name === this.current && !inside) || this.current === 'ride';
    const from = replace ? history.state?.from : this.current;
    history[replace ? 'replaceState' : 'pushState']({ from }, '', name === 'ride' ? '#/ride' : toHash(name, params));
    this._show(name, params);
  }

  // The back button in the title bar: the real way back when it leads there.
  back(to) { if (history.state?.from === to) history.back(); else this.go(to); }

  _popped() {
    const open = [...document.querySelectorAll('dialog[open]')].pop();
    if (open || this._onBack?.()) {
      history.pushState({ from: history.state && fromHash(location.hash).name }, '', this._hash);
      open?.close();
      return;
    }
    const { name, params } = fromHash(location.hash);
    this._show(this.routes[name] && name !== 'ride' ? name : 'menu', params);
  }

  _show(name, params) {
    if (this._cleanup) { try { this._cleanup(); } catch (e) { console.warn(e); } this._cleanup = null; }
    this._onBack = null; this._hash = location.hash;
    this.root.innerHTML = '';
    this.current = name; this.params = params;
    const ctx = { router: this, params, onCleanup: (fn) => { this._cleanup = fn; }, onBack: (fn) => { this._onBack = fn; } };
    const elem = this.routes[name](ctx);
    if (elem && this.current === name && this.params === params) this.root.appendChild(elem); // unless that screen sent the reader on
  }
}
