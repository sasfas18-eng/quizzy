# The house of the farm: Najdi mud brick with triangles along its roofs, a well under a wooden frame, and a rug to study on.
from farm import *

def mud(name='mud', tones=('#b98558', '#c9986a', '#d9b084')):
    n = N(name); at = n.where('Object'); a = n.noise(1.1, 5, .6, at); b = n.noise(14, 4, .65, at); mp = n.node('Mapping'); n.put(mp, 'Vector', at); mp.inputs['Scale'].default_value = (.25, .25, 2.4); c = n.noise(2.0, 2, .5, mp.outputs[0]); col = n.ramp(a, [(.3, srgb(tones[0])), (.5, srgb(tones[1])), (.72, srgb(tones[2]))]); shade = n.ramp(n.math('ADD', n.math('MULTIPLY', b.outputs[0], .5), n.math('MULTIPLY', c.outputs[0], .5)), [(.3, (.8, .8, .8)), (.7, (1.14, 1.14, 1.14))]); col = n.mix(1.0, col, shade, 'MULTIPLY'); p = n.node('BsdfPrincipled', Roughness=.95); n.put(p, 'Base Color', col); n.put(p, 'Specular IOR Level', .15); h = n.math('ADD', n.math('MULTIPLY', c.outputs[0], .8), n.math('MULTIPLY', b.outputs[0], .5)); n.put(p, 'Normal', n.bump(h, .55, .04)); return n.done(p)

def softbox(name, lo, hi, mat, r=.12, taper=0.0, wob=.03, step=.14, bottom=False):
    """A box with round edges and hand-made walls."""
    lo, hi = V(*lo), V(*hi); size = hi - lo; vs = []; fs = []; base = 0
    for ax in range(3):
        for sd in (0, 1):
            if ax == 2 and sd == 0 and not bottom: continue
            u, v = [i for i in range(3) if i != ax]; nu, nv = max(2, int(size[u] / step) + 1), max(2, int(size[v] / step) + 1); a, b = np.meshgrid(np.linspace(0, 1, nu), np.linspace(0, 1, nv), indexing='ij'); p = np.zeros((nu * nv, 3)); p[:, u] = lo[u] + a.ravel() * size[u]; p[:, v] = lo[v] + b.ravel() * size[v]; p[:, ax] = (lo, hi)[sd][ax]; i = np.arange((nu - 1) * nv).reshape(nu - 1, nv)[:, :-1].ravel(); q = np.column_stack([i, i + nv, i + nv + 1, i + 1]); flip = (ax in (0, 2)) != (sd == 1); fs.append((q[:, ::-1] if flip else q) + base); vs.append(p); base += len(p)
    p = np.concatenate(vs); floor = lo + V(r, r, 0 if not bottom else r); q = np.clip(p, floor, hi - r); d = p - q; L = np.linalg.norm(d, axis=1, keepdims=True); p = np.where(L > 1e-6, q + d / np.maximum(L, 1e-6) * r, p); c = (lo + hi) / 2; t = (p[:, 2:3] - lo[2]) / max(1e-6, size[2]); p[:, :2] = c[:2] + (p[:, :2] - c[:2]) * (1 - taper * t); w = np.column_stack([fbm(p[:, 1] + 9, p[:, 2], .7, 90) - .5, fbm(p[:, 0] + 5, p[:, 2], .7, 91) - .5, fbm(p[:, 0], p[:, 1], .7, 92) - .5]) * 2 * wob; return mesh(name, p + w * V(1, 1, .6), [np.concatenate(fs)], mat)
PRISM = (np.array([(-.5, -.5, 0), (.5, -.5, 0), (0, -.5, 1), (-.5, .5, 0), (.5, .5, 0), (0, .5, 1)]), [np.array([(0, 1, 2), (4, 3, 5)]), np.array([(0, 3, 4, 1), (1, 4, 5, 2), (3, 0, 2, 5)])])  # x along the wall, y through it, z up
def teeth(name, a, b, z, mat, tip, gap=.46, w=.40, h=.46, thick=.20):
    """Triangles along the top of a wall from a to b, with white tips."""
    a, b = V(*a), V(*b); n = max(1, int(np.linalg.norm(b - a) / gap)); t = (np.arange(n) + .5) / n; at = np.column_stack([a[0] + (b - a)[0] * t, a[1] + (b - a)[1] * t, np.full(n, z)]); d = V(*(b - a), 0); many(name, PRISM, at, d, V(0, 0, 1), np.tile([w, thick, h], (n, 1)), mat, False); many(name + ' tips', PRISM, at + V(0, 0, h * .56), d, V(0, 0, 1), np.tile([w * .47, thick * 1.1, h * .47], (n, 1)), tip, False)
def holes(name, at, along, size, mat): many(name, PRISM, at, along, V(0, 0, 1), np.tile([size, .05, size * .95], (len(at), 1)), mat, False)

def house(night=False, rng=None):
    rng = np.random.default_rng(4); m = mud(); m2 = mud('mud 2', ('#ad7a4e', '#bd8c5e', '#cfa276')); white = plain('plaster', '#f0e4cd', .85, .2); wood = rough('wood', ['#3f2a1c', '#5f4029', '#7d5738'], 6, (1, 1, .22)); dark = plain('window', '#2a1a12', .8) if not night else plain('window lit', '#ffb45a', .8, glow='#ff8a2a', strength=2.6)
    X0, X1, Y0, Y1, Z1 = -6.2, -.8, 1.7, 6.1, 3.7; softbox('house', (X0, Y0, 0), (X1, Y1, Z1), m, .14, .035); softbox('roof', (X0 + .35, Y0 + .35, Z1 - .5), (X1 - .35, Y1 - .35, Z1 - .28), m2, .02); TX, TY, TZ = -3.5, 3.5, 5.9; softbox('tower', (X0 + .05, TY, 0), (TX, Y1 - .05, TZ), m, .14, .05)
    k = .09; z = Z1 - .07
    teeth('front', (X0 + .25, Y0 + .2), (X1 - .2, Y0 + .2), z, m, white); teeth('right', (X1 - .2, Y0 + .25), (X1 - .2, Y1 - .25), z, m, white); teeth('back', (TX + .1, Y1 - .22), (X1 - .25, Y1 - .22), z, m, white); q = TZ - .07; teeth('t1', (X0 + .25, TY + .22), (TX - .2, TY + .22), q, m, white, .44); teeth('t2', (TX - .22, TY + .25), (TX - .22, Y1 - .3), q, m, white, .44); teeth('t3', (X0 + .25, Y1 - .3), (TX - .2, Y1 - .3), q, m, white, .44); teeth('t4', (X0 + .25, TY + .25), (X0 + .25, Y1 - .3), q, m, white, .44)
    # the face that the sun meets looks to −y; the other, in shade, to +x
    fy = Y0 - .01 + .035 * .5 * (Y1 - Y0) * .5; fr = lambda x, z: (x, Y0 + .035 * (Y1 - Y0) / 2 * (z / Z1) - .005, z); sd = lambda y, z: (X1 - .035 * (X1 - X0) / 2 * (z / Z1) + .005, y, z)
    dx = -2.5; add('cube', (dx, Y0 - .02, 1.17), (.70, .09, 1.17), mat=wood, bevel=.02); add('cube', (dx, Y0 + .0, 1.22), (.86, .07, 1.30), mat=white, bevel=.05)
    for j, (c, zz) in enumerate([('#b4432f', .45), ('#e0b04a', .85), ('#2f6f6a', 1.25), ('#b4432f', 1.65), ('#e0b04a', 2.0)]):
        mm = plain(f'paint{j}', c, .6); at = [(dx - .48 + .24 * i, Y0 - .115, zz - .07) for i in range(5)]; holes(f'd{j}', np.array(at), V(1, 0, 0), .17, mm)
    tubes('studs', [(np.array([(dx - .62, Y0 - .13, z), (dx + .62, Y0 - .13, z)]), [.025, .025]) for z in (.28, .68, 1.08, 1.48, 1.88, 2.2)], plain('iron', '#2b2320', .4), 1); add('uv_sphere', (dx + .34, Y0 - .16, 1.12), (.055, .055, .055), mat=plain('ring', '#c89a3a', .3, .8), segments=12, ring_count=8)
    tri = [(dx - .30 * (r - 1) / 2 * 1.0 + .30 * i, r) for r in (3, 2, 1) for i in range(r)]; holes('over the door', np.array([fr(x, 2.74 + .26 * (3 - r)) for x, r in tri]), V(1, 0, 0), .19, dark)
    for x in (-5.3, -4.2): add('cube', fr(x, 2.25), (.17, .05, .34), mat=dark); add('cube', fr(x, 2.25), (.25, .035, .42), mat=white, bevel=.03)
    for i, x in enumerate(np.arange(-5.7, -1.0, .52)): holes(f'f{i}', np.array([fr(x, 3.18)]), V(1, 0, 0), .17, dark)
    tw = lambda x, z: (x, TY + .05 * (Y1 - TY) / 2 * (z / TZ) - .005, z); ts = lambda y, z: (TX - .05 * (TX - X0) / 2 * (z / TZ) + .005, y, z)
    for x in (-5.4, -4.35): add('cube', tw(x, 4.55), (.16, .05, .32), mat=dark); add('cube', tw(x, 4.55), (.24, .035, .40), mat=white, bevel=.03)
    holes('tower row', np.array([tw(x, 5.3) for x in np.arange(-5.75, -3.7, .42)]), V(1, 0, 0), .16, dark); holes('tower side', np.array([ts(y, 5.3) for y in np.arange(3.95, 5.9, .42)]), V(0, 1, 0), .16, dark)
    for y in (4.3, 5.2): add('cube', ts(y, 4.55), (.05, .16, .32), mat=dark); add('cube', ts(y, 4.55), (.035, .24, .40), mat=white, bevel=.03)
    holes('side row', np.array([sd(y, 3.18) for y in np.arange(2.15, 5.9, .52)]), V(0, 1, 0), .17, dark)
    for y in (2.7, 4.0, 5.2): add('cube', sd(y, 2.0), (.05, .17, .34), mat=dark); add('cube', sd(y, 2.0), (.035, .25, .42), mat=white, bevel=.03)
    sp = [(np.array([(X1 - .3, y, 3.42), (X1 + .62, y, 3.34)]), [.07, .055]) for y in (2.3, 3.9, 5.5)] + [(np.array([(x, Y0 + .3, 3.42), (x, Y0 - .5, 3.35)]), [.065, .05]) for x in (-5.9, -1.15)] + [(np.array([(x, TY + .3, 5.05), (x, TY - .42, 5.0)]), [.06, .045]) for x in np.arange(-5.85, -3.6, .52)]; tubes('beams', sp, wood, 3)
    # low walls round the yard
    softbox('wall 1', (X1 - .1, 6.1, 0), (6.35, 6.45, 1.35), m2, .1, 0, .03); teeth('w1', (X1, 6.28), (6.3, 6.28), 1.3, m2, white, .42, .34, .3, .16); softbox('wall 2', (-6.45, -6.2, 0), (-6.1, 1.9, 1.35), m2, .1, 0, .03); teeth('w2', (-6.28, -6.15), (-6.28, 1.6), 1.3, m2, white, .42, .34, .3, .16)
    well((2.4, -1.5), m2, wood); majlis((-2.9, -2.5), night)
    for x, y, r, c in ((-1.35, 1.15, .2, '#a65a34'), (-3.75, 1.2, .24, '#b8693e'), (-4.3, 1.1, .17, '#9c5431')):
        add('cone', (x, y, r), (1, 1, 1), mat=plain(f'pot{x}', c, .8), vertices=24, radius1=r * .7, radius2=r, depth=r * 2, smooth=True); n = 46; d = unit(rng.normal(size=(n, 3)) * V(.8, .8, .4) + V(0, 0, .8)); many(f'pot leaves{x}', LEAF, np.tile([x, y, r * 2], (n, 1)) + d * rng.uniform(.0, .2, (n, 1)), d, rng.normal(size=d.shape), .2, leafy('pot leaf', ['#3f7a35', '#5c9a45', '#86b85a']))
    for i, (x0, x1, y) in enumerate(((1.0, 6.0, 5.55), (1.0, 6.0, 4.95))): khuzama(rng, np.column_stack([np.arange(x0, x1, .2) + rng.normal(size=len(np.arange(x0, x1, .2))) * .04, np.full(len(np.arange(x0, x1, .2)), y) + rng.normal(size=len(np.arange(x0, x1, .2))) * .07, np.zeros(len(np.arange(x0, x1, .2)))]), 1.0)

def well(c, m, wood):
    x, y = c; R = .95; k = 40; a = np.arange(k) * 2 * np.pi / k; prof = [(R, 0), (R, .62), (R - .05, .7), (R - .24, .7), (R - .29, .62), (R - .29, .1)]; v = np.array([(x + r * np.cos(b), y + r * np.sin(b), z) for r, z in prof for b in a]); f = np.array([(i * k + j, i * k + (j + 1) % k, (i + 1) * k + (j + 1) % k, (i + 1) * k + j) for i in range(len(prof) - 1) for j in range(k)]); v = v + np.column_stack([fbm(v[:, 0], v[:, 2], 2, 95) - .5, fbm(v[:, 1], v[:, 2], 2, 96) - .5, np.zeros(len(v))]) * .06; mesh('well', v, [f], m)
    w = N('well water'); p = w.node('BsdfPrincipled', Roughness=.05); w.put(p, 'Base Color', srgb('#1f5d66')); add('cylinder', (x, y, .34), (1, 1, 1), mat=w.done(p), vertices=40, radius=R - .27, depth=.02); T = 2.5
    tubes('frame', [(np.array([(x - 1.15, y + s * .42, 0), (x - .12, y + s * .12, T)]), [.085, .065]) for s in (1, -1)] + [(np.array([(x + 1.15, y + s * .42, 0), (x + .12, y + s * .12, T)]), [.085, .065]) for s in (1, -1)] + [(np.array([(x, y - .55, T - .1), (x, y + .55, T - .1)]), [.06, .06])], wood, 4)
    add('cylinder', (x, y, T - .1), (1, 1, 1), (math.pi / 2, 0, 0), mat=rough('wheel', ['#6d4a2e', '#94683f'], 8), vertices=28, radius=.27, depth=.13, bevel=.02); tubes('rope', [(np.array([(x + .26, y, T - .1), (x + .26, y, .95)]), [.016, .016]), (np.array([(x - .26, y, T - .1), (x - 1.5, y - 1.0, .1)]), [.016, .016])], plain('rope', '#cdb583', .9), 1); add('cone', (x + .26, y, .84), (1, 1, 1), mat=plain('bucket', '#6b432a', .7), vertices=20, radius1=.13, radius2=.19, depth=.3, smooth=True)
    softbox('basin', (x - .5, y - 2.5, 0), (x + .5, y - 1.15, .42), m, .08, 0, .02); add('cube', (x, y - 1.82, .415), (.34, .5, .012), mat=w.m)

def majlis(c, night=False):
    """A sadu rug with cushions, a low table with an open book, and coffee."""
    x, y = c; rng = np.random.default_rng(9); cols = ['#7d1f22', '#1d1a1f', '#ece0cc', '#a8322c', '#1d1a1f', '#c9762e', '#7d1f22', '#ece0cc', '#1d1a1f', '#a8322c', '#1d1a1f', '#7d1f22']; w, h = 3.7, 2.5; e = np.cumsum([0] + [1.5, .35, .2, 1.1, .3, .55, .55, .3, 1.1, .2, .35, 1.5]); e = e / e[-1] * h - h / 2
    for i, c0 in enumerate(cols): add('cube', (x, y + (e[i] + e[i + 1]) / 2, .025), (w / 2, (e[i + 1] - e[i]) / 2, .018), mat=plain(f'sadu{i}', c0, .95, .1))
    for yy, cc in ((e[3] / 2 + e[4] / 2, '#ece0cc'), (e[8] / 2 + e[9] / 2, '#ece0cc'), (e[0] / 2 + e[1] / 2, '#e7b04e'), (e[11] / 2 + e[12] / 2, '#e7b04e')): at = np.array([(x - w / 2 + .14 + .2 * i, y + yy, .046) for i in range(int((w - .1) / .2))]); flat = (np.array([(-.5, 0, 0), (0, .5, 0), (.5, 0, 0), (0, -.5, 0)]), [np.array([(0, 3, 2, 1)])]); many(f'sadu marks{yy:.2f}', flat, at, V(1, 0, 0), V(0, 0, 1), .15, plain(f'mark{yy:.2f}', cc, .95, .1), False)
    fr = np.concatenate([np.column_stack([np.full(60, x + s * w / 2), np.linspace(y - h / 2, y + h / 2, 60), np.full(60, .02)]) for s in (-1, 1)]); many('fringe', LANCE, fr, np.concatenate([np.tile([-1, 0, 0], (60, 1)), np.tile([1, 0, 0], (60, 1))]) + rng.normal(size=(120, 3)) * V(.1, .2, 0), V(0, 0, 1), .16, plain('fringe', '#ece0cc', .95))
    for i, (px, cc) in enumerate(((-1.25, '#8f2a2a'), (-.1, '#2f5f63'), (1.05, '#8f2a2a'))): softbox(f'cushion{i}', (x + px - .48, y + h / 2 - .38, .04), (x + px + .48, y + h / 2 - .08, .46), plain(f'cushion{i}', cc, .9, .1), .11, 0, .01, .07, True); add('cube', (x + px, y + h / 2 - .385, .25), (.44, .008, .05), mat=plain(f'trim{i}', '#e9cf93', .9))
    wood = rough('table', ['#5b3b24', '#7c5433', '#9a6e45'], 7, (1, .25, 1)); tx, ty = x + .1, y - .1; softbox('table', (tx - .62, ty - .38, .26), (tx + .62, ty + .38, .33), wood, .03, 0, 0, .1, True); [add('cube', (tx + a * .5, ty + b * .28, .14), (.04, .04, .12), mat=wood) for a in (-1, 1) for b in (-1, 1)]
    n = 13; u = np.linspace(-1, 1, n); pz = .375 + .05 * np.sin(np.pi * np.abs(u)) ** .8 - .02 * np.abs(u); v = np.array([(tx - .12 + a * .27, ty + b * .19, z) for b in (-1, 1) for a, z in zip(u, pz)]); mesh('book', v, [np.array([(i, i + 1, n + i + 1, n + i) for i in range(n - 1)])], plain('paper', '#fbf4e4', .85)); add('cube', (tx - .12, ty, .343), (.285, .205, .012), mat=plain('cover', '#5b3e9e', .6)); lines = [(np.array([(tx - .12 + s * .05, ty + .13 - .045 * i, .434), (tx - .12 + s * .22, ty + .13 - .045 * i, .412)]), [.004, .004]) for i in range(7) for s in (-1, 1)]; tubes('lines', lines, plain('ink', '#5a5268', .9), 1)
    brass = plain('brass', '#d9a441', .25, .8); g = lambda q: [(q[0], q[1], .33 + z) for z in (0, .04, .11, .17, .22, .27, .33)]; tubes('pot', [(np.array(g((tx + .42, ty + .14))), [.05, .075, .07, .035, .04, .03, .006]), (np.array([(tx + .42, ty + .14, .50), (tx + .50, ty + .08, .55), (tx + .55, ty + .05, .53)]), [.02, .012, .007]), (np.array([(tx + .39, ty + .17, .56), (tx + .33, ty + .21, .54), (tx + .34, ty + .20, .42), (tx + .38, ty + .17, .39)]), [.008] * 4)], brass, 4)
    for i in range(2): add('cone', (tx + .36 + .1 * i, ty - .14 - .06 * i, .36), (1, 1, 1), mat=plain(f'cup{i}', '#f7efe0', .3), vertices=18, radius1=.02, radius2=.035, depth=.05, smooth=True)
    lantern((x - 1.45, y - .75, .04), night)

def lantern(at, night=False, s=1.0):
    x, y, z = at; iron = plain('lantern iron', '#3a2a22', .45, .6); glass = plain('lantern glass', '#ffe2ad', .3, .5) if not night else plain('lantern lit', '#ffcf7a', .5, glow='#ffa13c', strength=14)
    add('cylinder', (x, y, z + .03 * s), (s, s, s), mat=iron, vertices=12, radius=.13, depth=.06); add('cylinder', (x, y, z + .2 * s), (s, s, s), mat=glass, vertices=8, radius=.085, depth=.28); tubes('bars', [(np.array([(x + math.cos(a) * .105 * s, y + math.sin(a) * .105 * s, z + .05 * s), (x + math.cos(a) * .105 * s, y + math.sin(a) * .105 * s, z + .36 * s)]), [.009 * s, .009 * s]) for a in np.arange(6) * 1.0472], iron, 1); add('cone', (x, y, z + .42 * s), (s, s, s), mat=iron, vertices=12, radius1=.14, radius2=.02, depth=.13)
    if night: d = bpy.data.lights.new('lamp', 'POINT'); d.energy = 34 * s * s; d.color = (1.0, .58, .22); d.shadow_soft_size = .1; o = bpy.data.objects.new('lamp', d); o.location = (x, y, z + .62 * s); bpy.context.scene.collection.objects.link(o)
def garden_wall(k, length=CELL):
    """The wall goes on round the land: k 0 along the far right side, 1 along the far left, from where the yard's own wall ends."""
    m2, white = mud('wall', ('#ad7a50', '#bd8c60', '#cda278')), plain('lime', '#f4ead9', .9)
    if k == 0: softbox('wall', (-.05, 6.1, 0), (length + .05, 6.45, 1.35), m2, .1, 0, .03); teeth('w', (0, 6.28), (length, 6.28), 1.3, m2, white, length / 16, .34, .3, .16)
    else: softbox('wall', (-6.45, -length - .05, 0), (-6.1, .05, 1.35), m2, .1, 0, .03); teeth('w', (-6.28, -length), (-6.28, 0), 1.3, m2, white, length / 16, .34, .3, .16)
def pier():
    """A post of that wall: one stands wherever two lengths of it meet, and at its end."""
    m2, white = mud('wall', ('#ad7a50', '#bd8c60', '#cda278')), plain('lime', '#f4ead9', .9); softbox('pier', (-.36, -.36, 0), (.36, .36, 1.62), m2, .09, .05, .02, .09); softbox('cap', (-.43, -.43, 1.55), (.43, .43, 1.73), m2, .06, 0, .01, .08, True); add('cone', (0, 0, 1.9), rot=(0, 0, math.pi / 4), mat=white, vertices=4, radius1=.42, radius2=.03, depth=.36)
def yard_top(x, y):
    z, c = sandy(x, y, 7); w = np.zeros_like(x); g = sm(.5, .66, fbm(x, y, .8, 70)) * sm(1.5, 3.5, np.hypot(x + 2, y + 2)) * sm(0, 1.2, np.minimum(H - np.abs(x), H - np.abs(y))); c = blend(c, '#8c9250', g * .6); t = np.exp(-((x + 2.5 + .25 * np.sin(y)) / .8) ** 2) * sm(1.8, 1.0, y); c = blend(c, '#e6cfa6', t * .6); d = np.hypot(x - 2.4, y + 1.5); c = blend(c, '#8b6a49', sm(1.9, 1.1, d) * .55); return z, c, w
