// A task with the day it is handed in: «واجب الإحصاء، تسليمه الخميس، ساعتين». Its work stands on the days before that one, in parts,
// and each part is a task of its own, so whatever holds for a task holds for it. `job` is what the parts share (the id of the first of
// them) and `due` the day. To the planner they are the student's own tasks: the lectures go around them. No page code here.
// It may be counted in pages or questions: «قراءة 60 صفحة تسليمها الخميس». Then each part holds `amt` of them, and the numbers it covers
// follow from what is done and from the days: whoever misses a day goes on from where he stopped.
import { by, count, daysCount, diff, duration, relDay } from './dates.js';
import * as M from './model.js';

const { UNITS } = M; const NB = '\u00a0'; // «صفحة 20» stays on one line
export const MOST = 1800; // minutes: the longest there is
const PART = 60; // minutes of one part, where the days have room for it
const LEAST = 25; // and no part is made shorter than this to spare a day
const APART = 3; // days between one part and the next, at most: who waits longer has to begin again
const AHEAD = 120; // days: nothing is laid further away than this
const REST = 120; // minutes of work a rest day takes, when there is no other day before it
const WHOLE = 600; // minutes: as long as one task can be
const SOON = 15; // with fewer minutes than this before the student sleeps, today is over
export const ONE = 300; // minutes: as long as one page or question can take

export const partsCount = (n) => count(n, 'جزء', 'جزئين', 'أجزاء', 'جزء');

// The days before it is handed in, each with what stands on it without the tasks `not`: `list` is all of them, `days` those the page
// chooses from. They are study days; whoever has none of those is given rest days ('rest'), and if no time is left before it, the day
// itself ('due').
export function daysFor(book, due, today, minute, not = []) {
  const base = not.length ? M.withChanges(book, not.map((t) => ['tasks', { ...t, x: 1 }])) : book; const later = due > today;
  const n = Math.min(AHEAD, Math.max(1, diff(today, due)));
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
// first day on, and the last one stays free where it can: whoever misses a part still has a day for it.
function choose(lens, days) {
  const k = lens.length; const n = days.length; const step = Math.min(APART, (n > k ? n - 1 : n) / k);
  const cost = (i, j) => fill((days[i].load + lens[j]) / days[i].room) + NEAR * Math.abs(i - j * step) + (n > k && i === n - 1 ? LAST : 0);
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
// The parts of `total` minutes and their days: about an hour each, shorter and more of them where the days are full. `pick` are days
// the student chose, and then it is only shared out among them. With `amt` pages or questions to it, each part has its share of them.
export function spread(total, { list, days }, pick = null, amt = 0) {
  const most = amt || Infinity; if (amt) total = Math.min(total, amt * ONE); // no part without a page of its own
  const put = (on, lens) => { const parts = lens.flatMap((mins, i) => lengths(mins, Math.ceil(mins / WHOLE)).map((m) => ({ date: on[i].date, mins: m }))); return amt ? evenly(amt, parts.length).map((k, i) => ({ ...parts[i], amt: k })) : parts; };
  const chosen = pick ? list.filter((d) => pick.includes(d.date)).slice(0, most) : []; if (chosen.length) return put(chosen, lengths(total, chosen.length));
  const n = Math.min(days.length, most); const few = Math.min(n, Math.max(1, Math.ceil(total / PART))); const many = Math.max(few, Math.min(n, Math.floor(total / LEAST)));
  let best = null;
  for (let k = few; k <= many && k < few + 12; k++) { const lens = lengths(total, k); const got = choose(lens, days); const cost = got.cost + MORE * (k - few); if (!best || cost < best.cost - 1e-9) best = { cost, lens, at: got.at }; }
  return put(best.at.map((i) => days[i]), best.lens);
}

const SHARED = ['title', 'subj', 'note', 'due', 'unit', 'start']; // one task to the student, so its parts share its words
const given = (f) => ({ title: M.clean(f.title), subj: f.subj, note: f.note || '', due: f.due, ...(f.unit ? { unit: f.unit, start: f.start || 1 } : {}) });
const same = (t, all) => SHARED.every((k) => t[k] === all[k]);
const uncounted = ({ unit, amt, start, nos, ...t }) => t;
const like = (t, all) => ({ ...(all.unit ? t : uncounted(t)), ...all });
// It has a day of its own again, and none to hand it in.
export const plainTask = ({ job, due, ...t }) => uncounted(t);
// The records of a job. `f` is what its parts share, `first` a task of the student that becomes one. Laid anew, the parts that are
// still open take the new days, and those that are done stay as they are.
export function jobChanges(book, f, parts, { job = '', first = null, now = Date.now() } = {}) {
  const old = M.jobsOf(book).get(job); const open = old ? old.open : first ? [first] : []; const ids = parts.map((p, i) => open[i]?.id || M.taskId(now + i));
  const all = { ...given(f), job: job || ids[0] };
  const out = parts.map((p, i) => { const t = open[i] || { kind: 'own', x: 0, done: 0, doneOn: null, at: null }; return ['tasks', { ...like(t.date === p.date ? t : M.unbound(t), all), id: ids[i], date: p.date, mins: p.mins, at: t.date === p.date ? t.at : null, ...(all.unit ? { amt: p.amt } : {}) }]; });
  for (const t of open.slice(parts.length)) out.push(['tasks', { ...t, x: 1 }]);
  for (const t of old?.parts || []) if (t.done && !same(t, all)) out.push(['tasks', like(t, all)]);
  return out;
}
// One part as the student edited it. Its name, its subject and its note are those of the others too.
export function partChanges(book, rec) {
  const all = given(rec); const rest = M.jobOf(book, rec)?.parts.filter((t) => t.id !== rec.id && !same(t, all)) || [];
  return [['tasks', rec], ...rest.map((t) => ['tasks', like(t, all)])];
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
  const { list, days } = daysFor(book, job.due, today, minute); const later = (l) => l.filter((d) => d.date > date && d.date < job.due); const { nos, src, ...blank } = M.unbound(t);
  const parts = later(days).length ? spread(minutesFor(rest, t.mins / t.amt), { list: later(list), days: later(days) }, null, rest) : [{ date: date < today ? today : date, mins: cut(t, rest).mins, amt: rest, pos: (t.pos || 0) + 1 }];
  return [...out, ...parts.map((p, i) => ['tasks', { ...blank, ...p, id: M.taskId(now + i), at: null, done: 0, doneOn: null, x: 0 }])];
}
// One part goes, and the pages it had are still to be read: they are shared out among the parts that are open.
export function giveUp(book, t) {
  const job = M.jobOf(book, t); const open = job.open.filter((p) => p.id !== t.id && p.amt); const n = sum(open, 'amt') + (t.amt || 0);
  return [['tasks', { ...t, x: 1 }], ...(t.amt && open.length ? evenly(n, open.length).map((k, i) => ['tasks', cut(open[i], k)]) : [])];
}
// All of it is done: it took less than was thought, so the rest of its parts go. Their numbers are those of this one now.
export function finishAll(book, id, today, now = Date.now()) {
  const t = book.tasks[id]; const job = M.jobOf(book, t); const rest = job.open.filter((p) => p.id !== id); const all = numbersOf(job);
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
    days.forEach((d, i) => { const c = fill((load[i] + t.mins) / d.room) + (others.has(d.date) ? 0.5 : 0) + NEAR * i; if (c < least - 1e-9) { least = c; best = i; } });
    load[best] += t.mins; others.add(days[best].date);
    return ['tasks', { ...M.unbound(t), date: days[best].date, at: null }];
  });
}
const inTurn = (a, b) => a.due.localeCompare(b.due) || a.id.localeCompare(b.id);
function settle(book, today, minute, which) {
  const out = []; let now = book;
  for (const job of [...M.jobsOf(book).values()].filter((j) => j.due >= today && j.open.some(which)).sort(inTurn)) { const moves = refit(now, job, job.open.filter(which), today, minute); out.push(...moves); now = M.withChanges(now, moves); }
  return out;
}
// The parts whose day passed without them: nothing is lost while it is not handed in yet, so they go to the days that remain. The hour
// does not count, so that every device sees the same.
export const slideJobs = (book, today) => settle(book, today, 0, (t) => t.date < today);
// The parts on a day that was open in `was` and is closed in `book`: the student took it off.
export function offShut(was, book, today, minute) {
  if (!M.jobsOf(book).size) return [];
  const a = M.plannerPrefs(was); const b = M.plannerPrefs(book);
  return settle(book, today, minute, (t) => t.date >= today && M.isShut(t.date, b) && !M.isShut(t.date, a));
}

// ---- in words -------------------------------------------------------------------------------------
export const dueWords = (due, today) => (due < today ? 'فات تسليمها' : `تسليمها ${relDay(due, today)}`);
const lastOf = (parts) => parts.reduce((m, p) => (p.date > m ? p.date : m), '');
const spare = (last, due) => (diff(last, due) > 0 ? `قبل تسليمها ${by(daysCount(diff(last, due)))}` : '');
// «20 صفحة كل يوم», for what has more than one day.
export function eachDay(parts, unit) {
  const on = new Map(); for (const p of parts) on.set(p.date, (on.get(p.date) || 0) + (p.amt || 0)); const few = Math.min(...on.values()); const many = Math.max(...on.values());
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
  return `${why === 'rest' ? 'كل الأيام قبلها راحة. ' : ''}${days > 1 ? `أوزّعها لك على ${daysCount(days)}${each ? `، ${each}` : ''}` : `أحطها لك ${relDay(last, today)}`}${early ? `، وتخلص ${early}` : ''}.`;
}
const bare = (job) => M.clean(job.title, 40) || 'مهمة';
export const nameOf = (job) => `«${bare(job)}»`;
// What is handed in on one day, and how far one of them is by then.
export const handIn = (jobs) => `تسليم ${jobs.slice(0, 3).map(bare).join(' و')}${jobs.length > 3 ? ` و${jobs.length - 3} غيرها` : ''}`;
export const allDone = (jobs) => jobs.every((j) => !j.open.length);
export const markOf = (jobs) => (allDone(jobs) ? 'clipboard-check' : 'clipboard-list');
export const farWords = (job) => (!job.open.length ? 'خلّصتها' : `باقي منها ${job.rest ? `${amount(job.rest, job.unit)}، ` : job.open.length > 1 ? `${partsCount(job.open.length)}، ` : ''}${duration(job.left)}`);
// What is said when a part of it is done: what is left of it, or how long before its day it was finished.
export const leftWords = (job, today) => `باقي منها ${job.rest ? amount(job.rest, job.unit) : partsCount(job.open.length)}، ${duration(job.left)}. ${dueWords(job.due, today)}`;
export const doneWords = (job, today) => `خلّصت ${nameOf(job)}${job.due > today ? ` ${spare(today, job.due)}` : ''}. كفو!`;
