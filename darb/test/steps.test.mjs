// A big task is its steps, each on its own day and in its order; and a task that is done at ease, with no day to hand it in.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as A from '../js/actions.js';
import * as J from '../js/jobs.js';
import * as M from '../js/model.js';
import { capacityOf } from '../js/planner.js';
import { add, diff } from '../js/dates.js';
import { feedOf } from '../js/widget.js';

const T = '2027-01-03'; // a Sunday: 180 minutes a day, and 120 on Thursday and Friday
const NOON = 720; const day = (n) => add(T, n); const plain = (s) => s.replace(/\u00a0/g, ' ');
const put = (book, changes) => M.withChanges(book, changes.map(([k, r]) => [k, M.cleanRecord(k, r.id, { u: 1, ...r })]));
const own = (id, date, o = {}) => ['tasks', { id, kind: 'own', title: id, date, mins: 30, ...o }];
const rows = (...l) => l.map(([name, mins, o]) => ({ name, mins, ...o }));
const RESEARCH = rows(['الموضوع', 30], ['المصادر', 60], ['المسودة', 120], ['المراجعة', 45]);
let made = 1;
// As the window adds it.
const give = (b, title, due, steps, { today = T, minute = NOON, pick = null, ...f } = {}) => A.layJob(b, { title, subj: '', note: '', due, ...f }, J.bySteps(J.numbered(steps), J.daysFor(b, due, today, minute), due, pick), today, minute, { now: (made += 1000) });
const walk = (b, title, pace, { amt = 0, one = 3, unit, total = amt * one, today = T } = {}) => A.layJob(b, { title, subj: '', note: '', due: '', unit, start: 1 }, J.paced(total, J.daysFor(b, '', today, NOON), pace, amt), today, NOON, { now: (made += 1000) });
const jobs = (b) => [...M.jobsOf(b).values()];
const show = (parts, today = T) => parts.map((p) => `${diff(today, p.date)}:${p.step}${p.o ? '+' : ''}`).join(' '); const laid = (b, today = T) => show(jobs(b)[0].parts, today);
const plan = (b, due, steps = RESEARCH, pick = null, minute = NOON) => J.bySteps(steps, J.daysFor(b, due, T, minute), due, pick);
const inOrder = (parts) => { const l = [...parts].sort((a, b) => a.date.localeCompare(b.date) || a.n - b.n || a.o - b.o); return l.every((p, i) => !i || l[i - 1].n < p.n || (l[i - 1].n === p.n && l[i - 1].o < p.o)); };

// ---- its days -------------------------------------------------------------------------------------
test('the steps keep their order, a long one takes more than a day, and the day before it is handed in stays free where it can', () => {
  const b = M.emptyBook();
  assert.equal(show(plan(b, day(7))), '0:الموضوع 1:المصادر 2:المسودة 3:المسودة+ 4:المراجعة');
  assert.equal(show(plan(b, day(4))), '0:الموضوع 0:المصادر 1:المسودة 2:المسودة+ 3:المراجعة', 'short ones share a day where there are fewer');
  assert.deepEqual(plan(b, day(1)).map((p) => [p.date, p.step, p.mins]), RESEARCH.map((r) => [T, r.name, r.mins]), 'all of it on the one day there is, and no step in two');
  assert.equal(show(plan(b, day(7), rows(['أ', 15], ['ب', 15], ['ج', 20]))), '0:أ 0:ب 0:ج', 'an hour of short ones is one day');
  assert.deepEqual(plan(b, day(7)).map((p) => [p.n, p.o, p.mins]), [[1, 0, 30], [2, 0, 60], [3, 0, 60], [3, 1, 60], [4, 0, 45]]);
});
test('full days are left alone, and the days the student chose are each given some of it', () => {
  const b = put(M.emptyBook(), [0, 1, 2].map((n) => own(`م${n}`, day(n), { mins: 150 }))); assert.ok(plan(b, day(7)).every((p) => p.date >= day(3) && p.date < day(7)));
  const E = M.emptyBook(); assert.equal(show(plan(E, day(7), RESEARCH, [day(5), day(1), day(2)])), '1:الموضوع 1:المصادر 2:المسودة 5:المسودة+ 5:المراجعة'); assert.equal(new Set(plan(E, day(7), RESEARCH, [0, 1, 2, 3, 4, 5, 6].map(day)).map((p) => p.date)).size, 7);
  assert.deepEqual(plan(E, day(7), rows(['أ', 5]), [day(1), day(2)]).map((p) => [p.date, p.mins]), [[day(1), 5]], 'five minutes are not cut'); assert.deepEqual(plan(E, day(7), RESEARCH, [day(9)]), plan(E, day(7)), 'a day that is no longer before it says nothing');
});
test('whatever the days and the steps look like, all of it is there, in order and in time', () => {
  let s = 11; const rnd = (n) => { s = (s * 1103515245 + 12345) & 0x7fffffff; return (s >> 8) % n; };
  for (let i = 0; i < 500; i++) {
    const b = { ...put(M.emptyBook(), Array.from({ length: rnd(12) }, (_, k) => own(`k${k}`, day(rnd(20)), { mins: 10 + rnd(200) }))), prefs: M.cleanPrefs({ off: [0, 1, 2, 3, 4, 5, 6].filter(() => rnd(4) === 0), cap: Array.from({ length: 7 }, () => 30 * rnd(9)) }) };
    const due = rnd(4) ? day(rnd(40)) : ''; const steps = Array.from({ length: 1 + rnd(9) }, (_, k) => ({ name: `خ${k}`, mins: 5 + 5 * rnd(rnd(5) ? 30 : 250) })); const minute = rnd(1500); const span = J.daysFor(b, due, T, minute);
    const pick = rnd(3) ? null : span.list.filter(() => rnd(3) === 0).map((d) => d.date); const parts = J.bySteps(steps, span, due, pick); const where = JSON.stringify({ i, due, steps, minute, pick, parts });
    steps.forEach((r, q) => assert.equal(parts.filter((p) => p.n === q + 1).reduce((m, p) => m + p.mins, 0), r.mins, where)); assert.ok(inOrder(parts), where);
    assert.ok(parts.every((p) => p.mins > 0 && p.mins <= 600 && p.date >= T && (!due || p.date < due || span.why === 'due' || due === T)), where); if (!span.why && due !== T && !pick?.length) assert.ok(parts.every((p) => capacityOf(p.date, M.plannerPrefs(b)) > 0), where);
    if (pick?.length) { const on = new Set(parts.map((p) => p.date)); assert.ok([...on].every((d) => pick.includes(d)), where); if (steps.reduce((m, r) => m + r.mins, 0) >= 60 * pick.length) assert.equal(on.size, pick.length, where); }
    const r = A.layJob(b, { title: 'م', subj: '', note: '', due }, parts, T, minute, { now: 5 }); const [j] = jobs(r.book); assert.equal(j.left, steps.reduce((m, x) => m + x.mins, 0), where); assert.deepEqual(j.open.map((t) => `${t.date}${t.n}.${t.o}`), parts.map((p) => `${p.date}${p.n}.${p.o}`), where);
  }
});

// ---- what it is made of ---------------------------------------------------------------------------
test('each step is a task of its own, with the name of both', () => {
  const r = give(M.emptyBook(), 'بحث الثقافة', day(7), RESEARCH); const [j] = jobs(r.book); const name = (t) => `${A.titleOf(r.book, t)} | ${plain(A.partOf(r.book, t))}`;
  assert.deepEqual(j.parts.map(name), ['بحث الثقافة: الموضوع | الخطوة 1 من 4', 'بحث الثقافة: المصادر | الخطوة 2 من 4', 'بحث الثقافة: المسودة | الخطوة 3 من 4، الجزء 1 من 2', 'بحث الثقافة: المسودة | الخطوة 3 من 4، الجزء 2 من 2', 'بحث الثقافة: المراجعة | الخطوة 4 من 4']);
  assert.deepEqual(j.steps, [1, 2, 3, 4]); assert.equal(j.left, 255); assert.equal(plain(r.text), 'وزّعتها على 5 أيام، وتسليمها الأحد 10 يناير'); assert.equal(j.unit, '');
  const one = give(M.emptyBook(), 'بحث', day(7), rows(['المصادر', 30])).book; assert.equal(A.partOf(one, jobs(one)[0].parts[0]), '', 'one step has no number');
  const names = feedOf(r.book, T).items.map((x) => x.title); assert.deepEqual(names.slice(0, 2), ['بحث الثقافة: الموضوع', 'بحث الثقافة: المصادر']); assert.ok(names.every((x) => x.length <= 42), names.join(' | '));
  const long = give(M.emptyBook(), 'مشروع مقرر مبادئ التسويق الرقمي', day(9), rows(['أجمع بيانات العملاء من الاستبيان وأرتبها', 60])).book; assert.match(feedOf(long, T).items[0].title, /^أجمع بيانات العملاء.*\(مشروع.*\)$/);
});
test('on one day they stand in their order, and the steps of two tasks are not mixed', () => {
  let b = give(M.emptyBook(), 'أ', day(1), rows(['1', 15], ['2', 15], ['3', 15])).book; b = give(b, 'ب', day(1), rows(['1', 15], ['2', 15])).book; assert.deepEqual(M.tasksOn(b, T).map((t) => A.titleOf(b, t)), ['أ: 1', 'أ: 2', 'أ: 3', 'ب: 1', 'ب: 2']);
});
test('edited: a step keeps its task, whatever its name, its place and its length become', () => {
  let b = give(M.emptyBook(), 'بحث', day(9), RESEARCH).book; const job = jobs(b)[0]; b = put(b, A.toggleTask(b, job.parts[0].id, T, 9)); let j = jobs(b)[0]; const list = J.rowsOf(j);
  assert.deepEqual(list.map((r) => [r.name, r.mins, r.n, r.ids.length]), [['المصادر', 60, 2, 1], ['المسودة', 120, 3, 2], ['المراجعة', 45, 4, 1]]);
  const lay = (book, next, due = day(9)) => { const was = jobs(book)[0]; const r = A.layJob(book, { title: was.title, subj: '', note: '', due }, J.bySteps(J.numbered(next, was), J.daysFor(book, due, T, NOON, was.open), due), T, NOON, { job: was.id, now: (made += 1000) }); return r.book; };
  // One is renamed, one goes, a new one comes between, and two change places.
  const c = lay(b, [list[1], { name: 'أسأل الدكتور', mins: 20 }, { ...list[0], name: 'المراجع' }]); j = jobs(c)[0]; assert.deepEqual(j.parts.map((t) => `${t.n}:${t.step}${t.done ? '✓' : ''}`), ['1:الموضوع✓', '2:المسودة', '2:المسودة', '3:أسأل الدكتور', '4:المراجع']);
  assert.ok(list[1].ids.every((id) => c.tasks[id].step === 'المسودة')); assert.equal(c.tasks[list[0].ids[0]].step, 'المراجع'); assert.equal(c.tasks[list[2].ids[0]].x, 1); assert.equal(j.id, job.id); assert.equal(j.left, 200);
  // A step that is half done goes on under its new name, and the half that is done has it too.
  const half = put(c, A.toggleTask(c, list[1].ids[0], T, 10)); const d = lay(half, J.rowsOf(jobs(half)[0]).map((r) => (r.name === 'المسودة' ? { ...r, name: 'الكتابة' } : r)).reverse()); j = jobs(d)[0]; assert.equal(d.tasks[list[1].ids[0]].step, 'الكتابة'); assert.ok(d.tasks[list[1].ids[0]].done);
  assert.deepEqual(j.steps, [1, 2, 3, 4]); assert.deepEqual(j.parts.map((t) => `${t.n}:${t.step}${t.done ? '✓' : ''}`), ['1:الموضوع✓', '4:الكتابة✓', '2:المراجع', '3:أسأل الدكتور', '4:الكتابة']);
  // And one that is half done and taken out: what was done of it stays a step of its own.
  const e = lay(half, J.rowsOf(jobs(half)[0]).filter((r) => r.name !== 'المسودة')); assert.deepEqual(jobs(e)[0].parts.map((t) => `${t.n}:${t.step}${t.done ? '✓' : ''}`), ['1:الموضوع✓', '2:المسودة✓', '3:أسأل الدكتور', '4:المراجع']);
});
test('a plain task becomes steps and keeps its files; steps become hours or pages, and back', () => {
  const b = put(M.emptyBook(), [own('t1', T, { title: 'بحث', mins: 120, at: 960 })]); const t = b.tasks.t1; const parts = J.bySteps(J.numbered(rows(['أ', 60], ['ب', 60])), J.daysFor(b, day(5), T, NOON, [t]), day(5));
  let now = A.layJob(b, { title: 'بحث', subj: '', note: '', due: day(5) }, parts, T, NOON, { first: t, now: 50 }).book; let j = jobs(now)[0]; assert.equal(j.id, 't1'); assert.equal(now.tasks.t1.step, 'أ'); assert.equal(M.fileKey(j.parts[1]), 't1');
  now = put(now, A.toggleTask(now, 't1', T, 9)); j = jobs(now)[0]; const open = J.daysFor(now, day(5), T, NOON, j.open);
  const pages = A.layJob(now, { title: 'بحث', subj: '', note: '', due: day(5), unit: 'p', start: 1 }, J.spread(90, open, null, 30), T, NOON, { job: 't1', now: 60 }).book; j = jobs(pages)[0]; assert.equal(j.steps, null); assert.equal(j.rest, 30); assert.ok(j.open.every((x) => x.step === undefined && x.n === undefined)); assert.equal(pages.tasks.t1.step, 'أ', 'what was done is still that step'); assert.equal(pages.tasks.t1.unit, undefined);
  assert.equal(A.titleOf(pages, pages.tasks.t1), 'بحث: أ'); const said = put(pages, J.partChanges(pages, { ...pages.tasks.t1, note: 'تم' })); assert.equal(jobs(said)[0].rest, 30, 'a note on the step leaves the pages alone'); assert.ok(jobs(said)[0].parts.every((x) => x.note === 'تم'));
  const back = A.layJob(pages, { title: 'بحث', subj: '', note: '', due: day(5) }, J.bySteps(J.numbered(rows(['ج', 30]), j), J.daysFor(pages, day(5), T, NOON, j.open), day(5)), T, NOON, { job: 't1', now: 70 }).book; assert.deepEqual(jobs(back)[0].parts.map((x) => `${x.n}:${x.step}`), ['1:أ', '2:ج']); assert.equal(jobs(back)[0].unit, '');
  const { job, due, step, n, o, ...is } = J.plainTask(jobs(back)[0].open[0]); assert.deepEqual([job, due, step, n, o], [undefined, undefined, undefined, undefined, undefined]); assert.equal(is.kind, 'own');
});
test('one step by itself: its name, and that it goes with all of it', () => {
  const b = give(M.emptyBook(), 'بحث', day(9), RESEARCH).book; const draft = jobs(b)[0].parts.filter((t) => t.step === 'المسودة');
  const c = put(b, J.partChanges(b, { ...draft[0], step: 'الكتابة', mins: 90, title: 'بحث الثقافة' })); assert.deepEqual(jobs(c)[0].parts.map((t) => `${t.title}:${t.step}:${t.mins}`), ['بحث الثقافة:الموضوع:30', 'بحث الثقافة:المصادر:60', 'بحث الثقافة:الكتابة:90', 'بحث الثقافة:الكتابة:60', 'بحث الثقافة:المراجعة:45']);
  const gone = put(b, A.dropTask(b, draft[0].id)); assert.deepEqual(jobs(gone)[0].parts.map((t) => t.step), ['الموضوع', 'المصادر', 'المراجعة']); assert.equal(plain(A.partOf(gone, jobs(gone)[0].parts[2])), 'الخطوة 3 من 3');
  const half = put(b, A.toggleTask(b, draft[0].id, T, 9)); assert.deepEqual(jobs(put(half, A.dropTask(half, draft[1].id)))[0].parts.map((t) => t.step), ['المسودة', 'الموضوع', 'المصادر', 'المراجعة'], 'what was done of it stays');
});
test('«خلّصتها كلها»: its steps are done and not thrown away', () => {
  const b = give(M.emptyBook(), 'بحث', day(9), RESEARCH).book; const c = put(b, A.toggleTask(b, jobs(b)[0].parts[0].id, T, 9)); const [j] = jobs(c); const d = put(c, J.finishAll(c, j.parts[0].id, day(2), 20)); assert.equal(jobs(d)[0].open.length, 0); assert.equal(jobs(d)[0].parts.length, 5); assert.ok(jobs(d)[0].parts.slice(1).every((t) => t.doneOn === day(2)));
  assert.equal(plain(J.doneWords(jobs(d)[0], day(2))), 'خلّصت «بحث» قبل تسليمها بـ 7 أيام. كفو!');
});

// ---- as the days pass -----------------------------------------------------------------------------
test('a step that was missed comes to today, and those after it give way only where they have to', () => {
  const b = give(M.emptyBook(), 'بحث', day(9), RESEARCH).book; assert.equal(laid(b), '0:الموضوع 1:المصادر 2:المسودة 3:المسودة+ 5:المراجعة');
  assert.deepEqual(A.slide(b, T), []); const c = put(b, A.slide(b, day(1))); assert.equal(laid(c, day(1)), '0:الموضوع 1:المصادر 2:المسودة 3:المسودة+ 4:المراجعة', 'the last one has room, and stays on its day'); assert.deepEqual(M.overdue(b, day(1)), []);
  const d = put(b, A.slide(b, day(2))); assert.equal(laid(d, day(2)), '0:الموضوع 1:المصادر 2:المسودة 3:المسودة+ 4:المراجعة', 'two days lost move all of them on'); assert.ok(inOrder(jobs(d)[0].open)); assert.deepEqual(A.slide(d, day(2)), []);
  const late = put(b, A.slide(b, day(5))); assert.equal(laid(late, day(5)), '0:الموضوع 0:المصادر 1:المسودة 2:المسودة+ 3:المراجعة', 'and where few are left they share them');
  const e = put(b, A.slide(b, day(8))); assert.ok(jobs(e)[0].open.every((t) => t.date === day(8))); assert.ok(inOrder(jobs(e)[0].open)); assert.deepEqual(A.slide(e, day(9)).map(([, r]) => r.date), [9, 9, 9, 9, 9].map(day)); assert.deepEqual(A.slide(e, day(10)), []); assert.equal(M.overdue(e, day(10)).length, 5);
});
test('the order the student gave the days stays, and so does a day that was chosen', () => {
  const b = give(M.emptyBook(), 'بحث', day(12), RESEARCH).book; const last = jobs(b)[0].parts.find((t) => t.step === 'المراجعة'); const c = put(b, J.partChanges(b, { ...last, date: day(10) }));
  const d = put(c, A.slide(c, day(1))); assert.equal(jobs(d)[0].parts.find((t) => t.step === 'المراجعة').date, day(10)); assert.ok(inOrder(jobs(d)[0].open));
  const first = put(b, J.partChanges(b, { ...last, date: T })); const moved = put(first, A.slide(first, day(1))); assert.ok(jobs(moved)[0].open.every((t) => t.date >= day(1))); assert.ok(jobs(moved)[0].parts.findIndex((t) => t.step === 'المراجعة') <= 1, 'one that was brought forward is not put back');
});
test('a day that is closed gives its steps away, in order; an open one keeps them, and every device moves them alike', () => {
  const b = give(M.emptyBook(), 'بحث', day(9), RESEARCH).book; const r = A.replan(b, T, NOON, { also: [['skips', { id: day(2), x: 0 }]] }); const l = jobs(r.book)[0].open; assert.ok(l.every((t) => t.date !== day(2) && t.date < day(9))); assert.ok(inOrder(l)); assert.equal(jobs(r.book)[0].left, 255); assert.deepEqual(A.replan(b, T, NOON, {}).changes, []);
  const words = (x) => JSON.stringify(x.map(([, q]) => [q.id, q.date])); assert.equal(words(A.slide(b, day(3))), words(A.slide(M.cleanBook(JSON.parse(JSON.stringify(b))), day(3))));
  const ahead = put(b, A.takeAhead(jobs(b)[0].parts[1], T)); const home = put(ahead, A.slide(ahead, day(1))); assert.equal(home.tasks[jobs(b)[0].parts[1].id].was, undefined); assert.ok(inOrder(jobs(home)[0].open));
});

// ---- at ease --------------------------------------------------------------------------------------
test('without a day to hand it in, so much of it each study day, and nothing of it is ever late', () => {
  const r = walk(M.emptyBook(), 'كتاب الإدارة', 15, { unit: 'p', amt: 310 }); const [j] = jobs(r.book); assert.equal(j.parts.length, 21); assert.ok(j.parts.slice(0, 20).every((t, i) => t.amt === 15 && t.mins === 45 && t.date === day(i))); assert.equal(j.parts[20].amt, 10); assert.equal(j.due, '');
  assert.equal(plain(r.text), 'وزّعتها على 21 يوم، 15 صفحة كل يوم، وتخلّصها السبت 23 يناير'); assert.equal(plain(J.planWords(j.parts, '', T, '', 'p')), 'أوزّعها لك على 21 يوم، 15 صفحة كل يوم، وتخلّصها السبت 23 يناير.');
  assert.deepEqual(M.overdue(r.book, day(30)), []); assert.ok(M.forecast(r.book, T, 30).every((d) => !d.dues.length)); assert.equal(A.horizon(r.book, T), 21); assert.ok(!/تسليم/.test(A.calendarFile(r.book, T, false))); assert.ok(!/تسليم/.test(A.planText(r.book, T, 7)));
  const c = put(r.book, A.toggleTask(r.book, j.parts[0].id, T, 9)); assert.equal(plain(J.leftWords(jobs(c)[0], T)), 'باقي منها 295 صفحة، 14 س 45 د. تخلّصها السبت 23 يناير');
  const min = walk(M.emptyBook(), 'كتاب', 60, { total: 250 }); assert.deepEqual(jobs(min.book)[0].parts.map((t) => t.mins), [50, 50, 50, 50, 50]);
});
test('rest days and full days are passed over, and what is missed goes to the end', () => {
  const b = { ...put(M.emptyBook(), [own('ك', day(1), { mins: 175 })]), prefs: M.cleanPrefs({ off: [5, 6] }) }; const r = walk(b, 'كتاب', 10, { unit: 'p', amt: 50 }); assert.deepEqual(jobs(r.book)[0].parts.map((t) => diff(T, t.date)), [0, 2, 3, 4, 7]);
  const c = put(r.book, A.slide(r.book, day(1))); const [j] = jobs(c); assert.deepEqual(j.parts.map((t) => diff(T, t.date)), [2, 3, 4, 7, 8]); assert.equal(plain(J.itsNumbers(c, j.parts[0])), 'صفحة 1 إلى 10', 'and the pages go on from where the student stopped');
  const d = put(r.book, A.slide(r.book, day(5))); assert.equal(new Set(jobs(d)[0].open.map((t) => t.date)).size, 5); assert.ok(jobs(d)[0].open.every((t) => t.date >= day(7)));
  const off = A.replan(r.book, T, NOON, { also: [['skips', { id: day(3), x: 0 }]] }); assert.deepEqual(jobs(off.book)[0].parts.map((t) => diff(T, t.date)), [0, 2, 4, 7, 8]);
});
test('steps at ease are one day after another, and a part that ends early or late is followed by the same pace', () => {
  const b = give(M.emptyBook(), 'مشروع', '', RESEARCH); assert.equal(laid(b.book), '0:الموضوع 1:المصادر 2:المسودة 3:المسودة+ 4:المراجعة'); assert.equal(plain(b.text), 'وزّعتها على 5 أيام، وتخلّصها الخميس'); assert.deepEqual(M.overdue(b.book, day(20)), []);
  const c = put(b.book, A.slide(b.book, day(2))); assert.ok(jobs(c)[0].open.every((t) => t.date >= day(2))); assert.ok(inOrder(jobs(c)[0].open)); assert.equal(plain(J.leftWords(jobs(put(b.book, A.toggleTask(b.book, jobs(b.book)[0].parts[0].id, T, 9)))[0], T)), 'باقي منها 3 خطوات، 3 س 45 د. الجاية بكرة: المصادر');
  const r = walk(M.emptyBook(), 'كتاب', 20, { unit: 'p', amt: 60 }).book; const last = jobs(r)[0].parts[2]; const x = J.reach(r, { ...last, done: 9, doneOn: day(2) }, 45, day(2), NOON, day(2), 99); const n = put(r, x); assert.equal(jobs(n)[0].amt, 60); assert.deepEqual(x.slice(1).map(([, q]) => [q.amt, q.date, q.due]), [[15, day(3), '']]);
});
test('every step is known by its day, and by what it is part of, wherever it is read', () => {
  const b = give(M.emptyBook(), 'بحث الثقافة', day(6), RESEARCH).book; const ics = A.calendarFile(b, T, false).replace(/\r\n /g, ''); assert.match(plain(ics), /SUMMARY:بحث الثقافة: المصادر \(الخطوة 2 من 4\)/); assert.match(ics, /SUMMARY:تسليم بحث الثقافة/); assert.match(A.planText(b, T, 7), /- بحث الثقافة: الموضوع، الخطوة 1 من 4، 30 د/);
  const eve = put(M.emptyBook(), jobs(b)[0].parts.map((t) => ['tasks', { ...t, due: day(1), date: T, mins: 20 }])); assert.match(plain(A.outlook(eve, T, NOON).news.text), /^باقي منها 4 خطوات، 1 س 40 د\./);
});

// ---- kept safely ----------------------------------------------------------------------------------
test('what comes from outside is a step only if it has a name, and only a task at ease may have no day', () => {
  const c = (o) => M.cleanRecord('tasks', 'x', { kind: 'own', title: 'أ', date: T, job: 'x', due: '', ...o }); assert.equal(c({}).due, ''); assert.equal(c({}).job, 'x'); assert.equal(c({ due: undefined }).job, undefined); assert.equal(c({ due: null }).job, undefined); assert.equal(c({ due: 'غدًا' }).job, undefined);
  assert.deepEqual((({ step, n, o }) => [step, n, o])(c({ step: '  المصادر  ', n: '3', o: -4 })), ['المصادر', 3, 0]); assert.equal(c({ step: ' ', n: 3 }).n, undefined); assert.equal(c({ step: 5 }).step, undefined); assert.equal(c({ step: 'أ', unit: 'p', amt: 5 }).unit, undefined); assert.equal(c({ step: 'أ', job: '' }).step, undefined); assert.equal(c({ step: 'س'.repeat(300) }).step.length, 120); assert.equal(c({ step: 'أ', n: 1e9 }).n, 999);
  const b = put(M.emptyBook(), [own('a', T, { job: 'a', due: '', step: 'أ', n: 1, o: 0 }), own('b', T, { job: 'a', due: '', step: 'ب', n: 1, o: 0 }), own('c', day(1), { job: 'a', due: day(3), step: 'ج', n: 2, o: 0, u: 9 })]); const [j] = jobs(b); assert.equal(j.due, day(3), 'the last word on it holds for all of it'); assert.ok(A.outlook(b, T, NOON)); assert.ok(A.slide(b, day(2)).length);
});
