// A week in one sentence, as students write and say it.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as A from '../js/actions.js';
import * as M from '../js/model.js';
import { sentence } from '../js/say.js';

const today = '2027-01-03'; // a Sunday
const said = (text, names = [], live = false) => sentence(text, { today, names, live }).subjects.map((s) => `${s.name}:${s.count || '-'}`).join(' | ');
const all = (list) => { for (const [text, want, names] of list) assert.equal(said(text, names), want, text); };

test('a name and its number, either way round', () => all([
  ['فيزياء 4 محاضرات ورياضيات 3 هالأسبوع', 'فيزياء:4 | رياضيات:3'], ['فيزياء ٤ محاضرات، رياضيات ٣', 'فيزياء:4 | رياضيات:3'], ['4 محاضرات فيزياء و3 رياضيات', 'فيزياء:4 | رياضيات:3'], ['٤ فيزياء ٣ رياضيات', 'فيزياء:4 | رياضيات:3'],
  ['فيزياء 4 رياضيات 3 كيمياء 2', 'فيزياء:4 | رياضيات:3 | كيمياء:2'], ['فيزياء 4 و 3 رياضيات', 'فيزياء:4 | رياضيات:3'], ['فيزياء: 4، كيمياء: 2', 'فيزياء:4 | كيمياء:2'], ['فيزياء (4) كيمياء (2)', 'فيزياء:4 | كيمياء:2'], ['فيزياء 4محاضرات', 'فيزياء:4'],
  ['التشريح 4\nالكيمياء الحيوية ٣ محاضرات', 'التشريح:4 | الكيمياء الحيوية:3'], ['الكيمياء 14 محاضرة', 'الكيمياء:14'], ['فيزياء، 4 محاضرات', 'فيزياء:4'], ['فيزياء محاضرات 4', 'فيزياء:4'], ['فيزياء 150 محاضرة', 'فيزياء:100'], ['physics 4 lectures and math 3', 'physics:4 | math:3'],
]));
test('numbers as words, as they are said', () => all([
  ['هالأسبوع عندي أربع محاضرات فيزياء وثلاث محاضرات رياضيات ومحاضرتين كيمياء', 'فيزياء:4 | رياضيات:3 | كيمياء:2'], ['عندي فيزياء محاضرتين وكيمياء محاضرة وحدة', 'فيزياء:2 | كيمياء:1'], ['فيزياء أربعة ورياضيات ثلاثة وكيمياء اثنين', 'فيزياء:4 | رياضيات:3 | كيمياء:2'],
  ['محاضرة كيمياء ومحاضرتين فيزياء', 'كيمياء:1 | فيزياء:2'], ['فيزياء خمسة عشر محاضرة', 'فيزياء:15'], ['فيزياء خمسطعش محاضرة', 'فيزياء:15'], ['فيزياء عشرين محاضرة وكيمياء عشر', 'فيزياء:20 | كيمياء:10'], ['فيزياء خمسة وعشرين محاضرة', 'فيزياء:25'], ['فيزياء 4 وعشرين كيمياء', 'فيزياء:4 | كيمياء:20'],
  ['ابي اذاكر هالاسبوع فيزيا اربع محاضرات وانجليزي محاضرتين', 'فيزيا:4 | انجليزي:2'], ['3 شباتر كيمياء ودرسين فيزياء', 'كيمياء:3 | فيزياء:2'], ['ستاتيكا 4', 'ستاتيكا:4'],
]));
test('names of more than one word', () => all([
  ['مقدمة في البرمجة 4 ومبادئ التسويق 2', 'مقدمة في البرمجة:4 | مبادئ التسويق:2'], ['علم النفس 3 وعلم الاجتماع 2', 'علم النفس:3 | علم الاجتماع:2'], ['الأحياء الدقيقة 4، المناعة 3، والطفيليات 2', 'الأحياء الدقيقة:4 | المناعة:3 | الطفيليات:2'],
  ['رياضيات 2 4 محاضرات وفيزياء 1 ثلاث محاضرات', 'رياضيات 2:4 | فيزياء 1:3'], ['ثقافة إسلامية 101 محاضرتين', 'ثقافة إسلامية 101:2'], ['CS101 4 lectures, MATH 201 3', 'CS101:4 | MATH 201:3'], ['4 محاضرات رياضيات 2 و3 فيزياء', 'رياضيات 2:4 | فيزياء:3'], ['فيزياء 101', 'فيزياء 101:-'],
  ['4 محاضرات في الفيزياء و 3 محاضرات للرياضيات', 'الفيزياء:4 | الرياضيات:3'], ['باقي لي من الفيزياء 4 محاضرات ومن الكيمياء 2', 'الفيزياء:4 | الكيمياء:2'], ['مادة الفيزياء 4 محاضرات', 'الفيزياء:4'], ['مواد البناء 4 وخواص المواد 3', 'مواد البناء:4 | خواص المواد:3'],
]));
test('«و» that joins, and «و» that a name begins with', () => all([
  ['وراثة 3 ووبائيات 2', 'وراثة:3 | وبائيات:2'], ['فيزياء 4 وراثة 2', 'فيزياء:4 | وراثة:2'], ['وظائف الأعضاء 5 والوراثة 2', 'وظائف الأعضاء:5 | الوراثة:2'], ['تشريح 4 محاضرات وفسيولوجي 5 وأدوية 3', 'تشريح:4 | فسيولوجي:5 | أدوية:3'],
  ['التشريح وعلم الأجنة 4', 'التشريح:4 | علم الأجنة:4'], ['الإحصاء والاحتمالات 4 محاضرات والفيزياء 3', 'الإحصاء والاحتمالات:4 | الفيزياء:3'], ['نساء وولادة 4 وجراحة 2', 'نساء وولادة:4 | جراحة:2'], ['وجبات 3', 'وجبات:3'], ['والفيزياء 4', 'الفيزياء:4'],
]));
test('several subjects and one number, or none', () => all([
  ['فيزياء وكيمياء ورياضيات كل وحدة 3 محاضرات', 'فيزياء:3 | كيمياء:3 | رياضيات:3'], ['ثلاث محاضرات لكل مادة: فيزياء وكيمياء', 'فيزياء:3 | كيمياء:3'], ['فيزياء، كيمياء، رياضيات، كلها 2', 'فيزياء:2 | كيمياء:2 | رياضيات:2'], ['فيزياء ورياضيات 3', 'فيزياء:3 | رياضيات:3'], ['الفيزياء والكيمياء 3', 'الفيزياء:3 | الكيمياء:3'],
  ['فيزياء 4 وكيمياء ورياضيات 3', 'فيزياء:4 | كيمياء:3 | رياضيات:3'], ['فيزياء، كيمياء، رياضيات', 'فيزياء:- | كيمياء:- | رياضيات:-'], ['فيزياء وكيمياء ورياضيات', 'فيزياء:- | كيمياء:- | رياضيات:-'], ['فيزياء 4 وفيزياء 2', 'فيزياء:6'], ['إحصاء 4 محاضرات صعبة ورياضيات 3', 'إحصاء:4 | رياضيات:3'],
]));
test('the subjects the student has keep their own names', () => all([
  ['فيزياء 4 وكيميا 2', 'الفيزياء:4 | كيميا:2', ['الفيزياء', 'الكيمياء']], ['وثبات 3', 'وثبات:3', ['وثبات']], ['التشريح والأنسجة 4', 'التشريح والأنسجة:4', ['التشريح والأنسجة']], ['الصحة والسلامة 2', 'الصحة:2 | السلامة:2', ['الصحة', 'السلامة']],
]));
test('while it is being typed, half a word is no subject', () => {
  for (const [text, want] of [['', ''], ['ف', ''], ['فيز', 'فيز:-'], ['فيزياء 4 م', 'فيزياء:4'], ['فيزياء 4 محا', 'فيزياء:4'], ['فيزياء 4 محاس', 'فيزياء:4 | محاس:-'], ['فيزياء 4 محاضرات و', 'فيزياء:4'], ['فيزياء 4 محاضرات ور', 'فيزياء:4'], ['فيزياء 4 محاضرات وري', 'فيزياء:4 | ري:-'],
    ['فيزياء 4 هال', 'فيزياء:4'], ['فيزياء 4 وكل', 'فيزياء:4'], ['فيزياء 4 وكل محاضرة', 'فيزياء:4'], ['فيزياء 4 إلى الخم', 'فيزياء:4'], ['فيزياء 4 وثلاث مح', 'فيزياء:4'], ['4 محاضرات', ''], ['فيزياء 4 وكيمياء', 'فيزياء:4 | كيمياء:-']]) assert.equal(said(text, [], true), want, text);
  // Letter by letter: nothing ever shows but a subject, or the beginning of one.
  for (const [whole, names] of [['عندي هالأسبوع فيزياء 4 محاضرات ورياضيات 2 ثلاث محاضرات، وكل محاضرة ساعة إلى الخميس', ['فيزياء', 'رياضيات 2']], ['أبغى أذاكر أربع محاضرات فيزياء وثلاث محاضرات رياضيات ومحاضرتين كيمياء حيوية خلال خمسة أيام', ['فيزياء', 'رياضيات', 'كيمياء حيوية']]]) {
    for (let i = 0; i <= whole.length; i++) for (const s of sentence(whole.slice(0, i), { today, live: true }).subjects) assert.ok(names.some((n) => n.startsWith(s.name)), `${whole.slice(0, i)} => ${s.name}`);
  }
});
test('until which day, and how long a lecture is', () => {
  const by = (t) => sentence(t, { today }).by; const mins = (t) => sentence(t, { today }).mins;
  for (const [t, want] of [['فيزياء 4 محاضرات إلى الخميس', '2027-01-07'], ['فيزياء 4 لين بكرة', '2027-01-04'], ['فيزياء 4 قبل الخميس', '2027-01-06'], ['فيزياء 4 على 5 أيام', '2027-01-07'], ['فيزياء 4 خلال أسبوعين', '2027-01-16'], ['فيزياء 4 خلال ثلاثة أيام', '2027-01-05'], ['فيزياء 4 لآخر الأسبوع', '2027-01-09'], ['فيزياء 4 الأسبوع الجاي', '2027-01-16'], ['فيزياء 4 إلى الأحد', '2027-01-10'], ['فيزياء 4 هالأسبوع', ''], ['فيزياء 4', '']]) { assert.equal(by(t), want, t); assert.equal(said(t), 'فيزياء:4', t); }
  for (const [t, want] of [['فيزياء 4 كل محاضرة ساعة ونص', 90], ['فيزياء 4 والمحاضرة 50 دقيقة', 50], ['فيزياء 4 نص ساعة للمحاضرة', 30], ['فيزياء 4 كل وحدة ساعة', 60], ['فيزياء 4 محاضرات 40 د', 40], ['فيزياء 4', 0]]) { assert.equal(mins(t), want, t); assert.equal(said(t), 'فيزياء:4', t); }
});
test('an exam in the sentence is not a subject', () => {
  const r = sentence('عندي اختبار فيزياء الخميس وعلي 4 محاضرات', { today }); assert.equal(r.exam, true); assert.deepEqual(r.subjects, [{ name: 'فيزياء', count: 4 }]);
  assert.equal(said('فيزياء 4 محاضرات واختبارها 10/1'), 'فيزياء:4'); assert.equal(sentence('فيزياء 4', { today }).exam, false);
});
test('whatever is typed, it answers', () => {
  const bits = ['فيزياء', 'و', '4', '٣', 'محاضرات', 'محاضرة', 'كل', 'وحدة', '،', '\n', 'إلى', 'الخميس', 'في', 'لكل', 'مادة', 'عشر', 'خمسة', 'ووو', '/', '10/1', '(', 'x', '…', 'خلال', 'أيام', 'ساعة', 'the', '😀', 'ال', 'وال', '0', '99999', ':']; let seed = 7; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (let i = 0; i < 6000; i++) {
    const t = Array.from({ length: 1 + Math.floor(rnd() * 9) }, () => bits[Math.floor(rnd() * bits.length)]).join(rnd() < 0.8 ? ' ' : ''); const r = sentence(t, { today, names: rnd() < 0.3 ? ['الفيزياء', 'وثبات'] : [] });
    assert.ok(r.subjects.every((s) => s.name && s.name.length <= 80 && Number.isInteger(s.count) && s.count >= 0 && s.count <= 100), t); assert.ok(r.by === '' || (r.by > today && r.by <= '2027-03-04'), `${t} ${r.by}`);
  }
});

// The window, without the window: every key gives a new sentence, and the rows follow it.
const typing = (book, rows, text, from = '') => {
  let was = from ? sentence(from, { today }) : { subjects: [] };
  for (let i = from.length; i <= text.length; i++) { const got = sentence(text.slice(0, i), { today, names: A.knownNames(book, rows), live: i < text.length }); rows = A.sayRows(book, rows, was.subjects, got.subjects); was = got; }
  return rows;
};
const shown = (rows) => rows.map((r) => `${r.name}:${r.count}`).join(' | ');
test('the rows follow the sentence, and keep what was set by hand', () => {
  const b = M.emptyBook(); const empty = A.weekRows(b); let rows = typing(b, empty, 'فيزياء 4 محاضرات ورياضيات 3'); assert.equal(shown(rows), 'فيزياء:4 | رياضيات:3 | :3'); assert.deepEqual(rows.map((r) => r.key), empty.map((r) => r.key), 'the same three rows all along'); assert.equal(rows.filter(A.isWritten).length, 2);
  rows = rows.map((r) => (r.name === 'فيزياء' ? { ...r, said: false, count: 6 } : r)); rows = typing(b, rows, 'فيزياء 4 محاضرات ورياضيات 3 وكيمياء حيوية 2', 'فيزياء 4 محاضرات ورياضيات 3'); assert.equal(shown(rows), 'فيزياء:6 | رياضيات:3 | كيمياء حيوية:2');
  const go = (rows2, from, to) => A.sayRows(b, rows2, sentence(from, { today }).subjects, sentence(to, { today }).subjects);
  assert.equal(shown(go(rows, 'فيزياء 4 ورياضيات 3 وكيمياء حيوية 2', 'فيزياء 5 ورياضيات 3')), 'فيزياء:5 | رياضيات:3 | :3', 'what left the sentence leaves the rows'); assert.equal(shown(go(rows, 'فيزياء 4 ورياضيات 3 وكيمياء حيوية 2', '')), 'فيزياء:6 | :3 | :3', 'but not the row that was set by hand');
  const files = rows.map((r) => (r.name === 'رياضيات' ? { ...r, titles: 'التكامل' } : r)); assert.equal(go(files, 'فيزياء 4 ورياضيات 3 وكيمياء حيوية 2', 'فيزياء 4 ورياضيات 5 وكيمياء حيوية 2').find((r) => r.name === 'رياضيات').titles, 'التكامل');
  assert.equal(shown(typing(b, empty.map((r, i) => (i ? r : { ...r, name: 'الفيزياء', touched: true })), 'فيزياء 4')), 'الفيزياء:4 | :3 | :3', 'a name written in a row before');
});
test('the subjects of a week before get the new number', () => {
  const put = (l) => M.withChanges(M.emptyBook(), l.map(([k, r]) => [k, M.cleanRecord(k, r.id, { u: 1, ...r })])); const b = put(['الفيزياء', 'الكيمياء'].map((name, i) => ['subjects', { id: `s${i}`, name, tone: i, by: '2027-01-02', made: 1 }]));
  const rows = typing(b, A.weekRows(b), 'فيزياء 4 وكيمياء 2 وأحياء'); assert.deepEqual(rows.map((r) => [r.id, r.name, r.count]), [['s0', 'الفيزياء', 4], ['s1', 'الكيمياء', 2], [null, 'أحياء', 3]]);
  const back = A.sayRows(b, rows, sentence('فيزياء 4 وكيمياء 2 وأحياء', { today, names: ['الفيزياء', 'الكيمياء'] }).subjects, []); assert.deepEqual(back.map((r) => [r.id, r.count]), [['s0', 0], ['s1', 0]], 'and give it back');
});
