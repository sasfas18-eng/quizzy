// «هالأسبوع»: a few subjects with this week's lectures and no exam, spread over its days.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as A from '../js/actions.js';
import * as M from '../js/model.js';
import { LIMIT, PACES, capacityOf, makePlan } from '../js/planner.js';
import { exampleChanges } from '../js/example.js';
import { add, diff } from '../js/dates.js';

const T = '2027-01-03'; const SAT = add(T, 6); // a Sunday: 180 minutes, and 120 on Thursday and Friday
const NOON = 720; const quiet = { prefs: { spaced: false } };
const put = (book, changes) => M.withChanges(book, changes.map(([k, r]) => [k, M.cleanRecord(k, r.id, { u: 1, ...r })]));
const row = (name, count, o = {}) => ({ ...A.blankDraft(), key: name, name, count, how: 'week', touched: true, ...o });
// What the button does with the rows as they stand.
const week = (b, rows, day = T, { by = A.weekEnd(day), mins = 45, minute = NOON, ...o } = {}) => A.replan(b, day, minute, { also: rows.filter(A.isWritten).flatMap((r) => A.draftChanges(b, A.weekDraft(b, r, { by, mins }, day), day, 5)), ...quiet, ...o }).book;
const at = (b, day) => put(b, A.slide(b, day));
const days = (b, id, day = T) => M.lecturesOf(b, id).map((l) => diff(day, l.parts[0].date));
const perDay = (b, n = 7, day = T) => M.forecast(b, day, n).map((d) => d.lecs);
const tick = (b, t, day) => put(b, A.toggleTask(b, t.id, day, 9));
const first = (b, id) => M.lecturesOf(b, id).find((l) => !l.done).parts.find((t) => !t.done);
const say = (b, day = T, min = NOON) => A.outlook(b, day, min).news;
const three = () => week(M.emptyBook(), [row('التشريح', 4), row('الفسيولوجي', 3), row('الأدوية', 5)]);
const random = (seed) => { const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; return [rnd, (a, b) => a + Math.floor(rnd() * (b - a + 1))]; };

test('three subjects with their lectures and no date: an even week, in order, every subject from its first lecture', () => {
  const b = three(); assert.deepEqual(perDay(b, 9), [2, 2, 2, 2, 1, 1, 2, 0, 0], 'two a day, and one on the two short days');
  for (const id of ['sالتشريح', 'sالفسيولوجي', 'sالأدوية']) { const d = days(b, id); assert.deepEqual(d, [...d].sort((x, y) => x - y)); assert.ok(d.every((x) => x >= 0 && x <= 6)); }
  assert.ok(M.subjectsOf(b).every((s) => !s.exam && s.by === SAT && M.isFree(s))); assert.deepEqual(A.slide(b, T), [], 'settled');
});

test('the week ends on its Saturday, or in seven days when little of it is left', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map((i) => diff(add(T, i), A.weekEnd(add(T, i)))), [6, 5, 4, 3, 6, 6, 6]);
});

test('what is added while a week is under way ends with it, and otherwise has a week of its own', () => {
  let b = three(); assert.equal(A.nextEnd(M.emptyBook(), T), SAT); assert.deepEqual([0, 1, 2, 3, 4].map((i) => A.nextEnd(at(b, add(T, i)), add(T, i))), Array(5).fill(SAT), 'on Thursday too, where a new week would go on to the next one'); assert.equal(A.weekEnd(add(T, 4)), add(T, 10));
  for (const i of [5, 6, 7]) assert.equal(A.nextEnd(at(b, add(T, i)), add(T, i)), A.weekEnd(add(T, i)), 'with a day left or none');
  const far = week(M.emptyBook(), [row('أ', 6)], T, { by: add(T, 13) }); assert.equal(A.nextEnd(far, add(T, 8)), add(T, 13), 'as long as the student gave it');
  for (const s of M.subjectsOf(b)) while (M.lecturesOf(b, s.id).some((l) => !l.done)) b = tick(b, first(b, s.id), T); assert.equal(A.nextEnd(b, add(T, 4)), add(T, 10), 'nothing is left of it');
});

test('few lectures begin today, and are not put together', () => {
  assert.deepEqual(days(week(M.emptyBook(), [row('أ', 1)]), 'sأ'), [0]); const d = days(week(M.emptyBook(), [row('أ', 3)]), 'sأ'); assert.equal(d[0], 0); assert.equal(new Set(d).size, 3);
  const late = week(M.emptyBook(), [row('أ', 6)], T, { minute: 23 * 60 }); assert.ok(days(late, 'sأ').every((x) => x > 0), 'late in the evening it begins tomorrow');
});

test('more than the week has time for: the days are full and not more, and the last ones go on after it', () => {
  const b = week(M.emptyBook(), [row('أ', 12), row('ب', 8), row('ج', 10)]); const all = M.forecast(b, T, 20);
  assert.ok(all.every((d) => d.ratio <= 1 + 1e-9), all.map((d) => d.ratio.toFixed(2)).join()); assert.deepEqual(all.slice(0, 7).map((d) => d.lecs), [4, 4, 4, 4, 2, 2, 4]);
  assert.equal(days(b, 'sب').at(-1) <= 6, true, 'a short subject is done in the week'); assert.ok(days(b, 'sأ').at(-1) > 6, 'the longest goes on');
  const after = days(b, 'sأ').filter((x) => x > 6); assert.equal(new Set(after).size, after.length, 'one a day after it');
});

test('rest days and days taken by an exam or a task are not used', () => {
  const b = week(put(M.emptyBook(), [['skips', { id: add(T, 2) }], ['tasks', { id: 'w', kind: 'own', title: 'دوام', date: add(T, 1), mins: 170 }]]), [row('أ', 5), row('ب', 5)], T, { prefs: { spaced: false, off: [5] } });
  assert.equal(perDay(b)[1], 0, 'a day that is taken'); assert.equal(perDay(b)[2], 0, 'a day off'); assert.equal(perDay(b)[5], 0, 'a rest day'); assert.equal(perDay(b).reduce((x, y) => x + y), 10);
  const none = week(M.emptyBook(), [row('أ', 3)], T, { prefs: { spaced: false, off: [0, 1, 2, 3, 4, 5] }, by: add(T, 3) }); assert.deepEqual(days(none, 'sأ'), [6, 13, 20], 'no open day until then: as the days come');
});

test('no subject twice on a day while another day has none of it', () => {
  for (const counts of [[4, 3, 5], [4, 6, 5], [7, 7], [6, 2, 3, 4], [1, 2, 7]]) {
    const b = week(M.emptyBook(), counts.map((n, i) => row(`م${i}`, n))); const lecs = counts.reduce((x, y) => x + y);
    for (const s of M.subjectsOf(b)) { const d = days(b, s.id); assert.equal(new Set(d).size, d.length, `${counts} ${s.name}: ${d}`); }
    assert.equal(perDay(b).reduce((x, y) => x + y), lecs); assert.ok(M.forecast(b, T, 7).every((d) => d.ratio <= 0.8), `${counts}`);
  }
});

test('a day that was missed goes to the rest of the week, and what the student knows stays', () => {
  const b = three(); const c = at(b, add(T, 1)); const moved = M.tasksOf(c).filter((t) => t.date !== b.tasks[t.id].date);
  assert.ok(moved.length >= 2 && moved.length <= 4, `${moved.length} moved`); assert.ok(M.tasksOf(c).every((t) => t.date > T && t.date <= SAT)); assert.ok(M.forecast(c, add(T, 1), 6).every((d) => d.ratio <= 0.8)); assert.deepEqual(M.overdue(c, add(T, 1)), []); assert.deepEqual(A.slide(c, add(T, 1)), []);
  assert.doesNotMatch(`${say(c, add(T, 1)).title} ${say(c, add(T, 1)).text}`, /فات|تأخر|متأخر|زحمة/);
  for (let i = 1; i < 7; i++) { const d = at(b, add(T, i)); assert.ok(M.tasksOf(d).every((t) => t.date >= add(T, i))); for (const s of M.subjectsOf(d)) { const l = days(d, s.id); assert.deepEqual(l, [...l].sort((x, y) => x - y), `${s.name} in order, ${i} days on`); } assert.ok(M.forecast(d, add(T, i), 30).every((x) => x.ratio <= 1 + 1e-9), `${i} days on no day is over its time`); }
});

test('when the week is over what is left goes on, one a day', () => {
  let b = three(); for (let i = 0; i < 6; i++) b = tick(b, first(b, i % 2 ? 'sالأدوية' : 'sالتشريح'), T); const day = add(SAT, 1); const c = at(b, day);
  const left = M.lecturesOf(c, 'sالفسيولوجي').map((l) => diff(day, l.parts[0].date)); assert.deepEqual(left, [0, 1, 2]); assert.equal(A.manner(c.subjects['sالفسيولوجي'], day), 'على راحتك'); assert.deepEqual(M.overdue(c, day), []);
});

test('the next week: the same subjects are there, and the new lectures go with what was left', () => {
  let b = three(); while (M.lecturesOf(b, 'sالتشريح').some((l) => !l.done)) b = tick(b, first(b, 'sالتشريح'), T); b = tick(b, first(b, 'sالأدوية'), T); const day = add(SAT, 1); b = at(b, day);
  const rows = A.weekRows(b); assert.deepEqual(rows.map((r) => [r.name, r.count, r.left]).sort(), [['التشريح', 0, 0], ['الفسيولوجي', 0, 3], ['الأدوية', 0, 4]].sort()); assert.ok(rows.every((r) => r.id && r.how === 'week')); assert.equal(rows.filter(A.isWritten).length, 2, 'nothing to do for one with nothing new and nothing left');
  const next = week(b, rows.map((r) => (r.name === 'التشريح' ? { ...r, count: 3 } : r)), day); assert.equal(M.subjectsOf(next).length, 3, 'no second subject of that name'); assert.equal(M.lecturesOf(next, 'sالتشريح').length, 7);
  assert.deepEqual(M.lecturesOf(next, 'sالتشريح').slice(4).map((l) => l.n + 1), [5, 6, 7], 'numbered on'); assert.deepEqual(perDay(next, 9, day).slice(0, 7).reduce((x, y) => x + y), 10); assert.ok(M.subjectsOf(next).every((s) => s.by === add(day, 6))); assert.ok(perDay(next, 7, day).every((n) => n <= 2));
});

test('more lectures in the middle of a week are spread too, and the other subjects stay', () => {
  const b = three(); const c = week(b, A.weekRows(b).map((r) => (r.name === 'الفسيولوجي' ? { ...r, count: 3 } : r)));
  assert.equal(M.lecturesOf(c, 'sالفسيولوجي').length, 6); assert.deepEqual(days(c, 'sالأدوية'), days(b, 'sالأدوية')); assert.deepEqual(days(c, 'sالتشريح'), days(b, 'sالتشريح')); assert.ok(new Set(days(c, 'sالفسيولوجي')).size >= 5, `${days(c, 'sالفسيولوجي')}`); assert.ok(M.forecast(c, T, 7).every((d) => d.ratio <= 0.9));
});

test('a name the student has already is that subject: before its exam, at its own pace, or in the week', () => {
  const whole = (name, count, o = {}) => ({ ...A.blankDraft(), key: name, name, count, ...o });
  let b = A.replan(M.emptyBook(), T, NOON, { also: [...A.draftChanges(M.emptyBook(), whole('الكيمياء', 6, { exam: add(T, 12) }), T, 5), ...A.draftChanges(M.emptyBook(), whole('التاريخ', 10), T, 5)], ...quiet }).book;
  const made = (r) => A.weekDraft(b, r, { by: SAT, mins: 30 }, T); assert.equal(made(row('الكيمياء ', 2)).how, 'exam'); assert.equal(made(row('التاريخ', 2)).how, 'free'); assert.equal(made(row('الأحياء', 2)).how, 'week'); assert.equal(made(row('الأحياء', 2)).id, null);
  b = week(b, [row('الكيمياء', 2), row('التاريخ', 2), row('الأحياء', 2)], T, { mins: 30 }); assert.equal(M.subjectsOf(b).length, 3); assert.equal(b.subjects['sالكيمياء'].exam, add(T, 12)); assert.equal(b.subjects['sالكيمياء'].by, ''); assert.equal(b.subjects['sالتاريخ'].by, ''); assert.equal(b.subjects['sالأحياء'].by, SAT);
  const chem = M.lecturesOf(b, 'sالكيمياء'); assert.equal(chem.length, 8); assert.deepEqual(chem.map((l) => M.lengthOf(l)), [45, 45, 45, 45, 45, 45, 30, 30], 'the length is that of the new ones only'); assert.ok(chem.every((l) => l.parts[0].date < add(T, 12)));
  assert.equal(M.lecturesOf(b, 'sالتاريخ').length, 12); assert.ok(A.sameName('الأدْوية', 'الادويه') && A.sameName('Anatomy', ' anatomy ') && !A.sameName('', '') && !A.sameName('الأحياء', 'الكيمياء'));
  // One whose exam is over, or whose lectures are all done, is given a week like any other.
  const day = add(T, 13); const gone = A.weekDraft(b, row('الكيمياء', 3), { by: add(day, 6), mins: 45 }, day); assert.equal(gone.how, 'week'); const c = week(b, [row('الكيمياء', 3)], day); assert.equal(c.subjects['sالكيمياء'].exam, ''); assert.equal(M.lecturesOf(c, 'sالكيمياء').length, 3); assert.deepEqual(M.lecturesOf(c, 'sالكيمياء').map((l) => l.n + 1), [9, 10, 11]);
});

test('an exam, or a pace of its own, can be given to it later, and taken away again', () => {
  const b = three(); const s = b.subjects['sالأدوية']; const edit = (x, o, day = T) => A.replan(x, day, NOON, { also: A.draftChanges(x, { ...A.draftOf(x, x.subjects['sالأدوية'], day), ...o }, day, 9), ...quiet }).book;
  assert.equal(A.draftOf(b, s, T).how, 'week'); assert.deepEqual(days(edit(b, {}), 'sالأدوية'), days(b, 'sالأدوية'), 'saved as it is, nothing moves');
  const dated = edit(b, { how: 'exam', exam: add(T, 4) }); assert.equal(dated.subjects['sالأدوية'].by, ''); assert.ok(days(dated, 'sالأدوية').every((x) => x < 4)); const free = edit(b, { how: 'free' }); assert.equal(free.subjects['sالأدوية'].by, ''); assert.deepEqual(days(free, 'sالأدوية'), [0, 1, 2, 3, 4]);
  const back = edit(free, { how: 'week', by: SAT }); assert.equal(back.subjects['sالأدوية'].by, SAT); const longer = edit(b, { by: add(T, 13) }); assert.ok(days(longer, 'sالأدوية').at(-1) > 6, 'and more days for it spread it wider'); assert.equal(new Set(days(longer, 'sالأدوية')).size, 5);
});

test('its names and its new lectures from the window of the subject stay in the week', () => {
  const b = three(); const c = A.replan(b, T, NOON, { also: A.nameLectures(b, 'sالفسيولوجي', '1. القلب\n2. الرئة\n3. الكلية\n4. الدم', T, 9), ...quiet }).book; assert.deepEqual(M.lecturesOf(c, 'sالفسيولوجي').map((l) => l.title), ['القلب', 'الرئة', 'الكلية', 'الدم']); assert.equal(c.subjects['sالفسيولوجي'].by, SAT); assert.ok(days(c, 'sالفسيولوجي').at(-1) <= 6);
  const day = add(SAT, 2); const old = at(b, day); const d = A.replan(old, day, NOON, { also: A.nameLectures(old, 'sالفسيولوجي', '1. القلب\n2. الرئة\n3. الكلية\n4. الدم', day, 9), ...quiet }).book; assert.equal(d.subjects['sالفسيولوجي'].by, A.weekEnd(day), 'more of it is for the week that is now');
});

test('names typed in the row are its lectures, with their own minutes', () => {
  const b = week(M.emptyBook(), [row('أ', 3, { titles: 'القلب\nالرئة | 60\nالدم' })]); assert.deepEqual(M.lecturesOf(b, 'sأ').map((l) => [l.title, M.lengthOf(l)]), [['القلب', 45], ['الرئة', 60], ['الدم', 45]]);
});

test('the rows: blank ones say nothing, what was pasted finds its own, the example is not one of them', () => {
  const e = M.emptyBook(); const rows = A.weekRows(e); assert.equal(rows.length, 3); assert.equal(rows.filter(A.isWritten).length, 0); assert.ok(A.plansWeeks(e)); assert.ok(A.isWritten({ ...rows[0], touched: true }), 'a number without a name is asked about'); assert.equal(A.draftProblem(A.weekDraft(e, { ...rows[0], touched: true }, { by: SAT, mins: 45 }, T), T), 'اكتب اسم المادة.');
  const demo = put(e, exampleChanges(T, 1e12)); assert.ok(A.plansWeeks(demo)); assert.equal(A.weekRows(demo).filter((r) => r.id).length, 0); assert.equal(A.weekDraft(demo, row('التاريخ', 2), { by: SAT, mins: 45 }, T).id, null, 'its name is not the example\'s');
  const got = A.parseSchedule('مواد هالأسبوع:\nالتشريح 4\nالأدوية ٥ محاضرات\nالطب الشرعي', T, 0, true); assert.deepEqual(got.map((d) => [d.name, d.count]), [['التشريح', 4], ['الأدوية', 5], ['الطب الشرعي', 3]]);
  const b = three(); const filled = A.fillRows(b, A.weekRows(b), got); assert.deepEqual(filled.map((r) => [r.name, r.count, !!r.id]).sort(), [['التشريح', 4, true], ['الأدوية', 5, true], ['الفسيولوجي', 0, true], ['الطب الشرعي', 3, false]].sort()); assert.ok(!A.plansWeeks(put(e, A.draftChanges(e, { ...A.blankDraft(), name: 'كاملة' }, T, 5))));
  assert.deepEqual(A.weekRows(b, [{ ...A.weekRows(b)[0], count: 2 }, row('جديدة', 1)]).map((r) => r.count).sort(), [0, 0, 1, 2], 'what was typed is still there');
});

test('every subject has a colour of its own while there are any left', () => {
  const tones = (l) => l.map((x) => x.tone); assert.deepEqual(tones(A.weekRows(M.emptyBook())), [0, 1, 2]);
  let b = put(M.emptyBook(), [['subjects', { id: 'a', name: 'أ', tone: 1 }], ['subjects', { id: 'b', name: 'ب', tone: 3 }]]); assert.deepEqual(tones(A.weekRows(b)), [0, 2, 4]); let rows = A.weekRows(b);
  while (rows.length < 6) rows = [...rows, A.anotherRow(b, rows)]; assert.deepEqual([...tones(rows), 1, 3].sort(), [0, 1, 2, 3, 4, 5, 6, 7], 'none twice'); assert.ok(A.anotherRow(b, rows).tone < M.TONES, 'and then they begin again');
  const got = A.parseSchedule('الأول 2\nالثاني 3\nالثالث 1', T, 0, true); assert.deepEqual(tones(A.fillRows(b, A.weekRows(b), got)), [0, 2, 4]); assert.deepEqual(tones(A.inFreshTones(b, [{ tone: 0 }], got)), [2, 4, 5]);
});

test('the hoopoe asks for the next week when this one is done, or over', () => {
  let b = three(); assert.doesNotMatch(`${say(b).title}${say(b).text}`, /اختبار/); for (const s of M.subjectsOf(b)) while (M.lecturesOf(b, s.id).some((l) => !l.done)) b = tick(b, first(b, s.id), T);
  assert.match(say(b).title, /خلّصت محاضرات هالأسبوع/); assert.deepEqual(say(b).act, ['build', 'محاضرات هالأسبوع']); const n = say(b, add(T, 2)); assert.equal(n.id, 'free'); assert.deepEqual(n.act, ['build', 'محاضرات هالأسبوع']); assert.match(say(b, add(SAT, 1)).title, /خلّصت كل المحاضرات/);
  const c = at(three(), add(SAT, 1)); assert.deepEqual(say(c, add(SAT, 1)).act, ['build', 'محاضرات هالأسبوع'], 'and some are left');
});

test('a subject reads back as it was kept, and an older record has no week', () => {
  const s = three().subjects['sالأدوية']; assert.deepEqual(M.cleanRecord('subjects', s.id, JSON.parse(JSON.stringify(s))), s); assert.equal(M.cleanRecord('subjects', 'x', { name: 'س' }).by, ''); assert.equal(M.cleanRecord('subjects', 'x', { name: 'س', by: 'soon' }).by, '');
});

test('an exam comes first: its plan is the same with and without a week beside it', () => {
  const [rnd, int] = random(7);
  for (let k = 0; k < 60; k++) {
    const units = (subj, n, mins) => Array.from({ length: n }, (_, i) => ({ id: `${subj}${i}`, lec: `${subj}${i}`, subj, n: i, o: 0, mins }));
    const subjects = Array.from({ length: int(1, 3) }, (_, i) => ({ id: `E${i}`, exam: add(T, int(3, 25)) })); const free = Array.from({ length: int(1, 4) }, (_, i) => ({ id: `F${i}`, rate: PACES[int(0, 4)], by: rnd() < 0.7 ? add(T, int(0, 14)) : '' }));
    const dated = subjects.flatMap((s) => units(s.id, int(1, 14), int(20, 90))); const loose = free.flatMap((s) => units(s.id, int(1, 20), int(20, 90)));
    const prefs = { cap: Array.from({ length: 7 }, () => int(0, 5) * 45), spaced: rnd() < 0.5 }; if (!prefs.cap.some(Boolean)) prefs.cap[1] = 90;
    const only = makePlan({ today: T, subjects, units: dated, prefs }); const both = makePlan({ today: T, subjects, free, units: [...dated, ...loose], prefs });
    const mine = (p) => p.items.filter((i) => i.subj[0] === 'E').map((i) => [i.id, i.date, i.mins]); assert.deepEqual(mine(both), mine(only), `case ${k}`);
  }
});

test('at random: every lecture once, in order, on open days, within the time of the day, as even as it goes, and settled', () => {
  const [rnd, int] = random(23);
  for (let k = 0; k < 250; k++) {
    const by = add(T, int(1, 14)); const free = Array.from({ length: int(1, 6) }, (_, i) => ({ id: `F${i}`, rate: PACES[int(0, 4)], by: rnd() < 0.8 ? by : '' })); const drip = rnd() < 0.2;
    const units = free.flatMap((s) => { const mins = int(3, 18) * 5; return Array.from({ length: int(1, 14) }, (_, i) => ({ id: `${s.id}:${i}`, lec: `${s.id}:${i}`, subj: s.id, n: i, o: 0, mins, from: drip && i > 3 ? add(T, 4 * Math.ceil((i - 3) / 2)) : null })); });
    const prefs = { cap: Array.from({ length: 7 }, () => (rnd() < 0.15 ? 0 : int(6, 20) * 15)), off: rnd() < 0.3 ? [int(0, 6)] : [], except: rnd() < 0.3 ? [add(T, int(0, 9))] : [], spaced: rnd() < 0.5 }; if (!prefs.cap.some((c, i) => c && !prefs.off.includes(i))) continue;
    const fixed = rnd() < 0.3 ? { [add(T, int(0, 8))]: int(2, 20) * 10 } : {}; const input = { today: T, subjects: [], free, units, prefs, fixed }; const p = makePlan(input); const say2 = `case ${k}`;
    assert.equal(p.unplaced.length, 0); const minutes = new Map(); for (const i of p.items) minutes.set(i.lec, (minutes.get(i.lec) || 0) + i.mins); for (const u of units) assert.equal(minutes.get(u.lec), u.mins, `${say2}: ${u.lec} whole`);
    for (const s of free) { const mine = p.items.filter((i) => i.subj === s.id).sort((a, b) => a.n - b.n || a.o - b.o); for (let i = 1; i < mine.length; i++) assert.ok(mine[i - 1].date <= mine[i].date, `${say2}: in order`); }
    for (const i of p.items) { assert.ok(capacityOf(i.date, prefs) > 0, `${say2}: an open day`); if (i.from) assert.ok(i.date >= i.from, `${say2}: not before it is given`); }
    const widest = Math.max(...prefs.cap.filter((c, i) => !prefs.off.includes(i))); for (const d of p.days) if (d.load > d.cap * LIMIT + 1e-9 && !fixed[d.date]) assert.ok(p.items.some((i) => i.date === d.date && i.mins > widest * 0.9), `${say2}: ${d.date} ${d.load}/${d.cap}`);
    const again = makePlan({ ...input, keep: true, units: p.items.map((i) => ({ ...i, day: i.date })) }); assert.deepEqual(again.items.map((i) => [i.id, i.date, i.mins]), p.items.map((i) => [i.id, i.date, i.mins]), `${say2}: settled`);
  }
});

test('three hundred lectures in a week are laid in no time', () => {
  const units = Array.from({ length: 300 }, (_, i) => ({ id: `u${i}`, lec: `u${i}`, subj: `F${i % 10}`, n: i, o: 0, mins: 100 })); const t0 = performance.now(); makePlan({ today: T, subjects: [], free: Array.from({ length: 10 }, (_, i) => ({ id: `F${i}`, rate: 2, by: add(T, 21) })), units, prefs: {} }); const ms = performance.now() - t0; assert.ok(ms < 700, `${ms.toFixed(0)} ms`);
});
