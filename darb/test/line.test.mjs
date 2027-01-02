// What a typed line says of a task, and what comes of it: a day, an hour, every day, steps, or so much of it a day.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../js/model.js';
import * as J from '../js/jobs.js';
import { add, dow } from '../js/dates.js';
import { deadline, easy, heardIn, stepsIn } from '../js/say.js';
import { hear, understood } from '../js/line.js';
import { kindOf, pasted, ready, within } from '../js/steps.js';

const SUN = '2027-01-03'; const NOON = { today: SUN, minute: 720 }; const book = M.emptyBook(); // a Sunday, noon
const flat = (s) => s.replace(/[\u00a0\s]+/g, ' ').trim(); const at = (h, m = 0) => h * 60 + m;
const on = (s, when = NOON) => understood(book, s, when); const said = (s, when = NOON, b = book) => { const h = hear(b, s, when.today, when); return h && flat(`${h.bold}. ${h.rest}`); };
const added = (s, when = NOON, b = book) => { const r = hear(b, s, when.today, when).add(); return { text: flat(r.text), tasks: r.changes.map(([, t]) => t) }; };

test('a day and an hour', () => {
  for (const [line, title, day, hour] of [
    ['مراجعة التفاضل بكرة 5 العصر', 'مراجعة التفاضل', add(SUN, 1), at(17)], ['مراجعة التفاضل بكرة الساعة خمس ونص العصر', 'مراجعة التفاضل', add(SUN, 1), at(17, 30)], ['مراجعة التفاضل بكرة 8:30 ص', 'مراجعة التفاضل', add(SUN, 1), at(8, 30)],
    ['موعد الأسنان الخميس 4 العصر', 'موعد الأسنان', '2027-01-07', at(16)], ['مراجعة الفيزياء غدًا الساعة ٤ عصرًا', 'مراجعة الفيزياء', add(SUN, 1), at(16)], ['مراجعة الليلة 9', 'مراجعة', SUN, at(21)], ['عشاء العائلة الجمعة 9 الليل', 'عشاء العائلة', '2027-01-08', at(21)],
    ['الليلة مراجعة التفاضل', 'مراجعة التفاضل', SUN, null], ['مراجعة بعد 3 أيام', 'مراجعة', add(SUN, 3), null], ['مراجعة بعد بكرة', 'مراجعة', add(SUN, 2), null], ['مراجعة يوم 20/3', 'مراجعة', '2027-03-20', null],
  ]) { const g = on(line); assert.deepEqual([g.title, g.days[0], g.at], [title, day, hour], line); }
  assert.deepEqual([on('مراجعة من 5 إلى 7 العصر').at, on('مراجعة من 5 إلى 7 العصر').mins], [at(17), 120], 'from one hour to another gives the time it takes');
  assert.deepEqual([on('مراجعة بكرة العصر').at, on('مراجعة بعد المغرب').at], [at(15, 30), at(17, 50)], 'an hour by the prayers, half an hour after the call');
});

test('an hour without a day is the next one that comes', () => {
  assert.equal(on('مراجعة 5 العصر').days.length, 0, 'today, while it is ahead'); assert.deepEqual(on('مراجعة 5 العصر', { today: SUN, minute: at(18) }).days, [add(SUN, 1)], 'and tomorrow once it is over');
  assert.equal(on('مراجعة الساعة 9', { today: SUN, minute: at(18) }).at, at(21), 'nine in the evening is ahead'); assert.equal(on('مراجعة بكرة الساعة 9', { today: SUN, minute: at(18) }).at, at(21), 'and of another day the hour the student studies at');
});

test('what comes again', () => {
  const daily = on('حفظ كل يوم بعد الفجر ربع ساعة'); assert.deepEqual([daily.title, daily.every, daily.at, daily.mins, daily.until], ['حفظ', 1, at(5, 45), 15, '']);
  const two = on('مراجعة كل أحد وثلاثاء 5 العصر'); assert.deepEqual([two.every, two.at, two.days.map(dow)], [7, at(17), [0, 2]]); assert.equal(on('حفظ كل يوم إلى الخميس').until, '2027-01-07'); assert.equal(on('مراجعة كل أسبوع').every, 7);
  const r = added('حفظ كل يوم إلى الخميس'); assert.deepEqual(r.tasks.map((t) => t.date), [0, 1, 2, 3, 4].map((n) => add(SUN, n)), 'until the day that was named'); assert.equal(r.text, 'أضفتها 5 مرات'); assert.equal(new Set(r.tasks.map((t) => t.rep[1])).size, 1, 'one series');
  const w = added('مراجعة كل أحد وثلاثاء 5 العصر'); assert.equal(new Set(w.tasks.map((t) => t.rep[1])).size, 2, 'a series for each day of the week'); assert.ok(w.tasks.every((t) => [0, 2].includes(dow(t.date)) && t.at === at(17))); assert.match(said('مراجعة كل أحد وثلاثاء 5 العصر'), /^كل أحد وثلاثاء 5:00 م، 30 د\. 16 مرة، وآخرها/);
});

test('two days are two tasks', () => {
  for (const [line, days] of [['مراجعة اليوم وبكرة وبعد بكرة', [0, 1, 2]], ['مراجعة الخميس وبكرة 5 العصر', [1, 4]], ['مراجعة يوم 5/1 و 7/1', [2, 4]], ['مراجعة بكرة، والأربعاء', [1, 3]]]) { const g = on(line); assert.deepEqual([g.title, g.days], ['مراجعة', days.map((n) => add(SUN, n))], line); }
  assert.deepEqual([on('مراجعة بكرة وحل الواجب').title, on('مراجعة بكرة وحل الواجب').days], ['مراجعة وحل الواجب', [add(SUN, 1)]], 'what follows a day may be more work');
  const r = added('مراجعة بكرة والثلاثاء ساعة'); assert.deepEqual(r.tasks.map((t) => [t.date, t.mins, t.title]), [[add(SUN, 1), 60, 'مراجعة'], [add(SUN, 2), 60, 'مراجعة']]); assert.equal(r.text, 'أضفتها لبكرة وللثلاثاء'); });

test('a name stays a name', () => {
  for (const s of ['المذاكرة', 'العصر العباسي', 'صلاة العصر', 'قيام الليل', 'حل واجب الأحد', 'إسلامية واجب الخميس', 'واجب رياضيات ص 45', 'مراجعة بعد الدوام', 'ملاحظة: اشتري قلم', '5 العصر', 'بكرة', 'واجب: 3، 4، 5', 'مراجعة الفيزياء، الفصل 3']) assert.equal(on(s), null, s);
  for (const s of ['المذاكرة | 45', 'حل الواجب يوم الخميس', 'موعد الأسنان الخميس', 'مراجعة الفصل 2 بكرة', 'إسلامية واجب الخميس']) assert.equal(deadline(s, SUN), null, `${s} is not handed in`);
  const g = deadline('عرض الإنجليزي، التسليم: الأربعاء، ساعة إلا ربع', SUN); assert.deepEqual([g.title, g.due, g.mins], ['عرض الإنجليزي', '2027-01-06', 45]); assert.equal(stepsIn('عرض الإنجليزي، التسليم: الأربعاء، ساعة إلا ربع', NOON), null, 'the colon before a day makes no steps');
});

test('a day that is later may be the one it is handed in', () => {
  const h = hear(book, 'واجب الإحصاء الخميس', SUN, NOON); assert.ok(h.later); assert.equal(flat(h.bold), 'الخميس، 30 د'); const due = hear(book, 'واجب الإحصاء الخميس', SUN, NOON, true); assert.match(flat(due.bold), /^تسليمها الخميس/); assert.ok(due.add().changes.every(([, t]) => t.due === '2027-01-07' && t.date < t.due));
  assert.ok(!hear(book, 'موعد الأسنان الخميس 4 العصر', SUN, NOON).later, 'with an hour it is a thing of that day'); assert.ok(!hear(book, 'مراجعة اليوم', SUN, NOON)?.later);
});

test('so much of it a day, and no day to hand it in', () => {
  const g = easy('كتاب الإدارة 300 صفحة، 15 صفحة كل يوم'); assert.deepEqual([g.title, g.due, g.unit, g.amt, g.each], ['كتاب الإدارة 300 صفحة', '', 'p', 300, 15]); const r = added('كتاب الإدارة 300 صفحة، 15 صفحة كل يوم'); assert.equal(r.tasks.length, 20); assert.ok(r.tasks.every((t) => t.amt === 15 && t.due === '' && t.mins === 45)); assert.match(r.text, /^وزّعتها على 20 يوم، 15 صفحة كل يوم، وتخلّصها الجمعة 22 يناير$/);
  assert.equal(added('كتاب الإدارة 300 صفحة نص ساعة كل يوم').tasks[0].amt, 10, 'or so long a day'); assert.match(said('مشروع التخرج 10 ساعات'), /^10 س\. أوزّعها لك على 10 أيام، وتخلّصها الثلاثاء 12 يناير\. 1 س كل يوم/); assert.ok(added('مشروع التخرج 10 ساعات').tasks.every((t) => t.mins === 60));
  const one = hear(book, 'قراءة 20 صفحة', SUN, NOON); assert.equal(flat(one.bold), 'اليوم، 1 س', 'what one sitting holds is a task of today'); assert.equal(one.add().changes[0][1].job, undefined); assert.equal(said('قراءة 15 صفحة كل يوم').slice(0, 16), 'كل يوم، 45 د. 14', 'and with no end to it, it comes every day');
  assert.equal(added('مشروع التخرج على راحتي').tasks[0].due, '', 'asked for, it is at ease whatever its size');
});

test('steps in the line', () => {
  const g = heardIn('بحث الثقافة تسليمه الأحد: أجمع المصادر ساعة، أكتب المسودة ساعتين، أراجع نص ساعة', NOON); assert.deepEqual([g.title, g.due, g.steps], ['بحث الثقافة', '2027-01-10', [{ name: 'أجمع المصادر', mins: 60 }, { name: 'أكتب المسودة', mins: 120 }, { name: 'أراجع', mins: 30 }]]);
  assert.deepEqual(stepsIn('بحث 4 ساعات تسليمه الخميس: المصادر، المسودة ساعتين، المراجعة', NOON).steps.map((s) => s.mins), [60, 120, 60], 'those without a length share what is left'); assert.equal(stepsIn('بحث: المصادر، المسودة، تسليمه الخميس', NOON).due, '2027-01-07', 'the day may stand at the end'); assert.deepEqual(stepsIn('مشروع خطواته: التصميم ثم التنفيذ ثم التسليم', NOON).steps.map((s) => s.name), ['التصميم', 'التنفيذ', 'التسليم']);
  const r = added('بحث الثقافة تسليمه الأحد: أجمع المصادر ساعة، أكتب المسودة ساعتين، أراجع نص ساعة'); assert.deepEqual(r.tasks.map((t) => `${t.n}.${t.o} ${t.step} ${t.mins}`), ['1.0 أجمع المصادر 60', '2.0 أكتب المسودة 60', '2.1 أكتب المسودة 60', '3.0 أراجع 30']); assert.ok(r.tasks.every((t) => t.job === r.tasks[0].job && t.due === '2027-01-10' && !t.unit)); assert.match(said('بحث: المصادر، المسودة'), /^خطوتين، 1 س 30 د\./);
});

test('the subject is known by its name', () => { const b = M.withChanges(book, [['subjects', { id: 's1', name: 'الإحصاء', tone: 0, x: 0 }]]); for (const s of ['مراجعة الإحصاء بكرة 5 العصر', 'مشروع الإحصاء: البيانات، التحليل', 'كتاب الإحصاء 200 صفحة']) assert.ok(hear(b, s, SUN, NOON).add().changes.filter(([k]) => k === 'tasks').every(([, t]) => t.subj === 's1'), s); });

test('the ready steps are of the kind of work the name says', () => {
  const first = (s) => ready(kindOf(s))[0].name; assert.equal(first('بحث الثقافة'), 'أختار الموضوع وأحدّد نقاطه'); assert.equal(first('تقرير المختبر'), 'أرتّب نتائج التجربة'); assert.equal(first('عرض المشروع'), 'أجمع المحتوى'); assert.equal(first('واجب الإحصاء'), 'أراجع الدرس'); assert.equal(first('شي ثاني'), 'أفهم المطلوب'); assert.equal(first('Programming project'), 'أفهم المطلوب');
  for (let kind = -1; kind < 7; kind++) for (const total of [0, 60, 90, 200, 600, 1000]) { const l = ready(kind, total); assert.ok(l.every((r) => r.name && r.mins >= 5 && r.mins % 5 === 0), `${kind} ${total}`); if (total) assert.equal(l.reduce((m, r) => m + r.mins, 0), total, `${kind} ${total}`); }
  assert.deepEqual(within([{ name: 'أ', mins: 30 }, { name: 'ب', mins: 90 }], 60).map((r) => r.mins), [15, 45]);
});

test('names are kept as they are written', () => { assert.deepEqual(pasted('أسلّمه\nأرتّب المراجع ساعة').map((r) => r.name), ['أسلّمه', 'أرتّب المراجع']); const g = deadline('أجهّز العرض، أسلّمه الخميس', SUN); assert.deepEqual([g.title, g.due], ['أجهّز العرض', '2027-01-07']); });

test('pasted lines are steps', () => assert.deepEqual(pasted('1. أجمع المصادر ساعة\n- أكتب المسودة | 90\n\n• أراجع'), [{ name: 'أجمع المصادر', mins: 60 }, { name: 'أكتب المسودة', mins: 90 }, { name: 'أراجع', mins: 0 }]));

test('a part of another kind among the rest', () => { // done as a step, then the rest is laid by pages, and the step is opened again
  const s = [['tasks', { id: 'a', kind: 'own', title: 'بحث', subj: '', note: '', date: SUN, mins: 40, at: null, job: 'a', due: '', step: 'أقرأ', n: 1, o: 0, done: 0, doneOn: null, x: 0, u: 9 }], ...[1, 2].map((n) => ['tasks', { id: `b${n}`, kind: 'own', title: 'بحث', subj: '', note: '', date: add(SUN, n), mins: 30, at: null, job: 'a', due: '', unit: 'p', start: 1, amt: 10, done: 0, doneOn: null, x: 0, u: n }])];
  const b = M.withChanges(book, s); const j = M.jobsOf(b).get('a'); assert.deepEqual([j.unit, j.rest, j.steps, j.left], ['p', 20, null, 100], 'it is counted while any of it is'); assert.match(J.leftWords(j, SUN), /20\u00a0صفحة|20 صفحة/);
  const c = M.withChanges(b, [1, 2].map((n) => ['tasks', { ...b.tasks[`b${n}`], done: 5, doneOn: SUN }])); const k = M.jobsOf(c).get('a'); assert.deepEqual([k.unit, k.rest, k.steps], ['', 0, [1]], 'and then it is a step again');
  const d = M.withChanges(book, [['tasks', { ...s[0][1], id: 'z', step: undefined, n: undefined, o: undefined, mins: 60 }], s[0]]); assert.deepEqual(J.rowsOf(M.jobsOf(d).get('a')).map((r) => [r.name, r.mins]), [['باقي من قبل', 60], ['أقرأ', 40]], 'what has no step keeps its time in a row of its own');
});

test('a day holds no more of it than a day can', () => {
  const span = J.daysFor(book, '', SUN, 480); const parts = J.paced(2400, span, 20, 8); assert.equal(parts.reduce((m, p) => m + p.mins, 0), 2400); assert.equal(Math.max(...parts.map((p) => p.mins)), 600); assert.equal(new Set(parts.map((p) => p.date)).size, parts.length);
  for (const [total, each, amt] of [[30, 8, 17], [30, 18, 163], [5, 1, 120], [900, 15, 300], [95, 10, 31], [7, 3, 9]]) { const l = J.paced(total, span, each, amt); assert.equal(l.reduce((m, p) => m + p.mins, 0), total, `${total} ${each} ${amt}`); assert.equal(l.reduce((m, p) => m + p.amt, 0), amt); assert.ok(l.every((p) => p.mins > 0 && p.amt > 0)); }
});
