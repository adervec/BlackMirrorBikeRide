// Route import / export / clone helpers. Routes live in localStorage; these let
// users move them in and out as .json files and duplicate them.

import { t } from '../i18n.js';
import { CITIES } from './city.js';

let _id = 0;
const uid = (p) => `${p}-${Date.now().toString(36)}-${(_id++).toString(36)}`;

const FILE_TAG = 'bmbr-route';

export function downloadText(filename, text, type = 'text/plain') {
  downloadBlob(filename, new Blob([text], { type }));
}
export function downloadBlob(filename, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadJSON(filename, obj) {
  downloadText(filename, JSON.stringify(obj, null, 2), 'application/json');
}

const safeName = (s) => (s || 'route').replace(/[^a-z0-9_-]+/gi, '_').toLowerCase();

export function exportRoute(route) {
  downloadJSON(`${safeName(route.name)}.bmbr.json`, { tag: FILE_TAG, version: 1, route });
}

export function exportAllRoutes(routes) {
  downloadJSON('all-routes.bmbr.json', { tag: FILE_TAG, version: 1, routes });
}

// Accepts {route}, {routes:[]}, a bare route, or a bare array. Returns routes[]
// with FRESH ids so imports never clobber existing routes.
export function parseRoutesFile(text) {
  const data = JSON.parse(text);
  let routes = [];
  if (Array.isArray(data)) routes = data;
  else if (data.routes) routes = data.routes;
  else if (data.route) routes = [data.route];
  else if (data.segments) routes = [data];
  return routes
    .filter((r) => r && Array.isArray(r.segments))
    .map(({ line, city, ...r }) => ({ ...r, ...(CITIES[city] && Array.isArray(line) && line.length > 5 && line.length % 3 === 0 && line.every(Number.isFinite) ? { line, city } : {}), id: uid('import'), name: r.name ? t('{name} (imported)', { name: r.name }) : t('Imported Route') }));
}

export function cloneRoute(route) {
  const copy = structuredClone(route);
  copy.id = uid('clone');
  copy.name = t('{name} (copy)', { name: route.name });
  delete copy.version; delete copy.course; // worked out again from its shape
  delete copy.bundled; // a clone is a local route
  return copy;
}
