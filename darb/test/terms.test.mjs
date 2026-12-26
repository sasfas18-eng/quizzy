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
  assert.deepEqual(lecs(b).slice(-5).map((t) => A.titleOf(b, t)), [7, 8, 9, 10, 11].map((n) => `المحاضرة ${n}`));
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
