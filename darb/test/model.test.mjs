import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../js/model.js';
import { makePlan } from '../js/planner.js';
import { add, count, lectures, duration, plainSpaces, relDay, valid, westernDigits, diff } from '../js/dates.js';

const T = '2027-01-03';
const put = (book, changes) => M.withChanges(book, changes.map(([k, r]) => [k, M.cleanRecord(k, r.id, { u: 1, ...r })]));
function withSubject(book, id, inDays, n, mins = 45, from = T) {
  const units = M.lectureUnits({ id, count: n, mins, today: from });
  return put(book, [['subjects', { id, name: id, tone: 0, exam: add(from, inDays) }], ...units.map((u) => ['tasks', { ...u, kind: 'lec', date: from }])]);
}
const planned = (book, today = T, extra = {}) => {
  const input = { ...M.plannerInput(book, today, 600), ...extra };
  const plan = makePlan(input);
  return { plan, book: put(book, M.planChanges(book, plan, today)) };
};

test('Arabic counting and time', () => {
  assert.deepEqual([1, 2, 3, 10, 11, 100, 103].map((n) => plainSpaces(lectures(n))), ['محاضرة', 'محاضرتين', '3 محاضرات', '10 محاضرات', '11 محاضرة', '100 محاضرة', '103 محاضرات']);
  assert.equal(count(0, 'أ', 'ب', 'ج', 'د'), '0\u00a0د');
  assert.equal(duration(45), '45\u00a0د'); assert.equal(duration(60), '1\u00a0س'); assert.equal(duration(135), '2\u00a0س\u00a015\u00a0د'); // never apart at the end of a line
  assert.equal(relDay(T, T), 'اليوم'); assert.equal(relDay(add(T, 1), T), 'بكرة'); assert.equal(relDay(add(T, 2), T), 'الثلاثاء');
  assert.equal(valid('2027-02-30'), false); assert.equal(westernDigits('٢٥ و۳'), '25 و3');
});

test('a plan is written into the book and reads back the same', () => {
  let b = withSubject(M.emptyBook(), 'A', 10, 12);
  b = withSubject(b, 'B', 14, 8);
  const { plan, book } = planned(b);
  const lecs = M.tasksOf(book).filter((t) => t.kind === 'lec');
  assert.equal(lecs.length, 20);
  for (const i of plan.items) assert.equal(book.tasks[i.id].date, i.date);
  assert.equal(M.tasksOf(book).filter((t) => t.kind === 'fin').length, 2);
  assert.ok(M.tasksOf(book).some((t) => t.kind === 'rev'));
  const f = M.forecast(book, T, 20);
  assert.ok(f.every((d) => d.ratio <= 1), 'no crunch in the written schedule');
  assert.equal(f[10].exams[0].id, 'A');
});

test('planning again without any change changes nothing', () => {
  const { book } = planned(withSubject(M.emptyBook(), 'A', 12, 9));
  const again = makePlan({ ...M.plannerInput(book, T, 600), keep: true });
  assert.deepEqual(M.planChanges(book, again, T).map(([, r]) => r.id), []);
});

test('done work stays put; only the rest is moved', () => {
  let { book } = planned(withSubject(M.emptyBook(), 'A', 10, 10));
  const first = M.tasksOn(book, T).filter((t) => t.kind === 'lec');
  book = put(book, first.map((t) => ['tasks', { ...t, done: 5, doneOn: T, u: 5 }]));
  const later = add(T, 4);
  const { book: next, plan } = planned(book, later, { keep: true });
  for (const t of first) { assert.equal(next.tasks[t.id].date, T); assert.ok(next.tasks[t.id].done); }
  assert.ok(M.tasksOf(next).filter((t) => t.kind === 'lec' && !t.done).every((t) => t.date >= later));
  assert.equal(plan.items.length, 10 - first.length);
  assert.equal(M.overdue(next, later).length, 0);
});

test('a long lecture is cut into parts, and the parts can be joined again', () => {
  let b = withSubject(M.emptyBook(), 'A', 8, 2, 180);
  const one = planned(b); b = one.book;
  const parts = M.tasksOf(b).filter((t) => t.kind === 'lec');
  assert.equal(parts.length, 4);
  assert.equal(M.subjectProgress(b, 'A').total, 2);
  b = { ...b, prefs: { ...b.prefs, split: 240, cap: Array(7).fill(400) } };
  assert.equal(M.subjectProgress(planned(b).book, 'A').total, 2);
});

test('manual tasks and done minutes count toward the day', () => {
  let b = withSubject(M.emptyBook(), 'A', 5, 5);
  b = put(b, [['tasks', { id: 'x', kind: 'own', title: 'موعد', date: T, mins: 180 }]]);
  const { book } = planned(b);
  assert.equal(M.tasksOn(book, T).filter((t) => t.kind === 'lec').length, 0);
});

test('merging: the newest record wins, whichever side it is on, and merging twice changes nothing', () => {
  const base = withSubject(M.emptyBook(), 'A', 5, 3);
  const id = 'A:1';
  const phone = put(base, [['tasks', { ...base.tasks[id], done: 9, doneOn: T, u: 10 }]]);
  const laptop = put(base, [['tasks', { ...base.tasks[id], title: 'قديم', u: 7 }], ['tasks', { ...base.tasks['A:2'], x: 1, u: 8 }]]);
  const m1 = M.merge(phone, laptop); const m2 = M.merge(laptop, phone);
  assert.ok(m1.tasks[id].done && m2.tasks[id].done);
  assert.ok(m1.tasks['A:2'].x && m2.tasks['A:2'].x);
  assert.deepEqual(m1.tasks, m2.tasks);
  assert.equal(M.merge(m1, laptop), m1, 'nothing new: the same object');
});

test('the streak survives a rest day but not a skipped study day', () => {
  const s = (d) => ['sessions', { id: d, date: d, at: 1, mins: 25 }];
  let b = M.emptyBook(); b.prefs.off = [5]; // Friday
  // Wed Thu (Fri off) Sat Sun
  b = put(b, [s('2026-12-30'), s('2026-12-31'), s('2027-01-02'), s('2027-01-03')]);
  assert.equal(M.streak(b, T), 4);
  assert.equal(M.streak({ ...b, prefs: { ...b.prefs, off: [] } }, T), 2);
  assert.equal(M.streak(b, add(T, 1)), 4, 'today not studied yet: still alive');
  assert.equal(M.streak(b, add(T, 2)), 0);
  assert.equal(M.streak(M.emptyBook(), T), 0);
});

test('the real pace of a subject comes from finished lectures only', () => {
  let b = withSubject(M.emptyBook(), 'A', 20, 6);
  assert.deepEqual(M.realPace(b), []);
  for (let i = 0; i < 3; i++) {
    b = put(b, [['tasks', { ...b.tasks[`A:${i}`], done: 1, doneOn: T }], ['sessions', { id: `s${i}`, date: T, at: 1, mins: 65, task: `A:${i}` }]]);
  }
  const [p] = M.realPace(b);
  assert.equal(p.real, 65); assert.equal(p.left, 3); assert.equal(p.from, 3);
});

test('a backup of the first site comes in whole', () => {
  const old = {
    tasks: [
      { id: 'sample1', date: T, title: 'x', subject: 'التشريح', tone: 0, mins: 30, done: false, sample: true },
      { id: 'p-l0', plan: 'p', subject: 'التشريح', title: 'المحاضرة 1', date: T, tone: 2, mins: 45, done: true, note: 'مهم' },
      { id: 'p-l1', plan: 'p', subject: 'التشريح', title: 'المحاضرة 2', date: add(T, 1), tone: 2, mins: 25, done: false, segment: { offset: 0, total: 50 } },
      { id: 'p-l1-block-1', plan: 'p', subject: 'التشريح', title: 'المحاضرة 2', date: add(T, 2), tone: 2, mins: 25, done: false, segment: { offset: 25, total: 50 } },
      { id: 'p-r0', plan: 'p', subject: 'مراجعة', title: 'مراجعة شاملة', date: add(T, 3), tone: 4, mins: 60, done: false, review: true },
      { id: 'own', subject: '', title: 'واجب', date: T, tone: 0, mins: 20, done: false },
    ],
    plans: [{ id: 'p', name: 'نهائي', start: T, end: add(T, 5), off: [], revision: 1 }],
    sessions: [{ id: 's1', tree: 1, at: 5, date: T, mins: 25, title: 'المحاضرة 1', subject: 'التشريح', task: 'p-l0', note: 'n' }],
    prefs: { name: 'سعد', focus: 30, short: 5, long: 15, goal: 90, tree: 1, chime: false, autoBreak: true },
    timer: null, lastMode: 'focus', selected: '',
    cards: [{ id: 'c1', question: 'س', answer: 'ج', source: 'التشريح', due: 1, level: 2, seen: 3 }],
  };
  assert.ok(M.isOldBook(old));
  const r = M.fromOldBook(old, 100);
  const b = put(M.emptyBook(), r.changes);
  assert.equal(M.subjectsOf(b).length, 1);
  assert.equal(M.subjectsOf(b)[0].exam, add(T, 6));
  assert.deepEqual(M.subjectProgress(b, M.subjectsOf(b)[0].id), { total: 2, done: 1, mins: 95, doneMins: 45 });
  assert.equal(M.tasksOf(b).length, 5, 'untouched samples stay behind');
  assert.equal(Object.values(b.sessions)[0].task, 'old:p-l0');
  assert.equal(Object.values(b.cards)[0].q, 'س');
  assert.equal(r.prefs.focus, 30);
});

test('damaged data never gets in', () => {
  const b = M.cleanBook({ tasks: { a: { date: 'nope' }, b: null, c: { date: T, mins: 1e9, title: 5 } }, prefs: { focus: 'x', cap: [1] }, timer: { mode: 'z' }, cards: { q: { q: '', a: '' } } });
  assert.deepEqual(Object.keys(b.tasks), ['c']);
  assert.equal(b.tasks.c.mins, 600); assert.equal(b.tasks.c.title, '');
  assert.equal(b.prefs.focus, 25); assert.equal(b.prefs.cap.length, 7); assert.equal(b.timer, null);
  assert.deepEqual(Object.keys(b.cards), []);
  assert.deepEqual(M.cleanBook('junk').tasks, {});
});

test('cards come back before the exam', () => {
  const now = new Date(2027, 0, 3, 12).getTime();
  let c = { id: 'c', q: 'س', a: 'ج', level: 0, ease: 2.3 };
  for (let i = 0; i < 6; i++) c = M.gradeCard(c, 2, now);
  assert.ok(c.due - now > 30 * 864e5);
  assert.ok(M.gradeCard(c, 2, now, add(T, 5)).due < new Date(2027, 0, 8).getTime());
  assert.equal(M.gradeCard(c, 0, now).due - now, 6e5);
  assert.equal(M.gradeCard(c, 0, now).level, 0);
});

test('lectures taught weekly get their own dates', () => {
  const u = M.lectureUnits({ id: 'A', count: 10, mins: 45, drip: { given: 4, per: 3, dow: 1 }, today: T });
  assert.equal(u[3].from, null);
  assert.deepEqual(u.slice(4).map((x) => diff(T, x.from)), [1, 1, 1, 8, 8, 8]);
});
