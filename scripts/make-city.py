"""Turns OpenStreetMap streets and buildings and a national height survey into one city file.

  python scripts/fetch-place.py paris <folder>         the open data, once
  python scripts/make-city.py paris <folder>           writes public/cities/paris.json

Needs numpy and shapely. The result is OpenStreetMap data, so it carries the ODbL (see
THIRD-PARTY-NOTICES.md). Street numbers are saved with rides: do not make a city again
that people already ride in (New York) without a new id for its streets.

Metres, x to the east and z to the south; whole numbers are decimetres."""
import collections, json, math, os, sys
import numpy as np
from shapely import STRtree
from shapely.geometry import LineString, MultiPolygon, Point, Polygon, box as Box
from shapely.ops import polygonize, unary_union
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from places import PLACES
from cities import CITIES

ID, DATA = sys.argv[1], sys.argv[2]; C = CITIES[ID]; AREA = PLACES[ID]
LAT0, LON0 = C['centre']; KX, KZ = 111320 * math.cos(math.radians(LAT0)), -111132
osm = json.load(open(os.path.join(DATA, 'osm.json'), encoding='utf8'))['elements']
z_ = np.load(os.path.join(DATA, 'dem.npz')); dem = np.maximum(z_['dem'].astype(float), C.get('floor', -50)) * (0 if 'flat' in C else 1) + C.get('flat', 0); SOUTH, WEST, NORTH, EAST = z_['box']
dx_, dz_ = (EAST - WEST) / dem.shape[1], (NORTH - SOUTH) / dem.shape[0]
tags = lambda e: e.get('tags', {})
xy = lambda lat, lon: ((lon - LON0) * KX, (lat - LAT0) * KZ)
xz = lambda p: xy(p['lat'], p['lon'])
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

# ---- where one can ride
RIDE = unary_union([Polygon([xy(lat, lon) for lon, lat in p]) for p in AREA['ride']]); import shapely; shapely.prepare(RIDE)
def rideable(x, z): return shapely.contains_xy(RIDE, x, z)
STREETS = {k + l for k in C.get('streets', ('primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'living_street')) for l in ('', '_link')}
DRIVES, NOT = C.get('drives', set()), C.get('without', ())
where, ways = {}, []
for e in osm:
    t = tags(e)
    if e['type'] != 'way' or 'highway' not in t or t.get('area') == 'yes': continue
    if not (t['highway'] in STREETS or t.get('name') in DRIVES) or t.get('name', '') in NOT or t.get('tunnel', 'no') not in ('no', 'building_passage') or t.get('access') in ('private', 'no'): continue
    pts = [xz(p) for p in e['geometry']]; run = []
    for n, p in zip(e['nodes'], pts):
        where[n] = p
        if rideable(*p): run.append(n)
        else:
            if len(run) > 1: ways.append((run, t))
            run = []
    if len(run) > 1: ways.append((run, t))

CLOSED = C.get('closed', ())  # motorways nobody rides on, drawn where they stand on pillars
fixed = {}  # heights given by hand
name_of = (lambda t: t.get('name:en') or t.get('name', '')) if C.get('english') else (lambda t: t.get('name', ''))
def place(lat, lon): x, z = xy(lat, lon); return min(where, key=lambda n: math.dist(where[n], (x, z)))
for k, (title, more, line) in enumerate(C.get('extra', [])):  # roads laid by hand; a number stands for the map's junction nearest to it
    ids = []
    for i, q in enumerate(line):
        if q[0] == 'join': used_ = {n for run, _ in ways for n in run}; x, z = xy(*q[1:]); ids.append(min((n for n in used_ if n in where), key=lambda n: math.dist(where[n], (x, z)))); continue
        if q[0] == 'same': ids.append(ids[q[1]]); continue
        where[('x', k, i)] = xy(*q[:2]); ids.append(('x', k, i))
    fixed.update({n: q[2] for n, q in zip(ids, line) if len(q) > 2 and q[0] != 'join'})
    ways.append((ids, {'highway': 'tertiary', 'name': title, 'laid': 1, **more}))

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
measured = {}  # a survey's heights, for buildings OpenStreetMap has none for: by where they are, and much the same size
if os.path.exists(os.path.join(DATA, 'heights.json')):
    for lon, lat, h, w_, d_ in json.load(open(os.path.join(DATA, 'heights.json'))): x, z = xy(lat, lon); measured.setdefault((x // 20, z // 20), []).append((x, z, h, w_ * KX, -d_ * KZ))
def survey(r):
    xs, zs = [p[0] for p in r], [p[1] for p in r]; x, z, w, d = (min(xs) + max(xs)) / 2, (min(zs) + max(zs)) / 2, max(xs) - min(xs), max(zs) - min(zs)
    l = [(abs(q[0] - x) + abs(q[1] - z) + abs(q[3] - w) + abs(q[4] - d), q[2]) for a in (-1, 0, 1) for b in (-1, 0, 1) for q in measured.get((x // 20 + a, z // 20 + b), [])]
    return min(l)[1] if l and min(l)[0] < 30 else None
SIGHTS = [(k, *xy(a, b), *xy(c, d), r) for k, a, b, c, d, r in C.get('sights', [])]  # drawn by landmarks.js: the plain shapes there are left out
kept = []
for r, t, part in shapes:
    mx, mz = np.mean(r, 0)
    if any(math.hypot(mx - x, mz - z) < q and abs(area(r)) < 9 * q * q for _, x, z, _, _, q in SIGHTS): continue
    if not part:
        inside = sum(a for c in cells(r) for x, z, a in parts.get(c, []) if holds(r, x, z))
        if inside > .5 * abs(area(r)): continue
    h = number(t, 'height') or survey(r) or (number(t, 'building:levels', 0) * 3.4) or C['usual'](abs(area(r)), r)
    if abs(area(r)) < 60: h = min(h, 2.2 * math.sqrt(abs(area(r))) + 2)  # a small hut is not a tower
    kept.append([r, t, h, number(t, 'min_height', 0) or number(t, 'building:min_level', 0) * 3.5])
index = collections.defaultdict(list)
for i, b in enumerate(kept):
    if b[3] < 4 and b[2] > 3:
        for c in cells(b[0]): index[c].append(i)
def indoors(x, z): return any(holds(kept[i][0], x, z) for i in index[(x // CELL, z // CELL)])

# ---- the network: pieces between places where roads meet; no dead ends, all of it connected
key = lambda a, b: (a, b) if str(a) < str(b) else (b, a)
links = {}  # (a, b) -> tags, one entry per straight bit
for run, t in ways:
    for a, b in zip(run, run[1:]):
        if a == b: continue
        (x, z), (c, d) = where[a], where[b]; n = max(1, int(math.dist((x, z), (c, d)) // 4))
        if sum(indoors(x + (c - x) * i / n, z + (d - z) * i / n) for i in range(n + 1)) > max(1, n * .3) and 'laid' not in t: continue
        links.setdefault(key(a, b), t)
def neighbours():
    m = collections.defaultdict(set)
    for a, b in links: m[a].add(b); m[b].add(a)
    return m
near = neighbours(); seen, best, joined = set(), [], []
for n in near:
    if n in seen: continue
    group, todo = [], [n]; seen.add(n)
    while todo:
        q = todo.pop(); group.append(q)
        for r in near[q]:
            if r not in seen: seen.add(r); todo.append(r)
    joined.append(group)
    if len(group) > len(best): best = group
for g in joined:
    l = {links[key(a, b)].get('name') for a in g for b in near[a]}
    if g is not best and l & {e[0] for e in C.get('extra', [])}: print('NOT JOINED', l, len(g))
best = set(best); links = {k: t for k, t in links.items() if k[0] in best}
def no_ends():  # a road that leads nowhere is left out, so nobody gets stuck
    global links
    while True:
        near = neighbours(); ends = {n for n in near if len(near[n]) == 1}
        if not ends: return near
        links = {k: t for k, t in links.items() if k[0] not in ends and k[1] not in ends}
near = no_ends()
for _ in range(6):  # junctions a few steps apart are one junction to somebody on a bike
    meet = {n for n in near if len(near[n]) != 2}; gone = {}
    for a in meet:
        for b in near[a]:
            path, far = [a, b], math.dist(where[a], where[b])
            while path[-1] not in meet and far < 11: path.append(next(n for n in near[path[-1]] if n != path[-2])); far += math.dist(where[path[-2]], where[path[-1]])
            if far < 11 and path[-1] in meet and path[-1] != a and not gone.keys() & set(path) and a not in gone.values() and path[-1] not in gone.values() and not any('laid' in links[key(p, q)] for p, q in zip(path, path[1:])): gone.update({n: a for n in path[1:]})
    if not gone: break
    links = {key(gone.get(a, a), gone.get(b, b)): t for (a, b), t in links.items() if gone.get(a, a) != gone.get(b, b)}; near = no_ends()
tag = lambda a, b: links[key(a, b)]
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
    spot = {path[0]: 0}
    for a, b in zip(path, path[1:]):
        (x, z), (c, d) = where[a], where[b]; n = max(1, round(math.dist((x, z), (c, d)) / C.get('bit', 10))); tt = tag(a, b)
        off = 'bridge' in tt or 'tunnel' in tt or tt.get('layer', '0') != '0' or ('laid' in tt and b in fixed)
        for i in range(1, n + 1):
            last = i == n and b == path[-1]
            ids.append(at[b] if last else sample(x + (c - x) * i / n, z + (d - z) * i / n, 0 if off else 1))
        if off:
            for i in ids[-n - 1:-1]: line[i][3] = 0
        spot[b] = len(ids) - 1
    for a, b in zip(ids, ids[1:]): link[a].add(b); link[b].add(a)
    for n, i in spot.items():
        if n in fixed: line[ids[i]][2:] = [fixed[n], 20]
    laid.append(ids)
A = np.array(line); N = len(A); I = np.array([a for a in link for _ in link[a]]); J = np.array([b for a in link for b in link[a]])
size = 1 / np.maximum(1, np.hypot(*(A[I, :2] - A[J, :2]).T)); push = np.zeros(N)
def settle(y, times):
    L = C.get('smooth', 60.0)
    for _ in range(times):
        s, w = np.bincount(I, size * y[J], N), np.bincount(I, size, N); k = L
        y = (A[:, 3] * (A[:, 2] + push) + k * s) / (A[:, 3] + k * w)
    return y
y = settle(A[:, 2].copy(), 3000)
def spans(ids):  # the runs of a street that are on a bridge, with a sample of solid ground either side
    out, run, last = [], [], None
    if 'hump' not in C: return out
    for n in ids:
        if A[n, 3] == 0: run.append(n); continue
        if len(run) > 1 and last is not None: out.append([last] + run + [n])
        run, last = [], n
    return out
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
for run in (r for ids in laid for r in spans(ids)):  # canal bridges arch a little
    for i, n in enumerate(run[1:-1]): y[n] += C['hump'] * min(1, len(run) / 9) * math.sin(math.pi * (i + 1) / (len(run) - 1))
slope = np.abs(y[I] - y[J]) * size; k_ = np.argsort(-slope)[:6]; print('steep at', [(round(A[I[i], 0]), round(A[I[i], 1]), round(float(slope[i]), 2)) for i in k_]); print('steepest', round(float(slope.max()), 3), 'samples over 8%', int((slope > .08).sum() / 2))

WIDE = C.get('wide', {'primary': 17, 'secondary': 14, 'tertiary': 11, 'residential': 9, 'unclassified': 9}); PAVE = C.get('pave', 4.4)
near_road = unary_union([LineString([where[n] for n in path]).simplify(8).buffer(260, quad_segs=2) for path, _ in edges]).simplify(20); shapely.prepare(near_road)
def sheets(want, least, tol):  # outlines with their holes, near the roads
    out = []
    for e in osm:
        if not want(tags(e)): continue
        outer = [Polygon(r).buffer(0) for r in rings(e)]; inner = [Polygon(r).buffer(0) for r in rings({**e, 'members': [{**m, 'role': 'outer'} for m in e.get('members', []) if m.get('role') == 'inner']})] if e['type'] == 'relation' else []
        if not outer: continue
        p = unary_union(outer).difference(unary_union(inner)) if inner else unary_union(outer)
        if p.area >= least and p.intersects(near_road): out.append(p.simplify(tol))
    return out
def pieces(p): return [q for q in getattr(p, 'geoms', [p]) if q.geom_type == 'Polygon' and q.area > 20]
def plain(p):  # one outline, its holes joined to it by a cut
    line = list(p.exterior.coords)[:-1]
    for h in sorted(p.interiors, key=lambda r: min(c[0] for c in r.coords)):
        h = list(h.coords)[:-1]; i, j = min(((i, j) for i in range(len(line)) for j in range(len(h))), key=lambda k: math.dist(line[k[0]], h[k[1]])); line = line[:i + 1] + h[j:] + h[:j + 1] + line[i:]
    return line
def squares(p, size):  # cut up, so that each bit is quick to test
    x0, z0, x1, z1 = p.bounds; shapely.prepare(p)
    return [q for i in range(int(x0 // size), int(x1 // size) + 1) for j in range(int(z0 // size), int(z1 // size) + 1) for q in pieces(p.intersection(Box(i * size - .4, j * size - .4, (i + 1) * size + .4, (j + 1) * size + .4)))]
woods = unary_union(sheets(lambda t: t.get('landuse') == 'forest' or t.get('natural') == 'wood' or t.get('name') in C.get('woods', ()), 900, 3))
lawns = unary_union(sheets(lambda t: t.get('leisure') in ('park', 'garden') or t.get('landuse') == 'grass', 400, 2) + [Polygon(r).buffer(0) for e in osm if tags(e).get('leisure') == 'park' and e['type'] == 'relation' for r in rings(e)])
lawns = lawns.intersection(near_road).difference(woods); woods = woods.intersection(near_road); shapely.prepare(lawns); shapely.prepare(woods)
solid_shapes = [Polygon(k[0]) for k in kept if k[3] < 4]; tree_ = STRtree(solid_shapes)
def room(pts):  # how far the houses stand from the middle of the street, for most of it
    d = sorted(solid_shapes[tree_.nearest(Point(p))].distance(Point(p)) for p in [(q[0], q[1]) for q in pts[1:-1]] or [(pts[0][0], pts[0][1])]); return d[len(d) // 6]
wet = unary_union([p for p in sheets(lambda t: t.get('natural') == 'water' and t.get('location') != 'underground', 400, 1)]); shapely.prepare(wet)
def over_water(a, b): return shapely.contains_xy(wet, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2) or C.get('bridges', False)
out_edges, nodes = [], {n: i for i, n in enumerate(sorted(junction, key=str))}
for (path, t), ids in zip(edges, laid):
    pts = [(A[i, 0], A[i, 1], y[i]) for i in ids]; inside = np.mean([shapely.contains_xy(woods, p[0], p[1]) or shapely.contains_xy(lawns, p[0], p[1]) or shapely.distance(woods, Point(p[:2])) < 14 for p in pts]); park = t.get('name') in DRIVES or (inside > .6 and t['highway'] not in ('primary', 'secondary'))
    lanes = number(t, 'lanes'); wide = C.get('drive', 8) if park else max(C.get('least', 9), min(22, lanes * 3.3 + 2)) if lanes else WIDE.get(t['highway'].replace('_link', ''), C.get('least', 9))
    if not park: wide = max(C.get('least', 9), min(wide, 2 * (room(pts) - PAVE - .3)))
    deck = [i for i, (a, b) in enumerate(zip(ids, ids[1:])) if (a, b) in bridge or (b, a) in bridge or ((A[a, 3] == 0 or A[b, 3] == 0) and over_water(A[a], A[b]))]
    air = sorted({k for i in deck for k in range(max(0, i - 1), min(len(ids) - 1, i + 2))})
    out_edges.append([name_of(t), nodes[path[0]], nodes[path[-1]], round(wide * 10), int(park), pts, air])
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
look = C['look']
wide_at = {}
for e, ids in enumerate(laid):
    for i in ids: wide_at[i] = max(wide_at.get(i, 0), out_edges[e][3] / 10)
def road_wide(x, z):  # the widest street close by: shops go there
    c, d = int(x // 50), int(z // 50); return max([wide_at[i] for a in (c - 1, c, c + 1) for b in (d - 1, d, d + 1) for i in road.get((a, b), []) if math.hypot(A[i, 0] - x, A[i, 1] - z) < 40], default=0)
solid = []
for r, t, h, low in kept:
    if h - low < 1.5 or abs(area(r)) < 12: continue
    x, z = np.mean(r, 0); d = min([to_road(x, z)] + ([to_road(*q) for q in r[::max(1, len(r) // 12)]] if abs(area(r)) > 3000 else []))
    if not (d < C.get('seen', 150) or (h > 55 and abs(area(r)) > 120)) or abs(area(r)) > C.get('most', 60000): continue
    r = simple(r + [r[0]], .5 if d < 150 else 2)[:-1]
    if len(r) < 3: continue
    if area(r) < 0: r = r[::-1]
    base = min(ground(*p) for p in r); kind, shape = look(t, h - low, abs(area(r)), r, number, road_wide(x, z))
    if t.get('building') == 'houseboat': base, low, h, kind, shape = C['water'], 0, 3.2, 1, 0
    solid.append([round(base * 10), round(low * 10), round(h * 10), kind + 4 * shape] + packed(r))
print('buildings', len(solid), 'corners', sum((len(b) - 4) // 2 for b in solid))

# ---- parks, water, trees, places
wood = [packed(plain(q)) for p in pieces(woods) for q in squares(p, 400) if q.area > 300]; green = wood + [packed(plain(q)) for p in pieces(lawns) if p.area > 300 for q in (squares(p, 400) if p.area > 90000 else [p])]
water = []
for p in sheets(lambda t: t.get('natural') == 'water' and t.get('location') != 'underground', 200, 1.2):
    for q in pieces(p.intersection(near_road.buffer(900))):
        l = sorted(ground(*c) for c in list(q.exterior.coords)[:400]); up = C['water'] if 'water' in C and q.area > 15000 else l[len(l) // 12] - .5
        for k in squares(q, 300) if q.area > 30000 else [q]: water.append([round(up * 10)] + packed(plain(k)))
coast = [LineString([xz(p) for p in e['geometry']]) for e in osm if tags(e).get('natural') == 'coastline']
if coast:  # the sea is on the right hand of a coastline
    s_, w_, n_, e_ = AREA['box']; (x0, z1), (x1, z0) = xy(s_, w_), xy(n_, e_); frame = Box(x0, z0, x1, z1); lines = unary_union([c.intersection(frame) for c in coast] + [frame.exterior]); tree = STRtree(coast); sea = []
    for p in polygonize(lines):
        q = p.representative_point(); c = coast[tree.nearest(q)]; k = c.project(q); a, b = c.interpolate(max(0, k - 2)), c.interpolate(min(c.length, k + 2))
        if (b.x - a.x) * (q.y - a.y) - (b.y - a.y) * (q.x - a.x) > 0: sea.append(p)  # z points south, so the right hand is plus
    sea = unary_union(sea).intersection(near_road.buffer(2600)).simplify(1.5); print('sea', round(sea.area / 1e6, 1), 'km2')
    for p in pieces(sea): water += [[0] + packed(plain(k)) for k in squares(p, 300)]
trees = sorted((xz(e) for e in osm if tags(e).get('natural') == 'tree'), key=lambda p: (p[0] // 60, p[1])); had = set(); keep = []
for p in trees:  # near enough to be seen from the road, and not on top of each other
    k = (int(p[0] // 6), int(p[1] // 6))
    if k not in had and to_road(*p, 2) < C.get('trees', 60): had.add(k); keep.append(p)
trees = keep
places, want = [], dict(C['places'])  # its name on the map -> what it is called here
for e in osm:
    t = tags(e); n = next((v for v in (t.get('name'), t.get('name:en')) if v in want), None)
    if n and ('tourism' in t or 'historic' in t or 'leisure' in t or 'building' in t):
        r = rings(e) if e['type'] != 'node' else []; p = xz(e) if e['type'] == 'node' else tuple(np.mean(r[0], 0)) if r else None
        if p and to_road(*p, 6) < 260: places.append([want.pop(n), round(p[0]), round(p[1])])
for n, lat, lon in C.get('spots', []): places.append([n, *map(round, xy(lat, lon))])
print('missing places', list(want))
STEP = C.get('step', 24); xs = [p[0] for p in A]; zs = [p[1] for p in A]; x0, z0 = int(min(xs) // STEP - 12) * STEP, int(min(zs) // STEP - 12) * STEP; w, h = int((max(xs) - x0) // STEP + 13), int((max(zs) - z0) // STEP + 13)
high = [round(ground(x0 + i * STEP, z0 + j * STEP) * 5) for j in range(h) for i in range(w)]
decks = []
for e in osm if C.get('decks') else []:  # elevated roads and railways, as [width, x, z, y ...]
    t = tags(e)
    if 'geometry' not in e or 'bridge' not in t or not (t.get('highway', '').startswith('motorway') or 'railway' in t): continue
    p = LineString([xz(q) for q in e['geometry']]).intersection(near_road.buffer(250))
    for q in getattr(p, 'geoms', [p]):
        if q.geom_type != 'LineString' or q.length < 12: continue
        n = max(1, round(q.length / 14)); up = 7.5 + 5.5 * (max(1, number(t, 'layer', 1)) - 1) + (3 if 'highway' in t else 0); pts = [q.interpolate(i / n, normalized=True) for i in range(n + 1)]
        decks.append([round(10 * (number(t, 'lanes', 2) * 3.4 + 2 if 'highway' in t else 4.4)), int('railway' in t)] + packed([(c.x, c.y, ground(c.x, c.y) + up) for c in pts]))
sights = [[k, round(x, 1), round(z, 1), round(ground(x, z), 1), round(math.atan2(fx - x, fz - z), 3)] for k, x, z, fx, fz, _ in SIGHTS if k != 'nothing']  # turned so that its front looks at the second place
city = {'schema': 1, 'id': ID, 'name': C['name'], 'lat': LAT0, 'lon': LON0, 'credit': AREA['credit'], 'style': C['style'], 'pave': PAVE, 'woods': len(wood), 'cut': 1,
        'dem': {'x': x0, 'z': z0, 'step': STEP, 'w': w, 'h': h, 'd': [high[0]] + [b - a for a, b in zip(high, high[1:])]},
        'nodes': len(nodes), 'edges': [[n, a, b, wide, park, packed(p), air] for n, a, b, wide, park, p, air in out_edges],
        'buildings': solid, 'green': green, 'water': water, 'trees': packed(trees), 'places': places, 'sights': sights, **({'decks': decks} if decks else {})}
out = f'public/cities/{ID}.json'; json.dump(city, open(out, 'w', encoding='utf8', newline='\n'), ensure_ascii=False, separators=(',', ':'))
km = sum(math.dist(p[:2], q[:2]) for e in out_edges for p, q in zip(e[5], e[5][1:])) / 1000
print('km', round(km, 1), 'junctions', len(nodes), 'edges', len(edges), 'trees', len(trees), 'places', len(places), 'dem', w, h)
print('file', os.path.getsize(out) >> 10, 'KB; trees', len(trees), 'water', len(water), 'green', len(green), 'sights', len(sights))
