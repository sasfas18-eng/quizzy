// What the page says and asks of Ramadan and of the holidays.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fastAsked, feastDays, gapOf, spanWords } from '../js/fasting.js';
import { emptyBook, forecast, withChanges } from '../js/model.js';
import { stretches } from '../js/path.js';

const plain = (s) => s.replace(/\u00a0/g, ' ');
const task = (date, o = {}) => ['tasks', { id: `t${date}`, kind: 'own', subj: '', title: 'واجب', mins: 30, date, done: 0, x: 0, ...o }];

test('it asks two weeks before Ramadan, or as soon as the plan reaches it, and once', () => {
  const book = emptyBook(); assert.equal(fastAsked(book, '2027-01-20'), null, 'nineteen days before it is not the time'); assert.equal(fastAsked(book, '2027-01-25').from, '2027-02-08');
  assert.ok(fastAsked(withChanges(book, [task('2027-02-10')]), '2027-01-02'), 'the plan has something on one of its days'); assert.equal(fastAsked(withChanges(book, [task('2027-02-10', { done: 1 })]), '2027-01-02'), null, 'what is done asks nothing'); assert.equal(fastAsked(withChanges(book, [task('2027-03-20')]), '2027-01-02'), null, 'nor what comes after it');
  assert.ok(fastAsked(book, '2027-03-08'), 'it can still be said on its last day'); assert.equal(fastAsked(book, '2027-03-09'), null);
  for (const fast of ['night', 'dawn', 'asr', 'same']) assert.equal(fastAsked({ ...book, prefs: { ...book.prefs, fast } }, '2027-02-01'), null, `${fast} is an answer`);
});

test('a holiday stands on each of its days under its name', () => {
  const m = feastDays('2027-02-20', 40); assert.deepEqual(m.get('2027-03-10'), ['عيد الفطر', ['2027-03-09', '2027-03-10', '2027-03-11', '2027-03-12']]); assert.equal(m.get('2027-02-22')[0], 'يوم التأسيس'); assert.equal(m.get('2027-03-13'), undefined);
  assert.deepEqual(feastDays('2027-03-11', 5).get('2027-03-11')[1], ['2027-03-11', '2027-03-12'], 'of one that is on, the days that are left');
});

test('a stretch of days is said shortly', () => {
  assert.equal(plain(spanWords('2027-03-09', '2027-03-12')), '9 إلى 12 مارس'); assert.equal(plain(spanWords('2027-02-27', '2027-03-02')), '27 فبراير إلى 2 مارس'); assert.equal(plain(spanWords('2027-03-09', '2027-03-09')), 'الثلاثاء 9 مارس'); assert.equal(plain(spanWords('2027-12-30', '2028-01-02')), '30 ديسمبر إلى 2 يناير');
});

test('the two fields: one day, several, or what is wrong', () => {
  const today = '2027-03-01'; const days = (from, to = '') => gapOf([from, to], today).days;
  assert.deepEqual(days('2027-03-04'), ['2027-03-04'], 'one day needs no end'); assert.deepEqual(days('2027-03-04', '2027-03-06'), ['2027-03-04', '2027-03-05', '2027-03-06']); assert.equal(days('2027-03-01', '2027-06-28').length, 120);
  assert.deepEqual(gapOf(['', ''], today), { days: [] }); assert.deepEqual(gapOf(['', '2027-03-05'], today), { days: [] }, 'an end alone is not a holiday yet'); assert.deepEqual(gapOf(['2027-02-20', '2027-03-05'], today), { days: [] }, 'the past is not closed'); assert.deepEqual(gapOf(['2027-03-04', '27-3'], today), { days: [] });
  assert.match(gapOf(['2027-03-06', '2027-03-04'], today).wrong, /بعد أول يوم/); assert.match(gapOf(['2027-03-01', '2028-03-01'], today).wrong, /أطول إجازة/);
});

test('a holiday of three days or more is one place on the road', () => {
  const today = '2027-03-07'; const shut = (...l) => l.map((id) => ['skips', { id, x: 0 }]); const rows = (...changes) => { const book = withChanges(emptyBook(), changes); return stretches(forecast(book, today, 14), book, today).map((r) => r.map((d) => +d.date.slice(8)).join(' ')).filter((r) => r.includes(' ')); };
  assert.deepEqual(rows(...shut('2027-03-09', '2027-03-10', '2027-03-11', '2027-03-12')), ['9 10 11 12']); assert.deepEqual(rows(...shut('2027-03-09', '2027-03-10')), [], 'two days are two days'); assert.deepEqual(rows(), [], 'and a term without holidays has none');
  assert.deepEqual(rows(...shut('2027-03-09', '2027-03-10', '2027-03-11', '2027-03-12'), task('2027-03-11')), [], 'a day with something on it has its own row'); assert.deepEqual(rows(...shut('2027-03-07', '2027-03-08', '2027-03-09', '2027-03-10')), ['8 9 10'], 'and so has today');
  assert.deepEqual(rows(...shut('2027-03-08', '2027-03-09', '2027-03-10', '2027-03-11'), ['subjects', { id: 's1', name: 'التشريح', tone: 1, exam: '2027-03-10', examAt: 540, since: today, x: 0 }]), [], 'an exam in the middle is seen');
});
