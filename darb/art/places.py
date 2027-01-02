# The places of the road, each on a small round piece of land: the gate of an exam day, closed and open, and the oasis where nothing is
# left to do. places.py -- <gate|gate-open|oasis>... [draft]
import os, sys; HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from bits import *
RAW = os.environ.get('BAKE_RAW', HERE + '/raw'); a = sys.argv[sys.argv.index('--') + 1:]; DRAFT = 'draft' in a

def island(R, seed=3, top=None, thick=.56):
    nr, na = 70, 220; r = np.linspace(0, 1, nr); t = np.arange(na) * 2 * np.pi / na; q, A = np.meshgrid(r, t, indexing='ij'); edge = R * (1 + .07 * (fbm(np.cos(t) * 1.6 + 5, np.sin(t) * 1.6 + 5, 1, seed) - .5)); x, y = q * edge * np.cos(A), q * edge * np.sin(A)
    z, c = sandy(x, y, seed); w = np.zeros_like(x); g = sm(.48, .66, fbm(x, y, .9, 60 + seed)); c = blend(c, '#8b9350', g * .55)
    if top: z, c, w = top(x, y, z, c, w)
    z = z - .10 * sm(.88, 1.0, q); i = (np.arange((nr - 1) * na).reshape(nr - 1, na)); j = np.roll(i, -1, 1); o = mesh('island', np.column_stack([x.ravel(), y.ravel(), z.ravel()]), [np.column_stack([i.ravel(), i.ravel() + na, j.ravel() + na, j.ravel()])], painted('earth')); paint(o, c.reshape(-1, 3), w.ravel())
    m = 26; d = np.linspace(0, 1, m); D, A = np.meshgrid(d, t, indexing='ij'); low = thick * (1 + .5 * (fbm(np.cos(t) * 2, np.sin(t) * 2, 1.2, seed + 4) - .5)); e = np.broadcast_to(edge, D.shape) * (1 - .10 * D ** 1.6 + .05 * (fbm(np.cos(A) * 4, np.sin(A) * 4 + D * 2, 1.5, seed + 5) - .5) * sm(0, .2, D)); Z = z[-1][None] - D * low
    b = fbm(np.cos(A) * 3 + 9, np.sin(A) * 3 + D * 3, .9, 83); col = np.broadcast_to(lin('#a07a52'), D.shape + (3,)).copy(); col = blend(col, '#6b4a31', sm(.34, .16, D)); col = blend(col, '#c29a6c', sm(.45, .55, D) * sm(.85, .7, D)); col = blend(col, '#8a6445', sm(.85, .97, D)); col = blend(col, '#c79a63', sm(.6, .74, b) * .6)
    i = np.arange((m - 1) * na).reshape(m - 1, na); j = np.roll(i, -1, 1); s = mesh('side', np.column_stack([(e * np.cos(A)).ravel(), (e * np.sin(A)).ravel(), Z.ravel()]), [np.column_stack([i.ravel(), j.ravel(), j.ravel() + na, i.ravel() + na])], painted('strata', .95, .9, 9, sand=.28)); paint(s, col.reshape(-1, 3))
    rng = np.random.default_rng(seed); k = 26; an = rng.uniform(0, 2 * np.pi, k); ed = np.interp(an, t, edge); dd = rng.uniform(.2, .8, k); many('stones', ball(6, 9, .7), np.column_stack([np.cos(an) * ed * (1 - .10 * dd ** 1.6), np.sin(an) * ed * (1 - .10 * dd ** 1.6), -.14 - dd * thick]), rng.normal(size=(k, 3)), rng.normal(size=(k, 3)), rng.uniform(.05, .13, k), rough('stone', ['#a08c74', '#c4b196', '#ddcfb8'], 8))
def tufts(rng, xy, tall=.34, n=26):
    b = np.repeat(np.column_stack([xy, np.zeros(len(xy))]), n, 0) + rng.normal(size=(len(xy) * n, 3)) * V(.06, .06, 0); d = unit(rng.normal(size=b.shape) * V(.5, .5, .1) + V(0, 0, 1)); many('tufts', LANCE, b, d, rng.normal(size=d.shape), rng.uniform(.6, 1.1, len(b)) * tall, leafy('grass', ['#6f8a3d', '#8fa653', '#b3bd72'], through=.4))

def gate(open=False):
    m = mud(); m2 = mud('mud 2', ('#ad7a4e', '#bd8c5e', '#cfa276')); white = plain('plaster', '#f3e8d2', .85, .2); wood = rough('wood', ['#4a3120', '#6f4b30', '#8f6641'], 6, (1, 1, .22)); dark = plain('window', '#2a1a12', .8); rng = np.random.default_rng(3)
    def path(x, y, z, c, w): k = sm(.95, .55, np.abs(x + .12 * np.sin(y * 1.3))); c = blend(c, '#e3c99f', k * .85); return z - .03 * k, c, w
    island(2.95, 5, path)
    for s in (-1, 1):
        x0, x1 = sorted((s * .82, s * 2.02)); softbox(f'tower{s}', (x0, -.62, 0), (x1, .62, 3.15), m, .12, .05, .025)
        for p, q in (((x0 + .1, -.5), (x1 - .1, -.5)), ((x1 - .12, -.45), (x1 - .12, .5)), ((x0 + .12, -.45), (x0 + .12, .5)), ((x0 + .1, .5), (x1 - .1, .5))): teeth(f't{s}{p}', p, q, 3.08, m, white, .40, .38, .46, .2)
        holes(f'row{s}', np.array([(s * 1.42 + .27 * i, -.615, 2.44) for i in (-1, 0, 1)]), V(1, 0, 0), .24, dark); holes(f'up{s}', np.array([(s * 1.42 + .27 * i, -.612, 2.70) for i in (-.5, .5)]), V(1, 0, 0), .24, dark)
        add('cube', (s * 1.42, -.625, 1.45), (.13, .05, .30), mat=dark); add('cube', (s * 1.42, -.62, 1.45), (.22, .035, .39), mat=white, bevel=.03)
    softbox('lintel', (-1.0, -.42, 2.02), (1.0, .42, 2.72), m2, .07, 0, .015, .1, True); teeth('mid', (-.8, -.3), (.8, -.3), 2.66, m2, white, .40, .38, .42, .2); holes('over', np.array([(-.6 + .3 * i, -.43, 2.28) for i in range(5)]), V(1, 0, 0), .24, white)
    for s in (-1, 1): add('cube', (s * .82, -.40, 1.02), (.06, .08, 1.04), mat=white, bevel=.03)
    add('cube', (0, -.40, 2.06), (.88, .08, .07), mat=white, bevel=.03)
    def leaf(s, turn):  # one of the two, from its hinge inwards: painted triangles in rows, and iron studs
        import mathutils; before = set(bpy.data.objects); add('cube', (-s * .385, 0, 1.0), (.385, .045, .99), mat=wood, bevel=.015)
        for j, (c, z) in enumerate((('#c8472f', .18), ('#f0b64a', .58), ('#2f7f78', .98), ('#c8472f', 1.38), ('#f0b64a', 1.72))): holes(f'd{s}{j}', np.array([(-s * (.16 + .23 * i), -.055, z) for i in range(3)]), V(1, 0, 0), .21, plain(f'paint{s}{j}', c, .6))
        tubes(f'studs{s}', [(np.array([(-s * .03, -.06, z), (-s * .74, -.06, z)]), [.024, .024]) for z in (.10, .50, .90, 1.30, 1.66, 1.95)], plain(f'iron{s}', '#2b2320', .4), 1)
        M = mathutils.Matrix.Translation((s * .78, -.30, 0)) @ mathutils.Matrix.Rotation(turn, 4, 'Z')
        for o in set(bpy.data.objects) - before: o.matrix_world = M @ o.matrix_world
    leaf(1, math.radians(112) if open else 0); leaf(-1, math.radians(-112) if open else 0)
    if open: put(lambda: KINDS[5](.52, 3), (-1.02, 1.55, 0), .60)
    xy = rng.uniform(-2.6, 2.6, (400, 2)); r = np.hypot(*xy.T); xy = xy[(r < 2.65) & (np.abs(xy[:, 0]) > 1.1) & (np.abs(xy[:, 1]) > .85)][:13]; tufts(rng, xy)
    for x, y in ((2.35, -.95), (-2.3, -1.05)): khuzama(rng, np.column_stack([x + rng.normal(size=5) * .13, y + rng.normal(size=5) * .13, np.zeros(5)]), 1.0)

def oasis():
    rng = np.random.default_rng(6); cx, cy, R = .55, -.75, 1.22
    def pool(x, y, z, c, w):
        d = np.hypot((x - cx) * .92, (y - cy) * 1.12) - R * (1 + .22 * (fbm(x, y, .9, 44) - .5)); inn = sm(.10, -.16, d); near = np.exp(-(np.maximum(d, 0) / .34) ** 2); c = blend(c, '#6f8f3e', near * .9); c = blend(c, '#5b4128', np.exp(-(d / .10) ** 2) * .8); c = blend(c, '#3c6a62', inn); z = z * (1 - inn) - .26 * inn + .05 * near * (1 - inn); return z, c, np.maximum(w, near * .5)
    island(2.75, 8, pool)
    n = N('pool'); p = n.node('BsdfPrincipled', Roughness=.06); q = n.node('TexGradient', _gradient_type='SPHERICAL'); mp = n.node('Mapping'); n.put(mp, 'Vector', n.where('Object')); mp.inputs['Scale'].default_value = (.80, .80, .80); n.put(q, 'Vector', mp.outputs[0]); n.put(p, 'Base Color', n.ramp(q, [(0, srgb('#8fe0dc')), (.25, srgb('#45b8cf')), (.8, srgb('#1c7fa8'))])); n.put(p, 'Specular IOR Level', .9); n.put(p, 'Normal', n.bump(n.noise(3.2, 3, .5, n.where('Object')), .12, .02)); add('cylinder', (cx, cy, -.10), (1.10, .92, 1), mat=n.done(p), vertices=64, radius=R * 1.06, depth=.01)
    put(lambda: KINDS[5](.86, 3), (-.85, .75, 0), .74); put(lambda: KINDS[5](.34, 5), (1.35, 1.15, 0), .72)
    an = rng.uniform(0, 2 * np.pi, 60); xy = np.column_stack([cx + np.cos(an) * R * 1.18 / .92, cy + np.sin(an) * R * 1.18 / 1.12]) + rng.normal(size=(60, 2)) * .08; xy = xy[np.hypot(*xy.T) < 2.5]; tufts(rng, xy[:24], .36); khuzama(rng, np.column_stack([xy[24:38], np.zeros(len(xy[24:38]))]), 1.0)
    k = 9; an = rng.uniform(0, 2 * np.pi, k); many('rocks', ball(7, 10, .7), np.column_stack([cx + np.cos(an) * R * 1.05 / .92, cy + np.sin(an) * R * 1.05 / 1.12, np.zeros(k)]), rng.normal(size=(k, 3)) * V(1, 1, 0), V(0, 0, 1), rng.uniform(.09, .19, k), rough('rocks', ['#a08c74', '#c4b196', '#ddcfb8'], 8))

AIM, EL = 27, 24
def points(objs):
    dg = bpy.context.evaluated_depsgraph_get(); got = []
    for o in objs:
        M = np.array(o.matrix_world)
        if o.type == 'MESH': me = o.evaluated_get(dg).data; v = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', v); v = v.reshape(-1, 3)
        elif o.type == 'CURVE': v = np.concatenate([np.array([tuple(p.co)[:3] for p in s.points]) for s in o.data.splines])
        else: continue
        got.append(v @ M[:3, :3].T + M[:3, 3])
    return np.concatenate(got)
os.makedirs(f'{RAW}/day', exist_ok=True)
for nm in [x for x in a if x != 'draft']:
    px = 224 if DRAFT else 288; fresh(px, px, 32 if DRAFT else 160); light('day', AIM); {'gate': lambda: gate(), 'gate-open': lambda: gate(True), 'oasis': oasis}[nm](); bpy.context.view_layer.update(); p = points([o for o in bpy.data.objects if o.type in ('MESH', 'CURVE')])
    e, z = math.radians(EL), math.radians(AIM - 90); right = V(-math.sin(z), math.cos(z), 0); up = V(-math.cos(z) * math.sin(e), -math.sin(z) * math.sin(e), math.cos(e)); u, v = p @ right, p @ up; wide = max(u.max() - u.min(), v.max() - v.min()) * 1.03; mid = right * (u.max() + u.min()) / 2 + up * (v.min() + wide / 1.03 / 2); camera(tuple(mid), 60, EL, AIM, ortho=wide); shot(f'{RAW}/day/place-{nm}.png'); print(nm, 'wide', round(wide, 2), 'tall', round(v.max() - v.min(), 2))
