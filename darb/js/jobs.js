// A task with the day it is handed in: «واجب الإحصاء، تسليمه الخميس، ساعتين». Its work stands on the days before that one, in parts,
// and each part is a task of its own, so whatever holds for a task holds for it. `job` is what the parts share (the id of the first of
// them) and `due` the day. To the planner they are the student's own tasks: the lectures go around them. No page code here.
// It may be counted in pages or questions: «قراءة 60 صفحة تسليمها الخميس». Then each part holds `amt` of them, and the numbers it covers
// follow from what is done and from the days: whoever misses a day goes on from where he stopped.
// Or it has steps: «أجمع المصادر»، then «أكتب المسودة». Then each part is a step, or one sitting of a long one: `step` is its name, `n`
// its number and `o` the sitting's, so they stand in their order wherever tasks do.
// `due` may be empty: then it is done at ease, so much of it each study day, and nothing of it is ever late.
import { by, count, daysCount, diff, duration, relDay } from './dates.js';
import * as M from './model.js';

const { UNITS } = M; const NB = '\u00a0'; // «صفحة 20» stays on one line
export const MOST = 6000; // minutes: the longest there is
const PART = 60; // minutes of one part, where the days have room for it
const LEAST = 25; // and no part is made shorter than this to spare a day
const APART = 3; // days between one part and the next, at most: who waits longer has to begin again
const AHEAD = 120; // days: nothing is laid further away than this
const REST = 120; // minutes of work a rest day takes, when there is no other day before it
export const WHOLE = 600; // minutes: as long as one task can be
const SOON = 15; // with fewer minutes than this before the student sleeps, today is over
export const ONE = 300; // minutes: as long as one page or question can take

export const PACE = 60; // minutes of it a day, where the student says nothing of that
const SIT = 90; // minutes: a step longer than this is cut into sittings of about an hour

export const partsCount = (n) => count(n, 'جزء', 'جزئين', 'أجزاء', 'جزء');
export const stepsCount = (n) => count(n, 'خطوة', 'خطوتين', 'خطوات', 'خطوة');
export const leftCount = (job) => (job.steps ? stepsCount(new Set(job.open.map((t) => t.n)).size) : partsCount(job.open.length));

// The days before it is handed in, each with what stands on it without the tasks `not`: `list` is all of them, `days` those the page
// chooses from. They are study days; whoever has none of those is given rest days ('rest'), and if no time is left before it, the day
// itself ('due'). Without a day to hand it in they are all the days ahead.
export function daysFor(book, due, today, minute, not = []) {
  const base = not.length ? M.withChanges(book, not.map((t) => ['tasks', { ...t, x: 1 }])) : book; const later = !due || due > today;
  const n = due ? Math.min(AHEAD, Math.max(1, diff(today, due))) : AHEAD;
  const all = M.forecast(base, today, n + (later ? 1 : 0), minute).map((d, i) => {
    const left = i ? Infinity : d.leftNow; // late in the evening today holds only what is left of it
    return { ...d, load: d.mins, room: Math.max(SOON, Math.min(d.cap || REST, d.mins - d.todo + left)), shut: left < SOON };
  });
  const list = later ? all.slice(0, -1) : all; const open = list.filter((d) => !d.shut); const study = open.filter((d) => d.cap > 0);
  if (study.length) return { list, days: study, why: '' };
  return open.length ? { list, days: open, why: later ? 'rest' : '' } : { list, days: later ? all.slice(-1) : list, why: later ? 'due' : '' };
}

// Equal parts, by fives; the last one takes what remains.
export function lengths(total, k) {
  const out = []; let left = total;
  for (let i = k; i > 0; i--) { const m = i === 1 ? left : Math.round(left / i / 5) * 5; if (m > 0) out.push(m); left -= m; }
  return out;
}

// What it costs to fill a day this far: nothing while it is light, more as it fills, and very much once it is over its time.
const fill = (r) => (r <= 0.6 ? 0 : r <= 0.9 ? r - 0.6 : r <= 1.05 ? 0.3 + (r - 0.9) * 6 : 1.2 + (r - 1.05) * 20);
const NEAR = 0.05; const LAST = 0.25; const MORE = 0.2; // a day away from its place; on the last day before it is handed in; one part more
// The best day for each of these lengths, in order and one to a day. Where there is room comes first. Then they spread out from the
// first day on, and the last one stays free where it can: whoever misses a part still has a day for it. At ease they come one day after
// another instead, past the days that are full.
function choose(lens, days, ease = false) {
  const k = lens.length; const n = days.length; const step = Math.min(APART, (n > k ? n - 1 : n) / k);
  const cost = (i, j) => fill((days[i].load + lens[j]) / days[i].room) + (ease ? (j === k - 1 ? NEAR * i : 0) : NEAR * Math.abs(i - j * step) + (n > k && i === n - 1 ? LAST : 0));
  const f = [new Array(n + 1).fill(0)]; const took = [];
  for (let j = 1; j <= k; j++) {
    f.push(new Array(n + 1).fill(Infinity)); took.push(new Array(n + 1).fill(false));
    for (let i = j; i <= n; i++) { const on = f[j - 1][i - 1] + cost(i - 1, j - 1); took[j - 1][i] = on < f[j][i - 1] - 1e-9; f[j][i] = took[j - 1][i] ? on : f[j][i - 1]; }
  }
  const at = []; for (let j = k, i = n; j > 0 && i > 0; i--) if (took[j - 1][i]) { at.unshift(i - 1); j--; }
  return { cost: f[k][n], at };
}

// As many for each as for any other: 17, 17 and 16 of 50.
const evenly = (n, k) => Array.from({ length: k }, (_, i) => Math.floor(n / k) + (i < n % k ? 1 : 0));
// These lengths on their days, with the pages of each. One that is longer than a task can be is more than one of them there.
const put = (on, lens, amts = null) => lens.flatMap((mins, i) => { const cuts = lengths(mins, Math.ceil(mins / WHOLE)); const has = amts && evenly(amts[i], cuts.length); return cuts.map((m, j) => ({ date: on[i].date, mins: m, ...(has ? { amt: has[j] } : {}) })); });
// The parts of `total` minutes and their days: about an hour each, shorter and more of them where the days are full. `pick` are days
// the student chose, and then it is only shared out among them. With `amt` pages or questions to it, each part has its share of them.
export function spread(total, { list, days }, pick = null, amt = 0) {
  const most = amt || Infinity; if (amt) total = Math.min(total, amt * ONE); // no part without a page of its own
  const share = (on, lens) => put(on, lens, amt ? evenly(amt, lens.length) : null);
  const chosen = pick ? list.filter((d) => pick.includes(d.date)).slice(0, most) : []; if (chosen.length) return share(chosen, lengths(total, chosen.length));
  const n = Math.min(days.length, most); const few = Math.min(n, Math.max(1, Math.ceil(total / PART))); const many = Math.max(few, Math.min(n, Math.floor(total / LEAST)));
  let best = null;
  for (let k = few; k <= many && k < few + 12; k++) { const lens = lengths(total, k); const got = choose(lens, days); const cost = got.cost + MORE * (k - few); if (!best || cost < best.cost - 1e-9) best = { cost, lens, at: got.at }; }
  return share(best.at.map((i) => days[i]), best.lens);
}
// The most of it that a day can hold, when `total` minutes are `amt` pages.
export const mostADay = (total, amt) => Math.min(amt, Math.max(1, Math.floor((WHOLE * amt) / total)));
// With no day to hand it in: so much of it each study day, and on the last one what remains. `each` is in minutes, or in what it is
// counted in.
export function paced(total, { days }, each, amt = 0) {
  if (amt) { total = Math.min(total, amt * ONE); each = Math.min(each, mostADay(total, amt)); } const k = Math.min(days.length, total, Math.max(1, Math.ceil((amt || total) / Math.max(1, each))));
  if (!amt) { const lens = lengths(total, k); return put(choose(lens, days, true).at.map((i) => days[i]), lens); }
  const amts = k * each >= amt ? Array.from({ length: k }, (_, i) => Math.min(each, amt - i * each)) : evenly(amt, k);
  const byFives = (by5) => { let done = 0; let was = 0; return amts.map((n) => { done += n; const to = done === amt ? total : Math.round((total * done) / amt / by5) * by5; const mins = to - was; was = to; return mins; }); };
  let lens = byFives(5); if (Math.min(...lens) < 5) lens = byFives(1); lens.forEach((m, i) => { if (m < 1) { lens[lens.indexOf(Math.max(...lens))] -= 1 - m; lens[i] = 1; } }); // no page without a minute
  return put(choose(lens, days, true).at.map((i) => days[i]), lens, amts);
}

// ---- step by step -----------------------------------------------------------------------------------
const OVER = 0.6; // what an hour of it on a day costs, past the first
const MOVE = 0.03; const AWAY = 0.01; // a step that leaves its day, and each day it goes further
// The day of each of `k` things that come one after another: some may share a day, and none comes before the one it follows.
// `cost(i, a, j)` is what those from `a` to before `j` cost on the day `i`; with `every`, no day goes without one.
function inOrder(k, n, cost, every = false) {
  let f = [0, ...new Array(k).fill(Infinity)]; const took = [];
  for (let i = 0; i < n; i++) {
    const row = []; const from = [];
    for (let j = 0; j <= k; j++) {
      let best = every ? Infinity : f[j]; let at = j;
      for (let a = j - 1; a >= 0; a--) if (f[a] < Infinity) { const c = f[a] + cost(i, a, j); if (c < best - 1e-9) { best = c; at = a; } }
      row.push(best); from.push(at);
    }
    f = row; took.push(from);
  }
  const on = new Array(k); for (let i = n - 1, j = k; i >= 0; i--) { const a = took[i][j]; for (let q = a; q < j; q++) on[q] = i; j = a; }
  return on;
}
const sums = (l) => l.reduce((out, n) => { out.push(out[out.length - 1] + n); return out; }, [0]);
const heavy = (d, mins) => fill((d.load + mins) / d.room) + (OVER * Math.max(0, mins - PART)) / PART;
// The sittings of these steps, `few` of them at least where they can be cut so far.
function sittings(rows, few) {
  const bits = rows.flatMap((r, q) => lengths(r.mins, r.mins > SIT ? Math.round(r.mins / PART) : 1).map((mins) => ({ q, mins })));
  while (bits.length < few) { const at = bits.reduce((a, b, i) => (b.mins > bits[a].mins ? i : a), 0); const two = lengths(bits[at].mins, 2); if (two.length < 2) break; bits.splice(at, 1, ...two.map((mins) => ({ ...bits[at], mins }))); }
  return bits;
}
// The steps on their days, in their order and about an hour to a day. Each row is {name, mins, n}, and `ids` are the tasks it already has.
// `pick` are days the student chose: then each of them gets its share.
export function bySteps(rows, { list, days }, due = '', pick = null) {
  const mine = pick ? list.filter((d) => pick.includes(d.date)) : []; const bits = sittings(rows, mine.length); const k = bits.length; const pre = sums(bits.map((b) => b.mins)); const total = pre[k];
  const on = mine.length ? mine.slice(0, k) : days; const n = on.length; const hours = Math.ceil(total / PART); const step = Math.min(APART, (n > hours ? n - 1 : n) / hours);
  const at = mine.length ? inOrder(k, n, (i, a, j) => ((pre[j] - pre[a] - total / n) / PART) ** 2, true)
    : inOrder(k, n, (i, a, j) => MORE + heavy(on[i], pre[j] - pre[a]) + (due ? NEAR * Math.abs(i - Math.floor(pre[a] / PART) * step) + (n > hours && i === n - 1 ? LAST : 0) : j === k ? NEAR * i : 0));
  const out = []; const had = new Map();
  on.forEach((d, i) => rows.forEach((r, q) => {
    const mins = bits.reduce((m, b, x) => (at[x] === i && b.q === q ? m + b.mins : m), 0);
    if (mins) for (const m of lengths(mins, Math.ceil(mins / WHOLE))) { const o = had.get(q) || 0; had.set(q, o + 1); out.push({ date: d.date, mins: m, step: r.name, n: r.n || q + 1, o, ...(r.ids?.[o] ? { id: r.ids[o] } : {}) }); }
  }));
  return out;
}
// The steps of a task that are still open, as its window shows them: one row for all the sittings of a step.
export function rowsOf(job) {
  const m = new Map(); for (const t of [...job.open].sort((a, b) => (a.n || 0) - (b.n || 0) || (a.o || 0) - (b.o || 0))) { const r = m.get(t.n || 0); if (r) { r.mins += t.mins; r.ids.push(t.id); } else m.set(t.n || 0, { key: t.id, name: t.step || 'باقي من قبل', mins: t.mins, n: t.n || 0, ids: [t.id] }); }
  return [...m.values()];
}
// The steps that are over, for these rows: done to the end, or done in part and now taken out.
export function overOf(job, rows) {
  const kept = new Set(rows.filter((r) => r.ids?.length).map((r) => r.n)); const m = new Map(); for (const t of job?.parts || []) if (t.done && t.step && !kept.has(t.n)) m.set(t.n, t.step);
  return [...m].map(([n, name]) => ({ n, name })).sort((a, b) => a.n - b.n);
}
// The numbers of these rows come after theirs.
export const numbered = (rows, job = null) => { const base = Math.max(0, ...overOf(job, rows).map((r) => r.n)); return rows.map((r, i) => ({ ...r, n: base + i + 1 })); };

// ---- its records --------------------------------------------------------------------------------------
const SHARED = ['title', 'subj', 'note', 'due', 'unit', 'start']; // one task to the student, so its parts share its words
const given = (f) => ({ title: M.clean(f.title), subj: f.subj, note: f.note || '', due: f.due, ...(f.unit ? { unit: f.unit, start: f.start || 1 } : {}) });
const same = (t, all) => SHARED.every((k) => t[k] === all[k] || (t.step && (k === 'unit' || k === 'start'))); // a step is counted in nothing
const uncounted = ({ unit, amt, start, nos, ...t }) => t; const stepless = ({ step, n, o, ...t }) => t;
const like = (t, all) => (t.step ? uncounted({ ...t, ...all }) : { ...(all.unit ? t : uncounted(t)), ...all });
// It has a day of its own again, and none to hand it in.
export const plainTask = ({ job, due, ...t }) => uncounted(stepless(t));
// The records of a job. `f` is what its parts share, `first` a task of the student that becomes one. Laid anew, the parts that are
// still open take the new days, and those that are done stay as they are. A step keeps the task it has (`id`), and a new one is new.
export function jobChanges(book, f, parts, { job = '', first = null, now = Date.now() } = {}) {
  const old = M.jobsOf(book).get(job); const open = old ? old.open : first ? [first] : []; const named = new Map(parts.filter((p) => p.id).map((p) => [p.id, p]));
  const free = open.filter((t) => !named.has(t.id)); const stay = old?.steps && parts.some((p) => p.step) ? [] : [...free]; // what may become something else
  const mine = parts.map((p) => (p.id ? open.find((t) => t.id === p.id) : stay.shift())); const ids = mine.map((t, i) => t?.id || M.taskId(now + i));
  const all = { ...given(f), job: job || ids[0] };
  const out = parts.map(({ date, mins, amt, step, n, o, pos }, i) => {
    const t = mine[i] || { kind: 'own', x: 0, done: 0, doneOn: null, at: null }; const on = t.date === date; const base = stepless(on ? t : M.unbound(t)); if (step) delete base.pos; // steps of one day stand by their numbers
    return ['tasks', { ...like(base, all), id: ids[i], date, mins, at: on ? t.at : null, ...(all.unit ? { amt } : step ? { step, n, o, ...(pos === undefined ? {} : { pos }) } : {}) }];
  });
  for (const t of free) if (!ids.includes(t.id)) out.push(['tasks', { ...t, x: 1 }]);
  // What is done of a step that goes on has its new name and number too.
  const now2 = new Map(); for (const t of open) { const p = named.get(t.id); if (p?.step && t.step) now2.set(t.n, { step: p.step, n: p.n }); }
  for (const t of old?.parts || []) if (t.done) { const next = { ...like(t, all), ...(t.step && now2.get(t.n)) }; if (!same(t, all) || next.step !== t.step || next.n !== t.n) out.push(['tasks', next]); }
  return out;
}
// One part as the student edited it. Its name, its subject and its note are those of the others too, and a step's name that of all its
// sittings.
export function partChanges(book, rec) {
  const job = M.jobOf(book, rec); const all = given({ ...rec, unit: job?.unit, start: job?.start }); const other = (t) => !!rec.step && !!t.step && t.n === rec.n && t.step !== rec.step;
  const rest = job?.parts.filter((t) => t.id !== rec.id && (!same(t, all) || other(t))) || [];
  return [['tasks', rec], ...rest.map((t) => ['tasks', { ...like(t, all), ...(other(t) ? { step: rec.step } : {}) }])];
}
// The rest of it goes: it took less than was thought, or is not wanted any more. What was done of it stays.
export const dropRest = (job, but = '') => job.open.filter((t) => t.id !== but).map((t) => ['tasks', { ...t, x: 1 }]);

// ---- by pages or questions --------------------------------------------------------------------------
export const amount = (n, unit) => count(n, UNITS[unit][0], UNITS[unit][1], UNITS[unit][2], UNITS[unit][0]);
const sum = (l, k) => l.reduce((n, t) => n + (t[k] || 0), 0);
const fives = (n) => Math.max(5, Math.round(n / 5) * 5);
// The minutes one of them takes: as in the student's last task that was counted so, or else a fair guess.
export function oneTakes(book, unit) {
  let last = null; for (const j of M.jobsOf(book).values()) if (j.unit === unit && j.amt && (!last || j.id > last.id)) last = j;
  return last ? sum(last.parts.filter((t) => t.amt), 'mins') / last.amt : UNITS[unit][3];
}
export const minutesFor = (amt, one) => Math.min(MOST, amt * ONE, fives(amt * one));
// «يعني 3 دقايق للصفحة»
export const paceWords = (one, unit) => `يعني ${one < 1 ? 'أقل من دقيقة' : `${Math.abs(one - Math.round(one)) > 0.05 ? 'حوالي ' : ''}${count(Math.round(one), 'دقيقة', 'دقيقتين', 'دقايق', 'دقيقة')}`} لل${UNITS[unit][0]}`;

// A part with this many of them: its time goes with them.
const cut = (p, n) => ({ ...p, amt: n, mins: Math.min(WHOLE, fives((p.mins / p.amt) * n)) });

// Numbers are kept as runs, [[1, 15], [41, 45]], and written «1-15,41-45».
const runsOf = (s) => s.split(',').map((r) => r.split('-').map(Number)); const written = (runs) => runs.map((r) => r.join('-')).join(',');
const sizeOf = (runs) => runs.reduce((n, [a, b]) => n + b - a + 1, 0);
const joined = (runs) => [...runs].sort((x, y) => x[0] - y[0]).reduce((l, [a, b]) => { const z = l[l.length - 1]; if (z && a <= z[1] + 1) z[1] = Math.max(z[1], b); else l.push([a, b]); return l; }, []);
const firstOf = (runs, n) => { const out = []; for (const [a, b] of runs) { if (n < 1) break; out.push([a, Math.min(b, a + n - 1)]); n -= b - a + 1; } return out; };
const without = (runs, [c, d]) => runs.flatMap(([a, b]) => (d < a || c > b ? [[a, b]] : [[a, c - 1], [d + 1, b]].filter(([x, y]) => x <= y)));
// The numbers of each part, by its id. What is done keeps its own, and the parts still open share the others in the order of their days.
const numbers = new WeakMap();
export function numbersOf(job) {
  let m = numbers.get(job);
  if (!m) {
    m = new Map(); numbers.set(job, m); let free = job.unit && job.amt ? [[job.start, job.start + job.amt - 1]] : [];
    for (const t of job.parts) if (t.done && t.nos && job.unit) { m.set(t.id, runsOf(t.nos)); for (const r of runsOf(t.nos)) free = without(free, r); }
    for (const t of job.parts) if (!m.has(t.id)) { const own = firstOf(free, t.amt || 0); m.set(t.id, own); for (const r of own) free = without(free, r); }
  }
  return m;
}
const numbersIn = (book, t) => { const job = t.amt ? M.jobOf(book, t) : null; return (job && numbersOf(job).get(t.id)) || []; };
export const numbersWords = ({ unit }, runs) => (unit && runs?.length ? `${UNITS[unit][0]}${NB}${runs.map(([a, b]) => (a === b ? a : `${a} إلى${NB}${b}`)).join(' و')}` : '');
// «صفحة 21 إلى 40», or nothing for what is not counted.
export const itsNumbers = (book, t) => (t.amt ? numbersWords(M.jobOf(book, t) || {}, numbersIn(book, t)) : '');
// What a part that is being ticked keeps of them.
export const keptNumbers = (book, t) => { const own = numbersIn(book, t); return own.length ? { nos: written(own) } : {}; };
// The numbers this part may end at, from its own first to the last of those after it, and the one it ends at now.
const lineOf = (job, t) => { const all = numbersOf(job); const own = all.get(t.id) || []; const last = own.length ? own[own.length - 1][1] : Infinity; const after = job.open.filter((p) => p.id !== t.id && all.get(p.id)?.[0]?.[0] > last); return { own, last, after, line: joined([...own, ...after.flatMap((p) => all.get(p.id))]) }; };
export function endOf(book, t) {
  const job = t?.amt ? M.jobOf(book, t) : null; if (!job) return null; const { own, last, line } = lineOf(job, t);
  return own.length ? { unit: job.unit, from: own[0][0], at: last, most: line[line.length - 1][1], amt: (to) => sizeOf(without(line, [to + 1, Infinity])), mins: (to) => cut(t, sizeOf(without(line, [to + 1, Infinity]))).mins } : null;
}
// The highest number that is done.
export const doneTo = (job) => Math.max(0, ...job.parts.filter((p) => p.done).flatMap((p) => numbersOf(job).get(p.id).map((r) => r[1])));
// This part ends at the number `to` and not where it was planned to. Those after it share what is left, and if there are none, the rest
// gets days of its own after the day `date`, or that same day where no other is left.
export function reach(book, t, to, today, minute, date, now = Date.now()) {
  const job = t.amt ? M.jobOf(book, t) : null; if (!job) return []; const { own, after, line } = lineOf(job, t); const mine = without(line, [to + 1, Infinity]); const amt = sizeOf(mine);
  if (!own.length || !amt || amt === t.amt) return [];
  const rest = sizeOf(line) - amt;
  const out = [['tasks', { ...cut(t, amt), ...(t.done ? { nos: written(mine) } : {}) }]];
  if (after.length) { evenly(rest, after.length).forEach((n, i) => out.push(['tasks', n ? cut(after[i], n) : { ...after[i], x: 1 }])); return out; }
  if (!rest) return out;
  const { list, days } = daysFor(book, job.due, today, minute); const later = (l) => l.filter((d) => d.date > date && (!job.due || d.date < job.due)); const { nos, src, ...blank } = M.unbound(t);
  const span = { list: later(list), days: later(days) }; const mins = minutesFor(rest, t.mins / t.amt);
  const parts = span.days.length ? (job.due ? spread(mins, span, null, rest) : paced(mins, span, t.amt, rest)) : [{ date: date < today ? today : date, mins: cut(t, rest).mins, amt: rest, pos: (t.pos || 0) + 1 }];
  return [...out, ...parts.map((p, i) => ['tasks', { ...blank, ...p, id: M.taskId(now + i), at: null, done: 0, doneOn: null, x: 0 }])];
}
// One part goes, and the pages it had are still to be read: they are shared out among the parts that are open. A step goes with all of its
// sittings that are open.
export function giveUp(book, t) {
  const job = M.jobOf(book, t); if (t.step && !t.done) return job.open.filter((p) => p.id === t.id || (p.step && p.n === t.n)).map((p) => ['tasks', { ...p, x: 1 }]);
  const open = job.open.filter((p) => p.id !== t.id && p.amt); const n = sum(open, 'amt') + (t.amt || 0);
  return [['tasks', { ...t, x: 1 }], ...(t.amt && open.length ? evenly(n, open.length).map((k, i) => ['tasks', cut(open[i], k)]) : [])];
}
// All of it is done: it took less than was thought, so the rest of its parts go. Their numbers are those of this one now. Steps are things
// to do and not time that was left over, so those that were open are done too.
export function finishAll(book, id, today, now = Date.now()) {
  const t = book.tasks[id]; const job = M.jobOf(book, t); if (job.steps) return job.open.map((p) => ['tasks', { ...p, done: now, doneOn: today }]);
  const rest = job.open.filter((p) => p.id !== id); const all = numbersOf(job);
  const more = sum(rest, 'amt') ? { amt: (t.amt || 0) + sum(rest, 'amt'), nos: written(joined([t, ...rest].flatMap((p) => all.get(p.id) || []))) } : t.done ? null : keptNumbers(book, t);
  return [...(more ? [['tasks', { ...t, ...more, done: t.done || now, doneOn: t.done ? t.doneOn : today }]] : []), ...dropRest(job, id)];
}

// ---- as the days pass ------------------------------------------------------------------------------
// Each of `parts` on the best of the days that remain before it is handed in, the one after another.
function refit(book, job, parts, today, minute) {
  const { days, why } = daysFor(book, job.due, today, minute, parts); if (why && parts.every((t) => t.date >= today)) return []; // no better day than the one it has
  const others = new Set(job.open.filter((t) => !parts.includes(t)).map((t) => t.date)); const load = days.map((d) => d.load);
  return parts.map((t) => {
    let best = 0; let least = Infinity;
    days.forEach((d, i) => { const c = fill((load[i] + t.mins) / d.room) + (others.has(d.date) ? (job.due ? 0.5 : 9) : 0) + NEAR * i; if (c < least - 1e-9) { least = c; best = i; } });
    load[best] += t.mins; others.add(days[best].date);
    return ['tasks', { ...M.unbound(t), date: days[best].date, at: null }];
  });
}
// Steps keep their order: each of `parts` takes a good day from now on, and those after it give way only where they have to. What the
// student put on a day stays there as long as it can.
function follow(book, job, parts, today, minute) {
  const { list, days, why } = daysFor(book, job.due, today, minute, job.open); if (why && parts.every((t) => t.date >= today)) return [];
  const all = job.open; const home = all.map((t) => (parts.includes(t) ? '' : t.date)); const open = new Set(days.map((d) => d.date));
  const on = [...new Map([...list, ...days].map((d) => [d.date, d])).values()].filter((d) => open.has(d.date) || home.includes(d.date)); const pre = sums(all.map((t) => t.mins));
  const gone = on.map((d) => sums(all.map((t, q) => (home[q] === d.date ? 0 : 1)))); const far = on.map((d) => sums(all.map((t, q) => (home[q] === d.date ? 0 : MOVE + AWAY * Math.abs(diff(t.date < today ? today : t.date, d.date))))));
  const at = inOrder(all.length, on.length, (i, a, j) => (gone[i][j] === gone[i][a] ? 0 : heavy(on[i], pre[j] - pre[a]) + far[i][j] - far[i][a] + (open.has(on[i].date) ? 0 : 9) + (job.due && on.length > 1 && i === on.length - 1 ? LAST : 0)));
  return all.flatMap((t, q) => (on[at[q]].date === t.date ? [] : [['tasks', { ...M.unbound(t), date: on[at[q]].date, at: null }]]));
}
const inTurn = (a, b) => (a.due || '~').localeCompare(b.due || '~') || a.id.localeCompare(b.id);
function settle(book, today, minute, which) {
  const out = []; let now = book;
  for (const job of [...M.jobsOf(book).values()].filter((j) => (!j.due || j.due >= today) && j.open.some(which)).sort(inTurn)) { const moves = (job.steps ? follow : refit)(now, job, job.open.filter(which), today, minute); out.push(...moves); now = M.withChanges(now, moves); }
  return out;
}
// The parts whose day passed without them: nothing is lost while it is not handed in yet, so they go to the days that remain. The hour
// does not count, so that every device sees the same. Without such a day they go to the end, past the days that have a part already.
export const slideJobs = (book, today) => settle(book, today, 0, (t) => t.date < today);
// The parts on a day that was open in `was` and is closed in `book`: the student took it off.
export function offShut(was, book, today, minute) {
  if (!M.jobsOf(book).size) return [];
  const a = M.plannerPrefs(was); const b = M.plannerPrefs(book);
  return settle(book, today, minute, (t) => t.date >= today && M.isShut(t.date, b) && !M.isShut(t.date, a));
}

// ---- in words -------------------------------------------------------------------------------------
export const dueWords = (due, today) => (!due ? '' : due < today ? 'فات تسليمها' : `تسليمها ${relDay(due, today)}`);
const lastOf = (parts) => parts.reduce((m, p) => (p.date > m ? p.date : m), '');
export const endWords = (parts, today) => `تخلّصها ${relDay(lastOf(parts), today)}`;
const spare = (last, due) => (due && diff(last, due) > 0 ? `قبل تسليمها ${by(daysCount(diff(last, due)))}` : '');
// «20 صفحة كل يوم», for what has more than one day. The last of many may take what remains.
export function eachDay(parts, unit) {
  const on = new Map(); for (const p of parts) on.set(p.date, (on.get(p.date) || 0) + (p.amt || 0)); const many = Math.max(...on.values());
  const all = [...on.values()]; if (all.length > 2 && all[all.length - 1] < many - 1) all.pop(); const few = Math.min(...all);
  return !unit || on.size < 2 || !few ? '' : many - few > 1 ? `من ${few} إلى ${amount(many, unit)} في اليوم` : `${many > few ? 'حوالي ' : ''}${amount(many, unit)} كل يوم`;
}
// «الباقي 34 صفحة على يومين، 17 صفحة كل يوم», of the parts that come after another.
export function restWords(parts, unit, today) {
  const n = sum(parts, 'amt'); if (!n) return 'وما يبقى منها شي'; const days = [...new Set(parts.map((p) => p.date))]; const each = eachDay(parts, unit);
  return `الباقي ${amount(n, unit)} ${days.length > 1 ? `على ${daysCount(days.length)}` : relDay(days[0], today)}${each ? `، ${each}` : ''}`;
}
// What the page is about to do: «أوزّعها لك على يومين، وتخلص قبل تسليمها بيوم.»
export function planWords(parts, due, today, why = '', unit = '') {
  const days = new Set(parts.map((p) => p.date)).size; const last = lastOf(parts); const early = spare(last, due); const each = eachDay(parts, unit);
  if (why === 'due') return 'ما بقي وقت قبلها، فأحطها لك في يوم تسليمها.';
  return `${why === 'rest' ? (due ? 'كل الأيام قبلها راحة. ' : 'كل أيامك راحة. ') : ''}${days > 1 ? `أوزّعها لك على ${daysCount(days)}${each ? `، ${each}` : ''}` : `أحطها لك ${relDay(last, today)}`}${early ? `، وتخلص ${early}` : !due && days > 1 ? `، و${endWords(parts, today)}` : ''}.`;
}
const bare = (job) => M.clean(job.title, 40) || 'مهمة';
export const nameOf = (job) => `«${bare(job)}»`;
// What is handed in on one day, and how far one of them is by then.
export const handIn = (jobs) => `تسليم ${jobs.slice(0, 3).map(bare).join(' و')}${jobs.length > 3 ? ` و${jobs.length - 3} غيرها` : ''}`;
export const allDone = (jobs) => jobs.every((j) => !j.open.length);
export const markOf = (jobs) => (allDone(jobs) ? 'clipboard-check' : 'clipboard-list');
export const farWords = (job) => (!job.open.length ? 'خلّصتها' : `باقي منها ${job.rest ? `${amount(job.rest, job.unit)}، ` : job.open.length > 1 ? `${leftCount(job)}، ` : ''}${duration(job.left)}`);
// What is said when a part of it is done: what is left of it and which step is next, or how long before its day it was finished.
export const leftWords = (job, today) => `باقي منها ${job.rest ? amount(job.rest, job.unit) : leftCount(job)}، ${duration(job.left)}. ${job.steps && job.open[0].step ? `الجاية ${relDay(job.open[0].date, today)}: ${M.clean(job.open[0].step, 40)}` : dueWords(job.due, today) || endWords(job.open, today)}`;
export const doneWords = (job, today) => `خلّصت ${nameOf(job)}${job.due > today ? ` ${spare(today, job.due)}` : ''}. كفو!`;
