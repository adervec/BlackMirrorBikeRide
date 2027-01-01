// See sewing.js. Gets { id, rider }, gives back the sewn clothes, body and head.
import { loadBody } from './body.js';
import { person, sew } from './human.js';
import { resolveRiderBody } from '../profile/customize.js';
import { pack } from './sewing.js';

self.onmessage = async ({ data: { id, rider } }) => {
  try { await loadBody(); const { data, give } = pack(sew(person(rider, resolveRiderBody(rider)), rider)); self.postMessage({ id, ...data }, [...new Set(give)]); } catch (e) { console.warn('Sewing:', e.message); self.postMessage({ id }); }
};
