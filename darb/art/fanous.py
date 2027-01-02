# The lantern of Ramadan: a brass one with six coloured faces and a tassel, lit from inside. fanous.py -- [draft]
import os, sys; HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from bits import *
RAW = os.environ.get('BAKE_RAW', HERE + '/raw'); a = sys.argv[sys.argv.index('--') + 1:]; DRAFT = 'draft' in a; SIDES = 6; TURN = math.radians(-90 + 30 + 13)

def brass(name, tones=('#8a5a1f', '#c98f38', '#f0c56a'), rough=.27):
    n = N(name); col = n.ramp(n.noise(7, 4, .6, n.where('Object')), [(.3, srgb(tones[0])), (.5, srgb(tones[1])), (.72, srgb(tones[2]))]); p = n.node('BsdfPrincipled', Roughness=rough, Metallic=.92); n.put(p, 'Base Color', col); n.put(p, 'Normal', n.bump(n.noise(38, 2, .5, n.where('Object')), .10, .01)); return n.done(p)
def glass(name, deep, lit, strength):  # light comes through it, more in the middle of its height, and not evenly: it is blown by hand
    n = N(name); z = n.node('SeparateXYZ'); n.put(z, 'Vector', n.where('Object')); far = n.math('ABSOLUTE', n.math('SUBTRACT', z.outputs[2], .95)); col = n.ramp(far, [(.0, srgb(lit)), (.42, srgb(deep)), (.95, tuple(c * .45 for c in srgb(deep)))])
    waves = n.ramp(n.noise(5.5, 3, .55, n.where('Object'), .6), [(.3, (.62, .62, .62)), (.7, (1.15, 1.15, 1.15))]); col = n.mix(1.0, col, waves, 'MULTIPLY'); p = n.node('BsdfPrincipled', Roughness=.12); n.put(p, 'Base Color', srgb(deep)); n.put(p, 'Emission Color', col); n.put(p, 'Emission Strength', strength); n.put(p, 'Coat Weight', .5); return n.done(p)

def fanous():
    at = lambda r, k, z: V(r * math.cos(TURN + k * 2 * math.pi / SIDES), r * math.sin(TURN + k * 2 * math.pi / SIDES), z); gold = brass('brass'); dim = brass('old brass', ('#6b431a', '#9c6a2b', '#c99446'), .36)
    LEVELS = [(.14, .40), (.50, .64), (1.40, .64), (1.74, .43)]; amber = glass('amber', '#d9560a', '#ffb02e', 2.5); teal = glass('teal', '#047e86', '#22cfc4', 1.9); rose = glass('rose', '#b00d31', '#ff3f4c', 2.2); blue = glass('violet', '#4a24bd', '#8a5cff', 2.4)
    def face(name, pts, mat): mesh(name, np.array(pts), [np.arange(len(pts))[None]], mat, smooth=False)
    bars, thin = [], []
    for k in range(SIDES):
        bars.append((np.array([at(r, k, z) for z, r in LEVELS]), [.040] * 4))
        for z, r in LEVELS: bars.append((np.array([at(r, k, z), at(r, k + 1, z)]), [.046, .046]))
        q = .972; lo = [at(LEVELS[0][1] * q, k, LEVELS[0][0]), at(LEVELS[0][1] * q, k + 1, LEVELS[0][0])]; p00, p10 = at(LEVELS[1][1] * q, k, LEVELS[1][0]), at(LEVELS[1][1] * q, k + 1, LEVELS[1][0]); p01, p11 = at(LEVELS[2][1] * q, k, LEVELS[2][0]), at(LEVELS[2][1] * q, k + 1, LEVELS[2][0]); hi = [at(LEVELS[3][1] * q, k, LEVELS[3][0]), at(LEVELS[3][1] * q, k + 1, LEVELS[3][0])]
        face(f'low{k}', [lo[0], lo[1], p10, p00], teal if k % 2 else blue); face(f'high{k}', [p01, p11, hi[1], hi[0]], blue if k % 2 else teal)
        mb, mr, mt, ml = (p00 + p10) / 2, (p10 + p11) / 2, (p01 + p11) / 2, (p00 + p01) / 2; face(f'heart{k}', [mb, mr, mt, ml], amber)
        for i, tri in enumerate(([p00, mb, ml], [p10, mr, mb], [p11, mt, mr], [p01, ml, mt])): face(f'corner{k}{i}', tri, (rose, teal)[(i + k) % 2] if k % 2 else (teal, rose)[(i + k) % 2])
        out = unit(at(1, k + .5, 0)) * .022
        for s, e in ((mb, mr), (mr, mt), (mt, ml), (ml, mb)): thin.append((np.array([s + out, e + out]), [.020, .020]))
        mid = (mb + mt) / 2 + out; side = unit(p10 - p00); up = V(0, 0, 1)  # a star of eight points in the middle
        for turn in (0, math.pi / 4):
            c = [mid + (side * math.cos(turn + i * math.pi / 2) + up * math.sin(turn + i * math.pi / 2)) * .158 for i in range(5)]; thin.append((np.array(c), [.0135] * 5))
        for s, e in ((lo[0], p10), (lo[1], p00)): thin.append((np.array([s + out * .8, e + out * .8]), [.012, .012]))
    tubes('bars', bars, gold, 4); tubes('thin', thin, gold, 3)
    def turned(name, prof, mat, n=48):  # a round piece from its outline (radius, height)
        prof = np.array(prof, float); t = np.arange(n) * 2 * np.pi / n; v = np.column_stack([np.outer(prof[:, 0], np.cos(t)).ravel(), np.outer(prof[:, 0], np.sin(t)).ravel(), np.repeat(prof[:, 1], n)]); i = np.arange((len(prof) - 1) * n).reshape(-1, n); j = np.roll(i, -1, 1); mesh(name, v, [np.column_stack([i.ravel(), j.ravel(), j.ravel() + n, i.ravel() + n])], mat)
    s = np.linspace(0, 1, 26); dome = np.column_stack([.47 * np.cos(s * 1.5) ** .8 * (1 - .18 * np.sin(s * 3.1)) + .03 * (1 - s), 1.77 + .50 * s ** 1.15]); turned('dome', np.vstack([[(.0, 1.70), (.50, 1.72), (.52, 1.755), (.48, 1.78)], dome, [(.045, 2.28), (.075, 2.33), (.045, 2.39), (.03, 2.43)]]), gold)
    turned('foot', [(.0, .01), (.16, .0), (.30, .03), (.47, .09), (.48, .125), (.43, .155), (.0, .155)], dim); turned('drop', [(.0, -.16), (.05, -.14), (.085, -.08), (.05, -.02), (.06, .02), (.0, .03)], gold)
    for k in range(SIDES): add('uv_sphere', tuple(at(.515, k, 1.755)), (1, 1, 1), mat=gold, radius=.050, segments=20, ring_count=12, smooth=True)
    a = np.linspace(0, 2 * np.pi, 33); tubes('ring', [(np.column_stack([np.cos(a) * .125, np.zeros(33), 2.535 + np.sin(a) * .125]), [.024] * 33)], gold, 4)
    rng = np.random.default_rng(4); t = np.linspace(0, 1, 7); L = []  # the tassel
    for i in range(230): w = rng.normal(size=2); w = w / max(1, np.hypot(*w) / 1.7); L.append((np.column_stack([w[0] * (.022 + .040 * t ** .7), w[1] * (.022 + .040 * t ** .7), -.15 - t * rng.uniform(.52, .60)]), [.0075] * 7))
    tubes('threads', L, rough('thread', ['#6d4bd0', '#8f6ff0', '#c3aefc'], 20, rough=.7), 1); turned('knot', [(.0, -.30), (.058, -.29), (.066, -.26), (.058, -.23), (.0, -.22)], gold, 24)

os.makedirs(f'{RAW}/night', exist_ok=True); h = 520 if not DRAFT else 400; fresh(h // 2, h, 320 if not DRAFT else 64); light('night', 20); bpy.context.scene.view_settings.look = 'AgX - Punchy'
fanous()
for at, power, colour in (((-1.5, -2.2, 2.9), 330, (1, .80, .52)), ((1.9, -1.0, .6), 110, (1, .55, .25)), ((1.6, 1.6, 2.6), 220, (.62, .55, 1))): d = bpy.data.lights.new('lamp', 'POINT'); d.energy = power; d.color = colour; d.shadow_soft_size = .35; o = bpy.data.objects.new('lamp', d); o.location = at; bpy.context.scene.collection.objects.link(o)
camera((0, 0, .955), 30, 3, 0, ortho=3.52); shot(f'{RAW}/night/fanous.png')
