import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import * as M from '../js/model.js';
import { add, diff, dow, plainSpaces } from '../js/dates.js';
import { CELL, COS, K, SIN, before, daysOf, farmOn, middle, minutes, planted, roomIn, sayDay, sayStretch, sideFor, spotAt, stretch, whole } from '../js/orchard.js';
import { growAt, lightAt } from '../js/light.js';
import { TREE_SHEETS, frameFor, moonAge } from '../js/land.js';
import { FOOT, ROOM, SHEETS } from '../js/sprites.js';
import { sunTimes } from '../js/prayers.js';
import { TREES } from '../js/art.js';

const T = '2027-01-03'; const at = (date, h = 18) => Date.parse(`${date}T${String(h).padStart(2, '0')}:00:00Z`);
const put = (book, changes) => M.withChanges(book, changes.map(([k, r]) => [k, M.cleanRecord(k, r.id, { u: 1, ...r })]));
const subject = (id, tone, more = {}) => ['subjects', { id, name: id, tone, made: at(add(T, -20)) + tone, ...more }];
const lecs = (subj, from, n, done) => Array.from({ length: n }, (_, i) => ['tasks', { id: `${subj}-${i}`, subj, kind: 'lec', n: i + 1, title: `م${i + 1}`, mins: 45, date: add(from, i), ...(i < done ? { done: at(add(from, i)), doneOn: add(from, i) } : {}) }]);
const sit = (id, subj, date, more = {}) => ['sessions', { id, subj, date, at: at(date), mins: 25, tree: 1, ...more }];

const month = stretch('month', T); const farm = (b, on = T, when = month, run = null) => farmOn(b, on, T, when, run); const say = (b, on = T, when = month, run = null) => plainSpaces(sayDay(farm(b, on, when, run), b, T, when));

test('a day, a week from its Sunday, a month or a year, and each of those before it', () => {
  const s = (kind, today, back) => { const x = stretch(kind, today, back); return [x.from, x.to, plainSpaces(x.name), plainSpaces(x.sub)]; };
  assert.deepEqual(s('month', T, 0), ['2027-01-01', '2027-01-31', 'هذا الشهر', 'يناير 2027']); assert.deepEqual(s('month', T, 1), ['2026-12-01', '2026-12-31', 'ديسمبر 2026', '']); assert.deepEqual(s('month', '2028-03-31', 1), ['2028-02-01', '2028-02-29', 'فبراير 2028', '']); assert.deepEqual(s('month', T, 13).slice(0, 2), ['2025-12-01', '2025-12-31']);
  assert.deepEqual(s('week', '2027-01-02', 0), ['2026-12-27', '2027-01-02', 'هذا الأسبوع', '27 ديسمبر – 2 يناير']); assert.deepEqual(s('week', T, 0), ['2027-01-03', '2027-01-09', 'هذا الأسبوع', '3 – 9 يناير']); assert.deepEqual(s('week', T, 1).slice(2), ['الأسبوع الماضي', '27 ديسمبر – 2 يناير']); assert.deepEqual(s('week', T, 2).slice(2), ['20 – 26 ديسمبر', '']);
  assert.deepEqual(s('year', T, 0), ['2027-01-01', '2027-12-31', 'هذه السنة', '2027']); assert.deepEqual(s('year', T, 1), ['2026-01-01', '2026-12-31', '2026', '']);
  assert.deepEqual([0, 1, 2].map((n) => s('day', T, n).slice(0, 3)), [[T, T, 'اليوم'], [add(T, -1), add(T, -1), 'أمس'], [add(T, -2), add(T, -2), 'الجمعة 1 يناير']]);
  for (const kind of ['day', 'week', 'month', 'year']) for (let d = 0; d < 800; d += 7) for (const n of [0, 1, 5]) { const day = add(T, d); const x = stretch(kind, day, n); if (!n) assert.ok(x.from <= day && day <= x.to); assert.equal(add(stretch(kind, day, n + 1).to, 1), x.from, 'one begins where the one before it ends'); if (kind === 'week') assert.equal(dow(x.from), 0); }
});

test('every session is a tree on the one land, whatever it was for, from its own day on', () => {
  const b = put(M.emptyBook(), [subject('ك', 1, { exam: add(T, 9) }), subject('ح', 2, { x: 1 }), sit('s1', 'ك', add(T, -2)), sit('s2', '', add(T, -1)), sit('s3', 'ح', T, { mins: 50, tree: 5 }), sit('s4', 'ك', T, { part: 1, mins: 12 }), sit('s5', 'ك', T, { part: 1, mins: 6 }), sit('old', 'ك', '2026-12-30')]); const ids = (on, when) => farm(b, on, when).trees.map((t) => t.id);
  assert.deepEqual([add(T, -2), add(T, -1), T].map((d) => ids(d).length), [1, 2, 5]); assert.deepEqual(ids(T), ['s1', 's2', 's3', 's4', 's5']); assert.deepEqual(farm(b).trees.slice(2).map((t) => [t.kind, t.age > 1 ? t.age : 'grown', t.fresh]), [[5, 'grown', true], [1, 2, true], [1, 3, true]], 'a session that was stopped early leaves a small tree');
  assert.equal(farm(b).grown, 3, 'and is not counted as one'); assert.ok(farm(b).trees[2].size > farm(b).trees[0].size, 'a long session makes a larger one'); assert.equal(farm(b).mins, 118);
  assert.equal(say(b), 'زرعت شجرة، وصار عندك 3 شجرات'); assert.equal(say(b, add(T, -2)), 'زرعت شجرة'); const week = stretch('week', T); assert.deepEqual(ids(T, week), ['s3', 's4', 's5']); assert.deepEqual(ids('2026-12-31', stretch('month', T, 1)), ['old']);
  assert.equal(plainSpaces(sayStretch(planted(b, month), month, T)), '3 شجرات من 1 س 58 د تركيز'); assert.equal(before(b, month), true); assert.equal(before(b, stretch('month', T, 1)), false); assert.equal(before(b, stretch('year', T)), true);
});

test('of the days to come it shows what the plan brings, after all that stands there', () => {
  const b = put(M.emptyBook(), [subject('ك', 1, { exam: add(T, 9) }), ...lecs('ك', add(T, -4), 10, 4), sit('s1', 'ك', T)]); const end = farm(b, add(T, 9)); assert.equal(end.later, 12, 'six lectures of 45 minutes, in sessions of 25'); assert.deepEqual([end.trees.length, end.trees[0].id, end.trees.slice(1).every((t) => t.later)], [13, 's1', true]); assert.equal(end.next, -1);
  assert.equal(say(b, add(T, 9)), 'لو مشيت على دربك: تصير 13 شجرة'); assert.equal(farm(b, add(T, 1)).later, 4, 'what is late is caught up with today'); const s = daysOf(b, T, month); assert.deepEqual([s.first, s.last, s.days, s.now, s.at(2)], ['2027-01-01', add(T, 5), 7, 2, T]);
  const past = stretch('month', T, 1); const p = daysOf(b, T, past); assert.deepEqual([p.last, p.days, p.now], ['2026-12-31', 30, 30]); assert.equal(daysOf(b, T, stretch('day', T)).days, 0); assert.equal(daysOf(b, T, stretch('week', T)).last, add(T, 5)); assert.equal(say(b, '2026-12-31', past), 'ما زرعت شي إلى هذا اليوم');
});

test('each tree of today has a lantern at night, and in Ramadan those of its days before keep theirs', () => {
  const b = put(M.emptyBook(), [sit('s1', '', '2027-02-06'), sit('s2', '', '2027-02-08'), sit('s3', '', '2027-02-15'), sit('s4', '', '2027-03-09')]); const lit = (on) => farmOn(b, on, on, stretch('year', on)).trees.filter((t) => t.lamp).map((t) => t.id);
  assert.deepEqual(['2027-02-06', '2027-02-07', '2027-02-08', '2027-02-15', '2027-02-16', '2027-03-08', '2027-03-09'].map(lit), [['s1'], [], ['s2'], ['s2', 's3'], ['s2', 's3'], ['s2', 's3'], ['s4']], 'from its first night to its last'); assert.equal(farmOn(b, '2027-02-16', '2027-02-16', stretch('year', '2027-02-16'), 0.5).trees.at(-1).lamp, true);
});

test('the words of an empty farm', () => {
  const b = M.emptyBook(); assert.equal(say(b), 'الأرض تنتظر أول جلسة'); assert.equal(say(b, add(T, 3)), 'ما عليك شي إلى هذا اليوم'); assert.equal(farm(b).next, 0, 'where the first will stand, its basin is dug'); assert.equal(farm(b).side, 3);
  assert.equal(sayStretch([], month, T), 'كل جلسة تخلّصها تنزرع شجرتها هنا'); assert.equal(sayStretch([], stretch('month', T, 1), T), 'ما زرعت شي في هذه المدة'); const only = put(b, [sit('s', '', T, { part: 1, mins: 12 })]); assert.equal(plainSpaces(sayStretch(planted(only, month), month, T)), '12 د تركيز، وما كملت جلسة'); assert.equal(say(only), 'زرعت شتلة صغيرة، لأن الجلسة وقفت بدري'); const older = put(b, [sit('s', '', add(T, -1), { part: 1, mins: 12 })]); assert.equal(say(older), 'ما زرعت شي اليوم'); assert.equal(say(put(older, [sit('s0', '', add(T, -2))])), 'ما زرعت شي اليوم، وعندك شجرة'); assert.equal(say(put(older, [sit('s0', '', add(T, -2))]), add(T, -1)), 'زرعت شتلة صغيرة، لأن الجلسة وقفت بدري، وعندك شجرة');
});

test('the tree of the session that is on stands there already, and grows along with it', () => {
  const b = put(M.emptyBook(), [sit('s1', '', T)]); const now = (run) => farm(b, T, month, run).trees.at(-1); assert.deepEqual([0, 0.29, 0.3, 0.69, 0.7, 1].map((r) => [now(r).id, now(r).age]), [['now', 3], ['now', 3], ['now', 2], ['now', 2], ['now', 0], ['now', 0]]);
  for (const [from, to] of [[0, 0.25], [0.3, 0.65], [0.7, 1]]) assert.ok(now(from).size < now(to).size); assert.equal(now(1).size, 1); const f = farm(b, T, month, 0.5); assert.deepEqual([f.trees.length, f.grown, f.next], [2, 1, -1]); assert.equal(say(b, T, month, 0.5), 'شجرة جلستك تكبر الحين، وعندك شجرة'); assert.equal(farm(b, add(T, -1), month, 0.5).trees.length, 0, 'not on a day before'); assert.equal(farm(b, add(T, 1), month, 0.5).trees.length, 1, 'nor on one to come');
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
    const b = term(seed); for (const kind of ['week', 'month', 'year']) for (const back of [0, 1]) {
      const when = stretch(kind, T, back); const span = daysOf(b, T, when); let was = null; assert.ok(span.now <= span.days && span.at(span.days) === span.last);
      for (let d = 0; d <= span.days; d++) {
        const f = farmOn(b, span.at(d), T, when); const sessions = M.live(b.sessions).filter((s) => s.date >= when.from && s.date <= f.on); const stood = f.trees.filter((t) => !t.later); const at = `seed ${seed}, ${kind} ${back}, day ${d}`;
        assert.deepEqual(stood.map((t) => t.id).sort(), sessions.map((s) => s.id).sort(), `${at}: a tree for each session`); assert.equal(f.grown, sessions.filter((s) => !s.part).length); assert.equal(f.later, f.trees.length - stood.length); assert.equal(new Set(f.trees.map((t) => t.id)).size, f.trees.length); assert.ok(roomIn(f.side) >= f.trees.length + (f.next >= 0 ? 1 : 0));
        assert.ok(f.trees.every((t) => t.kind >= 0 && t.kind < 8 && t.age >= 0 && t.age < 4 && t.size > 0.5 && t.size < 1.2)); assert.match(sayDay(f, b, T, when), /^[^{}]+$/); if (was) was.trees.forEach((t, i) => assert.ok(f.trees[i]?.id === t.id && f.trees[i].kind === t.kind, `${at}: each tree keeps its place and its kind`)); was = f;
      }
      assert.ok(span.at(span.now) <= T && (back === 0) === (when.to >= T)); assert.equal(minutes(planted(b, when)), M.live(b.sessions).reduce((m, s) => m + (s.date >= when.from && s.date <= when.to ? s.mins : 0), 0)); assert.ok(whole(planted(b, when)) <= planted(b, when).length);
    }
  }
});

test('there is always room for the next tree, and no two stand on each other', () => {
  assert.deepEqual([0, 1, 20, 21, 48, 49, 84, 240, 241, 900].map(sideFor), [3, 3, 3, 4, 4, 5, 5, 8, 9, 16]); const all = Array.from({ length: 1000 }, (_, i) => spotAt(i));
  const near = new Map(); const box = (v) => Math.floor(v / 2.5); all.forEach((p, i) => { // each is far enough from every other, and lies in the land as it is when it is planted
    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (const q of near.get(`${box(p.x) + x},${box(p.y) + y}`) || []) assert.ok(Math.hypot(p.x - q.x, p.y - q.y) > 2.5, `tree ${i}`);
    const k = `${box(p.x)},${box(p.y)}`; near.set(k, [...(near.get(k) || []), p]); const n = sideFor(i + 1); const far = (n - 1) * CELL - 1; assert.ok(p.x < far && p.y > -far && p.x > -CELL + 1.5 && p.y < CELL - 1.5, `tree ${i} is inside, and off the walls`); assert.ok(!(p.x < CELL && p.y > -CELL), `tree ${i} is not in the yard`);
  });
  const front = middle(2, 2); assert.ok(Math.hypot(all[0].x - front.x, all[0].y - front.y) < 3, 'the first one at the front, in the middle'); const first = all.slice(0, 6); assert.ok(Math.max(...first.map((p) => p.x + p.y)) > 8 && Math.min(...first.map((p) => p.x + p.y)) < -8, 'and the next ones well spread');
});

test('the whole land is in the picture, and the house with it', () => {
  for (const [w, h] of [[1132, 580], [358, 290], [390, 312], [820, 656], [700, 380], [1400, 720]]) for (let n = 3; n <= 20; n++) {
    const v = frameFor(n, w, h); const at = (x, y, z = 0) => [((x + y) * K - v.cx) * v.s + w / 2, ((x - y) * K * SIN - z * COS - v.cy) * v.s + h / 2]; const far = (n - 1) * CELL;
    for (const [x, y, z] of [[-CELL, CELL, 0], [far, CELL, 0], [-CELL, -far, 0], [far, -far, -1], [-4.5, 4.5, 7.4]]) { const [X, Y] = at(x, y, z); assert.ok(X >= -0.01 && X <= w + 0.01 && Y >= -0.01 && Y <= h + 0.01, `${n} cells a side in ${w}x${h}: ${[x, y, z]} at ${X.toFixed(1)}, ${Y.toFixed(1)}`); }
  }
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
  for (const light of ['day', 'dusk', 'night']) want.push(`ground-${light}.webp`, `house-${light}.webp`, `view-${light}.webp`, ...TREE_SHEETS.flatMap((k) => [`tree-${k}-${light}.webp`, `grow-${k}-${light}.webp`]));
  const first = (f) => f.startsWith('crop-'); assert.deepEqual(want.filter((f) => !has.has(f)), []); assert.deepEqual([...has].filter((f) => !want.includes(f) && !first(f)), [], 'and none that nobody asks for, but those of the first farm, which had a field for each subject');
  for (const n of Object.keys(SHEETS)) { assert.ok(existsSync(new URL(`${n}.webp`, dir)), n); const many = { ground: 10, house: 9, tree: 8, grow: 8 }[n.split('-')[0]]; assert.equal(SHEETS[n].length, many, n); if (n.startsWith('grow-')) assert.ok(ROOM[n]); }
  assert.equal(TREES.length, TREE_SHEETS.length); assert.ok(TREES.every((t) => t.name && t.home));
});
