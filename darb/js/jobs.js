// A task with the day it is handed in: «واجب الإحصاء، تسليمه الخميس، ساعتين». Its work stands on the days before that one, in parts,
// and each part is a task of its own, so whatever holds for a task holds for it. `job` is what the parts share (the id of the first of
// them) and `due` the day. To the planner they are the student's own tasks: the lectures go around them. No page code here.
import { by, count, daysCount, diff, duration, relDay } from './dates.js';
import * as M from './model.js';

export const MOST = 1800; // minutes: the longest there is
const PART = 60; // minutes of one part, where the days have room for it
const LEAST = 25; // and no part is made shorter than this to spare a day
const APART = 3; // days between one part and the next, at most: who waits longer has to begin again
const AHEAD = 120; // days: nothing is laid further away than this
const REST = 120; // minutes of work a rest day takes, when there is no other day before it
const WHOLE = 600; // minutes: as long as one task can be
const SOON = 15; // with fewer minutes than this before the student sleeps, today is over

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

// The parts of `total` minutes and their days: about an hour each, shorter and more of them where the days are full. `pick` are days
// the student chose, and then it is only shared out among them.
export function spread(total, { list, days }, pick = null) {
  const put = (on, lens) => lens.flatMap((mins, i) => lengths(mins, Math.ceil(mins / WHOLE)).map((m) => ({ date: on[i].date, mins: m })));
  const chosen = pick ? list.filter((d) => pick.includes(d.date)) : []; if (chosen.length) return put(chosen, lengths(total, chosen.length));
  const n = days.length; const few = Math.min(n, Math.max(1, Math.ceil(total / PART))); const many = Math.max(few, Math.min(n, Math.floor(total / LEAST)));
  let best = null;
  for (let k = few; k <= many && k < few + 12; k++) { const lens = lengths(total, k); const got = choose(lens, days); const cost = got.cost + MORE * (k - few); if (!best || cost < best.cost - 1e-9) best = { cost, lens, at: got.at }; }
  return put(best.at.map((i) => days[i]), best.lens);
}

const SHARED = ['title', 'subj', 'note', 'due']; // one task to the student, so its parts share its words
const given = (f) => ({ title: M.clean(f.title), subj: f.subj, note: f.note || '', due: f.due });
const same = (t, all) => SHARED.every((k) => t[k] === all[k]);
// The records of a job. `f` is what its parts share, `first` a task of the student that becomes one. Laid anew, the parts that are
// still open take the new days, and those that are done stay as they are.
export function jobChanges(book, f, parts, { job = '', first = null, now = Date.now() } = {}) {
  const old = M.jobsOf(book).get(job); const open = old ? old.open : first ? [first] : []; const ids = parts.map((p, i) => open[i]?.id || M.taskId(now + i));
  const all = { ...given(f), job: job || ids[0] };
  const out = parts.map((p, i) => { const t = open[i] || { kind: 'own', x: 0, done: 0, doneOn: null, at: null }; return ['tasks', { ...(t.date === p.date ? t : M.unbound(t)), ...all, id: ids[i], date: p.date, mins: p.mins, at: t.date === p.date ? t.at : null }]; });
  for (const t of open.slice(parts.length)) out.push(['tasks', { ...t, x: 1 }]);
  for (const t of old?.parts || []) if (t.done && !same(t, all)) out.push(['tasks', { ...t, ...all }]);
  return out;
}
// One part as the student edited it. Its name, its subject and its note are those of the others too.
export function partChanges(book, rec) {
  const all = given(rec); const rest = M.jobOf(book, rec)?.parts.filter((t) => t.id !== rec.id && !same(t, all)) || [];
  return [['tasks', rec], ...rest.map((t) => ['tasks', { ...t, ...all }])];
}
// The rest of it goes: it took less than was thought, or is not wanted any more. What was done of it stays.
export const dropRest = (job, but = '') => job.open.filter((t) => t.id !== but).map((t) => ['tasks', { ...t, x: 1 }]);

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
// What the page is about to do: «أوزّعها لك على يومين، وتخلص قبل تسليمها بيوم.»
export function planWords(parts, due, today, why = '') {
  const days = new Set(parts.map((p) => p.date)).size; const last = lastOf(parts); const early = spare(last, due);
  if (why === 'due') return 'ما بقي وقت قبلها، فأحطها لك في يوم تسليمها.';
  return `${why === 'rest' ? 'كل الأيام قبلها راحة. ' : ''}${days > 1 ? `أوزّعها لك على ${daysCount(days)}` : `أحطها لك ${relDay(last, today)}`}${early ? `، وتخلص ${early}` : ''}.`;
}
const bare = (job) => M.clean(job.title, 40) || 'مهمة';
export const nameOf = (job) => `«${bare(job)}»`;
// What is handed in on one day, and how far one of them is by then.
export const handIn = (jobs) => `تسليم ${jobs.slice(0, 3).map(bare).join(' و')}${jobs.length > 3 ? ` و${jobs.length - 3} غيرها` : ''}`;
export const allDone = (jobs) => jobs.every((j) => !j.open.length);
export const markOf = (jobs) => (allDone(jobs) ? 'clipboard-check' : 'clipboard-list');
export const farWords = (job) => (!job.open.length ? 'خلّصتها' : `باقي منها ${job.open.length > 1 ? `${partsCount(job.open.length)}، ` : ''}${duration(job.left)}`);
// What is said when a part of it is done: what is left of it, or how long before its day it was finished.
export const leftWords = (job, today) => `باقي منها ${partsCount(job.open.length)}، ${duration(job.left)}. ${dueWords(job.due, today)}`;
export const doneWords = (job, today) => `خلّصت ${nameOf(job)}${job.due > today ? ` ${spare(today, job.due)}` : ''}. كفو!`;
