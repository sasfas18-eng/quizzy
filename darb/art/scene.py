# The timer's view: eye to eye with the tree that is growing. Khuzama in front, the house and palms behind, Tuwaiq's cliffs far away.
from house import *
from mathutils import Vector
W2, H2 = 2048, 1152
CAM = dict(target=(0, 0, 3.45), dist=17.5, elev=2.2, az=0.0, lens=37)   # the tree stands at (0, 0, 0)

def sky(kind):
    """A sky of two or three bands, with stars and a moon at night. Seen by the camera only: the light comes from lib.light."""
    s = bpy.context.scene; w = s.world; t = w.node_tree; bg = t.nodes['Background']; out = t.nodes['World Output']; n = N.__new__(N); n.t = t; co = t.nodes.new('ShaderNodeTexCoord'); sep = t.nodes.new('ShaderNodeSeparateXYZ'); t.links.new(co.outputs['Generated'], sep.inputs[0]); z = sep.outputs[2]
    bands = {'day': [(0.0, '#e9dcc2'), (.06, '#cfe0ea'), (.22, '#7fb2e0'), (.6, '#3d7cc4')], 'dusk': [(0.0, '#ffb36b'), (.05, '#ff8f5a'), (.14, '#d5677f'), (.30, '#7a4b9a'), (.7, '#33265f')], 'night': [(0.0, '#3b2f6e'), (.08, '#2a2260'), (.25, '#191545'), (.7, '#0c0a26')]}[kind]
    ramp = n.ramp(z, [(p, srgb(c)) for p, c in bands]); col = ramp.outputs[0]
    cl = t.nodes.new('ShaderNodeMapping'); cl.inputs['Scale'].default_value = (1.6, 1.6, 7.5); t.links.new(co.outputs['Generated'], cl.inputs[0]); q = n.noise(2.1, 6, .58, cl.outputs[0], .25); m = n.ramp(q, [(.53, (0, 0, 0)), (.74, (1, 1, 1))]); fade = n.ramp(z, [(.01, (0, 0, 0)), (.07, (1, 1, 1)), (.5, (.3, .3, .3))]); k = n.math('MULTIPLY', m.outputs[0], fade.outputs[0]); k = n.math('MULTIPLY', k, {'day': .8, 'dusk': .62, 'night': .16}[kind]); col = n.mix(k, col, srgb({'day': '#ffffff', 'dusk': '#ffc18f', 'night': '#6c62b0'}[kind]))
    if kind == 'night':
        v = t.nodes.new('ShaderNodeTexVoronoi'); v.inputs['Scale'].default_value = 95; t.links.new(co.outputs['Generated'], v.inputs['Vector']); st = n.ramp(v.outputs['Distance'], [(.0, (1, 1, 1)), (.05, (.8, .8, .8)), (.095, (0, 0, 0))]); pick = n.ramp(v.outputs['Color'], [(.55, (0, 0, 0)), (1.0, (1, 1, 1))]); up = n.ramp(z, [(.05, (0, 0, 0)), (.2, (1, 1, 1))]); k2 = n.math('MULTIPLY', n.math('MULTIPLY', st.outputs[0], pick.outputs[0]), up.outputs[0]); col = n.mix(k2, col, (3.2, 3.0, 2.7))
    bg2 = t.nodes.new('ShaderNodeBackground'); t.links.new(col, bg2.inputs[0]); bg2.inputs[1].default_value = {'day': 1.35, 'dusk': 1.1, 'night': 1.0}[kind]; lp = t.nodes.new('ShaderNodeLightPath'); mx = t.nodes.new('ShaderNodeMixShader'); t.links.new(lp.outputs['Is Camera Ray'], mx.inputs[0]); t.links.new(bg.outputs[0], mx.inputs[1]); t.links.new(bg2.outputs[0], mx.inputs[2]); t.links.new(mx.outputs[0], out.inputs[0])

def put(make, at, s=1.0, turn=0.0):
    """What `make` adds, moved to its place as one thing."""
    o0 = set(bpy.data.objects); make(); bpy.context.view_layer.update()
    from mathutils import Matrix
    M = Matrix.Translation(Vector(at)) @ Matrix.Rotation(turn, 4, 'Z') @ Matrix.Scale(s, 4)
    for o in [o for o in bpy.data.objects if o not in o0]: o.matrix_world = M @ o.matrix_world; o['thing'] = 1
    return [o for o in bpy.data.objects if o not in o0]
def copies(things, spots):
    for (x, y, s, t) in spots:
        from mathutils import Matrix
        M = Matrix.Translation((x, y, 0)) @ Matrix.Rotation(t, 4, 'Z') @ Matrix.Scale(s, 4)
        for o in things: c = o.copy(); c.matrix_world = M @ Matrix.Translation(-Vector(things[0]['home'])) @ o.matrix_world; bpy.context.scene.collection.objects.link(c)

def land(x, y):
    """The ground near by: a mound with a ring of earth for the tree, a path to the house, khuzama on both sides."""
    a = fbm(x, y, .32, 3); b = fbm(x, y, 1.5, 12); r = np.hypot(x, y); z = .5 * (a - .5) * sm(1.5, 8, r) + .07 * (b - .5); c = np.broadcast_to(lin('#c29a68'), x.shape + (3,)).copy(); c = blend(c, '#d8b585', sm(.45, .7, a)); c = blend(c, '#a67e50', sm(.5, .75, b) * .7)
    g = sm(.44, .62, fbm(x, y, .5, 33)) * sm(1.7, 2.6, r); c = blend(c, '#7c8a44', g * .8); c = blend(c, '#5f7a38', g * sm(.5, .7, b) * .6); inn = sm(1.45, 1.2, r); ring = np.exp(-((r - 1.5) / .2) ** 2); z += ring * .2 - inn * .04 + .10 * sm(4, 1.4, r); crumbs = fbm(x, y, 5, 41, 4); z += inn * .09 * (crumbs - .5); c = blend(c, '#4f3424', inn); c = blend(c, '#8f6a45', ring * .9); w = inn * .6; return z, c, w
HAZE = {'day': '#cfdbe2', 'dusk': '#e58a72', 'night': '#3a3070'}
def hazed(mat, colour, k):
    """Air between us and a far thing."""
    t = mat.node_tree; out = next(n for n in t.nodes if n.type == 'OUTPUT_MATERIAL'); sh = out.inputs[0].links[0].from_socket; e = t.nodes.new('ShaderNodeEmission'); e.inputs[0].default_value = (*srgb(colour), 1); m = t.nodes.new('ShaderNodeMixShader'); m.inputs[0].default_value = k; t.links.new(sh, m.inputs[1]); t.links.new(e.outputs[0], m.inputs[2]); t.links.new(m.outputs[0], out.inputs[0]); return mat
def cliffs(kind):
    """Jabal Tuwaiq: long cliffs with flat tops and deep gullies, in three steps of distance."""
    for k, (d, h, tone, seed, air) in enumerate(((330, 25, '#b07f58', 50, .16), (520, 47, '#a87b60', 51, .34), (800, 84, '#9d7f70', 52, .54))):
        n = 900; m = 44; X0 = np.linspace(-1, 1, n) * d * .95; t = np.linspace(0, 1, m); X, T = np.meshgrid(X0, t, indexing='ij'); u = X / d; plat = fbm(u * 3.1 + 3, u * 0, 1.0, seed, 3); top = h * (.30 + .70 * sm(.40, .47, plat)) * (1 + .05 * (fbm(u * 30, u * 0, 1, seed + 1) - .5)); rid = np.abs(fbm(u * 26, T * .5, 1.0, seed + 2, 4) - .5) * 2; rid2 = np.abs(fbm(u * 70, T * .8, 1.0, seed + 3, 3) - .5) * 2; talus = .46; prof = np.where(T < .5, talus * (T / .5) ** 1.15, talus + (1 - talus) * (T - .5) / .5); Z = prof * top; led = T + .05 * (fbm(u * 9, u * 0, 1.0, seed + 6) - .5); step = sum(sm(q, q + .012, led) for q in (.58, .70, .79, .91)) * .9; Y = d - h * 1.25 * (1 - sm(0, .5, T)) ** 1.2 + h * (.62 * rid + .16 * rid2) * (.45 + .55 * sm(1, .4, T)) + h * .07 * step + h * .06 * T; i = np.arange((n - 1) * m).reshape(n - 1, m)[:, :-1].ravel(); f = np.column_stack([i, i + m, i + m + 1, i + 1]); o = mesh(f'cliff{k}', np.column_stack([X.ravel(), Y.ravel(), Z.ravel() - 1.0]), [f], hazed(painted(f'rock{k}', .95, .6, .12, sand=.14), HAZE[kind], air), False); c = np.broadcast_to(lin(tone), X.shape + (3,)).copy(); c = blend(c, '#d3a67a', sm(.35, .65, fbm(u * 2, Z * .35, 1.0, seed + 4)) * .6 * (T > .5)); c = blend(c, '#8a5f45', np.exp(-((np.abs(led - .58) % .11) / .02) ** 2) * (T > .5) * .35); c = blend(c, '#c9a47c', (T <= .5) * .5); paint(o, c.reshape(-1, 3))

def view(kind, tree=True):
    rng = np.random.default_rng(12); night = kind == 'night'; n = 420
    t = np.linspace(-1, 1, n); t = np.sign(t) * np.abs(t) ** 1.9; x, y = np.meshgrid(t * 26, t * 26 + 6, indexing='ij'); z, c, w = land(x, y); i = np.arange((n - 1) * n).reshape(n - 1, n)[:, :-1].ravel(); o = mesh('land', np.column_stack([x.ravel(), y.ravel(), z.ravel()]), [np.column_stack([i, i + n, i + n + 1, i + 1])], painted('land', fine=20)); paint(o, c.reshape(-1, 3), w.ravel()); far = ground(900, -.25, False, hazed(rough('plain', ['#b08a5c', '#c9a473', '#9a9356'], .05, bump=.1), HAZE[kind], .18)); cliffs(kind)
    put(lambda: house(night), (-9.6, 16.0, 0), 1.0, .5)
    P1 = put(lambda: KINDS[5](1.0, 3), (9.6, 13.5, 0), 1.05); P1[0]['home'] = (9.6, 13.5, 0); copies(P1, [(13.4, 17.5, 1.1, 1.3), (6.9, 20.5, .98, 2.6), (17.5, 23, 1.2, .5), (11.0, 27, 1.05, 4.0), (22, 18.5, 1.0, 5.1), (3.4, 31, 1.1, 3.3), (-20.5, 24, 1.15, 2.0), (-3.4, 29, 1.0, .9), (27, 30, 1.2, 2.2), (-26, 17, 1.1, 1.1)])
    put(lambda: KINDS[6](1.0, 4), (16.5, 9.5, 0), .95); put(lambda: KINDS[4](1.0, 8), (-6.9, 8.6, 0), .9)
    def rows(x0, x1, ys, crop):
        for yy in ys: m = int((x1 - x0) * 6); xs = np.linspace(x0, x1, m) + rng.normal(size=m) * .05; ya = yy + .10 * (xs * .12) ** 2 + rng.normal(size=m) * .08; zz, _, _ = land(xs, ya); crop(rng, np.column_stack([xs, ya, zz - .03]), 1.0)
    rows(-9.5, -2.1, (2.9, 4.0, 5.1), khuzama); rows(2.3, 9.8, (3.1, 4.2, 5.3), khuzama); rows(3.6, 11.5, (7.4, 8.3, 9.2), wheat)
    k = 5200; xy = np.column_stack([rng.uniform(-14, 14, k), rng.uniform(-9.5, 12, k)]); r = np.hypot(xy[:, 0], xy[:, 1]); lush = fbm(xy[:, 0], xy[:, 1], .5, 33); xy = xy[(r > 1.9) & (rng.random(k) < .10 + .9 * sm(.40, .58, lush)) & ((np.abs(xy[:, 0]) > .8 + .22 * (-xy[:, 1]).clip(0)) | (xy[:, 1] > 1.8))][:1700]; z1, _, _ = land(xy[:, 0], xy[:, 1]); q = 20; b = np.repeat(np.column_stack([xy, z1]), q, 0) + rng.normal(size=(len(xy) * q, 3)) * V(.13, .13, 0); d = rng.normal(size=b.shape) * V(.42, .42, 0) + V(0, 0, 1); L = rng.uniform(.10, .30, len(b)) * np.repeat(rng.uniform(.6, 1.25, len(xy)), q); many('tufts', LANCE, b, d, rng.normal(size=d.shape), np.column_stack([L, L * .55, L]), leafy('tuft', ['#6f8a3a', '#8b9f48', '#aab05a', '#c2b569', '#557a33'], through=.45, clump=.7))
    xy = np.column_stack([rng.uniform(-8.5, 8.5, 300), rng.uniform(-8.5, 1.5, 300)]); xy = xy[(np.abs(xy[:, 0]) > 2.5 + .22 * (-xy[:, 1]).clip(0))][:70]; z1, _, _ = land(xy[:, 0], xy[:, 1]); khuzama(rng, np.column_stack([xy, z1 - .02]), 1.0)
    xy = rng.uniform(-8, 8, (170, 2)) - V(0, 1.5); z1, _, _ = land(xy[:, 0], xy[:, 1]); many('stones', ball(6, 9, .6), np.column_stack([xy, z1]), rng.normal(size=(170, 3)) * V(1, 1, 0), V(0, 0, 1), rng.uniform(.02, .09, 170), rough('stones', ['#9a846a', '#bda98c', '#d9c8ad'], 9)); lantern((1.95, -.95, .06), night, 1.25)
def front(): camera(**CAM)
