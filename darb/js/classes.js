// «دوامي»: the classes a student has at the same hours every week, and the absences from them. Entered once. Then the stations
// stand around them, the lectures of a week are filled from them, and the page counts how many absences are left.
import { DAYS, add, count, dow, hourWords, parseClock } from './dates.js';
import * as M from './model.js';

// ---- the rows of the window ------------------------------------------------------------------------
export const SUN_TO_THU = [0, 1, 2, 3, 4];
export const blankClass = (tone = 0, like = null) => ({ key: M.uid(), id: null, name: '', tone: tone % M.TONES, days: [], from: like?.from ?? 480, to: like?.to ?? 540, place: '' });
export const classRows = (book) => firstFirst(M.live(book.classes)).map((c) => ({ ...c, key: c.id }));
const firstFirst = (l) => [...l].sort((a, b) => a.days[0] - b.days[0] || a.from - b.from || a.name.localeCompare(b.name, 'ar'));
export const isWrittenClass = (r) => !!r.id || !!r.name.trim() || r.days.length > 0 || !!r.place.trim();
export function classProblem(r) {
  if (!r.name.trim()) return 'اكتب اسم المادة.';
  if (!r.days.length) return `اختر أيام ${r.name.trim()}.`;
  if (r.to <= r.from) return 'وقت النهاية لازم يكون بعد البداية.';
  return '';
}
// Another class at the same time: not wrong, but the student will want to know.
export function clashOf(rows, r) {
  const other = rows.find((x) => x.key !== r.key && x.name.trim() && x.from < r.to && r.from < x.to && x.days.some((d) => r.days.includes(d)));
  return other ? `يتعارض مع ${other.name.trim()} ${DAYS[other.days.find((d) => r.days.includes(d))]} ${hourWords(other.from)}.` : '';
}
// What the window saves. Only what changed is written.
export function classChanges(book, rows, now = Date.now()) {
  const keep = new Set(rows.map((r) => r.id).filter(Boolean)); const out = [];
  for (const c of M.live(book.classes)) if (!keep.has(c.id)) out.push(['classes', { ...c, x: 1 }]);
  for (const r of rows) {
    const old = r.id ? book.classes[r.id] : null; const is = { name: M.clean(r.name, 80), tone: r.tone, days: [...r.days].sort(), from: r.from, to: r.to, place: M.clean(r.place, 60) };
    if (!old || old.x || Object.keys(is).some((k) => String(is[k]) !== String(old[k]))) out.push(['classes', { made: now, ...old, id: r.id || `c${r.key}`, x: 0, ...is }]);
  }
  // A course under a new name keeps its absences.
  for (const m of M.live(book.missed)) {
    const r = rows.find((x) => x.id && (m.id.startsWith(`${x.id}:`) || m.id === `had:${x.id}`));
    if (r && !M.sameName(r.name, m.name) && !rows.some((x) => M.sameName(x.name, m.name))) out.push(['missed', { ...m, name: M.clean(r.name, 80) }]);
  }
  return out;
}

// ---- a timetable read from a photo ------------------------------------------------------------------
const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
export const PHOTO = `في الصورة جدول محاضرات طالب. استخرج كل وقت ثابت فيه. name اسم المادة كما هو مكتوب، بدون رمزها ورقم شعبتها. days أيامها من هذه الكلمات فقط: ${DAY_KEYS.join(' ')}. from وto بدايتها ونهايتها بنظام 24 ساعة HH:MM. place القاعة إن كانت مكتوبة، وإلا نص فارغ. إذا كان للمادة أكثر من وقت أو قاعة فاكتب كل وقت في عنصر وحده بالاسم نفسه. إذا كانت الأيام أرقامًا فالأحد 1 والاثنين 2 وهكذا. إذا كانت حروفًا فهي: ح الأحد، ن الاثنين، ث الثلاثاء، ر الأربعاء، خ الخميس. لا تخمّن شيئًا غير ظاهر.
أجب بـ JSON فقط بهذا الشكل: {"classes":[{"name":"اسم المادة","days":["sun","tue"],"from":"08:00","to":"09:15","place":""}]}`;
const timeIn = (v) => { const m = String(v ?? '').match(/(\d{1,2})\s*[:.]\s*(\d{2})/); return m && +m[1] < 24 && +m[2] < 60 ? parseClock(`${m[1].padStart(2, '0')}:${m[2]}`) : null; };
// What came back, as rows: an hour before seven in the morning is one of the afternoon, and the days of one class are one row.
export function photoRows(out, fresh) {
  const got = [];
  for (const x of (Array.isArray(out) ? out : out?.classes || []).slice(0, 60)) {
    const name = M.clean(x?.name, 80); const days = [...new Set((Array.isArray(x?.days) ? x.days : []).map((d) => DAY_KEYS.indexOf(String(d).slice(0, 3).toLowerCase())).filter((d) => d >= 0))];
    let from = timeIn(x?.from); let to = timeIn(x?.to); if (!name || !days.length || from === null) continue;
    if (from < 420) from += 720; if (to === null) to = from + 60; while (to <= from && to < 1440) to += 720;
    if (to <= from || to > 1440 || to - from > 480) to = Math.min(1440, from + 60);
    const place = M.clean(x?.place, 60); const same = got.find((g) => M.sameName(g.name, name) && g.from === from && g.to === to && g.place === place);
    if (same) same.days = [...new Set([...same.days, ...days])].sort(); else got.push({ name, days: days.sort(), from, to, place });
  }
  const tones = []; const toneOf = (name) => { const had = tones.find((t) => M.sameName(t.name, name)); if (had) return had.tone; tones.push({ name, tone: fresh(name, tones) }); return tones[tones.length - 1].tone; };
  return firstFirst(got).map((g) => ({ ...blankClass(toneOf(g.name)), ...g }));
}

// ---- the lectures a week of classes brings -----------------------------------------------------------
// From the Sunday of this week, or from today once the week is nearly over, until the day `by`: the same days the week is spread over.
export const weekFrom = (today) => (dow(today) < 4 ? add(today, -dow(today)) : today);
export const weekWord = (today) => (dow(today) > 4 ? 'الأسبوع الجاي' : 'هالأسبوع'); // on Friday and Saturday the classes to come are those of the next one
// One lecture for each class, by its day, less those the student has in the book already: by the day of their class, or put in
// by hand for the week that is under way. A whole subject has all of its lectures there, so its classes bring nothing.
export function classDays(book, name, today, by) {
  const s = M.subjectsOf(book).find((x) => M.sameName(x.name, name)); const lecs = s ? M.lecturesOf(book, s.id, true) : []; const given = (l) => l.parts[0].from; const first = weekFrom(today);
  if (s && !M.byWeek(s) && lecs.some((l) => !l.done && !given(l))) return [];
  const have = new Map(); for (const l of lecs) if (given(l)) have.set(given(l), (have.get(given(l)) || 0) + 1);
  let byHand = lecs.filter((l) => !given(l) && (l.done ? M.dayOf(l.parts[0]) >= first : s.by >= today)).length;
  const out = [];
  for (let d = first; d <= by; d = add(d, 1)) {
    let n = M.classesOf(book, dow(d)).filter((c) => M.sameName(c.name, name)).length - (have.get(d) || 0);
    for (; n > 0; n--) if (byHand > 0) byHand--; else out.push(d);
  }
  return out;
}
export const courseNames = (book) => courses(book).map((c) => c.name);
export const lecturesDue = (book, today, by) => (M.live(book.classes).length ? courseNames(book).reduce((m, name) => m + classDays(book, name, today, by).length, 0) : 0);

// ---- absences --------------------------------------------------------------------------------------
// A course is every class of one name: lectures on two days and a lab on a third have one count. It is kept in minutes, because a
// lab may be as long as two lectures, and told in classes of the usual length.
export function courses(book) {
  const { absent, weeks } = book.prefs; const out = []; const lost = M.live(book.missed);
  for (const c of firstFirst(M.live(book.classes))) { const o = out.find((x) => M.sameName(x.name, c.name)); if (o) o.list.push(c); else out.push({ name: c.name, tone: c.tone, list: [c] }); }
  return out.map((o) => {
    const week = o.list.reduce((m, c) => m + (c.to - c.from) * c.days.length, 0); const main = o.list.reduce((a, b) => (b.days.length > a.days.length ? b : a)); const usual = main.to - main.from;
    const mine = lost.filter((m) => M.sameName(m.name, o.name)); const gone = mine.reduce((m, x) => m + x.mins * x.n, 0); const may = (week * weeks * absent) / 100;
    return { ...o, usual, missed: mine.filter((m) => m.date).sort((a, b) => (a.date < b.date ? -1 : 1)), before: mine.find((m) => !m.date) || null, count: mine.reduce((m, x) => m + x.n, 0), most: Math.floor(may / usual + 1e-9), left: Math.floor((may - gone) / usual + 1e-9) };
  });
}
export const courseOf = (book, name) => courses(book).find((c) => M.sameName(c.name, name)) || null;
const absences = (n) => count(n, 'غياب واحد', 'غيابين', 'غيابات', 'غياب');
export const leftWords = (c) => (c.left < 0 ? 'تعدّيت الحد' : c.left === 0 ? 'وصلت الحد' : `باقي لك ${absences(c.left)}`);
export const absentWords = (c) => (c.count ? `غبت ${count(c.count, 'مرة وحدة', 'مرتين', 'مرات', 'مرة')}` : 'ما غبت');
export const stateOfAbsence = (c) => (c.left < 1 ? 'crunch' : c.left < 3 && c.most > 3 ? 'full' : 'calm');
export const missedId = (c, date) => `${c.id}:${date}`;
export const wasMissed = (book, c, date) => { const m = book.missed[missedId(c, date)]; return !!m && !m.x; };
// «غبت», and a second tap takes it back.
export const toggleMissed = (book, c, date) => [['missed', { id: missedId(c, date), name: c.name, date, mins: c.to - c.from, n: 1, x: wasMissed(book, c, date) ? 1 : 0 }]];
// One more or one less for a course. What has a day goes last, the newest first.
export function countMissed(c, more) {
  const b = c.before; const id = b?.id || `had:${c.list[0].id}`;
  if (more) return [['missed', { id, name: c.name, date: '', mins: c.usual, n: (b?.n || 0) + 1, x: 0 }]];
  if (b) return [['missed', { ...b, n: Math.max(1, b.n - 1), x: b.n > 1 ? 0 : 1 }]];
  const last = c.missed[c.missed.length - 1]; return last ? [['missed', { ...last, x: 1 }]] : [];
}
// A new term: the classes and their absences go together.
export const clearClasses = (book) => [...M.live(book.classes).map((c) => ['classes', { ...c, x: 1 }]), ...M.live(book.missed).map((m) => ['missed', { ...m, x: 1 }])];

// ---- lighter study on long days ----------------------------------------------------------------------
const LONG = 180; // minutes of classes after which a day is long
// Half an hour less study for each hour of classes over three, never under an hour; or nothing, where the student has it so already.
export function lighter(list, prefs) {
  const mins = (d) => M.inClass(list.filter((c) => c.days.includes(d)), 0, 1440); const open = [0, 1, 2, 3, 4, 5, 6].filter((d) => !prefs.off.includes(d));
  const usual = Math.max(0, ...open.filter((d) => mins(d) <= LONG).map((d) => prefs.cap[d]));
  const cap = prefs.cap.map((c, d) => (open.includes(d) && mins(d) > LONG && usual ? Math.min(c, Math.max(60, usual - Math.ceil((mins(d) - LONG) / 60) * 30)) : c));
  const days = open.filter((d) => cap[d] < prefs.cap[d]); return days.length ? { cap, days } : null;
}

export const daysWords = (days) => (days.length === 7 ? 'كل يوم' : days.length === 5 && days.every((d) => d < 5) ? 'الأحد إلى الخميس' : days.map((d) => DAYS[d]).join(' و'));
