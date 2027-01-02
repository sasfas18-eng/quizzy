# What the farm's pictures share: the scene, the light of the hour, materials, and meshes made of many small things.
import bpy, math, os, sys, time
import numpy as np
from scipy.spatial import cKDTree
V = lambda *a: np.array(a, float)
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)

def fresh(w, h, spp=96, clear=True):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene; r = s.render; c = s.cycles; r.engine = 'CYCLES'; c.device = 'CPU'
    c.samples = spp; c.use_adaptive_sampling = True; c.adaptive_threshold = 0.02; c.use_denoising = True
    try: c.denoiser = 'OPENIMAGEDENOISE'; c.denoising_input_passes = 'RGB_ALBEDO_NORMAL'; c.denoising_prefilter = 'ACCURATE'
    except TypeError: pass
    c.max_bounces = 6; c.diffuse_bounces = 3; c.glossy_bounces = 2; c.transmission_bounces = 4; c.transparent_max_bounces = 12
    c.caustics_reflective = False; c.caustics_refractive = False; c.sample_clamp_indirect = 6
    r.resolution_x = w; r.resolution_y = h; r.resolution_percentage = 100; r.film_transparent = clear
    r.image_settings.file_format = 'PNG'; r.image_settings.color_mode = 'RGBA' if clear else 'RGB'; r.image_settings.compression = 20
    s.view_settings.view_transform = 'AgX'; s.view_settings.look = 'AgX - Medium High Contrast'; r.use_persistent_data = False
    return s

LIGHTS = {  # sun: strength, colour, height, turn from the camera (0 = from behind it, + = to its left); sky: colour, strength; exposure
    'day':   dict(sun=(5.2, (1.0, .93, .80), 56, 42), sky=((.52, .70, 1.0), .95), exposure=0.0, soft=1.2),
    'dusk':  dict(sun=(5.2, (1.0, .52, .22), 29, 112), sky=((.50, .38, .74), .62), exposure=0.1, soft=1.8),
    'night': dict(sun=(1.9, (.46, .50, 1.0), 48, 58), sky=((.15, .13, .46), .72), exposure=0.1, soft=1.2),
}
def light(kind, view_az=0.0):
    s = bpy.context.scene; L = LIGHTS[kind]; w = bpy.data.worlds.new('sky'); s.world = w; w.use_nodes = True; bg = w.node_tree.nodes['Background']
    (c, k) = L['sky']; bg.inputs[0].default_value = (*c, 1); bg.inputs[1].default_value = k
    st, col, el, turn = L['sun']; d = bpy.data.lights.new('sun', 'SUN'); d.energy = st; d.color = col; d.angle = math.radians(L['soft'])
    o = bpy.data.objects.new('sun', d); s.collection.objects.link(o)
    # the camera looks along +y turned by view_az; the sun stands at `turn` to the left of the camera's back
    a = math.radians(view_az - 90 - turn); e = math.radians(el); to = V(math.cos(a) * math.cos(e), math.sin(a) * math.cos(e), math.sin(e))
    from mathutils import Vector
    o.rotation_euler = Vector(to).to_track_quat('Z', 'Y').to_euler(); s.view_settings.exposure = L['exposure']; return o

def camera(target, dist, elev, az=0.0, ortho=None, lens=70, shift=(0, 0)):
    from mathutils import Vector
    s = bpy.context.scene; c = bpy.data.cameras.new('cam'); o = bpy.data.objects.new('cam', c); s.collection.objects.link(o)
    e = math.radians(elev); a = math.radians(az - 90); back = V(math.cos(a) * math.cos(e), math.sin(a) * math.cos(e), math.sin(e))
    o.location = V(*target) + back * dist; o.rotation_euler = Vector(back).to_track_quat('Z', 'Y').to_euler()
    if ortho: c.type = 'ORTHO'; c.ortho_scale = ortho
    else: c.lens = lens
    c.shift_x, c.shift_y = shift; c.clip_end = 5000; s.camera = o; return o

def shot(path, quiet=True):
    s = bpy.context.scene; s.render.filepath = os.path.abspath(path); t = time.time()
    if quiet:
        keep = os.dup(1); null = os.open(os.devnull, os.O_WRONLY); sys.stdout.flush(); os.dup2(null, 1)
        try: bpy.ops.render.render(write_still=True)
        finally: sys.stdout.flush(); os.dup2(keep, 1); os.close(null); os.close(keep)
    else: bpy.ops.render.render(write_still=True)
    print(f'{os.path.basename(path)} {time.time() - t:.1f}s', flush=True)

# ---- materials ------------------------------------------------------------------------------------
class N:  # a few nodes, wired by hand
    def __init__(self, name):
        self.m = bpy.data.materials.new(name); self.m.use_nodes = True; self.t = self.m.node_tree; self.t.nodes.clear(); self.out = self.t.nodes.new('ShaderNodeOutputMaterial')
    def node(self, kind, **kw):
        n = self.t.nodes.new('ShaderNode' + kind)
        for k, v in kw.items():
            if k.startswith('_'): setattr(n, k[1:], v)
            else: self.put(n, k.replace('__', ' '), v)
        return n
    def put(self, n, key, v):
        sock = n.inputs[int(key[1:])] if key[0] == 'i' and key[1:].isdigit() else n.inputs[key]
        if isinstance(v, bpy.types.NodeSocket): self.t.links.new(v, sock)
        elif isinstance(v, bpy.types.Node): self.t.links.new(v.outputs[0], sock)
        else: sock.default_value = (*v, 1) if sock.type == 'RGBA' and len(v) == 3 else v
    def ramp(self, fac, stops, mode='LINEAR'):
        n = self.t.nodes.new('ShaderNodeValToRGB'); cr = n.color_ramp; cr.interpolation = mode
        while len(cr.elements) < len(stops): cr.elements.new(0.5)
        for e, (p, c) in zip(cr.elements, stops): e.position = p; e.color = (*c, 1) if len(c) == 3 else c
        self.put(n, 'Fac', fac); return n
    def noise(self, scale=5, detail=4, rough=.55, vec=None, dist=0.0):
        n = self.node('TexNoise', Scale=scale, Detail=detail, Roughness=rough, Distortion=dist)
        if vec is not None: self.put(n, 'Vector', vec)
        return n
    def where(self, kind='Object'): return self.node('TexCoord').outputs[kind]
    def math(self, op, a, b=0.0): n = self.node('Math', _operation=op); self.put(n, 'i0', a); self.put(n, 'i1', b); return n.outputs[0]
    def mix(self, fac, a, b, mode='MIX'):
        n = self.t.nodes.new('ShaderNodeMix'); n.data_type = 'RGBA'; n.blend_type = mode; socks = [i for i in n.inputs if i.type == 'RGBA']
        for v, sk in ((a, socks[0]), (b, socks[1])):
            if isinstance(v, (bpy.types.Node, bpy.types.NodeSocket)): self.t.links.new(v.outputs[0] if isinstance(v, bpy.types.Node) else v, sk)
            else: sk.default_value = (*v, 1)
        f = n.inputs[0]
        if isinstance(fac, (bpy.types.Node, bpy.types.NodeSocket)): self.t.links.new(fac.outputs[0] if isinstance(fac, bpy.types.Node) else fac, f)
        else: f.default_value = fac
        return [o for o in n.outputs if o.type == 'RGBA'][0]
    def bump(self, h, strength=.4, dist=.02): return self.node('Bump', Height=h, Strength=strength, Distance=dist)
    def done(self, shader, disp=None):
        self.t.links.new(shader.outputs[0], self.out.inputs[0]); return self.m

def srgb(h):  # '#rrggbb' as light
    h = h.lstrip('#'); c = np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)]) / 255; return tuple(np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4))

def leafy(name, tones, rough=.5, through=.35, glow=None, back=None, clump=3.0, shine=.35):
    """Leaves: each has its own tone, clumps of them are lighter or darker, and light comes through them."""
    n = N(name); g = n.node('NewGeometry'); own = n.ramp(g.outputs['Random Per Island'], [(i / max(1, len(tones) - 1), srgb(t)) for i, t in enumerate(tones)])
    big = n.noise(clump, 2, .5, n.where('Object')); shade = n.ramp(big, [(.3, (.55, .55, .55)), (.7, (1.25, 1.25, 1.2))]); col = n.mix(1.0, own, shade, 'MULTIPLY')
    if back: col = n.mix(g.outputs['Backfacing'], col, srgb(back))
    p = n.node('BsdfPrincipled', Roughness=rough); n.put(p, 'Base Color', col); n.put(p, 'Specular IOR Level', shine)
    warm = n.mix(1.0, col, srgb(glow) if glow else (1.0, .95, .45), 'MULTIPLY'); tr = n.node('BsdfTranslucent'); n.put(tr, 'Color', warm)
    m = n.node('MixShader'); m.inputs[0].default_value = through; n.t.links.new(p.outputs[0], m.inputs[1]); n.t.links.new(tr.outputs[0], m.inputs[2]); return n.done(m)

def rough(name, tones, scale=6, stretch=(1, 1, 1), bump=.6, dist=.03, rough=.9, fine=40):
    """Bark, soil, plaster: three tones in patches, with a bump."""
    n = N(name); mp = n.node('Mapping'); n.put(mp, 'Vector', n.where('Object')); mp.inputs['Scale'].default_value = stretch
    a = n.noise(scale, 6, .62, mp.outputs[0]); b = n.noise(fine, 3, .6, mp.outputs[0]); h = n.math('ADD', a.outputs[0], n.math('MULTIPLY', b.outputs[0], .25))
    col = n.ramp(a, [(.28 + .44 * i / max(1, len(tones) - 1), srgb(t)) for i, t in enumerate(tones)]); p = n.node('BsdfPrincipled', Roughness=rough); n.put(p, 'Base Color', col); n.put(p, 'Specular IOR Level', .2)
    n.put(p, 'Normal', n.bump(h, bump, dist)); return n.done(p)

def plain(name, colour, rough=.5, shine=.5, glow=None, strength=0, coat=0, sub=0):
    n = N(name); p = n.node('BsdfPrincipled', Roughness=rough); n.put(p, 'Base Color', srgb(colour)); n.put(p, 'Specular IOR Level', shine); n.put(p, 'Coat Weight', coat)
    if sub: n.put(p, 'Subsurface Weight', sub); n.put(p, 'Subsurface Radius', (.05, .03, .02))
    if glow: n.put(p, 'Emission Color', srgb(glow)); n.put(p, 'Emission Strength', strength)
    return n.done(p)

# ---- meshes ----------------------------------------------------------------------------------------
def mesh(name, verts, faces, mat, smooth=True):
    """faces: a list of arrays, each of one size: (k, 3), (k, 4)..."""
    me = bpy.data.meshes.new(name); verts = np.asarray(verts, np.float32); faces = [np.asarray(f, np.int32) for f in (faces if isinstance(faces, (list, tuple)) else [faces]) if len(f)]
    me.vertices.add(len(verts)); me.vertices.foreach_set('co', verts.ravel()); me.loops.add(sum(f.size for f in faces)); me.loops.foreach_set('vertex_index', np.concatenate([f.ravel() for f in faces]))
    start = []; at = 0
    for f in faces: start.append(at + np.arange(len(f)) * f.shape[1]); at += f.size
    me.polygons.add(sum(len(f) for f in faces)); me.polygons.foreach_set('loop_start', np.concatenate(start).astype(np.int32)); me.update(calc_edges=True)
    if smooth: me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool))
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    if mat: me.materials.append(mat)
    return o

def many(name, shape, at, along, up, size, mat, smooth=True):
    """One small shape (verts, faces) at many places: x goes along `along`, z near `up`."""
    verts, faces = shape; at = np.atleast_2d(at); n = len(at)
    if not n: return None
    x = unit(np.broadcast_to(along, (n, 3)).astype(float)); z = np.broadcast_to(up, (n, 3)).astype(float); z = unit(z - (z * x).sum(1, keepdims=True) * x + 1e-6); y = np.cross(z, x)
    size = np.broadcast_to(np.asarray(size, float).reshape(-1, 1) if np.ndim(size) < 2 else size, (n, 1) if np.ndim(size) < 2 else (n, 3)); s = np.broadcast_to(size, (n, 3))
    v = at[:, None] + (verts[None, :, 0:1] * s[:, None, 0:1]) * x[:, None] + (verts[None, :, 1:2] * s[:, None, 1:2]) * y[:, None] + (verts[None, :, 2:3] * s[:, None, 2:3]) * z[:, None]
    k = len(verts); f = [(np.asarray(g)[None] + (np.arange(n) * k)[:, None, None]).reshape(-1, np.asarray(g).shape[1]) for g in (faces if isinstance(faces, list) else [faces])]
    return mesh(name, v.reshape(-1, 3), f, mat, smooth)

LEAF = (np.array([(0, 0, 0), (.3, .25, .07), (.72, .2, .05), (1, 0, -.1), (.72, -.2, .05), (.3, -.25, .07), (.3, 0, 0), (.72, 0, -.01)]), [np.array([(0, 6, 1), (0, 5, 6), (2, 7, 3), (7, 4, 3)]), np.array([(1, 6, 7, 2), (6, 5, 4, 7)])])
ROUND = (np.array([(0, 0, 0), (.25, .36, .08), (.7, .36, .06), (1, 0, -.06), (.7, -.36, .06), (.25, -.36, .08), (.3, 0, 0), (.7, 0, 0)]), LEAF[1])
LANCE = (np.array([(0, 0, 0), (.35, .1, .03), (.75, .075, .0), (1, 0, -.06), (.75, -.075, 0), (.35, -.1, .03), (.35, 0, 0), (.75, 0, -.02)]), LEAF[1])
def fine(shape, n=9):
    """The same leaf with a smooth edge, for plants that are seen from near."""
    kind = 'round' if shape is ROUND else 'lance' if shape is LANCE else 'leaf'; t = np.linspace(0, 1, n); peak, p = {'round': (.36, .62), 'leaf': (.25, .74), 'lance': (.1, .8)}[kind]; W = peak * np.sin(np.pi * t ** p) ** (.62 if kind == 'round' else .9); mid = .05 * np.sin(np.pi * t) - .10 * t ** 2; up = .30 * W
    v = np.concatenate([np.column_stack([t, W, mid + up]), np.column_stack([t, -W, mid + up]), np.column_stack([t, W * .5, mid + up * .35]), np.column_stack([t, -W * .5, mid + up * .35]), np.column_stack([t, W * 0, mid])]); q = [(a * n + i, a * n + i + 1, b * n + i + 1, b * n + i) for i in range(n - 1) for a, b in ((0, 2), (2, 4), (4, 3), (3, 1))]; return v, [np.array(q)[:, ::-1]]
def ball(rings=6, seg=8, squash=1.0):
    v = [(0, 0, -squash)]; f3 = []; f4 = []
    for i in range(1, rings):
        a = math.pi * i / rings
        for j in range(seg): b = 2 * math.pi * j / seg; v.append((math.sin(a) * math.cos(b), math.sin(a) * math.sin(b), -math.cos(a) * squash))
    v.append((0, 0, squash)); last = len(v) - 1
    for j in range(seg): f3.append((0, 1 + (j + 1) % seg, 1 + j)); f3.append((last, last - seg + j, last - seg + (j + 1) % seg))
    for i in range(rings - 2):
        for j in range(seg): a = 1 + i * seg; f4.append((a + j, a + (j + 1) % seg, a + seg + (j + 1) % seg, a + seg + j))
    return np.array(v), [np.array(f3), np.array(f4)]

def tubes(name, lines, mat, res=3):
    """lines: [(points, radii)]: trunks and branches."""
    cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = 1.0; cu.bevel_resolution = res; cu.use_fill_caps = True
    for p, r in lines:
        if len(p) < 2: continue
        s = cu.splines.new('POLY'); s.points.add(len(p) - 1); s.points.foreach_set('co', np.column_stack([p, np.ones(len(p))]).astype(np.float32).ravel()); s.points.foreach_set('radius', np.asarray(r, np.float32)); s.use_smooth = True
    o = bpy.data.objects.new(name, cu); bpy.context.scene.collection.objects.link(o); cu.materials.append(mat); return o

def ground(size=60, z=0.0, catch=True, mat=None):
    bpy.ops.mesh.primitive_plane_add(size=size, location=(0, 0, z)); o = bpy.context.object; o.is_shadow_catcher = catch
    if mat: o.data.materials.append(mat)
    return o
def add(kind, loc=(0, 0, 0), scale=(1, 1, 1), rot=(0, 0, 0), mat=None, bevel=0, seg=3, smooth=False, **kw):
    getattr(bpy.ops.mesh, f'primitive_{kind}_add')(location=loc, rotation=rot, **kw); o = bpy.context.object; o.scale = scale
    if mat: o.data.materials.append(mat)
    if bevel: bpy.ops.object.transform_apply(location=False, rotation=False, scale=True); b = o.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = seg; b.limit_method = 'ANGLE'
    if smooth: bpy.ops.object.shade_smooth()
    return o
