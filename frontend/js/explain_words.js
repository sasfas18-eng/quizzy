// THE WORDS OF THE EXPLANATION'S PDF (explain_pdf.js): nothing is written here - the slide's own lines and the site's own explanation are only put beside each
// other. Which line of the slide a sentence explains, how deep a line is, which words the highlighter goes over, where a sentence's bold beginning ends, and
// the lecture's title and number for the first page. No page and no drawing: every function takes words and gives words (tested in Node).
import { runs } from './runs.js';
export { runs };
export const flat = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** the same with «1st» as two words: beside a picture kept when its file was read before, the small raised letters stand apart («1», «st»); the slide's own line has them together */
const cutUp = (s) => flat(s).replace(/(\d)(st|nd|rd|th)(?=\s|$)/g, '$1 $2');
const BULLET = /^\s*([•▪◦●‣■□○➢➤►✓❖·*]|[‒–—-](?!\d))(?=\s|\p{L}|\p{N}|[("“‒–—-])\s*/u;      // (a dash right before a digit is a minus: «-70 mV»)
export const bare = (l) => String(l || '').replace(BULLET, '').replace(/^[‒–—-]+\s*(?=\p{L})/u, '').trim();
const AR = '\u0600-\u06ff';
/** the side a text is read from: Arabic where three letters in ten are */
export const dirOf = (t) => { const L = String(t || '').match(/\p{L}/gu) || []; return L.length && L.filter((c) => /[؀-ۿ]/.test(c)).length / L.length > 0.3 ? 'rtl' : 'ltr'; };

/** the lines of the slide a sentence explains (its quote; «a | b»: several), as the site lights them (sim_core: xlinesOf), and the parts of the quote that are not in the slide's text (read from its picture) */
export function linesFor(quote, T) { const hit = new Set(), parts = [];
  for (const part of String(quote || '').split(' | ')) { const q = flat(part); if (!q) continue; const add = (j) => { hit.add(j); parts.push([part.trim(), j]); };
    let i = T.indexOf(q); if (i >= 0) { add(i); continue; }
    // (the line that holds all of the quote comes before the lines that are only a part of it: a title of one word, «Leaf», is in every sentence about it)
    if (q.length > 2) { i = T.findIndex((t) => ` ${t} `.includes(` ${q} `)); if (i < 0) i = T.findIndex((t) => t && t.includes(q)); if (i >= 0) { add(i); continue; } }
    const over = T.map((t, j) => (t && t.length > 6 && q.includes(t) ? j : -1)).filter((j) => j >= 0); if (over.length) { over.forEach(add); continue; }
    parts.push([part.trim(), -1]); }
  return { hit: [...hit].sort((a, b) => a - b), miss: parts.filter(([, j]) => j < 0).map(([t]) => t), parts }; }

/** how deep each line of the slide is (0, 1, 2), from where it begins on the slide (its places) or, without them, from its bullet. Lines centred on the slide are all as deep as each other; a second column is counted from its own edge */
export function depths(lines, places) { const at = lines.map((_, i) => (places && places[i] ? places[i] : null)), out = lines.map(() => 0);
  const body = at.map((b, i) => (b && i > 0 ? i : -1)).filter((i) => i > 0), edge = (i) => (at[i][5] != null ? at[i][5] : at[i][0]);
  if (body.length >= 2) { const mid = body.map((i) => (at[i][0] + at[i][2]) / 2), m = [...mid].sort((a, b) => a - b)[mid.length >> 1]; const xs = body.map(edge);
    const centred = mid.filter((v) => Math.abs(v - m) < 0.012).length >= body.length * 0.7 && Math.max(...xs) - Math.min(...xs) > 0.03;
    if (!centred) { const cols = []; [...body].sort((a, b) => edge(a) - edge(b)).forEach((i) => { const c = cols[cols.length - 1]; if (c && edge(i) - c.x1 < 0.16) { c.l.push(i); c.x1 = edge(i); } else cols.push({ l: [i], x1: edge(i) }); });
      cols.forEach((c) => { let lv = -1, x = -1; c.l.forEach((i) => { if (edge(i) - x > 0.014) { lv++; x = edge(i); } out[i] = Math.min(2, lv); }); }); } }
  else { const seen = []; lines.forEach((l, i) => { if (!i) return; const b = (l.match(BULLET) || [])[1] || ''; if (!seen.includes(b)) seen.push(b); out[i] = Math.min(2, seen.indexOf(b)); }); }
  return out; }

/** the places of the slide's lines: each line of its text with the box of the visual lines it was joined from: [x0, y0, x1, y1, height of one line, the left edge of a bullet that is drawn apart from it] or null; vis: which boxes each line has */
export function placesOf(lines, boxes) { const B = boxes || [], Q = B.map((b) => cutUp(b[0])), T = lines.map(cutUp), left = T.slice(), vis = lines.map(() => []), used = new Set(); let last = 0;
  // a line is made of the boxes whose words, one after the other, are its words: those that stand closest together when several would do
  const step = (a, b) => Math.max(0, b[1] - a[3], a[1] - b[3]) + Math.max(0, b[2] - a[4], a[2] - b[4]), far = (l) => l.slice(1).reduce((v, k, n) => v + step(B[l[n]], B[k]), 0);
  const cover = (t) => { let best = null, tries = 0; const go = (rest, l, cost) => { if ((best && cost >= best.cost) || ++tries > 3000) return; if (!rest) { best = { l, cost }; return; } if (l.length < 12) Q.forEach((q, k) => { if (q && !used.has(k) && !l.includes(k) && (rest === q || rest.startsWith(`${q} `))) go(rest.slice(q.length + 1), [...l, k], cost + (l.length ? step(B[l[l.length - 1]], B[k]) : 0)); }); }; go(t, [], 0); return best; };
  const by = (x, y) => x.cost - y.cost || x.i - y.i, todo = T.map((t, i) => ({ i, ...((t && cover(t)) || { cost: -1 }) })).filter((c) => c.cost >= 0).sort(by);
  while (todo.length) { const c = todo.shift(); if (c.l.some((k) => used.has(k))) { const n = cover(T[c.i]); if (n) { todo.push({ i: c.i, ...n }); todo.sort(by); } continue; } c.l.forEach((k) => used.add(k)); vis[c.i] = c.l; left[c.i] = ''; }
  // (the others, by what they begin with or hold)
  B.forEach((b, k) => { const q = Q[k]; if (!q) return; if (used.has(k)) { last = vis.findIndex((l) => l.includes(k)); return; } const order = T.map((_, i) => i).sort((a, c) => Math.abs(a - last) - Math.abs(c - last) || a - c);
    let i = order.find((j) => left[j].startsWith(q)); if (i == null) i = order.find((j) => q.length > 1 && left[j].includes(q)); if (i == null) return;
    left[i] = left[i].startsWith(q) ? left[i].slice(q.length).trim() : left[i].replace(q, ' ').replace(/\s+/g, ' ').trim(); last = i; vis[i].push(k); });
  // (two names of a figure that share a word - «Leaf / edge», «Leaf / tip» -: each word is of the name it stands next to)
  const same = new Map(); vis.forEach((l, i) => l.forEach((k, n) => same.set(Q[k], (same.get(Q[k]) || []).concat([[i, n]]))));
  same.forEach((l) => { if (l.length < 2 || l.length > 12) return; for (let turn = 0, moved = true; moved && turn < 3; turn++) { moved = false;
    for (let a = 0; a < l.length; a++) for (let b = a + 1; b < l.length; b++) { const [i, n] = l[a], [j, m] = l[b]; if (i === j || (vis[i].length < 2 && vis[j].length < 2)) continue; const was = far(vis[i]) + far(vis[j]), swap = () => { const k = vis[i][n]; vis[i][n] = vis[j][m]; vis[j][m] = k; }; swap(); if (far(vis[i]) + far(vis[j]) < was - 0.02) moved = true; else swap(); } } });
  const out = vis.map((l) => l.map((k) => B[k]).reduce((o, b) => { const h = b[4] - b[2]; return o ? [Math.min(o[0], b[1]), Math.min(o[1], b[2]), Math.max(o[2], b[3]), Math.max(o[3], b[4]), Math.max(o[4], h)] : [b[1], b[2], b[3], b[4], h]; }, null));
  B.forEach((b) => { if (flat(b[0]) || String(b[0]).trim().length > 2) return; const y = (b[2] + b[4]) / 2, i = vis.findIndex((l) => { const f = l.length && B[l[0]]; return f && y > f[2] && y < f[4] && f[1] - b[3] > -0.004 && f[1] - b[3] < 0.07; }); if (i >= 0) out[i][5] = b[1]; });
  return { places: out, vis }; }
/** a dash or a bullet left alone on its line */
const empty = (l) => !/[\p{L}\p{N}\p{S}]/u.test(l.replace(/[•▪◦●‣■□○➢➤►❖·*]/g, ''));
/** THE SLIDE'S LINES AS THEY ARE READ: without the bullets that stand alone, and in the order they have on the slide - some files keep the bullets of a slide first, then all that stands under them -: a line whose place is over the place of a line before it, in the same column, goes before that one. The first line stays the first */
export function inOrder(lines, boxes) { const L = lines.filter((l, i) => !i || !empty(l)), P = placesOf(L, boxes).places, out = []; const column = (a, b) => Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > Math.min(a[2] - a[0], b[2] - b[0]) * 0.5, over = (a, b) => a[3] <= b[1] + Math.min(a[4], b[4]) * 0.35;
  L.forEach((_, k) => { const p = P[k]; let to = p ? out.findIndex((j, n) => n && P[j] && column(p, P[j]) && over(p, P[j])) : out.indexOf(k - 1) + 1; if (to < 0) to = out.length; out.splice(to, 0, k); });
  return out.map((k) => L[k]); }

/** a word with a hyphen of its own, cut there at the end of a line of the slide («butterfly-» / «shaped»): the reading joined it without it («butterflyshaped»). The hyphen comes back when the explanation writes the word with it, or when its end is one that stands after a hyphen;
 *  a word that a book cut in two («glome-» / «rular») stays whole. boxes: the slide's lines as they stand on it, or none (then only an end that is never written without its hyphen, and the explanation's own spelling of it, tell); gives a function for its lines and for what is quoted of them */
const ALWAYS = 'shaped|based|related|dependent|independent|induced|mediated|specific|rich|poor|sized|coated|bound|linked|resistant|sensitive|positive|negative|associated|soluble|onset', AFTER = new RegExp(`^(?:${ALWAYS}|like|free|type|term)$`);
export function cutWords(boxes, x) { const B = (boxes || []).map((b) => String(b[0]).trim()), said = x ? [x.idea, ...x.points.map((p) => p.ar), ...x.terms.map((t) => t.en), ...x.remember].join(' ') : '', back = new Map(), put = (a, b) => back.set(`${a}${b}`, [new RegExp(`(^|[^A-Za-z])(${a})(${b})(?![A-Za-z])`, 'gi'), '$1$2-$3']);
  for (let i = 0; i + 1 < B.length; i++) { const a = (B[i].match(/([A-Za-z]{2,})-$/) || [])[1], b = (B[i + 1].match(/^([a-z]{2,})/) || [])[1]; if (a && b && (AFTER.test(b) || said.toLowerCase().includes(`${a}-${b}`.toLowerCase()))) put(a, b); }
  for (const m of said.matchAll(new RegExp(`([A-Za-z]{3,})-(${ALWAYS})(?![A-Za-z])`, 'g'))) put(m[1], m[2]);
  return (t) => [...back.values()].reduce((v, [w, to]) => v.replace(w, to), String(t || '')); }

/** a line that ends here is not finished */
const OPEN = /(?:^|\s)(?:of|the|and|in|for|to|with|a|an|by|or|from|at|on|between|into|than|its)\s*$|&\s*$/;
const within = (s) => { let n = 0; for (const ch of s) n += ch === '(' ? 1 : ch === ')' ? -1 : 0; return n; };
/** the lines that only go on with the sentence of the line before them (the slide's box was narrow, so its words were kept as two lines): line i -> true. They have no bullet or number of their own, begin with a small letter, and stand right under it - further down where the slide's lines are set wide apart: under a line that is full, or that ends with «the», «of» … */
export function goesOn(lines, places) { const P = places || []; return (i) => { const l = lines[i], b = lines[i - 1]; if (i < 1 || !l || !b || BULLET.test(l) || /^\(?\d{1,2}[.)]/.test(l) || /^[a-z][.)]\s/.test(l) || /[.!?:;]\s*$/.test(b) || !(/^[("“]?\p{Ll}/u.test(l) || /^[→⟶➝]/.test(l) || /[→⟶➝]\s*$/.test(b) || OPEN.test(b) || (within(b) > 0 && within(l) < 0))) return false; const p = P[i], q = P[i - 1]; if (p && p[5] != null) return false; return !p || !q || (p[1] > q[1] && p[1] - q[3] < q[4] * (/^\p{Ll}/u.test(l) && (OPEN.test(b) || q[2] > 0.8) ? 1.9 : 0.95) && Math.abs(p[4] - q[4]) < q[4] * 0.16 && p[0] - q[0] > -0.02 && p[0] - q[0] < 0.07); }; }

const ITS_REST = /(?:تكملة|تتمة|بقية|استكمال|يكمل|تكمل)\s+(?:ل)?(?:ال)?عنوان/;
/** how many of the slide's first lines are its title: a title broken over two or three lines (as large as the first, right under it, larger than what follows - or, over a picture (`pic`), followed by nothing -; or going on in small letters) is one title */
export function titleLines(lines, places, pic, x) { let n = 1;
  // (a slide that goes on with the list of the one before it: its first line is a sentence of the list, with its bullet, no title)
  if (lines.length > 1 && BULLET.test(lines[0]) && BULLET.test(lines[1]) && bare(lines[0]).split(/\s+/).length >= 6 && !(places && places[0] && places[1] && places[0][4] > places[1][4] * 1.12)) return 0;
  // (the explanation itself says that the second line is the rest of the title)
  if (lines.length > 1 && !BULLET.test(lines[1]) && x && x.points.some((p) => flat(p.quote) === flat(lines[1]) && ITS_REST.test(String(p.ar).slice(0, 70)))) n = 2;
  const P = places || [], h0 = P[0] && P[0][4]; const rest = (k) => { const v = P.slice(k).filter(Boolean).map((p) => p[4]).sort((a, b) => a - b); return v.length ? v[v.length >> 1] : 0; };
  while (n < Math.min(3, lines.length) && !BULLET.test(lines[n]) && !/^\(?\d{1,2}[.)]/.test(lines[n]) && !/[.!?]\s*$/.test(lines[n - 1]) && lines.slice(0, n + 1).join(' ').length <= 110) { const a = P[n - 1], b = P[n], open = OPEN.test(lines[n - 1]) || /(?:^|\s)(?:OF|THE|AND|IN|FOR|TO|WITH|BY|OR)\s*$/.test(lines[n - 1]), small = /^\p{Ll}/u.test(lines[n]) || open || /,\s*$/.test(lines[n - 1]);
    if (h0 && b) { if (b[5] != null) break; const same = Math.abs(b[4] - h0) < h0 * 0.1, close = b[1] - a[3] < h0 * 1.1 && b[1] > a[1], mid = (p) => (p[0] + p[2]) / 2, more = P.slice(n + 1).filter(Boolean);
      // (as large as the first and right under it, both centred on the slide, or the slide's list begins after it)
      if (same && close && more.length && ((Math.abs(mid(a) - mid(b)) < 0.012 && Math.abs(a[0] - b[0]) > 0.02 && more.filter((p) => Math.abs(mid(p) - mid(a)) < 0.012).length <= more.length * 0.34) || (P[n + 1] && P[n + 1][1] > b[1] && (P[n + 1][5] != null || BULLET.test(lines[n + 1]))))) { n++; continue; } if ((!same && !open) || (!close && !(open && b[1] - a[3] < h0 * 2 && b[1] > a[1]))) break; if (!(rest(n + 1) > 0 ? rest(n + 1) < h0 * 0.88 : small || (pic && same && close)) && !small) break; if (rest(n + 1) >= h0 * 0.88 && lines.length > n + 1 && !small) break; } else if (!small || h0) break; n++; }
  return n; }

/** the lines every slide of the lecture repeats (a copyright line, the book's name) and «continued on next slide»: they go to the foot of the page, small. Its title never does, nor a line the explanation speaks of. A function: a slide -> the numbers of its lines that go there */
const RIGHTS = /©|\bcopyright\b|\ball rights reserved\b/i, CONT = /^[\s([]*continued (?:on|from) (?:the )?(?:next|previous) (?:slide|page)[\s.)\]]*$/i, HOUSE = /\b(?:pearson|prentice|benjamin|cummings|education|publish(?:ing|ed|ers?)|inc|ltd|limited|reserved|elsevier|saunders|mosby|mcgraw|lippincott|wolters|wiley|edition|press)\b/i;
export function repeated(slides) { const at = new Map(), key = (l) => flat(l).replace(/\d+/g, '#'); slides.forEach((s) => { const L = s.lines, P = placesOf(L, s.boxes).places, seen = new Set(); L.forEach((l, i) => { const k = key(l); if (!i || !k || seen.has(k)) return; seen.add(k); if (!at.has(k)) at.set(k, []); at.get(k).push({ i, end: L.length - i, y: P[i] ? P[i][1] : null }); }); });
  // (repeated at ONE place: at the same height, or - its place not known - among the slide's last lines or right under its title. The last word of a bullet that takes two lines is repeated here and there)
  const fixed = (k, p, i, end) => { const l = at.get(k) || []; return l.length >= many && (p ? l.filter((o) => o.y != null && Math.abs(o.y - p[1]) < 0.02).length >= many : (end <= 3 && l.filter((o) => o.end <= 3).length >= l.length * 0.8) || (i === 1 && l.filter((o) => o.i === 1).length >= l.length * 0.8)); };
  const many = Math.max(3, Math.ceil(slides.length * 0.25)); return (s, places) => { const L = s.lines, P = places || [], out = new Set(), T = L.map(flat), told = new Set(((s.x && s.x.points) || []).flatMap((p) => linesFor(p.quote, T).hit)); const like = (i, j) => !P[i] || !P[j] || (Math.abs(P[i][4] - P[j][4]) < P[j][4] * 0.15 && Math.abs(P[i][0] - P[j][0]) < 0.05);
    const top = titleLines(L, P, false, s.x); L.forEach((l, i) => { if (i >= top && !told.has(i) && (RIGHTS.test(l) || CONT.test(l) || (slides.length > 5 && !BULLET.test(l) && !(i === 1 && !P[1] && l.split(/\s+/).length < 3) && fixed(key(l), P[i], i, L.length - i)))) out.add(i); });      // (a word or two right under the title, their place not known: the title's own, more likely)
    // (a copyright line broken over several lines: all of them)
    L.forEach((l, i) => { if (!out.has(i) || !RIGHTS.test(l)) return; const own = (j) => j > 0 && j < L.length && !out.has(j) && !told.has(j) && !BULLET.test(L[j]) && like(j, i), small = (t) => t.split(/\s+/).length <= 2 && !/\d|^(?:fig|table|box|slide)/i.test(t); let j = i + 1; for (; own(j) && HOUSE.test(L[j]) && L[j].length < 90; j++) out.add(j); if (j > i + 1 && own(j) && small(L[j]) && !/[.!?]\s*$/.test(L[j - 1])) out.add(j); for (j = i - 1; own(j) && HOUSE.test(L[j]) && L[j].length < 60; j--) out.add(j); });
    return out; }; }

/** THE PAGE'S ROWS: the slide's lines in its own order, each beside the sentences that explain it. head: the sentences about the slide's title; a row: { lines (their numbers), names (words read from the slide's picture), full (those that are whole sentences of it), points }. off: the lines that are not listed (in the figure, at the foot); tied(i): line i goes on with the sentence of the line before it */
export function rowsOf(s, off = new Set(), top = 1, tied = () => false) { const L = s.lines, T = L.map(flat), P = (s.x && s.x.points) || [], titled = !off.has(0), inTop = (i) => titled && i < top, live = (i) => !off.has(i) && !inTop(i);
  const pts = P.map((p, n) => { const r = linesFor(p.quote, T), li = r.hit.filter(live), names = [], full = [];
    // (in the quote's own order; the parts of one line of the slide, or of a sentence over two lines of it, are one name)
    r.parts.filter(([, i]) => i < 0 || (!live(i) && !inTop(i))).forEach(([t, i]) => { const a = names[names.length - 1]; if (a && i >= 0 && a.i >= 0 && a.last !== t && (i === a.i || (i === a.i + 1 && tied(i)))) { a.t += ` ${t}`; a.i = i; a.last = t; a.many = true; } else names.push({ t, i, last: t }); });
    names.forEach((a) => { if (a.many) full.push(bare(a.t)); }); return { p, n, li, names: [...new Set(names.map((a) => bare(a.t)))].filter(Boolean), full, title: r.hit.some(inTop) }; });
  // a sentence about several lines that other sentences explain one by one looks over them: it stands on its own
  pts.forEach((q) => { q.over = q.li.length > 1 && q.li.every((i) => pts.some((o) => o !== q && !o.over && o.li.length && o.li.length < q.li.length && o.li.includes(i))); });
  const head = [], rows = [], rowAt = new Map(); let any = false;
  const join = new Map(); pts.forEach((q) => { if (q.over || q.li.length < 2) return; let a = q.li[0]; for (const i of q.li.slice(1)) { if (i === a + 1 || L.slice(a + 1, i).every((_, j) => !live(a + 1 + j) || !pts.some((o) => o.li.includes(a + 1 + j)))) { for (let j = a; j < i; j++) join.set(j, true); a = i; } else break; } });      // (lines one after the other that share a sentence: one row)
  const told = (i) => pts.some((q) => !q.over && q.li.includes(i)); let row = null;
  L.forEach((l, i) => { if (!live(i)) return; const cont = row && row.last != null && ((row.last === i - 1 && tied(i)) || join.get(row.last) || (!told(i) && !/[:：]\s*$/.test(l) && row.told)); if (cont) row.lines.push(i); else { row = { lines: [i], names: [], points: [] }; rows.push(row); } row.last = i; if (told(i)) row.told = true; rowAt.set(i, row); });
  // a line no sentence explains goes with the line after it when it only opens it («Barriers:»)
  for (let k = rows.length - 2; k >= 0; k--) if (!rows[k].told && rows[k + 1].told) { rows[k + 1].lines.unshift(...rows[k].lines); rows[k].lines.forEach((i) => rowAt.set(i, rows[k + 1])); rows.splice(k, 1); }
  // (several of them after the last explained one are one row)
  for (let k = rows.length - 2; k >= 0; k--) if (!rows[k].told && !rows[k + 1].told) { rows[k].lines.push(...rows[k + 1].lines); rows[k + 1].lines.forEach((i) => rowAt.set(i, rows[k])); rows.splice(k + 1, 1); }
  // (and so does a line whose words the next sentence speaks of, not the one before: «5. Outer bark: …» / «This is the layer …»)
  const said = (r) => ` ${flat(r.points0.map((p) => `${p.ar} ${p.quote}`).join(' '))} `, shares = (i, r) => new Set(T[i].split(' ').filter((w) => w.length > 3 && /[a-zα-ω\u0600-\u06ff]/.test(w) && said(r).includes(` ${w} `))).size; rows.forEach((r) => { r.points0 = pts.filter((q) => !q.over && q.li.length && rowAt.get(q.li[0]) === r).map((q) => q.p); });
  for (let k = 0; k + 1 < rows.length; k++) { const a = rows[k], b = rows[k + 1]; if (!a.told || !b.told) continue; let at = a.lines.length; while (at > 1 && !told(a.lines[at - 1])) at--; for (let j = at; j < a.lines.length; j++) if (!tied(a.lines[j]) && shares(a.lines[j], b) > shares(a.lines[j], a)) { const move = a.lines.splice(j); b.lines.unshift(...move); move.forEach((i) => rowAt.set(i, b)); break; } }
  let after = null; pts.forEach((q) => { if (q.li.length && !q.over) { const r = rowAt.get(q.li[0]); r.points.push(q.p); (q.names || []).forEach((x) => r.names.push(x)); r.full = (r.full || []).concat(q.full); after = r; any = true; return; }
    if (!q.names.length && !any && (q.title || q.over)) { head.push(q.p); return; }
    const r = { lines: [], names: q.names, full: q.full, points: [q.p] }; if (after) rows.splice(rows.indexOf(after) + 1, 0, r); else rows.splice(rows.findIndex((x) => !x.free) < 0 ? rows.length : rows.findIndex((x) => !x.free), 0, r); r.free = true; if (after) after = r; if (q.names.length) any = true; });
  return { title: titled ? L.slice(0, top).map((l, i) => (i ? bare(l) : l)).join(' ') : '', head, rows: rows.map((r) => ({ lines: r.lines, names: [...new Set(r.names)], full: r.full || [], points: r.points })) }; }

/** the words of a text, each with its place; the two scripts apart: «وOccipital lobe» holds «Occipital lobe» */
const tokens = (t) => [...String(t || '').matchAll(/[\u0610-\u061a\u0620-\u065f\u066e-\u06d3]+|[^\P{L}\u0600-\u06ff]+(?:[\p{N}]+[^\P{L}\u0600-\u06ff]*)*|[\p{N}]+(?:[^\P{L}\u0600-\u06ff]+[\p{N}]*)*/gu)].map((m) => [m[0].toLowerCase(), m.index, m.index + m[0].length]);
/** where a quote stands in a text, by its words («a | b»: from the first to the last of them): [from, to], or null */
export function spanOf(text, quote) { const A = tokens(text); let out = null; for (const z of String(quote || '').split(' | ')) { const Q = tokens(z); if (!Q.length) continue; const i = A.findIndex((_, k) => k + Q.length <= A.length && Q.every((w, j) => w[0] === A[k + j][0])); if (i >= 0) { const a = A[i][1], b = A[i + Q.length - 1][2]; out = out ? [Math.min(out[0], a), Math.max(out[1], b)] : [a, b]; } } return out; }
/** where the words of a name read in the figure stand in its sentence, the longest runs of them («Frontal lobe Occipital lobe» in «Frontal lobe وOccipital lobe»; «PANCREAS — Insulin, glucagon» in «PANCREAS (…) … Insulin (…) وglucagon»), in the sentence's order; [] when it says less than half of it */
export function runsIn(text, name) { const A = tokens(text), Q = tokens(name).map((w) => w[0]), out = []; let i = 0, n = 0; while (i < Q.length) { let at = 0, m = 0; for (let k = 0; k < A.length; k++) { let z = 0; while (i + z < Q.length && k + z < A.length && A[k + z][0] === Q[i + z]) z++; if (z > m) { m = z; at = k; } } if (m && (m > 1 || !LITTLE.test(Q[i]))) { out.push([A[at][1], A[at + m - 1][2]]); n += m; } i += m || 1; }
  return n >= Q.length * 0.5 ? out.sort((a, b) => a[0] - b[0]).filter((r, k, l) => !k || r[0] >= l[k - 1][1]) : []; }
/** those places, each over all of the short English it is a part of: «Upper» in «Upper leaf», «H» in «H⁺», a name with the bracket that ends it. A list («water and light») stays as it is */
export function wholeOf(text, spans) { const t = String(text || ''), R = [], out = []; let at = 0;
  for (const r of runs(t)) { if (r.en) { const a = at + r.t.match(/^[\s("'“«[]*/)[0].length; let b = at + r.t.length - r.t.match(/[\s)"'”»\].,:;،؛]*$/)[0].length; const n = (c) => t.slice(a, b).split(c).length; while (t[b] === ')' && n('(') > n(')')) b++; if (b > a && b - a <= 36 && !/[,;/]|\s(?:and|or)\s/i.test(t.slice(a, b))) R.push([a, b]); } at += r.t.length; }
  for (const s of [...spans].sort((x, y) => x[0] - y[0])) { const [a, b] = R.find((q) => s[0] >= q[0] && s[1] <= q[1]) || s, l = out[out.length - 1]; if (l && a < l[1]) l[1] = Math.max(l[1], b); else out.push([a, b]); } return out; }
const NEXT = /^(?:and|or|but|which|who|that|when|where|while|whereas|because|since|so|then|including|such as|during|with|without|through|via|after|before|if|called|known as|causing|leading to|resulting in|followed by|due to|→|⟶|➝|=|-|–|—|\(|أو|ثم|لكن|حيث|التي|الذي|لأن|مما|مثل|عند|بسبب)(?=[\s\p{L}\p{N}(]|$)/iu;
/** A LINE OF THE SLIDE THAT SEVERAL SENTENCES EXPLAIN, IN ITS PIECES: a paragraph is read piece by piece, each beside its own sentence. Not a letter of it is changed or moved: it is only broken where one quote ends and the next begins, and only where a reader would stop - after a sign, or before «and», «which», «during» … -, never inside a bracket, never after a single word. [{ t, points }] */
export function piecesOf(text, points) { const t = String(text), out = []; let cur = null; const many = (z) => tokens(z).length;
  for (const p of points) { const r = spanOf(t, p.quote); if (!cur) { cur = { from: 0, end: r ? r[1] : 0, points: [p] }; out.push(cur); continue; }
    let at = -1; if (r && cur.end && r[0] >= cur.end) { at = cur.end; while (at < r[0] && /[^\s\p{L}\p{N}([«“"]/u.test(t[at])) at++; const sign = /[.,;:!?،؛؟)\]]["”’']?$/.test(t.slice(0, at)), rest = t.slice(at).trimStart(); if (!((sign || NEXT.test(rest)) && within(t.slice(0, at)) === 0 && (sign || many(t.slice(cur.from, at)) > 1) && many(t.slice(cur.from, at)) > 0 && t.slice(cur.from, at).trim().length > 3 && many(rest) > 0)) at = -1; }
    if (at > 0) { cur = { from: at, end: r[1], points: [p] }; out.push(cur); } else { cur.points.push(p); if (r) cur.end = Math.max(cur.end, r[1]); } }
  return out.map((c, i) => ({ t: t.slice(c.from, out[i + 1] ? out[i + 1].from : t.length).trim(), points: c.points })); }

/** words read from the slide's picture, when the picture itself is printed beside them: a long passage is named by its beginning («Water-wise: Keeps its leaves small, …» -> «Water-wise») */
export function shortName(t) { const s = bare(t), n = headOf(s); if (s.length <= 52) return s; if (n) return s.slice(0, n); const w = s.slice(0, 46).split(' '); w.pop(); return `${w.join(' ').replace(/[\s,;.(]+$/, '')}…`; }
/** how much of a long passage is its own name («Water-wise» of «Water-wise: Keeps its leaves small, …»); 0: it has none */
export const headOf = (s) => { const m = s.match(/^([^:–—.]{3,52}?)\s*(?:[:–—]|\s-\s)/); return m ? m[1].trimEnd().length : 0; };
/** a sentence that explains several lines part by part («Root: … | Leaf blade: …», its quote «Root | Leaf blade»): each part with its own line */
export const partsOf = (points) => points.flatMap((p) => { const a = String(p.ar).split(' | '), q = String(p.quote).split(' | '); return a.length > 1 && a.length === q.length && a.every((t) => (t.match(/[\u0600-\u06ff]/g) || []).length > 11) ? a.map((t, i) => ({ ...p, ar: t.trim(), quote: q[i].trim() })) : [p]; });
/** where the bold beginning of a sentence ends (0: none): «Trachea (القصبة الهوائية)», «الغثيان (Nausea):», «الوظيفة الأولى:», or the English word it begins with */
const JOINS = /(?:^|\s)(?:هو|هي|هما|هم|في|من|على|إلى|أن|عن|مع|بين|أي|كل|لا|ثم|هذا|هذه|هناك|تعني|يعني|يقع|تقع|لها|له)(?=\s)/;
export function leadOf(t) { const s = String(t || ''), n = leadAt(s); if (!n) return 0; let at = 0; for (const r of runs(s)) { const end = at + r.t.length; if (r.en && at < n && n < end) return end <= 64 ? end : at; at = end; } return n; }      // (an English run is never cut in two)
function leadAt(s) { let m = s.match(/^[^:：.،؛!?؟]{1,64}?[:：](?=\s|$)/); if (m && !(/\(/.test(m[0]) && !/\)/.test(m[0]))) return m[0].length;
  m = s.match(new RegExp(`^(?:[A-Za-z0-9α-ω][^()${AR}]{0,60}|[${AR}][^():.،؛]{0,48})\\([^()]{1,64}\\)\\s*[:：]?`)); if (m) { const before = m[0].slice(0, m[0].indexOf('(')).trim(); if (/[A-Za-z]/.test(before[0]) || (before.split(/\s+/).length <= 4 && !JOINS.test(` ${before} `))) return m[0].length; }
  m = s.match(/^[A-Za-zα-ω][A-Za-z0-9α-ω '’/–&-]{1,40}(?=\s)/); return m ? m[0].trimEnd().length : 0; }
const ABOUT = /^(?:عنوان|اسم|رمز|رقم|كلمة|اختصار|مثال|تعني)(?=\s)/;
/** a sentence that begins by naming its own line in both languages («Nose (الأنف): …», «Trachea هي القصبة الهوائية. …» beside «Nose», «Trachea»): the English is already there beside it, so it begins with the Arabic. terms: the slide's own, for a sentence that begins with the Arabic name alone. { lead, rest, name: the Arabic name, apart: what follows can stand on a line of its own } */
export function besideLine(t, names, terms = []) { const s = String(t || '').trim(), N = names.map(flat).filter(Boolean), whole = () => { const n = leadOf(s); return { lead: s.slice(0, n), rest: s.slice(n), apart: false }; }; if (N.length !== 1) return whole();      // (beside several lines, which one it speaks of is said)
  const m = s.match(new RegExp(`^([^()${AR}]{1,70}?)\\s*\\(([^()]*[${AR}][^()]*)\\)\\s*([:：]?)\\s*`)), w = !m && s.match(new RegExp(`^([${AR}][^():.،؛]{0,60}?)\\s*\\(([A-Za-z][^()]{0,70})\\)\\s*([:：]?)\\s*`));
  const en = m ? m[1] : w ? w[2] : '', ar = (m ? m[2] : w ? w[1] : '').trim(); if (en && flat(en) === N[0]) { const rest = s.slice((m || w)[0].length), colon = !!(m || w)[3]; return { lead: ar + (colon ? ':' : ''), rest: (/^[،,.؛]/.test(rest) ? '' : ' ') + rest, apart: colon || !rest || /^(هو|هي|هما|هم)(?=\s)/.test(rest), name: ar }; }
  const h = s.match(new RegExp(`^([^()${AR}:：]{1,70}?(?:\\s*\\([^()${AR}]{1,40}\\))?)\\s*(?:[:：]|\\s(?:هو|هي|هما|هم)(?=\\s))\\s*`)); if (h && flat(h[1]) === N[0] && s.length > h[0].length + 3) { const after = s.slice(h[0].length), n = after.match(new RegExp(`^[${AR}]+(?:\\s+[${AR}]+){0,3}(?:\\s*\\([^()]*\\))?(?=\\s*(?:[،,.:؛]|$))`));
    return n && !JOINS.test(` ${n[0]} `) && !ABOUT.test(n[0]) ? { lead: n[0], rest: after.slice(n[0].length), apart: true, name: n[0] } : ABOUT.test(after) ? whole() : { lead: '', rest: after, apart: false }; }
  const T = terms.find((x) => flat(x.en) === N[0] && x.ar && s.startsWith(`${x.ar} `) && /^(?:هو|هي|هما|هم)\s/.test(s.slice(x.ar.length + 1))); if (T) return { lead: T.ar, rest: s.slice(T.ar.length), apart: true, name: T.ar };
  return whole(); }

/** a sentence of the explanation in its sentences (cut after «.», «!», «؟»; never at the point of «12.5», «E. coli») */
const cutUpAt = (t) => { const out = []; let from = 0; for (const m of String(t).matchAll(/[.!؟](?=\s+[\u0600-\u06ff«(])/g)) { out.push(t.slice(from, m.index + 1).trim()); from = m.index + 1; } out.push(String(t).slice(from).trim()); return out.filter(Boolean); };
/** it speaks of the slides, not of the lecture: «هذه الشريحة تأتي بعد …», «هنا نبدأ …», «هذا هو موضوع الشريحة كلها» */
const OF_SLIDE = /^(?:و|ف)?(?:أي أن )?(?:(?:أما|في|ففي) )?(?:هذه (?:ال)?(?:شريحة|شرائح|جملة)|هذه الجملة|(?:ال)?(?:شريحة|شرائح)(?=[\s:،])|(?:هي|هو) (?:شريحة|تأتي|تكمل|تفتح|عنوان|موضوع|أول (?:اسم|سطر|كلمة))|هذا (?:هو )?(?:ال)?(?:موضوع|عنوان)|(?:ت|ن|سن|ست)(?:أتي|نتقل|بدأ|تعلم|رى|كمل|فتح|تناول|تابع)(?=\s)|هنا (?:نبدأ|تبدأ|يبدأ|ننتقل|سن)|لا (?:نص|يوجد فيها|توجد فيها)|ما بعدها|بعدها تأتي|الرقم \S+ في العنوان)/;
const NAMES_IT = /^(?:هذا (?:هو )?)?(?:عنوان (?:هذه )?الشريحة|عنوان الشكل|عنوان القسم(?: الجديد)?|العنوان)(?=[\s:])/, LITTLE = /^(?:هو|هي|هما|هم|أي|يعني|تعني|معناه|معناها|في|من|على|الى|عن|مع|بين|التي|الذي|كل|هذا|هذه|عنوان|شريحه|شكل|رقم|اسم|نوع|جزء|كلمه|ويسمى|وتسمى|يسمى|تسمى|يختصر|and|the|of|in|for|to|by|with|on|an?)$/;
/** WHAT IS SAID OF THE SLIDE'S TITLE, WITHOUT WHAT SPEAKS OF THE SLIDES ONLY. Where a slide stands among the others is seen in the file itself, and the title's name in Arabic is in the idea beside it: such sentences are left out, whole ones only, at the end of what is said or at its beginning (not where the next one goes on from it: «أي أن …»); '' where all of it is so */
export function aboutTitle(ar, idea, title = '') { const L = cutUpAt(ar), have = new Set(tokens(`${idea} ${title}`).map((w) => arWord(w[0]))), said = (z) => { const w = tokens(z).map((q) => arWord(q[0])).filter((q) => q.length > 1 && !LITTLE.test(q)); return !w.length || w.filter((q) => have.has(q)).length >= w.length * (NAMES_IT.test(z) ? 0.6 : 0.8); }, idle = L.map((z) => OF_SLIDE.test(z) || said(z));
  if (idle.every(Boolean)) return ''; let a = 0, b = L.length; while (idle[b - 1]) b--; while (idle[a]) a++; if (a && /^(?:أي|أو|ثم|لذلك|كما|بعد|قبل|كلمة|اسمه|اسمها|[وف]\p{L}{2})/u.test(L[a])) a = 0; return L.slice(a, b).join(' '); }

/** the words of a line the highlighter goes over: the slide's terms, then the English of «تذكّر للاختبار», then what the sentence quotes of a longer line. Each word once on the page; [from, to] pairs, two at most (three in a long line) */
export function marksOf(line, keys, seen) { const out = [], most = line.length > 110 ? 3 : 2;
  for (const k of keys) { if (out.length >= most) break; const f = flat(k); if (f.length < 2 || seen.has(f)) continue;
    const re = new RegExp(f.split(' ').join('[^\\p{L}\\p{N}]+'), 'giu'); let m;
    while ((m = re.exec(line))) { const a = m.index, b = a + m[0].length, letter = (c) => !!c && /[\p{L}\p{N}]/u.test(c); if (letter(line[a - 1])) continue; let e = b; if (letter(line[e])) { const tail = line.slice(e).match(/^(?:es|s)(?![\p{L}\p{N}])/iu); if (!tail) continue; e += tail[0].length; }
      if (out.some(([x, y]) => a < y && e > x)) continue; out.push([a, e]); seen.add(f); break; } }
  return out.sort((a, b) => a[0] - b[0]); }
/** an Arabic word as it is compared: without its vowel signs, the letters it is joined to («وال», «بال», «لل», «و»), and the ways one letter is written */
const arWord = (w) => { const z = w.replace(/[\u064b-\u0652\u0670\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة$/, 'ه'), b = z.replace(/^(?:وال|فال|بال|كال|لل|ال)(?=.{3})/, ''), c = b === z ? z.replace(/^[وفبلك](?=.{4})/, '') : b; return c.length > 5 ? c.replace(/(?:ان|ين|ون)$/, '') : c; };
/** a term whose two names already stand together on the page - in the idea, a sentence, or a line of the slide and what is said of it: each a spot - is not said again */
export function unsaid(terms, spots) { const S = spots.map((t) => { const l = tokens(t).map((w) => w[0]); return { en: ` ${flat(t)} `, at: ` ${l.join(' ')} `, ar: new Set(l.filter((w) => /[\u0600-\u06ff]/.test(w)).map(arWord)) }; });
  return terms.filter((t) => { const en = tokens(t.en).map((w) => w[0]).join(' '), name = tokens(String(t.ar).split(/[:：،,؛(]/)[0]).map((w) => w[0]).filter((w) => /[\u0600-\u06ff]/.test(w)).map(arWord); return en && flat(t.ar) && !S.some((s) => (s.at.includes(` ${en} `) || s.at.includes(` ${en}s `)) && (name.length ? name.filter((w) => s.ar.has(w)).length >= name.length * 0.75 : s.en.includes(` ${flat(t.ar)} `))); }); }
/** the English words and numbers of a sentence, longest first (what «تذكّر للاختبار» names) */
export const englishOf = (t) => runs(t).filter((r) => r.en && /[A-Za-z]{2}/.test(r.t)).map((r) => r.t.replace(/^[(\[]|[)\]]$/g, '').trim()).filter((x) => x.split(/\s+/).length <= 5).sort((a, b) => b.length - a.length);

// ---- the first page's words -------------------------------------------------------------------------------------------------------------------------
const LABEL = /^(lecture|lec|chapter|ch|unit|module|week|part|lesson|session)\s*[:.#-]?\s*-?\s*(\d{1,3}[a-z]?|[ivx]{1,4})\b\s*[:.,-]?\s*/i;
const LABEL_AR = /^((?:ال)?(?:محاضرة|فصل|وحدة|درس|أسبوع|باب)\s+(?:رقم\s+)?(?:[\d\u0660-\u0669]{1,3}|ال[\u0621-\u064a]{3,8}(?:\s+عشر(?:ة)?)?(?=\s*[-–:،])))\s*[-–:.،]?\s*/;      // («محاضرة ٣ - …», «المحاضرة الأولى: …»)
const NOT_TITLE = /@|\btel\b|www\.|https?:|©|®|\bcopyright\b|all rights|\bedition\b|\bpearson\b|mcgraw|elsevier|lippincott|wolters|power\s?point|presentations?\b|prepared by|book cover|\bph\.?\s?d\b|\bm\.?d\b\.?$|\bmbbs\b|^\s*(prof|dr|mr|mrs|ms|eng|asst|assoc)\b\.?|professor|lecturer|instructor|consultant|department|\bcollege\b|university|faculty|hospital|school of|^\s*page \d+|^\s*\d+\s*$|^\s*[a-z]{2,5}[\s-]?\d{3}\s*$|^\s*[^\p{L}]*$/iu;
const SMALL = new Set('the a an of and in on for to with its by from at or vs system systems chapter lecture part unit introduction edition'.split(' '));
const words = (t) => flat(t).split(' ').filter((w) => w.length > 2 && /\p{L}/u.test(w) && !SMALL.has(w));
const near = (a, b) => a === b || (Math.min(a.length, b.length) > 4 && (a.startsWith(b.slice(0, 5)) || b.startsWith(a.slice(0, 5)) || (a.slice(-5) === b.slice(-5))));
/** a file's name made a title: «Lecture 6 - Green Plants» = { title: «Green Plants», label: «Lecture 6» }; the years, terms and copy numbers around it left out */
export function fromFile(name) { let t = String(name || '').replace(/\.(pdf|pptx?|docx?)$/i, '').replace(/_/g, ' ').replace(/\s*\(\d+\)\s*$/, '').replace(/\s*-?\s*\(updated\)\s*\d*\s*$/i, '').trim(), label = '';
  let m = t.match(/^(\d{1,2}[A-Z]?)\s*[-.]\s*/); const num = m ? m[1] : ''; if (m) t = t.slice(m[0].length);
  m = t.match(LABEL); if (m && /^(lec|lecture|ch|chapter|unit|module|week|lesson|session)$/i.test(m[1]) ) { label = `${/^lec/i.test(m[1]) ? 'Lecture' : /^ch/i.test(m[1]) ? 'Chapter' : m[1]} ${m[2].toUpperCase()}`; t = t.slice(m[0].length); }
  m = !label && t.match(LABEL_AR); if (m && t.length > m[0].length + 2) { label = m[1].trim(); t = t.slice(m[0].length); }
  t = t.replace(/^\s*[-,:.]\s*/, '').replace(/[\s-]+(\d{4}\s*H?)(?=[\s-]|$)[\s\S]*$/i, (all, y, at) => (at > 3 ? '' : all)).replace(/\s+\d\s*$/, '').replace(/\s+/g, ' ').trim();
  return { title: t, label, num, plain: words(t).length > 0 && !/^\S{1,5}\s*\d*$/.test(t) }; }
/** the lecture's own cover ([words, height] of its lines, top to bottom) and its file's name: the title, and the small line under it. The cover's words when they are surely its title - after «Chapter 10», or sharing the file name's words, or the file's name says nothing («ch26») -, else the file's name */
export function coverOf(lines, name) { const F = fromFile(name), fw = words(F.title), rows = []; let label = '', kind = '', after = -1; const src = (lines || []).map(([t, h]) => [String(t || '').replace(/\s+/g, ' ').trim(), +h || 0]).filter(([t]) => t);
  for (let i = 0; i < src.length; i++) { let [t, h] = src[i]; const sp = t.replace(/\s/g, ''); if (/^(chapter|lecture|unit)$/i.test(sp) && src[i + 1] && /^\d{1,3}$/.test(src[i + 1][0])) { t = `${sp} ${src[i + 1][0]}`; i++; }      // («C H A P T E R» / «23»)
    let m = t.match(LABEL), got = false; while (m) { const k = /^lec/i.test(m[1]) ? 'Lecture' : /^ch/i.test(m[1]) ? 'Chapter' : m[1][0].toUpperCase() + m[1].slice(1).toLowerCase(); if (!label || (k === 'Lecture' && kind !== 'Lecture')) { label = `${k} ${m[2].toUpperCase()}`; kind = k; } if (k === 'Chapter' || k === 'Unit') after = rows.length; got = true; t = t.slice(m[0].length); m = t.match(LABEL); }
    if (!t || (got && !/\p{L}{3}/u.test(t))) { if (got) rows.push(null); continue; } if (NOT_TITLE.test(t)) { rows.push(null); continue; } rows.push({ t, h, i: rows.length }); }
  const caps = (t) => !/\p{Ll}/u.test(t); const groups = []; let g = null; rows.forEach((r) => { if (!r) { g = null; return; } if (g && caps(r.t) === caps(g.l[0]) && (!r.h || !g.h || Math.abs(r.h - g.h) / Math.max(r.h, g.h) < 0.16)) { g.l.push(r.t); g.h = Math.max(g.h, r.h); } else { g = { l: [r.t], h: r.h, i: r.i }; groups.push(g); } });
  const big = Math.max(0.0001, ...groups.map((x) => x.h)); let best = null;
  groups.forEach((x) => { const t = x.l.join(' ').replace(/\s+([,:;.])/g, '$1').replace(/[\s:;,–-]+$/, '').trim(), w = words(t), both = fw.filter((a) => w.some((b) => near(a, b))).length; if (t.length < 3 || t.length > 110 || !/\p{L}{3}/u.test(t)) return;
    const next = after >= 0 && x.i >= after && !groups.some((y) => y !== x && y.i >= after && y.i < x.i), sure = next || both > 0 || !F.plain; const score = (next ? 3 : 0) + (both ? 1.5 + both : 0) + x.h / big; if (sure && (!best || score > best.score)) best = { t, score }; });
  // (a number the cover gives is surer than the one in the file's name, when both number the same thing; the course's own «Lecture 13» comes before the book's «Chapter 8»)
  const title = (best && best.t) || F.title || String(name || ''), whole = title.match(/^["“”'‘’]([^"“”]*)["“”'‘’]$/); return { title: whole ? whole[1] : title, label: label && (!F.label || F.label.split(' ')[0] === label.split(' ')[0]) ? label : F.label }; }
