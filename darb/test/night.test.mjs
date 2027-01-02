// The student's day, pasted text, the example, and what happens once an exam has passed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { add, studyNow } from '../js/dates.js';
import * as M from '../js/model.js';
import * as A from '../js/actions.js';
import { dayNow, newTimer, pause, sessionOf } from '../js/timer.js';
import { clearExample, exampleChanges, hasExample, leftOver } from '../js/example.js';
import { makePlan } from '../js/planner.js';

const TODAY = '2026-12-26';
const book = (changes = [], prefs = {}) => {
  const b = M.withChanges(M.emptyBook(), changes.map(([k, r]) => [k, M.cleanRecord(k, r.id, r)]));
  return { ...b, prefs: M.cleanPrefs({ ...b.prefs, ...prefs }) };
};
const draft = (o) => ({ ...A.blankDraft(0), ...o });

test('until 4 am it is still last night', () => {
  assert.deepEqual(studyNow(240, new Date(2026, 11, 27, 1, 30)), { today: TODAY, minute: 1530 });
  assert.deepEqual(studyNow(240, new Date(2026, 11, 27, 4, 0)), { today: '2026-12-27', minute: 240 });
  assert.deepEqual(studyNow(0, new Date(2026, 11, 27, 0, 0)), { today: '2026-12-27', minute: 0 });
  assert.equal(studyNow(240, new Date(2027, 0, 1, 2, 0)).today, '2026-12-31');
});

test('a session after midnight belongs to the night it was studied in', () => {
  const end = new Date(2026, 11, 27, 1, 0).getTime();
  const t = { id: 'a', mode: 'focus', length: 25, left: 25 * 6e4, until: end, task: '', subj: '', tree: 0 };
  assert.equal(sessionOf(t, end + 1000, { prefs: { newDay: 240 } }).date, TODAY);
  assert.equal(sessionOf(t, end + 1000).date, '2026-12-27');
});

test('someone who studies until 2 am still has room today at midnight', () => {
  const late = M.cleanPrefs({ dayEnd: 1560, newDay: 240 });
  assert.equal(late.dayEnd, 1560);
  const b = book([], late);
  assert.equal(M.plannerInput(b, TODAY, 1445).left, 115);
  assert.equal(M.plannerInput(book(), TODAY, 1445).left, 0);
});

test('a station after midnight lands on the right day of the calendar file', () => {
  const b = book([['tasks', { id: 'x', kind: 'own', title: 'قراءة', date: TODAY, mins: 60, done: 0 }], ['tasks', { id: 'y', kind: 'own', title: 'حل', date: TODAY, mins: 60, done: 0 }]], { dayStart: 1410, dayEnd: 1560, pause: 0 });
  const file = A.calendarFile(b, TODAY, true, new Date(Date.UTC(2026, 11, 26)));
  assert.match(file, /DTSTART:20261226T233000/);
  assert.match(file, /DTSTART:20261227T003000/);
});

test('a pasted timetable is read in the forms students write it', () => {
  const got = A.parseSchedule('التشريح 10/1 12 محاضرة\nاختبار الفسيولوجيا يوم الثلاثاء 12 يناير 2027 الساعة 9:30 ص\nالكيمياء الحيوية | 2027-01-15 | 1:00 م | 8 محاضرات | 50 دقيقة\nالأدوية ١٨/١/٢٠٢٧\n\nكلام بدون تاريخ', TODAY);
  assert.deepEqual(got.map((d) => [d.name, d.exam, d.examAt, d.count, d.mins]), [
    ['التشريح', '2027-01-10', null, 12, 45],
    ['الفسيولوجيا', '2027-01-12', 570, 10, 45],
    ['الكيمياء الحيوية', '2027-01-15', 780, 8, 50],
    ['الأدوية', '2027-01-18', null, 10, 45],
  ]);
});

test('pasted cards: a bar, a tab, two colons or a question mark and a dash', () => {
  assert.deepEqual(A.parseCards('المول | 6.02\nوش الذرة؟ - أصغر جزء\nA::B\nx\ty\nبدون جواب\n | \n'), [{ q: 'المول', a: '6.02' }, { q: 'وش الذرة؟', a: 'أصغر جزء' }, { q: 'A', a: 'B' }, { q: 'x', a: 'y' }]);
});

test('a subject whose exam has passed can be renamed, or given its next exam', () => {
  const b = book([['subjects', { id: 's', name: 'التشريح', exam: add(TODAY, -3) }], ['tasks', { id: 's:0', lec: 's:0', kind: 'lec', subj: 's', n: 0, date: add(TODAY, -5), mins: 45, done: 1, doneOn: add(TODAY, -5) }]]);
  const d = A.draftOf(b, b.subjects.s);
  assert.equal(A.draftProblem({ ...d, name: 'التشريح 1' }, TODAY), '');
  assert.match(A.draftProblem({ ...d, exam: add(TODAY, -1) }, TODAY), /بعد اليوم/);
  const next = { ...d, exam: add(TODAY, 20), count: 6 };
  assert.equal(A.draftProblem(next, TODAY), '');
  const r = A.replan(b, TODAY, 600, { also: A.draftChanges(b, next, TODAY) });
  assert.equal(r.plan.items.length, 5);
  assert.equal(M.subjectProgress(r.book, 's').done, 1);
});

test('lectures studied before a subject was added are done, and weigh on no day ahead', () => {
  const d = draft({ name: 'الإحصاء', exam: add(TODAY, 10), count: 10, before: 4 });
  const r = A.replan(M.emptyBook(), TODAY, 600, { also: A.draftChanges(M.emptyBook(), d, TODAY) });
  assert.deepEqual(M.subjectProgress(r.book, `s${d.key}`), { total: 10, done: 4, mins: 450, doneMins: 180 });
  assert.equal(r.plan.items.length, 6);
  assert.equal(Math.min(...r.plan.items.map((i) => i.n)), 4);
  assert.deepEqual(M.plannerInput(r.book, TODAY, 600).did, { [TODAY]: 0 }); assert.equal(M.tasksOn(r.book, TODAY).filter((t) => t.done).length, 0);
  const early = r.plan.reviews.flatMap((x) => x.refs).filter((x) => +x.lec.split(':')[1] < 4);
  assert.equal(early.length, 0, 'no review for what was learned long ago');
});

test('the example shows a working term and leaves nothing behind', () => {
  const now = new Date(2026, 11, 26, 18, 0).getTime();
  const r = A.replan(M.emptyBook(), TODAY, 1080, { also: exampleChanges(TODAY, now) });
  assert.ok(hasExample(r.book));
  assert.equal(M.subjectsOf(r.book).length, 3);
  assert.equal(M.overdue(r.book, TODAY).length, 0);
  assert.equal(r.plan.unplaced.length, 0);
  assert.ok(r.plan.peak <= 1.05, `the example is no crunch: ${r.plan.peak}`);
  assert.ok(M.streak(r.book, TODAY) >= 2);
  const mine = ['tasks', { id: 'mine', kind: 'own', title: 'لي', date: TODAY, mins: 20, done: 0 }];
  const both = M.withChanges(r.book, [[mine[0], M.cleanRecord('tasks', 'mine', mine[1])]]);
  const after = M.withChanges(both, clearExample(both));
  assert.ok(!hasExample(after));
  assert.deepEqual(M.tasksOf(after).map((t) => t.id), ['mine']);
  assert.equal(M.live(after.sessions).length + M.live(after.cards).length + M.subjectsOf(after).length, 0);
});

test('what stayed behind of an example that was cleared goes too, and nothing of one that was asked for again', () => {
  let u = 1000; const put = (b, changes) => M.withChanges(b, changes.map(([k, r]) => [k, { ...r, u: ++u }])); const now = new Date(2026, 11, 26, 18, 0).getTime();
  const mine = ['cards', M.cleanRecord('cards', 'mine', { id: 'mine', q: 'س', a: 'ج', subj: '' })]; const b = put(put(M.emptyBook(), exampleChanges(TODAY, now)), [mine]); assert.equal(leftOver(b).length, 0, 'it is there to be used');
  const gone = clearExample(b); const all = put(b, gone); assert.equal(leftOver(all).length, 0);
  for (const kind of ['tasks', 'sessions', 'cards']) { // the page was closed before these had arrived
    const half = { ...all, [kind]: b[kind] }; const rest = leftOver(half); assert.equal(rest.length, M.live(b[kind]).filter((r) => r.id !== 'mine').length); assert.ok(rest.every(([k, r]) => k === kind && r.x));
    const clean = M.withChanges(half, rest); assert.equal(leftOver(clean).length, 0); assert.deepEqual(M.live(clean.cards).map((c) => c.id), ['mine'], 'the student\'s own card stays');
  }
  const again = put(all, exampleChanges(TODAY, now)); assert.equal(leftOver(again).length, 0); assert.equal(leftOver({ ...again, subjects: all.subjects }).length, 0, 'not even where its subjects have not arrived yet');
  assert.equal(leftOver(put(all, [['subjects', { ...b.subjects['demo:stat'] }]])).length, 0, 'the clearing was taken back');
});

test('the example is fine on every day of the week and at any hour', () => {
  for (let k = 0; k < 7; k++) for (const minute of [30, 600, 1200, 1500]) {
    const today = add(TODAY, k);
    const r = A.replan(M.emptyBook(), today, minute, { also: exampleChanges(today, new Date(2026, 11, 26 + k, Math.floor(minute / 60) % 24, 0).getTime()) });
    assert.equal(r.plan.unplaced.length, 0);
    assert.ok(r.plan.peak <= 1.35, `${today} ${minute}: ${r.plan.peak}`);
  }
});

test('free days before exams are given up together, then handed back wherever they cost nothing', () => {
  const units = (subj, n) => Array.from({ length: n }, (_, i) => ({ id: `${subj}${i}`, lec: `${subj}${i}`, subj, n: i, o: 0, mins: 45 }));
  const cap = [180, 180, 180, 180, 180, 180, 180];
  const tight = makePlan({ today: TODAY, subjects: [{ id: 'a', exam: add(TODAY, 4), buffer: 1, final: 0 }, { id: 'b', exam: add(TODAY, 14), buffer: 1, final: 0 }], units: [...units('a', 16), ...units('b', 8)], prefs: { cap, spaced: false } });
  assert.deepEqual(tight.dropped, ['a'], 'only the subject that needs its day loses it');
  assert.ok(tight.peak <= 1.05);
});

test('the day after an exam the hoopoe asks for the next one', () => {
  const b = book([['subjects', { id: 's', name: 'التشريح', exam: add(TODAY, -1) }], ['subjects', { id: 'z', name: 'الأدوية', exam: add(TODAY, 20) }], ['tasks', { id: 'z:0', lec: 'z:0', kind: 'lec', subj: 'z', n: 0, date: TODAY, mins: 45, done: 0 }]]);
  const { news } = A.outlook(b, TODAY, 600);
  assert.equal(news.id, 'crossed');
  assert.deepEqual([news.act[0], news.act[2]], ['next', 's']);
});

test('two hours after an exam began its gate is crossed, and the other one of that day is still ahead', () => {
  const sits = (...l) => book(l.map(([id, name, examAt]) => ['subjects', { id, name, exam: TODAY, examAt }]).concat([['subjects', { id: 'z', name: 'الأدوية', exam: add(TODAY, 20) }], ['tasks', { id: 'z:0', lec: 'z:0', kind: 'lec', subj: 'z', n: 0, date: add(TODAY, 1), mins: 45, done: 0 }]])); const at = (b, minute) => A.outlook(b, TODAY, minute).news;
  const one = sits(['s', 'التشريح', 600]); assert.equal(at(one, 570).id, 'exam'); assert.equal(at(one, 660).id, 'exam', 'while it is on'); assert.equal(at(one, 720).id, 'crossed'); assert.deepEqual([at(one, 720).act[0], at(one, 720).act[2]], ['next', 's']); assert.match(at(one, 720).title, /التشريح/);
  const two = sits(['s', 'التشريح', 540], ['k', 'الكيمياء', 840]); assert.match(at(two, 500).title, /التشريح و.?الكيمياء|الكيمياء و.?التشريح/); assert.equal(at(two, 700).id, 'exam'); assert.ok(/الكيمياء/.test(at(two, 700).title) && !/التشريح/.test(at(two, 700).title), 'the one that is over is not wished luck for'); assert.equal(at(two, 980).id, 'crossed');
  const bare = sits(['s', 'التشريح', null]); assert.equal(at(bare, 1300).id, 'exam', 'without an hour it lasts the whole day');
});

test('a small task on a rest day, or work finished late at night, raises no alarm', () => {
  const lec = (n) => ['tasks', { id: `s:${n}`, lec: `s:${n}`, kind: 'lec', subj: 's', n, date: add(TODAY, n + 1), mins: 45, done: 0 }];
  const b = book([['subjects', { id: 's', name: 'التشريح', exam: add(TODAY, 12) }], lec(0), lec(1), lec(2),
    ['tasks', { id: 'o', kind: 'own', title: 'اتصال', date: add(TODAY, 6), mins: 20, done: 0 }], ['tasks', { id: 'd', kind: 'own', title: 'حل', date: TODAY, mins: 60, done: 1, doneOn: TODAY }]], { off: [5] });
  assert.equal(M.forecast(b, TODAY, 7)[6].off, true);
  const night = A.outlook(b, TODAY, 1420);
  assert.equal(night.news.mood, 'done', 'today is finished, and nothing ahead is a crunch');
  assert.ok(night.wait.days > 1, `there is time to wait: ${night.wait.days}`);
  assert.ok(night.next.plan.peak < 1);
});

test('a focus session that runs past 4 am keeps its day open, and is counted for it', () => {
  const at = (h, m) => +new Date(2026, 11, 27, h, m); const b = { ...M.emptyBook(), prefs: { ...M.PREFS, newDay: 240 } };
  const t = newTimer(b, 'focus', at(3, 50), { length: 25 });
  assert.deepEqual(dayNow(b.prefs, t, at(3, 55)), { today: '2026-12-26', minute: 1675 });
  assert.deepEqual(dayNow(b.prefs, t, at(4, 5)), { today: '2026-12-26', minute: 1685 }, 'still the same night');
  assert.deepEqual(dayNow(b.prefs, t, at(4, 15)), { today: '2026-12-27', minute: 255 }, 'over: the new day begins');
  assert.equal(sessionOf(t, at(4, 16), { prefs: b.prefs }).date, '2026-12-26');
  assert.deepEqual(dayNow(b.prefs, pause(t, at(3, 58)), at(4, 5)), { today: '2026-12-27', minute: 245 }, 'a paused one holds nothing');
  assert.deepEqual(dayNow(b.prefs, newTimer(b, 'short', at(3, 58)), at(4, 1)), { today: '2026-12-27', minute: 241 }, 'nor does a break');
  assert.deepEqual(dayNow(b.prefs, null, at(4, 1)), { today: '2026-12-27', minute: 241 });
});
