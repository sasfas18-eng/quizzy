/* Quizzy — browser "server" core. Implements the /api/* contract the UI uses, entirely in the page:
 * extraction (pdf.js/JSZip) · planning/validation engine (engine.js, rules.js) · quizzes, attempts, cards.
 * Everything environment-specific comes from window.QZ_HOST (defined BEFORE this file by an edition's host.js):
 *   platform() -> {signedIn,user,aiAvailable,...}   store() -> {get,set,del,list}   llm.json(task,system,prompt)
 *   capabilities(pl) · bannerText(pl) · auth{login,register,logout,forgot,reset,password,delete} · handle(...) · printPdf
 * Must be loaded before the UI module: it replaces window.fetch for /api/* calls. */
(() => {
const E = window.QZE, realFetch = window.fetch.bind(window);
const nowS = () => Date.now() / 1000, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const J = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });
const ER = (status, code, message, extra) => J({ code, message, ...(extra || {}) }, status);
const rid = () => Math.random().toString(36).slice(2, 12) + Date.now().toString(36).slice(-4);
const SCORING = { points_per_correct: 1, negative_marking: false, unanswered: 0, text: 'درجة واحدة لكل إجابة صحيحة، بلا خصم على الخطأ، والسؤال غير المجاب يساوي صفرًا. الدرجة = الصحيح ÷ عدد الأسئلة.' };

// ---------------------------------------------------------------- host adapters (see header)
const H = window.QZ_HOST;
// AI ONLY (the Claude edition): every analysis, plan and question is Claude's. The local generator (rules.js) is not even shipped there; nothing falls back to it,
// fills a quiz with it, or uses its heuristics. The owner's lecture_reader / quiz_engine rules (owner_rules.js) still read the lecture and check the evidence.
const AI_ONLY = !!H.aiOnly;
if (!H) throw new Error('QZ_HOST missing: load an edition host.js before api-core.js');
const platform = () => H.platform();
const store = () => H.store();
const llm = H.llm;
const cache = new Map(); // doc id -> object (reads are frequent: polling)
async function getDoc(k) { if (cache.has(k)) return cache.get(k); const v = await (await store()).get(k); if (v) cache.set(k, v); return v; }
async function putDoc(k, v) { cache.set(k, v); patchList(k, v); try { await (await store()).set(k, v); } finally { patchList(k, v); } }      // (again once stored: a list read while it was being written has it too)
async function delDoc(k) { cache.delete(k); patchList(k, null); try { await (await store()).del(k); } finally { patchList(k, null); } }
/* THE LISTS OF A VISIT (files, quizzes, attempts, cards): every page read them again from the store - the home page and «كويزاتي» the whole of every quiz (about
 * 300 KB each with its questions, plan and report: a real account's four quizzes were 1.2 MB a visit of the home page, and it grows with every quiz). A list read is
 * kept for the visit and served again for up to LIST_TTL; any save or delete of that kind on this page drops it at once (the next read is fresh), so what the student
 * just did always shows; what another device did shows within a minute. */
const LISTS = new Map(), LGEN = new Map(), LIST_TTL = 60000, MEMO_KINDS = new Set(['doc', 'quiz', 'attempt', 'card']);
const KIND_OF = (k) => { const m = /^(doc|quiz|att|card)_/.exec(String(k)); return m ? ({ doc: 'doc', quiz: 'quiz', att: 'attempt', card: 'card' })[m[1]] : null; };
const forgetAll = () => { cache.clear(); LISTS.clear(); MEMO_KINDS.forEach((kd) => LGEN.set(kd, (LGEN.get(kd) || 0) + 1)); };      // another account (or none): nothing read for the one before is served
function touchList(k) { const kd = KIND_OF(k); if (kd) { LISTS.delete(kd); LGEN.set(kd, (LGEN.get(kd) || 0) + 1); } }
/* A SAVE OR A DELETE ON THIS PAGE IS APPLIED TO THE LIST KEPT IN MEMORY, in place: it used to drop the whole list, and the next click on a menu read every quiz again
 * (a save happens all the time - each answer, each step of a quiz being made - and a real account's quizzes are about 300 KB each: seconds per click). */
const ID_OF = (k) => String(k).replace(/^(doc|quiz|att|card)_/, '');
function patchList(k, v) { const kd = KIND_OF(k); if (!kd) return; LGEN.set(kd, (LGEN.get(kd) || 0) + 1); const c = LISTS.get(kd); if (!c) return; const id = ID_OF(k), copy = v ? JSON.parse(JSON.stringify(v)) : null;
  c.p = c.p.then((list) => { const out = (list || []).filter((x) => !(x && String(x.id) === id)); if (copy) out.push(copy); return out; }); }
async function putMany(entries) { entries.forEach(([k, v]) => { cache.set(k, v); patchList(k, v); }); const st = await store(); try { if (st.setMany) await st.setMany(entries); else for (const [k, v] of entries) await st.set(k, v); } finally { entries.forEach(([k, v]) => patchList(k, v)); } }
/* PAGES WITHOUT THEIR FILE (a page reloaded in the middle of an upload, after the pages and before the file record): nothing reaches them, and they fill the
 * viewer's storage. Once a session, in the background, they are removed - never the pages of an upload still running here, nor any written in the last hour. */
const UPLOADING = new Set(); let gcRan = false;
// what is being deleted right now (the page removed it at once, the store follows): every list and read leaves it out meanwhile, so it never comes back on screen
// ...and once deleted, for the rest of the session: a list read while the store was still deleting must not bring it back when its answer arrives late
const DELETING = new Set(), GONE = new Set(); const hidden = (id) => DELETING.has(id) || GONE.has(id);
const deleting = async (ids, f) => { ids.forEach((id) => DELETING.add(id)); try { const r = await f(); ids.forEach((id) => GONE.add(id)); return r; } finally { ids.forEach((id) => DELETING.delete(id)); } };
async function gcPages(docs) { if (gcRan) return; gcRan = true;
  try { if (!docs.length) return; const ids = new Set(docs.map((d) => d.id)), old = nowS() - 3600; const st = await store(); const pages = (await st.list('page')) || [];
    const by = {}; for (const p of pages) if (p && p.doc && !ids.has(p.doc) && !UPLOADING.has(p.doc) && !(p.at > old)) (by[p.doc] ||= []).push(K.page(p.doc, p.page_no));
    for (const did in by) if (!(await st.get(K.doc(did)))) await delMany(by[did]); } catch (_) { gcRan = false; } }      // each file asked for once more: a short list never costs a page
async function delMany(keys) { keys.forEach((k) => { cache.delete(k); patchList(k, null); }); const st = await store(); try { if (st.delMany) await st.delMany(keys); else for (const k of keys) await st.del(k); } finally { keys.forEach((k) => patchList(k, null)); } }
/** read many documents with ONE round trip when the store can (network stores), cache-first */
async function getMany(keys) {
  const out = {}; const miss = []; keys.forEach((k) => (cache.has(k) ? (out[k] = cache.get(k)) : miss.push(k)));
  if (miss.length) { const st = await store(); if (st.getMany) Object.assign(out, await st.getMany(miss)); else for (const k of miss) { const v = await st.get(k); if (v) out[k] = v; } miss.forEach((k) => out[k] && cache.set(k, out[k])); }
  return out;
}
const K = { doc: (id) => 'doc_' + id, page: (id, n) => `page_${id}_${n}`, quiz: (id) => 'quiz_' + id, att: (id) => 'att_' + id, card: (id) => 'card_' + id, ckpt: (id) => 'ckpt_' + id, diag: (id) => 'diag_' + id };
/* THE OWNER'S DIAGNOSTICS OF A QUIZ, in a document of their own (diag_<quiz id>; the quiz's own document - read by every list - stays as small as it was): for each
 * run of the quiz (the last five), which code made it, every request to Claude (when, how long, how long it waited here first, characters sent and answered, its
 * attempt), the errors Claude answered with, how many requests the account answers at once, the drafts refused in full (with the question each repeats or gives
 * away), the stages, why the run stopped - and the errors the page itself met. The owner's «send to Claude» points at it. Owner only; nothing is sent anywhere. */
const PAGE_ERRS = [];
if (typeof window !== 'undefined' && window.addEventListener) { const note = (m) => { PAGE_ERRS.push([Math.round(Date.now() / 1000), String(m || '').slice(0, 240)]); if (PAGE_ERRS.length > 30) PAGE_ERRS.shift(); };
  window.addEventListener('error', (e) => note(e && (e.message || (e.error && e.error.message)))); window.addEventListener('unhandledrejection', (e) => note('unhandled: ' + ((e && e.reason && (e.reason.message || e.reason.code)) || e.reason))); }
const BUILD = () => (typeof window !== 'undefined' && window.QZ_BUILD) || 'dev';
/* what the owner's diagnostics add to a run (diag_<id>): the device; the lecture as it was read; the bar as it was shown ([s after «create», %, stage]); the device's
 * events in the run (hidden / visible / frozen / offline / a gap the page did not run: [s after «create», what, detail]); and each writing and checking request
 * with its questions (see onRequest in jobGenerate) */
function diagMore(q, id, src, reqs) { try { const t0 = (q.timing && q.timing.t0) || Date.now(), s0 = t0 / 1000 - 60, rel = (ms) => Math.round((ms - t0) / 100) / 10;
  const pages = (src && src.pages) || []; const words = pages.reduce((n, p) => n + (String(p.text || '').match(/\S+/g) || []).length, 0);
  return { device: deviceOf(), lecture: { pages: pages.length, words, figure_pages: pages.filter((p) => p.fig && p.fig.length).length, sections_planned: new Set(((q.plan && q.plan.slots) || []).map((x) => x.section_key || '')).size, excluded: (src && src.excluded) || null },
    bar: (PSER.get(id) || []).map(([t, pct, stage]) => [rel(t), pct, stage]), events: EVENTS.filter((e) => e[0] >= s0).map(([t, k, d]) => [Math.round((t * 1000 - t0) / 100) / 10, k, d]), requests: reqs || [] }; }
  catch (_) { return {}; } }
async function saveDiag(q, run) { try { const pl = await platform(); if (!(pl && pl.owner && pl.devOwner !== false)) return;
    const old = await getDoc(K.diag(q.id)).catch(() => null); const runs = ((old && old.runs) || []).concat(run).slice(-5);
    await putDoc(K.diag(q.id), { kind: 'diag', id: q.id, quiz_id: q.id, title: q.title, updated_at: nowS(), runs }); } catch (_) { /* diagnostics never stand in a quiz's way */ } }
/* THE LISTS AFTER A RELOAD (each new version of the site reloads the page). The home page and «كويزاتي» waited until every quiz was read again, whole, from the
 * account's store - its questions, plan and analysis: 1.9 MB for 11 real quizzes, more with each new one - and the list of attempts read every quiz again for its
 * score: seconds on a phone, after every publish. What they last showed - the summaries the screens get (titles, states, counts; never the questions) - is kept on
 * this device and answered at once while the page has read nothing yet; the store is read behind it, and the kept copy renewed. For SHOWING only: a quiz or an
 * attempt opened, solved or saved is always read from the store - the kept copy never stands for a document. Per account; at most 400 KB. */
const RC = 'qz_rc_v1|';
const rcKey = async (path) => { let u = 'me'; try { const pl = await platform(); u = String((pl && pl.user && (pl.user.id || pl.user)) || 'me'); } catch (_) { /* this device's own */ } return RC + u + '|' + path; };
const rcGet = (k) => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return Array.isArray(v) ? v : null; } catch (_) { return null; } };
const rcSet = (k, v) => { try { const t = JSON.stringify(v); if (t.length < 400000) localStorage.setItem(k, t); } catch (_) { /* not kept: read again next time */ } };
// (the kept copy answers only the page's FIRST read of a kind - nothing read from the store yet, nothing saved in this page: a list the page itself let go after a save
// is read again from the store, as before)
const LSEEN = new Set(); const firstRead = (kind) => !LSEEN.has(kind) && !(LGEN.get(kind) || 0);
async function shownFast(path, cold, make, alive) { const k = await rcKey(path); const kept = cold ? rcGet(k) : null;
  if (kept) { make().then((v) => { rcSet(k, v); if (JSON.stringify(v) !== JSON.stringify(kept)) try { window.dispatchEvent(new CustomEvent('qz-fresh', { detail: { path } })); } catch (_) { /* old browser */ } }).catch(() => { /* the kept copy stays */ }); return kept.filter(alive); }      // (read anew and not the same: the list screen draws itself again - see main.js)
  const v = await make(); rcSet(k, v); return v; }
async function listKind(kind) { let raw;
  if (MEMO_KINDS.has(kind)) { const c = LISTS.get(kind);
    if (c && Date.now() - c.at < LIST_TTL) raw = await c.p;
    // OLDER THAN LIST_TTL: shown as it is at once (with this page's own saves in it), and read again from the store behind it - what another device did shows at the
    // next click, and no click waits for every quiz to be read again
    else if (c) { raw = await c.p; if (!c.refreshing) { c.refreshing = true; const g = LGEN.get(kind) || 0;
      (async () => { try { const fresh = (await (await store()).list(kind)) || []; LSEEN.add(kind); if ((LGEN.get(kind) || 0) === g && LISTS.get(kind) === c) LISTS.set(kind, { at: Date.now(), p: Promise.resolve(fresh) }); else c.refreshing = false; } catch (_) { c.refreshing = false; } })(); } }
    else { const g = LGEN.get(kind) || 0; const p = (async () => { const l = (await (await store()).list(kind)) || []; LSEEN.add(kind); return l; })(); LISTS.set(kind, { at: Date.now(), p });
      try { raw = await p; } catch (e) { if (LISTS.get(kind) && LISTS.get(kind).p === p) LISTS.delete(kind); throw e; }
      if ((LGEN.get(kind) || 0) !== g && LISTS.get(kind) && LISTS.get(kind).p === p) LISTS.delete(kind); } }      // (a save during the read: the next read is fresh)
  else raw = (await (await store()).list(kind)) || [];
  const l = raw.filter((d) => d && !hidden(d.id)); const kf = { doc: K.doc, quiz: K.quiz, attempt: K.att, card: K.card }[kind]; if (kf) l.forEach((d) => cache.set(kf(d.id), d)); return l; }

// ---------------------------------------------------------------- extraction (browser)
const OK_MIN = 80;
const MAX_UPLOAD_MB = 40;      // what the Files page promises (the server edition accepts the same)
const STORAGE_FULL = 'امتلأت مساحة التخزين التي يسمح بها متصفحك لهذا الموقع، فلم يُحفظ ما طلبتَه (ولم يضِع شيء مما عندك). أفرِغ بعضها: احذف كويزات أو ملفات قديمة (من «كويزاتي» و«ملفاتي»، وهناك زر يحذف الكويزات الفاشلة دفعة واحدة)، أو نزّل نسخة من بياناتك ثم امسحها من «حسابي»، ثم أعد المحاولة.';
// the device's storage was out of reach for a moment (the browser closed its connection: a phone that put the page in the background): the store opens it again by
// itself (shared/stores.js) - this is said only when even that failed, in words a student understands, never as the browser's English error
const STORAGE_LOST = 'انقطع اتصال الصفحة بمساحة الحفظ على جهازك لحظةً، فلم يكتمل طلبك (وما حُفظ قبله باقٍ). أعد المحاولة، وإن تكرر فحدّث الصفحة.';
const storageLost = (e) => !!e && (e.code === 'storage_unavailable' || ['InvalidStateError', 'TransactionInactiveError'].includes(e.name) || /IDBDatabase|IDBTransaction|IDBObjectStore|IndexedDB|Indexed Database|database connection/i.test(String(e.message || '')));
const NOT_GRANTED = 'لم يُسمح لكويزي باستخدام Claude في هذه الصفحة. حدّث الصفحة، ثم اضغط «سماح» حين يطلب Claude الإذن.';
const jobErr = (e) => (!e ? 'خطأ غير متوقع' : e.code === 'not_granted' ? NOT_GRANTED : e.code === 'storage_full' ? STORAGE_FULL : storageLost(e) ? STORAGE_LOST : e.message || String(e));      // what a failed job tells the student
// PDFs often store Arabic as shaped presentation forms (U+FB50–FEFF): fold them back to base letters so terms/regexes/quotes match
const unshape = (s) => (/[\ufb50-\ufdff\ufe70-\ufeff]/.test(s) ? s.normalize('NFKC') : s.normalize('NFC'));
const cleanLines = (s) => s.replace(/\u0000/g, '').split('\n').map((l) => l.replace(/[ \t ​]+/g, ' ').trim()).reduce((o, l) => { if (l || (o.length && o[o.length - 1])) o.push(l); return o; }, []).join('\n').trim();
// a bullet drawn with a symbol font (Wingdings / Symbol) arrives as a PRIVATE-USE character, which shows as an empty box («□ The blood is…»): a bullet at the start
// of a line, nothing elsewhere - except AN ARROW OF THE SYMBOL FONT inside a line (U+F0AC-F0AF: ← ↑ → ↓), which is kept as the arrow: deleted, «ABP (↑) due to
// venous return» read «ABP () due to venous return» and «↑CO due to ↑SV & ↑HR» read «CO due to SV & HR» (a real cardiovascular lecture lost every arrow of three
// slides, and its questions there were refused or asked without the direction the slide teaches)
const fixGlyphs = (s) => fixFormulas(joinOrdinals(String(s || '').replace(/^([ \t]*)[\uE000-\uF8FF]+[ \t]*/gm, '$1• ').replace(/[\uF0AC-\uF0AF]/g, (c) => '←↑→↓'[c.charCodeAt(0) - 0xF0AC]).replace(/[\uE000-\uF8FF]/g, '')));
// A RAISED ORDINAL ENDING («5ᵗʰ») read as a line of its own: «… supplied by / 5 / th / nerve.», and, where the slide goes on after it, the whole list thrown
// after its sentence: «… by the 5 nerves. / th / , 9 / th / , 10 / th». A real quiz then counted such a list wrong (its key took «the 5» for a number of nerves,
// where the slide names the 5th, 9th and 10th…). A line that is only st / nd / rd / th goes back on its number: the number that ends the line before it, or the
// last number inside that line (the one it fits: 1st, 2nd, 3rd, 5th, 11th), with the rest of the list («, 9 / th …») after it.
const ordOk = (n, suf) => { const k = +n % 100, d = +n % 10; return suf.toLowerCase() === (k >= 11 && k <= 13 ? 'th' : d === 1 ? 'st' : d === 2 ? 'nd' : d === 3 ? 'rd' : 'th'); };
function joinOrdinals(s) { if (!/\n[ \t]*(?:st|nd|rd|th)[ \t]*(?:\n|$)/i.test(s)) return s;
  const L = s.split('\n'), SUF = /^(st|nd|rd|th)$/i, ITEM = /^,\s*(?:(?:and|or|&)\s+)?(\d{1,3})$/i;
  for (let i = 1; i < L.length; i++) { const suf = L[i].trim(); if (!SUF.test(suf)) continue;
    let j = i + 1, tail = ''; while (j + 1 < L.length && ITEM.test(L[j].trim()) && SUF.test(L[j + 1].trim()) && ordOk(L[j].trim().match(ITEM)[1], L[j + 1].trim())) { tail += L[j].trim().replace(/^,\s*/, ', ') + L[j + 1].trim(); j += 2; }
    const prev = L[i - 1].replace(/\s+$/, ''); let m = prev.match(/(\d{1,3})$/), out = null;
    if (m && ordOk(m[1], suf)) { out = prev + suf + tail; if (j < L.length && /^\p{Ll}/u.test(L[j].trim())) { out += ' ' + L[j].trim(); j++; } }      // «7» / «th» / «nerve.» -> «7th nerve.»
    else { m = [...prev.matchAll(/\b(\d{1,3})(?=\s+\p{L})/gu)].pop(); if (m && ordOk(m[1], suf)) { const at = m.index + m[0].length; out = prev.slice(0, at) + suf + tail + prev.slice(at); } }
    if (out == null) continue; L.splice(i - 1, j - i + 1, out); i--; }
  return L.join('\n'); }
// A FORMULA'S LOWERED OR RAISED FIGURES apart from it: «HCO ₃⁻», «H ₂ O» (the space the slide's text run ended with), and a minus drawn as a bar over the line
// («HCO₃» / «̅»): written as the formula («HCO₃⁻», «H₂O») - a real quiz showed the formula broken in an option
const fixFormulas = (s) => s.replace(/(\p{L}|\))[ \t]+([₀-₉₊₋⁰¹²³⁴-⁹⁺⁻]+)/gu, '$1$2').replace(/([₀-₉])[ \t]+([A-Z][a-z]?)(?![\p{L}])/gu, '$1$2').replace(/([₀-₉])[ \t]*\n[ \t]*[̄̅¯‾][ \t]*(?=\n|$)/g, '$1⁻');
const clean = (s) => cleanLines(fixGlyphs(unshape(String(s || ''))));
function classify(text, images) {
  const n = text.length; if (n) { const bad = [...text].filter((c) => c === '\uFFFD' || (c >= '\uE000' && c <= '\uF8FF')).length; if (bad / n > .15) return ['garbled', ['النص المستخرج من هذه الصفحة تالف (خط غير قياسي)، فلن يُستخدم.']]; }
  if (!n) return images ? ['image_only', ['الصفحة صورة بلا نص يمكن قراءته.']] : ['empty', ['صفحة فارغة.']];
  if (n < OK_MIN) return ['low_text', [images ? 'نص قليل مع صور؛ محتوى الصور غير مقروء.' : 'نص قليل جدًا (قد تكون صفحة عنوان).']];
  return ['ok', images ? ['تحتوي على صور/أشكال لم تُقرأ؛ الأسئلة لن تعتمد عليها.'] : []];
}
// a running header/footer ("Sebastian Raschka STAT 479: Machine Learning FS 2019 ! 15") comes in variants (page number glued or on its own line, a stray
// glyph): lines are compared by their words alone, so every variant counts toward the same key
const boilKey = (l) => { const k = l.toLowerCase().replace(/[^\p{L}\s]+/gu, ' ').replace(/\s+/g, ' ').trim(); return k.replace(/\s/g, '').length >= 6 ? k : ''; };
function stripBoiler(pages) {
  if (pages.length < 4) return; const cnt = new Map(); pages.forEach((p) => new Set(p.text.split('\n').map((l) => l.trim()).filter((l) => l && l.length < 90).map(boilKey).filter(Boolean)).forEach((k) => cnt.set(k, (cnt.get(k) || 0) + 1)));
  const thr = Math.max(3, Math.floor(pages.length * .5)); const rep = new Set([...cnt].filter(([, v]) => v >= thr).map(([k]) => k)); if (!rep.size) return;
  pages.forEach((p) => (p.text = clean(p.text.split('\n').filter((l) => { const t = l.trim(); return !(t && t.length < 90 && rep.has(boilKey(t))); }).join('\n'))));
}
/* ---- FRONT MATTER: what is ABOUT the lecture, not the lecture - never a source of questions or cards.
 * The cover (title, the lecturer's name, the university, the book / chapter), the objectives and the outline ("Objectives", "At the end of this lecture the
 * students will be able to…", "Outline", "الأهداف"), and the closing slide ("Thank you", "Questions?", "References"); and, inside a content page, a line that
 * only names the lecturer or the institution. Returns Map(page_no -> reason) for one document's pages (in order); the lines are removed in place. */
const FM_HEAD_STRONG = /^(?:learning|lecture|session|course|intended\s+learning)\s+(?:objectives?|outcomes?|goals?|aims?)\s*:?$|^ilos?\b|^(?:at|by)\s+the\s+end\s+of\s+(?:this|the)\s+(?:lecture|session|chapter|class|unit|module)|^(?:students?|you)\s+(?:will|should)\s+be\s+able\s+to|^what\s+(?:are|will)\s+we\s+(?:going\s+to\s+)?(?:discuss|cover|learn|study)|^in\s+this\s+(?:section|lecture|chapter)\s+we\s+will|^(?:الأهداف|أهداف\s+(?:المحاضرة|الدرس|التعلم)|مخرجات\s+التعلم|محاور\s+المحاضرة|في\s+نهاية\s+(?:هذه\s+)?(?:المحاضرة|الدرس))/i;      // objectives wherever they are
const FM_HEAD_WEAK = /^(?:objectives?|outcomes?|goals?|aims?|out\s*-?\s*lines?|(?:table\s+of\s+)?contents?|agenda|lecture\s+(?:plan|outline|overview)|المحتويات|محتوى\s+المحاضرة)\s*:?$/i;      // the same words as a page's own heading: only at the start of the file (a nursing page titled «Goals» is content)
const FM_HEAD = { test: (l) => FM_HEAD_STRONG.test(l) || FM_HEAD_WEAK.test(l) };
const FM_END = /^(?:thank(?:s|\s+you)(?:\s+for\s+(?:your\s+)?(?:attention|listening))?|any\s+questions|questions|the\s+end|references?|bibliography|further\s+reading|شكرا|شكرًا|شكراً|نهاية\s+المحاضرة|المراجع|أسئلة)\s*[.!?؟:]*$/i;
const FM_VERB = /^(?:understand|describe|explain|enumerate|list|identify|define|discuss|differentiate|distinguish|compare|predict|recogni[sz]e|outline|state|mention|classify|demonstrate|apply|analy[sz]e|illustrate|summari[sz]e|know|recall|determine|evaluate|interpret|يشرح|يعدد|يعرّف|يعرف|يميز|يقارن|يصف|يذكر|يحدد|يفهم|يتعرف)\b/i;
const FM_PERSON = /^(?:(?:dr|prof|professor|lecturer|instructor|tutor|presented\s+by|prepared\s+by|supervised\s+by|by)\b\.?\s*:?\s*\S|د\.\s*\S|الدكتور(?:ة)?\s|أ\.\s*د|إعداد\s*:|تقديم\s*:)|\S+@[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}\b|\b(?:university|college|faculty|department|school|institute)\s+of\b|^(?:جامعة|كلية|قسم)\s/i;
const FM_TITLE = /\b(?:lecture|chapter|unit|module|session|week|edition|book\s+cover|course|semester|level|year|dr|prof)\b|محاضرة|الفصل|الوحدة|المستوى/i;
const fmVerbLine = (l) => /\b(?:is|are|was|were|has|have|can|may|will|causes?|leads?|results?|produces?|requires?|contains?|increases?|decreases?|reduces?|includes?|involves?|refers?|occurs?)\b/i.test(l) && l.split(/\s+/).length >= 6;
// talk to the CLASS, not about the subject: greetings, check points, logging in, taking notes, the chat, attendance, cameras, phones, breaks - a slide made of
// such lines («CLASS CHECK POINT'S: Good Morning, CHECK you had your morning coffee, CHECK you are logged in with your ID…») is not lecture content
const HK_HEAD = /^(?:class\s+check\s*-?\s*points?|check\s*-?\s*points?|house\s*-?\s*keeping|class\s+(?:rules|reminders?|expectations|etiquette|norms|guidelines)|ground\s+rules|reminders?|announcements?|before\s+we\s+(?:start|begin)|welcome(?:\s+(?:back|to\s+(?:the\s+)?class))?|good\s+(?:morning|afternoon|evening)|attendance|(?:zoom|online|virtual)\s+(?:class\s+)?(?:etiquette|rules|guidelines)|تعليمات\s+المحاضرة|قواعد\s+(?:المحاضرة|الحضور|الفصل)|تنبيهات|إعلانات|الحضور\s+والغياب|صباح\s+الخير)\b/i;
const HK_LINE = /\b(?:good\s+(?:morning|afternoon|evening)|(?:morning|your|had\s+your)\s+coffee|coffee\s+break|logged\s+in|log\s*-?\s*in\s+(?:with|using|to)|sign\s*-?\s*in\s+(?:with|using|to)|your\s+(?:student\s+)?(?:id|number|first\s+name|full\s+name)\b|with\s+(?:your\s+)?first\s+name|taking\s+notes|take\s+notes|(?:take|taking|mark|record)\s+attendance|attendance\s+(?:sheet|list|is|will)|(?:turn|switch)\s+(?:on|off)\s+(?:your\s+)?(?:camera|video|mic(?:rophone)?)|(?:your|the)\s+(?:camera|microphone)\s+(?:on|off)|un?mute\s+(?:your|the)|in\s+the\s+chat\b|(?:typing|type|write)\s+(?:it\s+)?in\s+the\s+chat|raise\s+your\s+hand|(?:be\s+)?afraid\s+to\s+ask|ask\s+(?:any\s+|your\s+)?questions\s+(?:in|by|at|during)|phones?\s+(?:off|on\s+silent|silent)|be\s+on\s+time|(?:zoom|teams|webex)\s+(?:link|meeting|session|call|class)|on\s+(?:blackboard|moodle)|office\s+hours|(?:quiz|exam|test)\s+(?:next\s+week|is\s+on|will\s+be\s+on)|(?:homework|assignment)\s+(?:is\s+)?due|صباح\s+الخير|سجّ?ل\s+دخولك|دوّ?ن\s+ملاحظاتك|اكتب\s+سؤالك\s+في)/i;
const hkLine = (l) => HK_LINE.test(l) || /^\s*(?:[\d.)•\-–*]+\s*)?check\b.{0,60}\b(?:you|your)\b/i.test(l) || /^\s*(?:[\d.)•\-–*]+\s*)?(?:hi|hello|welcome)\b.{0,30}(?::\)|!|$)/i.test(l);
// the general rule behind it: a slide that SPEAKS TO THE STUDENTS (instructions, greetings, «you / your», «make sure…», «feel free…») and shares almost none of its
// words with the rest of the lecture is about the class, not the subject - whatever words it uses (a procedure in a nursing lecture also speaks in imperatives,
// but its words - patient, order, equipment - run through the whole lecture)
const ADDRESS = /^(?:[\d.)•\-–*]+\s*)?(?:please\s+)?(?:check|make\s+sure|ensure\s+(?:you|that\s+you)|remember\s+to|don'?t\s+forget|do\s+not\s+(?:be|forget|hesitate)|be\s+(?:on\s+time|sure|ready|prepared|quiet|respectful|punctual|kind)|bring|turn\s+(?:on|off)|switch\s+(?:on|off)|keep\s+your|join|log\s*-?\s*in|sign\s*-?\s*in|type|raise|mute|respect|participate|arrive|feel\s+free|let'?s|welcome|hello|hi\b|good\s+(?:morning|afternoon|evening)|no\s+(?:phones?|food|eating|talking)|silence)\b|\b(?:you|your|yourself|yourselves)\b/i;
const FM_STOP = new Set('this that with from have will your what when where which their there they them then than been were also into only such some more most each other these those about after before while because between through during without within under over very much many make made used uses using does done'.split(' '));
const docWords = (t) => [...new Set((String(t).toLowerCase().match(/[a-z\u0600-\u06FF]{4,}/g) || []).filter((w) => !FM_STOP.has(w)))];
function frontMatter(pages) {
  const out = new Map(); if (!pages.length) return out; const words = (t) => (t.match(/[\p{L}\p{N}]+/gu) || []).length; const w0 = words;
  const seen = new Map(); pages.forEach((p) => docWords(p.text).forEach((x) => seen.set(x, (seen.get(x) || 0) + 1)));      // on how many pages each word occurs
  pages.forEach((p, i) => {
    let lines = p.text.split('\n').map((l) => l.trim()).filter(Boolean); const head = lines.slice(0, 3).map((l) => l.replace(/^[•●▪◦‣\-–*\d.)\s]+/, ''));
    // the lecturer / institution lines are dropped wherever they are (short lines only: a sentence that cites a person stays)
    const kept = lines.filter((l) => !(FM_PERSON.test(l) && words(l) <= 8)); if (kept.length !== lines.length) { p.text = kept.join('\n'); lines = kept; }
    // talk to the class: a whole slide of it is left out; a stray line of it on a content slide («Do not be afraid to ask questions in the chat!») is dropped
    const hk = lines.filter(hkLine).length; const title0 = (lines[0] || '').replace(/^[•●▪◦‣\-–*\d.)\s]+/, '').replace(/[’']\s*s\b/i, 's');
    if (lines.length && (HK_HEAD.test(title0) || (lines.length >= 2 && hk / lines.length >= 0.5 && w0(p.text) <= 90))) { out.set(p.page_no, 'housekeeping'); return; }
    { const talk = lines.slice(1).filter((l) => hkLine(l) || ADDRESS.test(l)).length, body = Math.max(1, lines.length - 1); const ws = docWords(p.text); const shared = ws.filter((x) => (seen.get(x) || 0) > 1).length;
      if (pages.length >= 4 && lines.length >= 3 && talk / body >= 0.6 && (!ws.length || shared / ws.length < 0.25) && w0(p.text) <= 90) { out.set(p.page_no, 'housekeeping'); return; } }
    if (hk) { const k2 = lines.filter((l) => !(hkLine(l) && words(l) <= 16)); if (k2.length && k2.length !== lines.length) { p.text = k2.join('\n'); lines = k2; } }
    const w = words(p.text); const body = lines.filter((l) => !FM_HEAD.test(l.replace(/^[•●▪◦‣\-–*\d.)\s]+/, '')));
    if (!lines.length) return;      // an empty page gives nothing anyway (it is not called a cover)
    if (w <= 14 && lines.some((l) => FM_END.test(l.replace(/^[•●▪◦‣\-–*\s]+/, '')))) { out.set(p.page_no, 'closing'); return; }
    if (FM_END.test(head[0] || '') && /^(?:references?|bibliography|further\s+reading|المراجع)/i.test(head[0])) { out.set(p.page_no, 'references'); return; }
    const early = i <= 2; const isHead = (l) => { const t = l.replace(/^[•●▪◦‣\-–*\d.)\s]+/, ''); return FM_HEAD_STRONG.test(t) || (early && FM_HEAD_WEAK.test(t)); };
    const objAt = lines.findIndex(isHead);
    const verbs = lines.filter((l) => FM_VERB.test(l.replace(/^[•●▪◦‣\-–*\d.)\s]+/, ''))).length;
    if (objAt >= 0) { const before = lines.slice(0, objAt).filter((l) => !/^[A-Z\s&,'-]+$/.test(l)); if (objAt <= 2 || words(before.join(' ')) < 25) { out.set(p.page_no, 'objectives'); return; }
      p.text = lines.slice(0, objAt).join('\n'); lines = lines.slice(0, objAt); }      // content first, then an objectives block: the block goes
    if (early && lines.length >= 3 && verbs / lines.length >= 0.6) { out.set(p.page_no, 'objectives'); return; }      // a list of what the students will be able to do (at the start only: «Identify the patient… Explain the procedure…» later on is a procedure)
    const sentences = p.text.split(/(?<=[.!?؟])\s+|\n+/).filter(fmVerbLine).length;      // statements of fact on the page
    if (i === 0 && pages.length > 1 && w <= 40 && (lines.length <= 4 || FM_TITLE.test(p.text) || /https?:\/\/|www\.|\S@\S/.test(p.text)) && (sentences === 0 || (sentences === 1 && FM_TITLE.test(p.text) && lines.length >= 2))) { out.set(p.page_no, 'cover'); return; }      // (five lines or more with no sign of a cover - «Lecture», a course, a link - is a heading over a list or a diagram: content)
    if (i > 0 && w <= 40 && sentences === 0 && /^(?:book\s+cover\b|chapter\s+\d+\b|lecture\s+\d+\b|المحاضرة\s+\S+\s*$|الفصل\s+\S+\s*$)/im.test(p.text)) { out.set(p.page_no, 'cover'); return; }      // a second chapter / lecture inside the same file starts with its own cover
    if (pages.length > 1 && w <= 6 && !lines.some(fmVerbLine) && body.length <= 3 && (i === 0 || i === pages.length - 1)) out.set(p.page_no, i === 0 ? 'cover' : 'closing');
  });
  if (out.size >= pages.length) out.clear();      // never the whole document
  return out;
}
/** pages whose text was READ FROM AN IMAGE (a picture slide, a diagram with labels): when the file has its own slide text, questions come from that text only -
 *  recognised text of a picture is often wrong («Bram» for «Brain», broken Arabic labels). A file that is all pictures (a scanned lecture) keeps them: it has nothing else. */
function imageTextPages(metas) { const ocr = metas.filter((m) => m.ocr), native = metas.filter((m) => !m.ocr && ['ok', 'low_text'].includes(m.status));
  return native.length >= 3 || native.length >= 0.3 * metas.length ? new Set(ocr.map((m) => m.page_no)) : new Set(); }
const IMAGE_TEXT_REASON = 'نص هذه الصفحة مقروء آليًا من صورة (شريحة مصوّرة أو مخطط): الأسئلة تُبنى من نص الشرائح نفسه فقط.';
const FM_REASON = { housekeeping: 'شريحة موجّهة للفصل لا للمادة (ترحيب، تعليمات حضور ودخول، تدوين، أسئلة في المحادثة…): ليست من مادة الدرس.', cover: 'غلاف المحاضرة (العنوان واسم المحاضِر): ليس من مادة الدرس.', objectives: 'أهداف الدرس أو مخططه: ليست من مادة الدرس.', closing: 'شريحة الختام: ليست من مادة الدرس.', references: 'المراجع: ليست من مادة الدرس.' };
// ---- SCANNED pages: text recognition in the browser (tesseract.js, fetched by scripts/fetch_ocr.sh; the host says where: H.ocrBase). Loaded only when a PDF
// has pages that are pictures; the student sees the progress ("قراءة الصفحات المصوّرة… ٣ من ١٠"). Without the files (or on any failure) such pages stay
// "a picture without text" and the page says so - nothing is guessed.
const OCR_MAX_PAGES = 60, OCR_MIN_CONF = 45;
const progress = (detail) => { try { window.dispatchEvent(new CustomEvent('qz-progress', { detail })); } catch { /* old browser */ } };
const OCRW = {};      // one recognition worker per language set, created on first use: English alone reads English pages best (mixing in the Arabic model turned a noisy
// English page into Arabic letters); Arabic pages (and Arabic with English terms) go to the Arabic+English worker
function loadScript(src) { return new Promise((ok, bad) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => { s.remove(); bad(new Error('تعذّر تحميل جزء من الموقع لازم لقراءة الملف؛ تحقق من الإنترنت ثم أعد المحاولة.')); }; document.head.appendChild(s); }); }
function ocrWorker(langs = ['eng']) {
  const k = langs.join('+');
  if (!OCRW[k]) { OCRW[k] = (async () => { const base = H.ocrBase; if (!base) throw new Error('ocr unavailable');
    if (!window.Tesseract) await loadScript(base + 'tesseract.min.js');
    return window.Tesseract.createWorker(langs, 1, { workerPath: base + 'worker.min.js', corePath: base, langPath: base + 'lang', gzip: true, workerBlobURL: false }); })();
    OCRW[k].catch(() => { delete OCRW[k]; }); }
  return OCRW[k];
}
// a photographed / photocopied page has shadows and grey gradients: black text on white, judged against its own neighbourhood (Bradley's adaptive threshold
// over an integral image), reads far better than the page as it is
function binarize(cx, w, h) {
  const img = cx.getImageData(0, 0, w, h), d = img.data, g = new Uint8ClampedArray(w * h), S = new Float64Array((w + 1) * (h + 1));
  for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = (d[j] * 299 + d[j + 1] * 587 + d[j + 2] * 114) / 1000;
  for (let y = 1; y <= h; y++) { let row = 0; for (let x = 1; x <= w; x++) { row += g[(y - 1) * w + x - 1]; S[y * (w + 1) + x] = S[(y - 1) * (w + 1) + x] + row; } }
  const r = Math.max(8, Math.round(Math.min(w, h) / 24));
  for (let y = 0; y < h; y++) { const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) { const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1); const n = (x1 - x0) * (y1 - y0);
      const sum = S[y1 * (w + 1) + x1] - S[y0 * (w + 1) + x1] - S[y1 * (w + 1) + x0] + S[y0 * (w + 1) + x0]; const v = g[y * w + x] * n < sum * 0.85 ? 0 : 255; const j = (y * w + x) * 4; d[j] = d[j + 1] = d[j + 2] = v; d[j + 3] = 255; } }
  cx.putImageData(img, 0, 0);
}
async function ocrPage(pdf, no) {
  const page = await pdf.getPage(no); const vp1 = page.getViewport({ scale: 1 }); const vp = page.getViewport({ scale: Math.max(1, Math.min(3, 1800 / vp1.width)) });
  const c = document.createElement('canvas'); c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height); const cx = c.getContext('2d', { willReadFrequently: true }); await page.render({ canvasContext: cx, viewport: vp }).promise;
  binarize(cx, c.width, c.height);
  const read = async (langs) => { const { data } = await (await ocrWorker(langs)).recognize(c, {}, { text: true, blocks: true }); const lines = [];
    // the speckles at the edge of a photocopy come out as junk words AT THE ENDS of a line ("RES EF"): those are trimmed; a word in the middle is never dropped
    // (that would change the sentence), and a line that was mostly guessed is left out whole
    const bad = (w) => w.confidence < 55 || !/\p{L}{2}|\d/u.test(w.text);
    (data.blocks || []).forEach((b) => (b.paragraphs || []).forEach((pa) => (pa.lines || []).forEach((l) => { let ws = (l.words || []).filter((w) => String(w.text || '').trim());
      while (ws.length && bad(ws[0])) ws = ws.slice(1); while (ws.length && bad(ws[ws.length - 1])) ws = ws.slice(0, -1);
      const mean = ws.length ? ws.reduce((a, w) => a + w.confidence, 0) / ws.length : 0; const t = ws.map((w) => w.text).join(' ').replace(/\s+/g, ' ').trim();
      if (t && mean >= 60 && /\p{L}{2}/u.test(t)) lines.push({ text: t, x0: Math.min(...ws.map((w) => w.bbox.x0)), x1: Math.max(...ws.map((w) => w.bbox.x1)), y: -l.bbox.y0, h: l.bbox.y1 - l.bbox.y0 }); })));
    return { text: lines.length ? E.reflowLines(lines) : '', conf: lines.length ? data.confidence || 0 : 0 }; };
  let r = await read(['eng']);
  if (r.conf < 70) { try { const r2 = await read(['ara', 'eng']); if (r2.conf > r.conf) r = r2; } catch { /* keep the English reading */ } }
  c.width = c.height = 0; return r;
}
/** Text recognition (OCR) is a SUPPORT for when it is really needed: a lecture that is pictures (a scan, photographed pages) has no other text, so its pages are read.
 *  In a file with its own text, a picture slide is NOT recognised: the questions come from the text the file carries (recognised picture text gave «Bram» for
 *  «Brain» and broken Arabic labels as options). */
function ocrNeeded(pages) { const native = pages.filter((p) => (p.text.match(/[\p{L}\p{N}]+/gu) || []).length >= 8).length; return native < 3 && native < 0.3 * pages.length; }
async function ocrScanned(pdf, pages, name) {
  const pictures = pages.filter((p) => !p.text.trim() && p.image_count);
  if (pictures.length && !ocrNeeded(pages)) { pictures.forEach((p) => { p.ocr_skipped = true; }); return; }
  const todo = pictures.slice(0, OCR_MAX_PAGES); if (!todo.length || !H.ocrBase) return;
  progress({ phase: 'ocr-load', name, done: 0, total: todo.length });
  try { await ocrWorker(['eng']); } catch { progress({ phase: 'ocr-done', name }); return; }
  for (let i = 0; i < todo.length; i++) { const p = todo[i];
    try { const r = await ocrPage(pdf, p.page_no); if (r.conf >= OCR_MIN_CONF && r.text.trim()) { p.text = clean(r.text); p.ocr = Math.round(r.conf); } else p.ocr_unclear = true; } catch { p.ocr_unclear = true; }
    progress({ phase: 'ocr', name, done: i + 1, total: todo.length }); }
  progress({ phase: 'ocr-done', name });
}
const SUPS = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹', '+': '⁺', '-': '⁻', '−': '⁻' }, SUBS = { 0: '₀', 1: '₁', 2: '₂', 3: '₃', 4: '₄', 5: '₅', 6: '₆', 7: '₇', 8: '₈', 9: '₉', '+': '₊', '-': '₋', '−': '₋' };
/* A SLIDE OF BOXES AND TABLES, READ IN ITS OWN ORDER: slide software may write a diagram's boxes bottom-up (a real nursing slide gave «Respect for human dignity…»,
 * the last box, first) and each table cell line by line («Fear is» / «relieved» / «Pain is» / …). When the lines go back UP the page, the slide is read by place:
 * each block (the lines of one box or cell: one under the other, side by side with it, the same size) as one piece - its lines joined where the next goes on in
 * small letters - the blocks top to bottom, and a row of them left to right. Returns null when the lines already run down the page (the usual slide). */
function byPlace(lines) {
  const L = lines.filter((l) => l.text.trim() && l.x0 !== Infinity && l.h > 0); if (L.length < 4) return null;
  let ups = 0; for (let i = 1; i < L.length; i++) if (L[i].y > L[i - 1].y + 1.5 * L[i - 1].h) ups++; if (!ups) return null;
  const top = (l) => l.y + l.h, over = (a, b) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) / Math.max(1, Math.min(a.x1 - a.x0, b.x1 - b.x0));
  const blocks = []; for (const l of L.slice().sort((a, b) => top(b) - top(a) || a.x0 - b.x0)) {
    const bl = blocks.find((k) => { const z = k[k.length - 1], gap = z.y - top(l); return gap > -0.3 * z.h && gap < 0.9 * z.h && over(z, l) >= 0.5 && Math.abs(z.h - l.h) <= 0.2 * Math.max(z.h, l.h); });
    if (bl) bl.push(l); else blocks.push([l]); }
  const span = (k) => ({ t: top(k[0]), b: k[k.length - 1].y, x0: Math.min(...k.map((l) => l.x0)), x1: Math.max(...k.map((l) => l.x1)), h: Math.max(...k.map((l) => l.h)) });
  const S = blocks.map((k) => ({ k, ...span(k) })).sort((a, b) => b.t - a.t); const rows = [];
  for (const s of S) { const r = rows[rows.length - 1]; if (r && s.t > r.b + 0.3 * s.h) r.items.push(s); else rows.push({ b: s.b, items: [s] }); if (rows[rows.length - 1].items.length > 1) rows[rows.length - 1].b = Math.min(rows[rows.length - 1].b, s.b); }
  const out = []; for (const r of rows) for (const s of r.items.sort((a, b) => a.x0 - b.x0)) {
    // a word cut by a hyphen at the line end is one word («glome-» / «rular»): the hyphen goes where the block is set with such cuts (two or more); a single one is the word's own («water-» / «soluble»)
    const CUT = /[A-Za-z]{2}-$/, cuts = s.k.filter((l) => CUT.test(l.text.trim())).length, glue = (a, t) => (!CUT.test(a) || !/^[a-z]/.test(t) ? a + ' ' : cuts > 1 && !E.KEEP_HYPHEN.test(a) ? a.slice(0, -1) : a) + t;
    let cur = null; for (const l of s.k) { const t = l.text.replace(/\s+/g, ' ').trim();
      if (cur && /^[a-z(]/.test(t) && !/[.!?:;؟]$/.test(cur.text)) { cur.text = glue(cur.text, t); cur.x1 = Math.max(cur.x1, l.x1); cur.x0 = Math.min(cur.x0, l.x0); cur.y = l.y; }
      else { if (cur) out.push(cur); cur = { text: t, x0: l.x0, x1: l.x1, y: l.y, h: l.h }; } }
    if (cur) out.push({ ...cur, x0: s.x0, x1: s.x1, cell: true }); }
  return out; }
/* THE SIGNS OF A SYMBOL FONT (π, α, ≥, ×) are kept in a PDF as private-use characters, U+F000 + the font's own code, and such a character is left out of the text (fixGlyphs):
 * an equation of a real lecture lost its two π. Which sign a code is depends on the font, so the font's NAME is asked for: Symbol's letters and signs, Wingdings' arrows
 * (PowerPoint makes one of «-->»). A sign that begins its line and may be its bullet is left to be one; a font of another name is read as before. */
const SYMBOLS = new Map(), WINGS = new Map(); { const put = (m, from, l) => [...l].forEach((ch, i) => { if (ch !== ' ') m.set(from + i, ch); });
  put(SYMBOLS, 0xF021, '!∀#∃%&∋()*+,−./0123456789:;<=>?≅ΑΒΧΔΕΦΓΗΙϑΚΛΜΝΟΠΘΡΣΤΥςΩΞΨΖ[∴]⊥_ αβχδεφγηιϕκλμνοπθρστυϖωξψζ{|}~'); put(SYMBOLS, 0xF0A1, 'ϒ′≤/∞ƒ♣♦♥♠↔←↑→↓°±″≥×∝∂•÷≠≡≈…');
  put(SYMBOLS, 0xF0C5, '⊕∅∩∪⊃⊇⊄⊂⊆∈∉∠∇   ∏√·¬∧∨⇔⇐⇑⇒⇓'); put(SYMBOLS, 0xF0E5, '∑'); put(SYMBOLS, 0xF0F2, '∫'); put(WINGS, 0xF0DF, '←→↑↓    ←→↑↓    ←→↑↓↔↕'); }
async function readSigns(pg, items, fonts) { const SIGN = /[\uF021-\uF0FF]/, BULLET = /[←→↑↓↔↕⇐⇑⇒⇓⇔•·*−♣♦♥♠]/; if (!items.some((it) => SIGN.test(it.str || ''))) return;
  try { await pg.getOperatorList(); } catch (_) { return; }      // (a page's fonts are known once it is read for drawing)
  const signs = async (id) => { if (!fonts.has(id)) { const f = await Promise.race([new Promise((ok) => { try { pg.commonObjs.get(id, ok); } catch (_) { ok(null); } }), new Promise((ok) => setTimeout(ok, 2000, null))]);
    const n = String((f && f.name) || '').replace(/^[A-Z]{6}\+/, ''); fonts.set(id, /^Symbol(?:MT|PS|Std)?(?![A-Za-z])/i.test(n) ? SYMBOLS : /^Wingdings(?!\s?\d)/i.test(n) ? WINGS : null); } return fonts.get(id); };
  let y0 = null, ended = true; for (const it of items) { const y = (it.transform || [])[5] || 0, first = ended || y0 == null || Math.abs(y - y0) > 3;
    if (SIGN.test(it.str || '')) { const m = await signs(it.fontName); if (m) it.str = [...it.str].map((ch, k) => { const is = m.get(ch.charCodeAt(0)); return !is || (first && !k && BULLET.test(is)) ? ch : is; }).join(''); }
    if ((it.str || '').trim()) { y0 = y; ended = false; } if (it.hasEOL) ended = true; } }
/* WHAT A PAGE DRAWS, AND WHERE, from its own drawing commands: every picture's place (0-1 of the page, without what a clip cuts away) with its own fineness (its dots
 * across a whole slide's width), and every shape's (a box, an arrow, a chart's bar). What shows a slide's figures (explain_fig.js) knows them for certain, where it could
 * only guess from the slide's dots: measured on lectures made for it, a flow chart of joined boxes was taken for one box of text, a pale drawing was cut short.
 * { im: [[x0, y0, x1, y1, dots]], sh: [[x0, y0, x1, y1, line ? 0 : 1, how many]] }; a picture the maker of the file cut in strips is one, a drawing of thousands of strokes a few, and one
 * that another thing hides (the shadow of a box, a logo under a banner) is none */
const ART_IM = 60, ART_SH = 300;
function artOf(pg, lib, ops, said = null) { const O = lib.OPS, vp = pg.getViewport({ scale: 1 }), W = vp.width, H = vp.height; let m = vp.transform.slice(), clip = [0, 0, W, H], path = null, pend = false, skip = 0, seen = [1, 1], z = 0; const st = [], im = [], sh = [], top = [];
  const mul = (a) => { m = [m[0] * a[0] + m[2] * a[1], m[1] * a[0] + m[3] * a[1], m[0] * a[2] + m[2] * a[3], m[1] * a[2] + m[3] * a[3], m[0] * a[4] + m[2] * a[5] + m[4], m[1] * a[4] + m[3] * a[5] + m[5]]; };
  const box = (x0, y0, x1, y1) => { const P = [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(([x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]), X = P.map((p) => p[0]), Y = P.map((p) => p[1]); return [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)]; };
  const cut = (a, b) => [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])], r = (v) => Math.round(v * 10000) / 10000, share = (q) => [r(q[0] / W), r(q[1] / H), r(q[2] / W), r(q[3] / H)];
  // (the reader's own box of a path leaves its curves out: an oval was a point, a curve where it begins, and a picture cut to an oval was cut to nothing)
  let pen = [0, 0]; const ends = (a, b, c, d) => { const out = [a, d], A = d - a + 3 * (b - c), B = 2 * (a - 2 * b + c), C = b - a, at = (t) => { if (t > 0 && t < 1) { const u = 1 - t; out.push(u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d); } }; if (Math.abs(A) < 1e-9) { if (B) at(-C / B); } else { const D = B * B - 4 * A * C; if (D >= 0) { at((-B + Math.sqrt(D)) / (2 * A)); at((-B - Math.sqrt(D)) / (2 * A)); } } return out; };
  const bent = (F, v, was) => { let [x0, x1, y0, y1] = was, [x, y] = pen, sx = x, sy = y, j = 0; const to = (a, b, c, d, e, f) => { const X = ends(x, a, c, e), Y = ends(y, b, d, f); x0 = Math.min(x0, ...X); x1 = Math.max(x1, ...X); y0 = Math.min(y0, ...Y); y1 = Math.max(y1, ...Y); x = e; y = f; };
    for (const f of F) { const n = v.slice(j, j + 6); if (f === O.moveTo || f === O.lineTo) { [x, y] = n; j += 2; if (f === O.moveTo) { sx = x; sy = y; } } else if (f === O.rectangle) { [x, y] = n; sx = x; sy = y; j += 4; } else if (f === O.curveTo) { to(...n); j += 6; } else if (f === O.curveTo2) { to(x, y, n[0], n[1], n[2], n[3]); j += 4; } else if (f === O.curveTo3) { to(n[0], n[1], n[2], n[3], n[2], n[3]); j += 4; } else if (f === O.closePath) { x = sx; y = sy; } } pen = [x, y]; return [x0, x1, y0, y1]; };
  // (said: { at: [[x, y, turn]] - where each run of words begins, and after how many of the drawn things -, over: [[x0, y0, x1, y1, turn]] - the pictures and the solid shapes })
  let T = { m: [1, 0, 0, 1, 0, 0], x: 0, y: 0, lx: 0, ly: 0, lead: 0, rise: 0, mode: 0 }; const go = (x, y) => { T.x = T.lx += x; T.y = T.ly += y; };
  const save = () => st.push([m, clip, seen, { ...T }]), back = () => { if (st.length) [m, clip, seen, T] = st.pop(); };
  const drawn = (how) => { if (path && how && !skip) { const q = cut(path.q, clip); if (q[2] >= q[0] && q[3] >= q[1]) { sh.push([...share(q), how === 's' && path.n <= 4 && !path.shut ? 0 : 1, 1]); z++; const t = path.k && cut(path.k, clip); if (t && how !== 's' && seen[0] > 0.85 && t[2] >= t[0] && t[3] >= t[1]) top.push([...share(t), z]); } } if (path && pend) clip = cut(clip, path.q); path = null; pend = false; };
  const pic = (w) => { if (skip) return; const c = cut(box(0, 0, 1, 1), clip); if (c[2] - c[0] > 0.5 && c[3] - c[1] > 0.5) im.push([...share(c), Math.min(20000, Math.round((w * W) / (Math.hypot(m[0], m[1]) || 1))), ++z]); }, at = (t, f) => { const keep = m; mul(t); f(); m = keep; };
  ops.fnArray.forEach((f, k) => { const a = ops.argsArray[k];
    switch (f) {
      case O.save: save(); break; case O.restore: back(); break; case O.transform: mul(a); break;
      case O.paintFormXObjectBegin: save(); if (a && a[0] && a[0].length === 6) mul(a[0]); if (a && a[1]) clip = cut(clip, box(a[1][0], a[1][1], a[1][2], a[1][3])); break;
      case O.beginGroup: save(); if (a && a[0] && a[0].matrix) mul(a[0].matrix); break; case O.paintFormXObjectEnd: case O.endGroup: back(); break;
      case O.beginAnnotation: skip++; save(); break; case O.endAnnotation: skip--; back(); break;
      case O.setGState: ((a && a[0]) || []).forEach(([n, v]) => { if (n === 'ca') seen = [v, seen[1]]; if (n === 'CA') seen = [seen[0], v]; }); break;
      case O.constructPath: { const [x0, x1, y0, y1] = bent(a[0], a[1], a[2]), [a0, a1, b0, b1] = a[2], shut = a[0].some((x) => x === O.rectangle || x === O.closePath), wide = (p, q) => (p && q ? [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[2], q[2]), Math.max(p[3], q[3])] : p || q);
        if (!(x1 >= x0 && y1 >= y0 && x1 - x0 < Infinity)) break; const q = box(x0, y0, x1, y1), k = a1 >= a0 && b1 >= b0 ? box(a0, b0, a1, b1) : null; path = path ? { q: wide(path.q, q), k: wide(path.k, k), n: path.n + a[0].length, shut: path.shut || shut } : { q, k, n: a[0].length, shut }; break; }      // (k: what it covers for certain - an oval does not cover its corners)
      case O.clip: case O.eoClip: pend = true; break; case O.endPath: drawn(''); break;
      case O.fill: case O.eoFill: drawn(seen[0] > 0.02 ? 'f' : ''); break; case O.stroke: drawn(seen[1] > 0.02 ? 's' : ''); break;
      case O.closeStroke: case O.fillStroke: case O.eoFillStroke: case O.closeFillStroke: case O.closeEOFillStroke: drawn(Math.max(...seen) > 0.02 ? 'b' : ''); break;
      case O.beginText: Object.assign(T, { m: [1, 0, 0, 1, 0, 0], x: 0, y: 0, lx: 0, ly: 0 }); break; case O.setTextMatrix: Object.assign(T, { m: [...a], x: 0, y: 0, lx: 0, ly: 0 }); break; case O.moveText: go(a[0], a[1]); break;
      case O.setLeading: T.lead = -a[0]; break; case O.setLeadingMoveText: T.lead = a[1]; go(a[0], a[1]); break; case O.nextLine: go(0, T.lead); break; case O.setTextRise: T.rise = a[0]; break; case O.setTextRenderingMode: T.mode = a[0]; break;
      case O.showText: if (said && !skip && T.mode % 4 !== 3 && (a[0] || []).some((q) => q && q.unicode && q.unicode.trim())) { const [p, q, s, t, e, f] = T.m, x = p * T.x + s * (T.y + T.rise) + e, y = q * T.x + t * (T.y + T.rise) + f; said.at.push([(m[0] * x + m[2] * y + m[4]) / W, (m[1] * x + m[3] * y + m[5]) / H, z]); } break;
      case O.shadingFill: if (!skip) sh.push([...share(clip), 1, 1]); break;
      case O.paintImageXObject: pic(a[1]); break; case O.paintInlineImageXObject: pic(a[0].width); break; case O.paintInlineImageXObjectGroup: a[1].forEach((e) => at(e.transform, () => pic(e.w))); break;
      case O.paintImageXObjectRepeat: for (let i = 0; i < a[3].length; i += 2) at([a[1], 0, 0, a[2], a[3][i], a[3][i + 1]], () => pic(1)); break;
      case O.paintImageMaskXObject: case O.paintSolidColorImageMask: pic((a[0] && a[0].width) || 1); break; case O.paintImageMaskXObjectGroup: a[0].forEach((e) => at(e.transform, () => pic(e.width))); break;
      case O.paintImageMaskXObjectRepeat: for (let i = 0; i < a[5].length; i += 2) at([a[1], a[2], a[3], a[4], a[5][i], a[5][i + 1]], () => pic((a[0] && a[0].width) || 1)); break;
      default: } });
  if (said) { said.over = im.map((q) => [...q.slice(0, 4), q[5]]).concat(top); return null; }
  const both = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])], area = (a) => (a[2] - a[0]) * (a[3] - a[1]), apart = (a, b) => Math.max(a[0] - b[2], b[0] - a[2], a[1] - b[3], b[1] - a[3]);
  const strip = (a, b) => { const same = (p, q) => Math.abs(a[p] - b[p]) < 0.002 && Math.abs(a[q] - b[q]) < 0.002; return apart(a, b) < 0.003 && (same(0, 2) || same(1, 3)); };
  const one = (a, b) => [...both(a, b), Math.max(a[4], b[4]), Math.max(a[5], b[5])], largest = (l, n) => (l.length > n ? l.sort((a, b) => area(b) - area(a)).slice(0, n) : l); let I = []; for (const q of im) { const l = I[I.length - 1]; if (l && strip(l, q)) I[I.length - 1] = one(l, q); else I.push(q); }
  I = largest(I, 400); for (let again = true; again;) { again = false; for (let i = 0; i < I.length; i++) for (let j = I.length - 1; j > i; j--) if (strip(I[i], I[j])) { I[i] = one(I[i], I[j]); I.splice(j, 1); again = true; } }
  // (hidden: something larger is drawn over most of it after it, or something a little smaller than it, over its middle: it is the shadow of that)
  const hides = (o, q) => { const c = cut(o, q); if (c[2] <= c[0] || c[3] <= c[1]) return false; const s = area(c) / (area(q) || 1); return (s > 0.6 && area(o) > area(q)) || (s > 0.4 && c[0] - q[0] < 0.025 && q[2] - c[2] < 0.025 && c[1] - q[1] < 0.045 && q[3] - c[3] < 0.045); };
  const after = largest(top, 200).concat(I.map((q) => [...q.slice(0, 4), q[5]])); I = largest(I.filter((q) => !after.some((o) => o[4] > q[5] && hides(o, q))), ART_IM).map((q) => q.slice(0, 5));
  // (strokes drawn one after the other, one upon the other, are of one drawing)
  let S = sh; for (let near = 0.001; S.length > ART_SH && near < 0.2; near *= 2) { const out = []; for (const q of S) { const l = out[out.length - 1]; if (l && area(l) < 0.25 && area(q) < 0.25 && apart(l, q) < near) out[out.length - 1] = [...both(l, q), 1, l[5] + q[5]]; else out.push(q); } S = out; }
  return { im: I, sh: largest(S, ART_SH) }; }
/** a PDF, opened (its reader is loaded when a file is read, not on every visit: ~400 KB less to download first). The bytes are the reader's from then on */
async function openPdf(buf) { if (!window.pdfjsLib) await loadScript(new URL('pdf.min.js', document.baseURI).href);
  const lib = window.pdfjsLib; lib.GlobalWorkerOptions.workerSrc = new URL('pdf.worker.min.js', document.baseURI).href; return lib.getDocument({ data: new Uint8Array(buf) }).promise; }
async function extractPdf(buf, name) {
  const pdf = await openPdf(buf); if (pdf.numPages > 400) throw new Error('عدد الصفحات يتجاوز 400.');
  const pages = [], fonts = new Map(); for (let i = 1; i <= pdf.numPages; i++) pages.push(await readPdfPage(pdf, i, fonts));
  await ocrScanned(pdf, pages, name);
  // the figure reader sees the whole slide, as the student does (its labels where they point)
  Object.defineProperty(pages, 'figureImages', { value: async (no, sharp) => { const b = await pdfPicture(pdf, no, sharp); return b ? [b] : []; } });
  return pages;
}
/** one page as it looks, as a JPEG */
async function pdfPicture(pdf, no, sharp) { const page = await pdf.getPage(no); const vp1 = page.getViewport({ scale: 1 }); const vp = page.getViewport({ scale: sharp ? Math.max(1, Math.min(3.5, SHARP / vp1.width)) : Math.max(1, Math.min(2.5, ASKED / vp1.width)) });
  const c = document.createElement('canvas'); c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height); const cx = c.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, c.width, c.height);
  await page.render({ canvasContext: cx, viewport: vp }).promise; return new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85)); }
/** one page read: its text, where its lines are, what it draws. fonts: the names of the file's fonts, learnt as its pages are read */
async function readPdfPage(pdf, i, fonts) { const lib = window.pdfjsLib;
  const pg = await pdf.getPage(i); const tc = await pg.getTextContent(); await readSigns(pg, tc.items, fonts);
  // visual lines with their geometry, then back into sentences (E.reflowLines): a sentence cut at every line end made half-sentence questions
  const lines = []; let cur = null;
  // THE PIECES OF A LINE: names printed round a picture share a height and so come as one line («Ampulla Isthmus Fundus»); each piece that stands apart from the one before it keeps its own place
  const piece = (l, str, x, w, hgt) => { const b = l.bits[l.bits.length - 1]; if (!str.trim()) { if (b) b.t += ' '; return; } const gap = !b ? 0 : x >= b.x1 - 1 ? x - b.x1 : b.x0 - (x + w); if (b && gap <= 1.2 * hgt && gap > -0.6 * hgt) { b.t += str; b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x + w); } else l.bits.push({ t: str, x0: x, x1: x + w }); };
  // A RAISED OR LOWERED FIGURE («Ca²⁺», «CO₂») is part of its line: read as a line of its own it broke the sentence on the slide in three («Ca» / «2+» / «active
  // transport…», shown «+2» in an Arabic page). A short run of digits / signs, smaller than the line, beside its end, up or down by less than the line height,
  // is written as superscript / subscript characters into that line.
  // An ORDINAL's raised ending («5th», «3rd», «1st») is written into its line as plain letters: read as lines of their own, «on the 1st, 7th, 14th and 28th day»
  // came out «on the 1 day» / «st» / «, 7» / «th» … (the text fix after it, joinOrdinals, mends most of it - not «the 3rd–5th wells», read «the 3rd» / «–5th wells»).
  const attach = (l, it, x, y, w, hgt) => { const s = it.str.trim(); const ord = /^(st|nd|rd|th)$/i.test(s) && /\d$/.test(l ? l.text.trimEnd() : '');
    if (!l || !(ord || /^[0-9+\-−]{1,4}$/.test(s)) || !(hgt > 0 && l.h > 0 && hgt < 0.85 * l.h) || x < l.x0 - 1 || x > l.x1 + 1.5 * l.h) return false;
    const dy = y - l.y; const up = dy > 0.15 * l.h && dy < 0.8 * l.h, down = dy < -0.08 * l.h && dy > -0.55 * l.h; if (!up && !down) return false;
    const add = ord ? s : [...s].map((ch) => (up ? SUPS : SUBS)[ch] || ch).join(''); if (ord) { if (!up) return false; l.text = l.text.trimEnd() + s; } else l.text += add; l.x1 = Math.max(l.x1, x + w); piece(l, add, x, w, l.h); return true; };
  let raised = false;      // the item before was a raised / lowered figure: the empty «end of line» the reader puts after it does not end the sentence
  for (const it of tc.items) { const t = it.transform || [1, 0, 0, 1, 0, 0], x = t[4], y = t[5], w = it.width || 0, hgt = Math.hypot(t[2], t[3]) || it.height || 0;
    if (raised && !it.str.trim()) { if (it.str && cur) cur.text += ' '; continue; }
    if (raised && cur && /^\p{L}/u.test(it.str) && !/\s$/.test(cur.text)) cur.text += ' ';      // «Ca²⁺ active», «CO₂ out»: the word after the figure is a word of its own
    raised = false;
    if (cur && Math.abs(y - cur.y) > 3) { if (attach(cur, it, x, y, w, hgt)) { raised = true; continue; } lines.push(cur); cur = null; }
    if (!cur && lines.length && attach(lines[lines.length - 1], it, x, y, w, hgt)) { cur = lines.pop(); raised = true; continue; }      // (the line before it had ended: it goes on)
    if (!cur) cur = { text: '', x0: Infinity, x1: -Infinity, y, h: 0, bits: [] };
    cur.text += it.str; piece(cur, it.str, x, w, hgt); if (it.str.trim()) { cur.x0 = Math.min(cur.x0, x); cur.x1 = Math.max(cur.x1, x + w); cur.h = Math.max(cur.h, hgt); }
    if (it.hasEOL) { lines.push(cur); cur = null; } }
  if (cur) lines.push(cur);
  // where each line is on the page (0-1 of its width / height, top-left origin): the explanation lights it up on the slide's picture
  let boxes = []; try { const vp = pg.getViewport({ scale: 1 }); const r = (v) => Math.round(Math.max(0, Math.min(1, v)) * 1000) / 1000;
    boxes = lines.filter((l) => l.text.trim() && l.x0 !== Infinity).slice(0, 80).map((l) => { const a = vp.convertToViewportPoint(l.x0, l.y + l.h * 0.85), z = vp.convertToViewportPoint(l.x1, l.y - l.h * 0.25);
      const px = (x) => r(vp.convertToViewportPoint(x, l.y)[0] / vp.width), bits = l.bits.length > 1 && !vp.rotation ? [l.bits.slice(0, 20).map((b) => [b.t.replace(/\s+/g, ' ').trim().slice(0, 120), px(b.x0), px(b.x1)])] : [];      // (its pieces, when it has more than one: [words, x0, x1])
      return [l.text.trim().slice(0, 200), r(Math.min(a[0], z[0]) / vp.width), r(Math.min(a[1], z[1]) / vp.height), r(Math.max(a[0], z[0]) / vp.width), r(Math.max(a[1], z[1]) / vp.height), ...bits]; }); } catch (_) { boxes = []; }
  const reordered = byPlace(lines);
  const text = E.reflowLines((reordered || lines).filter((l) => l.text.trim()).map((l) => (l.x0 === Infinity ? { ...l, x0: 0, x1: 0 } : l)));
  let images = 0, frac = 0, art = null; try { const ops = await pg.getOperatorList(); const O = lib.OPS, PAINT = new Set([O.paintImageXObject, O.paintInlineImageXObject, O.paintJpegXObject].filter((x) => x != null));
    // how much of the page each picture covers (the area of its unit square under the current transform: the product of the transforms' determinants)
    const v = pg.view || [0, 0, 612, 792], area = Math.abs((v[2] - v[0]) * (v[3] - v[1])) || 1; let det = 1; const st = [];
    ops.fnArray.forEach((f, k) => { const a = ops.argsArray[k];
      if (f === O.save) st.push(det); else if (f === O.restore) det = st.length ? st.pop() : 1;
      else if (f === O.transform && a) det *= (a[0] * a[3] - a[1] * a[2]);
      else if (f === O.paintFormXObjectBegin) { st.push(det); const m = a && a[0]; if (m && m.length === 6) det *= (m[0] * m[3] - m[1] * m[2]); }
      else if (f === O.paintFormXObjectEnd) det = st.length ? st.pop() : 1;
      else if (PAINT.has(f)) { images++; frac = Math.max(frac, Math.min(1, Math.abs(det) / area)); } }); try { art = artOf(pg, lib, ops); } catch (_) { art = null; } } catch { /* ignore */ }
  return Object.defineProperties({ page_no: i, text: clean(text), image_count: images, fig_frac: Math.round(frac * 1000) / 1000 }, { boxes: { value: boxes }, art: { value: art }, laid_out: { value: !!reordered } });      // (boxes, art: kept with the slide's picture on this device, not in the page's record)
}
// how wide a slide's picture is: as Claude is shown it, and as the student sees it when the slide carries a picture (an iPad has two dots to a pixel, and the summary brings a part of the
// picture near: at Claude's width it was soft; measured, a slide takes a third more time to keep)
const ASKED = 1400, SHARP = 2000;
/** a picture of a deck as a JPEG (at most `most` px a side; a picture too small to carry labels, or of a kind the browser cannot draw - EMF, WMF - is none). cut: what the lecturer cropped away in PowerPoint (left, top, right, bottom, in shares): the slide does not show it, nor do we. turn: how the slide turns it ([quarter turns, mirrored, upside down]) */
async function asJpeg(blob, most = 1600, cut = [0, 0, 0, 0], turn = [0, 0, 0]) { try { const bmp = await createImageBitmap(blob); const sx = bmp.width * cut[0], sy = bmp.height * cut[1], w = bmp.width - sx - bmp.width * cut[2], h = bmp.height - sy - bmp.height * cut[3]; if (!(Math.min(w, h) >= 120)) return null; const k = Math.min(1, most / Math.max(w, h));
  const c = document.createElement('canvas'), a = Math.round(w * k), b = Math.round(h * k), side = turn[0] % 2; c.width = side ? b : a; c.height = side ? a : b; const cx = c.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, c.width, c.height); cx.translate(c.width / 2, c.height / 2); cx.rotate((turn[0] * Math.PI) / 2); cx.scale(turn[1] ? -1 : 1, turn[2] ? -1 : 1); cx.drawImage(bmp, sx, sy, w, h, -a / 2, -b / 2, a, b);
  return await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85)); } catch { return null; } }
/* A NUMBERED LIST OF A DECK (PowerPoint's «Numbering»: <a:buAutoNum type="alphaUcPeriod"/>) draws its numbers - they are not in the slide's text. Read without them,
 * a lecturer's question lost its «A.» … «D.» (no option the quiz could find), the steps of a procedure their order, and «a)» / «b)» their parts. Written as the slide
 * shows them: 1. / (a) / iv) / A. / أ- … */
const ROMAN = [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']];
const AR_ALPHA = 'أبتثجحخدذرزسشصضطظعغفقكلمنهوي', AR_ABJAD = 'أبجدهوزحطيكلمنسعفصقرشتثخذضظغ';
function autoNum(type, n) { const ty = String(type || ''), alpha = (k) => { let x = ''; for (let m = k; m > 0; m = Math.floor((m - 1) / 26)) x = String.fromCharCode(97 + ((m - 1) % 26)) + x; return x; };
  const roman = (k) => { let x = ''; for (const [v, r] of ROMAN) while (k >= v) { x += r; k -= v; } return x; };
  if (/^arabic(Alpha|Abjad)Dash/.test(ty)) { const a = /Alpha/.test(ty) ? AR_ALPHA : AR_ABJAD; return (a[(n - 1) % a.length] || '') + '-'; }
  let v = /^alpha/.test(ty) ? alpha(n) : /^roman/.test(ty) ? roman(n) : String(n); if (/^(?:alpha|roman)Uc/.test(ty)) v = v.toUpperCase();
  return /ParenBoth$/.test(ty) ? '(' + v + ')' : /ParenR$/.test(ty) ? v + ')' : /Plain$/.test(ty) ? v : /Minus$/.test(ty) ? v + '-' : v + '.'; }
/** the pictures of one slide of a deck, in the order they are drawn, inside groups too: { file, at: its place (0-1), frac: its share of the slide, cut, turn, pic: a picture (not a shape filled with one) }. Its place is its own frame's (a:xfrm): taken from the first «a:ext» there is,
 *  a picture PowerPoint keeps a note with (<a:extLst>, which it writes by itself) had no size and was left out of everything. target: a relation's file; where: the place the layout gives a placeholder */
function pptxPictures(xml, target, W, H, where) { const out = [], kid = (e, n) => (e ? [...e.childNodes].find((c) => c.nodeName === n) : null) || null, num = (e, a) => +((e && e.getAttribute(a)) || 0) || 0, frame = (x) => { const o = kid(x, 'a:off'), e = kid(x, 'a:ext'); return o && e ? { x: num(o, 'x'), y: num(o, 'y'), w: num(e, 'cx'), h: num(e, 'cy') } : null; };
  const walk = (node, sx, sy, dx, dy) => { for (const c of (node && node.childNodes) || []) {
    if (c.nodeName === 'p:grpSp') { const x = kid(kid(c, 'p:grpSpPr'), 'a:xfrm'), f = frame(x) || { x: 0, y: 0, w: 0, h: 0 }, o = kid(x, 'a:chOff'), e = kid(x, 'a:chExt'), kx = f.w && num(e, 'cx') ? f.w / num(e, 'cx') : 1, ky = f.h && num(e, 'cy') ? f.h / num(e, 'cy') : 1; walk(c, sx * kx, sy * ky, dx + sx * (f.x - num(o, 'x') * kx), dy + sy * (f.y - num(o, 'y') * ky)); continue; }
    if (c.nodeName === 'mc:AlternateContent') { const n = out.length; walk(kid(c, 'mc:Choice'), sx, sy, dx, dy); if (out.length === n) walk(kid(c, 'mc:Fallback'), sx, sy, dx, dy); continue; }
    const pic = c.nodeName === 'p:pic', pr = pic || c.nodeName === 'p:sp' ? kid(c, 'p:spPr') : null, fill = pic ? kid(c, 'p:blipFill') : kid(pr, 'a:blipFill'), blip = kid(fill, 'a:blip'), file = blip && target(blip.getAttribute('r:embed')); if (!file) continue;
    const x = kid(pr, 'a:xfrm'), ph = kid(kid(kid(c, pic ? 'p:nvPicPr' : 'p:nvSpPr'), 'p:nvPr'), 'p:ph'), f = frame(x) || (ph && where(ph)); if (!f) continue; const rot = Math.round((((num(x, 'rot') / 60000) % 360) + 360) % 360 / 90) % 4, flip = (a) => /^(?:1|true)$/.test((x && x.getAttribute(a)) || '');
    const sr = kid(fill, 'a:srcRect'), cut = ['l', 't', 'r', 'b'].map((a) => Math.max(0, Math.min(.95, num(sr, a) / 100000))), mx = f.x + f.w / 2, my = f.y + f.h / 2, w = rot % 2 ? f.h : f.w, h = rot % 2 ? f.w : f.h, at = [(dx + sx * (mx - w / 2)) / W, (dy + sy * (my - h / 2)) / H, (dx + sx * (mx + w / 2)) / W, (dy + sy * (my + h / 2)) / H].map((v) => Math.round(v * 10000) / 10000);
    out.push({ file, at, pic, frac: Math.min(1, Math.max(0, (at[2] - at[0]) * (at[3] - at[1]))), ...(cut.some((v) => v) ? { cut } : {}), ...(rot || flip('flipH') || flip('flipV') ? { turn: [rot, flip('flipH'), flip('flipV')] } : {}) }); } };
  walk(xml.getElementsByTagName('p:spTree')[0], 1, 1, 0, 0); return out; }
async function extractPptx(buf) {
  if (!window.JSZip) await loadScript(new URL('jszip.min.js', document.baseURI).href);
  const zip = await window.JSZip.loadAsync(buf); let names = Object.keys(zip.files).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a, b) => +a.match(/\d+/)[0] - +b.match(/\d+/)[0]);
  try {      // the order the presenter set (presentation.xml), not the file numbers: a slide moved in PowerPoint keeps its old file name
    const pres = await zip.files['ppt/presentation.xml'].async('string'), rels = await zip.files['ppt/_rels/presentation.xml.rels'].async('string');
    const target = {}; rels.replace(/<Relationship\b[^>]*>/g, (r) => { const id = (r.match(/\bId="([^"]+)"/) || [])[1], t = (r.match(/\bTarget="([^"]+)"/) || [])[1]; if (id && t) target[id] = 'ppt/' + t.replace(/^\/?(ppt\/)?/, ''); return r; });
    const ordered = [...pres.matchAll(/<p:sldId\b[^>]*\br:id="([^"]+)"/g)].map((m) => target[m[1]]).filter((n) => n && zip.files[n]);
    if (ordered.length) names = ordered;
  } catch (e) { /* no presentation part: file-number order */ }
  if (names.length > 400) throw new Error('عدد الشرائح يتجاوز 400.'); const pages = [];
  let slideW = 12192000, slideH = 6858000; try { const pres = await zip.files['ppt/presentation.xml'].async('string'); const m = pres.match(/<p:sldSz\b[^>]*\bcx="(\d+)"[^>]*\bcy="(\d+)"/); if (m) { slideW = +m[1]; slideH = +m[2]; } } catch (_) { /* the default 16:9 size */ }
  const pics = {}, placed = {}, layouts = new Map();      // slide number -> its large pictures, largest first; -> all of them; the places a layout gives its placeholders
  const partOf = (rels, id) => { const m = id && rels.match(new RegExp(`<Relationship\\b[^>]*\\bId="${id}"[^>]*>`)), t = m && (m[0].match(/\bTarget="([^"]+)"/) || [])[1]; return t ? 'ppt/' + t.replace(/^(\.\.\/)+/, '').replace(/^\/?ppt\//, '') : null; };
  const layoutOf = async (rels) => { const m = rels.match(/\bTarget="[^"]*(slideLayout\d+\.xml)"/); if (!m) return () => null; if (!layouts.has(m[1])) { const by = new Map(); try { const l = new DOMParser().parseFromString(await zip.files['ppt/slideLayouts/' + m[1]].async('string'), 'application/xml');
    for (const ph of l.getElementsByTagName('p:ph')) { const own = ph.parentNode.parentNode.parentNode, x = [...own.childNodes].find((c) => c.nodeName === 'p:spPr'), f = x && [...x.childNodes].find((c) => c.nodeName === 'a:xfrm'), o = f && f.getElementsByTagName('a:off')[0], e = f && f.getElementsByTagName('a:ext')[0]; if (o && e) by.set(ph.getAttribute('idx') || ph.getAttribute('type'), { x: +o.getAttribute('x'), y: +o.getAttribute('y'), w: +e.getAttribute('cx'), h: +e.getAttribute('cy') }); } } catch (_) { /* (its places not told) */ } layouts.set(m[1], by); }
    const by = layouts.get(m[1]); return (ph) => by.get(ph.getAttribute('idx') || ph.getAttribute('type')) || null; };
  for (let i = 0; i < names.length; i++) {
    const xml = new DOMParser().parseFromString(await zip.files[names[i]].async('string'), 'application/xml'); const paras = [];
    // a paragraph's outline level (a:pPr lvl) is the lecture's own hierarchy - a heading and the points under it: a sub-level paragraph is written with its level's bullet sign
    let body = null, nums = new Map();      // (the numbering of each text box: level -> [scheme, number])
    xml.querySelectorAll('p, a\\:p').forEach((p) => { const t = [...p.getElementsByTagName('a:t')].map((x) => x.textContent).join('').trim(); if (!t) return;
      const pr = [...p.childNodes].find((c) => c.nodeName === 'a:pPr'); const lvl = Math.min(4, +((pr && pr.getAttribute('lvl')) || 0));
      if (p.parentNode !== body) { body = p.parentNode; nums = new Map(); }
      const an = pr && [...pr.childNodes].find((c) => c.nodeName === 'a:buAutoNum'); let no = '';
      if (an) { const ty = an.getAttribute('type') || 'arabicPeriod', was = nums.get(lvl); const n = was && was[0] === ty ? was[1] + 1 : Math.max(1, +(an.getAttribute('startAt') || 1)); nums.set(lvl, [ty, n]); no = autoNum(ty, n); }
      for (const k of [...nums.keys()]) if (k > lvl || (!an && k === lvl)) nums.delete(k);      // (a paragraph without its number ends the list of its level; a parent's ends its children's)
      paras.push((lvl ? ['•', '◦', '▪', '‣'][lvl - 1] + ' ' : '') + (no ? no + ' ' : '') + t); });      // one bullet sign per level (the page text is trimmed line by line, so indentation would be lost)
    // a SmartArt diagram and a chart LOOK like pictures but carry real text in their own parts of the file: read without any recognition
    try { const relsName = names[i].replace(/slides\/(slide\d+\.xml)$/, 'slides/_rels/$1.rels'); const rels = zip.files[relsName] ? await zip.files[relsName].async('string') : '';
      const target = (id) => { const m = rels.match(new RegExp(`<Relationship\\b[^>]*\\bId="${id}"[^>]*>`)); const t = m && (m[0].match(/\bTarget="([^"]+)"/) || [])[1]; return t ? 'ppt/' + t.replace(/^(\.\.\/)+/, '').replace(/^\/?ppt\//, '') : null; };
      const partText = async (n, sel) => { if (!n || !zip.files[n]) return []; const d = new DOMParser().parseFromString(await zip.files[n].async('string'), 'application/xml'); return sel(d); };
      for (const rel of xml.getElementsByTagName('dgm:relIds')) { const dm = target(rel.getAttribute('r:dm'));
        const pts = await partText(dm, (d) => [...d.getElementsByTagName('dgm:pt')].filter((pt) => !pt.getAttribute('type') || pt.getAttribute('type') === 'node').map((pt) => [...pt.getElementsByTagName('a:t')].map((x) => x.textContent).join('').trim()).filter(Boolean));
        pts.forEach((t) => paras.push(t)); }
      for (const ch of xml.getElementsByTagName('c:chart')) { const cp = target(ch.getAttribute('r:id'));
        const lines = await partText(cp, (d) => { const title = [...(d.getElementsByTagName('c:title')[0] || { getElementsByTagName: () => [] }).getElementsByTagName('a:t')].map((x) => x.textContent).join('').trim();
          const cats = [...new Set([...d.getElementsByTagName('c:cat')].flatMap((c) => [...c.getElementsByTagName('c:v')].map((v) => v.textContent.trim())).filter((v) => v && !/^-?[\d.,]+$/.test(v)))];
          const series = [...new Set([...d.getElementsByTagName('c:ser')].map((sr) => [...(sr.getElementsByTagName('c:tx')[0] || { getElementsByTagName: () => [] }).getElementsByTagName('c:v')].map((v) => v.textContent.trim()).join(' ')).filter(Boolean))];
          return [title, ...cats.map((c) => '• ' + c), ...(series.length > 1 ? series.map((c) => '• ' + c) : [])].filter(Boolean); });      // one series is the measure, not an item
        lines.forEach((t) => paras.push(t)); } } catch (e) { /* a broken part: the slide's own text is kept */ }
    const images = xml.getElementsByTagName('p:pic').length;
    try { const relsName = names[i].replace(/slides\/(slide\d+\.xml)$/, 'slides/_rels/$1.rels'); const rels = zip.files[relsName] ? await zip.files[relsName].async('string') : ''; placed[i + 1] = pptxPictures(xml, (id) => partOf(rels, id), slideW, slideH, await layoutOf(rels)); } catch (_) { /* a broken part: no picture read */ }
    pages.push({ page_no: i + 1, text: clean([...new Set(paras.length ? paras : [])].length === paras.length ? paras.join('\n') : paras.join('\n')), image_count: images, fig_frac: 0 });
  }
  // (one picture on many slides is the deck's decoration: on six in ten of them; on a quarter, three at least, when it is small or stands at the slide's edge - a logo, a band, a
  // background. Not the lecturer's own figure shown again, nor one that stays on a few slides that follow each other while their words change)
  const on = new Map(); for (const no in placed) for (const x of placed[no]) { if (!on.has(x.file)) on.set(x.file, new Set()); on.get(x.file).add(+no); }
  const decor = (x) => { const l = [...on.get(x.file)], n = l.length, N = names.length, small = x.frac < FIG_MIN_FRAC, edge = x.at[0] < 0.01 || x.at[1] < 0.01 || x.at[2] > 0.99 || x.at[3] > 0.99; return n >= Math.max(3, Math.ceil(N * 0.25)) && (n >= N * 0.6 || small || edge) && (small || n >= N * 0.46 || Math.max(...l) - Math.min(...l) >= n); };
  for (const p of pages) { const l = placed[p.page_no] = (placed[p.page_no] || []).filter((x, i, a) => !decor(x) && a.findIndex((y) => y.file === x.file && String(y.cut) === String(x.cut)) === i).map((x, z) => ({ ...x, z })).sort((a, b) => b.frac - a.frac), big = l.filter((x) => x.pic); p.fig_frac = big.length ? Math.round(big[0].frac * 1000) / 1000 : 0; pics[p.page_no] = big.filter((x) => x.frac >= FIG_MIN_FRAC).slice(0, 2); if (p.fig_frac < FIG_MIN_FRAC && l.some((x) => x.frac >= PIC_LEAST)) Object.defineProperty(p, 'small', { value: true }); }
  Object.defineProperty(pages, 'figureImages', { value: async (no, sharp) => { const out = []; for (const x of pics[no] || []) { const z = zip.files[x.file]; if (!z) continue; const j = await asJpeg(await z.async('blob'), sharp ? SHARP : 1600, x.cut, x.turn); if (j) out.push(j); } return out; } });
  // every picture of a slide, for its page of the explanation's file, the largest first: each with its place (in slide widths, down as across) and the order it is drawn in
  Object.defineProperty(pages, 'slidePictures', { value: async (no) => { const out = []; for (const x of (placed[no] || []).filter((y) => y.frac >= PIC_LEAST).slice(0, 8)) { const z = zip.files[x.file], j = z && (await asJpeg(await z.async('blob'), SHARP, x.cut, x.turn)); if (j) out.push(Object.assign(j, { at: [x.at[0], (x.at[1] * slideH) / slideW, x.at[2], (x.at[3] * slideH) / slideW, x.z] })); } return out; } });
  return pages;
}
// ---- PowerPoint 97-2003 (.ppt): an OLE compound file holding the "PowerPoint Document" stream of binary records. The slides' text is read in
// presentation order (the persist directory of the newest edit maps each slide to its record), one page per slide, like a .pptx.
function cfbStreams(buf) {
  const u8 = new Uint8Array(buf), dv = new DataView(buf); const sig = [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1];
  if (u8.length < 512 || sig.some((b, i) => u8[i] !== b)) throw new Error('ليس ملف PowerPoint قديمًا صالحًا.');
  const ss = 1 << dv.getUint16(30, true), mss = 1 << dv.getUint16(32, true), nFat = dv.getUint32(44, true), dirStart = dv.getUint32(48, true), cutoff = dv.getUint32(56, true);
  const miniFatStart = dv.getUint32(60, true), difStart = dv.getUint32(68, true), nDif = dv.getUint32(72, true);
  const off = (s) => 512 + s * ss; const fatSecs = [];
  for (let i = 0; i < 109 && fatSecs.length < nFat; i++) fatSecs.push(dv.getUint32(76 + i * 4, true));
  for (let d = difStart, k = 0; d < 0xFFFFFFFA && k < nDif && fatSecs.length < nFat; k++) { const per = ss / 4 - 1; for (let i = 0; i < per && fatSecs.length < nFat; i++) fatSecs.push(dv.getUint32(off(d) + i * 4, true)); d = dv.getUint32(off(d) + per * 4, true); }
  const fat = new Uint32Array(fatSecs.length * ss / 4); fatSecs.forEach((s, i) => { for (let j = 0; j < ss / 4; j++) fat[i * ss / 4 + j] = off(s) + j * 4 + 4 <= u8.length ? dv.getUint32(off(s) + j * 4, true) : 0xFFFFFFFE; });
  const chain = (start, table, limit) => { const out = []; for (let s = start, g = 0; s < 0xFFFFFFFA && g < limit; g++) { out.push(s); s = table[s]; if (s === undefined) break; } return out; };
  const read = (start, size) => { const secs = chain(start, fat, (size / ss | 0) + 2 + 1e6 * !size); const o = new Uint8Array(secs.length * ss); secs.forEach((s, i) => o.set(u8.subarray(off(s), off(s) + ss), i * ss)); return size ? o.subarray(0, size) : o; };
  const dir = read(dirStart, 0); const dd = new DataView(dir.buffer, dir.byteOffset, dir.byteLength); const entries = [];
  for (let p = 0; p + 128 <= dir.length; p += 128) { const nl = dd.getUint16(p + 64, true); if (!nl) { entries.push(null); continue; }
    let name = ''; for (let i = 0; i < nl / 2 - 1; i++) name += String.fromCharCode(dd.getUint16(p + i * 2, true));
    entries.push({ name, type: dir[p + 66], start: dd.getUint32(p + 116, true), size: dd.getUint32(p + 120, true) }); }
  const root = entries.find((e) => e && e.type === 5); const mini = root ? read(root.start, root.size) : new Uint8Array(0);
  const mfat = miniFatStart < 0xFFFFFFFA ? (() => { const b = read(miniFatStart, 0); return new Uint32Array(b.buffer, b.byteOffset, b.length / 4); })() : new Uint32Array(0);
  const stream = (name) => { const e = entries.find((x) => x && x.type === 2 && x.name === name); if (!e) return null;
    if (e.size >= cutoff) return read(e.start, e.size);
    const secs = chain(e.start, mfat, e.size / mss + 2); const o = new Uint8Array(secs.length * mss); secs.forEach((s, i) => o.set(mini.subarray(s * mss, s * mss + mss), i * mss)); return o.subarray(0, e.size); };
  return stream;
}
function extractPptBinary(buf) {
  const stream = cfbStreams(buf); const doc = stream('PowerPoint Document'); if (!doc) throw new Error('لا يحتوي الملف على عرض PowerPoint.');
  const dv = new DataView(doc.buffer, doc.byteOffset, doc.byteLength); const N = doc.length;
  const head = (o) => (o + 8 <= N ? { ver: dv.getUint16(o, true) & 0xF, inst: dv.getUint16(o, true) >> 4, type: dv.getUint16(o + 2, true), len: dv.getUint32(o + 4, true) } : null);
  const utf16 = (o, len) => { let s = ''; for (let i = 0; i + 1 < len; i += 2) s += String.fromCharCode(dv.getUint16(o + i, true)); return s; };
  const latin = (o, len) => { let s = ''; for (let i = 0; i < len; i++) s += String.fromCharCode(doc[o + i]); return s; };
  // every text atom under a record, in order (OfficeArt drawing records share the same 8-byte header, so one walk covers the slide and its shapes)
  const texts = (o, out, depth = 0) => { const h = head(o); if (!h || depth > 40) return out; const end = Math.min(N, o + 8 + h.len);
    if (h.type === 0x0FA0) out.push(utf16(o + 8, h.len)); else if (h.type === 0x0FA8) out.push(latin(o + 8, h.len)); else if (h.type === 0x0F9E && h.len >= 4) out.push({ ref: dv.getInt32(o + 8, true) });
    else if (h.ver === 0xF) for (let p = o + 8; p + 8 <= end;) { const c = head(p); if (!c) break; texts(p, out, depth + 1); p += 8 + c.len; }
    return out; };
  // the newest edit's persist directory: persist id -> offset of its record (older edits fill what the newer ones do not override)
  let persist = new Map(), docRef = null;
  try { const cu = stream('Current User'); const cdv = new DataView(cu.buffer, cu.byteOffset, cu.byteLength); let edit = cdv.getUint32(16, true);
    for (let g = 0; g < 200 && edit > 0 && edit < N; g++) { const h = head(edit); if (!h || h.type !== 0x0FF5) break; const b = edit + 8;
      if (docRef == null) docRef = dv.getUint32(b + 16, true); const pd = dv.getUint32(b + 12, true); const ph = head(pd);
      if (ph && ph.type === 0x1772) for (let p = pd + 8; p < pd + 8 + ph.len;) { const w = dv.getUint32(p, true); const id0 = w & 0xFFFFF, n = w >>> 20; p += 4; for (let k = 0; k < n; k++, p += 4) if (!persist.has(id0 + k)) persist.set(id0 + k, dv.getUint32(p, true)); }
      const prev = dv.getUint32(b + 8, true); if (!prev || prev === edit) break; edit = prev; } } catch (e) { persist = new Map(); }
  // the slide list (in presentation order) with each slide's persist id and the placeholder text kept in the list itself
  const findDoc = () => { if (docRef != null && persist.has(docRef)) { const o = persist.get(docRef); const h = head(o); if (h && h.type === 0x03E8) return o; } for (let o = 0; o + 8 <= N;) { const h = head(o); if (!h) break; if (h.type === 0x03E8) return o; o += 8 + h.len; } return -1; };
  const d0 = findDoc(); const slides = [];
  if (d0 >= 0) { const dh = head(d0); for (let p = d0 + 8; p + 8 <= d0 + 8 + dh.len;) { const h = head(p); if (!h) break;
      if (h.type === 0x0FF0 && h.inst === 0) { let cur = null; for (let q = p + 8; q + 8 <= p + 8 + h.len;) { const c = head(q); if (!c) break;
          if (c.type === 0x03F3) { cur = { persistId: dv.getUint32(q + 8, true), list: [] }; slides.push(cur); } else if (cur && c.type === 0x0FA0) cur.list.push(utf16(q + 8, c.len)); else if (cur && c.type === 0x0FA8) cur.list.push(latin(q + 8, c.len));
          q += 8 + c.len; } }
      p += 8 + h.len; } }
  const clean1 = (t) => String(t).replace(/\r|\u000b/g, '\n').replace(/[\u0000-\u0008\u000e-\u001f]/g, '').split('\n').map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const pages = [];
  slides.forEach((s, i) => { const o = persist.get(s.persistId); let parts = [];
    if (o != null && head(o) && head(o).type === 0x03EE) parts = texts(o, []).map((x) => (typeof x === 'string' ? x : s.list[x.ref] || ''));
    const lines = [...parts, ...s.list.filter((t) => !parts.includes(t))].flatMap(clean1);
    pages.push({ page_no: i + 1, text: clean(lines.filter((x) => !/^[*#‹›<>]+$/.test(x)).join('\n')), image_count: 0 }); });      // «*» is the slide-number field
  if (!pages.length) throw new Error('لم يُعثر على شرائح في الملف.');
  return pages;
}
function parseSpec(spec, total) {
  if (spec == null || spec === '' || (Array.isArray(spec) && !spec.length)) return Array.from({ length: total }, (_, i) => i + 1);
  const s = new Set(); if (Array.isArray(spec)) spec.forEach((x) => s.add(+x)); else for (const part of String(spec).trim().split(/[,،;\s]+/)) { if (!part) continue; const m = part.match(/^(\d+)\s*[-–]\s*(\d+)$/);
    if (m) { let a = +m[1], b = +m[2]; if (a > b) [a, b] = [b, a]; for (let x = a; x <= b; x++) s.add(x); } else if (/^\d+$/.test(part)) s.add(+part); else throw new Error('نطاق صفحات غير صالح: ' + part); }
  const bad = [...s].filter((p) => p < 1 || p > total); if (bad.length) throw new Error(`صفحات خارج الملف (١–${total}): ${bad.slice(0, 5)}`); return [...s].sort((a, b) => a - b);
}
function docSummary(d, withPages) {
  const ps = d.pages || []; const by = (st) => ps.filter((p) => p.status === st).map((p) => p.page_no);
  const out = { id: d.id, title: d.title, filename: d.filename, kind: d.kind_, status: d.status, error: d.error, page_count: d.page_count, created_at: d.created_at,
    quality: { ok: ps.filter((p) => p.status === 'ok').length, low_text: by('low_text'), image_only: by('image_only'), empty: by('empty'), garbled: by('garbled'), figures_unread: ps.filter((p) => p.image_count && p.status === 'ok' && !p.ocr).map((p) => p.page_no), read_from_images: ps.filter((p) => p.ocr).map((p) => p.page_no) } };
  if (withPages) out.pages = ps; return out;
}
/** what the tutor, the similar question and the correction are given about ONE question: the question, the student's answer, and the text of the lecture pages it
 *  was taken from (its evidence pages and the page after each, up to three pages) - read back from the store; a file since deleted leaves the quote and explanation */
async function qCtx(x, ans) {
  const txt = (id) => { const o = x.options.find((z) => z.id === id); return o ? o.text : ''; };
  const want = []; (x.evidence || []).forEach((e) => { if (e.doc_id && e.page_no) [e.page_no, e.page_no + 1].forEach((n) => { if (!want.some((w) => w.doc === e.doc_id && w.no === n)) want.push({ doc: e.doc_id, no: n, ref: e.page_no === n ? (e.ref || `p${n}`) : `p${n}` }); }); });
  const pick = want.slice(0, 3); const pages = {};
  try { const got = await getMany(pick.map((w) => K.page(w.doc, w.no))); pick.forEach((w) => { const pg = got[K.page(w.doc, w.no)]; if (pg && pg.text) pages[w.ref] = fixGlyphs(pg.text).slice(0, 3500); }); } catch (_) { /* the quote and explanation are enough */ }
  return { stem: x.stem, options: x.options.map((o) => o.text), chosen: ans.sel ? txt(ans.sel) : null, correct: txt(x.correct_option_id), explanation: x.explanation || '', quote: ((x.evidence || [])[0] || {}).quote || '', pages };
}
const practiceSlide = (t) => { const x = String(t || '').trim(); const m = x.match(/^([^\n]{8,300}\?)\s*\n([\s\S]+)$/); if (!m) return false;
  const rest = m[2].replace(/\s+/g, ' ').trim(); const opts = rest.match(/(?:^|\s)\(?[a-eA-E][.)]\s/g) || []; return opts.length >= 3 && /^\(?[aA][.)]\s/.test(rest) && rest.length <= 600; };
async function loadSource(sources, opts = {}) {
  if (opts.waitFigures) {
    const pending=[];for(const s of sources){const job=FIGJOBS.get(s.document_id);if(!job)continue;const d=await getDoc(K.doc(s.document_id));if(!d)continue;
      const wanted=new Set(parseSpec(s.pages,d.page_count));if(!job.refs||job.refs.some(n=>wanted.has(n)))pending.push(d.id);}
    if (pending.length && opts.meanwhile) { try { opts.meanwhile(await loadSource(sources)); } catch (_) { /* the analysis then starts after the wait, as before */ } }
    await figuresSettled(pending);
  }      // the quiz itself (not the read-ahead) waits a while for pictures still being read (and meanwhile has the text analysed)
  const pages = [], excluded = [];
  for (let di = 0; di < sources.length; di++) { const s = sources[di]; const d = await getDoc(K.doc(s.document_id)); if (!d) throw new Error('ملف غير موجود.'); if (d.status !== 'ready') throw new Error(`الملف «${d.title}» لم تكتمل معالجته.`);
    const wanted = parseSpec(s.pages, d.page_count); const fromImage = imageTextPages(d.pages || []); const figOk = (m) => !!(m && m.figure_lines);      // a slide of a picture only, whose labels Claude read
    const usable = wanted.filter((no) => { const meta = d.pages.find((p) => p.page_no === no); return meta && (['ok', 'low_text'].includes(meta.status) || figOk(meta)) && !fromImage.has(no); });
    const texts = await getMany(usable.map((no) => K.page(d.id, no)));
    for (const no of wanted) { const meta = d.pages.find((p) => p.page_no === no); const ref = `d${di + 1}p${no}`;
      if (!meta || !(['ok', 'low_text'].includes(meta.status) || figOk(meta))) { excluded.push({ ref, document: d.title, page: no, status: meta ? meta.status : 'missing', reason: (meta && meta.notes) || 'غير مقروءة' }); continue; }
      if (fromImage.has(no)) { excluded.push({ ref, document: d.title, page: no, status: 'image_text', reason: IMAGE_TEXT_REASON }); continue; }
      const pg = texts[K.page(d.id, no)]; pages.push({ ref, doc_id: d.id, doc_title: d.title, page_no: no, text: pg ? fixGlyphs(pg.text) : '', status: meta.status, ...(pg && Array.isArray(pg.fig) && pg.fig.length ? { fig: pg.fig } : {}) }); }      // (files read before the glyph fix: cleaned here too)
    // the cover, the objectives / outline and the closing of THIS document are not lecture content: no question or card is made from them
    const mine = pages.filter((p) => p.doc_id === d.id); const fm = frontMatter(mine);      // (also removes, in place, the lines that only name the lecturer or the institution)
    for (const p of mine) { if (fm.has(p.page_no)) { excluded.push({ ref: p.ref, document: d.title, page: p.page_no, status: 'front_matter', reason: FM_REASON[fm.get(p.page_no)] }); pages.splice(pages.indexOf(p), 1); } }
    // A PRACTICE QUESTION ON A SLIDE («Which layer of the skin contains blood vessels…?» and its options a-d, nothing else) teaches nothing to ask: a real lecture's three
    // such slides were planned as slots Claude refused («the page is only a practice question»), and one became a «section» the coverage said was never asked
    for (const p of pages.filter((x) => x.doc_id === d.id)) if (practiceSlide(p.text)) { excluded.push({ ref: p.ref, document: d.title, page: p.page_no, status: 'practice', reason: 'سؤال تدريب على الشريحة (سؤال وخياراته فقط): ليس من مادة الدرس.' }); pages.splice(pages.indexOf(p), 1); } }
  return { pages, excluded };
}
/* ---- THE FIGURE READER (reading a lecture, Claude edition): a slide that carries a large picture (a sixth of it or more - not a logo, not the template's
 * decoration) is shown to Claude, which judges whether the picture holds lecture information the slide's text lacks and copies only what is written in it; a second
 * look confirms every line (engine.js readFigure). What passes is added to that slide's text, so the reading, the plan and the questions see it, and a question
 * quoting it quotes the slide. The cover, the objectives and the closing are not looked at; a page read by text recognition is not looked at again. */
// a slide is shown only when its picture is large AND its own text is thin (under FIG_THIN words: a title, a label or two) - where the lesson is in the picture;
// a slide whose text already teaches is not (its questions come from its text). Read side by side; the reading of the lecture waits at most FIG_WAIT_MS from the upload.
// ALL OF THEM, AND IN TIME FOR THE QUIZ: a real 76-slide lecture had 24 such slides; a slide could start being read only in the first minute, so the twelve
// in its second half were never read - and the quiz, made five seconds after the upload, waited 45 s, got none of the twelve that were read (the first came at
// 48 s) and was written from the text alone.
// Now every one is read (a new one starts within FIG_BUDGET_MS), and a quiz made at once waits for them up to FIG_WAIT_MS from the upload - while it waits,
// the lecture's text is analysed (loadSource's `meanwhile`), so the wait costs only what the pictures take beyond that.
const PIC_LEAST = 0.015;      // (a picture on less of the slide than this is an icon)
const FIG_MIN_FRAC = 0.06, FIG_THIN = 30, FIG_MAX_PAGES = 24, FIG_BUDGET_MS = 240000, FIG_WAIT_MS = 150000;
const FIGJOBS = new Map();      // doc id -> { t0, p }: its figures being read (this visit)
const wordsOf = (t) => (String(t || '').match(/\p{L}[\p{L}\p{N}'’-]*/gu) || []).length;
// A SCATTERED slide (a PDF's diagram of text boxes, a table, columns): its text comes back as many short pieces that are not list points («Respiratory»,
// «Acidosis», «which a», «of cortex.») - its meaning is in the arrangement, so the layout reader restates it (a real renal lecture lost four sections to this)
const BULLET = /^(\d{1,2}[.)]|[•▪◦●‣\-–*\uf0a7\uf0d8])\s*/;
function scattered(text) { const ls = String(text || '').split('\n').map((x) => x.trim()).filter(Boolean); if (ls.length < 6) return false;
  const frag = ls.filter((l) => !BULLET.test(l) && wordsOf(l) <= 3).length; return frag >= 5 && frag / ls.length >= 0.4; }
// ...and only when the owner's reader approves little of it (at most FIG_LAYOUT_OK words of taught text): a scattered slide whose pieces still read as sentences
// is written from as it is (a real 66-slide lecture: 37 scattered slides, 15 of them with almost nothing approved - its four uncovered sections among them)
const FIG_LAYOUT_OK = 15;
const approvedWords = (text) => { const O = ownerRules(); if (!O) return 0; try { return O.readPages([O.pageFromText(1, text)], 'lecture').units.filter((u) => u.decision === 'include').reduce((n, u) => n + wordsOf(u.text), 0); } catch (_) { return 0; } };
function figureCandidates(pages, kind) { const fm = frontMatter(pages.map((p) => ({ ref: 'p' + p.page_no, page_no: p.page_no, text: p.text })));
  const out = []; for (const p of pages) { if (p.ocr || fm.has(p.page_no)) continue;
    if (kind === 'pdf' && scattered(p.text)) { const ok = approvedWords(p.text); if (ok <= FIG_LAYOUT_OK) out.push(Object.assign(p, { fig_mode: 'layout', fig_rank: ok })); continue; }      // the slide as it is drawn is what the reader needs (a PDF page is rendered whole)
    if ((p.fig_frac || 0) >= FIG_MIN_FRAC && wordsOf(p.text) < FIG_THIN) out.push(Object.assign(p, { fig_mode: 'figure', fig_rank: 0 })); }
  return out.sort((a, b) => a.fig_rank - b.fig_rank || a.page_no - b.page_no).slice(0, FIG_MAX_PAGES).sort((a, b) => a.page_no - b.page_no); }      // over the cap: the slides with least approved text first
/** the figures of these files still being read: waited for, at most until FIG_WAIT_MS after their upload (what is read later counts for the next quiz) */
async function figuresSettled(ids) { const own = [...new Set(ids)].filter((id) => FIGJOBS.has(id)), jobs = own.map((id) => FIGJOBS.get(id)); if (!jobs.length) return;
  own.forEach((id) => FIGWAIT.set(id, (FIGWAIT.get(id) || 0) + 1));
  try { await Promise.all(jobs.map((j) => Promise.race([j.p, new Promise((r) => setTimeout(r, Math.max(0, j.t0 + FIG_WAIT_MS - Date.now())))]))); }
  finally { own.forEach((id) => { const n = (FIGWAIT.get(id) || 1) - 1; if (n > 0) FIGWAIT.set(id, n); else FIGWAIT.delete(id); }); } }
// a quiz waiting for a file's pictures (doc id -> how many): while one waits, they are read as the quiz's own requests; once no quiz waits for them (what is read
// later is for the next quiz and the slides' explanations), they go in the account's idle capacity only - they no longer take turns from the questions being written
const FIGWAIT = new Map();
async function unstick(d) { if (d && d.status === 'processing' && d.figures_pending && !FIGJOBS.has(d.id)) { delete d.figures_pending; const ok = usableOf(d); Object.assign(d, { status: ok ? 'ready' : 'unreadable' }); await putDoc(K.doc(d.id), d).catch(() => {}); } }
const usableOf = (d) => (d.pages || []).some((p) => ['ok', 'low_text'].includes(p.status) || p.figure_lines);
/** a page with the lines read in its picture after its own text (what the questions are written and checked on) */
const withFig = (p) => (p.fig && p.fig.length ? { ...p, text: (p.text ? p.text + '\n' : '') + p.fig.join('\n') } : p);
/* THE ANALYSIS of a lecture: its text as read (cached on that text - the read-ahead and the quiz share it), and, beside it, a small analysis of the slides whose
 * pictures were read (cached on those slides with their lines). Their objectives join the lecture's, so the plan gives those slides their questions. */
async function analyseAll(src, st, sec) { const fp = src.pages.filter((p) => p.fig && p.fig.length).map(withFig);
  const [A, B] = await Promise.all([analyseCached(preRead(src), st, sec), fp.length ? analyseCached(fp, st, sec).catch(() => null) : null]);
  if (B && B.objectives && B.objectives.length) { const have = new Set(A.objectives.map((o) => o.id)); B.objectives.forEach((o) => { let oid = 'fig_' + o.id; while (have.has(oid)) oid += '_'; have.add(oid); A.objectives.push({ ...o, id: oid }); }); }
  return A; }
async function readFigures(d, pages, todo) {
  const t0 = Date.now(); let done = 0, stop = false; const added = []; const at = new Map(pages.map((p, i) => [p.page_no, i]));
  const fl = Object.create(llm); fl.json = (t, sy, pr, o) => llm.json(t, sy, pr, { ...(o || {}), low: !FIGWAIT.has(d.id) });      // (low: only while a quiz is made that is not waiting for them - see FIGWAIT)
  progress({ phase: 'figures', name: d.filename, done: 0, total: todo.length });
  await E.mapLimit(todo, Math.max(1, Math.min(8, H.concurrency || 3)), async (p) => {
    if (!stop && Date.now() - t0 < FIG_BUDGET_MS && !GONE.has(d.id)) {
      try { const imgs = await pages.figureImages(p.page_no);
        if (imgs.length) { const i = at.get(p.page_no); const r = await E.readFigure(fl, { title: d.title, page_no: p.page_no, text: p.text, before: i > 0 ? pages[i - 1].text : '', after: (pages[i + 1] || {}).text || '' }, imgs, p.fig_mode);
          if (r.lines.length && !GONE.has(d.id)) { added.push({ page_no: p.page_no, lines: r.lines.length });
            await putDoc(K.page(d.id, p.page_no), { kind: 'page', doc: d.id, page_no: p.page_no, text: p.text, fig: r.lines, at: nowS() });
            const m = d.pages.find((x) => x.page_no === p.page_no); if (m) Object.assign(m, { figure_lines: r.lines.length, notes: 'أُضيف إلى نص الصفحة ما كُتب في صورتها.' }); } } }
      catch (e) { if (e && (e.code === 'quota' || e.code === 'images_unavailable' || e.code === 'not_granted' || e.code === 'need_copy')) stop = true; } }
    progress({ phase: 'figures', name: d.filename, done: ++done, total: todo.length }); });
  if (GONE.has(d.id) || !(await getDoc(K.doc(d.id)))) return;      // deleted meanwhile
  Object.assign(d, { figures: { looked: todo.length, added, ms: Date.now() - t0 } }); if (added.length && d.status === 'unreadable') Object.assign(d, { status: 'ready', error: null });      // a lecture of pictures whose labels were read is usable
  await putDoc(K.doc(d.id), d);
  // what the pictures added is analysed now, in the background (a small analysis of those slides only, kept like any other): the quiz then finds it ready
  if (added.length) prepareAnalysis({ sources: [{ document_id: d.id, pages: null }] }, await platform()).catch(() => {});
}
/* ---- THE SLIDES AS THEY LOOK, kept on this device: a slide with a large picture is kept as an image when its file is read (in the background), so the
 * explanation shows the slide itself and Claude, explaining it, SEES its pictures. In the browser's own storage (IndexedDB) - not the claude.ai store, which is
 * shared by every viewer of the page and holds 256 KB a document; another device simply shows the slide's text. */
const SLIDE_IMG_MAX = 150; let SIMG = null;
// THE CONNECTION IS REOPENED: Safari closes a page's database connection while the iPad sleeps (a student came back after a day and no slide showed its picture
// until the page was reloaded - the same fault shared/stores.js had with the files). A connection the browser closed is forgotten, and a call that meets a
// closed one opens a new connection and is tried once more.
function simg() { if (SIMG) return SIMG; const p = new Promise((res, rej) => { const r = indexedDB.open('qz-slides', 1); r.onupgradeneeded = () => r.result.createObjectStore('img');
  r.onsuccess = () => { const d = r.result; d.onclose = () => { if (SIMG === p) SIMG = null; }; d.onversionchange = () => { d.close(); if (SIMG === p) SIMG = null; }; res(d); }; r.onerror = () => rej(r.error); });
  SIMG = p; p.catch(() => { if (SIMG === p) SIMG = null; }); return p; }
const simgLost = (e) => !!e && (['InvalidStateError', 'TransactionInactiveError', 'UnknownError', 'AbortError'].includes(e.name) || /connection is closing|connection was closed|backing store/i.test(String(e.message || '')));
async function simgDo(mode, fn, again = true) { const db = await simg();
  try { return await new Promise((res, rej) => { const t = db.transaction('img', mode); let out; const q = fn(t.objectStore('img')); if (q) q.onsuccess = () => { out = q.result; }; t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); }); }
  catch (e) { if (again && simgLost(e)) { if (SIMG) { const cur = await SIMG.catch(() => null); if (cur === db) SIMG = null; } return simgDo(mode, fn, false); } throw e; } }
// kept as BYTES, not as a Blob: Safari (iPhone) keeps a Blob in IndexedDB and later cannot read it back - the slide no longer showed and Claude refused it
// (image_rejected); an older entry kept as a Blob is read once and rewritten as bytes
const slideImgPut = async (k, blob, pic, boxes, art, others) => { try { const buf = await blob.arrayBuffer(), more = []; for (const x of others || []) more.push({ type: x.type || 'image/jpeg', buf: await x.arrayBuffer(), at: x.at }); if (buf.byteLength) await simgDo('readwrite', (st) => st.put({ type: blob.type || 'image/jpeg', buf, pic: pic !== false, ...(boxes && boxes.length ? { boxes, bits: 1 } : {}), ...(art ? { art } : {}), ...(blob.at ? { at: blob.at } : {}), ...(more.length ? { more } : {}) }, k)); } catch (_) { /* no room: the text is shown */ } };      // (bits: its lines are kept with their pieces; at, more: a deck's picture with its place on the slide, and the slide's others)
async function slideImgGet(k) { const v = await simgDo('readonly', (st) => st.get(k)).catch(() => null); if (!v) return null;
  let b = null; try { const buf = v instanceof Blob ? await v.arrayBuffer() : v.buf; if (buf && buf.byteLength) b = new Blob([buf], { type: v.type || 'image/jpeg' }); } catch (_) { b = null; }
  if (!b) { simgDo('readwrite', (st) => st.delete(k)).catch(() => {}); return null; }      // its bytes are gone (only a new upload of the file brings the slide back)
  b.pic = v instanceof Blob || v.pic !== false; b.boxes = (!(v instanceof Blob) && v.boxes) || null; b.art = (!(v instanceof Blob) && v.art) || null; b.at = v.at || null; b.more = v.more || []; b.bits = v.bits === 1;      // pic: the slide carries a picture (Claude is shown it); a slide of text only is shown to the student, its text is what Claude reads
  if (v instanceof Blob) slideImgPut(k, b, true); return b; }
/** a slide's picture as Claude is shown it: no wider than it was read at (the student's is sharper; what is sent stays as light as it was) */
async function slideImgAsk(k) { const b = await slideImgGet(k); if (!b || typeof createImageBitmap === 'undefined') return b; try { const bmp = await createImageBitmap(b), w = bmp.width; if (w <= 1600) { bmp.close(); return b; } const c = document.createElement('canvas'); c.width = ASKED; c.height = Math.round(bmp.height * ASKED / w); c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); bmp.close();
  const s = await new Promise((r) => c.toBlob(r, 'image/jpeg', .85)); return s ? Object.assign(s, { pic: b.pic, boxes: b.boxes, bits: b.bits }) : b; } catch (_) { return b; } }
// (`<lecture>:s<slide>`: a deck's slide with small pictures only - for its page of the explanation's file; everything else goes by the plain keys)
const slideImgAll = (doc) => simgDo('readonly', (st) => st.getAllKeys(IDBKeyRange.bound(doc + ':', doc + ':\uffff'))).catch(() => []), slideImgKeys = async (doc) => (await slideImgAll(doc)).filter((k) => !/:s\d+$/.test(k)), slideImgSmall = async (doc) => (await slideImgAll(doc)).filter((k) => /:s\d+$/.test(k)).map((k) => +k.split(':s').pop());
const slideImgDrop = (doc) => simgDo('readwrite', (st) => st.delete(IDBKeyRange.bound(doc + ':', doc + ':\uffff'))).catch(() => {});
// EVERY slide is kept as it looks (a PDF page is rendered whole; a PowerPoint slide has no renderer here, so its picture is kept when it has one), in order;
// only a slide with a large picture or a scattered layout is marked `pic` - those are the ones Claude is shown when it explains them
// The slides with pictures go first, and the explanation waits for them (SIMGJOBS, a short while): a slide explained before its picture was kept would be
// explained - and kept - without Claude seeing it
// THE PICTURES KEPT FOR GOOD: the browser is asked (once a visit, when a lecture's pictures are kept or its explanation is opened) not to empty this site's store
// by itself - by default it may, to free room or after days unused (a student's pictures were gone after leaving the iPad a day). Asking changes nothing in
// the site; the browser decides (it may say no, or not allow it inside claude.ai's page: then all stays as it was). What it answered is noted on this device
// only (localStorage), for the owner's page - never in the account
const PERSIST_NOTE = 'qz_persist'; let persistAsked = false;
function askPersist() { if (persistAsked) return; persistAsked = true;
  const note = (state) => { try { localStorage.setItem(PERSIST_NOTE, JSON.stringify({ state, at: nowS() })); } catch (_) { /* storage blocked: nothing noted */ } };
  try { const st = typeof navigator !== 'undefined' ? navigator.storage : null; if (!st || typeof st.persist !== 'function') { note('unsupported'); return; }
    Promise.resolve(typeof st.persisted === 'function' ? st.persisted() : false).then((already) => (already ? true : st.persist()))
      .then((ok) => note(ok ? 'granted' : 'denied'), () => note('error')); } catch (_) { note('error'); } }      // (never awaited: nothing waits for the browser's answer)
const SIMGJOBS = new Map(), SIMGBUSY = new Set(), SIMGPEND = new Map();      // (BUSY: the file's pictures are still being kept - none there yet is not «gone»; PEND: page -> a picture slide? for each slide not kept yet)
const picOf = (x) => (x.fig_frac || 0) >= FIG_MIN_FRAC || x.fig_mode === 'layout' || !!x.laid_out;      // (laid_out: boxes / a table read by place - Claude takes their arrangement from the picture)
async function keepSlideImages(id, pages, kind) { if (typeof indexedDB === 'undefined' || !pages.figureImages) return; askPersist();
  const keep = async (list) => { for (const p of list) { if (GONE.has(id)) return;
    try { const [b, ...more] = pages.slidePictures ? await pages.slidePictures(p.page_no) : await pages.figureImages(p.page_no, picOf(p)); if (b) await slideImgPut(id + (p.small ? ':s' : ':') + p.page_no, b, picOf(p), kind === 'pdf' ? p.boxes : null, p.art, more); } catch (_) { /* that slide shows its text */ }
    const pend = SIMGPEND.get(id); if (pend) pend.delete(p.page_no); } };
  const all = pages.filter((x) => kind === 'pdf' || picOf(x) || x.small).slice(0, SLIDE_IMG_MAX);
  SIMGBUSY.add(id); SIMGPEND.set(id, new Map(all.map((x) => [x.page_no, picOf(x)])));
  try { const first = keep(all.filter(picOf)).finally(() => SIMGJOBS.delete(id)); SIMGJOBS.set(id, first); await first;
    await keep(all.filter((x) => !picOf(x))); await allKept(id, kind); } finally { SIMGBUSY.delete(id); SIMGPEND.delete(id); } }
// THE PICTURES BROUGHT BACK BY HAND: Safari empties a site's store on the iPad after a while (a student found every slide as text only, a day after) - the lecture's
// text is kept on the account, its pictures only on the device. The same file chosen again gives the SAME lecture its pictures back (its quizzes, explanations and
// progress untouched; no second copy of the lecture). Only that file: its slides must read as the lecture's. It is kept from then on (below): asked for once.
const fileKind = (name, buf) => { const lower = String(name || '').toLowerCase(), head = new Uint8Array(buf.slice(0, 4)), sig = String.fromCharCode(...head);
  return sig.startsWith('%PDF') && lower.endsWith('.pdf') ? 'pdf' : sig.startsWith('PK') && lower.endsWith('.pptx') ? 'pptx' : head[0] === 0xD0 && head[1] === 0xCF && head[2] === 0x11 && head[3] === 0xE0 && lower.endsWith('.ppt') ? 'ppt' : null; };
async function restoreSlideImages(docId, f) {
  const d = await getDoc(K.doc(docId)); if (!d || hidden(docId)) return ER(404, 'not_found', 'الملف غير موجود.'); if (!f || !f.arrayBuffer) return ER(422, 'validation', 'لا يوجد ملف.');
  if (d.kind_ === 'ppt') return ER(422, 'no_pictures', 'ملفات PowerPoint القديمة (.ppt) لا تُحفظ صور شرائحها.'); if (BACK.has(docId)) await BACK.get(docId);
  const buf = await f.arrayBuffer(); const kind = fileKind(f.name, buf); if (!kind || kind !== d.kind_) return ER(422, 'not_same', 'هذا ليس ملف المحاضرة نفسه — اختر الملف الذي رفعته لهذه المحاضرة.');
  let pages; try { pages = kind === 'pdf' ? await extractPdf(buf, f.name) : await extractPptx(buf); } catch (e) { return ER(422, 'extract_failed', 'تعذّرت قراءة الملف: ' + e.message); }
  stripBoiler(pages); const norm = (t) => String(t || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const kept = (await Promise.all(d.pages.map((x) => getDoc(K.page(docId, x.page_no)).catch(() => null)))).filter((x) => x && norm(x.text));
  // (a lecture uploaded long ago was read by an earlier version of the reader: a line in another place, or left out. So a slide's words are compared, not its text)
  const bag = (t) => { const m = new Map(); norm(t).split(' ').forEach((w) => { if (w) m.set(w, (m.get(w) || 0) + 1); }); return m; }, many = (m) => [...m.values()].reduce((a, v) => a + v, 0);
  const alike = (a, b) => { const A = bag(a), B = bag(b), n = many(A), m = many(B); let c = 0; A.forEach((v, w) => { c += Math.min(v, B.get(w) || 0); }); return c > 0 && c >= Math.min(n, m) * .75 && c >= Math.max(n, m) * .45; };
  const byNo = new Map(pages.map((x) => [x.page_no, x.text])); const same = kept.filter((x) => alike(x.text, byNo.get(x.page_no))).length;
  if (pages.length !== d.pages.length || !kept.length || same < Math.ceil(kept.length * .75)) return ER(422, 'not_same', 'هذا ليس ملف المحاضرة نفسه — اختر الملف الذي رفعته لهذه المحاضرة.');
  closeFile(docId); await fileKeep(docId, kind, await f.arrayBuffer()); await slideImgDrop(docId); await keepSlideImages(docId, pages, kind); fileSend(docId, kind, f);
  const n = (await slideImgAll(docId)).length; if (n) TRIED.delete(docId); return n ? J({ ok: true, pictures: n }) : ER(507, 'no_room', 'لم تُحفظ الصور على هذا الجهاز (لا مساحة كافية).'); }
/* ---- THE LECTURE'S OWN FILE, KEPT. The slides' pictures live on the device only, and the iPad empties a page's store after a day or so: the explanation's PDF came out with its words alone
 * and said nothing of it, and Claude explained a later day's slides without seeing them. So the file itself is kept: on this device (its figures are drawn from it again, as fine as the PDF
 * wants them) and, where the host can (QZ_HOST.files: the owner's page on claude.ai), in the account, where no browser empties it. The pictures then come back by themselves, the slide on
 * screen first, on whatever device the lecture is opened. Deleting the lecture deletes its file, here and there. */
const FK = (id) => 'file:' + id, LF = (id) => 'lfile_' + id, FILES_MAX = 240 * 1048576;      // (LF: in the account, which assets it is kept in)
const filesOn = () => simgDo('readonly', (st) => st.get('files')).then((v) => v || {}).catch(() => ({}));      // the files this device has: { lecture: { bytes, at, sent: the account has it, full: its pictures are all kept } }
const filesNote = (f) => serial('files', async () => { const l = await filesOn(); f(l); await simgDo('readwrite', (st) => st.put(l, 'files')); }).catch(() => {});
const fileHere = (id) => simgDo('readonly', (st) => st.get(FK(id))).then((v) => (v && v.buf && v.buf.byteLength ? v : null)).catch(() => null);
const fileDrop = async (id) => { await simgDo('readwrite', (st) => st.delete(FK(id))).catch(() => {}); await filesNote((m) => { delete m[id]; }); };
/** on this device. Room is made by the others: first those the account has, the oldest first */
async function fileKeep(id, kind, buf, sent) { if (typeof indexedDB === 'undefined') return false;
  try { const l = await filesOn(), others = Object.keys(l).filter((k) => k !== id).sort((a, b) => (l[b].sent || 0) - (l[a].sent || 0) || l[a].at - l[b].at); let sum = others.reduce((a, k) => a + l[k].bytes, buf.byteLength); for (const k of others) { if (sum <= FILES_MAX) break; sum -= l[k].bytes; await fileDrop(k); }
    await simgDo('readwrite', (st) => st.put({ kind, buf }, FK(id))); await filesNote((m) => { m[id] = { ...(m[id] || {}), bytes: buf.byteLength, at: nowS(), ...(sent ? { sent: 1 } : {}) }; }); return true; } catch (_) { return false; } }      // (no room here: the account's, or the same file chosen again)
/** { kind, buf }: from this device, else from the account; null where neither has it */
async function fileOf(id) { const here = await fileHere(id); if (here) return here; const r = H.files ? await getDoc(LF(id)).catch(() => null) : null; if (!r) return null;
  let buf = null; try { buf = await H.files.get(r.ids); } catch (e) { if (e && e.code === 'gone') await delDoc(LF(id)).catch(() => {}); } if (!buf || buf.byteLength !== r.bytes) return null; await fileKeep(id, r.type, buf, true); return { kind: r.type, buf }; }
const fileKnown = async (id) => !!(await filesOn())[id] || !!(H.files && (await getDoc(LF(id)).catch(() => null)));
const SENDS = new Map();
/** into the account, in the background, one file at a time and never while a quiz is being made: once; cut short (the page closed), it is taken up again at the next visit (filesSweep). kind, f: the file in hand, where this device could not keep it */
function fileSend(id, kind, f) { if (!H.files) return Promise.resolve(); if (SENDS.has(id)) return SENDS.get(id); const has = () => filesNote((m) => { if (m[id]) m[id].sent = 1; });
  const job = serial('send', async () => { if (hidden(id) || !(await H.files.ready())) return; for (let n = 0; JOBS.size && n < 300; n++) await sleep(1000); if (await getDoc(LF(id)).catch(() => null)) { await has(); return; } const x = (await fileHere(id)) || (f ? { kind, buf: await f.arrayBuffer() } : null); if (!x) return;
    const ids = await H.files.put(x.buf); if (!ids) return; try { if (hidden(id) || !(await getDoc(K.doc(id)))) throw new Error('deleted'); await putDoc(LF(id), { kind: 'lfile', id: LF(id), doc: id, type: x.kind, ids, bytes: x.buf.byteLength, pics: (await slideImgAll(id)).length, at: nowS() }); } catch (_) { await H.files.drop(ids); return; }
    if (hidden(id)) await fileForget(id); else await has(); }).catch(() => { /* not now: the device has it, and the next visit tries again */ }).finally(() => SENDS.delete(id)); SENDS.set(id, job); return job; }
/** deleted with its lecture, on this device and in the account */
async function fileForget(id) { closeFile(id); await fileDrop(id); if (!H.files) return; const r = await getDoc(LF(id)).catch(() => null); if (r && (await H.files.drop(r.ids))) await delDoc(LF(id)); }      // (a part not removed now: its note stays, and the next visit does it)
let swept = false; const filesSweep = (docs) => { if (swept || typeof indexedDB === 'undefined') return; swept = true; const ids = new Set(docs.map((d) => d.id));
  setTimeout(async () => { try { const l = await filesOn(); for (const id of Object.keys(l)) { if (ids.has(id) && !hidden(id)) { if (!l[id].sent && !SIMGBUSY.has(id)) await fileSend(id); } else if (!(await getDoc(K.doc(id)))) await fileDrop(id); }
    if (H.files && ids.size && (await H.files.ready())) for (const r of (await (await store()).list('lfile')) || []) if (r && r.doc && !ids.has(r.doc) && !(await (await store()).get(K.doc(r.doc)))) await fileForget(r.doc); } catch (_) { swept = false; } }, 6000); };      // (a file whose lecture was deleted while the page closed goes too: each lecture asked for once more)
/** the lecture's PDF, open: for a minute after its last use (its figures are drawn from it one by one) */
const OPEN = new Map(); function closeFile(id) { const o = OPEN.get(id); if (!o) return; OPEN.delete(id); clearTimeout(o.t); o.p.then((pdf) => pdf && pdf.destroy()).catch(() => {}); }
function openFile(id) { let o = OPEN.get(id); if (!o) { o = { p: fileOf(id).then((f) => (f && f.kind === 'pdf' ? openPdf(f.buf) : null)), t: 0 }; OPEN.set(id, o); const none = () => { if (OPEN.get(id) === o) OPEN.delete(id); }; o.p.then((x) => { if (!x) none(); }, none); } clearTimeout(o.t); o.t = setTimeout(() => closeFile(id), 60000); return o.p; }
/** A PART OF A SLIDE DRAWN AGAIN FROM THE FILE, `px` dots across (the figures of the explanation's PDF: a drawing and its names are lines and letters there, sharp at any size): a canvas, or null (its file is not known, or is a deck). cut: { x0, y0, x1, y1 } (0-1) */
async function slidePart(id, no, cut, px) { try { const pdf = await openFile(id); if (!pdf) return null; const pg = await pdf.getPage(no), v = pg.getViewport({ scale: 1 }), k = px / ((cut.x1 - cut.x0) * v.width), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(px)); c.height = Math.max(1, Math.round((cut.y1 - cut.y0) * v.height * k)); const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  await pg.render({ canvasContext: g, viewport: pg.getViewport({ scale: k, offsetX: -cut.x0 * v.width * k, offsetY: -cut.y0 * v.height * k }) }).promise; return c; } catch (_) { return null; } }
/** WHICH LINES OF A SLIDE ARE IN ITS FILE BUT NOT SEEN ON IT: a publisher's deck keeps each figure's title («Figure 3-2») under the figure, for those who hear the slides read - the
 *  explanation's PDF took its place in the picture for the words themselves, wiped it and laid an empty stroke of the highlighter there. A line that a picture (or a solid shape) drawn after it
 *  covers; and, as a picture may let what is under it through: the slide is drawn with its words and without them, and the two are alike there. boxes: the lines' places. [their numbers] */
async function slideUnseen(id, no, boxes) { try { const pdf = await openFile(id); if (!pdf || !boxes.length) return []; const pg = await pdf.getPage(no), v = pg.getViewport({ scale: 1 }), said = { at: [], over: [] }; artOf(pg, window.pdfjsLib, await pg.getOperatorList(), said);
  const turn = boxes.map(() => -1); said.at.forEach(([x, y, z]) => { let best = -1, off = 1; boxes.forEach((b, i) => { const d = Math.abs(y - b[2] - (b[4] - b[2]) * 0.773); if (x > b[1] - 0.004 && x < b[3] + 0.004 && y > b[2] && y < b[4] && d < off) { best = i; off = d; } }); if (best >= 0) turn[best] = Math.max(turn[best], z); });
  const under = boxes.map((b, i) => i).filter((i) => { if (turn[i] < 0) return false; const [, x0, y0, x1, y1] = boxes[i], C = said.over.filter((o) => o[4] > turn[i]); let n = 0; if (C.length) for (let k = 0; k < 48; k++) { const x = x0 + ((x1 - x0) * ((k % 16) + 0.5)) / 16, y = y0 + (y1 - y0) * [0.35, 0.55, 0.75][(k / 16) | 0]; if (C.some((o) => x > o[0] && x < o[2] && y > o[1] && y < o[3])) n++; } return n >= 34; }); if (!under.length) return [];
  const vp = pg.getViewport({ scale: 1000 / v.width }), w = Math.round(vp.width), h = Math.round(vp.height), draw = async (words) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); if (!words) g.fillText = g.strokeText = () => {}; await pg.render({ canvasContext: g, viewport: vp }).promise; const D = g.getImageData(0, 0, w, h).data; c.width = c.height = 1; return D; };
  const A = await draw(true), B = await draw(false), px = (i) => { const [, a, b, c, d] = boxes[i]; return [Math.max(0, Math.floor(a * w)), Math.max(0, Math.floor(b * h)), Math.min(w, Math.ceil(c * w)), Math.min(h, Math.ceil(d * h))]; };
  const out = under.filter((i) => { const [a, b, c, d] = px(i); let n = 0; for (let x = a; x < c; x++) for (let y = b; y < d; y++) { const p = (y * w + x) * 4; if (Math.abs(A[p] - B[p]) + Math.abs(A[p + 1] - B[p + 1]) + Math.abs(A[p + 2] - B[p + 2]) > 24) { n++; break; } } return n < (c - a) * 0.15; });
  // (a scanned page with its own words written under its picture: they are seen, in the picture)
  const printed = (i) => { const [a, b, c, d] = px(i), n = boxes[i][0].replace(/\s/g, '').length; let most = 0; for (const f of [0.45, 0.55, 0.65, 0.75]) { const y = Math.min(h - 1, Math.round(b + (d - b) * f)), L = []; for (let x = a; x < c; x++) { const p = (y * w + x) * 4; L.push(A[p] * 0.3 + A[p + 1] * 0.6 + A[p + 2] * 0.1); } const lo = Math.min(...L), hi = Math.max(...L); if (hi - lo < 50) continue; const m = (lo + hi) / 2; let k = 0; for (let x = 1; x < L.length; x++) if (L[x] < m && L[x - 1] >= m) k++; most = Math.max(most, k); } return most >= n * 0.5; };
  return out.length >= 4 && out.length > boxes.length * 0.6 && out.filter(printed).length >= out.length * 0.6 ? [] : out; } catch (_) { return []; } }
const BACK = new Map(), WANT = new Map(), TRIED = new Set();      // the lectures whose pictures are coming back now; the slide asked for meanwhile (it goes first); those tried in this visit in vain
/** all of a lecture's pictures were kept (or it has none a page can show: a deck's drawings) */
const allKept = async (id, kind) => { if (kind !== 'pdf' || (await slideImgKeys(id)).length) await filesNote((m) => { if (m[id]) m[id].full = 1; }); };
/** where a lecture's pictures are: 'here'; 'keeping' (just uploaded); 'coming' (its file is known: bringBack); 'missing' (only the same file, chosen again, brings them); 'part' (many of them are); 'none' (it has none) */
async function picturesAt(d) { if (typeof indexedDB === 'undefined' || d.kind_ === 'ppt') return 'none'; if (BACK.has(d.id)) return 'coming'; if (SIMGBUSY.has(d.id)) return 'keeping'; const n = (await slideImgAll(d.id)).length, pdf = d.kind_ === 'pdf', note = (await filesOn())[d.id];
  if (pdf ? n >= Math.min(d.page_count, SLIDE_IMG_MAX) : n) return 'here'; if (note && note.full) return n ? 'here' : 'none'; if (!pdf && !(d.pages || []).some((p) => p.image_count)) return 'none'; if (TRIED.has(d.id)) return n ? 'here' : 'missing';
  const r = H.files && !note ? await getDoc(LF(d.id)).catch(() => null) : null; if (r && r.pics === 0) return 'none'; return note || r ? 'coming' : !n ? 'missing' : pdf && n < Math.min(d.page_count, SLIDE_IMG_MAX) * 0.9 ? 'part' : 'here'; }
/** A LECTURE'S PICTURES BROUGHT BACK FROM ITS FILE, one job a lecture; first: the number of the slide on screen. true: they are here */
function bringBack(d, first) { const id = d.id; if (BACK.has(id)) return BACK.get(id); SIMGBUSY.add(id); if (first) WANT.set(id, first);
  const said = () => { try { const m = SIMGPEND.get(id); window.dispatchEvent(new CustomEvent('qz-pictures', { detail: { doc: id, left: m ? m.size : 0, of: d.page_count } })); } catch (_) { /* old browser */ } };
  const job = (async () => { if (d.kind_ !== 'pdf') { const f = await fileOf(id); if (!f) return false; await keepSlideImages(id, await extractPptx(f.buf), f.kind); return true; }
    const have = new Set((await slideImgKeys(id)).map((k) => +String(k).split(':').pop())), pend = new Map((d.pages || []).slice(0, SLIDE_IMG_MAX).filter((p) => !have.has(p.page_no)).map((p) => [p.page_no, !!p.image_count])); SIMGPEND.set(id, pend); let at = first || 1, fonts = new Map(); if (!(await openFile(id))) return false;
    while (pend.size) { if (hidden(id)) return false; const w = WANT.get(id); WANT.delete(id); if (w) at = w; const l = [...pend.keys()], no = l.find((p) => p >= at) || l[0]; at = no;
      try { const pdf = await openFile(id), p = await readPdfPage(pdf, no, fonts), b = await pdfPicture(pdf, no, picOf(p)); if (b) await slideImgPut(id + ':' + no, b, picOf(p), p.boxes, p.art); } catch (_) { /* that slide shows its text */ } pend.delete(no); said(); }
    if (hidden(id)) { await slideImgDrop(id); return false; } await allKept(id, 'pdf'); return true; })().catch(() => false).then(async (ok) => { if (!ok || !(await slideImgAll(id)).length) TRIED.add(id); return ok; }).finally(() => { BACK.delete(id); WANT.delete(id); SIMGBUSY.delete(id); SIMGPEND.delete(id); SIMGJOBS.delete(id); said(); });
  BACK.set(id, job); SIMGJOBS.set(id, job); return job; }
/** one slide's picture that is not there though the lecture's others are (its bytes were lost, or it was past the slides whose pictures are kept): made again from the lecture's file, once a visit */
const REMADE = new Map(); const remake = (d, no) => { const key = d.id + ':' + no; if (d.kind_ !== 'pdf' || !(no >= 1 && no <= d.page_count)) return Promise.resolve(null);
  if (!REMADE.has(key)) REMADE.set(key, (async () => { if (!(await fileKnown(d.id))) return false; const pdf = await openFile(d.id); if (!pdf) return false; const p = await readPdfPage(pdf, no, new Map()), b = await pdfPicture(pdf, no, picOf(p)); if (!b || hidden(d.id)) return false; await slideImgPut(key, b, picOf(p), p.boxes, p.art); return true; })().catch(() => false)); return REMADE.get(key).then((ok) => (ok ? slideImgGet(key) : null)); };
/** a slide's picture kept before the reader noted what the slide draws (its figures are cut by that, and the band its title stands on is none): that is read from the lecture's file when the explanation's file is made, and kept; the picture stays as it is */
const RETOLD = new Map(); const retold = (d, no, blob) => { const key = d.id + ':' + no; if (!blob || blob.art || d.kind_ !== 'pdf') return Promise.resolve(blob);
  if (!RETOLD.has(key)) RETOLD.set(key, (async () => { if (!(await fileKnown(d.id))) return false; const pdf = await openFile(d.id); if (!pdf) return false; const p = await readPdfPage(pdf, no, new Map()); if (!p.art || hidden(d.id)) return false; await slideImgPut(key, blob, blob.pic, p.boxes, p.art); return true; })().catch(() => false).then((ok) => { if (!ok) RETOLD.delete(key); return ok; })); return RETOLD.get(key).then(async (ok) => (ok && (await slideImgGet(key))) || blob); };
// ONE slide's picture: what is asked about one slide waits for THAT slide only (its explanation: only when it is a picture slide not kept yet - Claude is to see it;
// its picture or its lines' places: until it is kept), not for every picture of the lecture - an iPad spent 7.5 s keeping the pictures of a 56-slide lecture
// before the first slide was explained (measured, CPU slowed 4x), though that slide had none
// (its pictures coming back from the file: that slide goes first, and is waited for longer - the file itself is on its way)
const pictureKept = async (id, page, picOnly) => { const t0 = Date.now(), long = BACK.has(id); if (long) WANT.set(id, page);
  for (let m = SIMGPEND.get(id); (m ? m.has(page) && (!picOnly || m.get(page)) : long && BACK.has(id)) && Date.now() - t0 < (!long ? 20000 : picOnly ? 45000 : 90000); m = SIMGPEND.get(id)) await sleep(120); };
const picturesKept = (id, most = 90000) => { const j = SIMGJOBS.get(id); return j ? Promise.race([j, new Promise((r) => setTimeout(r, BACK.has(id) ? most : 20000))]) : Promise.resolve(); };

/* ---- THE LECTURE EXPLAINED, SLIDE BY SLIDE (#/explain/<file>): the file's slides as a quiz reads them (the cover, the objectives and the closing out; a slide's
 * picture lines with it), each explained on demand by the AI (engine.js makeExplain) at the level the student chose, KEPT (a slide is never explained twice at one
 * level), and the next one prepared while the student reads. Where the student is (and which slides they marked understood) is kept per file. */
const XC = (doc, page, level, text) => 'xpc_' + hash53('v2|' + doc + '|' + page + '|' + level + '|' + text), XP = (doc) => 'xpl_' + doc;      // (v2: the slide's questions in its own language - explanations kept before are written again)
const XLEVELS = ['simple', 'deep', 'exam'];
const XPREP = new Map();      // doc|level -> the whole lecture being prepared
const XBUSY = new Map();      // what is being explained now: a second ask (the prefetch, then the student) waits for that one
const XPART = new Map();      // what an explanation being written already holds (sound parts only): the page shows it while the rest comes (event 'qz-explain')
const xready = (doc, page, level) => { try { window.dispatchEvent(new CustomEvent('qz-explain-ready', { detail: { doc, page, level } })); } catch (_) { /* old browser */ } };
const xpartSay = (doc, page, level, part) => { const k = doc + '|' + page + '|' + level; XPART.set(k, part); try { window.dispatchEvent(new CustomEvent('qz-explain', { detail: { doc, page, level, part } })); } catch (_) { /* old browser */ } };
// A LECTURER'S NAME, TITLE OR INSTITUTION is not a line to explain: a part's own cover inside a lecture («CARDIC CYCLE» / «College of Medicine, King Saud University,
// Riyadh, Saudi Arabia», a real slide) had Claude explain the university; without that line it is a title slide, explained as the part it opens
const affilLine = (l) => { const t = String(l || '').trim(); if ((t.match(/\p{L}+/gu) || []).length > 16) return false;
  if (/\bmbbs\b|\bph\.?\s?d\b|\bfrcp\b/i.test(t)) return true;      // a lecturer's degrees
  if (/^(?:prof(?:essor)?\.?|dr\.?)\s/i.test(t) && !/\.$/.test(t)) return true;      // «Prof. …», «Professor and Consultant, …» (not a sentence)
  return /\b(?:college|university|department|faculty|school) of\b/i.test(t) && (/,/.test(t) || /^(?:college|university|department|faculty|school)\b/i.test(t)) && !/\b(?:is|are|was|were|has|have|recommends?|states?|shows?)\b/i.test(t); };      // an institution's address
const notAffil = (l, i) => i === 0 || !affilLine(l);
/* THE EXPLANATIONS OF ONE LECTURE: asked of the store by the lecture (one query: its pages and its explanations, ~150 KB for 38 slides), not every explanation of the
 * account - a real account kept 372 of them (1.6 MB, half of them of lectures deleted since), read twice each time the explanation page opened */
// (the same query brings the lecture's pages: they are kept for the page's reads - its slides were 37 reads one by one, each a call to the store)
async function xcacheOf(docId) { const st = await store(); let l = null; if (st.listBy) { try { l = await st.listBy('doc', docId); } catch (_) { l = null; } }
  if (l) l.forEach((x) => { if (x && x.kind === 'page' && x.doc === docId && Number.isInteger(x.page_no) && !cache.has(K.page(docId, x.page_no))) cache.set(K.page(docId, x.page_no), x);
    else if (x && x.kind === 'xcache' && x.doc === docId && typeof x.id === 'string' && !cache.has(x.id)) cache.set(x.id, x); });      // (and its explanations: a slide opened is read from here)
  return (l || (await listKind('xcache'))).filter((x) => x && x.kind === 'xcache' && x.doc === docId && !hidden(x.id)); }
async function explainSlides(docId) { const src = await loadSource([{ document_id: docId, pages: null }]); const own = (p) => String(p.text || '').split('\n').filter(notAffil).join('\n');
  // (typed: the slide's own text, without the names read in its drawing. only: the slides with no text that can be read - nothing but a picture: they have no explanation, and are in its file as they are; a slide left out for what it is - the cover, the
  // objectives, a question to the class, the closing - is not. whole: its words are in the picture, or could not be read)
  return Object.defineProperty(src.pages.map((p) => { const f = withFig(p); return { page_no: p.page_no, text: own(f), ...(f === p ? {} : { typed: own(p) }) }; }), 'only', { value: src.excluded.filter((x) => !['front_matter', 'practice', 'missing'].includes(x.status)).map((x) => ({ page: x.page, ...(x.status === 'image_only' || x.status === 'empty' ? {} : { whole: true }) })) }); }
async function explainRoute(docId, act, method, b, pl) {
  const d = await getDoc(K.doc(docId)); if (!d || hidden(docId)) return ER(404, 'not_found', 'الملف غير موجود.'); if (d.status !== 'ready') return ER(409, 'not_ready', 'الملف لم يكتمل بعد.');
  const prog = async () => (await getDoc(XP(docId))) || { kind: 'xprog', id: XP(docId), doc: docId, current: 0, understood: [], level: 'simple' };
  if (act === 'progress' && method === 'PUT') return J(await serial(XP(docId), async () => { const p = await prog(); if (Number.isInteger(b.current)) p.current = b.current; if (XLEVELS.includes(b.level)) p.level = b.level;      // one write at a time («فهمتها» then the next slide: two at once lost the mark)
    if (Number.isInteger(b.understood)) p.understood = [...new Set([...(p.understood || []), b.understood])]; p.updated_at = nowS(); await putDoc(XP(docId), p); return p; }));
  let xc = null; const xcOnce = () => (xc ||= xcacheOf(docId).catch(() => []));      // one query for the lecture's pages and explanations (see xcacheOf)
  if (!act || act === 'prepare') await xcOnce();
  let slides; try { slides = await explainSlides(docId); } catch (e) { return ER(422, 'source_error', e.message); }
  // (an explanation kept before the smart explanation - it translated more than it explained; no «smart: 2» mark - is not ready: it is written again under the
  // SAME key, no new document)
  const smartX = (data) => !!data && data.smart === 2;
  const readyAt = async (lv) => [...new Set((await xcOnce()).filter((x) => x.level === lv && smartX(x.data)).map((x) => x.page))];
  const ctxAt = (k) => ({ title: d.title, page_no: slides[k].page_no, text: slides[k].text, before: (slides[k - 1] || {}).text || '', after: (slides[k + 1] || {}).text || '', total: slides.length });
  // THE SAME SLIDE, KEPT WITH (OR WITHOUT) ITS PICTURE: an explanation is kept under a key that says whether Claude saw the slide's picture; when the browser
  // has emptied the pictures since (Safari, after a while - measured: the list said «ready», and the slide was written again) or they were brought back,
  // the explanation kept the other way is the one shown - a slide explained once at a level is never written again for it
  // and one written with the picture seen BEFORE THE NAMES IN THE DRAWING WERE READ (the explanation opened right after the upload): the names are in the slide's
  // text since, and changed its key - it was written a second time
  const keptX = async (s, level, seen) => { for (const t of [s.text + (seen ? '|seen' : ''), s.text + (seen ? '' : '|seen'), ...(s.typed != null ? [s.typed + '|seen'] : [])]) { const x = await getDoc(XC(docId, s.page_no, level, t)).catch(() => null); if (x && smartX(x.data)) return { page: s.page_no, level, ...x.data, kept: true }; } return null; };
  if (act === 'prepare') { if (SIMGBUSY.has(docId) && (await readyAt(XLEVELS.includes(b.level) ? b.level : 'simple')).length < slides.length) await picturesKept(docId); }      // (just uploaded, or its pictures are coming back: the whole lecture is prepared once its slides with pictures are kept - they go first)
  else if (act === 'slide' || act === 'image' || act === 'boxes') { const s = act === 'slide' && !b.refresh && SIMGBUSY.has(docId) ? slides.find((x) => x.page_no === +b.page) : null, hit = s && (await keptX(s, XLEVELS.includes(b.level) ? b.level : 'simple', true)); if (hit) return J(hit);      // (explained before: shown now, whatever its picture waits for)
    await pictureKept(docId, +b.page, act === 'slide'); }      // (one slide waits for its own picture only)
  const have = new Set((await slideImgKeys(docId)).map((k) => +String(k).split(':').pop()));
  if (!act) { if (typeof indexedDB !== 'undefined') askPersist(); const p0 = await prog(), at = await picturesAt(d); if (at === 'coming') bringBack(d, (slides[p0.current || 0] || slides[0] || {}).page_no);      // (its file is known: they come back by themselves, the slide on screen first)
    return J({ id: d.id, title: d.title, kind: d.kind_, slides: slides.map(({ typed, ...x }) => (have.has(x.page_no) ? { ...x, img: true } : x)), only: slides.only, pictures: at, restorable: at === 'missing', progress: p0, ready: await readyAt(p0.level || 'simple'), ai: !!(pl.aiAvailable && llm && E.makeExplain) }); }
  // the lecture's pictures, waited for (its file is about to be made): { at: where they are now, file: the lecture's own PDF is known - its figures can be drawn from it, keeps: a file chosen is kept in the account - asked for once }
  if (act === 'pictures' && method === 'POST') { if ((await picturesAt(d)) === 'coming') await bringBack(d); for (const t0 = Date.now(); SIMGBUSY.has(docId) && Date.now() - t0 < 180000;) await sleep(150); const at = await picturesAt(d); return J({ at: at === 'coming' ? 'missing' : at, file: d.kind_ !== 'pdf' || (await fileKnown(docId)), keeps: !!(H.files && (await H.files.ready().catch(() => false))) }); }
  if (act === 'partial' && method === 'GET') return J(XPART.get(docId + '|' + (+b.page) + '|' + (XLEVELS.includes(b.level) ? b.level : 'simple')) || null);
  // (all: for the lecture's file - a deck's slide with small pictures only too. n: which of a deck's pictures on that slide, the first is 0)
  const picture = async () => (await slideImgGet(docId + ':' + (+b.page))) || (b.all ? await slideImgGet(docId + ':s' + (+b.page)) : null) || remake(d, +b.page);
  if (act === 'boxes' && method === 'GET') { let blob = await picture(); if (b.all) blob = await retold(d, +b.page, blob); const l = (blob && blob.boxes) || []; return J({ boxes: l.map((b) => b.slice(0, 5)), ...(l.some((b) => b[5]) ? { bits: l.map((b) => b[5] || 0) } : {}), pic: !!(blob && blob.pic), art: (blob && blob.art) || null, ...(blob && blob.at ? { at: blob.at, more: blob.more.map((x) => x.at) } : {}) }); }      // where each line of the slide is on its picture (pic: the picture is a figure or a table, not only the slide's text; at, more: where a deck's pictures are on their slide)
  if (act === 'image' && method === 'GET') { let blob = await picture(); if (blob && +b.n) { const x = blob.more[+b.n - 1]; blob = x ? new Blob([x.buf], { type: x.type }) : null; } return blob ? new Response(blob, { headers: { 'Content-Type': blob.type || 'image/jpeg' } }) : ER(404, 'not_found', 'لا صورة لهذه الشريحة على هذا الجهاز.'); }
  const i = act === 'prepare' ? 0 : slides.findIndex((x) => x.page_no === +b.page); if (i < 0) return ER(404, 'not_found', 'الشريحة غير موجودة.');
  if (!pl.aiAvailable || !llm || !E.makeExplain) return ER(503, 'no_ai', 'الشرح يحتاج Claude: افتح كويزي من داخل claude.ai ووافق على استخدامه.');
  // THE WHOLE LECTURE, PREPARED IN ABOUT A MINUTE: every slide not yet explained at this level, two to a request (the next two alone), side by side, starting after the slide the student
  // is on (that one is asked alone, and shown as it is written); each slide is kept the moment its request returns (event 'qz-explain-ready')
  if (act === 'prepare' && method === 'POST') { const level = XLEVELS.includes(b.level) ? b.level : 'simple'; const ready = await readyAt(level);
    if (!pl.aiAvailable || !llm || !E.makeExplainBatch) return J({ started: false, ready });
    const pk = docId + '|' + level; if (!XPREP.has(pk)) { const xlow = Object.create(llm); xlow.json = (t, sy, pr, o) => llm.json(t, sy, pr, { ...(o || {}), low: true });      // (prepared in the background: after the quiz being made, if one is - see `low` in host.js)
      const seen = H.figuresReady ? await H.figuresReady().catch(() => false) : false; const done = new Set(ready); const from = Math.max(0, Math.min(slides.length - 1, +b.from || 0));
      const order = [...slides.keys()].map((k) => (from + 1 + k) % slides.length).filter((k) => k !== from && !done.has(slides[k].page_no));
      const job = (async () => { const cs = []; for (const k of order) { const c = ctxAt(k); if (seen && have.has(c.page_no)) { const img = await slideImgAsk(docId + ':' + c.page_no); if (img && (img.pic || scattered(c.text))) c.images = [img]; } const key = XC(docId, c.page_no, level, c.text + (c.images ? '|seen' : '')); if (!XBUSY.has(key)) cs.push([c, key]); }
        // the two slides right after the one on screen are asked ALONE and shown as they are written (the student reaches them first: never behind a request
        // for several slides); the rest two to a request (a short answer each), at most three side by side, the slide on screen always ahead of them
        const lim = H.imageLimits ? await H.imageLimits().catch(() => null) : null; const per = Math.max(1, Math.min(2, (lim && lim.maxCount) || 2));
        const near = cs.slice(0, 2), batches = []; for (let k = 2; k < cs.length; k += per) batches.push(cs.slice(k, k + per));
        const waits = new Map(); cs.forEach(([c, key]) => { let ok; XBUSY.set(key, new Promise((r) => { ok = r; })); waits.set(key, ok); });
        const keep = async (c, key, x) => { if (x) { await putDoc(key, { kind: 'xcache', id: key, doc: docId, page: c.page_no, level, data: x, at: nowS() }).catch(() => {}); xready(docId, c.page_no, level); } XBUSY.delete(key); XPART.delete(docId + '|' + c.page_no + '|' + level); waits.get(key)(x); };
        const alone = async ([c, key]) => { let x = null, shown = ''; try { x = await E.makeExplain(xlow, c, level, (part) => { const sig = part.idea + '|' + part.points.length; if (sig !== shown && (part.idea || part.points.length)) { shown = sig; xpartSay(docId, c.page_no, level, part); } }); } catch (_) { x = null; } await keep(c, key, x); };
        await Promise.all([Promise.all(near.map(alone)), E.mapLimit(batches, 3, async (bt) => { let out = {}; try { out = await E.makeExplainBatch(xlow, bt.map(([c]) => c), level); } catch (_) { /* each slide alone, below */ }
          for (const [c, key] of bt) { let x = out[c.page_no] || null;
            if (!x) { try { x = await E.makeExplain(xlow, c, level); } catch (_) { x = null; } }      // not sound from the batch: explained alone now (the whole lecture ends ready)
            await keep(c, key, x); } })]); })().finally(() => XPREP.delete(pk));
      XPREP.set(pk, job); }
    return J({ started: true, ready }); }
  const c = ctxAt(i);
  if (act === 'slide') { const img = await slideImgAsk(docId + ':' + c.page_no); if (img && (img.pic || scattered(c.text)) && H.figuresReady && (await H.figuresReady().catch(() => false))) c.images = [img]; }      // Claude sees the slide as it looks
  if (act === 'ask' && method === 'POST') { try { const ar = await E.makeSlideAnswer(llm, c, b.q, b.history, b.selection); return J(ar ? { ar } : { ar: null }); } catch (e) { return ER(e && e.code === 'quota' ? 429 : 502, (e && e.code) || 'ask_failed', (e && e.message) || String(e)); } }
  if (act === 'slide' && method === 'POST') { const level = XLEVELS.includes(b.level) ? b.level : 'simple'; const key = XC(docId, c.page_no, level, c.text + (c.images ? '|seen' : ''));
    if (!b.refresh) { const hit = await keptX(slides[i], level, !!c.images); if (hit) return J(hit); }
    if (!b.refresh && XBUSY.has(key)) { if (H.boostLow) H.boostLow(); const y = await XBUSY.get(key).catch(() => null);      // (the student is looking at it: what waits in the background goes now)
      if (y) return J({ page: c.page_no, level, ...y }); }      // a batch was preparing it: its explanation (or, none came, it is asked alone below)
    if (b.refresh || !XBUSY.has(key)) XBUSY.set(key, (async () => { let shown = '';
      try { const x = await E.makeExplain(llm, c, level, (part) => { const sig = part.idea + '|' + part.points.length; if (sig !== shown && (part.idea || part.points.length)) { shown = sig; xpartSay(docId, c.page_no, level, part); } });
        if (x) { await putDoc(key, { kind: 'xcache', id: key, doc: docId, page: c.page_no, level, data: x, at: nowS() }).catch(() => {}); xready(docId, c.page_no, level); } return x; } finally { XBUSY.delete(key); XPART.delete(docId + '|' + c.page_no + '|' + level); } })());
    try { const x = await XBUSY.get(key); return x ? J({ page: c.page_no, level, ...x }) : ER(422, 'no_explanation', 'لم يتيسّر شرح سليم لهذه الشريحة الآن. حاول مرة أخرى.'); }
    catch (e) { return ER(e && e.code === 'quota' ? 429 : 502, (e && e.code) || 'explain_failed', (e && e.message) || String(e)); } }
  return ER(405, 'method', 'غير مدعوم.');
}
/* ---- THE INTERACTIVE SUMMARY («الملخص التفاعلي», #/lab/<file>): the lecture as a short walk of stations (lab.js: planned, written, checked and read a second time),
 * made ONCE and kept: the plan in one document, each station and each drawing in its own the moment it is sound - so leaving, a reload or a used-up quota loses
 * nothing, and what is missing goes on from there. The agent reads the lecture and sees its slides' pictures (where this device keeps them), judges it, plans it, finds
 * and outlines what a station speaks of on the lecture's own pictures, and writes the stations. The pictures themselves stay on the device: what is kept in the account
 * is where things are on them. The stations are written side by side, the one the student opened first. Where they are, what they saw and what they answered is kept. */
const LK = (doc) => 'lab_' + doc, LS = (doc, i) => 'labst_' + doc + '_' + i, LP = (doc) => 'labpr_' + doc, LD = (doc, i) => 'labar_' + doc + '_' + i;
const LABJOBS = new Map();      // doc -> what is being made now (this page)
const labSay = (doc, detail) => { try { window.dispatchEvent(new CustomEvent('qz-lab', { detail: { doc, ...detail } })); } catch (_) { /* old browser */ } };
const labReady = async () => { if (!E.makeLabPlan && H.interactiveSummary) await loadScript(new URL('lab.js', document.baseURI).href); return !!E.makeLabPlan; };      // (its engine is loaded when a summary is made, not on every visit)
const labKeys = async (docId) => { const lab = await getDoc(LK(docId)).catch(() => null); return [LK(docId), LP(docId), ...((lab && lab.stations) || []).flatMap((x, i) => [LS(docId, i), ...(x.draw || x.pics ? [LD(docId, i)] : [])])]; };
const labErr = (e) => ({ code: (e && e.code) || 'failed', message: (e && e.message) || String(e) });
/** the lecture as the summary reads it: { slides: those with text, only: the numbers of those that are nothing but a picture (no text to read; the agent sees them: a lecture often shows an organ on a slide of its own, after the one that speaks of it) } */
async function labSlides(docId) { const src = await loadSource([{ document_id: docId, pages: null }]); return { slides: src.pages.map(withFig).map((p) => ({ page_no: p.page_no, text: String(p.text || '').split('\n').filter(notAffil).join('\n') })), only: src.excluded.filter((x) => !['front_matter', 'practice', 'missing'].includes(x.status)).map((x) => x.page) }; }
/** the pictures Claude sees with a station: only the slides whose text came out in scattered pieces (a table, a diagram) - which cell goes with which heading is read there */
async function labImages(docId, slides) { if (!H.figuresReady || !(await H.figuresReady().catch(() => false))) return null; const lim = H.imageLimits ? await H.imageLimits().catch(() => null) : null; const out = [];
  for (const s of slides) { if (out.length >= Math.min(3, (lim && lim.maxCount) || 3)) break; if (!scattered(s.text)) continue; const blob = await slideImgAsk(docId + ':' + s.page_no).catch(() => null); if (blob) out.push({ page: s.page_no, blob }); }
  return out.length ? out : null; }
let labEyes = null; const labEye = () => (labEyes ||= import(new URL('js/lab_art.js', document.baseURI).href).catch((e) => { labEyes = null; throw e; }));      // what is outlined or drawn is looked at there
const LAB_SHEETS = 6, ON_SHEET = 12;
/** what the agent sees of the lecture: its slides that carry a picture, small, twelve on a sheet, each under its number (pages: which; alone: those with no text of their own). In a lecture of more than fit: those that are nothing but a picture first, then those with a large one. null: this page or this device has no pictures to show */
async function labSheets(d, slides, only) { if (!H.figuresReady || !(await H.figuresReady().catch(() => false))) return null; const lim = H.imageLimits ? await H.imageLimits().catch(() => null) : null; let got = [];
  const meta = new Map((d.pages || []).map((p) => [p.page_no, p])), told = new Map(slides.map((s) => [s.page_no, s.text])), kept = new Set((await slideImgKeys(d.id)).map((k) => +String(k).split(':').pop()));
  for (const page of [...told.keys(), ...only].filter((p) => kept.has(p)).sort((a, b) => a - b)) { const blob = await slideImgGet(d.id + ':' + page).catch(() => null); if (!blob) continue; const text = told.get(page) || '', image = !!(meta.get(page) || {}).image_count; const rank = !told.has(page) || (image && wordsOf(text) < 14) ? 2 : blob.pic ? 1 : image || scattered(text) ? 0 : -1; if (rank >= 0) got.push({ page, blob, rank }); }
  if (!got.length) return null; const most = Math.min(LAB_SHEETS, (lim && lim.maxCount) || LAB_SHEETS); if (got.length > most * ON_SHEET) got = got.sort((a, b) => b.rank - a.rank || a.page - b.page).slice(0, most * ON_SHEET).sort((a, b) => a.page - b.page);
  const sheets = await (await labEye()).sheets(got, most).catch(() => []); return sheets.length ? { sheets, pages: got.map((x) => x.page), alone: got.filter((x) => !told.has(x.page)).map((x) => x.page) } : null; }
const LAB_STOP = ['quota', 'need_copy', 'not_granted', 'llm_not_configured', 'session_expired', 'sampling_disabled', 'storage_full'];
/** make what the summary still lacks; fresh: planned anew (the old one stays until the new plan is there) */
function labMake(docId, want, fresh) {
  const on = LABJOBS.get(docId); if (on) { if (Number.isInteger(want)) on.want = want; return on; }
  const job = { want: Number.isInteger(want) ? want : 0, failed: {}, error: null, doing: new Map(), stage: 'read' }; LABJOBS.set(docId, job);
  const low = Object.create(llm); low.json = (t, sy, pr, o) => llm.json(t, sy, pr, { ...(o || {}), low: true });      // (a quiz being made in this page goes first)
  const stage = (s) => { job.stage = s; labSay(docId, { type: 'stage', stage: s }); };
  const change = (f) => serial(LK(docId), async () => { const l = await getDoc(LK(docId)); if (!l || hidden(docId)) return; f(l); await putDoc(LK(docId), l); });
  const act = (i, what) => { if (what) job.doing.set(i, what); else job.doing.delete(i); labSay(docId, { type: 'doing', i, what }); };
  job.p = (async () => { await labReady(); const d = await getDoc(K.doc(docId)); const { slides, only } = await labSlides(docId), by = new Map(slides.map((s) => [s.page_no, s])); let lab = await getDoc(LK(docId)).catch(() => null);
    if (!lab || fresh) { if ((await picturesAt(d)) === 'coming') bringBack(d); await picturesKept(docId, 180000); const eyes = await labSheets(d, slides, only).catch(() => null); stage(eyes ? 'see' : 'judge'); const plan = await E.makeLabPlan(low, slides, d.title, eyes); if (!plan) throw Object.assign(new Error('لا يوجد في هذا الملف نص كافٍ لبناء ملخص.'), { code: 'no_text' }); if (hidden(docId)) return;
      if (lab) await delMany((await labKeys(docId)).filter((k) => k !== LK(docId))); const { eval: said, ...rest } = plan; lab = { kind: 'lab', id: LK(docId), doc: docId, ...rest, ...(said ? { said } : {}), ready: [], drawn: [], at: nowS() }; await putDoc(LK(docId), lab); labSay(docId, { type: 'plan' }); }
    stage('make'); const judged = lab.said ? E.checkLabEval(low, slides, lab.said).then((ev) => change((l) => { delete l.said; l.eval = ev; }).then(() => labSay(docId, { type: 'eval', eval: ev }))).catch((e) => { const f = labErr(e); if (LAB_STOP.includes(f.code)) job.error = f; }) : null;      // (what the agent says of the lecture is read by a second reader before it is shown)
    const sees = !H.figuresReady || (await H.figuresReady().catch(() => false));      // where Claude cannot be shown a picture, nothing is marked or drawn: what nobody looked at is not shown
    const has = (l, i) => (l || []).includes(i); const todo = lab.stations.flatMap((st, i) => [...(has(lab.ready, i) ? [] : [{ i, art: false }]), ...(sees && st.draw && !has(lab.drawn, i) ? [{ i, art: true }] : [])]);
    // the station the student is on, then the next ones; a station's words before its drawing, and that before the words of the stations far ahead
    const turn = (t) => { const n = lab.stations.length, ahead = t.i >= job.want ? t.i - job.want : n + (job.want - t.i); return ahead + (t.art ? 1.5 : 0); };
    const next = () => { if (!todo.length || job.error || hidden(docId)) return null; todo.sort((a, b) => turn(a) - turn(b)); return todo.shift(); };
    const ctx = (st) => ({ title: d.title, lang: lab.lang, slides: st.slides.map((p) => by.get(p)).filter(Boolean), images: null });
    /** the lecture's own pictures for a station, what it speaks of outlined on them (kept: marked once). null: none here. told: called with them as soon as their things are found */
    const mark = async (i, st, c, told) => { const kept = await getDoc(LD(docId, i)).catch(() => null); if (kept) return kept.data; const imgs = [], lim = sees && H.imageLimits ? await H.imageLimits().catch(() => null) : null; if (sees) for (const p of st.pics) { const k = docId + ':' + p, blob = await slideImgAsk(k).catch(() => null); if (blob) imgs.push({ page: p, blob, full: await slideImgGet(k).catch(() => null), most: lim && lim.maxCount, boxes: blob.boxes, bits: blob.bits, text: (by.get(p) || {}).text || '' }); }
      let g = null; if (imgs.length) { act(i, 'mark'); g = await E.makeLabPictures(low, c, st, imgs, await labEye(), (w) => act(i, w), told); } if (hidden(docId)) return null;
      if (g) await putDoc(LD(docId, i), { kind: 'labar', id: LD(docId, i), doc: docId, i, data: g, at: nowS() }); await change((l) => { l.drawn = [...new Set([...(l.drawn || []), i])].sort((a, b) => a - b); }); labSay(docId, { type: 'art', i, art: g }); return g; };
    const write = async (i) => { let st = lab.stations[i]; const c = ctx(st); if (!c.slides.length) return; act(i, 'write');
      try { let marking = null; if (st.pics) { let told; const found = new Promise((ok) => { told = ok; }); marking = mark(i, st, c, told); marking.then((g) => { told(g); act(i, 'write'); }, () => told(null)); const marks = await found; if (hidden(docId)) return; if (marks) st = { ...st, marks }; }      // (the picture first: the words follow what is found on it; they are written while it is outlined and looked at)
        c.images = await labImages(docId, c.slides); const words = async () => { try { return await E.makeLabStation(low, c, st); } catch (e) { if (!c.images || !['image_rejected', 'images_unavailable', 'too_large'].includes(e && e.code)) throw e; return E.makeLabStation(low, { ...c, images: null }, st); } };
        const [x, shown] = await Promise.all([words(), marking]); if (st.marks) E.labOnlyOn(x, shown);
        if (hidden(docId)) return; const data = { ...x, i }; await putDoc(LS(docId, i), { kind: 'labst', id: LS(docId, i), doc: docId, i, data, at: nowS() }); await change((l) => { l.ready = [...new Set([...(l.ready || []), i])].sort((a, b) => a - b); }); labSay(docId, { type: 'station', i, data }); }
      catch (e) { const f = labErr(e); if (LAB_STOP.includes(f.code)) { job.error = f; return; } job.failed[i] = f; labSay(docId, { type: 'failed', i, error: f }); } finally { act(i, null); } };
    // its drawing: made and looked at; one that does not come out right is not shown (the station is read without it), and is not tried at every visit
    const paint = async (i) => { const st = lab.stations[i], c = ctx(st); if (!c.slides.length) return; act(i, 'draw');
      try { const g = await E.makeLabDrawing(low, c, st, await labEye(), { say: (w) => act(i, w) });
        if (hidden(docId)) return; if (g) await putDoc(LD(docId, i), { kind: 'labar', id: LD(docId, i), doc: docId, i, data: g, at: nowS() }); await change((l) => { l.drawn = [...new Set([...(l.drawn || []), i])].sort((a, b) => a - b); }); labSay(docId, { type: 'art', i, art: g }); }
      catch (e) { const f = labErr(e); if (LAB_STOP.includes(f.code)) { job.error = f; return; } labSay(docId, { type: 'art', i, art: null }); } finally { act(i, null); } };
    await Promise.all([judged, ...Array.from({ length: 4 }, async () => { for (let t = next(); t; t = next()) await (t.art ? paint(t.i) : write(t.i)); })]);
  })().catch((e) => { job.error = labErr(e); }).finally(() => { LABJOBS.delete(docId); labSay(docId, { type: 'end', error: job.error, failed: job.failed }); });
  return job; }
/** the language a lecture is given in, for a summary made before it was kept with it (by the first words of its slides) */
const labLang = (d) => (E.arRatio((d.pages || []).map((p) => p.snippet || '').join('\n')) > .5 ? 'ar' : 'en');
const labProg = async (docId) => (await getDoc(LP(docId)).catch(() => null)) || { kind: 'labpr', id: LP(docId), doc: docId, current: 0, seen: [], answers: {} };
async function labRoute(docId, act, method, b, pl, i) {
  const d = await getDoc(K.doc(docId)); if (!d || hidden(docId)) return ER(404, 'not_found', 'الملف غير موجود.'); if (d.status !== 'ready') return ER(409, 'not_ready', 'الملف لم يكتمل بعد.');
  const ai = !!(pl.aiAvailable && llm && H.interactiveSummary);
  if (act === 'image' && method === 'GET') { await pictureKept(docId, i); const blob = await slideImgGet(docId + ':' + i); return blob ? new Response(blob, { headers: { 'Content-Type': blob.type || 'image/jpeg' } }) : ER(404, 'not_found', 'لا صورة لهذه الشريحة على هذا الجهاز.'); }
  if (!act && method === 'GET') { const lab = await getDoc(LK(docId)).catch(() => null); const at = await picturesAt(d), coming = at === 'coming' ? new Set((d.pages || []).filter((p) => d.kind_ === 'pdf' || p.image_count).map((p) => p.page_no)) : null; if (coming) bringBack(d);      // (its file is known: they come back by themselves, and each is waited for)
    const pictures = [...new Set([...(await slideImgKeys(docId)).map((k) => +String(k).split(':').pop()), ...(coming || [])])]; const job = LABJOBS.get(docId); const data = {}, art = {};
    if (lab) { const got = await getMany([...(lab.ready || []).map((k) => LS(docId, k)), ...(lab.drawn || []).map((k) => LD(docId, k))]); (lab.ready || []).forEach((k) => { const x = got[LS(docId, k)]; if (x) data[k] = x.data; }); (lab.drawn || []).forEach((k) => { const x = got[LD(docId, k)]; art[k] = x ? x.data : null; }); }
    return J({ id: docId, title: d.title, pages: d.page_count, lang: (lab && lab.lang) || labLang(d), lab: lab && { v: lab.v || 1, title: lab.title, theme: lab.theme, stations: lab.stations.map(({ draw, ...x }) => ({ ...x, draw: !!draw })), eval: lab.eval || null, judging: !!lab.said }, data, art, progress: await labProg(docId), busy: !!job, pictures, coming: !!coming, restorable: at === 'missing', stage: job ? job.stage : null, doing: job ? Object.fromEntries(job.doing) : {}, failed: job ? job.failed : {}, ai }); }
  if (act === 'progress' && method === 'PUT') return J(await serial(LP(docId), async () => { const p = await labProg(docId); if (Number.isInteger(b.current)) { p.current = b.current; p.seen = [...new Set([...(p.seen || []), b.current])]; }
    if (b.answer && Number.isInteger(b.answer.i) && Number.isInteger(b.answer.pick)) p.answers = { ...(p.answers || {}), [b.answer.i]: { pick: b.answer.pick, ok: b.answer.ok === true } }; if (b.clear === true) p.answers = {}; p.updated_at = nowS(); await putDoc(LP(docId), p); return p; }));
  if (!ai) return ER(503, 'no_ai', 'الملخص التفاعلي يحتاج Claude: افتح كويزي من داخل claude.ai ووافق على استخدامه.');
  if (act === 'make' && method === 'POST') { const on = LABJOBS.get(docId); if (b.fresh === true && on) await on.p; labMake(docId, b.want, b.fresh === true); return J({ started: true }); }
  if (act === 'station' && method === 'POST') { const lab = await getDoc(LK(docId)).catch(() => null); if (!lab || !lab.stations[i]) return ER(404, 'not_found', 'المحطة غير موجودة.'); const job = LABJOBS.get(docId); if (job && job.doing.has(i)) return J({ started: true });      // written again (the student asked)
    await serial(LK(docId), async () => { const l = await getDoc(LK(docId)); l.ready = (l.ready || []).filter((k) => k !== i); await putDoc(LK(docId), l); }); await serial(LP(docId), async () => { const p = await labProg(docId); if (p.answers && p.answers[i]) { delete p.answers[i]; await putDoc(LP(docId), p); } });
    if (job) await job.p; labMake(docId, i); return J({ started: true }); }
  return ER(405, 'method', 'غير مدعوم.');
}
/** the summaries' page: every lecture that can have one, and where its summary stands */
async function labList(pl) { const [docs, labs, progs] = await Promise.all([listKind('doc'), listKind('lab'), listKind('labpr')]); const L = new Map(labs.map((x) => [x.doc, x])), P = new Map(progs.map((x) => [x.doc, x]));
  return { ai: !!(pl.aiAvailable && llm && H.interactiveSummary), items: docs.filter((d) => d.status === 'ready' && !hidden(d.id)).sort((a, b) => b.created_at - a.created_at).map((d) => { const l = L.get(d.id), p = P.get(d.id) || {}; const a = Object.values(p.answers || {});
    return { id: d.id, title: d.title, pages: d.page_count, busy: LABJOBS.has(d.id), lab: l ? { title: l.title, theme: l.theme, total: l.stations.length, drawings: l.stations.filter((x) => x.draw || x.pics).length, ready: (l.ready || []).length, seen: (p.seen || []).length, right: a.filter((x) => x.ok).length, answered: a.length, at: p.updated_at || l.at } : null }; }) }; }
const typeSupportOut = (heur, field) => Object.fromEntries(E.ORDER.map((c) => [c, { label: E.QT[c][0], level: heur[c].level, missing: heur[c].missing }]));

// ---------------------------------------------------------------- quizzes
const JOBS = new Map(); // quiz id -> {stage,pct}
const LIVE_STARTED = new Set(); const LIVE_MIN = 5;      // quizzes a student started solving while the rest was written (this page); the questions needed first
H.foreground = () => JOBS.size > 0;      // (a quiz being made in this page: what is prepared in the background waits for the account's idle capacity - see `low` in host.js)
const SEEN = new Map();      // quiz id -> the progress last shown and since when
const RESUMED = new Set();      // quizzes this page took up again after an interruption (once each)
// a quiz is written inside the page: closed or reloaded (a phone reloads a page left in the background for long), the work stops - said plainly, with what to do
const INTERRUPTED = 'توقّف إنشاء الكويز لأن الصفحة أُغلقت أو أُعيد تحميلها (يحدث على الجوال عند الخروج من التطبيق مدة طويلة). اضغط «إعادة المحاولة»، وأبقِ الصفحة ظاهرة حتى يجهز.';
/* A QUIZ BEING MADE IN ANOTHER TAB (the link opened twice) is not «interrupted»: each tab keeps on this device which quizzes it is making, refreshed while it makes
 * them and removed when it closes. The other tab used to mark such a quiz «failed - the page was closed» and save that, and a «retry» there made it twice. */
const TAB = rid(), RUN_KEY = 'qz_running_v1', RUN_MS = 30000;
const runsRead = () => { try { return JSON.parse(localStorage.getItem(RUN_KEY) || '{}') || {}; } catch (_) { return {}; } };
const runsWrite = (o) => { try { localStorage.setItem(RUN_KEY, JSON.stringify(o)); } catch (_) { /* storage blocked: this tab only */ } };
function markRun(id, on) { const o = runsRead(), now = Date.now(); for (const k in o) if (!o[k] || now - o[k].at > RUN_MS) delete o[k]; if (on) o[id] = { tab: TAB, at: now }; else if (o[id] && o[id].tab === TAB) delete o[id]; runsWrite(o); }
const elsewhere = (id) => { const r = runsRead()[id]; return !!r && r.tab !== TAB && Date.now() - r.at < RUN_MS; };
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') { setInterval(() => { if (!JOBS.size) return; const o = runsRead(), now = Date.now(); for (const id of JOBS.keys()) o[id] = { tab: TAB, at: now }; runsWrite(o); }, 10000);
  window.addEventListener('pagehide', () => { const o = runsRead(); let n = 0; for (const k in o) if (o[k] && o[k].tab === TAB) { delete o[k]; n++; } if (n) runsWrite(o); }); }
const LOCAL_LABEL = 'محلي (بدون ذكاء اصطناعي)';
const QDEF = { generator: 'claude', count: 20, difficulty: 'mixed', language: 'source', focus: 'balanced', mode: 'practice', shuffle_options: true, timer_minutes: null, delivery: 'online', pdf_include_key: true, external_mode: 'source_only', create_cards: false, coordinator: false };      // coordinator: «نظرة المنسق» (Claude only)
async function quizOut(q, full) {
  if (['analyzing', 'generating'].includes(q.status) && !JOBS.has(q.id)) {      // not being made in this tab: what the device holds now (another tab may have finished it)
    let now = null; try { now = await (await store()).get(K.quiz(q.id)); } catch (_) { /* the copy in memory */ }
    if (now && now.updated_at >= (q.updated_at || 0)) { cache.set(K.quiz(q.id), now); q = now; } }
  const there = ['analyzing', 'generating'].includes(q.status) && !JOBS.has(q.id) && elsewhere(q.id);      // being made in another tab of this page
  // THE QUIZ GOES ON BY ITSELF: a quiz whose page was closed or reloaded while it was being made (a phone does that to an app left in the background) is taken up
  // again the next time the app opens - from its checkpoint, the questions already written kept - instead of ending «failed». Once per page load; within six hours (a quiz left for longer waits for its «retry», which also takes up from the checkpoint).
  if (['analyzing', 'generating'].includes(q.status) && !JOBS.has(q.id) && !there && !RESUMED.has(q.id) && !hidden(q.id) && nowS() - (q.updated_at || 0) < 6 * 3600) {
    RESUMED.add(q.id); const pl = await platform();
    if (pl.aiAvailable || q.settings.generator === 'rules') { try { const gen = q.status === 'generating' && q.plan && q.plan.feasible_count > 0; await startJob(q, gen ? 'generating' : 'analyzing', () => (gen ? jobGenerate(q.id) : jobAnalyse(q.id, true))); } catch (_) { /* said below */ } } }
  if (['analyzing', 'generating'].includes(q.status) && !JOBS.has(q.id) && !there) { q.status = 'failed'; q.error = INTERRUPTED; try { await putDoc(K.quiz(q.id), q); } catch (_) { /* shown now; saved next time */ } }
  if (q._unsaved) { const why = q._unsaved; delete q._unsaved; try { await putDoc(K.quiz(q.id), q); } catch (_) { q._unsaved = why; } }      // a finished quiz not saved yet: tried again now
  const prog = { ...(JOBS.get(q.id) || (there ? { stage: 'elsewhere', pct: q.progress_pct || 5 } : { stage: q.progress_stage, pct: q.progress_pct || 0 })) }; const wait = JOBS.has(q.id) && H.waitState ? H.waitState() : null; if (wait) prog.note = wait;      // the viewer's AI asked us to wait a few seconds: said on the progress screen
  if (JOBS.has(q.id) && RESUMED.has(q.id)) prog.resumed = true;      // the screen says it went on from where it stopped
  if (JOBS.has(q.id)) { const k = prog.stage + '|' + prog.pct, seen = SEEN.get(q.id), now = Date.now(); if (!seen || seen.k !== k) SEEN.set(q.id, { k, t: now });      // how long nothing new has shown (no new step, no answer from Claude)
    prog.idle_s = Math.max(0, Math.round((now - Math.max(SEEN.get(q.id).t, H.lastAnswerAt ? H.lastAnswerAt() : 0)) / 1000)); } else SEEN.delete(q.id);
  const o = { id: q.id, title: q.title, status: q.status, settings: q.settings, error: q.error, is_demo: false, generator: q.generator, fallback: q.fallback || null, progress: prog, created_at: q.created_at, updated_at: q.updated_at, scoring: SCORING, error_code: q.error_code || null, ...(q._unsaved ? { unsaved: q._unsaved } : {}) };
  if(q.failed_run)o.diagnostics_available=true;
  if (q.status === 'generating' && q.live && JOBS.has(q.id)) o.live = { ready: (q.questions || []).length, expected: (q.plan && q.plan.requested) || 0, can_start: liveOpen(q), min: Math.min(LIVE_MIN, (q.plan && q.plan.requested) || LIVE_MIN) };      // «ابدأ الحل الآن» (see liveOpen)
  if (q.report) { o.report = q.report; o.question_count = q.report.delivered; }
  if (full) { o.plan = q.plan || null; if (q.analysis) o.analysis = { lecture_character: q.analysis.lecture_character, gaps: q.analysis.gaps, discipline_guess: q.analysis.discipline_guess, excluded_pages: q.analysis.excluded_pages, heuristic_support: q.analysis.heuristic_support, diagnostics: q.analysis.diagnostics, fallback: q.analysis.fallback,
      objectives: q.analysis.objectives.map((x) => ({ id: x.id, statement: x.statement, pages: x.pages, types: Object.keys(x.supports) })) }; o.source_preview = q.source_preview; }
  return o;
}
async function touch(q) { if (hidden(q.id)) return; q.updated_at = nowS(); await putDoc(K.quiz(q.id), q);      // (a quiz deleted while it was being made is not brought back by its job)
  if (!['analyzing', 'generating'].includes(q.status)) progress({ stage: 'quiz', id: q.id, status: q.status }); }      // the quiz screen shows a finished quiz AT ONCE (it no longer waits for its next 1.5 s check)
/* A JOB NEVER STOPS IN SILENCE: whatever fails in it - a read, a save, Claude - the quiz ends «failed» with the reason, and the screen says so. Before, a read or
 * a save that failed at the start or at the end of a job left the quiz «busy» for ever: the student's progress bar never moved again (until a reload). */
/* THE PROGRESS BAR ONLY GOES FORWARD, AND MOVES FROM THE FIRST SECOND. It used to read 10% while the lecture was read, 30% while analysed, then fall to 0 once the
 * writing began - and stay there until the first questions were written AND checked (a real account: 40-80 s; measured: 27 s still at 0 for 20 questions, 48 s for
 * 50) - since it counted accepted questions only. Now one scale for the whole job: reading and analysis 0-12, writing and checking 12-100 (the engine counts a
 * question written and being checked as most of the way, one being written as part of it by the time it has taken - see `work` there), and a value never lower
 * than the one already shown (a draft sent back takes its share away: the bar waits instead of going back). */
const PREP = 12;      // (%) the bar's part for reading and analysing the lecture
const PSER = new Map();      // quiz id -> [t (ms), pct, stage]: the bar as it was shown, each change (the owner's diagnostics)
const jobSet = (id, o) => { const was = JOBS.get(id); const v = was && was.pct > o.pct ? { ...o, pct: was.pct } : o; JOBS.set(id, v);
  const ser = PSER.get(id) || []; const last = ser[ser.length - 1]; if (!last || last[1] !== v.pct || last[2] !== v.stage) { ser.push([Date.now(), v.pct, v.stage]); if (ser.length > 600) ser.splice(0, ser.length - 600); PSER.set(id, ser); } };
const genPct = (f) => Math.min(99, Math.round(PREP + (100 - PREP) * Math.max(0, Math.min(1, f))));
async function startJob(q, status, job) {
  JOBS.set(q.id, { stage: 'queued', pct: (JOBS.get(q.id) || {}).pct || 0 }); markRun(q.id, true); q.status = status; q.error = null; q.error_code = null;      // (marked before it is saved: another tab never sees it «busy» and orphaned; a run carried on - the missing questions written after it - keeps the bar where it is)
  try { await touch(q); } catch (e) { JOBS.delete(q.id); markRun(q.id, false); q.status = 'failed'; q.error = jobErr(e); q.error_code = (e && e.code) || null; throw e; }
  job().catch((e) => jobFailed(q.id, e)).finally(() => markRun(q.id, false));
}
async function jobFailed(id, e) {
  JOBS.delete(id); const q = cache.get(K.quiz(id)); if (!q || q.status === 'ready') return; delete q.live; q.status = 'failed'; q.error = jobErr(e); q.error_code = (e && e.code) || null;
  try { await touch(q); } catch (_) { progress({ stage: 'quiz', id, status: q.status }); }      // not even saved: the screen still shows why (the quiz is in memory)
}
/** Say WHAT was found and what to do, instead of a dead-end sentence. */
const srcStats = (pages) => ({ pages: pages.length, words: pages.reduce((n, p) => n + String(p.text || '').split(/\s+/).filter(Boolean).length, 0) });
function noObjectivesMessage(generator, d) {
  if (generator === 'rules') return `لم يجد التوليد المحلي ما يكفي لبناء أسئلة في هذا النطاق (${d.pages} صفحة، نحو ${d.words} كلمة؛ وُجد ${d.defs} تعريفًا و${d.lists} قائمة و${d.cloze} جملة صالحة لإكمال الفراغ). هذا الوضع يحتاج جملًا كاملة أو تعريفات بصيغة «مصطلح: شرح» أو قوائم تحت عنوان. جرّب نطاقًا أوسع، أو اربط ذكاءً اصطناعيًا ليفهم الملف مهما كانت صياغته.`;
  return `النص المقروء في هذا النطاق قليل جدًا لبناء أهداف (${d.pages} صفحة، نحو ${d.words} كلمة). وسّع نطاق الصفحات، أو تأكد أن الملف نصي لا صور ممسوحة.`;
}
/* The AI analysis of a lecture (its objectives and its profile) depends only on the pages' text and a few settings: analysed once, it is kept (this device, the 20 most recent) and
 * reused - a second quiz from the same lecture, a retry after a failure, a different count or difficulty all skip this whole phase (several model calls). A degraded (fallback)
 * analysis is never kept. ANALYSIS_V changes whenever the analysis changes shape: older ones are then ignored. */
const ANALYSIS_V = 'a7';      // a7: every objective carries the coordinator's odds and points («نظرة المنسق»). a5: a section of short slides the first reading skipped is analysed again (the sections are applied after the cache: a change in them needs no new analysis)
const hash53 = (str) => { let h1 = 0xdeadbeef, h2 = 0x41c6ce57; for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); } h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909); h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909); return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36); };
const aKeyOf = (pages, st) => 'acache_' + hash53(ANALYSIS_V + '|' + (st.field || '') + '|' + (st.external_mode || '') + '|' + pages.map((p) => p.ref + '\u0001' + p.text).join('\u0002'));
async function analyseCached(pages, st, sec) {
  let key = null; try { key = aKeyOf(pages, st); } catch (_) { /* no cache */ }
  if (key) { try { const hit = await getDoc(key); if (hit && hit.v === ANALYSIS_V && hit.analysis && hit.analysis.objectives) return JSON.parse(JSON.stringify(hit.analysis)); } catch (_) { /* a damaged entry is just a miss */ } }
  if (key && ANALYSING.has(key)) return JSON.parse(JSON.stringify(await ANALYSING.get(key)));      // already being analysed (prepared while the student chose the settings): wait for THAT call, never a second one
  const run = (async () => { const a = await E.analyse(llm, pages, st, { concurrency: H.concurrency || 1, chunkChars: H.analysisChunkChars || 0, aiOnly: AI_ONLY, sectionOf: sec ? (r) => (sec[r] || {}).key || '' : null });
    if (key && !a.fallback && a.objectives.length) { try { await putDoc(key, { kind: 'acache', id: key, v: ANALYSIS_V, analysis: JSON.parse(JSON.stringify(a)), at: nowS() });
      const all = (await listKind('acache')).sort((x, y) => (y.at || 0) - (x.at || 0)); for (const x of all.slice(20)) await delDoc(x.id); } catch (_) { /* the cache is an optimisation: never a failure */ } }
    return a; })();
  if (key) { ANALYSING.set(key, run); run.then(() => ANALYSING.delete(key), () => ANALYSING.delete(key)); }
  return JSON.parse(JSON.stringify(await run));
}
const ANALYSING = new Map();      // lecture text -> the analysis in progress
// how long this page has been hidden (screen off, another app): a quiz is written inside the page, so that time is not the quiz's own - it is reported apart
let HIDDEN_MS = 0, hiddenAt = null; const hiddenNow = () => HIDDEN_MS + (hiddenAt ? Date.now() - hiddenAt : 0);
/* THE OWNER'S DIAGNOSTICS SEE THE DEVICE: when the page was hidden, frozen, cut off from the network - and when it simply did not run. A phone stops a page left in
 * the background without always saying so (a real quiz spent 3 minutes with no request at all, nothing recorded): a heartbeat every 5 s that comes more than 10 s late
 * is such a gap, with its length. EVENTS: [t (s), what, detail] of the last two hours. */
const EVENTS = []; const evt = (k, d) => { const t = Date.now(); EVENTS.push([Math.round(t / 100) / 10, k, d == null ? null : d]); while (EVENTS.length > 400 || (EVENTS.length && EVENTS[0][0] < t / 1000 - 7200)) EVENTS.shift(); };
try { if (typeof document !== 'undefined') { document.addEventListener('visibilitychange', () => evt(document.visibilityState)); ['freeze', 'resume'].forEach((k) => document.addEventListener(k, () => evt(k))); }
  if (typeof window !== 'undefined' && typeof setInterval === 'function') { window.addEventListener('pagehide', () => evt('pagehide')); window.addEventListener('pageshow', (e) => evt('pageshow', e && e.persisted ? 'from_cache' : null));
    window.addEventListener('online', () => evt('online')); window.addEventListener('offline', () => evt('offline'));
    let beat = Date.now(); setInterval(() => { const now = Date.now(), late = now - beat - 5000; if (late > 10000) evt('gap', Math.round(late / 1000)); beat = now; }, 5000); } } catch (_) { /* no page */ }
const deviceOf = () => { try { const ua = String(navigator.userAgent || ''); return { ua: ua.slice(0, 220), mobile: /Mobi|Android|iPhone|iPad|iPod/i.test(ua), screen: [window.innerWidth, window.innerHeight], framed: window.top !== window, cores: navigator.hardwareConcurrency || null, memory: navigator.deviceMemory || null, online: navigator.onLine !== false }; } catch (_) { return null; } };
/* THE TIME A QUIZ IS GIVEN (Claude only): every question ready within 100 s of «create» - the time the page was hidden does not count (the browser holds the
 * requests then). A further round of top-ups starts only when it can end inside it; the rounds before it are planned to deliver the count. */
const CFG = (typeof window !== 'undefined' && window.QZ_CONFIG) || {};      // (tests may shorten the two limits)
const QUIZ_LIMIT_MS = +CFG.quizLimitMs || 97000, QUIZ_HARD_MS = +CFG.quizHardMs || 600000;      // the time a quiz is given; the time it may never pass - a safety ceiling only (10 min): the count is never cut by the clock
const mark = (q, k) => { if (!q.timing) q.timing = {}; const t0 = q.timing.t0 || Date.now(); q.timing.marks = { ...(q.timing.marks || {}), [k]: Date.now() - t0 }; };      // (the owner's diagnostics)
const quizDeadline = (q, ms = QUIZ_LIMIT_MS) => { const t0 = (q.timing && q.timing.t0) || Date.now(), h0 = (q.timing && q.timing.hidden0) || 0; return () => t0 + (typeof ms === 'function' ? ms() : ms) + Math.max(0, hiddenNow() - h0); };
const hardMs = () => +CFG.quizHardMs || QUIZ_HARD_MS;      // (read as it runs: a test widens it once a run has been cut)
try { if (typeof document !== 'undefined') { if (document.visibilityState === 'hidden') hiddenAt = Date.now(); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') hiddenAt = Date.now(); else if (hiddenAt) { HIDDEN_MS += Date.now() - hiddenAt; hiddenAt = null; } }); } } catch (_) { /* no document */ }
/* ---- The owner's lecture_reader on the AI path (shared/owner_rules.js, a faithful port of lecture_reader.py). Before the AI analyses or writes anything,
 * every part of every page is classified by the owner's rules: assessable (include), context only (headings, objectives heading, closing), excluded (lecturer,
 * institution, objectives, logistics, page numbers, copyright, references), or uncertain (review). The AI itself then settles the uncertain parts with the
 * owner's own prompt (resolve_reviews) - the smart reading. What it excludes never reaches the analysis or the writing; headings and labels stay as context,
 * and a question's quote must lie inside an approved part (validate_question_evidence), never in a heading, an objective or a credit. Kept per lecture text,
 * like the analysis, so the read-ahead does it while the student chooses, and a second quiz from the same lecture does not read it again. */
const READ_V = 'r3'; const READING = new Map();      // lecture text -> the reading in progress (r3: every line the rules are not sure of is read by Claude)
const ownerRules = () => (typeof window !== 'undefined' && window.QZ_OWNER) || null;
/* THE TEXT THE AI READS: every part of a page the reader did not exclude, in the page's own order. A fact keeps the label it belongs to («Astrocytes:» / «- Provide the
 * nutrients to the neurons.»; «Ventral (anterior) horn:» / «contains the cell bodies of motor neurons…») - with the labels taken out (only the first heading was kept),
 * a real lecture reached Claude as facts without their names, and 4 of its 20 sections were refused as «fragmentary». A heading, a label or an uncertain part is
 * there to be understood, not quoted: the evidence of a question must still lie inside an approved part (validate_question_evidence). */
/* A LIST UNDER ITS HEADING IS A TAUGHT FACT (our rule beside the owner's reader, which reads every short item alone as a label): «Its divided into 4 parts» +
 * «Fimbria / Infundibulum / Ampulla / Isthmus» are the four parts of the fallopian tube. A real 48-page lecture lost such slides entirely (14 of its 42 text pages:
 * the female organs, the parts of the tube, the external genitalia, the male duct system) and a quiz chased one of them round after round. A heading followed by
 * three or more short items - never an objective, an outline, the references or a credit - is kept for the questions, and a quote from inside it is evidence.
 * A BULLETED ITEM IS A LIST ITEM AT ANY LENGTH (up to 40 words): a real lecture made of lists had items of seven to nine words and items with their sub-points;
 * each one broke its list, every list was lost, and 70 of its 180 drafts were thrown away for quoting a line that was not «approved» - and three of its slides
 * were never asked. */
const ENUM_META = /\b(objectives?|outline|contents|agenda|references?|bibliography|acknowledg\w*|questions?\??|thank\w*)\b/i;
const wordsIn = (x) => (String(x).match(/[\p{L}\p{N}]+/gu) || []).length;
const BULLETED = /^\s*(?:[•▪◦●∙○■□➢➤►▸‣⁃*\-–‒—]|\d{1,2}[.)])\s*\S/u;
function enumBlocks(O, us) {
  const listy = (u) => { const w = wordsIn(u.text); return !u.hard_exclusion && u.decision !== 'exclude' && u.category !== 'topic_heading' && w >= 1 && (w <= 6 || (w <= 40 && BULLETED.test(u.text))); };
  const out = [];
  const title = (u, i) => i === 0 && wordsIn(u.text) <= 6 && !BULLETED.test(u.text) && !/[.:;?!؟]\s*$/.test(u.text);      // (the slide's own first line, short, no full stop: its title, whatever the rules filed it as - a two-word title read as a claim)
  for (let i = 0; i < us.length; i++) { const hd = us[i]; if ((hd.category !== 'topic_heading' && !title(hd, i)) || hd.decision === 'exclude' || ENUM_META.test(hd.text) || (O.QUESTION_META && O.matches(O.QUESTION_META, hd.text))) continue;
    let j = i + 1; while (j < us.length && listy(us[j])) j++; if (j - i - 1 >= 3) { out.push(us.slice(i, j)); i = j - 1; } }
  return out;
}
/** the lines of a list that only name what follows: its heading, and in a list of two levels («• Parent» over «– its points») each parent followed by its own points -
 *  read by the writer, never evidence alone (a real lecture of fragments: «• Thick part» was a label over its facts, not a fact) */
const LIST_MARK = /^\s*([•▪◦●∙○■□➢➤►▸‣⁃*\-–‒—]|\d{1,2}[.)])/u; const markOf = (t) => { const m = LIST_MARK.exec(String(t)); return m ? (/\d/.test(m[1]) ? 'n' : m[1]) : null; };
function listLabels(bl) { const out = new Set([bl[0].unit_id]), items = bl.slice(1), top = items.map((u) => markOf(u.text)).find(Boolean);
  items.forEach((u, i) => { const m = markOf(u.text), n = i + 1 < items.length ? markOf(items[i + 1].text) : null; if (m && m === top && n && n !== top) out.add(u.unit_id); }); return out; }
const CTX_MARK = '\u27e6context\u27e7 ';      // (see readForAI: a heading or label the writer reads but never quotes)
const aiText = (O, us) => us.filter((u) => u.decision !== 'exclude').map((u) => String(u.category === 'topic_heading' ? O.cleanLead(u.text) : u.text).trim()).filter(Boolean).join('\n');
const rKeyOf = (src) => 'rcache_' + hash53(READ_V + '|' + src.pages.map((p) => p.ref + '\u0001' + p.text).join('\u0002'));
async function readForAI(src) {
  const O = ownerRules(); if (!O || !llm || !src.pages.length) return { src: { ...src, pages: src.pages.map(withFig) }, check: null, stats: null };
  const key = rKeyOf(src);
  const pages = src.pages.map((p, i) => O.pageFromText(i + 1, p.text)); let report = O.readPages(pages, 'lecture'); const report0 = report;      // (report0: the rules' own reading, where headings are still headings)
  let decided = null; try { const hit = await getDoc(key); if (hit && hit.v === READ_V) decided = hit.decisions; } catch (_) { /* a miss */ }
  if (!decided && READING.has(key)) decided = await READING.get(key);      // the same lecture is already being read (the upload's read-ahead): wait for it, never a second request
  if (!decided) { let done; READING.set(key, new Promise((r) => { done = r; }));
    decided = {}; let complete = true;
    // THE SMART READING DECIDES: the owner's rules are sure of two things only - a full taught sentence (approved) and what is not lecture content (the lecturer, the
    // institution, objectives, references, logistics, page numbers: hard_exclusion). Every other line - a slide fragment («– Plasma membrane of a muscle fiber»), a heading,
    // a label, an uncertain part - is read by Claude with the owner's own review prompt: a taught fact is approved, a heading or a bare label stays context. (The rules alone
    // called most of a slide-fragment lecture «short labels»: a real 50-question quiz lost 24 of its 54 drafts to that and ended at 21.)
    const pending = report.units.filter((u) => !u.hard_exclusion && (u.decision === 'review' || u.decision === 'context') && !(u.kind === 'table' && !u.layout_verified))
      .map((u) => (u.decision === 'review' ? u : { ...u, decision: 'review' }));
    const chunks = []; for (let i = 0; i < pending.length; i += 30) chunks.push(pending.slice(i, i + 30));      // side by side, each small enough to answer every line
    await E.mapLimit(chunks, H.concurrency || 1, async (part) => {
      try { const r = await O.resolveReviews(O.makeReport('lecture', part, []), (prompt) => llm.json('reading', 'You classify uncertain lecture fragments for a quiz, exactly as instructed.', prompt));
        r.units.forEach((u) => { decided[u.unit_id] = u.decision; }); }
      catch (_) { complete = false; }      // not settled: those parts stay out of the evidence (the owner's rule: uncertain is never assumed assessable)
    });
    if (complete) { try { await putDoc(key, { kind: 'rcache', id: key, v: READ_V, decisions: decided, at: nowS() }); const all = (await listKind('rcache')).sort((x, y) => (y.at || 0) - (x.at || 0)); for (const x of all.slice(20)) await delDoc(x.id); } catch (_) { /* optimisation only */ } }
    done(decided); READING.delete(key);
  }
  // A SLIDE'S HEADING STAYS ITS HEADING: Claude's reading may put a heading out («not a fact»), and the writer then lost what the slide is about and the list under it
  // (a real lecture lost every heading this way, and with them every list of the lecture). A heading is context - read by the writer, never evidence - whatever is decided.
  report = O.makeReport('lecture', report.units.map((u) => { const d = decided[u.unit_id]; if (!d || (d === 'exclude' && u.category === 'topic_heading' && !u.hard_exclusion)) return u; return { ...u, decision: d, category: 'semantic_review' }; }), report.warnings);
  const counts = report.counts(); const byNo = new Map();
  report.units.forEach((u) => { if (!byNo.has(u.page)) byNo.set(u.page, []); byNo.get(u.page).push(u); });
  const fin = new Map(report.units.map((u) => [u.unit_id, u])); const by0 = new Map(); report0.units.forEach((u) => { if (!by0.has(u.page)) by0.set(u.page, []); by0.get(u.page).push(u); });
  // a list Claude put out (not lecture content) stays out; the items of a list it put out leave only themselves (more than half of the items out: the whole list is out)
  const finOut = (u) => (fin.get(u.unit_id) || u).decision === 'exclude';
  const enums = new Map(); by0.forEach((us, n) => { const bl = enumBlocks(O, us).map((b) => { const items = b.slice(1), out = items.filter(finOut).length; return finOut(b[0]) || out * 2 > items.length ? null : [b[0], ...items.filter((u) => !finOut(u))]; }).filter((b) => b && b.length >= 4); if (bl.length) enums.set(n, bl); });
  const hasFig = (p) => !!(p.fig && p.fig.length);
  const kept = src.pages.map((p, i) => { const us = byNo.get(i + 1) || []; if (!us.some((u) => u.decision === 'include') && !enums.has(i + 1) && !hasFig(p)) return null; return withFig({ ...p, text: aiText(O, us) }); }).filter(Boolean);
  // WHAT THE WRITER MAY QUOTE: the pages keep their headings and labels (they tell what a slide is about), but only a taught sentence, a line of a list, or a line read in
  // the slide's picture passes the check below. Unmarked, Claude quoted the headings and labels too: a real 50-question quiz («7-CVS 2») lost 58 of its 190 drafts to
  // «the quote is not from an approved part» - each a written question thrown away and written again. The writer's copy of a page marks those lines (the check is unchanged)
  const labels = new Set([...enums.values()].flat().flatMap((b) => [...listLabels(b)])), inEnum = new Set([...enums.values()].flat(2).map((u) => u.unit_id).filter((x) => !labels.has(x)));
  const writer = {}; src.pages.forEach((p, i) => { const us = byNo.get(i + 1) || []; if (!us.length) return;
    const t = us.filter((u) => u.decision !== 'exclude').map((u) => { const x = String(u.category === 'topic_heading' ? O.cleanLead(u.text) : u.text).trim(); const short = u.decision === 'context' && u.category !== 'topic_heading' && (String(u.text).match(/[\p{L}\p{N}]+/gu) || []).length <= 3;      /* (a short label may end a sentence the slide broke in two: the check takes it inside a quote) */
      return x && u.decision !== 'include' && !inEnum.has(u.unit_id) && !short ? CTX_MARK + x : x; }).filter(Boolean).join('\n');
    if (t.includes(CTX_MARK)) writer[p.ref] = withFig({ ...p, text: t }).text; });
  if (!kept.length) return { src: { ...src, pages: src.pages.map(withFig) }, check: null, stats: { counts, applied: false } };      // the reader approved nothing here: the AI reads the pages as they are (the local path, and its checks, still stand)
  const noOf = Object.fromEntries(src.pages.map((p, i) => [p.ref, i + 1]));
  // the owner's rule first: the quote inside ONE approved unit. Then the same rule over a sentence the PDF broke into pieces - a line wrapped onto the next one («Synapse
  // between a motor neuron and a» / «skeletal muscle fiber»), a superscript split off («Ca» «2+» «and holds tropomyosin»): the quote may run over neighbouring units of its page,
  // compared without spaces, as long as at least 70% of it lies in approved units and anything else in between is a short label (three words at most) - never a heading
  // line of four words or more, an objective, a credit or an excluded part
  const byPage = new Map(); report.units.forEach((u) => { if (!byPage.has(u.page)) byPage.set(u.page, []); byPage.get(u.page).push(u); });
  const sq = (x) => String(x || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}%+=<>]/gu, ''); const nW = (x) => (String(x).match(/[\p{L}\p{N}]+/gu) || []).length;
  const passable = (u) => u.decision === 'include' || (u.decision === 'context' && u.category !== 'topic_heading' && nW(u.text) <= 3);
  const figOf = Object.fromEntries(src.pages.map((p, i) => [i + 1, hasFig(p) ? p.fig.map((l) => String(l).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}%+=<>]/gu, '')) : []]));
  const inApproved = (pageNo, quote) => { try { report.unitEvidence(pageNo, quote); return true; } catch (_) { /* below */ }
    { const q0 = String(quote || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}%+=<>]/gu, ''); const fl = figOf[pageNo] || []; if (q0.length >= 3 && (fl.some((l) => l.includes(q0)) || fl.join('').includes(q0))) return true; }      // the lines read in the slide's picture
    const q = sq(quote); if (q.length < 12) return false; const us = byPage.get(pageNo) || [];
    for (let i = 0; i < us.length; i++) { if (!passable(us[i])) continue; let t = ''; const segs = [];
      for (let j = i; j < Math.min(us.length, i + 6) && passable(us[j]); j++) { const x = sq(us[j].text); segs.push([t.length, t.length + x.length, us[j].decision === 'include']); t += x;
        const k = t.indexOf(q); if (k < 0) continue; const inc = segs.reduce((n, [a, b, ok]) => n + (ok ? Math.max(0, Math.min(b, k + q.length) - Math.max(a, k)) : 0), 0); if (inc >= 0.7 * q.length) return true; } }
    const unNum = (x) => sq(String(x).replace(/(^|\s)(\d{1,2}[.)]|[•▪◦●\-–])(?=\s)/g, ' '));      // a list's own numbering and bullets are not part of what it says
    for (const bl of enums.get(pageNo) || []) { const lab = listLabels(bl), parts = bl.map((u) => unNum(u.category === 'topic_heading' ? O.cleanLead(u.text) : u.text)), t = parts.join(''), qq = unNum(quote); if (qq.length < 8) continue;
      const spans = []; let a = 0; parts.forEach((x, i) => { if (!lab.has(bl[i].unit_id)) spans.push([a, a + x.length]); a += x.length; });
      for (let k = t.indexOf(qq); k >= 0; k = t.indexOf(qq, k + 1)) if (spans.some(([x, y]) => Math.min(y, k + qq.length) > Math.max(x, k))) return true; }      // (into an item: the list's heading or a label over its points alone is never evidence)
    return false; };
  const check = (c) => { if (O.matches(O.QUESTION_META, c.stem)) return 'السؤال عن بيانات العرض أو أهداف المحاضرة، لا عن محتواها (قواعد قراءة المحاضرة).';
    for (const e of c.evidence || []) if (!inApproved(noOf[e.page], e.quote)) return 'الاقتباس ليس من جزء معتمد للأسئلة (عنوان أو هدف أو بيانات محاضر أو جزء غير محسوم). استشهد بجملة تعليمية من الصفحة.';
    return null; };
  // a quote that strays out of the approved part (a heading or a label run into the sentence) is moved onto the approved sentence of its page that holds most of it -
  // never onto another statement: the new quote holds at least 60% of the quote's words, and is itself mostly made of them
  const wordsOf = (x) => (String(x || '').toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || []);
  const fix = (c) => { let changed = false; for (const e of c.evidence || []) { const no = noOf[e.page]; if (!no || inApproved(no, e.quote)) continue; const qw = new Set(wordsOf(e.quote)); if (qw.size < 4) continue; let best = null, bs = 0;
      for (const u of byPage.get(no) || []) { if (u.decision !== 'include') continue; for (const sent of String(u.text).split(/(?<=[.!?؟;])\s+|\n+/u)) { const t = sent.trim(); if (t.length < 20 || t.length > 220) continue; const tw = new Set(wordsOf(t)); const hit = [...tw].filter((w) => qw.has(w)).length;
          if (hit / qw.size > bs && hit / Math.max(1, tw.size) >= 0.5) { bs = hit / qw.size; best = t; } } }
      if (best && bs >= 0.6 && inApproved(no, best)) { e.quote = best; changed = true; } }
    return changed; };
  return { src: { ...src, pages: kept }, check, fix, writer: (r) => writer[r] || null, stats: { counts, applied: true, pages_kept: kept.length, pages: src.pages.length, list_pages: enums.size, figure_pages: src.pages.filter(hasFig).length } };
}
/* The analysis does not wait for the reading: it reads the lecture as the owner's reader has already decided it WITHOUT the AI (its certain metadata out, the uncertain
 * fragments still in), at the same moment as the AI settles those fragments. reconcileRead() then keeps of the analysis only the pages the finished reading kept, so the
 * questions are still written and checked on exactly the reading's text. Same text every time for a lecture, so the read-ahead and the quiz share one analysis. */
function preRead(src) {
  const O = ownerRules(); if (!O || !src.pages.length) return src.pages;
  const report = O.readPages(src.pages.map((p, i) => O.pageFromText(i + 1, p.text)), 'lecture'); const byNo = new Map(); report.units.forEach((u) => { if (!byNo.has(u.page)) byNo.set(u.page, []); byNo.get(u.page).push(u); });
  const kept = src.pages.map((p, i) => { const us = byNo.get(i + 1) || []; if (!us.some((u) => u.decision === 'include' || u.decision === 'review') && !enumBlocks(O, us).length) return null; return { ...p, text: aiText(O, us) }; }).filter(Boolean);
  return kept.length ? kept : src.pages;
}
/* THE LECTURE'S OWN SECTIONS - its structure, not the analysis's wording. A slide heading starts a section; the slides after it that repeat that heading
 * («… (continued)», «(2/3)», «Part 2», «تابع») or carry none stay in it. Used for the coverage, the forms of each section and the batches. Only for a lecture
 * that shows its structure (headings on at least 40% of its pages, two sections or more, no single «section» spanning most of a long deck, as a running header
 * would): otherwise the sections are the topics the analysis found. ref -> { key, label }. */
// continuation marks, as whole words only («Contraction» and «Control» are not «cont.»): (continued), cont'd, contd, cont., تابع, تكملة, يتبع; «(2/3)», «2 of 3»; «Part 2»
const SEC_CONT = /[(\[]?\s*(?:(?<!\p{L})cont(?:inued|['’]?d)?\.?(?!\p{L})|(?<!\p{L})(?:تابع|تكملة|يتبع)(?!\p{L}))\s*[)\]]?/giu;
const secClean = (h) => String(h || '').replace(SEC_CONT, ' ').replace(/[(\[]\s*\d+\s*(?:\/|of|من)\s*\d+\s*[)\]]/giu, ' ').replace(/[-–—:]?\s*(?<!\p{L})(?:part|pt\.?)\s*\d+(?!\p{L})/giu, ' ').replace(/\s+/g, ' ').trim();
const secKeyOf = (h) => secClean(h).toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim().replace(/^(?:the|a|an) (?=\S)/, '');      // «The action potential» and «Action Potential» are one section
// an exercise slide («Check your understanding», «Quiz», «تحقق من فهمك») reviews the section it follows: it neither starts a section nor names one
const EXERCISE = /^(?:check (?:your|for) understanding|test (?:your ?self|your knowledge|your understanding)|self ?(?:check|test|assessment)|quick (?:check|quiz)|(?:review|practice|revision|discussion|study) questions?|questions?|quiz(?:zes)?|pop quiz|exercises?|activit(?:y|ies)|case (?:study|studies|scenarios?)|think about it|تحقق من فهمك|اختبر (?:نفسك|معلوماتك|فهمك)|اسئله(?: (?:للمراجعه|المراجعه|ونقاش|تقويميه))?|تمارين|تمرين|نشاط|انشطه|حاله (?:دراسيه|سريريه)|سؤال|تقويم)$/u;
// a title broken over two lines ends on a word no title ends with («Basic Functions of the» + «Nervous System»)
const OPEN_END = /(?:^|\s)(?:of|the|and|in|on|for|to|with|a|an|from|by|at|or|its|their|vs\.?|versus|&|between|into|within|و|في|من|إلى|على|عن|مع|بين)$/iu;
const exKey = (t) => secKeyOf(t).replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
const SEC_FN = new Set('of the and in on for to with a an from by at or vs vs. versus its their between into within'.split(' '));
const bulletL = (l) => /^[-–—•●▪◦*>➢✓]|^\(?\d+\s*[.)\-]|^\(?[a-z][.)]\s/i.test(l), wordsL = (l) => l.split(/\s+/).filter(Boolean), punctEnd = (l) => /[.!?;:؟،,]$/.test(l);
const FIGCAP = /^(?:fig(?:ure)?s?\.?|شكل|صورة)\s*[\d٠-٩]/iu;      // «Fig.10: …», «Figure 17–3»: a caption, never a title
const titleEnd = (l) => /[.!;:،,]$/.test(l);      // a title may be a question («How Does the PG Affect GFR?»): only a sentence end or a list's comma ends it
const CONNECTOR = /^(?:except|but|and|or|not|only|also|however|therefore|thus|hence|then|so|vs\.?|versus)$/i;      // a lone connector line («EXCEPT» set apart on a slide) is not a title
const titleLine = (l) => l.length <= 80 && wordsL(l).length <= 10 && !titleEnd(l) && !bulletL(l) && !!secKeyOf(l) && /\p{L}{2}/u.test(l) && !FIGCAP.test(l) && /^[\p{L}\p{N}(\[«"']/u.test(l) && !CONNECTOR.test(l.trim());      // (a line opening with an arrow or a sign - «↓↓ GFR» - is a diagram's label)      // a bare page number («23») is not a title either
// Title Case: most of its words (not «of», «the»…) start with a capital
// every word of it that names something starts with a capital: the second half of a wrapped title («… the Definition of Renal» + «Clearance»), never a
// diagram's label under it («… Tubular Reabsorption» + «Adrenal gland»)
const allCapped = (l) => { const w = wordsL(l).filter((x) => /^\p{L}/u.test(x) && !SEC_FN.has(x.toLowerCase())); return w.length > 0 && w.every((x) => /^\p{Lu}/u.test(x)); };
const capped = (l) => { const w = wordsL(l).filter((x) => /^\p{L}/u.test(x) && !SEC_FN.has(x.toLowerCase())); return w.length > 0 && w.filter((x) => /^\p{Lu}/u.test(x)).length / w.length >= .5; };
/* a heading in capitals that opens the slide's first sentence, before a colon: two to six words, no small letter («ADH: …» is a term, not a heading) */
const capsLead = (l) => { const m = /^([^:]{4,60}):\s*\S/u.exec(String(l || '')); if (!m) return null; const h = m[1].trim(), w = wordsL(h);
  return w.length >= 2 && w.length <= 6 && !/\p{Ll}/u.test(h) && (h.match(/\p{Lu}/gu) || []).length >= 8 && !bulletL(h) ? h : null; };
const shortItem = (x) => !!x && !bulletL(x) && wordsL(x).length <= 4 && !punctEnd(x);
function lectureSections(pages) {
  const O = ownerRules(); if (!O || !pages || pages.length < 2) return null;
  let rep; try { rep = O.readPages(pages.map((p, i) => O.pageFromText(i + 1, p.text)), 'lecture'); } catch (_) { return null; }
  const lines = pages.map((p) => String(p.text || '').split('\n').map((l) => l.trim()).filter(Boolean));
  // the reader's own finds: a slide's topic heading, and the short label lines of each slide (a title the slide's text puts lower down is one of them)
  const tops = {}, labels = {}; rep.units.forEach((u) => { const t = String(u.text || '');
    if (u.category === 'topic_heading' && tops[u.page] == null && secKeyOf(t)) tops[u.page] = t.split('\n')[0].trim();
    if (u.category === 'topic_heading' || u.category === 'short_label') t.split('\n').forEach((l) => (labels[u.page] ||= new Set()).add(secKeyOf(l))); });
  // a slide's TITLE is its first line when that line looks like one: short, no sentence end (nor «:» - «There are two main types of cells:» opens a list), not a
  // bullet, with more lines under it (the reader may file «Hormonal Control: ADH» as a «term: definition» line - as a title it still starts a section)
  const firsts = lines.map((ls, i) => { const top = tops[i + 1]; if (top) { const j = ls.findIndex((l) => l === top || l.startsWith(top)); return { j: Math.max(0, j), t: top }; }
    const cap = capsLead(ls[0]); if (cap) return { j: 0, t: cap, cap: true };      // «MAXIMUM EJECTION PHASE: The ventricles contract…» - the slide's title opens its first sentence
    return ls.length >= 3 && titleLine(ls[0]) ? { j: 0, t: ls[0] } : null; });
  const known = new Set(firsts.filter(Boolean).map((f) => secKeyOf(f.t)));
  // A TITLE THAT OPENS SEVERAL SLIDES is complete as it is: the short line under it is the slide's first term, not the rest of the title (a real lecture's
  // «Movement Classifications» / «Abduction» / «• Moving away…» became five sections «Movement Classifications Abduction», «… Inversion», …)
  const sameSec = (k) => String(k || '').replace(/ /g, '');      // (compared without a trailing «(…)»: «Basic Bone Anatomy (bone structure)» and «Basic Bone Anatomy» are one section)
  const opens = {}; firsts.forEach((f) => { if (f) opens[secKeyOf(f.t)] = (opens[secKeyOf(f.t)] || 0) + 1; });
  const freq = {}; lines.forEach((ls) => new Set(ls.map(secKeyOf)).forEach((k) => { freq[k] = (freq[k] || 0) + 1; }));
  const runningHeader = (l) => freq[secKeyOf(l)] > Math.max(3, 0.3 * pages.length);
  // a title wrapped onto the next line is joined with it («Organization of The Nervous» + «System»); three short lines in a row are a list, and a line that is
  // itself a slide title elsewhere («Neurons») is not the second half of this one
  const wrapped = (ls, i) => { const t = ls[i], nx = ls[i + 1], after = ls[i + 2];
    if (CONNECTOR.test(String(t).trim())) return null;      // «EXCEPT» set apart over a sentence in capitals: no title here
    const asked = /[?؟]$/.test(t);      // a title that is a question is complete: what follows it is the slide's own text
    if(!asked && nx && titleLine(nx) && !bulletL(nx)){
      let j=i+1,h=t;
      while(j<=i+2 && j<ls.length && titleLine(ls[j]) && !runningHeader(ls[j]) && wordsL(h).length+wordsL(ls[j]).length<=17){
        const x=ls[j],tie=OPEN_END.test(h)||/^(?:the|of|for|to|in|on|and|with|a|an)\s+\p{Lu}/u.test(x)||(j>i+1 && /^\p{Lu}/u.test(x) && capped(x));
        if(!tie)break;h+=' '+x;j++;}
      if(j>i+1 && (!ls[j]||bulletL(ls[j])||punctEnd(ls[j])||wordsL(ls[j]).length>=7))return h;
    }
    if (!asked && nx && /[?؟]$/.test(nx) && !bulletL(nx) && (OPEN_END.test(t) ? wordsL(nx).length <= 4 : capped(t) && wordsL(nx).length <= 2)) return t + ' ' + nx;      // a question title over two lines: «What Determines the Composition of» + «Filtrate?», «How Does the Nephron Reabsorb» + «Substances?»
    if (!nx || bulletL(nx) || punctEnd(nx) || !secKeyOf(nx) || known.has(secKeyOf(nx))) return t;
    const n = wordsL(t).length + wordsL(nx).length;
    const caps = (x) => /\p{Lu}{2}/u.test(x) && !/\p{Ll}/u.test(x);
    if (!asked && caps(t) && caps(nx) && wordsL(nx).length <= 4 && n <= 10) return t + ' ' + nx;      // a title in capitals over two lines («TUBULOGLOMERULAR» + «FEEDBACK»)
    if (OPEN_END.test(t)) return wordsL(nx).length <= 4 && n <= 12 ? t + ' ' + nx : t;
    if (wordsL(t).length < 2 || !capped(t) || !/^\p{Lu}/u.test(nx) || OPEN_END.test(nx)) return t;
    const recurring = (opens[secKeyOf(t)] || 0) >= 2;
    // ...and a short line with its bullet under it, then another short line with its bullet, is a list of terms and their definitions, not a title over two lines
    const termList = after && bulletL(after) && ls.slice(i + 3).some((l, k, a) => !bulletL(l) && wordsL(l).length <= 3 && a[k + 1] && bulletL(a[k + 1]));
    if (!asked && !recurring && !termList && after && bulletL(after) && wordsL(nx).length <= 6 && n <= 12 && allCapped(nx)) return t + ' ' + nx;
    if (!asked && !recurring && !termList && wordsL(t).length >= 5 && wordsL(nx).length <= 2 && allCapped(nx) && /^[\p{L}\s'’-]+$/u.test(nx)) return t + ' ' + nx;      // (plain words only: «Basolateral Na⁺-K⁺» under a title is a diagram's label)      // a long title's last word or two on the next line («Trying to Visualize the Definition of Renal» + «Clearance»)      // the lines above the first bullet are the title («…Rehabilitation, Health» + «Restoration, and Palliative Care»)
    const listy = shortItem(after) && /^\p{Lu}/u.test(after);
    return !asked && !listy && !recurring && !termList && wordsL(nx).length <= 2 && n <= 10 && allCapped(nx) ? t + ' ' + nx : t; };
  // when the text puts the title lower down (a text box read out of order: «• Damage to…» / «Frontal Lobe» / «• …»): a short line the reader calls a label, or a
  // Title Case line, that stands alone between bullets or broken sentences - not an item of a list of short lines, not a running header
  const midTitle = (ls, lab) => { for (let i = 1; i < ls.length; i++) { const l = ls[i]; if (!titleLine(l) || wordsL(l).length > 6 || /:/.test(l) || !/^[^\p{L}]*(?:\p{Lu}|[؀-ۿ])/u.test(l) || runningHeader(l)) continue;      // «Dorsal horn: responsible» is a term and its definition
      if (!lab.has(secKeyOf(l)) && !(capped(l) && !/[؀-ۿ]/.test(l))) continue;
      const prev = ls[i - 1], nx = ls[i + 1];
      if ((shortItem(prev) && /^\p{Lu}/u.test(prev) && !OPEN_END.test(prev)) || (shortItem(nx) && shortItem(ls[i + 2]))) continue;
      return wrapped(ls, i); } return null; };
  const head = {};
  lines.forEach((ls, i) => { const f = firsts[i];
    if (f && EXERCISE.test(exKey(f.t))) return;
    const t = f && f.cap ? f.t : f && !titleEnd(f.t) ? wrapped(ls, f.j) : midTitle(ls, labels[i + 1] || new Set());
    if (t && !EXERCISE.test(exKey(t))) head[i + 1] = t; });
  const excluded=new Map();
  lines.forEach((ls,i)=>{const title=head[i+1], j=firsts[i]?.j??0;
    const combined=ls.slice(j).join(' ').replace(/\s+/g,' ').trim(),t=(title||'').replace(/\s+/g,' ').trim();
    const body=(title&&combined.startsWith(t)?combined.slice(t.length).trim():ls.slice(j+1).join(' ')).trim();
    const onlyQuestions=ls.some(l=>/[?؟]$/.test(l))&&ls.slice(j+1).every(l=>/[?؟]$/.test(l)||/^\(.*\)\.?$/.test(l)||/^[\d\s.,%/-]+$/.test(l)||(!bulletL(l)&&!punctEnd(l)&&wordsL(l).length<=4));      /* (a source in brackets, a graph's axis numbers) */
    const divider=ls.length<=3 && ls.every(titleLine) && (/^(?:\d+(?:st|nd|rd|th)\s+step|part\s+\d+|الجزء|الخطوة)\b/i.test(ls[0]||'') || !!t&&!body);
    if(onlyQuestions||divider){excluded.set(i,onlyQuestions?'prompt_only':'divider');delete head[i+1];}});
  const headed = pages.filter((_, i) => head[i + 1]).length; if (headed < 2 || headed / Math.max(1,pages.length-excluded.size) < 0.4) return null;
  const out = {}; let cur = null, n = 0; const size = {};
  pages.forEach((p,i)=>{if(i&&p.ref.split('p')[0]!==pages[i-1].ref.split('p')[0])cur=null;if(excluded.has(i)){if(cur){out[p.ref]={key:cur.key,label:cur.label};size[cur.key]=(size[cur.key]||0)+1;}return;}      /* a divider or a slide of questions only starts no section: it stays with the one it is in (an exercise slide reviews it) */ const h=head[i+1]; const k = h ? secKeyOf(h) : '', kb = h ? secKeyOf(secClean(h).replace(/\s*\([^)]*\)\s*$/, '')) : '';
    if (k && (!cur || sameSec(kb) !== sameSec(cur.kb || cur.k))) { n++; cur = { k, kb, key: 'S' + n, label: secClean(O.cleanLead ? O.cleanLead(h) : h).slice(0, 80) }; }
    else if (!cur) { n++; cur = { k: '', key: 'S' + n, label: (p.text.split('\n').find((l) => l.trim()) || '').trim().slice(0, 80) }; }
    out[p.ref] = { key: cur.key, label: cur.label }; size[cur.key] = (size[cur.key] || 0) + 1; });
  const biggest = Math.max(...Object.values(size)); if (n < 2 || (pages.length >= 8 && biggest > 0.6 * pages.length)) return null;
  return out;
}
/** each objective belongs to the section of its first page in the lecture (none: the analysis's topics are used, as before) */
/** section key -> the pages of that section that the quiz is written from (the objectives' pages, in lecture order) */
function secPagesOf(analysis, pages) { const ok = new Set((pages || []).map((p) => p.ref)); const out = {}; const pnum = (r) => +String(r).replace(/^d\d+p/, '');
  for (const o of (analysis && analysis.objectives) || []) if (o.section) (o.pages || []).forEach((r) => { if (ok.has(r)) { const l = (out[o.section] ||= []); if (!l.includes(r)) l.push(r); } });
  for (const k in out) out[k].sort((a, b) => pnum(a) - pnum(b)).splice(6); return out; }
function annotateSections(analysis, sec, pages) {
  const pnum = (r) => +String(r).replace(/^d\d+p/, '');
  const matchTerms=t=>new Set((String(t||'').toLowerCase().match(/[\p{L}\p{N}]{3,}/gu)||[]).filter(w=>!['the','and','for','with','this','from','into'].includes(w)));
  for (const o of analysis.objectives) {const ts=matchTerms([o.statement,...(o.key_terms||[])].join(' '));
    const choices=(o.pages||[]).slice().sort((a,b)=>pnum(a)-pnum(b)).map(r=>sec&&sec[r]).filter(Boolean);      // (a tie - no heading names the objective's words - goes to its first page, as before)
    const score=x=>[...matchTerms(x.label)].filter(v=>ts.has(v)).length;
    const x=choices.sort((a,b)=>score(b)-score(a))[0];
    if (x) { o.section = x.key; o.section_label = x.label; } else { delete o.section; delete o.section_label; } }
  // EVERY SECTION WITH TEACHING TEXT IS ASKED: an objective belongs to the section of its FIRST page, so a section the analysis folded into its neighbour's objective
  // was never a target - a real CVS lecture's «REDUCED EJECTION PHASE» (one objective for slides 24-25, filed under 24) ended with no question. Such a section gets an
  // objective of its own: the one that reaches its pages, limited to them, or (none does) its heading over its own pages.
  if (sec && pages && pages.length) { const words = (t) => (String(t || '').match(/\p{L}{2,}/gu) || []).length; const byKey = {};
    pages.forEach((p) => { const x = sec[p.ref]; if (x) (byKey[x.key] ||= { label: x.label, refs: [], words: 0 }).refs.push(p.ref), (byKey[x.key].words += words(p.text)); });
    const has = new Set(analysis.objectives.map((o) => o.section).filter(Boolean)); let n = 0;
    for (const [k, s] of Object.entries(byKey)) { if (has.has(k) || s.words < 25) continue;
      const donor = analysis.objectives.find((o) => (o.pages || []).some((r) => s.refs.includes(r))); const mine = donor ? s.refs.filter((r) => donor.pages.includes(r)) : s.refs;
      const sup = {}; Object.entries((donor && donor.supports) || { basic_recall: {}, understanding: {} }).forEach(([t, v]) => { sup[t] = { ...(v || {}), pages: mine.slice() }; });
      analysis.objectives.push({ ...(donor || { statement: s.label, key_terms: [], capacity: 1 }), id: (donor ? donor.id : 'S') + '·' + (++n), pages: mine.slice(), supports: sup, section: k, section_label: s.label }); } }
  analysis.section_catalog = sec ? Object.fromEntries(Object.values(sec).map(x=>[x.key,x.label])) : {};
  analysis.lecture_sections = sec ? new Set(Object.values(sec).map((x) => x.key)).size : 0;
  analysis.page_sections = sec ? Object.fromEntries(Object.entries(sec).map(([r, x]) => [r, x.key])) : {};      // a question covers the sections of the pages it quotes too
  return analysis;
}
function reconcileRead(analysis, pages) {
  const ok = new Set(pages.map((p) => p.ref)); const a = JSON.parse(JSON.stringify(analysis)); const keep = (refs) => (refs || []).filter((r) => ok.has(r));
  a.objectives = a.objectives.map((o) => { const pg = keep(o.pages); const sup = {}; for (const [t, v] of Object.entries(o.supports || {})) { const vp = keep((v && v.pages) || o.pages); if (vp.length) sup[t] = { ...v, pages: vp }; }
    return { ...o, pages: pg, supports: sup }; }).filter((o) => o.pages.length && Object.keys(o.supports).length);
  return a;
}
async function readAndAnalyse(src, st) { const sec = lectureSections(src.pages); const [R, A] = await Promise.all([readForAI(src), analyseAll(src, st, sec)]); return { readSrc: R, analysis: annotateSections(reconcileRead(A, R.src.pages), sec, R.src.pages) }; }
/* «Read ahead»: the AI path's longest single step is reading the whole lecture (its objectives and profile). It depends only on the pages' text, not on the count or the
 * difficulty - so it starts while the student is still choosing them, on the new-quiz page, and the quiz job then finds it done (or joins it). Same analysis, same questions:
 * only the waiting moves to a moment the student is busy anyway. Nothing is started for the local generator, without an AI, or for a file that is not ready. */
async function prepareAnalysis(b, pl) {
  if (!pl.aiAvailable || !llm || ((b && b.settings && b.settings.generator) === 'rules') || !(b && (b.sources || []).length)) return { started: false };
  let src; try { src = await loadSource(b.sources); } catch (_) { return { started: false }; } if (!src.pages.length) return { started: false };
  const st = { ...QDEF, ...(b.settings || {}) }; st.field = E.detectField(src.pages.map((p) => p.text).join(' '));
  readAndAnalyse(src, st).catch(() => { /* the quiz job will try again and report */ });
  return { started: true, pages: src.pages.length };
}
/* READY FOR A QUIZ (the small check beside a file): what «إنشاء الكويز» asks Claude before it writes - the reading of the lecture, its analysis, and the analysis of
 * its picture slides - is already kept, so the quiz goes straight to its questions. Only LOOKED UP, never asked of Claude: the same keys the quiz itself reads.
 * busy: being prepared now (the page asks again); neither: not prepared, and nothing is preparing it (the page stops asking). */
async function aheadState(b, pl) {
  const no = { ready: false, busy: false }; const ids = ((b && b.sources) || []).map((x) => x.document_id).filter(Boolean);
  if (!pl.aiAvailable || !llm || !ids.length || ((b.settings || {}).generator === 'rules')) return no;
  if (ids.some((id) => FIGJOBS.has(id))) return { ready: false, busy: true };      // its pictures are still being read: the quiz would wait for them
  let src; try { src = await loadSource(ids.map((id) => ({ document_id: id, pages: null }))); } catch (_) { return no; } if (!src.pages.length) return no;
  const st = { ...QDEF, external_mode: (b.settings || {}).external_mode || QDEF.external_mode }; st.field = E.detectField(src.pages.map((p) => p.text).join(' '));
  const keys = [aKeyOf(preRead(src), st)]; const fp = src.pages.filter((p) => p.fig && p.fig.length).map(withFig); if (fp.length) keys.push(aKeyOf(fp, st));
  const rk = ownerRules() ? rKeyOf(src) : null; if (rk) keys.push(rk);
  if (keys.some((k) => ANALYSING.has(k) || READING.has(k))) return { ready: false, busy: true };
  let got; try { got = await getMany(keys); } catch (_) { return no; }
  const ok = (k) => { const x = got[k]; return !!x && (k === rk ? x.v === READ_V : x.v === ANALYSIS_V && !!(x.analysis && x.analysis.objectives)); };
  return { ready: keys.every(ok), busy: false };
}
/** Analyse the lecture and build the plan. With `auto` the same job carries on to generation (nobody confirms a plan; the
 *  requested count is always delivered - asking the lecture again in other ways is study, not padding). */
async function jobAnalyse(id, auto) {
  const q = await getDoc(K.quiz(id)); if (!q) { JOBS.delete(id); return; } jobSet(id, { stage: 'reading_source', pct: 2 }); let chain = false, fb = null; mark(q, 'analyse_start');
  try {
    const early = q.settings.generator === 'rules' && !!E.rules && !AI_ONLY ? null : (s0) => { if (s0.pages.length) analyseCached(preRead(s0), q.settings, lectureSections(s0.pages)).catch(() => { /* asked again after the wait */ }); };      // (the text's analysis, the same key analyseAll asks below: it waits for this one)
    const src = await loadSource(q.settings.sources, { waitFigures: true, meanwhile: early }); mark(q, 'analyse_source'); if (!src.pages.length) throw new Error('لا توجد صفحات مقروءة في النطاق المختار.');
    const heur = AI_ONLY ? null : E.support(src.pages.map((p) => p.text), q.settings.field); jobSet(id, { stage: 'analyzing_lecture', pct: 4 });      // Claude only: no keyword cue vetoes a type Claude found await new Promise((r) => setTimeout(r, 0));      // the screen shows the stage before the (local) analysis takes the processor
    const rules = q.settings.generator === 'rules' && !!E.rules && !AI_ONLY;
    const tR = Date.now(); let readSrc = null, analysis, tA = tR, tRead = tR;
    const sec = lectureSections(src.pages);      // the lecture's own sections (its headings), for coverage, forms and batches
    if (rules) analysis = annotateSections(E.rules.analyse(src.pages), sec);
    // (the analysis of a lecture just uploaded is about a minute of Claude's time: the bar creeps from 4 toward 11 meanwhile - by the time, never to its end)
    else { const a0 = Date.now(), creep = setInterval(() => jobSet(id, { stage: 'analyzing_lecture', pct: Math.round(4 + 7 * (1 - Math.exp(-(Date.now() - a0) / 40000))) }), 1000);
      const rp = readForAI(src).then((x) => { tRead = Date.now(); return x; }); const both = await Promise.all([rp, analyseAll(src, q.settings, sec)]).finally(() => clearInterval(creep)); readSrc = both[0]; analysis = annotateSections(reconcileRead(both[1], readSrc.src.pages), sec, readSrc.src.pages); tA = tRead; }      // the reading and the analysis side by side
    q.timing = { ...(q.timing || {}), reading_ms: tA - tR, analysis_ms: Math.max(0, Date.now() - tA) }; mark(q, 'analysed');      // a read-ahead that already finished makes both close to 0; analysis_ms = what it added after the reading
    if (!analysis.objectives.length) { const d = rules ? E.rules.diagnose(src.pages) : srcStats(src.pages); analysis.diagnostics = d; q.analysis = analysis; q.status = 'insufficient'; q.error = noObjectivesMessage(q.settings.generator, d); return; }
    if (E.detectField && analysis.discipline_guess && (analysis.discipline_guess in { health: 1, science: 1, engineering: 1, cs: 1, math: 1, business: 1, law: 1, humanities: 1 })) q.settings.field = analysis.discipline_guess;
    analysis.page_words = Object.fromEntries(src.pages.map((p) => [p.ref, (String(p.text || '').match(/\p{L}{2,}/gu) || []).length]));      // (the plan aims each question at a slide with text)
    q.plan = E.buildPlan(analysis, q.settings, heur); analysis.heuristic_support = heur; analysis.excluded_pages = src.excluded; q.analysis = analysis; q.error = null;
    chain = !!(auto && q.plan.feasible_count > 0);
    q.status = chain ? 'generating' : 'planned'; q.progress_pct = chain ? 5 : 100; q.progress_stage = chain ? 'drafting' : 'planned';   // straight to 'generating': the UI never sees a 'planned' flicker
  } catch (e) { if (q.settings.generator === 'claude' && E.rules && aiUnavailable(e)) fb = e; else { q.status = 'failed'; q.error = jobErr(e); q.error_code = (e && e.code) || null; } }
  finally { if (!chain && !fb) JOBS.delete(id); if (chain) await touch(q).catch(() => { /* the plan is in memory: the generation goes on, and its own save at the end is the one that counts */ }); else await touch(q); }
  if (fb) return switchToLocal(id, fb, auto);
  if (chain) await jobGenerate(id);          // JOBS keeps the id the whole time, so the quiz stays "busy" between the two phases
}
/** Is the AI itself unavailable (down, unreachable, out of credit, not allowed) — as opposed to something about the file? Then the site still delivers:
 *  the quiz is rebuilt locally (no key, no AI) and says so. Whoever pays for the AI never takes the whole site down with an empty balance. */
const aiUnavailable = (e) => !!e && (e.fallback === true || ['quota', 'not_granted', 'network', 'auth', 'rate_limited', 'keys_invalid', 'bad_request', 'too_large', 'bad_json', 'llm_not_configured', 'llm_error'].includes(e.code)
  || /HTTP (4\d\d|5\d\d)|تعذّر الاتصال|فشل استدعاء|credit balance/i.test(String(e.message || '')));
async function switchToLocal(id, err, auto) {
  const q = await getDoc(K.quiz(id)); q.settings.generator = 'rules'; q.fallback = { from: 'claude', code: (err && err.code) || (H.quotaSince && H.quotaSince((q.timing && q.timing.t0) || 0) ? 'quota' : null), reason: String((err && err.message) || err || '').slice(0, 240) };
  q.plan = null; q.analysis = null; q.questions = undefined; q.report = undefined; q.error = null; q.status = 'analyzing'; q.progress_stage = 'reading_source'; q.progress_pct = 10; await touch(q);
  await jobAnalyse(id, auto);
}
// NUMBERS IN ORDER: options that are all values («5 to 10 ml», «0.3 ml», «About 15 L/min») are shown smallest first, as an exam sets them - never shuffled (a real quiz
// showed «5 to 10 / 60 to 140 / 50 to 100 / 0.3 ml»)
function assignOptions(c, targetPos, rnd) {
  const opts = c.options.map((t) => ({ id: 'o' + rid().slice(0, 8), text: t })); const key = opts[c.correct_index];
  const order=E.repairV1.numericOrder(c.options);if(order)return [order.map(j=>opts[j]),key.id];
  const others = opts.filter((o) => o !== key);
  for (let i = others.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [others[i], others[j]] = [others[j], others[i]]; } others.splice(targetPos, 0, key); return [others, key.id];
}
/* A CHECKPOINT OF THE QUIZ BEING MADE: the questions accepted so far are kept on the device (every few seconds, beside the quiz) - a page closed or reloaded in the
 * middle (a phone does that to an app left in the background) takes up from there, instead of starting over and asking Claude for them again. Removed once the
 * quiz is ready, or with the quiz. */
function checkpointer(id,sig){
  let latest=null,timer=null,lastAt=0,chain=Promise.resolve();const key=K.ckpt(id);
  function write(){timer=null;if(!latest||hidden(id))return chain; const snap=latest;latest=null;lastAt=Date.now();
    chain=chain.catch(()=>{}).then(()=>{if(!hidden(id))return putDoc(key,{kind:'ckpt',id:key,quiz:id,sig,accepted:snap,at:nowS()});});chain.catch(()=>{});return chain;}
  const flush=()=>{if(timer){clearTimeout(timer);timer=null;}return write();};
  const away=()=>{if(document.visibilityState==='hidden')flush().catch(()=>{});};
  document.addEventListener('visibilitychange',away);
  return {put(list){latest=list.slice();if(!timer)timer=setTimeout(write,Math.max(0,3000-(Date.now()-lastAt)));},
    async end(done,finalList){document.removeEventListener('visibilitychange',away);if(timer){clearTimeout(timer);timer=null;}
      if(done){latest=null;await chain.catch(()=>{});await delDoc(key);}
      else{if(finalList)latest=finalList.slice();await write();}}};
}
function coverageFor(analysis,pages,acc){
  const lo=E.labelOnlyPages(pages), byRef=new Map(pages.map(p=>[p.ref,p])), byObj=new Map(analysis.objectives.map(o=>[o.id,o]));
  const good=r=>byRef.has(r)&&!lo.has(r),ps=analysis.page_sections||{},catalog=analysis.section_catalog||{},names=new Map(),done=new Set();
  const native=Object.keys(catalog).length>0;
  if(native){for(const [r,k] of Object.entries(ps))if(good(r)&&catalog[k])names.set(k,catalog[k]);}
  else{for(const o of analysis.objectives)if((o.pages||[]).some(good)){const k=o.section||String(o.statement||o.id).trim().toLowerCase();names.set(k,o.section_label||o.statement||o.id);}}
  for(const c of acc){const refs=(c.evidence||[]).map(e=>e.page).filter(good);if(!refs.length)continue;
    if(native){for(const r of refs)if(names.has(ps[r]))done.add(ps[r]);}
    else{const o=byObj.get(c.objective_id);if(o&&refs.some(r=>(o.pages||[]).includes(r))){const k=o.section||String(o.statement||o.id).trim().toLowerCase();if(names.has(k))done.add(k);}}}
  const keys=[...names.keys()], at=keys.map((k,i)=>done.has(k)?i:-1).filter(i=>i>=0),edge=Math.max(1,Math.round(keys.length/10));
  return {basis:native?'headings':'objectives',covered:done.size,total:names.size,missing:keys.filter(k=>!done.has(k)).map(k=>names.get(k)),spread:at.length>=2&&at[0]<edge&&at.at(-1)>=keys.length-edge&&at.every((v,i)=>!i||v-at[i-1]<=Math.max(2,Math.ceil(keys.length/4)))};
}
/* THE LECTURE'S OWN QUESTIONS (E.lectureQuestions: a «Clicker Question» slide with its options and its «Answer» slide): they go into the quiz as the lecturer asked
 * them, each on the slot of the plan aimed at its slides (a new slot when there is none). Their quotes pass the owner's rules like every question's (a quote out of an
 * approved part is left out; none left, no question); the structural checks are the owner's and the engine's. A cue the checks see in them (the key named in the stem,
 * the longest option) is the lecturer's own wording: kept, and flagged. */
const LQ_HARD = new Set(['stem_short', 'options_count', 'key_invalid', 'options_duplicate', 'all_none_above', 'meta_options', 'no_evidence', 'evidence_not_found', 'evidence_out_of_scope', 'explanation_missing', 'language_mismatch', 'source_meta', 'cross_field_import', 'external_not_allowed']);
function lectureSeeds(found, src, read, q) {
  const O = ownerRules(), text = Object.fromEntries(src.pages.map((p) => [p.ref, p.text])), st = q.settings || {}, plan = q.plan || {}, slots = plan.slots || [], pool = plan.pool || [], ps = (q.analysis && q.analysis.page_sections) || {};
  const ctx = { pages: text, field: st.field, language: st.language, allowExternal: st.external_mode === 'supplement', sourceAr: E.arRatio(src.pages.slice(0, 10).map((p) => p.text).join(' ')) > .4 };
  const used = new Set(), seen = { stems: new Set() }, out = []; let next = Math.max(0, ...slots.map((s) => +s.slot || 0));
  for (const s of found || []) {
    const evidence = s.evidence.filter((e) => text[e.page] != null && (!read.check || !read.check({ stem: s.stem, evidence: [e] }))); if (!evidence.length) continue;
    const pg = new Set([s.q_page, s.a_page]), sl = slots.find((x) => !used.has(x.slot) && (x.pages || []).length && x.pages.every((r) => pg.has(r)));
    const o = sl ? null : pool.find((x) => (x.pages || []).some((r) => pg.has(r)));
    const c = { slot: sl ? sl.slot : ++next, qtype: 'basic_recall', task: sl ? sl.task : null, objective: sl ? sl.objective : (o ? o.statement : s.stem), objective_id: sl ? sl.objective_id : (o ? o.id : null), section_key: sl ? sl.section_key || '' : (o ? o.section || '' : ps[s.q_page] || ''),
      difficulty: sl ? sl.difficulty : 'easy', stem: s.stem, options: s.options.slice(), correct_index: s.correct_index, evidence, explanation: s.explanation, purpose: '', form: null, from_lecture: true, seed_pages: [...pg] };      // (no purpose text: the duplicate check compares the drafts' purposes, and the stem is already compared)
    if (O && O.questionProblem(c, text, seen)) continue;
    const iss = E.validateQ(c, ctx); if (iss.some((x) => LQ_HARD.has(x.code))) continue;
    c.issues = iss.map((x) => ({ ...x, severity: 'minor' })); if (sl) used.add(sl.slot); out.push(c); }
  return out;
}
async function jobGenerate(id) {
  const q = await getDoc(K.quiz(id)); if (!q) { JOBS.delete(id); return; } jobSet(id, { stage: 'drafting', pct: PREP }); let fb=null, ck=null, liveOff=null, finalAccepted=null, runDiag=null, autoMore=false, diagRun=null, diagSrc=null, diagReqs=null;const previous=q.status==='generating'&&q.report?.can_complete&&q.questions?.length?q.report:null;const history=(q.report?.run_diagnostics?.history||[]).slice(-7);if(q.report?.delivered!=null)history.push({delivered:q.report.delivered,total_ms:q.report?.timing?.total_ms??null,drafted:q.report?.stats?.drafted??null,calls:q.report?.timing?.calls??null,stop:q.report?.run_diagnostics?.stop||null,eased:!!q.report?.stats?.giveaway_eased});      // (each earlier run of this quiz, for the owner's report: its time, drafts, requests and why it stopped)
  try {
    const tG = Date.now(); mark(q, 'generate_start'); const src0 = await loadSource(q.settings.sources, { waitFigures: true }); mark(q, 'generate_source'); const rules = q.settings.generator === 'rules' && !!E.rules && !AI_ONLY;
    const read = rules ? { src: src0, check: null, stats: null } : await readForAI(src0); const src = read.src; mark(q, 'generate_read');      // the same reading as the analysis (kept), so the plan's pages exist here
    const want = q.plan.requested; const sig = hash53(JSON.stringify((q.plan.slots || []).map((s) => [s.slot, s.objective_id])));
    // THE QUESTIONS AS THE QUIZ KEEPS THEM (ids, options in their places, evidence with its page): built from what the run accepted - by the live questions while the
    // rest is written, and by the finished quiz. A question the quiz already has (a completion, or a live one a student may be solving) stays exactly as it was.
    const buildQs = (acc, rnd) => { const priorByStem=new Map((q.questions||[]).map(x=>[x.stem,x]));
    const pos=E.repairV1.positions(acc.map(c=>{const old=priorByStem.get(c.stem);if(old)return old.options.findIndex(x=>x.id===old.correct_option_id);const a=E.repairV1.numericOrder(c.options);return a?a.indexOf(c.correct_index):null;}),rnd);
    const pageText = Object.fromEntries(src.pages.map((p) => [p.ref, p.text]));
    const labelOf = (r) => { const p = src.pages.find((x) => x.ref === r); return p ? { doc_id: p.doc_id, doc_title: p.doc_title, page: p.page_no, page_no: p.page_no, ref: r } : { ref: r }; };
    const had = new Map((q.questions || []).map((x) => [x.stem, x]));      // COMPLETING a quiz (its first run was cut short): the questions it already has stay exactly as they were - ids, options, attempts
    // (the key's own line of a cited page first, when the quotes are only beside it - E.anchorKey - and the owner's reading approves that line)
    const anchored = (c) => { const a = E.anchorKey ? E.anchorKey(c, pageText) : null; return a && !(read.check && read.check({ stem: c.stem, evidence: [a] })) ? [a, ...c.evidence].slice(0, 4) : c.evidence; };
    return acc.map((c, i) => { const was = had.get(c.stem); if (was) return { ...was, position: i + 1 }; const [opts, key] = assignOptions(c, pos[i], rnd); const ev = anchored(c).map((e) => ({ ...e, ...labelOf(e.page) })); const minor = (c.issues || []).filter((x) => x.severity === 'minor');
      return { id: rid(), position: i + 1, form: c.form || null, qtype: c.qtype, type_label: E.QT[c.qtype][0], task: c.task, objective: c.objective, difficulty: c.difficulty, stem: c.stem, options: opts, correct_option_id: key, explanation: c.explanation, ...(c.key_point ? { key_point: c.key_point } : {}), purpose: c.purpose, ...(c.from_lecture ? { from_lecture: true } : {}),
        source_pages: [...new Set(ev.map((e) => e.page_no).filter(Boolean))].sort((a, b) => a - b), evidence: ev, version: 1, review_status: minor.length ? 'flagged' : 'machine_verified', validation: { issues: c.issues || [], verified: { static: true, blind_solver: !rules && !c.from_lecture, ...(c.from_lecture ? { lecture_key: true } : {}) }, objective_id: c.objective_id, ...(c.ai_form ? { ai_form: c.ai_form } : {}) }, prompt_version: rules || c.local ? 'rules-1.0' : 'web-p1.0' }; }); };
    let resume = []; if (!rules) { try { const c0 = await getDoc(K.ckpt(id)); if (c0 && c0.sig === sig && Array.isArray(c0.accepted)) resume = c0.accepted; } catch (_) { /* none kept */ } ck = checkpointer(id, sig); }
    const f0 = Math.min(0.9, resume.length / Math.max(1, want)); const prog = (s, p) => jobSet(id, { stage: s, pct: genPct(f0 + (p / 100) * (1 - f0)) });      // (resumed: the bar goes on from where it was)
    // what the quizzes so far taught about the forms in lectures like this one (the development track: the profile shipped with the app + this account's own)
    const dens = E.densityOf(src.pages); const guide = rules || !E.formGuide ? null : E.formGuide(E.mergeProfiles(await baseProfile(), await ownProfile()), dens);
    if (!rules) E.assignForms(q.plan.slots, null, guide);      // a suggested form per slot, rotated inside each section of the lecture (the writer reads the pages and may take another of the type)
    // (the owner's diagnostics) every writing and checking request of this run: [w|c, questions, written again (w) | repaired ones checked again (c), start s, s, ok]
    const reqs = [], tq0 = (q.timing && q.timing.t0) || Date.now(); diagReqs = reqs; diagSrc = src; const onRequest = (e) => { if (reqs.length < 800) reqs.push([e.k, e.n, e.k === 'w' ? (e.again ? 1 : 0) : (e.rechecked || 0), Math.round((e.t0 - tq0) / 100) / 10, Math.round((e.t1 - e.t0) / 100) / 10, e.ok === false ? 0 : 1]); };
    // LIVE (Claude only): the questions accepted so far ARE the quiz's questions while the rest is written - a student may start solving them at once (an attempt
    // that grows, see /attempts): the wait is for the first questions, not the last. Saved at most every 1.5 s; the finished quiz keeps the same ids and options.
    let liveT = null, liveList = null, liveAt = 0, liveP = Promise.resolve(), liveDone = false; liveOff = () => { liveDone = true; clearTimeout(liveT); liveT = null; return liveP; };
    const live = AI_ONLY && !rules ? (list) => { liveList = list; if (liveT || liveDone) return;
      liveT = setTimeout(() => { liveT = null; liveAt = Date.now(); const l = (liveList || []).slice(0, want); if (liveDone || !l.length || hidden(id) || q.status !== 'generating') return;
        q.questions = buildQs(l, Math.random); q.live = { n: q.questions.length, at: nowS() }; if (LIVE_STARTED.has(id)) q.live_started = true; liveP = liveP.then(() => putDoc(K.quiz(id), q)).catch(() => { /* the next one, or the finished quiz, is saved */ }); }, Math.max(200, 1500 - (Date.now() - liveAt))); } : null;
    const startGen=Date.now(), hard=AI_ONLY?quizDeadline(q,hardMs):()=>0, stages={},events=[],diag={stages,history,slot_events:events,stop:null};
    runDiag=diag;const stop=()=>{const h=hard();if(H.quotaSince?.(q.timing?.t0||startGen))return 'quota';if(h&&Date.now()>=h)return 'deadline';return null;};
    const admit=()=>{const code=stop();if(code){diag.stop=code;throw Object.assign(new Error(code),{code});}};
    const tracked=Object.create(llm);tracked.repairWeakOptions=CFG.repairWeakOptions!==false;tracked.json=async(task,sys,pr,opt)=>{admit();const start=Date.now();const z=stages[task]||=( {calls:0,errors:0,total_ms:0,max_ms:0} );z.calls++;
      try{return await llm.json(task,sys,pr,{...(opt||{}),admit});}catch(e){z.errors++;throw e;}finally{const d=Date.now()-start;z.total_ms+=d;z.max_ms=Math.max(z.max_ms,d);}};
    const res = rules ? await E.rules.generate(q.plan, src.pages, q.settings, prog) : await E.generateToCount(AI_ONLY?tracked:llm, q.plan, src.pages, q.settings, prog, { onRequest, pinned: (c) => LIVE_STARTED.has(id) && !!q.live && (q.questions || []).some((x) => x.stem === c.stem), refusedPrior: q.refused_memo && q.refused_memo.sig === sig ? q.refused_memo : null, onRefusedNote: (oid, qtype, out) => { if (!q.refused_memo || q.refused_memo.sig !== sig) q.refused_memo = { sig, types: {}, exhausted: [] }; const m = q.refused_memo; if (qtype) { const ts = (m.types[oid] ||= []); if (!ts.includes(qtype)) ts.push(qtype); } if (out && !m.exhausted.includes(oid)) m.exhausted.push(oid); }, concurrency: H.genConcurrency || H.concurrency || 1, extraLanes: H.concurrency || 1, served: H.served || 0, pipeline:AI_ONLY && CFG.quizPipeline!==false,stopReason:AI_ONLY?stop:null,event:AI_ONLY?(slot,reason)=>{if(events.length<400)events.push([slot,String(reason).slice(0,42),Date.now()-startGen]);}:null,checkWaitMs: H.served && H.served <= 3 ? 6000 : 0,      /* an account that answers two at once: the checks of two batches in one request (half the check requests; nothing waits longer, the line is full) */ evidenceCheck: read.check, evidenceFix: read.fix || null, giveOK: !!(resume.length && q.report?.stats?.giveaway_eased),      /* (a run that goes on from one that had to ease the giveaway rule starts eased) */ writerText: read.writer || null, budgetMs: AI_ONLY ? 0 : Math.max(25000, 70000 - (q.timing && q.timing.t0 ? Date.now() - q.timing.t0 : 0)), until: AI_ONLY ? quizDeadline(q) : null, hardUntil: AI_ONLY ? quizDeadline(q, hardMs) : null, topupRounds: AI_ONLY ? 8 : 1, aiOnly: AI_ONLY, sectionPages: secPagesOf(q.analysis, src.pages), pageSection: q.analysis.page_sections || {}, shape: (slots, prior) => E.assignForms(slots, prior, guide), resume, seed: rules || !E.lectureQuestions ? [] : lectureSeeds(E.lectureQuestions(src0.pages), src, read, q), checkpoint: ck ? (list) => { ck.put(list); if (live) live(list); } : null });      // Claude only: what is missing is written by Claude in a further round, never filled locally
    if (liveOff) await liveOff();
    if (!rules && res.outcomes && res.outcomes.length) learnFrom(res.outcomes, dens, { id: (q.settings.sources[0] || {}).document_id, title: (src.pages[0] || {}).doc_title }).catch(() => { /* the learning never stands in a quiz's way */ });      // every quiz teaches the forms (first attempts only)
    if (!rules && !res.accepted.length && AI_ONLY) { const bad = (res.dropped || []).find((d) => (d.reasons || []).some((r) => /^خطأ في خدمة التوليد/.test(r)));      // nothing usable from Claude: say why (no local quiz)
      throw Object.assign(new Error(H.quotaSince && H.quotaSince((q.timing && q.timing.t0) || 0) ? 'نفدت حصة Claude في حسابك قبل أن يكتب أي سؤال. تتجدد الحصة بعد مدة؛ أعد المحاولة حينها.' : bad ? bad.reasons[0] : 'لم يكتب Claude سؤالًا اجتاز الفحوص من هذا الملف. أعد المحاولة، أو جرّب نطاقًا أوسع.'), { code: 'no_questions' }); }
    if (!rules && !res.accepted.length && E.rules) { const bad = (res.dropped || []).find((d) => (d.reasons || []).some((r) => /^خطأ في خدمة التوليد/.test(r))); if (bad) throw Object.assign(new Error(bad.reasons[0]), { fallback: true }); }   // every model call failed: not the file's fault
    // still short after the AI's top-up rounds (a thin lecture, or questions it could not make verifiable): the local generator makes up the rest from the lecture's own lines
    if (!rules && res.accepted.length < want && E.rules && !AI_ONLY) { const f = await E.rules.fill(q.plan, res.accepted, want - res.accepted.length, src.pages, q.settings, prog); res.accepted.push(...f.accepted); res.dropped.push(...f.dropped); for (const k in f.stats) res.stats[k] = (res.stats[k] || 0) + f.stats[k]; res.stats.local_filled = f.accepted.length; }
    if (res.accepted.length >= want) res.dropped.forEach((d) => { d.replaced = true; });
    if (read.stats) res.stats.owner_reading = read.stats;      // what the owner's reader approved, for the operator
    const quotaHit = !rules && H.quotaSince ? H.quotaSince((q.timing && q.timing.t0) || 0) : false;      // the viewer's AI quota ran out during this quiz: the rest was made locally
    const timing = { ...(q.timing || {}), generation_ms: Date.now() - tG, total_ms: q.timing && q.timing.t0 ? Date.now() - q.timing.t0 : null, ai: !rules, calls: H.llmStats ? H.llmStats().calls - ((q.timing && q.timing.calls0) || 0) : null, log: H.llmStats && H.llmStats().log ? H.llmStats().log.filter((x) => q.timing && q.timing.t0 && x[1] * 1000 >= q.timing.t0 - 120000).slice(-200).map((x) => [({ generate: 'g', verify: 'v', verify_explanation: 'e', analyze: 'a', profile: 'p', reading: 'r' })[x[0]] || String(x[0]).slice(0, 2), Math.round((x[1] * 1000 - q.timing.t0) / 100) / 10, x[2]]) : null,      /* [g|v|e|a|p|r, start s after the quiz began, seconds] */ waits: H.llmStats ? H.llmStats().waits - ((q.timing && q.timing.waits0) || 0) : null, local_filled: res.stats.local_filled || 0, hidden_ms: q.timing && q.timing.hidden0 != null ? hiddenNow() - q.timing.hidden0 : 0 };
    if (LIVE_STARTED.has(id)) q.live_started = true; const liveSt = new Set(q.live ? (q.questions || []).map((x) => x.stem) : []), ranked = liveSt.size ? res.accepted.filter((c) => liveSt.has(c.stem)).concat(res.accepted.filter((c) => !liveSt.has(c.stem))) : res.accepted;      // (a question already shown is never the one cut)
    const acc = E.orderQuestions(ranked.slice(0,want));finalAccepted=acc; const rnd = Math.random; const O = ownerRules();
    // SHORT BECAUSE THE SLIDES ARE ASKED OUT (most of what was not written, Claude refused as «every fact on this slide is already asked»), or because the checks or
    // the clock stopped it: only the second can be completed - a completion of the first would only meet the same refusals
    // Rejections, even many duplicates, are not proof that every fact in the lecture was used.
    const askedOut=false;
    const liveBefore = q.live && (q.live_started || LIVE_STARTED.has(id)) ? (q.questions || []).slice() : [];      // (the questions a student may already be solving: kept, whatever the final cut)
    q.questions = buildQs(acc, rnd);
    if (liveBefore.length) { const have = new Set(q.questions.map((x) => x.id)); liveBefore.forEach((x) => { if (!have.has(x.id)) q.questions.push({ ...x, position: q.questions.length + 1 }); }); }      // a question the local generator wrote says so, also inside an AI quiz
    const planned = Object.entries(q.plan.distribution).filter(([, n]) => n).map(([t]) => t), by = Object.fromEntries(E.ORDER.map((t) => [t, q.questions.filter((x) => x.qtype === t).length])); const objDone = new Set(acc.map((c) => c.objective_id));
    q.report = { requested: q.plan.requested, planned: q.plan.feasible_count, delivered: q.questions.length, by_type: by, identity_coverage: { numerator: planned.filter((t) => by[t]).length, denominator: planned.length, definition: 'أنواع الهوية المخطط لها التي سُلّم منها سؤال واحد على الأقل.' },
      section_coverage:coverageFor(q.analysis,src.pages,acc),
      objective_coverage: { numerator: objDone.size, denominator: q.analysis.objectives.length, definition: 'أهداف المصدر التي غطاها سؤال مُسلَّم واحد على الأقل.' }, dropped: res.dropped, stats: res.stats, excluded_pages: src.excluded, unsupported_types: q.plan.unsupported_types,
      flagged: q.questions.filter((x) => x.review_status === 'flagged').length, extra: acc.filter((c) => c.extra).length, local_filled: rules ? 0 : acc.filter((c) => c.local).length,
      shortfall: acc.length < want ? (quotaHit ? { requested: want, possible: acc.length, quota: true, reason: 'نفدت حصة Claude في حسابك قبل اكتمال العدد.', suggestions: [] } : (AI_ONLY && !rules && !askedOut ? { requested: want, possible: acc.length, can_complete: true,      // (Claude: what its checks refused - a repeat, another question's answer given away, a fact not on the slides - or the time ceiling; the quiz can be completed)
        reason: (stop()==='deadline' || res.stats?.topup_skipped_for_time) ? 'بلغ إنشاء الكويز حدّه الأقصى من الوقت قبل اكتمال العدد.' : 'رفض فحص الجودة بقية ما كُتب (تكرار، أو كشف إجابة سؤال آخر، أو معلومة ليست في الشرائح).', suggestions: [] }
        : { requested: want, possible: acc.length, reason: 'سُئل عن كل معلومة في هذا النطاق مرة، ولا يُكرَّر سؤال ولا تُعاد صياغة جملة لإكمال العدد.', suggestions: ['لزيادة العدد: وسّع نطاق الصفحات أو أضف لكتشرًا آخر.'] })) : q.plan.shortfall, generator: rules ? LOCAL_LABEL : H.generatorLabel, prompt_version: rules ? 'rules-1.0' : 'web-p1.0' };
    diag.stop=acc.length>=want?'completed':(diag.stop||stop()||(res.stats?.topup_skipped_for_time?'deadline':'quality_or_scope'));if(AI_ONLY&&!rules)q.report.run_diagnostics=diag;
    { const st = H.llmStats ? H.llmStats() : {}; const t0s = ((q.timing && q.timing.t0) || startGen) / 1000 - 5;
      diagRun = { at: nowS(), build: BUILD(), stop: diag.stop, requested: want, delivered: acc.length, resumed_with: resume.length, timing: { marks: (q.timing && q.timing.marks) || null, total_ms: timing.total_ms, generation_ms: timing.generation_ms, analysis_ms: timing.analysis_ms, hidden_ms: timing.hidden_ms, calls: timing.calls },
        stats: Object.fromEntries(Object.entries(res.stats || {}).filter(([, v]) => typeof v === 'number')), stages: diag.stages, slot_events: diag.slot_events,
        log: (st.log || []).filter((x) => x[1] >= t0s).slice(-400), errs: (st.errs || []).filter((x) => x[2] >= t0s).slice(-60), host: { served: st.served ?? H.served ?? null, cap: st.cap ?? null, learned: st.learned ?? null, gen_lanes: H.genConcurrency || null, lanes: H.concurrency || null },
        page_errors: PAGE_ERRS.slice(-20), settings: { count: q.settings.count, difficulty: q.settings.difficulty, language: q.settings.language, coordinator: !!q.settings.coordinator }, dropped: res.dropped, ...diagMore(q, id, src, reqs) }; }
    q.report.dropped = (res.dropped || []).map((d) => (d.draft ? { ...d, draft: { stem: String(d.draft.stem || '').slice(0, 160), codes: d.draft.codes, ...(d.draft.partner != null ? { partner: d.draft.partner } : {}) } } : d));      // (in full in diag_<id>)
    q.report.timing = timing; if (quotaHit) q.report.quota = true; if (!rules && acc.length < want && (quotaHit || (AI_ONLY && !askedOut))) q.report.can_complete = true;      // (short of the count for any reason: «أكمل الأسئلة الناقصة» writes only what is missing - the student never has to accept fewer)      // its checkpoint is kept: «أكمل الأسئلة الناقصة» writes only what is missing once the quota is back
    if (res.outcomes) q.report.forms = { density: dens, first_attempts: res.outcomes.length, as_suggested: res.outcomes.filter((o) => o.ok).length, tips: (q.plan.slots || []).filter((s) => s.form_tip).length };      // (internal) how the suggested forms fared
    const allLocal = !rules && acc.length > 0 && acc.every((c) => c.local);      // the AI contributed no usable question: this IS a local quiz, and it says so
    if (allLocal) { q.settings.generator = 'rules'; q.fallback = { from: 'claude', reason: 'لم ينتج الذكاء الاصطناعي أي سؤال اجتاز التحقق من المصدر' }; q.report.generator = LOCAL_LABEL; q.report.prompt_version = 'rules-1.0'; }
    // THE COUNT ASKED IS THE COUNT GIVEN: a run that ended short (the time ceiling, or rounds that brought nothing) goes on by itself, once, from where it stopped - a new
    // run on the missing questions only (its checkpoint), the questions it already has kept exactly as they are - before the quiz is shown ready; once more if that run added questions. Only the quota (nothing
    // can be written now) waits for «أكمل الأسئلة الناقصة».
    autoMore = AI_ONLY && !rules && acc.length > 0 && acc.length < want && !quotaHit && !!q.report.can_complete && (q.auto_more || 0) < 2 && (!q.auto_more || acc.length > (q.auto_from || 0));      // (twice at most, the second time only after a run that added questions)
    delete q.failed_run; q.generator = rules || allLocal ? LOCAL_LABEL : H.generatorLabel;
    if (autoMore) { q.auto_more = (q.auto_more || 0) + 1; q.auto_from = acc.length; q.status = 'generating'; q.error = null; q.progress_stage = 'retrying'; q.progress_pct = genPct(acc.length / want); jobSet(id, { stage: 'retrying', pct: q.progress_pct });
      const s0 = H.llmStats ? H.llmStats() : {}; q.timing = { ...(q.timing || {}), t0: Date.now(), calls0: s0.calls || 0, waits0: s0.waits || 0, hidden0: hiddenNow() }; }      // (a new time window for the missing questions)
    else { q.status = q.questions.length ? 'ready' : 'insufficient'; q.error = q.questions.length ? null : 'لم ينجح أي سؤال في اجتياز التحقق.'; q.progress_pct = 100; }
    if (q.status === 'generating' && q.questions.length) q.live = { n: q.questions.length, at: nowS() }; else delete q.live;
  } catch (e) { if(runDiag){runDiag.stop=['deadline','quota','no_questions','storage_full'].includes(e?.code)?e.code:'failed';q.failed_run=runDiag;}
    { const st = H.llmStats ? H.llmStats() : {}; const t0s = ((q.timing && q.timing.t0) || Date.now()) / 1000 - 5; diagRun = { at: nowS(), build: BUILD(), stop: (runDiag && runDiag.stop) || 'failed', error: String((e && e.message) || e).slice(0, 300), error_code: (e && e.code) || null, stages: runDiag && runDiag.stages, log: (st.log || []).filter((x) => x[1] >= t0s).slice(-400), errs: (st.errs || []).filter((x) => x[2] >= t0s).slice(-60), page_errors: PAGE_ERRS.slice(-20), ...diagMore(q, id, diagSrc, diagReqs || []) }; }
    if (liveOff) await liveOff(); delete q.live; if(previous){q.status='ready';q.report=previous;q.error=null;q.report.last_completion_failed=true;if(q.questions.length>(previous.delivered||0))q.report.delivered=q.questions.length;}
    else if (!AI_ONLY && q.settings.generator === 'claude' && E.rules && aiUnavailable(e)) fb=e; else { q.status = 'failed'; q.error = jobErr(e); q.error_code = (e && e.code) || null; } }
  finally { if (ck) {try{await ck.end(q.status==='ready'&&!q.report?.can_complete,finalAccepted);}catch(e){if(q.report?.can_complete){q.report.can_complete=false;if(q.report.shortfall)q.report.shortfall.can_complete=false;q._unsaved=jobErr(e);}}}if(!fb && !autoMore)JOBS.delete(id);      // (a quiz that did not finish keeps its latest checkpoint: «retry» takes up from it; one that goes on by itself stays busy)
    // a finished quiz whose save failed (the device's storage out of reach, or full) is NOT thrown away: it stays ready in this page - the student can solve it now -
    // and its save is tried again each time the quiz is read, until it is kept (quizOut)
    try { await touch(q); } catch (e) { if (q.status !== 'ready') throw e; q._unsaved = jobErr(e); progress({ stage: 'quiz', id: q.id, status: q.status }); } }
  if (diagRun) { saveDiag(q, diagRun); PSER.delete(id); }      // (not awaited: the quiz is ready first; the bar's series is the run's own)
  if (fb) return switchToLocal(id, fb, true);
  if (autoMore) return jobGenerate(id);
}

// ---------------------------------------------------------------- the development track (the forms learn from the quizzes: engine.js FL)
/* What the quizzes taught about the forms is kept per account (FP): every AI quiz adds its first attempts, and the next quiz reads it, added to the profile shipped
 * with the app (shared/forms_profile.js, from the owner's run of the track). The track itself (#/dev, the owner's only): the corpus of study files shipped with this
 * edition (corpus/index.json - heavy, medium and light lectures) is read exactly as an upload is, but in memory (nothing is added to the files), and each STEP asks
 * Claude one round of slots on the cells that have learned least, with the four fixed forms only - until every cell its lectures reach is learned (FL.READY), or
 * FL.MAX_STEPS steps. One step at a time; the page carries on step after step and can stop between two. */
const FP = 'fprofile', FDEV = 'fdev';
const bakedProfile = () => (typeof window !== 'undefined' && window.QZ_FORMS_PROFILE) || null;
// what every quiz starts from: the profile the owner shared with everyone («حدّث للجميع», kept in the artifact's shared store), else the one shipped with the app
const baseProfile = async () => { try { const x = H.sharedForms ? await H.sharedForms.get() : null; if (x && x.cells) return x; } catch (_) { /* not shared yet */ } return bakedProfile(); };
const ownProfile = async () => { try { const p = await getDoc(FP); return p && p.cells ? p : null; } catch (_) { return null; } };
// lec: the owner's lecture the quiz was made from - the track lists what each of them taught (its density, how many quizzes)
const learnFrom = (outcomes, dens, lec) => serial(FP, async () => { const p = (await ownProfile()) || { kind: 'fprofile', id: FP, v: 1, cells: {}, quizzes: 0 };
  E.learnForms(p, outcomes, dens); if (lec && lec.id) { const L = (p.lectures ||= {}); const o = L[lec.id] || {}; L[lec.id] = { title: lec.title || o.title || '', dens, quizzes: (o.quizzes || 0) + 1, at: nowS() }; }
  p.updated_at = nowS(); await putDoc(FP, p); return p; });
const devAllowed = (pl) => !!(H.devTrack && pl && pl.owner && pl.devOwner !== false && pl.aiAvailable && llm && E.exploreSlots);      // (devOwner: the page's author, not the owner of a copy)
let DEV_INDEX = null, DEV_BUSY = null;
async function devCorpus() { if (DEV_INDEX) return DEV_INDEX; const r = await realFetch('./corpus/index.json'); if (!r.ok) throw Object.assign(new Error('ملفات مسار التطوير غير موجودة في هذه النسخة.'), { code: 'no_corpus' }); return (DEV_INDEX = await r.json()); }
/* the lectures the track works on: the owner's own (every ready file of «ملفاتي», newest first - a new lecture is read before the study files), then the study files
 * shipped with this edition. The owner's are read from their files as a quiz reads them; nothing is added or changed in them. */
async function devLectures() { const idx = await devCorpus().catch((e) => { if (e && e.code === 'no_corpus') return []; throw e; });
  const docs = (await listKind('doc')).filter((d) => d.status === 'ready').sort((a, b) => b.created_at - a.created_at);
  return [...docs.map((d) => ({ id: 'own_' + d.id, doc: d.id, title: d.title, own: true })), ...idx]; }
async function devState() { const s = await getDoc(FDEV); return s && s.v === 1 ? s : { kind: 'fdev', id: FDEV, v: 1, steps: 0, lectures: {}, log: [] }; }
// the types some read lecture of each density supports; a type NONE of them supports is still tried there (forced) once every lecture has been read
const reachOf = (st) => { const r = Object.fromEntries(E.FL.DENS.map((d) => [d, []])); for (const l of Object.values(st.lectures || {})) if (r[l.dens]) (l.types || []).forEach((t) => { if (!r[l.dens].includes(t)) r[l.dens].push(t); }); return r; };
const forcedOf = (st, d) => { const r = reachOf(st)[d] || []; return E.ORDER.filter((t) => !r.includes(t)); };
/** a corpus file read as an upload is (extraction, running headers, page status, cover / objectives / closing out) - kept in memory, never in the student's files */
async function memSource(buf, name) {
  const pages = /\.pdf$/i.test(name) ? await extractPdf(buf, name) : await extractPptx(buf); stripBoiler(pages);
  const out = pages.filter((p) => ['ok', 'low_text'].includes(classify(p.text, p.image_count)[0])).map((p) => ({ ref: 'd1p' + p.page_no, doc_id: 'corpus', doc_title: name, page_no: p.page_no, text: fixGlyphs(p.text), status: 'ok' }));
  const fm = frontMatter(out); return { pages: out.filter((p) => !fm.has(p.page_no)), excluded: out.filter((p) => fm.has(p.page_no)).map((p) => ({ ref: p.ref, page: p.page_no, status: 'front_matter' })) };
}
async function devStatus() {
  const [all, st, own] = await Promise.all([devLectures(), devState(), ownProfile()]); const prog = E.formsProgress(own); const unread = all.filter((l) => !st.lectures[l.id]).length;      // all ten types x four forms x three densities
  const idx = all.filter((l) => !l.own); const fromQ = (own && own.lectures) || {};
  return { mine: all.filter((l) => l.own).map((l) => { const x = st.lectures[l.id] || {}, q = fromQ[l.doc] || {}; return { id: l.id, title: l.title, read: !!st.lectures[l.id], dens: x.dens || q.dens || null, types: x.types || [], runs: x.runs || 0, quizzes: q.quizzes || 0 }; }),
    corpus: idx.map((l) => { const x = st.lectures[l.id] || {}; return { id: l.id, title: l.title, density: l.density, lang: l.lang, file: l.file, read: !!st.lectures[l.id], dens: x.dens || null, types: x.types || [], runs: x.runs || 0 }; }),
    steps: st.steps, max_steps: E.FL.MAX_STEPS, ready: prog.ready && !unread, unread, pct: unread ? Math.min(prog.pct, 99) : prog.pct, need: prog.need, cells: prog.cells, forms: E.AI_FORMS, types: Object.fromEntries(E.ORDER.map((t) => [t, E.QT[t][0]])),
    learned: prog.cells.filter((c) => !['new', 'learning'].includes(c.status)).length, quizzes: (own && own.quizzes) || 0, limits: { ready: E.FL.READY, max: E.FL.MAX, step: E.FL.STEP }, log: (st.log || []).slice(-12).reverse(), busy: !!DEV_BUSY,
    shared: await (async () => { const x = H.sharedForms ? await H.sharedForms.get().catch(() => null) : null; return x && x.cells ? { updated_at: x.updated_at || null, quizzes: x.quizzes || 0, cells: Object.keys(x.cells).length, attempts: Object.values(x.cells).reduce((n, c) => n + (c.n || 0), 0) } : null; })(),
    can_share: !!H.sharedForms };
}
/** ONE step: a lecture never read first (its types are not known before), then the lecture run least among those with cells still to learn; one round of
 *  exploration slots on it (generate() with oneRound: first attempts only); what they show is learned at once. */
async function devStep(target) {
  if (DEV_BUSY) return DEV_BUSY;      // a second click joins the step that is running
  DEV_BUSY = (async () => { const t0 = Date.now(); const [idx, st, own0] = await Promise.all([devLectures(), devState(), ownProfile()]); const own = own0 || { cells: {} };
    if (st.steps >= E.FL.MAX_STEPS) return { done: 'max_steps' };
    const prog = E.formsProgress(own); const left = (l) => { const x = st.lectures[l.id] || {}, d = x.dens, f = forcedOf(st, d); return prog.cells.filter((c) => c.dens === d && (c.status === 'new' || c.status === 'learning') && ((x.types || []).includes(c.type) || f.includes(c.type))).length; };
    const unread = idx.filter((l) => !st.lectures[l.id]); const open = idx.filter((l) => st.lectures[l.id] && !st.lectures[l.id].exhausted && left(l) > 0);
    const lec = (target && idx.find((l) => l.id === target)) || unread[0] || open.sort((a, b) => (st.lectures[a.id].runs || 0) - (st.lectures[b.id].runs || 0) || left(b) - left(a))[0]; if (!lec) return { done: 'ready' };      // round the lectures, so a stop half-way leaves every density part-learned
    let src0; if (lec.own) src0 = await loadSource([{ document_id: lec.doc }]);      // the owner's lecture: its pages as a quiz reads them
    else { const r = await realFetch('./corpus/' + (lec.src || lec.file)); if (!r.ok) throw Object.assign(new Error('تعذّرت قراءة ' + lec.file), { code: 'no_corpus' });
      const buf = /\.json$/.test(lec.src || '') ? Uint8Array.from(atob((await r.json()).b64), (ch) => ch.charCodeAt(0)).buffer : await r.arrayBuffer();      // a deck shipped as its bytes in JSON (see build.py)
      src0 = await memSource(buf, lec.file); } const settings = { ...QDEF, count: E.FL.STEP, field: E.detectField(src0.pages.map((p) => p.text).join(' ')) };
    const { readSrc, analysis } = await readAndAnalyse(src0, settings); const pages = readSrc.src.pages; const plan = E.buildPlan(analysis, settings, null); const dens = E.densityOf(pages);
    const types = E.ORDER.filter((t) => plan.pool.some((o) => o.types && o.types[t]));
    const prev = st.lectures[lec.id] || {}; st.lectures[lec.id] = { ...prev, dens, types };      // its types count for this density before the forced ones are worked out
    const force = idx.every((l) => st.lectures[l.id]) ? forcedOf(st, dens) : [];      // every lecture read: a type no lecture of this density supports is tried anyway (only Claude's refusals settle it)
    const slots = E.exploreSlots(plan.pool, own, dens, Math.min(E.FL.STEP, Math.max(8, plan.natural_count || 0)), { force }); const g = E.formGuide(E.mergeProfiles(await baseProfile(), own), dens);
    slots.forEach((s) => { s.difficulty = E.difficultyFor(settings, s.qtype); const tip = g.tip(s.qtype, E.AI_FORMS[s.qtype].indexOf(s.shape)); if (tip) s.form_tip = tip; });      // as a real quiz would send it: a form with a recurring failure carries its fixed reminder
    st.lectures[lec.id] = { dens, types, runs: (prev.runs || 0) + (slots.length ? 1 : 0), exhausted: !slots.length && !idx.some((l) => !st.lectures[l.id]), label: lec.density };
    let res = { outcomes: [], accepted: [], stats: {} };
    if (slots.length) res = await E.generate(llm, { slots, requested: slots.length }, pages, settings, () => {}, { concurrency: H.concurrency || 1, evidenceCheck: readSrc.check, sectionPages: secPagesOf(analysis, pages), oneRound: true });
    if (res.outcomes.length) await learnFrom(res.outcomes, dens);
    st.steps++; (st.log ||= []).push({ at: nowS(), lecture: lec.id, dens, slots: slots.length, first: res.outcomes.length, ok: res.outcomes.filter((o) => o.ok).length, ms: Date.now() - t0 }); st.log = st.log.slice(-60);
    await putDoc(FDEV, st); return { ok: true, quota: !!(H.quotaSince && H.quotaSince(t0)) }; })();
  try { return await DEV_BUSY; } finally { DEV_BUSY = null; }
}

// ---------------------------------------------------------------- attempts
const CHAINS = new Map();      // attempt id -> the last read-modify-write in line: the writes of one attempt happen one at a time
const serial = (key, fn) => { const run = (CHAINS.get(key) || Promise.resolve()).catch(() => {}).then(fn); CHAINS.set(key, run); run.catch(() => {}).then(() => { if (CHAINS.get(key) === run) CHAINS.delete(key); }); return run; };
// PRACTICE: the page gets each question's key with it (the student's own quiz - its answer key is a download away), so the right answer and the explanation show the moment
// an option is chosen; the answer is saved in the background. An exam keeps its key here until it is handed in.
const qStateItem = (x, ans, reveal, i, practice) => { const it = { id: x.id, position: i + 1, qtype: x.qtype, type_label: x.type_label, stem: x.stem, options: [], selected_option_id: ans.sel || null, flagged: !!ans.flag, skipped: !!ans.skip && !ans.sel, answered: !!ans.sel, source_pages: x.source_pages };
  if (reveal) Object.assign(it, { correct_option_id: x.correct_option_id, explanation: x.explanation, is_correct: ans.sel === x.correct_option_id, evidence: x.evidence });
  else if (practice) it.practice_key = { correct_option_id: x.correct_option_id, explanation: x.explanation, evidence: x.evidence, source_pages: x.source_pages }; return it; };
// A LIVE QUIZ (Claude): while the rest is written, the questions accepted so far can be solved - once there are LIVE_MIN of them (or all, for a short quiz), and only on
// the page writing it. Its attempt takes in each new question as it comes (grow): at the end of its order, its options laid out once, when first seen, and kept.
const liveOpen = (q) => q.status === 'generating' && !!q.live && JOBS.has(q.id) && (q.questions || []).length >= Math.min(LIVE_MIN, (q.plan && q.plan.requested) || LIVE_MIN);
async function grow(a) { if (!a.live || a.status === 'submitted') return a; const q = await getDoc(K.quiz(a.quiz_id)); if (!q) return a;
  return serial(a.id, async () => { const cur = (await getDoc(K.att(a.id))) || a; if (!cur.live || cur.status === 'submitted') return cur; const have = new Set(cur.order), add = (q.questions || []).filter((x) => !have.has(x.id));
    if (add.length) { cur.order = cur.order.concat(add.map((x) => x.id)); Object.assign(cur.optOrder, E.repairV1.attemptLayout(add, cur.mix !== false)); }
    const done = q.status !== 'generating' || !JOBS.has(q.id); if (done) cur.live = false;      // (the quiz finished - or stopped: what it has is the attempt's)
    if (add.length || done) { cur.updated = nowS(); await putDoc(K.att(cur.id), cur); } return cur; }); }
async function attState(a) {
  const q = await getDoc(K.quiz(a.quiz_id)); const by = Object.fromEntries(q.questions.map((x) => [x.id, x])); const sub = a.status === 'submitted', practice = a.mode === 'practice';
  const items = a.order.filter((qid) => by[qid]).map((qid, i) => { const x = by[qid], ans = a.answers[qid] || {}; const it = qStateItem(x, ans, sub || (practice && ans.revealed), i, practice && !sub); const laid = ((a.optOrder || {})[qid] || []).map((id) => x.options.find((o) => o.id === id)).filter(Boolean); it.options = laid.concat(x.options.filter((o) => !laid.includes(o))); return it; });      // (an option the attempt's layout does not know - a question changed since - is shown after the others, never lost)
  const score = items.filter((i) => i.is_correct).length;
  return { id: a.id, quiz_id: q.id, quiz_title: q.title, mode: a.mode, sim: !!a.sim, status: a.status, current_index: a.idx, elapsed_seconds: a.elapsed || 0, time: { limit: a.timer, remaining: a.timer ? Math.max(0, a.timer - Math.floor(nowS() - a.started)) : null },
    ...(a.live && !sub ? { live: { writing: q.status === 'generating' && JOBS.has(q.id), expected: (q.plan && q.plan.requested) || items.length } } : {}),
    score: sub ? score : null, max_score: sub ? items.length : null, questions: items, scoring: SCORING, answered: items.filter((i) => i.answered).length, total: items.length, generator: q.generator, is_demo: false, started_at: a.started, submitted_at: a.submittedAt };
}
const attRow = async (a) => { const s = await attState(a); return { id: a.id, quiz_id: a.quiz_id, quiz_title: s.quiz_title, mode: a.mode, sim: !!a.sim, status: a.status, answered: s.answered, total: s.total, score: s.score, max_score: s.max_score, started_at: a.started, updated_at: a.updated, submitted_at: a.submittedAt }; };
async function expire(a) { if (a.status === 'in_progress' && a.mode === 'exam' && a.timer && nowS() - a.started > a.timer + 2) { a.status = 'submitted'; a.submittedAt = nowS(); a.updated = nowS(); await putDoc(K.att(a.id), a); } return a; }

// ---------------------------------------------------------------- cards
/* Flashcards. With an AI: the lecture is cut into small parts spread over the WHOLE lecture, asked IN PARALLEL (each for its share), and the
 * asking stops as soon as the requested number is in - a slow provider is given a deadline, and whatever is still missing (or everything, when
 * the service fails) is completed at once by the local builder, which reads the whole lecture and spreads its cards over its pages. */
const CARDS_DEADLINE_MS = 30000;      // a provider still writing after this is not waited for: the local builder completes the set at once
async function genCards(docId, b) {
  const d = await getDoc(K.doc(docId)); if (!d) return ER(404, 'not_found', 'الملف غير موجود.'); const local = !!b.rules || !(await platform()).aiAvailable; const src = await loadSource([{ document_id: docId, pages: b.pages }]); if (!src.pages.length) return ER(422, 'cards_error', 'لا توجد صفحات مقروءة في هذا النطاق.');
  const existing = (await listKind('card')).filter((c) => c.document_id === docId); const seen = existing.map((c) => E.toks(c.front)); const fps = new Set(existing.map((c) => E.norm(c.front)));
  let created = 0, fromAI = 0; const rej = { quote_missing: 0, duplicate: 0, empty: 0, error: 0 }; const n = Math.max(3, Math.min(60, b.count || 20)); const sc = (() => { try { const k = llm && llm.scale ? +llm.scale() : 1; return k > 0 && k <= 1 ? k : 1; } catch (_) { return 1; } })();
  const byRef = Object.fromEntries(src.pages.map((p) => [p.ref, p]));
  const accept = async (c, pagesText, gen) => { if (created >= n) return false; const front = String(c.front || '').trim(), back = String(c.back || '').trim();
    if (front.length < 8 || back.length < 2) { rej.empty++; return false; } if (!pagesText[c.page] || !E.quoteIn(c.quote || '', pagesText[c.page])) { rej.quote_missing++; return false; }
    const ft = E.toks(front); if (fps.has(E.norm(front)) || seen.some((t) => E.jac(ft, t) >= .7)) { rej.duplicate++; return false; } fps.add(E.norm(front)); seen.push(ft); created++;
    const id = rid(); await putDoc(K.card(id), { kind: 'card', id, document_id: docId, front, back, source_page: byRef[c.page].page_no, evidence: String(c.quote).slice(0, 300), state: 'new', times_known: 0, times_review: 0, due_at: null, interval_days: 0, generator: gen, created_at: nowS() }); return true; };
  if (!local) {
    const callCards = async (pg, per, lang) => { try { const [s, p] = E.P.cards(pg, per, lang); return ((await llm.json('cards', s, p)) || {}).cards || []; }       // a provider that finds the request too large gets it in two halves
      catch (e) { const ks = Object.keys(pg); if (e && e.code === 'too_large' && ks.length > 1) { const mid = Math.ceil(ks.length / 2); const part = (a) => Object.fromEntries(a.map((k) => [k, pg[k]])); return [...(await callCards(part(ks.slice(0, mid)), Math.max(2, Math.ceil(per / 2)), lang)), ...(await callCards(part(ks.slice(mid)), Math.max(2, Math.ceil(per / 2)), lang))]; } throw e; } };
    const chunks = []; { let cur = [], len = 0; const max = Math.max(2500, Math.round(7000 * sc)); for (const p of src.pages) { cur.push(p); len += Math.min(p.text.length, 2500); if (len > max) { chunks.push(cur); cur = []; len = 0; } } if (cur.length) chunks.push(cur); }
    const want = Math.min(chunks.length, Math.max(2, Math.ceil(n / 3))); const pickIdx = [...new Set(Array.from({ length: want }, (_, k) => Math.floor(k * chunks.length / want)))];      // parts spread over the whole lecture, not its first pages
    const per = Math.max(2, Math.ceil((n * 1.3) / pickIdx.length)); const deadline = Date.now() + (+((window.QZ_CONFIG || {}).cardsDeadlineMs) || H.cardsDeadlineMs || CARDS_DEADLINE_MS); let done = 0;
    progress({ stage: 'cards', done: 0, total: pickIdx.length });
    await new Promise((resolve) => { let settled = false; const finish = () => { if (!settled) { settled = true; resolve(); } }; setTimeout(finish, Math.max(0, deadline - Date.now()));
      E.mapLimit(pickIdx, H.concurrency || 3, async (ci) => { if (settled || created >= n) return; const chunk = chunks[ci]; const pg = Object.fromEntries(chunk.map((p) => [p.ref, p.text.slice(0, Math.max(1200, Math.round(2500 * sc)))]));
        let cs = []; try { cs = await callCards(pg, per, b.language); } catch (e) { rej.error++; } if (settled) return; for (const c of cs) { if (created >= n) break; if (await accept(c, pg, H.generatorLabel)) fromAI++; }
        done++; progress({ stage: 'cards', done, total: pickIdx.length }); if (created >= n) finish(); }).then(finish, finish); });
  }
  // the local builder: the whole lecture at once, cards spread over its pages (it also completes what the AI did not give in time)
  if (created < n && E.rules && !AI_ONLY) { const pagesText = Object.fromEntries(src.pages.map((p) => [p.ref, p.text])); for (const c of E.rules.cards(src.pages, n * 3, n - created)) { if (created >= n) break; await accept(c, pagesText, 'rules'); } }
  return J({ created, requested: n, from_ai: fromAI, from_local: created - fromAI, rejected: rej, excluded_pages: src.excluded });
}

// ---------------------------------------------------------------- router
async function handle(method, path, qs, init) {
  const pl = await platform(); let b = {}; let m;
  if (init && init.body && !(init.body instanceof FormData)) { try { b = JSON.parse(init.body); } catch { /* ignore */ } }
  const me = pl.user || null;
  const R = (o) => (o instanceof Response ? o : J(o.body === undefined ? { ok: true } : o.body, o.status || 200));
  const A = H.auth || {};
  const UNAUTH = () => ER(401, 'unauthenticated', 'سجّل الدخول للمتابعة.');
  if (path === '/api/auth/capabilities') return J({ password_reset: false, llm: true, rules_mode: !AI_ONLY && !!E.rules, claude_ok: !!pl.aiAvailable, tutor: !!(pl.aiAvailable && E.makeTutorReply), ai_missing: H.aiMissingMessage || '', registration: 'open', llm_is_test: false, dev: devAllowed(pl), sim: !!(pl && pl.owner && pl.devOwner),      /* المحاكي: the page author's only (a copy's owner and the students do not see it) */ ...(H.capabilities ? await H.capabilities(pl) : {}) });
  if (path === '/api/auth/me') return me ? J(me) : UNAUTH();
  const authName = (path.match(/^\/api\/auth\/(login|register|guest|logout|forgot|reset|password|delete)$/) || [])[1];
  if (authName) {
    if (A[authName]) { const r = R(await A[authName](b, pl)); if (['login', 'register', 'guest', 'logout', 'delete', 'reset'].includes(authName)) forgetAll(); return r; }
    if (authName === 'login' || authName === 'register' || authName === 'guest') return me ? J(me) : UNAUTH();
    if (authName === 'logout') return J({ ok: true });
    return ER(503, 'unavailable', 'غير متاح في هذه النسخة.');
  }
  if (path.startsWith('/api/auth/')) return ER(404, 'not_found', 'غير متاح.');
  const openPath = path === '/api/operator' || path.startsWith('/api/accounts/') || path.startsWith('/api/llm/') || path.startsWith('/api/composer/') || path.startsWith('/api/chrome-ai') || path.startsWith('/api/semantic');      // the operator's page works without an account (it is how the operator finds out WHY accounts do not work yet); each of these checks the OPERATOR flag of this device itself. Everything else needs an account
  if (H.requireAuth && !me && !openPath) return UNAUTH();
  if (H.handle) { const r = await H.handle(method, path, qs, b, init, pl); if (r) return R(r); }
  if (path === '/api/events') return J({ ok: true });
  if (path === '/api/reports') { const id = rid(); await putDoc('report_' + id, { kind: 'report', id, ...b, status: 'open', created_at: nowS() });
    // the composer (rules.js COMPOSER) handles every report on a question it wrote: never written again, the form kept off that fact when the answer / source / options
    // were wrong, and the form weighed down in every next quiz on this device
    let handled = null; if (b.target_type === 'question' && b.target_id && E.rules && E.rules.composer) { try { for (const q of await listKind('quiz')) { const x = (q.questions || []).find((z) => z.id === b.target_id);
      if (x) { if (x.form) handled = E.rules.composer.report({ form: x.form, stem: x.stem, key: ((x.options || []).find((o) => o.id === x.correct_option_id) || {}).text, kind: b.kind }); break; } } } catch (_) { /* never in the way */ } }
    return J({ id, handled }); }

  // documents
  if (path === '/api/documents' && method === 'POST') {
    const f = init.body.get('file'); if (!f) return ER(422, 'validation', 'لا يوجد ملف.'); const name = f.name || 'file', lower = name.toLowerCase(); const buf = await f.arrayBuffer(); const head = new Uint8Array(buf.slice(0, 4)); const sig = String.fromCharCode(...head);
    const kind = sig.startsWith('%PDF') && lower.endsWith('.pdf') ? 'pdf' : sig.startsWith('PK') && lower.endsWith('.pptx') ? 'pptx' : head[0] === 0xD0 && head[1] === 0xCF && head[2] === 0x11 && head[3] === 0xE0 && lower.endsWith('.ppt') ? 'ppt' : null; if (!kind) return ER(415, 'unsupported_type', 'الملف غير مدعوم أو تالف. المدعوم: PDF وPowerPoint (PPTX وPPT).');
    if (buf.byteLength > MAX_UPLOAD_MB * 1024 * 1024) return ER(413, 'too_large', `الحجم يتجاوز ${MAX_UPLOAD_MB}MB.`);
    const id = rid(); let pages; try { pages = kind === 'pdf' ? await extractPdf(buf, name) : kind === 'ppt' ? extractPptBinary(buf) : await extractPptx(buf); } catch (e) { return ER(422, 'extract_failed', 'تعذّرت قراءة الملف: ' + e.message); }
    stripBoiler(pages); const meta = [];
    const pageRows = []; for (const p of pages) { let [status, notes] = classify(p.text, p.image_count); if (p.ocr && status === 'ok') notes = ['قُرئت من صورة الصفحة (قد تحوي أخطاء قراءة قليلة).']; else if (p.ocr_unclear) notes = ['صورة غير واضحة بما يكفي لقراءتها.'];
      else if (p.ocr_skipped) notes = ['شريحة مصوّرة بلا نص: لم تُقرأ آليًا لأن في الملف نصًا كافيًا، والأسئلة تُبنى من نص الشرائح نفسه.'];
      meta.push({ page_no: p.page_no, status, char_count: p.text.length, notes: notes.join(' '), image_count: p.image_count, snippet: p.text.slice(0, 160), ...(p.ocr ? { ocr: p.ocr } : {}) }); pageRows.push([K.page(id, p.page_no), { kind: 'page', doc: id, page_no: p.page_no, text: p.text, at: nowS() }]); }
    const rollback = async () => { cache.delete(K.doc(id)); try { await delMany(pageRows.map(([k]) => k)); } catch (_) { /* best effort */ } };
    UPLOADING.add(id); try { await putMany(pageRows); } catch (e) { UPLOADING.delete(id); await rollback(); throw e; }
    const usable = meta.filter((p) => ['ok', 'low_text'].includes(p.status)).length;
    const d = { kind: 'doc', id, title: ((init.body.get('title') || name.replace(/\.[^.]+$/, '')) + '').slice(0, 120) || 'ملف', filename: name.slice(0, 200), kind_: kind, status: usable ? 'ready' : 'unreadable', error: usable ? null : 'صفحاته صور ولم يُستخرج منها نص واضح. إن كان عندك الملف الأصلي (PowerPoint، أو PDF صُدِّر منه) فارفعه بدلًا منه.', page_count: pages.length, pages: meta, created_at: nowS() };
    try { await putDoc(K.doc(id), d); } catch (e) { await rollback(); throw e; } finally { UPLOADING.delete(id); }
    // the figure reader, IN THE BACKGROUND: the file is ready at once (a real 64-slide lecture waited four minutes when every slide with a picture was read first);
    // only the slides whose own text is too thin to carry a question are shown to Claude, and the reading of the lecture (loadSource) waits for them a short while
    const figs = kind !== 'ppt' && pages.figureImages && H.figuresReady ? figureCandidates(pages, kind) : [];
    if (kind !== 'ppt') { const own = f.arrayBuffer().then((x) => fileKeep(id, kind, x)).catch(() => false); keepSlideImages(id, pages, kind).catch(() => {}).then(() => own).then(() => fileSend(id, kind, f)); }      // the slides as they look, for the explanation (this device), and the file they are drawn from
    if (figs.length && (await H.figuresReady().catch(() => false))) { const job = { t0: Date.now(), p: null, refs:figs.map(x=>x.page_no) }; job.p = readFigures(d, pages, figs).catch(() => {}).finally(() => FIGJOBS.delete(id)); FIGJOBS.set(id, job); }
    return J(docSummary(d));
  }
  if (path === '/api/documents') return J(await shownFast(path, firstRead('doc'), async () => { const l = await listKind('doc'); for (const d of l) await unstick(d); gcPages(l); filesSweep(l); return l.sort((a, b) => b.created_at - a.created_at).map((d) => docSummary(d)); }, (x) => x && !hidden(x.id)));      // (see shownFast)
  if ((m = path.match(/^\/api\/documents\/(\w+)\/pages\/(\d+)$/))) { const d = await getDoc(K.doc(m[1])); if (!d) return ER(404, 'not_found', 'الملف غير موجود.'); const p = await getDoc(K.page(m[1], +m[2])); const meta = d.pages.find((x) => x.page_no === +m[2]); return p ? J({ page_no: +m[2], text: p.text, figure: p.fig || [], status: meta.status, notes: meta.notes, image_count: meta.image_count }) : ER(404, 'not_found', 'الصفحة غير موجودة.'); }
  if ((m = path.match(/^\/api\/documents\/(\w+)\/cards\/generate$/))) return genCards(m[1], b);
  if ((m = path.match(/^\/api\/documents\/(\w+)$/))) { const d = await getDoc(K.doc(m[1])); if (!d || (hidden(m[1]) && method !== 'DELETE')) return ER(404, 'not_found', 'الملف غير موجود.'); await unstick(d);
    if (method === 'DELETE') { await deleting([d.id], () => delDoc(K.doc(d.id))); delMany(d.pages.map((p) => K.page(d.id, p.page_no))).catch(() => { /* gcPages() removes what is left */ });
      labKeys(d.id).then(delMany).catch(() => { /* its summary */ }); xcacheOf(d.id).then((l) => delMany([...l.map((x) => x.id), XP(d.id)])).catch(() => { /* its explanations: an optimisation only */ }); slideImgDrop(d.id); fileForget(d.id).catch(() => { /* filesSweep() removes what is left */ }); return J({ ok: true }); }      /* the file goes at once; its pages follow in the background */ if (method === 'PATCH') { if (b.title) d.title = String(b.title).slice(0, 120); await putDoc(K.doc(d.id), d); } return J(docSummary(d, true)); }

  // quizzes
  if (path === '/api/quizzes/options') return J({ counts: [10, 20, 30, 50, 100], default_count: 20, difficulty: { easy: 'سهلة', medium: 'متوسطة', hard: 'متقدمة', mixed: 'متنوعة' }, focus: { balanced: 'متوازن', understand_apply: 'فهم وتطبيق', critical: 'تفكير نقدي', recall: 'استرجاع' }, types: Object.fromEntries(E.ORDER.map((c) => [c, { ar: E.QT[c][0], en: c }])), scoring: SCORING });
  if (path === '/api/quizzes/prepare' && method === 'POST') return J(await prepareAnalysis(b, pl));
  if (path === '/api/quizzes/ahead' && method === 'POST') return J(await aheadState(b, pl));
  if ((m = path.match(/^\/api\/explain\/(\w+)\/restore$/)) && method === 'POST') return restoreSlideImages(m[1], init.body && init.body.get ? init.body.get('file') : null);
  if ((m = path.match(/^\/api\/explain\/(\w+)\/(image|boxes)\/(\d+)$/))) return explainRoute(m[1], m[2], method, { page: +m[3], all: !!qs.get('all'), n: qs.get('n') }, pl);
  if ((m = path.match(/^\/api\/explain\/(\w+)\/partial\/(\d+)$/))) return explainRoute(m[1], 'partial', method, { page: +m[2], level: qs.get('level') }, pl);
  if ((m = path.match(/^\/api\/explain\/(\w+)(?:\/(slide|ask|progress|prepare|pictures))?$/))) return explainRoute(m[1], m[2] || '', method, b, pl);
  if (path === '/api/lab') return J(await labList(pl));
  if ((m = path.match(/^\/api\/lab\/(\w+)\/(station|image)\/(\d+)$/))) return labRoute(m[1], m[2], method, b, pl, +m[3]);
  if ((m = path.match(/^\/api\/lab\/(\w+)(?:\/(make|progress))?$/))) return labRoute(m[1], m[2] || '', method, b, pl);
  if (path === '/api/quizzes' && method === 'POST') {
    const st = { ...QDEF, ...(b.settings || {}) }; st.count = Math.max(5, Math.min(100, +st.count || 20)); st.generator = !pl.aiAvailable || st.generator === 'rules' ? 'rules' : 'claude'; st.coordinator = st.coordinator === true && st.generator !== 'rules'; if (!(b.sources || []).length) return ER(422, 'validation', 'اختر ملفًا.');
    let src; try { src = await loadSource(b.sources); } catch (e) { return ER(422, 'source_error', e.message); }
    if (!src.pages.length) return ER(422, 'no_readable_pages', 'لا توجد صفحات مقروءة في النطاق المختار.', { excluded: src.excluded });
    st.sources = b.sources.map((s) => ({ document_id: s.document_id, pages: s.pages || null })); st.field = E.detectField(src.pages.map((p) => p.text).join(' ')); const heur = E.support(src.pages.map((p) => p.text), st.field);
    const id = rid(); const doc = await getDoc(K.doc(b.sources[0].document_id));
    const st0 = H.llmStats ? H.llmStats() : {}; const q = { kind: 'quiz', id, title: b.title?String(b.title).slice(0,120):E.repairV1.shortTitle(doc.title), settings: st, status: 'draft', created_at: nowS(), updated_at: nowS(), timing: { t0: Date.now(), calls0: st0.calls || 0, waits0: st0.waits || 0, hidden0: hiddenNow() }, progress_pct: 0, source_preview: { readable_pages: src.pages.length, excluded_pages: src.excluded, words: heur._meta.words, type_support: typeSupportOut(heur) } };
    await putDoc(K.quiz(id), q); return J(await quizOut(q, true));
  }
  if (path === '/api/quizzes') return J(await shownFast(path, firstRead('quiz'), async () => Promise.all((await listKind('quiz')).sort((a, b) => b.created_at - a.created_at).map((q) => quizOut(q))), (x) => x && !hidden(x.id)));      // (see shownFast)
  if (path === '/api/jobs') return J([...JOBS.entries()].filter(([id]) => !hidden(id)).map(([id, j]) => ({ id, title: (cache.get(K.quiz(id)) || {}).title || '', stage: j.stage, pct: j.pct || 0 })));      // the quizzes being made in this page now

  // COMPLETE A QUIZ THE QUOTA CUT SHORT: once the viewer's Claude quota is back, the missing questions are written from where the first run stopped (its checkpoint);
  // the questions it already has - and the attempts on them - stay as they are
  if ((m = path.match(/^\/api\/quizzes\/(\w+)\/complete$/)) && method === 'POST') {
    const q = await getDoc(K.quiz(m[1])); if (!q) return ER(404, 'not_found', 'الكويز غير موجود.'); if (!pl.aiAvailable) return ER(503, 'llm_not_configured', H.aiMissingMessage);
    if (JOBS.has(q.id) || elsewhere(q.id)) return ER(409, 'busy', 'المعالجة جارية بالفعل.');
    const r = q.report || {}; if (q.status !== 'ready' || !r.can_complete || (q.questions || []).length >= ((q.plan && q.plan.requested) || 0)) return ER(409, 'complete', 'هذا الكويز مكتمل.');
    const c0 = await getDoc(K.ckpt(q.id)).catch(() => null); if (!c0 || !Array.isArray(c0.accepted)) return ER(409, 'cannot_complete', 'تعذّر إكمال هذا الكويز؛ أنشئ كويزًا جديدًا.');
    q.timing = { ...(q.timing || {}), t0: Date.now(), calls0: H.llmStats ? H.llmStats().calls : 0, hidden0: hiddenNow(), waits0: H.llmStats?.().waits||0 }; q.progress_stage = 'drafting'; q.progress_pct = Math.round(100 * q.questions.length / q.plan.requested); q.auto_more = 0;
    await startJob(q, 'generating', () => jobGenerate(q.id)); return J({ ok: true });
  }
  if ((m = path.match(/^\/api\/quizzes\/(\w+)\/(analyze|generate)$/))) {
    const q = await getDoc(K.quiz(m[1])); if (!q) return ER(404, 'not_found', 'الكويز غير موجود.'); if (!pl.aiAvailable && q.settings.generator !== 'rules') return ER(503, 'llm_not_configured', H.aiMissingMessage);
    if (JOBS.has(q.id) || elsewhere(q.id)) return ER(409, 'busy', JOBS.has(q.id) ? 'المعالجة جارية بالفعل.' : 'يُنشأ هذا الكويز الآن في نافذة أخرى من كويزي: تابعه هناك.');
    if (m[2] === 'analyze') { if (q.status === 'ready') return ER(409, 'already_ready', 'الكويز جاهز بالفعل (ومحاولاتك مرتبطة بأسئلته). أنشئ كويزًا جديدًا.'); await startJob(q, 'analyzing', () => jobAnalyse(q.id, !!b.auto_generate)); return J({ ok: true }); }
    if (q.status === 'ready') return ER(409, 'already_ready', 'الكويز جاهز بالفعل؛ أنشئ كويزًا جديدًا.'); if (!['planned', 'failed', 'insufficient'].includes(q.status) || !q.plan) return ER(409, 'not_planned', 'حلّل المحتوى وأكّد الخطة أولًا.');
    if (!q.plan.feasible_count) return ER(409, 'nothing_feasible', 'المصدر لا يدعم أي سؤال؛ وسّع المصدر.');
    if (q.plan.feasible_count < q.plan.requested && !b.accept_reduced) return ER(409, 'shortfall', `المصدر يدعم ${q.plan.feasible_count} سؤالًا فقط من أصل ${q.plan.requested}. وافق على العدد الأقل أو وسّع المصدر.`, { shortfall: q.plan.shortfall });
    q.auto_more = 0; await startJob(q, 'generating', () => jobGenerate(q.id)); return J({ ok: true });
  }
  if ((m=path.match(/^\/api\/quizzes\/(\w+)\/diagnostics$/))&&method==='GET'){
    const q=await getDoc(K.quiz(m[1]));if(!q)return ER(404,'not_found','الكويز غير موجود.');
    return J(E.repairV1.viewerDiagnostics(q.failed_run?{...q,report:{...(q.report||{}),requested:q.plan?.requested,delivered:q.questions?.length||0,run_diagnostics:q.failed_run,timing:q.timing}}:q)); // own local/account store, manual export; no slide, student, question, raw error, or identifier.
  }
  if ((m = path.match(/^\/api\/quizzes\/(\w+)\/questions$/))) { const q = await getDoc(K.quiz(m[1])); return q ? J(q.questions || []) : ER(404, 'not_found', 'الكويز غير موجود.'); }
  if ((m = path.match(/^\/api\/quizzes\/(\w+)\/attempts$/))) {
    const q = await getDoc(K.quiz(m[1])); const live = !!q && liveOpen(q) && !b.only_question_ids; if (!q || (q.status !== 'ready' && !live)) return ER(409, 'not_ready', 'الكويز غير جاهز.'); let order = q.questions.map((x) => x.id); if (b.only_question_ids) order = order.filter((x) => b.only_question_ids.includes(x));
    if(b.shuffle_questions&&!live)order=E.repairV1.shuffle(order);const byId=new Map(q.questions.map(x=>[x.id,x]));      // (live: in the order they are written - the next ones join at the end)
    const optOrder=E.repairV1.attemptLayout(order.map(id=>byId.get(id)),b.shuffle_options??q.settings.shuffle_options??true);
    const tm = b.timer_minutes != null ? b.timer_minutes : q.settings.timer_minutes; const sim = !live && !!b.sim && !!(pl && pl.owner && pl.devOwner);      /* المحاكي: an exam (no key until it ends) on the exam app's screen */
    if (live) LIVE_STARTED.add(q.id);
    const a = { kind: 'attempt', id: rid(), quiz_id: q.id, mode: sim ? 'exam' : (b.mode || q.settings.mode || 'practice'), ...(sim ? { sim: true } : {}), ...(live ? { live: true, mix: (b.shuffle_options ?? q.settings.shuffle_options ?? true) !== false } : {}), order, optOrder, answers: {}, idx: 0, elapsed: 0, status: 'in_progress', started: nowS(), updated: nowS(), timer: tm ? tm * 60 : null };
    await putDoc(K.att(a.id), a); return J(await attState(a));
  }
  if (path === '/api/quizzes/batch-delete' && method === 'POST') {      // many quizzes at once (the «كويزاتي» page): their attempts are listed once, not once per quiz
    const ids = new Set((Array.isArray(b.ids) ? b.ids : []).map(String).filter((x) => /^\w+$/.test(x))); if (!ids.size) return ER(422, 'validation', 'لم يُحدَّد أي كويز.');
    return deleting([...ids], async () => { const [allAtt, found] = await Promise.all([listKind('attempt'), Promise.all([...ids].map((id) => getDoc(K.quiz(id))))]);
      const atts = allAtt.filter((a) => ids.has(a.quiz_id)).map((a) => K.att(a.id)), quizzes = found.filter(Boolean).map((q) => K.quiz(q.id));
      await delMany([...atts, ...quizzes]); delMany(found.filter(Boolean).flatMap((q) => [K.ckpt(q.id), K.diag(q.id)])).catch(() => { /* there were none */ }); return J({ deleted: quizzes.length, attempts_deleted: atts.length }); });
  }
  if ((m = path.match(/^\/api\/quizzes\/(\w+)\/pdf$/))) return ER(501, 'pdf_unavailable', H.pdfMessage || 'تنزيل PDF غير متاح في هذه النسخة.');
  if ((m = path.match(/^\/api\/quizzes\/(\w+)$/))) { const q = await getDoc(K.quiz(m[1])); if (!q || (hidden(m[1]) && method !== 'DELETE')) return ER(404, 'not_found', 'الكويز غير موجود.');
    if (method === 'DELETE') { await deleting([q.id], async () => delMany([...(await listKind('attempt')).filter((x) => x.quiz_id === q.id).map((a) => K.att(a.id)), K.quiz(q.id)])); delDoc(K.ckpt(q.id)).catch(() => { /* there was none */ }); delDoc(K.diag(q.id)).catch(() => { /* none */ }); return J({ ok: true }); }
    if (method === 'PATCH') {
      if (b.title) q.title = String(b.title).slice(0, 120);
      if (b.settings && ['claude', 'rules'].includes(b.settings.generator) && !JOBS.has(q.id) && q.status !== 'ready') { q.settings.generator = b.settings.generator; q.status = 'draft'; q.plan = null; q.analysis = null; q.error = null; }
      await touch(q); return J({ ok: true }); } return J(await quizOut(q, true)); }

  // attempts
  if (path === '/api/attempts' && method === 'GET') { const make = async () => { let l = await listKind('attempt'); if (qs.get('quiz_id')) l = l.filter((a) => a.quiz_id === qs.get('quiz_id'));
    /* an attempt whose quiz is gone (or going) cannot be shown */ l = (await Promise.all(l.map(async (a) => (!hidden(a.quiz_id) && (await getDoc(K.quiz(a.quiz_id))) ? a : null)))).filter(Boolean); l = await Promise.all(l.map(expire)); if (qs.get('status')) l = l.filter((a) => a.status === qs.get('status'));
    return Promise.all(l.sort((a, c) => c.updated - a.updated).slice(0, 100).map(attRow)); };
    return J(qs.get('quiz_id') ? await make() : await shownFast(path + '?' + qs.toString(), firstRead('attempt'), make, (x) => x && !hidden(x.quiz_id))); }      // (a quiz's own attempts - its «continue» buttons - always from the store)      // (each list as a screen asks it - the home page: the attempts in progress; see shownFast)
  if ((m = path.match(/^\/api\/attempts\/(\w+)(\/\w+)?$/))) {
    let a = await getDoc(K.att(m[1])); if (!a) return ER(404, 'not_found', 'المحاولة غير موجودة.'); a = await expire(a); const act = m[2];
    if (!act && method === 'GET') return J(await attState(await grow(a))); if (!act && method === 'DELETE') { await delDoc(K.att(a.id)); return J({ ok: true }); }
    if (act === '/answer') { if (a.status === 'submitted') return ER(409, a.mode === 'exam' && a.timer ? 'time_up' : 'already_submitted', 'المحاولة مسلَّمة ولا يمكن تعديلها.');
      const q = await getDoc(K.quiz(a.quiz_id)); const x = q.questions.find((z) => z.id === b.question_id); if (!x) return ER(404, 'not_found', 'السؤال ليس ضمن المحاولة.'); const ans = (a.answers[x.id] ||= {}); const r = { saved: true, saved_at: nowS() };
      if (b.option_id != null || b.clear) { if (a.mode === 'practice' && ans.revealed) return ER(409, 'locked', 'تم عرض التفسير لهذا السؤال؛ لا يمكن تغيير الإجابة في وضع التدريب.');
        const sel = b.clear ? null : b.option_id; if (sel && !x.options.some((o) => o.id === sel)) return ER(422, 'bad_option', 'الخيار لا ينتمي لهذا السؤال.'); ans.sel = sel; if (sel) delete ans.skip;
        if (a.mode === 'practice' && sel) { ans.revealed = true; Object.assign(r, { is_correct: sel === x.correct_option_id, correct_option_id: x.correct_option_id, explanation: x.explanation, evidence: x.evidence, source_pages: x.source_pages }); } }
      if (b.flagged != null) ans.flag = b.flagged; if (b.skipped != null && !ans.sel) ans.skip = !!b.skipped; a.updated = nowS(); await putDoc(K.att(a.id), a); return J(r); }
    if (act === '/correction' && method === 'POST') {      // the ARABIC CORRECTION of a wrong (or blank) answer: made on demand by the AI, checked, kept with the attempt
      const q = await getDoc(K.quiz(a.quiz_id)); const x = q && q.questions.find((z) => z.id === b.question_id); if (!x) return ER(404, 'not_found', 'السؤال ليس ضمن المحاولة.');
      const ans = a.answers[x.id] || {}; if (!(a.status === 'submitted' || (a.mode === 'practice' && ans.revealed))) return ER(409, 'not_revealed', 'لم يُعرض تفسير هذا السؤال بعد.');
      if (ans.sel && ans.sel === x.correct_option_id) return J({ available: false, reason: 'not_wrong' });
      if (ans.fix && ans.fix.opt === (ans.sel || null) && ans.fix.v === 2) return J({ available: true, ar: ans.fix.ar, cached: true });
      if (!pl.aiAvailable) return J({ available: false, reason: 'no_ai' });
      const ctx = await qCtx(x, ans);      // (also for a lecture in Arabic: the correction diagnoses the slip, it does not only translate)
      let ar; try { ar = await E.makeCorrection(llm, ctx); } catch (e) { return J({ available: true, ar: null, reason: 'failed' }); }
      if (!ar) return J({ available: true, ar: null, reason: 'rejected' });
      await serial(a.id, async () => { const cur = await getDoc(K.att(a.id)); if (!cur) return; (cur.answers[x.id] ||= {}).fix = { ar, opt: ans.sel || null, v: 2 }; await putDoc(K.att(a.id), cur); });      // re-read, then write: several corrections of one attempt arrive together
      return J({ available: true, ar, cached: false }); }
    // THE TUTOR AFTER ANY QUESTION (right or wrong, once its answer is shown): the student asks about it and is answered from the pages of their own lecture; or asks
    // for a SIMILAR QUESTION on the same idea, answered on the spot. Both on demand, checked by the engine; nothing is kept but what the page shows.
    if ((act === '/tutor' || act === '/similar') && method === 'POST') {
      const q = await getDoc(K.quiz(a.quiz_id)); const x = q && q.questions.find((z) => z.id === b.question_id); if (!x) return ER(404, 'not_found', 'السؤال ليس ضمن المحاولة.');
      const ans = a.answers[x.id] || {}; if (!(a.status === 'submitted' || (a.mode === 'practice' && ans.revealed))) return ER(409, 'not_revealed', 'أجب عن السؤال أولًا.');
      if (!pl.aiAvailable || !llm) return J({ available: false, reason: 'no_ai' });
      const ctx = await qCtx(x, ans);
      try {
        if (act === '/similar') { const sq = await E.makeSimilar(llm, ctx); return J(sq ? { available: true, question: sq } : { available: true, question: null, reason: 'rejected' }); }
        const ask = String(b.ask || '').trim(); if (!ask) return ER(422, 'empty', 'اكتب سؤالك.');
        const ar = await E.makeTutorReply(llm, ctx, ask, Array.isArray(b.history) ? b.history : []); return J(ar ? { available: true, ar } : { available: true, ar: null, reason: 'rejected' });
      } catch (e) { return J({ available: true, ar: null, question: null, reason: 'failed', code: (e && e.code) || null }); }
    }
    if (act === '/position') { if (a.status === 'submitted') return J({ saved: false, status: 'submitted' }); a.idx = Math.min(b.index, a.order.length - 1); a.elapsed = Math.max(a.elapsed, b.elapsed_seconds); a.updated = nowS(); await putDoc(K.att(a.id), a); return J({ saved: true, saved_at: nowS() }); }
    if (act === '/submit') { if (a.status !== 'submitted') {
      a = await grow(a); a.status = 'submitted'; a.submittedAt = nowS(); a.updated = nowS(); if (a.live) a.live = false; await putDoc(K.att(a.id), a); } return J(await attState(a)); }
  }

  // cards
  const titled = (list) => list.map((c) => ({ ...c, document_title: (cache.get(K.doc(c.document_id)) || {}).title }));
  const cards = async () => { const [, list] = await Promise.all([listKind('doc'), listKind('card')]); return titled(list); };      // (the files - for their titles - and the cards side by side: the home page waited for the two one after the other, measured)
  const cardsRaw = async () => titled(await listKind('card'));
  if (path === '/api/cards/stats') { const cs = await cards(); const by = {}; cs.forEach((c) => { const o = (by[c.document_id] ||= { id: c.document_id, title: c.document_title, total: 0, known: 0, review: 0, new: 0, due: 0 }); o.total++; o[c.state]++; if (!c.due_at || c.due_at <= nowS()) o.due++; }); return J(Object.values(by)); }
  if (path === '/api/cards' && method === 'GET') { let cs = await cards(); /* (cards() lists the files with the cards) */ if (qs.get('document_id')) cs = cs.filter((c) => c.document_id === qs.get('document_id')); if (qs.get('state')) cs = cs.filter((c) => c.state === qs.get('state')); if (qs.get('due')) cs = cs.filter((c) => !c.due_at || c.due_at <= nowS());
    return J(cs.sort((a, c) => (a.due_at || 0) - (c.due_at || 0) || a.source_page - c.source_page)); }
  if ((m = path.match(/^\/api\/cards\/(\w+)\/state$/))) { const c = await getDoc(K.card(m[1])); if (!c) return ER(404, 'not_found', 'البطاقة غير موجودة.'); const prev = c.interval_days || 0;
    if (b.state === 'known') { c.interval_days = prev < 1 ? 1 : Math.min(180, Math.round(prev * 22) / 10); c.due_at = nowS() + c.interval_days * 86400; c.times_known++; } else if (b.state === 'review') { c.interval_days = 0; c.due_at = nowS() + 600; c.times_review++; } else { c.interval_days = 0; c.due_at = null; }
    c.state = b.state; c.last_reviewed_at = nowS(); await putDoc(K.card(c.id), c); return J({ saved: true, state: c.state, interval_days: c.interval_days, due_at: c.due_at, saved_at: nowS() }); }
  if ((m = path.match(/^\/api\/cards\/(\w+)$/)) && method === 'DELETE') { await delDoc(K.card(m[1])); return J({ ok: true }); }
  // the development track: the owner's only (it asks the viewer's own Claude for many rounds)
  if (path === '/api/dev' || path.startsWith('/api/dev/')) { if (!devAllowed(pl)) return ER(403, 'forbidden', 'مسار التطوير لصاحب هذه النسخة فقط.');
    try { if (path === '/api/dev' && method === 'GET') return J(await devStatus());
      if (path === '/api/dev/step' && method === 'POST') { const r = await devStep(b.lecture); return J({ ...r, status: await devStatus() }); }
      // «حدّث للجميع»: what the owner's quizzes taught the forms goes to every student's next quiz (the artifact's shared store; no new page version needed)
      if (path === '/api/dev/publish' && method === 'POST') { if (!H.sharedForms) return ER(501, 'unavailable', 'المشاركة غير متاحة في هذه النسخة.'); const own = await ownProfile();
        if (!own || !own.quizzes) return ER(409, 'nothing_learned', 'لم تتعلّم الصيغ شيئًا بعد: أنشئ كويزًا أو أكثر أولًا.');
        const m = E.mergeProfiles(bakedProfile(), own); await H.sharedForms.set({ kind: 'fshared', v: 2, cells: m.cells, quizzes: own.quizzes, updated_at: nowS() }); return J({ ok: true, status: await devStatus() }); } }
    catch (e) { return ER(e && e.code === 'quota' ? 429 : 502, (e && e.code) || 'dev_failed', (e && e.message) || String(e)); }
    return ER(404, 'not_found', 'غير متاح.'); }
  if (path.startsWith('/api/admin')) return ER(403, 'forbidden', 'الإدارة غير متاحة في هذه النسخة.');
  return ER(404, 'not_found', 'غير متاح.');
}
window.fetch = (url, init = {}) => { const u = new URL(typeof url === 'string' ? url : url.url, location.href); const i = u.pathname.indexOf('/api/'); if (i < 0) return realFetch(url, init);
  return handle((init.method || 'GET').toUpperCase(), u.pathname.slice(i), u.searchParams, init).catch((e) => (e && e.code === 'storage_full' ? ER(507, 'storage_full', STORAGE_FULL) : storageLost(e) ? ER(503, 'storage_unavailable', STORAGE_LOST) : ER(500, 'client_error', (e && e.message) || String(e)))); };

async function exportData(pl) {
  const out = { exported_at: nowS(), user: pl.user, documents: [], quizzes: await listKind('quiz'), attempts: await listKind('attempt'), flashcards: await listKind('card') };
  for (const d of await listKind('doc')) { const texts = await getMany(d.pages.map((p) => K.page(d.id, p.page_no))); out.documents.push({ ...docSummary(d), pages: d.pages.map((p) => ({ page_no: p.page_no, status: p.status, text: (texts[K.page(d.id, p.page_no)] || {}).text || '' })) }); }
  return out;
}
const toast = (msg) => { const t = document.createElement('div'); t.className = 'toast bad'; t.textContent = msg; (document.getElementById('toasts') || document.body).append(t); setTimeout(() => t.remove(), 3500); };
document.addEventListener('click', async (e) => {
  const a = e.target.closest && e.target.closest('a[href*="/pdf"], a[href*="/api/auth/export"]'); if (!a) return; e.preventDefault();
  const href = a.getAttribute('href') || '';
  if (href.includes('/api/auth/export')) {
    const blob = new Blob([JSON.stringify(await exportData(await platform()))], { type: 'application/json' }); const url = URL.createObjectURL(blob);
    const dl = document.createElement('a'); dl.href = url; dl.download = 'quizzy-export.json'; document.body.append(dl); dl.click(); dl.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000); return;
  }
  const m = href.match(/\/api\/quizzes\/(\w+)\/pdf/);
  if (H.printPdf && m) { location.hash = `#/print/${m[1]}?key=${/answer_key=false/.test(href) ? 0 : 1}`; return; }
  toast(H.pdfMessage || 'تنزيل PDF غير متاح في هذه النسخة.');
}, true);
const setBanner = (p, n = 0) => { const b = document.getElementById('ce-banner'); if (!b) { if (n < 60) setTimeout(() => setBanner(p, n + 1), 50); return; } const t = H.bannerText ? H.bannerText(p) : ''; b.textContent = t; b.style.display = t ? '' : 'none'; };
platform().then((p) => setBanner(p));
window.QZ_API = { handle, platform, resetCache: () => forgetAll(), exportData, slidePart, slideUnseen, _sections: lectureSections, _coverage:coverageFor, _annotate:annotateSections, _checkpoint:checkpointer, _source: loadSource, _affilLine: affilLine, _simgClose: async () => { (await simg()).close(); },      /* (tests: the browser closing the pictures' connection, as Safari does while the iPad sleeps) */ _preRead: preRead, _readForAI: readForAI, _deleting: () => [...DELETING, ...GONE] };
})();
