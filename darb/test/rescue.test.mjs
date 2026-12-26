// When no schedule is light enough: the ways out, each tried on the real plan.
import test from 'node:test';
import assert from 'node:assert/strict';
import { add } from '../js/dates.js';
import * as M from '../js/model.js';
import * as A from '../js/actions.js';
import { state } from '../js/planner.js';

const TODAY = '2026-12-26';
const withSubjects = (list, prefs = {}, more = []) => {
  const empty = { ...M.emptyBook(), prefs: M.cleanPrefs(prefs) };
  const also = list.flatMap((d, i) => A.draftChanges(empty, { ...A.blankDraft(i), key: `k${i}`, ...d }, TODAY));
  return A.replan(empty, TODAY, 600, { also: [...also, ...more] }).book;
};
const fits = (r) => !r.plan.unplaced.length && state(r.plan.peak) !== 'crunch';

test('a plan that fits needs no rescue', () => {
  const book = withSubjects([{ name: 'التشريح', exam: add(TODAY, 12), count: 8 }]);
  assert.deepEqual(A.rescues(book, TODAY, 600).list, []);
});

test('each way out is tried for real, and the smallest step that is enough is offered', () => {
  const book = withSubjects([{ name: 'التشريح', exam: add(TODAY, 6), count: 20 }, { name: 'الأدوية', exam: add(TODAY, 9), count: 16 }], { off: [5] });
  const { now, list } = A.rescues(book, TODAY, 600);
  assert.ok(!fits(now), 'the days really are too short');
  assert.ok(list.length >= 3, list.map((x) => x.title).join(' / '));
  assert.ok(list[0].enough);
  for (const x of list) {
    assert.equal(x.enough, fits(x.res), x.title);
    assert.ok(x.res.plan.peak < now.plan.peak, `${x.title} helps`);
    // What the student sees is what they get.
    const taken = M.withChanges({ ...book, prefs: M.cleanPrefs({ ...book.prefs, ...x.prefs }) }, x.res.changes.map(([k, r]) => [k, M.cleanRecord(k, r.id, r)]));
    const again = A.replan(taken, TODAY, 600);
    assert.ok(Math.abs(again.plan.peak - x.res.plan.peak) < 0.02, `${x.title}: ${again.plan.peak} against ${x.res.plan.peak}`);
    assert.equal(again.changes.length, 0, `${x.title} is settled once taken`);
  }
  const time = list.find((x) => x.id === 'time');
  const less = A.replan(book, TODAY, 600, { prefs: { cap: time.prefs.cap.map((c) => c - 30) } });
  assert.ok(!time.enough || !fits(less), 'half an hour less would not be enough');
});

test('a rest day given up can be enough, by weekday or by date', () => {
  const lec = { name: 'التشريح', exam: add(TODAY, 4), count: 14 };
  const weekday = A.rescues(withSubjects([lec], { off: [1] }), TODAY, 600).list.find((x) => x.id === 'day');
  assert.match(weekday.title, /ذاكر يوم الاثنين/);
  assert.deepEqual(weekday.prefs.off, []);
  const date = A.rescues(withSubjects([lec], {}, [['skips', { id: add(TODAY, 2), x: 0 }]]), TODAY, 600).list.find((x) => x.id === 'day');
  assert.match(date.title, /افتح الاثنين/);
  assert.ok(date.res.changes.some(([k, r]) => k === 'skips' && r.x));
});

test('no open day before the exam: opening one is offered first', () => {
  const all = [0, 1, 2, 3, 4, 5, 6].map((k) => ['skips', { id: add(TODAY, k), x: 0 }]);
  const book = withSubjects([{ name: 'التشريح', exam: add(TODAY, 3), count: 3 }], {}, all);
  const { now, list } = A.rescues(book, TODAY, 600);
  assert.ok(now.plan.unplaced.length > 0);
  assert.equal(list[0].id, 'day');
  assert.equal(list[0].res.plan.unplaced.length, 0);
});

test('shorter lectures join their parts again and leave studied ones alone', () => {
  const book = withSubjects([{ name: 'التشريح', exam: add(TODAY, 9), count: 4, mins: 200 }]);
  const parts = M.tasksOf(book).filter((t) => t.kind === 'lec');
  assert.ok(parts.length > 4, 'long lectures are cut');
  const done = parts.find((t) => t.n === 0);
  const some = M.withChanges(book, [['tasks', { ...done, done: 1, doneOn: TODAY }]]);
  const out = A.shorten(some, 60);
  assert.ok(out.every(([, r]) => r.n !== 0), 'a lecture already begun keeps its length');
  const after = M.withChanges(some, out);
  for (const n of [1, 2, 3]) assert.deepEqual(M.tasksOf(after).filter((t) => t.kind === 'lec' && t.n === n).map((t) => t.mins), [60]);
});

test('a hopeless week still gets an honest answer, quickly', () => {
  const book = withSubjects([1, 2, 3, 4, 5, 6].map((k) => ({ name: `مادة ${k}`, exam: add(TODAY, 2 + k), count: 40 })), { off: [5] });
  const t0 = performance.now();
  const { list } = A.rescues(book, TODAY, 600);
  const ms = performance.now() - t0;
  assert.ok(list.length > 0 && list.every((x) => !x.enough));
  assert.ok(ms < 2500, `${Math.round(ms)} ms`);
  console.log(`# hopeless week: ${Math.round(ms)} ms, ${list.map((x) => `${x.title} → ${x.res.plan.peak.toFixed(2)}`).join(' | ')}`);
});

test('a day filled by the student’s own tasks is not blamed on the lectures', () => {
  const own = [1, 2, 3].map((k) => ['tasks', { id: `o${k}`, kind: 'own', title: 'شغل', subj: '', date: add(TODAY, 2), mins: 120, done: 0 }]);
  const book = withSubjects([{ name: 'التشريح', exam: add(TODAY, 12), count: 4 }], {}, own);
  const { news } = A.outlook(book, TODAY, 600);
  assert.equal(news.id, 'tight');
  assert.match(news.text, /مهامك/);
  assert.equal(news.act[0], 'adjust');
});
