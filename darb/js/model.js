// The student's book: plain records, each with `u` (when it last changed) and `x: 1` once removed.
// Two copies of a book can always be merged: the newer record wins. No conflict question is needed.
import { add, diff, dow, iso, num, range, valid, minuteOfDay } from './dates.js';
import { makePlan, capacityOf, DEFAULTS, PACE, PACES } from './planner.js';
import { CITIES } from './prayers.js';
import { FASTS, hoursOn, usualHours } from './ramadan.js';

export const KINDS = ['subjects', 'tasks', 'sessions', 'cards', 'skips', 'files', 'classes', 'missed'];
export const TONES = 8;
// The light on the farm: as it is outside, or always one.
export const SCENES = ['auto', 'day', 'dusk', 'night'];
// «كيف هي معك؟» after a lecture: so many in a row without an answer, and the page asks no more.
export const HUSH = 4;
export const PREFS = {
  name: 'سعد', focus: 25, short: 5, long: 15, goal: 120, tree: 0, chime: true, autoBreak: false,
  cap: [...DEFAULTS.cap], off: [], examDay: 0.5, pace: 'light', split: 90, spaced: true,
  buffer: 1, final: 60, dayStart: 17 * 60, dayEnd: 23 * 60 + 30, pause: 10, times: false, ring: true,
  mode: 'auto', scene: 'auto', autoCatch: false, newDay: 240, city: '', paper: false, motion: true, absent: 25, weeks: 15, hush: 0,
  fast: '', fastCap: 0, // when the student studies in Ramadan, and for how long a day; 0 = as long as usual
  u: 0,
};
export const emptyBook = () => ({
  v: 1, prefs: { ...PREFS, cap: [...PREFS.cap], off: [] }, timer: null,
  subjects: {}, tasks: {}, sessions: {}, cards: {}, skips: {}, files: {}, classes: {}, missed: {},
});
export const uid = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID().slice(0, 13) : Math.random().toString(36).slice(2, 12) + Date.now().toString(36));
// A task of the student: the ids sort by time, so the tasks of a day stand as they were added.
export const taskId = (now = Date.now()) => `t${now.toString(36)}${uid()}`;

const cacheOf = new WeakMap();
// Live records of one kind, remembered per book object.
export function live(map) {
  let list = cacheOf.get(map);
  if (!list) { list = Object.values(map).filter((r) => !r.x); cacheOf.set(map, list); }
  return list;
}
// Two ways of writing one name.
const plainName = (s) => clean(s, 80).toLowerCase().replace(/[\u064b-\u0652\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
export const sameName = (a, b) => !!plainName(a) && plainName(a) === plainName(b);
export const byExam = (a, b) => (a.exam || '9').localeCompare(b.exam || '9') || a.name.localeCompare(b.name, 'ar');
export const tasksOf = (book) => live(book.tasks);
export const subjectsOf = (book) => live(book.subjects).filter((s) => !s.gone).sort(byExam);
export const skipsOf = (book) => live(book.skips).map((s) => s.id);
export const isPlan = (t) => t.kind !== 'own';
// An exam date is the student's to give or to leave out. Without one, a subject's lectures go at their own pace and
// none of them is ever late: one that was not done moves on, and the ones after it move with it.
export const isFree = (s) => !!s && !s.x && !s.gone && !s.exam;
// How they go: `rate` lectures in two study days, or evenly until the day `by`, for whoever says «these are for this week». Once that
// day is over, what is left goes at the pace.
export const paceOf = (s, today) => ({ id: s.id, rate: s.rate || PACE, by: s.by >= today ? s.by : '' });
export const byWeek = (s) => isFree(s) && !!s.by;
export const inFree = (book, t) => t.kind === 'lec' && isFree(book.subjects[t.subj]);

const kindRank = { own: 0, lec: 1, rev: 2, fin: 3 }; const ofJob = (t) => (t.kind === 'own' ? t.job || t.id : ''); // the steps of one task stand together
export const taskOrder = (a, b) => a.date.localeCompare(b.date) || (a.at ?? 1441) - (b.at ?? 1441)
  || (a.pos ?? 0) - (b.pos ?? 0) || kindRank[a.kind] - kindRank[b.kind] || String(a.subj).localeCompare(String(b.subj)) || ofJob(a).localeCompare(ofJob(b)) || (a.n ?? 0) - (b.n ?? 0) || (a.o ?? 0) - (b.o ?? 0)
  || a.id.localeCompare(b.id);
// Finished work belongs to the day it was finished, whatever day it was planned for.
export const dayOf = (t) => (t.done ? t.doneOn || t.date : t.date);
// The days of this week, from Sunday, that are finished: something was done on them and nothing is left, or the day of rest has come and
// nothing stands on it. No answer while the book is empty.
export function weekDone(book, today) {
  const list = tasksOf(book); const studied = new Set(live(book.sessions).map((s) => s.date)); if (!list.length && !studied.size) return null;
  const prefs = plannerPrefs(book); const open = (d) => d > today || capacityOf(d, prefs) > 0;
  return range(add(today, -dow(today)), 7).map((d) => { const mine = list.filter((t) => dayOf(t) === d); return mine.every((t) => t.done) && (mine.length > 0 || studied.has(d) || !open(d)); });
}
export const tasksOn = (book, date) => tasksOf(book).filter((t) => dayOf(t) === date).sort(taskOrder);

// ---- a task and the day it is handed in ------------------------------------------------------------
// Its parts are the student's own tasks that share a `job`: see js/jobs.js. Those that are done come first, in the order they were done.
// It may be counted: in pages, slides, questions, problems or exercises (one, two, 3 to 10; and the minutes one takes, as a first guess).
export const UNITS = { p: ['صفحة', 'صفحتين', 'صفحات', 3], s: ['سلايد', 'سلايدين', 'سلايدات', 2], q: ['سؤال', 'سؤالين', 'أسئلة', 4], m: ['مسألة', 'مسألتين', 'مسائل', 8], e: ['تمرين', 'تمرينين', 'تمارين', 8] };
const jobCache = new WeakMap();
const partOrder = (a, b) => !!b.done - !!a.done || (a.done ? a.done - b.done : 0) || taskOrder(a, b);
export function jobsOf(book) {
  let m = jobCache.get(book.tasks);
  if (!m) {
    m = new Map(); const all = new Map();
    for (const t of tasksOf(book)) if (t.job) (all.get(t.job) || all.set(t.job, []).get(t.job)).push(t);
    for (const [id, parts] of all) {
      parts.sort(partOrder); const open = parts.filter((t) => !t.done);
      const now = open.length ? open : parts; const last = (l) => l.reduce((a, t) => ((t.u || 0) > (a.u || 0) ? t : a)); const { title, subj, due, note } = last(now); // the last word on it
      // A part of another kind may stand among them: one that was done before the rest was laid another way, and is open again.
      const counted = now.filter((t) => t.amt); const { unit, start } = counted.length ? last(counted) : { unit: '', start: 1 };
      const sum = (l, k) => l.reduce((n, t) => n + (t[k] || 0), 0);
      m.set(id, { id, title, subj, due, note, parts, open, left: sum(open, 'mins'), unit, start, amt: unit ? sum(parts, 'amt') : 0, rest: sum(open, 'amt'), // `amt` pages in all, and `rest` of them still to do
        steps: !unit && now.some((t) => t.step) ? [...new Set(parts.filter((t) => t.step).map((t) => t.n))].sort((a, b) => a - b) : null }); // the numbers of its steps, if it has them
    }
    jobCache.set(book.tasks, m);
  }
  return m;
}
export const jobOf = (book, t) => (t?.job ? jobsOf(book).get(t.job) || null : null);
export const dueOf = (book, t) => jobOf(book, t)?.due || '';
// Those still to be finished that are handed in on this day.
export const dueOn = (book, date) => [...jobsOf(book).values()].filter((j) => j.open.length && j.due === date);

// ---- lecture files ------------------------------------------------------------------------------
// A record only points at a file in the student's account: `of` is the lecture's key, or a task's id.
export const fileKey = (t) => (t.kind === 'lec' ? (t.lec || t.id).split('*')[0] : t.job || t.id);
const shelves = new WeakMap();
export function filesOf(book, key) {
  let m = shelves.get(book.files);
  if (!m) {
    m = new Map();
    for (const f of live(book.files)) (m.get(f.of) || m.set(f.of, []).get(f.of)).push(f);
    for (const l of m.values()) l.sort((a, b) => a.made - b.made || a.name.localeCompare(b.name, 'ar', { numeric: true }));
    shelves.set(book.files, m);
  }
  return m.get(key) || [];
}
// A short review opens the files of the lectures it goes back to.
export function filesFor(book, t) {
  if (!t) return [];
  const keys = t.kind === 'rev' ? (t.refs || []).map((r) => r.lec.split('*')[0]) : t.src ? [t.id, t.src] : [fileKey(t)];
  return keys.flatMap((k) => filesOf(book, k));
}
// Files whose lecture or task is gone. They stay until the student says so, because a deletion can be taken back.
export function lostFiles(book) {
  const keys = new Set(tasksOf(book).map(fileKey));
  return live(book.files).filter((f) => !keys.has(f.of));
}

// ---- the student's classes -------------------------------------------------------------------------
// «دوامي»: the same hours every week. Those of one weekday, in order.
export const classesOf = (book, d) => live(book.classes).filter((c) => c.days.includes(d)).sort((a, b) => a.from - b.from || a.to - b.to || a.name.localeCompare(b.name, 'ar'));
// The minutes between `a` and `b` that classes take; two at once count once.
export function inClass(list, a, b) {
  let m = 0; let at = a;
  for (const c of [...list].sort((x, y) => x.from - y.from)) { const from = Math.max(c.from, at); const to = Math.min(c.to, b); if (to > from) { m += to - from; at = to; } }
  return m;
}
// What is left of a day at this minute, before the student sleeps.
export const leftOn = (book, date, minute) => { const [, end] = hoursOn(book.prefs, date); return Math.max(0, end - minute - inClass(classesOf(book, dow(date)), minute, end)); };
// No weekday has more time for study than its classes leave between the hours the student studies.
const capsOf = (book, caps, [from, to]) => (live(book.classes).length ? caps.map((c, d) => Math.max(0, Math.min(c, to - from - inClass(classesOf(book, d), from, to)))) : caps);
// The same for the days of Ramadan, as soon as the student wants them to be others.
const fastCaps = (book) => { const p = book.prefs; return !p.fast || (p.fast === 'same' && !p.fastCap) ? null : capsOf(book, p.cap.map((c) => p.fastCap || c), usualHours(p)); };

export const isShut = (date, prefs) => capacityOf(date, prefs) === 0; // by plannerPrefs
export function plannerPrefs(book) {
  const p = book.prefs;
  return { cap: capsOf(book, p.cap, [p.dayStart, p.dayEnd]), fast: fastCaps(book), off: p.off, except: skipsOf(book), examDay: p.examDay, pace: p.pace, split: p.split, spaced: p.spaced };
}

// A subject has one exam after another. What was finished, or left, by its last exam is behind the student.
export const behind = (book, t) => {
  const s = t.kind === 'own' ? null : book.subjects[t.subj];
  if (!s?.since) return false;
  const day = t.done ? t.doneOn || t.date : t.date;
  // On the day of that exam itself, only what was finished before the next one was set.
  return day < s.since || (day === s.since && !!t.done && t.done <= (s.setAt || Infinity));
};

// A lecture given on the day of the exam or after it is not for that exam. It is studied as it comes, and
// belongs to the next one. The planner knows these as a subject of their own, with a soft end a week later.
export const beyond = (s, t) => t.kind === 'lec' && !!t.from && !!s?.exam && t.from >= s.exam;
const NEXT = '+';
export const real = (id) => (id.endsWith(NEXT) ? id.slice(0, -1) : id);

// Undone work whose day has passed. Missed reviews are not chased (the next plan makes them again), nor
// is anything of a subject whose exam is over. Of a task with a day to hand it in, nothing is late before that day, and of one at ease never.
// A task that repeats is let go once a newer time of it has come: five missed days are not five tasks today.
const latest = (book, today) => { const m = new Map(); for (const t of tasksOf(book)) if (t.rep && t.date <= today && !(m.get(t.rep) > t.date)) m.set(t.rep, t.date); return m; };
export const overdue = (book, today, last = latest(book, today)) => tasksOf(book).filter((t) => {
  if (t.done || t.date >= today || t.kind === 'rev' || t.kind === 'fin' || (t.job && (dueOf(book, t) || '~') >= today) || inFree(book, t) || behind(book, t) || (t.rep && t.date < last.get(t.rep))) return false;
  const s = book.subjects[t.subj];
  return !(t.kind === 'lec' && s && s.exam && s.exam <= today && !beyond(s, t));
}).sort(taskOrder);

// Everything the planner needs, read from the book.
export function plannerInput(book, today, minute = minuteOfDay()) {
  const p = book.prefs;
  const subjects = subjectsOf(book).filter((s) => valid(s.exam)).map((s) => ({ id: s.id, exam: s.exam, buffer: s.buffer ?? p.buffer, final: p.buffer ? (s.final ?? p.final) : 0 }));
  const open = new Map(subjects.filter((s) => s.exam > today).map((s) => [s.id, s]));
  const free = subjectsOf(book).filter(isFree).map((s) => paceOf(s, today)); const loose = new Set(free.map((s) => s.id));
  const units = []; const fixed = {}; const did = { [today]: 0 }; const learned = new Map(); const reviewed = new Set();
  const waiting = new Set(); const gone = []; const after = new Map(); const mine = new Map(subjects.map((s) => [s.id, s]));
  for (const t of tasksOf(book)) {
    const next = !t.done && beyond(mine.get(t.subj), t);
    if (t.kind === 'lec' && !t.done && (next || open.has(t.subj) || loose.has(t.subj))) {
      if (behind(book, t)) continue;
      units.push({ id: t.id, lec: t.lec || t.id, subj: next ? t.subj + NEXT : t.subj, n: t.n, o: t.o || 0, t: t.t, mins: t.mins, from: t.from, day: t.date, again: t.again, level: t.lv, said: t.lvOn });
      waiting.add(t.lec || t.id);
      if (next) after.set(t.subj, [after.get(t.subj) || today, t.from].sort()[1]);
    } else if (t.done) {
      if (t.doneOn === today) did[today] += t.mins;
      if (t.kind === 'lec' && !t.again && !behind(book, t)) {
        const key = t.lec || t.id; const old = learned.get(key);
        learned.set(key, { lec: key, subj: t.subj, date: old && old.date > t.doneOn ? old.date : t.doneOn, mins: t.t || t.mins, level: t.lv, said: t.lvOn });
      }
      if (t.kind === 'rev') for (const r of t.refs || []) { if (r.stage < 2) reviewed.add(`${r.lec}:${r.stage}`); else gone.push([r, t.doneOn]); }
    } else if (t.kind === 'own' && t.date >= today) fixed[t.date] = (fixed[t.date] || 0) + t.mins;
  }
  for (const key of waiting) learned.delete(key);
  // Those of a hard lecture count from the last time the student called it hard.
  for (const [r, day] of gone) if (day > (learned.get(r.lec)?.said || '')) reviewed.add(`${r.lec}:${r.stage}`);
  const finished = new Set(tasksOf(book).filter((t) => t.kind === 'fin' && t.done && !behind(book, t)).map((t) => t.subj));
  for (const s of subjects) if (finished.has(s.id)) s.final = 0;
  for (const [id, last] of after) subjects.push({ id: id + NEXT, exam: add(last, 8), buffer: 0, final: 0, soft: true });
  return {
    today, subjects, free, units, fixed, did, learned: [...learned.values()], reviewed,
    left: leftOn(book, today, minute), prefs: plannerPrefs(book),
  };
}

// A task that has a day of its own again: it no longer counts as taken before its day.
export const unbound = ({ was, ...t }) => t;
// Turn a plan into record changes: moved lectures, new parts, fresh reviews.
export function planChanges(book, plan, today, only = null) {
  const out = []; // [kind, record]
  const seen = new Set();
  const subjects = book.subjects;
  const inPlan = (id) => !only || only.has(id);
  for (const it of plan.items) {
    seen.add(it.id);
    const old = book.tasks[it.id];
    const next = { date: it.date, mins: it.mins, o: it.o || 0, t: it.t || null };
    if (old && !old.x) {
      if (old.date !== next.date) out.push(['tasks', { ...unbound(old), ...next, at: null }]);
      else if (old.mins !== next.mins || (old.o || 0) !== next.o || (old.t || null) !== next.t) out.push(['tasks', { ...old, ...next }]);
    } else {
      const base = unbound(tasksOf(book).find((t) => (t.lec || t.id) === it.lec) || {});
      out.push(['tasks', { ...base, x: 0, done: 0, doneOn: null, note: '', at: null, id: it.id, kind: 'lec', lec: it.lec, subj: real(it.subj), n: it.n, title: base.title || '', from: it.from || null, ...next }]);
    }
  }
  const planned = new Set(plan.items.map((i) => real(i.subj)));
  for (const t of tasksOf(book)) {
    if (t.done || !inPlan(t.subj)) continue;
    // A part that was joined back to its lecture disappears.
    if (t.kind === 'lec' && planned.has(t.subj) && !seen.has(t.id) && t.o > 0 && !plan.unplaced.some((u) => u.id === t.id)) out.push(['tasks', { ...t, x: 1 }]);
    if (t.kind === 'rev' || t.kind === 'fin') out.push(['tasks', { ...t, x: 1 }]);
  }
  // One that found no day waits on the day it is given.
  for (const u of plan.unplaced) { const t = book.tasks[u.id]; if (t && !t.x && !t.done && t.from && t.date < t.from) out.push(['tasks', { ...t, date: t.from, at: null }]); }
  const put = (rec) => {
    let id = rec.id;
    while (book.tasks[id]?.done && !book.tasks[id].x) id += '+';
    const at = out.findIndex(([, r]) => r.id === id);
    if (at >= 0) out.splice(at, 1);
    out.push(['tasks', { x: 0, done: 0, doneOn: null, note: '', at: null, ...rec, id }]);
  };
  for (const r of plan.reviews) {
    const subj = real(r.subj);
    if (!inPlan(subj)) continue;
    put({ id: `rev:${subj}:${r.date}`, kind: 'rev', subj, date: r.date, mins: r.mins, refs: r.refs, title: '' });
  }
  for (const f of plan.finals) {
    if (!inPlan(f.subj) || !subjects[f.subj]) continue;
    put({ id: `fin:${f.subj}`, kind: 'fin', subj: f.subj, date: f.date, mins: f.mins, title: '' });
  }
  // A re-made review identical to the old one is no change at all.
  return out.filter(([, r]) => {
    const old = book.tasks[r.id];
    return !(old && !old.x && !r.x && old.date === r.date && old.mins === r.mins && old.kind === r.kind && r.kind !== 'lec' && JSON.stringify(old.refs) === JSON.stringify(r.refs) && !old.done);
  });
}

// Where a list changes one record twice, its last word holds: here and in the store.
export const withChanges = (book, changes) => {
  const next = { ...book };
  for (const [kind, rec] of changes) {
    if (next[kind] === book[kind]) next[kind] = { ...book[kind] };
    next[kind][rec.id] = rec;
  }
  return next;
};

const REST_ROOM = 120; // minutes of personal tasks a rest day takes before it stops being one
// Minutes and lectures on each of the days ahead, from the schedule as it stands. `todo` is the part that is not done yet.
// Only that part weighs on a day (`ratio`), so nobody gets a crunch for having done more; `full` is the height of a bar.
export function forecast(book, today, n = 7, minute = null) {
  const prefs = plannerPrefs(book);
  const exams = new Map();
  for (const s of subjectsOf(book)) if (valid(s.exam)) exams.set(s.exam, [...(exams.get(s.exam) || []), s]);
  const dues = new Map(); for (const j of jobsOf(book).values()) if (j.due) dues.set(j.due, [...(dues.get(j.due) || []), j]);
  const days = Array.from({ length: n }, (_, i) => {
    const date = add(today, i);
    let cap = capacityOf(date, prefs);
    if (cap && exams.has(date)) cap = Math.round(cap * (1 - prefs.examDay));
    return { date, cap, mins: 0, lecs: 0, tasks: 0, open: 0, todo: 0, todoLecs: 0, todoLecMins: 0, exams: exams.get(date) || [], dues: dues.get(date) || [], off: capacityOf(date, prefs) === 0 };
  });
  const lecs = days.map(() => new Set()); const todo = days.map(() => new Set());
  for (const t of tasksOf(book)) {
    const i = diff(today, dayOf(t));
    if (i < 0 || i >= n) continue;
    const d = days[i];
    d.mins += t.mins; d.tasks++;
    if (t.kind === 'lec') lecs[i].add(t.lec || t.id);
    if (t.done) continue;
    d.open++; d.todo += t.mins;
    if (t.kind === 'lec') { todo[i].add(t.lec || t.id); d.todoLecMins += t.mins; }
  }
  days.forEach((d, i) => { const room = d.cap || REST_ROOM; d.lecs = lecs[i].size; d.todoLecs = todo[i].size; d.ratio = d.todo / room; d.full = d.mins / room; });
  if (minute !== null && days.length) days[0].leftNow = leftOn(book, today, minute);
  return days;
}

// What the student says of a lecture: 1 hard, 2 so-so, 3 they have it down; 0 when they said nothing.
export const LEVELS = ['', 'صعبة', 'نص نص', 'ضابطها'];
// A subject's lectures in teaching order, for the exam it is heading to. `all` adds those behind it.
export function lecturesOf(book, id, all = false) {
  const m = new Map();
  for (const t of tasksOf(book)) {
    if (t.subj !== id || t.kind !== 'lec' || t.again || (!all && behind(book, t))) continue;
    const key = t.lec || t.id;
    const l = m.get(key) || { key, n: t.n, title: t.title, parts: [], done: true, from: null, level: 0, said: '' };
    l.parts.push(t); if (t.lv && t.lvOn >= l.said) { l.level = t.lv; l.said = t.lvOn; }
    if (!t.done) { l.done = false; l.from = t.from || l.from; }
    m.set(key, l);
  }
  for (const l of m.values()) l.parts.sort((a, b) => a.o - b.o);
  return [...m.values()].sort((a, b) => a.n - b.n);
}
export const lengthOf = (l) => l.parts[0].t || l.parts.reduce((m, t) => m + t.mins, 0);

// What was done before its day came: how many lectures, and how many tasks of the student's own. It holds until that
// day is over, so whoever does tomorrow's lecture tonight is ahead tonight and all of tomorrow.
export function early(book, today, id = null) {
  const lecs = new Map(); let own = 0;
  for (const t of tasksOf(book)) {
    if ((id !== null && t.subj !== id) || t.kind === 'rev' || t.kind === 'fin' || behind(book, t)) continue;
    const day = t.was || t.date; const is = !!t.done && day > t.doneOn && day >= today;
    if (t.kind === 'own') { if (is) own++; continue; }
    const key = t.lec || t.id; const l = lecs.get(key) || { whole: true, is: false };
    lecs.set(key, { whole: l.whole && !!t.done, is: l.is || is });
  }
  return { lecs: [...lecs.values()].filter((l) => l.whole && l.is).length, own };
}
// The day the last of a subject's lectures is planned for; without a subject, of all those that have no exam.
export function lastDay(book, id = null) {
  let last = '';
  for (const t of tasksOf(book)) if (t.kind === 'lec' && !t.done && (id === null ? inFree(book, t) : t.subj === id) && !behind(book, t) && t.date > last) last = t.date;
  return last;
}

export function subjectProgress(book, id) {
  const lecs = new Map();
  let mins = 0; let doneMins = 0;
  for (const t of tasksOf(book)) {
    if (t.subj !== id || t.kind !== 'lec' || behind(book, t) || beyond(book.subjects[id], t)) continue;
    const key = t.lec || t.id;
    lecs.set(key, (lecs.get(key) ?? true) && !!t.done);
    mins += t.mins; if (t.done) doneMins += t.mins;
  }
  const done = [...lecs.values()].filter(Boolean).length;
  return { total: lecs.size, done, mins, doneMins };
}

// Study days in a row. A rest day neither breaks the chain nor adds to it.
export function streak(book, today) {
  const days = new Set(live(book.sessions).filter((s) => !s.part).map((s) => s.date));
  const prefs = plannerPrefs(book);
  const rest = (d) => capacityOf(d, prefs) === 0;
  let d = days.has(today) ? today : add(today, -1);
  let n = 0;
  for (let guard = 0; guard < 2000; guard++) {
    if (days.has(d)) n++;
    else if (!rest(d) || n === 0 && diff(d, today) > 7) break;
    d = add(d, -1);
  }
  return n;
}

// What the student's own sessions say a lecture really takes, once there is enough to tell.
export function realPace(book) {
  const spent = new Map();
  for (const s of live(book.sessions)) if (s.task) spent.set(s.task, (spent.get(s.task) || 0) + s.mins);
  const by = new Map();
  for (const t of tasksOf(book)) {
    const got = spent.get(t.id);
    if (t.kind !== 'lec' || t.again || !t.done || !got || got < 5) continue;
    (by.get(t.subj) || by.set(t.subj, []).get(t.subj)).push(got / t.mins);
  }
  const out = [];
  for (const [subj, list] of by) {
    if (list.length < 3) continue;
    list.sort((a, b) => a - b);
    const mid = list.length % 2 ? list[list.length >> 1] : (list[list.length / 2 - 1] + list[list.length / 2]) / 2;
    const left = tasksOf(book).filter((t) => t.subj === subj && t.kind === 'lec' && !t.again && !t.done && !behind(book, t));
    if (!left.length || (mid < 1.2 && mid > 0.8)) continue;
    const usual = left[0].mins;
    const real = Math.max(10, Math.round((usual * mid) / 5) * 5);
    if (Math.abs(real - usual) >= 10) out.push({ subj, factor: mid, usual, real, left: left.length, from: list.length });
  }
  return out;
}

export function clean(s, max = 180) { return String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max); }

// ---- merging two copies -------------------------------------------------------------------------
export function merge(a, b) {
  if (!b) return a;
  const out = { ...a };
  let changed = false;
  for (const kind of KINDS) {
    let map = a[kind] || {};
    for (const [id, rec] of Object.entries(b[kind] || {})) {
      if (!rec || typeof rec !== 'object') continue;
      const mine = map[id];
      if (!mine || (rec.u || 0) > (mine.u || 0)) {
        if (map === a[kind]) map = { ...map };
        map[id] = rec; changed = true;
      }
    }
    out[kind] = map;
  }
  if (b.prefs && (b.prefs.u || 0) > (a.prefs?.u || 0)) { out.prefs = { ...PREFS, ...b.prefs }; changed = true; }
  if (b.timer && (b.timer.u || 0) > (a.timer?.u || 0)) { out.timer = b.timer; changed = true; }
  return changed ? out : a;
}

// ---- reading outside data safely ----------------------------------------------------------------
const int = (v, lo, hi, d) => (Number.isFinite(+v) && v !== null && v !== '' ? Math.min(hi, Math.max(lo, Math.round(+v))) : d);
const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
const levelIn = (r, t) => { const lv = int(r.lv, 0, 3, 0); return lv ? { lv, lvOn: valid(r.lvOn) ? r.lvOn : t.doneOn || t.date } : {}; };
// How many pages a part holds, the number the whole task begins with, and for one that is done, its own numbers: «1-15,41-45».
const countIn = (r, t) => { const unit = typeof r.unit === 'string' && r.unit.length === 1 ? r.unit : ''; const amt = r.amt ? int(r.amt, 0, 5000, 0) : 0; return UNITS[unit] && amt ? { unit, amt, start: int(r.start, 1, 1e5, 1), ...(t.done && /^\d+-\d+(,\d+-\d+)*$/.test(str(r.nos, 200)) ? { nos: r.nos } : {}) } : {}; };
// The step a part is: its name, its number, and which sitting of it.
const stepIn = (r) => { const step = clean(str(r.step, 120)); return step ? { step, n: int(r.n, 1, 999, 1), o: int(r.o, 0, 999, 0) } : null; };
export function cleanRecord(kind, id, r) {
  if (!r || typeof r !== 'object') return null;
  const base = { id, u: int(r.u, 0, 9e15, 0), x: r.x ? 1 : 0 };
  if (kind === 'skips') return valid(id) ? base : null;
  if (kind === 'classes') {
    const days = [...new Set((Array.isArray(r.days) ? r.days : []).filter((d) => Number.isInteger(d) && d >= 0 && d < 7))].sort(); const from = int(r.from, 0, 1439, 480);
    if (!r.x && (!days.length || !str(r.name, 80).trim())) return null;
    return { ...base, name: str(r.name, 80), tone: int(r.tone, 0, TONES - 1, 0), days, from, to: Math.max(from + 5, int(r.to, 5, 1440, from + 60)), place: str(r.place, 60), made: int(r.made, 0, 9e15, 0) };
  }
  // A class the student was not at; or, without a day, `n` of a course from before they began to count here.
  if (kind === 'missed') return !r.x && !str(r.name, 80).trim() ? null : { ...base, name: str(r.name, 80), date: valid(r.date) ? r.date : '', mins: int(r.mins, 5, 1440, 60), n: int(r.n, 0, 200, 1) };
  if (kind === 'subjects') {
    return { ...base, name: str(r.name, 80) || 'مادة', tone: int(r.tone, 0, TONES - 1, 0), exam: valid(r.exam) ? r.exam : '', examAt: r.examAt === null || r.examAt === undefined ? null : int(r.examAt, 0, 1439, null), kindOf: str(r.kindOf, 30), buffer: r.buffer === undefined || r.buffer === null ? null : int(r.buffer, 0, 5, 1), final: r.final === undefined || r.final === null ? null : int(r.final, 0, 300, 60), gone: r.gone ? 1 : 0, since: valid(r.since) ? r.since : '', setAt: int(r.setAt, 0, 9e15, 0), rate: PACES.includes(+r.rate) ? +r.rate : PACE, by: valid(r.by) ? r.by : '', made: int(r.made, 0, 9e15, 0) };
  }
  if (kind === 'tasks') {
    if (!valid(r.date)) return null;
    const t = { ...base, kind: ['lec', 'rev', 'fin', 'own'].includes(r.kind) ? r.kind : 'own', subj: str(r.subj, 90), title: str(r.title, 180), date: r.date, mins: int(r.mins, 1, 600, 30), done: r.done ? int(r.done, 0, 9e15, 1) : 0, doneOn: valid(r.doneOn) ? r.doneOn : r.done ? r.date : null, note: str(r.note, 4000), at: r.at === null || r.at === undefined ? null : int(r.at, 0, 1439, null) };
    if (t.kind === 'lec') Object.assign(t, { lec: str(r.lec, 90) || id, n: int(r.n, 0, 1e5, 0), o: int(r.o, 0, 6000, 0), t: r.t ? int(r.t, 1, 6000, null) : null, from: valid(r.from) ? r.from : null, ...(r.again ? { again: 1 } : {}), ...levelIn(r, t) });
    if (t.kind === 'own' && str(r.job, 90) && (valid(r.due) || r.due === '')) Object.assign(t, { job: str(r.job, 90), due: r.due }, stepIn(r) || countIn(r, t)); // a part of what is handed in on a day, or done at ease
    else if (t.kind === 'own' && /^[wd]./.test(r.rep || '')) t.rep = str(r.rep, 40); // one of a series: weekly or daily
    if (t.kind === 'own' && r.src) t.src = str(r.src, 90); // the lecture or task it goes back to
    if (t.kind === 'rev') t.refs = Array.isArray(r.refs) ? r.refs.slice(0, 60).filter((x) => x && typeof x.lec === 'string').map((x) => ({ lec: x.lec.slice(0, 90), stage: int(x.stage, 0, 9, 0) })) : [];
    if ((t.kind === 'lec' || t.kind === 'own') && valid(r.was)) t.was = r.was; // its day in the plan, when it was taken before that
    if (r.pos !== undefined && r.pos !== null) t.pos = int(r.pos, -1e6, 1e6, 0);
    return t;
  }
  if (kind === 'sessions') {
    if (!valid(r.date)) return null;
    return { ...base, date: r.date, at: int(r.at, 0, 9e15, 0), mins: int(r.mins, 1, 600, 25), task: str(r.task, 90), subj: str(r.subj, 90), title: str(r.title, 180), label: str(r.label, 80), tree: int(r.tree, 0, 20, 0), note: str(r.note, 4000), part: r.part ? 1 : 0 };
  }
  if (kind === 'files') {
    if (!r.x && !/^[\w.:~-]{1,160}$/.test(r.asset || '')) return null;
    return { ...base, of: str(r.of, 90), subj: str(r.subj, 90), name: str(r.name, 200) || 'ملف', size: int(r.size, 0, 1e9, 0), type: str(r.type, 60), asset: str(r.asset, 160), page: int(r.page, 0, 1e4, 0), made: int(r.made, 0, 9e15, 0) };
  }
  const q = str(r.q, 600).trim(); const a = str(r.a, 3000).trim();
  if (!r.x && (!q || !a)) return null;
  return { ...base, q, a, subj: str(r.subj, 90), task: str(r.task, 90), due: int(r.due, 0, 9e15, 0), level: int(r.level, 0, 8, 0), seen: int(r.seen, 0, 9e15, 0), ease: Number.isFinite(+r.ease) ? Math.min(3, Math.max(1.3, +r.ease)) : 2.3, hits: int(r.hits, 0, 1e6, 0), miss: int(r.miss, 0, 1e6, 0) };
}
export function cleanPrefs(p) {
  const o = { ...PREFS };
  if (!p || typeof p !== 'object') return { ...o, cap: [...o.cap], off: [] };
  o.name = str(p.name, 30) || o.name;
  for (const [k, lo, hi] of [['focus', 1, 180], ['short', 1, 60], ['long', 1, 60], ['goal', 5, 900], ['tree', 0, 20], ['split', 25, 240], ['buffer', 0, 5], ['final', 0, 300], ['dayStart', 0, 1439], ['dayEnd', 1, 1800], ['newDay', 0, 360], ['pause', 0, 60], ['absent', 5, 60], ['weeks', 1, 40], ['hush', 0, HUSH], ['fastCap', 0, 720], ['u', 0, 9e15]]) o[k] = int(p[k], lo, hi, o[k]);
  for (const k of ['chime', 'autoBreak', 'spaced', 'times', 'ring', 'autoCatch', 'paper', 'motion']) if (typeof p[k] === 'boolean') o[k] = p[k];
  o.cap = Array.isArray(p.cap) && p.cap.length === 7 ? p.cap.map((c, i) => int(c, 0, 1200, PREFS.cap[i])) : [...PREFS.cap];
  o.off = Array.isArray(p.off) ? [...new Set(p.off.map((d) => int(d, 0, 6, 0)))].slice(0, 6) : [];
  if (Number.isFinite(+p.examDay)) o.examDay = Math.min(1, Math.max(0, +p.examDay));
  if (['light', 'early'].includes(p.pace)) o.pace = p.pace;
  if (CITIES.some((c) => c[0] === p.city)) o.city = p.city;
  if (['auto', 'day', 'night'].includes(p.mode)) o.mode = p.mode;
  if (FASTS.includes(p.fast)) o.fast = p.fast;
  if (SCENES.includes(p.scene)) o.scene = p.scene; // the pictures of before the farm read as the hour outside
  return o;
}
export function cleanBook(raw) {
  const book = emptyBook();
  if (!raw || typeof raw !== 'object') return book;
  for (const kind of KINDS) {
    for (const [id, rec] of Object.entries(raw[kind] || {})) {
      const ok = cleanRecord(kind, String(id).slice(0, 120), rec);
      if (ok) book[kind][ok.id] = ok;
    }
  }
  book.prefs = cleanPrefs(raw.prefs);
  book.timer = cleanTimer(raw.timer);
  return book;
}
export function cleanTimer(t) {
  if (!t || typeof t !== 'object') return null;
  if (t.x) return { x: 1, u: int(t.u, 0, 9e15, 0), id: str(t.id, 90), w: str(t.w, 40) };
  if (!['focus', 'short', 'long'].includes(t.mode)) return null;
  const length = int(t.length, 1, 600, 25);
  return { id: str(t.id, 90) || uid(), mode: t.mode, length, left: int(t.left, 0, length * 6e4, length * 6e4), until: int(t.until, 0, 9e15, 0), task: str(t.task, 90), title: str(t.title, 180), subj: str(t.subj, 90), tree: int(t.tree, 0, 20, 0), w: str(t.w, 40), u: int(t.u, 0, 9e15, 0), x: 0 }; // w: for a session of the iPad's widget
}

// ---- bringing data from the first site ----------------------------------------------------------
// Its backup is {tasks:[], plans:[], sessions:[], prefs, cards:[]}. Every plan and subject pair becomes
// a subject here whose exam is the plan's own end.
export function isOldBook(raw) { return !!raw && Array.isArray(raw.tasks) && Array.isArray(raw.sessions) && !raw.v; }
export function fromOldBook(raw, now = Date.now()) {
  const changes = [];
  const subj = new Map();
  const plans = new Map((raw.plans || []).map((p) => [p.id, p]));
  const subjectFor = (t) => {
    const name = clean(t.subject, 80);
    if (!name && !t.plan) return '';
    const plan = plans.get(t.plan);
    const key = `${t.plan || ''}|${name}`;
    if (!subj.has(key)) {
      const id = `old:${subj.size}:${uid()}`;
      const exam = plan ? (plan.timing ? plan.end : add(plan.end, 1)) : '';
      subj.set(key, id);
      changes.push(['subjects', cleanRecord('subjects', id, { name: name || plan?.name || 'محاضراتي', tone: t.tone, exam, examAt: plan?.timing ? plan.timing.due : null, u: now, made: now })]);
    }
    return subj.get(key);
  };
  const seq = new Map(); const ids = new Map();
  for (const t of raw.tasks) {
    if (!t || !valid(t.date) || (t.sample && !t.done)) continue;
    const s = t.review ? '' : subjectFor(t);
    const id = `old:${String(t.id).slice(0, 70)}`;
    ids.set(t.id, id);
    const lecture = !!t.plan && !t.review;
    const base = String(t.id).replace(/-block-\d+$/, '');
    const nKey = `${s}|${base}`;
    if (lecture && !seq.has(nKey)) seq.set(nKey, [...seq.keys()].filter((k) => k.startsWith(`${s}|`)).length);
    changes.push(['tasks', cleanRecord('tasks', id, { kind: lecture ? 'lec' : 'own', subj: s, title: t.title, date: t.date, mins: t.mins, done: t.done ? now : 0, doneOn: t.done ? t.date : null, note: t.note, at: t.at, n: lecture ? seq.get(nKey) : 0, lec: lecture ? `old:${base.slice(0, 70)}` : undefined, o: t.segment?.offset || 0, t: t.segment?.total || null, u: now })]);
  }
  const named = new Map([...subj].map(([k, id]) => [k.split('|')[1], id]));
  for (const s of raw.sessions) {
    if (!s || !valid(s.date)) continue;
    changes.push(['sessions', cleanRecord('sessions', `old:${String(s.id).slice(0, 70)}`, { date: s.date, at: s.at, mins: Math.max(1, s.mins), task: ids.get(s.task) || '', subj: named.get(clean(s.subject, 80)) || '', label: s.subject, title: s.title, tree: s.tree, note: s.note, u: now })]);
  }
  for (const c of raw.cards || []) {
    changes.push(['cards', cleanRecord('cards', `old:${String(c.id).slice(0, 70)}`, { q: c.question, a: c.answer, subj: named.get(clean(c.source, 80)) || '', task: ids.get(c.task) || '', due: c.due, level: c.level, seen: c.seen, u: now })]);
  }
  const p = raw.prefs || {};
  return {
    changes: changes.filter(([, r]) => r),
    prefs: { name: str(p.name, 30), focus: p.focus, short: p.short, long: p.long, goal: p.goal, chime: p.chime, autoBreak: p.autoBreak },
    files: new Set(raw.tasks.map((t) => t?.file).filter(Boolean)).size, // they stay on the first site's own server
    counts: { tasks: raw.tasks.filter((t) => t && !(t.sample && !t.done)).length, sessions: raw.sessions.length, cards: (raw.cards || []).length, subjects: subj.size },
  };
}

// ---- flash cards --------------------------------------------------------------------------------
// 0 forgot, 1 unsure, 2 knew it. Intervals grow with success and are capped so that a card is always
// seen again before its subject's exam.
export function gradeCard(card, grade, now, exam = '') {
  const DAY = 864e5;
  const level = grade === 0 ? 0 : grade === 1 ? Math.max(1, card.level) : card.level + 1;
  const ease = Math.min(3, Math.max(1.3, (card.ease || 2.3) + (grade === 2 ? 0.1 : grade === 1 ? -0.1 : -0.25)));
  // Unsure: half of what this card had earned, so that it is never shown as late as a card that was known.
  const had = card.level <= 1 ? DAY : card.level === 2 ? 3 * DAY : 3 * DAY * ease ** (card.level - 2);
  let wait = grade === 0 ? 10 * 6e4 : grade === 1 ? Math.round(had / 2) : Math.round(DAY * (level <= 1 ? 1 : level === 2 ? 3 : 3 * ease ** (level - 2)));
  wait = Math.min(wait, 120 * DAY);
  if (exam && valid(exam)) {
    const until = new Date(+exam.slice(0, 4), +exam.slice(5, 7) - 1, +exam.slice(8)).getTime() - now;
    if (until > DAY) wait = Math.min(wait, Math.max(DAY / 2, until - DAY));
  }
  return { ...card, level, ease, seen: now, due: now + wait, hits: (card.hits || 0) + (grade === 2 ? 1 : 0), miss: (card.miss || 0) + (grade === 0 ? 1 : 0) };
}

// Lectures that come week by week: `given` are out already, then `per` more every week on day `dow`.
const nextOn = (d, today) => add(today, ((d - dow(today) + 7) % 7) || 7);
export const givenOn = (i, drip, today) => (!drip || i < drip.given ? null : add(nextOn(drip.dow, today), Math.floor((i - drip.given) / Math.max(1, drip.per)) * 7));
// How many a week it takes for all of them to be out before the exam.
export function weeklyNeed({ count, given, dow: d, exam }, today) {
  if (!valid(exam) || count <= given) return 1;
  const weeks = Math.max(1, Math.floor((diff(nextOn(d, today), exam) - 2) / 7) + 1);
  return Math.min(20, Math.ceil((count - given) / weeks));
}
export function lectureUnits({ id, count, mins, titles = [], startAt = 0, drip = null, today = iso() }) {
  return Array.from({ length: count }, (_, i) => {
    const from = givenOn(i, drip, today);
    const l = titles[i] || {};
    return { id: `${id}:${startAt + i}`, lec: `${id}:${startAt + i}`, subj: id, n: startAt + i, o: 0, mins: l.mins || mins, title: clean(l.title), from };
  });
}
export { makePlan, num };
