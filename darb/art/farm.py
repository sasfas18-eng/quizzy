# The land of the farm in metres: its ground, the basins its trees stand in, and the plants that grow between them.
from trees import *
P = 14.0                                        # the yard of the house, as long as it is wide
ELEV, AZ = 38.0, 45.0                           # where the farm is looked at from: +x is down to the right, +y is up to the right
H = P / 2; S0 = 5.4                             # half of it, and how far its trodden middle goes

_lat = {}
def noise2(x, y, scale, seed=0):
    """Smooth noise in 0…1."""
    if seed not in _lat: _lat[seed] = np.random.default_rng(1000 + seed).random((256, 256))
    L = _lat[seed]; u, v = np.asarray(x) * scale, np.asarray(y) * scale; i, j = np.floor(u).astype(int), np.floor(v).astype(int); a, b = u - i, v - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); g = lambda p, q: L[p % 256, q % 256]
    return (g(i, j) * (1 - a) + g(i + 1, j) * a) * (1 - b) + (g(i, j + 1) * (1 - a) + g(i + 1, j + 1) * a) * b
def fbm(x, y, scale, seed=0, n=4): return sum(noise2(x, y, scale * 2 ** k, seed + k) * .5 ** k for k in range(n)) / sum(.5 ** k for k in range(n))
sm = lambda a, b, x: np.clip((x - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((x - a) / (b - a), 0, 1))
lin = lambda h: np.array(srgb(h))
def blend(c, h, w): return c * (1 - w[..., None]) + lin(h) * w[..., None]

def painted(name, rough=.92, bump=.5, fine=26, wet=True, sand=.35):
    """A material whose colour comes with the mesh; the colour's fourth number says how wet it is."""
    n = N(name); a = n.node('VertexColor', _layer_name='c'); f = n.noise(fine, 4, .65, n.where('Object')); g = n.noise(fine * 4, 2, .5, n.where('Object')); tone = n.ramp(f, [(.25, (1 - sand,) * 3), (.75, (1 + sand,) * 3)]); col = n.mix(1.0, a.outputs[0], tone, 'MULTIPLY'); p = n.node('BsdfPrincipled'); n.put(p, 'Base Color', col)
    n.put(p, 'Roughness', n.math('SUBTRACT', rough, n.math('MULTIPLY', a.outputs[1], .55))); n.put(p, 'Specular IOR Level', .35); h = n.math('ADD', f.outputs[0], n.math('MULTIPLY', g.outputs[0], .4)); n.put(p, 'Normal', n.bump(h, bump, .03)); return n.done(p)
def paint(o, c, w=None):
    at = o.data.color_attributes.new('c', 'FLOAT_COLOR', 'POINT'); at.data.foreach_set('color', np.column_stack([c, np.zeros(len(c)) if w is None else w]).astype(np.float32).ravel())

def sheet(f, n=280, side=P):
    """A square of ground: f(x, y) gives its height, colour and wetness."""
    t = np.linspace(-side / 2, side / 2, n); x, y = np.meshgrid(t, t, indexing='ij'); z, c, w = f(x, y); i = np.arange((n - 1) * n).reshape(n - 1, n)[:, :-1].ravel(); q = np.column_stack([i, i + n, i + n + 1, i + 1]); return np.column_stack([x.ravel(), y.ravel(), z.ravel()]), q, c.reshape(-1, 3), w.ravel()

PATH = ['#c9a878', '#dcc095', '#b8946a']
def sandy(x, y, seed=3):
    a = fbm(x, y, .55, seed); b = fbm(x, y, 2.2, seed + 9); c = np.broadcast_to(lin(PATH[0]), x.shape + (3,)).copy(); c = blend(c, PATH[1], sm(.45, .7, a)); c = blend(c, PATH[2], sm(.52, .75, b) * .8); e = np.minimum(H - np.abs(x), H - np.abs(y)); k = sm(0, .8, e); return .05 * (b - .5) * k, c
# ---- the land: cells of 7 m that join on every side. What is drawn on them comes again after two cells, so four of them make it all.
CELL = 7.0; TURN = 2 * CELL
def pnoise(x, y, waves, seed=0):
    """Smooth noise in 0…1 that comes again after TURN metres, with so many waves in them."""
    if seed not in _lat: _lat[seed] = np.random.default_rng(1000 + seed).random((256, 256))
    L = _lat[seed]; u, v = np.asarray(x) * waves / TURN, np.asarray(y) * waves / TURN; i, j = np.floor(u).astype(int), np.floor(v).astype(int); a, b = u - i, v - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); g = lambda p, q: L[p % waves % 256, q % waves % 256]
    return (g(i, j) * (1 - a) + g(i + 1, j) * a) * (1 - b) + (g(i, j + 1) * (1 - a) + g(i + 1, j + 1) * a) * b
def pfbm(x, y, waves, seed=0, n=4): return sum(pnoise(x, y, waves * 2 ** k, seed + k) * .5 ** k for k in range(n)) / sum(.5 ** k for k in range(n))
SPOTS = [(sx * CELL / 4, sy * CELL / 4) for sx in (-1, 1) for sy in (-1, 1)]  # where trees may stand in a cell
def meadow_top(ox, oy):
    """Sand with the green of a wet winter on it."""
    def f(x, y):
        X, Y = x + ox, y + oy; a = pfbm(X, Y, 7, 3); b = pfbm(X, Y, 30, 12); c = np.broadcast_to(lin(PATH[0]), x.shape + (3,)).copy(); c = blend(c, PATH[1], sm(.45, .7, a)); c = blend(c, PATH[2], sm(.52, .75, b) * .8); z = .05 * (b - .5)
        g = sm(.36, .58, pfbm(X, Y, 6, 60)); fine = pfbm(X, Y, 34, 61); c = blend(c, '#87934c', g * .78); c = blend(c, '#5f7a39', g * sm(.46, .66, fine) * .8); c = blend(c, '#a9ab5f', g * sm(.56, .74, pfbm(X, Y, 19, 64)) * .55); return z + g * .05 * fine, c, np.zeros_like(x)
    return f
def basin_top(wet):
    """Where a tree is planted: a ring of earth, and the day it is planted the water still stands in it."""
    def f(x, y):
        a = fbm(x, y, 2.2, 12); c = np.broadcast_to(lin(PATH[0]), x.shape + (3,)).copy(); c = blend(c, PATH[2], sm(.5, .75, a) * .7); z = .03 * (a - .5); r = np.hypot(x, y) * (1 + .10 * (fbm(x, y, 1.1, 66) - .5)); inn = sm(.84, .62, r); ring = np.exp(-((r - .88) / .17) ** 2)
        z = z * (1 - inn) - .10 * inn + inn * .05 * (fbm(x, y, 4, 62) - .5) + ring * .13; c = blend(c, '#4b3223' if wet else '#8a6340', inn); c = blend(c, '#a98459', ring * .9); return z, c, inn * (.8 if wet else 0)
    return f
def pool(r=.60, z=-.075):
    n = N('water'); p = n.node('BsdfPrincipled', Roughness=.05); n.put(p, 'Base Color', srgb('#4b8f96')); n.put(p, 'Specular IOR Level', .9); q = n.noise(3.2, 2, .5, n.where('Object')); n.put(p, 'Normal', n.bump(q, .2, .05)); a = np.arange(40) * 2 * np.pi / 40; R = r * (1 + .05 * np.sin(a * 3 + 1)); mesh('pool', np.concatenate([[(0, 0, z)], np.column_stack([np.cos(a) * R, np.sin(a) * R, np.full(40, z)])]), [np.column_stack([np.zeros(40, int), 1 + np.arange(40), 1 + (np.arange(40) + 1) % 40])], n.done(p), False)

def block(top, seed=0, thick=1.35):
    """The ground of a cell, and the two sides of earth that show under it."""
    v, q, c, w = sheet(top); o = mesh('ground', v, [q], painted('earth')); paint(o, c, w); n = 150; m = 26
    for k in range(2):  # k 0: the side at x = +H, to the lower right; 1: at y = −H, to the lower left
        t = np.linspace(-H, H, n); d = np.linspace(0, 1, m); T, D = np.meshgrid(t, d, indexing='ij'); depth = thick * (1 + .10 * (fbm(T, T * 0 + k * 7, .5, 80) - .5) * 2); Z = -D * depth; out = .10 * (fbm(T + k * 40, Z, 1.3, 81) - .5) * sm(0, .15, D) * sm(0, .25, H - np.abs(T)) ; X, Y = (H + out, T) if k == 0 else (T, -H - out)
        b = fbm(T + k * 30, Z * 3, .8, 83); col = np.broadcast_to(lin('#a07a52'), X.shape + (3,)).copy(); layer = -Z + .12 * (fbm(T + k * 30, Z * 0, .7, 84) - .5); col = blend(col, '#6b4a31', sm(.26, .12, layer)); col = blend(col, '#c29a6c', sm(.42, .5, layer) * sm(.8, .7, layer)); col = blend(col, '#8a6445', sm(.86, .96, layer)); col = blend(col, '#c79a63', sm(.6, .74, b) * .6)
        i = np.arange((n - 1) * m).reshape(n - 1, m)[:, :-1].ravel(); f = np.column_stack([i, i + 1, i + m + 1, i + m]) if k == 0 else np.column_stack([i, i + 1, i + m + 1, i + m]); s = mesh(f'side{k}', np.column_stack([X.ravel(), Y.ravel(), Z.ravel()]), [f], painted(f'strata{k}', .95, .9, 9, sand=.28)); paint(s, col.reshape(-1, 3))
    rng = np.random.default_rng(seed + 5); stones = np.column_stack([rng.uniform(-H + .3, H - .3, 46), rng.uniform(-1.15, -.3, 46)]); half = len(stones) // 2; at = np.concatenate([np.column_stack([np.full(half, H), stones[:half]]), np.column_stack([stones[half:, 0], np.full(len(stones) - half, -H), stones[half:, 1]])]); many('stones', ball(6, 9, .7), at, rng.normal(size=at.shape), rng.normal(size=at.shape), rng.uniform(.05, .17, len(at)), rough('stone', ['#a08c74', '#c4b196', '#ddcfb8'], 8)); return o
def dress(seed=0, grass=150, pebbles=90, avoid=None):
    """Pebbles and dry grass along the paths."""
    rng = np.random.default_rng(seed); xy = rng.uniform(-H + .25, H - .25, (900, 2)); m = np.maximum(np.abs(xy[:, 0]), np.abs(xy[:, 1])); ok = (m > S0 + .45) & ~((xy[:, 0] < -S0 - .3) & (xy[:, 0] > -S0 - 1.0)) & ~((xy[:, 1] > S0 + .3) & (xy[:, 1] < S0 + 1.0))
    if avoid: ok &= avoid(xy[:, 0], xy[:, 1])
    xy = xy[ok]; a = xy[:pebbles]; many('pebbles', ball(5, 7, .6), np.column_stack([a, np.full(len(a), .01)]), rng.normal(size=(len(a), 3)) * V(1, 1, 0), V(0, 0, 1), rng.uniform(.02, .07, len(a)), rough('pebble', ['#a8937a', '#cbb99f', '#e5d9c4'], 9)); g = xy[pebbles:pebbles + grass // 6]; k = 16; c = np.repeat(g, k, 0) + rng.normal(size=(len(g) * k, 2)) * .07; d = rng.normal(size=(len(c), 3)) * V(.45, .45, 0) + V(0, 0, 1); many('grass', LANCE, np.column_stack([c, np.zeros(len(c))]), d, rng.normal(size=d.shape), rng.uniform(.16, .36, len(c)), leafy('grass', ['#8a9448', '#a9a85a', '#c9b86e', '#6f8a3c'], through=.4))
def cell(ox, oy, seed=0, thick=1.35):
    """One cell of the land, with the two sides of earth that show at its edge."""
    h = CELL / 2; v, q, c, w = sheet(meadow_top(ox, oy), 200, CELL); o = mesh('ground', v, [q], painted('earth')); paint(o, c, w); n = 90; m = 26
    for k in range(2):  # k 0: the side at x = +h, to the lower right; 1: at y = -h, to the lower left
        t = np.linspace(-h, h, n); d = np.linspace(0, 1, m); T, D = np.meshgrid(t, d, indexing='ij'); S = T + (oy if k == 0 else ox) + k * 5; depth = thick * (1 + .10 * (pfbm(S, S * 0, 7, 80) - .5) * 2); Z = -D * depth; out = .10 * (pfbm(S, Z, 18, 81) - .5) * sm(0, .15, D); X, Y = (h + out, T) if k == 0 else (T, -h - out)
        b = pfbm(S, Z * 3, 11, 83); col = np.broadcast_to(lin('#a07a52'), X.shape + (3,)).copy(); layer = -Z + .12 * (pfbm(S, Z * 0, 10, 84) - .5); col = blend(col, '#6b4a31', sm(.26, .12, layer)); col = blend(col, '#c29a6c', sm(.42, .5, layer) * sm(.8, .7, layer)); col = blend(col, '#8a6445', sm(.86, .96, layer)); col = blend(col, '#c79a63', sm(.6, .74, b) * .6)
        i = np.arange((n - 1) * m).reshape(n - 1, m)[:, :-1].ravel(); s = mesh(f'side{k}', np.column_stack([X.ravel(), Y.ravel(), Z.ravel()]), [np.column_stack([i, i + 1, i + m + 1, i + m])], painted(f'strata{k}', .95, .9, 9, sand=.28)); paint(s, col.reshape(-1, 3))
    rng = np.random.default_rng(seed + 5); e = h - .3; r = np.column_stack([rng.uniform(-e, e, 24), rng.uniform(-1.15, -.3, 24)]); at = np.concatenate([np.column_stack([np.full(12, h), r[:12]]), np.column_stack([r[12:, 0], np.full(12, -h), r[12:, 1]])]); many('stones', ball(6, 9, .7), at, rng.normal(size=at.shape), rng.normal(size=at.shape), rng.uniform(.05, .17, len(at)), rough('stone', ['#a08c74', '#c4b196', '#ddcfb8'], 8))
    # grass, pebbles and some wild lavender, away from where trees are planted
    xy = rng.uniform(-h + .35, h - .35, (700, 2)); free = np.min([np.hypot(xy[:, 0] - a, xy[:, 1] - b) for a, b in SPOTS], axis=0) > 1.15; xy = xy[free]; a = xy[:26]; many('pebbles', ball(5, 7, .6), np.column_stack([a, np.full(len(a), .02)]), rng.normal(size=(len(a), 3)) * V(1, 1, 0), V(0, 0, 1), rng.uniform(.03, .09, len(a)), rough('pebble', ['#a8937a', '#cbb99f', '#e5d9c4'], 9))
    g = xy[30:72]; k = 20; c = np.repeat(g, k, 0) + rng.normal(size=(len(g) * k, 2)) * .10; d = rng.normal(size=(len(c), 3)) * V(.5, .5, 0) + V(0, 0, 1); many('grass', LANCE, np.column_stack([c, np.zeros(len(c))]), d, rng.normal(size=d.shape), rng.uniform(.18, .44, len(c)), leafy('grass', ['#7d8f43', '#94a552', '#b5b262', '#5f8038'], through=.4))
    for p in xy[80:80 + 2 + seed % 3]: khuzama(rng, np.column_stack([p + rng.normal(size=(5, 2)) * .22, np.zeros(5)]), .8)
    return o

# ---- lavender, which grows wild and round the house, and the wheat of the view ---------------------
# Both take the places of their plants, and g, how far they have grown.
def khuzama(rng, at, g):
    leaf = leafy('khuzama leaf', ['#6f8a63', '#87a077', '#9db38c'], through=.3); bloom = leafy('khuzama bloom', ['#5d3aa8', '#7a55c7', '#9a78de', '#b79bf0'], rough=.7, through=.35, clump=5); n = len(at); k = int(20 + 16 * g); b = np.repeat(at, k, 0); d = unit(rng.normal(size=(len(b), 3)) * V(.55, .55, .1) + V(0, 0, 1)); L = rng.uniform(.34, .5, len(b)) * (.55 + .45 * g)
    many('stems', LANCE, b, d, rng.normal(size=d.shape), L, leaf); m = 11; t = np.tile(np.linspace(.62, 1.08, m), len(b)); at2 = np.repeat(b, m, 0) + np.repeat(d * L[:, None], m, 0) * t[:, None]; many('spikes', ROUND, at2, rng.normal(size=at2.shape) + np.repeat(d, m, 0) * .6, rng.normal(size=at2.shape), .052 * (.6 + .4 * g) * np.sin(np.pi * np.clip((t - .55) / .6, .12, .95)) ** .5, bloom)
def wheat(rng, at, g):
    k = part(g, .35, 1); mixh = lambda a, b: '#' + ''.join(f'{int(int(a[q:q + 2], 16) * (1 - k) + int(b[q:q + 2], 16) * k):02x}' for q in (1, 3, 5)); straw = leafy('straw', [mixh('#6fa042', '#b98a35'), mixh('#86b556', '#d6a848'), mixh('#9fc76c', '#ecc767')], through=.4, clump=4); ear = leafy('ear', [mixh('#86b04e', '#c8912f'), mixh('#9dc064', '#e0ae45'), mixh('#b4d07c', '#f4cd6c')], rough=.6, through=.25, clump=5)
    n = int(34 + 26 * g); b = np.repeat(at, n, 0) + rng.normal(size=(len(at) * n, 3)) * V(.08, .13, 0); d = unit(rng.normal(size=b.shape) * V(.16, .16, .05) + V(.06, 0, 1)); L = rng.uniform(.55, .74, len(b)) * (.4 + .6 * g); many('stalks', LANCE, b, d, rng.normal(size=b.shape), np.column_stack([L, L * .32, L]), straw); m = 10; t = np.tile(np.linspace(0, 1, m), len(b)); tip = np.repeat(b + d * (L * .9)[:, None], m, 0); dd = np.repeat(d, m, 0); i = np.tile(np.arange(m), len(b)); a = i * 2.9; side = np.column_stack([np.cos(a), np.sin(a), np.zeros(len(a))]); E = .15 * (.5 + .5 * k); many('ears', ROUND, tip + dd * (t * E)[:, None], dd * .9 + side * .5, side, .045 * (.5 + .5 * k), ear); many('beards', LANCE, tip + dd * (t * E)[:, None], dd + side * .28, side, np.column_stack([np.full(len(t), .12 * (.3 + .7 * k)), np.full(len(t), .03), np.full(len(t), .05)]), ear)
