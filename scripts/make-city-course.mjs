// Lays set courses along the cities' streets and Mirror Island's roads and writes them to public/routes/.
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
  const n = places.map((p) => node(...p)), legs = []; for (let i = 0; i < n.length; i++) {
    let on = way(city, n[i], n[(i + 1) % n.length], legs[legs.length - 1]?.e);
    if (!on) { const o = city.nodes[n[i]].out.find((q) => q.to === n[i]); legs.push({ e: o.e, d: o.d }); on = way(city, n[i], n[(i + 1) % n.length]); } // the only way back is round a loop
    legs.push(...on);
  }
  while (legs.length > 2 && legs[0].e === legs.at(-1).e && legs[0].d !== legs.at(-1).d) { legs.shift(); legs.pop(); } return legs; // not out and back over the same street at the start
}
const invented = () => city.made, written = [], there = (...l) => l.map(([lat, lon]) => [(lon - city.raw.lon) * 111320 * Math.cos((city.raw.lat * Math.PI) / 180), (lat - city.raw.lat) * -111132]);
function course(id, name, legs, description) {
  const first = city.edges[legs[0].e], r = new Roam(city, { ...legs[0], at: first.len / 2 }); r._cutAfter(0); r.plan = [...legs.slice(1), legs[0]]; r.grow(0);
  for (let pos = 0; r.plan?.length && pos < 60000; pos += 50) r.grow(pos);
  const last = r.legs[legs.length], half = r.profile.points.filter((p) => p.leg === legs.length && p.at != null && p.at <= first.len / 2).pop(); if (last.e !== legs[0].e) throw new Error(name + ': went astray');
  const line = unpack(r.path(half.s), 4).map((p) => p.slice(0, 3)); line[line.length - 1] = [...line[0]];
  const parks = r.profile.points.filter((p) => p.s <= half.s && p.biomeId === 'park'), route = lineRoute({ id, name, city: city.id, line, kind: (q) => (invented() ? kindAt(city, q[0], q[1]) : [parks.some((p) => Math.hypot(p.x - q[0], p.z - q[1]) < 6) ? 'park' : 'urban', 'asphalt']), more: { description, ...(invented() ? {} : { attribution: city.credit }) } });
  keep(route, half.s, legs);
}
function keep(route, metres, legs) {
  const { id, name } = route, line = unpack(route.line, 3); written.push(id.replace('bundled-', '') + '.json'); writeFileSync(`public/routes/${id.replace('bundled-', '')}.json`, JSON.stringify(route)); console.log(name, Math.round(metres), 'm,', legs.length, 'legs,', line.length, 'points,', route.segments.length, 'segments; names:', [...new Set(legs.map((l) => city.edges[l.e].name))].join(', '));
}
course('bundled-newyork-central-park', 'New York: Central Park Loop', along([196, 39], [['East Drive', 1384, -2303], ['West Drive', 1000, -2311], ['West Drive', -306, -123], ['West Drive', -357, -103], ['West Drive', -623, 657], ['Center Drive', -425, 880], ['', -154, 944], ['East Drive', -88, 451], ['East Drive', 192, 127], ['East Drive', 196, 39]]), 'Once round the park on its own drives, the way the locals ride it: up the east side, over Harlem Hill, and home down the west.');
course('bundled-newyork-midtown', 'New York: Midtown Lights', through([[-1250, 1818], [-641, 1640], [-409, 1682], [-550, 2336], [-1251, 2787], [-1033, 2202]]), 'A lap of the towers: Times Square, Rockefeller Center, Saint Patrick’s, Grand Central, the Empire State Building and Bryant Park.');

city = read('paris');
course('bundled-paris-champs', 'Paris: Champs-Élysées and the Seine', through(there([48.8738, 2.2945], [48.8655, 2.3212], [48.8600, 2.3390], [48.8530, 2.3470], [48.8583, 2.3300], [48.8612, 2.3130], [48.8583, 2.2925], [48.8640, 2.2920])), 'Down the great avenue from the Arc de Triomphe, along the river past the Louvre to Notre-Dame, and back by the Eiffel Tower.');
course('bundled-paris-montmartre', 'Paris: Up to Montmartre', through(there([48.8841, 2.3323], [48.8868, 2.3345], [48.8870, 2.3410], [48.8850, 2.3445], [48.8823, 2.3400], [48.8755, 2.3390], [48.8765, 2.3300])), 'A short lap with a climb in it: from the Moulin Rouge up the winding Rue Lepic to the white church, and down through the village.');
course('bundled-paris-longchamp', 'Paris: Longchamp Laps', through(there([48.8515, 2.2371], [48.8528, 2.2264], [48.8616, 2.2291], [48.8639, 2.2333], [48.8640, 2.2361])), 'Round the racecourse in the woods, where the cyclists of Paris have gone to ride laps for generations.');
city = read('sanfrancisco');
course('bundled-sanfrancisco-gate', 'San Francisco: Over the Golden Gate', through(there([37.7955, -122.3945], [37.8075, -122.4130], [37.8050, -122.4300], [37.8045, -122.4560], [37.8317, -122.4800], [37.8015, -122.4480], [37.7990, -122.4240])), 'From the Ferry Building along the water, up to the bridge, round the viewpoint on the far side, and home over the hills.');
course('bundled-sanfrancisco-hills', 'San Francisco: The Steep Ones', through(there([37.8020, -122.4187], [37.8027, -122.4080], [37.7935, -122.4060], [37.7920, -122.4150], [37.7945, -122.4290], [37.8005, -122.4250])), 'Russian Hill, Telegraph Hill, Nob Hill and Pacific Heights in one lap. Some of these streets are steeper than most mountain passes.');
course('bundled-sanfrancisco-twin-peaks', 'San Francisco: Twin Peaks', through(there([37.7755, -122.4183], [37.7665, -122.4300], [37.7615, -122.4395], [37.7530, -122.4472], [37.7600, -122.4440], [37.7760, -122.4330])), 'Out along Market Street and up to the top of the city, then home past the Painted Ladies.');
city = read('amsterdam');
course('bundled-amsterdam-canals', 'Amsterdam: The Canal Ring', through(there([52.3745, 4.8840], [52.3650, 4.8850], [52.3630, 4.8960], [52.3636, 4.9030], [52.3720, 4.9050], [52.3780, 4.8990], [52.3790, 4.8890])), 'A flat lap of the old canals, over dozens of little bridges, past the Westerkerk, the Magere Brug and the station.');
city = read('tokyo');
course('bundled-tokyo-palace', 'Tokyo: Round the Palace', through(there([35.6810, 139.7610], [35.6870, 139.7600], [35.6915, 139.7530], [35.6895, 139.7440], [35.6800, 139.7445], [35.6760, 139.7530])), 'The lap everybody in Tokyo knows: once round the moats of the Imperial Palace.');
course('bundled-tokyo-ginza', 'Tokyo: Ginza to the Tower', through(there([35.6810, 139.7680], [35.6715, 139.7650], [35.6650, 139.7590], [35.6590, 139.7440], [35.6680, 139.7500], [35.6750, 139.7590])), 'Through the shopping streets of Ginza, under the expressways to Tokyo Tower, and back past the park.');

// The real islands: from one place to another, one way. until: stop at the highest point.
function oneway(id, name, places, description, until = false) {
  const spot = (k) => { const p = city.places.find((q) => q.key === k); return node(p.x, p.z); }, n = places.map(spot), legs = [];
  for (let i = 1; i < n.length; i++) legs.push(...way(city, n[i - 1], n[i], legs.at(-1)?.e)); const r = new Roam(city, { ...legs[0], at: 15 }); r._cutAfter(0); r.plan = legs.slice(1); r.grow(0); for (let pos = 0; r.plan?.length && pos < 90000; pos += 50) r.grow(pos);
  const P = r.profile.points.slice(0, r.legs[legs.length - 1].end + 1), end = until ? P.reduce((a, b) => (b.y > a.y ? b : a)).s : P.at(-1).s - 5, line = unpack(r.path(end), 4).map((p) => p.slice(0, 3));
  keep(lineRoute({ id, name, city: city.id, line, kind: (q) => kindAt(city, q[0], q[1]), more: { course: 'oneway', description, attribution: city.credit } }), end, legs);
}
city = read('mallorca');
oneway('bundled-mallorca-calobra', 'Mallorca: Sa Calobra', ['Sa Calobra', 'Lluc'], 'The climb every cyclist on the island talks about: from the cove to the pass in ten kilometres, through 26 hairpins and under its own road.', true);
oneway('bundled-mallorca-formentor', 'Mallorca: Cap de Formentor', ['Port de Pollença', 'Mirador Es Colomer', 'Far de Formentor'], 'Out along the cliffs to the lighthouse at the end of the island, up and down all the way.');
oneway('bundled-mallorca-mountains', 'Mallorca: Over the Mountains to the Sea', ['Pollença', 'Lluc', 'Sa Calobra'], 'From Pollença up to the monastery at Lluc, over the pass, and down the hairpins to the water.');
city = read('lofoten');
oneway('bundled-lofoten-reine', 'Lofoten: Å to Hamnøy', ['Å', 'Hamnøy'], 'The last villages of the road: red huts, drying racks and bridges from islet to islet, under the steepest mountains.');
oneway('bundled-lofoten-e10', 'Lofoten: To the End of the Road', ['Ramberg', 'Hamnøy', 'Å'], 'From the white beach at Ramberg down the whole length of Moskenesøya, until the road stops at Å.');
oneway('bundled-lofoten-nusfjord', 'Lofoten: Ramberg to Nusfjord', ['Ramberg', 'Nusfjord'], 'Past the red church and round the bay, then along a lake to a fishing village that has hardly changed.');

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
// beyond the doorways
const spot = (id, r, deg) => [id[0] + Math.cos((deg * Math.PI) / 180) * r, id[1] + Math.sin((deg * Math.PI) / 180) * r];
course('bundled-mirror-seasons', 'The Four Seasons: A Year in One Lap', through([-116, -64, -26, 26, 64, 116, 154, 206].map((d) => spot([0, 7000], 1250, d))), 'From blossom to beach to falling leaves to snow, over four bridges. Nine kilometres, and hardly a hill.');
course('bundled-mirror-house', 'The Giant’s House: Up the Stairs', through([at('The Rug'), at('Grand Piano'), [8000, 6530], at('Nursery'), [8000, 6530], at('Dolls’ House'), at('Under the Table')]), 'Across the floorboards, five kilometres of zigzags up the stairs, and all the way down along the bookshelves.');
course('bundled-mirror-hollow', 'The Hollow Mountain: In, Up and Out', through([at('Lava Coast'), at('Crystal Cave'), at('Hidden Lake'), at('Crater Rim')]), 'Through a crystal cave to a lake inside the volcano, six kilometres of spiral at seven percent, and a long way down the outside.');
const index = JSON.parse(readFileSync('public/routes/index.json', 'utf8')); for (const f of written) if (!index.routes.includes(f)) index.routes.push(f);
writeFileSync('public/routes/index.json', JSON.stringify(index, null, 2) + '\n');
