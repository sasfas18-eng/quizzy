// «كيف هي معك؟»: how well a lecture is known, and when it comes back. node --test test/level.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../js/model.js';
import * as A from '../js/actions.js';
import { add } from '../js/dates.js';
import { makePlan } from '../js/planner.js';

const T = '2027-01-10'; const NOW = 600; // a Sunday
const flat = { cap: Array(7).fill(180), off: [], except: [], examDay: 0.5, spaced: true };
const days = (p, lec) => p.reviews.filter((r) => r.refs.some((x) => x.lec === lec)).map((r) => r.date).sort();
const put = (book, changes) => M.withChanges(book, changes.map(([k, r]) => [k, M.cleanRecord(k, r.id, r)]));
// Six lectures of one subject, the first three studied today.
function book({ exam = '', done = 3, prefs = {} } = {}) {
  let b = M.emptyBook(); b.prefs = M.cleanPrefs({ ...b.prefs, ...prefs });
  const d = { ...A.blankDraft(0), name: 'التشريح', ...(exam ? { how: 'exam', exam } : { how: 'free', rate: 2 }), count: 6, mins: 50 };
  b = A.replan(b, T, NOW, { also: A.draftChanges(b, d, T, 1) }).book;
  for (const l of M.lecturesOf(b, M.subjectsOf(b)[0].id).slice(0, done)) b = put(b, A.toggleLecture(b, l, T, 2));
  return b;
}
const first = (b) => M.lecturesOf(b, M.subjectsOf(b)[0].id)[0];

test('a hard lecture comes back after a day, three and seven; one that is known, after a week', () => {
  const of = (level, said = T) => makePlan({ today: T, subjects: [{ id: 'A', exam: add(T, 30), buffer: 1, final: 0 }], units: [], prefs: flat, learned: [{ lec: 'L', subj: 'A', date: T, mins: 50, level, said }] });
  assert.deepEqual(days(of(0), 'L'), [add(T, 2), add(T, 7)]); assert.deepEqual(days(of(2), 'L'), [add(T, 2), add(T, 7)]);
  assert.deepEqual(days(of(1), 'L'), [add(T, 1), add(T, 3), add(T, 7)]); assert.deepEqual(days(of(3), 'L'), [add(T, 7)]);
});
test('a lecture studied long ago and called hard today comes back from today', () => {
  const p = makePlan({ today: T, subjects: [], free: [{ id: 'A', rate: 2, by: '' }], units: [], prefs: flat, learned: [{ lec: 'L', subj: 'A', date: add(T, -40), mins: 50, level: 1, said: T }] });
  assert.deepEqual(days(p, 'L'), [add(T, 1), add(T, 3), add(T, 7)]);
  const q = makePlan({ today: T, subjects: [], free: [{ id: 'A', rate: 2, by: '' }], units: [], prefs: flat, learned: [{ lec: 'L', subj: 'A', date: add(T, -40), mins: 50 }] });
  assert.deepEqual(days(q, 'L'), [], 'without a word it does not');
});
test('the hard ones are given their place before the others', () => {
  const learned = Array.from({ length: 12 }, (_, i) => ({ lec: `L${i}`, subj: 'A', date: T, mins: 75, level: i === 11 ? 1 : 0, said: T })); const tight = { ...flat, cap: Array(7).fill(25) };
  const p = makePlan({ today: T, subjects: [{ id: 'A', exam: add(T, 20), buffer: 1, final: 0 }], units: [], prefs: tight, learned });
  assert.ok(days(p, 'L11').length === 3 && days(p, 'L11')[0] === add(T, 1), days(p, 'L11').join());
});

test('a word on a lecture lays its reviews anew and moves no lecture', () => {
  let b = book({ exam: add(T, 20) }); const l = first(b); const before = M.tasksOf(b).filter((t) => t.kind === 'lec').map((t) => `${t.id} ${t.date} ${t.mins}`).join();
  const r = A.rate(b, l.parts[0], 1, T, NOW); assert.equal(r.next, add(T, 1)); assert.ok(r.changes.every(([, x]) => x.kind === 'rev' || (x.lec || x.id) === l.key));
  b = put(b, r.changes); assert.equal(first(b).level, 1); assert.equal(first(b).said, T); assert.equal(M.tasksOf(b).filter((t) => t.kind === 'lec').map((t) => `${t.id} ${t.date} ${t.mins}`).join(), before);
  assert.deepEqual(M.tasksOf(b).filter((t) => t.kind === 'rev' && t.refs.some((x) => x.lec === l.key)).map((t) => t.date).sort(), [add(T, 1), add(T, 3), add(T, 7)]);
  const s = A.rate(b, first(b).parts[0], 3, T, NOW); b = put(b, s.changes); assert.equal(first(b).level, 3); assert.equal(s.next, add(T, 7));
  const gone = A.rate(b, first(b).parts[0], 0, T, NOW); b = put(b, gone.changes); assert.equal(first(b).level, 0); assert.equal(gone.next, add(T, 2)); assert.ok(!('lv' in first(b).parts[0]));
});
test('a review that was done is not asked for again, until the lecture is called hard once more', () => {
  let b = book(); b = put(b, A.rate(b, first(b).parts[0], 1, T, NOW).changes); const key = first(b).key;
  const coming = (day) => M.tasksOf(put(b, A.replan(b, day, NOW).changes)).filter((t) => t.kind === 'rev' && !t.done && t.refs.some((x) => x.lec === key)).map((t) => t.date).sort();
  const rev = M.tasksOf(b).find((t) => t.kind === 'rev' && t.date === add(T, 1) && t.refs.some((x) => x.lec === key)); b = put(b, A.toggleTask(b, rev.id, add(T, 1), 3)); b = put(b, A.replan(b, add(T, 1), NOW).changes);
  assert.deepEqual(coming(add(T, 1)), [add(T, 3), add(T, 7)]);
  b = put(b, A.rate(b, first(b).parts[0], 1, add(T, 1), NOW).changes); assert.deepEqual(coming(add(T, 1)), [add(T, 2), add(T, 4), add(T, 8)], 'from the day it was said again');
});
test('with short reviews turned off, a word is only kept', () => {
  const b = book({ prefs: { spaced: false } }); const r = A.rate(b, first(b).parts[0], 1, T, NOW); assert.equal(r.next, ''); assert.equal(r.changes.length, 1); assert.equal(A.rateWords(1, '', T), 'سجّلتها صعبة عليك');
});
test('the question is about the lecture that is now whole', () => {
  let b = book({ done: 0, prefs: { split: 25, cap: Array(7).fill(30) } }); const l = first(b); assert.ok(l.parts.length > 1, 'it is in parts'); assert.equal(A.aboutLecture(b, l.parts[0]), null, 'not while others are open');
  b = put(b, A.toggleTask(b, l.parts[0].id, T, 2)); const rest = first(b).parts.filter((t) => !t.done); for (const t of rest.slice(1)) b = put(b, A.toggleTask(b, t.id, T, 2)); assert.equal(A.aboutLecture(b, rest[0]).lec, l.key);
  b = book(); const rev = (refs) => A.aboutLecture(b, { kind: 'rev', id: 'r', refs }); assert.equal(rev([{ lec: first(b).key, stage: 0 }]).lec, first(b).key); assert.equal(rev([{ lec: first(b).key, stage: 0 }, { lec: 'x', stage: 0 }]), null, 'a review of several asks nothing'); assert.equal(A.aboutLecture(b, { kind: 'own', id: 'o' }), null);
  const r = A.rate(b, first(b).parts[0], 2, T, NOW); assert.equal(r.changes.filter(([, x]) => x.kind === 'lec').length, first(b).parts.length);
});
test('the word reads back as it was written, and nothing odd gets in', () => {
  const rec = (o) => M.cleanRecord('tasks', 'a', { id: 'a', kind: 'lec', subj: 's', date: T, mins: 30, n: 0, done: 1, doneOn: T, ...o });
  assert.deepEqual([rec({ lv: 1, lvOn: T }).lv, rec({ lv: 1, lvOn: T }).lvOn], [1, T]); assert.ok(!('lv' in rec({ lv: 0 })) && !('lv' in rec({ lv: 'x' })));
  assert.equal(rec({ lv: 9 }).lv, 3); assert.equal(rec({ lv: 2, lvOn: 'x' }).lvOn, T, 'without a day, the day it was done'); assert.equal(M.cleanPrefs({ hush: 99 }).hush, M.HUSH);
});
