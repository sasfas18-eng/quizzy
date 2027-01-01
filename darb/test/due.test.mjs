// A task with the day it is handed in: how it is said, how its work is spread over the days before that one, and what follows.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as A from '../js/actions.js';
import * as J from '../js/jobs.js';
import * as M from '../js/model.js';
import { capacityOf } from '../js/planner.js';
import { add, diff } from '../js/dates.js';
import { deadline, subjectIn } from '../js/say.js';
import { exampleChanges, clearExample } from '../js/example.js';
import { feedOf } from '../js/widget.js';

const T = '2027-01-03'; // a Sunday: 180 minutes a day, and 120 on Thursday and Friday
const NOON = 720; const day = (n) => add(T, n);
const put = (book, changes) => M.withChanges(book, changes.map(([k, r]) => [k, M.cleanRecord(k, r.id, { u: 1, ...r })]));
const own = (id, date, o = {}) => ['tasks', { id, kind: 'own', title: id, date, mins: 30, ...o }];
const draft = (name, count, o = {}) => ({ ...A.blankDraft(), key: name, name, count, ...o });
const study = (b, ...drafts) => A.replan(b, T, NOON, { also: drafts.flatMap((d) => A.draftChanges(b, d, T, 5)) }).book;
// The task as the window and the quick line add it.
let made = 1;
const give = (b, title, due, total, { today = T, minute = NOON, pick = null, ...f } = {}) => A.layJob(b, { title, subj: '', note: '', due, ...f }, J.spread(total, J.daysFor(b, due, today, minute), pick), today, minute, { now: (made += 1000) });
const jobs = (b) => [...M.jobsOf(b).values()]; const laid = (b, n = 0, today = T) => jobs(b)[n].parts.map((t) => `${diff(today, t.date)}:${t.mins}`).join(' ');
const plan = (b, total, due, minute = NOON, pick = null) => { const span = J.daysFor(b, due, T, minute); return [J.spread(total, span, pick).map((p) => `${diff(T, p.date)}:${p.mins}`).join(' '), span.why]; };

// ---- in one line -----------------------------------------------------------------------------------
test('the day it is handed in, and how long it takes, as they are written', () => {
  for (const [text, title, due, mins] of [
    ['واجب الإحصاء تسليمه الخميس ساعتين', 'واجب الإحصاء', 4, 120], ['تسليم التقرير بكرة', 'التقرير', 1, 0], ['بحث التاريخ لين الأحد 3 ساعات', 'بحث التاريخ', 7, 180], ['واجب 3 قبل الخميس', 'واجب 3', 4, 0], ['أسلّم البحث بعد أسبوع', 'البحث', 7, 0],
    ['مشروع البرمجة آخر موعد 15 يناير', 'مشروع البرمجة', 12, 0], ['assignment 2 due thursday 90 min', 'assignment 2', 4, 90], ['واجب الرياضيات موعده الثلاثاء', 'واجب الرياضيات', 2, 0], ['الخميس تسليم الواجب', 'الواجب', 4, 0], ['واجب للخميس', 'واجب', 4, 0],
    ['واجب الفيزياء لبكرة نص ساعة', 'واجب الفيزياء', 1, 30], ['تقرير المختبر تسليمه 12/1 ساعة ونص', 'تقرير المختبر', 9, 90], ['تقرير تسليمه يوم الثلاثاء الجاي ويبيله 4 ساعات', 'تقرير', 2, 240], ['مشروع تخرج ديدلاين نهاية الأسبوع 5 ساعات', 'مشروع تخرج', 4, 300],
    ['واجب الكيمياء تسليمه اليوم | 45', 'واجب الكيمياء', 0, 45], ['واجب تسليمه بعد 3 أيام ثلاث ساعات', 'واجب', 3, 180], ['report by friday 2 hours', 'report', 5, 120], ['عرض الإنجليزي، التسليم: الأربعاء، ساعة إلا ربع', 'عرض الإنجليزي', 3, 45], ['واجب الإحصاء تسليمه ٧/١ ٩٠ دقيقة', 'واجب الإحصاء', 4, 90],
    ['حل 10 مسائل إلى الثلاثاء', 'حل 10 مسائل', 2, 0], ['مراجعة من الأحد إلى الخميس', 'مراجعة', 4, 0], ['سيمنار لغاية يوم ١٠ فبراير', 'سيمنار', 38, 0], ['واجب تسليمه 2027-01-20', 'واجب', 17, 0], ['تسليم الخميس ساعتين', 'واجب', 4, 120], ['كتاب الإدارة تسليمه بعد شهر', 'كتاب الإدارة', 30, 0], ['واجب الإحصاء تسليمه الأحد', 'واجب الإحصاء', 7, 0],
  ]) { const { unit, amt, start, ...got } = deadline(text, T); assert.deepEqual(got, { title, due: day(due), mins }, text); } // how many: test/pages.test.mjs
});
test('a task that names no day to hand it in stays a task for its own day', () => {
  for (const text of ['', 'المذاكرة', 'المذاكرة | 45', 'حل الواجب يوم الخميس', 'موعد الأسنان الخميس', 'سلّم الواجب', 'لخص الفصل 3 إلى 5', 'اقرأ الكتاب قبل النوم', 'تسليم', 'due', 'إسلامية واجب الخميس', 'مراجعة الفصل 2 بكرة', 'اتصل على المرشد', 'واجب تسليمه 31/2', 'تلخيص درس التسليم والاستلام']) assert.equal(deadline(text, T), null, text);
});
test('the subject whose name is in it', () => {
  const list = [{ id: 'a', name: 'الإحصاء' }, { id: 'b', name: 'الإحصاء الحيوي' }, { id: 'c', name: 'Math 101' }, { id: 'd', name: 'فيزياء' }];
  for (const [text, id] of [['حل واجب الإحصاء', 'a'], ['واجب احصاء', 'a'], ['تقرير الاحصاء الحيوي', 'b'], ['math 101 homework', 'c'], ['تقرير للفيزياء', 'd'], ['واجب بالفيزياء', 'd'], ['شراء كتاب', ''], ['الإحصائيات', '']]) assert.equal(subjectIn(list, text), id, text);
});

// ---- its days -------------------------------------------------------------------------------------
test('it is spread in parts of about an hour, and the day before it is handed in stays free where it can', () => {
  const b = M.emptyBook();
  assert.deepEqual(plan(b, 60, day(4)), ['0:60', '']);
  assert.deepEqual(plan(b, 120, day(4)), ['0:60 1:60', '']); // two hours until Thursday: done by Monday, or a day later
  assert.deepEqual(plan(b, 120, day(1)), ['0:120', '']);
  assert.deepEqual(plan(b, 120, day(2)), ['0:60 1:60', '']);
  assert.equal(plan(b, 300, day(10))[0].split(' ').length, 5);
  const far = plan(b, 180, day(60))[0].split(' ').map((x) => +x.split(':')[0]); assert.ok(far[2] <= 8, `it does not wait for weeks: ${far}`);
});
test('full days are left alone, and a day with less room takes a shorter part', () => {
  const b = put(M.emptyBook(), [own('أ', T, { mins: 180 }), own('ب', day(1), { mins: 170 })]);
  assert.deepEqual(plan(b, 60, day(4)), ['2:60', '']);
  const c = put(M.emptyBook(), [0, 1, 2, 3].map((n) => own(`م${n}`, day(n), { mins: 150 }))); const [words] = plan(c, 120, day(4));
  assert.deepEqual(words, '0:30 1:30 2:30 3:30');
});
test('a rest day is used only when there is no other, and the day itself only when no time is left', () => {
  const b = { ...M.emptyBook(), prefs: M.cleanPrefs({ off: [1, 2] }) };
  assert.ok(!/(^| )[12]:/.test(plan(b, 180, day(4))[0]));
  const rest = { ...M.emptyBook(), prefs: M.cleanPrefs({ off: [0, 1, 2] }) };
  assert.equal(plan(rest, 60, day(2))[1], 'rest'); assert.equal(plan(rest, 60, day(2))[0], '0:60');
  const late = M.emptyBook().prefs.dayEnd - 5; assert.deepEqual(plan(M.emptyBook(), 60, day(1), late), ['1:60', 'due']); assert.deepEqual(plan(M.emptyBook(), 60, T, late), ['0:60', '']);
  assert.ok(plan(M.emptyBook(), 120, day(3), late)[0].startsWith('1:'), 'late in the evening it begins tomorrow');
});
test('on the days the student chose, and only those', () => {
  const b = M.emptyBook();
  assert.deepEqual(plan(b, 120, day(4), NOON, [day(2)])[0], '2:120'); assert.deepEqual(plan(b, 100, day(4), NOON, [day(3), day(0), day(1)])[0], '0:35 1:35 3:30');
  assert.deepEqual(plan(b, 120, day(2), NOON, [day(3)])[0], plan(b, 120, day(2))[0], 'days that are no longer before it say nothing');
  assert.deepEqual(plan(b, 900, day(4), NOON, [day(1)])[0], '1:450 1:450', 'no task is longer than ten hours');
});
test('whatever the days look like, nothing is lost, nothing is late, and no day has two parts', () => {
  let s = 7; const rnd = (n) => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s % n; };
  for (let i = 0; i < 400; i++) {
    const b = { ...put(M.emptyBook(), Array.from({ length: rnd(12) }, (_, k) => own(`k${k}`, day(rnd(20)), { mins: 10 + rnd(200) }))), prefs: M.cleanPrefs({ off: [0, 1, 2, 3, 4, 5, 6].filter(() => rnd(4) === 0), cap: Array.from({ length: 7 }, () => 30 * rnd(9)) }) };
    const due = day(rnd(40)); const total = 10 + 5 * rnd(359); const minute = rnd(1500); const span = J.daysFor(b, due, T, minute); const parts = J.spread(total, span); const where = JSON.stringify({ i, due, total, minute, parts });
    assert.equal(parts.reduce((m, p) => m + p.mins, 0), total, where); assert.ok(parts.every((p) => p.mins > 0 && p.mins <= 600 && p.date >= T && (p.date < due || span.why === 'due' || due === T)), where);
    const on = parts.map((p) => p.date); if (total <= 600) assert.equal(new Set(on).size, on.length, where); assert.deepEqual([...on].sort(), on, where);
    if (!span.why && due > T) assert.ok(parts.every((p) => capacityOf(p.date, M.plannerPrefs(b)) > 0), where);
  }
});

// ---- what it is made of ---------------------------------------------------------------------------
test('its parts are the student\'s own tasks, and the lectures go around them', () => {
  const b = study(M.emptyBook(), draft('أ', 12, { mins: 60, exam: day(5), rate: 4 })); const r = give(b, 'تقرير', day(3), 180);
  assert.equal(jobs(r.book).length, 1); const [j] = jobs(r.book);
  assert.ok(j.parts.every((t) => t.kind === 'own' && t.job === j.id && t.due === day(3) && t.date < day(3))); assert.equal(j.left, 180);
  const before = M.forecast(b, T, 5).map((d) => d.ratio); const after = M.forecast(r.book, T, 5).map((d) => d.ratio); assert.ok(Math.max(...after) <= Math.max(1.05, Math.max(...before) + 0.35), `${before} ${after}`);
  assert.equal(M.tasksOf(r.book).filter((t) => t.kind === 'lec').reduce((m, t) => m + t.mins, 0), 720);
  assert.equal(A.partOf(r.book, j.parts[0]).replace(/\u00a0/g, ' '), `الجزء 1 من ${j.parts.length}`); assert.equal(A.partOf(give(M.emptyBook(), 'واجب', day(3), 60).book, { job: '-' }), '');
});
test('what one part is called, all of them are; what is done stays done', () => {
  let b = give(M.emptyBook(), 'واجب', day(4), 180).book; const [a, c, d] = jobs(b)[0].parts; assert.ok(d);
  b = put(b, A.toggleTask(b, a.id, T, 9)); b = put(b, J.partChanges(b, { ...c, title: 'واجب الفصل 2', note: 'صفحة 40', mins: 90 }));
  assert.deepEqual(M.tasksOf(b).map((t) => t.title), ['واجب الفصل 2', 'واجب الفصل 2', 'واجب الفصل 2']); assert.ok(M.tasksOf(b).every((t) => t.note === 'صفحة 40')); assert.equal(jobs(b)[0].left, 150); assert.equal(b.tasks[a.id].doneOn, T);
  // The day moves and there is more to do: the open parts are laid anew under their own ids, and the one that is done is left as it is.
  const job = jobs(b)[0]; const parts = J.spread(240, J.daysFor(b, day(7), T, NOON, job.open)); const r = A.layJob(b, { title: job.title, subj: '', note: job.note, due: day(7) }, parts, T, NOON, { job: job.id, now: 77 }); const now = jobs(r.book)[0];
  assert.equal(now.id, job.id); assert.equal(now.left, 240); assert.equal(now.due, day(7)); assert.equal(r.book.tasks[a.id].mins, 60); assert.equal(r.book.tasks[a.id].due, day(7)); assert.ok([c.id, d.id].every((id) => r.book.tasks[id].job === job.id && !r.book.tasks[id].x));
  const less = A.layJob(r.book, { title: job.title, subj: '', note: '', due: day(7) }, J.spread(30, J.daysFor(r.book, day(7), T, NOON, now.open)), T, NOON, { job: job.id }); assert.equal(jobs(less.book)[0].parts.length, 2); assert.equal(jobs(less.book)[0].left, 30);
});
test('a task of the student becomes one, and one of a single part a plain task again', () => {
  const b = put(M.emptyBook(), [own('t1', T, { title: 'حل الواجب', mins: 120, at: 960 })]); const t = b.tasks.t1; const parts = J.spread(120, J.daysFor(b, day(4), T, NOON, [t]));
  const r = A.layJob(b, { title: t.title, subj: '', note: '', due: day(4) }, parts, T, NOON, { first: t, now: 5 }); const [j] = jobs(r.book); assert.equal(j.id, 't1'); assert.equal(j.left, 120); assert.equal(r.book.tasks.t1.mins, 60);
  const { job, due, ...plain } = r.book.tasks.t1; assert.equal(job, 't1'); assert.equal(due, day(4)); assert.equal(M.jobOf(put(r.book, [['tasks', plain]]), plain), null);
});

// ---- as the days pass -----------------------------------------------------------------------------
test('a part that was missed moves on by itself as long as there is time; nothing of it is late before its day', () => {
  let b = give(M.emptyBook(), 'واجب', day(4), 120).book; assert.equal(laid(b), '0:60 1:60');
  assert.deepEqual(A.slide(b, T), []); const c = put(b, A.slide(b, day(1))); assert.equal(laid(c, 0, day(1)), '0:60 1:60'); assert.deepEqual(M.overdue(c, day(1)), []); assert.deepEqual(M.overdue(b, day(1)), [], 'nor before it has moved');
  const d = put(b, A.slide(b, day(3))); assert.equal(laid(d, 0, day(3)), '0:60 0:60'); assert.deepEqual(A.slide(d, day(3)), []);
  const e = put(d, A.slide(d, day(4))); assert.equal(laid(e, 0, day(4)), '0:60 0:60'); assert.match(A.outlook(e, day(4), NOON).news.title, /^اليوم تسليم «واجب»$/);
  // Its day is over and it is not done: it waits with what was left behind, and comes to today at a tap.
  assert.deepEqual(A.slide(e, day(5)), []); assert.equal(M.overdue(e, day(5)).length, 2); const f = put(e, A.catchUp(e, day(5), NOON).changes); assert.equal(laid(f, 0, day(5)), '0:60 0:60'); assert.equal(J.dueWords(day(4), day(5)), 'فات تسليمها');
});
test('every device that sees the same book on the same day moves it alike, whatever the hour', () => {
  let b = put(M.emptyBook(), [own('k', day(2), { mins: 170 })]); b = give(b, 'أ', day(5), 240).book; b = give(b, 'ب', day(6), 90).book;
  const words = (x) => JSON.stringify(x.map(([, r]) => [r.id, r.date])); assert.equal(words(A.slide(b, day(2))), words(A.slide(M.cleanBook(JSON.parse(JSON.stringify(b))), day(2)))); assert.ok(A.slide(b, day(2)).every(([, r]) => r.date >= day(2) && r.date < r.due));
});
test('one brought forward goes back to its own day if that day ends without it', () => {
  const b = give(M.emptyBook(), 'واجب', day(6), 120, { pick: [day(3), day(4)] }).book; const t = jobs(b)[0].parts[0]; assert.equal(A.nextAhead(b, T).id, t.id);
  const c = put(b, A.takeAhead(t, T)); assert.equal(c.tasks[t.id].date, T); const d = put(c, A.slide(c, day(1))); assert.equal(d.tasks[t.id].date, day(3)); assert.equal(d.tasks[t.id].was, undefined);
});
test('a day that is closed gives its part to another, and an open day keeps it', () => {
  const b = give(M.emptyBook(), 'واجب', day(4), 120).book; const r = A.replan(b, T, NOON, { also: [['skips', { id: day(1), x: 0 }]] });
  assert.ok(jobs(r.book)[0].parts.every((t) => t.date !== day(1) && t.date < day(4))); assert.equal(jobs(r.book)[0].left, 120); assert.deepEqual(A.replan(b, T, NOON, {}).changes, []);
  const off = A.replan(b, T, NOON, { prefs: { off: [0, 1] } }); assert.ok(jobs(off.book)[0].parts.every((t) => t.date >= day(2) && t.date < day(4)), laid(off.book));
});

// ---- what is said ---------------------------------------------------------------------------------
test('in words: what will be done, what is left, and that it is finished', () => {
  const b = give(M.emptyBook(), 'واجب الإحصاء', day(4), 120); const plain = (x) => x.replace(/\u00a0/g, ' '); const [j] = jobs(b.book);
  assert.equal(plain(J.planWords(j.parts, day(4), T)), 'أوزّعها لك على يومين، وتخلص قبل تسليمها بـ 3 أيام.'); assert.equal(plain(b.text), 'وزّعتها على يومين، وتسليمها الخميس');
  assert.equal(plain(J.planWords([{ date: day(1), mins: 60 }], day(2), T)), 'أحطها لك بكرة، وتخلص قبل تسليمها بيوم.'); assert.equal(J.planWords([{ date: day(1), mins: 60 }], day(1), T, 'due'), 'ما بقي وقت قبلها، فأحطها لك في يوم تسليمها.'); assert.match(J.planWords([{ date: T, mins: 60 }], day(1), T, 'rest'), /^كل الأيام قبلها راحة\. أحطها لك اليوم/);
  const c = put(b.book, A.toggleTask(b.book, j.parts[0].id, T, 9)); assert.equal(plain(J.leftWords(jobs(c)[0], T)), 'باقي منها جزء، 1 س. تسليمها الخميس');
  const d = put(c, J.dropRest(jobs(c)[0])); assert.equal(plain(J.doneWords(jobs(d)[0], T)), 'خلّصت «واجب الإحصاء» قبل تسليمها بـ 4 أيام. كفو!'); assert.equal(jobs(d)[0].parts.length, 1); assert.equal(jobs(d)[0].open.length, 0);
  assert.equal(J.farWords(jobs(d)[0]), 'خلّصتها'); assert.equal(plain(J.handIn(jobs(d))), 'تسليم واجب الإحصاء');
});
test('the hoopoe says what is handed in today or tomorrow, until it is done', () => {
  const b = give(M.emptyBook(), 'واجب', day(1), 60).book; const said = A.outlook(b, T, NOON).news; assert.match(said.title, /^بكرة تسليم «واجب»$/); assert.deepEqual(said.act.slice(0, 2), ['begin', 'ابدأ فيها']); assert.equal(said.act[2], jobs(b)[0].id);
  const done = put(b, A.toggleTask(b, jobs(b)[0].id, T, 9)); assert.ok(!/تسليم/.test(A.outlook(done, T, NOON).news.title)); assert.ok(!/تسليم/.test(A.outlook(done, day(1), NOON).news.title));
  const two = give(b, 'تقرير', day(1), 120).book; assert.match(A.outlook(two, T, NOON).news.title, /^بكرة تسليم «[^»]+» و«[^»]+»$/); assert.match(A.outlook(two, T, NOON).news.text.replace(/\u00a0/g, ' '), /^باقي لك 3 س\. خلّصها اليوم/);
});
test('on the road, in the copied plan, in the calendar file and in the widget', () => {
  let b = study(M.emptyBook(), draft('أ', 2, { exam: '', rate: 2 })); b = give(b, 'واجب', day(6), 120).book; assert.ok(A.horizon(b, T) >= 7); const d = M.forecast(b, T, 7)[6]; assert.equal(d.dues.length, 1); assert.equal(d.tasks, 0);
  assert.match(A.planText(b, T, 7), /\*تسليم واجب\*/); const ics = A.calendarFile(b, T, false); assert.match(ics, /SUMMARY:تسليم واجب/); assert.match(ics, /الجزء/); assert.equal((ics.match(/BEGIN:VALARM/g) || []).length >= 2, true);
  const names = feedOf(b, T).items.map((x) => x.subject + (x.title || '')); assert.ok(names.some((x) => /واجب \(جزء 1\)/.test(x)), names.join(' | '));
});
test('the example has one, and it goes with the example', () => {
  const b = put(M.emptyBook(), A.replan(M.emptyBook(), T, NOON, { also: exampleChanges(T, +new Date(`${T}T12:00`)) }).changes); assert.equal(jobs(b).length, 1); assert.equal(jobs(b)[0].parts.length, 2); assert.equal(jobs(b)[0].due, day(3));
  assert.equal(M.tasksOf(put(b, clearExample(b))).length, 0);
  const more = put(b, A.layJob(b, { title: 'واجب', subj: '', due: day(3) }, [0, 1, 2].map((i) => ({ date: day(i), mins: 30 })), T, NOON, { job: 'demo:own' }).changes); assert.equal(jobs(more)[0].parts.length, 3); // also after the student gave it one part more
  assert.equal(M.tasksOf(put(more, clearExample(more))).length, 0);
});

// ---- kept safely ----------------------------------------------------------------------------------
test('only a task of the student with a real day is part of one, and it never repeats as well', () => {
  const c = (o) => M.cleanRecord('tasks', 'x', { kind: 'own', title: 'أ', date: T, ...o }); assert.equal(c({ job: 'x', due: day(2), rep: 'w1' }).rep, undefined); assert.equal(c({ job: 'x', due: day(2) }).due, day(2)); assert.equal(c({ job: 'x', due: 'غدًا' }).job, undefined); assert.equal(c({ job: 5, due: day(2) }).job, undefined); assert.equal(c({ kind: 'lec', job: 'x', due: day(2) }).job, undefined);
});
