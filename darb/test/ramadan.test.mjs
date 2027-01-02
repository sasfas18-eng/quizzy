import test from 'node:test';
import assert from 'node:assert/strict';
import * as A from '../js/actions.js';
import * as M from '../js/model.js';
import { DAYS, add, diff, dow, fastDay, fromNum, hijri, hijriOf, hourWords, num, range } from '../js/dates.js';
import { callsOn, prayerWalls, prayers } from '../js/prayers.js';
import { capacityOf, makePlan, state } from '../js/planner.js';
import { FASTS, byRiyadh, cityOn, feasts, hoursOn, lessOf, newDayOn, nextFast, nowFor, prefsOn, runs, turns } from '../js/ramadan.js';
import { dayNow, newTimer, sessionOf } from '../js/timer.js';
import { feedOf } from '../js/widget.js';

const FIRST = '2027-02-08'; const LAST = '2027-03-08'; // Ramadan 1448 by the Umm al-Qura calendar
const withPrefs = (prefs) => ({ ...M.emptyBook(), prefs: M.cleanPrefs({ ...M.PREFS, ...prefs }) });
const lecs = (subj, n, mins = 45, over = {}) => Array.from({ length: n }, (_, i) => ['tasks', { id: `${subj}${i}`, kind: 'lec', lec: `${subj}${i}`, subj, n: i, mins, date: '2027-01-01', title: '', done: 0, x: 0, ...over }]);
const book = (prefs, ...list) => M.withChanges(withPrefs(prefs), list.flatMap((x) => (typeof x[0] === 'string' ? [x] : x)).map(([k, r]) => [k, M.cleanRecord(k, r.id, r)]));
const subject = (id, over = {}) => ['subjects', { id, name: id, tone: 0, exam: '', x: 0, made: 1, ...over }];

test('the days of Ramadan by the Umm al-Qura calendar', () => {
  const firsts = { 1446: ['2025-03-01', '2025-03-29'], 1447: ['2026-02-18', '2026-03-19'], 1448: [FIRST, LAST], 1449: ['2028-01-28', '2028-02-25'], 1451: ['2030-01-05', '2030-02-03'], 1452: ['2030-12-26', '2031-01-23'] };
  for (const [year, [from, to]] of Object.entries(firsts)) {
    for (const on of [add(from, -20), from, add(from, 11), to]) assert.deepEqual(nextFast(on), { year: +year, from, to }, `${year} from ${on}`);
    assert.equal(nextFast(add(to, 1)).year, +year + 1);
    assert.deepEqual([fastDay(add(from, -1)), fastDay(from), fastDay(to), fastDay(add(to, 1))], [0, 1, diff(from, to) + 1, 0]);
  }
  assert.deepEqual(hijriOf('2027-02-10'), { y: 1448, m: 9, d: 3 }); assert.match(hijri('2027-02-10'), /^3\u00a0رمضان$/);
  // Thirty years of it: always 29 or 30 days, and never a day that is missing between two.
  let at = '2026-01-01';
  for (let i = 0; i < 30; i++) { const f = nextFast(at); const n = diff(f.from, f.to) + 1; assert.ok(n === 29 || n === 30, `${f.year}: ${n}`); assert.ok(diff(at, f.from) < 356); at = add(f.to, 1); }
});

test('the hours of a day of Ramadan follow its prayers', () => {
  const day = '2027-02-20'; const at = Object.fromEntries(prayers('makkah', day)); const next = Object.fromEntries(prayers('makkah', add(day, 1)));
  const p = (fast) => M.cleanPrefs({ ...M.PREFS, fast, city: 'makkah' });
  assert.deepEqual(hoursOn(p('night'), day), [at['العشاء'] + 90, 1440 + next['الفجر'] - 45]);
  assert.deepEqual(hoursOn(p('dawn'), day), [at['الفجر'] + 30, 1410]); assert.deepEqual(hoursOn(p('asr'), day), [at['العصر'] + 30, 1410]);
  for (const fast of ['', 'same']) assert.deepEqual(hoursOn(p(fast), day), [1020, 1410]);
  for (const fast of FASTS) for (const d of [add(FIRST, -1), add(LAST, 1), '2027-01-10']) assert.deepEqual(hoursOn(p(fast), d), [1020, 1410], 'outside it the day is the usual one');
  assert.equal(at['العشاء'] - at['المغرب'], 120, 'the night prayer comes two hours after sunset');
  // Without a city the page goes by Riyadh, and only in Ramadan, and only for whoever asked for other hours.
  const none = { ...p('night'), city: '' }; assert.equal(byRiyadh(none), true); assert.equal(cityOn(none, day), 'riyadh'); assert.equal(cityOn(none, '2027-01-10'), ''); assert.equal(cityOn({ ...none, fast: 'same' }, day), '');
  assert.deepEqual(hoursOn(none, day), hoursOn({ ...none, city: 'riyadh' }, day)); assert.equal(prefsOn(p('same'), day).dayStart, 1020); assert.equal(turns(p('same')), false);
  // A night can be as long as a student likes to sleep late: the day's end is never before its beginning.
  for (const fast of ['dawn', 'asr', 'night']) for (const dayEnd of [1, 600, 1410, 1680]) { const [from, to] = hoursOn({ ...p(fast), dayEnd }, day); assert.ok(to - from >= 60, `${fast} ${dayEnd}`); }
});

test('nothing stands on the iftar, the night prayers or the meal before dawn', () => {
  const day = '2027-02-20'; const at = Object.fromEntries(prayers('riyadh', day)); const walls = prayerWalls('riyadh', day);
  assert.ok(walls.some(([a, b]) => a === at['المغرب'] - 15 && b === at['المغرب'] + 45)); assert.ok(walls.some(([a, b]) => a === at['العشاء'] && b === at['العشاء'] + 90)); assert.ok(walls.some(([a, b]) => a === at['الفجر'] - 45 && b === at['الفجر'] + 30));
  const dawn = prayers('riyadh', add(day, 1))[0][1] + 1440; assert.ok(walls.some(([a, b]) => a === dawn - 45 && b === dawn + 30));
  // The last night before Ramadan has its meal, and the last one of it has none.
  const before = prayers('riyadh', FIRST)[0][1] + 1440; assert.ok(prayerWalls('riyadh', add(FIRST, -1)).some(([a]) => a === before - 45));
  const after = prayers('riyadh', add(LAST, 1))[0][1] + 1440; assert.ok(prayerWalls('riyadh', LAST).some(([a]) => a === after));
  assert.deepEqual(callsOn('riyadh', day).map((x) => x[0]), ['الفجر', 'الظهر', 'العصر', 'الفطور والمغرب', 'العشاء والتراويح']); assert.equal(callsOn('riyadh', '2027-01-10')[3][0], 'المغرب');
  // Stations of a night, from after the long prayer until the meal.
  for (const fast of ['night', 'dawn', 'asr']) for (const d of range(FIRST, 29)) {
    const b = book({ fast, city: 'jeddah', pause: 10 }, [subject('s')]); const tasks = [60, 45, 30].map((mins, i) => ({ id: `t${i}`, mins, at: null }));
    const [from, to] = hoursOn(b.prefs, d); const plan = A.timeline(tasks, prefsOn(b.prefs, d), null, A.wallsOn(b, d));
    for (const { t, at: m } of plan) { assert.ok(m !== null && m >= from && m + t.mins <= Math.max(1440, to), `${d} ${fast}: ${hourWords(m)}`); for (const [a, z] of A.wallsOn(b, d)) assert.ok(m + t.mins <= a || m >= z, `${d} ${fast}: ${hourWords(m)} on ${hourWords(a)}`); }
  }
});

test('a night of Ramadan belongs to its day until dawn', () => {
  const p = M.cleanPrefs({ ...M.PREFS, fast: 'night', city: 'riyadh' }); const at = (d, h, m = 0) => new Date(`${d}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`);
  const dawn = prayers('riyadh', '2027-02-11')[0][1]; assert.equal(newDayOn(p, '2027-02-11'), dawn); assert.ok(dawn > 300);
  assert.deepEqual(nowFor(p, at('2027-02-11', 4, 40)), { today: '2027-02-10', minute: 1720 }); assert.equal(nowFor(p, at('2027-02-11', 5, 30)).today, '2027-02-11');
  assert.equal(nowFor(p, at(FIRST, 4, 30)).today, FIRST, 'the day before it was a usual one'); assert.equal(nowFor(p, at(add(LAST, 1), 4, 30)).today, LAST); assert.equal(nowFor(p, at(add(LAST, 2), 4, 30)).today, add(LAST, 2));
  for (const fast of ['', 'dawn', 'asr', 'same']) assert.equal(nowFor({ ...p, fast }, at('2027-02-11', 4, 40)).today, '2027-02-11');
  assert.equal(newDayOn({ ...p, newDay: 360 }, '2027-02-11'), 360, 'whoever has a later one keeps it');
  // The timer and the widget go by the same.
  const b = { ...M.emptyBook(), prefs: p }; const t = newTimer(b, 'focus', +at('2027-02-11', 4, 10), { length: 25 });
  assert.equal(dayNow(p, null, +at('2027-02-11', 4, 40)).today, '2027-02-10'); assert.equal(sessionOf(t, +at('2027-02-11', 4, 36), { prefs: p }).date, '2027-02-10');
  assert.equal(feedOf(b, '2027-02-10').newDay, dawn); assert.equal(feedOf(b, '2027-01-10').newDay, 240);
  assert.equal(M.leftOn(b, '2027-02-10', 1380), hoursOn(p, '2027-02-10')[1] - 1380);
});

test('a day of Ramadan has the time the student gave it', () => {
  const at = (b, d) => capacityOf(d, M.plannerPrefs(b));
  const b = withPrefs({ fast: 'night', fastCap: 75, off: [5] });
  for (const d of range(add(FIRST, -9), 50)) assert.equal(at(b, d), dow(d) === 5 ? 0 : fastDay(d) ? 75 : M.PREFS.cap[dow(d)], d);
  for (const prefs of [{ fast: '' }, { fast: '', fastCap: 75 }, { fast: 'same' }]) assert.equal(M.plannerPrefs(withPrefs(prefs)).fast, null);
  assert.equal(at(withPrefs({ fast: 'same', fastCap: 60 }), FIRST), 60); assert.equal(at(withPrefs({ fast: 'dawn' }), FIRST), M.PREFS.cap[dow(FIRST)]);
  assert.equal(lessOf({ cap: [180, 180, 180, 180, 120, 120, 180], off: [] }), 120); assert.equal(lessOf({ cap: [60, 60, 60, 60, 60, 60, 60], off: [] }), 45); assert.equal(lessOf({ cap: [0, 0, 0, 0, 0, 0, 0], off: [] }), 30);
  // Classes take their part of the hours in which the student would study.
  const c = { id: 'c', name: 'x', days: [1], from: 960, to: 1380, x: 0 }; const busy = M.withChanges(withPrefs({ fast: 'asr', fastCap: 180 }), [['classes', M.cleanRecord('classes', 'c', c)]]);
  const monday = range(FIRST, 7).find((d) => dow(d) === 1); assert.ok(at(busy, monday) < 60); assert.equal(at(busy, add(monday, 1)), 180);
  assert.equal(at({ ...busy, prefs: { ...busy.prefs, fast: 'night' } }, monday), 180, 'a night has none');
  // A wrong one is none.
  assert.deepEqual([M.cleanPrefs({ fast: 'noon' }).fast, M.cleanPrefs({ fast: 'asr', fastCap: 9999 }).fastCap, M.cleanPrefs({ fastCap: -4 }).fastCap], ['', 720, 0]);
});

test('lectures for an exam after Ramadan are lighter in it', () => {
  const list = [subject('a', { exam: '2027-03-20' }), subject('b', { exam: '2027-03-25' }), lecs('a', 24, 60), lecs('b', 24, 60)];
  const load = (b) => { const r = A.replan(b, '2027-02-01', 1000); assert.equal(r.plan.unplaced.length, 0); const by = {}; for (const t of r.plan.items) by[t.date] = (by[t.date] || 0) + t.mins; return by; };
  const usual = load(book({}, ...list)); const less = load(book({ fast: 'night', fastCap: 60 }, ...list)); const sum = (by) => Object.entries(by).reduce((m, [d, n]) => m + (fastDay(d) ? n : 0), 0);
  assert.ok(sum(less) < sum(usual), `${sum(less)} of ${sum(usual)}`); for (const [d, n] of Object.entries(less)) assert.ok(n <= (fastDay(d) ? 60 : 180) * 1.05, `${d} ${n}`);
});

test('lectures without an exam go on through Ramadan, in shorter sittings where they must', () => {
  const today = '2027-02-06';
  const days = (prefs, mins = 90) => { const r = A.replan(book(prefs, subject('a'), lecs('a', 12, mins)), today, 1000); const by = new Map(); for (const t of r.plan.items) by.set(t.date, [...(by.get(t.date) || []), t]); return { r, by }; };
  for (const fastCap of [60, 90, 120]) {
    const { r, by } = days({ fast: 'night', fastCap }); const last = [...by.keys()].sort().pop();
    assert.ok(diff(today, last) < 29, `${fastCap}: the last one is on ${last}`); assert.equal([...by.keys()].filter((d) => fastDay(d)).length > 8, true);
    for (const [d, list] of by) if (fastDay(d)) { const sum = list.reduce((m, t) => m + t.mins, 0); assert.ok(sum <= fastCap, `${fastCap}: ${d} has ${sum}`); }
    // Every lecture whole, and in its order.
    const whole = new Map(); for (const t of r.plan.items) whole.set(t.lec, (whole.get(t.lec) || 0) + t.mins); assert.deepEqual([...new Set(whole.values())], [90]); assert.equal(whole.size, 12);
    assert.equal(new Set(r.plan.items.map((t) => t.id)).size, r.plan.items.length);
    const firsts = [...new Set(r.plan.items.map((t) => t.n))]; assert.deepEqual(firsts, [...firsts].sort((x, y) => x - y));
  }
  // What was cut for it stays as it is when the plan is made again, and nothing changes for whoever has said nothing.
  const b = book({ fast: 'night', fastCap: 60 }, subject('a'), lecs('a', 12, 90)); const one = A.replan(b, today, 1000).book; const two = A.replan(one, today, 1000); assert.equal(two.changes.filter(([, x]) => x.kind === 'lec').length, 0);
  assert.deepEqual(days({}).r.plan.items, days({ fastCap: 60 }).r.plan.items); assert.deepEqual(days({}).r.plan.items, days({ fast: 'same' }).r.plan.items);
});

test('a week of lectures in Ramadan fits into its shorter days', () => {
  const today = '2027-02-14'; const by = '2027-02-20';
  const b = book({ fast: 'asr', fastCap: 60 }, subject('a', { by }), subject('b', { by }), lecs('a', 2, 90), lecs('b', 1, 90)); const r = A.replan(b, today, 600);
  assert.ok(r.plan.items.every((t) => t.date <= by), JSON.stringify(r.plan.items.map((t) => [t.date, t.mins]))); const load = {}; for (const t of r.plan.items) load[t.date] = (load[t.date] || 0) + t.mins; for (const n of Object.values(load)) assert.ok(n <= 63);
});

test('closed for study in Ramadan: lectures without an exam wait, and come back after it', () => {
  const classes = [0, 1, 2, 3, 4, 5, 6].map((d) => ['classes', { id: `c${d}`, name: 'x', days: [d], from: 330, to: 1435, x: 0 }]);
  const b = book({ fast: 'dawn', fastCap: 120, dayStart: 1020, dayEnd: 1410 }, subject('a'), lecs('a', 3, 45)); const shut = M.withChanges(b, classes.map(([k, r]) => [k, M.cleanRecord(k, r.id, r)]));
  const p = { ...M.plannerPrefs(shut), cap: [...M.PREFS.cap] }; assert.ok(p.fast.every((c) => c === 0));
  const plan = makePlan({ ...M.plannerInput(shut, FIRST, 600), prefs: p, left: 500 }); assert.ok(plan.items.every((t) => t.date > LAST), JSON.stringify(plan.items.map((t) => t.date)));
});

test('a way out of a squeeze in Ramadan gives its days more time too', () => {
  const today = '2027-02-12'; const list = [subject('a', { exam: '2027-02-22' }), lecs('a', 20, 50)]; const b = book({ fast: 'night', fastCap: 60 }, ...list);
  const { now, list: ways } = A.rescues(b, today, 600); assert.equal(state(now.plan.peak), 'crunch'); const time = ways.find((w) => w.id === 'time'); assert.ok(time.enough); assert.ok(time.prefs.fastCap > 60); assert.equal(state(time.res.plan.peak) === 'crunch', false);
  const usual = A.rescues(book({ cap: [60, 60, 60, 60, 60, 60, 60] }, ...list), today, 600).list.find((w) => w.id === 'time'); assert.equal('fastCap' in usual.prefs, false);
});

test('more time in Ramadan lets what was waiting move up', () => {
  const today = '2027-02-10'; const b = A.replan(book({ fast: 'night', fastCap: 45 }, subject('a', { rate: 6 }), lecs('a', 20, 40)), today, 700).book; const was = M.lastDay(b);
  const more = A.replan(b, today, 700, { prefs: { fastCap: 150 } }); assert.ok(M.lastDay(more.book) < was, `${M.lastDay(more.book)} ${was}`);
});

test('the calendar file rings before the first station of a day of Ramadan', () => {
  const day = '2027-02-16'; const b = book({ fast: 'night', city: 'riyadh' }, ['tasks', { id: 'x', kind: 'own', title: 'قراءة', mins: 30, date: day, at: null, subj: '', done: 0, x: 0 }], ['tasks', { id: 'y', kind: 'own', title: 'حل', mins: 30, date: '2027-03-20', at: null, subj: '', done: 0, x: 0 }]);
  const [from] = hoursOn(b.prefs, day); const ics = A.calendarFile(b, '2027-02-10', false).replace(/\r\n /g, ''); assert.ok(ics.includes(`TRIGGER:PT${from - 10}M`)); assert.ok(ics.includes('TRIGGER:PT1010M'));
  const timed = A.calendarFile(b, '2027-02-10', true).replace(/\r\n /g, ''); const m = /DTSTART:20270216T(\d\d)(\d\d)00/.exec(timed); assert.ok(m, timed); assert.equal(+m[1] * 60 + +m[2], from);
});

test('the holidays ahead', () => {
  assert.deepEqual(feasts('2027-01-02'), [['يوم التأسيس', '2027-02-22', '2027-02-22'], ['عيد الفطر', '2027-03-09', '2027-03-12'], ['عيد الأضحى', '2027-05-15', '2027-05-19']]);
  assert.deepEqual(feasts('2027-05-17')[0], ['عيد الأضحى', '2027-05-17', '2027-05-19'], 'of one that is on, the days that are left'); assert.equal(feasts('2027-05-20').length, 1);
  assert.deepEqual(feasts('2026-12-31', 60).map((x) => x[0]), ['يوم التأسيس']); for (let i = 0; i < 800; i++) { const d = fromNum(num('2026-06-01') + i); const list = feasts(d); assert.ok(list.every(([, a, b]) => a >= d && b >= a && diff(d, a) <= 150)); assert.equal(new Set(list.map((x) => x.join())).size, list.length); }
  assert.deepEqual(runs(['2027-03-10', '2027-03-09', '2027-03-11', '2027-02-22', '2027-03-10']), [['2027-02-22', '2027-02-22'], ['2027-03-09', '2027-03-11']]); assert.deepEqual(runs([]), []);
  assert.equal(DAYS[dow('2027-03-09')], 'الثلاثاء');
});
