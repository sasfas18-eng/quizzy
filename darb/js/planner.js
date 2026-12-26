// The planner: spreads every subject's lectures over the days before its own exam, all subjects
// together, so the heaviest day is as light as it can be. Pure functions: no storage, no page.
//
// Words used here
//   unit      one sitting of one lecture: {id, subj, n, o, mins, from?, day?}
//             n = the lecture's place in its subject, o = minutes already covered by earlier parts
//   ratio     a day's minutes / the minutes the student said they have that day. Above LIMIT = a crunch
import { num, fromNum, dow } from './dates.js';

export const CALM = 0.9; // up to here a day is fine; from here to 1 it is full; above it, full
export const LIMIT = 1.05; // a few minutes over the day's time is not a crunch yet; more than this is
const EASY = 0.75; // a schedule this light is not worth disturbing
export const REVIEW_GAPS = [2, 7]; // days after a lecture when a short review pays most
const EPS = 1e-9;
const MAX_DAYS = 400;

export const DEFAULTS = {
  cap: [180, 180, 180, 180, 120, 120, 180], // minutes per weekday, Sunday first
  off: [], // weekdays never used
  except: [], // single dates never used
  examDay: 0.5, // an exam takes this much out of its own day
  pace: 'light', // 'light' = lowest daily load; 'early' = finish sooner at a comfortable load
  split: 90, // a longer lecture is cut into sittings
  spaced: true,
};

export const state = (r) => (r > LIMIT + EPS ? 'crunch' : r > CALM + EPS ? 'full' : 'calm');

export function capacityOf(date, prefs) {
  const p = { ...DEFAULTS, ...prefs };
  if (p.off.includes(dow(date)) || p.except.includes(date)) return 0;
  return Math.max(0, p.cap[dow(date)] || 0);
}

// Days from today to the last exam, each with its capacity and what already sits on it.
function buildDays({ today, left = null, subjects, fixed = {}, prefs }) {
  const t0 = num(today);
  const last = Math.max(t0, ...subjects.map((s) => num(s.exam)));
  const count = Math.min(MAX_DAYS, last - t0 + 1);
  const exams = new Set(subjects.filter((s) => !s.soft).map((s) => s.exam));
  return Array.from({ length: count }, (_, j) => {
    const date = fromNum(t0 + j);
    const used = fixed[date] || 0;
    let cap = capacityOf(date, prefs);
    if (cap && exams.has(date)) cap = Math.round(cap * (1 - prefs.examDay));
    // Late in the evening, today holds only what is left of it.
    if (j === 0 && left !== null) cap = Math.min(cap, used + left);
    if (cap - used < 15 && j === 0 && left !== null) cap = 0;
    return { date, cap, base: used, load: used };
  });
}

// A closed day (rest, or an evening with no time left) is a problem only if the plan itself puts work on it;
// what the student placed or finished there is their own business.
const ratio = (d, extra = 0) => (d.cap > 0 ? (d.load + extra) / d.cap : d.load + extra > d.base ? Infinity : 0);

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
  peak() {
    let r = 0;
    for (const d of this.days) if (d.load > 0) r = Math.max(r, ratio(d));
    return r;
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
// equally light days it takes the one nearest to an even spacing of its subject.
function layLight(days, units, keep) {
  const groups = [];
  const seats = new Map();
  const order = [];
  for (const [subj, list] of groupBy(units)) {
    const g = { subj, units: list, slots: [] };
    groups.push(g);
    seats.set(g, []);
    const lo = Math.min(...list.map((u) => u.lo));
    const hi = Math.max(...list.map((u) => u.hi));
    list.forEach((u, k) => order.push({ g, u, k, ideal: lo + ((k + 0.5) / list.length) * (hi - lo + 1) - 0.5 }));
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

// Finish early: walk the days in order and fill each to the same comfortable level, nearest exam first.
function layEarly(days, units, level) {
  const groups = [...groupBy(units)].map(([subj, list]) => ({ subj, units: list, slots: [], at: 0 }));
  days.forEach((d, j) => {
    if (d.cap <= 0) return;
    for (;;) {
      const open = groups.filter((g) => g.at < g.units.length && g.units[g.at].lo <= j && j <= g.units[g.at].hi);
      if (!open.length) return;
      // The subject furthest behind an even pace to its own deadline goes next: this mixes subjects.
      open.sort((a, b) => urgency(b, j) - urgency(a, j) || a.units[a.at].hi - b.units[b.at].hi);
      const g = open.find((x) => ratio(d, x.units[x.at].mins) <= level + EPS);
      const forced = open.find((x) => x.units[x.at].hi === j);
      const pick = g || forced;
      if (!pick) return;
      d.load += pick.units[pick.at].mins;
      pick.slots.push(j);
      pick.at++;
    }
  });
  return groups.every((g) => g.at === g.units.length) ? new Board(days, groups) : null;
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
  const units = []; const unplaced = [];
  const t0 = num(input.today);
  for (const s of input.subjects) {
    const hi = deadline(s, days, buffers[s.id]);
    const mine = input.units.filter((u) => u.subj === s.id).sort(byOrder);
    if (hi < 0) { unplaced.push(...mine); continue; }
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
  if (!units.length) return { days, board: new Board(days, []), unplaced, finals: reviews };
  const fresh = () => days.map((d) => ({ ...d, load: d.base }));
  let board = layLight(fresh(), units, false);
  board.relax();
  if (input.keep) {
    // Prefer the schedule the student already knows, unless starting over is clearly lighter.
    const same = layLight(fresh(), units, true);
    same.relax();
    if (same.peak() <= Math.max(EASY, board.peak() * 1.05) + EPS) board = same;
  } else if (prefs.pace === 'early') {
    const early = layEarly(fresh(), units, Math.max(CALM, board.peak()));
    if (early && early.peak() <= Math.max(CALM, board.peak()) + 0.02) board = early;
  }
  return { days: board.days, board, unplaced, finals: reviews };
}

// Short reviews of what was just learned. They only ever use room that is left over.
function layReviews(days, learned, subjects, unitsBySubject, doneReviews, today) {
  const t0 = num(today);
  const slots = new Map();
  let skipped = 0;
  for (const s of subjects) {
    const last = deadline(s, days, 0);
    if (last < 0) continue;
    const lastPart = new Map(); // a lecture is learned when its last sitting is
    for (const l of learned.filter((x) => x.subj === s.id)) lastPart.set(l.lec, { lec: l.lec, day: num(l.date) - t0, mins: l.mins, open: false });
    for (const { u, j } of unitsBySubject.get(s.id) || []) {
      const old = lastPart.get(u.lec);
      lastPart.set(u.lec, { lec: u.lec, day: Math.max(j, old ? old.day : -Infinity), mins: u.t || u.mins, open: true });
    }
    for (const l of [...lastPart.values()].sort((a, b) => a.day - b.day)) {
      REVIEW_GAPS.forEach((gap, stage) => {
        if (doneReviews.has(`${l.lec}:${stage}`)) return;
        const due = l.day + gap;
        if (due < -3 || due > last) { if (due > last && stage === 0) skipped++; return; }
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
        if (stage === 0) skipped++;
      });
    }
  }
  return { reviews: [...slots.values()].sort((a, b) => a.day - b.day), skipped };
}

// The whole plan.
//   subjects  [{id, exam, buffer = 1, final = 60}]      units  what is still to study
//   fixed     {date: minutes} that will not move        left   minutes left today, or null
//   learned   [{lec, subj, date, mins}] already studied reviewed  Set of 'lec:stage' already reviewed
export function makePlan(input) {
  const prefs = { ...DEFAULTS, ...input.prefs };
  const subjects = input.subjects.filter((s) => s.exam > input.today);
  const over = input.units.filter((u) => !subjects.some((s) => s.id === u.subj));
  const data = { ...input, subjects };
  const buffers = Object.fromEntries(subjects.map((s) => [s.id, s.buffer ?? 1]));
  const finals = Object.fromEntries(subjects.map((s) => [s.id, s.final ?? 60]));
  if (!subjects.length) return { items: [], reviews: [], finals: [], days: [], unplaced: over, peak: 0, state: 'calm', dropped: [], skipped: 0, heavy: [] };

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
  for (const g of board.groups) {
    const mine = [];
    g.units.forEach((u, i) => {
      const j = g.slots[i];
      const prev = mine[mine.length - 1];
      // Two parts of one lecture that met on the same day are one sitting again.
      if (prev && prev.j === j && prev.u.lec === u.lec && prev.u.n === u.n && prev.u.o + prev.u.mins === u.o && prev.u.mins + u.mins <= prefs.split) {
        prev.u = { ...prev.u, mins: prev.u.mins + u.mins };
      } else mine.push({ u, j });
    });
    for (const { u, j } of mine) items.push({ ...u, date: days[j].date });
    bySubject.set(g.subj, mine);
  }
  const peak = board.peak();
  const { reviews, skipped } = prefs.spaced
    ? layReviews(days, input.learned || [], subjects, bySubject, input.reviewed || new Set(), input.today)
    : { reviews: [], skipped: 0 };
  return {
    items: items.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : byOrder(a, b))),
    reviews: reviews.map((r) => ({ ...r, date: days[r.day].date })),
    finals: laid.finals.map((r) => ({ ...r, date: days[r.day].date })),
    days: days.map((d) => ({ date: d.date, cap: d.cap, load: d.load, ratio: ratio(d) })),
    unplaced: [...laid.unplaced, ...over],
    peak,
    state: state(peak),
    dropped,
    skipped,
    heavy: days.filter((d) => ratio(d) > LIMIT + EPS).map((d) => d.date),
  };
}

// How long can the student wait? The last start date that still avoids a crunch, and what waiting costs.
export function safeStart(input) {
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

// Breathing room before each exam: minutes the student has minus minutes the plan needs until then.
export function cushions(input, plan) {
  const prefs = { ...DEFAULTS, ...input.prefs };
  return input.subjects.filter((s) => !s.soft && s.exam > input.today).map((s) => {
    let have = 0; let need = 0;
    for (const d of plan.days) if (d.date < s.exam) { have += d.cap; need += Math.min(d.load, Math.max(d.cap, d.load)); }
    return { id: s.id, exam: s.exam, have, need, free: have - need, off: prefs.off };
  });
}

// What would make a crunch go away.
export function remedies(input, plan) {
  if (plan.peak <= LIMIT + EPS) return null;
  const worst = plan.days.filter((d) => d.cap > 0).reduce((a, b) => (b.ratio > a.ratio ? b : a));
  const extra = Math.ceil((worst.load - worst.cap) / 5) * 5;
  const mins = input.units.map((u) => u.mins).sort((a, b) => a - b);
  const usual = mins[mins.length >> 1] || 45;
  const shorter = Math.floor(usual / plan.peak / 5) * 5;
  return { extra, usual, shorter: shorter >= 15 ? shorter : null };
}
