// A task typed in one line: what it says for this book, in words that stand there before it is added, and what adding it does.
import { dayName, dow, duration, hourWords, longDate, relDay, timesCount, to } from './dates.js';
import { layJob, repeatDates, repeatTask, replan, usualTimes } from './actions.js';
import { MOST, PACE, WHOLE, amount, bySteps, daysFor, dueWords, minutesFor, numbered, oneTakes, paced, planWords, spread, stepsCount } from './jobs.js';
import { subjectsOf, taskId } from './model.js';
import { prayers } from './prayers.js';
import { cityOn, prefsOn } from './ramadan.js';
import { heardIn, subjectIn } from './say.js';

const BIG = 180; // minutes: a task that takes longer is not one sitting, so without a day of its own it is laid over some
const HOME = 'riyadh'; // whose prayers «بعد العصر» means until the student names a city

// What the words mean today, at this hour, where the student is. What has no day and is done in one sitting is a task like any other.
export function understood(book, typed, { today, minute }) {
  const got = heardIn(typed, { today, minute, start: prefsOn(book.prefs, today).dayStart, early: book.prefs.newDay, calls: (d) => prayers(cityOn(book.prefs, d) || HOME, d) });
  if (!got || !('due' in got) || got.due || got.steps || got.free || got.each || got.eachMins) return got; const { title, unit, amt } = got; const mins = got.mins || minutesFor(amt, oneTakes(book, unit));
  return mins > BIG ? got : { title, days: [], at: null, mins, every: 0, until: '', unit, amt };
}
// It names a day later than today and nothing else of when: that may as well be the day it is handed in.
export const mayBeDue = (got, today) => !!got && !('due' in got) && got.days.length === 1 && got.days[0] > today && !got.every && got.at === null;
export const asDue = ({ title, days, mins, unit, amt, start }) => ({ title, due: days[0], mins, ...(unit ? { unit, amt, start } : {}) });

// «الأحد والثلاثاء»، and «كل أحد وثلاثاء» for those that come every week.
const together = (l) => l.map((w, i) => (i ? `و${w}` : w)).join(' ');
const often = (got, first) => (got.every === 1 ? 'كل يوم' : `كل ${together([...(got.days.length ? got.days : [first])].sort((a, b) => dow(a) - dow(b)).map((d) => dayName(d).slice(2)))}`);
// The days of one that comes again, from this one on: until the day that was named, or as many as the window would take.
export const comes = (book, got, from, today) => { const { off } = book.prefs; const all = repeatDates(from, got.every, got.until ? 120 : usualTimes(book, from, got.every, today), off); return got.until ? all.filter((d, i) => !i || d <= got.until) : all; };
export const minsOf = (book, got) => Math.min(WHOLE, got.mins || (got.unit ? minutesFor(got.amt, oneTakes(book, got.unit)) : 30));
export const paceOf = (got, one) => (got.each || (got.unit ? Math.max(1, Math.round((got.eachMins || PACE) / one)) : got.eachMins || PACE));

// «بكرة 5:00 م، 30 د»
export const whenWords = (book, got, date, today) => { const days = got.days.length ? got.days : [date]; return `${got.every ? often(got, days[0]) : together(days.map((d) => relDay(d, today)))}${got.at === null ? '' : ` ${hourWords(got.at)}`}، ${duration(minsOf(book, got))}`; };

// {bold, rest, add, later}, or nothing for a line that is only a name. `bold` and `rest` say what was understood, `add` gives the changes
// and what to say of them, and `later` says that the day it names may be the one it is handed in (`due`: the student said it is).
export function hear(book, typed, date, { today, minute }, due = false) {
  let got = understood(book, typed, { today, minute }); if (!got) return null; const later = mayBeDue(got, today); if (later && due) got = asDue(got);
  const subj = subjectIn(subjectsOf(book), got.title);
  if ('due' in got) {
    const { unit, amt = 0 } = got; const one = unit ? oneTakes(book, unit) : 0; const span = daysFor(book, got.due, today, minute); const all = Math.min(MOST, Math.max(5, got.mins || (unit ? minutesFor(amt, one) : 60)));
    const parts = got.steps ? bySteps(numbered(got.steps), span, got.due) : got.due ? spread(all, span, null, amt) : paced(all, span, paceOf(got, all / (amt || 1)), amt); const total = parts.reduce((n, p) => n + p.mins, 0);
    const bold = [dueWords(got.due, today), got.steps && stepsCount(got.steps.length), unit && amount(amt, unit), (got.mins || got.steps) && duration(total)].filter(Boolean).join('، ') || 'على راحتك';
    const daily = Math.max(...parts.map((p) => p.mins)); const hint = got.steps ? (got.guess ? ' وتقدر تكتب وقت كل خطوة، مثل «أراجع نص ساعة».' : '') : !got.due && parts.length > 1 ? ` ${duration(daily)} كل يوم${got.each || got.eachMins ? '' : `، وتقدر تكتب غيرها مثل «${unit ? '10 صفحات' : 'نص ساعة'} كل يوم»`}.` : got.mins ? '' : unit ? ` حسبتها ${duration(total)}، وتقدر تكتب وقتك مثل «ساعتين».` : ' حسبتها ساعة، وإذا هي أكثر اكتب مثلًا «3 ساعات».';
    return { bold, rest: `${planWords(parts, got.due, today, span.why, unit || '')}${hint}`, later, add: () => layJob(book, { title: got.title, subj, due: got.due, unit, start: got.start }, parts, today, minute) };
  }
  return { ...plain(book, got, subj, date, today, minute), later };
}
function plain(book, got, subj, date, today, minute) {
  const days = got.days.length ? got.days : [date]; const mins = minsOf(book, got); const sets = got.every ? days.map((d) => comes(book, got, d, today)) : []; const times = sets.reduce((n, l) => n + l.length, 0); const last = sets.flat().reduce((m, d) => (d > m ? d : m), '');
  const rec = (d) => ({ id: taskId(), kind: 'own', subj, title: got.title, mins, date: d, at: got.at, note: '', done: 0, doneOn: null, x: 0 });
  const add = () => {
    if (!got.every) return { changes: days.map((d) => ['tasks', rec(d)]), text: `أضفتها ${together(days.map((d) => to(relDay(d, today))))}` };
    const also = days.flatMap((d, i) => repeatTask(rec(d), got.every, sets[i].length, book.prefs.off)); const r = replan(book, today, minute, { also }); return { changes: r.changes, text: `أضفتها ${timesCount(also.length)}${r.moved ? '، ووزّعت محاضراتك حولها' : ''}` };
  };
  return { bold: whenWords(book, got, date, today), rest: got.every ? `${timesCount(times)}، وآخرها ${longDate(last)}.` : '', later: false, add };
}
