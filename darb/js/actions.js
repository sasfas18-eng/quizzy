// What the student can do, as changes to the book, and what the hoopoe has to say. No page code here.
import { DAYS, add, clock, dayMonth, dayName, daysCount, diff, duration, hourWords, lectures, relDay, tasksCount, valid, westernDigits } from './dates.js';
import { prayerWalls } from './prayers.js';
import { cushions, makePlan, safeStart, state } from './planner.js';
import * as M from './model.js';

export const subjectOf = (book, id) => { const s = book.subjects[id]; return s && !s.x ? s : null; };

// ---- names --------------------------------------------------------------------------------------
export function titleOf(book, t) {
  if (t.kind === 'rev') {
    const ns = reviewed(book, t);
    return ns.length ? `مراجعة ${ns.length === 1 ? 'المحاضرة' : 'المحاضرات'}\u00a0${ns.join('،\u00a0')}` : 'مراجعة سريعة';
  }
  if (t.kind === 'fin') return 'مراجعة ختامية واختبار ذاتي';
  if (t.kind === 'lec') return t.title || `المحاضرة ${t.n + 1}`;
  return t.title || 'مهمة';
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
export function partOf(book, t) {
  if (t.kind !== 'lec' || !t.t || t.t <= t.mins) return '';
  let m = partsCache.get(book.tasks);
  if (!m) {
    m = new Map();
    for (const x of M.tasksOf(book)) if (x.kind === 'lec' && x.t > x.mins) (m.get(x.lec) || m.set(x.lec, []).get(x.lec)).push(x);
    for (const l of m.values()) l.sort((a, b) => a.o - b.o);
    partsCache.set(book.tasks, m);
  }
  const l = m.get(t.lec) || [];
  return l.length > 1 ? `الجزء ${l.findIndex((x) => x.id === t.id) + 1} من ${l.length}` : '';
}

// ---- tasks --------------------------------------------------------------------------------------
export function toggleTask(book, id, today, now = Date.now()) {
  const t = book.tasks[id];
  if (!t) return [];
  if (t.done) return [['tasks', { ...t, done: 0, doneOn: null, date: t.date < today && t.doneOn === today ? today : t.date }]];
  return [['tasks', { ...t, done: now, doneOn: today }]];
}
export function dropTask(book, id) {
  const t = book.tasks[id];
  if (!t) return [];
  // A lecture goes with all its parts.
  if (t.kind === 'lec') return M.tasksOf(book).filter((x) => x.kind === 'lec' && (x.lec || x.id) === (t.lec || t.id)).map((x) => ['tasks', { ...x, x: 1 }]);
  return [['tasks', { ...t, x: 1 }]];
}
// The next lecture waiting on a later day, for a student who finished early.
export function nextAhead(book, today) {
  return M.tasksOf(book).filter((t) => t.kind === 'lec' && !t.done && t.date > today && (!t.from || t.from <= today)).sort(M.taskOrder)[0] || null;
}

// ---- subjects -----------------------------------------------------------------------------------
export const blankDraft = (tone = 0) => ({ key: M.uid(), id: null, name: '', tone: tone % M.TONES, exam: '', examAt: null, count: 10, mins: 45, titles: '', weekly: false, given: 1, per: 2, dow: 0, before: 0 });

// '| 60', a tab, or «60 د» after a title sets that lecture's minutes.
export function parseTitles(text, fallback) {
  const plain = (s) => M.clean(s.replace(/^\s*(?:[-*•–]|[\d٠-٩۰-۹]+\s*[.)\-–ـ])\s*/, ''));
  return String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((line) => {
    const m = line.match(/^(.*?)\s*(?:\||\t)\s*([\d٠-٩۰-۹]{1,3})\s*(?:د|دقيقة|دقائق|min)?\s*$/i);
    return { title: plain(m ? m[1] : line), mins: m ? Math.min(600, Math.max(1, +westernDigits(m[2]))) : fallback };
  });
}

export function draftOf(book, s) {
  const p = M.subjectProgress(book, s.id);
  const open = M.tasksOf(book).find((t) => t.subj === s.id && t.kind === 'lec' && !t.done);
  return { ...blankDraft(s.tone), key: s.id, id: s.id, name: s.name, exam: s.exam, wasExam: s.exam, examAt: s.examAt, count: p.total, had: p.total, done: p.done, mins: open ? open.t || open.mins : 45, wasMins: open ? open.t || open.mins : 45 };
}

export function draftProblem(d, today) {
  if (!d.name.trim()) return 'اكتب اسم المادة.';
  if (d.id && d.exam === d.wasExam && d.exam <= today) return ''; // its exam has passed, or it never had one: a new name is fine
  if (!d.exam) return `حدّد موعد اختبار ${d.name}.`;
  if (!valid(d.exam)) return 'تاريخ الاختبار غير صحيح.';
  if (d.exam <= today) return `اختبار ${d.name} لازم يكون بعد اليوم.`;
  if (diff(today, d.exam) > 380) return 'الاختبار أبعد من سنة. اختر تاريخًا أقرب.';
  const n = Math.max(d.count, parseTitles(d.titles, d.mins).length);
  if (n < 1) return `كم محاضرة في ${d.name}؟`;
  if (n > 300) return 'الحد 300 محاضرة للمادة الواحدة.';
  return '';
}

// An exam timetable pasted as text: one subject a line, in any order: name, date, time, lectures, minutes.
const MONTH_WORDS = [['يناير', 'jan'], ['فبراير', 'feb'], ['مارس', 'mar'], ['ابريل', 'apr'], ['مايو', 'may'], ['يونيو', 'jun'], ['يوليو', 'jul'], ['اغسطس', 'aug'], ['سبتمبر', 'sep'], ['اكتوبر', 'oct'], ['نوفمبر', 'nov'], ['ديسمبر', 'dec']];
const pad = (n) => String(n).padStart(2, '0');
export function parseSchedule(text, today, tone = 0) {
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
    const name = M.clean(line.replace(/(?:^|\s)(?:يوم\s+)?(?:الأحد|الاحد|الاثنين|الإثنين|الثلاثاء|الأربعاء|الاربعاء|الخميس|الجمعة|السبت)(?=\s|$|[،,|\-–:])/g, ' ').replace(/(?:^|\s)(?:اختبار|الساعة|بتاريخ|تاريخ)(?=\s|$)/g, ' ').replace(/[|\t،,;:()\-–—]+/g, ' '), 80);
    if (!name || (!exam && !lecs)) continue;
    let at = null;
    if (time) { let h = +time[1]; const pm = /^(م|مساء|pm)/i.test(time[3] || ''); if (pm && h < 12) h += 12; if (!pm && time[3] && h === 12) h = 0; if (h < 24 && +time[2] < 60) at = h * 60 + +time[2]; }
    out.push({ ...blankDraft(tone + out.length), name, exam, examAt: at, count: lecs ? Math.max(1, +lecs[1]) : 10, mins: mins ? Math.max(5, +mins[1]) : 45 });
  }
  return out;
}

// Subjects and lectures a draft would create or change, before any day is chosen for them.
export function draftChanges(book, d, today, now = Date.now()) {
  const id = d.id || `s${d.key}`;
  const old = d.id ? book.subjects[d.id] : null;
  const out = [['subjects', { ...(old || { made: now, buffer: null, final: null, kindOf: '', gone: 0 }), id, x: 0, name: M.clean(d.name, 80), tone: d.tone, exam: d.exam, examAt: d.examAt }]];
  const titles = parseTitles(d.titles, d.mins);
  const mine = M.tasksOf(book).filter((t) => t.subj === id && t.kind === 'lec');
  const have = new Set(mine.map((t) => t.lec || t.id));
  const want = old ? Math.max(d.count, have.size && titles.length ? have.size + titles.length : 0) : Math.max(d.count, titles.length);
  if (!old || want > have.size) {
    const startAt = mine.reduce((m, t) => Math.max(m, t.n + 1), 0);
    const units = M.lectureUnits({ id, count: want - have.size, mins: d.mins, titles, startAt, today, drip: d.weekly && !old ? { given: d.given, per: d.per, dow: d.dow } : null });
    // Lectures studied before the subject was added count as done, long enough ago to need no short review.
    const long = add(today, -14); const known = old ? 0 : Math.min(d.before || 0, units.length);
    units.forEach((u, i) => out.push(['tasks', { ...u, kind: 'lec', note: '', x: 0, ...(i < known ? { date: long, done: now, doneOn: long, from: null } : { date: today, done: 0 }) }]));
  } else if (want < have.size) {
    // Fewer lectures: the last unfinished ones go.
    const lecs = [...have].map((k) => ({ k, parts: mine.filter((t) => (t.lec || t.id) === k) })).filter((l) => l.parts.every((t) => !t.done)).sort((a, b) => b.parts[0].n - a.parts[0].n);
    for (const l of lecs.slice(0, have.size - want)) for (const t of l.parts) out.push(['tasks', { ...t, x: 1 }]);
  }
  if (old && d.mins !== d.wasMins) {
    // A new length re-joins cut lectures: the first part takes the whole new time and the others go.
    const gone = new Set(out.filter(([, r]) => r.x).map(([, r]) => r.id));
    for (const t of mine) {
      if (t.done || gone.has(t.id)) continue;
      const parts = mine.filter((x) => (x.lec || x.id) === (t.lec || t.id));
      if (parts.some((x) => x.done)) continue;
      out.push(['tasks', t.o ? { ...t, x: 1 } : { ...t, mins: d.mins, t: null }]);
    }
  }
  return out;
}
export function dropSubject(book, id) {
  const s = book.subjects[id];
  return s ? [['subjects', { ...s, x: 1 }], ...M.tasksOf(book).filter((t) => t.subj === id && t.kind !== 'own').map((t) => ['tasks', { ...t, x: 1 }]), ...M.live(book.cards).filter((c) => c.subj === id).map((c) => ['cards', { ...c, subj: '' }])] : [];
}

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
// The new schedule and every record it changes. `also` are changes to make first (new subjects, days off).
export function replan(book, today, minute, { keep = true, also = [], prefs = null } = {}) {
  let base = M.withChanges(book, also.map(([k, r]) => [k, M.cleanRecord(k, r.id, r)]).filter(([, r]) => r));
  if (prefs) base = { ...base, prefs: M.cleanPrefs({ ...base.prefs, ...prefs }) };
  const input = M.plannerInput(base, today, minute);
  // A lecture that did not exist a moment ago has no day to stay close to.
  for (const u of input.units) if (!book.tasks[u.id] || book.tasks[u.id].x) u.day = undefined;
  const plan = makePlan({ ...input, keep });
  const moves = M.planChanges(base, plan, today);
  const byId = new Map();
  for (const [k, r] of [...also, ...moves]) byId.set(`${k}/${r.id}`, [k, r]); // the last word on a record wins
  const changes = [...byId.values()];
  return { input, plan, changes, book: M.withChanges(base, moves.map(([k, r]) => [k, M.cleanRecord(k, r.id, r)])), moved: moves.filter(([, r]) => r.kind === 'lec' && !r.x).length };
}
export const lastExam = (book, today) => M.subjectsOf(book).reduce((m, s) => (s.exam > m ? s.exam : m), today);
export function horizon(book, today, max = 400) {
  let last = lastExam(book, today);
  for (const t of M.tasksOf(book)) if (!t.done && t.date > last) last = t.date;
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
  for (const t of M.tasksOf(book)) if (t.kind === 'lec') lecs.set(t.lec || t.id, [...(lecs.get(t.lec || t.id) || []), t]);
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
  const more = (extra) => ({ cap: p.cap.map((c) => Math.min(720, c + extra)), off: p.off });
  const mins = now.input.units.map((u) => u.t || u.mins).sort((a, b) => a - b); const usual = mins[mins.length >> 1] || 45;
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
  if (short) add2('short', `خلّ المحاضرة ${short.step} د بدل ${usual}`, short.res);

  const mix = lengths.length && least([1, 2, 3, 4, 5, 6].filter((k) => lengths[k - 1]), (k) => replan(book, today, minute, { also: shorten(book, lengths[k - 1]), prefs: more(k * 15) }));
  if (mix && mix.step * 15 < time.step) add2('mix', `زد ${duration(mix.step * 15)} في اليوم، وخلّ المحاضرة ${lengths[mix.step - 1]} د`, mix.res, { prefs: more(mix.step * 15) });
  return { now, list: list.sort((a, b) => b.enough - a.enough) };
}

// Unfinished personal tasks from past days come to today; lectures are spread over the days ahead.
export function catchUp(book, today, minute) {
  const own = M.overdue(book, today).filter((t) => t.kind === 'own').map((t) => ['tasks', { ...t, date: today, at: null }]);
  return replan(book, today, minute, { also: own });
}

const memo = { key: null, at: '', value: null };
export function outlook(book, today, minute) {
  const at = `${today}/${Math.floor(minute / 15)}`;
  if (memo.key === book && memo.at === at) return memo.value;
  const week = M.forecast(book, today, 7, minute);
  const all = M.forecast(book, today, Math.max(7, horizon(book, today)));
  const late = M.overdue(book, today);
  const input = M.plannerInput(book, today, minute);
  const next = replan(book, today, minute);
  const wait = input.units.length ? safeStart(input) : null;
  const value = { week, all, late, input, next, wait, peak: peakOf(all), nextPeak: peakOf(M.forecast(next.book, today, Math.max(7, horizon(next.book, today)))), room: cushions(input, next.plan), news: null };
  value.news = news(book, today, value);
  Object.assign(memo, { key: book, at, value });
  return value;
}

const load = (d) => (d.lecs ? `${lectures(d.lecs)} (${duration(d.mins)})` : duration(d.mins));
const verdict = (r) => ({ calm: 'سالك', full: 'مضغوط بس يمشي', crunch: 'فوق طاقتك' }[state(r)]);

// One piece of news: the most useful thing to know right now.
function news(book, today, o) {
  const subjects = M.subjectsOf(book);
  const planned = subjects.filter((s) => s.exam);
  const todayTasks = M.tasksOn(book, today);
  const open = todayTasks.filter((t) => !t.done);
  const examToday = planned.filter((s) => s.exam === today);
  const examNext = planned.filter((s) => s.exam === add(today, 1));
  const names = (l) => l.map((s) => s.name).join(' و');

  if (!planned.length && !M.tasksOf(book).length) {
    return { id: 'hello', mood: 'calm', title: 'وش عندك اختبارات؟', text: 'أعطني موادك ومواعيدها، وأوزّع لك المحاضرات على أيامك وأنبّهك قبل أي زحمة.', act: ['build', 'ابدأ دربك'], also: ['example', 'شوف مثال'] };
  }
  const lost = o.next.plan.unplaced.filter((u) => { const s = subjectOf(book, u.subj); return s && s.exam > today; });
  if (lost.length) {
    const s = subjectOf(book, lost[0].subj);
    return { id: 'lost', mood: 'crunch', title: `ما بقي يوم متاح قبل اختبار ${s.name}`, text: `${lectures(new Set(lost.map((u) => u.lec)).size)} بدون يوم، لأن الأيام الباقية راحة أو مستثناة.`, act: ['rescue', 'شوف الحلول'], also: ['adjust', 'عدّل أيامي'] };
  }
  if (o.late.length) {
    const lecs = o.late.filter((t) => t.kind === 'lec'); const own = o.late.length - lecs.length;
    const what = lecs.length ? lectures(new Set(lecs.map((t) => t.lec)).size) : tasksCount(own);
    const top = o.nextPeak;
    return { id: 'late', mood: top && state(top.ratio) === 'crunch' ? 'crunch' : 'full', title: `فاتتك ${what}`, text: lecs.length && top ? `لو أوزّعها على أيامك الجاية، يصير أثقل يوم ${relDay(top.date, today)}: ${load(top)}، ${verdict(top.ratio)}.` : 'أنقلها لليوم وتكمل من هنا.', act: ['catch', lecs.length ? 'وزّعها' : 'انقلها لليوم'], also: ['preview', 'شوف التوزيع أول'] };
  }
  if (examToday.length) {
    const s = examToday[0];
    return { id: 'exam', mood: 'done', title: `اليوم اختبار ${names(examToday)}`, text: `${s.examAt !== null && s.examAt !== undefined ? `الساعة ${hourWords(s.examAt)}. ` : ''}موفّق. مرّ على ملاحظاتك وخذ نفس.`, act: ['notes', 'ملاحظاتي', s.id] };
  }
  const heavy = o.all.filter((d) => d.open && state(d.ratio) === 'crunch');
  if (heavy.length) {
    const top = heavy.reduce((a, b) => (b.ratio > a.ratio ? b : a));
    const after = o.nextPeak;
    if (after && after.ratio < top.ratio - 0.04 && o.next.changes.length) {
      return { id: 'crunch', mood: 'crunch', day: top.date, title: `زحمة ${relDay(top.date, today)}: ${load(top)}`, text: `أقدر أخفّفها: يصير أثقل يوم عندك ${load(after)}، ${verdict(after.ratio)}.`, act: ['catch', 'خفّفها'], also: ['preview', 'شوف التوزيع أول'] };
    }
    const own = after && (o.input.fixed[after.date] || 0) > after.cap; // the student's own tasks fill the day, not the lectures
    return { id: 'tight', mood: 'crunch', day: top.date, title: `زحمة ${relDay(top.date, today)}: ${load(top)}`, text: own ? 'مهامك في هذا اليوم أكثر من وقته. انقل شيئًا منها ليوم ثاني.' : 'وزّعتها بأخف شكل ممكن وباقي أكثر من طاقتك. جهّزت لك حلول، وتشوف نتيجة كل حل قبل ما تختار.', act: own ? ['adjust', 'عدّل وقتي'] : ['rescue', 'شوف الحلول'], also: own ? null : ['adjust', 'عدّل أيامي'] };
  }
  if (examNext.length) return { id: 'eve', mood: 'full', title: `بكرة اختبار ${names(examNext)}`, text: open.length ? `باقي لك اليوم ${duration(open.reduce((m, t) => m + t.mins, 0))}. خلّصها ونم بدري.` : 'خلّصت اللي عليك. نم بدري وموفّق.', act: M.live(book.cards).some((c) => examNext.some((s) => s.id === c.subj)) ? ['cards', 'مرّ على البطاقات'] : ['notes', 'ملاحظاتي', examNext[0].id] };
  const crossed = subjects.find((s) => s.exam && diff(s.exam, today) === 1);
  if (crossed) return { id: 'crossed', mood: 'done', title: `عبرت بوابة ${crossed.name}`, text: 'إذا لها اختبار ثاني، حدّد موعده وأوزّع لك محاضراته الجديدة.', act: ['next', 'حدّد الاختبار الجاي', crossed.id] };
  if (todayTasks.length && !open.length) {
    const t = o.week[1];
    const ahead = nextAhead(book, today);
    return { id: 'done', mood: 'done', title: 'خلّصت محطات اليوم', text: t && t.open ? `بكرة ${load(t)}. ارتاح، أو خذ محطة منها الآن.` : 'ارتاح، بكرة فاضي.', act: ahead ? ['ahead', 'خذ محطة زيادة'] : null };
  }
  if (!o.input.units.length) {
    const left = planned.filter((s) => s.exam > today);
    if (left.length) return { id: 'ready', mood: 'done', title: 'خلّصت كل المحاضرات', text: `باقي على اختبار ${left[0].name} ${daysCount(diff(today, left[0].exam))}. ثبّتها بالبطاقات والمراجعات.`, act: ['cards', 'راجع بالبطاقات'] };
    return { id: 'free', mood: 'calm', title: open.length ? `عندك اليوم ${tasksCount(open.length)}` : 'ما عندك شي اليوم', text: 'أضف موادك ومواعيد اختباراتها، وأوزّعها لك.', act: ['build', 'أضف مادة'] };
  }
  const top = o.peak; const w = o.wait;
  const slack = !w || w.days === Infinity ? '' : w.days >= 1 ? ` لو تأخرت، آخر يوم آمن تكمل فيه ${relDay(w.date, today)}.` : ' لا تأجّل اليوم: تأجيله يسوي لك زنقة.';
  if (top && state(top.ratio) === 'full') return { id: 'full', mood: 'full', title: 'دربك مضغوط بس يمشي', text: `أثقل يوم قدّامك ${relDay(top.date, today)}: ${load(top)}.${slack}` };
  return { id: 'calm', mood: 'calm', title: 'دربك سالك', text: `${top ? `أثقل يوم قدّامك ${relDay(top.date, today)}: ${load(top)}.` : ''}${slack}`.trim() };
}

// ---- calendar export ----------------------------------------------------------------------------
const esc = (s) => String(s).replace(/([\\;,])/g, '\\$1').replace(/\r?\n/g, '\\n');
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
    for (const before of alarms) lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(title)}`, `TRIGGER:-P${before}`, 'END:VALARM');
    lines.push('END:VEVENT');
  };
  for (const s of M.subjectsOf(book)) if (s.exam >= today) event(`exam:${s.id}`, s.exam, s.examAt, 120, `اختبار ${s.name}`, '', ['7D', '1D']);
  const dates = [...new Set(M.tasksOf(book).filter((t) => !t.done && t.date >= today).map((t) => t.date))].sort();
  for (const d of dates) {
    const plan = timeline(M.tasksOn(book, d).filter((t) => !t.done), book.prefs, null, prayerWalls(book.prefs.city, d));
    for (const { t, at } of plan) { const s = subjectOf(book, t.subj); event(t.id, d, times ? at : t.at, t.mins, `${s ? `${s.name}: ` : ''}${titleOf(book, t)}`, t.note); }
  }
  return [...lines, 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
}

// Clock times for a day's tasks: fixed ones stay, and the others fill the evening around them and around the
// `walls` (prayer times), each in one piece. A task too long for a gap lets a shorter one take it.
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
    const tasks = M.tasksOn(book, d.date).filter((t) => !t.done);
    if (!tasks.length && !d.exams.length) continue;
    const name = relDay(d.date, today); const date = `${dayName(d.date)} ${dayMonth(d.date)}`;
    out.push('', `${name === date ? date : `${name}، ${name === dayName(d.date) ? dayMonth(d.date) : date}`}${tasks.length ? ` (${duration(tasks.reduce((m, t) => m + t.mins, 0))})` : ''}`);
    for (const s of d.exams) out.push(`*اختبار ${s.name}${s.examAt !== null ? `، ${hourWords(s.examAt)}` : ''}*`); // bold in WhatsApp
    for (const t of tasks) { const s = subjectOf(book, t.subj); const part = partOf(book, t); out.push(`- ${s ? `${s.name}: ` : ''}${titleOf(book, t).replace(/\u00a0/g, ' ')}${part ? `، ${part}` : ''}، ${duration(t.mins)}`); }
  }
  return out.length ? ['جدولي من درب سعّد', ...out].join('\n') : '';
}
export { state };
