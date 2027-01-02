// A week said in one sentence: «فيزياء 4 محاضرات ورياضيات 3 إلى الخميس». Plain rules and no network, so it follows every key.
// What comes out is only a suggestion: it fills the rows of the week, and the student sees them before anything is laid on a day.
import { MONTHS, add, diff, dow, valid, westernDigits } from './dates.js';
import { amount, numbersWords } from './jobs.js';
import { clean } from './model.js';

export const flat = (s) => s.toLowerCase().replace(/[\u064b-\u0652\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/[ىئ]/g, 'ي').replace(/ؤ/g, 'و');
export const words = (s) => new Set(s.split(' ').map(flat));
const loose = (p) => p.replace(/سلم/g, 'سل\u0651?م').replace(/ا/g, '[اأإآٱ]').replace(/ه/g, '[هة]').replace(/ي/g, '[يىئ]'); // a pattern in flat letters, for text as it is typed
const rx = (p) => new RegExp(`(^|\\s)${loose(p)}(?=\\s|$|[،,؛;.\\n])`, 'gi');

const NUMBERS = new Map(); [
  [1, 'واحد واحدة وحدة one'], [2, 'اثنين اثنان ثنين ثنتين اثنتين ثنتان اتنين two'], [3, 'ثلاث ثلاثة ثلاثت تلات تلاتة three'], [4, 'أربع أربعة أربعت four'], [5, 'خمس خمسة خمست five'],
  [6, 'ست ستة ستت six'], [7, 'سبع سبعة سبعت seven'], [8, 'ثمان ثمانية ثماني ثمن ثمنية ثمنت تمانية eight'], [9, 'تسع تسعة تسعت nine'], [10, 'عشر عشرة عشرت ten'], [11, 'احدعش احدعشر حدعش حداعش eleven'],
  [12, 'اثنعش اثناعش اثنعشر اثناعشر ثنعش اطنعش twelve'], [13, 'ثلاثطعش ثلطعش ثلثطعش ثلاثطعشر'], [14, 'أربعطعش أربعتعش أربعطعشر'], [15, 'خمسطعش خمستعش خمسطعشر'], [16, 'ستطعش سطعش ستطعشر'], [17, 'سبعطعش سبعتعش سبعطعشر'],
  [18, 'ثمنطعش ثمنتعش ثمانطعش ثمنطعشر'], [19, 'تسعطعش تسعتعش تسعطعشر'], [20, 'عشرين عشرون twenty'], [30, 'ثلاثين ثلاثون thirty'], [40, 'أربعين أربعون forty'], [50, 'خمسين خمسون'], [60, 'ستين ستون'],
].forEach(([n, l]) => words(l).forEach((w) => NUMBERS.set(w, n)));
const ONE = words('محاضرة محاظرة درس شابتر شبتر جابتر فصل ملف lecture lec lesson chapter ch');
const MANY = words('محاضرات محاظرات دروس شباتر شابترات شبترات جباتر فصول ملفات ساعات محاضراتها محاضراته محاضراتي lectures lecs lessons chapters');
const PAIR = words('محاضرتين محاضرتان محاظرتين درسين درسان شابترين شبترين فصلين فصلان ملفين');
const FILL = words('عندي عندنا لي علي عليا باقي باقيلي بقي بقالي ابي ابغى ابغا ابا ودي اريد لازم بذاكر أذاكر ذاكر نذاكر مذاكرة أخلص بخلص خلص أنجز أنهي أكمل وزع وزعها وزعلي حط حطلي بس يعني مثلا تقريبا حوالي هالأسبوع الأسبوع أسبوع للأسبوع هذا هذي هذه الجاي الجاية القادم القادمة الحين اليوم كم فقط منها فيها فيه لها له عددها عدد تبع حق حقت حقي أقدر أوزع توزع توزعها وزعهم قسمها رتبها أبيك متراكم مادة مادتين موادي صعبة سهلة طويلة قصيرة جديدة باقية متأخرة متراكمة فاتتني فاتني نزلت مسجلة الأحد الاثنين الثلاثاء الأربعاء الخميس الجمعة السبت اختبار اختبارها امتحان امتحانها كويز ميد فاينل this week i have need to study my the');
const LINK = words('من في ف مع عن إلى خلال لين لحد لغاية حتى قبل of in for');
const NEXT = words('ثم بعدين بعدها كمان برضو أيضا and then plus');
const EACH = [words('وحدة واحدة مادة'), words('كلهم كلها كلهن each')];
// Names that begin with the letter that also means «and», some that are one subject though it stands in them, and subjects that stand alone.
const WAW = words('وراثة وراثيات وراثية وبائيات وبائية وظائف وظيفي وظيفية وسائط وسائل وثائق وحدات وحدة وقاية وقائي وقائية وطنية وعي وقف وصايا وصف وصفي وصفية وزن ورق ورقية ورش ورشة واقع ويب وورد ولادة وجه وعائية وريد');
const COUPLES = new Set(['نساء ولادة', 'أنف أذن', 'أذن حنجرة', 'قراءة كتابة', 'إحصاء احتمالات', 'صحة سلامة', 'تفاضل تكامل'].map(flat));
const ALONE = words('فيزياء فيزيا كيمياء كيميا رياضيات أحياء إنجليزي انجليزية عربي تاريخ جغرافيا حاسب برمجة اقتصاد محاسبة إدارة تسويق قانون إحصاء تفاضل تشريح فسيولوجي فسيولوجيا أدوية أمراض مناعة وراثة أنسجة أجنة باطنة جراحة أطفال تفسير فقه حديث نحو توحيد');
const MOST = 100; const COURSE = 60; // more than this, without the word «lectures», is a course's number

const DAY = ['الاحد', '(?:الاثنين|الثنين)', '(?:الثلاثاء|الثلاثا|الثلوث)', '(?:الاربعاء|الاربعا|الربوع)', 'الخميس', 'الجمعه', 'السبت'];
const UNTIL = '(?:و?(?:الي|لين|لحد|لغايه|حتي|بحد|قبل|اخرها|اخر موعد)|ل)';
const TIME = '(?:(\\d{1,3})\\s*(?:دقيقه|دقايق|د|mins?|minutes?)|(دقيقتين|نص ساعه|نصف ساعه|ساعه الا ربع|ساعه وربع|ساعه ونص|ساعه ونصف|ساعتين|ساعه))';
const HOURS = new Map([['دقيقتين', 2], ['نص ساعه', 30], ['نصف ساعه', 30], ['ساعه الا ربع', 45], ['ساعه', 60], ['ساعه وربع', 75], ['ساعه ونص', 90], ['ساعه ونصف', 90], ['ساعتين', 120]]);
const LECTURE = '(?:محاضره|وحده|واحده|درس|lecture)';
const numberOf = (w) => (/^\d+$/.test(w) ? +w : NUMBERS.get(flat(w)) || 0);

// The day after today that the words name, and the words less that.
function untilOf(text, today) {
  let by = ''; const saturday = add(today, 6 - dow(today));
  const take = (p, f) => { text = text.replace(rx(p), (m, pre, ...g) => { by = f(m, g) || by; return ' '; }); };
  DAY.forEach((d, i) => take(`${UNTIL}\\s*(?:يوم\\s+)?(?:نهايه\\s+)?${d}`, (m) => { const at = add(today, ((i - dow(today) + 7) % 7) || 7); return /قبل/.test(m) ? add(at, -1) : at; }));
  take(`${UNTIL}\\s*بعد\\s+بكر(?:ه|ا)`, () => add(today, 2)); take(`${UNTIL}\\s*بكر(?:ه|ا)`, () => add(today, 1));
  take(`(?:${UNTIL}\\s*)?(?:نهايه|اخر)\\s+(?:الاسبوع|هالاسبوع)`, () => saturday);
  take('(?:الاسبوع|للاسبوع)\\s+(?:الجاي|القادم|الثاني)', () => add(saturday, 7));
  take('(?:خلال|علي|في|ب)\\s*(?:(\\d{1,2}|[\\u0621-\\u064a]+)\\s+)?(ايام|يوم|يومين|اسبوع|اسبوعين)', (m, [n, unit]) => { const u = flat(unit); const k = n ? numberOf(n) : 1; return k ? add(today, (u === 'يومين' ? 2 : u === 'اسبوعين' ? 14 : u === 'اسبوع' ? 7 * k : k) - 1) : ''; });
  return [by && diff(today, by) < 1 ? add(today, 1) : by && diff(today, by) > 60 ? add(today, 60) : by, text];
}
// How long each of them is, and the words less that: «كل محاضرة 45 دقيقة»، «3 دقايق للصفحة».
function eachIn(text, one, more = []) {
  let mins = 0;
  const take = (p) => { text = text.replace(rx(p), (m, pre, n, w) => { mins = n ? +n : HOURS.get(flat(w || '').replace(/\s+/g, ' ')) || mins; return ' '; }); };
  take(`و?(?:(?:كل|مده|وقت|طول|each)\\s+(?:ال)?|ال)${one}\\s+(?:(?:مدت(?:ه|ها)|[يت]اخذ|يبيل(?:ه|ها)|حوالي|تقريبا)\\s+)*${TIME}(?:\\s+تقريبا)?`);
  take(`و?${TIME}\\s+(?:لكل|كل|لل|ل|per)\\s*${one}`); more.forEach(take);
  return [mins, text];
}
function minutesOf(text) {
  const [mins, rest] = eachIn(text, LECTURE, [`و?(?:مدتها\\s+)?${TIME}`]);
  return [mins && Math.min(600, Math.max(5, mins)), rest];
}

const bare = (s) => flat(clean(s)).split(' ').map((w) => w.replace(/^ال(?=..)/, '')).join(' ');
const same = (a, b) => !!a && !!b && bare(a) === bare(b);
// Every word that is no subject. The word under the student's finger is held back while it may still become one of them.
const PLAIN = [...NUMBERS.keys(), ...ONE, ...MANY, ...PAIR, ...FILL, ...LINK, ...NEXT, ...EACH[1], ...words('كل لكل وحدة واحدة إلى لين لحد حتى قبل خلال على بكرة نهاية آخر دقيقة دقايق ساعة ساعتين نص نصف أيام يوم يومين أسبوعين مدة مدتها المحاضرة المحاضرات مواد')];
const isOpen = (k) => [k, k.replace(/^و(?=.)/, '')].some((h) => h.length < 2 || PLAIN.some((w) => w.length > h.length && w.startsWith(h)));
const isUnit = (k) => { const w = k.replace(/^ال/, ''); return MANY.has(w) || PAIR.has(w) || ONE.has(w === 'محاضره' ? w : k); }; // «الفصل الأول» belongs to a name

// The words as counts, parts of names, and what stands between them.
function read(text, names) {
  const out = []; let and = false; const first = names.map((n) => flat(n).split(' ')[0]);
  const put = (x) => { out.push({ ...x, and }); and = false; };
  for (const line of text.split(/[\n،,؛;•|+&]+|\.(?=\s|$)/)) {
    const list = line.replace(/([\u0621-\u064a])(?=\d)/g, '$1 ').replace(/(\d)(?=[\u0621-\u064a])/g, '$1 ').split(/[\s:=×*()«»"“”]+|(?:^|\s)[-–—x](?=\s)/i).filter(Boolean);
    for (let i = 0; i < list.length; i++) {
      let w = list[i]; let k = flat(w);
      if (k === 'و') { and = true; continue; }
      if (/^و../.test(k) && !NUMBERS.has(k)) { // «و» is a word of its own here, unless the name begins with it
        const rest = k.slice(1); const known = NUMBERS.has(rest) || isUnit(rest) || FILL.has(rest) || LINK.has(rest) || NEXT.has(rest) || rest === 'كل' || rest === 'لكل' || EACH[1].has(rest);
        if (known || (!first.includes(k) && (first.includes(rest) || (!WAW.has(k) && (out.length > 0 || /^وال/.test(k)))))) { and = true; w = w.slice(1); k = rest; }
      }
      const after = flat(list[i + 1] || '');
      if (NEXT.has(k)) { out.push({ end: true }); and = false; } else if ((k === 'كل' || k === 'لكل') && EACH[0].has(after)) { put({ each: true }); i++; } else if (EACH[1].has(k)) put({ each: true });
      else if (k === 'وحده' && !isUnit(flat(list[i - 1] || '')) && after && !/^و/.test(after) && !isUnit(after)) put({ w }); // «وحدة العناية» is a name
      else if (/^\d{1,4}$/.test(k) || NUMBERS.has(k)) put({ n: /^\d/.test(k) ? +k : NUMBERS.get(k), w });
      else if (isUnit(k)) { const u = k.replace(/^ال/, ''); if (PAIR.has(u)) put({ n: 2, w, unit: true }); else if (u === k || !ONE.has(u)) put({ unit: ONE.has(u) ? 1 : 2 }); } else if (k === 'مواد' ? !/^ال/.test(after) : FILL.has(k)) continue;
      else if (k === 'كل' || k === 'لكل') { if (isUnit(after)) i++; }
      else put(LINK.has(k) ? { w, link: true } : { w });
    }
    out.push({ end: true }); and = false;
  }
  // «خمسة عشر»، «خمسة وعشرين»، «4 محاضرات»، «محاضرات 4» and «محاضرة وحدة» are one count each.
  const l = [];
  for (const x of out) {
    const p = l[l.length - 1];
    if (x.n && p?.n && !p.unit && p.n < 10 && !/^\d/.test(x.w) && (x.and ? x.n >= 20 && !/^\d/.test(p.w) : x.n === 10)) p.n += x.n;
    else if (x.unit && !x.n) { if (p?.n && !p.unit && !x.and) p.unit = true; else if (x.unit === 1) l.push({ n: 1, unit: true, lone: true, and: x.and }); else l.push({ many: true, and: x.and }); } else if (x.n && !x.and && (p?.many || p?.lone)) l[l.length - 1] = { n: x.n, unit: true, and: p.and };
    else l.push(x);
  }
  return l.filter((x) => !x.many);
}

// Names joined by «and»: one subject («الإحصاء والاحتمالات»), or one after another.
function apart(groups, names) {
  const text = (l) => l.map((g) => g.join(' ')).join(' و'); const mine = (g) => names.some((n) => same(n, g.join(' '))); const one = (g) => mine(g) || ALONE.has(flat(g.join(' ')).replace(/^ال/, ''));
  if (groups.length < 2 || names.some((n) => same(n, text(groups)))) return [text(groups)];
  const out = [[groups[0]]];
  for (let i = 1; i < groups.length; i++) {
    const a = groups[i - 1]; const b = groups[i]; const end = flat(a[a.length - 1]); const start = flat(b[0]);
    const couple = COUPLES.has(`${end.replace(/^ال/, '')} ${start.replace(/^ال/, '')}`);
    if (!(mine(a) && mine(b)) && (couple || (groups.length === 2 && /^ال/.test(end) && /^ال/.test(start) && !(one(a) && one(b))))) out[out.length - 1].push(b); else out.push([b]);
  }
  return out.map(text);
}

// `names` are the subjects the student has, and `live` says that the last word may not be whole yet.
// {subjects: [{name, count}], by, mins, exam}: a count or a day that was not said is 0 or ''.
export function sentence(typed, { today, names = [], live = false }) {
  let text = westernDigits(typed).replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069\u0640]/g, '').replace(/\u00a0/g, ' ').replace(rx('ان ?شاء? ?الله'), ' ').replace(/(^|\n)[^\n:،,]*مواد[^\n:،,]*:/g, '$1').replace(/(^|\s)([\u0621-\u064a]+|\d+)\s+مواد(?=\s|$)/g, (m, a, n) => (numberOf(n) ? ' ' : m)); // «3 مواد»
  const exam = /(^|\s)و?(ال)?([اأإ]ختبار|[اأإ]متحان|كويز|ميد|فاينل)/.test(text) || /\d\s*\/\s*\d/.test(text); text = text.replace(/\d{1,4}\s*\/\s*\d{1,2}(\s*\/\s*\d{2,4})?/g, ' ');
  let by; let mins; [by, text] = untilOf(text, today); [mins, text] = minutesOf(text);
  const last = live && text.match(/(?:^|[^\u0621-\u064aa-z\d])([\u0621-\u064aa-z]+)$/i); if (last && isOpen(flat(last[1]))) text = text.slice(0, -last[1].length);
  const tail = text.match(new RegExp(`(^|\\s)${loose('(?:خلال|لين|لحد|لغايه|حتي|الي|قبل|علي|في)')}\\s+(\\d+|[\\u0621-\\u064a]+)\\s*$`, 'i')); if (tail && numberOf(tail[2])) text = text.slice(0, tail.index); // «خلال 5»: its «أيام» is still to come
  const list = read(text, names); const got = []; let each = 0;
  let groups = []; let wait = 0;
  const done = (n) => { if (groups.length) for (const name of apart(groups, names)) got.push({ name, count: n }); groups = []; wait = 0; };
  list.forEach((x, i) => {
    const next = list[i + 1];
    if (x.end) { if (!groups.length && wait && got.length && !got[got.length - 1].count) got[got.length - 1].count = wait; done(wait); } else if (x.each) { const near = [next, list[i - 1]].find((y) => y?.n); if (near) { each = near.n; if (near === list[i - 1] && wait === near.n) wait = 0; if (near === next) next.used = true; } } else if (x.n && !x.used) {
      const course = groups.length && !x.unit && !x.and && (x.n > COURSE || (next?.n && !next.and) || (wait && !(next?.w && !next.and && !next.n))); // «رياضيات 2»
      if (course) groups[groups.length - 1].push(x.w); else if (!groups.length) wait = x.n; else if (wait) { done(wait); wait = x.n; } else done(x.n);
    } else if (x.link) { if (groups.length && !x.and && next?.w && !next.n) groups[groups.length - 1].push(x.w); else if (x.and && next) next.and = true; } else if (x.w && !x.n) {
      let { w } = x; if (!groups.length || x.and) { if (/^لل../.test(w)) w = `ال${w.slice(2)}`; else if (wait && /^بال../.test(w)) w = w.slice(1); }
      if (!groups.length || x.and) groups.push([w]); else groups[groups.length - 1].push(w);
    }
  });
  const subjects = [];
  for (const g of got) {
    const name = names.find((n) => same(n, g.name)) || clean(g.name, 80); if (!name) continue;
    const count = Math.min(MOST, g.count || each); const old = subjects.find((s) => same(s.name, name));
    if (old) old.count = Math.min(MOST, old.count + count); else subjects.push({ name, count });
  }
  return { subjects: subjects.slice(0, 20), by, mins, exam };
}

// ---- a task with the day it is handed in: «واجب الإحصاء تسليمه الخميس ساعتين» ------------------------
// A day alone says when to do it, so it takes a word of handing in: one that may stand anywhere, or one right before the day.
const ASK = '(?:(?:ال|لل)?تسليم(?:ه|ها|هم|ي)?|موعد\\s+(?:ال)?تسليم(?:ه|ها)?|اخر\\s+(?:موعد|مهله)(?:\\s+(?:له|لها|للتسليم|لتسليم(?:ه|ها)?))?|(?:ا|ن|ي|بن|با)سلم(?:ه|ها)?|يتسلم|تتسلم|(?:ال)?ديد ?لاين(?:ه|ها)?|deadline|due(?:\\s+date)?)';
const TILL = '(?:و?(?:قبل|الي|لين|لحد|لغايه|حتي|بحد)|موعد(?:ه|ها)|اخر\\s+يوم|اخر(?:ه|ها)|مهلت(?:ه|ها)|by|before|until|till)';
const ENGLISH = ['sun', 'mon', 'tues?', 'wed(?:nes)?', 'thu(?:rs)?', 'fri', 'sat(?:ur)?']; const MONTHS_EN = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const COMING = '(?:\\s+(?:الجاي|الجايه|القادم|القادمه|المقبل|هذا))?';
const BARE = DAY.map((d) => d.replace(/ال/g, '')); // «للخميس»
// The days a deadline may name, as [pattern in flat letters, what it is from today on], and then the pattern for a day that stands alone,
// if that has to say more.
function daysNamed(today) {
  const week = (i) => add(today, ((i - dow(today) + 7) % 7) || 7); const on = (d, m, y) => { // without a year it is the next time this day comes
    const make = (year) => `${year}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`; const year = y ? (+y < 100 ? 2000 + +y : +y) : +today.slice(0, 4); const s = make(year);
    return !valid(s) ? '' : !y && s < today ? make(year + 1) : s;
  };
  const month = (w) => { const k = flat(w); const i = MONTHS.findIndex((x) => flat(x) === k); return 1 + (i >= 0 ? i : MONTHS_EN.findIndex((x) => k.startsWith(x))); };
  return [
    ['(\\d{4})[-/.](\\d{1,2})[-/.](\\d{1,2})', (y, m, d) => on(d, m, y)], ['(\\d{1,2})\\s?[-/.]\\s?(\\d{1,2})(?:\\s?[-/.]\\s?(\\d{4}|\\d{2}))?', on, '(?:يوم|ب?تاريخ|on)\\s+(\\d{1,2})\\s?[-/.]\\s?(\\d{1,2})(?:\\s?[-/.]\\s?(\\d{4}|\\d{2}))?'],
    [`(\\d{1,2})\\s*(${MONTHS.map(flat).join('|')}|(?:${MONTHS_EN.join('|')})[a-z]*)(?:\\s+(\\d{4}))?`, (d, m, y) => on(d, month(m), y)],
    ...DAY.map((d, i) => [`(?:يوم\\s+)?${d}${COMING}`, () => week(i)]), ...ENGLISH.map((d, i) => [`(?:next\\s+)?${d}(?:day)?`, () => week(i), `(?:(?:on|next)\\s+)?${d}day`]),
    ['بعد\\s+(?:بكره|بكرا|باكر|غدا?)', () => add(today, 2)], ['بكره|بكرا|باكر|غدا?|tomorrow', () => add(today, 1)], ['اليوم|الليله|today|tonight', () => today, '(?:اليوم|الليله|today|tonight)(?!\\s+ال)', true], // «اليوم الوطني»: also after another day
    ['بعد\\s+(?:(\\d{1,2}|[\\u0621-\\u064a]+)\\s+)?(ايام|يومين|يوم|اسبوعين|اسبوع|اسابيع|شهرين|شهر)', (n, unit) => { const u = flat(unit); const k = n ? numberOf(n) : 1; return k ? add(today, u === 'يومين' ? 2 : u === 'اسبوعين' ? 14 : u === 'شهرين' ? 60 : u === 'شهر' ? 30 * k : /^اس/.test(u) ? 7 * k : k) : ''; }],
    ['(?:نهايه|اخر)\\s+(?:الاسبوع|هالاسبوع)', () => add(today, dow(today) < 4 ? 4 - dow(today) : dow(today) < 6 ? 6 - dow(today) : 5)], // the last day of classes, or of the weekend
    [`الاسبوع\\s+(?:الجاي|القادم|المقبل|الثاني)`, () => add(today, 7 - dow(today))], // its first day, to be on the safe side
  ];
}
const half = (w) => ({ نص: 30, نصف: 30, ربع: 15, ثلث: 20 })[flat(w || '')] || 0;
const LENGTHS = [
  ['(\\d{1,2}|[\\u0621-\\u064a]+)\\s*(?:ساعات|ساعه|hours?|hrs?|h)(?:\\s+و(نص|نصف|ربع|ثلث))?', (n, w) => (numberOf(n) ? numberOf(n) * 60 + half(w) : 0)],
  ['ساعتين(?:\\s+و(نص|نصف|ربع|ثلث))?', (w) => 120 + half(w)], ['(نص|نصف|ربع|ثلث)\\s+ساعه', half], ['ساعه\\s+الا\\s+(ربع|ثلث)', (w) => 60 - half(w)], ['ساعه(?:\\s+و(نص|نصف|ربع|ثلث))?', (w) => 60 + half(w)],
  ['(\\d{1,4})\\s*(?:دقيقه|دقايق|د|mins?|minutes?)', (n) => +n],
];
// How long it takes in all, and the words less that.
function lengthIn(text) {
  let mins = 0;
  for (const [p, f] of LENGTHS) {
    text = text.replace(rx(`(?:و?(?:لمده|مدت(?:ه|ها)|[يت]اخذ(?:\\s+(?:مني|لها|له))?|يبي?ل(?:ه|ها)|تبي?ل(?:ه|ها)|حوالي|تقريبا)\\s+)*(?:${p})(?:\\s+تقريبا)?`), (m, pre, ...g) => { const got = mins ? 0 : f(...g); if (!got) return m; mins = got; return ' '; });
    if (mins) break;
  }
  const bar = !mins && text.match(/\|\s*(\d{1,4})\s*$/); if (bar) { mins = +bar[1]; text = text.slice(0, bar.index); }
  return [mins, text];
}
// What a task is counted in, as it is written: one or more of them, two, and the short form that stands only before the numbers.
const COUNTED = [['p', 'صفحه|صفحات|pages?|pgs?', 'صفحتين', '|ص|pp?\\.?'], ['s', 'سلايد(?:ات|ز)?|شريحه|شرايح|slides?', 'سلايدين|شريحتين', ''], ['q', 'سؤال|سوال|اسيله|questions?', 'سؤالين|سوالين', ''], ['m', 'مساله|مسايل|problems?', 'مسالتين', ''], ['e', 'تمرين|تمارين|exercises?', 'تمرينين', '']];
const HUNDREDS = new Map([['ميه', 100], ['مايه', 100], ['ميتين', 200], ['مايتين', 200], ...['ثلاث', 'اربع', 'خمس', 'ست', 'سبع', 'ثمان', 'تسع'].flatMap((w, i) => ['ميه', ' ميه', 'مايه', ' مايه'].map((h) => [w + h, (i + 3) * 100]))]);
const WORD = `(?:${[...NUMBERS.keys(), ...HUNDREDS.keys()].filter((w) => /[\u0621-\u064a]/.test(w)).sort((a, b) => b.length - a.length).join('|')})`;
const worth = (s) => (/^\d+$/.test(s) ? +s : s.split(/\s+و/).reduce((n, w) => n + (HUNDREDS.get(flat(w).replace(/\s+/g, ' ')) || numberOf(w)), 0));
const around = (p) => new RegExp(`((?:^|[\\s(«"،,:])(?:[وبل]|ال)?)(${loose(p)})(?=$|[\\s)»"،,؛;:.])`, 'gi');
// For each kind: the numbers it goes from and to («من صفحة 30 إلى 90»، «ص 30-90»، «الأسئلة من 1 إلى 20»), and how many there are
// («60 صفحة»، «خمسة وعشرين سؤال»). «واجب 3 صفحة 45» and «10 صفحات كل يوم» do not say how many.
const SAID = COUNTED.map(([unit, some, two, short]) => [unit,
  around(`(?:من\\s+)?(?:ال)?(?:${some}${short})\\s*(?:رقم\\s+)?(?:من\\s+)?(\\d{1,5})\\s*(?:[-–—]|الي|لين|لحد|لغايه|حتي|ل|to|till|until)\\s*(?:ال)?(?:(?:${some}${short})\\s*)?(\\d{1,5})`),
  around(`(?:(\\d{1,4}|${WORD}(?:\\s+و${WORD})?)\\s*(?:${some})|${two})(?!\\s*\\d)(?!\\s+(?:كل\\s+يوم|يوميا|باليوم|في\\s+اليوم|a\\s+day|per\\s+day))`)]);
function rangeIn(text) {
  for (const [unit, range] of SAID) for (const [, pre, words, a, b] of text.matchAll(range)) if (+a > 0 && +b > +a && +b - +a < 5000) return { unit, amt: +b - +a + 1, start: +a, words, at: text.indexOf(pre + words) + pre.length, range: true };
  return null;
}
const countsIn = (text) => SAID.flatMap(([unit, , many]) => [...text.matchAll(many)].map((m) => ({ unit, amt: m[3] ? worth(m[3]) : 2, start: 1, words: m[2], at: m.index + m[1].length })));
// How many there are to do: {unit, amt, start, words}, with the words as they were written and where they stand. Nothing if the text does
// not say it, or speaks of two different things.
export function amountIn(text) {
  const range = rangeIn(text); const rest = countsIn(range ? text.slice(0, range.at) + text.slice(range.at + range.words.length) : text);
  return range ? (rest.length ? null : range) : rest.length === 1 && rest[0].amt > 1 ? rest[0] : null;
}
// The name of a task when its numbers change: what it says of the old ones follows, and anything else in it is the student's own.
export function retitled(title, was, next) {
  if (['unit', 'amt', 'start'].every((k) => was?.[k] === next?.[k])) return title; const said = was?.unit && next?.unit ? amountIn(title) : null; if (!said || said.unit !== was.unit || said.amt !== was.amt || (said.range && said.start !== was.start)) return title;
  const words = said.range ? numbersWords(next, [[next.start, next.start + next.amt - 1]]) : amount(next.amt, next.unit); const from = said.range && /^من\s/.test(said.words) ? 'من ' : '';
  return clean(`${title.slice(0, said.at)}${from}${words.replace(/\u00a0/g, ' ')}${title.slice(said.at + said.words.length)}`);
}
// {title, due, mins}: mins is 0 when it was not said. Nothing for a text that names no day to hand it in. If it says how many pages or
// questions there are, {unit, amt, start} too.
const HELD = '\ue000'; // stands for «صفحة 5-12» while the day is looked for, which would be read as one
const plainText = (typed) => westernDigits(typed).replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069\u0640\ue000-\ue003]/g, '').replace(/\u00a0/g, ' ').replace(/(غد|ظهر|عصر|صباح|مساء|ليل|يومي|[أا]سبوعي)(?:\u064bا|ا\u064b|\u064b)/g, (m, w) => (w === 'مساء' ? w : `${w}ا`));
const edges = (s) => clean(s).replace(/^[\s,،:؛.\-–—|]+|[\s,،:؛.\-–—|]+$/g, '').replace(/(?:^|\s)(?:و|في|يوم)$/, '').replace(/^(?:و|في|يوم)\s+/, '').trim();
function dueIn(typed, today) {
  let text = plainText(typed); let due = '';
  const range = rangeIn(text); if (range) text = text.slice(0, range.at) + HELD + text.slice(range.at + range.words.length);
  text = text.replace(rx(`من\\s+(?:يوم\\s+)?(?:${DAY.join('|')}|اليوم|بكره)(?=\\s+(?:الي|لين|لحد|حتي)\\s)`), ' '); // «من الأحد إلى الخميس» ends on Thursday
  const take = (p, f) => { if (!due) text = text.replace(rx(p), (m, pre, ...g) => { const day = due ? '' : f(...g); if (!day || day < today) return m; due = day; return ' '; }); };
  const named = daysNamed(today); const near = (p) => `(?:(?:${ASK}|${TILL})\\s*:?\\s*(?:(?:هو|في|ب|يوم|on|by|نهايه|is)\\s+)*)(?:${p})`;
  for (const [p, f] of named) take(near(p), f);
  BARE.forEach((d, i) => take(`(?:${ASK}\\s+)?(?:لل|ليوم\\s+ال)${d}${COMING}`, () => add(today, ((i - dow(today) + 7) % 7) || 7)));
  take('(?:لبكره|لبكرا)', () => add(today, 1));
  if (!due && rx(ASK).test(text)) for (const [p, f] of named) take(`(?:(?:في|ب|يوم|on)\\s+)*(?:${p})`, f);
  if (!due) return null;
  let each = 0; [each, text] = eachIn(text, `(?:${COUNTED.map(([, some]) => some).join('|')})`); let mins; [mins, text] = lengthIn(text);
  const much = amountIn(text.replace(HELD, range?.words || '')); if (much && each && !mins) mins = each * much.amt;
  return { title: edges(text.replace(rx(ASK), ' ').replace(HELD, range?.words || ' ')), due, mins, ...(much ? { unit: much.unit, amt: much.amt, start: much.start } : {}) };
}
export const deadline = (typed, today) => { const got = dueIn(typed, today); return got && { ...got, title: got.title || 'واجب' }; };

// ---- a task with its day, its hour and how often it comes: «مراجعة التفاضل بكرة 5 العصر»، «حفظ كل يوم بعد الفجر» ----------------------
// A day without a word of handing in is the day to do it, unless it is part of a name: «سورة الجمعة»، «واجب الخميس»، «محاضرة الأحد».
const OWNERS = words('سورة خطبة صلاة درس دروس محاضرة محاضرات سكشن سكاشن لاب معمل واجب واجبات جدول خطة ملخص ملخصات شرح قبل بعد من');
const SOON = '(?:الصبح|الصباح|صباحا|الضحي|الفجر|الظهر|ظهرا|العصر|عصرا|المغرب|المساء|المسا|مساء|العشاء|العشا|بالليل|الليل|ليلا)'; // the parts of a day
const HOURS12 = `(\\d{1,2}|${[...NUMBERS].filter(([w, n]) => n <= 12 && /[\u0621-\u064a]/.test(w)).map(([w]) => w).sort((a, b) => b.length - a.length).join('|')})`;
const MORE = '(?:\\s+(و(?:نص|نصف|ربع|ثلث)|الا\\s+(?:ربع|ثلث)))?'; const AMPM = '[ap]\\.?m\\.?'; const WEEKDAY = `(?:${BARE.join('|')})`; const ERA = `(?!\\s+ال(?!${WEEKDAY}|يوم|ليله|ساعه))`; // «5 العصر العباسي» is no hour
const CALLS = ['الفجر', 'الظهر', 'العصر', 'المغرب', 'العشاء']; const AFTER = 30; // minutes after the call, when its prayer is over
const five = (m) => Math.ceil(m / 5) * 5; const partOfDay = (w) => { const k = flat(w || '').replace(/[.\s]/g, '').replace(/^بال/, 'ال'); return { العشا: 'العشاء', المسا: 'المساء', مساء: 'المساء', الصبح: 'الصباح', صباحا: 'الصباح', ظهرا: 'الظهر', عصرا: 'العصر', ليلا: 'الليل' }[k] || k; };
// The minute of the day these words say: [it], or both that it may be where nothing says which half of the day. Nothing for an hour past
// midnight: that is still the evening before.
function hourOf(h, mm, more, part) {
  const n = numberOf(h); const m = +(mm || 0); const w = partOfDay(part); if (!(n >= 0 && n < 24) || m > 59 || (n === 0 && !/^0/.test(h))) return null;
  const extra = { ونص: 30, ونصف: 30, وربع: 15, وثلث: 20, 'الا ربع': -15, 'الا ثلث': -20 }[flat(more || '').replace(/\s+/g, ' ')] || 0; const at = (hour) => hour * 60 + m + extra;
  if (n > 12 || n === 0) return n ? [at(n)] : null; const half = n % 12; if (/^(الصباح|الضحي|الفجر|ص|am)$/.test(w)) return half ? [at(half)] : null;
  if (w === 'الليل') return n >= 6 && n < 12 ? [at(half + 12)] : null; if (w === 'الظهر') return [at(n === 10 || n === 11 ? n : half + 12)];
  return w || n === 12 || n < 7 ? [at(half + 12)] : [at(half), at(half + 12)];
}
// {title, days, at, mins, every, until}: what was not said is [], null, 0 or ''. Nothing for a text that is only a name. `calls` gives the
// prayers of a day, `start` is the minute the student's day of study begins at, and `early` the first that is not of the night before.
export function timely(typed, { today, minute = 0, calls = null, start = 960, early = 240 }) {
  let text = plainText(typed); const range = rangeIn(text); if (range) text = text.slice(0, range.at) + HELD + text.slice(range.at + range.words.length);
  let days = []; let hour = null; let mins = 0; let every = 0; let until = ''; let call = ''; const named = daysNamed(today); const WHEN = '\ue001'; const DAYS_AT = '\ue002';
  const take = (p, f, put) => { text = text.replace(rx(p), (m, pre, ...g) => { const rest = g.pop(); const at = g.pop(); return f(g, rest.slice(0, at).trim()) ? `${pre}${put}` : m; }); };
  // The hour, and until which one: «من 5 إلى 7 العصر».
  take(`من\\s+(الساعه\\s+)?${HOURS12}(?::(\\d\\d))?${MORE}(?:\\s*(${SOON}|${AMPM}))?\\s+(?:الي|لين|لحد|حتي|ل|to)\\s*(?:الساعه\\s+)?${HOURS12}(?::(\\d\\d))?${MORE}(?:\\s*(${SOON}|${AMPM}))?`, ([clock, h, mm, more, part, h2, mm2, more2, part2]) => {
    if (hour || !(clock || part || part2 || mm || mm2)) return false; const a = hourOf(h, mm, more, part || part2); const b = hourOf(h2, mm2, more2, part2 || part); if (!a || !b) return false;
    const from = a[a.length - 1]; const to = b.find((x) => x > from) ?? b[0] + 720; if (to <= from || to - from > 600) return false; hour = [from]; mins = to - from; return true;
  }, WHEN);
  take(`(?:(?:في|علي|ب|at)\\s*)?(?:الساعه)\\s*${HOURS12}(?::(\\d\\d))?${MORE}(?:\\s*(${SOON}|${AMPM}|[صم]))?${ERA}`, ([h, mm, more, part]) => { const got = !hour && hourOf(h, mm, more, part); if (!got) return false; hour = got; return true; }, WHEN);
  take(`(?:(?:في|ب|at)\\s*)?(\\d{1,2}):(\\d\\d)(?:\\s*(${SOON}|${AMPM}|[صم]))?${ERA}`, ([h, mm, part]) => { const got = !hour && hourOf(h, mm, '', part); if (!got) return false; hour = got; return true; }, WHEN);
  take(`(?:(?:في|ب|at)\\s*)?${HOURS12}${MORE}\\s*(${AMPM}|${SOON})${ERA}`, ([h, more, part]) => { const got = !hour && hourOf(h, '', more, part); if (!got) return false; hour = got; return true; }, WHEN);
  text = text.replace(new RegExp(`(^|\\s)(${loose('الليله')})\\s+${loose(HOURS12 + MORE)}\\s*(?=$|[،,])`), (m, pre, night, h, more) => { const got = !hour && hourOf(h, '', more, 'الليل'); if (!got) return m; hour = got; return `${pre}${night} ${WHEN}`; }); // «الليلة 9»
  if (!hour && calls) take(`بعد\\s+(?:صلاه\\s+)?(${CALLS.join('|')}|العشا)${ERA}`, ([w]) => { if (call) return false; call = partOfDay(w); return true; }, WHEN);
  // How often, and then the days: a day of the week, or more than one of them.
  const other = `(?:\\s*(?:و|،)\\s*(?:يوم\\s+)?(?:ال)?${WEEKDAY})*`; const week = (w) => { const i = BARE.findIndex((d) => new RegExp(`^(?:ال)?${d}$`).test(flat(w))); return i < 0 ? '' : add(today, (i - dow(today) + 7) % 7); };
  const all = (s) => [...new Set(s.split(/\s*(?:\sو|،|^و)\s*|\s+/).map((w) => w.replace(/^و(?=ال)/, '')).map(week).filter(Boolean))].sort();
  take(`(?:كل|every)\\s+(?:يوم\\s+)?((?:ال)?${WEEKDAY}${other})`, ([l]) => { if (every) return false; every = 7; days = all(l); return true; }, DAYS_AT);
  ENGLISH.forEach((d, i) => take(`every\\s+${d}day`, () => { if (every) return false; every = 7; days = [add(today, (i - dow(today) + 7) % 7)]; return true; }, DAYS_AT));
  take('(?:كل\\s+(?:يوم|ليله)|يوميا|every\\s*day|daily)', () => { if (every) return false; every = 1; return true; }, DAYS_AT);
  take('(?:كل\\s+اسبوع|اسبوعيا|weekly|every\\s+week)', () => { if (every) return false; every = 7; return true; }, ' ');
  // «كل يوم إلى الخميس»، «كل يوم لمدة أسبوعين»: when it ends.
  if (every) { for (const [p, f] of named) take(`${TILL}\\s*(?:(?:يوم|نهايه)\\s+)*(?:${p})`, (g) => { const day = until ? '' : f(...g); if (!day || day <= today) return false; until = day; return true; }, ' ');
    take('(?:لمده|مده|خلال|for)\\s+(?:(\\d{1,2}|[\\u0621-\\u064a]+)\\s+)?(ايام|يومين|يوم|اسبوعين|اسبوع|اسابيع|شهرين|شهر|days?|weeks?)', ([n, unit]) => { const u = flat(unit); const k = n ? numberOf(n) : 1; if (until || !k) return false; until = add(days[0] || today, (u === 'يومين' ? 2 : u === 'اسبوعين' ? 14 : u === 'شهرين' ? 60 : u === 'شهر' ? 30 * k : /^(اس|week)/.test(u) ? 7 * k : k) - 1); return true; }, ' '); }
  const owned = (before) => { const w = flat(before.split(/\s/).pop()); return OWNERS.has(w) || OWNERS.has(w.replace(/^و/, '')); };
  if (!days.length) take(`(?:يوم\\s+)?(ال${WEEKDAY}(?:\\s*(?:و|،)\\s*(?:يوم\\s+)?ال${WEEKDAY})+)`, ([l], before) => { if (owned(before)) return false; days = all(l).map((d) => (d === today && !every ? add(d, 7) : d)).sort(); return true; }, DAYS_AT);
  if (!days.length) for (const [p, f, alone] of named) { take(alone || `(?:يوم\\s+)?(?:${p})`, (g, before) => { const day = days.length || owned(before) ? '' : f(...g); if (!day || day < today) return false; days = [day]; return true; }, DAYS_AT); if (days.length) break; }
  // «بكرة والثلاثاء»: the days that follow it.
  if (days.length && !every) for (let more = true; more && days.length < 7;) { more = false; for (const [p, f, alone, strict] of named) { take(`${DAYS_AT}\\s*[،,]?\\s*و\\s*(?:يوم\\s+)?(?:${strict ? alone : p})`, (g) => { const day = more ? '' : f(...g); if (!day || day < today) return false; more = true; if (!days.includes(day)) days.push(day); return true; }, DAYS_AT); if (more) break; } }
  days.sort();
  // «بكرة العصر»: a part of the day says an hour only after its day.
  if (!hour && !call) text = text.replace(new RegExp(`(${DAYS_AT})\\s*(?:وقت\\s+|في\\s+)?${loose(`(${SOON})${ERA}`)}(?=\\s|$|[،,؛;.])`), (m, mark, w) => { const k = partOfDay(w); if (CALLS.includes(k) && calls) call = k; else { const at = { الصباح: 540, الضحي: 570, المساء: 1140, الليل: 1260 }[k]; if (!at) return m; hour = [at]; } return mark; });
  const pages = amountIn(text.replace(HELD, range?.words || '')); let each = 0; if (!mins && pages) { [each, text] = eachIn(text, `(?:${COUNTED.map(([, some]) => some).join('|')})`); mins = each * pages.amt; } if (!mins) [mins, text] = lengthIn(text);
  const title = edges(text.replace(HELD, range?.words || ' ').replace(/[\ue001\ue002]/g, ' ')).replace(/\s+([،,])/g, '$1'); const heard = days.length || hour || call || mins || every; if (!heard || !title || !/[\u0621-\u064aa-z]/i.test(title)) return null;
  // Which half of the day, and whether that is still ahead: an hour that is over, with no day named, is tomorrow's.
  let at = null; const first = days[0] || today;
  if (call) { const c = (d) => { const x = calls(d)[CALLS.indexOf(call)]; return x ? five(x[1] + AFTER) : null; }; at = c(first); if (!days.length && at !== null && at <= minute) { days = [add(today, 1)]; at = c(days[0]); } } else if (hour) {
    at = hour.length < 2 ? hour[0] : first === today ? hour.find((x) => x > minute) ?? hour[1] : hour[start >= 720 ? 1 : 0]; if (!days.length && at <= minute) { days = [add(today, 1)]; if (hour.length > 1) at = hour[start >= 720 ? 1 : 0]; }
  }
  if (at !== null && (at < early || at > 1439)) return null;
  return { title, days, at, mins: mins && Math.max(5, mins), every, until, ...(pages ? { unit: pages.unit, amt: pages.amt, start: pages.start } : {}) };
}

// ---- a big one with no day to hand it in: «كتاب الإدارة 300 صفحة، 15 صفحة كل يوم» ------------------------------------------------------
const EASE = '(?:علي\\s+(?:راحتي|راحتك|مهلي|كيفي)|براحتي|(?:بدون|بلا)\\s+موعد(?:\\s+(?:تسليم|محدد))?)'; const DAILY = '(?:كل\\s+يوم|يوميا|باليوم|في\\s+اليوم|a\\s+day|per\\s+day|daily|every\\s+day)';
const PACES = COUNTED.map(([unit, some, two]) => [unit, around(`(?:(\\d{1,4}|${WORD}(?:\\s+و${WORD})?)\\s*(?:${some})|${two})\\s+${DAILY}`)]);
// {title, due: '', mins, unit, amt, start, each, eachMins, free}: how much of it there is, and how much of that a day, counted or in
// minutes. `free` says that it was asked for. Nothing for what has no size and was not asked to be at ease.
export function easy(typed) {
  let text = plainText(typed); let free = false; let each = 0; let eachMins = 0; let kind = ''; text = text.replace(rx(EASE), () => { free = true; return ' '; });
  for (const [unit, p] of PACES) text = text.replace(p, (m, pre, all, n) => { if (each) return m; each = n ? worth(n) : 2; kind = unit; return `${pre}`; });
  if (!each) for (const [p, f] of LENGTHS) text = text.replace(rx(`(?:${p})\\s+${DAILY}`), (m, pre, ...g) => { const got = eachMins ? 0 : f(...g); if (!got) return m; eachMins = got; return ' '; });
  const range = rangeIn(text); if (range) text = text.slice(0, range.at) + HELD + text.slice(range.at + range.words.length); let one = 0; [one, text] = eachIn(text, `(?:${COUNTED.map(([, some]) => some).join('|')})`);
  let mins; [mins, text] = lengthIn(text); const much = amountIn(text.replace(HELD, range?.words || '')); if (much && one && !mins) mins = one * much.amt; const title = edges(text.replace(HELD, range?.words || ' ').replace(/\s+([،,])/g, '$1'));
  if (!title || !/[\u0621-\u064aa-z]/i.test(title) || (!much && !mins && !free) || (each && much?.unit !== kind)) return null;
  return { title, due: '', mins, ...(much ? { unit: much.unit, amt: much.amt, start: much.start } : {}), each, eachMins, free };
}

// ---- a task and its steps: «بحث الثقافة تسليمه الأحد: أجمع المصادر ساعة، أكتب المسودة ساعتين، أراجع نص ساعة» -----------------------------
// What stands before the colon is the task, and what follows it are its steps, two at least. Those without a length share what is left of
// the time that was given for all of it.
export const STEP = 45; export const STEPS = 20; // minutes of a step that says nothing of them, and the most steps there are
// «أكتب المسودة ساعتين»: one step and its minutes, 0 where it says nothing of them.
export const stepOf = (item, [mins, rest] = lengthIn(plainText(item))) => ({ name: clean(edges(rest), 120), mins: mins && Math.min(600, Math.max(5, mins)) });
export function stepsIn(typed, { today, ...ctx }) {
  const cut = /^([^:\n]{2,160}):(?!\d\d(?!\d))\s*([\s\S]+)$/.exec(plainText(typed)); if (!cut) return null;
  let head = dueIn(cut[1], today); if (!head) { const got = timely(cut[1], { today, ...ctx }); head = got ? { title: got.title, due: got.days.length === 1 && got.days[0] > today && !got.every ? got.days[0] : '', mins: got.mins } : { title: edges(cut[1]), due: '', mins: 0 }; }
  let { due, mins: all } = head; const steps = [];
  for (const item of cut[2].split(/[،,؛;\n•]+|\s+(?:ثم|بعدين|وبعدها|then)\s+|\s+[-–—]\s+/)) {
    const d = rx(ASK).test(item) ? dueIn(item, today) : null; if (d) due = due || d.due; const step = stepOf(item, d ? [d.mins, d.title] : lengthIn(item));
    if (/[\u0621-\u064aa-z]/i.test(step.name)) steps.push(step); else if (step.mins) all = all || step.mins;
  }
  const title = edges(head.title.replace(new RegExp(`(^|\\s)${loose('و?(?:خطوات(?:ه|ها)?|مراحل(?:ه|ها)?)')}\\s*$`), '')); if (!title || steps.length < 2) return null;
  const open = steps.filter((s) => !s.mins).length; const said = steps.reduce((m, s) => m + s.mins, 0); const each = all > said ? Math.min(600, Math.max(5, Math.round((all - said) / Math.max(1, open) / 5) * 5)) : STEP;
  return { title, due, guess: open > 0 && !(all > said), steps: steps.slice(0, STEPS).map((s) => ({ ...s, mins: s.mins || each })) };
}

// What a typed line says, whichever of these it is: a task laid over days has `due` («» at ease), and one with its own day has `days`.
// «كل يوم إلى الخميس» is a task of every day, and nothing is handed in.
export function heardIn(typed, ctx) {
  const steps = stepsIn(typed, ctx); if (steps) return steps; const plain = timely(typed, ctx);
  const due = plain?.every && !rx(ASK).test(plainText(typed)) ? null : deadline(typed, ctx.today); if (due) return due;
  const ease = easy(typed); return ease && (ease.each || ease.eachMins || !plain || !(plain.days.length || plain.at !== null || plain.every)) ? ease : plain;
}
// The subject a task is about, by the subject's name in it: «واجب الإحصاء». The longest, where one name holds another.
export const subjectIn = (subjects, title) => {
  const words = ` ${bare(title.replace(/(^|\s)(?:لل|[وبك]ال)(?=\S\S)/g, '$1ال'))} `;
  return subjects.filter((s) => bare(s.name) && words.includes(` ${bare(s.name)} `)).sort((a, b) => b.name.length - a.name.length)[0]?.id || '';
};
