// node claude-edition/test/speed_bench.js <dist> <pdf> [count=30] [limit=0] [thinkMs=800]
// BENCHMARK of the Claude path (the viewer's own Claude through claude.ai `sample`), in Chromium with the local shim. Every model call is given a
// realistic latency, scaled 1/10 (1 s of a real call = 100 ms here): a fixed part + a part per item the model writes (questions written, questions
// checked, objectives found). `limit` > 0 simulates a service that refuses more than `limit` calls at once (rate_limited).
// QZ_BASE / QZ_PER (JSON, per item in 1/10 ms) set other latencies, e.g. closer to a real account's measured answer times.
// QZ_SERVED=n: the account ANSWERS only n requests at once, the others wait their turn in its line (a real account: 2, measured on three real quizzes; see
// GEN_LANES in host.js). Without it every request sent is answered at once.
// The student spends `thinkMs` on the new-quiz page (choosing pages and count) before pressing create.
// With QZ_ASSERT=1 it also checks «read ahead»: the lecture was analysed while the student chose, so no analysis request starts after the click, and none twice.
// Two criteria are printed: TIME (create -> ready) and QUESTIONS (delivered / requested, written by the AI vs filled locally, every quote found
// in its page, no repeated stem, every AI question blind-solved), plus the number of model calls.
const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path');
const [dist, pdf, count = '30', limit = '0', think = '800'] = process.argv.slice(2);
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2' };
const srv = http.createServer((q, r) => { let f = path.join(dist, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'Content-Type': mime[path.extname(f)] || 'application/octet-stream' }); r.end(d); } }); });
// A REAL ACCOUNT, as measured on 11 real quizzes (1,074 requests): it answers two at once, a writing request costs 8.4 s + ~1 s a question, a blind check 1 s + 0.8 s,
// an explanation check 3.5 s + 0.3 s, and its answer times spread about two-fold (QZ_JIT 0.35, QZ_SEED for the same spread in two runs):
//   QZ_SERVED=2 QZ_SERVED_KNOWN=2 QZ_BASEK='{"generate":840,"verify":100,"explain":345,"analyze":400,"reading":390,"profile":460,"other":400}'
//   QZ_PER='{"generate":100,"verify":80,"explain":28,"analyze":20,"reading":18}' QZ_REJV=0.3 QZ_REJE=0.1 QZ_REJW=0.12 QZ_JIT=0.35 QZ_SEED=101
// with a lecture the shim can write a whole quiz from (dense_deck.pdf of make_dense_deck.py). QZ_REJW: the share the blind solver calls one option absurd (repaired).
// QZ_BASEK (JSON, 1/10 ms): a fixed part per kind of request (a real account's writing request has a much larger one than its checks), over QZ_BASE.
// QZ_REJV / QZ_REJE (0-1): the share of questions the blind solver / the explanation check sends back, decided by each question's own text (the same question is
// sent back in every run, whatever the order of the requests) - a real account's checks send back about a third / a tenth.
const LAT = `(() => { const ST = window.setTimeout.bind(window); const LIMIT = ${+limit}; const SERVED = ${+(process.env.QZ_SERVED || 0)}; let svBusy = 0; const svQ = []; const base = ${+(process.env.QZ_BASE || 250)}, per = Object.assign({ generate: 300, verify: 60, explain: 50, analyze: 90, profile: 0, reading: 20, other: 0, xslide: 0, xbatch: 0 }, ${process.env.QZ_PER || '{}'});
  let seed = ${+(process.env.QZ_SEED || 0)}; const JIT = ${+(process.env.QZ_JIT || 0)}; const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const baseK = ${process.env.QZ_BASEK || '{}'}, REJV = ${+(process.env.QZ_REJV || 0)}, REJE = ${+(process.env.QZ_REJE || 0)}, REJW = ${+(process.env.QZ_REJW || 0)};
  const H = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; };
  const between = (t, a, z) => { const i = t.indexOf(a); if (i < 0) return '[]'; const j = t.indexOf(z, i + a.length); return t.slice(i + a.length, j < 0 ? undefined : j); };
  const reject = (k, input, r) => { try {
    if (k === 'verify' && REJV) { const qs = JSON.parse(between(input, '\\nQUESTIONS:\\n', '\\nReturn JSON')); const st = new Map(qs.map((q) => [q.id, q.stem])); (r.results || []).forEach((x) => { if (H('v|' + st.get(x.id)) < REJV) { x.chosen_index = null; x.answerable_from_source = false; x.sufficient_data = false; x.severity = 'decisive'; x.flaws = ['bench: not answerable from the source']; } else if (REJW && H('w|' + st.get(x.id)) < REJW) { const ci = Number.isInteger(x.chosen_index) ? x.chosen_index : 0; x.weak_options = [{ index: (ci + 1) % 4, why: 'absurd' }]; x.severity = 'decisive'; x.flaws = ['bench: one option is absurd']; } }); }
    if (k === 'explain' && REJE) { const its = JSON.parse(between(input, '\\nITEMS:\\n', '\\nReturn JSON')); const st = new Map(its.map((q) => [q.id, q.stem || JSON.stringify(q)])); (r.results || []).forEach((x) => { if (H('e|' + st.get(x.id)) < REJE) { x.explanation_supported = false; x.contradicts_source = true; x.notes = 'bench: not supported'; } }); }
  } catch (_) { /* a prompt of another shape: as answered */ } };
  const kind = (s) => s.includes('explains a lecture SLIDE') ? 'xslide' : s.includes('You explain SEVERAL slides') ? 'xbatch' : s.includes('You analyse lecture material') ? 'analyze' : s.includes('You profile lecture material') ? 'profile' : s.includes('Write one question per slot') ? 'generate' : s.includes('strict, independent exam reviewer') ? 'verify' : s.includes('check whether each explanation') ? 'explain' : s.includes('Classify only the supplied uncertain lecture fragments') ? 'reading' : 'other';
  const size = (k, r) => k === 'generate' ? (r.questions || []).length : k === 'verify' || k === 'explain' ? (r.results || []).length : k === 'analyze' ? (r.objectives || []).length : k === 'profile' ? 15 : k === 'reading' ? (r.decisions || []).length : 1;
  window.__bench = { calls: {}, work: {}, inflight: 0, max: 0, refused: 0, log: [] };
  const wrap = () => { const c = window.claude; if (!c || c.__wrapped) return; const use = c.use.bind(c); c.__wrapped = true;
    c.use = async (n) => { const s = await use(n); if (n !== 'sample' || !s || s.__w) return s; const j = s.json.bind(s);
      s.json = async (input, o) => { const B = window.__bench, k = kind(input);
        if (LIMIT && B.inflight >= LIMIT) { B.refused++; await new Promise((r) => ST(r, 30)); const e = new Error('rate limited'); e.code = 'rate_limited'; throw e; }
        B.inflight++; B.max = Math.max(B.max, B.inflight); B.calls[k] = (B.calls[k] || 0) + 1;
        const t0 = performance.now(); try { const r = await j(input, o); reject(k, input, r); const d = ((baseK[k] != null ? baseK[k] : base) + per[k] * size(k, r)) * (JIT ? Math.exp(JIT * (rnd() + rnd() + rnd() - 1.5) * 2) : 1); B.work[k] = (B.work[k] || 0) + d; if (SERVED && svBusy >= SERVED) await new Promise((res) => svQ.push(res)); svBusy++; try { await new Promise((res) => ST(res, d)); } finally { svBusy--; const nx = svQ.shift(); if (nx) nx(); } B.log.push([Math.round(t0), Math.round(performance.now()), k, size(k, r)]); return r; } finally { B.inflight--; } };
      s.__w = true; return s; }; };
  const t = setInterval(() => { if (window.claude) { wrap(); clearInterval(t); } }, 1); })();`;
(async () => {
  const PORT = +(process.env.QZ_PORT || 8793); srv.listen(PORT); const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 900 } }); const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  if (process.env.QZ_LANES) await p.addInitScript({ content: `localStorage.setItem('qz_claude_lanes_v3', '${process.env.QZ_LANES}')` });
  if (process.env.QZ_SERVED_KNOWN) await p.addInitScript({ content: `localStorage.setItem('qz_claude_served_v1', '${process.env.QZ_SERVED_KNOWN}')` });      // a device that already learnt how many the account answers at once      // a second quiz on an account whose limit was learned
  await p.addInitScript({ path: path.join(__dirname, 'shim.js') }); await p.addInitScript({ content: LAT }); if (process.env.QZ_REASONS) await p.addInitScript({ content: 'window.__reasons = 1;' });
  // the shim sleeps (backs off) a long time on rate_limited in the host: scale that down too
  await p.addInitScript({ content: 'const __st = window.setTimeout; window.setTimeout = (f, ms, ...a) => __st(f, ms >= 1500 ? ms / 10 : ms, ...a);' });
  await p.addInitScript({ content: 'const __si = window.setInterval; window.setInterval = (f, ms, ...a) => __si(f, ms >= 1000 ? ms / 10 : ms, ...a);' });      // (the page's once-a-second ticks too: the bar moves as often as it would for real)
  // the page's clock runs 10x too (1 ms here = 10 ms of a real run), so time limits inside the app act as they would for real
  await p.addInitScript({ content: 'const __dn = Date.now.bind(Date), __d0 = __dn(); Date.now = () => __d0 + (__dn() - __d0) * 10;' });
  // QZ_QUERY: a shim mode, e.g. ?refusehalf
  await p.goto(`http://localhost:${PORT}/` + (process.env.QZ_QUERY || '') + '#/files'); await p.setInputFiles('#file', pdf); await p.waitForSelector('table', { timeout: 60000 }); await p.waitForFunction(() => !/قيد القراءة/.test(document.body.textContent), null, { timeout: 60000 });
  // QZ_XPREP=1: the student opened the lecture's explanation first (its whole lecture is then prepared in the background, and goes on after they leave the page)
  if (process.env.QZ_XPREP) { await p.click('tbody tr a.fexplain'); await p.waitForSelector('.xidea', { timeout: 120000 }); await p.waitForTimeout(+(process.env.QZ_XPREP_MS || 300)); await p.evaluate(() => { location.hash = '#/files'; }); await p.waitForSelector('tbody tr a.fquiz'); }
  await p.click('tbody tr a.fquiz'); await p.waitForSelector('#create-quiz');
  await p.click(`.chips button:text-is("${count}")`); await p.waitForTimeout(+think);
  const clickAt = await p.evaluate(() => { window.__prog = []; const c0 = performance.now();      // THE PROGRESS BAR as the student sees it: its value every 0.3 s here (3 s of a real run)
    const tick = setInterval(async () => { const id = (location.hash.match(/^#\/quiz\/(\w+)/) || [])[1]; if (!id) return; try { const q = await (await fetch('/api/quizzes/' + id)).json(); const pg = q.progress || {}; window.__prog.push([Math.round((performance.now() - c0) / 100), pg.pct, pg.stage, q.status]); if (q.status === 'ready' || q.status === 'failed') clearInterval(tick); } catch (_) { /* next tick */ } }, 300);
    return c0; }); const t0 = Date.now(); await p.click('#create-quiz'); await p.waitForSelector('h2:has-text("جاهز للحل")', { timeout: +(process.env.QZ_WAIT || 600000) }).catch(async (e) => { console.log('STUCK at ' + Math.round((Date.now() - t0) / 100) + ' s real: ' + (await p.evaluate(() => document.querySelector('#main').innerText.replace(/\s+/g, ' ').slice(0, 600)))); console.log('calls ' + JSON.stringify(await p.evaluate(() => window.__bench && window.__bench.calls))); throw e; }); const ms = Date.now() - t0;
  const r = await p.evaluate(async () => {
    const id = location.hash.split('/')[2]; const q = await (await fetch('/api/quizzes/' + id)).json(); const qs = await (await fetch('/api/quizzes/' + id + '/questions')).json();
    const list = Array.isArray(qs) ? qs : qs.questions || []; const docs = await (await fetch('/api/documents')).json(); const d = await (await fetch('/api/documents/' + docs[0].id)).json();
    const text = {}; for (const pg of d.pages || []) { const full = await (await fetch('/api/documents/' + d.id + '/pages/' + pg.page_no)).json(); text[pg.page_no] = String(full.text || '').replace(/\s+/g, ' ').toLowerCase(); }
    const quoted = list.filter((x) => (x.evidence || []).length && x.evidence.every((e) => (text[e.page_no || e.page] || '').includes(String(e.quote || '').replace(/\s+/g, ' ').toLowerCase().slice(0, 60)))).length;
    const stems = new Set(list.map((x) => x.stem.toLowerCase())).size; const ai = list.filter((x) => x.prompt_version !== 'rules-1.0' && !(x.validation && x.validation.verified && x.validation.verified.blind_solver === false)).length;
    return { requested: q.report.requested, delivered: list.length, by_ai: ai, filled_locally: (q.report.stats || {}).local_filled || 0, quote_in_page: quoted, unique_stems: stems,
      owner_reading: (q.report.stats || {}).owner_reading || null, rejected_by_checks: ['rejected_validation', 'rejected_verifier', 'rejected_duplicate', 'rejected_leak'].reduce((n, k) => n + ((q.report.stats || {})[k] || 0), 0), bench: window.__bench,
      coverage: (() => { const c = q.report.section_coverage || {}; return { sections_covered: c.covered, sections_missing: (c.missing || []).length }; })(), drafted: (q.report.stats || {}).drafted, by_type: q.report.by_type,
      options_ok: list.filter((x) => (x.options || []).length === 4 && new Set(x.options.map((o) => String(o.text || o).toLowerCase())).size === 4).length,
      // QZ_REASONS=1: why questions were refused (the first words of each reason, counted) and the report's stats
      ...(window.__reasons ? { reasons: (q.report.dropped || []).flatMap((d) => (d.reasons || []).map((x) => String(x).slice(0, 70))).reduce((m, x) => { m[x] = (m[x] || 0) + 1; return m; }, {}), stats: q.report.stats, stems: (q.report.dropped || []).slice(-10).map((d) => JSON.stringify(d).slice(0, 260)), uncovered: (q.report.coverage || q.report.section_coverage || {}).missing || q.report.uncovered_sections || null } : {}) };
  });
  const prog = await p.evaluate(() => window.__prog || []);      // [s after the click (real), pct, stage, status]
  const bar = (() => { const pts = prog.filter((x) => x[3] !== 'ready'); if (!pts.length) return null; const total = Math.round(ms / 100); let stall = 0, from = pts[0][0], last = pts[0][1], back = 0;
    for (const [t, v] of pts) { if (v !== last) { if (v < last) back++; stall = Math.max(stall, t - from); from = t; last = v; } } stall = Math.max(stall, total - from);
    const at = (f) => { const t = total * f; const x = pts.filter((y) => y[0] <= t).pop(); return x ? x[1] : 0; };
    const firstGen = pts.find((x) => x[2] !== 'queued' && x[2] !== 'reading_source' && x[2] !== 'analyzing_lecture'); const moved = firstGen ? pts.find((x) => x[0] > firstGen[0] && x[1] > firstGen[1]) : null;
    return { longest_still_s: stall, went_back: back, first_move_in_writing_s: moved && firstGen ? moved[0] - firstGen[0] : null, at_25: at(0.25), at_50: at(0.5), at_75: at(0.75), values: pts.map((x) => x[1]).join(',') }; })();
  const xp = r.bench.log.filter((x) => x[2] === 'xslide' || x[2] === 'xbatch'); const xpDuring = xp.filter((x) => x[0] > clickAt && x[0] < clickAt + ms).length;      // explanation requests sent while the quiz was being made
  if (process.env.QZ_XPREP_AFTER) await p.waitForTimeout(+process.env.QZ_XPREP_AFTER);      // (then: the explanations prepared in the background, once the quiz is ready)
  const xpDone = await p.evaluate(async () => { try { const docs = await (await fetch('/api/documents')).json(); const x = await (await fetch('/api/explain/' + docs[0].id)).json(); return { ready: (x.ready || []).length, slides: (x.slides || []).length }; } catch (_) { return null; } });
  console.log(JSON.stringify({ time_ms: ms, real_time_s_est: Math.round(ms / 100), bar, explanations: process.env.QZ_XPREP ? { requests: xp.length, during_quiz: xpDuring, ready_at_end: xpDone } : undefined, questions: { ...r, bench: undefined }, calls: r.bench.calls, work_s: Object.fromEntries(Object.entries(r.bench.work).map(([k, v]) => [k, Math.round(v / 100)])), max_in_flight: r.bench.max, refused: r.bench.refused, errors: errs.slice(0, 3) }));
  // QZ_BAR=1: the progress bar as the student sees it - never back, moving within 10 s of the writing's start, never still for more than 40 s (it was 0% for the
  // first 27-48 s of the writing, after reading 30% during the analysis)
  if (process.env.QZ_BAR) { if (!bar || bar.went_back || bar.first_move_in_writing_s == null || bar.first_move_in_writing_s > 10 || bar.longest_still_s > 40) { console.error('FAIL progress bar: ' + JSON.stringify(bar)); process.exit(1); }
    console.log(`progress bar ok: moving ${bar.first_move_in_writing_s} s after the writing began, never back, still at most ${bar.longest_still_s} s; at a quarter / half / three quarters of the time: ${bar.at_25}% / ${bar.at_50}% / ${bar.at_75}%`); }
  // QZ_READY_MAX_S: the quiz page shows it ready within that many seconds of a real run (with QZ_XPREP: the explanations prepared in the background go after it)
  if (process.env.QZ_READY_MAX_S) { const full = Math.round(ms / 100); if (full > +process.env.QZ_READY_MAX_S || r.delivered < +count) { console.error(`too slow: ready at ${full} s (limit ${process.env.QZ_READY_MAX_S} s), ${r.delivered}/${count}`); process.exit(1); }
    console.log(`ready within the limit: ${full} s (limit ${process.env.QZ_READY_MAX_S} s), ${r.delivered}/${count} questions`); }
  // QZ_MAX_S: the quiz must be ready within that many seconds of a real run (the model's own answer times; the page's work is scaled with them, so this is a safe upper bound)
  if (process.env.QZ_MAX_S) { const last = Math.max(...r.bench.log.map((x) => x[1])) - clickAt; const s = Math.round(last / 100); const full = Math.round(ms / 100);
    if (s > +process.env.QZ_MAX_S || r.delivered < +count) { console.error(`too slow or short: AI done at ${s} s (page ready at ${full} s), ${r.delivered}/${count} questions, limit ${process.env.QZ_MAX_S} s`); process.exit(1); }
    console.log(`within the limit: the questions were written and checked ${s} s after the click (limit ${process.env.QZ_MAX_S} s), ${r.delivered}/${count} questions`); }
  if (process.env.QZ_ASSERT) { const an = r.bench.log.filter((x) => x[2] === 'analyze'); const late = an.filter((x) => x[0] > clickAt);
    if (!an.length || late.length) { console.error('FAIL read-ahead: ' + an.length + ' analysis requests, ' + late.length + ' after the click'); process.exit(1); }
    if (r.delivered !== r.requested || r.quote_in_page !== r.delivered || r.unique_stems !== r.delivered) { console.error('FAIL questions: ' + JSON.stringify(r)); process.exit(1); } console.log('read-ahead ok: ' + an.length + ' analysis request(s), all before the click; questions sound'); }
  if (process.env.QZ_TIMELINE) for (const [a, z, k, n] of r.bench.log.sort((x, y) => x[0] - y[0])) console.log(`  ${String(Math.round(a - clickAt)).padStart(6)} → ${String(Math.round(z - clickAt)).padStart(6)}  ${k} ×${n}`);
  await b.close(); srv.close();
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
