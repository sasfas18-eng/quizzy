// Ramadan turns the day round: whoever fasts studies after the night prayers, after dawn or before the iftar, and less than usual. The
// student says which, once, and from its first day to its last every day has those hours and that much time. And the holidays everyone
// has. Days go by the Umm al-Qura calendar; the sighting of the moon can move the real ones by a day.
import { add, diff, fastDay, hijriOf, iso, num, fromNum, studyNow } from './dates.js';
import { CITIES, prayers } from './prayers.js';

export const FASTS = ['', 'night', 'dawn', 'asr', 'same']; // '' = not said yet; 'same' = no other hours
export const turns = (prefs) => ['night', 'dawn', 'asr'].includes(prefs.fast); // the day is another one in Ramadan
const HOME = CITIES[0][0]; // whose sun it is for a student who has named no city

// ---- its days -----------------------------------------------------------------------------------------
// The first day of a Hijri month: near where the mean moon has it, and then as the calendar says.
const firsts = new Map(); const MOON = 29.530588; const KNOWN = [num('2027-02-08'), 1448 * 12 + 9];
function firstOf(y, m) {
  const key = y * 12 + m;
  if (!firsts.has(key)) {
    const near = Math.round(KNOWN[0] + (key - KNOWN[1]) * MOON);
    firsts.set(key, [0, -1, 1, -2, 2].map((k) => fromNum(near + k)).find((d) => { const h = hijriOf(d); return h && h.m === m && h.d === 1; }) || '');
  }
  return firsts.get(key);
}
// The Ramadan that is on at `date`, or the next one. Nothing where the browser does not know the calendar.
export function nextFast(date) {
  const h = hijriOf(date); if (!h) return null;
  const year = h.m > 9 ? h.y + 1 : h.y; const from = firstOf(year, 9); const after = firstOf(year, 10);
  return from && after ? { year, from, to: add(after, -1) } : null;
}

// ---- its hours ----------------------------------------------------------------------------------------
// The city whose prayers part the day. In Ramadan a day turned round needs them, so it goes by Riyadh when no city was given.
export const cityOn = (prefs, date) => prefs.city || (turns(prefs) && fastDay(date) ? HOME : '');
export const byRiyadh = (prefs) => turns(prefs) && !prefs.city;
const callOf = (prefs, date, i) => prayers(prefs.city || HOME, date)[i][1];
const SETTLE = 30; // from the prayer to the books
const NIGHT = 90; // the night prayer and the long one after it
const MEAL = 45; // before dawn the books are closed
// When the student studies on a day: [from, until], in minutes of that day; a night goes on past 1440.
export function hoursOn(prefs, date) {
  if (!turns(prefs) || !fastDay(date)) return [prefs.dayStart, prefs.dayEnd];
  if (prefs.fast === 'night') return [callOf(prefs, date, 4) + NIGHT, 1440 + callOf(prefs, add(date, 1), 0) - MEAL];
  const from = callOf(prefs, date, prefs.fast === 'dawn' ? 0 : 2) + SETTLE;
  return [from, Math.max(prefs.dayEnd, from + 60)];
}
// The same, near enough for any year and city: what classes leave of a weekday.
export const usualHours = (prefs) => (prefs.fast === 'night' ? [1275, 1700] : prefs.fast === 'dawn' ? [345, Math.max(prefs.dayEnd, 405)] : prefs.fast === 'asr' ? [945, Math.max(prefs.dayEnd, 1005)] : [prefs.dayStart, prefs.dayEnd]);
// The same settings with the hours of that day in them.
export const prefsOn = (prefs, date) => { const [dayStart, dayEnd] = hoursOn(prefs, date); return dayStart === prefs.dayStart && dayEnd === prefs.dayEnd ? prefs : { ...prefs, dayStart, dayEnd }; };

// A night of Ramadan is over at dawn: until then it is still the day before. `date` is the calendar's.
export const newDayOn = (prefs, date) => (prefs.fast === 'night' && fastDay(add(date, -1)) ? Math.max(prefs.newDay, Math.min(360, callOf(prefs, date, 0))) : prefs.newDay);
export const nowFor = (prefs, d = new Date()) => studyNow(newDayOn(prefs, iso(d)), d);

// ---- how much -----------------------------------------------------------------------------------------
// What the page proposes for a day of Ramadan: two thirds of the student's usual one, in quarters of an hour.
export function lessOf({ cap, off }) {
  const open = cap.filter((c, d) => c > 0 && !off.includes(d)).sort((a, b) => a - b); const usual = open[open.length >> 1] || 0;
  return Math.max(30, Math.round((usual * 2) / 3 / 15) * 15);
}

// ---- holidays -----------------------------------------------------------------------------------------
// Those ahead that everyone has: [name, first day, last day].
export function feasts(today, days = 150) {
  const end = add(today, days); const years = [+today.slice(0, 4), +end.slice(0, 4)]; const h = hijriOf(today); const out = [];
  for (const y of new Set(years)) out.push(['يوم التأسيس', `${y}-02-22`, `${y}-02-22`], ['اليوم الوطني', `${y}-09-23`, `${y}-09-23`]);
  for (const y of h ? [h.y, h.y + 1] : []) { const fitr = firstOf(y, 10); const hajj = firstOf(y, 12); if (fitr) out.push(['عيد الفطر', fitr, add(fitr, 3)]); if (hajj) out.push(['عيد الأضحى', add(hajj, 8), add(hajj, 12)]); }
  return out.filter(([, from, to]) => to >= today && from <= end).map(([name, from, to]) => [name, from < today ? today : from, to]).sort((a, b) => (a[1] < b[1] ? -1 : 1));
}
// Days in a row as [first, last].
export function runs(dates) {
  const out = [];
  for (const d of [...new Set(dates)].sort()) { const last = out[out.length - 1]; if (last && diff(last[1], d) === 1) last[1] = d; else out.push([d, d]); }
  return out;
}
