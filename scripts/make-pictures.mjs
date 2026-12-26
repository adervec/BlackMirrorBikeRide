// Draws the pictures of the built-in courses: public/pictures/<id>.webp for the
// tile, <id>-2 to -4 for its page. Run it after a course or the graphics change,
// with the dev server up, then look through them all:
// With --check it draws nothing and fails when a course has no up-to-date picture.
//   npx vite --port 4188 & node scripts/make-pictures.mjs http://localhost:4188/ [id ...]
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { sampleRoutes } from '../src/routes/sampleRoutes.js';

const [base, ...only] = process.argv.slice(2), dir = 'public/pictures/', list = dir + 'index.json';
const known = existsSync(list) ? JSON.parse(readFileSync(list, 'utf8')) : {};
const shapeOf = (r) => createHash('sha256').update(JSON.stringify([r.segments, r.skybox, r.landmarks || []])).digest('hex').slice(0, 12);
const files = [...sampleRoutes(), ...readdirSync('public/routes').filter((f) => f !== 'index.json').map((f) => JSON.parse(readFileSync('public/routes/' + f, 'utf8'))).map((d) => d.route || d)];
const todo = files.filter((r) => (only.length ? only.includes(r.id) : known[r.id]?.v !== shapeOf(r)));
if (base === '--check') {
  const bad = files.filter((r) => known[r.id]?.v !== shapeOf(r) || Array.from({ length: known[r.id].n }, (_, i) => `${dir}${r.id}${i ? '-' + (i + 1) : ''}.webp`).some((f) => !existsSync(f))).map((r) => r.id);
  console.log(bad.length ? 'FAIL  courses without an up-to-date picture: ' + bad.join(', ') : `PASS  all ${files.length} courses have their pictures`); process.exit(bad.length ? 1 : 0);
}
const { quietChrome } = await import('../../CoworkSyncHub/quiet.mjs'); // the hub, checked out beside this repo
mkdirSync(dir, { recursive: true });
const b = await quietChrome({ args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] });
console.log(`${todo.length} of ${files.length} courses to draw`);
// two pages at a time: more only makes them wait for the graphics card
await Promise.all([0, 1].map(async () => {
  const p = await b.newPage({ viewport: { width: 640, height: 360 } }); await p.goto(base); await p.waitForFunction(() => window.__bmbr?.state.getState().routes.length > 5);
  for (let r; (r = todo.shift());) {
    const pics = await p.evaluate(async ([id, past]) => { const { drawCourse } = await import('/src/ui/pictures.js'); return drawCourse(window.__bmbr.state.getRoute(id), { past, quality: 'high', plain: true }); }, [r.id, Object.entries(known).filter(([id]) => id !== r.id).map(([, x]) => x.sig)]);
    if (!pics?.length) { console.log('NOTHING for', r.id); continue; }
    pics.forEach((x, i) => writeFileSync(`${dir}${r.id}${i ? '-' + (i + 1) : ''}.webp`, Buffer.from(x.img.split(',')[1], 'base64')));
    known[r.id] = { v: shapeOf(r), n: pics.length, sig: pics[0].sig }; console.log(r.id, pics.map((x) => `${x.shot} ${Math.round(x.pos)} m`).join(', '));
  }
}));
await b.close();
writeFileSync(list, JSON.stringify(Object.fromEntries(Object.entries(known).sort()), null, 1) + '\n');
