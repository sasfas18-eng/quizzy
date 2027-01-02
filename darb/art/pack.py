# Puts the baked pictures together into sheets for the page, and writes the table of what is where (js/sprites.js).
# pack.py [<raw folder> <darb folder>] : packs all that is baked so far.
import sys, os, json, math
import numpy as np
from PIL import Image
HERE_ = os.path.dirname(os.path.abspath(__file__)); RAW = sys.argv[1] if len(sys.argv) > 1 else HERE_ + '/raw'; DARB = sys.argv[2] if len(sys.argv) > 2 else os.path.dirname(HERE_); OUT = DARB + '/img/farm/'; os.makedirs(OUT, exist_ok=True)
TREES = ['juniper', 'almond', 'orange', 'olive', 'pomegranate', 'palm', 'sidr', 'acacia']; GROUND = ['c00', 'c10', 'c01', 'c11', 'yard', 'basin', 'basin-wet', 'wall0', 'wall1', 'pier']
table, sizes, room, foot = {}, {}, {}, None; r1 = lambda v: round(float(v), 1) if abs(v - round(v)) > .05 else int(round(v))
def tidy(im, shade):  # no faint frame about a picture, and no haze about a shadow
    a = np.asarray(im).astype(np.float32).copy(); al = a[:, :, 3]; h, w = al.shape
    if shade: al = np.clip((al - 20) / 235, 0, 1) * 255; x = np.minimum(np.arange(w), np.arange(w)[::-1]); y = np.minimum(np.arange(h), np.arange(h)[::-1]); q = lambda v: np.clip(v / 9, 0, 1); al = al * q(x)[None, :] * q(y)[:, None]
    else: edge = np.ones((h, w), bool); edge[3:-3, 3:-3] = False; al = np.where(edge & (al < 90), 0, np.where(al < 5, 0, al))
    a[:, :, 3] = al; return Image.fromarray(a.clip(0, 255).astype(np.uint8), 'RGBA')
def load(f): return lift(f, tidy(Image.open(f + '.png').convert('RGBA'), f.endswith('-shade'))), json.load(open(f + '.json'))
def trim(im, ox, oy, pad=1):
    a = np.asarray(im)[:, :, 3] > 4; ys, xs = np.where(a.any(1))[0], np.where(a.any(0))[0]
    if not len(xs): return im.crop((0, 0, 2, 2)), ox, oy
    x0, x1, y0, y1 = max(0, xs[0] - pad), min(im.width, xs[-1] + 1 + pad), max(0, ys[0] - pad), min(im.height, ys[-1] + 1 + pad); return im.crop((x0, y0, x1, y1)), ox - x0, oy - y0
def bleed(im):  # the colour goes on a little under the clear edge, so that nothing dark shows there when it is made smaller
    a = np.asarray(im).astype(np.float32); al = a[:, :, 3:] / 255; rgb = a[:, :, :3] * al; w = al.copy(); acc, wt = rgb.copy(), w.copy()
    for s in (1, 2, 4):
        for dx, dy in ((s, 0), (-s, 0), (0, s), (0, -s)): acc += np.roll(rgb, (dy, dx), (0, 1)) * .5; wt += np.roll(w, (dy, dx), (0, 1)) * .5
    fill = np.where(wt > 1e-3, acc / np.maximum(wt, 1e-3), 0); out = np.where(al > .98, a[:, :, :3], np.where(al > .02, a[:, :, :3], fill)); return Image.fromarray(np.concatenate([out, a[:, :, 3:]], 2).clip(0, 255).astype(np.uint8), 'RGBA')
KEPT = f'{RAW}/packed.json'; kept = json.load(open(KEPT)) if os.path.exists(KEPT) else {}; HERE = os.path.getmtime(__file__)
def stamp(files): return round(max([HERE] + [os.path.getmtime(f + '.png') for f in files]), 2)
def sheet(name, files, make, width, quality=82):  # a sheet is made again only if one of its pictures is newer
    global foot
    at = stamp(files); old = kept.get(name)
    if old and old['at'] == at and os.path.exists(OUT + name + '.webp'): table[name], room[name], sizes[name] = old['table'], old['room'], os.path.getsize(OUT + name + '.webp'); return
    pics = make(files)
    gap = 4; order = sorted(range(len(pics)), key=lambda i: -pics[i][0].height); x = y = row = 0; spot = {}; W = max(width, max(p[0].width for p in pics))
    for i in order:
        im = pics[i][0]
        if x and x + im.width > W: x, y, row = 0, y + row + gap, 0
        spot[i] = (x, y); x += im.width + gap; row = max(row, im.height)
    used = max(spot[i][0] + pics[i][0].width for i in spot); S = Image.new('RGBA', ((used + 3) // 4 * 4, (y + row + 3) // 4 * 4))
    for i, p in enumerate(pics): S.paste(p[0], spot[i])
    room[name] = S.size; bleed(S).save(OUT + name + '.webp', quality=quality, alpha_quality=88, method=6, exact=True); sizes[name] = os.path.getsize(OUT + name + '.webp')
    table[name] = [[spot[i][0], spot[i][1], p[0].width, p[0].height, *[r1(v) for v in p[1:]]] for i, p in enumerate(pics)]; kept[name] = dict(at=at, table=table[name], room=room[name])
# By night the darkest leaves would be lost on the page: they are raised a little, the lights stay as they are.
LIFT = dict(juniper=(1.55, .95), orange=(1.35, .7), palm=(1.4, .5), olive=(1.25, .5), pomegranate=(1.25, .5), sidr=(1.25, .5), acacia=(1.18, .35), almond=(1.1, .3)); SKY = np.array([.030, .044, .090], np.float32)
def lift(f, im):
    k = next((v for n, v in LIFT.items() if n in os.path.basename(f)), None) if f.startswith(f'{RAW}/night/') and not f.endswith('-shade') else None
    return raised(im, k) if k else im
def raised(im, k):
    a = np.asarray(im).astype(np.float32).copy(); c = a[:, :, :3] / 255; a[:, :, :3] = 255 * (c * k[0] / (1 + (k[0] - 1) * c) + SKY * k[1] * (1 - c)); return Image.fromarray(a.clip(0, 255).astype(np.uint8), 'RGBA')
def melted(f, im, m):  # what lies on the land runs out into it: a basin all round, the yard at its two front sides
    if 'soft' not in m and not f.endswith('/yard'): return im
    y, x = np.mgrid[0:im.height, 0:im.width]; u = (x - m['ox']) / m['px']; v = (y - m['oy']) / m['px'] / math.sin(math.radians(38)); k = math.sqrt(.5)
    t = (m['soft'][1] - np.hypot(u, v)) / (m['soft'][1] - m['soft'][0]) if 'soft' in m else np.minimum(7 - (u + v) * k, 7 + (u - v) * k) / 1.6
    t = np.clip(t, 0, 1); a = np.asarray(im).astype(np.float32).copy(); a[:, :, 3] *= t * t * (3 - 2 * t); return Image.fromarray(a.clip(0, 255).astype(np.uint8), 'RGBA')
def piece(f): im, m = load(f); return trim(melted(f, im, m), m['ox'], m['oy'])
LAMP = Image.open(f'{RAW}/lantern.png').convert('RGBA').split()[3]  # the lantern of the timer's view stands before the tree
def behind(im, m):
    W, H = LAMP.size; box = (m['x0'] * W, (1 - m['y1']) * H, m['x1'] * W, (1 - m['y0']) * H); cut = LAMP.transform(im.size, Image.EXTENT, box, Image.BICUBIC); a = np.asarray(im).astype(np.float32).copy(); a[:, :, 3] *= 1 - np.asarray(cut).astype(np.float32) / 255; return Image.fromarray(a.clip(0, 255).astype(np.uint8), 'RGBA')
pieces = lambda files: [piece(f) for f in files]
def ages(files):  # where it stands on the view, in ten-thousandths of its width and height
    pics = []
    for f in files:
        im, m = load(f); cut, ox, oy = trim(behind(im, m), 0, 0); w, h = m['x1'] - m['x0'], m['y1'] - m['y0']; box = (m['x0'] - ox / im.width * w, 1 - m['y1'] - oy / im.height * h, cut.width / im.width * w, cut.height / im.height * h); pics.append((cut, *[1e4 * v for v in box]))
    return pics
def view(files): return Image.open(files[0] + '.png').convert('RGB')
for L in ('day', 'dusk', 'night'):
    R = f'{RAW}/{L}/'; has = lambda n: all(os.path.exists(f + '.json') for f in n)
    def add(name, files, make, width, quality=82): files = [R + f for f in files]; has(files) and sheet(f'{name}-{L}', files, make, width, quality)
    add('ground', GROUND, pieces, 1160, 82)
    add('house', ['house', 'lamp', 'lamp-lit'] + ['hoopoe-' + p for p in ('stand', 'crest', 'peck', 'up', 'down', 'glide')], pieces, 1440, 86)
    for k in TREES: add(f'tree-{k}', [f'{k}-{j}{s}' for j in range(4) for s in ('', '-shade')], pieces, 720)
    if os.path.exists(R + 'plate.png'):
        n = f'view-{L}'; at = stamp([R + 'plate'])
        if kept.get(n) != at or not os.path.exists(OUT + n + '.webp'): view([R + 'plate']).save(OUT + n + '.webp', quality=82, method=6); kept[n] = at
        sizes[n] = os.path.getsize(OUT + n + '.webp')
    for k in TREES:
        add(f'grow-{k}', [f'grow-{k}-{j}' for j in range(8)], ages, 1500)
        if has([R + f'grow-{k}-0']): m = json.load(open(R + f'grow-{k}-0.json')); foot = (m['u'], 1 - m['v'])
T = [f'{RAW}/day/thumb-{k}-{j}' for j in (0, 1) for k in range(8)]
if all(os.path.exists(f + '.png') for f in T):
    S = Image.new('RGBA', (8 * 176, 2 * 176)); 
    for i, f in enumerate(T): S.alpha_composite(Image.open(f + '.png').convert('RGBA').resize((176, 176), Image.LANCZOS), (i % 8 * 176, i // 8 * 176))
    bleed(S).save(OUT + 'trees.webp', quality=86, alpha_quality=90, method=6, exact=True); sizes['trees'] = os.path.getsize(OUT + 'trees.webp')
T = [f'{RAW}/day/place-{n}' for n in ('gate', 'gate-open', 'oasis')]
if all(os.path.exists(f + '.png') for f in T):
    S = Image.new('RGBA', (3 * 256, 256))
    for i, f in enumerate(T): S.alpha_composite(Image.open(f + '.png').convert('RGBA').resize((256, 256), Image.LANCZOS), (i * 256, 0))
    bleed(S).save(OUT + 'places.webp', quality=88, alpha_quality=92, method=6, exact=True); sizes['places'] = os.path.getsize(OUT + 'places.webp')
T = f'{RAW}/night/fanous.png'  # the lantern of Ramadan
if os.path.exists(T): bleed(Image.open(T).convert('RGBA').resize((200, 400), Image.LANCZOS)).save(DARB + '/img/fanous.webp', quality=88, alpha_quality=92, method=6, exact=True); sizes['fanous'] = os.path.getsize(DARB + '/img/fanous.webp')
json.dump(kept, open(KEPT, 'w'))
with open(DARB + '/js/sprites.js', 'w') as f:
    f.write('// Made by art/pack.py: where each picture lies in its sheet (img/farm), as left, top, width, height, and the foot it stands on.\n// In the sheets that begin with «grow-» the last four say where it stands on the view, in ten-thousandths.\nexport const SHEETS = {\n')
    for k, v in table.items(): f.write(f"  '{k}': {json.dumps(v, separators=(',', ':'))},\n")
    f.write('};\n')
    if foot: f.write('// How large the sheets of the growing trees are, and where the tree stands on the view.\nexport const ROOM = ' + json.dumps({k: list(v) for k, v in room.items() if k.startswith('grow-')}, separators=(',', ':')) + ';\nexport const FOOT = ' + json.dumps([round(v, 4) for v in foot]) + ';\n')
print(len(sizes), 'sheets', round(sum(sizes.values()) / 1e6, 2), 'MB'); print({k: round(v / 1000) for k, v in sizes.items()})
