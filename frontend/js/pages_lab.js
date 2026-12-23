// «الملخص التفاعلي»: #/lab the student's lectures and where each summary stands; #/lab/<file> one lecture as a short walk of stations - the idea, one drawing the
// student works with (lab_core.js), one question. A summary is made once (shared/api-core.js labMake) and kept; the first station opens while the others are being
// written. Where the student is, what they saw and what they answered is kept.
import { h, api, fill, toast, num, dirOf, emptyState, modal, icon, state, askClaude, arP } from './core.js';
import { onLeave } from './main.js';
import { view, txt, srcBtn, dirIn, mixed } from './lab_core.js';

let cssReady = null;      // the page's styles are fetched with it, not on every visit
const css = () => (cssReady ||= new Promise((ok) => { const l = h('link', { rel: 'stylesheet', href: new URL('../css/lab.css', import.meta.url).href }); l.onload = ok; l.onerror = () => { cssReady = null; l.remove(); ok(); }; document.head.append(l); }));
const plural = (n) => (n === 1 ? 'محطة واحدة' : n === 2 ? 'محطتان' : n <= 10 ? `${num(n)} محطات` : `${num(n)} محطة`);

export async function labsPage() {
  const [d] = await Promise.all([api('GET', '/api/lab'), css()]); const items = d.items || [];
  const head = [h('h1', {}, 'الملخص التفاعلي'), h('p', { class: 'muted' }, 'محاضرتك في محطات قصيرة: كل محطة فكرة واحدة ورسم تتفاعل معه وسؤال، وكل معلومة معها السلايد الذي جاءت منه.')];
  if (!items.length) return h('div', {}, ...head, emptyState('📄', 'لا توجد ملفات بعد', 'ارفع محاضرة أولًا، ثم ابنِ ملخصها من هنا.', h('a', { class: 'btn primary', href: '#/files' }, 'ملفاتي')));
  const stateOf = (x) => { const l = x.lab; if (!l) return x.busy ? 'يُبنى الآن…' : ''; if (l.ready < l.total) return `${x.busy ? 'يُبنى الآن' : 'لم يكتمل بناؤه'}: ${num(l.ready)} من ${num(l.total)}`; if (!l.seen) return `${plural(l.total)} · لم تبدأ بعد`; return `شاهدت ${num(Math.min(l.seen, l.total))} من ${num(l.total)}` + (l.answered ? ` · صح ${num(l.right)} من ${num(l.answered)}` : ''); };
  const card = (x) => { const l = x.lab; const share = l ? Math.min(100, Math.round((100 * l.seen) / l.total)) : 0;
    return h('a', { class: 'labcard' + (l ? ' has' : ''), href: `#/lab/${x.id}`, 'data-theme-of': l ? l.theme : null }, h('span', { class: 'lcbar', 'aria-hidden': 'true' }, h('i', { style: `width:${share}%` })), txt('b', '', l ? l.title : x.title), l ? h('span', { class: 'lcfile', dir: 'auto', translate: 'no' }, x.title) : h('span', { class: 'lcfile' }, arP(x.pages)), h('span', { class: 'lcst' }, stateOf(x) || 'ابنِ ملخصها')); };
  const mine = items.filter((x) => x.lab || x.busy), rest = items.filter((x) => !(x.lab || x.busy));
  return h('div', { class: 'labs' }, ...head, mine.length ? [h('h2', {}, 'ملخصاتك'), h('div', { class: 'labgrid' }, mine.map(card))] : null, rest.length ? [h('h2', {}, 'محاضرات بلا ملخص'), h('div', { class: 'labgrid' }, rest.map(card))] : null);
}

export async function labPage(id) {
  const [d] = await Promise.all([api('GET', `/api/lab/${id}`), css()]);
  let lab = d.lab, busy = d.busy, stopped = null, at = 0, cur = null, left = false, done = false; const data = d.data || {}, failed = { ...(d.failed || {}) }, prog = d.progress || {}; const seen = new Set(prog.seen || []), answers = { ...(prog.answers || {}) };
  const root = h('div', { class: 'lab' }), N = () => lab.stations.length, readyN = () => Object.keys(data).length;
  const save = (b) => api('PUT', `/api/lab/${id}/progress`, b, { noRedirect: true }).catch(() => { /* kept next time */ });
  const make = async (want) => { if (!d.ai) return; busy = true; stopped = null; Object.keys(failed).forEach((k) => delete failed[k]); try { await api('POST', `/api/lab/${id}/make`, { want }, { noRedirect: true }); } catch (e) { busy = false; stopped = e; } };
  const back = () => h('a', { class: 'small muted lback', href: '#/lab' }, '→ كل الملخصات');

  // ---- before there is a summary: what it is, one button; then what is happening
  function drawStart() { fill(root, back(), h('h1', { dir: 'auto', class: 'ltitle' }, d.title), h('div', { class: 'card lstart' },
    busy ? [h('div', { class: 'row' }, h('span', { class: 'spin' }), h('b', {}, 'كلود يقرأ المحاضرة ويقسمها إلى محطات…')), h('p', { class: 'muted' }, 'تفتح أول محطة فور جاهزيتها، والباقي يُكتب وأنت تقرأ.')]
      : [stopped ? h('div', { class: 'alert bad', role: 'alert' }, stopped.message) : null, h('p', {}, 'كلود يقرأ المحاضرة كاملة ويقسمها إلى محطات، ويختار لكل محطة الشكل الذي يناسب محتواها. بعدها قارئ ثانٍ يراجع كل محطة على السلايدات قبل أن تظهر لك.'),
        d.ai ? h('button', { type: 'button', class: 'btn primary', id: 'lab-make', onclick: async (e) => { e.target.disabled = true; if ((await askClaude()) === 'denied') { e.target.disabled = false; toast('اسمح لكويزي باستخدام Claude أولًا.', 'bad'); return; } await make(0); drawStart(); } }, stopped ? 'حاول مرة أخرى' : 'ابنِ الملخص')
          : h('div', { class: 'alert warn' }, 'الملخص التفاعلي يكتبه Claude: افتح كويزي من داخل claude.ai وأنت مسجّل الدخول، ووافق على استخدامه.')])); }

  // ---- the slide an entry came from: the line itself, and the slide's picture when this device keeps it
  function source(e) { const box = h('div', { class: 'lsrcpic' }); let url = null;
    const m = modal((close) => [h('div', { class: 'row between' }, h('h2', {}, `السلايد ${num(e.p)}`), h('button', { type: 'button', class: 'iconbtn', 'aria-label': 'إغلاق', onclick: close }, icon('close'))), e.q ? h('div', { class: 'lquote', dir: dirOf(e.q) }, String(e.q).split(' | ').map((l) => h('p', { dir: dirOf(l) }, l))) : null, box, h('p', { class: 'small' }, h('a', { href: `#/explain/${id}`, onclick: () => { save({}); close(); } }, 'افتح شرح المحاضرة'))], { wide: true });
    fetch(`/api/explain/${id}/image/${e.p}`).then(async (r) => { if (!r.ok) return; url = URL.createObjectURL(await r.blob()); const img = h('img', { alt: `صورة السلايد ${num(e.p)}`, src: url }); img.onload = () => setTimeout(() => URL.revokeObjectURL(url), 1000); fill(box, img); }).catch(() => { /* the line is there */ });
    return m; }

  const head = h('div', { class: 'lhead' }), strip = h('nav', { class: 'lstrip', 'aria-label': 'محطات الملخص' }), idea = h('h2', { class: 'lidea' }), stage = h('section', { class: 'lstage', 'aria-label': 'الرسم التفاعلي' }), side = h('div', { class: 'lside' }), quiz = h('section', { class: 'lquiz', 'aria-label': 'سؤال المحطة' }), foot = h('div', { class: 'lfoot' }), note = h('div', { class: 'lmsg', role: 'status' });
  const main = h('div', { class: 'lgrid' }, idea, stage, side, quiz);
  function drawHead() { const r = readyN(), n = N(); fill(head, h('div', { class: 'row between' }, back(), r < n && busy ? h('span', { class: 'lbuild small' }, h('span', { class: 'spin' }), ` جاهز ${num(r)} من ${num(n)}`) : null), h('h1', { class: 'ltitle', dir: dirIn(lab.title) }, dirIn(lab.title) === 'rtl' ? mixed(lab.title) : lab.title));
    fill(note, stopped && r < n ? h('div', { class: 'alert warn' }, h('span', {}, stopped.message || 'توقف البناء.'), ' ', h('span', {}, 'المحطات الجاهزة محفوظة.'), ' ', h('button', { type: 'button', class: 'btn small', onclick: async () => { await make(at); drawAll(); } }, 'أكمل البناء')) : null); }
  function drawStrip() { const keep = strip.scrollLeft; fill(strip, lab.stations.map((s, k) => { const a = answers[k]; return h('button', { type: 'button', class: (seen.has(k) ? 'seen' : '') + (data[k] ? '' : ' wait'), ...(k === at && !done ? { 'aria-current': 'step' } : {}), onclick: () => open(k) }, h('span', { dir: dirOf(s.name), translate: 'no' }, s.name), a ? h('i', { class: a.ok ? 'y' : 'n', role: 'img', 'aria-label': a.ok ? 'إجابة صحيحة' : 'إجابة خاطئة' }, a.ok ? '✓' : '✗') : null); })); strip.scrollLeft = keep; }
  const showCur = () => { const b = strip.children[at]; if (b && strip.scrollWidth > strip.clientWidth + 4) strip.scrollTo({ left: b.offsetLeft - (strip.clientWidth - b.offsetWidth) / 2, behavior: 'instant' }); };
  function drawQuiz() { const q = (data[at] || {}).question; if (!q) { quiz.hidden = true; fill(quiz); return; } quiz.hidden = false; const a = answers[at]; const right = q.options[q.correct];
    fill(quiz, h('p', { class: 'lq', dir: dirOf(q.stem) }, q.stem), h('div', { class: 'lopts', dir: dirOf(q.stem) }, q.options.map((o, k) => h('button', { type: 'button', disabled: !!a, class: a ? (k === q.correct ? 'r' : k === a.pick ? 'w' : '') : '', onclick: () => { answers[at] = { pick: k, ok: k === q.correct }; save({ answer: { i: at, pick: k, ok: k === q.correct } }); drawQuiz(); drawStrip(); drawFoot(); const f = quiz.querySelector('.lfb'); if (f) f.focus({ preventScroll: true }); } }, o))),
      a ? h('div', { class: 'lfb ' + (a.ok ? 'ok' : 'bad'), role: 'status', tabindex: '-1' }, h('b', {}, a.ok ? 'صح.' : 'ليست هذه.'), a.ok ? null : [' ', h('span', {}, 'الصحيح:'), ' ', h('bdi', { dir: dirOf(right) }, right)], q.why ? txt('p', '', q.why) : null, srcBtn(q, { source })) : null); }
  function drawFoot() { const last = at === N() - 1; fill(foot, at > 0 ? h('button', { type: 'button', class: 'btn', id: 'lab-prev', onclick: () => open(at - 1, true) }, 'السابق') : h('span'), h('button', { type: 'button', class: 'btn primary', id: 'lab-next', onclick: () => (last ? finish() : open(at + 1, true)) }, last ? 'النتيجة' : [h('span', {}, 'التالي:'), ' ', h('span', { dir: dirOf(lab.stations[at + 1].name) }, lab.stations[at + 1].name)])); }
  function drawSide(st, now) { const placed = new Set([...(st.data.steps || []), ...(st.data.items || []), ...(st.data.cards || []), ...(st.data.branches || [])].map((e) => e.id)); const loose = st.more.filter((m) => !(m.of && placed.has(m.of))), rest = st.rest || []; const short = (r) => r.lines.length > 1 && r.lines.every((l) => l.split(/\s+/).length <= 6); const raw = rest.flatMap((r) => (short(r) ? [{ p: r.p, t: r.lines.map((l) => l.replace(/^[•▪–\-]\s*/, '')).join(' · '), q: r.lines.join(' | ') }] : r.lines.map((l) => ({ p: r.p, t: l, q: l })))); const n = loose.length + raw.length;      // (names written on one slide's drawing: one line)
    fill(side, now, st.note ? h('div', { class: 'ltip' }, txt('p', '', st.note.ar), srcBtn(st.note, { source })) : null,
      n ? h('details', { class: 'lmore' }, h('summary', {}, `بقية ما في السلايدات (${num(n)})`), h('ul', {}, loose.map((m) => h('li', {}, txt('span', '', m.ar), ' ', srcBtn(m, { source }))), raw.map((r) => h('li', { class: 'raw' }, h('span', { dir: dirOf(r.t) }, r.t), ' ', srcBtn(r, { source }))))) : null); }
  function drawStation() { if (cur) { cur.stop(); cur = null; } const st = data[at]; root.dataset.shape = st ? st.shape : ''; idea.hidden = false;
    if (!st) { const f = failed[at]; fill(idea, txt('span', '', lab.stations[at].name)); fill(side); quiz.hidden = true;
      fill(stage, f || !busy ? h('div', { class: 'lwait' }, h('p', {}, f ? 'لم تكتمل كتابة هذه المحطة.' : 'هذه المحطة لم تُكتب بعد.'), f ? h('p', { class: 'small muted' }, f.message) : null, d.ai ? h('button', { type: 'button', class: 'lbtn main', onclick: async () => { await make(at); drawAll(); } }, 'اكتبها الآن') : null)
        : h('div', { class: 'lwait', role: 'status' }, h('span', { class: 'spin' }), h('p', {}, 'كلود يكتب هذه المحطة ثم تُراجع على السلايدات…'), h('div', { class: 'lskel', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'), h('i')))); return; }
    const again = () => h('button', { type: 'button', class: 'lbtn', onclick: async () => { delete data[at]; delete answers[at]; busy = true; drawAll(); try { await api('POST', `/api/lab/${id}/station/${at}`, {}, { noRedirect: true }); } catch (e) { failed[at] = e; busy = false; drawAll(); } } }, 'اكتبها من جديد');
    if (st.shape === 'lines') fill(idea, 'لم تكتمل كتابة هذه المحطة، فهذه أسطر السلايدات كما هي'); else fill(idea, txt('span', '', st.idea.replace(/[.،]\s*$/, '')));
    cur = view(st, { source, of: (k) => st.more.filter((m) => m.of === k) }); fill(stage, cur.stage, st.shape === 'lines' && d.ai ? h('div', { class: 'lctl' }, again()) : null); drawSide(st, cur.now); drawQuiz(); }
  function finish() { if (cur) { cur.stop(); cur = null; } done = true; const l = lab.stations.map((s, k) => [k, s, answers[k]]); const ok = l.filter((x) => x[2] && x[2].ok).length, all = l.filter((x) => data[x[0]] && data[x[0]].question).length, wrong = l.filter((x) => x[2] && !x[2].ok), open_ = l.filter((x) => data[x[0]] && data[x[0]].question && !x[2]);
    const go = (t, xs) => (xs.length ? h('div', { class: 'lredo' }, h('h3', {}, t), h('div', { class: 'row' }, xs.map(([k, s]) => h('button', { type: 'button', class: 'btn small', onclick: () => open(k, true) }, h('span', { dir: dirOf(s.name) }, s.name))))) : null);
    drawStrip(); idea.hidden = true; fill(side); quiz.hidden = true; root.dataset.shape = 'end'; fill(foot, h('button', { type: 'button', class: 'btn', onclick: () => open(N() - 1, true) }, 'السابق'), h('span'));
    fill(stage, h('div', { class: 'lend' }, h('h2', { tabindex: '-1' }, `أجبت صح على ${num(ok)} من ${num(all)}`), go('ارجع إلى ما أخطأت فيه', wrong), go('أسئلة لم تجبها', open_), h('div', { class: 'row', style: 'margin-top:1rem' }, h('a', { class: 'btn primary', href: `#/new?doc=${id}` }, 'كويز من هذه المحاضرة'), Object.keys(answers).length ? h('button', { type: 'button', class: 'btn', onclick: () => { Object.keys(answers).forEach((k) => delete answers[k]); save({ clear: true }); open(0, true); } }, 'أعد الأسئلة من البداية') : null)));
    stage.querySelector('h2').focus({ preventScroll: true }); top_(); }
  const top_ = () => window.scrollTo({ top: Math.max(0, root.getBoundingClientRect().top + window.scrollY - 12), behavior: 'instant' });
  function open(k, up) { done = false; at = k; seen.add(k); save({ current: k }); if (!data[k] && d.ai && !failed[k]) api('POST', `/api/lab/${id}/make`, { want: k }, { noRedirect: true }).then(() => { busy = true; }).catch(() => { /* the page says it */ }); drawAll(); showCur(); if (up) { top_(); idea.setAttribute('tabindex', '-1'); idea.focus({ preventScroll: true }); } }
  function drawAll() { root.dataset.themeOf = lab.theme; if (!main.isConnected || main.parentNode !== root) fill(root, head, note, strip, main, foot); drawHead(); drawStrip(); drawStation(); drawFoot(); }

  const onLab = async (ev) => { const e = ev.detail || {}; if (left || e.doc !== id) return;
    if (e.type === 'plan') { const x = await api('GET', `/api/lab/${id}`).catch(() => null); if (left || !x || !x.lab) return; lab = x.lab; at = 0; open(0); return; }
    if (!lab) { if (e.type === 'end') { busy = false; stopped = e.error; drawStart(); } return; }
    if (e.type === 'station') { data[e.i] = e.data; delete failed[e.i]; drawHead(); drawStrip(); if (e.i === at && !done) drawStation(); }
    else if (e.type === 'failed') { failed[e.i] = e.error; if (e.i === at && !done) drawStation(); }
    else if (e.type === 'end') { busy = false; stopped = e.error || null; drawHead(); if (!data[at] && !done) drawStation(); } };
  window.addEventListener('qz-lab', onLab);
  onLeave(() => { left = true; window.removeEventListener('qz-lab', onLab); if (cur) cur.stop(); });
  if (!lab) { drawStart(); return root; }
  at = Math.min(Math.max(0, prog.current || 0), N() - 1); seen.add(at); if (readyN() < N() && d.ai && !busy) make(at);      // what is missing goes on from where it stopped
  drawAll(); requestAnimationFrame(showCur); return root;
}
