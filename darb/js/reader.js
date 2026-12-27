// Reading a lecture's file beside the timer: its pages, how large they are, and where the student stopped.
import { html, useEffect, useLayoutEffect, useRef, useState } from './vendor/htm-preact.js';
import { Btn, Icon, IconBtn, Say, useApp, useHold, useLayer, useNow } from './ui.js';
import { count, duration, westernDigits } from './dates.js';
import * as A from './actions.js';
import * as M from './model.js';
import { MODES, isOn, leftOf, running } from './timer.js';
import { helper, readyToSave, saveFile, saved } from './files.js';
import { bring } from './shelf.js';
import { linesOf, mostlyArabic } from './lecfiles.js';
import { clockFace } from './today.js';

const pagesCount = (n) => count(n, 'صفحة وحدة', 'صفحتين', 'صفحات', 'صفحة');
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// ---- pdf.js, brought from a public library only when a PDF is opened -----------------------------
const HOSTS = ['https://cdn.jsdelivr.net/npm/', 'https://unpkg.com/']; const LIB = 'pdfjs-dist@4.10.38/legacy/build/';
let lib = null; let asks = 0;
async function pdfjs() {
  const again = asks++ ? `?again=${asks}` : ''; // some browsers remember a failed import for as long as the page is open
  for (const host of HOSTS) {
    if (lib) break;
    try { const l = await import(`${host}${LIB}pdf.min.mjs${again}`); l.GlobalWorkerOptions.workerSrc = `${host}${LIB}pdf.worker.min.mjs`; lib = l; } catch { /* the other one may answer */ }
  }
  if (!lib) throw Object.assign(new Error('no reader'), { code: 'reader' });
  return lib;
}
let last = null; // the file read last stays in memory, so that it opens again at once
const letGo = () => { last?.doc?.destroy(); if (last?.url) URL.revokeObjectURL(last.url); last = null; };
async function openFile(f, part, password) {
  if (last?.asset === f.asset && (last.doc || last.url)) return last;
  if (last?.asset !== f.asset) letGo();
  const pdf = f.type === 'application/pdf'; const tool = pdf ? pdfjs() : null; tool?.catch(() => {}); // both at once
  if (!last) last = { asset: f.asset, blob: await bring(f, part) };
  const mine = last;
  if (pdf) {
    const l = await tool;
    const doc = await l.getDocument({ data: new Uint8Array(await mine.blob.arrayBuffer()), password, isEvalSupported: false, verbosity: 0 }).promise;
    const v = (await doc.getPage(1)).getViewport({ scale: 1 });
    Object.assign(mine, { doc, ratio: v.width / v.height, count: doc.numPages });
  } else {
    const url = URL.createObjectURL(mine.blob); const img = new Image(); img.src = url;
    try { await img.decode(); } catch { URL.revokeObjectURL(url); throw Object.assign(new Error('image'), { name: 'InvalidPDFException' }); }
    Object.assign(mine, { url, ratio: img.naturalWidth / img.naturalHeight, count: 1 });
  }
  return mine;
}
const trouble = (e) => (e?.code === 'gone' ? ['file-x', 'الملف ما عاد موجود في حسابك', 'أرفقه مرة ثانية من نافذة المحاضرة.'] : e?.code === 'offline' ? ['cloud-off', 'ما وصلت للملف', 'تأكد من اتصالك وجرّب مرة ثانية.']
  : e?.code === 'reader' ? ['cloud-off', 'ما قدرت أجيب قارئ ملفات PDF', 'تأكد من اتصالك وجرّب مرة ثانية، أو نزّل الملف وافتحه ببرنامجك.'] : ['file-x', 'ما قدرت أفتح هذا الملف', 'يمكن يكون ناقص أو تالف. نزّله وجرّب تفتحه ببرنامجك.']);

// ---- the pages ----------------------------------------------------------------------------------
// Each page has its place from the start, and is drawn only while it is near what is being read.
const MOST = 5; const LEAST = 0.5;
function lay(box, inner, file, at, { onPage, onZoom }) {
  const hand = matchMedia('(pointer:coarse)').matches; const { doc } = file; let zoom = 1; let over = false; let frame = 0; let settle = 0;
  const all = Array.from({ length: file.count }, (_, i) => { const el = document.createElement('div'); el.className = 'sheet'; el.setAttribute('role', 'img'); el.setAttribute('aria-label', doc ? `صفحة ${i + 1}` : 'صورة'); return { n: i + 1, el, r: file.ratio, w: 0, near: false }; });
  // Whole pages across; a slide on a wide screen also has to fit its height.
  const fit = (r) => { const side = box.clientWidth < 700 ? 8 : 48; const w = Math.min(box.clientWidth - side, r > 1.05 ? 1240 : 900); return box.clientWidth >= 700 && r > 1.05 ? Math.min(w, Math.max(320, (box.clientHeight - 24) * r)) : w; };
  const size = (s) => { const w = fit(s.r) * zoom; s.el.style.width = `${w}px`; s.el.style.height = `${w / s.r}px`; };
  const clear = (s) => { s.job?.cancel(); s.job = null; s.turn = null; s.w = 0; const c = s.el.querySelector('canvas'); if (c) c.width = c.height = 0; s.el.textContent = ''; s.el.setAttribute('role', 'img'); s.page?.cleanup(); }; // phones have little memory for pictures
  const draw = async (s) => {
    const w = s.el.clientWidth; if (over || !doc || !s.near || s.w === w) return;
    s.job?.cancel(); s.w = w; const turn = s.turn = {}; const stale = () => over || s.turn !== turn;
    try {
      const page = s.page = s.page || (await doc.getPage(s.n)); if (stale()) return;
      const v = page.getViewport({ scale: 1 }); const r = v.width / v.height;
      if (Math.abs(r / s.r - 1) > 0.004) { // not the shape of the first page: what is being read stays where it is
        const above = s.el.offsetTop + s.el.offsetHeight <= box.scrollTop; const was = s.el.offsetHeight; s.r = r; size(s); if (above) box.scrollTop += s.el.offsetHeight - was; s.w = s.el.clientWidth;
      }
      const view = page.getViewport({ scale: s.el.clientWidth / v.width }); let k = devicePixelRatio || 1;
      const room = (hand ? 5e6 : 16e6) / (view.width * view.height * k * k); if (room < 1) k *= Math.sqrt(room);
      const c = document.createElement('canvas'); c.width = Math.max(1, Math.floor(view.width * k)); c.height = Math.max(1, Math.floor(view.height * k));
      s.job = page.render({ canvasContext: c.getContext('2d', { alpha: false }), viewport: view, transform: [k, 0, 0, k, 0, 0] });
      await s.job.promise; if (stale()) return;
      s.el.replaceChildren(c); const text = await page.getTextContent(); if (stale()) return;
      const lines = linesOf(text.items).split('\n').filter(Boolean); if (!lines.length) return; // scanned: a picture and no more
      // The page's own words, twice: each where it stands, to be chosen and copied, and all in the order they are read,
      // for a screen reader, because a PDF often keeps an Arabic word as loose letters from left to right.
      const words = document.createElement('div'); words.className = 'sheet-words'; words.style.setProperty('--scale-factor', view.scale); words.setAttribute('aria-hidden', 'true');
      const read = document.createElement('div'); read.className = 'sr'; read.append(...lines.map((l) => { const p = document.createElement('p'); p.textContent = l; p.lang = mostlyArabic(l) ? 'ar' : 'en'; return p; }));
      s.el.append(words, read); s.el.setAttribute('role', 'group');
      await new lib.TextLayer({ textContentSource: text, container: words, viewport: view }).render();
    } catch (e) { if (e?.name !== 'RenderingCancelledException' && !stale()) { s.w = 0; console.warn(e); } }
  };
  const near = doc && new IntersectionObserver((l) => { for (const e of l) { const s = all[e.target.dataset.i]; s.near = e.isIntersecting; if (s.near) draw(s); else if (s.w) clear(s); } }, { root: box, rootMargin: '90% 0px' });
  all.forEach((s, i) => { s.el.dataset.i = i; size(s); inner.append(s.el); near?.observe(s.el); });
  if (!doc) { const img = document.createElement('img'); img.src = file.url; img.alt = ''; all[0].el.append(img); }

  const where = () => { // the first page of which half is still to be read
    if (box.scrollTop + box.clientHeight >= box.scrollHeight - 4 && box.scrollTop > 0) return file.count;
    const i = all.findIndex((s) => s.el.offsetTop + s.el.offsetHeight - box.scrollTop >= Math.min(s.el.offsetHeight, box.clientHeight) / 2); return i < 0 ? file.count : i + 1;
  };
  const scrolled = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => { if (!over) onPage(where()); }); };
  const to = (n) => { box.scrollTop = Math.max(0, all[clamp(n, 1, file.count) - 1].el.offsetTop - 8); };
  // A new size, with the point under the fingers staying under them.
  const resize = (z, x = box.clientWidth / 2, y = box.clientHeight / 2) => {
    const s = all.find((p) => p.el.offsetTop + p.el.offsetHeight >= box.scrollTop + y) || all[all.length - 1];
    const fx = (box.scrollLeft + x - s.el.offsetLeft) / s.el.offsetWidth; const fy = (box.scrollTop + y - s.el.offsetTop) / s.el.offsetHeight;
    zoom = z; for (const p of all) size(p);
    box.scrollLeft = s.el.offsetLeft + fx * s.el.offsetWidth - x; box.scrollTop = s.el.offsetTop + fy * s.el.offsetHeight - y;
    clearTimeout(settle); settle = setTimeout(() => { for (const p of all) if (p.near) draw(p); }, 160); onZoom(zoom);
  };
  const zoomTo = (z, x, y) => { const v = clamp(z, LEAST, MOST); if (Math.abs(v - zoom) > 0.001) resize(v, x, y); };

  // Two fingers, two quick taps, or the wheel with Ctrl.
  let pinch = null; let tap = null; const off = [];
  const on = (type, f) => { box.addEventListener(type, f, { passive: false }); off.push(() => box.removeEventListener(type, f)); };
  const spot = (e) => { const b = box.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  const two = (e) => { const [a, b] = e.touches; const [ax, ay] = spot(a); const [bx, by] = spot(b); return { d: Math.hypot(ax - bx, ay - by) || 1, x: (ax + bx) / 2, y: (ay + by) / 2 }; };
  on('touchstart', (e) => { pinch = e.touches.length === 2 ? { ...two(e), z: zoom } : null; });
  on('touchmove', (e) => { if (!pinch || e.touches.length !== 2) return; if (e.cancelable) e.preventDefault(); const t = two(e); box.scrollLeft += pinch.x - t.x; box.scrollTop += pinch.y - t.y; pinch.x = t.x; pinch.y = t.y; zoomTo(pinch.z * (t.d / pinch.d), t.x, t.y); });
  on('touchend', (e) => { if (e.touches.length < 2) pinch = null; });
  on('gesturestart', (e) => e.preventDefault());
  on('wheel', (e) => { if (!e.ctrlKey) return; e.preventDefault(); zoomTo(zoom * Math.exp(-clamp(e.deltaY, -60, 60) / 180), ...spot(e)); });
  on('click', (e) => { if (e.pointerType !== 'touch' || !e.target.closest?.('.sheet')) return; const [x, y] = spot(e); if (tap && e.timeStamp - tap.t < 320 && Math.hypot(x - tap.x, y - tap.y) < 40) { tap = null; zoomTo(zoom > 1.05 ? 1 : 2.2, x, y); } else tap = { t: e.timeStamp, x, y }; });
  on('scroll', scrolled);
  let width = box.clientWidth; const turned = new ResizeObserver(() => { if (over || (box.clientWidth === width && doc)) return; width = box.clientWidth; resize(zoom, box.clientWidth / 2, 12); }); turned.observe(box);
  to(at); onPage(where());
  const middle = () => { const { el } = all[where() - 1]; const from = Math.max(0, el.offsetTop - box.scrollTop); const till = Math.min(box.clientHeight, el.offsetTop + el.offsetHeight - box.scrollTop); return (from + till) / 2; };
  return { to, by: (k) => zoomTo(zoom * k, box.clientWidth / 2, middle()), whole: () => zoomTo(1, box.clientWidth / 2, middle()), end: () => { over = true; clearTimeout(settle); cancelAnimationFrame(frame); near?.disconnect(); turned.disconnect(); off.forEach((f) => f()); all.forEach(clear); inner.textContent = ''; } };
}

// The words of some pages, or their pictures where the pages were scanned.
async function wordsOf(doc, from, to) {
  const out = [];
  for (let n = from; n <= to; n++) { out.push(linesOf((await (await doc.getPage(n)).getTextContent()).items)); }
  return out.filter(Boolean).join('\n\n');
}
// What the student copies, in the order it is read.
function copied(box) {
  const sel = getSelection(); if (!sel.rangeCount || !/[\u0600-\u06ff\ufb50-\ufefc]/.test(String(sel))) return '';
  const r = sel.getRangeAt(0); const parts = [];
  for (const x of box.querySelectorAll('.sheet-words span')) {
    if (x.firstElementChild || !sel.containsNode(x, true)) continue;
    let s = x.textContent; if (x.contains(r.endContainer)) s = s.slice(0, r.endOffset); if (x.contains(r.startContainer)) s = s.slice(r.startOffset);
    const b = x.getBoundingClientRect(); if (s) parts.push({ str: s, width: b.width, height: b.height, transform: [1, 0, 0, 1, b.left, -b.bottom] });
  }
  return linesOf(parts);
}
async function pictureOf(doc, n) {
  const page = await doc.getPage(n); const v = page.getViewport({ scale: 1 }); const view = page.getViewport({ scale: 1400 / Math.max(v.width, v.height) });
  const c = document.createElement('canvas'); c.width = Math.floor(view.width); c.height = Math.floor(view.height);
  await page.render({ canvasContext: c.getContext('2d', { alpha: false }), viewport: view }).promise;
  return new Promise((ok, no) => { c.toBlob((b) => (b ? ok(b) : no(new Error('picture'))), 'image/jpeg', 0.85); });
}

// ---- the window ---------------------------------------------------------------------------------
function ReadTimer({ t }) {
  const app = useApp(); const on = isOn(app.book.timer) ? app.book.timer : null; const going = running(on); const now = useNow(going);
  if (!on) return html`<button type="button" class="read-time" onClick=${() => app.start('focus', t && !t.done ? t : null)}><${Icon} name="play" size=${18} /><b>${clockFace(app.book.prefs.focus * 6e4)}</b><span>ابدأ التركيز</span></button>`;
  return html`<button type="button" class=${`read-time ${going ? 'on' : ''}`} onClick=${app.toggle}><${Icon} name=${going ? 'pause' : 'play'} size=${18} /><b role="timer" aria-label=${`باقي ${duration(Math.ceil(leftOf(on, now) / 6e4))}`}>${clockFace(leftOf(on, now))}</b><span>${going ? MODES[on.mode] : 'كمّل'}</span></button>`;
}

export function Reader({ id, task = '', onClose }) {
  const app = useApp(); const { book } = app; const f = book.files[id]; const ref = useRef(); const box = useRef(); const inner = useRef(); const view = useRef(null);
  const [st, setSt] = useState({ at: 'load', part: 0 }); const [page, setPage] = useState(f?.page || 1); const [zoom, setZoom] = useState(1); const [typed, setTyped] = useState(null); const [pass, setPass] = useState('');
  const [pick, setPick] = useState(null); const [ai, setAi] = useState(null); const [busy, setBusy] = useState(false); const stand = useRef(page); stand.current = page;
  const top = useLayer(); useHold();
  const mine = f ? M.tasksOf(book).filter((x) => M.fileKey(x) === f.of) : []; const t = book.tasks[task] && !book.tasks[task].x ? book.tasks[task] : mine.find((x) => !x.done) || mine[mine.length - 1] || null;
  const s = f && A.subjectOf(book, f.subj);

  const load = (password) => {
    setSt({ at: 'load', part: 0 });
    openFile(f, (part) => setSt((x) => (x.at === 'load' ? { at: 'load', part } : x)), password).then((file) => { if (ref.current) setSt({ at: 'open', file }); }, (e) => { if (!ref.current) return; if (e?.name !== 'PasswordException' && !e?.code) console.warn(e); setSt(e?.name === 'PasswordException' ? { at: 'locked', wrong: !!password } : { at: 'bad', e }); });
  };
  useLayoutEffect(() => { const d = ref.current; if (!d.open) d.showModal(); d.querySelector('h2').focus({ preventScroll: true }); return () => { if (d.open) d.close(); }; }, []);
  useEffect(() => { readyToSave(); helper().then((h) => { if (ref.current) setAi(() => h); }); load(); }, []);
  useEffect(() => {
    if (st.at !== 'open') return undefined;
    const v = lay(box.current, inner.current, st.file, stand.current, { onPage: setPage, onZoom: setZoom }); view.current = v; box.current.focus({ preventScroll: true });
    return () => { view.current = null; v.end(); };
  }, [st.file]);
  // The place is written down when the student leaves, not at every page.
  const mark = () => { const now = app.store.book.files[id]; if (now && !now.x && view.current && last?.count > 1 && now.page !== stand.current) app.store.apply([['files', { ...now, page: stand.current }]]); };
  useEffect(() => { const hid = () => { if (document.hidden) mark(); }; document.addEventListener('visibilitychange', hid); addEventListener('pagehide', mark); return () => { document.removeEventListener('visibilitychange', hid); removeEventListener('pagehide', mark); }; }, []);
  const close = () => { mark(); onClose(); };
  if (!f || f.x) return null;

  const file = st.at === 'open' ? st.file : null; const pages = file?.count || 0;
  const down = async () => { const blob = last?.asset === f.asset ? last.blob : null; if (!blob) return; const r = saved(await saveFile(f.name, blob, f.type), 'نزّلت الملف'); if (r) app.toast(r); };
  const jump = () => { const n = parseInt(typed, 10); if (n) view.current?.to(n); setTyped(null); };
  const cards = async () => {
    const from = clamp(pick.from || page, 1, pages); const to = clamp(pick.to || from, from, pages); setBusy(true);
    const go = (o) => { setPick(null); app.open('card', { subj: s ? f.subj : '', task: t?.id || '', ...o }); };
    try {
      const text = await wordsOf(file.doc, from, to);
      if ((text.match(/\p{L}/gu) || []).length >= 60) { if (text.length > 12000) app.toast('النص طويل، أخذت أوله. اختر صفحات أقل لو تبي الباقي.'); go({ text: text.slice(0, 12000) }); } else {
        const images = []; for (let n = from; n <= Math.min(to, from + 3); n++) images.push(await pictureOf(file.doc, n)); // scanned
        go({ images });
      }
    } catch (e) { console.warn(e); app.toast('ما قدرت أقرأ هذه الصفحات. جرّب غيرها.'); }
    setBusy(false);
  };
  const ask = () => { if (!ai || !file) app.open('card', { subj: s ? f.subj : '', task: t?.id || '' }); else if (file.doc) setPick(pick ? null : { from: page, to: page }); else app.open('card', { subj: s ? f.subj : '', task: t?.id || '', images: [file.blob] }); };
  const num = (k, label) => html`<label><span>${label}</span><input inputmode="numeric" autocomplete="off" value=${pick[k] || ''} aria-label=${`${label} صفحة`} onFocus=${(e) => e.target.select()} onInput=${(e) => setPick({ ...pick, [k]: +westernDigits(e.target.value).replace(/\D/g, '').slice(0, 4) || 0 })} /></label>`;
  const keys = (e) => { if (e.target.closest('input') || e.ctrlKey || e.metaKey || e.altKey) return; if (e.key === '+' || e.key === '=') view.current?.by(1.25); else if (e.key === '-') view.current?.by(0.8); else if (e.key === '0') view.current?.whole(); else return; e.preventDefault(); };
  const [icon, title, words] = st.at === 'bad' ? trouble(st.e) : [];

  return html`<dialog ref=${ref} class=${`reader ${book.prefs.paper ? 'inked' : ''}`} aria-label=${f.name} onCancel=${(e) => { if (e.target !== ref.current) return; e.preventDefault(); close(); }} onKeyDown=${keys}>
    <div class="read-name"><h2 tabindex="-1">${(t && t.kind === 'lec' && A.titleOf(book, t)) || f.name.replace(/\.\w+$/, '')}</h2><p>${s ? `${s.name}، ` : ''}<bdi>${f.name.replace(/\.\w+$/, '')}</bdi></p></div>
    ${file && html`<div class="read-tools" role="toolbar" aria-label="أدوات القراءة">
      ${pick ? html`<form class="read-pick" onSubmit=${(e) => { e.preventDefault(); if (!busy) cards(); }}>${num('from', 'من')}${num('to', 'إلى')}<${Btn} kind="go" icon="sparkles" type="submit" disabled=${busy}>${busy ? 'أقرأ الصفحات' : 'بطاقات منها'}</${Btn}><${IconBtn} icon="x" label="إلغاء" onClick=${() => setPick(null)} /></form>`
        : html`<${IconBtn} icon="zoom-out" label="صغّر" disabled=${zoom <= LEAST} onClick=${() => view.current.by(0.8)} /><${IconBtn} icon="zoom-in" label="كبّر" disabled=${zoom >= MOST} onClick=${() => view.current.by(1.25)} />
      ${pages > 1 && html`<label class="read-page"><input inputmode="numeric" autocomplete="off" aria-label="رقم الصفحة" value=${typed ?? String(page)} onFocus=${(e) => { setTyped(String(page)); const x = e.target; setTimeout(() => x.select(), 0); }} onInput=${(e) => setTyped(westernDigits(e.target.value).replace(/\D/g, '').slice(0, 4))} onBlur=${jump} onKeyDown=${(e) => { if (e.key === 'Enter') e.target.blur(); }} /><span>من ${pages}</span></label>`}
      <${IconBtn} icon="moon" label="ورق داكن" aria-pressed=${!!book.prefs.paper} onClick=${() => app.store.apply([], { prefs: { paper: !book.prefs.paper } })} /><${IconBtn} icon="layers" label="بطاقات من الصفحات" onClick=${ask} /><${IconBtn} icon="download" label="نزّل الملف" onClick=${down} />`}</div>`}
    <${ReadTimer} t=${t} />
    <${IconBtn} icon="x" kind="read-shut" label="أغلق الملف" onClick=${close} />
    <div class="sheets" ref=${box} onCopy=${(e) => { const x = copied(box.current); if (x) { e.clipboardData.setData('text/plain', x); e.preventDefault(); } }} tabindex=${file ? 0 : null} role="region" aria-label="صفحات الملف">${file ? html`<div class="sheets-in" ref=${inner}></div>
        ${file.doc && html`<div class="sheets-end"><p>هذه آخر صفحة من ${pagesCount(pages)}.</p><div class="acts">${t && !t.done && html`<${Btn} kind="go" icon="check-check" onClick=${() => { close(); app.tick(t.id); }}>${t.kind === 'lec' && !A.partOf(book, t) ? 'خلصت المحاضرة' : 'خلصت المحطة'}</${Btn}>`}<${Btn} kind="soft" icon="layers" onClick=${ask}>${ai ? 'بطاقات من الصفحات' : 'اكتب بطاقات'}</${Btn}></div></div>`}`
      : st.at === 'load' ? html`<div class="read-wait" role="status"><${Icon} name="file-text" size=${40} /><p>أفتح الملف${st.part > 0 && st.part < 1 ? ` ${Math.round(st.part * 100)}%` : ''}</p></div>`
      : st.at === 'locked' ? html`<form class="read-wait" onSubmit=${(e) => { e.preventDefault(); if (pass) load(pass); }}><${Icon} name="file-text" size=${40} /><label for="r-pass">${st.wrong ? 'كلمة السر غلط. اكتبها مرة ثانية.' : 'الملف عليه كلمة سر'}</label><input id="r-pass" type="password" autocomplete="off" value=${pass} onInput=${(e) => setPass(e.target.value)} /><${Btn} kind="go" type="submit">افتحه</${Btn}></form>`
      : html`<div class="read-wait" role="alert"><${Icon} name=${icon} size=${40} /><h3>${title}</h3><p>${words}</p><div class="acts">${st.e?.code !== 'gone' && html`<${Btn} kind="go" icon="refresh-cw" onClick=${() => load()}>جرّب مرة ثانية</${Btn}>`}${st.e?.code === 'gone' && html`<${Btn} kind="soft" icon="trash-2" onClick=${() => { app.store.apply([['files', { ...f, x: 1 }]]); onClose(); }}>شيله من القائمة</${Btn}>`}${last?.asset === f.asset && last.blob && html`<${Btn} kind="soft" icon="download" onClick=${down}>نزّله</${Btn}>`}</div></div>`}</div>
    <${Say} top=${top} />
  </dialog>`;
}
