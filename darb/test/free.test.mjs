// Subjects without an exam date, tasks alone, and being ahead of the plan.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as A from '../js/actions.js';
import * as M from '../js/model.js';
import { CALM, LIMIT, PACES, capacityOf, makePlan, stateOf } from '../js/planner.js';
import { add, diff, relDay, to } from '../js/dates.js';

const T = '2027-01-03'; // a Sunday: 180 minutes, and 120 on Thursday and Friday
const NOON = 720; const NOW = +new Date(`${T}T12:00:00`);
const put = (book, changes) => M.withChanges(book, changes.map(([k, r]) => [k, M.cleanRecord(k, r.id, { u: 1, ...r })]));
const draft = (name, count, o = {}) => ({ ...A.blankDraft(), key: name, name, count, ...o });
const planned = (b, drafts, day = T, o = {}) => A.replan(b, day, NOON, { also: drafts.flatMap((d) => A.draftChanges(b, d, day, 5)), ...o }).book;
const book = (...drafts) => planned(M.emptyBook(), drafts);
const at = (b, day) => put(b, A.slide(b, day)); // the book as the page shows it on a later day
const say = (b, day = T, min = NOON) => A.outlook(b, day, min).news;
const own = (id, date, o = {}) => ['tasks', { id, kind: 'own', title: id, date, mins: 30, ...o }];
// For every lecture, in order, how many days after `day` it is planned.
const days = (b, id, day = T) => M.lecturesOf(b, id).map((l) => diff(day, l.parts[0].date));
const tick = (b, t, day) => put(b, A.toggleTask(b, t.id, day, 9));
const first = (b, id) => M.lecturesOf(b, id).find((l) => !l.done).parts.find((t) => !t.done);

// ---- the plan ------------------------------------------------------------------------------------
test('each pace, alone: from one lecture every two days to as many as a day holds in comfort', () => {
  const quiet = { prefs: { spaced: false } };
  const pace = (rate) => days(planned(M.emptyBook(), [draft('أ', 8, { rate })], T, quiet), 'sأ');
  assert.deepEqual(pace(1), [0, 2, 4, 6, 8, 10, 12, 14]);
  assert.deepEqual(pace(2), [0, 1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(pace(4), [0, 0, 1, 1, 2, 2, 3, 3]);
  assert.deepEqual(pace(6), [0, 0, 0, 1, 1, 1, 2, 2]);
  assert.deepEqual(pace(99), [0, 0, 0, 1, 1, 1, 2, 2], '4 lectures of 45 minutes would fill the 3 hours to the brim');
  assert.equal(A.blankDraft().rate, 2, 'one a day unless the student says otherwise');
});

test('a rest day is passed over, and a short day takes fewer', () => {
  const b = planned(M.emptyBook(), [draft('أ', 12, { rate: 6 })], T, { prefs: { spaced: false, off: [2] } });
  assert.deepEqual(days(b, 'sأ'), [0, 0, 0, 1, 1, 1, 3, 3, 3, 4, 4, 5]);
});

test('an exam comes first: its plan is the same with and without the subjects that have none', () => {
  let seed = 7; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }; const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  for (let k = 0; k < 60; k++) {
    const units = (subj, n, mins) => Array.from({ length: n }, (_, i) => ({ id: `${subj}${i}`, lec: `${subj}${i}`, subj, n: i, o: 0, mins }));
    const subjects = Array.from({ length: int(1, 3) }, (_, i) => ({ id: `E${i}`, exam: add(T, int(3, 25)) })); const free = Array.from({ length: int(1, 3) }, (_, i) => ({ id: `F${i}`, rate: PACES[int(0, 4)] }));
    const dated = subjects.flatMap((s) => units(s.id, int(1, 14), int(20, 90))); const loose = free.flatMap((s) => units(s.id, int(1, 20), int(20, 90)));
    const prefs = { cap: Array.from({ length: 7 }, () => int(0, 5) * 45), spaced: rnd() < 0.5 }; if (!prefs.cap.some(Boolean)) prefs.cap[1] = 90;
    const only = makePlan({ today: T, subjects, units: dated, prefs }); const both = makePlan({ today: T, subjects, free, units: [...dated, ...loose], prefs });
    const mine = (p) => p.items.filter((i) => i.subj[0] === 'E').map((i) => [i.id, i.date, i.mins]);
    assert.deepEqual(mine(both), mine(only), `case ${k}`); assert.deepEqual(both.unplaced.map((u) => u.id), only.unplaced.map((u) => u.id));
  }
});

test('at random: every lecture once, in order, on open days only, and never the reason of a crunch', () => {
  let seed = 11; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }; const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  for (let k = 0; k < 150; k++) {
    const free = Array.from({ length: int(1, 5) }, (_, i) => ({ id: `F${i}`, rate: PACES[int(0, 4)] })); const weekly = rnd() < 0.3;
    const units = free.flatMap((s) => { const mins = int(3, 20) * 5; return Array.from({ length: int(1, 30) }, (_, i) => ({ id: `${s.id}:${i}`, lec: `${s.id}:${i}`, subj: s.id, n: i, o: 0, mins, from: weekly && i > 3 ? add(T, 7 * Math.ceil((i - 3) / 2)) : null })); });
    const prefs = { cap: Array.from({ length: 7 }, () => (rnd() < 0.2 ? 0 : int(4, 20) * 15)), off: rnd() < 0.3 ? [int(0, 6)] : [], except: rnd() < 0.3 ? [add(T, int(0, 9))] : [], spaced: rnd() < 0.6 };
    if (!prefs.cap.some((c, i) => c && !prefs.off.includes(i))) continue;
    const input = { today: T, subjects: [], free, units, prefs }; const p = makePlan(input);
    assert.equal(p.unplaced.length, 0);
    const minutes = new Map(); for (const i of p.items) minutes.set(i.lec, (minutes.get(i.lec) || 0) + i.mins);
    for (const u of units) assert.equal(minutes.get(u.lec), u.mins, `case ${k}: ${u.lec} whole`);
    for (const s of free) { const mine = p.items.filter((i) => i.subj === s.id).sort((a, b) => a.n - b.n || a.o - b.o); for (let i = 1; i < mine.length; i++) assert.ok(mine[i - 1].date <= mine[i].date, `case ${k}: in order`); }
    for (const i of p.items) { assert.ok(capacityOf(i.date, prefs) > 0, `case ${k}: an open day`); if (i.from) assert.ok(i.date >= i.from, `case ${k}: not before it is given`); }
    const widest = Math.max(...prefs.cap.filter((c, i) => !prefs.off.includes(i)));
    for (const d of p.days) if (d.load > d.cap * LIMIT + 1e-9) assert.ok(p.items.filter((i) => i.date === d.date).some((i) => i.mins > widest * CALM), `case ${k}: ${d.date} ${d.load}/${d.cap}`);
    // The same again changes nothing.
    const again = makePlan({ ...input, keep: true, units: p.items.map((i) => ({ ...i, day: i.date })) });
    assert.deepEqual(again.items.map((i) => [i.id, i.date, i.mins]), p.items.map((i) => [i.id, i.date, i.mins]), `case ${k}: settled`);
  }
});

test('lectures that are given week by week are done before the next ones come', () => {
  const b = planned(M.emptyBook(), [draft('أ', 9, { rate: 1, weekly: true, given: 3, per: 3, dow: 0 })], T, { prefs: { spaced: false } });
  const d = days(b, 'sأ'); assert.ok(d.slice(0, 3).every((x) => x >= 0 && x < 7), `${d}`); assert.ok(d.slice(3, 6).every((x) => x >= 7 && x < 14), `${d}`); assert.ok(d.slice(6).every((x) => x >= 14 && x < 21), `${d}`);
});

// ---- a day that was missed -----------------------------------------------------------------------
test('a missed day moves the subject on, one study day, and nothing of it is called missed', () => {
  for (const rate of PACES) {
    const b = planned(M.emptyBook(), [draft('أ', 8, { rate })], T, { prefs: { spaced: false } }); const before = days(b, 'sأ');
    const c = at(b, add(T, 1)); const after = days(c, 'sأ', add(T, 1));
    assert.deepEqual(M.overdue(c, add(T, 1)), []); assert.deepEqual(M.overdue(b, add(T, 1)), [], 'nor before it has moved');
    assert.ok(after[0] === 0 && after.every((x) => x >= 0), `pace ${rate}: ${after}`); assert.deepEqual(after.slice(0, 3), before.slice(0, 3), `pace ${rate}: the same, a day later`);
    assert.doesNotMatch(`${say(c, add(T, 1)).title} ${say(c, add(T, 1)).text}`, /فات|تأخر|متأخر/);
    assert.deepEqual(A.slide(c, add(T, 1)), [], `pace ${rate}: it is settled`);
  }
});

test('it is the same whether the page was opened every day or not at all', () => {
  for (const rate of PACES) for (const away of [2, 3, 5, 9]) {
    const b = book(draft('أ', 14, { rate }), draft('ب', 5, { rate: 2, mins: 60 })); let step = b; for (let i = 1; i <= away; i++) step = at(step, add(T, i)); const once = at(b, add(T, away));
    assert.equal(days(once, 'sأ', add(T, away))[0], 0, `pace ${rate}, ${away} days: it goes on today`);
    assert.deepEqual(days(once, 'sأ', T), days(step, 'sأ', T), `pace ${rate}, ${away} days`);
  }
});

test('a missed day leaves the exams and the tasks of the student as they are', () => {
  const b = put(book(draft('الكيمياء', 10, { exam: add(T, 9) }), draft('التاريخ', 6)), [own('موعد', add(T, 2), { at: 600 })]);
  const c = at(b, add(T, 1)); const still = (x) => M.tasksOf(x).filter((t) => t.subj !== 'sالتاريخ').map((t) => [t.id, t.date]).sort();
  assert.deepEqual(still(c), still(b));
  const late = M.overdue(c, add(T, 1)); assert.ok(late.length && late.every((t) => t.subj === 'sالكيمياء'), 'a lecture before an exam is still asked about');
});

test('the rest of a cut lecture and its reviews move along too', () => {
  const b = book(draft('أ', 3, { mins: 200 })); const parts = M.lecturesOf(b, 'sأ')[0].parts; assert.ok(parts.length > 1, 'two sittings');
  const c = at(tick(b, parts[0], T), add(T, 2)); const rest = M.lecturesOf(c, 'sأ')[0].parts;
  assert.ok(rest.every((t) => t.done || t.date >= add(T, 2))); assert.equal(rest.reduce((m, t) => m + t.mins, 0), 200, 'no minute is lost');
  const done = [0, 1, 2].reduce((x) => tick(x, first(x, 'sأ'), T), book(draft('أ', 12))); const d = at(done, add(T, 5));
  assert.ok(M.tasksOf(d).filter((t) => t.kind === 'rev' && !t.done).every((t) => t.date >= add(T, 5)), 'no review is left in the past');
});

// ---- ahead ---------------------------------------------------------------------------------------
test('whoever does the next lecture early is ahead, and hears it', () => {
  let b = book(draft('أ', 10)); b = tick(b, first(b, 'sأ'), T);
  assert.equal(A.lead(b, T), '', 'on time is not ahead'); assert.match(say(b).text, /استبق/); assert.deepEqual(say(b).act, ['ahead', 'استبق بمحطة']);
  const next = A.nextAhead(b, T); assert.equal(next.date, add(T, 1)); b = put(b, A.takeAhead(next, T)); assert.equal(b.tasks[next.id].date, T); assert.equal(b.tasks[next.id].was, add(T, 1));
  assert.equal(A.lead(b, T), '', 'not before it is done'); b = tick(b, next, T);
  assert.equal(A.lead(b, T), 'سابق بمحاضرة'); assert.match(say(b).text, /وضعك كويس، سابق بمحاضرة/); assert.equal(A.lead(b, T, 'sأ'), 'سابق بمحاضرة'); assert.equal(A.lead(b, T, 'none'), '');
  assert.deepEqual(M.early(b, T), { lecs: 1, own: 0 });
});

test('the gap that working ahead leaves is kept: the next day is free, and the page says why', () => {
  let b = book(draft('أ', 10)); b = tick(b, first(b, 'sأ'), T); const next = A.nextAhead(b, T); b = tick(put(b, A.takeAhead(next, T)), next, T);
  const day = add(T, 1); b = at(b, day);
  assert.ok(!M.tasksOn(b, day).some((t) => t.kind === 'lec'), 'nothing is pulled in'); assert.equal(first(b, 'sأ').date, add(T, 2));
  const n = say(b, day); assert.match(n.title, /وضعك كويس، سابق بمحاضرة/); assert.deepEqual(n.act, ['ahead', 'استبق بمحطة']);
  const more = planned(b, [draft('ب', 4)], day); assert.equal(first(more, 'sأ').date, add(T, 2), 'another subject does not take the lead away'); assert.equal(A.lead(more, day), 'سابق بمحاضرة');
  assert.equal(A.lead(at(b, add(T, 2)), add(T, 2)), '', 'when its day is over the plan has caught up');
});

test('what was taken early and not done goes back to its day', () => {
  const b = put(book(draft('أ', 6), draft('ب', 6, { exam: add(T, 12) })), [own('تقرير', add(T, 4))]);
  for (const t of [M.tasksOf(b).find((x) => x.subj === 'sأ' && x.kind === 'lec' && x.date === add(T, 3)), b.tasks['تقرير'], M.tasksOf(b).filter((x) => x.subj === 'sب' && x.kind === 'lec' && x.date > add(T, 1)).sort(M.taskOrder)[0]]) {
    const c = put(b, A.takeAhead(t, T)); const d = at(c, add(T, 1));
    assert.equal(d.tasks[t.id].was, undefined, t.id); assert.ok(t.subj === 'sأ' ? d.tasks[t.id].date >= t.date : d.tasks[t.id].date === t.date, `${t.id} ${d.tasks[t.id].date} ${t.date}`); assert.ok(!M.overdue(d, add(T, 1)).some((x) => x.id === t.id), 'and is not missed');
  }
  const twice = A.takeAhead({ ...b.tasks['تقرير'], date: add(T, 1), was: add(T, 4) }, T)[0][1]; assert.equal(twice.was, add(T, 4), 'the first day counts');
});

test('a task of the student done before its day counts too, but one bound to an hour or repeated is not offered', () => {
  const b = put(M.emptyBook(), [own('أ', T), own('ب', add(T, 2)), own('ج', add(T, 1), { at: 600 }), own('د', add(T, 1), { rep: 'd1' })]);
  assert.equal(A.nextAhead(b, T).id, 'ب'); const c = tick(tick(b, b.tasks['أ'], T), b.tasks['ب'], T); assert.equal(A.lead(c, T), 'سابق بمهمة'); assert.equal(A.nextAhead(c, T), null);
});

test('a day after «لـ» is written as it is said', () => {
  assert.deepEqual([0, 1, 2, 9].map((i) => to(relDay(add(T, i), T)).replace(/\u00a0/g, ' ')), ['لليوم', 'لبكرة', 'للثلاثاء', 'للثلاثاء 12 يناير']);
});

test('the tasks of a day stand in the order they were added', () => {
  const ids = Array.from({ length: 40 }, (_, i) => M.taskId(NOW + i * 7)); const b = put(M.emptyBook(), ids.slice().reverse().map((id) => own(id, T))); assert.deepEqual(M.tasksOn(b, T).map((t) => t.id), ids);
});

test('a day that is done weighs nothing, however much was done in it', () => {
  let b = book(draft('أ', 10, { rate: 6 })); for (let i = 0; i < 5; i++) { const t = first(b, 'sأ'); b = tick(put(b, A.takeAhead(t, T)), t, T); }
  const [d] = M.forecast(b, T, 1); assert.ok(d.full > LIMIT, 'the bar keeps its height'); assert.equal(d.ratio, 0); assert.equal(stateOf(d), 'calm');
  assert.equal(say(b).mood, 'done');
});

// ---- the form ------------------------------------------------------------------------------------
test('a subject needs a name and a number of lectures, not an exam', () => {
  assert.equal(A.draftProblem(draft('أ', 5), T), ''); assert.match(A.draftProblem(draft(' ', 5), T), /اسم/);
  assert.match(A.draftProblem(draft('أ', 5, { how: 'exam' }), T), /موعد اختبار أ، أو خلّها على راحتك/, 'only whoever says it has one is asked');
  assert.equal(A.draftProblem(draft('أ', 5, { how: 'free', exam: add(T, -3) }), T), '', 'a date that was left behind does not matter');
  assert.deepEqual([draft('أ', 5), draft('أ', 5, { exam: add(T, 5) }), draft('أ', 5, { how: 'free', exam: add(T, 5) }), draft('أ', 5, { how: 'exam' })].map(A.isDated), [false, true, false, true]);
  const b = book(draft('أ', 5, { how: 'free', exam: add(T, 5), examAt: 600, rate: 4 })); assert.equal(b.subjects['sأ'].exam, ''); assert.equal(b.subjects['sأ'].examAt, null); assert.equal(b.subjects['sأ'].rate, 4);
});

test('an exam can be given later, and taken away again', () => {
  const b = book(draft('أ', 12)); assert.equal(Math.max(...days(b, 'sأ')), 11);
  const dated = planned(b, [{ ...A.draftOf(b, b.subjects['sأ'], T), how: 'exam', exam: add(T, 6) }]);
  assert.ok(Math.max(...days(dated, 'sأ')) < 6, 'now all of it is before the exam'); assert.equal(M.lecturesOf(dated, 'sأ').length, 12);
  const loose = planned(dated, [{ ...A.draftOf(dated, dated.subjects['sأ'], T), how: 'free', rate: 2 }]);
  assert.equal(loose.subjects['sأ'].exam, ''); assert.equal(Math.max(...days(loose, 'sأ')), 11, 'and back at its own pace'); assert.equal(M.lecturesOf(loose, 'sأ').length, 12);
});

test('another pace lays the lectures anew, and more lectures go to the end', () => {
  const b = book(draft('أ', 8)); const faster = planned(b, [{ ...A.draftOf(b, b.subjects['sأ'], T), rate: 4 }]); assert.deepEqual(days(faster, 'sأ'), [0, 0, 1, 1, 2, 2, 3, 3]);
  const more = planned(b, [{ ...A.draftOf(b, b.subjects['sأ'], T), count: 11 }]); assert.deepEqual(days(more, 'sأ'), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
});

test('after an exam a subject can go on without a new one', () => {
  const b = book(draft('أ', 4, { exam: add(T, 6) })); const day = add(T, 7); const all = M.lecturesOf(b, 'sأ').reduce((x, l) => tick(x, l.parts[0], T), b);
  assert.equal(say(all, day).id, 'crossed'); assert.match(say(all, day).text, /كمّلها على راحتك/);
  const d = A.draftOf(all, all.subjects['sأ'], day); assert.ok(d.next); assert.equal(A.draftProblem({ ...d, name: 'ب' }, day), '', 'a new name needs no exam'); assert.match(A.draftProblem({ ...d, titles: 'القلب' }, day), /موعد/, 'new lectures are not dropped in silence');
  const go = { ...d, how: 'free', count: 2, titles: 'القلب\nالكلى' }; assert.equal(A.draftProblem(go, day), ''); const c = planned(all, [go], day);
  assert.equal(c.subjects['sأ'].exam, ''); assert.deepEqual(M.lecturesOf(c, 'sأ').map((l) => l.title), ['القلب', 'الكلى']); assert.deepEqual(M.subjectProgress(c, 'sأ'), { total: 2, done: 0, mins: 90, doneMins: 0 });
});

test('subjects pasted without any date', () => {
  assert.deepEqual(A.parseSchedule('الكيمياء\nالتاريخ', T).map((d) => [d.name, d.exam, A.isDated(d)]), [['الكيمياء', '', false], ['التاريخ', '', false]]);
  const some = A.parseSchedule('جدول الترم\nالكيمياء 12 محاضرة\nالتاريخ 2027-01-20 8 محاضرات', T); assert.deepEqual(some.map((d) => [d.name, d.exam, d.count]), [['الكيمياء', '', 12], ['التاريخ', '2027-01-20', 8]], 'a line with a name alone is a heading there');
});

test('saying which lectures are known brings the rest forward', () => {
  const b = book(draft('أ', 8)); const c = A.replan(b, T, NOON, { also: A.knownUpTo(b, 'sأ', 3, T, 9), fresh: 'sأ' }).book;
  assert.equal(first(c, 'sأ').date, T); assert.equal(M.lecturesOf(c, 'sأ').filter((l) => l.done).length, 3); assert.equal(A.lead(c, T), '', 'and is not called being ahead');
});

// ---- what the hoopoe says ------------------------------------------------------------------------
test('nobody without an exam is asked for one', () => {
  const b = book(draft('أ', 3)); let c = b; const seen = [say(M.emptyBook()), say(put(M.emptyBook(), [own('أ', T)])), say(tick(put(M.emptyBook(), [own('أ', T)]), { id: 'أ' }, T)), say(put(M.emptyBook(), [own('أ', add(T, 3))])), say(b)];
  for (let i = 0; i < 3; i++) { const t = first(c, 'sأ'); c = tick(put(c, A.takeAhead(t, T)), t, T); seen.push(say(c)); }
  seen.push(say(at(c, add(T, 1)), add(T, 1)), say(at(c, add(T, 30)), add(T, 30)), say(at(b, add(T, 30)), add(T, 30)));
  const [hello, ...rest] = seen; assert.equal(hello.id, 'hello'); assert.match(hello.text, /ما يحتاج موعد اختبار/); assert.equal(hello.act[0], 'task');
  for (const n of rest) assert.doesNotMatch(`${n.title} ${n.text} ${(n.act || []).join(' ')} ${(n.also || []).join(' ')}`, /اختبار|undefined|null|فات/, JSON.stringify(n));
  assert.equal(say(at(c, add(T, 30)), add(T, 30)).title, 'خلّصت كل المحاضرات');
});

test('a task left from yesterday is still to be done, not missed, and it hides no warning', () => {
  const b = put(M.emptyBook(), [own('أ', add(T, -1)), own('ب', add(T, 2))]); const n = say(b);
  assert.equal(n.id, 'left'); assert.equal(n.mood, 'calm'); assert.equal(n.title.replace(/\u00a0/g, ' '), 'باقي لك مهمة من أمس'); assert.deepEqual(n.act, ['catch', 'انقلها لليوم']); assert.doesNotMatch(n.text, /فات/);
  assert.equal(say(put(b, [own('ج', add(T, -4))])).title.replace(/\u00a0/g, ' '), 'باقي لك مهمتين من قبل');
  const c = A.catchUp(b, T, NOON).book; assert.equal(c.tasks['أ'].date, T); assert.equal(say(c).id, 'free');
  assert.equal(say(put(b, [own('ثقيلة', add(T, 1), { mins: 400 })])).id, 'tight'); assert.equal(say(put(b, [['subjects', { id: 's', name: 'س', exam: T }]])).id, 'exam');
  const missed = say(put(book(draft('س', 6, { exam: add(T, 9) })), [own('أ', add(T, 3))]), add(T, 4)); assert.equal(missed.id, 'late'); assert.match(missed.title, /^فاتتك/);
});

test('whoever has done the day is in good shape, ahead or not', () => {
  const one = put(M.emptyBook(), [own('أ', T)]); assert.match(say(one).text, /^خلّصها وارتاح/); assert.match(say(put(one, [own('ب', T)])).text, /^خلّصها وحدة وحدة/);
  const done = say(tick(one, { id: 'أ' }, T)); assert.equal(done.id, 'done'); assert.equal(done.text, 'وضعك كويس. ارتاح، بكرة فاضي.');
});

test('without an exam it says when the lectures end', () => {
  assert.match(say(book(draft('أ', 3))).text, /على هالمشي تخلّص محاضراتك الثلاثاء/); assert.equal(M.lastDay(book(draft('أ', 3))), add(T, 2)); assert.equal(M.lastDay(book(draft('أ', 3, { exam: add(T, 9) }))), '');
});

// ---- the record ----------------------------------------------------------------------------------
test('the pace and the first day of a record read back as they are, and nonsense does not', () => {
  const s = (rate) => M.cleanRecord('subjects', 's', { name: 'أ', rate }).rate; assert.deepEqual([1, 2, 4, 6, 99, 3, 'x', undefined].map(s), [1, 2, 4, 6, 99, 2, 2, 2]);
  const t = (o) => M.cleanRecord('tasks', 't', { date: T, title: 'أ', ...o }); assert.equal(t({ kind: 'lec', was: add(T, 1) }).was, add(T, 1)); assert.equal(t({ kind: 'own', was: 'غدا' }).was, undefined); assert.equal(t({ kind: 'rev', was: T }).was, undefined);
});
