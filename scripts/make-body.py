"""Makes public/body.bin, the rider's body, from the MakeHuman base mesh (CC0).

Run once, by hand, with a checkout of github.com/makehumancommunity/makehuman:
    python scripts/make-body.py <checkout>/makehuman/data
Out comes one young adult of middle build in metres, facing +X, left hand at -Z,
plus what changes it (builds, faces, expressions), the joints and the weights.
src/world/body.js reads it; the layout of the file is described there.
"""
import gzip, json, sys
from pathlib import Path
import numpy as np

D = Path(sys.argv[1]); T = D / 'targets'

# ---- the mesh ----
V, groups, g = [], {}, None
for line in open(D / '3dobjs/base.obj'):
    p = line.split()
    if not p: continue
    if p[0] == 'v': V.append([float(x) for x in p[1:4]])
    elif p[0] == 'g': g = groups.setdefault(p[1], [])
    elif p[0] == 'f': g.append([int(x.split('/')[0]) - 1 for x in p[1:]])
V = np.array(V); N = len(V)

def target(name, w=1.0):
    out = np.zeros((N, 3))
    for line in open(T / (name + '.target')):
        p = line.split()
        if p and p[0][0] != '#': out[int(p[0])] += [float(x) * w for x in p[1:4]]
    return out
mix = lambda *a: sum(target(n, w) for n, w in a)

RACES = ['caucasian', 'african', 'asian']
uni = lambda sex, muscle='average', weight='average', age='young': target(f'macrodetails/universal-{sex}-{age}-{muscle}muscle-{weight}weight')
eth = lambda sex, age='young': sum(target(f'macrodetails/{r}-{sex}-{age}') for r in RACES) / 3
ideal = lambda sex: target(f'macrodetails/proportions/{sex}-young-averagemuscle-averageweight-idealproportions', 0.5)
person = lambda sex: V + uni(sex) + eth(sex) + ideal(sex)
both = lambda f: (f('male') + f('female')) / 2
side = lambda d, s: d * (V[:, :1] * s > 0.02)  # one half of the face

B = person('male')
lr = lambda n, w=1.0: target(n.replace('*', 'l'), w) + target(n.replace('*', 'r'), w)
ex = lambda n, w=1.0: target('expression/units/caucasian/' + n, w)
MORPHS = {
    'fem': person('female') - B,
    'slim': both(lambda s: uni(s, weight='min') - uni(s)),
    'heavy': both(lambda s: uni(s, weight='max') - uni(s)),
    'muscle': both(lambda s: uni(s, muscle='max') - uni(s)),
    'older': both(lambda s: uni(s, age='old') - uni(s) + eth(s, 'old') - eth(s)),
    'shoulders': target('measure/measure-shoulder-dist-incr'),
    'round': mix(('head/head-round', .9), ('head/head-fat-incr', .35)),
    'square': mix(('head/head-square', .9), ('chin/chin-width-incr', .6), ('chin/chin-bones-incr', .5)),
    'long': mix(('head/head-rectangular', .5), ('head/head-scale-vert-incr', .55), ('chin/chin-height-incr', .5)),
    'gaunt': target('head/head-fat-decr', .8) + lr('cheek/*-cheek-inner-decr', .6) + lr('cheek/*-cheek-bones-incr', .7),
    'button': mix(('nose/nose-point-up', .6), ('nose/nose-scale-vert-decr', .5), ('nose/nose-curve-concave', .5), ('nose/nose-scale-depth-decr', .3)),
    'hawk': mix(('nose/nose-hump-incr', .7), ('nose/nose-curve-convex', .5), ('nose/nose-point-down', .4), ('nose/nose-scale-depth-incr', .35)),
    'broad': mix(('nose/nose-scale-horiz-incr', .7), ('nose/nose-width3-incr', .6), ('nose/nose-point-width-incr', .6)),
    'smile': ex('mouth-corner-puller', .62) + ex('eye-left-slit', .22) + ex('eye-right-slit', .22),
    'smirk': side(ex('mouth-corner-puller', .6), 1) + ex('mouth-compression', .15),
    'frown': ex('mouth-depression', .7) + ex('eyebrows-left-down', .4) + ex('eyebrows-right-down', .4),
    'grimace': ex('mouth-retraction', .7) + ex('eye-left-slit', .5) + ex('eye-right-slit', .5) + ex('eyebrows-left-down', .6) + ex('eyebrows-right-down', .6),
}
for i, r in enumerate(RACES):  # three families of features; the middle is none of them in particular
    MORPHS[f'kin{i + 1}'] = both(lambda s: target(f'macrodetails/{r}-{s}-young') - eth(s))


# The face's sliders: each goes both ways, so one signed shape serves (half of more minus less).
def two(more, less, w=1.0): return (target(more, w) - target(less, w)) / 2
def pair(n, more='incr', less='decr', w=1.0): return two(f'{n}-{more}', f'{n}-{less}', w)
def both_sides(n, more='incr', less='decr', w=1.0): return sum(pair(n.replace('*', s), more, less, w) for s in 'lr')
EYE = 'eyes/*-eye-'
TUNE = {
    'headWidth': pair('head/head-scale-horiz'), 'headLength': pair('head/head-scale-vert'), 'headDepth': pair('head/head-scale-depth'), 'fullness': pair('head/head-fat'),
    'foreheadHeight': pair('forehead/forehead-scale-vert'), 'foreheadSlope': pair('forehead/forehead-trans', 'backward', 'forward'), 'temples': pair('forehead/forehead-temple'),
    'browHeight': pair('eyebrows/eyebrows-trans', 'up', 'down'), 'browTilt': pair('eyebrows/eyebrows-angle', 'up', 'down'), 'browDepth': pair('eyebrows/eyebrows-trans', 'forward', 'backward'),
    'eyeSize': both_sides(EYE + 'scale'), 'eyeSpace': both_sides(EYE + 'trans', 'out', 'in'), 'eyeHeight': both_sides(EYE + 'trans', 'up', 'down'),
    'eyeOpen': sum(both_sides(EYE + f'height{i}') for i in (1, 2, 3)), 'eyeTilt': both_sides(EYE + 'corner1', 'up', 'down') - both_sides(EYE + 'corner2', 'up', 'down', .5),
    'eyeLid': both_sides(EYE + 'eyefold', 'down', 'up'), 'eyeInner': both_sides(EYE + 'epicanthus', 'in', 'out'), 'eyeBags': both_sides(EYE + 'bag'),
    'noseLength': pair('nose/nose-scale-vert'), 'noseWidth': pair('nose/nose-scale-horiz'), 'noseDepth': pair('nose/nose-scale-depth'), 'noseBridge': pair('nose/nose-width1') + pair('nose/nose-width2'),
    'noseBump': pair('nose/nose-hump'), 'noseTip': pair('nose/nose-point', 'up', 'down'), 'noseTipWidth': pair('nose/nose-point-width'), 'nostrils': pair('nose/nose-nostrils-width') + pair('nose/nose-flaring'),
    'mouthWidth': pair('mouth/mouth-scale-horiz'), 'mouthHeight': pair('mouth/mouth-trans', 'up', 'down'), 'mouthDepth': pair('mouth/mouth-trans', 'forward', 'backward'), 'mouthCorners': pair('mouth/mouth-angles', 'up', 'down'),
    'upperLip': pair('mouth/mouth-upperlip-volume') + pair('mouth/mouth-upperlip-height'), 'lowerLip': pair('mouth/mouth-lowerlip-volume') + pair('mouth/mouth-lowerlip-height'), 'cupid': pair('mouth/mouth-cupidsbow'),
    'laughLines': pair('mouth/mouth-laugh-lines', 'in', 'out'), 'dimples': pair('mouth/mouth-dimples', 'in', 'out'),
    'cheekBones': both_sides('cheek/*-cheek-bones'), 'cheekFull': both_sides('cheek/*-cheek-volume'), 'cheekHollow': both_sides('cheek/*-cheek-inner', 'decr', 'incr'),
    'jawWidth': pair('chin/chin-bones'), 'jawDrop': pair('chin/chin-jaw-drop'), 'chinHeight': pair('chin/chin-height'), 'chinWidth': pair('chin/chin-width'), 'chinForward': pair('chin/chin-prominent'), 'bite': pair('chin/chin-prognathism'), 'cleft': pair('chin/chin-cleft'),
    'doubleChin': pair('neck/neck-double'), 'neckWidth': pair('neck/neck-scale-horiz'),
    'earSize': both_sides('ears/*-ear-scale'), 'earOut': both_sides('ears/*-ear-wing'), 'earHeight': both_sides('ears/*-ear-trans', 'up', 'down'), 'earLobe': both_sides('ears/*-ear-lobe'), 'earTurn': both_sides('ears/*-ear-rot', 'backward', 'forward'), 'earPoint': both_sides('ears/*-ear-shape', 'pointed', 'round'),
    'uneven': pair('eyes/l-eye-trans', 'up', 'down', .35) + pair('nose/nose-trans', 'out', 'in', .35) + side(pair('mouth/mouth-angles', 'up', 'down', .5), 1) + pair('cheek/l-cheek-volume', w=.5) + pair('chin/chin-bones', w=.3) * (V[:, :1] < 0),
}
# how much further than the source each goes, so that both ends of every slider can be seen
GAIN = dict(temples=1.8, eyeSize=1.5, eyeTilt=1.8, eyeLid=2, eyeInner=1.6, eyeBags=2.5, noseLength=1.4, noseWidth=2, noseBridge=2.2, noseBump=2.2, noseTipWidth=2.2, nostrils=1.2, mouthWidth=1.4, cupid=2, laughLines=2.2, dimples=2.2,
            cheekBones=1.5, cheekHollow=1.8, jawWidth=1.5, jawDrop=1.6, cleft=2.2, doubleChin=1.5, earPoint=1.6, earLobe=1.5, uneven=1.8, earHeight=.6, foreheadHeight=.7)
MORPHS |= {k: d * GAIN.get(k, 1) for k, d in TUNE.items()}

# ---- which points we keep ----
faces = groups['body'] + [f for k in groups if 'eyelashes' in k for f in groups[k]]
nbody = len(groups['body'])
used = np.unique([i for f in faces for i in f]); new = {int(o): k for k, o in enumerate(used)}
quads = np.array([[new[i] for i in (f if len(f) == 4 else f + [f[0]])] for f in faces], dtype=np.uint16)
lash = min(new[i] for k in groups if 'eyelashes' in k for f in groups[k] for i in f)
assert all(new[i] >= lash for k in groups if 'eyelashes' in k for f in groups[k] for i in f)

turn = lambda p: np.stack([p[..., 2], p[..., 1], -p[..., 0]], -1) * 0.1  # decimetres facing +Z to metres facing +X

# ---- joints and weights, on fewer bones ----
skel = json.load(open(D / 'rigs/default.mhskel')); W = json.load(open(D / 'rigs/default_weights.mhw'))['weights']
SETS = {'pelvis': ['root', 'spine05', 'pelvis.L', 'pelvis.R'], 'belly': ['spine04', 'spine03'], 'chest': ['spine02', 'spine01', 'breast.L', 'breast.R'], 'neck': ['neck01', 'neck02', 'neck03'], 'head': []}
HEAD = {'pelvis': 'root', 'belly': 'spine04', 'chest': 'spine02', 'neck': 'neck01', 'head': 'head'}
for s in 'LR':
    SETS |= {f'clav.{s}': [f'clavicle.{s}', f'shoulder01.{s}'], f'arm.{s}': [f'upperarm01.{s}', f'upperarm02.{s}'], f'fore.{s}': [f'lowerarm01.{s}'], f'twist.{s}': [f'lowerarm02.{s}'],
             f'hand.{s}': [f'wrist.{s}'] + [f'metacarpal{i}.{s}' for i in range(1, 5)], f'thigh.{s}': [f'upperleg01.{s}', f'upperleg02.{s}'], f'shin.{s}': [f'lowerleg01.{s}', f'lowerleg02.{s}'], f'foot.{s}': [f'foot.{s}'],
             f'toes.{s}': [b for b in W if b.startswith('toe') and b.endswith('.' + s)]}
    HEAD |= {f'clav.{s}': f'clavicle.{s}', f'arm.{s}': f'upperarm01.{s}', f'fore.{s}': f'lowerarm01.{s}', f'twist.{s}': f'lowerarm02.{s}', f'hand.{s}': f'wrist.{s}', f'thigh.{s}': f'upperleg01.{s}', f'shin.{s}': f'lowerleg01.{s}', f'foot.{s}': f'foot.{s}', f'toes.{s}': f'toe2-1.{s}'}
    for f in range(1, 6):
        for j in range(1, 4): SETS[f'f{f}{j}.{s}'] = [f'finger{f}-{j}.{s}']; HEAD[f'f{f}{j}.{s}'] = f'finger{f}-{j}.{s}'
bones = list(SETS); home = {b: k for k, v in SETS.items() for b in v}
full = np.zeros((N, len(bones)))
for b, pairs in W.items():
    k = bones.index(home.get(b, 'head'))
    for i, w in pairs: full[i, k] += w
full = full[used]; empty = full.sum(1) < 1e-6
full[empty, bones.index('head')] = 1  # eyelashes
top = np.argsort(-full, 1)[:, :4]; tw = np.take_along_axis(full, top, 1); tw /= tw.sum(1, keepdims=True)
tw8 = np.round(tw * 255).astype(int); tw8[:, 0] += 255 - tw8.sum(1)

marks = {b: skel['bones'][HEAD[b]]['head'] for b in bones}
marks |= {f'tip{f}.{s}': skel['bones'][f'finger{f}-3.{s}']['tail'] for s in 'LR' for f in range(1, 6)}
marks |= {f'eye.{s}': None for s in 'LR'} | {'crown': skel['bones']['head']['tail']}
mid = lambda P, m: P[skel['joints'][marks[m]]].mean(0) if marks[m] else P[np.unique([i for f in groups['helper-l-eye' if m[-1] == 'L' else 'helper-r-eye'] for i in f])].mean(0)
names = list(marks)
joints = lambda P: turn(np.array([mid(P, m) for m in names]))

eye = np.unique([i for f in groups['helper-l-eye'] for i in f]); E = B[eye]; ball = lambda P: float((P[eye].max(0) - P[eye].min(0))[:2].mean() / 20); radius = float((E.max(0) - E.min(0))[:2].mean() / 20)
ground = B[used][:, 1].min()
lips = np.linalg.norm(mix(('mouth/mouth-upperlip-volume-incr', 1), ('mouth/mouth-lowerlip-volume-incr', 1)), axis=1)[used]; lips = np.clip(lips / np.percentile(lips[lips > 0], 90), 0, 1)

# ---- write ----
STEP = 1 / 18000
pos = turn(B[used] - [0, ground, 0]); blocks, head = [], {'step': STEP, 'points': len(used), 'quads': len(quads), 'bodyQuads': nbody, 'lash': lash, 'bones': bones, 'marks': names, 'eyeRadius': round(radius, 5), 'morphs': []}
add = lambda a: blocks.append(np.ascontiguousarray(a).tobytes())
add(np.round(pos / STEP).astype('<i2').T); add(quads.astype('<u2').T)
add(top.astype(np.uint8).T); add(tw8.astype(np.uint8).T); add((lips * 255).astype(np.uint8))
head['joints'] = np.round(joints(B - [0, ground, 0]), 4).tolist()
for name, d in MORPHS.items():
    m = turn(d[used]); size = np.abs(m).max(1); keep = np.nonzero(size > (0.0002 if name in TUNE else 0.0004))[0]
    q = float(np.abs(m).max() / 127) or 1
    head['morphs'].append({'name': name, 'q': q, 'n': len(keep), 'eye': round(ball(B + d) - ball(B), 5), 'joints': np.round(joints(B + d) - joints(B), 4).tolist()})
    add(np.diff(keep, prepend=0).astype('<u2')); add(np.round(m[keep] / q).astype(np.int8).T)
h = json.dumps(head, separators=(',', ':')).encode(); h += b' ' * (-len(h) % 4)
raw = len(h).to_bytes(4, 'little') + h + b''.join(blocks)
out = Path(__file__).parent.parent / 'public/body.bin'; out.write_bytes(gzip.compress(raw, 9, mtime=0))
print(len(used), 'points', len(quads), 'quads', len(raw), 'raw', out.stat().st_size, 'on disk; height', pos[:, 1].max(), 'eye radius', radius, 'lips', int((lips > .3).sum()))
for n, j in zip(names, head['joints']):
    if n.endswith('.L') and n[0] != 'f' or '.' not in n: print(n, j)
