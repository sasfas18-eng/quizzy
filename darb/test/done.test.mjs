// Whoever has done more is never worse off for it: what is done weighs on no day, in the plan or in the words.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as A from '../js/actions.js';
import * as M from '../js/model.js';
import { CALM, LIMIT, remedies, state, stateOf } from '../js/planner.js';
import { add } from '../js/dates.js';

const T = '2027-01-03'; // a Sunday: 180 minutes
const NOON = 720;
const put = (book, changes) => M.withChanges(book, changes.map(([k, r]) => [k, M.cleanRecord(k, r.id, { u: 1, ...r })]));
const draft = (name, count, o = {}) => ({ ...A.blankDraft(), key: name, name, count, ...o });
const planned = (b, drafts, min = NOON, o = {}) => A.replan(b, T, min, { also: drafts.flatMap((d) => A.draftChanges(b, d, T, 5)), ...o }).book;
const book = (...drafts) => planned(M.emptyBook(), drafts);
const say = (b, min = NOON) => { const n = A.outlook(b, T, min).news; return { ...n, text: n.text.replace(/\u00a0/g, ' '), title: n.title.replace(/\u00a0/g, ' ') }; };
const own = (b, id, mins = 30) => put(b, [['tasks', { id, kind: 'own', title: id, date: T, mins }]]);
const open = (b) => M.tasksOn(b, T).filter((t) => !t.done);
const tick = (b, id) => put(b, A.toggleTask(b, id, T, 9));
const calm = (n, where) => { assert.ok(!['crunch', 'tight', 'lost', 'late'].includes(n.id) && n.mood !== 'crunch', `${where}: [${n.id}] ${n.title} | ${n.text}`); };

test('nine lectures in one day: ahead at every step, and never a crunch', () => {
  for (const [name, o] of [['no exam', {}], ['six a day', { rate: 99 }], ['an exam in a month', { exam: add(T, 30) }], ['an exam in nine days', { exam: add(T, 9) }]]) {
    let b = book(draft('أحياء', 14, o));
    for (let i = 1; i <= 9; i++) {
      if (!open(b).length) { const t = A.nextAhead(b, T); b = put(b, A.takeAhead(t, T)); calm(say(b), `${name}, ${i} taken`); }
      b = tick(b, open(b)[0].id); calm(say(b), `${name}, ${i} done`);
    }
    assert.equal(M.subjectProgress(b, 'sأحياء').done, 9);
    const n = say(b); assert.equal(n.id, 'done'); assert.match(n.text, /^وضعك كويس، سابق بـ/); assert.deepEqual(n.act, ['ahead', 'استبق بمحطة']);
    const [d] = M.forecast(b, T, 1); assert.equal(d.mins, 405); assert.ok(d.full > 2, 'the feather is as tall as the work'); assert.deepEqual([d.todo, d.ratio, stateOf(d)], [0, 0, 'calm']);
  }
});

test('task after task: a day over its time is told so once, and lighter with each one done', () => {
  let b = M.emptyBook(); for (let i = 0; i < 7; i++) b = own(b, `t${i}`);
  assert.equal(say(b).id, 'tight'); assert.match(say(b).title, /^زحمة اليوم: 3 س 30 د$/); assert.match(say(b).text, /^مهامك في هذا اليوم أكثر من وقته/);
  for (let i = 0; i < 7; i++) { b = tick(b, `t${i}`); calm(say(b), `${i + 1} done`); }
  // 210 of 180 minutes are done, and he adds one more, and one more.
  for (let i = 7; i < 12; i++) { b = own(b, `t${i}`); calm(say(b), `task ${i + 1} added`); assert.equal(say(b).text, 'خلّصها وارتاح، وأي شي تخلّصه قبل يومه تسبق به.'); b = tick(b, `t${i}`); }
  assert.equal(say(b).id, 'done');
});

test('what the page says of today is what is left of it', () => {
  let b = own(book(draft('أحياء', 20, { rate: 4 })), 'قراءة'); const [one, two] = open(b).filter((t) => t.kind === 'lec');
  const text = () => say(b).text.split('.')[0];
  assert.equal(text(), 'عندك اليوم محاضرتين ومهمة (2 س)');
  b = tick(b, 'قراءة'); assert.equal(text(), 'باقي لك اليوم محاضرتين (1 س 30 د)');
  b = tick(b, one.id); assert.equal(text(), 'باقي لك اليوم محاضرة (45 د)');
  b = tick(tick(b, 'قراءة'), two.id); assert.equal(text(), 'باقي لك اليوم مهمة (30 د)');
  // The same where today is the heaviest day before an exam.
  let c = own(book(draft('أحياء', 4, { exam: add(T, 3) })), 'تلخيص', 60); c = own(c, 'واجب', 15);
  assert.match(say(c).text, /^عندك اليوم محاضرتين ومهمتين \(2 س 45 د\)\./);
  c = tick(c, 'واجب'); assert.match(say(c).text, /^باقي لك اليوم محاضرتين ومهمة \(2 س 30 د\)\./);
});

test('a day that really is too full is still a crunch, with a way out', () => {
  const b = book(draft('أحياء', 14, { exam: add(T, 20) })); const lecs = M.lecturesOf(b, 'sأحياء').flatMap((l) => l.parts);
  let piled = put(b, lecs.slice(0, 6).map((t) => ['tasks', { ...t, date: T }]));
  assert.equal(say(piled).id, 'crunch'); assert.match(say(piled).title, /6 محاضرات \(4 س 30 د\)/); assert.deepEqual(say(piled).act, ['catch', 'خفّفها']);
  // Two done, and the four that are left fit the day.
  piled = tick(tick(piled, lecs[0].id), lecs[1].id); calm(say(piled), 'two done');
});

test('the evening before an exam: the lectures stay in front of the student to the end', () => {
  const b = book(draft('أحياء', 6, { exam: add(T, 1) }));
  for (const min of [NOON, 1300, 1400, 1439, 1500, 1670]) { // up to 4 am it is still the same evening
    let c = b; const left = () => open(c).length;
    assert.equal(left(), 6);
    while (left()) { c = tick(c, open(c)[0].id); if (left() <= 4) { calm(say(c, min), `${left()} left at ${min}`); assert.equal(say(c, min).id, 'eve'); } }
    assert.match(say(c, min).text, /^خلّصت اللي عليك/);
  }
  // A subject written down at midnight, for tomorrow: here are its lectures, and today is no day for the other one.
  for (const min of [1400, 1500]) {
    const late = planned(M.emptyBook(), [draft('أحياء', 3, { exam: add(T, 1) }), draft('لغة', 5, { exam: add(T, 12) })], min);
    assert.equal(open(late).length, 3); assert.ok(open(late).every((t) => t.subj === 'sأحياء')); assert.equal(say(late, min).id, 'eve');
    assert.deepEqual(A.outlook(late, T, min).next.plan.unplaced, []); assert.equal(A.outlook(late, T, min).next.moved, 0, 'and nothing to put right');
  }
  // Only where the student takes no work at all is there no day.
  const rest = put(b, [['skips', { id: T }]]); assert.equal(say(rest).id, 'lost'); assert.match(say(rest).text, /لأن الأيام الباقية راحة أو مستثناة/);
});

test('working ahead takes nothing from the time before the exam', () => {
  const quiet = { ...M.emptyBook(), prefs: M.cleanPrefs({ spaced: false }) };
  let b = planned(quiet, [draft('أحياء', 14, { exam: add(T, 9) })]); const free = () => A.outlook(b, T, NOON).room[0].free;
  let last = free(); assert.ok(last > 0);
  for (let i = 0; i < 9; i++) {
    if (!open(b).length) b = put(b, A.takeAhead(A.nextAhead(b, T), T));
    b = tick(b, open(b)[0].id); assert.ok(free() >= last, `after ${i + 1}: ${free()} and ${last} before`); last = free();
  }
});

test('a subject added after a long day of work: nothing more for today, and no false alarm', () => {
  let b = book(draft('أحياء', 14, { exam: add(T, 20) }));
  for (let i = 0; i < 7; i++) { if (!open(b).length) b = put(b, A.takeAhead(A.nextAhead(b, T), T)); b = tick(b, open(b)[0].id); }
  for (const d of [draft('لغة', 8, { exam: add(T, 15) }), draft('رسم', 8)]) {
    const r = A.replan(b, T, NOON, { also: A.draftChanges(b, d, T, 5) });
    assert.equal(open(r.book).length, 0); assert.ok(r.plan.peak <= CALM, `${r.plan.peak}`); assert.equal(remedies(r.input, r.plan), null); assert.deepEqual(A.rescues(r.book, T, NOON).list, []);
    calm(say(r.book), d.name); assert.equal(state(A.peakOf(M.forecast(r.book, T, 30)).ratio), 'calm');
  }
  assert.ok(M.forecast(b, T, 1)[0].full > LIMIT);
});
