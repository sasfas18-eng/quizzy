# Eight trees of Arabia, each grown from its own seed: a skeleton that reaches for the light, then bark, leaves, flowers and fruit.
from lib import *

# ---- skeletons --------------------------------------------------------------------------------------
def colonize(rng, goals, trunk, step=.12, reach=1.4, kill=.3, lift=0.0, wander=.2, iters=260, most=5200):
    pos = [np.array(p, float) for p in trunk]; par = [-1] + list(range(len(trunk) - 1)); born = list(range(len(trunk))); A = np.array(goals); t0 = len(trunk)
    for it in range(iters):
        P = np.array(pos); tree = cKDTree(P); d, i = tree.query(A, distance_upper_bound=reach if it else 1e9); ok = np.isfinite(d)
        if not ok.any() or len(pos) > most: break
        pull = np.zeros_like(P); np.add.at(pull, i[ok], unit(A[ok] - P[i[ok]])); who = np.unique(i[ok]); go = unit(pull[who]); go = unit(go + V(0, 0, lift) + wander * rng.normal(size=go.shape)); new = P[who] + go * step
        near, _ = tree.query(new); fine = near > step * .55
        if not fine.any(): A = A[rng.random(len(A)) > .15]; continue
        for p, w in zip(new[fine], who[fine]): pos.append(p); par.append(int(w)); born.append(t0 + it)
        d2, _ = cKDTree(np.array(pos)).query(A); A = A[d2 > kill]
        if not len(A): break
    return np.array(pos), np.array(par), np.array(born, float)

class Skel:
    def __init__(self, pos, par, born): self.pos, self.par, self.born = pos, par, born / max(1, born.max())
    def young(self, g, s):  # the same tree when it was younger: less of it, and smaller
        keep = self.born <= max(g, self.born[1]); idx = np.cumsum(keep) - 1; par = self.par[keep]; par = np.where(par >= 0, idx[par], -1); k = Skel.__new__(Skel); k.pos = self.pos[keep] * s; k.par = par; k.born = self.born[keep]; return k
    def grow(self, tip, e=2.4, flare=.5, flare_h=.25):
        n = len(self.par); m = np.zeros(n); kids = [[] for _ in range(n)]; size = np.ones(n, int)
        for i in range(n - 1, 0, -1): kids[self.par[i]].append(i)
        for i in range(n - 1, -1, -1):
            m[i] = m[i] if m[i] else tip ** e
            if self.par[i] >= 0: m[self.par[i]] += m[i]; size[self.par[i]] += size[i]
        self.r = m ** (1 / e); self.r *= 1 + flare * np.exp(-self.pos[:, 2] / flare_h); self.kids = kids; self.size = size; return self
    def lines(self, smooth=2):
        out = []; todo = [(0, None)]
        while todo:
            i, root = todo.pop(); chain = ([root] if root is not None else []) + [i]
            while self.kids[i]:
                ks = sorted(self.kids[i], key=lambda k: -self.r[k]); todo += [(k, i) for k in ks[1:]]; i = ks[0]; chain.append(i)
            p = self.pos[chain].copy(); r = self.r[chain].copy()
            if root is not None: r[0] = r[1]
            for _ in range(smooth):
                if len(p) > 2: p[1:-1] = .25 * p[:-2] + .5 * p[1:-1] + .25 * p[2:]
            out.append((p, r))
        return out
    def twigs(self, most): return np.where(self.size <= most)[0]
    def heading(self, i): return unit(self.pos[i] - self.pos[np.maximum(self.par[i], 0)] + 1e-9)

def blob(rng, n, c, r, shell=.0):  # points in an egg, more of them near its skin if `shell`
    d = unit(rng.normal(size=(n, 3))); q = rng.random(n) ** (1 / 3); q = shell + (1 - shell) * q if shell else q; return V(*c) + d * q[:, None] * V(*r)
def clumps(rng, n, c, r, k, size, flat=1.0):  # an egg made of smaller ones: an uneven outline, with gaps
    m = blob(rng, k, c, V(*r) * (1 - size * .6), .55); each = np.maximum(1, rng.multinomial(n, np.ones(k) / k)); return np.concatenate([blob(rng, e, q, (min(r) * size, min(r) * size, min(r) * size * flat)) for e, q in zip(each, m)])
def stem(rng, h, n, lean=(0, 0), bend=.05):  # the trunk, up to where it parts
    t = np.linspace(0, 1, n); a = rng.uniform(0, 6.28); return np.column_stack([lean[0] * t + bend * np.sin(t * 3.1 + a) * t, lean[1] * t + bend * np.cos(t * 2.7 + a) * t, h * t])

def scatter(rng, sk, twig, per, spread):  # places for leaves: about the twigs
    i = np.repeat(sk.twigs(twig), per); at = sk.pos[i] + rng.normal(size=(len(i), 3)) * spread; return i, at
def leaves(rng, name, sk, shape, mat, size, per=6, twig=6, spread=.05, out=.8, up=.5, droop=0.0, chaos=.8, centre=None, vary=.3, face=.9):
    i, at = scatter(rng, sk, twig, per, spread); near = len(at) < 2600; shape = fine(shape) if near else shape; size = size * (.72 if near else 1); c = V(*centre) if centre is not None else V(0, 0, sk.pos[:, 2].mean()); away = unit(at - c)
    along = unit(out * away + up * V(0, 0, 1) - droop * V(0, 0, 1) + chaos * rng.normal(size=at.shape) + .4 * sk.heading(i)); facing = unit(V(0, 0, 1) * face + .55 * away + .5 * rng.normal(size=at.shape))
    return many(name, shape, at, along, facing, size * rng.uniform(1 - vary, 1 + vary, len(at)), mat)
def hang(rng, sk, n, twig, centre, low=-1.0, outer=.6):  # places for fruit: on the outside of the crown
    i = sk.twigs(twig); p = sk.pos[i]; c = V(*centre); d = np.linalg.norm((p - c) * V(1, 1, 1.1), axis=1); far = p[(d > np.quantile(d, outer)) & (p[:, 2] > low)]
    if not len(far): return far
    pick = []
    for q in far[rng.permutation(len(far))]:
        if all(np.linalg.norm(q - w) > .22 for w in pick): pick.append(q)
        if len(pick) >= n: break
    return np.array(pick)

# ---- each kind ----------------------------------------------------------------------------------------
# g is how grown it is, 0…1. Heights are in metres, for a tree that is grown.
def sprout(rng, g, shape, mat, size, stemc='#7c9a4a'):
    h = .16 + 1.2 * g; p = stem(rng, h, 6, bend=.02); tubes('stem', [(p, np.linspace(.016, .008, 6) * (1 + 2 * g))], plain('stem', stemc, .6))
    n = int(4 + 46 * g); t = rng.uniform(.35, 1, n) if n > 4 else np.array([.55, .6, .97, 1]); a = np.arange(n) * 2.4; at = p[np.clip((t * 5).round().astype(int), 0, 5)]; along = np.column_stack([np.cos(a), np.sin(a), np.full(n, .55)])
    many('first leaves', fine(shape), at, along, V(0, 0, 1) + .2 * rng.normal(size=(n, 3)), size * rng.uniform(.8, 1.25, n), mat)
def young(rng, g, shape, mat, size, bark, tall=1.0, wide=1.0):  # a year or two old: a whip with leaves all the way up, and its first side shoots
    q = float(np.clip((g - .12) / .18, 0, 1)); h = (.56 + .5 * q) * tall; p = stem(rng, h, 14, (.03, .01), .035); lines = [(p, np.linspace(.011 + .008 * q, .0035, 14))]; at, out = [], []
    def along(line, n, lo):
        u = np.linspace(lo, .97, n); i = u * (len(line) - 1); at.append(np.column_stack([np.interp(i, np.arange(len(line)), line[:, c]) for c in range(3)])); a = np.arange(n) * 2.4 + rng.uniform(0, 6.283); d = unit(line[-1] - line[0]); side = np.column_stack([np.cos(a), np.sin(a), .35 + .25 * u]); out.append(unit(side + .55 * d))
    along(p, int(16 + 12 * q), .3)
    for j in range(int(5 + 7 * q)):
        u = .3 + .55 * ((j * .618) % 1); a = j * 2.39996 + rng.normal() * .2; L = (.2 + .17 * q) * wide * (1.15 - .65 * u) * rng.uniform(.85, 1.15); b = p[int(u * 13)]; t = np.linspace(0, 1, 6)[:, None]; d = V(math.cos(a), math.sin(a), 0); line = b + d * L * t + V(0, 0, 1) * L * (.55 * t + .35 * t ** 2); lines.append((line, np.linspace(.007 + .004 * q, .003, 6))); along(line, int(7 + 5 * q), .18)
    tubes('wood', lines, bark); at, out = np.concatenate(at), np.concatenate(out); n = len(at); many('leaves', fine(shape), at, out + .22 * rng.normal(size=(n, 3)), V(0, 0, 1) + .35 * out + .3 * rng.normal(size=(n, 3)), size * rng.uniform(.75, 1.2, n), mat)
def needles(rng, g, mat):  # a conifer in its first year: needles in whorls about a thin stem
    h = .115 + 1.25 * g; p = stem(rng, h, 8, bend=.015); tubes('stem', [(p, np.linspace(.0075, .004, 8) * (1 + 2 * g))], plain('stem', '#7d6a45', .6)); n = int(6 + 60 * g); m = 7; u = np.repeat(np.linspace(.22, 1, n), m); a = np.arange(n * m) * 6.283 / m + np.repeat(np.arange(n) * .45, m); at = np.column_stack([np.interp(u * 7, np.arange(8), p[:, c]) for c in range(3)])
    along = np.column_stack([np.cos(a), np.sin(a), .35 + 1.5 * u ** 3]); many('needles', fine(LANCE), at, along + .12 * rng.normal(size=along.shape), V(0, 0, 1) + .2 * rng.normal(size=along.shape), (.105 + .12 * g) * (1.12 - .35 * u) * rng.uniform(.85, 1.15, n * m), mat)
def staged(make):
    def f(g, seed=1, **k):
        rng = np.random.default_rng(seed); return make(rng, g, .2 + .8 * g ** .85, **k)
    return f
part = lambda g, a, b: float(np.clip((g - a) / (b - a), 0, 1))  # how far g is from a to b

@staged
def orange(rng, g, s):
    leaf = leafy('orange leaf', ['#1d4a1c', '#2c6425', '#3f7d2c', '#6c9a35'], rough=.32, through=.28, clump=2.2, shine=.55); bark = rough('orange bark', ['#4a3a2c', '#6f5a45', '#8b7760'], 9, (1, 1, .35))
    if g < .12: return sprout(rng, g, ROUND, leaf, .13)
    if g < .30: return young(rng, g, ROUND, leaf, .135, bark)
    c = V(.05, 0, 2.15); goals = clumps(rng, 1500, c, (1.5, 1.45, 1.35), 26, .42); goals = goals[goals[:, 2] > .75]
    sk = Skel(*colonize(rng, goals, stem(rng, .95, 9, bend=.04), .11, 1.3, .2, .05)).young(.16 + .84 * g, s).grow(.0052 * s, 2.35, .45, .2)
    tubes('wood', sk.lines(), bark); leaves(rng, 'leaves', sk, ROUND, leaf, .155 * (.75 + .25 * g), 7, 7, .07 * s, .75, .25, 0, .8, c * s)
    k = part(g, .72, 1)
    if k > 0:
        at = hang(rng, sk, int(56 * k), 5, c * s, .7 * s, .35); m = plain('orange', '#f07a12', .42, .5, sub=.15); b = ball(8, 12, .96); away = unit(at - c * s); many('fruit', b, at + away * .09 - V(0, 0, .07), V(1, 0, 0), V(0, 0, 1), .088 * (.45 + .55 * k) * rng.uniform(.88, 1.1, len(at)), m)

@staged
def olive(rng, g, s):
    leaf = leafy('olive leaf', ['#3f5330', '#566b3d', '#6f8352', '#93a277'], rough=.45, through=.2, back='#a9b694', clump=1.8, shine=.4); bark = rough('olive bark', ['#4d463d', '#7c7366', '#a59c8c'], 7, (1, 1, .3), 1.0, .05)
    if g < .12: return sprout(rng, g, LANCE, leaf, .14)
    if g < .30: return young(rng, g, LANCE, leaf, .16, bark)
    c = V(.1, 0, 2.45); goals = np.concatenate([clumps(rng, 1700, c, (1.95, 1.8, 1.2), 20, .52, .85), clumps(rng, 420, c + V(-.9, .2, -.5), (.85, .75, .55), 6, .6)])
    sk = Skel(*colonize(rng, goals, stem(rng, 1.0, 9, (.12, 0), .16), .12, 1.5, .2, .06, .3)).young(.16 + .84 * g, s).grow(.0086 * s, 2.12, .8, .3)
    L = sk.lines(1); tubes('wood', L, bark, 4); base = L[0][0]; w = sk.r[0]
    if g > .3:  # an old foot: several strands that twist round each other
        k = 5; h = max(3, int(len(base) * .9)); tubes('strands', [(base[:h] + np.column_stack([np.cos(a := np.linspace(0, 2.6, h) + j * 6.283 / k) * sk.r[:len(base)][0] * .55 * np.linspace(1, .5, h), np.sin(a) * sk.r[0] * .55 * np.linspace(1, .5, h), np.zeros(h)]), np.linspace(w * .5, w * .25, h)) for j in range(k)], bark)
    leaves(rng, 'leaves', sk, LANCE, leaf, .2 * (.75 + .25 * g), 13, 8, .1 * s, .7, .45, 0, .85, c * s)
    k = part(g, .8, 1)
    if k > 0: i, at = scatter(rng, sk, 3, 1, .05); at = at[rng.random(len(at)) < .30 * k]; many('olives', ball(5, 7, 1.35), at - V(0, 0, .03), V(1, 0, 0), V(0, 0, 1), .026, plain('olive', '#2f2a35', .35))

@staged
def almond(rng, g, s):
    bark = rough('almond bark', ['#2e231f', '#4d3b33', '#6a5448'], 9, (1, 1, .35)); leaf = leafy('almond leaf', ['#7aa043', '#94b955'], through=.45)
    petal = leafy('petal', ['#f7c9d6', '#fbdfe6', '#fff1f3', '#ffffff'], rough=.6, through=.45, glow='#ffd9e2', clump=2.0, shine=.2)
    if g < .12: return sprout(rng, g, LEAF, leaf, .14)
    if g < .30: return young(rng, g, LEAF, leaf, .14, bark)
    c = V(0, .05, 2.65); goals = clumps(rng, 1500, c, (2.0, 1.95, 1.45), 23, .44); goals = goals[goals[:, 2] > 1.05]
    sk = Skel(*colonize(rng, goals, stem(rng, .85, 8, (.05, 0), .035), .12, 1.5, .24, .12, .2)).young(.16 + .84 * g, s).grow(.006 * s, 2.3, .5, .22); tubes('wood', sk.lines(), bark)
    k = part(g, .3, .8); five = np.array([(0, 0, 0)] + [(math.cos(a) * r, math.sin(a) * r, h) for j in range(5) for (a, r, h) in ((j * 1.2566 - .42, .72, .16), (j * 1.2566, 1.0, .3), (j * 1.2566 + .42, .72, .16))]); bloom = (five, [np.array([(0, 1 + 3 * j, 2 + 3 * j, 3 + 3 * j) for j in range(5)])])
    i, at = scatter(rng, sk, 10, 12, .085 * s); on = rng.random(len(at)) < .92 * k; at = at[on]; away = unit(at - c * s)
    many('flowers', bloom, at, rng.normal(size=at.shape), away + .5 * V(0, 0, 1) + .6 * rng.normal(size=at.shape), .058 * rng.uniform(.75, 1.2, len(at)), petal); h = rng.random(len(at)) < .6; many('hearts', ball(3, 5), at[h], V(1, 0, 0), V(0, 0, 1), .013, plain('heart', '#b0304e'))
    leaves(rng, 'leaves', sk, LEAF, leaf, .12, 5 if k < .5 else 1, 5, .06 * s, .7, .5, 0, .8, c * s)

@staged
def pomegranate(rng, g, s):
    leaf = leafy('pomegranate leaf', ['#3c6b20', '#568a2a', '#78a838', '#a9c24e'], rough=.35, through=.4, clump=2.4, shine=.5); bark = rough('pomegranate bark', ['#5a4a3a', '#85715a', '#a8937a'], 9, (1, 1, .3))
    if g < .12: return sprout(rng, g, LEAF, leaf, .12)
    if g < .30: return young(rng, g, LEAF, leaf, .125, bark, .95, 1.2)
    c = V(0, 0, 1.75); goals = clumps(rng, 1700, c, (1.5, 1.45, 1.2), 26, .44); goals = goals[goals[:, 2] > .5]; root = V(0, 0, 0)
    pos = [root]; par = [-1]; born = [0]
    for j in range(4):  # several stems from one foot
        a = j * 1.57 + .4; last = 0
        for q in range(1, 7): pos.append(V(math.cos(a) * .07 * q, math.sin(a) * .07 * q, .11 * q) + rng.normal(size=3) * .012); par.append(last); born.append(q); last = len(pos) - 1
    P, Q, B = grow_from(rng, goals, pos, par, born, .11, 1.3, .2, .08)
    sk = Skel(P, Q, B).young(.16 + .84 * g, s).grow(.005 * s, 2.3, .3, .15); tubes('wood', sk.lines(), bark); leaves(rng, 'leaves', sk, LEAF, leaf, .118 * (.75 + .25 * g), 11, 8, .075 * s, .7, .4, 0, .8, c * s)
    k = part(g, .7, 1)
    if k > 0:
        at = hang(rng, sk, int(30 * k), 5, c * s, .5 * s, .4); away = unit(at - c * s); at = at + away * .1 - V(0, 0, .1); z = .1 * (.4 + .6 * k) * rng.uniform(.85, 1.12, len(at)); m = rough_fruit('pomegranate'); many('fruit', ball(8, 12, .93), at, V(1, 0, 0), V(0, 0, 1), z, m)
        crown = (np.array([(0, 0, 0)] + [(math.cos(a) * .42, math.sin(a) * .42, -.55 if j % 2 else -.25) for j in range(12) for a in (j * .5236,)]), [np.array([(0, 1 + j, 1 + (j + 1) % 12) for j in range(12)])]); many('crowns', crown, at - V(0, 0, 1) * z[:, None] * .86, V(1, 0, 0), V(0, 0, 1), z, m)
    i, at = scatter(rng, sk, 3, 1, .05); at = at[rng.random(len(at)) < .10 * part(g, .45, .8)]; many('flowers', ROUND, np.repeat(at, 5, 0), rng.normal(size=(len(at) * 5, 3)), rng.normal(size=(len(at) * 5, 3)), .075, leafy('red flower', ['#d8320f', '#f2541d'], through=.4))

def rough_fruit(name):
    n = N(name); q = n.noise(4, 3, .6, n.where('Object')); c = n.ramp(q, [(.3, srgb('#a3151b')), (.55, srgb('#cf2a22')), (.75, srgb('#e5742f'))]); p = n.node('BsdfPrincipled', Roughness=.34); n.put(p, 'Base Color', c); return n.done(p)

def grow_from(rng, goals, pos, par, born, step, reach, kill, lift, wander=.2, iters=260, most=5200):  # as colonize, from a skeleton that is there
    pos = [np.array(p, float) for p in pos]; par = list(par); born = list(born); A = np.array(goals); t0 = max(born) + 1
    for it in range(iters):
        P = np.array(pos); tree = cKDTree(P); d, i = tree.query(A, distance_upper_bound=reach if it else 1e9); ok = np.isfinite(d)
        if not ok.any() or len(pos) > most: break
        pull = np.zeros_like(P); np.add.at(pull, i[ok], unit(A[ok] - P[i[ok]])); who = np.unique(i[ok]); go = unit(unit(pull[who]) + V(0, 0, lift) + wander * rng.normal(size=(len(who), 3))); new = P[who] + go * step; near, _ = tree.query(new); fine = near > step * .55
        if not fine.any(): A = A[rng.random(len(A)) > .15]; continue
        for p, w in zip(new[fine], who[fine]): pos.append(p); par.append(int(w)); born.append(t0 + it)
        d2, _ = cKDTree(np.array(pos)).query(A); A = A[d2 > kill]
        if not len(A): break
    return np.array(pos), np.array(par), np.array(born, float)

@staged
def sidr(rng, g, s):
    leaf = leafy('sidr leaf', ['#2f5a24', '#47772c', '#659238', '#8db04c'], rough=.4, through=.35, back='#8ea667', clump=1.6); bark = rough('sidr bark', ['#463a30', '#705f4f', '#968470'], 7, (1, 1, .3), .9, .04)
    if g < .12: return sprout(rng, g, ROUND, leaf, .11)
    if g < .30: return young(rng, g, ROUND, leaf, .115, bark, 1.0, 1.15)
    c = V(0, 0, 3.0); goals = np.concatenate([clumps(rng, 2100, c, (2.35, 2.25, 1.4), 30, .46, .9), clumps(rng, 800, c - V(0, 0, 1.0), (2.3, 2.2, .7), 16, .7)]); goals = goals[goals[:, 2] > 1.05]
    sk = Skel(*colonize(rng, goals, stem(rng, 1.25, 10, (-.06, 0), .07), .14, 1.7, .24, .03, .25)).young(.16 + .84 * g, s).grow(.0074 * s, 2.2, .75, .3); tubes('wood', sk.lines(), bark, 4)
    leaves(rng, 'leaves', sk, ROUND, leaf, .122 * (.75 + .25 * g), 13, 8, .11 * s, .75, .1, .4, .8, c * s)
    k = part(g, .8, 1)
    if k > 0: i, at = scatter(rng, sk, 3, 1, .07); at = at[rng.random(len(at)) < .30 * k]; many('nabq', ball(5, 7), at - V(0, 0, .04), V(1, 0, 0), V(0, 0, 1), .034, plain('nabq', '#d49a2f', .4))

@staged
def acacia(rng, g, s):
    leaf = leafy('acacia leaf', ['#41632a', '#587b34', '#759443', '#9fb45a'], rough=.5, through=.35, clump=1.5); bark = rough('acacia bark', ['#3d2c22', '#63493a', '#8a6b55'], 8, (1, 1, .28), .9, .04)
    if g < .12: return sprout(rng, g, LANCE, leaf, .12)
    if g < .30: return young(rng, g, LANCE, leaf, .125, bark)
    c = V(.1, 0, 3.35); a = rng.uniform(0, 6.283, 1500); q = np.sqrt(rng.random(1500)); R = 2.85 * (1 + .12 * np.sin(3 * a + 1) + .08 * np.sin(5 * a)); goals = np.column_stack([c[0] + np.cos(a) * q * R, c[1] + np.sin(a) * q * R, c[2] + .42 * (1 - q ** 2) + rng.normal(size=1500) * .13]); far = clumps(rng, 1500, (0, 0, 0), (2.9, 2.9, .5), 19, .9); d, _ = cKDTree(far[:, :2]).query(goals[:, :2]); goals = goals[d < .34]
    rays = []
    for j in range(15): b = j * 2.39996 + rng.normal() * .15; k = .35 + .6 * ((j * .618) % 1); q = np.linspace(.06, 1, 16); rays.append(np.column_stack([.13 + np.cos(b) * 2.3 * k * q ** 1.15, .02 + np.sin(b) * 2.3 * k * q ** 1.15, .82 + 2.5 * q ** .82]) + rng.normal(size=(16, 3)) * .03)
    goals = np.concatenate([goals] + rays); sk = Skel(*colonize(rng, goals, stem(rng, .75, 7, (.13, .02), .05), .13, 1.15, .2, .06, .16)).young(.16 + .84 * g, s).grow(.0078 * s, 2.25, .55, .25); tubes('wood', sk.lines(), bark, 4)
    i, at = scatter(rng, sk, 7, 13, .15 * s); on = at[:, 2] > 2.75 * s if g > .5 else at[:, 2] > 1.0 * s; i, at = i[on], at[on]; n = len(at); f = unit(rng.normal(size=(n, 3)) * V(1, 1, .35) + .25 * sk.heading(i)); up = V(0, 0, 1) + .35 * rng.normal(size=(n, 3)); k = 7  # feathers: small leaflets in pairs along a stalk
    t = np.tile(np.linspace(.15, 1, k), n); side = np.cross(f, unit(up)); w = .17 * (.75 + .25 * g); base = np.repeat(at, k, 0) + np.repeat(f, k, 0) * (t * w)[:, None]
    for d in (1, -1): many(f'leaflets{d}', LANCE, base, np.repeat(side, k, 0) * d + .5 * np.repeat(f, k, 0), np.repeat(up, k, 0), .105 * (.7 + .3 * g), leaf)
    k = part(g, .75, 1)
    if k > 0: i, at = scatter(rng, sk, 3, 1, .06); at = at[rng.random(len(at)) < .32 * k]; many('puffs', ball(4, 7), at + V(0, 0, .05), V(1, 0, 0), V(0, 0, 1), .032, plain('puff', '#f4cf3a', .9))

@staged
def juniper(rng, g, s):
    leaf = leafy('juniper leaf', ['#2c5a46', '#3f7355', '#5d8f68', '#8fb083'], rough=.55, through=.2, clump=2.2, shine=.3); bark = rough('juniper bark', ['#4b3126', '#74503e', '#96705a'], 10, (1, 1, .16), .9, .03)
    H = 4.3; tuft_v = [(0, 0, 0)]; tuft_f = []
    for j in range(7):
        a = j * .9; r = .16; tip = (1.0 - .12 * (j % 3), math.cos(a) * r * 1.6, math.sin(a) * r * 1.6); m = (.5, math.cos(a) * r * 1.25, math.sin(a) * r * 1.25); w = .07; b = len(tuft_v); tuft_v += [(.02, 0, 0), (m[0], m[1] + w, m[2]), tip, (m[0], m[1] - w, m[2])]; tuft_f.append((b, b + 1, b + 2, b + 3))
    tuft = (np.array(tuft_v), [np.array(tuft_f)])
    if g < .12: return needles(rng, g, leaf)
    n = 1700; z = rng.random(n) ** 1.25; R = 1.28 * (1 - z) ** .72 * (1 - .25 * np.exp(-z / .05)) + .05; a = rng.uniform(0, 6.283, n); q = np.sqrt(rng.uniform(.12, 1, n)); lump = 1 + .24 * np.sin(3 * a + 8 * z) + .16 * np.sin(5 * a - 13 * z + 1); goals = np.column_stack([np.cos(a) * R * q * lump, np.sin(a) * R * q * lump, .55 + z * (H - .55)]); goals = np.concatenate([goals] + [V(math.cos(b) * .5, math.sin(b) * .5, 0) + V(math.cos(b), math.sin(b), 0) * .25 + blob(rng, 130, (0, 0, h), (.3, .3, .75), .3) for b, h in ((.6, 2.5), (2.9, 2.0), (4.6, 2.9))])
    sk = Skel(*colonize(rng, goals, stem(rng, H * .97, 42, (.06, 0), .05), .11, .9, .17, .28, .18)); sk.born = np.maximum(sk.born, 0); z0 = sk.pos[:, 2] / H; sk.born = np.clip(.12 + .88 * np.maximum(z0 * .75, sk.born * .9), 0, 1); sk.born[0] = 0; sk.born = np.maximum.accumulate(sk.born) if False else sk.born
    for i in range(1, len(sk.par)): sk.born[i] = max(sk.born[i], sk.born[sk.par[i]])
    sk.pos = sk.pos * V(g * (.72 + .28 * g), g * (.72 + .28 * g), g); sk = sk.grow(.0045 * (.25 + .75 * g), 2.5, .4, .2); tubes('wood', sk.lines(1), bark)  # a young one is the same cone, slimmer and smaller
    i, at = scatter(rng, sk, 9, 6, .05 * g); some = rng.random(len(at)) < 1.5 * (g / (.7 + .3 * g)) ** 2; at = at[some]; away = unit((at - V(.03, 0, 0)) * V(1, 1, 0) + 1e-6); many('tufts', tuft, at, .8 * away + .75 * V(0, 0, 1) + .4 * rng.normal(size=at.shape), rng.normal(size=at.shape), .2 * (.7 + .3 * g) * rng.uniform(.7, 1.25, len(at)), leaf)
    k = part(g, .8, 1)
    if k > 0: at = at[rng.random(len(at)) < .045 * k]; many('berries', ball(4, 6), at + unit(at * V(1, 1, 0)) * .08, V(1, 0, 0), V(0, 0, 1), .027, plain('berry', '#5a6a94', .6))

@staged
def palm(rng, g, s, dates=None):
    """A date palm. g gives its height; `dates` how ripe its bunches are, 0…1, or None for as ripe as it is grown."""
    leaf = leafy('palm leaf', ['#3e5f2c', '#55793a', '#6f904c', '#93a968'], rough=.42, through=.25, clump=1.2, shine=.5); dry = leafy('dry leaf', ['#8a7447', '#a88f5c', '#c2aa74'], rough=.7, through=.15); bark = rough('palm bark', ['#4e3c2b', '#7a6046', '#a08462'], 8, (1, 1, .5), .9, .04)
    H = .15 + 3.35 * g ** 1.25; t = np.linspace(0, 1, 40); lean = .28 * g; tr = np.column_stack([lean * t ** 1.7, .06 * np.sin(t * 2.5), H * t]); R = (.11 + .095 * g) * (1 + .35 * np.exp(-t * H / .28)) * (1 + .12 * np.exp(-(1 - t) * H / .5)); tubes('trunk', [(tr, R * .86)], bark, 5)
    top = tr[-1]; n = int(30 + 250 * (H / 4.5)); k = np.arange(n); u = (k + .5) / n; a = k * 2.39996; rr = np.interp(u, t, R); at = np.column_stack([np.interp(u, t, tr[:, j]) for j in range(3)]); face = np.column_stack([np.cos(a), np.sin(a), np.zeros(n)])  # the feet of old fronds, in spirals
    foot = (np.array([(0, .5, 0), (0, -.5, 0), (1, .32, .22), (1, -.32, .22), (.95, .3, -.1), (.95, -.3, -.1), (.1, .5, -.35), (.1, -.5, -.35)]), [np.array([(0, 1, 3, 2), (2, 3, 5, 4), (4, 5, 7, 6), (0, 2, 4, 6), (1, 7, 5, 3)])]); w = .19 * (.55 + .45 * g); many('feet', foot, at + face * (rr * .78)[:, None], .55 * face + V(0, 0, 1) * .95, face, np.column_stack([np.full(n, w * .9), rr * 1.0, np.full(n, w * .8)]) * rng.uniform(.85, 1.15, (n, 1)), bark, False)
    nf = int(9 + 37 * min(1, g * 1.5)); L0 = .75 + 1.75 * min(1, g * 1.35) ** .8; P = []; D = []; U = []; S = []; dr = []; spines = []
    for j in range(nf):
        u = j / max(1, nf - 1); a = j * 2.39996 + rng.normal() * .12; el = math.radians(86 - 92 * u ** .95 + rng.normal() * 4); L = L0 * (.72 + .4 * math.sin(math.pi * min(1, .25 + u * .75))) * rng.uniform(.92, 1.08); m = 22; q = top + V(0, 0, .02 - .12 * u); pts = [q]; e = el; h = V(math.cos(a), math.sin(a), 0); sag = (1.35 + .5 * u) / m * (1.0 if el > 0 else .6)
        for i in range(m): d = h * math.cos(e) + V(0, 0, 1) * math.sin(e); q = q + d * (L / m); pts.append(q); e -= sag * (.35 + 1.3 * i / m)
        pts = np.array(pts); dirs = unit(np.gradient(pts, axis=0)); ups = unit(np.cross(np.cross(dirs, V(0, 0, 1)) + 1e-6, dirs)); spines.append((pts, np.linspace(.022, .004, m + 1) * (.5 + .5 * g))); np_ = int(26 + 34 * min(1, g * 1.4)); v = np.linspace(.13, 1, np_); idx = v * m
        pp = np.column_stack([np.interp(idx, np.arange(m + 1), pts[:, c]) for c in range(3)]); dd = unit(np.column_stack([np.interp(idx, np.arange(m + 1), dirs[:, c]) for c in range(3)])); uu = unit(np.column_stack([np.interp(idx, np.arange(m + 1), ups[:, c]) for c in range(3)])); ss = np.cross(dd, uu); long = L * .235 * np.sin(np.pi * (.16 + .80 * v)) ** .7
        for sd in (1, -1): P.append(pp); D.append(unit(ss * sd * .85 + dd * .72 + uu * (.34 - .55 * u) + rng.normal(size=pp.shape) * .09)); U.append(uu + .35 * ss * -sd); S.append(long * rng.uniform(.88, 1.1, np_)); dr.append(np.full(np_, u > .93 and g > .6))
    blade = (np.array([(0, .0, 0), (.3, .05, .01), (.7, .038, -.02), (1, 0, -.09), (.7, -.038, -.02), (.3, -.05, .01), (.3, 0, -.012), (.7, 0, -.04)]), LEAF[1]); P, D, U, S, dr = map(np.concatenate, (P, D, U, S, dr)); sz = np.column_stack([S, S * 0 + (.36 + .24 * g), S])
    for name, m, on in (('blades', leaf, ~dr), ('dry blades', dry, dr)): many(name, blade, P[on], D[on], U[on], sz[on], m)
    tubes('spines', spines, plain('spine', '#9aa04f', .5), 1)
    ripe = part(g, .62, 1) if dates is None else dates
    if ripe > 0 and g > .5:
        tone = ['#8aa03c', '#d9a520', '#c8641a', '#5a2a14']; i = min(2, int(ripe * 3)); f = ripe * 3 - i; mixc = lambda a, b: '#' + ''.join(f'{int(int(a[q:q + 2], 16) * (1 - f) + int(b[q:q + 2], 16) * f):02x}' for q in (1, 3, 5)); body = mixc(tone[i], tone[i + 1]); fm = plain('date', body, .3, .6, coat=.3, sub=.1); stalk = plain('stalk', '#c9962f', .5); B = []; St = []
        for j in range(9):
            a = j * 2.39996 + .5; h = V(math.cos(a), math.sin(a), 0); p0 = top + h * .1 - V(0, 0, .05); p1 = top + h * .5 + V(0, 0, .1); p2 = top + h * (.62 + .1 * (j % 2)) - V(0, 0, .5 + .12 * (j % 3)); q = np.linspace(0, 1, 9)[:, None]; St.append(((1 - q) ** 2 * p0 + 2 * q * (1 - q) * p1 + q ** 2 * p2, np.linspace(.022, .012, 9)))
            m = 130; r = rng.random(m); th = rng.uniform(0, 6.283, m); rad = .17 * np.sqrt(rng.random(m)) * np.sin(np.pi * (.12 + .78 * r)) ** .6; B.append(p2 + np.column_stack([np.cos(th) * rad, np.sin(th) * rad, .1 - r * .62]))
        B = np.concatenate(B); many('dates', ball(5, 7, 1.5), B, V(1, 0, 0), V(0, 0, 1) + .35 * rng.normal(size=B.shape), .04 * (.6 + .4 * min(1, ripe * 2)), fm); tubes('stalks', St, stalk, 2)

KINDS = [juniper, almond, orange, olive, pomegranate, palm, sidr, acacia]; NAMES = ['juniper', 'almond', 'orange', 'olive', 'pomegranate', 'palm', 'sidr', 'acacia']
