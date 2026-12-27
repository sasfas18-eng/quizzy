import test from 'node:test';
import assert from 'node:assert/strict';
import { makePlan, safeStart, cushions, remedies, splitUnit, state, capacityOf } from '../js/planner.js';
import { add, num, dow } from '../js/dates.js';

const T = '2027-01-03'; // a Sunday
const flat = (m = 180) => ({ cap: Array(7).fill(m), off: [], except: [], examDay: 0.5, spaced: false });
const units = (subj, n, mins = 45, extra = {}) => Array.from({ length: n }, (_, i) => ({ id: `${subj}${i}`, lec: `${subj}${i}`, subj, n: i, o: 0, mins, ...extra }));
const subject = (id, inDays, o = {}) => ({ id, exam: add(T, inDays), buffer: 0, final: 0, ...o });
const perDay = (p) => p.days.map((d) => p.items.filter((i) => i.date === d.date).length);

function invariants(input, p) {
  const t0 = num(input.today);
  for (const it of p.items) {
    const s = input.subjects.find((x) => x.id === it.subj);
    assert.ok(it.date < s.exam, 'a lecture never lands on or after its exam');
    assert.ok(it.date >= input.today);
    assert.ok(capacityOf(it.date, input.prefs) > 0, 'a rest day is never used');
    if (it.from && !it.late) assert.ok(it.date >= it.from, 'never before it is taught');
  }
  for (const s of input.subjects) {
    const mine = p.items.filter((i) => i.subj === s.id).sort((a, b) => a.n - b.n || a.o - b.o);
    for (let i = 1; i < mine.length; i++) assert.ok(mine[i - 1].date <= mine[i].date, 'lectures stay in order');
  }
  const planned = p.items.reduce((a, b) => a + b.mins, 0) + p.unplaced.reduce((a, b) => a + b.mins, 0);
  assert.equal(planned, input.units.reduce((a, b) => a + b.mins, 0), 'no minute is lost');
  assert.equal(new Set(p.items.map((i) => i.id)).size, p.items.length, 'ids are unique');
  assert.ok(t0 > 0);
}

// The best possible heaviest day, by trying everything.
function brute(input) {
  const days = [];
  const last = Math.max(...input.subjects.map((s) => num(s.exam))) - num(input.today);
  for (let j = 0; j < last; j++) days.push({ cap: capacityOf(add(input.today, j), input.prefs) * (input.subjects.some((s) => s.exam === add(input.today, j)) ? 0.5 : 1), load: input.fixed?.[add(input.today, j)] || 0 });
  let best = Infinity;
  const at = [];
  const go = (i) => {
    if (i === input.units.length) { best = Math.min(best, Math.max(...days.filter((d) => d.load).map((d) => d.load / d.cap))); return; }
    const u = input.units[i];
    const hi = num(input.subjects.find((s) => s.id === u.subj).exam) - num(input.today);
    const lo = i && input.units[i - 1].subj === u.subj ? at[i - 1] : 0; // lectures keep their order
    for (let j = lo; j < hi; j++) {
      if (!days[j].cap || (days[j].load + u.mins) / days[j].cap >= best) continue;
      days[j].load += u.mins; at[i] = j; go(i + 1); days[j].load -= u.mins;
    }
  };
  go(0);
  return best;
}

test("the student's own case: three subjects, three exams, no crunch and nothing after its exam", () => {
  const input = { today: T, subjects: [subject('A', 5), subject('B', 7), subject('C', 8)], units: [...units('A', 10), ...units('B', 8), ...units('C', 12)], prefs: { ...flat(), examDay: 0 } };
  const p = makePlan(input);
  invariants(input, p);
  assert.equal(p.items.length, 30);
  assert.equal(Math.max(...perDay(p)), 4, 'the old site needed 6 on its worst day; 4 is the least possible');
});

test('one subject with time to spare is spaced evenly, not bunched', () => {
  const input = { today: T, subjects: [subject('A', 20)], units: units('A', 5), prefs: flat() };
  const p = makePlan(input);
  const at = p.items.map((i) => num(i.date) - num(T));
  assert.equal(new Set(at).size, 5);
  for (let i = 1; i < at.length; i++) assert.ok(at[i] - at[i - 1] >= 3 && at[i] - at[i - 1] <= 5, String(at));
});

test('rest days and single dates off are respected', () => {
  const prefs = { ...flat(), off: [5], except: [add(T, 1)] };
  const input = { today: T, subjects: [subject('A', 8)], units: units('A', 12), prefs };
  const p = makePlan(input);
  invariants(input, p);
  assert.ok(p.items.every((i) => dow(i.date) !== 5 && i.date !== add(T, 1)));
});

test('smaller days get less', () => {
  const prefs = { ...flat(), cap: [60, 240, 240, 240, 240, 240, 240] };
  const input = { today: T, subjects: [subject('A', 7)], units: units('A', 14, 30), prefs };
  const p = makePlan(input);
  assert.ok(perDay(p)[0] <= 1, 'a one-hour Sunday is not given a full share');
});

test('a free day before the exam is kept when there is room, and given up when it would cause a crunch', () => {
  const roomy = { today: T, subjects: [subject('A', 6, { buffer: 1, final: 60 })], units: units('A', 5), prefs: flat() };
  const a = makePlan(roomy);
  assert.equal(a.finals[0].date, add(T, 5));
  assert.ok(a.items.every((i) => i.date < add(T, 5)));
  assert.deepEqual(a.dropped, []);
  const tight = { today: T, subjects: [subject('A', 4, { buffer: 1, final: 60 })], units: units('A', 15), prefs: flat() };
  const b = makePlan(tight);
  assert.deepEqual(b.dropped, ['A']);
  assert.ok(b.peak <= 1);
});

test('too much work is spread evenly and reported, never dropped', () => {
  const input = { today: T, subjects: [subject('A', 3)], units: units('A', 18), prefs: flat() };
  const p = makePlan(input);
  invariants(input, p);
  assert.equal(state(p.peak), 'crunch');
  assert.deepEqual(perDay(p).slice(0, 3), [6, 6, 6]);
  const r = remedies(input, p);
  assert.equal(r.extra, 90);
  assert.equal(r.shorter, 30);
});

test('no usable day before the exam: the lectures are returned, the rest day is not taken', () => {
  const input = { today: T, subjects: [subject('A', 2)], units: units('A', 3), prefs: { ...flat(), off: [0, 1] } };
  const p = makePlan(input);
  assert.equal(p.items.length, 0);
  assert.equal(p.unplaced.length, 3);
});

test('an exam that is over takes nothing from the days ahead', () => {
  const input = { today: T, subjects: [{ id: 'A', exam: add(T, -1) }, subject('B', 5)], units: [...units('A', 4), ...units('B', 4)], prefs: flat() };
  const p = makePlan(input);
  assert.equal(p.items.length, 4);
  assert.equal(p.unplaced.length, 4);
});

test('lectures are not planned before they are taught', () => {
  const taught = units('A', 6).map((u, i) => ({ ...u, from: add(T, i * 2) }));
  const input = { today: T, subjects: [subject('A', 14)], units: taught, prefs: flat() };
  const p = makePlan(input);
  invariants(input, p);
});

test('a lecture longer than one sitting is cut, and its minutes add up', () => {
  assert.deepEqual(splitUnit({ id: 'x', mins: 200, n: 0 }, 90).map((u) => u.mins), [70, 70, 60]);
  assert.deepEqual(splitUnit({ id: 'x', mins: 90, n: 0 }, 90).length, 1);
  const again = splitUnit({ id: 'x~70', mins: 130, o: 70, t: 200, n: 0 }, 90);
  assert.deepEqual(again.map((u) => [u.o, u.mins, u.t]), [[70, 65, 200], [135, 65, 200]]);
  const input = { today: T, subjects: [subject('A', 6)], units: units('A', 3, 200), prefs: flat() };
  invariants(input, makePlan(input));
});

test('a short day in between does not cut lectures that fit the usual day, and parts that meet are joined', () => {
  const prefs = { ...flat(), cap: [180, 180, 40, 180, 180, 180, 180] };
  const p = makePlan({ today: T, subjects: [subject('A', 6)], units: units('A', 6, 60), prefs });
  assert.ok(p.items.every((i) => i.mins === 60), 'no lecture is cut');
  const long = makePlan({ today: T, subjects: [subject('A', 2)], units: units('A', 1, 120), prefs: { ...flat(), split: 120, except: [add(T, 1)] } });
  assert.deepEqual(long.items.map((i) => i.mins), [120]);
});

test('late in the evening today is not filled', () => {
  const input = { today: T, left: 10, subjects: [subject('A', 4)], units: units('A', 6), prefs: flat() };
  assert.equal(perDay(makePlan(input))[0], 0);
  const some = makePlan({ ...input, left: 60 });
  assert.ok(perDay(some)[0] <= 1);
});

test('what is already on a day counts', () => {
  const input = { today: T, subjects: [subject('A', 4)], units: units('A', 4), prefs: flat(), fixed: { [T]: 180 } };
  assert.equal(perDay(makePlan(input))[0], 0);
});

test('what was done today takes its time from today and weighs on nobody', () => {
  const input = { today: T, subjects: [subject('A', 9)], units: units('A', 8), prefs: flat(), left: 600 };
  for (const mins of [180, 400]) {
    const p = makePlan({ ...input, did: { [T]: mins } });
    invariants(input, p);
    assert.equal(perDay(p)[0], 0, 'a day that is used up gets nothing more');
    assert.deepEqual([p.days[0].cap, p.days[0].load, p.days[0].ratio], [0, 0, 0]);
    assert.equal(p.peak, 0.25, `${mins} minutes done are no crunch`);
    assert.equal(remedies(input, p), null);
    assert.ok(safeStart({ ...input, did: { [T]: mins } }).days > 0, 'and he can still wait');
  }
  // Half a day done leaves the other half.
  const some = makePlan({ ...input, subjects: [subject('A', 1)], units: units('A', 3), did: { [T]: 90 } });
  assert.deepEqual([some.days[0].cap, some.days[0].load, some.days[0].ratio], [90, 135, 0.75]);
});

test('one overfull day is no measure for the others', () => {
  const own = { [add(T, 4)]: 400 }; // the student's own tasks on Thursday
  for (const pace of ['light', 'early']) {
    const input = { today: T, subjects: [subject('A', 20)], units: units('A', 24), prefs: { ...flat(), pace }, fixed: own };
    const p = makePlan(input);
    invariants(input, p);
    assert.equal(perDay(p)[4], 0);
    assert.ok(p.peak <= 0.75 + 1e-9, `${pace}: ${p.peak}`);
    assert.equal(remedies(input, p), null);
    // The same beside an exam that leaves no way around a crunch: only its own day is over the limit.
    const both = { today: T, subjects: [subject('B', 1), subject('A', 20)], units: [...units('B', 7), ...units('A', 24)], prefs: { ...flat(), pace } };
    const q = makePlan(both);
    invariants(both, q);
    assert.deepEqual(q.days.map((d) => d.ratio > 0.9), q.days.map((_, i) => i === 0), `${pace}: ${q.days.map((d) => d.ratio.toFixed(2))}`);
    assert.equal(remedies(both, q).extra, 135);
  }
  const early = makePlan({ today: T, subjects: [subject('A', 20)], units: units('A', 9), prefs: { ...flat(), pace: 'early' }, fixed: { [add(T, 1)]: 300 } });
  assert.deepEqual(perDay(early).slice(0, 5), [3, 0, 3, 3, 0]);
});

test('the last day before an exam stays open to it, however late it is and however much was done', () => {
  const base = { today: T, subjects: [subject('A', 1), subject('B', 12)], units: [...units('A', 3), ...units('B', 6)], prefs: flat() };
  for (const now of [{ left: 0 }, { left: 10 }, { left: 300, did: { [T]: 180 } }, { left: 300, did: { [T]: 500 } }]) {
    const p = makePlan({ ...base, ...now });
    assert.deepEqual(p.unplaced, []);
    assert.equal(p.items.filter((i) => i.subj === 'A' && i.date === T).length, 3, JSON.stringify(now));
    assert.equal(p.items.filter((i) => i.subj === 'B' && i.date === T).length, 0, 'the other subject has days of its own');
    assert.equal(p.days[0].ratio, 0.75);
  }
  // A long lecture is still cut into sittings, one that is given tomorrow cannot be studied today, and a rest day is a rest day.
  const long = makePlan({ ...base, subjects: [subject('A', 1)], units: units('A', 1, 170), left: 0 });
  assert.deepEqual(long.items.map((i) => [i.mins, i.o, i.t]), [[85, 0, 170], [85, 85, 170]]);
  assert.equal(makePlan({ ...base, subjects: [subject('A', 1)], units: units('A', 2).map((u, i) => (i ? { ...u, from: add(T, 1) } : u)), left: 0 }).unplaced.length, 1);
  assert.equal(makePlan({ ...base, subjects: [subject('A', 1)], units: units('A', 2), left: 0, prefs: { ...flat(), except: [T] } }).unplaced.length, 2);
  // More minutes a day are no help to a late evening.
  const late = { ...base, subjects: [subject('A', 1)], units: units('A', 3), left: 60 };
  assert.deepEqual(remedies(late, makePlan(late)), { extra: 0, usual: 45, shorter: 20 });
});

test('short reviews follow the lectures and never cause a crunch', () => {
  const input = { today: T, subjects: [subject('A', 14)], units: units('A', 8), prefs: { ...flat(), spaced: true } };
  const p = makePlan(input);
  assert.ok(p.reviews.length > 0);
  assert.ok(p.days.every((d) => d.ratio <= 1));
  for (const r of p.reviews) for (const ref of r.refs) {
    const l = p.items.find((i) => i.lec === ref.lec);
    assert.ok(num(r.date) - num(l.date) >= 2, 'at least two days after the lecture');
    assert.ok(r.date < add(T, 14));
  }
  const tight = makePlan({ today: T, subjects: [subject('A', 3)], units: units('A', 12), prefs: { ...flat(), spaced: true } });
  assert.equal(tight.reviews.length, 0, 'no room, no reviews');
});

test('a review already done is not asked for again', () => {
  const base = { today: T, subjects: [subject('A', 14)], units: [], prefs: { ...flat(), spaced: true }, learned: [{ lec: 'L1', subj: 'A', date: T, mins: 45 }] };
  assert.equal(makePlan(base).reviews.flatMap((r) => r.refs).length, 2);
  assert.equal(makePlan({ ...base, reviewed: new Set(['L1:0']) }).reviews.flatMap((r) => r.refs).length, 1);
});

test('finishing early front-loads without passing the comfortable level', () => {
  const input = { today: T, subjects: [subject('A', 20)], units: units('A', 9), prefs: { ...flat(), pace: 'early' } };
  const p = makePlan(input);
  assert.ok(p.peak <= 0.75 + 1e-9);
  assert.deepEqual(perDay(p).slice(0, 4), [3, 3, 3, 0]);
});

test('waiting: the last safe start is exact', () => {
  // 12 lectures of 45 = 540 minutes = three full days of 180. The exam is on day 10, so day 7 is the last start.
  const input = { today: T, subjects: [subject('A', 10)], units: units('A', 12), prefs: flat() };
  const s = safeStart(input);
  assert.equal(s.days, 7);
  assert.ok(makePlan({ ...input, today: add(T, 7) }).peak <= 1);
  assert.ok(makePlan({ ...input, today: add(T, 8) }).peak > 1);
  assert.equal(safeStart({ ...input, subjects: [subject('A', 2)] }).days, -1);
});

test('re-planning after a missed day keeps the rest of the schedule in place', () => {
  const input = { today: T, subjects: [subject('A', 12), subject('B', 14)], units: [...units('A', 10), ...units('B', 10)], prefs: flat() };
  const p = makePlan(input);
  const today = add(T, 1);
  const missed = p.items.filter((i) => i.date === T);
  const again = makePlan({ ...input, today, keep: true, units: p.items.map((i) => ({ ...i, day: i.date })) });
  invariants({ ...input, today, units: p.items }, again);
  const slots = (x) => x.items.filter((i) => i.date >= today).map((i) => `${i.subj}${i.date}`).sort();
  const before = slots(p); const after = slots(again);
  const moved = before.filter((k) => { const at = after.indexOf(k); if (at < 0) return true; after.splice(at, 1); return false; });
  assert.ok(missed.length > 0);
  assert.ok(moved.length <= 2, `only a little moves: ${moved.length}`);
});

test('breathing room is have minus need', () => {
  const input = { today: T, subjects: [subject('A', 3)], units: units('A', 4), prefs: flat() };
  const p = makePlan(input);
  assert.deepEqual(cushions(input, p).map((c) => [c.have, c.need, c.free]), [[540, 180, 360]]);
});

test('states', () => {
  assert.equal(state(0.9), 'calm'); assert.equal(state(0.91), 'full'); assert.equal(state(1.05), 'full'); assert.equal(state(1.06), 'crunch');
});

// A small repeatable random source.
function rng(seed) { let a = seed; return () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; }; }

test('against every possible schedule: 400 small random cases', () => {
  let exact = 0; let worst = 0; const N = 400;
  for (let seed = 1; seed <= N; seed++) {
    const r = rng(seed); const pick = (a) => a[Math.floor(r() * a.length)];
    const subjects = []; const us = [];
    const k = 1 + Math.floor(r() * 3);
    for (let i = 0; i < k; i++) {
      const id = 'ABC'[i];
      subjects.push(subject(id, 2 + Math.floor(r() * 4)));
      const mins = pick([30, 45, 60]);
      const list = units(id, 1 + Math.floor(r() * 3), mins);
      if (r() < 0.25) list.forEach((u) => { u.mins = pick([30, 45, 60]); });
      us.push(...list);
    }
    const prefs = { ...flat(), split: 999, cap: Array.from({ length: 7 }, () => pick([90, 120, 180, 180])) };
    const fixed = r() < 0.4 ? { [add(T, Math.floor(r() * 3))]: pick([30, 60, 90]) } : {};
    const input = { today: T, subjects, units: us, prefs, fixed };
    const p = makePlan(input);
    invariants(input, p);
    const best = brute(input);
    // Same days on both sides: up to the last exam, not the exam day itself.
    const lastExam = subjects.map((s) => s.exam).sort().pop();
    const mine = Math.max(...p.days.filter((d) => d.load > 0 && d.date < lastExam).map((d) => d.ratio));
    assert.ok(mine >= best - 1e-9, `seed ${seed}: better than the best? ${mine} < ${best}`);
    if (mine <= best + 1e-9) exact++; else worst = Math.max(worst, mine - best);
  }
  console.log(`# optimal in ${exact}/${N}, worst gap ${worst.toFixed(3)} of a day`);
  assert.ok(exact / N >= 0.95, `optimal in ${exact}/${N}`);
  assert.ok(worst <= 0.35, `worst gap ${worst}`);
});

test('large random semesters keep every rule and stay fast', () => {
  let slowest = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const r = rng(seed * 97);
    const subjects = []; const us = [];
    for (let i = 0; i < 6; i++) {
      const id = 'S' + i;
      subjects.push(subject(id, 5 + Math.floor(r() * 100), { buffer: 1, final: 60 }));
      us.push(...units(id, 5 + Math.floor(r() * 35), [25, 45, 60, 120][Math.floor(r() * 4)]).map((u, n) => (r() < 0.3 ? { ...u, from: add(T, Math.floor(n / 3) * 2) } : u)));
    }
    const input = { today: T, subjects, units: us, prefs: { ...flat(200), off: r() < 0.5 ? [5] : [], spaced: true } };
    const t = performance.now();
    const p = makePlan(input);
    slowest = Math.max(slowest, performance.now() - t);
    invariants({ ...input, units: us }, p);
  }
  console.log(`# slowest plan ${slowest.toFixed(0)} ms`);
  assert.ok(slowest < 400, `slowest ${slowest} ms`);
});
