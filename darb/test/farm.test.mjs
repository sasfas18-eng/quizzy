import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import * as M from '../js/model.js';
import { add, diff, plainSpaces } from '../js/dates.js';
import { CLUMPS, CROPS, DENSER, EDGE, K, OWN, PLOT, SIN, edgeSpot, farmOn, groveSpot, layOut, plots, sayDay, sow, spanOf } from '../js/fields.js';
import { growAt, lightAt } from '../js/light.js';
import { TREE_SHEETS, moonAge } from '../js/land.js';
import { FOOT, ROOM, SHEETS } from '../js/sprites.js';
import { sunTimes } from '../js/prayers.js';
import { TREES } from '../js/art.js';

const WOOD = DENSER.reduce((a, b) => a + b); const T = '2027-01-03'; const at = (date, h = 18) => Date.parse(`${date}T${String(h).padStart(2, '0')}:00:00Z`);
const put = (book, changes) => M.withChanges(book, changes.map(([k, r]) => [k, M.cleanRecord(k, r.id, { u: 1, ...r })]));
const subject = (id, tone, more = {}) => ['subjects', { id, name: id, tone, made: at(add(T, -20)) + tone, ...more }];
const lecs = (subj, from, n, done) => Array.from({ length: n }, (_, i) => ['tasks', { id: `${subj}-${i}`, subj, kind: 'lec', n: i + 1, title: `م${i + 1}`, mins: 45, date: add(from, i), ...(i < done ? { done: at(add(from, i)), doneOn: add(from, i) } : {}) }]);
const sit = (id, subj, date, more = {}) => ['sessions', { id, subj, date, at: at(date), mins: 25, tree: 1, ...more }];

test('a plot for the house, for the own tasks and for each subject, in the order they were made', () => {
  const empty = plots(M.emptyBook()); assert.deepEqual(empty.map((p) => p.kind), ['house', 'own', 'empty']);
  const b = put(M.emptyBook(), [subject('ب', 3), subject('أ', 1)]); const list = plots(b);
  assert.deepEqual(list.map((p) => p.id), ['house', 'own', 'أ', 'ب', 'empty']); assert.equal(list[2].crop, CROPS[1][0]); assert.equal(list[1].crop, OWN[0]);
  const gone = put(b, [subject('أ', 1, { x: 1 })]); assert.deepEqual(plots(gone).map((p) => p.id), ['house', 'own', 'ب', 'empty']);
});

test('what is finished blooms, and only from its own day on', () => {
  const b = put(M.emptyBook(), [subject('ك', 1, { exam: add(T, 9) }), ...lecs('ك', add(T, -4), 10, 4), sit('s1', 'ك', add(T, -2)), sit('s2', 'ك', T, { part: 1, mins: 12 })]); const cell = (on) => farmOn(b, on, T).cells.find((c) => c.id === 'ك');
  assert.deepEqual([add(T, -5), add(T, -4), add(T, -2), T].map((d) => cell(d).done), [0, 1, 3, 4]); assert.equal(cell(T).total, 10);
  assert.deepEqual([add(T, -3), add(T, -2), T].map((d) => cell(d).trees.length), [0, 1, 2]); assert.deepEqual(cell(T).trees.map((t) => t.age < 2), [true, false], 'a session that was stopped early leaves a small tree');
  assert.equal(cell(T).wet, true); assert.equal(cell(add(T, -3)).wet, true, 'a lecture was finished that day'); assert.equal(cell(T).ready, false);
  assert.equal(farmOn(b, T, T).trees, 1); assert.equal(plainSpaces(sayDay(farmOn(b, T, T), b, T)), 'زرعت شجرة وأزهرت 4 محاضرات');
});

test('of the days to come it shows what the plan brings', () => {
  const b = put(M.emptyBook(), [subject('ك', 1, { exam: add(T, 9) }), ...lecs('ك', add(T, -4), 10, 4)]); const end = farmOn(b, add(T, 9), T); const cell = end.cells.find((c) => c.id === 'ك');
  assert.equal(cell.done, 10); assert.equal(cell.ready, true); assert.ok(cell.trees.every((t) => t.later) && cell.trees.length === EDGE); assert.equal(end.trees, 12, 'six lectures of 45 minutes, in sessions of 25');
  assert.equal(sayDay(end, b, T), 'اختبار ك: كل محاضراته أزهرت'); assert.match(plainSpaces(sayDay(farmOn(b, add(T, 2), T), b, T)), /^لو مشيت على دربك: تصير \d+ شجرات وتزهر 7 محاضرات$/);
  const late = farmOn(b, add(T, 1), T).cells.find((c) => c.id === 'ك'); assert.equal(late.done, 6, 'what is late is caught up with today');
  const s = spanOf(b, T); assert.deepEqual([s.first, s.last, s.days, s.now, s.at(20)], [add(T, -20), add(T, 9), 29, 20, T]);
  assert.equal(end.cells.find((c) => c.id === 'empty').trees.length, 4, 'what finds no room beside the field stands on the land that is still free'); assert.equal(farmOn(b, T, T).cells.find((c) => c.id === 'empty').kind, 'empty');
});

test('the words of an empty farm', () => {
  const b = M.emptyBook(); const s = spanOf(b, T); assert.deepEqual([s.first, s.last, s.days], [T, T, 0]);
  assert.equal(sayDay(farmOn(b, T, T), b, T), 'الأرض تنتظر أول جلسة'); assert.equal(sayDay(farmOn(b, add(T, 3), T), b, T), 'ما عليك شي إلى هذا اليوم');
});

// A term with a bit of everything, other each time but the same for the same seed.
function term(seed) {
  let n = seed; const dice = (k) => { n = (n * 1103515245 + 12345) % 2147483648; return n % k; }; const out = []; const subs = 1 + dice(9);
  for (let i = 0; i < subs; i++) { const id = `م${i}`; const from = -dice(30); out.push(subject(id, i % 8, dice(3) ? { exam: add(T, 1 + dice(40)) } : {})); const many = 1 + dice(20); out.push(...lecs(id, add(T, from), many, Math.min(many, Math.max(0, dice(1 - from + 1))))); }
  for (let i = 0; i < dice(160); i++) { const date = add(T, -dice(40)); out.push(sit(`s${i}`, `م${dice(subs + 2)}`, date, { at: at(date, dice(24)), tree: dice(8), ...(dice(5) ? {} : { part: 1, mins: 1 + dice(20) }) })); }
  for (let i = 0; i < dice(20); i++) { const date = add(T, dice(20) - 12); const done = date < T || !dice(2); out.push(['tasks', { id: `o${i}`, kind: 'own', title: 'مهمة', subj: dice(2) ? 'م0' : '', mins: 15 + 15 * dice(8), date, ...(done ? { done: at(date), doneOn: date } : {}) }]); }
  return put(M.emptyBook(), out);
}
test('nothing ever dies, and nothing changes its place from one day to the next', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const b = term(seed); const list = plots(b); const span = spanOf(b, T); let was = null;
    for (let d = 0; d <= span.days; d++) {
      const f = farmOn(b, span.at(d), T, list); assert.deepEqual(f.cells.map((c) => c.id), list.map((p) => p.id)); assert.ok(typeof sayDay(f, b, T) === 'string');
      f.cells.forEach((c, i) => {
        assert.ok(c.trees.length <= (c.kind === 'grove' ? WOOD : EDGE)); if (c.beds) assert.equal(c.beds.length, CLUMPS);
        if (was) { const old = was.cells[i]; assert.ok(c.trees.length >= old.trees.length, `seed ${seed}, day ${d}: trees of ${c.id}`); if (c.beds) { const grown = (x) => x.beds.reduce((m, v) => m + (v === 2), 0); assert.ok(grown(c) >= grown(old), `seed ${seed}, day ${d}: beds of ${c.id}`); } old.trees.forEach((t, k) => assert.ok(c.trees[k].id === t.id && c.trees[k].kind === t.kind, `seed ${seed}, day ${d}: each tree keeps its place and its kind`)); }
      });
      const shown = f.cells.reduce((m, c) => m + c.trees.length + (c.more || 0), 0); const sessions = M.live(b.sessions).filter((s) => s.date <= f.on); assert.equal(shown - sessions.filter((s) => s.part).length, f.trees, `seed ${seed}, day ${d}: every tree stands somewhere`); was = f;
    }
  }
});

test('a year of sessions: the wood grows denser, every new tree is seen, and there is always room for a new subject', () => {
  const all = Array.from({ length: 420 }, (_, i) => sit(`s${String(i).padStart(3, '0')}`, i % 3 ? 'ك' : '', add(T, -Math.floor((419 - i) / 2)), { at: at(add(T, -Math.floor((419 - i) / 2)), 8 + (i % 2)), tree: i % 8 }));
  for (const n of [0, 16, 17, 32, 80, 81, 116, 117, 212, 213, 420]) {
    const b = put(M.emptyBook(), [subject('ك', 1, { exam: add(T, 20) }), ...all.slice(420 - n), ...lecs('ك', add(T, 1), 12, 0)]); const f = farmOn(b, T, T); const cell = (id) => f.cells.find((c) => c.id === id); const stood = f.cells.flatMap((c) => c.trees.map((t) => t.id));
    assert.equal(cell('empty').kind, 'empty'); assert.equal(new Set(stood).size, stood.length); assert.equal(stood.length + f.cells.reduce((m, c) => m + (c.more || 0), 0), n); if (n <= 16 + 4 * WOOD) assert.equal(stood.length, n, `${n}: each one is seen`);
    const then = farmOn(b, add(T, 20), T); then.cells.forEach((c, i) => f.cells[i].trees.forEach((t, k) => assert.equal(c.trees[k].id, t.id, `${n} sessions: the same place on a day to come`)));
  }
});

test('beds share the plot evenly', () => {
  for (const n of [1, 3, 7, 13, 40, 132]) { const got = sow(Array.from({ length: n }, (_, i) => (i % 2 ? 2 : 1))); const full = got.reduce((m, v) => m + (v === 2), 0); assert.ok(Math.abs(full / CLUMPS - Math.floor(n / 2) / n) < 0.03); assert.ok(got.every((v) => v)); }
  assert.ok(sow([]).every((v) => v === 0));
});

test('the farm fits its place, and no two plots lie on each other', () => {
  for (const [w, most] of [[390, 420], [356, 330], [1132, 584], [820, 700]]) for (let n = 3; n <= 20; n++) {
    const l = layOut(n, w, most); assert.equal(l.cells.length, n); assert.ok(l.height <= most + 0.01); assert.equal(l.cells[0].d, 0, 'the house stands at the back'); assert.equal(new Set(l.cells.map((c) => `${c.x},${c.y}`)).size, n);
    for (const c of l.cells) { const u = Math.abs(c.s) * PLOT * K * l.scale; assert.ok(u + PLOT * K * l.scale <= w / 2 + 0.01, `${n} plots in ${w}`); const v = (c.d * PLOT * K * SIN - l.mid.y) * l.scale; assert.ok(Math.abs(v) <= l.height / 2); }
    for (const a of l.cells) for (const b of l.cells) assert.ok(a === b || Math.abs(a.x - b.x) >= PLOT || Math.abs(a.y - b.y) >= PLOT);
  }
  const spots = Array.from({ length: EDGE }, (_, i) => edgeSpot(i)); for (const s of spots) assert.ok(Math.max(Math.abs(s.x), Math.abs(s.y)) < PLOT / 2 && Math.max(Math.abs(s.x), Math.abs(s.y)) > 5.8, 'beside the beds');
  const wood = Array.from({ length: WOOD }, (_, i) => groveSpot(i)); for (const a of wood) { assert.ok(Math.max(Math.abs(a.x), Math.abs(a.y)) < PLOT / 2 - 1); for (const b of wood) assert.ok(a === b || Math.hypot(a.x - b.x, a.y - b.y) > 1.65); }
  for (let i = 1; i < 16; i++) for (let j = 0; j < i; j++) assert.ok(Math.hypot(wood[i].x - wood[j].x, wood[i].y - wood[j].y) > 3.3, 'the first sixteen stand well apart');
});

test('the light follows the sun over the student, or stays as they chose', () => {
  const [rise, set] = sunTimes('', T); assert.ok(Math.abs(rise - 397) < 6 && Math.abs(set - 1037) < 6, `Riyadh, early January: ${rise}, ${set}`); const p = (scene) => ({ scene, city: '' });
  assert.deepEqual([3 * 60, rise, 12 * 60, set, 20 * 60, 25 * 60, 24 * 60 + rise].map((m) => lightAt(p('auto'), T, m)), ['night', 'dusk', 'day', 'dusk', 'night', 'night', 'dusk']);
  for (const own of ['day', 'dusk', 'night']) for (const m of [0, 400, 800, 1200]) assert.equal(lightAt(p(own), T, m), own);
  const seen = new Set(); for (let m = 0; m < 1440; m++) seen.add(lightAt(p('auto'), T, m)); assert.equal(seen.size, 3);
});

test('the moon is the one in the sky', () => {
  const near = (ms, want) => { const a = moonAge(ms); const d = Math.abs(a - want); assert.ok(Math.min(d, 1 - d) < 0.025, `${new Date(ms).toISOString()}: ${a}`); };
  near(Date.parse('2027-01-07T20:24:00Z'), 0); near(Date.parse('2027-01-22T12:17:00Z'), 0.5); near(Date.parse('2000-01-06T18:14:00Z'), 0); // new, full, and the one it is counted from
});

test('a tree grows without a jump, and is whole at the end', () => {
  const sets = Object.keys(SHEETS).filter((n) => n.startsWith('grow-')); const own = [[0, 0, 9, 9, 4800, 7900, 300, 420], [0, 0, 9, 9, 4700, 7600, 500, 700], [0, 0, 9, 9, 4200, 6000, 1500, 2300], [0, 0, 9, 9, 3600, 2000, 2800, 6300]];
  for (const [ages, foot] of [[own, 0.82], ...sets.map((n) => [SHEETS[n], FOOT[1]])]) {
    const tall = ({ j, scale }) => (foot * 1e4 - ages[j][5]) * scale; let last = 0;
    for (let p = 0; p <= 1.0001; p += 0.002) { const two = growAt(ages, foot, p); assert.ok(Math.abs(tall(two[0]) - tall(two[1])) < 1e-2); assert.ok(tall(two[0]) >= last - 1e-9); assert.ok(two.every((x) => x.show >= 0 && x.show <= 1) && Math.max(two[0].show, two[1].show) > 0.6); assert.ok(ages === own || two.every((x) => x.show === 0 || (x.scale < 1.6 && x.scale > 0.6)), 'no age is drawn much larger than it was made'); last = tall(two[0]); }
    const end = growAt(ages, foot, 1); assert.deepEqual([end[0].show, end[1].show, end[1].j], [0, 1, ages.length - 1]); assert.ok(Math.abs(end[1].scale - 1) < 1e-9); assert.equal(growAt(ages, foot, 0)[0].scale, 1);
  }
  assert.deepEqual(growAt(undefined, 0.8, 0.5), []);
});

test('every picture that the page asks for is there', () => {
  const dir = new URL('../img/farm/', import.meta.url); const has = new Set(readdirSync(dir)); const want = ['trees.webp', 'places.webp'];
  for (const light of ['day', 'dusk', 'night']) want.push(`ground-${light}.webp`, `house-${light}.webp`, `view-${light}.webp`, ...TREE_SHEETS.flatMap((k) => [`tree-${k}-${light}.webp`, `grow-${k}-${light}.webp`]), ...[...CROPS, OWN].map((c) => `crop-${c[0]}-${light}.webp`));
  assert.deepEqual(want.filter((f) => !has.has(f)), []); assert.deepEqual([...has].filter((f) => !want.includes(f)), [], 'and none that nobody asks for');
  for (const n of Object.keys(SHEETS)) { assert.ok(existsSync(new URL(`${n}.webp`, dir)), n); const many = { ground: 4, house: 10, tree: 8, crop: 9, grow: 8 }[n.split('-')[0]]; assert.equal(SHEETS[n].length, many, n); if (n.startsWith('grow-')) assert.ok(ROOM[n]); }
  assert.equal(TREES.length, TREE_SHEETS.length); assert.ok(TREES.every((t) => t.name && t.home));
});
