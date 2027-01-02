// The planner: spreads every subject's lectures over the days before its own exam, all subjects
// together, so the heaviest day is as light as it can be. Subjects without an exam then take, at the
// student's own pace, the room that is left. Pure functions: no storage, no page.
//
// Words used here
//   unit      one sitting of one lecture: {id, subj, n, o, mins, from?, day?}
//             n = the lecture's place in its subject, o = minutes already covered by earlier parts
//   ratio     what is on a day / the minutes the student said they have that day. Above LIMIT = a crunch. To fill the
//             days, today counts with what was done in it. To the student (`weight`) only what is still to be done counts
//   free      a subject without an exam: {id, rate, by}. rate = its lectures in every two study days, one of PACES; by = the
//             last day of the week they are for, if they are for one
import { num, fromNum, dow, fastDay } from './dates.js';

export const CALM = 0.9; // up to here a day is fine; from here to 1 it is full; above it, full
export const LIMIT = 1.05; // a few minutes over the day's time is not a crunch yet; more than this is
const EASY = 0.75; // a schedule this light is not worth disturbing
export const REVIEW_GAPS = [2, 7]; // days after a lecture when a short review pays most
// What the student said of a lecture changes that. One that is hard (1) comes back sooner and once more, counted from the day they
// said so; one they have down (3) comes back once. Each is the days after, and the number that review is known by.
const USUAL = REVIEW_GAPS.map((gap, stage) => [gap, stage]); const HARD = [[1, 2], [3, 3], [7, 4]]; const ONCE = [USUAL[1]];
const reviewsOf = (level) => (level === 1 ? HARD : level === 3 ? ONCE : USUAL);
export const PACES = [1, 2, 4, 6, 99]; // one lecture every two days, one a day, two, three, and as many as a day holds
export const PACE = 2;
const EPS = 1e-9;
const MAX_DAYS = 400;
const FAR = 6000; // days: further than any subject without an exam can reach
const WEEKS = 62; // days: the longest «week» there is

export const DEFAULTS = {
  cap: [180, 180, 180, 180, 120, 120, 180], // minutes per weekday, Sunday first
  off: [], // weekdays never used
  except: [], // single dates never used
  fast: null, // minutes per weekday in Ramadan, where they are others
  examDay: 0.5, // an exam takes this much out of its own day
  pace: 'light', // 'light' = lowest daily load; 'early' = finish sooner at a comfortable load
  split: 90, // a longer lecture is cut into sittings
  spaced: true,
};

export const state = (r) => (r > LIMIT + EPS ? 'crunch' : r > CALM + EPS ? 'full' : 'calm');
export const stateOf = (d) => state(d.ratio);
export const isOver = (d) => d.tasks > 0 && !d.open;

export function capacityOf(date, prefs) {
  const p = { ...DEFAULTS, ...prefs };
  if (p.off.includes(dow(date)) || p.except.includes(date)) return 0;
  return Math.max(0, (p.fast && fastDay(date) ? p.fast : p.cap)[dow(date)] || 0);
}

// A day as the planner sees it.
//   cap   what may stand on it, with what is there already. 0 = closed     did   what the student did in it
//   own   that and the student's own tasks                                 base  that and what the plan never moves
//   time  the minutes it has for what is still to be done                  late  the hour, not the student, sets them
const newDay = (date, cap, used = 0, did = 0) => ({ date, cap, time: cap, did, own: used, base: used, load: used, late: false });

// Days from today to the last exam, each with its capacity and what already sits on it.
function buildDays({ today, left = null, subjects, fixed = {}, did = {}, prefs }) {
  const t0 = num(today);
  const last = Math.max(t0, ...subjects.map((s) => num(s.exam)));
  const count = Math.min(MAX_DAYS, last - t0 + 1);
  const exams = new Set(subjects.filter((s) => !s.soft).map((s) => s.exam));
  return Array.from({ length: count }, (_, j) => {
    const date = fromNum(t0 + j);
    const own = fixed[date] || 0; const done = did[date] || 0; const used = own + done;
    let cap = capacityOf(date, prefs);
    if (cap && exams.has(date)) cap = Math.round(cap * (1 - prefs.examDay));
    const day = newDay(date, cap, used, done);
    if (j || left === null) return day;
    // Late in the evening, today holds only what is left of it. The hour or the student's own work can fill it, which closes it.
    day.cap = Math.min(cap, used + left);
    if (day.cap - used < 15) day.cap = 0; else if (own + left < cap) { day.time = own + left; day.late = true; }
    return day;
  });
}

// A closed day (rest, or an evening with no time left) is a problem only if the plan itself puts work on it;
// what the student placed or finished there is their own business.
const ratio = (d, extra = 0) => (d.cap > 0 ? (d.load + extra) / d.cap : d.load + extra > d.base ? Infinity : 0);
const weight = (d) => (d.time > 0 ? (d.load - d.did) / d.time : d.load > d.base ? Infinity : 0);

// The last usable day for a new lecture of this subject; `buffer` usable days are kept free before the exam.
function deadline(subject, days, buffer) {
  const exam = num(subject.exam) - num(days[0].date);
  let j = Math.min(exam, days.length) - 1;
  const usable = [];
  for (; j >= 0; j--) if (days[j].cap > 0) usable.push(j);
  if (!usable.length) return -1;
  // A buffer never eats the only day there is.
  return usable[Math.min(buffer, usable.length - 1)];
}

const byOrder = (a, b) => a.n - b.n || (a.o || 0) - (b.o || 0);
// A subject's lectures keep their order. Old ones gone over again for a later exam are a line of their own.
const lineOf = (u) => (u.again ? `${u.subj}*` : u.subj);

// Cut a lecture that is longer than one sitting should be.
export function splitUnit(unit, max) {
  const parts = Math.ceil(unit.mins / max);
  if (parts < 2) return [unit];
  const total = unit.t || unit.mins;
  const start = unit.o || 0;
  const step = Math.max(5, Math.ceil(unit.mins / parts / 5) * 5);
  const out = [];
  for (let at = 0, i = 0; at < unit.mins; at += step, i++) {
    out.push({ ...unit, id: i ? `${unit.id}~${start + at}` : unit.id, mins: Math.min(step, unit.mins - at), o: start + at, t: total, day: i ? undefined : unit.day });
  }
  return out;
}

// Give a subject's sittings, in lecture order, to its chosen days, in date order.
// Returns null when some lecture would land before it is taught or after its last day.
function assign(units, slots) {
  const sorted = [...slots].sort((a, b) => a - b);
  for (let i = 0; i < units.length; i++) if (sorted[i] < units[i].lo || sorted[i] > units[i].hi) return null;
  return sorted;
}

// Total discomfort: a high power, so the heaviest day dominates and the rest are still evened out.
const pain = (r) => { if (r === Infinity) return 1e12; const r2 = r * r; const r4 = r2 * r2; return r4 * r4; };

class Board {
  constructor(days, groups) {
    this.days = days;
    this.groups = groups; // [{units, slots}]
    this.reload();
  }
  reload() {
    for (const d of this.days) d.load = d.base;
    for (const g of this.groups) g.units.forEach((u, i) => { this.days[g.slots[i]].load += u.mins; });
  }
  cost() {
    let c = 0;
    for (const d of this.days) c += pain(ratio(d));
    return c;
  }
  // The heaviest day that the plan has a hand in. One that the student filled alone must not pass for the measure of the rest.
  peak() {
    let r = 0;
    for (const d of this.days) if (d.load > d.own) r = Math.max(r, ratio(d));
    return r;
  }
  // The same, of the days that this board itself has put something on.
  top() { return this.days.reduce((r, d) => (d.load > d.base ? Math.max(r, ratio(d)) : r), 0); }
  // How often a lecture stands on a day that has one of the same subject already.
  twice() { return this.groups.reduce((n, g) => n + new Set(g.units.map((u) => u.lec)).size - new Set(g.slots).size, 0); }
  // Whether these ways together leave the days as light as they are: none above the heaviest of those they touch.
  light(ways) {
    const by = new Map(); for (const { shift } of ways) for (let k = 0; k < shift.length; k += 2) by.set(shift[k], (by.get(shift[k]) || 0) + shift[k + 1]);
    let was = 0; let is = 0; for (const [j, more] of by) { was = Math.max(was, ratio(this.days[j])); is = Math.max(is, ratio(this.days[j], more)); }
    return is <= was + EPS;
  }
  // Each subject evenly over the days, as far as no day is heavier for it: a sitting takes another day, or two of different
  // subjects change places. Of the groups only those that `may` be moved.
  mix(may, limit = 200) {
    let n = 0; const at = this.days.map((d) => (d.cap > 0 ? n++ : n)); // its place among the open days
    const groups = this.groups.filter(may).map((g) => { const lo = at[Math.min(...g.units.map((u) => u.lo))]; const span = at[Math.max(...g.units.map((u) => u.hi))] - lo + 1; return { g, want: g.units.map((u, k) => lo + (k / g.units.length) * span) }; });
    const off = (x, i, j) => (at[j] - x.want[i]) ** 2; const DOUBLE = 4; // two of one subject on a day are worth two days' distance
    const key = (a, b) => a * this.days.length + b;
    const look = (x) => { // its ways, the best for it first, and each by where it goes from and to
      const { slots } = x.g; const on = new Map(); for (const j of slots) on.set(j, (on.get(j) || 0) + 1);
      x.ways = [...on.keys()].flatMap((a) => this.ways(x.g, a).map((w) => {
        let gain = ((on.get(a) === 1) - !on.has(w.b)) * DOUBLE + off(x, w.to, w.b) - off(x, w.to, slots[w.to]); for (let i = w.from; i !== w.to; i += w.dir) gain += off(x, i, slots[i + w.dir]) - off(x, i, slots[i]);
        return { w, a, gain };
      })).sort((p, q) => p.gain - q.gain);
      x.by = new Map(x.ways.map((p) => [key(p.a, p.w.b), p]));
    };
    groups.forEach(look);
    for (let step = 0; step < limit; step++) {
      let best = null; let least = -EPS;
      for (const x of groups) {
        const others = groups.filter((y) => y !== x && y.ways.length); const most = Math.min(0, ...others.map((y) => y.ways[0].gain));
        for (const p of x.ways) {
          if (p.gain >= 0 || p.gain + most >= least) break;
          if (p.gain < least && this.light([p.w])) { best = [[x, p.w]]; least = p.gain; }
          for (const y of others) { const q = y.by.get(key(p.w.b, p.a)); if (q && p.gain + q.gain < least && this.light([p.w, q.w])) { best = [[x, p.w], [y, q.w]]; least = p.gain + q.gain; } }
        }
      }
      if (!best) return;
      for (const [x, w] of best) { this.take(w); look(x); }
    }
  }
  // Every way one of group g's sittings can leave day a: it goes to day b, and the lectures between shift by one
  // so that their order holds. Each way is kept with the minutes every day gains or loses, until the group moves.
  ways(g, a) {
    if (!g.ways) g.ways = new Map();
    let list = g.ways.get(a);
    if (list) return list;
    list = [];
    g.ways.set(a, list);
    const { units, slots } = g;
    if (slots.some((j, i) => i && j < slots[i - 1])) return list; // kept as laid: some are not taught yet
    for (const dir of [1, -1]) {
      // `p` is the sitting on its way: first the one at the edge of day a, then each one that is passed.
      let p = dir > 0 ? slots.lastIndexOf(a) : slots.indexOf(a);
      const from = p; const settled = []; // day, minutes, day, minutes ...
      let came = 0; // minutes that arrived on the day p leaves
      let open = true;
      for (let b = a + dir; open && b >= 0 && b < this.days.length; b += dir) {
        while (dir > 0 ? slots[p + 1] < b : slots[p - 1] > b) {
          const to = slots[p + dir]; const u = units[p];
          if (to > u.hi || to < u.lo) { open = false; break; }
          if (to !== slots[p]) { if (came !== u.mins) settled.push(slots[p], came - u.mins); came = u.mins; }
          p += dir;
        }
        const u = units[p];
        if (!open || b > u.hi || b < u.lo) break;
        if (this.days[b].cap <= 0) continue;
        list.push({ g, b, from, to: p, dir, shift: came === u.mins ? [...settled, b, u.mins] : [...settled, slots[p], came - u.mins, b, u.mins] });
      }
    }
    return list;
  }
  take({ g, b, from, to, dir, shift }) {
    for (let k = 0; k < shift.length; k += 2) this.days[shift[k]].load += shift[k + 1];
    for (let i = from; i !== to; i += dir) g.slots[i] = g.slots[i + dir];
    g.slots[to] = b;
    g.ways = null;
  }
  // Move sittings off the heaviest days while that lowers the total discomfort.
  relax(limit = 400) {
    for (let step = 0; step < limit; step++) {
      const heavy = this.days.map((d, j) => [ratio(d), j]).filter(([, j]) => this.days[j].load > this.days[j].base)
        .sort((x, y) => y[0] - x[0]).slice(0, 6);
      let best = null; let bestGain = -1e-12;
      for (const [from, a] of heavy) {
        for (const g of this.groups) {
          if (!g.slots.includes(a)) continue;
          for (const way of this.ways(g, a)) {
            if (ratio(this.days[way.b]) >= from) continue;
            let gain = 0;
            for (let k = 0; k < way.shift.length; k += 2) { const d = this.days[way.shift[k]]; gain += pain(ratio(d, way.shift[k + 1])) - pain(ratio(d)); }
            if (gain < bestGain - (best ? 1e-15 : 0)) { best = way; bestGain = gain; }
          }
        }
        if (best) break; // the heaviest day that can be helped goes first
      }
      if (!best) return;
      this.take(best);
    }
  }
}

function groupBy(units) {
  const m = new Map();
  for (const u of units) (m.get(lineOf(u)) || m.set(lineOf(u), []).get(lineOf(u))).push(u);
  for (const list of m.values()) list.sort(byOrder);
  return m;
}

// Lightest load: the least flexible sitting picks first and takes the lightest day it can use. Among
// equally light days it takes the one nearest to an even spacing of its subject, which `soon` begins at the first day.
function layLight(days, units, keep, soon = false) {
  const mid = soon ? 0 : 0.5;
  const groups = [];
  const seats = new Map();
  const order = [];
  for (const [subj, list] of groupBy(units)) {
    const g = { subj, units: list, slots: [] };
    groups.push(g);
    seats.set(g, []);
    const lo = Math.min(...list.map((u) => u.lo));
    const hi = Math.max(...list.map((u) => u.hi));
    list.forEach((u, k) => order.push({ g, u, k, ideal: lo + ((k + mid) / list.length) * (hi - lo + 1) - mid }));
  }
  order.sort((a, b) => a.u.hi - b.u.hi || (b.u.hi - b.u.lo < a.u.hi - a.u.lo ? 1 : -1) || b.u.mins - a.u.mins);
  const waiting = [];
  for (const e of order) {
    const d = keep && e.u.day !== undefined ? days[e.u.day] : null;
    if (d && d.cap > 0 && e.u.day >= e.u.lo && e.u.day <= e.u.hi) { d.load += e.u.mins; seats.get(e.g).push([e.u, e.u.day]); } else waiting.push(e);
  }
  for (const { g, u, ideal } of waiting) {
    let best = -1; let bestKey = null;
    for (let j = u.lo; j <= u.hi; j++) {
      if (days[j].cap <= 0) continue;
      const key = [Math.round(ratio(days[j], u.mins) * 50), Math.abs(j - ideal)];
      if (!bestKey || key[0] < bestKey[0] || (key[0] === bestKey[0] && key[1] < bestKey[1] - EPS)) { best = j; bestKey = key; }
    }
    days[best].load += u.mins;
    seats.get(g).push([u, best]);
  }
  for (const g of groups) {
    const list = seats.get(g);
    const inOrder = assign(g.units, list.map(([, j]) => j));
    // Lectures not taught yet can make a plain re-ordering impossible; then each keeps its own day.
    g.slots = inOrder || g.units.map((u) => list.find(([x]) => x === u)[1]);
  }
  return new Board(days, groups);
}

// Finish early: from the lightest schedule, fill each day in turn, up to a comfortable level, with what stands on the days
// after it. A day that cannot be any lighter stays as it is, and is no reason to fill the others as much.
function pullEarly({ days, groups }) {
  for (const g of groups) { g.at = 0; g.ways = null; }
  days.forEach((d, j) => {
    if (d.cap <= 0) return;
    for (;;) {
      for (const g of groups) while (g.slots[g.at] <= j) g.at++;
      const open = groups.filter((g) => g.at < g.units.length && g.units[g.at].lo <= j && ratio(d, g.units[g.at].mins) <= CALM + EPS);
      if (!open.length) return;
      // The subject furthest behind an even pace to its own deadline goes next: this mixes subjects.
      const [g] = open.sort((x, y) => urgency(y, j) - urgency(x, j) || x.units[x.at].hi - y.units[y.at].hi);
      const u = g.units[g.at];
      days[g.slots[g.at]].load -= u.mins; d.load += u.mins; g.slots[g.at] = j;
    }
  });
}
function urgency(g, j) {
  const left = g.units.slice(g.at).reduce((s, u) => s + u.mins, 0);
  return left / (g.units[g.units.length - 1].hi - j + 1);
}

function lay(input, prefs, buffers, finals) {
  const days = buildDays({ ...input, prefs });
  const reviews = [];
  for (const s of input.subjects) {
    const mins = finals[s.id];
    const buffer = buffers[s.id];
    if (!mins || !buffer) continue;
    const j = deadline(s, days, 0);
    if (j < 0) continue;
    days[j].base += mins; days[j].load += mins;
    reviews.push({ subj: s.id, day: j, mins });
  }
  const units = []; const unplaced = []; const held = [];
  const t0 = num(input.today);
  for (const s of input.subjects) {
    const hi = deadline(s, days, buffers[s.id]);
    const mine = input.units.filter((u) => u.subj === s.id).sort(byOrder);
    if (hi < 0) {
      // No other day is left before the exam. Then a full day or a late hour closes today to everything but this.
      for (const u of mine) {
        if (!days[0].time || (u.from && num(u.from) > t0)) { unplaced.push(u); continue; }
        days[0].base += u.mins; days[0].load += u.mins; held.push(...splitUnit(u, Math.max(25, prefs.split)));
      }
      continue;
    }
    // Cut a lecture only when it is longer than one sitting, or than the student's usual day.
    const caps = days.slice(0, hi + 1).map((d) => d.cap).filter((c) => c > 0).sort((a, b) => a - b);
    const max = Math.max(25, Math.min(prefs.split, caps[caps.length >> 1]));
    const floors = {};
    for (const u of mine) {
      // A lecture cannot be studied before it is taught, nor before the one that precedes it.
      const from = u.from ? Math.max(0, num(u.from) - t0) : 0;
      const floor = floors[lineOf(u)] = Math.max(floors[lineOf(u)] || 0, from);
      // One taught in the last days before the exam takes the days that were kept free for it.
      const end = floor > hi ? deadline(s, days, 0) : hi;
      if (from > end) { unplaced.push(u); continue; } // no open day is left between the day it is given and the exam
      let lo = Math.min(floor, end);
      while (lo < end && days[lo].cap <= 0) lo++;
      for (const part of splitUnit(u, max)) {
        const day = part.day ? num(part.day) - t0 : undefined;
        units.push({ ...part, lo, hi: end, day: day >= 0 ? day : undefined });
      }
    }
  }
  if (!units.length) return { days, board: new Board(days, []), unplaced, held, finals: reviews };
  const fresh = () => days.map((d) => ({ ...d, load: d.base }));
  let board = layLight(fresh(), units, false);
  board.relax();
  if (input.keep) {
    // Prefer the schedule the student already knows, unless starting over is clearly lighter.
    const same = layLight(fresh(), units, true);
    same.relax();
    if (same.peak() <= Math.max(EASY, board.peak() * 1.05) + EPS) board = same;
  } else if (prefs.pace === 'early') pullEarly(board);
  return { days: board.days, board, unplaced, held, finals: reviews };
}

// The lectures the student has for a week: spread until its last day as lightly as can be, all subjects together, on top of what
// stands there. Each gets its day in `had`. The week takes no more than its days have time for: the last lectures of the longest
// subjects are the ones that go on after it. One that the student moved past it stays there.
function layWeek(days, lines, keep) {
  let last = 0;
  const units = lines.flatMap((l) => {
    let hi = l.end; while (hi >= 0 && days[hi].cap <= 0) hi--;
    last = Math.max(last, hi);
    return l.units.filter((u) => u.lo <= hi && u.had <= hi).map((u, rank) => { let { lo } = u; while (days[lo].cap <= 0) lo++; return { ...u, lo, hi, rank, of: u, day: u.had >= lo ? u.had : undefined }; });
  }).sort((a, b) => a.rank - b.rank);
  const open = days.slice(0, last + 1); const spread = (n, kept) => layLight(open.map((d) => ({ ...d, base: d.load })), units.slice(0, n), kept, true);
  // As many as the days have time for: nearly always all of them.
  let room = open.reduce((m, d) => m + Math.max(0, d.cap - d.load), 0); let most = 0;
  while (most < units.length && (room -= units[most].mins) >= -EPS) most++;
  let board = null; let n = 0;
  for (let k = most; n < most; k = (n + most + 1) >> 1) { const b = spread(k, false); b.relax(); if (b.top() <= 1 + EPS) { board = b; n = k; } else most = k - 1; }
  board?.mix(() => true);
  // What the student already knows stays as it is, unless the days would be clearly lighter anew, or the subjects clearly better mixed.
  if (keep && units.slice(0, n).some((u) => u.day !== undefined)) {
    const good = (b) => b.top() <= Math.min(1, Math.max(EASY, board.top() * 1.05)) + EPS && b.twice() <= board.twice() + 1; const fresh = (g) => g.units.every((u) => u.day === undefined);
    const same = spread(n, true); same.mix(fresh); if (!good(same)) { same.relax(); same.mix(fresh); }
    if (good(same)) board = same;
  }
  for (const u of units) u.of.had = -1;
  for (const g of board?.groups || []) g.units.forEach((u, i) => { u.of.had = g.slots[i]; });
  for (const u of units) if (u.of.had < 0) u.of.lo = u.hi + 1;
}

// The lectures of subjects that have no exam, laid after everything else has its place. Each subject goes at the pace
// the student chose for it, into the room that is left on a comfortable day: so they wait while the exams need the time,
// and no day is ever heavy because of them. A lecture stays on the day it has as long as that day is good, which also
// keeps what the student gained by working ahead. A day that was missed is not made up for: its lecture moves on, and
// the ones after it move with it. Those that are for a week (`by`) have their days before the others.
function layFree(days, input, prefs) {
  const t0 = num(input.today); const fixed = input.fixed || {};
  // Of a week, as it usually is or as it is in Ramadan: its widest day, and the longest sitting.
  const weekOf = (caps) => { const week = caps.filter((c, i) => c > 0 && !prefs.off.includes(i)).sort((a, b) => a - b); return { widest: week[week.length - 1] || 0, sitting: Math.max(25, Math.min(prefs.split, week[week.length >> 1] || prefs.split)) }; };
  const usual = weekOf(prefs.cap); const fast = prefs.fast ? weekOf(prefs.fast) : usual; const shut = !usual.widest && !fast.widest;
  const at = (j) => (fast !== usual && fastDay(fromNum(t0 + j)) ? fast : usual);
  const dayAt = (j) => {
    while (days.length <= j) { const date = fromNum(t0 + days.length); days.push(newDay(date, capacityOf(date, prefs), fixed[date])); }
    return days[j];
  };
  const lines = input.free.map((s) => {
    let lo = 0; const end = s.by ? Math.min(WEEKS, num(s.by) - t0) : -1; let { sitting } = usual;
    for (let j = 0; fast !== usual && j <= end; j++) sitting = Math.min(sitting, at(j).sitting); // a week in Ramadan
    const units = input.units.filter((u) => u.subj === s.id).sort(byOrder).flatMap((u) => {
      lo = Math.max(lo, u.from ? num(u.from) - t0 : 0);
      return splitUnit(u, sitting).map((x) => ({ ...x, lo, had: input.keep && x.day ? num(x.day) - t0 : -1 }));
    });
    // `credit` is how many lectures it may begin: it grows by `gain` with every study day, and never piles up.
    const gain = (s.rate || PACE) / 2; const most = Math.max(1, gain);
    const mine = (input.learned || []).filter((l) => l.subj === s.id); const before = mine.filter((l) => l.date < input.today).reduce((d, l) => (l.date > d ? l.date : d), '');
    const today = mine.filter((l) => l.date === input.today).length; const waited = before ? t0 - num(before) : Infinity;
    return { subj: s.id, units, slots: [], gain, credit: Math.min(most, gain * waited) - gain, today, last: -1, end };
  }).sort((a, b) => (b.end >= 0) - (a.end >= 0));
  // On a comfortable day; a sitting that no day can hold in comfort takes an empty one.
  const room = (d, mins, { widest }) => shut || d.load + mins <= d.cap * CALM + EPS || (mins > widest * CALM && (d.load + mins <= d.cap + EPS || (mins > widest && d.cap === widest && !d.load)));
  const soon = lines.filter((l) => l.end >= 0); if (soon.length) { dayAt(Math.max(...soon.map((l) => l.end))); layWeek(days, soon, input.keep); }
  // First the lectures that have a day.
  for (const l of lines) {
    for (const u of l.units) {
      const d = u.had >= u.lo && u.had < FAR ? dayAt(u.had) : null;
      if (!d || (d.cap <= 0 && !shut) || !(d.load + u.mins <= d.cap + EPS || room(d, u.mins, at(u.had)))) break;
      d.load += u.mins; l.slots.push(u.had);
    }
    l.last = l.start = Math.max(-1, ...l.slots);
  }
  // Then the rest, a day at a time.
  const next = (l) => l.units[l.slots.length];
  let open = lines.filter(next);
  for (let j = 0; open.length && j < FAR; j++) {
    const d = dayAt(j); const week = at(j);
    if (d.cap <= 0 && !shut) continue;
    for (const l of open) {
      // A sitting that is longer than those of Ramadan is cut there, not put off until it is over.
      const long = next(l); if (week !== usual && long.mins >= fast.sitting + 5) l.units.splice(l.slots.length, 1, ...splitUnit(long, fast.sitting));
      // What is given week by week is studied before the next ones come, even where that takes more than the usual pace.
      let gain = l.gain; const due = []; let after = null;
      for (let i = l.slots.length; i < l.units.length && !after; i++) if (l.units[i].lo <= j) due.push(l.units[i].lec); else after = l.units[i];
      if (after && due.length) { let n = 0; for (let k = j; k < after.lo; k++) if (dayAt(k).cap > 0) n++; gain = Math.max(gain, new Set(due).size / Math.max(1, n)); }
      l.here = new Set(l.units.filter((u, i) => l.slots[i] === j && !u.o).map((u) => u.lec)).size + (j ? 0 : l.today);
      l.credit = Math.max(0, Math.min(Math.max(1, gain), l.credit + gain) - l.here);
    }
    for (;;) {
      // Whoever has the least on this day goes first, and among those whoever has waited longest.
      const [l] = open.filter((x) => { const u = next(x); return u && j >= x.start && j >= u.lo && j >= u.had && (u.o || x.credit > 1 - EPS) && room(d, u.mins, week); }).sort((a, b) => a.here - b.here || a.last - b.last);
      if (!l) break;
      const u = next(l); d.load += u.mins; l.slots.push(j); l.last = j;
      if (!u.o) { l.credit -= 1; l.here++; }
    }
    open = open.filter(next);
  }
  for (const l of open) while (next(l)) l.slots.push(FAR - 1); // never the case; and if it were, nothing is lost
  // Short reviews go on for a while after the last lecture.
  if (prefs.spaced) dayAt(Math.max(0, ...lines.map((l) => l.last)) + REVIEW_GAPS[REVIEW_GAPS.length - 1] + 4);
  return lines;
}

// Two parts of one lecture that met on the same day are one sitting again.
function sittings(units, slots, split) {
  const out = [];
  units.forEach((u, i) => {
    const j = slots[i]; const prev = out[out.length - 1];
    if (prev && prev.j === j && prev.u.lec === u.lec && prev.u.n === u.n && prev.u.o + prev.u.mins === u.o && prev.u.mins + u.mins <= split) prev.u = { ...prev.u, mins: prev.u.mins + u.mins };
    else out.push({ u, j });
  });
  return out;
}

// Short reviews of what was just learned. They only ever use room that is left over.
function layReviews(days, learned, subjects, unitsBySubject, doneReviews, today) {
  const t0 = num(today);
  const slots = new Map();
  let skipped = 0;
  for (const s of subjects) {
    const last = s.exam ? deadline(s, days, 0) : days.length - 1;
    if (last < 0) continue;
    const lastPart = new Map(); // a lecture is learned when its last sitting is
    for (const l of learned.filter((x) => x.subj === s.id)) lastPart.set(l.lec, { lec: l.lec, day: num(l.date) - t0, mins: l.mins, level: l.level, said: l.said });
    for (const { u, j } of unitsBySubject.get(s.id) || []) {
      const old = lastPart.get(u.lec);
      lastPart.set(u.lec, { lec: u.lec, day: Math.max(j, old ? old.day : -Infinity), mins: u.t || u.mins, level: u.level, said: u.said });
    }
    // The hard ones choose their place first.
    for (const l of [...lastPart.values()].sort((a, b) => (b.level === 1) - (a.level === 1) || a.day - b.day)) {
      const start = l.level === 1 && l.said ? Math.max(l.day, num(l.said) - t0) : l.day;
      reviewsOf(l.level).forEach(([gap, stage], nth) => {
        if (doneReviews.has(`${l.lec}:${stage}`)) return;
        const due = start + gap;
        if (due < -3 || due > last) { if (due > last && !nth) skipped++; return; }
        const mins = Math.max(5, Math.min(15, Math.round((l.mins * 0.2) / 5) * 5));
        for (let j = Math.max(0, due); j <= Math.min(last, due + 3); j++) {
          const d = days[j];
          if (d.cap <= 0 || (d.load + mins) / d.cap > CALM) continue;
          const key = `${s.id}@${j}`;
          const slot = slots.get(key) || { subj: s.id, day: j, mins: 0, refs: [] };
          if (slot.mins + mins > 40) continue;
          slot.mins += mins; slot.refs.push({ lec: l.lec, stage });
          slots.set(key, slot);
          d.load += mins;
          return;
        }
        if (!nth) skipped++;
      });
    }
  }
  return { reviews: [...slots.values()].sort((a, b) => a.day - b.day), skipped };
}

// The whole plan.
//   subjects  [{id, exam, buffer = 1, final = 60}]      units  what is still to study
//   free      [{id, rate, by}] subjects without an exam. They never change the plan of those that have one
//   fixed     {date: minutes} that will not move        did    {date: minutes} already done
//   left      minutes left today, or null
//   learned   [{lec, subj, date, mins, level, said}] already studied; reviewed  Set of 'lec:stage' already reviewed
export function makePlan(input) {
  const prefs = { ...DEFAULTS, ...input.prefs };
  const subjects = input.subjects.filter((s) => s.exam > input.today); const free = input.free || [];
  const known = new Set([...subjects, ...free].map((s) => s.id));
  const over = input.units.filter((u) => !known.has(u.subj));
  const data = { ...input, subjects };
  const buffers = Object.fromEntries(subjects.map((s) => [s.id, s.buffer ?? 1]));
  const finals = Object.fromEntries(subjects.map((s) => [s.id, s.final ?? 60]));
  if (!known.size) return { items: [], reviews: [], finals: [], days: [], unplaced: over, peak: 0, dropped: [], skipped: 0 };

  let laid = lay(data, prefs, buffers, finals);
  const dropped = [];
  // A free day before the exam is a luxury. When keeping them all makes a crunch, see how light the days
  // could be without any, then give back every one that costs nothing.
  if (laid.board.peak() > LIMIT + EPS && subjects.some((s) => buffers[s.id])) {
    const none = Object.fromEntries(subjects.map((s) => [s.id, 0]));
    const bare = lay(data, prefs, none, finals);
    if (bare.board.peak() < laid.board.peak() - 0.01) {
      const goal = Math.max(LIMIT, bare.board.peak() + 0.01);
      const given = { ...none };
      laid = bare;
      // The latest exam gets its day back first: it has the most room.
      for (const s of [...subjects].sort((x, y) => (x.exam > y.exam ? -1 : 1))) {
        if (!buffers[s.id]) continue;
        const trial = lay(data, prefs, { ...given, [s.id]: buffers[s.id] }, finals);
        if (trial.board.peak() <= goal) { given[s.id] = buffers[s.id]; laid = trial; } else dropped.push(s.id);
      }
    }
  }

  const { board, days } = laid;
  board.reload();
  const items = []; const bySubject = new Map();
  let peak = days.reduce((m, d) => (d.load > d.own ? Math.max(m, weight(d)) : m), 0);
  const take = (groups) => {
    for (const g of groups) {
      const mine = sittings(g.units, g.slots, prefs.split);
      for (const { u, j } of mine) items.push({ ...u, date: days[j].date });
      bySubject.set(g.subj, mine);
    }
  };
  const again = (list) => (prefs.spaced ? layReviews(days, input.learned || [], list, bySubject, input.reviewed || new Set(), input.today) : { reviews: [], skipped: 0 });
  take(board.groups); take([...groupBy(laid.held)].map(([subj, units]) => ({ subj, units, slots: units.map(() => 0) })));
  let { reviews, skipped } = again(subjects);
  if (free.length) {
    const lines = layFree(days, input, prefs); take(lines);
    for (const l of lines) for (const j of l.slots) if (days[j].cap > 0) peak = Math.max(peak, weight(days[j]));
    const more = again(free); reviews = [...reviews, ...more.reviews]; skipped += more.skipped;
  }
  return {
    items: items.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : byOrder(a, b))),
    reviews: reviews.map((r) => ({ ...r, date: days[r.day].date })),
    finals: laid.finals.map((r) => ({ ...r, date: days[r.day].date })),
    // Of each day what is still to be done: `cap` is the time left for it, `own` the student's own tasks in it.
    days: days.map((d) => ({ date: d.date, cap: Math.max(0, d.cap - d.did), time: d.time, late: d.late, own: d.own - d.did, load: d.load - d.did, ratio: weight(d) })),
    unplaced: [...laid.unplaced, ...over],
    peak,
    dropped,
    skipped,
  };
}

// How long can the student wait? The last start date that still avoids a crunch, and what waiting costs.
export function safeStart(all) {
  const loose = new Set((all.free || []).map((s) => s.id)); // they can always wait
  const input = loose.size ? { ...all, free: [], units: all.units.filter((u) => !loose.has(u.subj)) } : all;
  const now = makePlan(input);
  const exams = input.subjects.filter((s) => !s.soft && s.exam > input.today && input.units.some((u) => u.subj === s.id));
  if (!exams.length) return { days: Infinity, now, date: null };
  if (now.peak > LIMIT + EPS || now.unplaced.length) return { days: -1, now, date: null };
  const first = Math.min(...exams.map((s) => num(s.exam))) - num(input.today);
  const shifted = (k) => {
    const today = fromNum(num(input.today) + k);
    const p = makePlan({ ...input, today, left: k ? null : input.left });
    return p.unplaced.length ? Infinity : p.peak;
  };
  let lo = 0; let hi = first; // lo is safe, hi is not
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (shifted(mid) <= LIMIT + EPS) lo = mid; else hi = mid;
  }
  return { days: lo, now, date: fromNum(num(input.today) + lo), skipToday: first > 1 ? shifted(1) : Infinity };
}

// Breathing room before each exam: minutes the student has minus minutes the plan needs until then. The student's own
// tasks beyond a day's time take nothing from the other days.
export function cushions(input, plan) {
  const prefs = { ...DEFAULTS, ...input.prefs };
  const free = new Set((input.free || []).map((s) => s.id)); const loose = {}; // minutes that can wait until after it
  if (free.size) for (const x of [...plan.items, ...plan.reviews]) if (free.has(x.subj)) loose[x.date] = (loose[x.date] || 0) + x.mins;
  return input.subjects.filter((s) => !s.soft && s.exam > input.today).map((s) => {
    let have = 0; let need = 0;
    for (const d of plan.days) if (d.date < s.exam) { have += d.cap; need += d.load - d.own + Math.min(d.own, d.cap) - (loose[d.date] || 0); }
    return { id: s.id, exam: s.exam, have, need, free: have - need, off: prefs.off };
  });
}

// What would make a crunch go away.
export function remedies(input, plan) {
  if (plan.peak <= LIMIT + EPS) return null;
  const worst = plan.days.filter((d) => d.load > d.own).reduce((a, b) => (b.ratio > a.ratio ? b : a));
  const extra = worst.late ? 0 : Math.ceil((worst.load - worst.time) / 5) * 5; // more time a day gives nothing to a late evening
  const loose = new Set((input.free || []).map((s) => s.id));
  const mins = input.units.filter((u) => !loose.has(u.subj)).map((u) => u.mins).sort((a, b) => a - b);
  const usual = mins[mins.length >> 1] || 45;
  const shorter = Math.floor(usual / plan.peak / 5) * 5;
  return { extra, usual, shorter: shorter >= 15 ? shorter : null };
}
