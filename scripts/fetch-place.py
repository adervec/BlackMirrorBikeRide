"""Downloads the open data of one real place (places.py) into a folder: osm.json, dem.npz and, for some, heights.json.

  python scripts/fetch-place.py <place> <folder>       then make-city.py or make-wild.py

What is already in the folder is not asked for again. Needs numpy and Pillow."""
import io, json, math, os, sys, time, urllib.parse, urllib.request
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from places import PLACES
name, out = sys.argv[1], sys.argv[2]; P = PLACES[name]; S, W, N, E = P['box']; os.makedirs(out, exist_ok=True)
def get(url, data=None, tries=5):
    for k in range(tries):
        try: return urllib.request.urlopen(urllib.request.Request(url, data=data and urllib.parse.urlencode(data).encode(), headers={'User-Agent': 'bike-map-builder/1.0'}), timeout=200).read()
        except Exception as e:
            print('  again:', str(e)[:120], flush=True)
            if k == tries - 1: raise
            time.sleep(8 * (k + 1))
path = lambda f: os.path.join(out, f)

if not os.path.exists(path('osm.json')):
    B = f'({S},{W},{N},{E})'
    if P.get('wild'): q = f'way[highway~"^(trunk|primary|secondary|tertiary|unclassified|residential)$"]{B};way[natural=coastline]{B};way[building]{B};way[natural=water]{B};relation[natural=water]{B};way[natural~"^(wood|scrub|beach|bare_rock)$"]{B};way[landuse~"^(forest|orchard|farmland|meadow|residential)$"]{B};node[place][name]{B};node[natural=peak][name]{B};node[tourism=viewpoint][name]{B};node[man_made=lighthouse]{B};way[man_made=lighthouse]{B};'
    else: q = (f'way[highway~"^(primary|secondary|tertiary|residential|unclassified|pedestrian|service|cycleway|living_street|trunk|motorway)(_link)?$"]{B};way[building]{B};relation[building]{B};way["building:part"]{B};way[natural=water]{B};relation[natural=water]{B};way[natural=coastline]{B};way[leisure~"^(park|garden|pitch)$"]{B};relation[leisure=park]{B};way[landuse~"^(grass|forest)$"]{B};way[natural=wood]{B};'
               f'node[natural=tree]{B};node[tourism][name]{B};way[tourism][name]{B};relation[tourism][name]{B};way[historic][name]{B};way[railway~"^(rail|light_rail|monorail)$"][bridge]{B};')
    data = get('https://overpass-api.de/api/interpreter', {'data': f'[out:json][timeout:180];({q});out body geom;'})
    n = len(json.loads(data)['elements']); open(path('osm.json'), 'wb').write(data); print(name, 'osm', n, 'things', len(data) >> 20, 'MB', flush=True)

def grid(metres):  # a pixel box a little wider than the place
    pad = .004; s, w, n, e = S - pad, W - pad, N + pad, E + pad
    return s, w, n, e, round((e - w) * 111320 * math.cos(math.radians(s)) / metres), round((n - s) * 111132 / metres)
def tif(data): return np.array(Image.open(io.BytesIO(data))).astype(np.float32)
def patches(metres, most, ask):  # large areas in pieces; ask(s, w, n, e, width, height) -> rows from the north
    s, w, n, e, X, Y = grid(metres); dem = np.zeros((Y, X), np.float32)
    for j in range(0, Y, most):
        for i in range(0, X, most):
            x, y = min(most, X - i), min(most, Y - j); dem[j:j + y, i:i + x] = ask(n - (n - s) * (j + y) / Y, w + (e - w) * i / X, n - (n - s) * j / Y, w + (e - w) * (i + x) / X, x, y)
    return dem, (s, w, n, e)
def usgs(s, w, n, e, x, y): return tif(get(f'https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage?bbox={w},{s},{e},{n}&bboxSR=4326&imageSR=4326&size={x},{y}&format=tiff&pixelType=F32&interpolation=RSP_BilinearInterpolation&adjustAspectRatio=false&f=image'))
def ign(s, w, n, e, x, y): return np.frombuffer(get(f'https://data.geopf.fr/wms-r/wms?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES&STYLES=normal&CRS=EPSG:4326&BBOX={s},{w},{n},{e}&WIDTH={x}&HEIGHT={y}&FORMAT=image/x-bil;bits=32'), '<f4').reshape(y, x)
def tiles(z, size, read):  # web map tiles, put back on a plain grid
    s, w, n, e, X, Y = grid(8); tx = lambda lon: (lon + 180) / 360 * 2 ** z; ty = lambda lat: (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * 2 ** z; had = {}
    x0, x1, y0, y1 = int(tx(w)), int(tx(e)), int(ty(n)), int(ty(s)); big = np.zeros(((y1 - y0 + 1) * size, (x1 - x0 + 1) * size), np.float32)
    for a in range(x0, x1 + 1):
        for b in range(y0, y1 + 1): big[(b - y0) * size:(b - y0 + 1) * size, (a - x0) * size:(a - x0 + 1) * size] = read(z, a, b)
    ii = [min(big.shape[1] - 1, int((tx(w + (e - w) * (i + .5) / X) - x0) * size)) for i in range(X)]; jj = [min(big.shape[0] - 1, int((ty(n - (n - s) * (j + .5) / Y) - y0) * size)) for j in range(Y)]
    return big[np.ix_(jj, ii)], (s, w, n, e)
def terrarium(z, a, b): p = np.array(Image.open(io.BytesIO(get(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{a}/{b}.png'))).convert('RGB')).astype(np.float32); return p[..., 0] * 256 + p[..., 1] + p[..., 2] / 256 - 32768
def gsi(z, a, b):
    for kind, zz in (('dem5a_png', 15), ('dem_png', 14)):
        k = 2 ** (z - zz)
        try: p = np.array(Image.open(io.BytesIO(get(f'https://cyberjapandata.gsi.go.jp/xyz/{kind}/{zz}/{a // k}/{b // k}.png', tries=1))).convert('RGB')).astype(np.int64)
        except Exception: continue
        v = p[..., 0] * 65536 + p[..., 1] * 256 + p[..., 2]; h = np.where(v == 2 ** 23, 0, np.where(v > 2 ** 23, v - 2 ** 24, v)) * .01
        if k > 1: q = 256 // k; h = np.kron(h[(b % k) * q:(b % k + 1) * q, (a % k) * q:(a % k + 1) * q], np.ones((k, k)))
        return h.astype(np.float32)
    return np.zeros((256, 256), np.float32)
if not os.path.exists(path('dem.npz')):
    k = P['dem']
    if k == 'usgs': dem, box = patches(8, 2000, usgs)
    elif k == 'ign': dem, box = patches(8, 2000, ign)
    elif k == 'gsi': dem, box = tiles(15, 256, gsi)
    else: dem, box = tiles({'ahn': 13, 'idee': 14, 'kartverket': 13}[k], 256, terrarium)  # Terrain Tiles, which carries those surveys
    np.savez_compressed(path('dem.npz'), dem=dem, box=np.array(box)); print(name, 'dem', dem.shape, round(float(dem.min()), 1), round(float(np.median(dem)), 1), round(float(dem.max()), 1), flush=True)

if P.get('heights') and not os.path.exists(path('heights.json')):  # [lon, lat, metres] of every building, measured from the air
    rows = []
    for k in range(0, 200000, 5000):
        f = json.loads(get(f'https://data.geopf.fr/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&TYPENAMES=BDTOPO_V3:batiment&OUTPUTFORMAT=application/json&PROPERTYNAME=hauteur,geometrie&SORTBY=cleabs&COUNT=5000&STARTINDEX={k}&BBOX={S},{W},{N},{E},urn:ogc:def:crs:EPSG::4326'))['features']
        for b in f:
            h = b['properties'].get('hauteur')
            if h: r = np.array([p[:2] for p in b['geometry']['coordinates'][0][0]]); rows.append([*np.round((r.min(0) + r.max(0)) / 2, 6).tolist(), h, *np.round(np.ptp(r, 0), 6).tolist()])
        if len(f) < 5000: break
    json.dump(rows, open(path('heights.json'), 'w')); print(name, 'heights', len(rows), flush=True)
