// The farm as a map of the student's work: which plots there are, and what stands on each on any day, past or to come.
// Nothing here draws (js/land.js does), and nothing is stored: all of it is read from the book.
import { add, diff, iso, lectures, treesCount } from './dates.js';
import { behind, beyond, jobsOf, lecturesOf, live, subjectsOf, tasksOf } from './model.js';
import { TREES } from './art.js';

// A subject's crop has the subject's colour, so the field already says whose it is.
export const CROPS = [['khuzama', 'خزامى'], ['flax', 'كتّان'], ['pumpkin', 'قرع'], ['rose', 'ورد'], ['alfalfa', 'برسيم'], ['wheat', 'قمح'], ['cabbage', 'ملفوف'], ['sorghum', 'ذرة']];
export const OWN = ['sunflower', 'دوّار شمس'];
export const ROWS = 12; export const COLS = 11; export const CLUMPS = ROWS * COLS;
export const EDGE = 8; // trees along a plot, those planted first
export const GROVE = 16; // trees in one grove
const GROVES = 4; // and as many groves at the most: after that the wood grows denser, first between the rows, then within them
export const DENSER = [GROVE, 9, 24];

// Was this finished by the end of `on`? For a day to come: will it be, if the student keeps to the plan?
const doneBy = (t, on, today) => (t.done ? (t.doneOn || t.date) <= on : on > today && (t.date < today ? today : t.date) <= on);
const stageOf = (parts, on, today) => { const n = parts.filter((t) => doneBy(t, on, today)).length; return n === parts.length ? 2 : n ? 1 : 0; };

// What a subject's plot is made of: a bed for each lecture, and one for each of the student's own tasks for it. After an exam the
// plot is sown again for the next one; on a day before that exam it still shows what stood there then.
export function bedsOf(book, s, on) {
  const before = s.since && on < s.since; const all = lecturesOf(book, s.id, true).map((l) => l.parts);
  const then = all.filter((parts) => parts.some((t) => behind(book, t)) === !!before); const now = then.filter((parts) => !parts.every((t) => beyond(s, t)));
  const own = [...jobsOf(book).values()].filter((j) => j.subj === s.id).map((j) => j.parts); const single = tasksOf(book).filter((t) => t.kind === 'own' && !t.job && t.subj === s.id).sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id)).map((t) => [t]);
  return [...(now.length ? now : then), ...own, ...single];
}
// Each bed has an even share of the plot, from the back row to the front one: 0 bare earth, 1 shoots, 2 in bloom.
export function sow(stages) {
  const out = new Uint8Array(CLUMPS); const n = stages.length;
  for (let i = 0; i < CLUMPS && n; i++) out[i] = stages[Math.min(n - 1, Math.floor((i * n) / CLUMPS))];
  return out;
}
// The student's own tasks have no end to be counted towards, so there the field grows: a clump for every half hour done, and shoots
// for what is waiting. When it is full, the oldest give way.
const clumpsFor = (t) => Math.max(1, Math.min(4, Math.round(t.mins / 30)));
function sowOwn(tasks, on, today) {
  const out = new Uint8Array(CLUMPS); const done = tasks.filter((t) => doneBy(t, on, today)).sort((a, b) => (a.done || Infinity) - (b.done || Infinity) || a.date.localeCompare(b.date));
  const wait = on < today ? [] : tasks.filter((t) => !doneBy(t, on, today)).sort((a, b) => a.date.localeCompare(b.date));
  let n = Math.min(CLUMPS, done.reduce((m, t) => m + clumpsFor(t), 0)); out.fill(2, 0, n);
  for (const t of wait) { const k = Math.min(CLUMPS, n + clumpsFor(t)); out.fill(1, n, k); n = k; }
  return out;
}

const owns = (book) => { const mine = new Set(subjectsOf(book).map((s) => s.id)); return tasksOf(book).filter((t) => t.kind === 'own' && !mine.has(t.subj)); };
// 0 and 1 full grown, 2 half, 3 a sapling: a session that was stopped early leaves a small tree.
const age = (s) => (!s.part ? [...s.id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 2 : s.mins >= 10 ? 2 : 3);
const sizeOf = (mins) => Math.min(1.12, 0.86 + mins / 260);

// The plots of the farm. They are the same on every day, so that nothing moves about while the student goes through the days.
export function plots(book) {
  const subjects = [...subjectsOf(book)].sort((a, b) => a.made - b.made || a.name.localeCompare(b.name, 'ar') || a.id.localeCompare(b.id));
  const list = [{ kind: 'house', id: 'house' }, { kind: 'own', id: 'own', crop: OWN[0] }, ...subjects.map((s) => ({ kind: 'subject', id: s.id, s, crop: CROPS[s.tone % CROPS.length][0] }))];
  const room = new Map(list.slice(1).map((p) => [p.id, 0])); let over = 0;
  for (const s of live(book.sessions)) { const at = room.has(s.subj) ? s.subj : 'own'; if (room.get(at) < EDGE) room.set(at, room.get(at) + 1); else over++; }
  const more = subjects.length < 12; if (more) list.push({ kind: 'empty', id: 'empty' });
  for (let i = 0; i < Math.min(GROVES, Math.max(more ? 0 : 1, Math.ceil(over / GROVE))); i++) list.push({ kind: 'grove', id: `grove${i}` });
  return list;
}

// The tree of a session to come: now and then the kind the student plants these days, else any that is open after `n` sessions. The same for the same session.
function kindOf(id, n, mine) { let h = 7; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0; const open = TREES.filter((t) => t.at <= n).length; return h % 4 === 0 ? mine % 8 : (h >>> 3) % open; }
// Everything that stands on the farm at the end of the day `on`.
export function farmOn(book, on, today, list = plots(book)) {
  const sessions = live(book.sessions).filter((s) => s.date <= on).sort((a, b) => a.at - b.at || a.id.localeCompare(b.id)); const grove = []; const trees = new Map(list.map((p) => [p.id, []]));
  const plant = (at, t) => { const l = trees.get(trees.has(at) && at !== 'house' ? at : 'own'); if (l.length < EDGE) l.push(t); else grove.push(t); };
  for (const s of sessions) plant(s.subj, { id: s.id, kind: s.tree % 8, age: age(s), size: s.part ? 1 : sizeOf(s.mins), date: s.date });
  // What the plan still has up to a day to come, studied with the timer: a tree for each session of it, of the kinds that are open by then.
  const now = grove.length; let n = sessions.filter((s) => !s.part).length; const coming = on > today ? tasksOf(book).filter((t) => !t.done && t.kind !== 'fin' && doneBy(t, on, today)).sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id)) : [];
  for (const t of coming) for (let i = 0; i < Math.max(1, Math.round(t.mins / Math.max(15, book.prefs.focus))); i++) { const id = `${t.id}~${i}`; plant(t.subj, { id, kind: kindOf(id, n++, book.prefs.tree), age: (i + t.mins) % 2, size: sizeOf(book.prefs.focus), date: t.date, later: true }); }
  const studied = new Set([...sessions.filter((s) => s.date === on).map((s) => s.subj), ...tasksOf(book).filter((t) => (t.done ? (t.doneOn || t.date) === on : on > today && t.date === on)).map((t) => t.subj)]);
  // On days to come, what finds no room in the groves first takes the land that still waits for a subject.
  const woods = list.filter((p) => p.kind === 'grove'); const free = list.find((p) => p.kind === 'empty'); if (free && on > today && now <= woods.length * GROVE && grove.length > woods.length * GROVE) woods.push(free);
  const stand = new Map(woods.map((p) => [p.id, []])); let g = 0; for (const many of DENSER) for (const p of woods) { stand.get(p.id).push(...grove.slice(g, g + many)); g += many; }
  const cells = list.map((p) => {
    if (stand.has(p.id)) { const some = stand.get(p.id); return { ...p, kind: 'grove', beds: null, trees: some, wet: some.some((t) => t.date === on), more: p === woods[woods.length - 1] ? Math.max(0, grove.length - g) : 0 }; }
    if (p.kind === 'house' || p.kind === 'empty') return { ...p, beds: null, trees: [], wet: false };
    if (p.kind === 'own') { const tasks = owns(book); const mine = new Set(subjectsOf(book).map((s) => s.id)); return { ...p, beds: sowOwn(tasks, on, today), trees: trees.get(p.id), wet: [...studied].some((id) => !mine.has(id)), done: tasks.filter((t) => doneBy(t, on, today)).length, total: tasks.length }; }
    const stages = bedsOf(book, p.s, on).map((parts) => stageOf(parts, on, today)); const done = stages.filter((x) => x === 2).length;
    return { ...p, beds: sow(stages), trees: trees.get(p.id), wet: studied.has(p.id), done, total: stages.length, ready: done > 0 && done === stages.length };
  });
  const later = [...trees.values()].flat().concat(grove).filter((t) => t.later).length;
  return { on, cells, trees: sessions.filter((s) => !s.part).length + later, beds: cells.reduce((m, c) => m + (c.kind === 'subject' ? c.done : 0), 0), own: cells.find((c) => c.kind === 'own').done };
}

// What a day shows, in one line. Of a day to come it says what the plan brings, if the student keeps to it.
export function sayDay(farm, book, today) {
  const { on, trees, beds, cells } = farm; const ahead = on > today; const exams = subjectsOf(book).filter((s) => s.exam === on);
  const grown = [trees && `${ahead ? 'تصير' : 'زرعت'} ${treesCount(trees)}`, beds && `${ahead ? 'تزهر' : 'أزهرت'} ${lectures(beds)}`].filter(Boolean).join(' و');
  if (exams.length) {
    const names = exams.slice(0, 2).map((s) => s.name).join(' و'); const whole = exams.every((s) => cells.find((c) => c.id === s.id)?.ready);
    return `اختبار ${names}${whole ? `: ${exams.length > 1 ? 'كل محاضراتهم أزهرت' : 'كل محاضراته أزهرت'}` : grown ? `: ${grown}` : ''}`;
  }
  return grown ? (ahead ? `لو مشيت على دربك: ${grown}` : grown) : ahead ? 'ما عليك شي إلى هذا اليوم' : 'الأرض تنتظر أول جلسة';
}

// The first day there is anything to see, and the last one the plan knows of.
export function spanOf(book, today) {
  let first = today; let last = today;
  for (const s of live(book.sessions)) if (s.date < first) first = s.date;
  for (const t of tasksOf(book)) { if (t.done && (t.doneOn || t.date) < first) first = t.doneOn || t.date; if (!t.done && t.date > last) last = t.date; }
  for (const s of subjectsOf(book)) { if (s.exam > last) last = s.exam; const made = s.made ? iso(new Date(s.made)) : today; if (made < first) first = made; }
  return { first, last, days: diff(first, last), now: diff(first, today), at: (n) => add(first, n) };
}

// ---- where the plots lie ----------------------------------------------------------------------------
// Seen from above at a slant, a plot is a diamond. They lie in rows, each a half step aside from the one behind it, so a row holds
// one plot more or one less than the last. Of all the ways to lay `n` of them, the one that shows them largest.
export const PLOT = 14; // metres from one plot to the next
const SLANT = (38 * Math.PI) / 180; export const K = Math.SQRT1_2; export const SIN = Math.sin(SLANT); export const COS = Math.cos(SLANT);
const WIDE = 2 * PLOT * K; const DEEP = PLOT * K * SIN; // a diamond's width, and half its height
const ABOVE = 5.2; const BELOW = 1.5; const SIDE = 1.2; // metres of picture for the trees at the back, the earth in front and the edges
const ways = new Map();
function rowsFor(n) {
  if (ways.has(n)) return ways.get(n);
  const out = []; const go = (rows, left) => {
    if (left <= 0) { out.push(rows); return; }
    const c = rows[rows.length - 1]; for (const k of c ? [c + 1, c - 1] : [1, 2, 3, 4]) if (k > 0 && k < 6) go([...rows, k], left - k);
  };
  go([], n); ways.set(n, out); return out;
}
export function layOut(n, width, most) {
  let best = null;
  for (const rows of rowsFor(n)) {
    const w = Math.max(...rows) * WIDE + 2 * SIDE; const h = (rows.length + 1) * DEEP + ABOVE + BELOW; const scale = Math.min(width / w, most / h);
    const spare = rows.reduce((a, b) => a + b, 0) - n; const nice = scale * (rows[0] % 2 ? 1.05 : 1) * (spare ? 1 : 1.04);
    if (!best || nice > best.nice + 1e-9) best = { rows, scale, nice, h };
  }
  const { rows, scale, h } = best; const places = []; let left = n;
  rows.forEach((c, d) => { for (let i = 0; i < c && left > 0; i++, left--) places.push({ s: c - 1 - 2 * i, d }); }); // from the right, as one reads
  const home = places.findIndex((p) => p.d === 0 && p.s === (rows[0] % 2 ? 0 : 1)); places.unshift(...places.splice(home, 1)); // the house first
  return { scale, height: Math.min(most, h * scale), cells: places.map(({ s, d }) => ({ x: ((s + d) / 2) * PLOT, y: ((s - d) / 2) * PLOT, s, d })), mid: { x: 0, y: ((rows.length - 1) * DEEP - ABOVE + BELOW) / 2 } };
}
// Along the two far sides of a plot: from the middle of each outwards, in turns, so that a few trees already stand well.
export const edgeSpot = (i) => { const k = [1, 2, 0, 3][i >> 1]; const along = -4.1 + 2.75 * k; return i % 2 ? { x: along + 0.2, y: 6.55 } : { x: -6.55, y: along - 0.2 }; };
const ROW4 = [5, 10, 6, 9, 0, 15, 3, 12, 1, 14, 2, 13, 4, 11, 7, 8]; const ROW3 = [4, 0, 8, 2, 6, 1, 7, 3, 5];
export const groveSpot = (i) => {
  if (i < 16) { const k = ROW4[i]; return { x: -5.1 + 3.4 * (k % 4), y: 5.1 - 3.4 * Math.floor(k / 4) }; } // each by its own basin
  if (i < 25) { const k = ROW3[i - 16]; return { x: -3.4 + 3.4 * (k % 3), y: 3.4 - 3.4 * Math.floor(k / 3) }; } // in the middle of four
  const k = ((i - 25) * 7) % 24; const c = k % 3; const r = Math.floor((k % 12) / 3); const [a, b] = [-3.4 + 3.4 * c, 5.1 - 3.4 * r]; return k < 12 ? { x: a, y: b } : { x: -b, y: a }; // between two
};
