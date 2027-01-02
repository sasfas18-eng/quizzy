// One land for all the work: every session that is finished is a tree on it, planted at once and whatever it was for. A session that was
// stopped early leaves a small one. Nothing here draws (js/land.js does), and nothing is stored: all of it is read from the book.
import { MONTHS, add, dayMonth, diff, dow, duration, fastDay, longDate, treesCount } from './dates.js';
import { live, tasksOf } from './model.js';
import { TREES } from './art.js';

// ---- the stretch of time that is looked at ------------------------------------------------------------
export const SPANS = [['day', 'اليوم'], ['week', 'الأسبوع'], ['month', 'الشهر'], ['year', 'السنة']];
const first = (m) => `${Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, '0')}-01`; // the first day of a month, counted from the year 0
// One of them, so many of them ago: its first and last day, what people call it, and when that was.
export function stretch(kind, today, back = 0) {
  const year = +today.slice(0, 4);
  if (kind === 'day') { const d = add(today, -back); return { kind, from: d, to: d, name: ['اليوم', 'أمس'][back] || longDate(d), sub: back < 2 ? longDate(d) : '' }; }
  if (kind === 'week') {
    const from = add(today, -dow(today) - 7 * back); const to = add(from, 6); const days = `${from.slice(5, 7) === to.slice(5, 7) ? +from.slice(8) : dayMonth(from)} – ${dayMonth(to)}`;
    const name = ['هذا الأسبوع', 'الأسبوع الماضي'][back]; return { kind, from, to, name: name || days, sub: name ? days : '' };
  }
  if (kind === 'year') return { kind, from: `${year - back}-01-01`, to: `${year - back}-12-31`, name: back ? String(year - back) : 'هذه السنة', sub: back ? '' : String(year) };
  const m = year * 12 + +today.slice(5, 7) - 1 - back; const called = `${MONTHS[m % 12]} ${Math.floor(m / 12)}`; return { kind, from: first(m), to: add(first(m + 1), -1), name: back ? called : 'هذا الشهر', sub: back ? '' : called };
}

// The sessions of a stretch in the order they were planted. By the day first: so the trees of a day are always the first of all those
// that stand there on a later one, and none of them ever moves.
export const planted = (book, { from, to }) => live(book.sessions).filter((s) => s.date >= from && s.date <= to).sort((a, b) => a.date.localeCompare(b.date) || a.at - b.at || a.id.localeCompare(b.id));
export const whole = (list) => list.filter((s) => !s.part).length; // those that count as trees: the small ones of the others only stand there
export const minutes = (list) => list.reduce((m, s) => m + s.mins, 0);

// ---- what stands there on a day -------------------------------------------------------------------------
const hash = (id) => { let h = 7; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
// 0 and 1 full grown, 2 half, 3 a sapling.
const age = (s) => (!s.part ? hash(s.id) % 2 : s.mins >= 10 ? 2 : 3);
const sizeOf = (mins) => Math.min(1.12, 0.86 + mins / 260); // a long session makes a larger one
// The tree of a session to come: now and then the kind the student plants these days, else any that is open after `n` sessions. The same for the same session.
const kindOf = (id, n, mine) => { const h = hash(id); return h % 4 === 0 ? mine % 8 : (h >>> 3) % TREES.filter((t) => t.at <= n).length; };

// The farm at the end of the day `on` of a stretch. `run` is how far the session that is on has come, 0 to 1: its tree stands there
// already and grows along with it. Of a day to come it shows the trees of the plan as well, if it is studied with the timer. At night the
// trees of that day have a lantern beside them, and in Ramadan all those of its days before too.
export function farmOn(book, on, today, when, run = null) {
  const list = planted(book, when); const sessions = list.filter((s) => s.date <= on); const now = on === today; const fasts = !!fastDay(on); const trees = sessions.map((s) => ({ id: s.id, kind: s.tree % 8, age: age(s), size: s.part ? 1 : sizeOf(s.mins), date: s.date, fresh: s.date === on, lamp: s.date === on || (fasts && !!fastDay(s.date)) }));
  if (now && run !== null) trees.push({ id: 'now', kind: book.prefs.tree % 8, age: run < 0.3 ? 3 : run < 0.7 ? 2 : 0, size: run < 0.3 ? 0.8 + run : run < 0.7 ? 0.6 + run * 0.7 : 0.5 + run * 0.5, date: on, fresh: true, lamp: true });
  let later = 0;
  if (on > today) {
    let n = whole(live(book.sessions)); const coming = tasksOf(book).filter((t) => !t.done && t.kind !== 'fin' && t.date <= on).sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id)); // what is late is caught up with today
    for (const t of coming) for (let i = 0; i < Math.max(1, Math.round(t.mins / Math.max(15, book.prefs.focus))); i++, later++) { const id = `${t.id}~${i}`; trees.push({ id, kind: kindOf(id, n++, book.prefs.tree), age: (i + t.mins) % 2, size: sizeOf(book.prefs.focus), date: t.date, later: true }); }
  }
  // The land is as large as they need, and where the next one will stand, its basin is dug already.
  const open = now && run === null; return { key: `${when.from}:${when.to}`, on, trees, side: sideFor(trees.length + (open ? 1 : 0)), next: open ? trees.length : -1, grown: whole(sessions), mins: minutes(sessions), later };
}

// What a day shows, in one line. Of a day to come it says what the plan brings, if the student keeps to it.
export function sayDay(farm, book, today, when) {
  const { on, grown, later } = farm; const had = `عندك ${treesCount(grown)}`;
  if (on > today) return later ? `لو مشيت على دربك: تصير ${treesCount(grown + later)}` : `ما عليك شي إلى هذا اليوم${grown ? `، و${had}` : ''}`;
  if (farm.trees.some((t) => t.id === 'now')) return `شجرة جلستك تكبر الحين${grown ? `، و${had}` : ''}`;
  if (!farm.trees.length) return on === today ? 'الأرض تنتظر أول جلسة' : 'ما زرعت شي إلى هذا اليوم';
  const list = planted(book, when).filter((s) => s.date === on); const day = whole(list); if (day) return `زرعت ${treesCount(day)}${day < grown ? `، وصار ${had}` : ''}`;
  return `${list.length ? 'زرعت شتلة صغيرة، لأن الجلسة وقفت بدري' : `ما زرعت شي ${on === today ? 'اليوم' : 'هذا اليوم'}`}${grown ? `، و${had}` : ''}`;
}
// And a whole stretch, for the head of the page.
export function sayStretch(list, when, today) {
  const n = whole(list); if (n) return `${treesCount(n)} من ${duration(minutes(list))} تركيز`;
  return list.length ? `${duration(minutes(list))} تركيز، وما كملت جلسة` : when.to >= today ? 'كل جلسة تخلّصها تنزرع شجرتها هنا' : 'ما زرعت شي في هذه المدة';
}

// The days one can go through: all of the stretch, and of the present one as far as the plan goes.
export function daysOf(book, today, when) {
  let last = when.to;
  if (last >= today) { last = today; for (const t of tasksOf(book)) if (!t.done && t.date > last && t.date <= when.to) last = t.date; }
  return { first: when.from, last, days: diff(when.from, last), now: diff(when.from, last < today ? last : today), at: (n) => add(when.from, n) };
}
// Is there anything before this stretch to go back to?
export const before = (book, when) => live(book.sessions).some((s) => s.date < when.from);

// ---- where each tree stands -------------------------------------------------------------------------------
// The land is a square of cells of 7 metres, each with room for four trees. The house and its yard take the four in the corner at the
// back. When there is no room left, the land grows by one row of cells along its two front sides, so what stands there stays.
export const CELL = 7; const YARD = 2; const SMALLEST = 3;
const SLANT = (38 * Math.PI) / 180; export const K = Math.SQRT1_2; export const SIN = Math.sin(SLANT); export const COS = Math.cos(SLANT); // it is seen from above at this slant
export const roomIn = (n) => 4 * (n * n - YARD * YARD);
export function sideFor(trees) { let n = SMALLEST; while (roomIn(n) < trees) n++; return n; }
export const middle = (i, j) => ({ x: (i + 0.5 - 1) * CELL, y: (1 - j - 0.5) * CELL }); // of a cell: the middle of the yard is 0, 0
// Random, but always the same for the same place.
export const dice = (a, b = 0) => { let h = (a * 374761393 + b * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const spots = [];
// The places in the row of cells number `r`, from its right end round the front corner to its left end. They are taken in an order that
// keeps them evenly spread however many there are, and the first is in the middle at the front.
function plant(r) {
  const row = []; const at = (i, j, a, b) => { const m = middle(i, j); row.push({ x: m.x + a * (CELL / 4) + (i === 0 && a < 0 ? 0.45 : 0), y: m.y + b * (CELL / 4) - (j === 0 && b > 0 ? 0.45 : 0) }); }; // a little off the walls
  for (let j = 0; j < r; j++) for (const b of [1, -1]) for (const a of [1, -1]) at(r, j, a, b);
  for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) at(r, r, a, b);
  for (let i = r - 1; i >= 0; i--) for (const a of [1, -1]) for (const b of [-1, 1]) at(i, r, a, b);
  const free = row.map((_, i) => i); for (let t = 0; free.length; t++) { const want = Math.floor(((0.5 + t * 0.6180339887) % 1) * row.length); const k = free.reduce((best, v, i) => (Math.abs(v - want) < Math.abs(free[best] - want) ? i : best), 0); const p = row[free.splice(k, 1)[0]]; const n = spots.length; spots.push({ x: p.x + (dice(n, 1) - 0.5) * 0.5, y: p.y + (dice(n, 2) - 0.5) * 0.5 }); }
}
export function spotAt(i) { for (let r = YARD; spots.length <= i; r++) if (spots.length === roomIn(r)) plant(r); return spots[i]; }
