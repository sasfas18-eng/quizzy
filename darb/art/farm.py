# The farm: a plot of land in metres, its furrows, water, crops, and the mud-brick house.
from trees import *
P, F, ROWS, PITCH = 14.0, 10.8, 12, .9          # a cell, the field in it, its rows
ELEV, AZ = 38.0, 45.0                           # where the farm is looked at from: +x is down to the right, +y is up to the right
H = P / 2; S0 = F / 2                           # half a cell, half a field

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
def field_top(wet, grove=False):
    def f(x, y):
        z, c = sandy(x, y); w = np.zeros_like(x); ax, ay = np.abs(x), np.abs(y); inside = sm(S0 + .05, S0 - .12, np.maximum(ax, ay)); ruts = .5 + .5 * np.cos(2 * np.pi * (y - (S0 - PITCH / 2)) / PITCH)
        crumbs = fbm(x, y, 3.2, 21, 5); soil = np.broadcast_to(lin('#4b3223' if wet else '#9a7048'), c.shape).copy(); soil = blend(soil, '#35231a' if wet else '#7d5738', sm(.55, .35, ruts) * .9); soil = blend(soil, '#6a4a33' if wet else '#b98d60', sm(.55, .75, crumbs) * .7); z = z * (1 - inside) + inside * (-.05 + .2 * ruts ** .8 + .11 * (crumbs - .5)); c = c * (1 - inside[..., None]) + soil * inside[..., None]
        if wet: w = np.maximum(w, inside * (.35 + .65 * sm(.3, .05, ruts)))
        # the bank round the field, and the channel along its two far sides
        for d, far in ((x, -1), (y, 1)):
            o = y if d is x else x; on = sm(S0 + 1.05, S0 + .9, np.abs(o)); near = np.exp(-((d * far * -1 - (S0 + .28)) / .17) ** 2) * on; z += near * .17; c = blend(c, '#8b6a48' if wet else '#b08a60', near * .8)
            k = d * far; lane = sm(.36, .22, np.abs(k - (S0 + .62))) * sm(S0 + 1.0, S0 + .93, np.abs(o)); edge = np.exp(-((np.abs(k - (S0 + .62)) - .40) / .085) ** 2) * sm(S0 + 1.1, S0 + 1.0, np.abs(o)); z = z * (1 - lane) - lane * .2; z += edge * .13; c = blend(c, '#cdb591', edge); c = blend(c, '#57493a' if wet else '#a58660', lane); w = np.maximum(w, lane * (.6 if wet else 0))
        g = sm(.58, .72, fbm(x, y, .9, 40)) * (1 - inside) * sm(S0 + .95, S0 + 1.1, np.maximum(-x, y)); c = blend(c, '#7d8a4a', g * .6); return z, c, w
    return f
def grove_top(wet):
    def f(x, y):
        z, c = sandy(x, y); g = sm(.38, .6, fbm(x, y, .7, 60)) * sm(0, .9, np.minimum(H - np.abs(x), H - np.abs(y))); c = blend(c, '#7f8b47', g * .75); c = blend(c, '#5f7338', g * sm(.5, .7, fbm(x, y, 2.6, 61)) * .7); z += g * .04; w = np.zeros_like(x)
        for bx, by in GROVE:
            r = np.hypot(x - bx, y - by); inn = sm(.86, .66, r); ring = np.exp(-((r - .86) / .15) ** 2); z = z * (1 - inn) - .05 * inn + inn * .05 * (fbm(x, y, 4, 62) - .5); z += ring * .09; c = blend(c, '#4b3223' if wet else '#8f6742', inn); c = blend(c, '#9c774f', ring * .9); w = np.maximum(w, inn * (.8 if wet else 0))
        return z, c, w
    return f
GROVE = [(-5.1 + 3.4 * i, 5.1 - 3.4 * j) for j in range(4) for i in range(4)]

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
def water(z=-.1, loops=True):
    n = N('water'); p = n.node('BsdfPrincipled', Roughness=.06); n.put(p, 'Base Color', srgb('#3f7f86')); n.put(p, 'Specular IOR Level', .8); q = n.noise(3.2, 2, .5, n.where('Object')); n.put(p, 'Normal', n.bump(q, .25, .05)); m = n.done(p); w = .29; a = S0 + .62; e = S0 + .95
    v = [(-a - w, a + w, z), (-a + w, a - w, z), (e, a - w, z), (e, a + w, z), (-a - w, -e, z), (-a + w, -e, z)]; mesh('water', v, [np.array([(0, 1, 2, 3), (4, 5, 1, 0)])], m, False)

# ---- crops: one for each of the page's eight colours -------------------------------------------------
# Each makes about a metre of a row round (0, 0): plants stand on the ridge, g is how grown they are.
def spots(rng, n, w=.16, l=.5): t = (np.arange(n) + .5) / n * 2 * l - l; return np.column_stack([t + rng.normal(size=n) * .03, rng.normal(size=n) * w * .5, np.zeros(n) + .09])
def khuzama(rng, at, g):
    leaf = leafy('khuzama leaf', ['#6f8a63', '#87a077', '#9db38c'], through=.3); bloom = leafy('khuzama bloom', ['#5d3aa8', '#7a55c7', '#9a78de', '#b79bf0'], rough=.7, through=.35, clump=5); n = len(at); k = int(20 + 16 * g); b = np.repeat(at, k, 0); d = unit(rng.normal(size=(len(b), 3)) * V(.55, .55, .1) + V(0, 0, 1)); L = rng.uniform(.34, .5, len(b)) * (.55 + .45 * g)
    many('stems', LANCE, b, d, rng.normal(size=d.shape), L, leaf); m = 11; t = np.tile(np.linspace(.62, 1.08, m), len(b)); at2 = np.repeat(b, m, 0) + np.repeat(d * L[:, None], m, 0) * t[:, None]; many('spikes', ROUND, at2, rng.normal(size=at2.shape) + np.repeat(d, m, 0) * .6, rng.normal(size=at2.shape), .052 * (.6 + .4 * g) * np.sin(np.pi * np.clip((t - .55) / .6, .12, .95)) ** .5, bloom)
def flax(rng, at, g):
    leaf = leafy('flax leaf', ['#5f8a4a', '#7ba45c', '#93b873'], through=.4); petal = leafy('flax bloom', ['#3f78cf', '#5b95e6', '#84b6f5', '#a9cdfb'], through=.4, clump=5); k = int(24 + 14 * g); b = np.repeat(at, k, 0); d = unit(rng.normal(size=(len(b), 3)) * V(.34, .34, .1) + V(0, 0, 1)); L = rng.uniform(.42, .58, len(b)) * (.5 + .5 * g); many('stems', LANCE, b, d, rng.normal(size=d.shape), L, leaf)
    on = rng.random(len(b)) < .8 * part(g, .35, 1); c = (b + d * L[:, None])[on]; a = np.tile(np.arange(5) * 1.2566, len(c)); p = np.repeat(c, 5, 0); many('blooms', ROUND, p, np.column_stack([np.cos(a), np.sin(a), np.full(len(a), .35)]), V(0, 0, 1), .068, petal); many('hearts', ball(3, 6), c + V(0, 0, .012), V(1, 0, 0), V(0, 0, 1), .012, plain('flax heart', '#f2e6a0'))
def pumpkin(rng, at, g):
    leaf = leafy('pumpkin leaf', ['#3f7029', '#548a35', '#6ea247', '#8bb65a'], through=.4, clump=3.5); b = np.repeat(at, int(10 + 8 * g), 0); b = b + rng.normal(size=b.shape) * V(.13, .15, 0); h = rng.uniform(.1, .34, len(b)) * (.5 + .5 * g); a = rng.uniform(0, 6.283, len(b)); top = b + V(0, 0, 1) * h[:, None]; many('leaves', ROUND, top, np.column_stack([np.cos(a), np.sin(a), np.full(len(a), -.05)]), V(0, 0, 1) + .35 * rng.normal(size=b.shape), rng.uniform(.19, .3, len(b)) * (.6 + .4 * g), leaf); tubes('stalks', [(np.array([p, q]), [.008, .006]) for p, q in zip(b, top)], plain('stalk', '#8fae5a'), 1)
    k = part(g, .4, 1); verts = []; seg, rings = 30, 10
    for i in range(rings + 1):
        t = math.pi * i / rings
        for j in range(seg): a = 2 * math.pi * j / seg; r = math.sin(t) ** .8 * (1 - .10 * abs(math.cos(a * 5)) ** 3 - .02); verts.append((r * math.cos(a), r * math.sin(a), -math.cos(t) * .74 * (1 - .18 * math.exp(-(r / .3) ** 2))))
    f = np.array([(i * seg + j, i * seg + (j + 1) % seg, (i + 1) * seg + (j + 1) % seg, (i + 1) * seg + j) for i in range(rings) for j in range(seg)]); c = at[rng.random(len(at)) < .62] + V(0, 0, .1)
    if k > 0 and len(c): c = c + rng.normal(size=c.shape) * V(.05, .16, 0) + V(0, -.1, .02); R = rng.uniform(.13, .2, len(c)) * (.5 + .5 * k); many('pumpkins', (np.array(verts), [f]), c, rng.normal(size=c.shape) * V(1, 1, 0), V(0, 0, 1) + .2 * rng.normal(size=c.shape), R, plain('pumpkin', '#ee7a17', .42, .5, sub=.1)); many('tops', ball(4, 6, 2.2), c + V(0, 0, 1) * (R * .7)[:, None], V(1, 0, 0), V(0, 0, 1), .018, plain('stem', '#7b7a3a'))
def rose(rng, at, g):
    leaf = leafy('rose leaf', ['#2f5f2a', '#417838', '#5b9148', '#7ba65a'], through=.3, clump=3.5); petal = leafy('rose petal', ['#d83b78', '#ea5f95', '#f58db4', '#fbb6cf'], rough=.55, through=.35, clump=6); b = np.repeat(at, 70, 0); d = unit(rng.normal(size=b.shape) * V(1, 1, .8) + V(0, 0, .35)); r = rng.random(len(b)) ** .4 * (.16 + .15 * g); p = b + d * r[:, None] * V(.95, .95, 1.15) + V(0, 0, .12 + .16 * g); many('leaves', LEAF, p, d + .6 * rng.normal(size=d.shape), d + V(0, 0, .7), .105 * (.65 + .35 * g), leaf)
    k = part(g, .3, 1); o = rng.random(len(b)) < .11 * k; c = (b + d * (r.max() * 1.02) * V(.95, .95, 1.15) + V(0, 0, .12 + .16 * g))[o & (d[:, 2] > -.1)]; away = d[o & (d[:, 2] > -.1)]; m = 14; i = np.tile(np.arange(m), len(c)); a = i * 2.39996; q = np.repeat(c, m, 0); w = np.repeat(away, m, 0); u1 = unit(np.cross(w, V(.31, .2, .93))); u2 = np.cross(w, u1); tilt = (.25 + 1.15 * (1 - i / m))[:, None]; dirs = unit((u1 * np.cos(a)[:, None] + u2 * np.sin(a)[:, None]) * tilt + w * (1.25 - tilt * .6)); many('petals', ROUND, q, dirs, w - dirs * .5, (.045 + .03 * (1 - i / m)), petal)
def alfalfa(rng, at, g):
    leaf = leafy('alfalfa leaf', ['#3f7d2e', '#559a3b', '#73b350', '#97cc6a'], through=.45, clump=4); b = np.repeat(at, int(30 + 24 * g), 0) + rng.normal(size=(len(at) * int(30 + 24 * g), 3)) * V(.07, .12, 0); d = unit(rng.normal(size=b.shape) * V(.35, .35, .1) + V(0, 0, 1)); L = rng.uniform(.26, .44, len(b)) * (.5 + .5 * g); m = 8; t = np.tile(np.linspace(.25, 1, m), len(b)); p = np.repeat(b, m, 0) + np.repeat(d * L[:, None], m, 0) * t[:, None]; many('leaves', ROUND, p, rng.normal(size=p.shape) + V(0, 0, .5), rng.normal(size=p.shape) * .5 + V(0, 0, 1), .06 * (.7 + .3 * g), leaf)
    on = rng.random(len(b)) < .10 * part(g, .5, 1); c = (b + d * L[:, None])[on]; many('blooms', ball(4, 6, 1.5), c, V(1, 0, 0), V(0, 0, 1), .026, plain('alfalfa bloom', '#b9e07f', .8))
def wheat(rng, at, g):
    k = part(g, .35, 1); mixh = lambda a, b: '#' + ''.join(f'{int(int(a[q:q + 2], 16) * (1 - k) + int(b[q:q + 2], 16) * k):02x}' for q in (1, 3, 5)); straw = leafy('straw', [mixh('#6fa042', '#b98a35'), mixh('#86b556', '#d6a848'), mixh('#9fc76c', '#ecc767')], through=.4, clump=4); ear = leafy('ear', [mixh('#86b04e', '#c8912f'), mixh('#9dc064', '#e0ae45'), mixh('#b4d07c', '#f4cd6c')], rough=.6, through=.25, clump=5)
    n = int(34 + 26 * g); b = np.repeat(at, n, 0) + rng.normal(size=(len(at) * n, 3)) * V(.08, .13, 0); d = unit(rng.normal(size=b.shape) * V(.16, .16, .05) + V(.06, 0, 1)); L = rng.uniform(.55, .74, len(b)) * (.4 + .6 * g); many('stalks', LANCE, b, d, rng.normal(size=b.shape), np.column_stack([L, L * .32, L]), straw); m = 10; t = np.tile(np.linspace(0, 1, m), len(b)); tip = np.repeat(b + d * (L * .9)[:, None], m, 0); dd = np.repeat(d, m, 0); i = np.tile(np.arange(m), len(b)); a = i * 2.9; side = np.column_stack([np.cos(a), np.sin(a), np.zeros(len(a))]); E = .15 * (.5 + .5 * k); many('ears', ROUND, tip + dd * (t * E)[:, None], dd * .9 + side * .5, side, .045 * (.5 + .5 * k), ear); many('beards', LANCE, tip + dd * (t * E)[:, None], dd + side * .28, side, np.column_stack([np.full(len(t), .12 * (.3 + .7 * k)), np.full(len(t), .03), np.full(len(t), .05)]), ear)
def cabbage(rng, at, g):
    leaf = leafy('cabbage leaf', ['#3c8f7f', '#57a794', '#82c2ad', '#b4dfcd'], rough=.45, through=.25, clump=4, shine=.45); c = at[::2] + V(0, 0, .02); cup = []; fs = []; nu, nv = 7, 7
    for i in range(nu):
        for j in range(nv): u = i / (nu - 1); v = (j / (nv - 1) - .5) * 2; w = math.sin(math.pi * (.10 + .80 * u) ** .8) * .5; cup.append((u, v * w, .32 * u * u + .30 * v * v * w + .035 * math.sin(v * 9 + u * 5) * u))
    for i in range(nu - 1):
        for j in range(nv - 1): a = i * nv + j; fs.append((a, a + nv, a + nv + 1, a + 1))
    m = 17; i = np.tile(np.arange(m), len(c)); a = i * 2.39996 + np.repeat(rng.uniform(0, 6, len(c)), m); u = 1 - i / m; e = .15 + 1.15 * (1 - u); q = np.repeat(c, m, 0); z = np.repeat(rng.uniform(.85, 1.15, len(c)), m) * (.5 + .5 * g); many('leaves', (np.array(cup), [np.array(fs)]), q, np.column_stack([np.cos(a) * np.cos(e), np.sin(a) * np.cos(e), np.sin(e)]), np.column_stack([-np.cos(a) * np.sin(e), -np.sin(a) * np.sin(e), np.cos(e)]) + 1e-3, (.14 + .15 * u) * z * 1.25, leaf); many('hearts', ball(7, 10, .9), c + V(0, 0, 1) * .1, V(1, 0, 0), V(0, 0, 1), .105 * (.5 + .5 * g), plain('cabbage heart', '#a9ddcf', .5))
def sorghum(rng, at, g):
    leaf = leafy('sorghum leaf', ['#4b7a33', '#639542', '#80ad55', '#a3bf6b'], through=.4, clump=3.5); head = leafy('sorghum head', ['#6f2c1c', '#93402a', '#b45d3c', '#cf8058'], rough=.7, through=.1, clump=6); b = np.repeat(at, 3, 0) + rng.normal(size=(len(at) * 3, 3)) * V(.05, .1, 0); n = len(b); Ht = rng.uniform(.62, .84, n) * (.4 + .6 * g); d = unit(rng.normal(size=b.shape) * V(.07, .07, 0) + V(0, 0, 1)); top = b + d * Ht[:, None]; tubes('stalks', [(np.array([p, q]), [.014, .010]) for p, q in zip(b, top)], plain('sorghum stalk', '#87a552'), 1)
    blade = (np.array([(0, .02, 0), (0, -.02, 0), (.3, .06, .16), (.3, -.06, .16), (.65, .05, .16), (.65, -.05, .16), (1, 0, -.06)]), [np.array([(0, 1, 3, 2), (2, 3, 5, 4)]), np.array([(4, 5, 6)])]); m = 6; i = np.tile(np.arange(m), n); a = i * 2.7 + np.repeat(rng.uniform(0, 6, n), m); p = np.repeat(b, m, 0) + np.repeat(d * Ht[:, None], m, 0) * (.12 + .72 * i / m)[:, None]; many('blades', blade, p, np.column_stack([np.cos(a), np.sin(a), np.full(len(a), .35)]), V(0, 0, 1), rng.uniform(.3, .42, len(p)) * (.5 + .5 * g), leaf)
    k = part(g, .35, 1)
    if k > 0: m = 60; q = np.repeat(top, m, 0); t = rng.random(len(q)); r = .062 * np.sin(np.pi * (.12 + .8 * t)) ** .7 * np.sqrt(rng.random(len(q))) * (.5 + .5 * k); a = rng.uniform(0, 6.283, len(q)); many('grains', ball(3, 5), q + np.column_stack([np.cos(a) * r, np.sin(a) * r, t * .2 * (.5 + .5 * k)]), V(1, 0, 0), V(0, 0, 1), .0135, head)
def sunflower(rng, at, g):
    leaf = leafy('sunflower leaf', ['#3f6f2b', '#558838', '#75a44a'], through=.4, clump=4); petal = leafy('sunflower petal', ['#e88f00', '#f2a200', '#fbb80f'], rough=.5, through=.45, clump=6); b = np.repeat(at, 2, 0) + rng.normal(size=(len(at) * 2, 3)) * V(.06, .11, 0); n = len(b); Ht = rng.uniform(.58, .86, n) * (.4 + .6 * g); d = unit(rng.normal(size=b.shape) * V(.08, .08, 0) + V(0, 0, 1)); top = b + d * Ht[:, None]; tubes('stalks', [(np.array([p, q]), [.016, .011]) for p, q in zip(b, top)], plain('sunflower stalk', '#7c9c4a'), 1)
    m = 6; i = np.tile(np.arange(m), n); a = i * 2.4 + np.repeat(rng.uniform(0, 6, n), m); p = np.repeat(b, m, 0) + np.repeat(d * Ht[:, None], m, 0) * (.18 + .6 * i / m)[:, None]; many('leaves', ROUND, p, np.column_stack([np.cos(a), np.sin(a), np.full(len(a), .15)]), V(0, 0, 1), rng.uniform(.17, .25, len(p)) * (.55 + .45 * g), leaf); k = part(g, .35, 1)
    if k > 0:
        face = unit(V(.30, -.62, .62) + .16 * rng.normal(size=top.shape)); u1 = unit(np.cross(face, V(0, 0, 1))); u2 = np.cross(face, u1); R = rng.uniform(.085, .115, n) * (.5 + .5 * k); q = 18; j = np.tile(np.arange(q), n); a = j * 2 * np.pi / q; dirs = np.repeat(u1, q, 0) * np.cos(a)[:, None] + np.repeat(u2, q, 0) * np.sin(a)[:, None]; c = np.repeat(top + face * .02, q, 0); many('petals', LEAF, c + dirs * np.repeat(R, q)[:, None] * .7, dirs + np.repeat(face, q, 0) * .18, np.repeat(face, q, 0), np.repeat(R, q) * 1.15, petal); many('discs', ball(5, 14, .32), top + face * .02, u1, face, R * .82, rough('disc', ['#3a2213', '#5a371d', '#7a4d24'], 60))
CROPS = [khuzama, flax, pumpkin, rose, alfalfa, wheat, cabbage, sorghum, sunflower]; CROP_NAMES = ['khuzama', 'flax', 'pumpkin', 'rose', 'alfalfa', 'wheat', 'cabbage', 'sorghum', 'sunflower']; PER = [5, 6, 4, 4, 5, 5, 6, 6, 5]
def row_at(r): return S0 - PITCH * (r + .5)   # y of a row, 0 at the back
def planted(kind, rows, g=1.0, seed=1, x0=-S0 + .35, x1=S0 - .35):
    rng = np.random.default_rng(seed); at = np.concatenate([spots(rng, int(PER[kind] * (x1 - x0)), l=(x1 - x0) / 2) + V((x0 + x1) / 2, row_at(r), 0) for r in rows]); CROPS[kind](rng, at, g)
