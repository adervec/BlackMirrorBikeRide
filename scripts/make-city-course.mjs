// Lays set courses along a city's streets and Mirror Island's roads and writes them to public/routes/.
// Run: node scripts/make-city-course.mjs   (after make-city.py or make-island.mjs, then make-pictures.mjs)
import { readFileSync, writeFileSync } from 'node:fs';
import { decode, kindAt, lineRoute, nearest, Roam, unpack, way } from '../src/routes/city.js';
const read = (id) => decode(JSON.parse(readFileSync(`public/cities/${id}.json`, 'utf8')));
let city = read('newyork');
const node = (x, z) => city.nodes.reduce((b, n, i) => (Math.hypot(n.at[0] - x, n.at[1] - z) < Math.hypot(city.nodes[b].at[0] - x, city.nodes[b].at[1] - z) ? i : b), 0);

// Along the named streets, junction to junction: [[name, x, z of its far end]...], from a first place.
function along([x, z], steps) {
  let at = node(x, z); const legs = [];
  for (const [name, a, b] of steps) { const to = node(a, b), o = city.nodes[at].out.find((q) => q.to === to && city.edges[q.e].name === name); if (o) legs.push({ e: o.e, d: o.d }); else legs.push(...way(city, at, to, legs[legs.length - 1]?.e)); at = to; }
  return legs;
}
// Shortest streets through these places in turn, and back to the first.
function through(places) {
  const n = places.map((p) => node(...p)), legs = []; for (let i = 0; i < n.length; i++) legs.push(...way(city, n[i], n[(i + 1) % n.length], legs[legs.length - 1]?.e)); return legs;
}
const invented = () => city.id === 'mirror';
function course(id, name, legs, description) {
  const first = city.edges[legs[0].e], r = new Roam(city, { ...legs[0], at: first.len / 2 }); r._cutAfter(0); r.plan = [...legs.slice(1), legs[0]]; r.grow(0);
  for (let pos = 0; r.plan?.length && pos < 60000; pos += 50) r.grow(pos);
  const last = r.legs[legs.length], half = r.profile.points.filter((p) => p.leg === legs.length && p.at != null && p.at <= first.len / 2).pop(); if (last.e !== legs[0].e) throw new Error(name + ': went astray');
  const line = unpack(r.path(half.s), 4).map((p) => p.slice(0, 3)); line[line.length - 1] = [...line[0]];
  const parks = r.profile.points.filter((p) => p.s <= half.s && p.biomeId === 'park'), route = lineRoute({ id, name, city: city.id, line, kind: (q) => (invented() ? kindAt(city, q[0], q[1]) : [parks.some((p) => Math.hypot(p.x - q[0], p.z - q[1]) < 6) ? 'park' : 'urban', 'asphalt']), more: { description, ...(invented() ? {} : { attribution: '© OpenStreetMap contributors (ODbL), heights from USGS 3DEP' }) } });
  keep(route, half.s, legs);
}
function keep(route, metres, legs) {
  const { id, name } = route, line = unpack(route.line, 3); writeFileSync(`public/routes/${id.replace('bundled-', '')}.json`, JSON.stringify(route)); console.log(name, Math.round(metres), 'm,', legs.length, 'legs,', line.length, 'points,', route.segments.length, 'segments; names:', [...new Set(legs.map((l) => city.edges[l.e].name))].join(', '));
}
course('bundled-newyork-central-park', 'New York: Central Park Loop', along([196, 39], [['East Drive', 1384, -2303], ['West Drive', 1000, -2311], ['West Drive', -306, -123], ['West Drive', -357, -103], ['West Drive', -623, 657], ['Center Drive', -425, 880], ['', -154, 944], ['East Drive', -88, 451], ['East Drive', 192, 127], ['East Drive', 196, 39]]), 'Once round the park on its own drives, the way the locals ride it: up the east side, over Harlem Hill, and home down the west.');
course('bundled-newyork-midtown', 'New York: Midtown Lights', through([[-1250, 1818], [-641, 1640], [-409, 1682], [-550, 2336], [-1251, 2787], [-1033, 2202]]), 'A lap of the towers: Times Square, Rockefeller Center, Saint Patrick’s, Grand Central, the Empire State Building and Bryant Park.');

// Mirror Island. By place: the junctions in turn, along the roads that join them.
city = read('mirror'); const at = (name) => { const p = city.places.find((q) => q.key === name); return [p.x, p.z]; }, G = at('Grand Station'), T = at('Glass Tunnel'), F = at('World’s Fair');
course('bundled-mirror-seaside', 'Mirror Island: Seaside and Glass', through([[60, 1720], T, F, G]), 'A flat lap by the sea: down to the promenade, under the bay in a tunnel of glass, up through the world’s fair and home along the bay.');
course('bundled-mirror-country', 'Mirror Island: Vineyards and Wheels', through([G, at('Lavender Hill'), at('Clockwork Works'), [-900, -420]]), 'Rolling country: vines, lavender and sunflowers, the great wheels of the works, then orchards all the way back.');
{ // the climb on its own: from the station to the observatory, one way
  const legs = through([G, at('Observatory')]).slice(0, 4), r = new Roam(city, { ...legs[0], at: 20 }); r._cutAfter(0); r.plan = legs.slice(1); r.grow(0); for (let pos = 0; r.plan?.length && pos < 60000; pos += 50) r.grow(pos);
  const end = r.profile.points[r.legs[legs.length - 1].end].s - 5, line = unpack(r.path(end), 4).map((p) => p.slice(0, 3));
  keep(lineRoute({ id: 'bundled-mirror-climb', name: 'Mirror Island: The Long Climb', city: 'mirror', line, kind: (q) => kindAt(city, q[0], q[1]), more: { course: 'oneway', description: 'Nine kilometres at six percent, with hairpins, a train in a cave and a waterfall on the way to the observatory in the snow.' } }), end, legs);
}
course('bundled-mirror-tour', 'Mirror Island: Over the Top', through([G, at('Observatory'), [3120, -260], F]), 'The big one: up the long climb, over the bridge in the sky, down to the east shore and home past the fair.');
const index = JSON.parse(readFileSync('public/routes/index.json', 'utf8')); for (const f of ['newyork-central-park.json', 'newyork-midtown.json', 'mirror-seaside.json', 'mirror-country.json', 'mirror-climb.json', 'mirror-tour.json']) if (!index.routes.includes(f)) index.routes.push(f);
writeFileSync('public/routes/index.json', JSON.stringify(index, null, 2) + '\n');
