// A task counted in pages or questions: «قراءة 60 صفحة تسليمها الخميس». Each of its days has its own numbers, and whoever stops earlier
// or goes further moves those of the days after it.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as A from '../js/actions.js';
import * as J from '../js/jobs.js';
import * as M from '../js/model.js';
import { add, diff } from '../js/dates.js';
import { amountIn, deadline, retitled } from '../js/say.js';
import { feedOf } from '../js/widget.js';

const T = '2027-01-03'; // a Sunday: 180 minutes a day, and 120 on Thursday and Friday
const NOON = 720; const day = (n) => add(T, n); const plain = (s) => s.replace(/\u00a0/g, ' ');
const put = (book, changes) => M.withChanges(book, changes.map(([k, r]) => [k, M.cleanRecord(k, r.id, { u: 1, ...r })]));
let made = 1;
// The task as the window and the quick line add it.
const give = (b, title, due, amt, { unit = 'p', start = 1, mins = 0, today = T, minute = NOON, pick = null } = {}) => put(b, A.layJob(b, { title, subj: '', note: '', due, unit, start }, J.spread(mins || J.minutesFor(amt, J.oneTakes(b, unit)), J.daysFor(b, due, today, minute), pick, amt), today, minute, { now: (made += 1000) }).changes);
const job = (b, n = 0) => [...M.jobsOf(b).values()][n];
// «0:1-20» is the day, and the numbers on it; «+» is done.
const laid = (b, today = T) => { const j = job(b); const nos = J.numbersOf(j); return j.parts.map((t) => `${diff(today, t.done ? t.doneOn : t.date)}:${(nos.get(t.id) || []).map((r) => r.join('-')).join(',')}${t.done ? '+' : ''}`).join(' '); };
const tick = (b, n, today = T, at = (made += 1000)) => put(b, A.toggleTask(b, job(b).parts[n].id, today, at));

// ---- in one line -----------------------------------------------------------------------------------
test('how many pages or questions, as they are written', () => {
  for (const [text, title, due, unit, amt, start, mins] of [
    ['قراءة 60 صفحة تسليمها الخميس', 'قراءة 60 صفحة', 4, 'p', 60, 1, 0], ['حل 40 سؤال قبل الخميس', 'حل 40 سؤال', 4, 'q', 40, 1, 0], ['حل 10 مسائل إلى الثلاثاء', 'حل 10 مسائل', 2, 'm', 10, 1, 0], ['مراجعة 45 سلايد قبل الاثنين ساعة', 'مراجعة 45 سلايد', 1, 's', 45, 1, 60],
    ['اقرأ من صفحة 30 إلى 90 كيمياء تسليمها الخميس', 'اقرأ من صفحة 30 إلى 90 كيمياء', 4, 'p', 61, 30, 0], ['واجب الكيمياء ص 12-25 تسليمه الأربعاء', 'واجب الكيمياء ص 12-25', 3, 'p', 14, 12, 0], ['واجب الكيمياء (ص12 - ص25) تسليمه الأربعاء', 'واجب الكيمياء (ص12 - ص25)', 3, 'p', 14, 12, 0],
    ['تسليم واجب صفحات 5-12 الخميس', 'واجب صفحات 5-12', 4, 'p', 8, 5, 0], ['الأسئلة من 11 إلى 30 قبل الخميس', 'الأسئلة من 11 إلى 30', 4, 'q', 20, 11, 0], ['من سؤال 5 لسؤال 25 تسليمها بكرة', 'من سؤال 5 لسؤال 25', 1, 'q', 21, 5, 0],
    ['عشرين سؤال لين الأحد', 'عشرين سؤال', 7, 'q', 20, 1, 0], ['خمسة وعشرين مسألة قبل الثلاثاء ساعتين', 'خمسة وعشرين مسألة', 2, 'm', 25, 1, 120], ['مية وعشرين صفحة قبل الخميس', 'مية وعشرين صفحة', 4, 'p', 120, 1, 0], ['حل صفحتين قبل بكرة', 'حل صفحتين', 1, 'p', 2, 1, 0], ['٦٠ صفحة تسليمها ٧/١', '60 صفحة', 4, 'p', 60, 1, 0],
    ['read 30 pages by friday', 'read 30 pages', 5, 'p', 30, 1, 0], ['pages 10 to 50 due thursday 2 hours', 'pages 10 to 50', 4, 'p', 41, 10, 120], ['60 صفحة 3 ساعات تسليمها الخميس', '60 صفحة', 4, 'p', 60, 1, 180],
    ['واجب 2: 15 سؤال تسليمه الأحد', 'واجب 2: 15 سؤال', 7, 'q', 15, 1, 0], ['تلخيص 3 شباتر 45 صفحة قبل الأحد', 'تلخيص 3 شباتر 45 صفحة', 7, 'p', 45, 1, 0], ['اقرأ الصفحات 12 - 30 لين الخميس', 'اقرأ الصفحات 12 - 30', 4, 'p', 19, 12, 0], ['حل التمارين من 1 الى 10 ص 45 قبل الخميس', 'حل التمارين من 1 الى 10 ص 45', 4, 'e', 10, 1, 0],
    ['ثلاث مية صفحة قبل الخميس', 'ثلاث مية صفحة', 4, 'p', 300, 1, 0], ['أربعمية وخمسين صفحة بعد شهر تسليمها', 'أربعمية وخمسين صفحة', 30, 'p', 450, 1, 0], ['كتاب الإدارة ب60 صفحة تسليمه الخميس', 'كتاب الإدارة ب60 صفحة', 4, 'p', 60, 1, 0],
    ['قراءة 60 صفحة كل صفحة دقيقتين تسليمها الخميس', 'قراءة 60 صفحة', 4, 'p', 60, 1, 120], ['حل 20 سؤال 5 دقايق للسؤال قبل الخميس', 'حل 20 سؤال', 4, 'q', 20, 1, 100], ['حل 20 سؤال، السؤال 3 دقايق، قبل الخميس', 'حل 20 سؤال', 4, 'q', 20, 1, 60],
  ]) assert.deepEqual(deadline(text, T), { title, due: day(due), mins, unit, amt, start }, text);
});
test('what only looks like an amount is none', () => {
  for (const text of ['واجب 3 صفحة 45 قبل الخميس', 'سؤال 3 قبل الخميس', 'اقرأ 10 صفحات كل يوم قبل الخميس', 'اقرأ 10 صفحات باليوم قبل الخميس', 'حل صفحة قبل الخميس', 'قراءة 60 صفحة و20 سؤال قبل الخميس', '20 سؤال رياضيات و10 أسئلة فيزياء قبل الخميس', 'حل 5 أسئلة من ص 30-40 قبل الخميس', 'حل أسئلة الفصل 3 قبل الخميس', 'قراءة ص 5 قبل الخميس', 'قراءة صفحة 5 و6 قبل الخميس', 'محاضرة 8 ص تسليمها الخميس', 'صفحات 90-30 قبل الخميس', 'الفصل 3 قبل الخميس', 'واجب الإحصاء تسليمه الخميس ساعتين']) { const got = deadline(text, T); assert.ok(got, text); assert.equal(got.unit, undefined, text); }
  assert.deepEqual(deadline('حل 20 سؤال قبل الخميس كل سؤال', T).amt, 20); assert.equal(deadline('قراءة 60 صفحة', T), null, 'without a day it stays a task like any other'); assert.equal(amountIn('قراءة الكتاب'), null);
});
test('a name that says how many follows the number', () => {
  const p = (amt, start = 1) => ({ unit: 'p', amt, start });
  assert.equal(plain(retitled('قراءة 60 صفحة من الكيمياء', p(60), p(80))), 'قراءة 80 صفحة من الكيمياء'); assert.equal(plain(retitled('قراءة 60 صفحة', p(60), p(5))), 'قراءة 5 صفحات'); assert.equal(plain(retitled('اقرأ من صفحة 30 إلى 90', p(61, 30), p(41, 30))), 'اقرأ من صفحة 30 إلى 70');
  assert.equal(plain(retitled('ص 12-25 كيمياء', p(14, 12), p(10, 12))), 'صفحة 12 إلى 21 كيمياء'); assert.equal(retitled('قراءة الفصل 3', p(60), p(80)), 'قراءة الفصل 3'); assert.equal(retitled('قراءة 50 صفحة', p(60), p(80)), 'قراءة 50 صفحة', 'another number is the student\'s own'); assert.equal(retitled('قراءة 60 صفحة', p(60), { unit: '' }), 'قراءة 60 صفحة');
  assert.equal(plain(retitled('قراءة 60 صفحة', p(60), p(31, 30))), 'قراءة 31 صفحة'); assert.equal(plain(retitled('حل 10 أسئلة', { unit: 'q', amt: 10, start: 1 }, { unit: 'm', amt: 10, start: 1 })), 'حل 10 مسائل');
});

// ---- on its days ----------------------------------------------------------------------------------
test('every day has its own numbers, in order, and as many as any other', () => {
  const b = give(M.emptyBook(), 'قراءة 60 صفحة', day(4), 60); assert.equal(laid(b), '0:1-20 1:21-40 2:41-60'); assert.equal(job(b).left, 180); assert.deepEqual([job(b).amt, job(b).rest, job(b).unit, job(b).start], [60, 60, 'p', 1]);
  assert.equal(laid(give(M.emptyBook(), 'أ', day(4), 50, { start: 30 })), '0:30-46 1:47-63 2:64-79'); assert.equal(laid(give(M.emptyBook(), 'أ', day(4), 2, { unit: 'q', mins: 300 })), '0:1-1 1:2-2', 'never more parts than there are questions');
  assert.equal(laid(give(M.emptyBook(), 'أ', day(5), 10, { pick: [day(1), day(3)] })), '1:1-5 3:6-10');
});
test('whatever the days look like, each number stands on one day', () => {
  let s = 11; const rnd = (n) => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s % n; };
  for (let i = 0; i < 300; i++) {
    const b = { ...M.emptyBook(), prefs: M.cleanPrefs({ off: [0, 1, 2, 3, 4, 5, 6].filter(() => rnd(4) === 0), cap: Array.from({ length: 7 }, () => 30 * rnd(9)) }) };
    const amt = 1 + rnd(rnd(3) ? 80 : 900); const unit = 'psqme'[rnd(5)]; const due = day(rnd(30)); const minute = rnd(1500); const total = J.minutesFor(amt, rnd(2) ? M.UNITS[unit][3] : 1 + rnd(300)); const span = J.daysFor(b, due, T, minute); const pick = rnd(3) ? null : span.list.filter(() => rnd(3) === 0).map((d) => d.date);
    const parts = J.spread(total, span, pick, amt); const where = JSON.stringify({ i, amt, unit, due, total, minute, pick, parts });
    assert.equal(parts.reduce((n, p) => n + p.amt, 0), amt, where); assert.ok(parts.every((p) => p.amt > 0 && p.mins > 0 && p.mins <= 600), where); assert.equal(parts.reduce((n, p) => n + p.mins, 0), total, where);
    const c = put(b, A.layJob(b, { title: 'أ', subj: '', due, unit, start: 1 + rnd(50) }, parts, T, minute, { now: (made += 1000) }).changes); const j = job(c); const seen = j.parts.flatMap((t) => J.numbersOf(j).get(t.id)); assert.deepEqual(seen.flatMap(([x, y]) => Array.from({ length: y - x + 1 }, (_, k) => x + k)), Array.from({ length: amt }, (_, k) => j.start + k), where);
  }
});
test('a day that was missed moves nothing out of order: the next one goes on from where the student stopped', () => {
  let b = give(M.emptyBook(), 'أ', day(5), 60); b = tick(b, 0); assert.equal(laid(b), '0:1-20+ 1:21-40 3:41-60'); b = put(b, A.slide(b, day(2))); assert.equal(laid(b, day(2)).replace(/^-2:1-20\+ /, ''), '0:21-40 1:41-60');
});
test('what is done keeps its own numbers, also out of turn, and the rest keep theirs', () => {
  let b = give(M.emptyBook(), 'أ', day(4), 60); b = tick(b, 1); assert.equal(laid(b), '0:21-40+ 0:1-20 2:41-60'); assert.equal(job(b).parts[0].nos, '21-40'); b = tick(b, 1); assert.equal(laid(b), '0:21-40+ 0:1-20+ 2:41-60');
  b = put(b, A.toggleTask(b, job(b).parts[0].id, T)); assert.equal(laid(b), '0:1-20+ 1:21-40 2:41-60'); assert.equal(job(b).parts[1].nos, undefined);
  // Ticked by an older page, which keeps no numbers: it takes the first ones.
  const c = give(M.emptyBook(), 'أ', day(4), 60); const t = job(c).parts[1]; assert.equal(laid(put(c, [['tasks', { ...t, done: 5, doneOn: T }]])), '0:1-20+ 0:21-40 2:41-60');
});

// ---- further, or not as far ------------------------------------------------------------------------
test('who goes further leaves less for the days after it, and who stops earlier more', () => {
  const b = give(M.emptyBook(), 'أ', day(4), 60); const t = job(b).parts[0]; const to = (n, x = b, p = t) => put(x, J.reach(x, p, n, T, NOON, p.date));
  assert.equal(laid(to(30)), '0:1-30 1:31-45 2:46-60'); assert.equal(job(to(30)).parts[0].mins, 90); assert.equal(job(to(30)).left, 180); assert.equal(laid(to(10)), '0:1-10 1:11-35 2:36-60'); assert.equal(laid(to(59)), '0:1-59 1:60-60', 'a day with nothing on it goes'); assert.equal(laid(to(60)), '0:1-60');
  assert.deepEqual(J.reach(b, t, 20, T, NOON, T), [], 'as planned: nothing to do'); assert.equal(laid(to(50, b, job(b).parts[1])), '0:1-20 1:21-50 2:51-60', 'the days before it stay');
});
test('the last one that stops earlier leaves a new day for the rest, or the same day if no other is left', () => {
  let b = tick(give(M.emptyBook(), 'أ', day(4), 40, { mins: 120 }), 0); assert.equal(laid(b), '0:1-20+ 1:21-40'); const t = job(b).parts[1]; const c = put(b, J.reach(b, t, 32, T, NOON, t.date)); assert.equal(laid(c), '0:1-20+ 1:21-32 2:33-40'); assert.equal(job(c).parts.length, 3); assert.ok(job(c).parts.every((p) => p.unit === 'p' && p.due === day(4) && p.title === 'أ')); assert.equal(job(c).parts[2].done, 0);
  const late = put(M.emptyBook(), [['tasks', { id: 'x', kind: 'own', title: 'أ', date: day(3), mins: 60, job: 'x', due: day(4), unit: 'p', amt: 20, start: 1 }]]); const d = put(late, J.reach(late, job(late).parts[0], 5, day(3), NOON, day(3))); assert.equal(laid(d, day(3)), '0:1-5 0:6-20');
});
test('a part that is done can be set right too', () => {
  let b = tick(give(M.emptyBook(), 'أ', day(4), 60), 0); const t = job(b).parts[0]; b = put(b, J.reach(b, t, 26, T, NOON, T)); assert.equal(laid(b), '0:1-26+ 1:27-43 2:44-60'); assert.equal(job(b).parts[0].nos, '1-26'); b = put(b, J.reach(b, job(b).parts[0], 4, T, NOON, T)); assert.equal(laid(b), '0:1-4+ 1:5-32 2:33-60');
});
test('all of it at once: the part that is done has all that was left', () => {
  let b = give(M.emptyBook(), 'أ', day(4), 60); b = tick(b, 0); const id = job(b).parts[0].id; const c = put(b, J.finishAll(b, id, T, 99)); assert.equal(laid(c), '0:1-60+'); assert.deepEqual([job(c).amt, job(c).rest, job(c).open.length], [60, 0, 0]);
  const d = put(b, J.finishAll(b, job(b).parts[1].id, T, 99)); assert.equal(laid(d), '0:21-60+ 0:1-20+'); const e = give(M.emptyBook(), 'ب', day(4), 60); assert.equal(laid(put(e, J.finishAll(e, job(e).parts[1].id, T, 99))), '0:1-60+');
  const f = put(M.emptyBook(), A.layJob(M.emptyBook(), { title: 'واجب', subj: '', due: day(4) }, [0, 1, 2].map((n) => ({ date: day(n), mins: 30 })), T, NOON, { now: 7 }).changes); const g = put(f, J.finishAll(f, job(f).parts[0].id, T, 99)); assert.equal(job(g).parts.length, 1); assert.equal(job(g).parts[0].amt, undefined);
});

test('a day that is taken away leaves its pages to the others', () => {
  const b = give(M.emptyBook(), 'أ', day(4), 60); const c = put(b, A.dropTask(b, job(b).parts[1].id)); assert.equal(laid(c), '0:1-30 2:31-60'); assert.deepEqual([job(c).amt, job(c).left], [60, 180]); const d = put(c, A.dropTask(c, job(c).parts[0].id)); assert.equal(laid(d), '2:1-60'); assert.equal(M.jobsOf(put(d, A.dropTask(d, job(d).parts[0].id))).size, 0, 'and the last one takes it all');
  const e = tick(b, 0); assert.equal(laid(put(e, A.dropTask(e, job(e).parts[2].id))), '0:1-20+ 1:21-60'); assert.equal(laid(put(e, J.giveUp(e, job(e).parts[0]))), '1:1-30 2:31-60', 'what was done and is taken away is to be done again');
});
test('where a part may end, and how long it takes until then', () => {
  let b = give(M.emptyBook(), 'أ', day(4), 60); const e = J.endOf(b, job(b).parts[1]); assert.deepEqual([e.unit, e.from, e.at, e.most, e.amt(50), e.mins(50), e.amt(21), e.mins(21)], ['p', 21, 40, 60, 30, 90, 1, 5]);
  b = tick(b, 1); const open = J.endOf(b, job(b).parts.find((t) => !t.done)); assert.deepEqual([open.from, open.at, open.most, open.amt(45), open.amt(30)], [1, 20, 60, 25, 20], 'what is done in between is not counted twice'); const did = J.endOf(b, job(b).parts.find((t) => t.done)); assert.deepEqual([did.from, did.at, did.most], [21, 40, 60]);
  assert.equal(J.endOf(b, null), null); assert.equal(J.endOf(b, { id: 'x', kind: 'own' }), null); assert.equal(J.doneTo(job(b)), 40); assert.equal(J.doneTo(job(give(M.emptyBook(), 'أ', day(4), 9))), 0);
});
test('ticked with what was typed before it: its new name is there, and the numbers too', () => {
  const b = give(M.emptyBook(), 'أ', day(4), 60); const t = job(b).parts[0]; const also = J.reach(b, t, 26, T, NOON, t.date, 50); const c = put(b, also); const d = put(b, [...also, ...A.toggleTask(c, t.id, T, 60)]); assert.equal(laid(d), '0:1-26+ 1:27-43 2:44-60'); assert.equal(job(d).parts[0].nos, '1-26');
});

// ---- edited, as a whole -----------------------------------------------------------------------------
test('its end moves while some of it is done, and it can be counted in time again', () => {
  let b = tick(give(M.emptyBook(), 'أ', day(6), 60), 0); const j = job(b); const f = { title: 'أ', subj: '', note: '', due: day(6), unit: 'p', start: 1 };
  const c = put(b, A.layJob(b, f, J.spread(J.minutesFor(60, 3), J.daysFor(b, day(6), T, NOON, j.open), null, 60), T, NOON, { job: j.id, now: 5 }).changes); assert.match(laid(c), /^0:1-20\+ .*-80$/); assert.equal(job(c).amt, 80);
  const d = put(b, A.layJob(b, { ...f, unit: '' }, J.spread(90, J.daysFor(b, day(6), T, NOON, j.open)), T, NOON, { job: j.id, now: 5 }).changes); assert.equal(job(d).unit, ''); assert.ok(job(d).parts.every((t) => !('unit' in t) && !('amt' in t) && !('nos' in t) && !('start' in t))); assert.match(plain(A.partOf(d, job(d).parts[0])), /^الجزء 1 من/);
  const e = put(d, A.layJob(d, { ...f, unit: 'q', start: 1 }, J.spread(60, J.daysFor(d, day(6), T, NOON, job(d).open), null, 12), T, NOON, { job: j.id, now: 5 }).changes); assert.equal(job(e).rest, 12); assert.equal(job(e).unit, 'q'); assert.equal(plain(A.partOf(e, job(e).parts[0])), `الجزء 1 من ${job(e).parts.length}`, 'what was done before it was counted has no numbers');
});
test('one page takes as long as it took in the last task, until then a fair guess', () => {
  let b = M.emptyBook(); assert.equal(J.oneTakes(b, 'p'), 3); b = give(b, 'أ', day(4), 60, { mins: 120 }); assert.equal(J.oneTakes(b, 'p'), 2); assert.equal(J.oneTakes(b, 'q'), 4); b = give(b, 'ب', day(4), 10, { mins: 50 }); assert.equal(J.oneTakes(b, 'p'), 5);
  assert.equal(J.minutesFor(60, 3), 180); assert.equal(J.minutesFor(1, 2), 5); assert.equal(J.minutesFor(5000, 3), J.MOST); assert.equal(J.minutesFor(1, 900), 300);
});

// ---- what is said ---------------------------------------------------------------------------------
test('in words: how many a day, which ones, and how many are left', () => {
  const b = give(M.emptyBook(), 'قراءة 60 صفحة', day(4), 60); const [x, y] = job(b).parts;
  assert.equal(plain(J.planWords(job(b).parts, day(4), T, '', 'p')), 'أوزّعها لك على 3 أيام، 20 صفحة كل يوم، وتخلص قبل تسليمها بيومين.'); assert.equal(plain(A.layJob(b, { title: 'أ', subj: '', due: day(4), unit: 'p', start: 1 }, J.spread(150, J.daysFor(M.emptyBook(), day(4), T, NOON), null, 50), T, NOON).text), 'وزّعتها على 3 أيام، حوالي 17 صفحة كل يوم، وتسليمها الخميس');
  assert.equal(plain(J.planWords([{ date: T, mins: 5, amt: 4 }, { date: day(1), mins: 9, amt: 9 }], day(2), T, '', 'q')), 'أوزّعها لك على يومين، من 4 إلى 9 أسئلة في اليوم، وتخلص قبل تسليمها بيوم.'); assert.equal(plain(J.planWords([{ date: T, mins: 5, amt: 4 }], day(1), T, '', 'q')), 'أحطها لك اليوم، وتخلص قبل تسليمها بيوم.');
  const rest = (...l) => plain(J.restWords(l.map(([n, amt]) => ({ date: day(n), amt })), 'p', T)); assert.equal(rest([1, 17], [2, 17]), 'الباقي 34 صفحة على يومين، 17 صفحة كل يوم'); assert.equal(rest([1, 10]), 'الباقي 10 صفحات بكرة'); assert.equal(rest([1, 2], [3, 1]), 'الباقي 3 صفحات على يومين، حوالي صفحتين كل يوم'); assert.equal(rest(), 'وما يبقى منها شي');
  assert.equal(plain(J.paceWords(3, 'p')), 'يعني 3 دقايق للصفحة'); assert.equal(plain(J.paceWords(2.5, 'q')), 'يعني حوالي 3 دقايق للسؤال'); assert.equal(plain(J.paceWords(2, 'm')), 'يعني دقيقتين للمسألة'); assert.equal(plain(J.paceWords(0.5, 's')), 'يعني أقل من دقيقة للسلايد'); assert.equal(plain(J.paceWords(1, 'e')), 'يعني دقيقة للتمرين'); assert.equal(plain(J.paceWords(12, 'p')), 'يعني 12 دقيقة للصفحة');
  assert.equal(plain(A.partOf(b, x)), 'صفحة 1 إلى 20'); assert.equal(plain(J.farWords(job(b))), 'باقي منها 60 صفحة، 3 س'); const c = tick(b, 0); assert.equal(plain(J.leftWords(job(c), T)), 'باقي منها 40 صفحة، 2 س. تسليمها الخميس');
  assert.equal(plain(J.numbersWords({ unit: 'q' }, [[5, 5]])), 'سؤال 5'); assert.equal(plain(J.numbersWords({ unit: 'p' }, [[1, 15], [41, 43]])), 'صفحة 1 إلى 15 و41 إلى 43');
  assert.match(plain(A.planText(b, T, 3)), /- قراءة 60 صفحة، صفحة 21 إلى 40، 1 س/); assert.match(plain(A.calendarFile(b, T, false).replace(/\r\n /g, '')), /قراءة 60 صفحة \(صفحة 41 إلى 60\)/);
  const names = feedOf(b, T).items.map((i) => i.title); assert.deepEqual(names, ['قراءة 60 صفحة (صفحة 1 إلى 20)', 'قراءة 60 صفحة (صفحة 21 إلى 40)', 'قراءة 60 صفحة (صفحة 41 إلى 60)']); assert.ok(feedOf(give(M.emptyBook(), 'قراءة 60 صفحة من كتاب مبادئ الإدارة العامة للمستوى الثاني', day(4), 60), T).items.every((i) => i.title.length <= 42 && /إلى \d+\)$/.test(i.title)));
  assert.equal(plain(J.amount(1, 'q')), 'سؤال'); assert.equal(plain(J.amount(2, 'm')), 'مسألتين'); assert.equal(plain(J.amount(7, 'q')), '7 أسئلة'); assert.equal(plain(J.amount(14, 's')), '14 سلايد'); assert.ok(y);
});

// ---- kept safely ----------------------------------------------------------------------------------
test('only what makes sense is kept', () => {
  const c = (o) => M.cleanRecord('tasks', 'x', { kind: 'own', title: 'أ', date: T, job: 'x', due: day(2), ...o }); const has = (r) => ['unit', 'amt', 'start', 'nos'].filter((k) => k in r).join();
  assert.equal(has(c({ unit: 'p', amt: 20, start: 5 })), 'unit,amt,start'); assert.equal(c({ unit: 'p', amt: 20 }).start, 1); assert.equal(has(c({ unit: 'z', amt: 20 })), ''); assert.equal(has(c({ unit: ['p'], amt: 20 })), ''); assert.equal(has(c({ unit: 'p', amt: 0 })), ''); assert.equal(has(c({ unit: 'p', amt: null })), ''); assert.equal(has(c({ unit: 'constructor', amt: 4 })), '');
  assert.equal(c({ unit: 'p', amt: 20, nos: '1-20' }).nos, undefined, 'only what is done has its own'); assert.equal(c({ unit: 'p', amt: 20, done: 5, doneOn: T, nos: '1-15,41-45' }).nos, '1-15,41-45'); assert.equal(c({ unit: 'p', amt: 20, done: 5, nos: 'x-1' }).nos, undefined); assert.equal(has(M.cleanRecord('tasks', 'x', { kind: 'own', title: 'أ', date: T, unit: 'p', amt: 5 })), '', 'nor without a day to hand it in');
});
