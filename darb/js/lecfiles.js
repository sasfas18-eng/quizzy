// Lecture files: the title inside a file's name, and the lecture each file belongs to. No page code here.
import { count, westernDigits } from './dates.js';

export const MOST = 32 * 1024 * 1024; // the largest file the account takes
const KEPT = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' };
const NAMED = ['ppt', 'pptx', 'doc', 'docx']; // only their names are of use: the account takes no such file
const list = (l) => l.map((x) => `.${x}`).join(',');
export const LECTURE_FILES = list(['pdf', ...NAMED]);
export const KEPT_FILES = list(Object.keys(KEPT));
const ext = (name) => (/\.([a-z0-9]{2,5})$/i.exec(name || '')?.[1] || '').toLowerCase();
export const typeOf = (f) => KEPT[ext(f.name)] || (Object.values(KEPT).includes(f.type) ? f.type : '');
export const isNamed = (f) => NAMED.includes(ext(f.name));
export const apart = (name) => `\u2068${name}\u2069`; // a name in English keeps its own direction inside an Arabic sentence
export const filesCount = (n) => count(n, 'ملف واحد', 'ملفين', 'ملفات', 'ملف');
export const sizeWords = (b) => (b < 1e6 ? `${Math.max(1, Math.round(b / 1024))}\u00a0كيلو` : `${(b / 1048576).toFixed(b < 1e7 ? 1 : 0).replace(/\.0$/, '')}\u00a0ميغا`);
// Files that can be used, and what to say about the ones that cannot.
export function sift(files, only = '') {
  const good = []; const bad = [];
  for (const f of files) (f.size > 0 && (only === 'kept' ? typeOf(f) && f.size <= MOST : typeOf(f) || isNamed(f)) ? good : bad).push(f);
  const big = only === 'kept' && bad.find((f) => typeOf(f) && f.size > MOST);
  const why = !bad.length ? '' : big ? `${apart(big.name)} أكبر من 32 ميغا. صغّره وجرّب مرة ثانية.`
    : only === 'kept' && bad.some(isNamed) ? 'ملفات PowerPoint وWord ما تنحفظ هنا. احفظها PDF وأرفقها.' : `تركت ${filesCount(bad.length)}: فاضي أو نوعه غير مدعوم.`;
  return { good, why };
}

const ORDINALS = ['اولى', 'ثانيه', 'ثالثه', 'رابعه', 'خامسه', 'سادسه', 'سابعه', 'ثامنه', 'تاسعه', 'عاشره'];
// One spelling for letters that students write in more than one way.
const flat = (s) => westernDigits(String(s || '')).toLowerCase().normalize('NFKC').replace(/[\u064b-\u0652\u0670\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
const letters = (s) => (s.match(/\p{L}/gu) || []).length;
const NUMBERED = new RegExp(`(^|[^\\p{L}])(?:(?:ال)?محاضر[ةه]|lecture|lect|lec|l)\\s*(?:no\\.?|رقم)?\\s*[-.#:()]*\\s*(\\d{1,3})(?!\\d)\\)?`, 'iu');
const SAID = new RegExp(`(?:ال)?محاضر[ةه]\\s+(?:ال)(${ORDINALS.join('|')})(?!\\p{L})`, 'u');
const trim = (s) => s.replace(/^[\s\-–—_.:,،|#]+|[\s\-–—_:,،|#]+$/g, '').replace(/\s+/g, ' ').trim();

// A file's own name as words: no extension, no underscores.
export function bare(name) {
  let s = String(name || '').replace(/\.(?:pdf|pptx?|docx?|png|jpe?g|webp|gif)$/i, '');
  if (/%[0-9a-f]{2}/i.test(s)) { try { s = decodeURIComponent(s); } catch { /* a real percent sign */ } }
  s = s.normalize('NFC').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/[_+]+/g, ' ');
  if (!/\s/.test(s.trim()) && (s.match(/-/g) || []).length > 1) s = s.replace(/-+/g, ' ');
  return s.replace(/\s+/g, ' ').trim();
}
// «Lecture 5 - القلب»: the number says which lecture it is, and the rest is its title.
function read(name) {
  const s = westernDigits(bare(name)); const whole = trim(s) || s || 'محاضرة';
  let m = s.match(NUMBERED); let number = m ? +m[2] : null; if (m) m.index += m[1].length; const token = m ? m[0].slice(m[1].length) : '';
  if (!m) { const f = flat(s).match(SAID); if (f && flat(s).length === s.length) { number = ORDINALS.indexOf(f[1]) + 1; m = { index: f.index, said: f[0].length }; } }
  if (m) {
    const after = trim(s.slice(m.index + (m.said || token.length))); const before = trim(s.slice(0, m.index));
    return { number, title: letters(after) >= 3 && !/^\(/.test(after) ? after : letters(before) >= 3 ? before : whole, whole };
  }
  m = s.match(/^(\d{1,3})\s*[-–—.:)ـ]+\s*(?=\S)/); // «05 - القلب»
  if (m && letters(s.slice(m[0].length)) >= 3) return { number: +m[1], title: trim(s.slice(m[0].length)), whole };
  return { number: null, title: whole, whole, lead: +(s.match(/^(\d{1,3})\s+(?=\S)/)?.[1] || 0) || null, tail: +(s.match(/(?:^|\D)(\d{1,3})\)?$/)?.[1] || 0) || null };
}
const distinct = (l) => l.every((x) => x > 0) && new Set(l).size === l.length;
const byName = new Intl.Collator('ar', { numeric: true, sensitivity: 'base' });

// The files in lecture order, each with its title and, where its name gives one, its number.
export function nameFiles(files) {
  const all = [...files].map((file) => ({ file, ...read(file.name) }));
  // «1 القلب» and «القلب 1» are numbers only when the whole batch is written that way.
  if (all.length > 1 && !distinct(all.map((x) => x.number))) for (const k of ['lead', 'tail']) {
    if (all.some((x) => x.number) || !distinct(all.map((x) => x[k]))) continue;
    for (const x of all) { x.number = x[k]; if (k === 'lead') x.title = trim(x.title.replace(/^\d{1,3}\s+/, '')) || x.title; }
  }
  // «القلب (1)» is what a phone calls a second download.
  const once = (t) => t.replace(/\s*\(\d\)$/, ''); const seen = new Map(); for (const x of all) seen.set(once(x.title), (seen.get(once(x.title)) || 0) + 1);
  for (const x of all) if (seen.get(once(x.title)) === 1 && letters(once(x.title)) >= 3) x.title = once(x.title);
  all.sort(distinct(all.map((x) => x.number)) ? (a, b) => a.number - b.number : (a, b) => byName.compare(a.file.name, b.file.name));
  return all.map(({ file, title, number }) => ({ file, title: title.slice(0, 180), number }));
}

// The words of a PDF page. A PDF only says where each piece of text stands, often in the order it is seen from left
// to right, so an Arabic line is put together from its right end, and the English inside it from its left.
const ARABIC = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/g; const LATIN = /[A-Za-z\u00c0-\u024f\u0370-\u03ff]/g;
const much = (s, set) => (s.match(set) || []).length;
export const mostlyArabic = (s) => much(s, ARABIC) > much(s, LATIN);
// Which way a question or an answer reads. Numbers alone stand as they do in an Arabic line.
export const dirOf = (s) => (much(s, LATIN) > much(s, ARABIC) ? 'ltr' : 'rtl');
function lineOf(parts) {
  const rtl = mostlyArabic(parts.map((p) => p.s).join(''));
  const line = [...parts].sort((a, b) => a.x - b.x || a.w - b.w); const other = (p) => (rtl ? !much(p.s, ARABIC) && /[A-Za-z0-9\u00c0-\u024f\u0370-\u03ff\u0660-\u0669]/.test(p.s) : much(p.s, ARABIC) > 0); const plain = (p) => !/[\p{L}\p{N}]/u.test(p.s);
  if (rtl) line.reverse();
  for (let i = 0; i < line.length; i++) { // pieces that run the other way, with the spaces between them
    if (!other(line[i])) continue;
    let j = i; for (let k = i + 1; k < line.length && (other(line[k]) || plain(line[k])); k++) if (other(line[k])) j = k;
    line.splice(i, j - i + 1, ...line.slice(i, j + 1).reverse()); i = j;
  }
  let out = ''; let was = null;
  for (const p of line) {
    if (was && !/\s$/.test(out) && !/^\s/.test(p.s) && Math.max(p.x - was.x - was.w, was.x - p.x - p.w) > 0.18 * p.h) out += ' ';
    out += p.s; was = p;
  }
  return out.normalize('NFKC').replace(/\s+/g, ' ').trim();
}
export function linesOf(items) {
  const lines = []; let line = null;
  for (const i of items) {
    if (i.str) {
      const y = i.transform[5]; const h = i.height || Math.abs(i.transform[3]) || 10;
      if (!line || Math.abs(y - line.y) > 0.6 * Math.max(h, line.h)) lines.push(line = { y, h, parts: [] });
      line.parts.push({ s: i.str, x: i.transform[4], w: i.width || 0, h });
    }
    if (i.hasEOL) line = null;
  }
  return lines.map((l) => lineOf(l.parts)).filter(Boolean).join('\n');
}

const words = (s) => new Set(flat(s).split(/[^\p{L}\p{N}]+/u).map((w) => w.replace(/^(?:وال|بال|ال)(?=\p{L}{3})/u, '')).filter((w) => w.length > 1));
function likeness(a, b) {
  const x = words(a); const y = words(b); if (!x.size || !y.size) return 0;
  let both = 0; for (const w of x) if (y.has(w)) both++;
  return both / Math.min(x.size, y.size) >= 1 && Math.min(x.size, y.size) > 1 ? 1 : both / Math.max(x.size, y.size);
}
// Which lecture each file is for: by its title, then by its number, and by order when the names give neither.
// `lecs` are {key, n, title, has}; one with a file already is left to the student.
export function matchFiles(named, lecs) {
  const to = named.map(() => ''); const used = new Set();
  const pairs = named.flatMap((f, i) => lecs.filter((l) => l.title).map((l) => [likeness(f.title, l.title), i, l.key])).filter((p) => p[0] >= 0.5).sort((a, b) => b[0] - a[0]);
  for (const [, i, key] of pairs) if (!to[i] && !used.has(key)) { to[i] = key; used.add(key); }
  const numbered = named.some((f) => f.number);
  named.forEach((f, i) => { if (to[i] || !f.number) return; const l = lecs.find((x) => x.n + 1 === f.number); if (l && !used.has(l.key)) { to[i] = l.key; used.add(l.key); } });
  if (!numbered && !used.size) { const free = lecs.filter((l) => !l.has); named.forEach((f, i) => { if (free[i]) to[i] = free[i].key; }); }
  return to;
}
