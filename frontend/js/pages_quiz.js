import { h, api, state, fill, toast, confirmDialog, modal, emptyState, num, arQ, arP, arSec, pct, fmtDate, spinner, errorBox, keepOpen, askClaude, aheadMark } from './core.js';
import { onLeave, quizTable } from './main.js';
import { uploadAndWait, readingProgress } from './pages_files.js';
import { aiConnectCard } from './pages_settings.js';
import { hideKey, toLink, pageHtml } from './sim_core.js';
// the page students open: the same for every exam (the exam travels in its link); share/sim/ on the site
const SIM_URL = () => (typeof window !== 'undefined' && window.QZ_SIM_URL) || 'https://sasfas18-eng.github.io/quizzy/share/sim/';

const PAGE = 50;
export async function quizzesPage() {
  let list = await api('GET', '/api/quizzes');
  const dead = list.filter((q) => ['failed', 'draft', 'insufficient'].includes(q.status));      // never finished (or the source was not enough): they pile up while the AI is being set up
  // tidying up: tick quizzes (or «select all») and delete them in one go; nothing is deleted without a confirmation, and files are never touched
  const sel = new Set(); const body = h('div', {}); let shown = PAGE; let clear = null;
  const bar = h('div', { class: 'row selbar', id: 'sel-bar', role: 'region', 'aria-label': 'حذف الكويزات المحددة' });
  const removeIds = async (ids, label) => {
    if (!ids.length || !(await confirmDialog(label, `سيُحذف ${num(ids.length)} ${ids.length === 1 ? 'كويز' : 'كويزًا'} مع محاولاته. ملفاتك وبطاقاتك لا تُمسّ.`, 'احذف', true))) return;
    // gone from the list AT ONCE; the store follows (if it fails, the list is read again and says so)
    const gone = new Set(ids), before = list; list = list.filter((q) => !gone.has(q.id)); ids.forEach((id) => sel.delete(id)); draw();
    if (clear) { const left = list.filter((q) => ['failed', 'draft', 'insufficient'].includes(q.status)).length; if (left) clear.textContent = `حذف غير المكتملة (${num(left)})`; else clear.remove(); }
    try { let r; try { r = await keepOpen(api('POST', '/api/quizzes/batch-delete', { ids })); } catch (e) { if (e.status !== 404 && e.status !== 405) throw e; r = { deleted: 0 }; await keepOpen(Promise.all(ids.map((id) => api('DELETE', `/api/quizzes/${id}`).then(() => { r.deleted++; })))); }      // a server without the batch call: one request per quiz, side by side
      toast(`حُذف ${num(r.deleted)} ${r.deleted === 1 ? 'كويز' : 'كويزًا'}`, 'ok'); }
    catch (e) { toast(e.message || 'تعذّر الحذف', 'bad'); try { list = await api('GET', '/api/quizzes'); } catch (_) { list = before; } draw(); } };
  const drawBar = () => fill(bar, sel.size ? [h('span', { class: 'muted', id: 'sel-count' }, `حُدِّد ${num(sel.size)}`), h('button', { class: 'btn small danger', id: 'delete-selected', onclick: () => removeIds([...sel], 'حذف الكويزات المحددة؟') }, `حذف المحدد (${num(sel.size)})`), h('button', { class: 'btn small ghost', onclick: () => { sel.clear(); draw(); } }, 'إلغاء التحديد')]
    : h('span', { class: 'muted small' }, 'حدّد كويزات من القائمة لحذفها، أو «تحديد الكل».'));
  const selection = { set: sel, all: [], onChange: (redraw) => (redraw ? draw() : (drawBar(), body.querySelectorAll('tbody tr').forEach((tr) => { const c = tr.querySelector('.qsel'); tr.classList.toggle('selected', !!(c && c.checked)); }), syncAll())) };
  const syncAll = () => { const a = body.querySelector('#sel-all'); if (a) a.checked = list.length > 0 && list.every((q) => sel.has(q.id)); };
  const draw = () => { selection.all = list.map((q) => q.id); drawBar();
    if (!list.length) { fill(body, emptyState('📝', 'لا توجد كويزات', 'ارفع ملفًا ثم أنشئ أول كويز.', h('a', { class: 'btn primary', href: '#/new' }, 'كويز جديد'))); return; }
    fill(body, list.length > 1 ? h('div', { class: 'row between', style: 'margin-bottom:.6rem' }, h('label', { class: 'row', style: 'margin:0;cursor:pointer;gap:.5rem' }, h('input', { type: 'checkbox', id: 'select-all-top', checked: list.every((q) => sel.has(q.id)), onchange: (e) => { list.forEach((q) => (e.target.checked ? sel.add(q.id) : sel.delete(q.id))); draw(); } }), `تحديد الكل (${num(list.length)})`), null) : null,
      quizTable(list.slice(0, shown), selection), list.length > shown ? h('div', { class: 'center', style: 'margin-top:.8rem' }, h('button', { class: 'btn', id: 'more', onclick: () => { shown += PAGE; draw(); } }, `عرض المزيد (${num(list.length - shown)} كويزًا آخر)`)) : null); };
  draw();
  clear = dead.length ? h('button', { class: 'btn small danger', id: 'clear-dead', onclick: () => removeIds(list.filter((q) => ['failed', 'draft', 'insufficient'].includes(q.status)).map((q) => q.id), 'حذف الكويزات غير المكتملة؟') }, `حذف غير المكتملة (${num(dead.length)})`) : null;
  return h('div', {}, h('div', { class: 'row between' }, h('h1', {}, 'كويزاتي'), h('div', { class: 'row' }, clear, h('a', { class: 'btn primary', href: '#/new' }, '＋ كويز جديد'))),
    h('div', { class: 'card' }, list.length ? bar : null, body));
}

export async function newQuizPage() {
  try { state.caps = await api('GET', '/api/auth/capabilities', undefined, { noRedirect: true }); } catch (_) { /* keep old caps */ }
  let chatgptConnection = null;
  if (state.caps?.chatgpt_connect_available && !state.caps?.edition) {
    try { chatgptConnection = await api('GET', '/api/chatgpt/status'); } catch (_) { /* show the normal server state */ }
  }
  const docs = (await api('GET', '/api/documents')).filter((d) => d.status === 'ready');
  const preset = new URLSearchParams(location.hash.split('?')[1] || '').get('doc');
  const opts = await api('GET', '/api/quizzes/options');
  // The question types are NOT a student choice: the analysis decides which of them the lecture supports and the planner adds them.
  const S = { count: 20, difficulty: 'mixed', language: 'source', focus: 'balanced', coordinator: false, mode: 'practice', shuffle_options: true, timer_minutes: null, delivery: 'online', pdf_include_key: true, external_mode: 'source_only' };
  if (state.caps?.rules_mode) S.generator = 'claude';      // browser editions can also build quizzes locally, without any AI
  else S.generator = chatgptConnection?.plan_usage ? 'chatgpt_plan' : 'site';
  const chosen = new Map(); // docId -> pages string
  if (preset && docs.some((d) => d.id === preset)) chosen.set(preset, '');
  const err = h('div', { role: 'alert' });

  const chipGroup = (key, items, fmt = (x) => x, after = null) => {
    const box = h('div', { class: 'chips', role: 'group' });
    const draw = () => box.replaceChildren(...items.map((v) => h('button', { type: 'button', class: 'chip-btn', 'aria-pressed': String(S[key] === v), onclick: () => { S[key] = v; draw(); if (after) after(); } }, fmt(v))));
    draw(); return box;
  };

  // The SOURCE is automatic: the file you came from (?doc=), else the newest ready one; a file uploaded here is added to it. No list to tick, no page ranges (pages without text are
  // left out by themselves, without a word about it), no title (it is the file's name): the student only says how many questions.
  let autoPick = !chosen.size; if (!chosen.size && docs.length) chosen.set(docs[0].id, '');      // a file uploaded here replaces the automatic pick (the student gave it ON PURPOSE); several at once all stay
  const docBox = h('div', {});
  // the small check beside the file: the lecture is already understood for this quiz (its reading and analysis kept), so «إنشاء الكويز» starts at the questions
  const ahead = state.caps?.edition && state.caps?.claude_ok !== false ? aheadMark(() => (chosen.size && S.generator !== 'rules' ? { sources: [...chosen].map(([document_id]) => ({ document_id })), settings: { external_mode: S.external_mode } } : null), { warm: 10000 }) : null;
  // «Read ahead» (browser editions with an AI): the lecture starts being read by the AI now, while the student chooses the count - the quiz then skips that wait
  let readAt = null; const readAhead = () => { clearTimeout(readAt); if (!state.caps?.edition || state.caps?.claude_ok === false || !chosen.size) return;
    readAt = setTimeout(() => { api('POST', '/api/quizzes/prepare', { sources: [...chosen].map(([document_id, pages]) => ({ document_id, pages: pages.trim() || null })) }, { noRedirect: true }).catch(() => { /* only an optimisation */ }); }, 400); };
  function drawDocs() {
    readAhead();
    if (!docs.length) { docBox.replaceChildren(h('p', { class: 'muted', id: 'no-files' }, 'ارفع ملفك (PDF أو PowerPoint) بالزر، ثم أنشئ منه الكويز هنا مباشرة.')); return; }
    const rows = docs.filter((d) => chosen.has(d.id)).map((d) => h('div', { class: 'row', id: 'chosen-file', style: 'margin:.2rem 0' }, h('span', { 'aria-hidden': 'true' }, '📄'), h('strong', { class: 'bidi' }, d.title), h('span', { class: 'muted small' }, ` · ${arP(d.page_count)}`)));
    if (ahead && rows.length) rows[rows.length - 1].lastElementChild.append(ahead);      // at the end of the file's line; one check for the whole choice (several files are analysed together)
    docBox.replaceChildren(...rows); if (ahead) ahead.look(500);
  }
  drawDocs();

  // A NEW file can be added right here (button, drag and drop, one or several files): it is read, listed first and ticked, so the quiz is made from it without leaving the page.
  const upBox = h('div', { role: 'status', 'aria-live': 'polite' });
  const picker = h('input', { type: 'file', id: 'new-file', accept: '.pdf,.pptx,.ppt', multiple: true, style: 'display:none', 'aria-label': 'رفع ملف جديد', onchange: () => { const fs = [...picker.files]; picker.value = ''; addFiles(fs); } });
  async function addFiles(files) {
    for (const file of files) {
      if (!/\.(pdf|pptx|ppt)$/i.test(file.name || '')) { upBox.append(h('div', { class: 'alert bad' }, `«${file.name}» غير مدعوم: المدعوم PDF وPowerPoint (PPTX وPPT).`)); continue; }
      const row = h('div', {}, spinner(`جارٍ رفع ومعالجة «${file.name}»…`)); upBox.append(row); const stop = readingProgress(file, row);
      try {
        const d = await uploadAndWait(file).finally(stop);
        if (d.status === 'ready') { if (autoPick) { chosen.clear(); autoPick = false; } docs.unshift(d); chosen.set(d.id, ''); drawDocs(); row.replaceChildren(h('div', { class: 'alert ok' }, `تمت معالجة «${d.title}» وهو محدَّد الآن للكويز.`)); setTimeout(() => row.remove(), 7000); }
        else row.replaceChildren(h('div', { class: 'alert bad' }, `لا يمكن بناء كويز من «${file.name}»${d.error ? ': ' + d.error : '.'}`));
      } catch (e) { row.replaceChildren(errorBox(e)); }
    }
  }
  const srcCard = h('div', { class: 'card', id: 'source-card',
    ondragover: (e) => { e.preventDefault(); srcCard.classList.add('drop'); }, ondragleave: () => srcCard.classList.remove('drop'),
    ondrop: (e) => { e.preventDefault(); srcCard.classList.remove('drop'); addFiles([...(e.dataTransfer?.files || [])]); } },
    docBox, upBox,
    h('div', { class: 'row', style: 'margin-top:.4rem' }, h('button', { type: 'button', class: 'btn', id: 'new-file-btn', onclick: () => picker.click() }, docs.length ? '⬆ ارفع ملفًا آخر' : '⬆ ارفع ملفًا'), picker,
      h('span', { class: 'muted small' }, 'PDF أو PowerPoint (حتى 40MB) — أو اسحب الملف وأفلته هنا.')));

  // No key, no problem: with no AI connected the quiz is built by the local generator (straight from the file's text, on this device).
  // The AI is an optional upgrade, never a gate. Only the server edition without any generator at all still has to say so.
  const rulesOK = () => !!state.caps?.rules_mode;
  const aiOff = () => state.caps?.claude_ok === false;
  const noEngine = () => state.caps?.llm === false && !rulesOK() && S.generator !== 'chatgpt_plan';
  const aiBox = h('div', {});
  const copyCard = () => h('div', { class: 'alert warn', id: 'need-copy' }, 'تعذّر إنشاء الكويز من هذا الحساب هنا.', state.caps?.need_copy_code ? h('span', { class: 'small muted', id: 'need-copy-code' }, ' (', h('bdi', { dir: 'ltr', translate: 'no' }, state.caps.need_copy_code), ')') : null);
  // CLAUDE'S PERMISSION FOR THIS PAGE (claude.ai asks it at the first request of a visit, and that request waits for the answer; a student who declined has every
  // request refused): said before the student starts - and the way back for one who declined, instead of a quiz that fails
  const permBox = h('div', {});
  function drawPerm() {
    const ps = state.caps?.claude_permission;
    if (ps === 'denied') fill(permBox, h('div', { class: 'alert warn', id: 'perm-denied' }, h('strong', {}, 'لم يُسمح لكويزي باستخدام Claude في هذه الصفحة، '), 'وبدونه لا تُكتب الأسئلة. ',
      h('button', { type: 'button', class: 'btn small primary', id: 'perm-allow', onclick: allowClaude }, 'السماح لـClaude')));
    else if (ps === 'prompt') fill(permBox, h('div', { class: 'alert info small', id: 'perm-prompt' }, 'أول مرة: سيطلب منك Claude الإذن باستخدامه في هذه الصفحة — اضغط «سماح» ليبدأ إنشاء الكويز.'));
    else permBox.replaceChildren();
  }
  async function allowClaude() {
    try { const r = await api('POST', '/api/claude/permission'); state.caps = { ...state.caps, claude_permission: r.state }; drawPerm();
      if (r.state === 'denied') toast('ما زال الإذن مرفوضًا: فعّل Claude من قائمة الأذونات (Permissions) لهذه الصفحة في claude.ai.', 'bad'); else toast('تم: يستطيع Claude الآن كتابة أسئلتك.', 'ok'); }
    catch (e) { toast(e.message, 'bad'); } }
  function drawAI() {
    if (noEngine()) fill(aiBox, h('div', { class: 'alert warn' }, h('strong', {}, 'التوليد غير مفعّل على هذا الخادم. '),
      state.caps?.chatgpt_connect_available ? ['اربط حساب ChatGPT المؤهل من ', h('a', { href: '#/account' }, 'حسابي'), ' ثم عُد لإنشاء الكويز.'] : 'يحتاج مفتاح خدمة الذكاء الاصطناعي (ANTHROPIC_API_KEY).'));
    else if (S.generator === 'chatgpt_plan') fill(aiBox, h('div', { class: 'alert info', id: 'chatgpt-ready-note' }, 'سيُنشأ هذا الكويز تلقائيًا من صفحات ملفك باستخدام حصة حساب ChatGPT المرتبط، ويخضع لفحص المصدر والمفتاح قبل الحفظ.'));
    else if (aiOff() && rulesOK()) fill(aiBox, h('div', { class: 'alert info', id: 'local-note' }, h('strong', {}, 'يُنشأ على جهازك فورًا. '),
      'من نص ملفك مباشرةً — مجانًا وبلا حدود.'));
    else if (aiOff() && !rulesOK() && state.caps?.need_copy) fill(aiBox, copyCard());      // a visitor of someone else's page: claude.ai gives them no Claude here - their own copy does
    else if (aiOff() && !rulesOK()) fill(aiBox, h('div', { class: 'alert warn', id: 'claude-needed-note' }, state.caps?.ai_missing || 'يحتاج إنشاء الكويز هنا إلى Claude: افتح الصفحة من claude.ai وأنت مسجّل الدخول.'));      // the Claude edition: Claude writes every question, or none
    else aiBox.replaceChildren();
    btn.disabled = noEngine() || (aiOff() && !rulesOK());
  }

  const form = h('form', { onsubmit: async (e) => {
    e.preventDefault(); err.replaceChildren();
    if (!chosen.size) { err.replaceChildren(h('div', { class: 'alert bad' }, 'ارفع ملفك أولًا بالزر أعلاه.')); return; }
    if (noEngine()) { drawAI(); aiBox.scrollIntoView({ block: 'center' }); return; }
    const sources = [...chosen].map(([document_id, pages]) => ({ document_id, pages: pages.trim() || null }));
    btn.disabled = true; btn.textContent = 'جارٍ البدء…';
    if (state.caps?.claude_permission === 'prompt') { const ps = await askClaude(); drawPerm();      // asked from this tap, before anything starts
      if (ps === 'denied') { btn.disabled = false; btn.textContent = 'إنشاء الكويز ←'; permBox.scrollIntoView({ block: 'center' }); return; } }
    let q = null;
    try {
      q = await api('POST', '/api/quizzes', { title: null, sources, settings: { ...S, ...(rulesOK() ? { generator: aiOff() ? 'rules' : S.generator } : {}), timer_minutes: S.timer_minutes || null } });
      await api('POST', `/api/quizzes/${q.id}/analyze`, { auto_generate: true });   // analysis -> plan -> generation, no confirmation step
      location.hash = `#/quiz/${q.id}`;
    } catch (ex) {
      if (q) { try { await api('DELETE', `/api/quizzes/${q.id}`); } catch (_) { /* nothing to clean */ } }   // never leave an empty draft behind
      if (ex.code === 'llm_not_configured') { state.caps = { ...state.caps, claude_ok: false }; drawAI(); }
      err.replaceChildren(errorBox(ex)); btn.disabled = false; btn.textContent = S.generator === 'chatgpt_plan' ? 'إنشاء عبر ChatGPT ←' : 'إنشاء الكويز ←';
    }
  } });
  const customCount = h('input', { type: 'number', min: 5, max: 100, dir: 'ltr', placeholder: 'عدد آخر', style: 'max-width:120px', oninput: (e) => { if (e.target.value) { S.count = +e.target.value; countBox.replaceWith((countBox = chipGroup('count', [10, 20, 30, 50, 75, 100]))); } } });
  let countBox = chipGroup('count', [10, 20, 30, 50, 75, 100]);
  const btn = h('button', { class: 'btn primary', type: 'submit', id: 'create-quiz' }, S.generator === 'chatgpt_plan' ? 'إنشاء عبر ChatGPT ←' : 'إنشاء الكويز ←');
  form.append(
    h('h1', {}, 'كويز جديد'),
    aiBox, permBox,
    srcCard,
    h('div', { class: 'card' }, h('h2', {}, 'الإعدادات'),
      h('div', { class: 'grid g2' },
        h('div', { class: 'field' }, h('label', {}, 'عدد الأسئلة المطلوب'), h('div', { class: 'row' }, countBox, customCount), h('div', { class: 'hint' }, 'هذا سقف مطلوب: إن لم يكفِ المحتوى لعدد صحيح وغير مكرر نُسلّمك العدد الممكن بدل الحشو، ونخبرك بذلك.')),
        h('div', { class: 'field' }, h('label', {}, 'الصعوبة'), chipGroup('difficulty', ['easy', 'medium', 'hard', 'mixed'], (v) => opts.difficulty[v])),
        h('div', { class: 'field' }, h('label', {}, 'لغة الأسئلة'), chipGroup('language', ['source', 'ar', 'en'], (v) => ({ source: 'لغة المصدر', ar: 'العربية', en: 'English' })[v])),
        // «نظرة المنسق» (Claude only): the questions on what the course coordinator most likely asks from this lecture, worded as the coordinator words the exam
        !aiOff() && !rulesOK() && h('div', { class: 'field', id: 'coord-field' }, h('label', {}, 'نظرة المنسق'), chipGroup('coordinator', [false, true], (v) => (v ? 'تشغيل' : 'إيقاف')),
          h('div', { class: 'hint' }, 'تُبنى الأسئلة على أكثر ما يُرجَّح أن يختاره منسق المقرر من هذه المحاضرة، وبصياغته.'))),
      !aiOff() && h('details', {}, h('summary', {}, 'خيارات إضافية'),
        h('div', { class: 'field', style: 'margin-top:.6rem' }, h('label', {}, 'مصدر المعلومات'), chipGroup('external_mode', ['source_only', 'supplement'], (v) => (v === 'source_only' ? 'المصدر فقط (الافتراضي)' : 'المصدر + معلومات خارجية موسومة'), () => ahead && ahead.look(0)))),
      h('p', { class: 'hint' }, 'تُختار أنواع الأسئلة تلقائيًا بحسب ما يدعمه ملفك فعلًا. وضع الحل (تدريب/اختبار) والمؤقت تختارهما عند بدء الحل.')),
    err, h('div', { class: 'row' }, btn, h('a', { class: 'btn', href: '#/files' }, 'إلغاء')));
  drawAI(); drawPerm();
  return form;
}

const STAGES = { elsewhere: 'يُنشأ هذا الكويز الآن في نافذة أخرى من كويزي: تابعه هناك (أبقِها مفتوحة)، وسيظهر هنا حين يجهز.', polishing: 'فحص الأسئلة وتحسين صياغتها', queued: 'في الانتظار', reading_source: 'قراءة المصدر', analyzing_lecture: 'فهم اللكتشر واستخراج أهدافه', planned: 'تجهيز الأسئلة', drafting: 'صياغة الأسئلة والتحقق منها', retrying: 'إكمال بقية الأسئلة والتحقق منها', finalizing: 'اعتماد النسخة النهائية', done: 'اكتمل' };

export async function quizPage(id) {
  const root = h('div', {});
  let timer = null, autoStarted = false, busy = false, misses = 0, shownPct = 0;      // shownPct: where the bar stood on the last screen (the new one moves on from there)      // misses: reads of this quiz that failed in a row - the page tries again, it never stops waiting
  const onDone = (ev) => { const d = ev.detail || {}; if (d.stage === 'quiz' && d.id === id && busy) { clearTimeout(timer); timer = null; draw().catch(() => {}); } };      // the job finished in this tab: redraw now
  window.addEventListener('qz-progress', onDone);
  // a phone that sleeps pauses the page - and the quiz is written inside the page: the screen is kept on while it is being made (Screen Wake Lock), released when it is done
  let wake = null; const keepAwake = async (on) => { try { if (on && !wake && navigator.wakeLock && document.visibilityState === 'visible') { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } else if (!on && wake) { await wake.release(); wake = null; } } catch (_) { wake = null; /* not supported or refused: the page still works */ } };
  const onVis = () => { if (document.visibilityState === 'visible' && busy) keepAwake(true); }; document.addEventListener('visibilitychange', onVis);
  onLeave(() => { clearTimeout(timer); window.removeEventListener('qz-progress', onDone); document.removeEventListener('visibilitychange', onVis); keepAwake(false); });
  // THE PAGE NEVER STOPS WATCHING A QUIZ BEING MADE: one read that failed (the device's storage was reconnecting, a passing error) used to end the checks for good,
  // and the progress bar stood still while the quiz went on - or had already finished. A failed read is tried again, a little later each time.
  const schedule = () => { clearTimeout(timer); timer = busy ? setTimeout(() => draw().catch(() => { if (busy) schedule(); }), misses ? Math.min(8000, 1500 * (misses + 1)) : 1500) : null; };
  async function draw() {
    let q;
    try { q = await api('GET', `/api/quizzes/${id}`); }
    catch (e) { if (!busy || e.status === 404) throw e; misses++;
      if (misses >= 3 && !root.querySelector('#poll-note')) root.append(h('p', { class: 'small muted', id: 'poll-note', role: 'status' }, 'نعيد قراءة حالة الكويز… أبقِ الصفحة مفتوحة.'));
      schedule(); return; }
    misses = 0;
    fill(root, h('div', { class: 'row between' }, h('div', {}, h('h1', { class: 'bidi' }, q.title), q.generator === 'test-generator' && h('span', { class: 'badge test' }, 'محتوى اختباري — مولّد تجريبي وليس مولّد الإنتاج')),
      h('div', { class: 'row' }, h('a', { class: 'btn small', href: '#/quizzes' }, 'كل الكويزات'), h('button', { class: 'btn small danger', onclick: async () => { if (await confirmDialog('حذف الكويز؟', 'ستُحذف أسئلته ومحاولاته.', 'حذف', true)) { await api('DELETE', `/api/quizzes/${id}`); location.hash = '#/quizzes'; } } }, 'حذف'))), view(q));
    busy = ['analyzing', 'generating'].includes(q.status); keepAwake(busy); schedule();
  }
  function view(q) {
    if (q.status === 'draft') return draftView(q);
    if (['analyzing', 'generating'].includes(q.status)) return progressView(q);
    if (q.status === 'planned') {
      // A plan nobody has to confirm: carry on to generation (the requested count is always delivered; only a source with nothing to ask from is reported).
      if (q.plan && q.plan.feasible_count > 0) { if (!autoStarted) { autoStarted = true; start('generate', { accept_reduced: true }); } return progressView({ ...q, progress: { stage: 'drafting', pct: Math.max(12, (q.progress && q.progress.pct) || 0) } }); }
      return failureView(q);
    }
    shownPct = 0;      // (a run tried again starts its bar from the beginning)
    if (q.status === 'ready') return readyView(q);
    return failureView(q);
  }
  async function start(what, body) {
    try { await api('POST', `/api/quizzes/${id}/${what}`, body || {}); await draw(); }
    catch (e) {
      if (e.code === 'llm_not_configured') { state.caps = { ...state.caps, claude_ok: false }; await draw(); return; }
      root.prepend(errorBox(e));
    }
  }
  const retry = (q) => (q.plan && q.plan.feasible_count > 0 ? start('generate', { accept_reduced: true }) : start('analyze', { auto_generate: true }));
  const noAI = () => state.caps?.claude_ok === false;
  const rulesOK = () => !!state.caps?.rules_mode;
  const isLocal = (q) => q.settings && q.settings.generator === 'rules';
  // "try again without the AI": switch this quiz to the local generator (it goes back to a draft) and run it
  async function useLocal() { try { await api('PATCH', `/api/quizzes/${id}`, { settings: { generator: 'rules' } }); await start('analyze', { auto_generate: true }); } catch (e) { root.prepend(errorBox(e)); } }

  function draftView(q) {
    return h('div', { class: 'card' }, h('h2', {}, 'لم يبدأ توليد هذا الكويز'),
      noAI() && !isLocal(q) ? h('div', { class: 'alert info' }, rulesOK() ? 'الذكاء الاصطناعي غير مربوط الآن، فيمكن إنشاء هذا الكويز محليًا بلا ذكاء اصطناعي (فوري ومجاني، أسئلته أبسط).' : (state.caps?.ai_missing || 'يحتاج إنشاء هذا الكويز إلى Claude: افتح الصفحة من claude.ai وأنت مسجّل الدخول.')) : h('p', { class: 'muted' }, 'اضغط ابدأ ليقرأ «كويزي» الملف ويبني الأسئلة ويتحقق منها.'),
      noAI() && !isLocal(q) && state.caps?.byok ? h('details', { class: 'card' }, h('summary', {}, 'أو اربط ذكاءً اصطناعيًا (اختياري)'), aiConnectCard(() => draw())) : null,
      h('div', { class: 'row' }, noAI() && !isLocal(q) ? (rulesOK() ? h('button', { class: 'btn primary', id: 'start-local', onclick: useLocal }, 'أنشئه الآن بلا ذكاء اصطناعي') : null) : h('button', { class: 'btn primary', onclick: () => start('analyze', { auto_generate: true }) }, 'ابدأ التوليد'), h('a', { class: 'btn', href: '#/new' }, 'كويز جديد')));
  }
  // THE BAR MOVES ON FROM WHERE IT STOOD (the screen is drawn again every 1.5 s: a new bar used to appear at its new width - a jump, or nothing to see), never back,
  // its stripes running while the quiz is being made
  function liveBar(pct) { const to = Math.max(shownPct, Math.min(100, pct || 0)); const fillEl = h('div', { style: `width:${shownPct}%` });
    requestAnimationFrame(() => requestAnimationFrame(() => { fillEl.style.width = to + '%'; })); shownPct = to;
    return h('div', { class: 'progress live', id: 'quiz-progress', role: 'progressbar', 'aria-valuenow': to, 'aria-valuemin': 0, 'aria-valuemax': 100 }, fillEl); }
  function progressView(q) {
    const browserRun = !!state.caps?.edition;      // browser editions run the job inside this page; the server edition keeps going on its own
    return h('div', { class: 'card' }, h('h2', {}, q.status === 'analyzing' ? 'جارٍ فهم اللكتشر…' : 'جارٍ توليد الأسئلة والتحقق منها…'),
      liveBar(q.progress.pct),
      h('p', { class: 'muted', id: 'stage' }, STAGES[q.progress.stage] || q.progress.stage || ''),
      q.progress.resumed ? h('div', { class: 'alert info small', id: 'resumed-note', role: 'status' }, 'تابعنا إنشاء هذا الكويز من حيث توقف، والأسئلة التي كُتبت قبل ذلك محفوظة.') : null,
      liveBox(q),
      progressNote(q.progress),
      h('p', { class: 'small muted', id: 'bg-note' }, browserRun ? 'تستغرق عادةً من دقيقة إلى بضع دقائق. يمكنك التنقل في كويزي أثناءها (ملفاتك، كويزاتك، البطاقات) وسنخبرك حين يجهز. وإن أُغلقت الصفحة أو أعاد الجوال تحميلها، نكمل من حيث توقفنا حين تفتحها.' : 'يمكنك مغادرة الصفحة؛ المعالجة تستمر على الخادم وستجدها في «كويزاتي».'));
  }
  // START SOLVING WHILE THE REST IS WRITTEN (Claude): the questions accepted so far are ready to solve; the next ones join the attempt as they come. An attempt
  // already open on this quiz is continued, never started twice.
  let liveAtt, liveAsked = false;
  function liveBox(q) { const L = q.live; if (!L) return null;
    if (!liveAsked) { liveAsked = true; api('GET', `/api/attempts?quiz_id=${q.id}`).then((l) => { liveAtt = l.find((a) => a.status !== 'submitted' && !a.sim) || null; if (liveAtt) draw().catch(() => {}); }).catch(() => { liveAsked = false; }); }
    return h('div', { class: 'alert ok', id: 'live-box', role: 'status' }, h('strong', {}, `جاهز الآن ${num(L.ready)} من ${num(L.expected)} سؤالًا. `),
      liveAtt ? h('a', { class: 'btn small primary', id: 'live-resume', href: `#/attempt/${liveAtt.id}`, style: 'margin-inline-start:.5rem' }, 'تابع محاولتك')
        : L.can_start ? [h('span', {}, 'ابدأ بها الآن، والباقي ينضم إليك وأنت تحل. '), h('button', { class: 'btn small primary', id: 'live-start', onclick: () => liveDialog(q) }, 'ابدأ الحل الآن')]
        : h('span', {}, `يظهر زر البدء حين يجهز ${num(L.min)} أسئلة.`)); }
  function liveDialog(q) { const st = q.settings; const o = { mode: st.mode || 'practice', shuffle: st.shuffle_options !== false };
    modal((close) => h('div', { id: 'live-dialog' }, h('h2', {}, 'ابدأ الحل الآن'),
      h('p', { class: 'small muted' }, 'تحل الأسئلة الجاهزة بترتيب كتابتها، وتنضم الأسئلة الجديدة إلى آخر القائمة تلقائيًا حتى يكتمل العدد.'),
      h('div', { class: 'field' }, h('label', {}, 'الوضع'), h('div', { class: 'chips' }, ['practice', 'exam'].map((m) => h('button', { type: 'button', class: 'chip-btn', id: 'live-mode-' + m, 'aria-pressed': String(o.mode === m), onclick: (e) => { o.mode = m; [...e.target.parentNode.children].forEach((c) => c.setAttribute('aria-pressed', String(c === e.target))); } }, m === 'practice' ? 'تدريب' : 'اختبار')))),
      h('label', { class: 'row', style: 'cursor:pointer' }, h('input', { type: 'checkbox', checked: o.shuffle, style: 'width:20px;height:20px', onchange: (e) => { o.shuffle = e.target.checked; } }), 'ترتيب الخيارات عشوائيًا'),
      h('div', { class: 'alert info' }, q.scoring.text),
      h('div', { class: 'row' }, h('button', { class: 'btn primary', id: 'live-go', onclick: async (e) => { const b = e.currentTarget; b.disabled = true; try { const a = await api('POST', `/api/quizzes/${q.id}/attempts`, { mode: o.mode, shuffle_options: o.shuffle }); close(); location.hash = `#/attempt/${a.id}`; } catch (ex) { b.disabled = false; toast(ex.message, 'bad'); } } }, 'ابدأ'), h('button', { class: 'btn', onclick: close }, 'إلغاء'))));
  }
  // what the student is told while the quiz is being made, besides the step: Claude waits for their permission, the connection is gone, Claude asked for a short wait,
  // or a long step (nothing new for a while is not a page that hangs)
  function progressNote(pg) {
    const n = pg.note || {};
    if (n.kind === 'consent') return n.sure === false ? h('div', { class: 'alert info', id: 'consent-note', role: 'status' }, 'إن ظهرت لك نافذة من Claude تطلب الإذن فاضغط «سماح» ليبدأ إنشاء الكويز؛ وإلا فـClaude ما زال يجهّز أسئلتك.')
      : h('div', { class: 'alert warn', id: 'consent-note', role: 'status' }, h('strong', {}, 'Claude ينتظر إذنك: '), 'اضغط «سماح» في نافذة Claude التي تطلب الإذن (قد تكون أسفل الشاشة أو فوق الصفحة)، فيبدأ إنشاء الكويز فورًا.');
    if (n.kind === 'offline') return h('div', { class: 'alert warn', id: 'offline-note', role: 'status' }, 'انقطع اتصالك بالإنترنت. نكمل تلقائيًا فور عودته؛ أبقِ هذه الصفحة مفتوحة.');
    if (n.kind === 'busy') return h('div', { class: 'alert info small', id: 'wait-note' }, rulesOK() ? `Claude مزدحم الآن فطلب الانتظار قليلًا؛ نعيد المحاولة خلال ${num(n.seconds)} ثانية. إن كانت حصتك قد نفدت فسنخبرك ونكمل الكويز من نص محاضرتك.` : `Claude مزدحم الآن فطلب الانتظار قليلًا؛ نعيد المحاولة خلال ${num(n.seconds)} ثانية. إن كانت حصتك قد نفدت فسنخبرك فورًا.`);
    if ((pg.idle_s || 0) >= 45) return h('div', { class: 'alert info small', id: 'idle-note', role: 'status' }, 'ما زال Claude يكتب أسئلتك ويفحصها، والمحاضرات الطويلة تأخذ وقتًا أطول. أبقِ الصفحة مفتوحة، وستظهر الأسئلة حين تجهز.');
    return null;
  }
  async function allowClaude(q) {
    try { const r = await api('POST', '/api/claude/permission'); if (r.state === 'denied') { toast('ما زال الإذن مرفوضًا: فعّل Claude من قائمة الأذونات (Permissions) لهذه الصفحة في claude.ai.', 'bad'); return; } retry(q); }
    catch (e) { toast(e.message, 'bad'); } }
  // THE RUN'S REPORT (numbers and codes only, no lecture text): the page owner's tool to see where a quiz spent its time - saved through claude.ai (`downloads`),
  // else an ordinary download; the students never see it (the student view shows no timing)
  function diagnosticsButton(q) { if (!(state.caps?.dev || state.caps?.sim)) return null;
    return h('button', { class: 'btn small', id: 'export-diagnostics', onclick: async () => { try {
      const data = await api('GET', '/api/quizzes/' + q.id + '/diagnostics'); const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }); const filename = 'quizzy-run-' + String(q.id).slice(0, 8) + '.json';
      let downloads = null; try { downloads = window.claude && window.claude.use ? await window.claude.use('downloads') : null; } catch (_) { downloads = null; }
      if (downloads) { await downloads.save({ filename, data: blob }); toast('تم حفظ تقرير الأداء.'); return; }
      const href = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = href; a.download = filename; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(href), 2000);
    } catch (e) { toast(e.message, 'bad'); } } }, 'تنزيل تقرير الأداء'); }
  // FOR THE OWNER ONLY: each quiz's full report (time, requests, drafts, why each was refused, what was repaired) and a button that sends the quiz to Claude. The
  // Claude session watching this page reads the quiz from this page's own store (data/users/me/quiz_<id>: settings, analysis, questions, the refused drafts and why,
  // every request's time), checks it from the reading to the last question, repairs and develops the engine, tests, publishes to the owner's link and answers in the
  // comment thread on the button. Nothing is sent without the owner's press; students never see any of it.
  // A QUIZ MADE IN SEVERAL RUNS (the first cut by the time ceiling, then it goes on by itself, or «أكمل الأسئلة الناقصة»): each run's clock starts again, so its own
  // time alone said «204 s» for a quiz the owner waited a quarter of an hour for - the whole is every run added up
  const runsOf = (q) => { const r = q.report || {}, tm = r.timing || q.timing || {}, hist = ((r.run_diagnostics || {}).history || []).filter((x) => x && x.total_ms != null);
    return { n: hist.length + 1, total: hist.reduce((a, x) => a + x.total_ms, 0) + (tm.total_ms || 0), hist }; };
  const reviewText = (q) => { const r = q.report || {}, s = r.stats || {}, tm = r.timing || {}, R = runsOf(q);
    return ['راجع هذا الكويز من أوله لآخره، وأصلح وطوّر دون أن تسألني.', `الكويز: «${String(q.title || '').slice(0, 80)}» - المعرّف ${q.id}`,
      `بياناته في قاعدة هذا الرابط: data/users/me/quiz_${q.id} (الإعدادات، التحليل والأقسام، الأسئلة)، وتشخيص كل جولة في data/users/me/diag_${q.id} (نسخة الكود، كل طلب ووقته وانتظاره، أخطاء Claude والصفحة، المسودات المرفوضة كاملة ومع أي سؤال تعارضت)، وصفحات الملف في page_ و doc_.`,
      `أرقام سريعة: ${r.delivered ?? '?'} من ${r.requested ?? '?'} سؤالًا، الوقت الكلي ${Math.round(R.total / 1000)} ث في ${R.n} جولة (الأخيرة ${Math.round((tm.total_ms || 0) / 1000)} ث، ${s.drafted ?? '?'} مسودة، ${tm.calls ?? '?'} طلبًا)، الحالة ${q.status}.`,
      'المطلوب: افحص القراءة والأقسام، الأسئلة والمفاتيح والخيارات والشرح، ما رُفض ولماذا، والسرعة؛ أصلح ما تجده في المحرك واختبره، ثم انشر على الرابطين (رابطك ورابط الطلاب)، ورد هنا بملخص قصير.'].join('\n'); };
  function ownerReview(q) { if (!(state.caps?.dev || state.caps?.sim)) return null; const r = q.report || {}, s = r.stats || {}, tm = r.timing || q.timing || {}, R = runsOf(q);
    const sec = (ms) => (ms == null ? '-' : `${num(Math.round(ms / 1000))} ث`), n = (v) => (v == null ? '-' : num(v));
    const rows = [['المطلوب / المسلَّم', `${n(r.requested)} / ${n(r.delivered)}`], ['الوقت الكلي (من أول ضغطة)', sec(R.total)], ['الجولات', R.n > 1 ? `${num(R.n)}: ` + R.hist.map((x) => `${num(x.delivered)} في ${sec(x.total_ms)}`).concat(`${n(r.delivered)} في ${sec(tm.total_ms)}`).join(' ← ') : '1'], ['فهم اللكتشر', sec(tm.analysis_ms)], ['كتابة الأسئلة وفحصها (آخر جولة)', sec(tm.generation_ms)],
      ['نظرة المنسق', q.settings && q.settings.coordinator ? 'تشغيل' : 'إيقاف'], ['طلبات Claude', n(tm.calls)], ['المسودات', n(s.drafted)], ['رفضها الفحص الثابت', n(s.rejected_validation || 0)], ['رفضها المدقق', n(s.rejected_verifier || 0)], ['تكرار / كشف إجابة', `${n(s.rejected_duplicate || 0)} / ${n(s.rejected_leak || 0)}`],
      ['رفض Claude كتابتها', n(s.unwritable || 0)], ['أُصلحت خياراتها', n(s.options_rewritten || 0)], ['أُصلح اقتباسها', n(s.evidence_fixed || 0)], ['خُففت قاعدة كشف الإجابة', s.giveaway_eased ? 'نعم (اللكتشر أصغر من العدد)' : 'لا'], ['أسئلة عليها ملاحظة', n(r.flagged || 0)]];
    const rej = Object.entries(s).filter(([k, v]) => /^rej_/.test(k) && v > 0).sort((a, b) => b[1] - a[1]);
    const drops = (r.dropped || []).filter((d) => d.final && !d.replaced);
    const status = h('div', { class: 'small muted', id: 'review-status' });
    const btn = h('button', { class: 'btn small primary', id: 'send-review', onclick: async () => { btn.disabled = true; status.textContent = 'يُرسل…';
      try { const c = window.claude && window.claude.use ? await window.claude.use('comments') : null; if (!c) throw Object.assign(new Error(''), { code: 'off' });
        const can = await c.canSendToClaude().catch(() => 'off'); if (can !== 'available') throw Object.assign(new Error(''), { code: can });
        await c.sendToClaude({ anchor: await c.anchorFor(btn), text: reviewText(q) }); status.textContent = 'أُرسل. يراجعه Claude الآن ويرد في خيط التعليق على هذا الزر.'; }
      catch (e) { btn.disabled = false; const code = e && e.code;
        status.textContent = code === 'no_session' ? 'لا توجد جلسة Claude متصلة بهذه الصفحة الآن.' : code === 'consent_required' ? 'لم يُرسل: اسمح لكويزي بالتعليق باسمك ثم اضغط مرة أخرى.'
          : code === 'rate_limited' ? 'أُرسل طلب قبل قليل؛ انتظر قليلًا ثم أعد.' : ['off', 'writers_only', 'forbidden', 'not_granted', 'capability_disabled', 'capability_removed'].includes(code) ? 'الإرسال إلى Claude غير متاح في هذه النسخة.'
          : 'تعذّر الإرسال: ' + ((e && e.message) || code || ''); } } }, 'أرسل لـ Claude: راجع وأصلح وطوّر');
    return h('details', { class: 'card', id: 'owner-review' }, h('summary', {}, 'التقرير المفصّل (لك فقط)'),
      h('table', { class: 'small' }, h('tbody', {}, rows.map(([k, v]) => h('tr', {}, h('th', {}, k), h('td', {}, v))))),
      rej.length ? h('p', { class: 'small' }, 'أسباب الرفض: ', h('bdi', { dir: 'ltr' }, rej.map(([k, v]) => `${k.slice(4)} ×${v}`).join(' · '))) : null,
      drops.length ? h('details', {}, h('summary', {}, `خانات لم يُكتب لها سؤال (${num(drops.length)})`), h('ul', { class: 'small' }, drops.slice(0, 60).map((d) => h('li', {}, h('bdi', { dir: 'auto' }, `#${d.slot} ${d.qtype || ''}: ${String((d.reasons || [])[0] || '').slice(0, 160)}`))))) : null,
      h('div', { class: 'row' }, btn, q.diagnostics_available || r.run_diagnostics ? diagnosticsButton(q) : null), status); }
  function failureView(q) {
    const msg = q.error || (q.plan && !q.plan.feasible_count ? 'المحتوى في هذا النطاق لا يكفي لأي سؤال موثّق بالمصدر.' : 'سبب غير معروف');
    const tips = (q.plan && q.plan.shortfall && q.plan.shortfall.suggestions) || [];
    const src = q.settings && q.settings.sources && q.settings.sources[0];
    return h('div', {}, ownerReview(q) || (q.diagnostics_available ? diagnosticsButton(q) : null), h('div', { class: 'alert ' + (q.status === 'insufficient' || q.status === 'planned' ? 'warn' : 'bad') }, h('strong', {}, q.status === 'insufficient' || q.status === 'planned' ? 'المصدر لا يكفي: ' : 'فشلت المعالجة: '), msg),
      tips.length ? h('div', { class: 'alert info' }, tips.join(' ')) : null,
      h('div', { class: 'card' }, h('h3', {}, 'ماذا تفعل الآن؟'), h('ul', {},
        q.error_code === 'not_granted' ? h('li', {}, 'اسمح لكويزي باستخدام Claude ثم يبدأ الكويز من جديد. ', h('button', { class: 'btn small primary', id: 'perm-allow', onclick: () => allowClaude(q) }, 'السماح لـClaude')) : null,
        h('li', {}, 'أعد المحاولة — قد يكون السبب مؤقتًا (ازدحام أو حدّ استخدام عند مزوّد الذكاء الاصطناعي). ', h('button', { class: 'btn small primary', id: 'retry', disabled: noAI() && !isLocal(q), onclick: () => retry(q) }, 'إعادة المحاولة')),
        !isLocal(q) && rulesOK() ? h('li', {}, 'أو أنشئه الآن بلا ذكاء اصطناعي: فوري ومجاني بلا حدود، وأسئلته أبسط (تعريفات وإكمال فراغات وأسباب وأرقام وقوائم). ', h('button', { class: 'btn small', id: 'use-local', onclick: useLocal }, 'أنشئه بلا ذكاء اصطناعي')) : null,
        isLocal(q) && state.caps?.byok && noAI() ? h('li', {}, 'لأسئلة تفهم الشرائح مهما كانت صياغتها اربط ذكاءً اصطناعيًا مجانيًا. ', h('a', { class: 'btn small', href: '#/settings' }, 'ربط الذكاء الاصطناعي')) : null,
        h('li', {}, 'وسّع نطاق الصفحات أو أضف ملفًا آخر. ', h('a', { class: 'btn small', href: src ? `#/new?doc=${src.document_id}` : '#/new' }, 'تعديل الطلب')),
        h('li', {}, 'تأكد أن الملف يحوي نصًا حقيقيًا (لا صور ممسوحة): افتح الملف من «ملفاتي» وراجع نص الصفحات.'))));
  }
  function readyView(q) {
    const st = q.settings, r = q.report;
    const dl = h('a', { class: 'btn', href: `/api/quizzes/${q.id}/pdf?answer_key=true`, download: '' }, '⬇ PDF مع مفتاح الإجابة');
    const tips = (r.shortfall && r.shortfall.suggestions) || [];
    // an unfinished attempt comes first: a student who left half-way should not start over by mistake
    const startBtn = h('button', { class: 'btn primary', id: 'start-solve', onclick: () => startDialog(q) }, 'ابدأ الحل'), resume = h('span', { style: 'display:contents' });
    // المحاكي at once (the author's only): the exam on the exam app's screen, timed like an exam (the quiz's own time, else about a minute and a half a question)
    let simOpen = null;      // an unfinished attempt of المحاكي: continued from this button (never from «تابع محاولتك», which is the site's own design)
    const simBtn = state.caps?.sim ? h('button', { class: 'btn', id: 'sim-start', onclick: async (e) => { if (simOpen) { location.hash = `#/sim/${simOpen.id}`; return; } const b = e.currentTarget; b.disabled = true;
      try { const n = r.delivered || 10; const a = await api('POST', `/api/quizzes/${q.id}/attempts`, { mode: 'exam', sim: true, timer_minutes: st.timer_minutes || Math.max(5, Math.round(n * 1.5)), shuffle_options: true });
        location.hash = a.sim ? `#/sim/${a.id}` : `#/attempt/${a.id}`; } catch (ex) { b.disabled = false; toast(ex.message, 'bad'); } } }, 'ابدأ المحاكي') : null;
    async function completeQuiz(e) { const b = e.currentTarget; b.disabled = true; b.textContent = 'جارٍ البدء…';
      try { await api('POST', `/api/quizzes/${q.id}/complete`); await draw(); }
      catch (ex) { b.disabled = false; b.textContent = `أكمل الأسئلة الناقصة (${num(r.requested - r.delivered)})`; toast(ex.message || 'تعذّر الإكمال الآن.', 'bad'); } }
    const onUnfinished = (a) => { fill(resume, h('a', { class: 'btn primary', id: 'resume-attempt', href: `#/attempt/${a.id}` }, `تابع محاولتك (${num(a.answered)}/${num(a.total)})`)); startBtn.className = 'btn'; startBtn.textContent = 'ابدأ الحل من جديد'; };
    return h('div', {},
      h('div', { class: 'card' }, h('h2', {}, 'جاهز للحل'), q.unsaved && h('div', { class: 'alert warn', id: 'unsaved-note' }, h('strong', {}, 'لم يُحفظ هذا الكويز على جهازك بعد. '), 'يمكنك حله الآن، ونحاول حفظه مجددًا تلقائيًا. ', q.unsaved),
        r.last_completion_failed && h('div',{class:'alert warn'},'تعذرت محاولة الإكمال. أسئلتك الحالية ومحاولاتك محفوظة.'),
        r.shortfall && !r.shortfall.quota && !r.quota && h('div', { class: 'alert warn', id: 'shortfall-note' }, `اعتمد كويزي ${arQ(r.delivered)} من ${num(r.requested)} المطلوبة. ${r.shortfall.reason || ''} `, tips.join(' '),
          r.can_complete && r.delivered < r.requested ? h('button', { class: 'btn small primary', id: 'complete-quiz', style: 'margin-inline-start:.5rem', onclick: completeQuiz }, `أكمل الأسئلة الناقصة (${num(r.requested - r.delivered)})`) : null),      // (cut short by the quota: said once, below, with the way to finish it)
        (q.fallback?.code === 'quota' || r.quota) ? h('div', { class: 'alert warn', id: 'quota-note' }, h('strong', {}, 'نفدت حصة Claude في حسابك الآن. '),
          q.fallback ? 'لذلك أُنشئ هذا الكويز كاملًا من نص محاضرتك محليًا (أسئلة أبسط). ' : (r.timing?.local_filled || r.local_filled) ? `كتب Claude جزءًا من الأسئلة، وأُكمل الباقي (${num(r.timing?.local_filled || r.local_filled || 0)}) من نص محاضرتك محليًا. ` : `هذا الكويز فيه ${num(r.delivered)} سؤالًا كتبها Claude وفحصها قبل نفاد الحصة. `,
          r.can_complete && r.delivered < r.requested ? ['تتجدد حصتك بعد مدة؛ حينها أكمل هذا الكويز نفسه، وتبقى أسئلته الحالية ومحاولاتك كما هي. ', h('button', { class: 'btn small primary', id: 'complete-quiz', onclick: completeQuiz }, `أكمل الأسئلة الناقصة (${num(r.requested - r.delivered)})`)]
            : 'تتجدد حصتك بعد مدة؛ أنشئ كويزًا جديدًا حينها ليكتب Claude أسئلته كاملة.')
          : q.fallback && h('div', { class: 'alert warn', id: 'fallback-note' }, 'تعذّر الاتصال بالذكاء الاصطناعي الآن، فأُنشئ هذا الكويز محليًا بدلًا منه. يمكنك إنشاء كويز جديد لاحقًا بالذكاء الاصطناعي. ', state.caps?.operator ? h('span', { class: 'small muted', dir: 'ltr' }, q.fallback.reason) : null),
        isLocal(q) && h('div', { class: 'alert info', id: 'local-ready-note' }, 'وُلّد هذا الكويز على جهازك من نص ملفك مباشرة، وكل سؤال معه الاقتباس الذي بُني عليه.'),
        h('p', { class: 'muted' }, q.scoring.text),
        // THE COVERAGE LINE: measured on the lecture's own sections (or, without headings, the analysis's parts) by the pages the questions quote; the parts not asked
        // are listed on demand, each name in its own direction - and no reason is guessed for them
        (() => { const c = r.section_coverage; if (!c || !(c.total > 1)) return null; const miss = (c.missing || []).filter(Boolean);
          const line = c.covered >= c.total ? `يغطي الكويز أقسام المحاضرة كلها (${num(c.total)} من ${num(c.total)}).`
            : r.quota && r.can_complete && r.delivered < r.requested ? `يغطي الكويز ${arSec(c.covered)} من ${num(c.total)} في المحاضرة حتى الآن؛ إكمال الأسئلة الناقصة يغطي الباقي.`
            : r.delivered < c.total ? `يغطي الكويز ${arSec(c.covered)} من ${num(c.total)} في المحاضرة${c.spread ? '، موزّعة عليها من أولها لآخرها' : ''}. لتغطيتها كلها أنشئ كويزًا من ${arQ(c.total)} أو أكثر.`
            : `يغطي الكويز ${arSec(c.covered)} من ${num(c.total)} في المحاضرة.`;
          return h('div', { class: 'small muted', id: 'coverage-note' }, line, c.covered < c.total && miss.length ? h('details', { id: 'coverage-missing' }, h('summary', {}, 'الأقسام التي لم يُسأل عنها'), h('ul', {}, miss.map((n) => h('li', {}, h('bdi', { dir: 'auto' }, n))))) : null); })(),
        ownerReview(q) || (r.run_diagnostics ? diagnosticsButton(q) : null),
        h('div', { class: 'row' }, resume, startBtn, simBtn, dl,
          h('a', { class: 'btn', href: `/api/quizzes/${q.id}/pdf?answer_key=false`, download: '' }, '⬇ PDF بدون مفتاح'),
          h('a', { class: 'btn', href: `#/cards?doc=${st.sources[0].document_id}` }, 'بطاقات المراجعة'), h('button', { class: 'btn', onclick: () => bank(q) }, 'بنك الأسئلة'),
          state.caps?.sim && h('button', { class: 'btn', id: 'sim-export', onclick: () => simExport(q) }, 'انشر المحاكي للطلاب'))),
      attemptsCard(q.id, onUnfinished, (a) => { simOpen = a; if (simBtn) simBtn.textContent = `تابع المحاكي (${num(a.answered)}/${num(a.total)})`; }));
  }
  function attemptsCard(qid, onUnfinished, onSimOpen) {
    const box = h('div', { class: 'card' }, h('h2', {}, 'محاولاتك السابقة'), spinner());
    api('GET', `/api/attempts?quiz_id=${qid}`).then((list) => {
      const open = list.find((a) => a.status !== 'submitted' && !a.sim); if (open && onUnfinished) onUnfinished(open);      // (the site's own design only)
      const simOpen = list.find((a) => a.status !== 'submitted' && a.sim); if (simOpen && onSimOpen) onSimOpen(simOpen);
      box.replaceChildren(h('h2', {}, 'محاولاتك السابقة'), list.length ? h('div', { class: 'tablewrap' }, h('table', {}, h('tbody', {}, list.map((a) => h('tr', {}, h('td', {}, fmtDate(a.updated_at)), h('td', {}, a.sim ? 'المحاكي' : a.mode === 'exam' ? 'اختبار' : 'تدريب'),
        h('td', {}, a.status === 'submitted' ? `${num(a.score)} / ${num(a.max_score)} (${pct(a.score, a.max_score)})` : `غير مكتملة — ${num(a.answered)}/${num(a.total)}`),
        h('td', {}, h('a', { class: 'btn small', href: a.sim ? (a.status === 'submitted' ? `#/sim/${a.id}/result` : `#/sim/${a.id}`) : a.status === 'submitted' ? `#/attempt/${a.id}/result` : `#/attempt/${a.id}` }, a.status === 'submitted' ? 'المراجعة' : 'متابعة'))))))) : h('p', { class: 'muted' }, 'لا توجد محاولات بعد.'));
    });
    return box;
  }
  function startDialog(q) {
    const st = q.settings; const o = { mode: st.mode, timer: st.timer_minutes || '', shuffle: st.shuffle_options, shuffleQ: false };
    modal((close) => h('div', {}, h('h2', {}, 'بدء المحاولة'),
      h('div', { class: 'field' }, h('label', {}, 'الوضع'), h('div', { class: 'chips' }, ['practice', 'exam', ...(state.caps?.sim ? ['sim'] : [])].map((m) => h('button', { type: 'button', class: 'chip-btn', id: 'mode-' + m, 'aria-pressed': String(o.mode === m), onclick: (e) => { o.mode = m; [...e.target.parentNode.children].forEach((c) => c.setAttribute('aria-pressed', String(c === e.target))); } }, m === 'practice' ? 'تدريب' : m === 'exam' ? 'اختبار' : 'المحاكي')))),
      state.caps?.sim && h('p', { class: 'small muted' }, 'المحاكي: الاختبار بشكل تطبيق الاختبارات (سؤال بكل شاشة، Flag وSkip وSummary)، والنتيجة بشكل Exam Result. لك أنت فقط.'),
      h('div', { class: 'field' }, h('label', {}, 'مؤقت (دقائق، اختياري)'), h('input', { type: 'number', min: 1, value: o.timer, dir: 'ltr', oninput: (e) => { o.timer = e.target.value; } })),
      h('label', { class: 'row', style: 'cursor:pointer' }, h('input', { type: 'checkbox', checked: o.shuffle, style: 'width:20px;height:20px', onchange: (e) => { o.shuffle = e.target.checked; } }), 'ترتيب الخيارات عشوائيًا'),
      h('label', { class: 'row', style: 'cursor:pointer' }, h('input', { type: 'checkbox', style: 'width:20px;height:20px', onchange: (e) => { o.shuffleQ = e.target.checked; } }), 'ترتيب الأسئلة عشوائيًا'),
      h('div', { class: 'alert info' }, q.scoring.text), h('p', { class: 'small muted' }, `في التدريب يظهر التفسير بعد كل إجابة وتُقفل. في الاختبار لا يظهر شيء حتى التسليم، ${state.caps?.edition ? 'وحين ينتهي المؤقت تُسلَّم المحاولة تلقائيًا.' : 'والمؤقت يُطبَّق على الخادم.'}`),
      h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: async () => { try { const sim = o.mode === 'sim'; const a = await api('POST', `/api/quizzes/${q.id}/attempts`, { mode: sim ? 'exam' : o.mode, sim, timer_minutes: o.timer ? +o.timer : null, shuffle_options: o.shuffle, shuffle_questions: o.shuffleQ }); close(); location.hash = a.sim ? `#/sim/${a.id}` : `#/attempt/${a.id}`; } catch (e) { toast(e.message, 'bad'); } } }, 'ابدأ'), h('button', { class: 'btn', onclick: close }, 'إلغاء'))));
  }
  // «انشر المحاكي للطلاب» (an extra for the author): the quiz with its key goes into ONE LINK that any phone, tablet or computer opens with no Claude and no
  // account - the page behind it (share/sim/) is the same for every exam; the exam itself is in the link's #part, never stored anywhere. A file is offered
  // too, for a computer. The key is in the link, not readable at a glance - a practice exam, not a secured one.
  function simExport(q) {
    const st = q.settings; const remember = (() => { try { return JSON.parse(localStorage.getItem('qz_sim_export') || '{}'); } catch (_) { return {}; } })();
    const n = q.report?.delivered || 0; const o = { title: q.title, course: remember.course || '', minutes: st.timer_minutes || remember.minutes || '', marks: remember.marks || '', shuffleQ: remember.shuffleQ !== false, shuffleO: remember.shuffleO !== false, review: remember.review !== false };
    const status = h('div', { 'aria-live': 'polite' });
    const field = (label, input) => h('div', { class: 'field' }, h('label', {}, label), input);
    const box = (k, label) => h('label', { class: 'row', style: 'cursor:pointer' }, h('input', { type: 'checkbox', checked: o[k], style: 'width:20px;height:20px', onchange: (e) => { o[k] = e.target.checked; } }), label);
    const keep = () => { try { localStorage.setItem('qz_sim_export', JSON.stringify({ course: o.course, minutes: o.minutes, marks: o.marks, shuffleQ: o.shuffleQ, shuffleO: o.shuffleO, review: o.review })); } catch (_) { /* not remembered */ } };
    const run = async (e, how) => { const b = e.currentTarget; b.disabled = true; fill(status, spinner(how === 'file' ? 'يجهّز الملف…' : 'يجهّز الرابط…')); keep();
      try { const data = await simData(q, o); fill(status, how === 'file' ? await simFile(data) : await simLink(data)); }
      catch (ex) { fill(status, h('div', { class: 'alert bad' }, ex.message || 'تعذّر التجهيز.')); } finally { b.disabled = false; } };
    modal((close) => h('div', { id: 'sim-export-dlg' }, h('h2', {}, 'انشر المحاكي للطلاب'),
      h('p', { class: 'muted small' }, 'يصير الاختبار رابطًا واحدًا بشكل تطبيق الاختبارات. يفتحه الطالب من الآيفون أو الآيباد أو الأندرويد أو الكمبيوتر، بدون Claude وبدون حساب، ونتيجته تبقى على جهازه.'),
      field('اسم الاختبار', h('input', { id: 'sim-title', value: o.title, dir: 'auto', oninput: (e) => { o.title = e.target.value; } })),
      field('المقرر (Course)', h('input', { id: 'sim-course', value: o.course, dir: 'auto', placeholder: 'Fundamentals of Nursing Practice', oninput: (e) => { o.course = e.target.value; } })),
      h('div', { class: 'row' }, field('المدة بالدقائق (فارغ = بلا وقت)', h('input', { id: 'sim-minutes', type: 'number', min: 1, dir: 'ltr', value: o.minutes, oninput: (e) => { o.minutes = e.target.value; } })),
        field(`الدرجة الكلية (فارغ = ${num(n || 0)})`, h('input', { id: 'sim-marks', type: 'number', min: 1, step: 'any', dir: 'ltr', value: o.marks, oninput: (e) => { o.marks = e.target.value; } }))),
      box('shuffleQ', 'ترتيب الأسئلة عشوائيًا لكل طالب'), box('shuffleO', 'ترتيب الخيارات عشوائيًا'), box('review', 'يرى الطالب الإجابات الصحيحة والتفسير بعد الانتهاء'),
      status,
      h('div', { class: 'row' }, h('button', { class: 'btn primary', id: 'sim-make', onclick: (e) => run(e, 'link') }, 'أنشئ رابط المحاكي'),
        h('button', { class: 'btn', id: 'sim-file', onclick: (e) => run(e, 'file') }, 'نزّل كملف (للكمبيوتر)'), h('button', { class: 'btn', onclick: close }, 'إغلاق'))));
  }
  async function simData(q, o) {
    const qs = await api('GET', `/api/quizzes/${q.id}/questions`); if (!qs.length) throw new Error('لا توجد أسئلة في هذا الكويز.');
    const title = (o.title || q.title || 'Exam').trim().slice(0, 140);
    return { v: 1, id: `${q.id}-${Date.now().toString(36)}`, title, course: (o.course || '').trim().slice(0, 140), minutes: +o.minutes > 0 ? Math.round(+o.minutes) : null, marks: +o.marks > 0 ? +o.marks : qs.length,
      shuffleQ: !!o.shuffleQ, shuffleO: !!o.shuffleO, review: !!o.review, made: new Date().toISOString().slice(0, 10),
      questions: qs.map((x) => { const idx = x.options.findIndex((op) => op.id === x.correct_option_id); const ev = (x.evidence || [])[0] || null;
        return { id: x.id, stem: x.stem, options: x.options.map((op) => op.text), k: hideKey(x.id, x.stem, Math.max(0, idx), x.options.length), ...(o.review ? { ex: x.explanation || '', ev: ev ? ev.quote : '', pg: (x.source_pages || []).join(', ') } : {}) }; }) };
  }
  async function simLink(data) {
    const link = await toLink(SIM_URL(), data); const pub = await toLink(SIM_URL() + 'publish.html', data);      /* «رابط قصير»: the publish page seals it on GitHub (the exam travels to it in the #part, on this device only) */ const input = h('input', { id: 'sim-link', readonly: true, dir: 'ltr', value: link, style: 'width:100%;font-size:.8rem', onfocus: (e) => e.target.select() });
    const copy = h('button', { class: 'btn small primary', id: 'sim-copy', onclick: async () => { let ok = false; try { await navigator.clipboard.writeText(link); ok = true; } catch (_) { try { input.focus(); input.select(); ok = document.execCommand('copy'); } catch (__) { ok = false; } }
      toast(ok ? 'نُسخ الرابط. ألصقه للطلاب.' : 'انسخ الرابط من الخانة يدويًا.', ok ? 'ok' : 'bad'); } }, 'انسخ الرابط');
    return h('div', { class: 'alert ok', id: 'sim-done' }, h('div', {}, h('strong', {}, 'رابط المحاكي جاهز. '), `فيه ${num(data.questions.length)} سؤالًا بشكل تطبيق الاختبارات.`),
      h('div', { class: 'row', style: 'margin:.5rem 0' }, h('a', { class: 'btn primary', id: 'sim-short', href: pub, target: '_blank', rel: 'noopener' }, 'رابط قصير ←'), h('span', { class: 'small' }, 'يُحفظ الاختبار مشفّرًا في موقعك على GitHub، ويعطيك رابطًا قصيرًا (أول مرة: تربطه بتوكن من GitHub).')),
      h('div', { class: 'small muted' }, 'أو الرابط الكامل (طويل، لا يحتاج GitHub):'), input,
      h('div', { class: 'row', style: 'margin-top:.5rem' }, copy, h('a', { class: 'btn small', id: 'sim-open', href: link, target: '_blank', rel: 'noopener' }, 'افتح المحاكي')),
      link.length > 4000 ? h('p', { class: 'small', style: 'margin:.5rem 0 0' }, `الرابط طويل (${num(link.length)} حرفًا) لأن الاختبار كله داخله: يمشي في الواتساب والإيميل، أما تيليجرام فيقطع الرسالة بعد ٤٠٩٦ حرفًا - افتح المحاكي وشارك الصفحة من زر المشاركة، أو أرسل الملف.`) : null);
  }
  async function simFile(data) {
    const html = pageHtml(data.title, data); const filename = `${data.title.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim() || 'Exam'} - Exam Simulator.html`;
    const blob = new Blob([html], { type: 'text/html' });
    let downloads = null; try { downloads = window.claude && window.claude.use ? await window.claude.use('downloads') : null; } catch (_) { downloads = null; }
    const note = 'الملف يعمل على الكمبيوتر (افتحه في المتصفح). على الآيفون والآيباد الأفضل الرابط، لأن معاينة الملفات هناك لا تشغّل الاختبار.';
    if (downloads) { await downloads.save({ filename, data: blob }); return h('div', { class: 'alert ok', id: 'sim-done' }, `تم حفظ الملف «${filename}». `, note); }
    const url = URL.createObjectURL(blob); const a = h('a', { class: 'btn small', href: url, download: filename, id: 'sim-download' }, 'نزّل الملف'); setTimeout(() => a.click(), 0);
    return h('div', { class: 'alert ok', id: 'sim-done' }, `جاهز: «${filename}». `, note, ' ', a);
  }
  async function bank(q) {
    const qs = await api('GET', `/api/quizzes/${q.id}/questions`);
    modal(h('div', {}, h('h2', {}, `بنك الأسئلة (${num(qs.length)})`), h('p', { class: 'muted small' }, 'عرض كامل مع المفتاح والدليل — للمراجعة بعد الاختبار فقط.'),
      qs.map((x) => h('div', { class: 'card' }, h('div', { class: 'row' }, h('span', { class: 'muted small' }, `ص ${x.source_pages.join('، ')}`)),
        h('div', { class: 'stem bidi' }, x.stem), x.options.map((o) => h('div', { class: 'bidi', style: o.id === x.correct_option_id ? 'color:var(--ok);font-weight:700' : '' }, (o.id === x.correct_option_id ? '✓ ' : '• ') + o.text)),
        h('div', { class: 'explain bidi' }, x.explanation, x.evidence[0] && h('blockquote', {}, `«${x.evidence[0].quote}» — ${x.evidence[0].doc_title || ''} ص${x.evidence[0].page}`)),
        ))), { wide: true });
  }
  for (let a = 0; ; a++) { try { await draw(); break; } catch (e) { if (e.status === 404 || a >= 3) throw e; await new Promise((r) => setTimeout(r, 700 * (a + 1))); } }      // a first read that failed in passing is tried again before an error page
  return root;
}
