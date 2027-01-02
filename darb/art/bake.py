# Bakes the pictures of the farm, one family at a time: bake.py -- <what> <light> [<which>] [draft]
# Everything of the farm is seen from one direction, so that the page can lay it out as it likes.
import os, sys; HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import json
from bits import *
RAW = os.environ.get('BAKE_RAW', HERE + '/raw')
e_ = math.radians(ELEV); R_ = V(.70710678, .70710678, 0); U_ = V(-.70710678 * math.sin(e_), .70710678 * math.sin(e_), math.cos(e_))
a = sys.argv[sys.argv.index('--') + 1:]; what, kind = a[0], a[1]; which = a[2] if len(a) > 2 else ''; DRAFT = 'draft' in a
SPP = 24 if DRAFT else 56
def out(name): os.makedirs(f'{RAW}/{kind}', exist_ok=True); return f'{RAW}/{kind}/{name}'
def points(objs):  # the corners of things, as they stand
    dg = bpy.context.evaluated_depsgraph_get(); got = []
    for o in objs:
        M = np.array(o.matrix_world)
        if o.type == 'MESH': me = o.evaluated_get(dg).data; v = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', v); v = v.reshape(-1, 3)
        elif o.type == 'CURVE': v = np.concatenate([np.array([tuple(p.co)[:3] for p in s.points]) for s in o.data.splines])
        else: continue
        got.append(v @ M[:3, :3].T + M[:3, 3])
    return np.concatenate(got)
def iso(px, pts, pad=.12):
    """Frames the points: px to the metre. Gives where the world's (0, 0, 0) falls in the picture."""
    s = bpy.context.scene; x = pts @ R_; y = pts @ U_; x0, x1, y0, y1 = x.min() - pad, x.max() + pad, y.min() - pad, y.max() + pad; w, h = int(math.ceil((x1 - x0) * px)), int(math.ceil((y1 - y0) * px)); w += w % 2; h += h % 2; cx, cy = x0 + w / px / 2, y1 - h / px / 2
    c = bpy.data.cameras.new('iso'); o = bpy.data.objects.new('iso', c); s.collection.objects.link(o); back = np.cross(R_, U_); o.location = R_ * cx + U_ * cy + back * 90; o.rotation_euler = Vector(back).to_track_quat('Z', 'Y').to_euler(); c.type = 'ORTHO'; c.ortho_scale = max(w, h) / px; c.clip_end = 400; s.camera = o; s.render.resolution_x, s.render.resolution_y = w, h
    return w / 2 - cx * px, h / 2 + cy * px
def keep(name, ox, oy, px, **more): json.dump(dict(ox=round(ox, 2), oy=round(oy, 2), px=px, **more), open(out(name + '.json'), 'w'))
def unseen(objs): [setattr(o, 'visible_camera', False) for o in objs]
def only(): return [o for o in bpy.data.objects if o.type in ('MESH', 'CURVE')]
def start(spp=None): fresh(64, 64, spp or SPP); light(kind, AZ)
night = kind == 'night'; lit = kind != 'day'

def yard():
    block(yard_top, 7); dress(8, 220, 70, lambda x, y: (np.hypot(x - 2.4, y + 1.5) > 1.4) & ~((np.abs(x + 2.9) < 2.1) & (np.abs(y + 2.5) < 1.5))); g = only()
    put(lambda: house(night), (0, 0, 0)); put(lambda: KINDS[5](1.0, 3), (4.3, 2.6, 0)); put(lambda: KINDS[5](.5, 5), (5.6, -.6, 0)); put(lambda: KINDS[4](.9, 8), (-5.0, -5.3, 0)); return g, [o for o in only() if o not in g]
if what == 'ground':
    start(); seed = {'dry': 3, 'wet': 3, 'grove': 9, 'yard': 7}[which]
    if which == 'yard': g, h = yard(); unseen(h)
    else:
        block(field_top(which == 'wet') if which != 'grove' else grove_top(True), seed); dress(seed, avoid=None if which != 'grove' else (lambda x, y: np.min([np.hypot(x - q, y - w) for q, w in GROVE], axis=0) > 1.5)); g = only()
        if which == 'wet': water()
    ox, oy = iso(56, np.array([(x, y, z) for x in (-H, H) for y in (-H, H) for z in (0, -1.5)] + [(0, 0, .1)]), .06); shot(out(which + '.png')); keep(which, ox, oy, 56)
elif what == 'house':
    start(); g, h = yard(); unseen(g); ox, oy = iso(64, points(h)); shot(out('house.png')); keep('house', ox, oy, 64)
elif what == 'tree':
    k = NAMES.index(which); sun = None
    for j, (g, seed) in enumerate(((1.0, 3), (1.0, 11), (.5, 5), (.14, 7))):
        if len(a) > 3 and a[3].isdigit() and j != int(a[3]): continue
        s = .1 if False else 1.0; start(); KINDS[k](g, seed); t = only(); pts = points(t); G = ground(60); G.visible_camera = False; ox, oy = iso(64, pts); shot(out(f'{which}-{j}.png')); keep(f'{which}-{j}', ox, oy, 64)
        G.visible_camera = True; unseen(t); S = bpy.data.objects['sun']; to = np.array(S.matrix_world)[:3, 2]; flat = pts - to * (pts[:, 2:3] / to[2]); bpy.context.scene.cycles.samples = 48; ox, oy = iso(32, np.concatenate([flat, flat + V(.5, .5, 0), flat - V(.5, .5, 0)]), .5); shot(out(f'{which}-{j}-shade.png')); keep(f'{which}-{j}-shade', ox, oy, 32)
elif what == 'crop':
    k = CROP_NAMES.index(which); start(); CL = 10.1 / 11; GAP = 5.5; seen = []; hid = []; ages = [1.0] * 6 + [.36] * 3
    for i, g in enumerate(ages):
        rng = np.random.default_rng(40 + i); c = R_ * GAP * i
        def patch(x0, x1, r, o=c): n = max(1, int(round(PER[k] * (x1 - x0)))); at = spots(rng, n, l=(x1 - x0) / 2) + V((x0 + x1) / 2, -r * PITCH, 0); return at + o
        o0 = set(only()); CROPS[k](rng, patch(-CL / 2, CL / 2, 0), g); seen += [o for o in only() if o not in o0]; o0 = set(only()); CROPS[k](rng, np.concatenate([patch(-1.6, -CL / 2, 0), patch(CL / 2, 1.6, 0), patch(-1.6, 1.6, -1), patch(-1.6, 1.6, 1)]), g); hid += [o for o in only() if o not in o0]
    unseen(hid)
    for i in range(len(ages)): bpy.ops.mesh.primitive_plane_add(size=1, location=R_ * GAP * i + V(0, 0, .05)); p = bpy.context.object; p.scale = (CL, PITCH, 1); p.is_shadow_catcher = True
    top = max(points(seen)[:, 2]) + .05; w = 1.05; ox, oy = iso(64, np.array([V(0, 0, 0) - R_ * w, R_ * (GAP * 8 + w), R_ * 0 + V(-.62, .62, top), V(.62, -.62, -.05)]), .0); shot(out(which + '.png')); keep(which, ox, oy, 64, step=GAP * 64, n=len(ages), half=w * 64)
elif what == 'bits':
    for pose in ('stand', 'crest', 'peck', 'up', 'down', 'glide'):
        start(64); put(lambda: hoopoe(pose), (0, 0, 0), 1.0, math.radians(45)); ox, oy = iso(150, points(only()), .03); shot(out(f'hoopoe-{pose}.png')); keep(f'hoopoe-{pose}', ox, oy, 150)
    start(); harvest(); t = only(); ground(20); ox, oy = iso(64, np.concatenate([points(t), np.array([(1.6, 1.6, 0)])]), .15); shot(out('harvest.png')); keep('harvest', ox, oy, 64)
    for nm, on in (('lamp', False), ('lamp-lit', True)):
        start(); post(on); t = only(); ground(20); ox, oy = iso(64, np.concatenate([points(t), np.array([(.5, .9, 0)])]), .15); [o for o in bpy.data.objects if o.type == 'LIGHT' and o.name.startswith('lamp') and setattr(o.data, 'energy', o.data.energy * .25)]; shot(out(nm + '.png')); keep(nm, ox, oy, 64)
elif what == 'plate':
    w = 960 if DRAFT else 2048; fresh(w, w * 9 // 16, 40 if DRAFT else 110, False); light(kind, 0); sky(kind); view(kind); front(); shot(out('plate.png'))
elif what == 'grow':
    # the chosen tree on its mound, eight ages, seen as the plate sees it
    k = NAMES.index(which); W3 = 960 if DRAFT else 2276; H3 = W3 * 9 // 16; steps = ((.03, 4.4), (.10, 4.2), (.16, 2.6), (.28, 2.0), (.42, 1.55), (.60, 1.22), (.80, 1.04), (1.0, 1.0)) if which != 'palm' else ((0, .8), (.05, .95), (.13, 1.05), (.25, 1.05), (.42, 1), (.62, 1), (.82, 1), (1.0, 1.0)); sel = [int(a[3])] if len(a) > 3 and a[3].isdigit() else range(8)
    for j in sel:
        g, s = steps[j]; W3 = (960 if DRAFT else 2276) if j > 2 else (1280 if DRAFT else 3200); H3 = W3 * 9 // 16; fresh(W3, H3, 24 if DRAFT else 56); light(kind, 0); put(lambda: KINDS[k](g, 3), (0, 0, .09), s); t = only(); x, y = np.meshgrid(np.linspace(-9, 9, 160), np.linspace(-6, 12, 160), indexing='ij'); z, _, _ = land(x, y); i = np.arange(159 * 160).reshape(159, 160)[:, :-1].ravel(); L = mesh('land', np.column_stack([x.ravel(), y.ravel(), z.ravel()]), [np.column_stack([i, i + 160, i + 161, i + 1])], plain('land', '#a98258', .9)); L.is_shadow_catcher = True
        if night: d = bpy.data.lights.new('lamp', 'POINT'); d.energy = 60; d.color = (1.0, .58, .22); d.shadow_soft_size = .15; o = bpy.data.objects.new('lamp', d); o.location = (1.95, -.95, .95); bpy.context.scene.collection.objects.link(o)
        if kind != 'day': d = bpy.data.lights.new('fill', 'AREA'); d.energy = 420 if night else 260; d.size = 7; d.color = (.80, .78, 1.0) if night else (1.0, .74, .55); d.use_shadow = False; o = bpy.data.objects.new('fill', d); o.location = (-6, -11, 6.5); o.rotation_euler = Vector((-6, -11, 4)).to_track_quat('Z', 'Y').to_euler(); bpy.context.scene.collection.objects.link(o)
        front(); bpy.context.view_layer.update(); cam = bpy.context.scene.camera; M = np.linalg.inv(np.array(cam.matrix_world)); f = CAM['lens'] / 18.0; pts = points(t); S = bpy.data.objects['sun']; to = np.array(S.matrix_world)[:3, 2]; flat = pts - to * (pts[:, 2:3] / to[2]); flat = flat[(np.abs(flat[:, 0]) < 6.5) & (flat[:, 1] > -5) & (flat[:, 1] < 10)]; q = np.concatenate([pts, flat, flat + V(.3, 0, 0), flat - V(.3, .3, 0), np.array([(0, 0, 0)])]); q = q @ M[:3, :3].T + M[:3, 3]; u = (q[:, 0] / -q[:, 2] * f + 1) / 2; v = (q[:, 1] / -q[:, 2] * f * 16 / 9 + 1) / 2; r = bpy.context.scene.render; m = .006; r.use_border = r.use_crop_to_border = True; r.border_min_x, r.border_max_x, r.border_min_y, r.border_max_y = [float(np.clip(b, 0, 1)) for b in (u.min() - m, u.max() + m, v.min() - m, v.max() + m)]; shot(out(f'grow-{which}-{j}.png')); json.dump(dict(x0=r.border_min_x, x1=r.border_max_x, y0=r.border_min_y, y1=r.border_max_y, u=float(u[-1]), v=float(v[-1]), W=W3, H=H3), open(out(f'grow-{which}-{j}.json'), 'w'))
elif what == 'thumb':
    for k, nm in enumerate(NAMES):
        for j, (g, s) in enumerate(((1.0, 1.0), (.14, 1.0))): fresh(64, 64, SPP); light('day', 0); KINDS[k](g, 3 if j == 0 else 7); pts = points(only()); lo, hi = pts.min(0), pts.max(0); wide = max(hi[0] - lo[0], (hi[2] - lo[2]) * 1.02) * 1.06; bpy.context.scene.render.resolution_x = bpy.context.scene.render.resolution_y = 224; camera(((lo[0] + hi[0]) / 2, 0, wide * .485), 40, 4, 0, ortho=wide); shot(out(f'thumb-{k}-{j}.png'))
