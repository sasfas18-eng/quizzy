import test from 'node:test';
import assert from 'node:assert/strict';
import * as A from '../js/actions.js';
import * as M from '../js/model.js';
import { newTimer, pause, resume, leftOf, isOver, sessionOf, nextBreak } from '../js/timer.js';
import { add } from '../js/dates.js';

const T = '2027-01-03';
const NOON = 720;
const put = (book, changes) => M.withChanges(book, changes.map(([k, r]) => [k, M.cleanRecord(k, r.id, { u: 1, ...r })]));
const draft = (name, inDays, count, o = {}) => ({ ...A.blankDraft(), key: name, name, exam: add(T, inDays), count, ...o });
function book(...drafts) {
  let b = M.emptyBook();
  const also = drafts.flatMap((d) => A.draftChanges(b, d, T, 5));
  return A.replan(b, T, NOON, { keep: false, also }).book;
}
const say = (b, day = T, min = NOON) => A.outlook(b, day, min).news;

test('building from drafts plans every lecture once', () => {
  const b = book(draft('التشريح', 5, 10, { mins: 25 }), draft('الفسيولوجيا', 7, 8, { mins: 25 }), draft('الأدوية', 8, 12, { mins: 25 }));
  assert.equal(M.tasksOf(b).filter((t) => t.kind === 'lec').length, 30);
  assert.ok(M.forecast(b, T, 9).every((d) => d.ratio <= 1.0001 || d.exams.length));
});

test('the hoopoe: what it says in each situation', () => {
  assert.equal(say(M.emptyBook()).id, 'hello');
  const easy = book(draft('أ', 20, 8));
  assert.equal(say(easy).id, 'calm');
  assert.match(say(easy).text, /آخر يوم آمن/);
  assert.equal(say(book(draft('أ', 5, 16))).id, 'full');
  assert.equal(say(book(draft('أ', 3, 30))).id, 'tight');
  assert.equal(say(book(draft('أ', 3, 30))).act[0], 'rescue');
  const missed = say(easy, add(T, 5));
  assert.equal(missed.id, 'late'); assert.equal(missed.act[0], 'catch');
  // one day made heavy by hand
  let piled = easy;
  piled = put(piled, M.tasksOf(easy).filter((t) => t.kind === 'lec').slice(0, 6).map((t) => ['tasks', { ...t, date: add(T, 2) }]));
  assert.equal(say(piled).id, 'crunch');
  const fixed = A.catchUp(piled, T, NOON).book;
  assert.notEqual(say(fixed).id, 'crunch');
  // everything done today
  const done = put(easy, M.tasksOn(easy, T).map((t) => ['tasks', { ...t, done: 1, doneOn: T }]));
  if (M.tasksOn(easy, T).length) assert.equal(say(done).id, 'done');
  const off = { ...easy, prefs: { ...easy.prefs, off: [0, 1, 2, 3, 4, 5].slice(0, 6) } };
  assert.ok(say(off));
});

test('exam day, the day before, and after', () => {
  const b = book(draft('أ', 4, 4));
  const allDone = put(b, M.tasksOf(b).map((t) => ['tasks', { ...t, done: 1, doneOn: T }]));
  assert.equal(say(allDone, add(T, 4)).id, 'exam');
  assert.equal(say(allDone, add(T, 3)).id, 'eve');
  assert.equal(say(allDone, add(T, 1)).id, 'ready');
  assert.equal(say(allDone, add(T, 9)).id, 'free');
  assert.equal(say(b, add(T, 9)).id, 'free', 'lectures of an exam that is over are not chased');
});

test('no usable day left is said plainly', () => {
  let b = book(draft('أ', 3, 3));
  b = put(b, [0, 1, 2].map((i) => ['skips', { id: add(T, i) }]));
  assert.equal(say(b).id, 'lost');
});

test('editing a subject: more, fewer, longer lectures', () => {
  let b = book(draft('أ', 12, 6));
  const s = M.subjectsOf(b)[0];
  const edit = (o) => A.replan(b, T, NOON, { also: A.draftChanges(b, { ...A.draftOf(b, s), ...o }, T) }).book;
  assert.equal(M.subjectProgress(edit({ count: 9 }), s.id).total, 9);
  assert.equal(M.subjectProgress(edit({ count: 4 }), s.id).total, 4);
  assert.equal(M.subjectProgress(edit({ mins: 60 }), s.id).mins, 360);
  assert.equal(M.subjectProgress(edit({ titles: 'قلب\nكلى | 30' }), s.id).total, 8);
  const long = edit({ mins: 180 }); assert.equal(M.subjectProgress(long, s.id).total, 6);
  b = long; assert.equal(M.subjectProgress(edit({ mins: 45 }), s.id).mins, 270, 'parts are joined again');
  // finished lectures are never removed by asking for fewer
  b = put(book(draft('أ', 12, 6)), []); b = put(b, M.tasksOf(b).filter((t) => t.kind === 'lec').slice(0, 3).map((t) => ['tasks', { ...t, done: 1, doneOn: T }]));
  assert.equal(M.subjectProgress(edit({ count: 1 }), s.id).total, 3);
});

test('pasted titles', () => {
  assert.deepEqual(A.parseTitles('1. القلب\n٢- الكلى | ٦٠\n\n• الرئة\t30 د\nT cells 101', 45), [
    { title: 'القلب', mins: 45 }, { title: 'الكلى', mins: 60 }, { title: 'الرئة', mins: 30 }, { title: 'T cells 101', mins: 45 }]);
});

test('what a draft still needs', () => {
  assert.match(A.draftProblem(draft('', 5, 3), T), /اسم/);
  assert.match(A.draftProblem({ ...draft('أ', 5, 3), how: 'exam', exam: '' }, T), /موعد/);
  assert.match(A.draftProblem({ ...draft('أ', 0, 3) }, T), /بعد اليوم/);
  assert.equal(A.draftProblem(draft('أ', 5, 3), T), '');
});

test('ticking a late lecture moves it to today, and unticking keeps it here', () => {
  const b = book(draft('أ', 12, 6));
  const t = M.tasksOf(b).filter((x) => x.kind === 'lec').sort(M.taskOrder)[0];
  const later = add(t.date, 2);
  const c = put(b, A.toggleTask(b, t.id, later, 7));
  assert.ok(M.tasksOn(c, later).some((x) => x.id === t.id));
  const d = put(c, A.toggleTask(c, t.id, later, 8));
  assert.equal(d.tasks[t.id].date, later); assert.equal(d.tasks[t.id].done, 0);
});

test('clock times flow around fixed tasks', () => {
  const p = { ...M.PREFS, dayStart: 1020, pause: 10 };
  const t = (id, mins, at = null) => ({ id, mins, at });
  assert.deepEqual(A.timeline([t('a', 45), t('b', 30, 1080), t('c', 60)], p).map((x) => [x.t.id, x.at]), [['a', 1020], ['b', 1080], ['c', 1120]]);
  assert.equal(A.timeline([t('a', 60)], { ...p, dayStart: 1410 })[0].at, null);
});

test('the calendar file is well formed', () => {
  const b = book(draft('علم الأدوية، المستوى; الأول', 6, 5, { examAt: 540 }));
  const f = A.calendarFile(b, T, true, new Date(0));
  assert.equal((f.match(/BEGIN:VEVENT/g) || []).length, (f.match(/END:VEVENT/g) || []).length);
  assert.ok(f.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75), 'no long lines');
  const whole = f.replace(/\r\n /g, '');
  assert.match(whole, /SUMMARY:اختبار علم الأدوية، المستوى\\; الأول/);
  assert.match(whole, /DTSTART:20270109T090000/);
});

test('the timer: pause, resume, finish, and early stop', () => {
  const b = M.emptyBook(); const t0 = new Date(2027, 0, 3, 20).getTime();
  let t = newTimer(b, 'focus', t0);
  assert.equal(leftOf(t, t0 + 6e4), 24 * 6e4);
  t = pause(t, t0 + 5 * 6e4); assert.equal(leftOf(t, t0 + 9e9), 20 * 6e4);
  t = resume(t, t0 + 60 * 6e4); assert.equal(isOver(t, t0 + 79 * 6e4), false); assert.equal(isOver(t, t0 + 80 * 6e4), true);
  const s = sessionOf(t, t0 + 500 * 6e4);
  assert.deepEqual([s.mins, s.part, s.at, s.id], [25, 0, t0 + 80 * 6e4, t.id]);
  assert.deepEqual([sessionOf(t, t0 + 72 * 6e4).mins, sessionOf(t, t0 + 72 * 6e4).part], [17, 1]);
  assert.equal(sessionOf(newTimer(b, 'focus', t0), t0 + 2e4), null);
  assert.equal(sessionOf(newTimer(b, 'short', t0), t0 + 9e9), null);
  const four = put(b, [1, 2, 3, 4].map((i) => ['sessions', { id: `${i}`, date: T, at: i, mins: 25 }]));
  assert.equal(nextBreak(four, T), 'long'); assert.equal(nextBreak(b, T), 'short');
});

test('a task that comes again: each time stands alone, and the lectures move around it', () => {
  const day = '2027-01-10'; // a Sunday
  assert.deepEqual(A.repeatDates(day, 7, 3), ['2027-01-10', '2027-01-17', '2027-01-24']);
  assert.deepEqual(A.repeatDates(day, 1, 6, [5]), ['2027-01-10', '2027-01-11', '2027-01-12', '2027-01-13', '2027-01-14', '2027-01-16'], 'rest days are left out');
  let b = A.replan(M.emptyBook(), day, 600, { also: A.draftChanges(M.emptyBook(), { ...A.blankDraft(0), name: 'الإحصاء', exam: '2027-02-10', count: 12 }, day) }).book;
  const rec = { id: 'quiz', kind: 'own', title: 'كويز', subj: '', date: day, mins: 60, done: 0, doneOn: null, x: 0, at: null, note: 'مهم' };
  b = A.replan(b, day, 600, { also: A.repeatTask(rec, 7, 4) }).book;
  const mine = () => M.tasksOf(b).filter((t) => t.rep).sort((x, y) => x.date.localeCompare(y.date));
  assert.deepEqual(mine().map((t) => t.date), ['2027-01-10', '2027-01-17', '2027-01-24', '2027-01-31']);
  assert.equal(M.cleanBook(JSON.parse(JSON.stringify(b))).tasks.quiz.rep, b.tasks.quiz.rep, 'a backup keeps the series');
  // The second one and those after it move to Monday and get longer; the first stays.
  const second = mine()[1];
  b = M.withChanges(b, A.editSeries(b, second, { ...second, date: '2027-01-18', mins: 90 }));
  assert.deepEqual(mine().map((t) => [t.date, t.mins]), [['2027-01-10', 60], ['2027-01-18', 90], ['2027-01-25', 90], ['2027-02-01', 90]]);
  // A finished one is history: it does not go with the rest.
  b = M.withChanges(b, A.toggleTask(b, mine()[2].id, '2027-01-25'));
  assert.deepEqual(A.seriesFrom(b, mine()[1]).map((t) => t.date).sort(), ['2027-01-18', '2027-02-01']);
});

test('missed days of a repeating task do not pile up', () => {
  const day = '2027-01-10'; const rec = (id, title) => ({ id, kind: 'own', title, subj: '', date: day, mins: 15, done: 0, doneOn: null, x: 0, at: null, note: '' });
  let b = M.withChanges(M.emptyBook(), [...A.repeatTask(rec('a', 'ورد'), 1, 10), ...A.repeatTask(rec('b', 'كويز'), 7, 3), ['tasks', rec('c', 'واجب')]]);
  const late = (today) => M.overdue(b, today).map((t) => `${t.title} ${t.date}`).sort();
  assert.deepEqual(late('2027-01-14'), ['كويز 2027-01-10', 'واجب 2027-01-10'], 'the daily one is due again today; the weekly one is still owed');
  assert.deepEqual(late('2027-01-17'), ['واجب 2027-01-10'], 'the next weekly one has come');
  assert.deepEqual(late('2027-01-21'), ['كويز 2027-01-17', 'واجب 2027-01-10', 'ورد 2027-01-19'], 'after the last day only the last one is owed');
  b = A.catchUp(b, '2027-01-14', 600).book;
  assert.equal(M.tasksOf(b).filter((t) => t.date === '2027-01-14').length, 3, 'today gets its own daily one, the weekly one and the homework');
});
