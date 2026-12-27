// Times that make room for prayers, the schedule as text, the calendar file, and the week behind the picture.
import test from 'node:test';
import assert from 'node:assert/strict';
import { add, dow, hourWords, plainSpaces, range } from '../js/dates.js';
import * as M from '../js/model.js';
import * as A from '../js/actions.js';
import { CITIES, prayerWalls, prayers } from '../js/prayers.js';

const TODAY = '2026-12-26'; // a Saturday
const prefs = M.cleanPrefs({ dayStart: 960, dayEnd: 1410, pause: 10, city: 'riyadh' });
const task = (id, mins, at = null) => ({ id, kind: 'own', title: id, mins, at, date: TODAY });
const starts = (list) => list.map((x) => [x.t.id, x.at]);

test('hours are said the way people here say them', () => {
  assert.deepEqual([0, 570, 720, 1050, 1439, 1500].map((m) => plainSpaces(hourWords(m))), ['12:00 ص', '9:30 ص', '12:00 م', '5:30 م', '11:59 م', '1:00 ص']);
});

test('prayer times in Riyadh match the Umm al-Qura calendar to the minute or two', () => {
  const near = (date, want) => prayers('riyadh', date).forEach(([name, at], i) => assert.ok(Math.abs(at - want[i]) <= 2, `${date} ${name}: ${hourWords(at)}`));
  near('2026-12-26', [312, 714, 892, 1032, 1122]);
  near('2026-06-21', [213, 716, 916, 1125, 1215]);
  assert.equal(prayers('riyadh', '2026-12-25')[1][0], 'الجمعة');
  const ramadan = prayers('riyadh', '2027-02-20');
  assert.equal(ramadan[4][1] - ramadan[3][1], 120, 'night prayer comes later in Ramadan');
  assert.deepEqual(prayers('', TODAY), []);
});

test('every city, every day of a year: five prayers in order, inside the day', () => {
  for (const [id] of CITIES) for (const d of range('2026-01-01', 365)) {
    const t = prayers(id, d).map((x) => x[1]);
    assert.ok(t.length === 5 && t.every((m, i) => Number.isInteger(m) && m > 180 && m < 1380 && (!i || m > t[i - 1])), `${id} ${d} ${t}`);
  }
});

test('no station is cut by a prayer, and every one gets a time while there is room', () => {
  const walls = prayerWalls('riyadh', TODAY);
  const list = A.timeline([task('a', 45), task('b', 60), task('c', 15), task('d', 45), task('e', 30)], prefs, null, walls);
  assert.equal(list.length, 5);
  for (const { t, at } of list) {
    assert.ok(at !== null);
    for (const [from, to] of walls) assert.ok(at + t.mins <= from || at >= to, `${t.id} at ${hourWords(at)} runs into ${hourWords(from)}`);
  }
  // Sunset is at 5:12: the hour-long station waits, and the short one takes the gap before it.
  assert.deepEqual(starts(list).slice(0, 3), [['a', 960], ['c', 1015], ['b', 1062]]);
});

test('a fixed hour is kept even over a prayer, and nothing overlaps it', () => {
  const list = A.timeline([task('x', 60, 1020), task('a', 45), task('b', 45)], prefs, null, prayerWalls('riyadh', TODAY));
  assert.equal(list.find((x) => x.t.id === 'x').at, 1020);
  const sorted = list.filter((x) => x.at !== null).sort((a, b) => a.at - b.at);
  sorted.forEach((x, i) => { if (i) assert.ok(x.at >= sorted[i - 1].at + sorted[i - 1].t.mins); });
});

test('a random evening never overlaps, never loops, never loses a station', () => {
  let seed = 7; const rnd = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
  for (let k = 0; k < 3000; k++) {
    const p = M.cleanPrefs({ dayStart: 600 + rnd(800), dayEnd: 1300 + rnd(500), pause: rnd(5) * 5 });
    const day = add(TODAY, rnd(300)); const walls = rnd(3) ? prayerWalls(CITIES[rnd(CITIES.length)][0], day) : [];
    const tasks = Array.from({ length: rnd(12) }, (_, i) => task(`t${i}`, 5 + rnd(200), rnd(6) ? null : 600 + rnd(800)));
    const out = A.timeline(tasks, p, rnd(2) ? 700 + rnd(900) : null, walls);
    assert.equal(out.length, tasks.length);
    const free = out.filter((x) => x.at !== null && x.t.at === null);
    for (const x of free) {
      assert.ok(x.at + x.t.mins <= Math.max(1440, p.dayEnd));
      for (const [a, b] of walls) assert.ok(x.at + x.t.mins <= a || x.at >= b);
      for (const y of out) if (y !== x && y.at !== null) assert.ok(x.at + x.t.mins <= y.at || y.at + y.t.mins <= x.at, `${k}`);
    }
  }
});

const book = (changes, p = {}) => M.withChanges({ ...M.emptyBook(), prefs: M.cleanPrefs(p) }, changes.map(([k, r]) => [k, M.cleanRecord(k, r.id, r)]));
test('the schedule as text names days, exams and lectures, and skips empty days', () => {
  const b = book([['subjects', { id: 's', name: 'التشريح', exam: add(TODAY, 3), examAt: 540 }],
    ['tasks', { id: 's:0', lec: 's:0', kind: 'lec', subj: 's', n: 0, title: 'القلب', date: TODAY, mins: 45, done: 0 }],
    ['tasks', { id: 's:1', lec: 's:1', kind: 'lec', subj: 's', n: 1, date: add(TODAY, 1), mins: 45, done: 1, doneOn: TODAY }]]);
  const text = A.planText(b, TODAY, 7);
  assert.equal(text, 'جدولي من درب سعّد\n\nاليوم، السبت 26 ديسمبر (45 د)\n- التشريح: القلب، 45 د\n\nالثلاثاء، 29 ديسمبر\n*اختبار التشريح، 9:00 ص*');
  assert.equal(A.planText(M.emptyBook(), TODAY, 7), ''); assert.ok(!text.includes('\u00a0'), 'plain spaces in what is copied');
});

test('the calendar file reminds before each exam and keeps stations clear of prayers', () => {
  const lec = (n) => ['tasks', { id: `s:${n}`, lec: `s:${n}`, kind: 'lec', subj: 's', n, date: TODAY, mins: 60, done: 0 }];
  const b = book([['subjects', { id: 's', name: 'التشريح', exam: add(TODAY, 9), examAt: 540 }], lec(0), lec(1)], { dayStart: 990, city: 'riyadh' });
  const file = A.calendarFile(b, TODAY, true, new Date(Date.UTC(2026, 11, 26))); assert.ok(!file.includes('\u00a0'), 'and in the calendar');
  assert.equal((file.match(/BEGIN:VALARM/g) || []).length, 3, 'two before the exam, one before the first station');
  assert.match(file, /TRIGGER:-P1D/);
  assert.equal((file.match(/BEGIN:VEVENT/g) || []).length, (file.match(/END:VEVENT/g) || []).length);
  const at = [...file.matchAll(/DTSTART:20261226T(\d\d)(\d\d)00/g)].map((m) => +m[1] * 60 + +m[2]);
  assert.equal(at.length, 2);
  for (const a of at) for (const [from, to] of prayerWalls('riyadh', TODAY)) assert.ok(a + 60 <= from || a >= to);
  assert.equal(dow(TODAY), 6);
});

test('the calendar rings before the first station of a day, before set times, and never at midnight', () => {
  let b = A.replan(M.emptyBook(), TODAY, 720, { also: A.draftChanges(M.emptyBook(), { ...A.blankDraft(0), name: 'أ', exam: '2027-01-10', examAt: null, count: 14, mins: 60 }, TODAY) }).book;
  b = M.withChanges(b, [['tasks', { id: 'own', kind: 'own', subj: '', title: 'موعد', mins: 30, date: '2026-12-28', at: 21 * 60, done: 0, note: '' }]].map(([k, r]) => [k, M.cleanRecord(k, r.id, r)]));
  const read = (book, times) => A.calendarFile(book, TODAY, times, new Date(0)).replace(/\r\n /g, '').split('BEGIN:VEVENT').slice(1).map((e) => ({ day: e.match(/DTSTART[^:]*:(\d{8})/)[1], at: e.match(/DTSTART:\d{8}T(\d{4})/)?.[1] || null, title: e.match(/SUMMARY:(.*)/)[1].trim(), rings: [...e.matchAll(/TRIGGER:(\S+)/g)].map((m) => m[1]) }));
  for (const times of [true, false]) {
    const all = read(b, times); const exam = all.find((e) => /اختبار/.test(e.title)); assert.deepEqual(exam.rings, ['-P6DT7H', '-PT7H']);
    const days = Map.groupBy ? Map.groupBy(all.filter((e) => e !== exam), (e) => e.day) : null;
    for (const [day, list] of days) {
      const rung = list.filter((e) => e.rings.length); const own = list.find((e) => e.title === 'موعد');
      assert.equal(rung.length, own && list.length > 1 ? 2 : 1, `${day}, times ${times}`);
      if (own) assert.deepEqual(own.rings, ['-PT10M']);
      const first = times ? [...list].sort((x, y) => (x.at < y.at ? -1 : 1))[0] : list.find((e) => !e.at) || own;
      assert.deepEqual(first.rings, [first.at ? '-PT10M' : 'PT1010M']);
    }
  }
  const quiet = read({ ...b, prefs: { ...b.prefs, ring: false } }, true); assert.ok(quiet.every((e) => e.rings.length === 0 || /اختبار/.test(e.title)));
});
