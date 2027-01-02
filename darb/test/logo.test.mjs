import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as M from '../js/model.js';
import { add } from '../js/dates.js';
import { FRONDS, ROAD } from '../js/logo.js';

const T = '2027-01-06'; // a Wednesday; its week runs from the 3rd to the 9th
const at = (date, h = 18) => Date.parse(`${date}T${String(h).padStart(2, '0')}:00:00Z`);
const put = (book, changes) => M.withChanges(book, changes.map(([k, r]) => [k, M.cleanRecord(k, r.id, { u: 1, ...r })]));
const own = (id, date, done = false) => ['tasks', { id, kind: 'own', title: id, mins: 30, date, ...(done ? { done: at(date), doneOn: date } : {}) }];
const lit = (book, today = T) => M.weekDone(book, today)?.map(Number).join('');

test('seven fronds and a road, all on their field, the left ones a mirror of the right', () => {
  assert.equal(FRONDS.length, 7); const points = (d) => [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => [+m[1], +m[2]]);
  for (const d of [...FRONDS, ROAD]) assert.ok(points(d).every(([x, y]) => x >= 0 && x <= 100 && y >= 0 && y <= 100));
  for (let i = 0; i < 3; i++) { const a = points(FRONDS[i]); const b = points(FRONDS[6 - i]); assert.ok(a.every(([x, y], k) => Math.abs(100 - x - b[k][0]) < 0.06 && y === b[k][1])); }
  const top = FRONDS.map((d) => Math.max(...points(d).map((q) => q[0]))); assert.ok(top[0] > 85 && top[6] < 52, 'Sunday is on the right');
});

test('the opening of the page draws the same logo', () => {
  const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  for (const d of [ROAD, ...FRONDS.slice(0, 4)]) assert.ok(page.includes(`d="${d}"`)); assert.equal(page.match(/class="frond on"/g).length, 7);
});

test('a frond for each finished day of the week', () => {
  assert.equal(M.weekDone(M.emptyBook(), T), null, 'nothing to say about an empty book: the logo is lit whole');
  const sunday = add(T, -3); const b = put(M.emptyBook(), [own('أ', sunday, true), own('ب', add(sunday, 1)), own('ت', add(sunday, 1), true), own('ث', T, true), own('ج', add(T, 1), true), own('ح', add(T, 2))]);
  assert.equal(lit(b), '1001100', 'Monday has one left, Tuesday had nothing at all, Thursday is done ahead of its day');
  assert.equal(lit(put(b, [own('ب', add(sunday, 1), true)])), '1101100'); assert.equal(lit(put(b, [own('خ', T)])), '1000100', 'a new task for today puts its frond out again');
  const studied = put(b, [['sessions', { id: 's', subj: '', date: add(sunday, 2), at: at(add(sunday, 2)), mins: 25, tree: 1 }]]); assert.equal(lit(studied), '1011100', 'a day of study without a task counts');
  assert.equal(lit(b, add(sunday, 7)), '0000000', 'a new week begins with all of them to win');
});

test('a day of rest is lit once it has come, if nothing stands on it', () => {
  const b = put(M.emptyBook(), [own('أ', add(T, -3), true)]); const rest = { ...b, prefs: { ...b.prefs, off: [2, 5] } }; // Tuesday and Friday
  assert.equal(lit(rest), '1010000'); assert.equal(lit(rest, add(T, 2)), '1010010'); assert.equal(lit(put(rest, [own('ب', add(T, -1))])), '1000000');
});
