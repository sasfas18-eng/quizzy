// Three made-up subjects in the middle of a term, so that a new student sees the page at work in one tap: two with an exam,
// and one without, in which the student is a lecture ahead (`early`: how many days before its day each one was done); and a task with
// the day it is handed in.
// Every record's id, subject or task starts with `demo:`; one tap takes them all away again.
import { add } from './dates.js';
import { cleanRecord, live } from './model.js';

const SUBJECTS = [
  { id: 'demo:stat', name: 'الإحصاء', tone: 0, exam: 8, at: 540, mins: 45, studied: [-7, -6, -4, -2, -1], levels: [3, 0, 1, 0, 1], titles: ['أنواع البيانات', 'المتوسط والوسيط', 'الانحراف المعياري', 'مبادئ الاحتمال', 'التوزيع الطبيعي', 'العينات', 'فترات الثقة', 'اختبار الفرضيات', 'اختبار ت', 'مربع كاي', 'الارتباط', 'الانحدار الخطي'] },
  { id: 'demo:chem', name: 'الكيمياء', tone: 1, exam: 13, at: 600, mins: 50, studied: [-8, -5, -3, -1, 0], levels: [3, 3, 0, 2, 0], titles: ['بنية الذرة', 'الجدول الدوري', 'الرابطة الأيونية', 'الرابطة التساهمية', 'المول', 'موازنة المعادلات', 'الحسابات الكيميائية', 'المحاليل', 'الغازات', 'الكيمياء الحرارية', 'سرعة التفاعل', 'الاتزان الكيميائي', 'الأحماض والقواعد', 'الأكسدة والاختزال'] },
  { id: 'demo:hist', name: 'التاريخ', tone: 2, exam: null, at: null, mins: 40, studied: [-4, -3, -1], early: [0, 0, 2], titles: ['الدولة السعودية الأولى', 'الدرعية', 'الدولة السعودية الثانية', 'استرداد الرياض', 'توحيد المملكة', 'اكتشاف النفط', 'التعليم', 'المدن', 'رؤية 2030'] },
];
const CARDS = [
  ['demo:stat', 'وش الفرق بين المتوسط والوسيط؟', 'المتوسط مجموع القيم على عددها. الوسيط القيمة اللي في النص بعد الترتيب، وما يتأثر بالقيم الشاذة.', 0, 1],
  ['demo:stat', 'وش يقيس الانحراف المعياري؟', 'بُعد القيم عن متوسطها. كل ما كبر زاد التشتت.', 0, 2],
  ['demo:chem', 'كم عدد أفوجادرو؟', '6.022 × 10²³ جسيم في المول الواحد.', 0, 1],
  ['demo:chem', 'كيف تتكون الرابطة الأيونية؟', 'تنتقل إلكترونات من ذرة لذرة، ثم يتجاذب الأيون الموجب مع السالب.', 2, 4],
  ['demo:hist', 'متى تأسست الدولة السعودية الأولى؟', 'سنة 1139هـ (1727م)، على يد الإمام محمد بن سعود في الدرعية.', 0, 0],
  ['demo:hist', 'متى توحدت المملكة العربية السعودية؟', 'في 23 سبتمبر 1932م، على يد الملك عبدالعزيز.', 5, 3],
];

export const isExample = (id) => String(id).startsWith('demo:');
export const hasExample = (book) => SUBJECTS.some((s) => book.subjects[s.id] && !book.subjects[s.id].x);

export function exampleChanges(today, now) {
  const out = []; const day = 864e5; let tree = 0;
  for (const s of SUBJECTS) {
    out.push(['subjects', { id: s.id, name: s.name, tone: s.tone, exam: s.exam ? add(today, s.exam) : '', examAt: s.at, made: now }]);
    s.titles.forEach((title, n) => {
      const id = `${s.id}:${n}`; const on = s.studied[n]; const done = on !== undefined;
      out.push(['tasks', { id, lec: id, kind: 'lec', subj: s.id, n, o: 0, t: null, title, mins: s.mins, note: '', from: null, date: done ? add(today, on + (s.early?.[n] || 0)) : today, done: done ? now + on * day : 0, doneOn: done ? add(today, on) : null, ...(done && s.levels?.[n] ? { lv: s.levels[n], lvOn: add(today, on) } : {}) }]);
      if (!done) return;
      const sits = n % 2 ? [25, 25] : [s.mins];
      sits.forEach((mins, k) => {
        const at = new Date(now + on * day); at.setHours(on ? 20 - k : Math.max(0, at.getHours() - 1 - k), 10 + n * 7);
        out.push(['sessions', { id: `${id}:${k}`, date: add(today, on), at: +at, mins, task: id, subj: s.id, title, label: s.name, tree: tree++ % 5, note: '', part: 0 }]);
      });
    });
  }
  const own = { kind: 'own', subj: 'demo:stat', title: 'حل 20 سؤال إحصاء', mins: 30, note: '', done: 0, doneOn: null, job: 'demo:own', due: add(today, 3), unit: 'q', start: 1, amt: 10 }; // handed in three days from now: ten questions today, ten in two days
  out.push(['tasks', { ...own, id: 'demo:own', date: today }], ['tasks', { ...own, id: 'demo:own:2', date: add(today, 2) }]);
  CARDS.forEach(([subj, q, a, wait, level], i) => out.push(['cards', { id: `demo:card:${i}`, q, a, subj, task: '', due: now + wait * day - 6e4, level, seen: level ? now - 2 * day : 0 }]));
  return out.map(([k, r]) => [k, cleanRecord(k, r.id, r)]);
}

export function clearExample(book) {
  return ['subjects', 'tasks', 'sessions', 'cards'].flatMap((k) => live(book[k]).filter((r) => isExample(r.id) || isExample(r.subj) || isExample(r.job)).map((r) => [k, { ...r, x: 1 }]));
}
// What stayed behind of an example that was cleared: the page was closed before all of that had reached the account. An example
// that was asked for again is newer than the clearing, so nothing of it goes.
export function leftOver(book) {
  const cleared = Math.min(...SUBJECTS.map((s) => (book.subjects[s.id]?.x ? book.subjects[s.id].u || 0 : 0)));
  return cleared ? clearExample(book).filter(([, r]) => (r.u || 0) < cleared) : [];
}
