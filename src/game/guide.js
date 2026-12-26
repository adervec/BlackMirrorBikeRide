// The coach as city guide: a sentence about a landmark as you come past it.
import { t } from '../i18n.js';

// Two facts each, taken in turn, so a second visit brings something new. The names are the ones in cities/<id>.json.
const FACTS = {
  // Mirror Island: all invented
  'Grand Station': () => [t('Every road on the island leads back here in the end.'), t('The two clocks have never agreed. The trains go by the left one.')],
  'Seaside Promenade': () => [t('The huts are painted again every spring, each in the colour of its neighbour.'), t('In summer the band plays until the tide reaches the drum.')],
  'Glass Tunnel': () => [t('Thirteen metres down. Look out for the whale.'), t('The glass is as thick as your arm, and volunteers clean it from the outside.')],
  'World’s Fair': () => [t('It was meant to last one summer. Nobody has had the heart to close it.'), t('The great wheel takes just under two minutes to go round.')],
  'Velodrome': () => [t('The boards are larch. Hold your speed through the bends.'), t('The lap record here belongs to somebody who will not give their name.')],
  'Night Quarter': () => [t('It is always half past nine in the evening here.'), t('The lamplighters retired long ago. There was never a morning to put the lamps out.')],
  'Lighthouse': () => [t('The keeper counts passing riders in a ledger. You are in it now.')],
  'Lavender Hill': () => [t('Three roads meet in the lavender. The bees have right of way.')],
  'Clockwork Works': () => [t('Everything that turns on the island is wound up here on a Monday.'), t('The road runs between the wheels, so mind your sleeves.')],
  'Cave Railway': () => [t('The little train runs to and fro in the dark. It has only ever had one ticket collector.')],
  'Bridal Falls': () => [t('The water comes from the snow at the top.')],
  'Observatory': () => [t('The highest place on the island, a little over six hundred metres up.'), t('They built the telescope to look for the mainland, and found the moon first.')],
  'Sky Bridge': () => [t('The highest bridge on the island. Do not look down.')],
  'Rockefeller Center': () => [t('It went up in the depression of the 1930s, paid for by one man after the opera house backed out.'), t('The builders put up the first Christmas tree here in 1931.')],
  'Bryant Park': () => [t('In 1853 a great hall of iron and glass stood here, the Crystal Palace. It burned down five years later.'), t('Under the lawn are the shelves of the public library, two floors deep.')],
  'Empire State Building': () => [t('102 floors, built in a little over a year.'), t('The mast on top was meant for mooring airships.')],
  'Lincoln Center for the Performing Arts': () => [t('Home of the Metropolitan Opera, the Philharmonic and the City Ballet.'), t('Parts of West Side Story were filmed in the streets that made way for it.')],
  'Columbus Circle': () => [t('Official distances from New York are measured from here.'), t('The column went up in 1892, four hundred years after the voyage.')],
  'Guggenheim Museum': () => [t('Frank Lloyd Wright drew it as one long ramp. It opened in 1959, six months after he died.'), t('Wright wanted visitors to take the lift to the top and stroll down past the pictures.')],
  'Cleopatra\'s Needle': () => [t('About 3,500 years old, the oldest monument out of doors in the city.'), t('It stood in Egypt more than a thousand years before Cleopatra was born.')],
  'Grand Central Terminal': () => [t('The stars on its ceiling are painted back to front.'), t('Opened in 1913, with 44 platforms, more than any other station.')],
  'Saint Patrick’s Cathedral': () => [t('Begun in 1858 and opened in 1879. The Civil War stopped the work.'), t('The two spires are 100 metres tall.')],
  'MoMA': () => [t('The museum opened in 1929, nine days after the stock market crash.'), t('The Starry Night by Van Gogh hangs here.')],
  'American Museum of Natural History': () => [t('A blue whale, life size, hangs from the ceiling inside.'), t('It was founded in 1869. The father of Theodore Roosevelt helped to start it.')],
  'Central Park Carousel': () => [t('The first one here, in 1871, is said to have been turned by a mule walking under the floor.'), t('The horses were carved in Brooklyn in 1908.')],
  'Times Square': () => [t('It was called Longacre Square until 1904, when the New York Times moved in.'), t('The ball has come down at New Year since 1907.')],
  'Bethesda Fountain': () => [t('The angel is by Emma Stebbins, the first woman the city asked for a large public sculpture.'), t('The angel blesses the water. Clean water first reached the city in 1842.')],
  'The Dakota': () => [t('Finished in 1884, when the city around it was still mostly empty lots.'), t('John Lennon lived here. Strawberry Fields, across the road, remembers him.')],
  'Metropolitan Museum of Art': () => [t('The largest art museum in the country.'), t('A whole Egyptian temple stands inside, brought over stone by stone.')]
};
export const factsOf = (name) => FACTS[name]?.() || [];

const NEAR = 150, GAP = 25; // metres; seconds between two of them
export class Guide {
  constructor(places, turn = 0) { Object.assign(this, { places, turn, told: new Set(), wait: 12 }); }
  // heading: the way the rider faces. Returns { name, side: -1 left, 0 ahead, 1 right, fact } once per place and ride.
  update(dt, { x, z, heading }) {
    this.wait -= dt; if (this.wait > 0) return null;
    let best = null, d0 = NEAR;
    for (const p of this.places) { const d = Math.hypot(p.x - x, p.z - z); if (d < d0 && !this.told.has(p.name) && FACTS[p.key || p.name]) { best = p; d0 = d; } }
    if (!best) return null;
    this.told.add(best.name); this.wait = GAP;
    const dx = best.x - x, dz = best.z - z, on = dx * Math.cos(heading) + dz * Math.sin(heading), out = -dx * Math.sin(heading) + dz * Math.cos(heading), f = factsOf(best.key || best.name);
    return { name: best.name, side: on > 0 && Math.abs(out) < on * 0.5 ? 0 : Math.sign(out) || 1, fact: f[this.turn % f.length] };
  }
}
