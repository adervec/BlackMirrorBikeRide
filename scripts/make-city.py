"""Turns OpenStreetMap streets and buildings and USGS heights into one city file.

  python scripts/make-city.py <osm.json> <dem.tif> public/cities/newyork.json

osm.json comes from the Overpass API and dem.tif from the USGS 3DEP image service; the
two requests are at the end of this file. Needs numpy and Pillow. The result is
OpenStreetMap data, so it carries the ODbL (see THIRD-PARTY-NOTICES.md).

Metres, x to the east and z to the south; whole numbers are decimetres."""
import collections, json, math, sys
import numpy as np
from PIL import Image

LAT0, LON0 = 40.7736, -73.9712                # Bethesda Terrace
KX, KZ = 111320 * math.cos(math.radians(LAT0)), -111132
TURN = math.radians(28.9)                     # the street grid leans this far east of north
osm = json.load(open(sys.argv[1], encoding='utf8'))['elements']
tif = Image.open(sys.argv[2]); dem = np.array(tif).astype(float)
(dx_, dz_, _), (_, _, _, WEST, NORTH, _) = tif.tag_v2[33550], tif.tag_v2[33922]  # the service widens the box it is asked for
tags = lambda e: e.get('tags', {})
xz = lambda p: ((p['lon'] - LON0) * KX, (p['lat'] - LAT0) * KZ)
def grid(x, z):  # u: metres uptown, v: metres towards the East River
    return x * math.sin(TURN) - z * math.cos(TURN), x * math.cos(TURN) + z * math.sin(TURN)
def ground(x, z):
    h, w = dem.shape
    a = np.clip((x / KX + LON0 - WEST) / dx_ - .5, 0, w - 1.001)
    b = np.clip((NORTH - (z / KZ + LAT0)) / dz_ - .5, 0, h - 1.001)
    i, j = int(a), int(b); a -= i; b -= j
    return (dem[j, i] * (1 - a) + dem[j, i + 1] * a) * (1 - b) + (dem[j + 1, i] * (1 - a) + dem[j + 1, i + 1] * a) * b
def number(t, k, other=None):
    try: return float(t[k].split(';')[0].replace(' m', ''))
    except (KeyError, ValueError): return other
def area(p): return sum(p[i - 1][0] * p[i][1] - p[i][0] * p[i - 1][1] for i in range(len(p))) / 2
def holds(p, x, z):
    hit = False
    for i in range(len(p)):
        (a, b), (c, d) = p[i - 1], p[i]
        if (b > z) != (d > z) and x < (c - a) * (z - b) / (d - b) + a: hit = not hit
    return hit
def simple(p, tol):  # Douglas-Peucker
    if len(p) < 3: return p
    a, b = np.array(p[0][:2]), np.array(p[-1][:2]); d = b - a; L = math.hypot(*d); q = np.array([c[:2] for c in p]) - a
    away = np.abs(q[:, 0] * d[1] - q[:, 1] * d[0]) / L if L > .01 else np.hypot(q[:, 0], q[:, 1]); i = int(away.argmax())
    return [p[0], p[-1]] if away[i] < tol else simple(p[:i + 1], tol)[:-1] + simple(p[i:], tol)

# ---- where one can ride: the park, an avenue or two either side of it, and Midtown
def rideable(x, z):
    u, v = grid(x, z)
    return (-3150 < u < -790 and -1010 < v < 800) or (-860 < u < 3300 and -830 < v < 700)
STREETS = {'primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'living_street', 'primary_link', 'secondary_link', 'tertiary_link'}
DRIVES = {'West Drive', 'East Drive', 'Center Drive', 'Terrace Drive', 'Broadway', 'Park Avenue', '102nd Street Crossing'}
where, ways, buildings_ = {}, [], []
for e in osm:
    t = tags(e)
    if e['type'] != 'way' or 'highway' not in t or t.get('area') == 'yes': continue
    if not (t['highway'] in STREETS or t.get('name') in DRIVES) or t.get('name', '').startswith(('PABT', 'Queensboro', 'Former')): continue
    pts = [xz(p) for p in e['geometry']]; run = []
    for n, p in zip(e['nodes'], pts):
        where[n] = p
        if rideable(*p): run.append(n)
        else:
            if len(run) > 1: ways.append((run, t))
            run = []
    if len(run) > 1: ways.append((run, t))

# ---- buildings: parts, where a building is drawn in parts, else its outline
CELL = 60
def cells(p):
    xs, zs = [q[0] for q in p], [q[1] for q in p]
    return [(i, j) for i in range(int(min(xs) // CELL), int(max(xs) // CELL) + 1) for j in range(int(min(zs) // CELL), int(max(zs) // CELL) + 1)]
def rings(e):
    if e['type'] == 'way': return [[xz(p) for p in e['geometry']][:-1]] if len(e['geometry']) > 3 else []
    out, open_ = [], [[xz(p) for p in m['geometry']] for m in e.get('members', []) if m['type'] == 'way' and m.get('role') in ('outer', 'outline', '') and 'geometry' in m]
    while open_:
        r = open_.pop()
        while math.dist(r[0], r[-1]) > .01:
            k = next((i for i, s in enumerate(open_) if math.dist(s[0], r[-1]) < .01 or math.dist(s[-1], r[-1]) < .01), None)
            if k is None: break
            s = open_.pop(k); r += (s if math.dist(s[0], r[-1]) < .01 else s[::-1])[1:]
        if len(r) > 3: out.append(r[:-1])
    return out
shapes = [(r, tags(e), 'building:part' in tags(e)) for e in osm if 'building' in tags(e) or 'building:part' in tags(e) for r in rings(e)]
shapes = [s for s in shapes if tags({'tags': s[1]}).get('building:part') != 'no' and tags({'tags': s[1]}).get('location') != 'underground']
parts = collections.defaultdict(list)
for r, t, part in shapes:
    if part: x, z = np.mean(r, 0); parts[(x // CELL, z // CELL)].append((x, z, abs(area(r))))
kept = []
for r, t, part in shapes:
    if not part:
        inside = sum(a for c in cells(r) for x, z, a in parts.get(c, []) if holds(r, x, z))
        if inside > .5 * abs(area(r)): continue
    h = number(t, 'height') or (number(t, 'building:levels', 0) * 3.5) or 9
    kept.append([r, t, h, number(t, 'min_height', 0) or number(t, 'building:min_level', 0) * 3.5])
index = collections.defaultdict(list)
for i, b in enumerate(kept):
    if b[3] < 4 and b[2] > 3:
        for c in cells(b[0]): index[c].append(i)
def indoors(x, z): return any(holds(kept[i][0], x, z) for i in index[(x // CELL, z // CELL)])

# ---- the network: pieces between places where roads meet; no dead ends, all of it connected
links = {}  # (a, b) -> tags, one entry per straight bit
for run, t in ways:
    for a, b in zip(run, run[1:]):
        if a == b: continue
        (x, z), (c, d) = where[a], where[b]; n = max(1, int(math.dist((x, z), (c, d)) // 4))
        if sum(indoors(x + (c - x) * i / n, z + (d - z) * i / n) for i in range(n + 1)) > max(1, n * .3): continue
        links.setdefault((min(a, b), max(a, b)), t)
def neighbours():
    m = collections.defaultdict(set)
    for a, b in links: m[a].add(b); m[b].add(a)
    return m
near = neighbours(); seen, best = set(), []
for n in near:
    if n in seen: continue
    group, todo = [], [n]; seen.add(n)
    while todo:
        q = todo.pop(); group.append(q)
        for r in near[q]:
            if r not in seen: seen.add(r); todo.append(r)
    if len(group) > len(best): best = group
best = set(best); links = {k: t for k, t in links.items() if k[0] in best}
while True:  # a road that leads nowhere is left out, so nobody gets stuck
    near = neighbours(); ends = {n for n in near if len(near[n]) == 1}
    if not ends: break
    links = {k: t for k, t in links.items() if k[0] not in ends and k[1] not in ends}
tag = lambda a, b: links[(min(a, b), max(a, b))]
junction = {n for n in near if len(near[n]) != 2}
edges, used = [], set()
for a in junction:
    for b in near[a]:
        if (a, b) in used: continue
        path, names = [a, b], collections.Counter()
        while path[-1] not in junction: path.append(next(n for n in near[path[-1]] if n != path[-2]))
        for p, q in zip(path, path[1:]): used.add((p, q)); used.add((q, p)); names[json.dumps(tag(p, q))] += math.dist(where[p], where[q])
        edges.append((path, json.loads(names.most_common(1)[0][0])))

# ---- heights: the survey's, smoothed along the roads; bridges and tunnels are drawn between their ends
line, link = [], collections.defaultdict(set)   # samples: [x, z, y, weight]
at = {}
def sample(x, z, w): line.append([x, z, ground(x, z), w]); return len(line) - 1
for n in junction: at[n] = sample(*where[n], 1)
laid = []
for path, t in edges:
    ids = [at[path[0]]]
    for a, b in zip(path, path[1:]):
        (x, z), (c, d) = where[a], where[b]; n = max(1, round(math.dist((x, z), (c, d)) / 10)); tt = tag(a, b)
        off = 'bridge' in tt or 'tunnel' in tt or tt.get('layer', '0') != '0'
        for i in range(1, n + 1):
            last = i == n and b == path[-1]
            ids.append(at[b] if last else sample(x + (c - x) * i / n, z + (d - z) * i / n, 0 if off else 1))
        if off:
            for i in ids[-n - 1:-1]: line[i][3] = 0
    for a, b in zip(ids, ids[1:]): link[a].add(b); link[b].add(a)
    laid.append(ids)
A = np.array(line); N = len(A); I = np.array([a for a in link for _ in link[a]]); J = np.array([b for a in link for b in link[a]])
size = 1 / np.maximum(1, np.hypot(*(A[I, :2] - A[J, :2]).T)); push = np.zeros(N)
def settle(y, times):
    L = 60.0
    for _ in range(times):
        s, w = np.bincount(I, size * y[J], N), np.bincount(I, size, N); k = L * 1.0
        y = (A[:, 3] * (A[:, 2] + push) + k * s) / (A[:, 3] + k * w)
    return y
y = settle(A[:, 2].copy(), 3000)
# where two roads cross without meeting, one must clear the other
spots = collections.defaultdict(list)
for e, ids in enumerate(laid):
    for a, b in zip(ids, ids[1:]):
        for c in {(int(A[i, 0] // 20), int(A[i, 1] // 20)) for i in (a, b)}: spots[c].append((e, a, b))
def level(e):
    t = edges[e][1]; return float(t.get('layer', 0) or 0) + .5 * ('bridge' in t) - .5 * ('tunnel' in t)
cross = {}
for c, list_ in spots.items():
    for i, (e, a, b) in enumerate(list_):
        for f, c_, d in list_[i + 1:]:
            if len({a, b, c_, d}) < 4: continue
            p, r, q, s = A[a, :2], A[b, :2] - A[a, :2], A[c_, :2], A[d, :2] - A[c_, :2]; k = r[0] * s[1] - r[1] * s[0]
            if abs(k) < 1e-6: continue
            u, v = ((q - p)[0] * s[1] - (q - p)[1] * s[0]) / k, ((q - p)[0] * r[1] - (q - p)[1] * r[0]) / k
            if 0 <= u <= 1 and 0 <= v <= 1: cross[(a, b, c_, d)] = (u, v, e, f)
bridge = set()
for _ in range(12):
    worst = 9
    for (a, b, c, d), (u, v, e, f) in cross.items():
        ya, yb = y[a] + (y[b] - y[a]) * u, y[c] + (y[d] - y[c]) * v; over = level(e) > level(f) if level(e) != level(f) else ya >= yb
        up, lo, gap = ((a, b), (c, d), ya - yb) if over else ((c, d), (a, b), yb - ya); worst = min(worst, gap); bridge.update([up])
        if gap < 6.2:
            for s, i0 in [(1, up), (-1, lo)]:
                x0 = (A[i0[0], :2] + A[i0[1], :2]) / 2; dist = np.hypot(*(A[:, :2] - x0).T)
                group, todo = set(i0), list(i0)
                for _ in range(6): todo = [n for m in todo for n in link[m] if n not in group and not group.add(n)]
                g = np.array(sorted(group)); push[g] += s * (6.6 - gap) * .5 * np.maximum(0, 1 - dist[g] / 90); A[g, 3] = np.where((A[g, 3] == 0) & (dist[g] < 60), .3, A[g, 3])
    y = settle(y, 1500)
print('crossings', len(cross), 'least clearance', round(worst, 1))
slope = np.abs(y[I] - y[J]) * size; print('steepest', round(float(slope.max()), 3), 'samples over 8%', int((slope > .08).sum() / 2))

WIDE = {'primary': 17, 'secondary': 14, 'tertiary': 11, 'residential': 9, 'unclassified': 9}
out_edges, nodes = [], {n: i for i, n in enumerate(sorted(junction))}
for (path, t), ids in zip(edges, laid):
    pts = [(A[i, 0], A[i, 1], y[i]) for i in ids]; park = holds_park = t.get('name') in DRIVES - {'Broadway', 'Park Avenue'} or 'Transverse' in t.get('name', '')
    lanes = number(t, 'lanes'); wide = 8 if park else max(9, min(22, lanes * 3.4 + 3)) if lanes else WIDE.get(t['highway'].replace('_link', ''), 9)
    deck = [i for i, (a, b) in enumerate(zip(ids, ids[1:])) if (a, b) in bridge or (b, a) in bridge]
    air = sorted({k for i in deck for k in range(max(0, i - 1), min(len(ids) - 1, i + 2))})
    out_edges.append([t.get('name', ''), nodes[path[0]], nodes[path[-1]], round(wide * 10), int(park), pts, air])
def packed(pts):  # first point, then steps
    out, last = [], [0] * len(pts[0])
    for p in pts: q = [round(v * 10) for v in p]; out += [a - b for a, b in zip(q, last)]; last = q
    return out

# ---- which buildings: all those near a road one can ride, and the tall ones that make the skyline
road = collections.defaultdict(list)
for i, p in enumerate(A): road[(int(p[0] // 50), int(p[1] // 50))].append(i)
def to_road(x, z, reach=3):
    c, d = int(x // 50), int(z // 50); l = [i for a in range(c - reach, c + reach + 1) for b in range(d - reach, d + reach + 1) for i in road.get((a, b), [])]
    return float(np.hypot(A[l, 0] - x, A[l, 1] - z).min()) if l else 999
GLASS, STONE, BRICK, BROWN = 2, 1, 0, 3
colours = {}
def look(r, t, h):
    m, c = t.get('building:material', ''), t.get('building:colour', ''); year = number({'y': t.get('start_date', '')[:4]}, 'y', 0)
    k = GLASS if m == 'glass' or (year > 1955 and h > 60) else STONE if m in ('stone', 'limestone', 'concrete', 'marble') else BRICK if m == 'brick' else GLASS if h > 150 and not year else BROWN if h < 20 and abs(area(r)) < 260 else BRICK if (int(abs(r[0][0]) * 7) % 5) < 3 else STONE
    return k
solid = []
for r, t, h, low in kept:
    if h - low < 1.5 or abs(area(r)) < 12: continue
    x, z = np.mean(r, 0); d = to_road(x, z)
    if not (d < 150 or (h > 55 and abs(area(r)) > 120)) or abs(area(r)) > 60000: continue
    r = simple(r + [r[0]], .5 if d < 150 else 2)[:-1]
    if len(r) < 3: continue
    if area(r) < 0: r = r[::-1]
    base = min(ground(*p) for p in r); shape = {'pyramidal': 1, 'dome': 2, 'round': 2, 'hipped': 1}.get(t.get('roof:shape'), 0)
    solid.append([round(base * 10), round(low * 10), round(h * 10), look(r, t, h) + 4 * shape] + packed(r))
print('buildings', len(solid), 'corners', sum((len(b) - 4) // 2 for b in solid))

# ---- parks, water, trees, places
def outline(e, tol): return [packed(simple(r + [r[0]], tol)[:-1]) for r in rings(e) if abs(area(r)) > 300]
park = [p for e in osm if tags(e).get('name') == 'Central Park' and tags(e).get('leisure') == 'park' for p in outline(e, 3)]
green = park + [p for e in osm if tags(e).get('leisure') in ('park', 'garden') and tags(e).get('name') != 'Central Park' for p in outline(e, 1.5)]
water = [[round(min(ground(*q) for q in r) * 10) - 4] + packed(simple(r + [r[0]], 1.2)[:-1]) for e in osm if tags(e).get('natural') == 'water' for r in rings(e) if abs(area(r)) > 250]
trees = sorted((xz(e) for e in osm if tags(e).get('natural') == 'tree'), key=lambda p: (p[0] // 60, p[1])); trees = [p for p in trees if to_road(*p, 5) < 240]
PLACES = {'Bethesda Fountain', 'Times Square', 'Grand Central Terminal', 'Empire State Building', 'Columbus Circle', 'Metropolitan Museum of Art', 'American Museum of Natural History', 'Guggenheim Museum', 'Bryant Park', 'Rockefeller Center', 'Saint Patrick’s Cathedral', 'The Dakota', 'Lincoln Center for the Performing Arts', 'Central Park Carousel', 'MoMA', "Cleopatra's Needle"}
places, had = [], set()
for e in osm:
    n = tags(e).get('name')
    if n in PLACES and n not in had and ('tourism' in tags(e) or 'historic' in tags(e) or 'leisure' in tags(e)):
        p = xz(e) if e['type'] == 'node' else tuple(np.mean([xz(q) for q in e['geometry']], 0)) if 'geometry' in e else tuple(np.mean(rings(e)[0], 0)) if rings(e) else None
        if p and to_road(*p, 6) < 250: had.add(n); places.append([n, round(p[0]), round(p[1])])
print('missing places', PLACES - had)
STEP = 24; xs = [p[0] for p in A]; zs = [p[1] for p in A]; x0, z0 = int(min(xs) // STEP - 12) * STEP, int(min(zs) // STEP - 12) * STEP; w, h = int((max(xs) - x0) // STEP + 13), int((max(zs) - z0) // STEP + 13)
high = [round(ground(x0 + i * STEP, z0 + j * STEP) * 5) for j in range(h) for i in range(w)]
city = {'schema': 1, 'id': 'newyork', 'name': 'New York', 'lat': LAT0, 'lon': LON0, 'turn': round(TURN, 4),
        'credit': 'Streets and buildings © OpenStreetMap contributors, ODbL 1.0 (openstreetmap.org/copyright). Heights: USGS 3DEP.',
        'dem': {'x': x0, 'z': z0, 'step': STEP, 'w': w, 'h': h, 'd': [high[0]] + [b - a for a, b in zip(high, high[1:])]},
        'nodes': len(nodes), 'edges': [[n, a, b, wide, park, packed(p), air] for n, a, b, wide, park, p, air in out_edges],
        'buildings': solid, 'green': green, 'water': water, 'trees': packed(trees), 'places': places}
json.dump(city, open(sys.argv[3], 'w', encoding='utf8', newline='\n'), ensure_ascii=False, separators=(',', ':'))
km = sum(math.dist(p[:2], q[:2]) for e in out_edges for p, q in zip(e[5], e[5][1:])) / 1000
print('km', round(km, 1), 'junctions', len(nodes), 'edges', len(edges), 'trees', len(trees), 'places', len(places), 'dem', w, h)

# The two requests (run once, by hand):
#   https://overpass-api.de/api/interpreter  data=[out:json][timeout:110];( way[highway~"^(primary|secondary|tertiary|residential|unclassified|pedestrian|service|cycleway|living_street)(_link)?$"](B);
#     way[building](B); relation[building](B); way["building:part"](B); way[natural=water](B); relation[natural=water](B); way[leisure~"^(park|garden|pitch)$"](B); relation[leisure=park](B);
#     node[natural=tree](B); node[tourism][name](B); way[tourism][name](B); way[historic][name](B); );out body geom;     with B = 40.7470,-73.9960,40.8010,-73.9480
#   https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage?bbox=-73.9970,40.7460,-73.9470,40.8020&bboxSR=4326&imageSR=4326&size=530,780&format=tiff&pixelType=F32&interpolation=RSP_BilinearInterpolation&f=image
