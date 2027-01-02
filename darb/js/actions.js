// What the student can do, as changes to the book, and what the hoopoe has to say. No page code here.
import { DAYS, add, by, clock, dayMonth, dayName, daysCount, diff, dow, duration, hourWords, lectures, plainSpaces, relDay, tasksCount, to, valid, westernDigits } from './dates.js';
import { prayerWalls } from './prayers.js';
import { cityOn, prefsOn } from './ramadan.js';
import { classDays, courses, lecturesDue, weekWord } from './classes.js';
import { PACE, capacityOf, cushions, makePlan, safeStart, state, stateOf } from './planner.js';
import { eachDay, endWords, giveUp, itsNumbers, jobChanges, keptNumbers, leftCount, nameOf, offShut, slideJobs } from './jobs.js';
import { isExample } from './example.js';
import * as M from './model.js';

export const subjectOf = (book, id) => { const s = book.subjects[id]; return s && !s.x ? s : null; };

// ---- names --------------------------------------------------------------------------------------
export function titleOf(book, t) {
  if (t.kind === 'rev') {
    const ns = reviewed(book, t);
    return ns.length ? `مراجعة ${ns.length === 1 ? 'المحاضرة' : 'المحاضرات'}\u00a0${ns.join('،\u00a0')}` : 'مراجعة سريعة';
  }
  if (t.kind === 'fin') return 'مراجعة ختامية واختبار ذاتي';
  if (t.kind === 'lec') return t.title || `المحاضرة\u00a0${t.n + 1}`;
  return `${t.title || 'مهمة'}${t.step ? `: ${t.step}` : ''}`;
}
// The numbers of the lectures a short review goes back to.
export const reviewed = (book, t) => (t.refs || []).map((r) => lectureNumber(book, r.lec)).filter(Boolean).sort((a, b) => a - b);
const numbers = new WeakMap();
function lectureNumber(book, lec) {
  let m = numbers.get(book.tasks);
  if (!m) { m = new Map(); for (const t of M.tasksOf(book)) if (t.kind === 'lec') m.set(t.lec || t.id, t.n + 1); numbers.set(book.tasks, m); }
  return m.get(lec);
}
const partsCache = new WeakMap();
const partWords = (l, t) => (l.length > 1 ? `الجزء\u00a0${l.findIndex((x) => x.id === t.id) + 1} من ${l.length}` : '');
// «الخطوة 2 من 5»، and which part of it where one step takes more than a day.
const stepWords = (job, t) => [job.steps.length > 1 && `الخطوة\u00a0${job.steps.indexOf(t.n) + 1} من ${job.steps.length}`, partWords(job.parts.filter((x) => x.step && x.n === t.n), t)].filter(Boolean).join('، ');
export function partOf(book, t) {
  const job = M.jobOf(book, t); if (job) return job.steps ? (t.step ? stepWords(job, t) : '') : itsNumbers(book, t) || partWords(job.parts, t);
  if (t.kind !== 'lec' || !t.t || t.t <= t.mins) return '';
  let m = partsCache.get(book.tasks);
  if (!m) {
    m = new Map();
    for (const x of M.tasksOf(book)) if (x.kind === 'lec' && x.t > x.mins) (m.get(x.lec) || m.set(x.lec, []).get(x.lec)).push(x);
    for (const l of m.values()) l.sort((a, b) => a.o - b.o);
    partsCache.set(book.tasks, m);
  }
  return partWords(m.get(t.lec) || [], t);
}

// ---- tasks --------------------------------------------------------------------------------------
export function toggleTask(book, id, today, now = Date.now()) {
  const t = book.tasks[id];
  if (!t) return [];
  if (t.done) { const { nos, ...open } = t; return [['tasks', { ...open, done: 0, doneOn: null, date: t.date < today && t.doneOn === today ? today : t.date }]]; }
  return [['tasks', { ...t, done: now, doneOn: today, ...keptNumbers(book, t) }]];
}
// A lecture with all its parts: the open ones are done together, and a finished lecture opens again whole.
export const toggleLecture = (book, l, today, now = Date.now()) => l.parts.filter((t) => !!t.done === l.done).flatMap((t) => toggleTask(book, t.id, today, now));
// ---- how well a lecture is known ------------------------------------------------------------------
const wholeOf = (book, key) => M.tasksOf(book).filter((x) => x.kind === 'lec' && !x.again && (x.lec || x.id) === key);
// The lecture this task finishes, or goes over: the one to ask the student about. None for a part that leaves others open.
export function aboutLecture(book, t) {
  const key = t.kind === 'lec' ? t.lec || t.id : t.kind === 'rev' && t.refs?.length === 1 ? t.refs[0].lec : ''; const parts = key ? wholeOf(book, key) : [];
  return parts.length && parts.every((x) => x.done || x.id === t.id) ? parts[0] : null;
}
// What the student says of it, 1 to 3, or 0 to take it back; and its short reviews laid anew, for its own subject alone. The
// lectures stay where they are. `next` is the day it comes back.
export function rate(book, t, lv, today, minute) {
  const key = t.lec || t.id;
  const also = wholeOf(book, key).map(({ lv: a, lvOn: b, ...x }) => ['tasks', { ...x, ...(lv ? { lv, lvOn: today } : {}) }]);
  const base = M.withChanges(book, also); const plan = makePlan({ ...M.plannerInput(base, today, minute), keep: true });
  const moves = M.planChanges(base, plan, today, new Set([t.subj])).filter(([, r]) => r.kind === 'rev'); const after = M.withChanges(base, moves);
  const next = M.tasksOf(after).filter((x) => x.kind === 'rev' && !x.done && x.date >= today && x.refs.some((r) => r.lec === key)).reduce((d, x) => (!d || x.date < d ? x.date : d), '');
  return { changes: [...also, ...moves], book: after, next };
}
export const rateWords = (lv, next, today) => (!lv ? 'شلت مستواها' : `${['', 'سجّلتها صعبة عليك', 'سجّلتها نص نص', 'كفو! ضابطها'][lv]}${next ? `. ترجع لك ${relDay(next, today)}` : ''}`);
// The first lectures of a subject, studied before the site knew: done, and long enough ago to need no short review.
export function knownUpTo(book, id, count, today, now = Date.now()) {
  const long = add(today, -14); const since = book.subjects[id]?.since || '';
  const day = since < long ? long : since < today ? add(since, 1) : today; // after the last exam, so they count for this one
  return M.lecturesOf(book, id).slice(0, count).flatMap((l) => l.parts.filter((t) => !t.done).map((t) => ['tasks', { ...t, date: day, done: now, doneOn: day }]));
}
// All the names of a subject's lectures as text, a numbered line each, and back.
export const lectureNames = (book, id) => M.lecturesOf(book, id).map((l, i) => `${i + 1}. ${l.title}`).join('\n');
export function nameLectures(book, id, text, today, now = Date.now()) {
  const lecs = M.lecturesOf(book, id); const lines = String(text || '').split(/\r?\n/); const out = [];
  lecs.forEach((l, i) => {
    const got = parseTitles(lines[i], 0)[0] || { title: '', mins: 0 };
    const cut = got.mins && got.mins !== M.lengthOf(l) && l.parts.every((t) => !t.done); // a new length joins its parts again
    l.parts.forEach((t, k) => { if (cut) out.push(['tasks', k ? { ...t, x: 1 } : { ...t, title: got.title, mins: got.mins, t: null }]); else if (t.title !== got.title) out.push(['tasks', { ...t, title: got.title }]); });
  });
  return withMore(book, id, out, lines.slice(lecs.length), today, now);
}
// The same changes, and a new lecture for each further line.
function withMore(book, id, out, lines, today, now) {
  const more = lines.filter((x) => x.trim()); const s = book.subjects[id];
  if (!more.length || !s || (s.exam && s.exam <= today)) return out;
  const named = M.withChanges(book, out); const byId = new Map(out.map((c) => [`${c[0]}/${c[1].id}`, c]));
  const d = draftOf(named, s, today); if (d.how === 'week' && d.by < today) d.by = weekEnd(today); // more of what is given a week at a time
  for (const c of draftChanges(named, { ...d, titles: more.join('\n') }, today, now)) byId.set(`${c[0]}/${c[1].id}`, c);
  return [...byId.values()];
}
// What the files chosen for a subject change in it. Each is {title, to}: a lecture's key, 'new' for a lecture of
// its own, or '' for none. `naming` lets the files name the lectures they were matched to.
export function placeFiles(book, id, rows, today, naming, now = Date.now()) {
  const title = new Map(rows.filter((r) => r.to && r.to !== 'new').map((r) => [r.to, M.clean(r.title)]));
  const out = !naming ? [] : M.lecturesOf(book, id).filter((l) => title.get(l.key) && title.get(l.key) !== l.title).flatMap((l) => l.parts.map((t) => ['tasks', { ...t, title: title.get(l.key) }]));
  return withMore(book, id, out, rows.filter((r) => r.to === 'new').map((r) => asLine(r.title)), today, now);
}
export const asLine = (title) => M.clean(title.replace(/[|\t]+/g, ' ')); // a bar would be read as minutes
// The lecture each file of a draft became: by its title, or in order when the student changed the names.
export function draftFiles(book, d) {
  const id = d.id || `s${d.key}`; const lecs = M.lecturesOf(book, id).filter((l) => !M.filesOf(book, l.key).length); const used = new Set();
  const is = (l) => l && !used.has(l.key) && used.add(l.key); const out = (d.files || []).map((f) => ({ file: f.file, subj: id, of: '' }));
  (d.files || []).forEach((f, i) => { const want = parseTitles(asLine(f.title), 0)[0]?.title; const l = lecs.find((x) => !used.has(x.key) && x.title === want); if (is(l)) out[i].of = l.key; });
  const rest = out.filter((x) => !x.of); const free = lecs.filter((l) => !used.has(l.key) && l.title);
  if (rest.length && rest.length === free.length) rest.forEach((x, i) => { x.of = free[i].key; });
  return out;
}
// Ten more minutes on what a session was about, on the next day the student studies. One for each session,
// whichever device asks for it, and none once its exam is over.
export function reviewAfter(book, s, today) {
  const t = book.tasks[s.task]; const id = `again:${s.id}`; const had = book.tasks[id];
  if ((had && !had.x) || t?.kind === 'rev' || t?.kind === 'fin') return null;
  const prefs = M.plannerPrefs(book); const exam = subjectOf(book, s.subj)?.exam || '';
  const date = [1, 2, 3, 4, 5, 6, 7].map((i) => add(today, i)).find((d) => capacityOf(d, prefs) > 0) || add(today, 1);
  if (exam >= today && exam < date) return null;
  const what = s.title || `تركيز ${dayName(s.date)}`;
  return { id, kind: 'own', subj: subjectOf(book, s.subj) ? s.subj : '', title: M.clean(/^مراجعة /.test(what) ? what : `مراجعة ${what}`), date, mins: 10, done: 0, doneOn: null, note: '', at: null, x: 0, ...(t ? { src: t.src || M.fileKey(t) } : {}) };
}
export function dropTask(book, id) {
  const t = book.tasks[id];
  if (!t) return [];
  // A lecture goes with all its parts.
  if (t.kind === 'lec') return M.tasksOf(book).filter((x) => x.kind === 'lec' && (x.lec || x.id) === (t.lec || t.id)).map((x) => ['tasks', { ...x, x: 1 }]);
  return t.job ? giveUp(book, t) : [['tasks', { ...t, x: 1 }]];
}
// A task that comes again, every study day or on the same day every week. Each time is a task of its own.
export function repeatDates(first, every, times, off = []) {
  const rest = every === 1 && off.length < 7 ? off : []; const out = [];
  for (let d = first, i = 0; out.length < times && i < 600; d = add(d, every), i++) if (d === first || !rest.includes(dow(d))) out.push(d);
  return out;
}
export function repeatTask(rec, every, times, off = []) {
  const rep = `${every === 7 ? 'w' : 'd'}${M.uid()}`;
  return repeatDates(rec.date, every, times, off).map((date, i) => ['tasks', { ...rec, id: i ? M.uid() : rec.id, date, rep }]);
}
// How often one that comes every day or every week does so, when the student does not say: until the last exam, or for a while.
export function usualTimes(book, from, every, today) {
  const last = lastExam(book, today); const until = last > from ? Math.floor(diff(from, last) / (every || 1)) + (every === 7 ? 1 : 0) : every === 7 ? 8 : 14;
  return Math.max(2, Math.min(every === 7 ? 30 : 60, until));
}
// This one and those of its series still to come.
export const seriesFrom = (book, t) => (t.rep ? M.tasksOf(book).filter((x) => x.rep === t.rep && (x.id === t.id || (!x.done && x.date >= t.date))) : [t]);
export function editSeries(book, t, to) {
  const shift = t.rep[0] === 'w' ? diff(t.date, to.date) : 0; // a weekly one moved to another day takes the others along
  return seriesFrom(book, t).map((x) => ['tasks', x.id === t.id ? { ...x, ...to } : { ...x, title: to.title, subj: to.subj, mins: to.mins, at: to.at, date: add(x.date, shift) }]);
}
// A task in parts on their days, before the one it is handed in or at ease, and the lectures laid around them.
export function layJob(book, f, parts, today, minute, how = {}) {
  const r = replan(book, today, minute, { also: jobChanges(book, f, parts, how) }); const days = [...new Set(parts.map((p) => p.date))]; const on = new Set(days); const last = days.reduce((a, b) => (b > a ? b : a));
  const heavy = M.forecast(r.book, today, Math.max(1, diff(today, last) + 1)).find((d) => on.has(d.date) && state(d.ratio) === 'crunch');
  const each = eachDay(parts, f.unit); const text = `${days.length > 1 ? `وزّعتها على ${daysCount(days.length)}${each ? `، ${each}` : ''}` : `${how.job || how.first ? 'صارت' : 'أضفتها'} ${to(relDay(days[0], today))}`}${f.due ? `، وتسليمها ${relDay(f.due, today)}` : days.length > 1 ? `، و${endWords(parts, today)}` : ''}`;
  return { changes: r.changes, book: r.book, text: `${text}${heavy ? `. بس ${relDay(heavy.date, today)} صار فوق طاقتك` : r.moved ? '. ووزّعت محاضراتك حولها' : ''}` };
}
// What can be taken before its day: the next lecture, or else the next task that is bound to no hour and comes only once.
export function nextAhead(book, today) {
  const later = M.tasksOf(book).filter((t) => !t.done && t.date > today).sort(M.taskOrder);
  return later.find((t) => t.kind === 'lec' && (!t.from || t.from <= today)) || later.find((t) => t.kind === 'own' && t.at === null && !t.rep) || null;
}
// It comes to today and remembers its day: if today ends without it, it goes back there, and nothing was missed.
export const takeAhead = (t, today) => [['tasks', { ...t, date: today, at: null, was: t.was || t.date }]];
// What the page sets right by itself when a new day begins. Nothing of it was missed: what was taken before its day goes
// back to it, and the lectures of subjects without an exam move on, each subject from its first undone one. The hour does
// not count, so that every device sees the same. The same goes for the parts of a task that is not to be handed in yet.
export function slide(book, today) {
  const ahead = M.tasksOf(book).filter((t) => !t.done && t.date < today && t.was >= today).map((t) => ['tasks', { ...M.unbound(t), date: t.was }]);
  const back = [...ahead, ...slideJobs(M.withChanges(book, ahead), today)]; const base = M.withChanges(book, back); const free = new Set(M.subjectsOf(base).filter(M.isFree).map((s) => s.id));
  const isMine = (t) => t.kind !== 'own' && free.has(t.subj);
  if (!M.tasksOf(base).some((t) => t.kind === 'lec' && isMine(t) && !t.done && t.date < today && !M.behind(base, t))) return back;
  // All the rest stays where it is, so to these lectures it is time that is taken.
  const input = M.plannerInput(base, today, 0); const fixed = { ...input.fixed };
  for (const t of M.tasksOf(base)) if (!t.done && t.date >= today && t.kind !== 'own' && !isMine(t)) fixed[t.date] = (fixed[t.date] || 0) + t.mins;
  const plan = makePlan({ ...input, keep: true, fixed, subjects: input.subjects.map((s) => ({ ...s, final: 0 })), units: input.units.filter((u) => free.has(u.subj)), learned: input.learned.filter((l) => free.has(l.subj)) });
  const byId = new Map(back.map(([k, r]) => [r.id, [k, r]])); for (const [k, r] of M.planChanges(base, plan, today, free)) byId.set(r.id, [k, r]);
  return [...byId.values()];
}

// ---- subjects -----------------------------------------------------------------------------------
// `how` is what the student chose: 'exam', 'week' (these lectures until the day `by`), 'free' (no exam, at their own pace), or
// nothing yet: then a date says it.
export const isDated = (d) => (d.how ? d.how === 'exam' : !!d.exam || !!d.next);
export const blankDraft = (tone = 0) => ({ key: M.uid(), id: null, name: '', tone: tone % M.TONES, how: '', exam: '', examAt: null, rate: PACE, by: '', count: 10, mins: 45, titles: '', weekly: false, given: 1, per: 2, dow: 0, before: 0, scope: 'new', again: 20 });

// '| 60', a tab, or «60 د» after a title sets that lecture's minutes.
export function parseTitles(text, fallback) {
  const plain = (s) => M.clean(s.replace(/^\s*(?:[-*•–]|[\d٠-٩۰-۹]+\s*[.)\-–ـ])\s*/, ''));
  return String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((line) => {
    const m = line.match(/^(.*?)\s*(?:\||\t)\s*([\d٠-٩۰-۹]{1,3})\s*(?:د|دقيقة|دقائق|min)?\s*$/i);
    return { title: plain(m ? m[1] : line), mins: m ? Math.min(600, Math.max(1, +westernDigits(m[2]))) : fallback };
  });
}

export const isBeyond = (s, l) => l.parts.some((t) => M.beyond(s, t));
// A subject as the student edits it. Once its exam is over, what is being set is the next one.
export function draftOf(book, s, today = '') {
  const lecs = M.lecturesOf(book, s.id); const all = M.lecturesOf(book, s.id, true);
  const usual = lecs.find((l) => !l.done) || all[all.length - 1];
  const mins = usual ? M.lengthOf(usual) : 45;
  const d = { ...blankDraft(s.tone), key: s.id, id: s.id, name: s.name, how: M.byWeek(s) ? 'week' : '', exam: s.exam, wasExam: s.exam, examAt: s.examAt, rate: s.rate || PACE, by: s.by || '', mins, wasMins: mins };
  if (today && s.exam && s.exam <= today) {
    // Lectures given since that exam are for the next one already.
    const old = all.filter((l) => !isBeyond(s, l)); const ahead = all.length - old.length;
    return { ...d, next: true, exam: '', examAt: null, old: old.length, left: old.filter((l) => !l.done).length, ahead, count: ahead ? 0 : d.count };
  }
  const later = lecs.filter((l) => !l.done && l.from && l.from > today);
  const each = new Map(); for (const l of later) each.set(l.from, (each.get(l.from) || 0) + 1);
  // Those of the student's own classes, on several days of the week or all within the week that was given, have their days already.
  const byClass = new Set(later.map((l) => dow(l.from))).size > 1 || (M.byWeek(s) && later.every((l) => l.from <= s.by));
  const was = later.length && !byClass ? { weekly: true, given: lecs.length - later.length, per: Math.max(...each.values()), dow: dow(later[0].from) } : { weekly: false };
  return { ...d, count: lecs.length, done: lecs.filter((l) => l.done).length, given: lecs.length, ...was, was, perSet: was.weekly };
}

export function draftProblem(d, today) {
  if (!d.name.trim()) return 'اكتب اسم المادة.';
  const dated = isDated(d);
  if (dated && d.id && (d.next ? !d.exam && !d.touched && !d.titles.trim() : d.exam === d.wasExam && d.exam <= today)) return ''; // nothing new yet: a new name is fine
  if (dated) {
    if (!d.exam) return `حدّد موعد اختبار ${d.name}، أو خلّها على راحتك.`;
    if (!valid(d.exam)) return 'تاريخ الاختبار غير صحيح.';
    if (d.exam <= today) return `اختبار ${d.name} لازم يكون بعد اليوم.`;
    if (diff(today, d.exam) > 380) return 'الاختبار أبعد من سنة. اختر تاريخًا أقرب.';
  }
  const n = Math.max(d.count, parseTitles(d.titles, d.mins).length);
  if (n < 1 && dated && !(d.next && (d.ahead || (d.scope === 'all' && d.old)))) return `كم محاضرة ${d.next ? 'جديدة ' : ''}في ${d.name}؟`;
  if (n > 300) return 'الحد 300 محاضرة للمادة الواحدة.';
  return '';
}

// Subjects pasted as text, one a line: a name, and in any order what is known of its exam's date and time, its lectures
// and their minutes. Where some lines say more than a name, those with a name alone are headings. For a week a number at the end
// is that of its lectures, and only a line that ends with a colon is a heading.
const MONTH_WORDS = [['يناير', 'jan'], ['فبراير', 'feb'], ['مارس', 'mar'], ['ابريل', 'apr'], ['مايو', 'may'], ['يونيو', 'jun'], ['يوليو', 'jul'], ['اغسطس', 'aug'], ['سبتمبر', 'sep'], ['اكتوبر', 'oct'], ['نوفمبر', 'nov'], ['ديسمبر', 'dec']];
const pad = (n) => String(n).padStart(2, '0');
export function parseSchedule(text, today, tone = 0, week = false) {
  const out = [];
  for (const raw of String(text || '').split(/\r?\n/)) {
    let line = westernDigits(raw).replace(/[إأآ](?=بريل|غسطس|كتوبر)/g, 'ا').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim();
    if (!line) continue;
    const take = (re) => { const m = line.match(re); if (m) line = line.replace(m[0], ' '); return m; };
    const place = (d, m, y) => { // no year: the next time this day comes
      const year = y ? (y < 100 ? 2000 + y : y) : +today.slice(0, 4);
      let s = `${year}-${pad(m)}-${pad(d)}`;
      if (!y && valid(s) && s < today) s = `${year + 1}-${pad(m)}-${pad(d)}`;
      return valid(s) ? s : '';
    };
    let exam = ''; let m;
    if ((m = take(/(\d{4})\s*[-/.]\s*(\d{1,2})\s*[-/.]\s*(\d{1,2})/))) exam = place(+m[3], +m[2], +m[1]);
    else if ((m = take(/(\d{1,2})\s*[-/.]\s*(\d{1,2})(?:\s*[-/.]\s*(\d{4}|\d{2}))?(?![\d:])/))) exam = place(+m[1], +m[2], m[3] ? +m[3] : 0);
    else if ((m = take(new RegExp(`(\\d{1,2})\\s*(${MONTH_WORDS.map((w) => `${w[0]}|${w[1]}[a-z]*`).join('|')})\\s*(\\d{4})?`, 'i')))) exam = place(+m[1], MONTH_WORDS.findIndex((w) => m[2] === w[0] || m[2].toLowerCase().startsWith(w[1])) + 1, m[3] ? +m[3] : 0);
    const time = take(/(\d{1,2}):(\d{2})\s*(ص|صباحا|صباحًا|م|مساء|مساءً|am|pm)?(?![\u0600-\u06ffa-z])/i);
    const lecs = take(/(\d{1,3})\s*(?:محاضرات|محاضرة|محاضره|lectures?|lecs?)/i);
    const mins = take(/(\d{1,3})\s*(?:دقيقة|دقيقه|دقائق|د|minutes?|mins?)(?![\u0600-\u06ffa-z])/i);
    const last = week && !lecs && take(/(?:^|\s)[x×]?\s*(\d{1,2})\s*$/i); if (week && /[:：]\s*$/.test(line)) continue;
    const name = M.clean(line.replace(/(?:^|\s)(?:يوم\s+)?(?:الأحد|الاحد|الاثنين|الإثنين|الثلاثاء|الأربعاء|الاربعاء|الخميس|الجمعة|السبت)(?=\s|$|[،,|\-–:])/g, ' ').replace(/(?:^|\s)(?:اختبار|الساعة|بتاريخ|تاريخ)(?=\s|$)/g, ' ').replace(/[|\t،,;:()\-–—]+/g, ' '), 80);
    if (!name) continue;
    let at = null; const bare = !week && !exam && !lecs; const n = lecs || last;
    if (time) { let h = +time[1]; const pm = /^(م|مساء|pm)/i.test(time[3] || ''); if (pm && h < 12) h += 12; if (!pm && time[3] && h === 12) h = 0; if (h < 24 && +time[2] < 60) at = h * 60 + +time[2]; }
    out.push([bare, { name, exam, examAt: at, count: n ? Math.max(1, +n[1]) : week ? WEEK_COUNT : 10, mins: mins ? Math.max(5, +mins[1]) : 45 }]);
  }
  const heads = out.some(([bare]) => !bare);
  return out.filter(([bare]) => !(bare && heads)).map(([, d], i) => ({ ...blankDraft(tone + i), ...d }));
}

// Subjects and lectures a draft would create or change, before any day is chosen for them.
export function draftChanges(book, d, today, now = Date.now()) {
  const id = d.id || `s${d.key}`;
  const old = d.id ? book.subjects[d.id] : null;
  const subject = { ...(old || { made: now, buffer: null, final: null, kindOf: '', gone: 0 }), id, x: 0, name: M.clean(d.name, 80), tone: d.tone };
  const dated = isDated(d); if (d.next && dated && !d.exam) return [['subjects', subject]];
  Object.assign(subject, { exam: dated ? d.exam : '', examAt: dated ? d.examAt : null, rate: d.rate || PACE, by: d.how === 'week' ? d.by : '' }, d.next ? { since: old.exam, setAt: now } : {});
  const tasks = new Map(); const put = (t) => tasks.set(t.id, t);
  const titles = parseTitles(d.titles, d.mins);
  const all = M.lecturesOf(book, id, true); // `have` are those for the exam being set
  const have = d.next ? [] : M.lecturesOf(book, id);
  const want = Math.max(d.count, have.length && titles.length ? have.length + titles.length : titles.length);
  const blank = { kind: 'lec', subj: id, x: 0, note: '', date: today, done: 0, doneOn: null };
  const gone = new Set(); const added = [];
  if (want > have.length) {
    const units = M.lectureUnits({ id, count: want - have.length, mins: d.mins, titles, startAt: all.reduce((m, l) => Math.max(m, l.n + 1), 0), today });
    // Lectures studied before the subject was added count as done, long enough ago to need no short review.
    const long = add(today, -14); const known = old ? 0 : Math.min(d.before || 0, units.length);
    units.forEach((u, i) => { const t = { ...blank, ...u, ...(d.froms?.[i] ? { from: d.froms[i] } : {}), ...(i < known ? { date: long, done: now, doneOn: long } : {}) }; put(t); added.push({ key: u.id, parts: [t] }); });
  } else {
    // Fewer lectures: the last unfinished ones go.
    for (const l of have.filter((x) => x.parts.every((t) => !t.done)).reverse().slice(0, have.length - want)) { gone.add(l.key); for (const t of l.parts) put({ ...t, x: 1 }); }
  }
  if (old && !d.next && d.mins !== d.wasMins) {
    // A new length re-joins cut lectures: the first part takes the whole new time and the others go.
    for (const l of have) if (!gone.has(l.key) && l.parts.every((t) => !t.done)) l.parts.forEach((t, i) => put(i ? { ...t, x: 1 } : { ...t, mins: d.mins, t: null }));
  }
  // Each lecture waits for the day it is given. Set again only when the student changed how they come.
  const was = d.was || { weekly: false };
  const asWas = d.weekly === was.weekly && (!d.weekly || ['given', 'per', 'dow'].every((k) => d[k] === was[k]));
  if (!d.froms && (!asWas || (d.weekly && want !== have.length))) {
    const drip = d.weekly ? { given: d.given, per: d.per, dow: d.dow } : null;
    [...have.filter((l) => !gone.has(l.key)), ...added].forEach((l, i) => {
      const on = M.givenOn(i, drip, today);
      for (const t of l.parts) { const it = tasks.get(t.id) || t; const from = on || (asWas && it.from <= today ? it.from : null); if (!it.done && !it.x && (it.from || null) !== (from || null)) put({ ...it, from }); } // a day that has passed is still the day of its class
    });
  }
  // An exam on the new ones only: what was left stays behind the last exam.
  if (d.next && d.scope !== 'all') for (const l of all) for (const t of l.parts) if (!t.done && t.date >= old.exam && !M.beyond(old, t)) put({ ...t, date: add(old.exam, -1) });
  // An exam on everything: what was left comes back, and each finished lecture gets a shorter second look.
  if (d.next && d.scope === 'all') for (const l of all) {
    if (isBeyond(old, l)) continue;
    if (l.done) { const key = `${l.key}*${subject.exam || today}`; put({ ...blank, id: key, lec: key, n: l.n, o: 0, t: null, at: null, from: null, mins: d.again, title: `مراجعة ${l.title || `المحاضرة ${l.n + 1}`}`, again: 1 }); }
    else for (const t of l.parts) if (!t.done) put({ ...t, date: today, at: null });
  }
  return [['subjects', subject], ...[...tasks.values()].map((t) => ['tasks', t])];
}
export function dropSubject(book, id) {
  const s = book.subjects[id];
  return s ? [['subjects', { ...s, x: 1 }], ...M.tasksOf(book).filter((t) => t.subj === id && t.kind !== 'own').map((t) => ['tasks', { ...t, x: 1 }]), ...M.live(book.cards).filter((c) => c.subj === id).map((c) => ['cards', { ...c, subj: '' }])] : [];
}

// ---- «هالأسبوع»: a few subjects, how many lectures of each, and the days they are for ---------------
export const WEEK_COUNT = 3; // lectures, until the student says
// The day the week ends for whoever plans it today: its Saturday, or a week from now once less than four days of it are left.
export const weekEnd = (today) => add(today, dow(today) < 4 ? 6 - dow(today) : 6);
export const { sameName } = M;
const own = (book) => M.subjectsOf(book).filter((s) => !isExample(s.id));
// Whoever has nothing yet, or gave a week before, is asked for a week first; whoever has only whole subjects for one of those.
export const plansWeeks = (book) => { const l = own(book); return !l.length || l.some(M.byWeek); };
const blankRow = (tone) => ({ ...blankDraft(tone), how: 'week', count: WEEK_COUNT });
// The first colour that no subject and none of these drafts has. When all are taken they begin again.
export function freshTone(book, drafts = []) {
  const used = [...M.subjectsOf(book), ...drafts].map((x) => x.tone); for (let i = 0; i < M.TONES; i++) if (!used.includes(i)) return i;
  return used.length % M.TONES;
}
export const inFreshTones = (book, drafts, got) => got.reduce((out, g) => [...out, { ...g, tone: freshTone(book, [...drafts, ...out]) }], []);
// The rows of the week: the subjects that were given a week before, with nothing new yet, then what the student has typed.
export function weekRows(book, typed = []) {
  const old = own(book).filter(M.byWeek).map((s) => {
    const { count = 0, titles = '', files, touched, froms } = typed.find((d) => d.id === s.id) || {};
    return { ...blankRow(s.tone), key: s.id, id: s.id, name: s.name, left: M.lecturesOf(book, s.id).filter((l) => !l.done).length, count, titles, files, touched, froms };
  });
  const rows = [...old, ...typed.filter((d) => !d.id)];
  while (!old.length && rows.length < 3) rows.push(anotherRow(book, rows));
  return rows;
}
export const anotherRow = (book, rows) => blankRow(freshTone(book, rows));
// A row left empty is no subject, nor is there anything to do for one that has nothing new and nothing left.
export const isTyped = (r) => (r.id ? r.count > 0 : !!r.name.trim() || !!r.touched) || !!r.titles.trim() || !!r.files?.length;
export const isWritten = (r) => isTyped(r) || r.left > 0;
// What was pasted, or read from a photo, goes to the row of its subject, or to a new one.
export function fillRows(book, rows, got) {
  const out = rows.filter((r) => r.id || isTyped(r));
  for (const g of got) {
    const i = out.findIndex((r) => sameName(r.name, g.name)); const more = { count: g.count, titles: g.titles, touched: true };
    if (i < 0) out.push({ ...g, how: 'week', touched: true, tone: freshTone(book, out) }); else out[i] = { ...out[i], ...more };
  }
  return out;
}
// The rows follow the sentence while it is typed. Only what changed in it since the last key changes in them, so what the student
// sets by hand meanwhile stays: `said` marks a row that is the sentence's own.
export function sayRows(book, rows, was, got) {
  const at = (l, name) => l.findIndex((x) => sameName(x.name, name)); const out = rows.filter((r) => r.id || isTyped(r)); const empty = rows.filter((r) => !r.id && !isTyped(r)); const spare = [];
  for (const b of was.filter((x) => at(got, x.name) < 0)) {
    const i = at(out, b.name); if (i < 0) continue;
    if (!out[i].id) { if (out[i].said) spare.push(out[i].key); } else if (out[i].count === (b.count || WEEK_COUNT)) out[i] = { ...out[i], count: 0 };
  }
  for (const g of got) {
    const b = was[at(was, g.name)]; if (b && b.count === g.count) continue;
    const i = at(out, g.name); const count = g.count || WEEK_COUNT;
    if (i >= 0) { if (g.count || b || !out[i].count) out[i] = { ...out[i], count, touched: true }; continue; }
    const j = out.findIndex((r) => r.key === spare[0]); if (j >= 0) { spare.shift(); out[j] = { ...out[j], name: g.name, count }; } else out.push({ ...(empty.shift() || anotherRow(book, out)), name: g.name, count, said: true, touched: true });
  }
  return weekRows(book, [...out.filter((r) => !spare.includes(r.key)), ...empty].map((r) => ({ ...r })));
}
// The rows from the student's classes: a lecture for each class of the week, to be studied from the day it is given (`froms`).
// `again` is for when the week ends on another day: then only what came from the classes, and was left as it came, follows.
export function classRowsOf(book, rows, today, by, again = false) {
  const asGiven = (r) => r.froms && r.count === r.froms.length; const out = rows.filter((r) => r.id || (isTyped(r) && !(again && asGiven(r))));
  for (const c of courses(book)) {
    const i = out.findIndex((r) => sameName(r.name, c.name)); const had = rows.find((r) => r.froms && sameName(r.name, c.name)); if (again && (!had || !asGiven(had))) continue;
    const froms = classDays(book, c.name, today, by); const it = { froms, count: froms.length, touched: true, said: false };
    if (i >= 0) out[i] = froms.length || out[i].id ? { ...out[i], ...it } : out[i]; else if (froms.length) out.push({ ...(had || blankRow(c.tone)), name: c.name, ...it });
  }
  return weekRows(book, out);
}
export const knownNames = (book, rows) => [...own(book).map((s) => s.name), ...rows.filter((r) => !r.id && !r.said && r.name.trim()).map((r) => r.name)];
// What a row becomes: a new subject, or more lectures of one the student has. Before an exam they are laid as the others are, and
// a whole subject that is under way keeps its pace.
export function weekDraft(book, r, { by: until, mins }, today) {
  const s = r.id ? subjectOf(book, r.id) : own(book).find((x) => sameName(x.name, r.name));
  if (!s) return { ...r, how: 'week', by: until, mins };
  const d = draftOf(book, s, today); const how = s.exam > today ? 'exam' : M.isFree(s) && !s.by && d.count > d.done ? 'free' : 'week';
  return { ...d, key: r.key, tone: r.id ? r.tone : d.tone, how, by: until, count: (d.next ? 0 : d.count) + r.count, titles: r.titles, files: r.files, froms: r.froms, mins, wasMins: mins };
}
// The day for what is added now: the end of the week that is under way, while two days or more of it are to come.
export const nextEnd = (book, today) => { const by = own(book).filter((s) => M.byWeek(s) && M.lecturesOf(book, s.id).some((l) => !l.done)).reduce((m, s) => (s.by > m ? s.by : m), ''); return by && diff(today, by) > 1 ? by : weekEnd(today); };
// How long the lectures of the student's weeks are: as they were the last time.
export const usualMins = (book) => { const [s] = own(book).filter(M.byWeek).sort((a, b) => b.made - a.made); return s ? draftOf(book, s).mins : 45; };
// How the lectures of a subject without an exam go, in words.
export const manner = (s, today) => (!(s.by >= today) ? 'على راحتك' : diff(today, s.by) < 8 ? 'هالأسبوع' : `إلى ${relDay(s.by, today)}`);

// ---- cards ----------------------------------------------------------------------------------------
// One card a line: «question | answer», a tab, «::», or a question mark followed by a dash.
export function parseCards(text) {
  return String(text || '').split(/\r?\n/).map((line) => {
    const l = line.trim(); let q = ''; let a = '';
    const cut = l.match(/^(.+?)\s*(?:\||\t|::)\s*(.+)$/) || l.match(/^(.+?[؟?])\s*[-–—:]\s*(.+)$/);
    if (cut) [, q, a] = cut;
    return { q: M.clean(q, 600), a: M.clean(a, 3000) };
  }).filter((c) => c.q && c.a);
}

// ---- planning -----------------------------------------------------------------------------------
// Is there a day that has more time than it had?
function opened(book, base, today) {
  const was = M.plannerPrefs(book); const is = M.plannerPrefs(base); const time = (p, d, caps) => (p.off.includes(d) ? 0 : caps[d]); const fast = (p) => p.fast || p.cap;
  return [0, 1, 2, 3, 4, 5, 6].some((d) => time(is, d, is.cap) > time(was, d, was.cap) || time(is, d, fast(is)) > time(was, d, fast(was))) || was.except.some((d) => d >= today && !is.except.includes(d));
}
// The new schedule and every record it changes. `also` are changes to make first (new subjects, days off), and `fresh` is a
// subject whose lectures forget the days they had.
export function replan(book, today, minute, { keep = true, also = [], prefs = null, fresh = null } = {}) {
  let base = M.withChanges(book, also.map(([k, r]) => [k, M.cleanRecord(k, r.id, r)]).filter(([, r]) => r));
  if (prefs) base = { ...base, prefs: M.cleanPrefs({ ...base.prefs, ...prefs }) };
  const off = offShut(book, base, today, minute); base = M.withChanges(base, off); // what is to be handed in leaves a day that was closed
  const input = M.plannerInput(base, today, minute);
  // A lecture that did not exist a moment ago has no day to stay close to. Nor has one whose subject was just given an exam
  // or relieved of it, or goes at another pace; or, in a week, has more lectures than it had. And where time has opened up, those
  // that were waiting for it are laid anew.
  const more = opened(book, base, today) || also.some(([k, r]) => k === 'subjects' && r.x);
  const goes = new Map(input.free.map((s) => [s.id, s])); const grown = new Set(input.units.filter((u) => !book.tasks[u.id] || book.tasks[u.id].x).map((u) => u.subj));
  const anew = (id) => {
    const s = book.subjects[M.real(id)]; const is = goes.get(id); if (id === fresh || !s || s.x) return true; if (!is) return !s.exam;
    const was = M.paceOf(s, today); return more || !!s.exam || is.rate !== was.rate || is.by !== was.by || (!!is.by && grown.has(id));
  };
  for (const u of input.units) if (!book.tasks[u.id] || book.tasks[u.id].x || anew(u.subj)) u.day = undefined;
  const plan = makePlan({ ...input, keep });
  const moves = M.planChanges(base, plan, today);
  const byId = new Map();
  for (const [k, r] of [...also, ...off, ...moves]) byId.set(`${k}/${r.id}`, [k, r]); // the last word on a record wins
  const changes = [...byId.values()];
  return { input, plan, changes, book: M.withChanges(base, moves.map(([k, r]) => [k, M.cleanRecord(k, r.id, r)])), moved: moves.filter(([, r]) => r.kind === 'lec' && !r.x).length };
}
// The last exam ahead, or today when there is none.
export const lastExam = (book, today) => M.subjectsOf(book).reduce((m, s) => (s.exam > m ? s.exam : m), today);
export function horizon(book, today, max = 400) {
  let last = lastExam(book, today);
  for (const t of M.tasksOf(book)) if (!t.done) { const day = t.job && t.due > t.date ? t.due : t.date; if (day > last) last = day; } // the day it is handed in is on the road too
  return Math.min(max, diff(today, last) + 1);
}
export function peakOf(days) {
  let top = null;
  for (const d of days) if (d.open && (!top || d.ratio > top.ratio + 1e-9)) top = d;
  return top;
}

// Ways out of a crunch that no schedule can solve, each tried on the real plan: more time, a rest day given up,
// shorter lectures, or a little of both. The smallest change that is enough is the one offered.
export function shorten(book, mins) {
  const out = [];
  const lecs = new Map();
  for (const t of M.tasksOf(book)) if (t.kind === 'lec' && !M.behind(book, t) && !M.inFree(book, t)) lecs.set(t.lec || t.id, [...(lecs.get(t.lec || t.id) || []), t]);
  for (const parts of lecs.values()) {
    if (parts.some((t) => t.done) || (parts[0].t || parts[0].mins) <= mins) continue;
    parts.sort((a, b) => (a.o || 0) - (b.o || 0)).forEach((t, i) => out.push(['tasks', i ? { ...t, x: 1 } : { ...t, mins, t: null }]));
  }
  return out;
}
export function rescues(book, today, minute) {
  const p = book.prefs;
  const now = replan(book, today, minute);
  const lost = (r) => new Set(r.plan.unplaced.map((u) => u.lec)).size;
  const enough = (r) => !lost(r) && state(r.plan.peak) !== 'crunch';
  const better = (a, b) => lost(a) - lost(b) || a.plan.peak - b.plan.peak;
  if (enough(now)) return { now, list: [] };
  const list = [];
  const add2 = (id, title, res, how = {}) => { if (res && better(res, now) < -0.02) list.push({ id, title, res, enough: enough(res), ...how }); };
  // The first step that is enough; if none is, the last one.
  const least = (steps, run) => {
    let lo = 0; let hi = steps.length - 1; let best = null;
    if (hi < 0) return null;
    const top = run(steps[hi]);
    if (!enough(top)) return { step: steps[hi], res: top };
    best = { step: steps[hi], res: top };
    while (lo < hi) { const mid = (lo + hi) >> 1; const r = run(steps[mid]); if (enough(r)) { hi = mid; best = { step: steps[mid], res: r }; } else lo = mid + 1; }
    return best;
  };
  const more = (extra) => ({ cap: p.cap.map((c) => Math.min(720, c + extra)), off: p.off, ...(p.fastCap ? { fastCap: Math.min(720, p.fastCap + extra) } : {}) });
  const loose = new Set(now.input.free.map((s) => s.id)); // lectures that can wait are not what makes it tight
  const mins = now.input.units.filter((u) => !loose.has(u.subj)).map((u) => u.t || u.mins).sort((a, b) => a - b); const usual = mins[mins.length >> 1] || 45;
  const lengths = []; for (let m = Math.ceil(usual / 5) * 5 - 5; m >= Math.max(15, usual * 0.45); m -= 5) lengths.push(m);

  const time = least([15, 30, 45, 60, 90, 120, 180], (x) => replan(book, today, minute, { prefs: more(x) }));
  add2('time', `زد ${duration(time.step)} في كل يوم مذاكرة`, time.res, { prefs: more(time.step) });

  let day = null;
  for (const d of p.off) {
    const prefs = { cap: p.cap.map((c, i) => (i === d ? Math.max(60, c) : c)), off: p.off.filter((x) => x !== d) };
    const res = replan(book, today, minute, { prefs }); if (!day || better(res, day.res) < 0) day = { title: `ذاكر يوم ${DAYS[d]} بدل الراحة`, res, prefs };
  }
  const last = lastExam(book, today);
  for (const date of M.skipsOf(book).filter((d) => d >= today && d < last).slice(0, 8)) {
    const also = [['skips', { id: date, x: 1 }]];
    const res = replan(book, today, minute, { also }); if (!day || better(res, day.res) < -0.02) day = { title: `افتح ${relDay(date, today)} للمذاكرة`, res };
  }
  if (day) add2('day', day.title, day.res, { prefs: day.prefs });

  const short = least(lengths, (m) => replan(book, today, minute, { also: shorten(book, m) }));
  if (short) add2('short', `خلّ المحاضرة ${duration(short.step)} بدل ${duration(usual)}`, short.res);

  const mix = lengths.length && least([1, 2, 3, 4, 5, 6].filter((k) => lengths[k - 1]), (k) => replan(book, today, minute, { also: shorten(book, lengths[k - 1]), prefs: more(k * 15) }));
  if (mix && mix.step * 15 < time.step) add2('mix', `زد ${duration(mix.step * 15)} في اليوم، وخلّ المحاضرة ${duration(lengths[mix.step - 1])}`, mix.res, { prefs: more(mix.step * 15) });
  return { now, list: list.sort((a, b) => b.enough - a.enough) };
}

// Unfinished personal tasks from past days come to today; lectures are spread over the days ahead.
export const missedOwn = (book, today) => M.overdue(book, today).filter((t) => t.kind === 'own').map((t) => ['tasks', { ...M.unbound(t), date: today, at: null }]);
export const catchUp = (book, today, minute) => replan(book, today, minute, { also: missedOwn(book, today) });

// What the pages show of the days ahead. `glance` costs nothing and follows every tap at once; `outlook` also
// asks the planner what could be better and how long the student can wait, which takes a slow phone a moment.
export const momentOf = (today, minute) => `${today}/${Math.floor(minute / 15)}`;
export function glance(book, today, minute) {
  const all = M.forecast(book, today, Math.max(7, horizon(book, today)));
  return { week: M.forecast(book, today, 7, minute), all, late: M.overdue(book, today), peak: peakOf(all) };
}
const memo = { value: null };
export function outlook(book, today, minute) {
  const at = momentOf(today, minute);
  if (memo.value?.of === book && memo.value.at === at) return memo.value;
  const input = M.plannerInput(book, today, minute);
  const next = catchUp(book, today, minute);
  const wait = input.units.length ? safeStart(input) : null;
  const value = { of: book, at, ...glance(book, today, minute), input, next, wait, nextPeak: peakOf(M.forecast(next.book, today, Math.max(7, horizon(next.book, today)))), room: cushions(input, next.plan), news: null };
  value.news = news(book, today, value, minute);
  memo.value = value;
  return value;
}

const load = (d) => (d.todoLecs ? `${lectures(d.todoLecs)} (${duration(d.todo)})` : duration(d.todo));
// In a sentence, the rest of a day is named too when it is a good part of it: «محاضرة ومهام ثانية (2 س 35 د)».
export const others = (d) => (d.todoLecs && d.todo - d.todoLecMins >= 40 ? ' ومهام ثانية' : '');
const loads = (d) => (d.todoLecs ? `${lectures(d.todoLecs)}${others(d)} (${duration(d.todo)})` : duration(d.todo));
// Of today it says what is left, the lectures and the student's own tasks by number: «باقي لك اليوم محاضرة ومهمتين (1 س 45 د)».
const leftToday = (open, all) => {
  const own = open.filter((t) => t.kind === 'own').length; const lecs = new Set(open.filter((t) => t.kind === 'lec').map((t) => t.lec || t.id)).size;
  const what = [lecs && lectures(lecs), own && tasksCount(own)].filter(Boolean).join(' و'); const time = duration(open.reduce((m, t) => m + t.mins, 0));
  return `${open.length < all.length ? 'باقي لك' : 'عندك'} اليوم ${what ? `${what} (${time})` : time}.`;
};
const verdict = (r) => ({ calm: 'سالك', full: 'مضغوط بس يمشي', crunch: 'فوق طاقتك' }[state(r)]);

// How far ahead of the plan the student is, in words: «سابق بمحاضرتين». Nothing when they are not.
export function lead(book, today, id = null) {
  const e = M.early(book, today, id);
  return e.lecs ? `سابق ${by(lectures(e.lecs))}` : e.own ? `سابق ${by(tasksCount(e.own))}` : '';
}

const SAT = 120; // how long an exam lasts, near enough
// One piece of news: the most useful thing to know right now.
function news(book, today, o, minute) {
  const subjects = M.subjectsOf(book);
  const planned = subjects.filter((s) => s.exam);
  const todayTasks = M.tasksOn(book, today);
  const open = todayTasks.filter((t) => !t.done);
  // Two hours after it began an exam is behind the student, and its gate is crossed the same day.
  const sat = (s) => s.exam === today && s.examAt !== null && s.examAt !== undefined && minute >= s.examAt + SAT;
  const examToday = planned.filter((s) => s.exam === today && !sat(s));
  const examNext = planned.filter((s) => s.exam === add(today, 1));
  const names = (l) => l.map((s) => s.name).join(' و');

  const due = M.live(book.classes).length ? lecturesDue(book, today, nextEnd(book, today)) : 0; const spread = due ? ['week', `وزّع محاضرات ${weekWord(today)}`] : null; // by the student's classes
  if (!planned.length && !M.tasksOf(book).length) {
    if (due) return { id: 'hello', mood: 'calm', title: 'وش بتنجز اليوم؟', text: `في دوامك ${weekWord(today)} ${lectures(due)}. أوزّعها لك على أيامك، وكل وحدة من يوم ما تنعطى.`, act: spread, also: ['task', 'أضف مهمة'] };
    return { id: 'hello', mood: 'calm', title: 'وش بتنجز اليوم؟', text: 'أضف مهمة وخلّصها، أو حط مواد هالأسبوع وأوزّع محاضراتها على أيامك. ما يحتاج موعد اختبار.', act: ['task', 'أضف مهمة'], also: ['build', 'أضف مادة'] };
  }
  const lost = o.next.plan.unplaced.filter((u) => { const s = subjectOf(book, u.subj); return s && s.exam > today; });
  if (lost.length) {
    const s = subjectOf(book, lost[0].subj);
    return { id: 'lost', mood: 'crunch', title: `ما بقي يوم متاح قبل اختبار ${s.name}`, text: `${lectures(new Set(lost.map((u) => u.lec)).size)} بدون يوم، لأن الأيام الباقية راحة أو مستثناة.`, act: ['rescue', 'شوف الحلول'], also: ['adjust', 'عدّل أيامي'] };
  }
  const missed = o.late.filter((t) => t.kind === 'lec');
  if (missed.length) {
    const top = o.nextPeak;
    return { id: 'late', mood: top && state(top.ratio) === 'crunch' ? 'crunch' : 'full', title: `فاتتك ${lectures(new Set(missed.map((t) => t.lec)).size)}`, text: top ? `لو أوزّعها على أيامك الجاية، يصير أثقل يوم ${relDay(top.date, today)}: ${loads(top)}، ${verdict(top.ratio)}.` : 'أوزّعها على أيامك وتكمل من هنا.', act: ['catch', 'وزّعها'], also: ['preview', 'شوف التوزيع أول'] };
  }
  if (examToday.length) {
    const s = examToday[0];
    return { id: 'exam', mood: 'done', title: `اليوم اختبار ${names(examToday)}`, text: `${s.examAt !== null && s.examAt !== undefined ? `الساعة ${hourWords(s.examAt)}. ` : ''}موفّق. مرّ على ملاحظاتك وخذ نفس.`, act: ['notes', 'ملاحظاتي', s.id] };
  }
  // What is handed in today, or tomorrow, and is not finished yet.
  const handIn = (day, id, then) => {
    const jobs = M.dueOn(book, day); if (!jobs.length) return null;
    const parts = jobs.flatMap((j) => j.open).sort(M.taskOrder); const one = jobs.length < 2; const left = duration(jobs.reduce((m, j) => m + j.left, 0));
    return { id, mood: 'full', title: `${relDay(day, today)} تسليم ${jobs.slice(0, 2).map(nameOf).join(' و')}${jobs.length > 2 ? ` و${jobs.length - 2} غيرها` : ''}`, text: `باقي ${one ? 'منها' : 'لك'} ${one && parts.length > 1 ? `${leftCount(jobs[0])}، ` : ''}${left}. ${then}`, act: ['begin', 'ابدأ فيها', parts[0].id] };
  };
  const dueNow = handIn(today, 'due', 'خلّصها أول شي.'); if (dueNow) return dueNow;
  const heavy = o.all.filter((d) => d.open && state(d.ratio) === 'crunch');
  if (heavy.length) {
    const top = heavy.reduce((a, b) => (b.ratio > a.ratio ? b : a));
    const after = o.nextPeak;
    if (after && after.ratio < top.ratio - 0.04 && o.next.changes.length) {
      return { id: 'crunch', mood: 'crunch', day: top.date, title: `زحمة ${relDay(top.date, today)}: ${load(top)}`, text: `أقدر أخفّفها: يصير أثقل يوم عندك ${loads(after)}، ${verdict(after.ratio)}.`, act: ['catch', 'خفّفها'], also: ['preview', 'شوف التوزيع أول'] };
    }
    const own = after && (o.input.fixed[after.date] || 0) > after.cap; // the student's own tasks fill the day, not the lectures
    return { id: 'tight', mood: 'crunch', day: top.date, title: `زحمة ${relDay(top.date, today)}: ${load(top)}`, text: own ? 'مهامك في هذا اليوم أكثر من وقته. انقل شيئًا منها ليوم ثاني.' : 'وزّعتها بأخف شكل ممكن وباقي أكثر من طاقتك. جهّزت لك حلول، وتشوف نتيجة كل حل قبل ما تختار.', act: own ? ['adjust', 'عدّل وقتي'] : ['rescue', 'شوف الحلول'], also: own ? null : ['adjust', 'عدّل أيامي'] };
  }
  if (examNext.length) return { id: 'eve', mood: 'full', title: `بكرة اختبار ${names(examNext)}`, text: open.length ? `باقي لك اليوم ${duration(open.reduce((m, t) => m + t.mins, 0))}. خلّصها ونم بدري.` : 'خلّصت اللي عليك. نم بدري وموفّق.', act: M.live(book.cards).some((c) => examNext.some((s) => s.id === c.subj)) ? ['cards', 'مرّ على البطاقات'] : ['notes', 'ملاحظاتي', examNext[0].id] };
  const dueNext = handIn(add(today, 1), 'dueNext', 'خلّصها اليوم وارتاح.'); if (dueNext) return dueNext;
  const crossed = subjects.find((s) => s.exam && (diff(s.exam, today) === 1 || sat(s)));
  if (crossed) return { id: 'crossed', mood: 'done', title: `عبرت بوابة ${crossed.name}`, text: 'إذا لها اختبار ثاني، حدّد موعده وأوزّع لك محاضراته الجديدة. أو كمّلها على راحتك.', act: ['next', 'كمّل المادة', crossed.id] };
  // A task of the student that was not done on its day is still there to be done, and no harm in that.
  if (o.late.length) return { id: 'left', mood: 'calm', title: `باقي لك ${tasksCount(o.late.length)} من ${o.late.every((t) => t.date === add(today, -1)) ? 'أمس' : 'قبل'}`, text: 'أنقلها لليوم وتكمل من هنا.', act: ['catch', 'انقلها لليوم'] };
  const said = lead(book, today); const good = said ? `وضعك كويس، ${said}` : '';
  const next = nextAhead(book, today); const more = next ? ['ahead', 'استبق بمحطة'] : null;
  // Whoever gives a week at a time is asked for the next one when this one is done, or its days are over.
  const weeks = subjects.filter(M.byWeek); const fresh = spread || (weeks.length ? ['build', 'محاضرات هالأسبوع'] : null); const over = weeks.length && weeks.every((s) => s.by < today);
  const allDone = weeks.length && !o.input.units.length && !planned.some((s) => s.exam > today);
  if (todayTasks.length && !open.length) {
    if (allDone) return { id: 'done', mood: 'done', title: over ? 'خلّصت كل المحاضرات' : 'خلّصت محاضرات هالأسبوع', text: `${good || 'وضعك كويس'}. ارتاح، ومتى ما نزلت لك محاضرات جديدة حطها وأوزّعها لك.`, act: fresh };
    const t = o.week[1];
    return { id: 'done', mood: 'done', title: 'خلّصت محطات اليوم', text: `${good || 'وضعك كويس'}. ${t && t.open ? `بكرة ${loads(t)}. ارتاح، أو استبق بمحطة منها الآن.` : 'ارتاح، بكرة فاضي.'}`, act: more || spread };
  }
  // An empty day with work still to come: a day off, or one the student has earned.
  if (!todayTasks.length && next && (good || (!o.week[0].off && !planned.some((s) => s.exam > today)))) return { id: 'empty', mood: 'done', title: good || 'يومك فاضي', text: `${good && !o.week[0].off ? 'يومك فاضي لأنك سبقت. ' : ''}ارتاح، أو استبق بمحطة من ${relDay(next.date, today)}.`, act: more };
  const top = o.peak; const w = o.wait; const now = open.length ? leftToday(open, todayTasks) : ''; const heaviest = !top ? '' : top.date === today ? now : `أثقل يوم قدّامك ${relDay(top.date, today)}: ${loads(top)}.`;
  if (!o.input.units.length) {
    const left = planned.filter((s) => s.exam > today); const studied = M.tasksOf(book).some((t) => t.kind === 'lec');
    if (left.length) return { id: 'ready', mood: 'done', title: 'خلّصت كل المحاضرات', text: `باقي على اختبار ${left[0].name} ${daysCount(diff(today, left[0].exam))}. ثبّتها بالبطاقات والمراجعات.`, act: ['cards', 'راجع بالبطاقات'] };
    if (open.length) return { id: 'free', mood: 'calm', title: good || `عندك اليوم ${tasksCount(open.length)}`, text: `${good ? `باقي لك اليوم ${tasksCount(open.length)}. ` : ''}${open.length > 1 ? 'خلّصها وحدة وحدة' : 'خلّصها وارتاح'}، وأي شي تخلّصه قبل يومه تسبق به.`, act: spread };
    if (allDone) return { id: 'free', mood: 'done', title: over ? 'خلّصت كل المحاضرات' : 'خلّصت محاضرات هالأسبوع', text: 'وضعك كويس وما باقي عليك شي. إذا نزلت لك محاضرات جديدة حطها وأوزّعها لك.', act: fresh, also: ['task', 'أضف مهمة'] };
    return { id: 'free', mood: 'done', title: studied ? 'خلّصت كل المحاضرات' : 'ما عندك شي اليوم', text: studied ? 'وضعك كويس وما باقي عليك شي. أضف مهمة أو مادة متى ما بغيت.' : 'أضف مهمة إذا بغيت تنجز شي، أو ارتاح.', act: ['task', 'أضف مهمة'], also: ['build', 'أضف مادة'] };
  }
  const slack = !w || w.days === Infinity ? '' : w.days >= 1 ? ` لو تأخرت، آخر يوم آمن تكمل فيه ${relDay(w.date, today)}.` : ' لا تأجّل اليوم: تأجيله يسوي لك زنقة.';
  if (top && state(top.ratio) === 'full') return { id: 'full', mood: 'full', title: 'دربك مضغوط بس يمشي', text: `${good ? `${good}. ` : ''}${heaviest}${slack}` };
  // Without an exam ahead, what is worth knowing is when the lectures end.
  const end = planned.some((s) => s.exam > today) ? '' : M.lastDay(book); const ends = end ? ` على هالمشي تخلّص محاضراتك ${relDay(end, today)}.` : '';
  return { id: 'calm', mood: 'calm', title: good || 'دربك سالك', text: `${(end && now) || heaviest}${slack}${ends}`.trim(), act: over ? fresh : todayTasks.length ? null : more };
}

// ---- calendar export ----------------------------------------------------------------------------
const esc = (s) => plainSpaces(s).replace(/([\\;,])/g, '\\$1').replace(/\r?\n/g, '\\n');
const fold = (line) => { // 75 bytes a line, never inside a letter
  const out = []; let cur = ''; let size = 0;
  for (const ch of line) { const b = new TextEncoder().encode(ch).length; if (size + b > (out.length ? 74 : 75)) { out.push(cur); cur = ''; size = 0; } cur += ch; size += b; }
  return [...out, cur].join('\r\n ');
};
export function calendarFile(book, today, times, now = new Date()) {
  const stampNow = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Darb Saad//AR', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:درب سعّد'];
  const day = (d) => d.replace(/-/g, '');
  const event = (id, date, at, mins, title, note, alarms = []) => {
    lines.push('BEGIN:VEVENT', `UID:${id.replace(/[^\w.:~+-]/g, '')}@darb`, `DTSTAMP:${stampNow}`);
    if (at >= 1440) { date = add(date, 1); at -= 1440; } // after midnight
    if (at === null || at === undefined) lines.push(`DTSTART;VALUE=DATE:${day(date)}`, `DTEND;VALUE=DATE:${day(add(date, 1))}`);
    else lines.push(`DTSTART:${day(date)}T${clock(at).replace(':', '')}00`, `DURATION:PT${mins}M`);
    lines.push(`SUMMARY:${esc(title)}`); if (note) lines.push(`DESCRIPTION:${esc(note)}`);
    for (const when of alarms) lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(title)}`, `TRIGGER:${when}`, 'END:VALARM');
    lines.push('END:VEVENT');
  };
  for (const s of M.subjectsOf(book)) if (s.exam >= today) event(`exam:${s.id}`, s.exam, s.examAt, SAT, `اختبار ${s.name}`, '', s.examAt === null ? ['-P6DT7H', '-PT7H'] : ['-P7D', '-P1D']); // without a time: at 5 in the afternoon, not at midnight
  for (const j of M.jobsOf(book).values()) if (j.open.length && j.due >= today) { const s = subjectOf(book, j.subj); event(`due:${j.id}`, j.due, null, 0, `تسليم ${j.title || 'مهمة'}${s && !j.title.includes(s.name) ? ` (${s.name})` : ''}`, j.note, ['-P1DT7H', '-PT7H']); } // at 5 in the afternoon, two days before and the day before
  const dates = [...new Set(M.tasksOf(book).filter((t) => !t.done && t.date >= today).map((t) => t.date))].sort();
  for (const d of dates) {
    const its = prefsOn(book.prefs, d); const plan = timeline(M.tasksOn(book, d).filter((t) => !t.done), its, null, wallsOn(book, d));
    // The page cannot ring, but the phone's calendar can: before the day's first station, and before any station
    // whose time the student set.
    const list = plan.map(({ t, at }) => ({ t, at: (times ? at : t.at) ?? null })); const timed = list.filter((x) => x.at !== null).sort((a, b) => a.at - b.at);
    const first = times ? timed[0] || list[0] : list.find((x) => x.at === null) || timed[0];
    for (const x of list) {
      const { t, at } = x; const s = subjectOf(book, t.subj);
      const alarm = book.prefs.ring && (x === first || t.at !== null) ? [at === null ? `PT${Math.max(0, its.dayStart - 10)}M` : '-PT10M'] : [];
      const part = t.job ? partOf(book, t) : '';
      event(t.id, d, at, t.mins, `${s ? `${s.name}: ` : ''}${titleOf(book, t)}${part ? ` (${part})` : ''}`, t.note, alarm);
    }
  }
  return [...lines, 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
}

// The prayers of a day, and the student's classes with the pause before and after them.
export const wallsOn = (book, date) => [...prayerWalls(cityOn(book.prefs, date), date), ...M.classesOf(book, dow(date)).map((c) => [c.from - book.prefs.pause, c.to + book.prefs.pause])];
// Clock times for a day's tasks: fixed ones stay, and the others fill the evening around them and around the
// `walls` (prayers and classes), each in one piece. A task too long for a gap lets a shorter one take it.
export function timeline(tasks, prefs, from = null, walls = []) {
  const set = (t) => t.at !== null && t.at !== undefined;
  const fixed = tasks.filter(set).map((t) => ({ t, at: t.at }));
  const busy = [...walls, ...fixed.map(({ t, at }) => [at - prefs.pause, at + t.mins + prefs.pause])].sort((a, b) => a[0] - b[0]);
  const out = [...fixed]; const wait = tasks.filter((t) => !set(t));
  const end = Math.max(1440, prefs.dayEnd);
  let at = Math.max(prefs.dayStart, from ?? 0);
  while (wait.length) {
    const here = busy.find(([a, b]) => at >= a && at < b);
    if (here) { [, at] = here; continue; }
    const next = busy.find(([a]) => a > at);
    const i = next ? wait.findIndex((t) => at + t.mins <= next[0]) : 0;
    if (i < 0) { [, at] = next; continue; }
    const [t] = wait.splice(i, 1);
    out.push({ t, at: at + t.mins <= end ? at : null });
    at += t.mins + prefs.pause;
  }
  return out.sort((a, b) => (a.at ?? 9999) - (b.at ?? 9999));
}

// The schedule as plain words, to send to a friend or keep in notes.
export function planText(book, today, days) {
  const out = [];
  for (const d of M.forecast(book, today, days)) {
    const tasks = M.tasksOn(book, d.date).filter((t) => !t.done); const dues = d.dues.filter((j) => j.open.length);
    if (!tasks.length && !d.exams.length && !dues.length) continue;
    const name = relDay(d.date, today); const date = `${dayName(d.date)} ${dayMonth(d.date)}`;
    out.push('', `${name === date ? date : `${name}، ${name === dayName(d.date) ? dayMonth(d.date) : date}`}${tasks.length ? ` (${duration(tasks.reduce((m, t) => m + t.mins, 0))})` : ''}`);
    for (const s of d.exams) out.push(`*اختبار ${s.name}${s.examAt !== null ? `، ${hourWords(s.examAt)}` : ''}*`); // bold in WhatsApp
    for (const j of dues) out.push(`*تسليم ${j.title || 'مهمة'}*`);
    for (const t of tasks) { const s = subjectOf(book, t.subj); const part = partOf(book, t); out.push(`- ${s ? `${s.name}: ` : ''}${titleOf(book, t)}${part ? `، ${part}` : ''}، ${duration(t.mins)}`); }
  }
  return out.length ? plainSpaces(['جدولي من درب سعّد', ...out].join('\n')) : '';
}
export { state, stateOf };
