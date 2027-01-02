// Calendar days are 'YYYY-MM-DD' strings in the device's own time zone. Arithmetic goes through
// a UTC day number, so a clock change never shifts a day.
const DAY = 864e5;
const p2 = (n) => String(n).padStart(2, '0');
const NB = '\u00a0'; // a number stays on one line with its word
export const plainSpaces = (s) => String(s).replace(/\u00a0/g, ' '); // for words that leave the page

export const iso = (d = new Date()) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
export const num = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / DAY;
export const fromNum = (n) => new Date(n * DAY).toISOString().slice(0, 10);
export const add = (s, n) => fromNum(num(s) + n);
export const diff = (a, b) => num(b) - num(a);
export const dow = (s) => new Date(num(s) * DAY).getUTCDay(); // 0 = Sunday
export const valid = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && fromNum(num(s)) === s;
export const range = (s, n) => Array.from({ length: Math.max(0, n) }, (_, i) => add(s, i));
export const minuteOfDay = (d = new Date()) => d.getHours() * 60 + d.getMinutes();
// The student's day ends when they sleep, not at midnight: until `newDay` minutes past midnight it is still
// yesterday, and its minutes go on counting past 1440.
export function studyNow(newDay = 0, d = new Date()) {
  const m = minuteOfDay(d);
  return m < newDay ? { today: add(iso(d), -1), minute: m + 1440 } : { today: iso(d), minute: m };
}
export const clock = (m) => `${p2(Math.floor(m / 60) % 24)}:${p2(m % 60)}`;
// How people here say it: 5:30 م
export const hourWords = (m) => `${Math.floor(m / 60) % 12 || 12}:${p2(m % 60)}${NB}${Math.floor(m / 60) % 24 < 12 ? 'ص' : 'م'}`;
export const parseClock = (s) => (/^\d\d:\d\d$/.test(s || '') ? +s.slice(0, 2) * 60 + +s.slice(3) : null);

export const DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
export const DAYS_SHORT = ['أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'];
export const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
export const dayName = (s) => DAYS[dow(s)];
export const dayMonth = (s) => `${+s.slice(8)}${NB}${MONTHS[+s.slice(5, 7) - 1]}`;
export const longDate = (s) => `${dayName(s)} ${dayMonth(s)}`;
// The Hijri day as well, where the browser knows the Umm al-Qura calendar.
let hijriWords;
export function hijri(s) {
  try {
    hijriWords = hijriWords || new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-latn', { day: 'numeric', month: 'long', timeZone: 'UTC' });
    return hijriWords.resolvedOptions().calendar === 'islamic-umalqura' ? hijriWords.format(new Date(num(s) * DAY)).replace(' ', NB) : '';
  } catch { return ''; }
}
// The same day in numbers, {y, m, d}, or nothing where the calendar is not known. Each is worked out once.
let hijriParts; const hijris = new Map();
export function hijriOf(s) {
  if (!hijris.has(s)) {
    let is = null;
    try {
      hijriParts = hijriParts || new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { year: 'numeric', month: 'numeric', day: 'numeric', timeZone: 'UTC' });
      if (hijriParts.resolvedOptions().calendar === 'islamic-umalqura') { const p = Object.fromEntries(hijriParts.formatToParts(new Date(num(s) * DAY)).map((x) => [x.type, +x.value])); if (p.year && p.month && p.day) is = { y: p.year, m: p.month, d: p.day }; }
    } catch { /* then the page knows of no Hijri day */ }
    hijris.set(s, is);
  }
  return hijris.get(s);
}
// Which day of Ramadan it is, or 0.
export const fastDay = (s) => { const h = hijriOf(s); return h && h.m === 9 ? h.d : 0; };

// Arabic counting: 1 / 2 / 3-10 / 11+. `one` and `two` carry the noun alone.
export function count(n, one, two, few, many = one) {
  if (n === 0) return `0${NB}${many}`;
  if (n === 1) return one;
  if (n === 2) return two;
  const r = n % 100;
  return `${n}${NB}${r >= 3 && r <= 10 ? few : many}`;
}
// «بـ» joins the word after it, but not a number: «بمحاضرتين»، «بـ 5 محاضرات».
export const by = (s) => (/^\d/.test(s) ? `بـ${NB}${s}` : `ب${s}`);
// «لليوم»، «لبكرة»، «للثلاثاء».
export const to = (s) => (s.startsWith('ال') ? `لل${s.slice(2)}` : `ل${s}`);
export const lectures = (n) => count(n, 'محاضرة', 'محاضرتين', 'محاضرات', 'محاضرة');
export const daysCount = (n) => count(n, 'يوم', 'يومين', 'أيام', 'يوم');
export const tasksCount = (n) => count(n, 'مهمة', 'مهمتين', 'مهام', 'مهمة');
export const stationsCount = (n) => count(n, 'محطة', 'محطتين', 'محطات', 'محطة');
export const sessionsCount = (n) => count(n, 'جلسة', 'جلستين', 'جلسات', 'جلسة');
export const treesCount = (n) => count(n, 'شجرة', 'شجرتين', 'شجرات', 'شجرة');
export const cardsCount = (n) => count(n, 'بطاقة', 'بطاقتين', 'بطاقات', 'بطاقة');
export const timesCount = (n) => count(n, 'مرة وحدة', 'مرتين', 'مرات', 'مرة');

export function duration(mins) {
  const m = Math.max(0, Math.round(mins));
  const h = Math.floor(m / 60);
  return h ? (m % 60 ? `${h}${NB}س${NB}${m % 60}${NB}د` : `${h}${NB}س`) : `${m}${NB}د`;
}
// «اليوم»، «بكرة»، «الثلاثاء» within the week, otherwise weekday and date.
export function relDay(s, today) {
  const n = diff(today, s);
  if (n === 0) return 'اليوم';
  if (n === 1) return 'بكرة';
  if (n === -1) return 'أمس';
  if (n > 1 && n < 7) return dayName(s);
  return longDate(s);
}
// Arabic-Indic and Persian digits typed by the student become plain digits.
export const westernDigits = (s) => String(s)
  .replace(/[٠-٩]/g, (c) => c.charCodeAt(0) - 1632)
  .replace(/[۰-۹]/g, (c) => c.charCodeAt(0) - 1776);
