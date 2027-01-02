// The focus timer. It is a record like any other, so it survives a reload and follows the student to
// another device. Time is measured against the clock, never by counting ticks.
import { add } from './dates.js';
import { live, uid } from './model.js';
import { nowFor } from './ramadan.js';

export const MODES = { focus: 'تركيز', short: 'استراحة قصيرة', long: 'استراحة طويلة' };
export const isOn = (t) => !!t && !t.x;
export const running = (t) => isOn(t) && t.until > 0;
export const leftOf = (t, now) => (!isOn(t) ? 0 : t.until ? Math.max(0, Math.min(t.left, t.until - now)) : t.left);

export function newTimer(book, mode, now, { task = null, start = true, length = null } = {}) {
  const mins = length || book.prefs[mode];
  return { id: uid(), mode, length: mins, left: mins * 6e4, until: start ? now + mins * 6e4 : 0, task: mode === 'focus' && task ? task.id : '', title: '', subj: mode === 'focus' && task ? task.subj || '' : '', tree: book.prefs.tree };
}
export const pause = (t, now) => ({ ...t, left: leftOf(t, now), until: 0 });
export const resume = (t, now) => ({ ...t, until: now + t.left });
export const isOver = (t, now) => running(t) && t.until <= now;
const began = (t) => t.until - t.left; // when it was started, or went on after a pause
// The study day now. A focus session that began before the day changed keeps that day open until it ends,
// so nobody is told in the middle of a task that they missed it.
export function dayNow(prefs, t, now = Date.now()) {
  const n = nowFor(prefs, new Date(now));
  if (!running(t) || t.mode !== 'focus' || isOver(t, now)) return n;
  const was = nowFor(prefs, new Date(began(t))).today;
  return was === add(n.today, -1) ? { today: was, minute: n.minute + 1440 } : n;
}

// The session a focus timer leaves behind. Its id is the timer's, so two devices finishing the same
// timer record it once. An early stop keeps its minutes as a sapling.
export function sessionOf(t, now, { title = '', label = '', prefs = { newDay: 0 } } = {}) {
  if (!isOn(t) || t.mode !== 'focus') return null;
  const over = t.until ? t.until <= now : t.left <= 0;
  const end = over && t.until ? t.until : now;
  const mins = over ? t.length : Math.floor((t.length * 6e4 - leftOf(t, now)) / 6e4);
  if (mins < 1) return null;
  return { id: t.id, at: end, date: nowFor(prefs, new Date(t.until ? began(t) : end)).today, mins, task: t.task, subj: t.subj, title, label, tree: t.tree, note: '', part: over ? 0 : 1 };
}
export const KEEP_FROM = 5; // minutes: a shorter try is not worth a line in the log

export function nextBreak(book, today) {
  const n = live(book.sessions).filter((s) => s.date === today && !s.part).length;
  return n > 0 && n % 4 === 0 ? 'long' : 'short';
}
export function spentOn(book, taskId) {
  let m = 0;
  if (taskId) for (const s of live(book.sessions)) if (s.task === taskId) m += s.mins;
  return m;
}
export const minutesOn = (book, date) => live(book.sessions).reduce((m, s) => m + (s.date === date ? s.mins : 0), 0);
