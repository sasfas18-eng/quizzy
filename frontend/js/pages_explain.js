// THE LECTURE EXPLAINED, SLIDE BY SLIDE (#/explain/<file>): the slide on one side, its explanation on the other - the big idea, the points in teaching order
// (each lights up the line of the slide it explains), the slide's terms, what to remember for the exam, and one quick question to check oneself. Three levels
// (simple / deep / for the exam), any phrase of the slide selected and explained, a question about the slide answered from it, «فهمتها» to mark a slide and go
// on. Where the student is, and what they marked, is kept; the next slide is prepared while they read this one; every explanation is kept once made.
import { h, api, fill, toast, num, dirOf, typeset, errorBox, emptyState, modal, state } from './core.js';
import { onLeave } from './main.js';
import { pageHtml, inlineSiteCss, explainPdf } from './sim_core.js';

const SIM_URL = () => (typeof window !== 'undefined' && window.QZ_SIM_URL) || 'https://sasfas18-eng.github.io/quizzy/share/sim/';

const LEVELS = [['simple', 'ببساطة'], ['deep', 'بعمق'], ['exam', 'للاختبار']];
// Arabic written around English terms: each English run kept whole, left to right, inside the Arabic sentence (its punctuation no longer scattered)
const LATIN = /([A-Za-z][A-Za-z0-9 ()'’.,:;+\/%=-]*[A-Za-z0-9)%])/g;
// A bracket belongs to the run it pairs with: «التأمل (introspection)» showed «((introspection» - the closing bracket went into the English run, the opening one
// stayed Arabic, and the two pointed the same way. An English run keeps only brackets it opens AND closes («Ca(2+)»); one it closes without opening goes back to
// the Arabic text, where the browser mirrors it with its pair.
const unpaired = (s) => { let o = 0, c = 0; for (const ch of s) { if (ch === '(') o++; else if (ch === ')') c++; } return c > o; };
const runs = (t) => String(t || '').split(LATIN).flatMap((part, i) => { if (!(i % 2)) return [part]; let tail = '';
  while (part.endsWith(')') && unpaired(part)) { part = part.slice(0, -1).trimEnd(); tail = ')' + tail; }
  return part ? [h('bdi', { dir: 'ltr' }, part), tail] : [tail]; });
export const _mixed = (t) => { const d = document.createElement('div'); d.append(...[].concat(...[mixed(t)].flat(3)).filter((x) => x !== '' && x != null)); return d; };      // (tests)
// a quotation «…» of the slide is one unit, in its own direction (its bullet left out); the rest, run by run
const mixed = (t) => String(t || '').split(/(«[^»]*»)/).map((part) => { const q = part.match(/^«([^»]*)»$/); if (!q) return runs(part);
  const inner = q[1].replace(/^\s*[•▪◦●‣\-–*]\s*/, '').trim(); return /[A-Za-z]/.test(inner) ? ['«', h('bdi', { dir: dirOf(inner) }, inner), '»'] : part; });
const flat = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export async function explainPage(id) {
  const data = await api('GET', `/api/explain/${id}`);
  const slides = data.slides || [];
  if (!slides.length) return emptyState('📄', 'لا توجد شرائح مقروءة في هذا الملف', 'جرّب ملفًا آخر، أو ارفع الملف الأصلي (PowerPoint أو PDF صُدِّر منه).', h('a', { class: 'btn', href: `#/files/${id}` }, 'صفحة الملف'));
  const prog = data.progress || {}; let level = LEVELS.some(([k]) => k === prog.level) ? prog.level : 'simple';
  let idx = Math.min(Math.max(0, prog.current || 0), slides.length - 1); const understood = new Set(prog.understood || []);
  const made = new Map(), asks = new Map(), answered = new Map(); let left = false;
  let ready = new Set(data.ready || []);      // the slides whose explanation is ready at this level (the whole lecture is prepared in the background)
  const prepare = () => { if (!data.ai) return; const lv = level; api('POST', `/api/explain/${id}/prepare`, { level: lv, from: idx }, { noRedirect: true }).then((r) => { if (lv !== level || left) return; (r.ready || []).forEach((p) => ready.add(p)); drawHead(); }).catch(() => { /* each slide is asked when reached */ }); };
  const onReady = (e) => { const d = e.detail || {}; if (d.doc !== id || d.level !== level || left) return; ready.add(d.page); drawHead(); };
  window.addEventListener('qz-explain-ready', onReady);
  const keyOf = (i, lv = level) => slides[i].page_no + '|' + lv;
  const root = h('div', { class: 'xpl' });
  const save = (extra) => api('PUT', `/api/explain/${id}/progress`, { current: idx, level, ...(extra || {}) }).catch(() => { /* kept next time */ });

  // an explanation, asked once (the prefetch and the student share one request); refresh: another way of explaining it
  const want = (i, lv = level, refresh = false) => { const k = keyOf(i, lv); if (!refresh && made.has(k)) return made.get(k);
    const p = api('POST', `/api/explain/${id}/slide`, { page: slides[i].page_no, level: lv, refresh }, { noRedirect: true }); made.set(k, p); p.catch(() => made.delete(k)); return p; };
  const prefetch = (i) => { if (data.ai && i >= 0 && i < slides.length && !made.has(keyOf(i))) want(i).catch(() => { /* asked again when opened */ }); };

  const slideBox = h('div', { class: 'xslide card', 'aria-live': 'polite' }), expBox = h('div', { class: 'xexp card' }), strip = h('div', { class: 'xstrip', role: 'tablist', 'aria-label': 'الشرائح' });
  // a narrow page pins the slide on top: its box is exactly as tall as the slide's picture, never taller - the explanation keeps the rest of the screen
  const picSize = new ResizeObserver((es) => { const e = es[es.length - 1]; const hgt = e && e.target.isConnected && !e.target.hidden ? Math.round(e.target.getBoundingClientRect().height) : 0; slideBox.style.setProperty('--ximgh', hgt ? hgt + 'px' : ''); });
  const head = h('div', { class: 'xhead' }), nav = h('div', { class: 'xnav row between' }), pop = h('button', { class: 'btn small primary xpop', type: 'button', hidden: true }, '✨ اشرح هذا');

  function drawHead() {
    const done = slides.filter((s) => understood.has(s.page_no)).length;
    fill(head, h('div', { class: 'row between' },
      h('div', {}, h('a', { class: 'small muted', href: `#/files/${id}` }, '→ صفحة الملف'), h('h1', { style: 'margin:.2rem 0 0' }, 'شرح المحاضرة'), h('div', { class: 'muted bidi' }, data.title),
        data.ai ? h('div', { class: 'row', style: 'margin-top:.45rem;gap:.4rem' }, h('button', { type: 'button', class: 'btn small', id: 'x-share', onclick: () => share() }, '🔗 شارك الشرح'),
          h('button', { type: 'button', class: 'btn small', id: 'x-pdf', onclick: () => pdfNow() }, '📄 الشرح PDF')) : null),
      h('div', { class: 'xlevels', role: 'radiogroup', 'aria-label': 'مستوى الشرح' }, LEVELS.map(([k, label]) => h('button', { type: 'button', role: 'radio', class: 'chip-btn', 'aria-checked': String(level === k), 'aria-pressed': String(level === k),
        onclick: () => { if (level === k) return; level = k; ready = new Set(); save(); draw(); prepare(); } }, label)))),
    h('div', { class: 'xprogress' }, h('div', { class: 'row between small muted' }, h('span', {}, `الشريحة ${num(idx + 1)} من ${num(slides.length)} · فهمت ${num(done)}`),
      data.ai ? h('span', { class: 'xready' + (ready.size >= slides.length ? ' all' : '') }, ready.size >= slides.length ? '✓ الشرح جاهز كاملًا' : [h('span', { class: 'spin' }), ` جهّزنا الشرح لـ${num(ready.size)} من ${num(slides.length)}`]) : null),
      h('div', { class: 'progress' }, h('div', { style: `width:${Math.round((100 * done) / slides.length)}%` }))));
    fill(strip, slides.map((s, i) => h('button', { type: 'button', role: 'tab', class: 'xdot' + (i === idx ? ' cur' : '') + (understood.has(s.page_no) ? ' ok' : '') + (ready.has(s.page_no) ? ' rd' : ''), 'aria-selected': String(i === idx), 'aria-label': `الشريحة ${s.page_no}`, onclick: () => go(i) }, num(s.page_no))));
    const cur = strip.children[idx]; if (cur && cur.scrollIntoView) cur.scrollIntoView({ block: 'nearest', inline: 'center' });
  }

  function linesOf(s) {
    const lines = String(s.text || '').split('\n').map((x) => x.trim()).filter((x) => x && !/^\d{1,3}$/.test(x));      // (a bare page number is not the slide's)
    // a title in capitals on two lines («WHAT TO AVOID DURING ADMISSION» / «PROCESS») is shown as one title, not its second line as a line of the slide
    const caps = (l) => /\p{Lu}/u.test(l) && !/\p{Ll}/u.test(l) && (l.match(/\p{L}+/gu) || []).length <= 8;
    if (lines.length > 1 && caps(lines[0]) && caps(lines[1]) && !/^[•▪◦●‣\-–*]/.test(lines[1])) lines.splice(0, 2, lines[0] + ' ' + lines[1]);
    return lines;
  }
  function drawSlide() {
    const s = slides[idx]; const lines = linesOf(s);
    // the slide as it looks (kept on this device when its file was read): its picture first, then its text - the text is what the explanation quotes and lights up
    // every slide shows its picture: one listed with it waits for it (and says so when its bytes are gone); one listed without it (its picture was still being
    // kept when the list was read, just after the upload) shows it as soon as it is there
    const layer = h('div', { class: 'xhl-layer', 'aria-hidden': 'true' });      // the yellow light of a point, drawn on the picture itself where its line is
    const pic = h('figure', { class: 'ximg', hidden: !s.img }, h('div', { class: 'xpicwrap' }, h('img', { alt: `الشريحة ${s.page_no}`, loading: 'lazy' }), layer));
    picSize.disconnect(); picSize.observe(pic);      // (the pinned box of a narrow page fits this picture)
    boxesOn = { page: s.page_no, layer, list: null }; const mine = boxesOn;
    api('GET', `/api/explain/${id}/boxes/${s.page_no}`).then((r) => { mine.list = (r && r.boxes) || []; if (mine.pending) mine.pending.forEach((q) => light(q, true)); mine.pending = null; }).catch(() => { mine.list = []; });
    const lost = () => fill(pic, h('div', { class: 'ximg-lost small muted' }, 'صورة هذه الشريحة لم تعد محفوظة على هذا الجهاز — ارفع الملف مرة أخرى لتعود.'));
    // no slide has its picture on this device any more (Safari empties a site's store on the iPad after a while): the same file chosen here brings them back
    const gone = () => { if (!data.restorable || slides.some((x) => x.img)) return false; const inp = h('input', { type: 'file', accept: '.pdf,.pptx', hidden: true, class: 'xrestore-file' });
      const btn = h('button', { type: 'button', class: 'btn small xrestore', onclick: () => inp.click() }, 'اختر ملف المحاضرة نفسه');
      inp.onchange = async () => { const f = inp.files && inp.files[0]; if (!f) return; btn.disabled = true; btn.textContent = 'نُرجع الصور…'; const fd = new FormData(); fd.append('file', f);
        try { await api('POST', `/api/explain/${id}/restore`, fd, { noRedirect: true }); const again = await api('GET', `/api/explain/${id}`);
          (again.slides || []).forEach((x) => { const y = slides.find((z) => z.page_no === x.page_no); if (y && x.img) y.img = true; }); urls.clear(); toast('رجعت صور الشرائح.', 'ok'); if (!left) drawSlide(); }
        catch (e) { toast(e.message || 'تعذّر إرجاع الصور.', 'err'); btn.disabled = false; btn.textContent = 'اختر ملف المحاضرة نفسه'; inp.value = ''; } };
      fill(pic, h('div', { class: 'ximg-lost small muted' }, 'صور الشرائح لم تعد محفوظة على هذا الجهاز — المتصفح يمسحها أحيانًا. اختر ملف المحاضرة نفسه لترجع (شروحك وتقدمك باقية).', h('div', { style: 'margin-top:.5rem' }, btn), inp)); pic.hidden = false; return true; };
    imgFor(s.page_no, !s.img).then((url) => { const im = pic.querySelector('img'); if (url && im) { im.onerror = () => (s.img ? lost() : pic.remove()); im.src = url; pic.hidden = false; s.img = true; } else if (s.img) lost(); else if (!gone()) pic.remove(); });
    fill(slideBox, h('div', { class: 'xslabel small muted' }, `الشريحة ${num(s.page_no)}`), pic,
      lines.length ? [h('h3', { class: 'xtitle', dir: dirOf(lines[0]), 'data-line': flat(lines[0]) }, lines[0]),
        h('div', { class: 'xlines' }, lines.slice(1).map((l) => h('p', { dir: dirOf(l), 'data-line': flat(l), class: /^[•▪◦●‣\-–*]|^\d{1,2}[.)]/.test(l) ? 'xbul' : '' }, l)))]
        : h('p', { class: 'muted' }, 'لا نص في هذه الشريحة.'),
      h('p', { class: 'xhint small muted', 'data-ui': '' }, data.ai ? 'ظلّل أي كلمة أو جملة في الشريحة لتُشرح لك.' : ''));
  }
  const urls = new Map();      // the slides' pictures as object URLs (made once, released when the page is left)
  const imgFor = (page, maybe) => { if (!urls.has(page)) { const p = api('GET', `/api/explain/${id}/image/${page}`, undefined, { raw: true }).then((r) => (r.ok ? r.blob() : null)).then((b) => (b ? URL.createObjectURL(b) : null)).catch(() => null); urls.set(page, p); p.then((u) => { if (!u) urls.delete(page); }); } return urls.get(page); };      // (a picture not got - not there yet, or the device's store was closed while it slept - is asked again next time, never remembered as gone)
  // the line of the slide a point explains lights up
  let boxesOn = null;      // the lines of the slide on screen with where they are on its picture (PDF files read since this was added)
  const hits = (l, q) => !!l && (l.includes(q) || (q.includes(l) && l.length > 6));
  // THE LIGHT IS ON THE SLIDE ITSELF: a point lights its line on the slide's picture only; the text under it is lit only when the picture cannot show it (no
  // picture, a PowerPoint slide, a line the picture's places do not hold)
  // the lit line scrolled away in the slide's box (its own column, or the box pinned on top of a narrow page): brought into view - that box only, the page and the explanation stay
  const reveal = (el) => { if (slideBox.scrollHeight <= slideBox.clientHeight + 2) return; const box = slideBox.getBoundingClientRect(), f = el.getBoundingClientRect(); if (f.top < box.top || f.bottom > box.bottom) slideBox.scrollTo({ top: Math.max(0, slideBox.scrollTop + f.top - box.top - box.height / 3), behavior: 'smooth' }); };
  const light = (quote, on) => { if (String(quote || '').includes(' | ')) { String(quote).split(' | ').forEach((x) => light(x, on)); return; }      // (a point on several lines: each lit)
    const q = flat(quote); if (!q) return;
    const text = (v) => { let first = null; slideBox.querySelectorAll('[data-line]').forEach((el) => { if (hits(el.dataset.line, q)) { el.classList.toggle('lit', v); if (v && !first) first = el; } }); if (first) reveal(first); };      // (a lit line of the text out of the slide's box: brought into view)
    const b = boxesOn; if (!on) { text(false); if (b) b.layer.querySelectorAll('.xhl').forEach((el) => { if (el.dataset.q === q) el.remove(); }); if (b && b.pending) b.pending = b.pending.filter((x) => x !== quote); return; }
    if (!b) { text(true); return; }
    if (!b.list) { (b.pending ||= []).push(quote); return; }      // (where the lines are is still being read: lit when it is)
    const mine = b.list.filter((x) => hits(flat(x[0]), q)); if (!mine.length || b.layer.closest('[hidden]')) { text(true); return; }
    mine.forEach(([, x0, y0, x1, y1]) => { const r = h('span', { class: 'xhl' }); r.dataset.q = q;
      Object.assign(r.style, { left: (x0 * 100 - 0.6) + '%', top: (y0 * 100 - 0.5) + '%', width: ((x1 - x0) * 100 + 1.2) + '%', height: ((y1 - y0) * 100 + 1) + '%' }); b.layer.append(r); });
    const first = b.layer.querySelector('.xhl'); if (first) reveal(first); };      // (the lit line scrolled away in the slide's column: brought into view - that column only, the page and the explanation stay)

  async function drawExplain() {
    const i = idx, lv = level;
    if (!data.ai) { fill(expBox, h('div', { class: 'alert info' }, 'الشرح يكتبه Claude: افتح كويزي من داخل claude.ai وأنت مسجّل الدخول، ووافق على استخدامه.')); return; }
    fill(expBox, h('div', { class: 'xskel', role: 'status', 'aria-label': 'جارٍ تحضير الشرح' }, h('span', { class: 'spin' }), h('span', { class: 'muted' }, 'يحضّر الشرح…'), h('i'), h('i'), h('i')));
    // AS IT IS WRITTEN: the idea, then each point the moment it is complete and checked, while the rest is still coming
    const page = slides[i].page_no; let got = false;
    const showPart = (part) => { if (got || left || i !== idx || lv !== level || !part || !(part.idea || (part.points || []).length)) return;
      fill(expBox, part.idea ? h('div', { class: 'xidea' }, h('span', { class: 'xtag' }, 'الفكرة'), h('p', {}, mixed(part.idea))) : null,
        (part.points || []).length ? h('ol', { class: 'xpoints' }, part.points.map((p, n) => h('li', { class: 'xin' }, h('span', { class: 'xn' }, num(n + 1)), h('span', { class: 'xar' }, mixed(p.ar), p.pic ? h('span', { class: 'xpic' }, '🖼 من صورة الشريحة') : null)))) : null,
        h('div', { class: 'row xmore', role: 'status' }, h('span', { class: 'spin' }), h('span', { class: 'small muted' }, 'يكمل الشرح…'))); };
    const onPart = (e) => { const d = e.detail || {}; if (d.doc === id && d.page === page && d.level === lv) showPart(d.part); };
    window.addEventListener('qz-explain', onPart);
    api('GET', `/api/explain/${id}/partial/${page}?level=${lv}`, undefined, { noRedirect: true }).then(showPart).catch(() => { /* nothing written yet */ });      // a slide prepared ahead may be half written already
    let x; try { x = await want(i, lv); } catch (e) { window.removeEventListener('qz-explain', onPart); if (left || i !== idx || lv !== level) return; fill(expBox, errorBox(e, () => drawExplain())); return; }
    got = true; window.removeEventListener('qz-explain', onPart);
    if (left || i !== idx || lv !== level) return;      // the student moved on meanwhile
    const s = slides[i];
    const points = h('ol', { class: 'xpoints' }, (x.points || []).map((p, n) => h('li', { tabindex: 0, onmouseenter: () => light(p.quote, true), onmouseleave: () => light(p.quote, false), onfocus: () => light(p.quote, true), onblur: () => light(p.quote, false) },
      h('span', { class: 'xn' }, num(n + 1)), h('span', { class: 'xar' }, mixed(p.ar), p.pic ? h('span', { class: 'xpic' }, '🖼 من صورة الشريحة') : null))));
    const qs = x.questions || (x.check ? [x.check] : []); const check = qs.length ? questionsBox(qs, s.page_no) : null;      /* (an explanation kept before the slide's questions: its one question) */
    fill(expBox,
      h('div', { class: 'xidea' }, h('span', { class: 'xtag' }, 'الفكرة'), h('p', {}, mixed(x.idea))),
      (x.points || []).length ? points : null,
      (x.terms || []).length ? h('div', { class: 'xterms' }, h('div', { class: 'xtag' }, 'مصطلحات الشريحة'), h('div', { class: 'row', style: 'flex-wrap:wrap;gap:.4rem' }, x.terms.map((t) => h('span', { class: 'xterm' }, h('b', { dir: 'ltr', translate: 'no' }, t.en), h('span', {}, mixed(t.ar)))))) : null,
      (x.remember || []).length ? h('div', { class: 'xremember' }, h('div', { class: 'xtag' }, '⭐ تذكّر للاختبار'), x.remember.map((r) => h('p', {}, mixed(r)))) : null,
      check,
      h('div', { class: 'row xactions' }, h('button', { class: 'btn primary', id: 'x-understood', onclick: () => { understood.add(s.page_no); save({ understood: s.page_no }); if (idx < slides.length - 1) go(idx + 1); else { drawHead(); drawEnd(); } } }, idx < slides.length - 1 ? 'فهمتها، التالي ←' : 'فهمتها ✓'),
        h('button', { class: 'btn small ghost', onclick: async () => { made.delete(keyOf(i)); want(i, level, true); drawExplain(); } }, '↻ اشرحها بطريقة أخرى')),
      askBox(s));
    typeset(expBox);
    prefetch(i + 1); prefetch(i + 2);      // the next two slides are ready when the student gets there
  }

  // THE SLIDE'S QUESTIONS: each answered on the spot (right / wrong, why, the line of the slide), and the score once all are answered
  function questionsBox(qs, page) {
    const box = h('div', { class: 'xcheck' }); const ans = answered.get(page) || {}; answered.set(page, ans);
    const draw = () => { const done = qs.filter((_, j) => ans[j] != null).length, right = qs.filter((k, j) => ans[j] === k.correct_index).length;
      fill(box, h('div', { class: 'row between' }, h('div', { class: 'xtag' }, `📝 أسئلة الشريحة (${num(qs.length)})`), done === qs.length ? h('span', { class: 'xscore ' + (right === qs.length ? 'ok' : '') }, `أصبت ${num(right)} من ${num(qs.length)}`) : null),
        qs.map((k, j) => { const a = ans[j]; return h('div', { class: 'xq' }, h('div', { class: 'xstem', dir: dirOf(k.stem) }, h('span', { class: 'xqn' }, num(j + 1) + '. '), k.stem),
          h('div', { class: 'xopts' }, k.options.map((o, n) => h('button', { type: 'button', dir: dirOf(o), disabled: a != null, class: 'xopt' + (a != null ? (n === k.correct_index ? ' right' : n === a ? ' wrong' : '') : ''),
            onclick: () => { ans[j] = n; draw(); } }, o))),
          a != null ? h('div', { class: 'xwhy ' + (a === k.correct_index ? 'ok' : 'bad') }, h('strong', {}, a === k.correct_index ? '✓ صح' : '✗ ليس هذا'), k.why ? [' ', mixed(k.why)] : '', k.quote ? h('blockquote', { dir: dirOf(k.quote) }, '«', k.quote, '»') : null) : null); })); };
    draw(); return box;
  }

  function askBox(s) {
    const log = h('div', { class: 'xlog' }), input = h('input', { class: 'tin', type: 'text', maxlength: 300, placeholder: 'اسأل عن هذه الشريحة…' }), err = h('div', { class: 'small', style: 'color:var(--bad)' });
    const turns = asks.get(s.page_no) || []; asks.set(s.page_no, turns);
    const drawLog = () => fill(log, turns.map((t) => [h('div', { class: 'tb me' }, t.sel ? h('span', { class: 'small muted' }, '«' + t.sel + '» ') : null, t.q), h('div', { class: 'tb ai' + (t.a ? '' : ' wait') }, t.a ? mixed(t.a) : '…')]));
    const ask = async (q, sel) => { err.textContent = ''; const t = { q: q || 'اشرح لي هذا', sel: sel || '', a: '' }; turns.push(t); drawLog();
      try { const r = await api('POST', `/api/explain/${id}/ask`, { page: s.page_no, q: t.q, selection: t.sel, history: turns.slice(0, -1).filter((x) => x.a).map((x) => ({ q: x.q, a: x.a })) }, { noRedirect: true });
        if (r && r.ar) t.a = r.ar; else { turns.pop(); err.textContent = 'لم يتيسّر جواب سليم من الشريحة على هذا. جرّب صياغة أخرى.'; } }
      catch (e) { turns.pop(); err.textContent = e.message || String(e); }
      if (!left && slides[idx].page_no === s.page_no) drawLog(); };
    askBox.ask = ask;      // (the «explain this» button of a selection asks here)
    drawLog();
    return h('div', { class: 'xask tutor' }, h('div', { class: 'thead' }, h('span', { class: 'lbl' }, 'اسأل عن الشريحة'), h('span', { class: 'small muted' }, 'من محاضرتك فقط')), log, err,
      h('form', { class: 'row', onsubmit: (e) => { e.preventDefault(); const q = input.value.trim(); if (!q) return; input.value = ''; ask(q); } }, input, h('button', { class: 'btn small primary', type: 'submit' }, 'اسأل')));
  }

  // the whole lecture's explanation, ready to leave the site: every slide at this level (explained now where it was not yet), its picture made smaller and
  // where its lines are. prog(part done, 0..1, and what is being done). null when closed before it was ready
  async function gather(lv, prog, isClosed) {
    const n = slides.length, xs = new Array(n).fill(null), imgs = new Array(n).fill(''), bxs = new Array(n).fill(null), figs = new Array(n).fill(false); let done = 0;
    const step = (what) => { done++; prog(done / (2 * n), what); };
    const shrink = async (blob) => { const u = URL.createObjectURL(blob); try { const im = new Image(); im.src = u; await im.decode(); const k = Math.min(1, 1280 / (im.naturalWidth || 1280));
      const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k)); const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
      return c.toDataURL('image/jpeg', 0.72); } catch (_) { return ''; } finally { URL.revokeObjectURL(u); } };
    const lanes = async (task) => { let next = 0; await Promise.all([0, 1, 2].map(async () => { while (next < n && !isClosed()) { const i = next++; await task(i); } })); };
    await lanes(async (i) => { for (let a = 0; a < 2 && !xs[i]; a++) { try { xs[i] = await want(i, lv); } catch (_) { made.delete(keyOf(i, lv)); } } step(`يجهّز الشرح… ${num(Math.min(n, done + 1))} من ${num(n)}`); });
    if (isClosed()) return null;
    await lanes(async (i) => { const p = slides[i].page_no;
      try { const r = await api('GET', `/api/explain/${id}/image/${p}`, undefined, { raw: true }); if (r.ok) imgs[i] = await shrink(await r.blob()); } catch (_) { /* that slide shown as text */ }
      try { const b = await api('GET', `/api/explain/${id}/boxes/${p}`); bxs[i] = (b && b.boxes) || []; figs[i] = !!(b && b.pic); } catch (_) { bxs[i] = []; } step('يجهّز صور الشرائح…'); });
    if (isClosed()) return null;
    const pick = (x) => (x ? { idea: x.idea || '', points: (x.points || []).map((q) => ({ ar: q.ar || '', quote: q.quote || '', pic: !!q.pic })), terms: (x.terms || []).map((q) => ({ en: q.en || '', ar: q.ar || '' })), remember: x.remember || [] } : null);
    return { v: 1, kind: 'explain', id: 'x' + Date.now().toString(36), title: data.title, level: lv, made: new Date().toISOString().slice(0, 10),
      slides: slides.map((s, i) => ({ p: s.page_no, img: imgs[i], fig: figs[i], lines: linesOf(s), boxes: bxs[i] || [], x: pick(xs[i]) })) };
  }
  const fileName = (ext) => `${String(data.title).replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim() || 'Lecture'} - شرح.${ext}`;
  // a file to the device: through claude.ai's own save (it asks the viewer) where there is one, else the browser's download. true: saved
  async function toDevice(blob, filename) {
    let downloads = null; try { downloads = window.claude && window.claude.use ? await window.claude.use('downloads') : null; } catch (_) { downloads = null; }
    if (downloads) { try { await downloads.save({ filename, data: blob }); return true; } catch (_) { return false; } }
    const url = URL.createObjectURL(blob), a = h('a', { href: url, download: filename }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 120000); return true;
  }
  // THE EXPLANATION AS A PDF, at once: each slide one page with this explanation written inside it, under its lines (as «شارك الشرح» shows it; sim_core:
  // explainPdf, made on the device) - saved straight away, no other page
  async function pdf(shared, saved, onp) {
    const bytes = await explainPdf(shared, onp), filename = fileName('pdf');
    if (await toDevice(new Blob([bytes], { type: 'application/pdf' }), filename)) fill(saved, h('div', { class: 'alert ok', id: 'xs-pdf-done' }, `تم حفظ «${filename}» (${(bytes.length / 1048576).toFixed(1)} ميقا).`));
    return bytes;
  }
  async function pdfNow() {
    const lv = level, msg = h('p', { class: 'muted', id: 'xp-msg' }, 'يجهّز شرح كل الشرائح…'), bar = h('div', { style: 'width:0%' }), saved = h('div', { id: 'xp-out' }); let closed = false;
    modal((close) => h('div', {}, h('h2', {}, '📄 الشرح PDF'), h('p', { class: 'muted' }, 'كل شريحة صفحة، وشرحها مكتوب داخلها تحت أسطرها.'), msg, h('div', { class: 'progress' }, bar), saved,
      h('div', { class: 'row', style: 'justify-content:flex-end;margin-top:.8rem' }, h('button', { class: 'btn ghost', type: 'button', onclick: () => { closed = true; close(); } }, 'إغلاق'))));
    const shared = await gather(lv, (f, what) => { bar.style.width = Math.round(70 * f) + '%'; msg.textContent = what; }, () => closed); if (!shared) return;
    const missing = shared.slides.filter((s) => !s.x).length;
    const run = async () => { msg.textContent = 'يرسم الشرائح…';
      try { await pdf(shared, saved, (k, of) => { bar.style.width = Math.round(70 + (30 * k) / of) + '%'; msg.textContent = `يرسم الشرائح… ${Math.round((100 * k) / of)}%`; });
        bar.style.width = '100%'; msg.textContent = `جاهز: ${num(shared.slides.length)} شريحة${missing ? ` (${num(missing)} بدون شرح — ما تيسّر شرحها)` : ''}`;
        if (!saved.firstChild) fill(saved, h('button', { class: 'btn primary', type: 'button', id: 'xp-again', onclick: run }, '⬇ نزّل الـPDF')); }
      catch (e) { msg.textContent = 'تعذّر صنع الـPDF على هذا الجهاز.'; } };
    if (!closed) await run();
  }
  // «شارك الشرح»: the whole lecture's explanation put into ONE page anyone opens - no account, no Claude: a file to send, and for the owner a short link (the
  // publish page takes the file and puts it, encrypted, on the site); there each slide is one page with this explanation written inside it, under its lines
  // (sim_core: runExplain); the slide's questions are not shared (the owner). And the same as a PDF, at once
  async function share() {
    const lv = level, msg = h('p', { class: 'muted', id: 'xs-msg' }, 'يجهّز شرح كل الشرائح…'), bar = h('div', { style: 'width:0%' }), out = h('div', { id: 'xs-out' }); let closed = false;
    modal((close) => h('div', {}, h('h2', {}, '🔗 شارك الشرح'), h('p', { class: 'muted' }, 'صفحة مستقلة: كل شريحة وشرحها مكتوب داخلها تحت أسطرها، يفتحها زميلك بدون حساب ولا اشتراك.'), msg, h('div', { class: 'progress' }, bar), out,
      h('div', { class: 'row', style: 'justify-content:flex-end;margin-top:.8rem' }, h('button', { class: 'btn ghost', type: 'button', onclick: () => { closed = true; close(); } }, 'إغلاق'))));
    const shared = await gather(lv, (f, what) => { bar.style.width = Math.round(100 * f) + '%'; msg.textContent = what; }, () => closed); if (!shared) return;
    const n = shared.slides.length, missing = shared.slides.filter((s) => !s.x).length;
    // the page is the site's own explanation page: the site's stylesheet and fonts go into it
    let siteCss = ''; try { const link = document.querySelector('link[rel=stylesheet][href*="app.css"]'); const cssUrl = link ? link.href : new URL('css/app.css', location.href).href;
      siteCss = await inlineSiteCss(await (await fetch(cssUrl)).text(), async (nm) => { const r = await fetch(new URL('../fonts/' + nm, cssUrl)); return r.ok ? new Uint8Array(await r.arrayBuffer()) : null; }); } catch (_) { siteCss = ''; }
    const html = pageHtml(data.title, shared, 'boot', siteCss), filename = fileName('html'), blob = new Blob([html], { type: 'text/html' });
    bar.style.width = '100%'; msg.textContent = `جاهز: ${num(n)} شريحة${missing ? ` (${num(missing)} بدون شرح — ما تيسّر شرحها)` : ''} · ${(blob.size / 1048576).toFixed(1)} ميقا`;
    const owner = !!(state.caps && state.caps.sim);
    const how = owner ? h('ol', { class: 'small', style: 'margin:.5rem 0 0;padding-inline-start:1.2rem' }, h('li', {}, 'نزّل الملف (الزر فوق).'), h('li', {}, 'افتح ', h('a', { href: SIM_URL() + 'publish.html', target: '_blank', rel: 'noopener', id: 'xs-publish' }, 'صفحة النشر'), ' واختر الملف نفسه.'), h('li', {}, 'تعطيك رابط قصير ترسله لزميلك، يفتح على أي جهاز.'))
      : h('p', { class: 'small muted' }, 'أرسل الملف لزميلك: يفتحه في المتصفح (على الآيفون والآيباد: افتحه في سفاري، لا في المعاينة).');
    const save = async () => { if (await toDevice(blob, filename)) fill(saved, h('div', { class: 'alert ok', id: 'xs-done' }, `تم حفظ «${filename}».`)); };
    const saved = h('div'), pdfBtn = h('button', { class: 'btn', type: 'button', id: 'xs-pdf', onclick: async () => { if (pdfBtn.disabled) return; pdfBtn.disabled = true; const was = pdfBtn.textContent;
      try { await pdf(shared, saved, (k, of) => { pdfBtn.textContent = `يرسم الشرائح… ${Math.round((100 * k) / of)}%`; }); } catch (_) { fill(saved, h('div', { class: 'alert', id: 'xs-pdf-fail' }, 'تعذّر صنع الـPDF على هذا الجهاز.')); }
      pdfBtn.textContent = was; pdfBtn.disabled = false; } }, '📄 نزّل PDF');
    fill(out, h('div', { class: 'row', style: 'margin-top:.6rem' }, h('button', { class: 'btn primary', type: 'button', id: 'xs-file', onclick: save }, '⬇ نزّل ملف الشرح'), pdfBtn), saved, h('div', { class: 'card', style: 'margin-top:.6rem' }, h('strong', {}, owner ? 'رابط قصير لزميلك:' : 'لزميلك:'), how));
  }

  function drawEnd() {
    fill(expBox, h('div', { class: 'xend' }, h('div', { style: 'font-size:2.2rem' }, '🎉'), h('h2', {}, 'أنهيت شرح المحاضرة'),
      h('p', { class: 'muted' }, `فهمت ${num(slides.filter((s) => understood.has(s.page_no)).length)} من ${num(slides.length)} شريحة. الآن ثبّت ما فهمته: الاختبار بعد الشرح هو ما يرسّخه.`),
      h('div', { class: 'row', style: 'justify-content:center' }, h('a', { class: 'btn primary', href: `#/new?doc=${id}` }, 'اختبر نفسك على المحاضرة'), h('a', { class: 'btn', href: `#/cards?doc=${id}` }, 'بطاقات المراجعة'),
        h('button', { class: 'btn ghost', onclick: () => go(0) }, 'من البداية'))));
  }

  function drawNav() {
    fill(nav, h('button', { class: 'btn', disabled: idx === 0, onclick: () => go(idx - 1) }, '→ السابقة'), h('span', { class: 'small muted' }, `${num(idx + 1)} / ${num(slides.length)}`),
      h('button', { class: 'btn', disabled: idx === slides.length - 1, onclick: () => go(idx + 1) }, 'التالية ←'));
  }
  function draw() { drawHead(); drawSlide(); drawNav(); drawExplain(); }
  function go(i) { if (i < 0 || i >= slides.length || i === idx) { if (i === idx) draw(); return; } idx = i; pop.hidden = true; save(); draw(); slideBox.scrollTop = 0; expBox.scrollTop = 0; window.scrollTo({ top: 0, behavior: 'smooth' }); }      // (each column back to its top)

  // a phrase selected on the slide: «اشرح هذا» next to it
  let popY = 0; const onSel = () => { setTimeout(() => { const sel = window.getSelection(); const t = sel ? sel.toString().trim() : ''; if (!data.ai || t.length < 2 || t.length > 300 || !sel.rangeCount || !slideBox.contains(sel.anchorNode)) { pop.hidden = true; return; }
    const r = sel.getRangeAt(0).getBoundingClientRect(); pop.hidden = false; popY = window.scrollY; selTop = slideBox.scrollTop; pop.style.top = Math.max(8, r.top - 44) + 'px'; pop.style.left = Math.min(window.innerWidth - 130, Math.max(8, r.left + r.width / 2 - 60)) + 'px'; pop.dataset.sel = t; }, 0); };
  pop.onclick = () => { const t = pop.dataset.sel; pop.hidden = true; window.getSelection().removeAllRanges(); if (askBox.ask) { askBox.ask('اشرح لي هذا', t); const a = expBox.querySelector('.xask'); if (a) a.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } };
  slideBox.addEventListener('mouseup', onSel); slideBox.addEventListener('touchend', onSel);
  let selTop = 0; slideBox.addEventListener('scroll', () => { if (!pop.hidden && Math.abs(slideBox.scrollTop - selTop) > 40) pop.hidden = true; }, { passive: true });      // (the slide's column scrolls on its own)
  const hideSel = () => { if (Math.abs(window.scrollY - popY) > 40) pop.hidden = true; };      // a real scroll, not the page shifting a little as the counter above updates window.addEventListener('scroll', hideSel, { passive: true });
  const keyh = (e) => { if (e.target.matches('input,textarea,select') || document.querySelector('.modal')) return; if (e.key === 'ArrowLeft') go(idx + 1); else if (e.key === 'ArrowRight') go(idx - 1); };
  document.addEventListener('keydown', keyh);
  onLeave(() => { left = true; window.removeEventListener('qz-explain-ready', onReady); urls.forEach((u) => u.then((x) => x && URL.revokeObjectURL(x))); document.removeEventListener('keydown', keyh); window.removeEventListener('scroll', hideSel); pop.remove(); });

  fill(root, head, strip, h('div', { class: 'xgrid' }, slideBox, expBox), nav);
  // a narrow page pins the slide under the top bar (a phone, a split screen): how tall that bar is, kept up to date when the window changes size
  const hdr = document.getElementById('top'); let shown = false;
  const fitTop = () => { if (!root.isConnected) { if (shown) removeEventListener('resize', fitTop); return; } shown = true;
    const r = hdr ? hdr.getBoundingClientRect() : null; const bar = r && getComputedStyle(hdr).position === 'sticky' && r.height < innerHeight / 2 ? Math.round(r.height) : 0;
    root.style.setProperty('--xtop', bar + 'px'); };
  addEventListener('resize', fitTop); requestAnimationFrame(fitTop); setTimeout(fitTop, 400);
  document.body.append(pop);
  draw(); prepare();      // the whole lecture prepared while the student reads the first slide
  return root;
}
