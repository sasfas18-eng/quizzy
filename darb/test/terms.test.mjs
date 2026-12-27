// A whole term of one subject: lectures that come week by week, and one exam after another.
import test from 'node:test';
import assert from 'node:assert/strict';
import { add, diff, dow } from '../js/dates.js';
import * as M from '../js/model.js';
import * as A from '../js/actions.js';

const T = '2027-01-10'; // a Sunday
const NOON = 720;
const draft = (o) => ({ ...A.blankDraft(0), name: 'الإحصاء', ...o });
const make = (o, today = T, book = M.emptyBook()) => A.replan(book, today, NOON, { also: A.draftChanges(book, draft(o), today) }).book;
const edit = (book, today, o) => { const s = M.subjectsOf(book)[0]; const d = { ...A.draftOf(book, s, today), ...o }; assert.equal(A.draftProblem(d, today), ''); return A.replan(book, today, NOON, { also: A.draftChanges(book, d, today) }).book; };
const one = (book) => M.subjectsOf(book)[0];
const lecs = (book, f = () => true) => M.tasksOf(book).filter((t) => t.kind === 'lec' && f(t)).sort((a, b) => a.n - b.n || a.o - b.o);
const finish = (book, n, on) => M.withChanges(book, lecs(book, (t) => !t.done).slice(0, n).map((t) => ['tasks', { ...t, done: 1, doneOn: on }]));
const inTime = (book) => { for (const t of lecs(book, (x) => !x.done && !M.behind(book, x))) { assert.ok(t.date < one(book).exam, `${t.id} on ${t.date}`); if (t.from) assert.ok(t.date >= t.from, `${t.id} on ${t.date}, given ${t.from}`); } };

test('weekly lectures: the page works out how many a week are needed', () => {
  for (const [count, given, day, days] of [[24, 2, 0, 90], [10, 1, 3, 30], [40, 0, 5, 60], [8, 7, 2, 12]]) {
    const exam = add(T, days); const per = M.weeklyNeed({ count, given, dow: day, exam }, T);
    const last = M.givenOn(count - 1, { given, per, dow: day }, T);
    assert.ok(last < exam, `${count} lectures, ${per} a week, last on ${last}, exam ${exam}`);
    if (per > 1) assert.ok(M.givenOn(count - 1, { given, per: per - 1, dow: day }, T) >= add(exam, -2), 'and no more than needed');
    assert.equal(dow(last), day);
  }
});

test('how the lectures come can be changed later, and the schedule follows', () => {
  let b = make({ exam: add(T, 60), count: 12, weekly: true, given: 2, per: 2, dow: 2 });
  inTime(b);
  const d = A.draftOf(b, one(b), T);
  assert.deepEqual([d.weekly, d.given, d.per, d.dow, d.count], [true, 2, 2, 2, 12]);
  // Nothing touched: nothing moves.
  assert.equal(A.draftChanges(b, d, T).length, 1);
  // Two weeks on, only three are out.
  const later = add(T, 14);
  const now = A.draftOf(b, one(b), later);
  assert.equal(now.given, 6);
  b = edit(b, later, { given: 3 });
  assert.deepEqual(lecs(b).map((t) => t.from).slice(2, 6), [null, add(later, 2), add(later, 2), add(later, 9)]);
  inTime(b);
  // All out after all.
  b = edit(b, later, { weekly: false });
  assert.ok(lecs(b).every((t) => !t.from)); inTime(b);
  // And from all at once to weekly.
  b = edit(b, later, { weekly: true, given: 4, per: 2, dow: 0 });
  assert.equal(lecs(b).filter((t) => t.from).length, 8); inTime(b);
  // More lectures join the same rhythm.
  b = edit(b, later, { count: 14 });
  assert.equal(lecs(b).length, 14); assert.equal(lecs(b)[13].from, add(later, 7 * 5)); inTime(b);
});

test('a lecture given in the last days before the exam uses the days kept free', () => {
  const b = make({ exam: add(T, 9), count: 4, weekly: true, given: 3, per: 1, dow: dow(add(T, 8)) });
  const t = lecs(b)[3];
  assert.equal(t.from, add(T, 1), 'given on the first such day');
  const late = M.withChanges(b, [['tasks', { ...t, from: add(T, 8) }]]);
  const r = A.replan(late, T, NOON);
  assert.equal(r.book.tasks[t.id].date, add(T, 8));
});

function term() {
  let b = make({ exam: add(T, 20), count: 6 });
  b = finish(b, 4, add(T, 10));
  const fin = M.tasksOf(b).find((t) => t.kind === 'fin');
  return M.withChanges(b, [['tasks', { ...fin, done: 1, doneOn: add(T, 19) }]]);
}

test('the next exam on new lectures only: a fresh start, and what was left stays behind', () => {
  const day = add(T, 21); let b = term();
  const d = A.draftOf(b, one(b), day);
  assert.deepEqual([d.next, d.exam, d.old, d.left, d.count], [true, '', 6, 2, 10]);
  assert.equal(A.draftChanges(b, { ...d, name: 'إحصاء 2' }, day).length, 1, 'a new name alone moves nothing');
  assert.notEqual(A.draftProblem({ ...d, exam: add(day, 30), count: 0 }, day), '');
  b = edit(b, day, { exam: add(day, 30), count: 5 });
  assert.equal(one(b).since, add(T, 20));
  assert.deepEqual(M.subjectProgress(b, one(b).id), { total: 5, done: 0, mins: 225, doneMins: 0 });
  assert.equal(M.overdue(b, day).length, 0); inTime(b);
  assert.equal(M.plannerInput(b, day, NOON).units.length, 5);
  assert.equal(M.tasksOf(b).filter((t) => t.kind === 'fin' && !t.done).length, 1, 'its own last review');
  assert.equal(lecs(b).length, 11, 'nothing is lost');
  assert.deepEqual(lecs(b).slice(-5).map((t) => A.titleOf(b, t)), [7, 8, 9, 10, 11].map((n) => `المحاضرة\u00a0${n}`));
});

test('an exam on everything: old lectures get a second look, unfinished ones come back', () => {
  const day = add(T, 21); let b = edit(term(), day, { exam: add(day, 40), count: 5, scope: 'all', again: 15 });
  const id = one(b).id; inTime(b);
  assert.equal(M.subjectProgress(b, id).total, 4 + 2 + 5);
  const again = lecs(b, (t) => t.again);
  assert.deepEqual(again.map((t) => [A.titleOf(b, t), t.mins]), [1, 2, 3, 4].map((n) => [`مراجعة المحاضرة ${n}`, 15]));
  // Both lines keep their own order.
  for (const line of [again, lecs(b, (t) => !t.again && !t.done)]) line.forEach((t, i) => { if (i) assert.ok(t.date >= line[i - 1].date); });
  assert.ok(!M.tasksOf(b).some((t) => t.kind === 'rev' && t.refs.some((r) => r.lec.includes('*'))), 'a second look needs no short review');
  assert.ok(M.tasksOf(b).some((t) => t.kind === 'rev'), 'new lectures do');
  // Saved and read again, it is the same book.
  assert.deepEqual(M.cleanBook(JSON.parse(JSON.stringify(b))).tasks, M.cleanBook(b).tasks);
  assert.equal(M.cleanBook(b).subjects[id].since, add(T, 20));
  // The third exam starts from the lectures, not from their reviews.
  const third = add(day, 41);
  b = finish(b, 50, add(day, 39));
  b = edit(b, third, { exam: add(third, 30), count: 0, scope: 'all', again: 10 });
  assert.equal(M.subjectProgress(b, id).total, 11); inTime(b);
  assert.ok(diff(third, one(b).exam) === 30);
});

test('the next exam can be set on the day of the last one, and what is done that evening counts for it', () => {
  let b = make({ exam: add(T, 10), count: 3 });
  b = finish(b, 2, add(T, 8));
  const day = one(b).exam; // the exam was this morning, and one lecture was never studied
  b = M.withChanges(b, lecs(b, (t) => !t.done).map((t) => ['tasks', { ...t, date: day }]));
  b = edit(b, day, { exam: add(day, 30), count: 8, scope: 'new' });
  const p = M.subjectProgress(b, one(b).id);
  assert.deepEqual([p.done, p.total], [0, 8], 'only the new ones');
  assert.ok(lecs(b, (t) => !M.behind(b, t)).every((t) => t.date >= day && t.date < one(b).exam)); inTime(b);
  const first = M.lecturesOf(b, one(b).id)[0].parts[0];
  b = M.withChanges(b, A.toggleTask(b, first.id, day, Date.now() + 1000));
  assert.equal(M.subjectProgress(b, one(b).id).done, 1);
});

test('one subject at a glance: ticking a cut lecture, the first ones studied before, and names for all', () => {
  let b = make({ exam: add(T, 40), count: 6, mins: 300 }); const id = one(b).id; // each is cut in parts
  const [a] = M.lecturesOf(b, id); assert.ok(a.parts.length > 1);
  b = M.withChanges(b, A.toggleTask(b, a.parts[0].id, T)); assert.equal(M.subjectProgress(b, id).done, 0);
  b = M.withChanges(b, A.toggleLecture(b, M.lecturesOf(b, id)[0], T)); assert.equal(M.subjectProgress(b, id).done, 1, 'the open parts are ticked');
  b = M.withChanges(b, A.toggleLecture(b, M.lecturesOf(b, id)[0], T)); assert.ok(M.lecturesOf(b, id)[0].parts.every((t) => !t.done), 'and all open again together');
  b = M.withChanges(b, A.knownUpTo(b, id, 4, T)); assert.equal(M.subjectProgress(b, id).done, 4);
  assert.equal(M.streak(b, T), 0, 'old work is not a streak');
  // Names, in order; a length; an empty line leaves the lecture unnamed; one line more is one lecture more.
  const text = A.lectureNames(b, id); assert.equal(text.split('\n').length, 6);
  b = A.replan(b, T, NOON, { also: A.nameLectures(b, id, '1. القلب\n2. الرئة | 60\n\n4) الكلى\n5. المعدة | 90\nالجلد\nالعظام | 50\n\n', T) }).book;
  const l = M.lecturesOf(b, id);
  assert.deepEqual(l.map((x) => x.title), ['القلب', 'الرئة', '', 'الكلى', 'المعدة', 'الجلد', 'العظام']);
  assert.equal(M.lengthOf(l[1]), 300, 'a finished lecture keeps its length'); assert.equal(M.lengthOf(l[4]), 90); assert.equal(M.lengthOf(l[6]), 50); assert.equal(M.lengthOf(l[5]), 300);
  assert.deepEqual(A.nameLectures(b, id, A.lectureNames(b, id), T), [], 'nothing changed, nothing written');
  // After an exam the first ones count for the next.
  b = edit(b, add(T, 40), { exam: add(T, 80), count: 5, mins: 45, scope: 'new' });
  b = M.withChanges(b, A.knownUpTo(b, id, 2, add(T, 41))); assert.equal(M.subjectProgress(b, id).done, 2);
});

test('lectures given after the exam are not crammed before it, and are ready for the next one', () => {
  // Four are out, two come every Sunday, and the midterm is five weeks away: some of the twenty come later.
  const exam = add(T, 32);
  let b = make({ exam, count: 20, weekly: true, given: 4, per: 2, perSet: true, dow: 0 });
  const later = lecs(b, (t) => t.from && t.from >= exam); const before = lecs(b, (t) => !later.includes(t));
  assert.ok(later.length > 0 && before.length > 0);
  for (const t of before) assert.ok(t.date < exam && (!t.from || t.date >= t.from), `${t.id} on ${t.date}`);
  for (const t of later) assert.ok(t.date >= t.from, `${t.id} is studied once it is given`);
  assert.equal(M.subjectProgress(b, one(b).id).total, before.length, 'the exam counts its own lectures only');
  assert.notEqual(A.outlook(b, T, NOON).peak.date >= exam && A.state(A.outlook(b, T, NOON).peak.ratio), 'crunch');
  // The same plan without the later ones is as heavy before the exam.
  const alone = make({ exam, count: before.length, weekly: true, given: 4, per: 2, perSet: true, dow: 0 });
  const heavy = (book) => Math.max(...M.forecast(book, T, 32).map((d) => d.ratio));
  assert.ok(Math.abs(heavy(b) - heavy(alone)) < 0.02, `${heavy(b)} and ${heavy(alone)}`);
  // The exam passes. What came since is chased when missed, and joins the next exam by itself.
  b = finish(b, before.length, add(exam, -1));
  const day = add(later[later.length - 1].from, 9);
  assert.equal(M.overdue(b, day).length, later.length);
  const d = A.draftOf(b, one(b), day);
  assert.deepEqual([d.next, d.ahead, d.count, d.old, d.left], [true, later.length, 0, before.length, 0]);
  const b2 = edit(b, day, { exam: add(day, 30) });
  assert.equal(M.subjectProgress(b2, one(b2).id).total, later.length);
  assert.ok(lecs(b2, (t) => !t.done).every((t) => t.date >= day && t.date < add(day, 30)));
});

test('a rest day on the only day after a lecture is given: it is said, not studied before it exists', () => {
  const exam = add(T, 9); const last = add(T, 8);
  const b = make({ exam, count: 5, weekly: true, given: 4, per: 1, perSet: true, dow: dow(last) });
  const id = lecs(b)[4].id; const at = M.withChanges(b, [['tasks', { ...b.tasks[id], from: last }]]);
  const r = A.replan(at, T, NOON, { also: [['skips', { id: last, x: 0 }]] });
  assert.deepEqual(r.plan.unplaced.map((u) => u.id), [id]);
  assert.equal(r.book.tasks[id].date, last);
  assert.equal(A.outlook(r.book, T, NOON).news.id, 'lost');
  const way = A.rescues(r.book, T, NOON).list.find((w) => w.enough);
  assert.ok(way, 'and there is a way out'); assert.equal(way.res.plan.unplaced.length, 0);
});

test('a long lecture cut in two keeps both halves when its exam moves before it', () => {
  let b = make({ exam: add(T, 60), count: 6, mins: 240, weekly: true, given: 1, per: 1, perSet: true, dow: 3 });
  const total = (book) => lecs(book).reduce((m, t) => m + t.mins, 0); const all = total(b);
  assert.ok(lecs(b).length > 6, 'cut');
  b = edit(b, T, { exam: add(T, 20) });
  assert.equal(total(b), all); assert.equal(M.lecturesOf(b, one(b).id).length, 6);
});
