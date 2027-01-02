# Small things: the hoopoe in his poses, the harvest, a lantern on a post.
from scene import *
def barred(name, radial=True, freq=8.5, edge=.55, dark='#17130f', pale='#f6efe2', start=.16):
    """Black with white bars, as on a hoopoe's wings; counted from where the wing is joined."""
    n = N(name); sep = n.t.nodes.new('ShaderNodeSeparateXYZ'); n.t.links.new(n.where('Object'), sep.inputs[0]); x, y = sep.outputs[0], sep.outputs[1]
    d = n.math('SQRT', n.math('ADD', n.math('MULTIPLY', x, x), n.math('MULTIPLY', y, y))) if radial else x
    f = n.math('FRACT', n.math('MULTIPLY', d, freq)); bar = n.math('GREATER_THAN', f, edge); bar = n.math('MULTIPLY', bar, n.math('GREATER_THAN', d, start)); col = n.mix(bar, srgb(dark), srgb(pale)); p = n.node('BsdfPrincipled', Roughness=.6); n.put(p, 'Base Color', col); return n.done(p)
def egg(name, at, r, mat, tilt=0.0): v, f = ball(18, 26); c, s = math.cos(tilt), math.sin(tilt); v = v * V(*r); v = np.column_stack([v[:, 0] * c - v[:, 2] * s, v[:, 1], v[:, 0] * s + v[:, 2] * c]) + V(*at); return mesh(name, v, f, mat)
def plume(L, w):  # a feather: a long rounded blade along x
    t = np.linspace(0, 1, 9); W = w * np.sin(np.pi * np.clip(.06 + .86 * t ** .9, 0, .97)) ** .6; W[0] = w * .18; v = np.concatenate([np.column_stack([t * L, W, .02 * np.sin(np.pi * t)]), np.column_stack([t * L, -W, .02 * np.sin(np.pi * t)]), np.column_stack([t * L, W * 0, .02 * np.sin(np.pi * t) + .012])]); k = len(t); return v, [np.concatenate([np.array([(i, i + 1, 2 * k + i + 1, 2 * k + i), (2 * k + i, 2 * k + i + 1, k + i + 1, k + i)]) for i in range(k - 1)])]
def hoopoe(pose='stand'):
    buff = leafy('buff', ['#d48a52', '#dd9760'], rough=.75, through=.05, clump=7); pink = plain('chest', '#e2a578', .8, .2); black = plain('bird black', '#1a1512', .5); white = plain('bird white', '#f7f0e4', .7); grey = plain('bill', '#3d3835', .35); fly = pose in ('up', 'down', 'glide'); peck = pose == 'peck'
    egg('body', (0, 0, 0), (.30, .145, .15), pink, .30 if not fly else .08); hx, hz = (.30, .20) if not (fly or peck) else (.33, .10) if fly else (.30, -.10); egg('neck', (hx * .62, 0, hz * .55), (.17, .105, .125), buff, .55 if hz > 0 else -.5); egg('head', (hx, 0, hz), (.115, .095, .095), buff)
    dn = .0 if not peck else -.22; a = V(hx + .09, 0, hz - .005); tubes('bill', [(np.array([a, a + V(.12, 0, -.010 + dn * .3), a + V(.22, 0, -.04 + dn * .6), a + V(.30, 0, -.09 + dn * .9)]), [.023, .016, .010, .004])], grey, 4)
    for s in (1, -1): egg(f'eye{s}', (hx + .045, s * .082, hz + .022), (.019, .012, .019), plain('eye', '#0c0908', .1, .9))
    open_ = {'stand': .55, 'crest': 1.0, 'peck': .12, 'up': .12, 'down': .12, 'glide': .2}[pose]; n = 13
    for i in range(n):
        u = i / (n - 1); ang = math.radians(168 - u * (30 + 86 * open_)) if not peck else math.radians(150 - u * 34); L = (.20 + .17 * math.sin(math.pi * (.2 + .7 * u))); yy = (-1) ** i * .018 * (1 - open_ * .3); base = V(hx - .045 + .075 * u, yy, hz + .075 + .015 * math.sin(math.pi * u)); d = V(math.cos(ang), yy * 1.2, math.sin(ang)); up = V(-math.sin(ang), 0, math.cos(ang)); side = V(0, 1, 0)
        for nm, mt, at, ln, w in (('c', buff, base, L, .030), ('w', white, base + d * L * .70, L * .17, .026), ('k', black, base + d * L * .80, L * .27, .030)):
            v, f = plume(ln, w); many(f'{nm}{i}', (v, f), at + side * (.003 if nm == 'k' else .002 if nm == 'w' else 0), d, side if i % 2 else -side, 1.0, mt); many(f'{nm}{i}b', (v, f), at - side * (.003 if nm == 'k' else .002 if nm == 'w' else 0), d, up, .9, mt)
    tail = barred('tail', False, 3.2, .74, start=-9); T = V(-.25, 0, -.06 if not fly else -.01)
    for i in range(9):
        q = (i - 4) / 4; v, f = plume(.40, .034); o = many(f'tail{i}', (v, f), V(0, 0, 0), V(1, 0, 0), V(0, 0, 1), 1.0, tail); o.location = T + V(0, q * .03, -.004 * abs(i - 4)); o.rotation_euler = (0, math.radians(14 if not fly else 4), math.radians(180 + q * (9 if not fly else 20)))
    wing = barred('wing')
    for s in (1, -1):
        if fly:
            lift = {'up': 52, 'down': -34, 'glide': 8}[pose]
            for i in range(15): u = i / 14; ang = math.radians(28 + u * 108); L = .50 + .14 * math.sin(math.pi * (.15 + .6 * u)); v, f = plume(L, .062); c_, s_ = math.cos(ang), math.sin(ang); v = np.column_stack([v[:, 0] * c_ - v[:, 1] * s_, v[:, 0] * s_ + v[:, 1] * c_, v[:, 2] + .004 * i - .10 * (v[:, 0] / L) ** 2 * (-1 if pose == 'down' else .4)]); v = v * V(1, s, 1); o = mesh(f'quill{s}{i}', v, [f[0] if s > 0 else f[0][:, ::-1]], wing); o.location = (.06, s * .10, .07); o.rotation_euler = (math.radians(lift) * s, 0, 0)
            cov = egg(f'cover{s}', (0, 0, 0), (.17, .16, .022), buff); cov.location = (.05, s * .15, .08 + .05 * (1 if lift > 20 else -.3)); cov.rotation_euler = (math.radians(lift) * s, 0, 0)
        else:
            for i in range(8): u = i / 7; v, f = plume(.46 - .05 * u, .060 - .012 * u); o = many(f'fold{s}{i}', (v, f), V(0, 0, 0), V(1, 0, 0), V(0, 0, 1), 1.0, wing); o.location = (.15 - .03 * u, s * (.125 + .014 * (1 - u)), .09 - .105 * u); o.rotation_euler = (math.radians(-74 * s), math.radians(0), 0); o.rotation_mode = 'XYZ'; from mathutils import Matrix, Euler; o.matrix_world = Matrix.Translation(o.location) @ Matrix.Rotation(math.radians(180 - s * 7), 4, 'Z') @ Matrix.Rotation(math.radians(-17 + 5 * u), 4, 'Y') @ Matrix.Rotation(math.radians(s * 76), 4, 'X')
    if not fly:
        for s in (1, -1): tubes(f'leg{s}', [(np.array([(.02, s * .06, -.12), (.03, s * .06, -.24), (.02, s * .062, -.30)]), [.018, .012, .011])] + [(np.array([(.02, s * .062, -.30), (.02 + dx, s * (.062 + dy), -.305)]), [.010, .006]) for dx, dy in ((.085, 0), (.07, .03), (.07, -.03), (-.05, 0))], plain('leg', '#6b5f55', .6), 2)
def harvest():
    rng = np.random.default_rng(6); weave = N('weave'); w = weave.t.nodes.new('ShaderNodeTexWave'); w.inputs['Scale'].default_value = 9; w.bands_direction = 'Z'; w.inputs['Distortion'].default_value = 1.2; weave.t.links.new(weave.where('Object'), w.inputs[0]); p = weave.node('BsdfPrincipled', Roughness=.8); weave.put(p, 'Base Color', weave.ramp(w, [(.2, srgb('#a87c3f')), (.8, srgb('#dcb871'))])); weave.put(p, 'Normal', weave.bump(w.outputs[1], .5, .02)); weave = weave.done(p)
    for x, y, r, kind in ((0, 0, .42, 'orange'), (.78, .30, .36, 'date'), (.26, .82, .33, 'pom')):
        a = np.arange(32) * 2 * np.pi / 32; prof = [(.62 * r, 0), (.86 * r, .22 * r), (r, .78 * r), (1.04 * r, .84 * r), (.93 * r, .84 * r), (.85 * r, .5 * r)]; v = np.array([(x + q * np.cos(b), y + q * np.sin(b), z) for q, z in prof for b in a]); f = np.array([(i * 32 + j, i * 32 + (j + 1) % 32, (i + 1) * 32 + (j + 1) % 32, (i + 1) * 32 + j) for i in range(len(prof) - 1) for j in range(32)]); mesh(f'basket{kind}', v, [f], weave); n, s, m = {'orange': (40, .088, plain('orange', '#f07a12', .42)), 'date': (190, .036, plain('date', '#5a2a14', .3)), 'pom': (26, .092, rough_fruit('pom'))}[kind]; q = np.sqrt(rng.random(n)) * r * .82; b = rng.uniform(0, 6.283, n); many(f'load{kind}', ball(7, 10, 1.0 if kind != 'date' else 1.4), np.column_stack([x + q * np.cos(b), y + q * np.sin(b), .74 * r + .42 * r * (1 - (q / r) ** 2) * rng.uniform(.5, 1, n)]), rng.normal(size=(n, 3)), rng.normal(size=(n, 3)), s, m)
def post(lit): tubes('post', [(np.array([(0, 0, 0), (.02, 0, 1.45)]), [.06, .045]), (np.array([(.02, 0, 1.38), (-.25, -.25, 1.44)]), [.035, .028])], rough('post wood', ['#4f3826', '#73533a', '#94704f'], 7, (1, 1, .3)), 3); tubes('hook', [(np.array([(-.24, -.24, 1.44), (-.24, -.24, 1.30)]), [.01, .01])], plain('hook', '#2b2320', .4), 1); lantern((-.24, -.24, .84), lit, 1.0)
