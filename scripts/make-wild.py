"""Makes a real island for free ride: its roads, heights, coast and houses, in the shape of Mirror Island (make-island.mjs).

  python scripts/make-wild.py <mallorca|lofoten> <folder from fetch-place.py>      writes public/cities/<id>.json

Roads follow the mapped road from place to place; a dead end gets a small loop to turn in. Needs numpy and shapely."""
import heapq, json, math, os, sys
import numpy as np, shapely
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import polygonize, unary_union
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from places import PLACES

ISLES = {
    'mallorca': dict(name='Mallorca', centre=(39.8750, 3.0000), step=60, grade=.115, snow=9999, refs=('Ma-10', 'Ma-2141', 'Ma-2210', 'Ma-2200', 'Ma-2203'),
        nodes=dict(cuber=(39.7868, 2.7990, 'Embassament de Cúber'), fork=(39.8155, 2.8236, None), calobra=(39.8505, 2.7992, 'Sa Calobra', 9), lluc=(39.8198, 2.8763, 'Lluc'), pollenca=(39.8790, 3.0160, 'Pollença'),
                   vicenc0=(39.8930, 3.0340, None), vicenc=(39.9190, 3.0560, 'Cala Sant Vicenç'), port=(39.9075, 3.0830, 'Port de Pollença'), colomer=(39.9285, 3.1110, 'Mirador Es Colomer'), formentor=(39.9605, 3.2118, 'Far de Formentor')),
        roads=[('Ma-10', 'cuber', 'fork'), ('Carretera de Sa Calobra', 'fork', 'calobra'), ('Ma-10', 'fork', 'lluc'), ('Ma-10', 'lluc', 'pollenca'), ('Ma-2200', 'pollenca', 'vicenc0'), ('Ma-2203', 'vicenc0', 'vicenc'), ('Ma-2200', 'vicenc0', 'port'), ('Carretera de Formentor', 'port', 'colomer'), ('Carretera de Formentor', 'colomer', 'formentor')],
        spots=[('Coll dels Reis', 39.8290, 2.8160), ('Nus de sa Corbata', 39.8315, 2.8140), ('Platja de Formentor', 39.9290, 3.1370)],
        biome=lambda y, wood, town, shore: 'village' if town else 'forest' if wood and y < 420 else 'coastal' if shore < 90 and y < 12 else 'tramuntana' if y > 230 or not wood and y > 120 else 'olivegrove'),
    'lofoten': dict(name='Lofoten', passes=300, centre=(67.9900, 13.2200), step=60, grade=.065, snow=380, refs=('E 10', '7708', '7596', '7598', '7592', '7602'), side=('aa', 'reine', 'hamnoy', 'fredvang', 'nusfjord'),
        nodes=dict(aa=(67.8795, 12.9800, 'Å'), reine0=(67.9370, 13.0830, None), reine=(67.9325, 13.0885, 'Reine'), hamnoy=(67.9470, 13.1330, 'Hamnøy'), fork=(68.0834, 13.1906, None), fredvang=(68.0960, 13.1560, 'Fredvang'), ramberg=(68.0905, 13.2310, 'Ramberg'), nus0=(68.0690, 13.3330, None), nusfjord=(68.0350, 13.3480, 'Nusfjord')),
        roads=[('E10', 'aa', 'reine0'), ('Reineveien', 'reine0', 'reine'), ('E10', 'reine0', 'hamnoy'), ('E10', 'hamnoy', 'fork'), ('Fredvangveien', 'fork', 'fredvang'), ('E10', 'fork', 'ramberg'), ('E10', 'ramberg', 'nus0'), ('Nusfjordveien', 'nus0', 'nusfjord')],
        spots=[('Flakstad kirke', 68.1030, 13.2990), ('Sakrisøy', 67.9405, 13.1130), ('Rambergstranda', 68.0925, 13.2420)],
        biome=lambda y, wood, town, shore: 'village' if town else 'arcticshore'),
}
id, folder = sys.argv[1], sys.argv[2]; C = ISLES[id]; lat0, lon0 = C['centre']; KX = 111320 * math.cos(math.radians(lat0)); KZ = -111132
xz = lambda lat, lon: ((lon - lon0) * KX, (lat - lat0) * KZ)
osm = json.load(open(os.path.join(folder, 'osm.json'), encoding='utf8'))['elements']; Z = np.load(os.path.join(folder, 'dem.npz')); DEM, (s_, w_, n_, e_) = Z['dem'], Z['box']
def survey(x, z):
    x, z = np.asarray(x, float), np.asarray(z, float); u = np.clip((x / KX + lon0 - w_) / (e_ - w_) * DEM.shape[1] - .5, 0, DEM.shape[1] - 1.001); v = np.clip((n_ - (z / KZ + lat0)) / (n_ - s_) * DEM.shape[0] - .5, 0, DEM.shape[0] - 1.001)
    i, j = u.astype(int), v.astype(int); a, b = u - i, v - j; return (DEM[j, i] * (1 - a) + DEM[j, i + 1] * a) * (1 - b) + (DEM[j + 1, i] * (1 - a) + DEM[j + 1, i + 1] * a) * b
line = lambda e: [xz(p['lat'], p['lon']) for p in e['geometry']]
ways = [e for e in osm if e['type'] == 'way' and 'geometry' in e]; tag = lambda e, k: e.get('tags', {}).get(k)

# ---- the roads: the shortest way between named places along the roads of the list
near, kind, on_main = {}, {}, set()
for e in ways:
    if not tag(e, 'highway'): continue
    main = tag(e, 'ref') in C['refs']  # others only to get across a roundabout or into a village
    g = [(round(p['lat'], 6), round(p['lon'], 6)) for p in e['geometry']]; tunnel, bridge = tag(e, 'tunnel') not in (None, 'no', 'culvert'), tag(e, 'bridge') not in (None, 'no')
    for a, b in zip(g, g[1:]):
        d = math.dist(xz(*a), xz(*b)) * (1 if main else 2.5); near.setdefault(a, {})[b] = d; near.setdefault(b, {})[a] = d; on_main.update((a, b) if main else ()); kind[a, b] = kind[b, a] = 'tunnel' if tunnel else 'bridge' if bridge else None
def path(a, b):
    cost, came, heap = {a: 0}, {}, [(0, a)]
    while heap:
        c, n = heapq.heappop(heap)
        if n == b: break
        if c > cost[n]: continue
        for m, d in near[n].items():
            if c + d < cost.get(m, 1e18): cost[m] = c + d; came[m] = n; heapq.heappush(heap, (c + d, m))
    out = [b]
    while out[-1] != a: out.append(came[out[-1]])
    return out[::-1]
whole, heap = set(), [min(on_main, key=lambda n: math.dist(xz(*n), xz(*list(C['nodes'].values())[0][:2])))]
while heap:  # what can be reached from the first place
    n = heap.pop(); heap += [m for m in near[n] if m not in whole]; whole |= set(near[n])
N, spot = {}, {}
for k, (lat, lon, place, *_) in C['nodes'].items():
    spot[k] = min((on_main if k not in C.get('side', ()) else near.keys()) & whole, key=lambda n: math.dist(xz(*n), xz(lat, lon))); off = math.dist(xz(*spot[k]), xz(lat, lon)); x, z = xz(*spot[k]); N[k] = [x, z, None, place]
    if off > 150: print('  far from its road:', k, round(off), 'm', spot[k])
for _ in range(4):  # a junction belongs where its roads part, not a little way along one of them
    for k in N:
        ps = [path(spot[k], spot[b if a == k else a]) for _, a, b in C['roads'] if k in (a, b)]; shared = max((next((i for i, (m, n) in enumerate(zip(p, q)) if m != n), 1) - 1 for p in ps for q in ps if p is not q), default=0)
        if shared: spot[k] = next(p for p in ps for q in ps if p is not q and p[:shared + 1] == q[:shared + 1])[shared]; N[k][:2] = xz(*spot[k])
STEP_M = 6; edges = []
for name, a, b in C['roads']:
    g = path(spot[a], spot[b]); p = np.array([xz(*q) for q in g]); s = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]; n = max(2, round(s[-1] / STEP_M)); t = np.linspace(0, s[-1], n + 1)
    q = np.c_[np.interp(t, s, p[:, 0]), np.interp(t, s, p[:, 1])]
    for _ in range(2): q[1:-1] = (q[:-2] + 2 * q[1:-1] + q[2:]) / 4
    what = [kind[g[min(len(g) - 2, max(0, int(np.searchsorted(s, v, 'right')) - 1))], g[min(len(g) - 1, max(1, int(np.searchsorted(s, v, 'right'))))]] for v in t]
    for k0, least in (('tunnel', 70), ('bridge', 18)):  # very short ones are left out
        i = 0
        while i <= n:
            j = i
            while j <= n and what[j] == k0: j += 1
            if j > i and (j - i) * STEP_M < least: what[i:j] = [None] * (j - i)
            i = max(j, i + 1)
    edges.append(dict(name=name, a=a, b=b, p=q, what=what, ds=s[-1] / n))
ends = [k for k in N if sum((e['a'] == k) + (e['b'] == k) for e in edges) == 1]
for k in N: N[k][2] = C['nodes'][k][3] if len(C['nodes'][k]) > 3 else max(3.4, float(survey(N[k][0], N[k][1])))  # the last figure: a height known better than the survey's
for e in edges:
    h = np.maximum(3.4, survey(e['p'][:, 0], e['p'][:, 1])); w = e['what']; n = len(h) - 1; i = 0
    while i <= n:  # a bridge or tunnel runs straight from end to end, a bridge over the sea a little higher in the middle
        j = i
        while j <= n and w[j] == w[i]: j += 1
        if w[i]:
            a, b = max(0, i - 2), min(n, j + 1); f = np.linspace(0, 1, b - a + 1); h[a:b + 1] = h[a] + (h[b] - h[a]) * f
            if w[i] == 'bridge': h[a:b + 1] += min(9, (b - a) * e['ds'] * .028) * np.sin(f * math.pi) ** 2
        i = j
    h[0], h[-1] = N[e['a']][2], N[e['b']][2]
    for _ in range(C.get('passes', 90)): h[1:-1] = (h[:-2] + 2 * h[1:-1] + h[2:]) / 4
    G = C['grade'] * e['ds']; up, lo = h.copy(), h.copy()  # no steeper than the real road is: between the highest road below it and the lowest above it
    for r in (range(1, n + 1), range(n - 1, -1, -1)):
        q = -1 if r[0] == 1 else 1
        for i in r: lo[i] = min(lo[i], lo[i + q] + G); up[i] = max(up[i], up[i + q] - G)
    h = (lo + up) / 2
    for _ in range(12): h[1:-1] = (h[:-2] + 2 * h[1:-1] + h[2:]) / 4
    e['h'] = np.maximum(h, 3.3)
for k in N:  # the roads that meet agree on the height
    ys = [e['h'][0 if e['a'] == k else -1] for e in edges if k in (e['a'], e['b'])]; N[k][2] = float(np.mean(ys))
    for e in edges:
        for end, i in ((e['a'], 0), (e['b'], -1)):
            if end == k: d = N[k][2] - e['h'][i]; m = min(len(e['h']), 40); f = np.linspace(1, 0, m); (e['h'].__setitem__(slice(0, m), e['h'][:m] + d * f) if i == 0 else e['h'].__setitem__(slice(-m, None), e['h'][-m:] + d * f[::-1]))
for k in ends:  # where the road ends: a drop-shaped loop
    e = next(e for e in edges if k in (e['a'], e['b'])); p = e['p'] if e['b'] == k else e['p'][::-1]; h = math.atan2(*(p[-1] - p[-4])[::-1]); x, z, y = N[k][:3]; R = 15
    c = [(0, 0), (9, 5), (20, 11), (33, 12), (42, 0), (33, -12), (20, -11), (9, -5), (0, 0)]; q = np.array([(x + u * math.cos(h) - v * math.sin(h), z + u * math.sin(h) + v * math.cos(h)) for u, v in c])
    for _ in range(2): q = np.r_[q[:1], np.array([w for a, b in zip(q, q[1:]) for w in (a * .75 + b * .25, a * .25 + b * .75)])[1:-1], q[-1:]]
    edges.append(dict(name=e['name'], a=k, b=k, p=q, what=[None] * len(q), ds=5, h=np.full(len(q), y)))

# ---- the coast: land lies to the left of a mapped coastline
frame = box(*[f(v) for f, v in ((min, [xz(s_, w_)[0], xz(n_, w_)[0]]), (min, [xz(n_, w_)[1], xz(s_, w_)[1]]), (max, [xz(s_, e_)[0]] * 2), (max, [xz(s_, w_)[1]] * 2))]).buffer(-200, join_style=2)
coast = [LineString(line(e)).simplify(3) for e in ways if tag(e, 'natural') == 'coastline']; left = [Point(((a[0] + b[0]) / 2 + (b[1] - a[1]) / L * 2, (a[1] + b[1]) / 2 - (b[0] - a[0]) / L * 2)) for c in coast for a, b in zip(c.coords, c.coords[1:]) for L in [math.dist(a, b) or 1]]
loose = {}  # a gap in the mapped coast is closed with a straight line
for c in coast:
    for q in (c.coords[0], c.coords[-1]): loose[q] = loose.get(q, 0) + 1
loose = [q for q, k in loose.items() if k % 2]; coast += [LineString([q, r]) for i, q in enumerate(loose) for r in loose[:i] if math.dist(q, r) < 300]
faces = list(polygonize(unary_union([c.intersection(frame.buffer(5)) for c in coast] + [frame.exterior]))); shapely.prepare(faces := np.array(faces)); tree = shapely.STRtree(faces); votes = np.zeros(len(faces))
def vote(points, by): points = np.array(points); i, k = tree.query(points); hit = shapely.contains(faces[k], points[i]); np.add.at(votes, k[hit], by)
vote(left, 1)
right = [Point(((a[0] + b[0]) / 2 - (b[1] - a[1]) / L * 2, (a[1] + b[1]) / 2 + (b[0] - a[0]) / L * 2)) for c in coast for a, b in zip(c.coords, c.coords[1:]) for L in [math.dist(a, b) or 1]]; vote(right, -1)
LAND = unary_union([f for f, v in zip(faces, votes) if v > 0]); lands = sorted([g for g in getattr(LAND, 'geoms', [LAND]) if g.area > 9000], key=lambda g: -g.area); LAND = unary_union(lands)
roadline = unary_union([LineString(e['p']) for e in edges])
X0, Y0, X1, Y1 = [round(v / 480) * 480 for v in (lambda b: (max(b[0], frame.bounds[0]), max(b[1], frame.bounds[1]), min(b[2], frame.bounds[2]), min(b[3], frame.bounds[3])))([v + (-3200 if i < 2 else 3200) for i, v in enumerate(roadline.bounds)])]
T = C['step']; W, H = (X1 - X0) // T + 1, (Y1 - Y0) // T + 1; shapely.prepare(roadline); gx, gz = np.meshgrid(X0 + np.arange(W) * T, Y0 + np.arange(H) * T); pts = shapely.points(gx.ravel(), gz.ravel()); shapely.prepare(LAND); on = shapely.contains(LAND, pts)
edge_ = shapely.STRtree([LineString(c) for g in lands for q in [g.exterior.coords] for c in zip(q, q[1:])]); idx, dist = edge_.query_nearest(pts, return_distance=True, all_matches=False); d = np.zeros(len(pts)); d[idx[0]] = dist
g = np.where(on, np.maximum(survey(gx.ravel(), gz.ravel()), 1.2 + np.minimum(d, 40) * .05), -np.minimum(24, 1 + d * .13))
print(id, 'land', round(LAND.area / 1e6), 'km2 grid', W, H, 'highest', round(g.max()))

# ---- houses, as turned rectangles, where the road can see them
found = []
woods = shapely.STRtree(WOOD := [Polygon(line(e)).buffer(0) for e in ways if (tag(e, 'natural') == 'wood' or tag(e, 'landuse') == 'forest') and len(e['geometry']) > 3])
for e in ways:
    b = tag(e, 'building')
    if not b or b in ('roof', 'ruins', 'no') or len(e['geometry']) < 4: continue
    p = Polygon(line(e)).buffer(0)
    if p.area < 28 or p.area > 3000: continue
    far = p.distance(roadline)
    if far > 330 or far < 4.2: continue
    r = p.minimum_rotated_rectangle
    if r.geom_type != 'Polygon' or r.distance(roadline) < 3.6: continue
    q = list(r.exterior.coords); a, b_ = math.dist(q[0], q[1]), math.dist(q[1], q[2]); turn = math.atan2(q[1][1] - q[0][1], q[1][0] - q[0][0]) + (0 if a >= b_ else math.pi / 2); L, D = max(a, b_), min(a, b_); k = p.area / (L * D); L *= math.sqrt(k); D *= math.sqrt(k)
    lv = tag(e, 'building:levels'); big = p.area; hut = b in ('garage', 'garages', 'shed', 'boathouse', 'hut', 'farm_auxiliary'); tall = float(tag(e, 'height') or 0) if str(tag(e, 'height') or '0').replace('.', '').isdigit() else 0
    hgt = tall or (float(lv) * 3 + .4 if (lv or '').isdigit() else 2.6 if hut else 3.4 if b == 'cabin' else 6.2 if id == 'mallorca' and big > 90 else 4.6); c = p.centroid
    sea = Point(c).distance(edge_.geometries[edge_.nearest(c)]); red = id == 'lofoten' and (b in ('cabin', 'boathouse') or sea < 45)
    found.append([round(c.x * 10), round(c.y * 10), round(L * 10), round(D * 10), round(turn * 100), round(min(hgt, 24) * 10), 1 if red else 2 if hut else 0])
houses = np.array([[f[0] / 10, f[1] / 10] for f in found])
# ---- what each stretch runs through
def spans(e):
    out, s = [], np.arange(len(e['p'])) * e['ds']; was = None
    marks = []
    for i, (x, z) in enumerate(e['p']):
        if i % 14 == 0 or i == len(e['p']) - 1:
            town = (np.hypot(houses[:, 0] - x, houses[:, 1] - z) < 75).sum() >= 9; P = Point(x, z); wood = len(woods.query(P.buffer(45), 'intersects')) > 0; was = C['biome'](e['h'][i], wood, town, P.distance(edge_.geometries[edge_.nearest(P)]))
        marks.append((was, e['what'][i]))
    k = 0
    while k < len(marks):  # single odd samples join their neighbours
        j = k
        while j < len(marks) and marks[j][0] == marks[k][0]: j += 1
        if j - k < 20 and k: marks[k:j] = [(marks[k - 1][0], m[1]) for m in marks[k:j]]
        k = j
    for i, (b, w) in enumerate(marks):
        if out and out[-1][1] == b and (out[-1][3] if len(out[-1]) > 3 else None) == w: out[-1][0] = round(s[i])
        else: out.append([round(s[i]), b, 'asphalt'] + ([w] if w else []))
    out[-1][0] = round(s[-1]) + 1; return out
def pack(p, k=10):
    q = [[round(float(v) * k) for v in r] for r in p]; out = []; last = [0] * len(q[0])
    for r in q: out += [a - b for a, b in zip(r, last)]; last = r
    return out
ids = list(N); D = np.round(g * 5).astype(int); rows = [[e['name'], ids.index(e['a']), ids.index(e['b']), 56, 0, pack(np.c_[e['p'], e['h']]), [], spans(e), 0] for e in edges]
window = box(X0, Y0, X0 + (W - 1) * T, Y0 + (H - 1) * T); lands = [q for l in lands for c in [l.intersection(window)] for q in getattr(c, 'geoms', [c]) if q.area > 9000]
shore = [s for l in lands if (s := l.simplify(14)).geom_type == 'Polygon' and l.distance(roadline) < 6000]
places = [[v[3], round(v[0]), round(v[1])] for v in N.values() if v[3]] + [[n, *map(round, xz(a, b))] for n, a, b in C['spots']]
for p in places:
    if Point(p[1:]).distance(roadline) > 400: print('  place far from a road', p, round(Point(p[1:]).distance(roadline)))
out = dict(schema=1, id=id, name=C['name'], kind='island', real=1, lat=lat0, lon=lon0, credit=PLACES[id]['credit'], snow=C['snow'], dem=dict(x=int(X0), z=int(Y0), step=T, w=int(W), h=int(H), d=np.diff(D, prepend=0).tolist()), nodes=len(ids), edges=rows,
           buildings=[], green=[], water=[], trees=[], places=places, land=[pack(s.exterior.coords[:-1]) for s in shore], houses=pack(found, 1))
f = f'public/cities/{id}.json'; json.dump(out, open(f, 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))
for e in edges:
    if e['a'] != e['b']: sl = np.abs(np.diff(e['h'])) / e['ds']; print(f"{e['name']:26}{e['a']:>9} {e['b']:9} {len(e['p']) * e['ds'] / 1000:5.1f} km  {e['h'][0]:.0f} to {e['h'][-1]:.0f} m, top {e['h'].max():.0f}, steepest {sl.max() * 100:.1f}%  tunnel {sum(w == 'tunnel' for w in e['what']) * e['ds']:.0f} bridge {sum(w == 'bridge' for w in e['what']) * e['ds']:.0f}")
print('km', round(sum(len(e['p']) * e['ds'] for e in edges) / 1000, 1), 'houses', len(found), 'land pieces', len(shore), 'KB', os.path.getsize(f) >> 10, {b: sum(s[1] == b for r in rows for s in r[7]) for b in {s[1] for r in rows for s in r[7]}})
