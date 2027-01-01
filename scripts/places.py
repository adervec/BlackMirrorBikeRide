"""The real places and where their open data comes from. Used by fetch-place.py, make-city.py and make-wild.py.

box: south, west, north, east. ride: outlines [lon, lat] of where one can ride (None: make-city.py has its own rule)."""
def rect(w, s, e, n): return [(w, s), (e, s), (e, n), (w, n)]
OSM = 'Streets and buildings © OpenStreetMap contributors, ODbL 1.0 (openstreetmap.org/copyright).'
PLACES = {
    'newyork': dict(box=(40.7470, -73.9960, 40.8010, -73.9480), dem='usgs', credit=OSM + ' Heights: USGS 3DEP.'),
    'paris': dict(box=(48.8480, 2.2180, 48.8910, 2.3600), dem='ign', heights='bdtopo',
        ride=[rect(2.2840, 48.8508, 2.3545, 48.8762), rect(2.3255, 48.8750, 2.3475, 48.8895),
              [(2.2200, 48.8500), (2.2480, 48.8500), (2.2700, 48.8600), (2.2850, 48.8690), (2.2960, 48.8720), (2.2960, 48.8760), (2.2700, 48.8745), (2.2450, 48.8690), (2.2200, 48.8660)]],
        credit=OSM + ' Building heights and ground: IGN, BD TOPO and RGE ALTI, Licence Ouverte 2.0.'),
    'sanfrancisco': dict(box=(37.7500, -122.4870, 37.8350, -122.3870), dem='usgs',
        ride=[rect(-122.4480, 37.7875, -122.3910, 37.8095), rect(-122.4050, 37.7860, -122.3900, 37.7960), rect(-122.4540, 37.7505, -122.4330, 37.7650), rect(-122.4405, 37.7735, -122.4260, 37.7890),
              [(-122.4790, 37.7990), (-122.4700, 37.7975), (-122.4460, 37.7960), (-122.4460, 37.8075), (-122.4700, 37.8090), (-122.4790, 37.8115)], [(-122.3930, 37.7960), (-122.3980, 37.7960), (-122.4400, 37.7645), (-122.4400, 37.7595), (-122.4330, 37.7595)]], credit=OSM + ' Heights: USGS 3DEP.'),
    'amsterdam': dict(box=(52.3550, 4.8700, 52.3860, 4.9270), dem='ahn', ride=[rect(4.8745, 52.3572, 4.9268, 52.3850)], credit=OSM + ' Ground: AHN, through Terrain Tiles (Mapzen, AWS Open Data).'),
    'tokyo': dict(box=(35.6540, 139.7330, 35.7020, 139.7790), dem='gsi', ride=[rect(139.7395, 35.6550, 139.7765, 35.7005)], credit=OSM + ' Heights: Geospatial Information Authority of Japan.'),
    'mallorca': dict(box=(39.7850, 2.7500, 39.9700, 3.2200), dem='idee', wild=True, credit='Roads and coast © OpenStreetMap contributors, ODbL 1.0 (openstreetmap.org/copyright). Heights: MDT, Instituto Geográfico Nacional de España, CC BY 4.0, through Terrain Tiles (Mapzen, AWS Open Data).'),
    'lofoten': dict(box=(67.8600, 12.9400, 68.1100, 13.5000), dem='kartverket', wild=True, credit='Roads and coast © OpenStreetMap contributors, ODbL 1.0 (openstreetmap.org/copyright). Heights: © Kartverket, CC BY 4.0, through Terrain Tiles (Mapzen, AWS Open Data).'),
}
