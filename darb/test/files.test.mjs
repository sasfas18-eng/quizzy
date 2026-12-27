import test from 'node:test';
import assert from 'node:assert/strict';
import * as F from '../js/lecfiles.js';

const f = (name, size = 1000) => ({ name, size, type: '' });
const titles = (...names) => F.nameFiles(names.map((n) => f(n))).map((x) => x.title);
const numbers = (...names) => F.nameFiles(names.map((n) => f(n))).map((x) => x.number);

test('the title inside a file name', () => {
  assert.deepEqual(titles('Lecture 5 - Cardiac cycle.pdf'), ['Cardiac cycle']);
  assert.deepEqual(titles('L05_Cardiac_Cycle.pptx'), ['Cardiac Cycle']);
  assert.deepEqual(titles('01 - Introduction.pdf'), ['Introduction']);
  assert.deepEqual(titles('المحاضرة 3 - الجهاز الهضمي.pdf'), ['الجهاز الهضمي']);
  assert.deepEqual(titles('المحاضرة الخامسة - القلب.pdf'), ['القلب']);
  assert.deepEqual(titles('محاضرة ٤ الكلية.docx'), ['الكلية']);
  assert.deepEqual(titles('Anatomy-Lecture-05-Upper limb.pdf'), ['Upper limb']);
  assert.deepEqual(titles('Shock - lecture 7 (Dr. Ahmed).pdf'), ['Shock']);
  assert.deepEqual(titles('Lecture 5.pdf'), ['Lecture 5']);
  assert.deepEqual(titles('المحاضرة 5.pdf'), ['المحاضرة 5']);
  assert.deepEqual(titles('5 types of shock.pdf'), ['5 types of shock'], 'one number at the start may belong to the title');
  assert.deepEqual(titles('COVID-19.pdf'), ['COVID-19']);
  assert.deepEqual(titles('cardiac-cycle-and-heart-sounds.pdf'), ['cardiac cycle and heart sounds']);
  assert.deepEqual(titles('Heart%20failure.pdf'), ['Heart failure']);
  assert.deepEqual(titles('100% oxygen.pdf'), ['100% oxygen']);
  assert.deepEqual(titles('Renal physiology (1).pdf'), ['Renal physiology'], 'a second download');
  assert.deepEqual(titles('Anatomy (1).pdf', 'Anatomy (2).pdf'), ['Anatomy (1)', 'Anatomy (2)'], 'two parts keep their numbers');
  assert.deepEqual(titles('.pdf'), ['محاضرة']);
  assert.deepEqual(titles('Alcohol and liver.pdf'), ['Alcohol and liver'], 'an l inside a word is no lecture');
  assert.deepEqual(titles('Final 2024.pdf'), ['Final 2024']);
});

test('files come in lecture order', () => {
  assert.deepEqual(titles('Lecture 10 - Skin.pdf', 'Lecture 2 - Bone.pdf', 'Lecture 1 - Cell.pdf'), ['Cell', 'Bone', 'Skin']);
  assert.deepEqual(titles('Dr B - L1 Heart.pdf', 'Dr A - L3 Lung.pdf', 'Dr A - L2 Liver.pdf'), ['Heart', 'Liver', 'Lung'], 'by number, not by the name of the doctor');
  assert.deepEqual(titles('10 Skin.pdf', '2 Bone.pdf', '1 Cell.pdf'), ['Cell', 'Bone', 'Skin'], 'a whole batch that starts with numbers');
  assert.deepEqual(titles('Cardio 10.pdf', 'Cardio 9.pdf'), ['Cardio 9', 'Cardio 10']); assert.deepEqual(numbers('Cardio 10.pdf', 'Cardio 9.pdf'), [9, 10]);
  assert.deepEqual(titles('ب.pdf', 'أ.pdf'), ['أ', 'ب']);
  assert.deepEqual(numbers('Exam 2024.pdf'), [null], 'a year is not a lecture number');
});

const lecs = (...t) => t.map((title, n) => ({ key: `k${n + 1}`, n, title, has: false }));
const match = (names, l) => F.matchFiles(F.nameFiles(names.map((n) => f(n))), l);
test('each file finds its lecture', () => {
  assert.deepEqual(match(['Lecture 3.pdf', 'Lecture 1.pdf'], lecs('', '', '')), ['k1', 'k3'], 'by number');
  assert.deepEqual(match(['Heart failure.pdf', 'Renal stones.pdf'], lecs('Kidney', 'Renal stones', 'Heart Failure')), ['k3', 'k2'], 'by title');
  assert.deepEqual(match(['الجهاز الهضمى.pdf'], lecs('القلب', 'الجهاز الهضمي')), ['k2'], 'spelled another way');
  assert.deepEqual(match(['أ.pdf', 'ب.pdf', 'ج.pdf'], lecs('', '')), ['k1', 'k2', ''], 'by order, and one is left over');
  assert.deepEqual(match(['Lecture 2 - Heart.pdf'], lecs('Heart', 'Lung')), ['k1'], 'a title says more than a number');
  assert.deepEqual(match(['Lecture 9 - Skin.pdf'], lecs('', '')), [''], 'a number past the last lecture is a new one');
  const l = lecs('', '', ''); l[0].has = true; assert.deepEqual(match(['أ.pdf'], l), ['k2'], 'the first that has no file yet');
  assert.deepEqual(match(['L1 a.pdf', 'L1 b.pdf'], lecs('', '')).filter(Boolean), ['k1'], 'one lecture takes one file of a batch');
});

test('files that cannot be used are named, not dropped in silence', () => {
  assert.equal(F.sift([f('a.pdf'), f('b.pptx')]).good.length, 2);
  const r = F.sift([f('a.pdf'), f('b.exe'), f('c.pdf', 0)]); assert.equal(r.good.length, 1); assert.match(r.why, /ملفين/);
  assert.match(F.sift([f('a.pptx')], 'kept').why, /PDF/); assert.match(F.sift([f('a.pdf', 4e7)], 'kept').why, /32/);
  assert.equal(F.sift([f('a.pdf')], 'kept').why, '');
  assert.equal(F.typeOf({ name: 'photo', type: 'image/png' }), 'image/png'); assert.equal(F.typeOf(f('x.svg')), '');
  assert.equal(F.sizeWords(820 * 1024), '820\u00a0كيلو'); assert.equal(F.sizeWords(2.4 * 1048576), '2.4\u00a0ميغا'); assert.equal(F.sizeWords(3 * 1048576), '3\u00a0ميغا'); assert.equal(F.sizeWords(20.4 * 1048576), '20\u00a0ميغا');
});

const at = (str, x, y = 100, o = {}) => ({ str, width: str.length * 6, height: 12, transform: [12, 0, 0, 12, x, y], ...o });
test('the words of a page, whatever order its pieces come in', () => {
  // One letter at a time from the left, as browsers print Arabic: «الدورة القلبية».
  const letters = [['\ufe94', 492], ['\ufef4', 510], ['\ufe92', 522], ['\ufee0', 534], ['\ufed8', 545], ['\ufedf', 566], ['ورة ا', 577], ['\ufeaa', 649], ['\ufedf', 665], ['ا', 676]];
  const near = letters.map(([s, x], i) => at(s, x, 344, { width: (letters[i + 1]?.[1] ?? x + 11) - x }));
  assert.equal(F.linesOf(near), 'الدورة القلبية');
  assert.equal(F.linesOf([at('الأبهر', 10), at(' ', 46), at('إلى', 52), at(' ', 70), at('الدم', 76), at(' ', 100), at(':', 106), at('25', 112), at(' ', 124), at('شريحة', 130)]), 'شريحة 25: الدم إلى الأبهر');
  assert.equal(F.linesOf([at('يساوي', 10), at('stroke', 50), at('volume', 90), at('حجم الضربة', 140)]), 'حجم الضربة stroke volume يساوي', 'English inside keeps its order');
  assert.equal(F.linesOf([at('The', 10), at('heart', 40), at('(القلب)', 80), at('pumps', 130)]), 'The heart (القلب) pumps');
  assert.equal(F.linesOf([at('Slide 3: EDV', 10), at('- ESV', 90, 100, { hasEOL: true }), at('70 mL', 10, 80)]), 'Slide 3: EDV - ESV\n70 mL');
  assert.equal(F.linesOf([at('CO', 10), at('2', 23, 97, { width: 4, height: 7 }), at('rises', 40)]), 'CO2 rises', 'a small number below the line belongs to it');
  assert.equal(F.linesOf([]), ''); assert.equal(F.linesOf([at('', 0, 0, { hasEOL: true })]), '');
});
