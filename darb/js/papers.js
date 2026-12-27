// Lecture files on the page: choosing them, matching them to lectures, and the list in a lecture's own window.
import { html, useEffect, useRef, useState } from './vendor/htm-preact.js';
import { Btn, Dialog, Icon, IconBtn, Switch, Woven, useApp } from './ui.js';
import { lectures } from './dates.js';
import * as A from './actions.js';
import * as M from './model.js';
import { KEPT_FILES, LECTURE_FILES, MOST, apart, filesCount, isNamed, matchFiles, nameFiles, sift, sizeWords, typeOf } from './lecfiles.js';
import { toss, useSending, useShelf } from './shelf.js';

const holdsFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
// A button that asks for files. With a mouse they can be dropped on it too.
export function PickFiles({ label, hint = '', icon = 'files', only = '', kind = 'soft', disabled = false, onFiles }) {
  const input = useRef(); const [over, setOver] = useState(false);
  const take = (l) => { const got = [...(l || [])]; if (got.length) onFiles(got); };
  return html`<div class=${`drop ${over ? 'over' : ''}`} onDragOver=${(e) => { if (holdsFiles(e) && !disabled) { e.preventDefault(); setOver(true); } }} onDragLeave=${(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(false); }}
      onDrop=${(e) => { if (!holdsFiles(e)) return; e.preventDefault(); e.stopPropagation(); setOver(false); if (!disabled) take(e.dataTransfer.files); }}>
    <${Btn} kind=${kind} icon=${icon} disabled=${disabled} onClick=${() => input.current.click()}>${label}</${Btn}><small class="can-drop">أو اسحبها هنا</small>${hint && html`<small class="muted">${hint}</small>`}
    <input ref=${input} type="file" multiple accept=${only === 'kept' ? KEPT_FILES : LECTURE_FILES} class="sr" tabindex="-1" aria-label=${label} onChange=${(e) => { take(e.target.files); e.target.value = ''; }} /></div>`;
}
// What to say about chosen files: which are kept, and which only gave their name.
const keepable = (f) => !!typeOf(f) && f.size <= MOST;
export function KeepWords({ files }) {
  const kept = files.filter(keepable).length; const named = files.filter(isNamed).length; const big = files.length - kept - named;
  return html`<p class="muted">${[kept ? `${filesCount(kept)} تنحفظ في حسابك وتفتح هنا جنب المؤقت.` : '', named ? `${filesCount(named)} PowerPoint أو Word: آخذ الاسم بس. لو تبيها تفتح هنا احفظها PDF.` : '', big ? `${filesCount(big)} أكبر من 32 ميغا: آخذ الاسم بس.` : ''].filter(Boolean).join(' ')}</p>`;
}

// ---- the files of one lecture or task -----------------------------------------------------------
export function Papers({ t }) {
  const app = useApp(); const { book } = app; const box = useShelf(); const list = M.filesFor(book, t); const key = M.fileKey(t);
  const [sure, setSure] = useState(''); const [say, setSay] = useState(''); const [busy, setBusy] = useState(false); const now = useSending();
  const own = t.kind !== 'rev' && t.kind !== 'fin';
  if (!list.length && !(box && own)) return null;
  const add = (l) => {
    const { good, why } = sift(l, 'kept'); const fresh = good.filter((f) => !list.some((x) => x.name === f.name.normalize('NFC') && x.size === f.size));
    setSay(why || (fresh.length < good.length ? 'هذا الملف محفوظ من قبل.' : ''));
    if (fresh.length) app.shelve(fresh.map((file) => ({ file, of: key, subj: t.subj })));
  };
  const drop = async (f) => { setBusy(true); const failed = await toss(app.store, [f]).catch(() => 1); setBusy(false); setSure(''); setSay(failed ? 'ما انحذف. جرّب مرة ثانية.' : `حذفت ${apart(f.name)}`); };
  return html`<div class="field"><span class="lbl">${t.kind === 'own' ? 'ملفاتها' : 'ملفات المحاضرة'}</span>
    ${list.length > 0 && html`<ul class="papers">${list.map((f) => html`<li key=${f.id}>${sure === f.id ? html`<p>ينحذف من حسابك نهائيًا.</p><${Btn} kind="danger" disabled=${busy} onClick=${() => drop(f)}>احذفه</${Btn}><${Btn} kind="quiet" onClick=${() => setSure('')}>لا</${Btn}>`
      : html`<button type="button" class="paper" onClick=${() => app.read(f.id, t.id)}><${Icon} name=${f.type === 'application/pdf' ? 'file-text' : 'image'} size=${22} /><span><strong><bdi>${f.name}</bdi></strong><small>${sizeWords(f.size)}${f.page > 1 ? `، وقفت عند صفحة\u00a0${f.page}` : ''}</small></span></button>${box && own && html`<${IconBtn} icon="trash-2" label=${`احذف ${f.name}`} onClick=${() => { setSay(''); setSure(f.id); }} />`}`}</li>`)}</ul>`}
    ${box && own && html`<${PickFiles} label=${now ? 'أرفع الملف' : list.length ? 'أرفق ملف ثاني' : t.kind === 'own' ? 'أرفق ملف' : 'أرفق ملف المحاضرة'} disabled=${!!now} icon="paperclip" only="kept" hint=${list.length ? '' : 'PDF أو صورة، ويفتح لك هنا جنب المؤقت'} onFiles=${add} />`}
    ${say && html`<small role="status">${say}</small>`}</div>`;
}
// Beside the timer: the files of what is being studied, one tap away.
export function OpenPapers({ t }) {
  const app = useApp(); const list = M.filesFor(app.book, t); if (!list.length) return null;
  return html`<div class="open-papers">${list.slice(0, 3).map((f) => html`<${Btn} key=${f.id} kind="soft" icon="book-open" onClick=${() => app.read(f.id, t.id)}>${list.length === 1 ? (t.kind === 'own' ? 'افتح ملفها' : 'افتح ملف المحاضرة') : f.name.replace(/\.\w+$/, '')}</${Btn}>`)}</div>`;
}

// ---- many files for one subject -----------------------------------------------------------------
export function Match({ id, files }) {
  const app = useApp(); const { book, today, minute } = app; const s = A.subjectOf(book, id); const box = useShelf();
  const lecs = s ? M.lecturesOf(book, id) : []; const grows = !!s && (!s.exam || s.exam > today);
  const [named] = useState(() => nameFiles(sift(files).good)); const [why] = useState(() => sift(files).why);
  const had = (f) => lecs.some((l) => M.filesOf(book, l.key).some((x) => x.name === f.file.name.normalize('NFC') && x.size === f.file.size));
  const [to, setTo] = useState(() => { const m = matchFiles(named, lecs.map((l) => ({ key: l.key, n: l.n, title: l.title, has: M.filesOf(book, l.key).length > 0 }))); return named.map((f, i) => (had(f) ? '' : m[i] || (grows ? 'new' : ''))); });
  const [naming, setNaming] = useState(() => lecs.every((l) => !l.title)); const [keep, setKeep] = useState(true);
  if (!s) return null;
  const rows = named.map((f, i) => ({ ...f, to: to[i] })).filter((r) => r.to); const more = rows.filter((r) => r.to === 'new').length;
  const kept = rows.filter((r) => keepable(r.file)).length; const renames = rows.some((r) => r.to !== 'new' && lecs.find((l) => l.key === r.to)?.title !== r.title);
  const save = () => {
    const also = A.placeFiles(book, id, rows, today, naming); const before = new Set(lecs.map((l) => l.key));
    if (more) { const r = A.replan(book, today, minute, { also }); app.run(r.changes, { label: 'محاضرات من ملفات', text: `أضفت ${lectures(more)}، ووزّعتها` }); } else if (also.length) app.run(also, { label: 'تسمية المحاضرات', text: 'حفظت الأسماء' });
    // The new lectures were made in the order of their files.
    const fresh = M.lecturesOf(app.store.book, id).filter((l) => !before.has(l.key)); let k = 0;
    const items = rows.map((r) => ({ file: r.file, subj: id, of: r.to !== 'new' ? r.to : (fresh.length === more ? fresh[k++] : fresh.find((l) => l.title === M.clean(r.title)))?.key })).filter((x) => x.of && keepable(x.file));
    if (keep && box && items.length) app.shelve(items);
    app.close();
  };
  const does = !!rows.length && (more > 0 || (naming && renames) || (keep && !!box && kept > 0));
  return html`<${Dialog} title="ملفات المحاضرات" sub=${`${s.name}، ${filesCount(named.length)}`} onClose=${app.close} foot=${html`<${Btn} kind="go lg" icon="check" disabled=${!does} onClick=${save}>${keep && box && kept ? `احفظ ${filesCount(kept)}` : 'احفظ الأسماء'}</${Btn}><${Btn} kind="soft lg" onClick=${app.close}>رجوع</${Btn}>`}>
    ${why && html`<p class="err" role="status">${why}</p>`}
    ${named.length > 0 && html`<p class="muted">شيّك إن كل ملف على محاضرته.</p>
    <ul class="match">${named.map((f, i) => html`<li key=${i}><label for=${`m-${i}`}><${Icon} name="file-text" size=${20} /><span><strong><bdi>${f.file.name}</bdi></strong><small>${had(f) ? 'محفوظ من قبل' : sizeWords(f.file.size)}</small></span></label>
      <select id=${`m-${i}`} value=${to[i]} onChange=${(e) => { const v = e.target.value; setTo(to.map((x, j) => (j === i ? v : x))); }}>${lecs.map((l) => html`<option key=${l.key} value=${l.key}>${l.n + 1}. ${l.title || `المحاضرة ${l.n + 1}`}</option>`)}${grows && html`<option value="new">محاضرة جديدة: ${f.title}</option>`}<option value="">اتركه</option></select></li>`)}</ul>
    <div class="switches"><${Switch} id="m-name" label="سمّ المحاضرات بأسماء ملفاتها" on=${naming} set=${setNaming} />${box && html`<${Switch} id="m-keep" label="احفظ الملفات مع محاضراتها" on=${keep} set=${setKeep} />`}</div>
    ${box && keep && html`<${KeepWords} files=${named.map((f) => f.file)} />`}`}
  </${Dialog}>`;
}

// ---- the room they take, in the settings --------------------------------------------------------
export function ShelfRoom() {
  const app = useApp(); const { book } = app; const box = useShelf(); const [use, setUse] = useState(null); const [sure, setSure] = useState(false); const [say, setSay] = useState(''); const [busy, setBusy] = useState(false);
  const mine = M.live(book.files); const lost = M.lostFiles(book); const size = (l) => l.reduce((m, f) => m + f.size, 0);
  useEffect(() => { let on = true; if (box && mine.length) box.list().then((r) => { if (on) setUse(r.usage); }).catch(() => {}); return () => { on = false; }; }, [box, mine.length]);
  if (!mine.length) return null;
  const clear = async () => { setBusy(true); const failed = await toss(app.store, lost).catch(() => lost.length); setBusy(false); setSure(false); setSay(failed ? `بقي ${filesCount(failed)} ما انحذف. جرّب بعد شوي.` : 'حذفتها من حسابك'); };
  return html`<div class="shelf-room"><p><b>${filesCount(mine.length)}</b> لمحاضراتك${use?.maxBytes > 0 ? `، والمستخدم ${sizeWords(use.bytes)} من ${sizeWords(use.maxBytes)}` : `، حجمها ${sizeWords(size(mine))}`}.</p>
    ${use?.maxBytes > 0 && html`<${Woven} value=${use.bytes} max=${use.maxBytes} label="مساحة الملفات" />`}
    ${lost.length > 0 && (sure ? html`<div class="acts"><${Btn} kind="danger" disabled=${busy} onClick=${clear}>احذف ${filesCount(lost.length)} نهائيًا</${Btn}><${Btn} kind="quiet" onClick=${() => setSure(false)}>لا، خلّها</${Btn}></div>` : html`<p>منها ${filesCount(lost.length)} لمحاضرات حذفتها، حجمها ${sizeWords(size(lost))}.</p>${box && html`<${Btn} kind="soft" icon="trash-2" onClick=${() => setSure(true)}>احذف الزايد</${Btn}>`}`)}
    ${say && html`<p role="status">${say}</p>`}<p class="muted">النسخة الاحتياطية ما فيها الملفات نفسها.</p></div>`;
}
