// «دوامي»: the student's fixed classes, the lectures a week of them brings, the hours around them, and the absences.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as A from '../js/actions.js';
import * as K from '../js/classes.js';
import * as M from '../js/model.js';
import { shardOf } from '../js/store.js';
import { add, dow } from '../js/dates.js';

const SUN = '2027-01-03'; const at = (h, m = 0) => h * 60 + m; const NOW = 1e12;
const flat = (s) => s.replace(/\u00a0/g, ' ');
const put = (book, changes, prefs) => { const next = M.withChanges(book, changes.map(([k, r]) => [k, { ...r, u: (book[k][r.id]?.u || 0) + 1 }])); return prefs ? { ...next, prefs: M.cleanPrefs({ ...next.prefs, ...prefs }) } : next; };
const row = (name, days, from, to, more = {}) => ({ ...K.blankClass(0), name, days, from, to, ...more });
const TERM = [row('فيزياء', [0, 2, 4], at(8), at(8, 50), { tone: 0, place: 'قاعة 12' }), row('رياضيات', [0, 2], at(10), at(11, 15), { tone: 2 }), row('معمل فيزياء', [1], at(13), at(14, 40), { tone: 1 })];
const withTerm = (rows = TERM, prefs) => put(M.emptyBook(), K.classChanges(M.emptyBook(), rows, NOW), prefs);
// The week's rows as the window would save them: filled from the classes and laid on the days.
const spread = (book, today, by = A.nextEnd(book, today), change = (l) => l) => {
  const rows = change(A.classRowsOf(book, A.weekRows(book), today, by)).filter(A.isWritten); const also = rows.map((r) => A.weekDraft(book, r, { by, mins: 45 }, today)).flatMap((d) => A.draftChanges(book, d, today, NOW));
  return put(book, A.replan(book, today, at(16), { also }).changes);
};
const lecs = (book, name) => { const s = M.subjectsOf(book).find((x) => M.sameName(x.name, name)); return s ? M.lecturesOf(book, s.id) : []; };

test('a class is kept whole, and what is no class is thrown away', () => {
  const c = M.cleanRecord('classes', 'c1', { name: 'فيزياء', tone: 3, days: [4, 0, 0, 9, -1, 2, '2', 1.5], from: 480, to: 530, place: 'قاعة 12', made: 5, u: 7 });
  assert.deepEqual(c, { id: 'c1', u: 7, x: 0, name: 'فيزياء', tone: 3, days: [0, 2, 4], from: 480, to: 530, place: 'قاعة 12', made: 5 });
  assert.equal(M.cleanRecord('classes', 'c1', { name: 'فيزياء', days: [] }), null);
  assert.equal(M.cleanRecord('classes', 'c1', { name: ' ', days: [1] }), null);
  assert.equal(M.cleanRecord('classes', 'c1', { x: 1, days: [] }).x, 1); // gone, and still told to the other devices
  const odd = M.cleanRecord('classes', 'c1', { name: 'أ', days: [1], from: 1438, to: 3 }); assert.ok(odd.to > odd.from);
  assert.deepEqual(M.cleanRecord('missed', 'c1:2027-01-03', { name: 'فيزياء', date: SUN, mins: 50, n: 1, u: 2 }), { id: 'c1:2027-01-03', u: 2, x: 0, name: 'فيزياء', date: SUN, mins: 50, n: 1 });
  assert.equal(M.cleanRecord('missed', 'm', { name: '' }), null);
  assert.equal(shardOf('classes', 'c1'), 'classes');
});

test('the classes of a day stand in order, and two at once take their time once', () => {
  const b = withTerm([...TERM, row('برمجة', [0], at(10, 30), at(12))]);
  assert.deepEqual(M.classesOf(b, 0).map((c) => c.name), ['فيزياء', 'رياضيات', 'برمجة']);
  assert.deepEqual(M.classesOf(b, 5), []);
  assert.equal(M.inClass(M.classesOf(b, 0), 0, 1440), 50 + 120);
  assert.equal(M.inClass(M.classesOf(b, 0), at(8, 20), at(11)), 30 + 60);
});

test('an evening class takes from the time for study, a morning one does not', () => {
  const b = withTerm([row('صباح', [0], at(8), at(12)), row('مساء', [1], at(18), at(21))], { dayStart: at(17), dayEnd: at(22), cap: [180, 180, 180, 180, 180, 180, 180] });
  assert.deepEqual(M.plannerPrefs(b).cap, [180, 120, 180, 180, 180, 180, 180]);
  assert.deepEqual(M.plannerPrefs(M.emptyBook()).cap, M.emptyBook().prefs.cap);
  assert.equal(M.leftOn(b, add(SUN, 1), at(17)), 120); assert.equal(M.leftOn(b, add(SUN, 1), at(20)), 60); assert.equal(M.leftOn(b, SUN, at(17)), 300);
});

test('no station stands on a class, nor in the pause beside it', () => {
  const b = withTerm([row('مساء', [0], at(18), at(19))], { dayStart: at(17), pause: 10 }); const t = (id, mins) => ({ id, mins, at: null, kind: 'lec', subj: 's', date: SUN });
  const line = A.timeline([t('a', 45), t('b', 45), t('c', 45)], b.prefs, null, A.wallsOn(b, SUN));
  assert.deepEqual(line.map((x) => x.at), [at(17), at(19, 10), at(20, 5)]);
  assert.deepEqual(A.timeline([t('a', 45), t('b', 45)], b.prefs, null, A.wallsOn(b, add(SUN, 1))).map((x) => x.at), [at(17), at(17, 55)]);
});

test('a week of classes brings a lecture for each, from the day it is given', () => {
  let b = withTerm(); const by = A.nextEnd(b, SUN); assert.equal(by, '2027-01-09');
  assert.equal(K.lecturesDue(b, SUN, by), 6);
  assert.deepEqual(K.classDays(b, 'فيزياء', SUN, by), [SUN, '2027-01-05', '2027-01-07']);
  const rows = A.classRowsOf(b, A.weekRows(b), SUN, by);
  assert.deepEqual(rows.map((r) => [r.name, r.count, r.tone]), [['فيزياء', 3, 0], ['رياضيات', 2, 2], ['معمل فيزياء', 1, 1]]);
  b = spread(b, SUN);
  assert.deepEqual(lecs(b, 'فيزياء').map((l) => l.parts[0].from), [SUN, '2027-01-05', '2027-01-07']);
  for (const t of M.tasksOf(b).filter((x) => x.kind === 'lec')) assert.ok(t.date >= t.from, `${t.id} ${t.date} before ${t.from}`);
  assert.equal(K.lecturesDue(b, SUN, by), 0); // and they are not offered twice
  assert.equal(K.lecturesDue(b, '2027-01-06', by), 0);
});

test('in the middle of a week its past classes count, and on Friday those of the next week', () => {
  const b = withTerm(); const wed = '2027-01-06'; const fri = '2027-01-08';
  assert.deepEqual(K.classDays(b, 'فيزياء', wed, A.nextEnd(b, wed)), [SUN, '2027-01-05', '2027-01-07']);
  assert.deepEqual(K.classDays(b, 'فيزياء', fri, A.nextEnd(b, fri)), ['2027-01-10', '2027-01-12', '2027-01-14']);
  assert.deepEqual([K.weekWord(wed), K.weekWord(fri)], ['هالأسبوع', 'الأسبوع الجاي']);
  const c = spread(b, wed); assert.ok(lecs(c, 'فيزياء').every((l) => l.parts[0].date >= wed));
});

test('the next week brings new lectures for the same subjects, after those that are there', () => {
  let b = spread(withTerm(), SUN); const ids = M.subjectsOf(b).map((s) => s.id).sort(); const next = add(SUN, 7);
  for (const t of M.tasksOf(b)) if (t.kind === 'lec') b = put(b, A.toggleTask(b, t.id, t.date, NOW));
  assert.equal(K.lecturesDue(b, next, A.nextEnd(b, next)), 6);
  b = spread(b, next);
  assert.deepEqual(M.subjectsOf(b).map((s) => s.id).sort(), ids);
  assert.deepEqual(lecs(b, 'فيزياء').map((l) => l.parts[0].from), [SUN, '2027-01-05', '2027-01-07', next, '2027-01-12', '2027-01-14']);
  assert.equal(lecs(b, 'فيزياء').filter((l) => l.done).length, 3);
});

test('lectures put in by hand, and those of a whole subject, are not asked for again', () => {
  let b = withTerm(); const d = { ...A.blankDraft(4), name: 'الفيزياء', how: 'week', by: '2027-01-09', count: 2, mins: 45 };
  b = put(b, A.replan(b, SUN, at(16), { also: A.draftChanges(b, { ...d, name: 'فيزياء' }, SUN, NOW) }).changes);
  assert.equal(K.classDays(b, 'فيزياء', SUN, '2027-01-09').length, 1);
  let w = withTerm(); w = put(w, A.replan(w, SUN, at(16), { also: A.draftChanges(w, { ...A.blankDraft(4), name: 'فيزياء', how: 'exam', exam: '2027-02-20', count: 20 }, SUN, NOW) }).changes);
  assert.deepEqual(K.classDays(w, 'فيزياء', SUN, '2027-01-09'), []);
  assert.equal(K.lecturesDue(w, SUN, '2027-01-09'), 3);
});

test('when the week ends on another day only the rows that are as they came follow', () => {
  const b = withTerm(); let rows = A.classRowsOf(b, A.weekRows(b), SUN, '2027-01-09');
  rows = rows.map((r) => (r.name === 'رياضيات' ? { ...r, count: 5 } : r)); rows.push({ ...A.anotherRow(b, rows), name: 'لغة', count: 2, touched: true });
  const longer = A.classRowsOf(b, rows, SUN, '2027-01-16', true);
  assert.deepEqual(longer.map((r) => [r.name, r.count]).sort(), [['فيزياء', 6], ['رياضيات', 5], ['معمل فيزياء', 2], ['لغة', 2]].sort());
  const short = A.classRowsOf(b, longer, SUN, SUN, true); assert.equal(short.find((r) => r.name === 'فيزياء').count, 1); assert.ok(!short.some((r) => r.name === 'معمل فيزياء'));
  // A subject that has no classes, or whose row was typed, stays as it is.
  const typed = [{ ...A.anotherRow(b, []), name: 'لغة', count: 4, touched: true }]; assert.deepEqual(A.classRowsOf(b, typed, SUN, '2027-01-16', true).filter((r) => r.name).map((r) => [r.name, r.count]), [['لغة', 4]]);
});

test('a lecture more, or one less, leaves the days of the others as they are', () => {
  let b = spread(withTerm(), SUN); const froms = (n) => lecs(b, n).map((l) => l.parts[0].from);
  for (const [name, want] of [['فيزياء', [SUN, '2027-01-05', '2027-01-07', null]], ['معمل فيزياء', ['2027-01-04', null]]]) {
    const s = M.subjectsOf(b).find((x) => x.name === name); const d = A.draftOf(b, s, SUN); assert.equal(d.weekly, false, name);
    b = put(b, A.replan(b, SUN, at(16), { also: A.draftChanges(b, { ...d, count: d.count + 1 }, SUN, NOW) }).changes); assert.deepEqual(froms(name), want, name);
  }
  // Two added by hand in a row of the week have no day of their own.
  const c = spread(withTerm(), SUN, '2027-01-09', (l) => l.map((r) => (r.name === 'رياضيات' ? { ...r, count: 4 } : r))); assert.deepEqual(lecs(c, 'رياضيات').map((l) => l.parts[0].from), [SUN, '2027-01-05', null, null]);
});

test('absences are counted by course, a long lab for what it is', () => {
  let b = withTerm([row('فيزياء', [0, 2, 4], at(8), at(8, 50)), row('الفيزياء', [1], at(13), at(14, 40)), row('فيزياء', [3], at(13), at(14, 40))]);
  const phys = () => K.courseOf(b, 'فيزياء'); assert.equal(K.courses(b).length, 2);
  // 25% of 15 weeks of 250 minutes, in lectures of 50.
  assert.deepEqual([phys().usual, phys().most, phys().left, phys().count], [50, 18, 18, 0]); assert.equal(flat(K.leftWords(phys())), 'باقي لك 18 غياب');
  const [lecture] = M.classesOf(b, 0); const [lab] = M.classesOf(b, 3);
  b = put(b, K.toggleMissed(b, lecture, SUN)); assert.ok(K.wasMissed(b, lecture, SUN)); assert.ok(!K.wasMissed(b, lecture, add(SUN, 2))); assert.equal(phys().left, 17);
  b = put(b, K.toggleMissed(b, lab, add(SUN, 3))); assert.deepEqual([phys().count, phys().left], [2, 15]); // the lab is two lectures long
  b = put(b, K.toggleMissed(b, lecture, SUN)); assert.ok(!K.wasMissed(b, lecture, SUN)); assert.deepEqual([phys().count, phys().left], [1, 16]);
  assert.equal(K.absentWords(phys()), 'غبت مرة وحدة'); assert.equal(K.absentWords(K.courseOf(withTerm(), 'رياضيات')), 'ما غبت');
});

test('absences from before are counted by hand, and the newest goes first', () => {
  let b = withTerm(); const c = () => K.courseOf(b, 'رياضيات'); const [cls] = M.classesOf(b, 2).filter((x) => x.name === 'رياضيات');
  for (let i = 0; i < 3; i++) b = put(b, K.countMissed(c(), true));
  assert.deepEqual([c().count, c().before.n, c().most, c().left], [3, 3, 7, 4]);
  b = put(b, K.toggleMissed(b, cls, '2027-01-05')); assert.equal(c().count, 4);
  for (const want of [3, 2, 1, 0]) { b = put(b, K.countMissed(c(), false)); assert.equal(c().count, want); }
  assert.deepEqual(K.countMissed(c(), false), []);
  for (let i = 0; i < 8; i++) b = put(b, K.countMissed(c(), true)); assert.equal(K.leftWords(c()), 'تعدّيت الحد'); assert.equal(K.stateOfAbsence(c()), 'crunch');
  b = put(b, K.countMissed(c(), false)); assert.equal(K.leftWords(c()), 'وصلت الحد'); b = put(b, K.countMissed(c(), false)); assert.equal(K.leftWords(c()), 'باقي لك غياب واحد'); assert.equal(K.stateOfAbsence(c()), 'full');
  // Another rule of the university's.
  const other = put(b, [], { absent: 20, weeks: 12 }); assert.equal(K.courseOf(other, 'رياضيات').most, 4);
});

test('only what changed in the timetable is written, and a new name keeps the absences', () => {
  let b = withTerm(); assert.deepEqual(K.classChanges(b, K.classRows(b)), []);
  const phys = M.classesOf(b, 0)[0]; b = put(b, [...K.toggleMissed(b, phys, SUN), ...K.countMissed(K.courseOf(b, 'فيزياء'), true)]);
  const renamed = K.classRows(b).map((r) => (r.name === 'فيزياء' ? { ...r, name: 'فيزياء 101' } : r)); const ch = K.classChanges(b, renamed); assert.deepEqual(ch.map(([k]) => k).sort(), ['classes', 'missed', 'missed']);
  const c = put(b, ch); assert.equal(K.courseOf(c, 'فيزياء 101').count, 2); assert.equal(K.courseOf(c, 'فيزياء'), null);
  const less = K.classChanges(b, K.classRows(b).filter((r) => r.name !== 'رياضيات')); assert.deepEqual(less.map(([k, r]) => [k, r.name, r.x]), [['classes', 'رياضيات', 1]]);
  const none = put(c, K.clearClasses(c)); assert.equal(M.live(none.classes).length + M.live(none.missed).length, 0);
});

test('what the window asks for before it saves', () => {
  assert.equal(K.classProblem(row('', [0], 480, 530)), 'اكتب اسم المادة.'); assert.equal(K.classProblem(row('فيزياء', [], 480, 530)), 'اختر أيام فيزياء.');
  assert.ok(K.classProblem(row('فيزياء', [0], 530, 480))); assert.equal(K.classProblem(TERM[0]), '');
  assert.ok(!K.isWrittenClass(K.blankClass())); assert.ok(K.isWrittenClass(TERM[0]));
  const a = row('فيزياء', [0, 2], 480, 540); const b = row('لغة', [2], 530, 590); assert.equal(flat(K.clashOf([a, b], a)), 'يتعارض مع لغة الثلاثاء 8:50 ص.'); assert.equal(K.clashOf([a, row('لغة', [2], 540, 590)], a), '');
  assert.equal(K.daysWords([0, 1, 2, 3, 4]), 'الأحد إلى الخميس'); assert.equal(K.daysWords([1, 3]), 'الاثنين والأربعاء');
});

test('a timetable from a photo: one row for a class on several days, and hours of the afternoon', () => {
  const out = { classes: [{ name: 'فيزياء', days: ['sun'], from: '08:00', to: '08:50', place: '12' }, { name: 'فيزياء', days: ['Tuesday', 'thu'], from: '8:00', to: '8:50', place: '12' }, { name: 'الفيزياء', days: ['mon'], from: '1:00', to: '2:40', place: '' },
    { name: 'لغة', days: ['wed'], from: '11:00', to: '12:15' }, { name: 'مساء', days: ['wed'], from: '07:30', to: '01:00' }, { name: 'بدون وقت', days: ['sun'], from: '', to: '' }, { name: '', days: ['sun'], from: '08:00', to: '09:00' }, { name: 'بدون يوم', days: [], from: '08:00', to: '09:00' }, null] };
  let n = 0; const rows = K.photoRows(out, () => n++);
  assert.deepEqual(rows.map((r) => [r.name, r.days, r.from, r.to, r.place]), [['فيزياء', [0, 2, 4], 480, 530, '12'], ['الفيزياء', [1], 780, 880, ''], ['مساء', [3], 450, 780, ''], ['لغة', [3], 660, 735, '']]);
  assert.ok(rows.every((r) => !K.classProblem(r))); assert.deepEqual(K.photoRows(null, () => 0), []); assert.deepEqual(K.photoRows({ classes: 'x' }, () => 0), []);
});

test('a long day of classes may be given less study, and never more', () => {
  const prefs = { ...M.cleanPrefs({}), cap: [180, 180, 180, 180, 180, 120, 120], off: [5] };
  assert.equal(K.lighter([row('أ', [0], at(8), at(11))], prefs), null);
  const long = K.lighter([row('أ', [0], at(8), at(13)), row('ب', [1], at(8), at(16)), row('ج', [5], at(8), at(16))], prefs); assert.deepEqual(long, { cap: [120, 60, 180, 180, 180, 120, 120], days: [0, 1] });
  assert.equal(K.lighter([row('أ', [0], at(8), at(13))], { ...prefs, cap: long.cap }), null);
  assert.equal(K.lighter([row('أ', [0, 1, 2, 3, 4, 6], at(8), at(16))], { ...prefs, off: [5] }), null); // no day to compare with
});

test('the top of the page offers the lectures of the classes, and only while some are not in the book', () => {
  let b = withTerm(); const say = (book, d) => A.outlook(book, d, at(16)).news; assert.deepEqual(say(b, SUN).act, ['week', 'وزّع محاضرات هالأسبوع']); assert.match(flat(say(b, SUN).text), /6 محاضرات/);
  assert.deepEqual(say(b, '2027-01-08').act, ['week', 'وزّع محاضرات الأسبوع الجاي']);
  b = spread(b, SUN); assert.notEqual(say(b, SUN).act?.[0], 'week');
  for (const t of M.tasksOf(b)) b = put(b, A.toggleTask(b, t.id, '2027-01-07', NOW));
  assert.deepEqual(say(b, '2027-01-09').act, ['week', 'وزّع محاضرات الأسبوع الجاي']);
  assert.deepEqual(say(M.emptyBook(), SUN).act, ['task', 'أضف مهمة']);
});

test('the same classes on two devices come together', () => {
  const a = withTerm(); const b = put(a, K.toggleMissed(a, M.classesOf(a, 0)[0], SUN)); const c = put(a, [['classes', { ...M.classesOf(a, 1)[0], place: 'معمل 3' }]]);
  const both = M.merge(b, c); assert.equal(M.classesOf(both, 1)[0].place, 'معمل 3'); assert.ok(K.wasMissed(both, M.classesOf(both, 0)[0], SUN)); assert.equal(M.live(M.cleanBook(JSON.parse(JSON.stringify(both))).classes).length, 3);
});
