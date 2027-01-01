// node test/fuzz.mjs <seed> <runs>
// A student who taps at random for weeks: after every tap the plan has to stay whole and the words have to stay sane.
import * as A from '../js/actions.js';
import * as K from '../js/classes.js';
import * as M from '../js/model.js';
import { add, diff, dow } from '../js/dates.js';
import { exampleChanges, clearExample } from '../js/example.js';
import { LIMIT, PACES, capacityOf } from '../js/planner.js';
const seed0 = +process.argv[2] || 1, runs = +process.argv[3] || 60;
let s = 1; const rnd = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const int = (a, b) => a + Math.floor(rnd() * (b - a + 1)); const pick = (l) => l[int(0, l.length - 1)];
const bad = new Map(); const note = (k, more) => { if (!bad.has(k)) bad.set(k, more); };
const words = (o) => JSON.stringify(o); const ALARM = ['crunch', 'tight', 'lost'];
let steps = 0;
for (let r = 0; r < runs; r++) {
  s = (seed0 * 7919 + r * 104729) & 0x7fffffff; let today = add('2027-01-10', int(0, 300)); let minute = int(300, 1500); let clock = 1e12;
  let book = M.emptyBook(); const trail = []; const undo = [];
  const put = (changes, prefs) => { const before = book; undo.push(before); const next = M.withChanges(book, changes.map(([k, x]) => [k, { ...x, u: ++clock }])); book = prefs ? { ...next, prefs: M.cleanPrefs({ ...next.prefs, ...prefs, u: ++clock }) } : next; };
  const draft = () => { const d = A.blankDraft(int(0, 7)); d.name = pick(['الأحياء', 'الفيزياء', 'اللغة', 'القانون', 'Math 101']); d.exam = add(today, int(1, 50)); d.examAt = rnd() < 0.5 ? null : int(480, 900); d.count = int(1, 26); d.mins = pick([20, 45, 60, 90, 150]); if (rnd() < 0.3) { d.weekly = true; d.given = int(0, d.count); d.per = int(1, 4); d.dow = int(0, 6); } if (rnd() < 0.45) { d.exam = ''; d.rate = pick(PACES); } return d; };
  const acts = {
    subject: () => { const d = draft(); if (A.draftProblem(d, today)) return 'skip'; put(A.replan(book, today, minute, { also: A.draftChanges(book, d, today, clock) }).changes); },
    // «هالأسبوع»: the rows as the form shows them, with new lectures for some and a subject or two more.
    week: () => {
      const rows = A.weekRows(book).map((x) => (x.id && rnd() < 0.5 ? { ...x, count: int(0, 6), titles: rnd() < 0.2 ? 'القلب\nالرئة | 60' : '' } : x)).filter((x) => x.id); const have = new Set(rows.map((x) => x.name));
      for (let i = int(rows.length ? 0 : 1, 3); i > 0; i--) { const name = pick(['الأحياء', 'الفيزياء', 'اللغة', 'القانون', 'Math 101', 'التشريح', 'الأدوية', 'المحاسبة']); if (have.has(name)) continue; have.add(name); rows.push({ ...A.anotherRow(book, rows), name, count: int(1, rnd() < 0.15 ? 40 : 7), touched: true }); }
      const till = { by: rnd() < 0.7 ? A.nextEnd(book, today) : add(today, int(1, 21)), mins: rnd() < 0.5 ? A.usualMins(book) : pick([20, 45, 60, 90, 150]) }; const made = rows.filter(A.isWritten).map((x) => A.weekDraft(book, x, till, today)); if (!made.length || made.some((d) => A.draftProblem(d, today))) return 'skip';
      const before = M.subjectsOf(book).length; put(A.replan(book, today, minute, { also: made.flatMap((d) => A.draftChanges(book, d, today, clock)) }).changes); if (M.subjectsOf(book).length !== before + made.filter((d) => !d.id).length) note('a week made another number of subjects than it had rows', `seed ${seed0} run ${r}: ${trail.slice(-6).join(' > ')} on ${today}`);
      for (const d of made) { const id = d.id || `s${d.key}`; const n = M.lecturesOf(book, id).filter((l) => !l.done).length; if (n < 1 && d.count) note('a row of the week left no lectures', `seed ${seed0} run ${r}: ${trail.slice(-6).join(' > ')} on ${today} ${d.name} ${d.count}`); if (d.how === 'week' && book.subjects[id].by !== till.by) note('a week lost its end', `seed ${seed0} run ${r}: ${trail.slice(-6).join(' > ')} on ${today}`); }
      // Its days are not over their time because of it, and no subject is twice on a day while a day before it has none and has room.
      const mine = new Set(made.filter((d) => d.how === 'week').map((d) => d.id || `s${d.key}`)); for (const d of M.forecast(book, today, diff(today, till.by) + 1)) { const l = M.tasksOn(book, d.date).filter((t) => !t.done && t.kind === 'lec' && mine.has(t.subj)); if (l.length > 1 && d.open && d.ratio > 1 + 1e-9 && !trail.some((x) => ['move', 'own', 'series', 'editSeries', 'ahead', 'tickAny'].includes(x))) note('a day of the week is over its time', `seed ${seed0} run ${r}: ${trail.slice(-6).join(' > ')} on ${today} ${d.date} ${d.mins}/${d.cap}`); }
    },
    // «دوامي»: a timetable, its lectures laid on the week, and the absences.
    classes: () => {
      const rows = K.classRows(book).filter(() => rnd() < 0.7); for (let i = int(1, 3); i > 0; i--) { const from = int(420, 1260); rows.push({ ...K.blankClass(int(0, 7)), name: pick(['الأحياء', 'الفيزياء', 'اللغة', 'القانون', 'Math 101', 'معمل']), days: [0, 1, 2, 3, 4, 5, 6].filter(() => rnd() < 0.3), from, to: from + pick([50, 75, 100, 180]) }); }
      const ok = rows.filter((x) => !K.classProblem(x)); const easy = K.lighter(ok, book.prefs); const prefs = easy && rnd() < 0.5 ? { cap: easy.cap } : null; if (easy && easy.cap.some((c, i) => c > book.prefs.cap[i])) note('a lighter day has more', words(easy));
      const other = ok.some((x) => rnd() < 0.2) ? ok.map((x) => (rnd() < 0.3 ? { ...x, name: pick(['الأحياء', 'التشريح']) } : x)) : ok; put(A.replan(book, today, minute, { also: K.classChanges(book, other, clock), prefs }).changes, prefs); if (K.classChanges(book, K.classRows(book)).length) note('a saved timetable is not settled', words(K.classChanges(book, K.classRows(book)).slice(0, 2)));
    },
    spread: () => {
      const by = rnd() < 0.7 ? A.nextEnd(book, today) : add(today, int(1, 16)); const due = K.lecturesDue(book, today, by); if (!due) return 'skip'; const mins = pick([30, 45, 60]); const rows = A.classRowsOf(book, A.weekRows(book), today, by).filter(A.isWritten); const sum = rows.reduce((m, x) => m + (x.froms || []).length, 0);
      const where = `seed ${seed0} run ${r}: ${trail.slice(-6).join(' > ')} on ${today} until ${by}`; if (sum !== due) note('the rows do not hold what is due', `${where}: ${sum} of ${due}`); const before = M.tasksOf(book).filter((t) => t.kind === 'lec' && !t.done).reduce((m, t) => m + t.mins, 0);
      const wrong = rows.map((x) => A.weekDraft(book, x, { by, mins }, today)).find((d) => A.draftProblem(d, today)); if (wrong) note('a row from the classes cannot be saved', `${where}: ${A.draftProblem(wrong, today)}`);
      put(A.replan(book, today, minute, { also: rows.map((x) => A.weekDraft(book, x, { by, mins }, today)).flatMap((d) => A.draftChanges(book, d, today, clock)) }).changes);
      const after = M.tasksOf(book).filter((t) => t.kind === 'lec' && !t.done).reduce((m, t) => m + t.mins, 0); if (after < before + due * mins) note('lectures of the classes are missing', `${where}: ${before} ${after} ${due}x${mins}`);
      if (K.lecturesDue(book, today, by)) note('the classes ask for the same lectures again', `${where}: ${K.lecturesDue(book, today, by)} of ${due}: ${words(rows.map((x) => [x.name, x.froms]))} ${words(M.subjectsOf(book).filter((x) => K.classDays(book, x.name, today, by).length).map((x) => [x.name, x.by, x.exam, K.classDays(book, x.name, today, by), M.lecturesOf(book, x.id, true).map((l) => [l.parts[0].from, l.parts[0].date, l.done ? 1 : 0])]))}`);
      for (const t of M.tasksOf(book)) if (t.kind === 'lec' && !t.done && t.from && t.date < t.from && t.date >= today && M.inFree(book, t)) note('a lecture stands before its class', `${where}: ${t.id} ${t.date} < ${t.from}`);
    },
    absent: () => { const l = K.courses(book); if (!l.length) return 'skip'; const c = pick(l); if (rnd() < 0.5) { const day = add(today, -int(0, 9)); const on = M.classesOf(book, dow(day)); if (!on.length) return 'skip'; put(K.toggleMissed(book, pick(on), day)); } else put(K.countMissed(c, rnd() < 0.7)); for (const o of K.courses(book)) if (o.count < 0 || o.left > o.most || Number.isNaN(o.left) || /undefined|NaN|-\d/.test(K.leftWords(o) + K.absentWords(o))) note('absences that cannot be', words(o)); },
    edit: () => { const l = M.subjectsOf(book); if (!l.length) return 'skip'; const x = pick(l); const d = A.draftOf(book, x, today); if (rnd() < 0.4) { d.how = 'exam'; d.exam = add(today, int(1, 60)); } else if (rnd() < 0.3) { d.how = 'free'; d.rate = pick(PACES); } else if (rnd() < 0.3) { d.how = 'week'; d.by = rnd() < 0.5 ? A.weekEnd(today) : add(today, int(1, 21)); } if (rnd() < 0.4) d.count = Math.max(1, d.count + int(-3, 4)); if (rnd() < 0.3) d.mins = pick([30, 45, 75]); if (A.draftProblem(d, today)) return 'skip'; put(A.replan(book, today, minute, { also: A.draftChanges(book, d, today, clock) }).changes); },
    drop: () => { const l = M.subjectsOf(book); if (l.length < 2) return 'skip'; const x = pick(l); put(A.replan(book, today, minute, { also: A.dropSubject(book, x.id) }).changes); },
    tick: () => {
      const l = M.tasksOn(book, today); if (!l.length) return 'skip'; const t = pick(l); const was = t.done ? '' : A.outlook(book, today, minute).news.id; put(A.toggleTask(book, t.id, today, ++clock));
      const n = A.outlook(book, today, minute).news; if (was && !ALARM.includes(was) && ALARM.includes(n.id)) note('doing a task raised an alarm', `seed ${seed0} run ${r}: ${trail.slice(-6).join(' > ')} on ${today} at ${minute}: ${was} became ${n.id}: ${n.title} ${n.text}`);
    },
    tickAny: () => { const l = M.tasksOf(book); if (!l.length) return 'skip'; put(A.toggleTask(book, pick(l).id, today, ++clock)); },
    lecture: () => { const l = M.subjectsOf(book); if (!l.length) return 'skip'; const q = M.lecturesOf(book, pick(l).id); if (!q.length) return 'skip'; put(A.toggleLecture(book, pick(q), today, ++clock)); },
    // «كيف هي معك؟»: a word on a finished lecture. Its own subject's short reviews follow, and nothing else moves.
    level: () => {
      const l = M.subjectsOf(book).flatMap((x) => M.lecturesOf(book, x.id)).filter((x) => x.done); if (!l.length) return 'skip'; const one = pick(l); const t = pick(one.parts); const lv = int(0, 3); const own = new Set(one.parts.map((x) => x.id));
      const where = `seed ${seed0} run ${r}: ${trail.slice(-6).join(' > ')} on ${today}: ${one.key} ${lv}`; if (!A.aboutLecture(book, t)) note('a finished lecture is not asked about', where);
      const got = A.rate(book, t, lv, today, minute);
      for (const [k, x] of got.changes) {
        const was = book.tasks[x.id]; if (k !== 'tasks' || (x.kind === 'rev' ? x.subj !== t.subj : !own.has(x.id))) note('a word on a lecture changed something else', `${where} ${words(x)}`);
        if (own.has(x.id) && ['date', 'mins', 'done', 'doneOn', 'n', 'from', 'at'].some((f) => x[f] !== was[f])) note('a word on a lecture moved it', `${where} ${words([was, x])}`); if (was?.done && x.kind === 'rev') note('a finished review was changed by a word', `${where} ${words([was, x])}`);
      }
      put(got.changes); const mine = (b) => M.tasksOf(b).filter((x) => x.kind === 'rev' && !x.done && x.subj === t.subj).map((x) => `${x.date} ${x.mins} ${words(x.refs)}`).sort().join('|');
      const again = A.rate(book, book.tasks[t.id], lv, today, minute); if (mine(again.book) !== mine(book)) note('the same word twice lays other reviews', `${where} ${mine(book)} became ${mine(again.book)}`); if (again.next !== got.next) note('the same word twice names another day', `${where} ${got.next} ${again.next}`);
      const now = M.lecturesOf(book, t.subj).find((x) => x.key === one.key); if (now?.level !== lv) note('the word was not kept', `${where} ${now?.level}`); if (got.next && got.next < today) note('it comes back before today', `${where} ${got.next}`);
    },
    known: () => { const l = M.subjectsOf(book); if (!l.length) return 'skip'; const x = pick(l); const n = M.lecturesOf(book, x.id).length; put(A.replan(book, today, minute, { also: A.knownUpTo(book, x.id, int(1, n || 1), today, ++clock) }).changes); },
    names: () => { const l = M.subjectsOf(book); if (!l.length) return 'skip'; const x = pick(l); const t = A.lectureNames(book, x.id).split('\n').map((y, i) => (rnd() < 0.3 ? `${i + 1}. اسم ${i}${rnd() < 0.3 ? ` | ${pick([25, 60, 80])}` : ''}` : y)); if (rnd() < 0.3) t.push('محاضرة زيادة'); put(A.replan(book, today, minute, { also: A.nameLectures(book, x.id, t.join('\n'), today, ++clock) }).changes); },
    dropTask: () => { const l = M.tasksOf(book); if (!l.length) return 'skip'; put(A.dropTask(book, pick(l).id)); },
    own: () => put([['tasks', { ...M.cleanRecord('tasks', 'x', { id: 'x', title: 'مهمة', date: today, mins: 30 }), id: M.uid(), title: 'مهمة', date: add(today, int(0, 9)), mins: pick([10, 30, 90, 200]), kind: 'own', subj: '', done: 0, x: 0 }]]),
    series: () => { const rec = { ...M.cleanRecord('tasks', 'x', { id: 'x', title: 'ورد', date: today, mins: 30 }), id: M.uid(), date: add(today, int(0, 3)), mins: pick([15, 45]), kind: 'own', subj: '', done: 0, x: 0 }; put(A.replan(book, today, minute, { also: A.repeatTask(rec, pick([1, 7]), int(2, 12), book.prefs.off) }).changes); },
    editSeries: () => { const l = M.tasksOf(book).filter((t) => t.rep && !t.done); if (!l.length) return 'skip'; const t = pick(l); if (rnd() < 0.3) put(A.seriesFrom(book, t).map((x) => ['tasks', { ...x, x: 1 }])); else put(A.replan(book, today, minute, { also: A.editSeries(book, t, { ...t, mins: pick([20, 60]), date: add(t.date, int(0, 2)) }) }).changes); },
    rest: () => { const d = add(today, int(0, 12)); const on = rnd() < 0.7; put(A.replan(book, today, minute, { also: [['skips', { id: d, x: on ? 0 : 1 }]] }).changes); },
    catchUp: () => put(A.catchUp(book, today, minute).changes),
    ahead: () => { const t = A.nextAhead(book, today); if (!t) return 'skip'; put(A.takeAhead(t, today)); if (rnd() < 0.6) put(A.toggleTask(book, t.id, today, ++clock)); },
    move: () => { const l = M.tasksOf(book).filter((t) => !t.done); if (!l.length) return 'skip'; put([['tasks', { ...pick(l), date: add(today, int(0, 6)), at: rnd() < 0.3 ? int(300, 1400) : null }]]); },
    days: () => { const off = [0, 1, 2, 3, 4, 5, 6].filter(() => rnd() < 0.2); const prefs = { off, times: rnd() < 0.7, buffer: int(0, 2) }; const r2 = A.replan(book, today, minute, { keep: false, prefs }); put(r2.changes, prefs); },
    rescue: () => { const l = A.rescues(book, today, minute); const out = Array.isArray(l) ? l : l?.ways || []; if (!out.length) return 'skip'; const w = pick(out); if (w.changes || w.prefs) put(w.changes || [], w.prefs); },
    example: () => put(A.replan(book, today, minute, { also: exampleChanges(today, clock) }).changes),
    clear: () => put(clearExample(book)),
    undo: () => { if (!undo.length) return 'skip'; book = undo.pop(); },
    wait: () => { const n = int(1, 4); today = add(today, n); minute = int(300, 1600); },
    later: () => { minute = Math.min(1679, minute + int(10, 300)); },
  };
  const names = ['classes', 'spread', 'spread', 'absent', 'subject', 'week', 'week', 'week', 'edit', 'edit', 'drop', 'tick', 'tick', 'tick', 'tick', 'tickAny', 'lecture', 'lecture', 'level', 'level', 'level', 'known', 'names', 'dropTask', 'own', 'series', 'editSeries', 'rest', 'rest', 'catchUp', 'catchUp', 'ahead', 'move', 'days', 'rescue', 'example', 'clear', 'undo', 'wait', 'wait', 'wait', 'later'];
  try {
    for (let i = 0; i < 40; i++) {
      const what = i === 0 ? (r % 2 ? 'week' : 'subject') : pick(names); trail.push(what); if (acts[what]() === 'skip') { trail.pop(); continue; } steps++;
      const where = `seed ${seed0} run ${r}: ${trail.slice(-6).join(' > ')} on ${today}`;
      // What moves by itself with the days: once is enough, it touches nothing else, and nothing of a subject without an exam stays behind.
      { const moved = A.slide(book, today); const was = book; book = M.withChanges(book, moved.map(([k, x]) => [k, { ...x, u: (was[k][x.id]?.u || 0) + 1 }]));
        if (A.slide(book, today).length) note('what moved by itself is not settled', `${where} ${words(A.slide(book, today).slice(0, 2))}`);
        for (const [, x] of moved) { const t = was.tasks[x.id]; if (t && !t.x && t.done) note('a finished one was moved by itself', `${where} ${x.id}`); if (!M.isFree(was.subjects[x.subj]) && !(t && t.was)) note('something with an exam was moved by itself', `${where} ${x.id}`); }
        for (const t of M.tasksOf(book)) if (!t.done && t.date < today && M.inFree(book, t) && !M.behind(book, t)) note('a lecture without an exam stays in the past', `${where} ${t.id} ${t.date}`);
        const total = (b) => { const m = {}; for (const t of M.tasksOf(b)) if (t.kind === 'lec') m[t.lec || t.id] = (m[t.lec || t.id] || 0) + t.mins; return words(Object.entries(m).sort()); }; if (total(was) !== total(book)) note('minutes were lost on the way', where); }
      // whole records, that read back as they are
      for (const k of M.KINDS) for (const [id, x] of Object.entries(book[k])) { const c = M.cleanRecord(k, id, x); if (!c) { if (!x.x) note(`${k} record would be thrown away`, `${where} ${words(x)}`); } else if (!x.x) for (const f of Object.keys(c)) if (words(c[f]) !== words(x[f]) && x[f] !== undefined) note(`${k}.${f} reads back differently`, `${where} ${words(x[f])} -> ${words(c[f])}`); }
      if (['subject', 'week', 'edit', 'known', 'names', 'catchUp', 'rest', 'days', 'rescue', 'example'].includes(what)) for (const sub of M.subjectsOf(book)) {
        if (!sub.exam || sub.exam <= today) continue; const every = M.tasksOf(book).filter((t) => t.subj === sub.id && t.kind === 'lec' && !t.done && !M.behind(book, t)); for (const t of every) if (M.beyond(sub, t) && t.date < t.from && t.from > today) note('a later lecture stands before it is given', `${where} ${t.id} ${t.date} from ${t.from}`); const due = every.filter((t) => !M.beyond(sub, t));
        for (const t of due) { if (t.date >= sub.exam && !(sub.exam === add(today, 0))) { const lost = A.outlook(book, today, minute).next.plan.unplaced.length; if (!lost) note('a lecture stands on or after its exam', `${where} ${t.id} ${t.date} exam ${sub.exam}`); } if (t.from && t.date < t.from && t.date >= today) note('a lecture stands before it is given', `${where} ${t.id} ${t.date} from ${t.from} exam ${sub.exam}`); }
        const n0 = new Set(every.map((t) => t.lec || t.id)).size; const mins0 = new Map(); for (const t of every) mins0.set(t.lec, (mins0.get(t.lec) || 0) + t.mins); for (const [k, m] of mins0) { const t0 = every.find((t) => t.lec === k); const did = M.tasksOf(book).filter((t) => t.lec === k && t.done).reduce((a, t) => a + t.mins, 0); if (t0.t && m + did !== t0.t) note('a cut lecture lost minutes', `${where} ${k}: ${m}+${did} of ${t0.t}`); } const prog = M.subjectProgress(book, sub.id); if (prog && prog.done > prog.total) note('more done than there is', `${where} ${words(prog)}`);
      }
      // Right after a plan is made anew, no day is over its limit because of lectures that could wait.
      if (['subject', 'week', 'edit', 'rest', 'days'].includes(what)) for (const d of M.forecast(book, today, 60)) { const loose = M.tasksOn(book, d.date).filter((t) => !t.done && M.inFree(book, t)); if (d.open && d.ratio > LIMIT + 1e-9 && loose.length > 1 && !trail.some((x) => ['move', 'own', 'series', 'editSeries', 'ahead', 'tickAny'].includes(x))) note('a day is over its limit though its lectures could wait', `${where} ${d.date} ${d.mins}/${d.cap} ${words(loose.map((t) => [t.id, t.mins]))}`); }
      if (!M.subjectsOf(book).some((x) => x.exam)) { const x = A.outlook(book, today, minute).news; if (x.id !== 'hello' && /اختبار/.test(`${x.title} ${x.text} ${(x.act || []).join(' ')}`)) note('an exam is spoken of where there is none', `${where}: ${x.title} ${x.text}`); }
      const o = A.outlook(book, today, minute); const n = o.news; const say = `${n.title} ${n.text} ${(n.act || []).join(' ')}`;
      if (/undefined|NaN|null|Infinity|\[object/.test(say)) note('odd words in the news', `${where}: ${say}`);
      if (/-\d/.test(n.title + n.text)) note('a minus in the news', `${where}: ${n.title} ${n.text}`);
      if (n.mood === 'crunch' && ['crunch', 'tight'].includes(n.id) && !o.all.some((d) => d.todo > (d.cap || 120) * LIMIT + 1e-9)) note('a crunch without a day that is too full', `${where}: ${n.title} ${n.text}`);
      // «ما بقي يوم متاح» is said only where the student takes no work on any day that is left.
      if (n.id === 'lost') { const s0 = o.next.plan.unplaced.map((u) => [u, A.subjectOf(book, u.subj)]).find(([, x]) => x && x.exam > today); const prefs = M.plannerPrefs(book); for (let d = [today, s0[0].from || today].sort()[1]; d < s0[1].exam; d = add(d, 1)) if (capacityOf(d, prefs) > 0) { note('a day is left, and the page says there is none', `${where} at ${minute}: ${d} for ${words(s0[0])} exam ${s0[1].exam}`); break; } }
      for (const d of o.week) if (!(d.mins >= 0) || Number.isNaN(d.ratio)) note('a day without a number', `${where} ${words(d)}`);
      const day = M.tasksOn(book, today).filter((t) => !t.done); const line = A.timeline(day, book.prefs, minute, A.wallsOn(book, today)); for (const x of line) if (x.at !== null && x.at !== undefined && x.t.at === null) for (const c of M.classesOf(book, dow(today))) if (x.at < c.to && c.from < x.at + x.t.mins) note('a station stands on a class', `${where}: ${x.at}+${x.t.mins} on ${c.from}-${c.to}`); const at = line.filter((x) => x.at !== null && x.at !== undefined).sort((a, b) => a.at - b.at);
      for (let j = 1; j < at.length; j++) if (at[j].at < at[j - 1].at + at[j - 1].t.mins && at[j].t.at === null && at[j - 1].t.at === null) note('two stations at one time', `${where} ${at[j - 1].at}+${at[j - 1].t.mins} then ${at[j].at}`);
      if (i % 5 === 0) { const txt = A.planText(book, today, 7); if (/undefined|NaN|null/.test(txt)) note('odd words in the copied plan', `${where}: ${txt.slice(0, 300)}`); const cal = A.calendarFile(book, today, book.prefs.times, new Date(`${today}T08:00:00`)); const c = typeof cal === 'string' ? cal : cal?.text || ''; if (/undefined|NaN/.test(c)) note('odd words in the calendar', where); if ((c.match(/BEGIN:VEVENT/g) || []).length !== (c.match(/END:VEVENT/g) || []).length) note('a calendar event left open', where); const again = M.cleanBook(JSON.parse(JSON.stringify(book))); if (words(M.subjectsOf(again).map((x) => x.id)) !== words(M.subjectsOf(book).map((x) => x.id)) || M.tasksOf(again).length !== M.tasksOf(book).length) note('a backup loses something', where); }
    }
  } catch (e) { note(`crash: ${e.message}`, `seed ${seed0} run ${r}: ${trail.slice(-6).join(' > ')} on ${today}\n${e.stack.split('\n').slice(1, 5).join('\n')}`); }
}
console.log(`${steps} taps`); for (const [k, v] of bad) console.log(`NOT OK ${k}\n   ${String(v).slice(0, 700)}`); if (!bad.size) console.log('ALL OK');
