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
  // Paris, San Francisco, Amsterdam, Tokyo
  'Tour Eiffel': () => [t('Built for the fair of 1889 and meant to stand for twenty years.'), t('It is a little taller in summer, when the iron warms up.')],
  'Arc de Triomphe': () => [t('Twelve avenues meet here.'), t('Napoleon ordered it in 1806. It took thirty years to finish.')],
  'Louvre': () => [t('It was a fortress first, then a palace, and a museum since 1793.'), t('The glass pyramid opened in 1989.')],
  'Notre-Dame': () => [t('Begun in 1163. It reopened in December 2024, five years after the fire.'), t('Distances by road from Paris are measured from the square in front.')],
  'Sacré-Cœur': () => [t('The stone washes itself white in the rain.'), t('It was finished in 1914, on the highest hill in the city.')],
  'Opéra Garnier': () => [t('There is a water tank under the cellars. It gave the Phantom his lake.')],
  'Grand Palais': () => [t('Its glass roof went up for the fair of 1900.')],
  'Musée d’Orsay': () => [t('It was a railway station, built for the fair of 1900.'), t('The clocks of the old station still look out over the river.')],
  'Invalides': () => [t('Built for old soldiers in the 1670s. Napoleon lies under the dome.')],
  'Centre Pompidou': () => [t('The pipes are on the outside, and each colour has its job: blue for air, green for water, yellow for electricity.')],
  'Trocadéro': () => [t('The best view of the tower, and the terraces were built for the fair of 1937.')],
  'Longchamp': () => [t('Horses inside the fence, bicycles outside it.')],
  'Place Vendôme': () => [t('The column is made from the bronze of captured cannons.')],
  'Hôtel de Ville': () => [t('The old town hall burned down in 1871. This one copies its front.')],
  'Moulin de la Galette': () => [t('Renoir painted a Sunday dance here in 1876.'), t('There were once more than a dozen windmills on this hill.')],
  'Moulin Rouge': () => [t('The mill never ground any flour. It was built for show in 1889.')],
  'Place de la Concorde': () => [t('The obelisk is more than three thousand years old. It came by ship from Luxor.')],
  'Place du Tertre': () => [t('Painters have set up their easels here for well over a century.')],
  'Pont Alexandre III': () => [t('The arch was kept low so as not to hide the view.')],
  'Grande Cascade': () => [t('A waterfall made by hand, for the emperor’s new park in the 1850s.')],
  'Golden Gate Bridge': () => [t('The colour is called International Orange. It was chosen so that ships could see it in the fog.'), t('It opened in 1937, and for 27 years no bridge had a longer span.')],
  'Vista Point': () => [t('On a clear day you can see the whole city from here. On the other days you can hear the foghorns.')],
  'Lombard Street': () => [t('Eight bends in one block, put in during 1922 because cars could not manage the slope.')],
  'Coit Tower': () => [t('Paid for by Lillie Hitchcock Coit, who loved the city’s firefighters.')],
  'Transamerica Pyramid': () => [t('It gets narrower so that more light reaches the street.'), t('It stands on the spot where sailing ships were once run ashore and turned into shops.')],
  'Palace of Fine Arts': () => [t('Built of plaster for the fair of 1915, and rebuilt in concrete in the 1960s because nobody wanted to lose it.')],
  'Ferry Building': () => [t('Before the bridges, fifty thousand people a day came through here by boat.')],
  'Painted Ladies': () => [t('Seven houses from the 1890s, in as many colours.')],
  'Ghirardelli Square': () => [t('A chocolate factory until the 1960s.')],
  'Pier 39': () => [t('The sea lions moved in around the winter of 1989 and never left.')],
  'Dragon Gate': () => [t('The way into Chinatown, the oldest in North America.')],
  'Fisherman’s Wharf': () => [t('Italian fishermen landed crab here from the 1870s.')],
  'Cable Car Barn': () => [t('All the cables under the streets are pulled from this one building.')],
  'Twin Peaks': () => [t('Nearly 280 metres up, and almost always windy.')],
  'Crissy Field': () => [t('A military airfield once. The marsh beside it has been put back.')],
  'Castro': () => [t('A theatre from 1922 gives the neighbourhood its sign.')],
  'Anne Frank Huis': () => [t('Anne Frank wrote her diary in the rooms behind this house.')],
  'Koninklijk Paleis': () => [t('It stands on 13,659 wooden piles. Every child here learns the number.')],
  'Rijksmuseum': () => [t('A public cycle path runs straight through the middle of the building.'), t('The Night Watch hangs in a hall built for it.')],
  'Magere Brug': () => [t('The name means skinny bridge. It is still opened for boats.')],
  'Bloemenmarkt': () => [t('The flower market floats: the stalls stand on barges.')],
  'Oude Kerk': () => [t('The oldest building in the city, begun around 1300.')],
  'Montelbaanstoren': () => [t('Part of the old city wall. Its clock struck at such odd hours that people called it Silly Jack.')],
  'Munttoren': () => [t('Coins were minted here in 1672, when the enemy had cut the roads to the other mints.')],
  'NEMO': () => [t('The building is shaped like a ship’s bow, and it stands on top of the road tunnel.')],
  'Scheepvaartmuseum': () => [t('The navy’s storehouse in 1656. Sails and ropes for a whole fleet lay here.')],
  'Leidseplein': () => [t('Farmers once had to leave their carts here before walking into town.')],
  'Rembrandthuis': () => [t('Rembrandt lived here for almost twenty years, until he could no longer pay for it.')],
  'Hortus Botanicus': () => [t('A garden of medicinal herbs in 1638. Coffee plants from here were sent across the world.')],
  'Oude brouwerij': () => [t('Beer was brewed here until 1988.')],
  'Westerkerk': () => [t('Rembrandt is buried here, but nobody knows exactly where.'), t('The blue crown on the tower was a gift to the city from an emperor.')],
  'De Gooyer': () => [t('The tallest wooden windmill in the country.')],
  'Centraal Station': () => [t('It stands on three islands made for it, and on thousands of wooden piles.')],
  'Vondelpark': () => [t('Opened in 1865 and named after a poet.')],
  'Tokyo Tower': () => [t('A few metres taller than the Eiffel Tower, and much lighter.'), t('Painted orange and white so that aircraft can see it. It opened in 1958.')],
  'Kabukiza': () => [t('The home of kabuki since 1889. The building has been put up again several times.')],
  'Ginza': () => [t('The name means silver mint. Coins were struck here four hundred years ago.')],
  'Kanda Book Town': () => [t('About a hundred and thirty second-hand bookshops. They face north, away from the sun.')],
  'Tokyo Station': () => [t('The red brick front is from 1914. Its domes were put back in 2012.')],
  'Akihabara': () => [t('Radio parts first, then computers, now games and comics.')],
  'Mansei Bridge': () => [t('There was a grand railway station beside this bridge. The arches are shops now.')],
  'Science Museum': () => [t('Every outside wall is covered in stars, if you look for them.')],
  'National Museum of Modern Art': () => [t('Opened in 1952, the first national art museum in the country.')],
  'Yasukuni': () => [t('The cherry tree that tells the city when spring has begun stands here.')],
  'Imperial Palace': () => [t('The moats are what is left of one of the largest castles in the world.'), t('Runners and riders go round it the same way, against the clock hands.')],
  'National Diet': () => [t('It took seventeen years to build, and was finished in 1936.')],
  'Zojoji': () => [t('The great gate has stood since 1622. Little else around here is that old.')],
  'Tsukiji': () => [t('The fish market moved away in 2018. The food stalls around it stayed.')],
  'Hibiya Park': () => [t('The first park in the country in the western style, from 1903.')],
  'Nihonbashi': () => [t('All the old roads of Japan were measured from this bridge.')],
  'Budokan': () => [t('Built for judo in 1964. The Beatles played here two years later.')],
  'Sakurada Gate': () => [t('A minister was attacked outside this gate in the snow of 1860, and it changed the country.')],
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
