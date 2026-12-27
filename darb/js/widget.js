// The iPad's widget is an artifact of its own: the timer and the schedule on the Home Screen. It cannot read the
// student's account, so the page leaves a short schedule there, and a daily task carries it over. The widget's links
// come back here: a lecture to open, or a finished session to keep. Its own code is in widget/.
import { add, hourWords, lectures, plainSpaces, studyNow } from './dates.js';
import * as M from './model.js';
import { partOf, reviewed, subjectOf, titleOf } from './actions.js';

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
  if (t.kind !== 'lec') return cut(t.title || 'مهمة', 40);
  const part = /\d+/.exec(partOf(book, t));
  return `${t.title && t.title.length <= 24 ? t.title : `محاضرة ${t.n + 1}`}${part ? ` (جزء ${part[0]})` : ''}`;
}
const timeOf = (m) => (m === null || m === undefined ? '' : hourWords(m));

// Today's lectures come first, then a few that were missed, then the coming days and the nearest exams.
export function feedOf(book, today) {
  const last = add(today, DAYS - 1);
  const open = M.tasksOf(book).filter((t) => !t.done && t.date >= today && t.date <= last).sort(M.taskOrder);
  const late = M.overdue(book, today); const gates = M.subjectsOf(book).filter((s) => s.exam && s.exam >= today).slice(0, GATES);
  const list = [...open.filter((t) => t.date === today), ...late.slice(0, LATE), ...open.filter((t) => t.date > today), ...late.slice(LATE)].slice(0, ROOM - gates.length);
  const line = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'string' ? plainSpaces(v) : v]));
  const items = [
    ...list.map((t) => { const s = subjectOf(book, t.subj); return line({ id: short(t.id), kind: 'study', day: t.date, time: timeOf(t.at), subject: s ? cut(s.name, 40) : '', tone: s ? s.tone : 0, title: nameOf(book, t), mins: t.mins }); }),
    ...gates.map((s) => line({ id: gateKey(s), kind: 'exam', day: s.exam, time: timeOf(s.examAt), subject: cut(s.name, 40), tone: s.tone, title: 'اختبار', mins: 0 })),
  ];
  // The minutes of each day by the tone of their subject: «3-50 1-45».
  const days = Array.from({ length: DAYS }, (_, i) => {
    const day = add(today, i); const by = new Map();
    for (const t of open) if (t.date === day) { const tone = subjectOf(book, t.subj)?.tone || 0; by.set(tone, (by.get(tone) || 0) + t.mins); }
    return { day, load: [...by].map(([tone, mins]) => `${tone}-${mins}`).join(' ') };
  });
  return { newDay: book.prefs.newDay, items, days };
}

// ---- its links ----------------------------------------------------------------------------------
// #open-<key> is a lecture or an exam. #log- brings up to six sessions, the newest first, since the widget cannot know which
// ones were kept: <minutes><p if it was ended early>-<the minute it ended>-<key of its lecture, or 0>.
export function askedBy(hash, now = Date.now()) {
  const open = /^open-([0-9a-z]{1,8})$/.exec(hash);
  if (open) return { open: open[1] };
  const all = /^log-((?:\d{1,3}p?-[0-9a-z]{4,8}-[0-9a-z]{1,8}(?:-|$)){1,6})$/.exec(hash);
  if (!all) return null;
  const words = all[1].split('-'); const log = [];
  for (let i = 0; i + 2 < words.length; i += 3) {
    const mins = parseInt(words[i], 10); const end = parseInt(words[i + 1], 36) * 6e4;
    if (mins >= 5 && mins <= 300 && end <= now + 5 * 6e4 && end > now - 14 * 864e5) log.push({ id: `widget:${words[i + 1]}`, mins, end, part: words[i].endsWith('p') ? 1 : 0, key: words[i + 2] });
  }
  return log.length ? { log } : null;
}

// The window that answers a link, as [name, props]. Null while the answer may still be on its way from the account; `sure`
// means that the book is whole.
export function answerTo(book, asked, sure) {
  const lecture = (key) => M.tasksOf(book).find((t) => short(t.id) === key);
  if (asked.log) {
    if (!sure) return null;
    // What was kept or turned down before is not asked again. The newest one is what the tap was for.
    const sessions = asked.log.filter((s, i) => { const had = book.sessions[s.id]; return !had || (!i && had.x); }).map(({ key, ...s }) => ({ ...s, task: lecture(key)?.id || '' }));
    return sessions.length ? ['logged', { sessions }] : ['finished', { id: asked.log[0].id, review: true }];
  }
  const t = lecture(asked.open); if (t) return ['task', { id: t.id }];
  const s = M.subjectsOf(book).find((x) => gateKey(x) === asked.open); if (s) return ['subject', { id: s.id }];
  return sure ? ['gone'] : null;
}
// The session as the page keeps it. Its id is the minute it ended, so that a link opened twice, or on two devices, is one session.
export function sessionFrom(book, { id, mins, end, part }, task) {
  const t = task ? book.tasks[task] : null;
  return { id, at: end, date: studyNow(book.prefs.newDay, new Date(end - mins * 6e4)).today, mins, task: t ? t.id : '', subj: t?.subj || '', title: t ? titleOf(book, t) : '', label: subjectOf(book, t?.subj)?.name || '', tree: book.prefs.tree, note: '', part };
}
