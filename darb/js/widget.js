// The iPad's widget is an artifact of its own: the timer and the schedule on the Home Screen. It cannot read the
// student's account, so the page leaves a short schedule there, and a daily task carries it over. The widget's links
// come back here: its running clock, a lecture to open, or a finished session to keep. Its own code is in widget/.
import { add, hourWords, lectures, plainSpaces } from './dates.js';
import * as M from './model.js';
import { partOf, reviewed, subjectOf, titleOf } from './actions.js';
import { itsNumbers } from './jobs.js';
import { isOn } from './timer.js';
import { newDayOn, nowFor } from './ramadan.js';

const ROOM = 20; const DAYS = 10; // what the widget keeps
const GATES = 4; const LATE = 5; // of these: exams, and missed lectures before the coming ones

// An id may be long and hold any letter. A link to an artifact takes Latin letters, digits and hyphens only.
export function short(id) {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619) >>> 0;
  return h.toString(36);
}
const gateKey = (s) => short(`exam:${s.id}`);

const cut = (s, most) => {
  if (s.length <= most) return s;
  const head = s.slice(0, most - 1); const at = head.lastIndexOf(' ');
  return `${(at > most / 2 ? head.slice(0, at) : head).trim()}…`;
};
// The lecture in the fewest words, since the subject's name stands over it.
function nameOf(book, t) {
  if (t.kind === 'fin') return 'مراجعة ختامية';
  if (t.kind === 'rev') { const ns = reviewed(book, t); return !ns.length ? 'مراجعة سريعة' : ns.length > 4 ? `مراجعة ${lectures(ns.length)}` : `مراجعة ${ns.join('، ')}`; }
  const nos = itsNumbers(book, t); if (nos) return `${cut(t.title || 'مهمة', Math.max(14, 38 - nos.length))} (${nos})`; // «قراءة 60 صفحة (صفحة 1 إلى 20)»
  if (t.step) { const whole = `${t.title || 'مهمة'}: ${t.step}`; return whole.length <= 40 ? whole : `${cut(t.step, 24)} (${cut(t.title || 'مهمة', 14)})`; } // the step says what to do, so it is not the one cut short
  const part = /\d+/.exec(partOf(book, t)); if (t.kind !== 'lec') return `${cut(t.title || 'مهمة', part ? 31 : 40)}${part ? ` (جزء ${part[0]})` : ''}`;
  return `${t.title && t.title.length <= 24 ? t.title : `محاضرة ${t.n + 1}`}${part ? ` (جزء ${part[0]})` : ''}`;
}
const timeOf = (m) => (m === null || m === undefined ? '' : hourWords(m));

// Today's lectures come first, then a few that were missed, then the coming days and the nearest exams. What has no exam ahead is of
// the kind «free», and the student's own are of the kind «task»: the widget may hold an old schedule, and neither was missed.
export function feedOf(book, today) {
  const last = add(today, DAYS - 1);
  const open = M.tasksOf(book).filter((t) => !t.done && t.date >= today && t.date <= last).sort(M.taskOrder);
  const late = M.overdue(book, today); const gates = M.subjectsOf(book).filter((s) => s.exam && s.exam >= today).slice(0, GATES);
  const list = [...open.filter((t) => t.date === today), ...late.slice(0, LATE), ...open.filter((t) => t.date > today), ...late.slice(LATE)].slice(0, ROOM - gates.length);
  const line = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'string' ? plainSpaces(v) : v]));
  const items = [
    ...list.map((t) => { const s = subjectOf(book, t.subj); return line({ id: short(t.id), kind: t.kind === 'own' ? 'task' : M.isFree(s) ? 'free' : 'study', day: t.date, time: timeOf(t.at), subject: s ? cut(s.name, 40) : '', tone: s ? s.tone : 0, title: nameOf(book, t), mins: t.mins }); }),
    ...gates.map((s) => line({ id: gateKey(s), kind: 'exam', day: s.exam, time: timeOf(s.examAt), subject: cut(s.name, 40), tone: s.tone, title: 'اختبار', mins: 0 })),
  ];
  // The minutes of each day by the tone of their subject: «3-50 1-45».
  const days = Array.from({ length: DAYS }, (_, i) => {
    const day = add(today, i); const by = new Map();
    for (const t of open) if (t.date === day) { const tone = subjectOf(book, t.subj)?.tone || 0; by.set(tone, (by.get(tone) || 0) + t.mins); }
    return { day, load: [...by].map(([tone, mins]) => `${tone}-${mins}`).join(' ') };
  });
  return { newDay: newDayOn(book.prefs, add(today, 1)), items, days };
}

// ---- its links ----------------------------------------------------------------------------------
// #open-<key>  a lecture or an exam.
// #add         its invitation to fill an empty schedule.
// #run-        its clock, as it is now: <minutes><p if it waits, b if it is a break>-<the minute it began>-<the second it ends, or
//              the seconds left>-<key of its lecture, or 0>.
// #log-        up to six finished sessions, the newest first, since the widget cannot know which ones were kept: <minutes><p if it was
//              ended early><x and the minutes from its start to its end, if it was paused>-<the minute it ended>-<key, or 0>.
// #fed-        from the page that sends the schedule over at a tap (widget/refresh): the second of the tap.
// A session is known by the minute it began, so its clock can run here and there and still leave one session.
const MIN = 6e4; const DAY = 864e5; const b36 = (s) => parseInt(s, 36);
export const ofWidget = (t) => !!t && String(t.id).startsWith('widget:');
export function askedBy(hash, now = Date.now()) {
  if (hash === 'add') return { add: true };
  const open = /^open-([0-9a-z]{1,8})$/.exec(hash); if (open) return { open: open[1] };
  const fed = /^fed-([0-9a-z]{4,8})$/.exec(hash); if (fed) { const at = b36(fed[1]) * 1e3; return at > now - DAY && at <= now + 5 * MIN ? { fed: at } : null; }
  const done = (mins, part, began, end, key) => (mins >= 5 && mins <= 300 && end <= now + 5 * MIN && end > now - 14 * DAY ? [{ id: `widget:s${(began / MIN).toString(36)}`, old: `widget:${Math.round(end / MIN).toString(36)}`, mins, end, part, key }] : []);
  const run = /^run-(\d{1,3})([pb]?)-([0-9a-z]{1,8})-([0-9a-z]{1,8})-([0-9a-z]{1,8})$/.exec(hash);
  if (run) {
    const [, n, kind, from, when, key] = run; const mins = +n; const began = b36(from) * MIN; const ms = b36(when) * 1e3; const waits = kind === 'p';
    if (mins >= 1 && mins <= 300 && (waits ? ms > 0 && ms <= mins * MIN : ms > now && ms <= now + (mins + 5) * MIN)) return { run: { id: `widget:s${from}`, as: `${n}${kind}-${when}-${key}`, began, mins, rest: kind === 'b', left: waits ? ms : 0, until: waits ? 0 : ms, key } };
    const log = kind ? [] : done(mins, 0, began, ms, key); // it ended on the way here
    return log.length ? { log } : null;
  }
  const all = /^log-((?:\d{1,3}p?(?:x\d{1,4})?-[0-9a-z]{4,8}-[0-9a-z]{1,8}(?:-|$)){1,6})$/.exec(hash); if (!all) return null;
  const words = all[1].split('-'); const log = [];
  for (let i = 0; i + 2 < words.length; i += 3) {
    const [, mins, part, span] = /^(\d+)(p?)(?:x(\d+))?$/.exec(words[i]); const end = b36(words[i + 1]) * MIN;
    log.push(...done(+mins, part ? 1 : 0, end - (span || mins) * MIN, end, words[i + 2]));
  }
  return log.length ? { log } : null;
}

const lecture = (book, key) => M.tasksOf(book).find((t) => short(t.id) === key);
// What answers a link, as [name, props]: a window, or what the page does. Null while the answer may still be on its way from the
// account; `sure` means that the book is whole.
export function answerTo(book, asked, sure) {
  if (asked.open) {
    const t = lecture(book, asked.open); if (t) return ['task', { id: t.id }];
    const s = M.subjectsOf(book).find((x) => gateKey(x) === asked.open); if (s) return ['subject', { id: s.id }];
    return sure ? ['gone'] : null;
  }
  if (!sure) return null;
  if (asked.add) return M.tasksOf(book).some((t) => !t.done) ? ['added'] : ['choose']; // a task or a subject: the first page asks which
  if (asked.fed) return ['fed', { at: asked.fed }];
  if (asked.run) {
    const { run } = asked; const t = book.timer; const mine = t?.id === run.id; const kept = book.sessions[run.id];
    // The same tap once more, after a reload: what the student has done here since then stays.
    if (mine && t.w === run.as) return isOn(t) ? ['same'] : ['over', { run }];
    if (!mine && kept && !kept.x) return ['over', { run }];
    return run.rest && isOn(t) && t.mode === 'focus' && !ofWidget(t) ? ['same'] : ['run', { run }]; // a break there does not end the work here
  }
  // What was kept or turned down before is not asked again. The newest one is what the tap was for: that one is, if it was turned
  // down, or if the page's own clock kept another length.
  const had = ({ id, old }) => book.sessions[id] || book.sessions[old];
  const sessions = asked.log.filter((s, i) => { const h = had(s); return !h || (!i && (h.x || Math.abs(h.mins - s.mins) > 1)); })
    .map(({ key, old, ...s }) => { const h = book.sessions[s.id] || book.sessions[old]; return { ...s, id: h ? h.id : s.id, task: lecture(book, key)?.id || h?.task || '', was: h && !h.x ? h.mins : 0 }; });
  return sessions.length ? ['logged', { sessions }] : ['finished', { id: had(asked.log[0]).id, review: true }];
}
// The widget's clock as the page's own timer. `w` is the state it was taken over in.
export function timerOf(book, { id, as, mins, rest, left, until, key }) {
  const t = rest ? null : lecture(book, key);
  return { id, w: as, mode: !rest ? 'focus' : mins < book.prefs.long ? 'short' : 'long', length: mins, left: until ? mins * MIN : left, until, task: t?.id || '', title: '', subj: t?.subj || '', tree: book.prefs.tree };
}
// A finished one as the page keeps it.
export function sessionFrom(book, { id, mins, end, part }, task) {
  const t = task ? book.tasks[task] : null; const had = book.sessions[id];
  return { id, at: end, date: nowFor(book.prefs, new Date(end - mins * MIN)).today, mins, task: t ? t.id : '', subj: t?.subj || '', title: t ? titleOf(book, t) : '', label: subjectOf(book, t?.subj)?.name || '', tree: had ? had.tree : book.prefs.tree, note: had?.note || '', part };
}

// ---- the student's own widget ---------------------------------------------------------------------
// Where it is linked, the account holds a document `link`: the page that sends the schedule over at a tap, the minute of the day
// (UTC) of the daily task, and the last time the student sent it.
export function cleanLink(d) {
  const refresh = /^https:\/\/claude\.ai\/artifact\/[A-Za-z0-9-]{8,60}$/.test(d?.refresh) ? d.refresh : '';
  return refresh ? { refresh, daily: d.daily >= 0 && d.daily < 1440 ? Math.floor(d.daily) : 0, fed: d.fed > 0 ? Math.floor(d.fed) : 0 } : null;
}
// The schedule changed after it was last carried over. The daily task needs a few minutes.
export const isBehind = (link, given, now) => given > Math.max(link.fed, Math.floor((now - (link.daily + 10) * MIN) / DAY) * DAY + link.daily * MIN);
