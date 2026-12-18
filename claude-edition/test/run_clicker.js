// node claude-edition/test/run_clicker.js <dist> <clicker.pdf> - a real lecture of bulleted lists with the lecturer's own questions in it (make_clicker_deck.py has
// the same shape, in its own words). Its reading put every slide heading out, the lists went with them (an item of seven words or more broke its list), and the quiz
// threw away 70 of its 180 drafts for quoting «a part that is not approved», never asked three of its slides, and asked the lecturer's «Clicker Question» slide
// twelve times without its answer (on the next slide). Here, with the same reading (?headsout):
//  1) the headings stay the slides' headings and every list is quotable (a bullet of nine words too); a heading alone is still never evidence;
//  2) the lecturer's questions are found with their key: on the next slide («Correct Answer: B. …») and on the same slide (five options: four kept, the key among them);
//  3) the quiz takes them as they are - the key from the answer slide, its reason as the explanation, both slides quoted - and asks nothing else of those slides only.
const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path'); const assert = require('assert');
const [dist, deck] = process.argv.slice(2); const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2' };
const srv = http.createServer((q, r) => { let f = path.join(dist, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'Content-Type': mime[path.extname(f)] || 'application/octet-stream' }); r.end(d); } }); });
(async () => {
  srv.listen(8800); const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 900 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript({ path: path.join(__dirname, 'shim.js') }); await p.addInitScript('localStorage.clear();');
  await p.goto('http://localhost:8800/?headsout#/files'); await p.setInputFiles('#file', deck); await p.waitForSelector('tbody tr a.fquiz', { timeout: 30000 }); await p.waitForFunction(() => !/قيد القراءة/.test(document.body.textContent), null, { timeout: 30000 });
  // 1) the reading: headings kept as headings, lists quotable
  const ev = await p.evaluate(async () => { const docs = await (await fetch('/api/documents')).json(); const d = docs[0]; const pages = [];
    for (let n = 1; n <= d.page_count; n++) { const x = await (await fetch(`/api/documents/${d.id}/pages/${n}`)).json(); pages.push({ ref: 'd1p' + n, page_no: n, doc_id: d.id, text: x.text || '' }); }
    const R = await window.QZ_API._readForAI({ pages, excluded: [] }); const page = (t) => (pages.find((x) => x.text.includes(t)) || {}).ref; const q = (ref, quote) => !R.check({ stem: 'Which statement is correct?', evidence: [{ page: ref, quote }] });
    return { stats: R.stats, kept: R.src.pages.map((x) => x.page_no), texts: pages.map((x) => x.text), lq: window.QZE.lectureQuestions(pages),
      nine: q(page('Recording the weather'), 'Recording the weather and water level at collection'), item: q(page('Turbidity'), 'Turbidity shows how cloudy the water sample is'),
      list: q(page('Coliform'), 'Coliform bacteria indicate contamination with sewage or manure'), heading: q(page('Coliform'), 'Biological Tests'),
      keepsHead: /Chemical Tests/.test((R.src.pages.find((x) => x.text.includes('Dissolved oxygen falls')) || {}).text || '') }; });
  assert(ev.stats.list_pages >= 5, 'every list of the lecture is a list: ' + JSON.stringify(ev.stats) + ' kept ' + ev.kept + ' ' + JSON.stringify(ev.texts)); assert(ev.nine && ev.item && ev.list, 'a bulleted line of seven to nine words can be quoted: ' + JSON.stringify(ev));
  assert(!ev.heading, 'a heading alone is never evidence'); assert(ev.keepsHead, 'the slide keeps its heading for the writer');
  for (const n of [3, 4, 5, 8, 10]) assert(ev.kept.includes(n), 'slide ' + n + ' (a list) is kept: ' + ev.kept);
  console.log(`1) reading (headings put out by the reader): ${ev.stats.list_pages} list slides, ${ev.kept.length} slides kept; a bullet of 9 words quotable, a heading alone not`);
  // 2) the lecturer's questions
  assert.strictEqual(ev.lq.length, 2, 'two questions of the lecturer: ' + JSON.stringify(ev.lq));
  const [a, k] = ev.lq; assert.strictEqual(a.options[a.correct_index], 'Dissolved oxygen'); assert.strictEqual(a.a_page, 'd1p7'); assert(/^The lecture's answer: Dissolved oxygen\. Dissolved oxygen changes quickly/.test(a.explanation), a.explanation);
  assert.strictEqual(k.options.length, 4); assert.strictEqual(k.options[k.correct_index], 'The water is unsafe to drink'); assert(!k.options.includes('The bottle was not rinsed'), 'the fifth option is left out, never the key');
  assert(!/Clicker|Knowledge Check/.test(a.stem + k.stem), 'the slide title is not part of the question');
  console.log('2) the lecturer\'s questions: «Clicker Question» with its answer on the next slide, «Knowledge Check» (5 options -> 4) with its answer on the same slide');
  // 3) the quiz
  await p.click('tbody tr a.fquiz'); await p.waitForSelector('#create-quiz'); await p.click('.chips button:text-is("10")'); await p.waitForTimeout(300); await p.click('#create-quiz');
  await p.waitForSelector('h2:has-text("جاهز للحل"), #retry', { timeout: 240000 });
  const r = await p.evaluate(async () => { const id = location.hash.split('/')[2]; const q = await (await fetch('/api/quizzes/' + id)).json(); const qs = await (await fetch('/api/quizzes/' + id + '/questions')).json();
    const owner = (q.report.dropped || []).filter((x) => (x.reasons || []).some((y) => /ليس من جزء معتمد/.test(y))).length;
    return { n: qs.length, stats: q.report.stats, owner, cov: q.report.section_coverage || null, lq: qs.filter((x) => x.from_lecture).map((x) => ({ stem: x.stem, key: (x.options.find((o) => o.id === x.correct_option_id) || {}).text, pages: x.source_pages, expl: x.explanation, n: x.options.length })),
      onlyQ: qs.filter((x) => !x.from_lecture && x.source_pages.length && x.source_pages.every((n) => [6, 7, 9].includes(n))).length }; });
  await b.close(); srv.close(); assert.deepStrictEqual(errs, []);
  assert.strictEqual(r.n, 10, 'the full count: ' + r.n + ' ' + JSON.stringify(r.stats)); assert.strictEqual(r.stats.lecture_questions, 2, JSON.stringify(r.stats));
  assert.strictEqual(r.lq.length, 2, 'both questions of the lecturer are in the quiz: ' + JSON.stringify(r.lq));
  const c0 = r.lq.find((x) => /within minutes/.test(x.stem)); assert(c0 && c0.key === 'Dissolved oxygen' && c0.n === 4, JSON.stringify(c0)); assert.deepStrictEqual(c0.pages, [6, 7], 'both slides quoted: question and answer');
  const k0 = r.lq.find((x) => /fourteen milligrams/.test(x.stem)); assert(k0 && k0.key === 'The water is unsafe to drink', JSON.stringify(k0));
  assert.strictEqual(r.onlyQ, 0, 'nothing else is asked of the lecturer\'s question slides only');
  console.log(`3) quiz of 10: ${r.n} delivered, the lecturer's 2 among them (keys from the lecture, both slides quoted); ${r.owner} draft(s) dropped for the evidence rule; ${r.stats.drafted} drafted`);
  console.log('lecture lists and the lecturer\'s own questions ok');
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
