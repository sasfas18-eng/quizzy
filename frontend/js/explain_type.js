// THE LETTERS OF THE EXPLANATION'S PDF (explain_file.js): كويزي's own fonts read from their files, a word's letters joined, set apart and given their marks as the
// font's own tables say (OpenType GSUB and GPOS, in the order the browsers do it), and a font cut to the letters that a file uses. So the words of the file are
// letters and not a picture of letters: sharp however far a page is enlarged, and they can be searched. Only what كويزي's fonts need is here; a word that this
// cannot set exactly is left to the browser (null), and the caller paints it.
const tagAt = (v, o) => String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));

// ---- Arabic: how a letter joins (Unicode's ArabicShaping, U+0600-06FF), and the order its marks are set in --------------------------------------------------
const RIGHT = /[\u0622-\u0625\u0627\u0629\u062f-\u0632\u0648\u0671-\u0673\u0675-\u0677\u0688-\u0699\u06c0\u06c3-\u06cb\u06cd\u06cf\u06d2\u06d3\u06d5\u06ee\u06ef]/;
const DUAL = /[\u0620\u0626\u0628\u062a-\u062e\u0633-\u0647\u0649\u064a\u066e\u066f\u0678-\u0687\u069a-\u06bf\u06c1\u06c2\u06cc\u06ce\u06d0\u06d1\u06fa-\u06fc\u06ff\u200d]/;      // (the tatweel and the joiner among them)
const RANK = { '\u0651': 1, '\u064b': 2, '\u064c': 3, '\u064d': 4, '\u064e': 5, '\u064f': 6, '\u0650': 7, '\u0652': 8, '\u0670': 9 };      // (the shadda first, then the vowel over it)
/** each letter's form in its word: 'init', 'medi', 'fina', 'isol', or '' for what does not join */
function forms(cs) { const out = cs.map(() => ''); let last = -1; const on = [], to = [];
  cs.forEach((c, i) => { if (/\p{M}/u.test(c)) return; const d = DUAL.test(c), r = d || RIGHT.test(c); if (r && last >= 0 && on[last]) { to[i] = true; out[last] = to[last] ? 'medi' : 'init'; } on[i] = d; out[i] = r ? (to[i] ? 'fina' : 'isol') : ''; last = i; }); return out; }
/** the letters of a text as a font is asked for them: composed («é», «أ»), the marks of a letter in their order */
export function lettersOf(text) { const cs = [...String(text).normalize('NFC')]; for (let i = 0; i < cs.length; i++) { if (!RANK[cs[i]]) continue; let j = i; while (j + 1 < cs.length && RANK[cs[j + 1]]) j++; if (j > i) cs.splice(i, j - i + 1, ...cs.slice(i, j + 1).sort((a, b) => RANK[a] - RANK[b])); i = j; } return cs; }

const MIRROR = Object.fromEntries(['()', '[]', '{}', '<>', '«»', '‹›', '≤≥'].flatMap(([a, b]) => [[a, b], [b, a]]));      // (a bracket read from right to left opens the other way)

// the features every text has, in the steps they are taken in: what is in one step is taken in the order of the font's own list
const COMMON = ['ccmp', 'locl', 'rlig', 'rclt', 'calt', 'clig', 'liga'], STEPS = { latn: [COMMON], arab: [['ccmp', 'locl'], ['isol'], ['fina'], ['medi'], ['init'], ['rlig'], ['rclt', 'calt'], ['liga', 'clig']] }, PLACES = [...COMMON, 'kern', 'mark', 'mkmk', 'curs', 'dist'], FORM = new Set(['isol', 'fina', 'medi', 'init']);

/** A FONT (the bytes of a .ttf with TrueType outlines): has(char), shape(text, { rtl, arab }), cut(glyphs), and its measures */
export function faceOf(buf) {
  const v = new DataView(buf), T = {}, U = (o) => v.getUint16(o), I = (o) => v.getInt16(o), L = (o) => v.getUint32(o), many = (n, f) => Array.from({ length: n }, (_, i) => f(i));
  for (let i = 0, n = U(4); i < n; i++) { const o = 12 + i * 16; T[tagAt(v, o)] = { at: L(o + 8), len: L(o + 12) }; }
  const head = T.head.at, hhea = T.hhea.at, upem = U(head + 18), count = U(T.maxp.at + 4), nh = U(hhea + 34), wide = (g) => U(T.hmtx.at + 4 * Math.min(g, nh - 1));
  // the letters it has
  const map = new Map(); { const c = T.cmap.at; for (let i = 0, n = U(c + 2); i < n; i++) { const o = c + L(c + 8 + i * 8), kind = U(o);
    if (kind === 4) { const s = U(o + 6) / 2; for (let k = 0; k < s; k++) { const z = U(o + 14 + 2 * k), a = U(o + 16 + 2 * (s + k)), d = I(o + 16 + 2 * (2 * s + k)), q = o + 16 + 2 * (3 * s + k), r = U(q); for (let x = a; x <= z && x < 0xffff; x++) { let g = r ? U(q + r + 2 * (x - a)) : x; if (g || !r) g = (g + d) & 0xffff; if (g) map.set(x, g); } } }
    else if (kind === 12) for (let k = 0, m = L(o + 12); k < m; k++) { const q = o + 16 + 12 * k; for (let x = L(q), g = L(q + 8); x <= L(q + 4); x++) map.set(x, g++); } } }

  // ---- its tables of rules ---------------------------------------------------------------------------------------------------------------------------------------
  const seen = new Map(), once = (kind, o, f) => { const k = `${kind}${o}`; let r = seen.get(k); if (r === undefined) seen.set(k, (r = f())); return r; };
  const cover = (o) => once('c', o, () => { const m = new Map(), n = U(o + 2); if (U(o) === 1) for (let i = 0; i < n; i++) m.set(U(o + 4 + 2 * i), i); else for (let i = 0; i < n; i++) { const q = o + 4 + 6 * i; for (let g = U(q), k = U(q + 4); g <= U(q + 2); g++) m.set(g, k++); } return m; });
  const classes = (o) => once('k', o, () => { const m = new Map(); if (U(o) === 1) many(U(o + 4), (i) => m.set(U(o + 2) + i, U(o + 6 + 2 * i))); else many(U(o + 2), (i) => { const q = o + 4 + 6 * i; for (let g = U(q); g <= U(q + 2); g++) m.set(g, U(q + 4)); }); return m; });
  const gdef = T.GDEF && T.GDEF.at, kinds = gdef && U(gdef + 4) ? classes(gdef + U(gdef + 4)) : new Map(), tied = gdef && U(gdef + 10) ? classes(gdef + U(gdef + 10)) : new Map();
  const sets = gdef && U(gdef + 2) >= 2 && U(gdef + 12) ? ((o) => many(U(o + 2), (i) => cover(o + L(o + 4 + 4 * i))))(gdef + U(gdef + 12)) : [];
  const MARK = 3, LIG = 2;
  /** whether a rule looks at a glyph, or passes over it */
  const sees = (lk, q) => { const f = lk.flag; if ((f & 2 && q.k === 1) || (f & 4 && q.k === LIG)) return false; if (q.k !== MARK) return true; if (f & 8) return false; if (f & 16) return !!sets[lk.set] && sets[lk.set].has(q.g); return !(f >> 8) || q.a === f >> 8; };
  const next = (B, lk, i) => { do i++; while (i < B.length && !sees(lk, B[i])); return i < B.length ? i : -1; }, prev = (B, lk, i) => { do i--; while (i >= 0 && !sees(lk, B[i])); return i; };
  const be = (q, g) => { q.g = g; q.k = kinds.get(g) || 0; q.a = tied.get(g) || 0; return q; };
  // (a rule that looks at the glyphs around: back, the glyphs themselves, ahead - each a test - and what is then done to which of them)
  const seq = (o, n, test) => many(n, (i) => test(U(o + 2 * i)));
  const around = (s, chain) => { const same = (g) => (q) => q.g === g, from = (o) => { const c = cover(o); return (q) => c.has(q.g); };
    const part = (o, back, own, ahead, first) => { const r = { back: [], ahead: [] }; if (chain) { const n = U(o); r.back = seq(o + 2, n, back); o += 2 + 2 * n; } const n = U(o); if (chain) { r.own = [first, ...seq(o + 2, n - 1, own)]; o += 2 * n; const m = U(o + 2); r.ahead = seq(o + 4, m, ahead); o += 4 + 2 * m; const c = U(o); r.act = many(c, (i) => [U(o + 2 + 4 * i), U(o + 4 + 4 * i)]); } else { const c = U(o + 2); r.own = [first, ...seq(o + 4, n - 1, own)]; o += 2 + 2 * n; r.act = many(c, (i) => [U(o + 4 * i), U(o + 2 + 4 * i)]); } return r; };
    const kind = U(s); if (kind === 3) { let o = s + 2; const r = { back: [], ahead: [] }; if (chain) { const read = () => { const n = U(o), l = many(n, (i) => from(s + U(o + 2 + 2 * i))); o += 2 + 2 * n; return l; }; r.back = read(); r.own = read(); r.ahead = read(); const c = U(o); r.act = many(c, (i) => [U(o + 2 + 4 * i), U(o + 4 + 4 * i)]); } else { const n = U(o), c = U(o + 2); r.own = many(n, (i) => from(s + U(o + 4 + 2 * i))); o += 4 + 2 * n; r.act = many(c, (i) => [U(o + 4 * i), U(o + 2 + 4 * i)]); } return () => [r]; }
    const cov = cover(s + U(s + 2)); if (kind === 1) { const l = many(U(s + 4), (i) => { const o = s + U(s + 6 + 2 * i); return many(U(o), (k) => part(o + U(o + 2 + 2 * k), same, same, same, () => true)); }); return (q) => { const i = cov.get(q.g); return i === undefined ? [] : l[i] || []; }; }
    const ofClass = (o) => { const m = o > s ? classes(o) : new Map(); return { m, test: (k) => (q) => (m.get(q.g) || 0) === k }; }, b = chain ? ofClass(s + U(s + 4)) : null, w = ofClass(s + U(s + (chain ? 6 : 4))), h = chain ? ofClass(s + U(s + 8)) : null, at = s + (chain ? 10 : 6);
    const l = many(U(at), (i) => { const o = U(at + 2 + 2 * i); return o ? many(U(s + o), (k) => part(s + o + U(s + o + 2 + 2 * k), b && b.test, w.test, h && h.test, () => true)) : []; }); return (q) => (cov.has(q.g) ? l[w.m.get(q.g) || 0] || [] : []); };
  const VALUE = (o, f) => { const r = [0, 0, 0, 0]; let k = 0; for (let b = 0; b < 8; b++) if (f & (1 << b)) { if (b < 4) r[b] = I(o + k); k += 2; } return r; }, size = (f) => { let n = 0; for (let b = 0; b < 8; b++) if (f & (1 << b)) n += 2; return n; };
  const move = (q, r) => { q.x += r[0]; q.y += r[1]; q.w += r[2]; }, anchor = (o) => [I(o + 2), I(o + 4)];
  /** a mark set on what is before it: its anchor on theirs */
  const hang = (B, i, j, m, b) => { B[i].x = b[0] - m[0]; B[i].y = b[1] - m[1]; B[i].on = j; return i + 1; };
  const marks = (s) => { const mc = cover(s + U(s + 2)), bc = cover(s + U(s + 4)), n = U(s + 6), ma = s + U(s + 8), ba = s + U(s + 10); return { mc, bc, n, ba, of: (g) => { const o = ma + 2 + 4 * mc.get(g); return [U(o), anchor(ma + U(o + 2))]; }, on: (tab, row, k) => { const o = U(tab + 2 + 2 * (row * n + k)); return o ? anchor(tab + o) : null; } }; };

  // what each kind of rule does at a glyph: (the glyphs, where, the rule) -> where to go on, or -1 when it says nothing here
  const SUB = {
    1: (s) => { const c = cover(s + U(s + 2)); return U(s) === 1 ? (B, i) => (c.has(B[i].g) ? (be(B[i], (B[i].g + I(s + 4)) & 0xffff), i + 1) : -1) : (B, i) => { const k = c.get(B[i].g); return k === undefined ? -1 : (be(B[i], U(s + 6 + 2 * k)), i + 1); }; },
    2: (s) => { const c = cover(s + U(s + 2)); return (B, i) => { const k = c.get(B[i].g); if (k === undefined) return -1; const o = s + U(s + 6 + 2 * k), n = U(o), q = B[i]; if (n === 1) { be(q, U(o + 2)); return i + 1; } B.splice(i, 1, ...many(n, (j) => be({ ...q, ...(q.id ? {} : { part: j }), cut: true, more: q.more || j > 0 }, U(o + 2 + 2 * j)))); return i + n; }; },
    4: (s) => { const c = cover(s + U(s + 2)), l = many(U(s + 4), (i) => { const o = s + U(s + 6 + 2 * i); return many(U(o), (k) => { const q = o + U(o + 2 + 2 * k); return [U(q), seq(q + 4, U(q + 2) - 1, (g) => g)]; }); });
      return (B, i, lk) => { const k = c.get(B[i].g); if (k === undefined) return -1; for (const [to, rest] of l[k]) { const at = [i]; for (const g of rest) { const j = next(B, lk, at[at.length - 1]); if (j < 0 || B[j].g !== g || (B[j].id && B[j].part && B[j].id !== B[i].id)) break; at.push(j); } if (at.length === rest.length + 1) return tie(B, at, to); } return -1; }; },
    5: (s) => { const f = around(s, false); return (B, i, lk, deep) => context(B, i, lk, f, deep, 'GSUB'); }, 6: (s) => { const f = around(s, true); return (B, i, lk, deep) => context(B, i, lk, f, deep, 'GSUB'); },
  }, POS = {
    1: (s) => { const c = cover(s + U(s + 2)), f = U(s + 4), z = size(f); return U(s) === 1 ? (B, i) => (c.has(B[i].g) ? (move(B[i], VALUE(s + 6, f)), i + 1) : -1) : (B, i) => { const k = c.get(B[i].g); return k === undefined ? -1 : (move(B[i], VALUE(s + 8 + z * k, f)), i + 1); }; },
    2: (s) => { const c = cover(s + U(s + 2)), f = U(s + 4), h = U(s + 6), z = size(f), y = size(h);
      if (U(s) === 1) { const l = many(U(s + 8), (i) => { const o = s + U(s + 10 + 2 * i), m = new Map(); many(U(o), (k) => { const q = o + 2 + k * (2 + z + y); m.set(U(q), q + 2); }); return m; }); return (B, i, lk) => { const k = c.get(B[i].g); if (k === undefined) return -1; const j = next(B, lk, i); if (j < 0) return -1; const o = l[k].get(B[j].g); if (o === undefined) return -1; move(B[i], VALUE(o, f)); if (h) move(B[j], VALUE(o + z, h)); return h ? j + 1 : j; }; }
      const a = classes(s + U(s + 8)), b = classes(s + U(s + 10)), n = U(s + 14), at = s + 16; return (B, i, lk) => { if (!c.has(B[i].g)) return -1; const j = next(B, lk, i); if (j < 0) return -1; const o = at + ((a.get(B[i].g) || 0) * n + (b.get(B[j].g) || 0)) * (z + y); move(B[i], VALUE(o, f)); if (h) move(B[j], VALUE(o + z, h)); return h ? j + 1 : j; }; },
    4: (s) => { const M = marks(s); return (B, i) => { if (!M.mc.has(B[i].g)) return -1; const j = under(B, i, M.bc); if (j < 0 || !M.bc.has(B[j].g)) return -1; const [k, m] = M.of(B[i].g), b = M.on(M.ba, M.bc.get(B[j].g), k); return b ? hang(B, i, j, m, b) : -1; }; },
    5: (s) => { const M = marks(s); return (B, i) => { if (!M.mc.has(B[i].g)) return -1; const j = under(B, i, M.bc); if (j < 0 || !M.bc.has(B[j].g)) return -1; const o = M.ba + U(M.ba + 2 + 2 * M.bc.get(B[j].g)), n = U(o), q = B[i]; if (!n) return -1; const row = B[j].id && B[j].id === q.id && q.part ? Math.min(n, q.part) - 1 : n - 1, [k, m] = M.of(q.g), b = M.on(o, row, k); return b ? hang(B, i, j, m, b) : -1; }; },
    6: (s) => { const M = marks(s); return (B, i, lk) => { const q = B[i]; if (!M.mc.has(q.g)) return -1; const j = prev(B, { ...lk, flag: lk.flag & ~14 }, i); if (j < 0 || B[j].k !== MARK) return -1; const p = B[j]; if (!(q.id === p.id ? !q.id || q.part === p.part : (q.id && !q.part) || (p.id && !p.part)) || !M.bc.has(p.g)) return -1; const [k, m] = M.of(q.g), b = M.on(M.ba, M.bc.get(p.g), k); return b ? hang(B, i, j, m, b) : -1; }; },
    7: (s) => { const f = around(s, false); return (B, i, lk, deep) => context(B, i, lk, f, deep, 'GPOS'); }, 8: (s) => { const f = around(s, true); return (B, i, lk, deep) => context(B, i, lk, f, deep, 'GPOS'); },
  };
  /** the letter a mark is on: the last glyph before it that is no mark (of a letter cut in several, the first) */
  const under = (B, i, bases) => { for (let j = i - 1; j >= 0; j--) { const q = B[j], p = B[j - 1]; if (q.k === MARK) continue; if (q.cut && q.part && p && p.k !== MARK && p.cut && p.id === q.id && q.part === (p.part || 0) + 1 && !bases.has(q.g)) continue; return j; } return -1; };
  let ids = 0;
  /** several glyphs that become one; the marks between them remember which part of it they were on */
  const tie = (B, at, to) => { const q = B[at[0]], rest = at.slice(1).every((j) => B[j].k === MARK), one = !rest, id = one ? ++ids : 0, parts = (x) => (x.k === LIG && x.id && !x.part ? x.n || 1 : 1); let had = parts(q), so = had, old = q.id; q.said += at.slice(1).map((j) => B[j].said).join(''); if (one) { q.id = id; q.part = 0; q.n = at.reduce((s, j) => s + parts(B[j]), 0); } be(q, to); q.cut = false;
    for (let k = 1; k < at.length; k++) { if (one) for (let j = at[k - 1] + 1; j < at[k]; j++) { const m = B[j]; m.part = so - had + Math.min(m.part || had, had); m.id = id; } old = B[at[k]].id; had = parts(B[at[k]]); so += had; }
    if (one && old) for (let j = at[at.length - 1] + 1; j < B.length && B[j].id === old && B[j].part; j++) { B[j].part = so - had + Math.min(B[j].part, had); B[j].id = id; }
    for (let k = at.length - 1; k > 0; k--) B.splice(at[k], 1); return at[at.length - 1] - at.length + 2; };
  /** a rule that looks around: the first of its cases that fits here is done */
  const context = (B, i, lk, rules, deep, tab) => { if (deep > 5) return -1; for (const r of rules(B[i])) { if (!r.own[0](B[i])) continue; const at = [i]; let ok = true; for (let k = 1; ok && k < r.own.length; k++) { const j = next(B, lk, at[k - 1]); if (j < 0 || !r.own[k](B[j])) ok = false; else at.push(j); }
      for (let k = 0, j = at[at.length - 1]; ok && k < r.ahead.length; k++) { j = next(B, lk, j); if (j < 0 || !r.ahead[k](B[j])) ok = false; } for (let k = 0, j = i; ok && k < r.back.length; k++) { j = prev(B, lk, j); if (j < 0 || !r.back[k](B[j])) ok = false; } if (!ok) continue;
      let end = at[at.length - 1] + 1; for (const [k, l] of r.act) { if (k >= at.length || at[k] >= B.length) continue; const was = B.length, k2 = lookup(tab, l); if (!sees(k2, B[at[k]]) || run(B, at[k], k2, deep + 1) < 0) continue; const d = B.length - was; if (!d) continue; end = Math.max(end + d, at[k] + 1); if (d > 0) { at.splice(k + 1, 0, ...many(d, (z) => at[k] + z + 1)); for (let z = k + 1 + d; z < at.length; z++) at[z] += d; } else { at.splice(k + 1, -d); for (let z = k + 1; z < at.length; z++) at[z] += d; } }
      return Math.max(end, i + 1); } return -1; };
  const lookup = (tab, i) => once(tab, i, () => { const b = T[tab].at, l = b + U(b + 8), o = l + U(l + 2 + 2 * i), kind = U(o), flag = U(o + 2), n = U(o + 4), K = tab === 'GSUB' ? SUB : POS; return { flag, set: flag & 16 ? U(o + 6 + 2 * n) : -1, subs: many(n, (k) => { let s = o + U(o + 6 + 2 * k), t = kind; if (t === (tab === 'GSUB' ? 7 : 9)) { t = U(s + 2); s += L(s + 4); } if (!K[t]) throw new Error(`${tab} ${t}`); return K[t](s); }) }; });
  const run = (B, i, lk, deep) => { for (const f of lk.subs) { const j = f(B, i, lk, deep); if (j >= 0) return j; } return -1; };
  /** the rules a script takes of a table for some features: [the rule's number, whether it is for one form of a letter] in the font's order */
  const plan = (tab, script, want) => once(`p${tab}${script}`, want.join(), () => { if (!T[tab]) return []; const b = T[tab].at, sl = b + U(b + 4), fl = b + U(b + 6), S = new Map(many(U(sl), (i) => [tagAt(v, sl + 2 + 6 * i), sl + U(sl + 6 + 6 * i)])), s = S.get(script) || S.get('DFLT') || S.get('latn'); if (!s || !U(s)) return []; const o = s + U(s), must = U(o + 2), out = new Map();
    const take = (i, always) => { const q = fl + 2 + 6 * i, tag = tagAt(v, q), f = fl + U(q + 4); if (always || want.includes(tag)) many(U(f + 2), (k) => out.set(U(f + 4 + 2 * k), FORM.has(tag) ? tag : '')); }; if (must !== 0xffff) take(must, want === PLACES || want.includes('ccmp')); many(U(o + 4), (i) => take(U(o + 6 + 2 * i))); return [...out].sort((x, y) => x[0] - y[0]); });

  return { upem, count, map, has: (c) => map.has(c.codePointAt(0)), wide,
    up: I(hhea + 4), down: I(hhea + 6), box: many(4, (i) => I(head + 36 + 2 * i)),
    /** a run of letters of one direction, all of them the font's: its glyphs from left to right, [{ g, x, y, w, said }] in the font's units (x, y: where a glyph stands off its place; w: how far the next one is; said: the letters it writes), or null */
    shape(text, { rtl = false, arab = false } = {}) { const cs = lettersOf(text), F = arab ? forms(cs) : null, B = cs.map((c, i) => be({ said: c, f: F ? F[i] : '', x: 0, y: 0, w: 0, id: 0, part: 0, on: -1 }, map.get(((rtl && MIRROR[c]) || c).codePointAt(0)) || 0)); if (B.some((q) => !q.g)) return null; ids = 0; const script = arab ? 'arab' : 'latn';
      for (const step of STEPS[script]) for (const [l, form] of plan('GSUB', script, step)) { const lk = lookup('GSUB', l); for (let i = 0; i < B.length;) { const j = (!form || B[i].f === form) && sees(lk, B[i]) ? run(B, i, lk, 0) : -1; i = j < 0 ? i + 1 : j; } }
      B.forEach((q) => { q.w = wide(q.g); q.x = q.y = 0; q.on = -1; });
      for (const [l] of plan('GPOS', script, PLACES)) { const lk = lookup('GPOS', l); for (let i = 0; i < B.length;) { const j = sees(lk, B[i]) ? run(B, i, lk, 0) : -1; i = j < 0 ? i + 1 : j; } }
      B.forEach((q) => { if (q.k === MARK) q.w = 0; });
      // (a mark stands where its letter does)
      const done = new Set(), hold = (i) => { const q = B[i]; if (q.on < 0 || done.has(i)) return; done.add(i); hold(q.on); q.x += B[q.on].x; q.y += B[q.on].y; if (rtl) for (let k = q.on + 1; k <= i; k++) q.x += B[k].w; else for (let k = q.on; k < i; k++) q.x -= B[k].w; }; B.forEach((_, i) => hold(i));
      const out = B.map((q) => ({ g: q.g, x: q.x, y: q.y, w: q.w, said: q.more ? '' : q.said })); return rtl ? out.reverse() : out; },
    /** the font with some of its glyphs only, numbered from 1 in the order they are given (one may stand there twice; 0 is the font's own «nothing»): the bytes of a .ttf */
    cut(glyphs) { const long = I(head + 50) === 1, gl = T.glyf.at, lo = T.loca.at, at = (g) => (long ? L(lo + 4 * g) : 2 * U(lo + 2 * g)), all = [0, ...glyphs], nth = new Map(); all.forEach((g, i) => { if (!nth.has(g)) nth.set(g, i); }); const parts = []; let len = 0;
      for (let i = 0; i < all.length; i++) { const a = at(all[i]), n = at(all[i] + 1) - a, b = new Uint8Array((n + 3) & ~3); parts.push(b); len += b.length; if (!n) continue; b.set(new Uint8Array(buf, gl + a, n)); const w = new DataView(b.buffer); if (w.getInt16(0) >= 0) continue;
        // (a letter made of others: those come with it)
        let q = 10, f; do { f = w.getUint16(q); const g = w.getUint16(q + 2); if (!nth.has(g)) { nth.set(g, all.length); all.push(g); } w.setUint16(q + 2, nth.get(g)); q += 4 + (f & 1 ? 4 : 2) + (f & 8 ? 2 : f & 64 ? 4 : f & 128 ? 8 : 0); } while (f & 32); }
      const n = all.length, table = (size, f) => { const w = new DataView(new ArrayBuffer(size)); f(w); return new Uint8Array(w.buffer); }, same = (t, f) => { const b = new Uint8Array(buf.slice(T[t].at, T[t].at + T[t].len)); f(new DataView(b.buffer)); return b; }, glyf = new Uint8Array(len); let k = 0; const loca = table(4 * (n + 1), (w) => { parts.forEach((b, i) => { w.setUint32(4 * i, k); glyf.set(b, k); k += b.length; }); w.setUint32(4 * n, k); });
      const hmtx = table(4 * n, (w) => all.forEach((g, i) => { w.setUint16(4 * i, wide(g)); w.setInt16(4 * i + 2, g < nh ? I(T.hmtx.at + 4 * g + 2) : I(T.hmtx.at + 4 * nh + 2 * (g - nh))); }));
      const tabs = [['glyf', glyf], ['head', same('head', (w) => { w.setUint32(8, 0); w.setInt16(50, 1); })], ['hhea', same('hhea', (w) => w.setUint16(34, n))], ['hmtx', hmtx], ['loca', loca], ['maxp', same('maxp', (w) => w.setUint16(4, n))]], sum = (b) => { let s = 0; for (let i = 0; i < b.length; i++) s = (s + ((b[i] << (24 - 8 * (i & 3))) >>> 0)) >>> 0; return s; };
      const m = tabs.length, out = new Uint8Array(12 + 16 * m + tabs.reduce((s, [, b]) => s + ((b.length + 3) & ~3), 0)), w = new DataView(out.buffer); w.setUint32(0, 0x00010000); w.setUint16(4, m); w.setUint16(6, 64); w.setUint16(8, 2); w.setUint16(10, m * 16 - 64); let o = 12 + 16 * m, first = 0;
      tabs.forEach(([t, b], i) => { const q = 12 + 16 * i; [...t].forEach((c, j) => w.setUint8(q + j, c.charCodeAt(0))); w.setUint32(q + 4, sum(b)); w.setUint32(q + 8, o); w.setUint32(q + 12, b.length); out.set(b, o); if (t === 'head') first = o; o += (b.length + 3) & ~3; }); w.setUint32(first + 8, (0xb1b0afba - sum(out)) >>> 0); return out; } };
}
