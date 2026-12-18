// node claude-edition/test/run_numbered.js <dist> <numbered.pptx> - a deck whose lists use PowerPoint's own Numbering (make_numbered_pptx.py). The numbers are drawn by
// PowerPoint, not typed, and the reading lost them: a lecturer's question had no «A.» … «D.» (no question of the lecturer found), a procedure's steps lost their order.
//  1) the numbers are written as the slide shows them: «A. Turbidity», «1. Rinse …», a plain bullet under step 2 not counted, «• a) Site name», «أ- غسل …»
//  2) the lecturer's question of the deck is found with its key (on the answer slide)
const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path'); const assert = require('assert');
const [dist, deck] = process.argv.slice(2); const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2' };
const srv = http.createServer((q, r) => { let f = path.join(dist, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'Content-Type': mime[path.extname(f)] || 'application/octet-stream' }); r.end(d); } }); });
(async () => {
  srv.listen(8803); const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 900 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript({ path: path.join(__dirname, 'shim.js') }); await p.addInitScript('localStorage.clear();');
  await p.goto('http://localhost:8803/#/files'); await p.setInputFiles('#file', deck); await p.waitForSelector('tbody tr a.fquiz', { timeout: 30000 }); await p.waitForFunction(() => !/قيد القراءة/.test(document.body.textContent), null, { timeout: 30000 });
  const r = await p.evaluate(async () => { const d = (await (await fetch('/api/documents')).json())[0]; const pages = [];
    for (let n = 1; n <= d.page_count; n++) { const x = await (await fetch(`/api/documents/${d.id}/pages/${n}`)).json(); pages.push({ ref: 'd1p' + n, page_no: n, doc_id: d.id, text: x.text || '' }); }
    return { texts: pages.map((x) => x.text), lq: window.QZE.lectureQuestions(pages) }; });
  const L = (n) => r.texts[n - 1].split('\n');
  assert.deepStrictEqual(L(2).slice(-4), ['A. Turbidity', 'B. Hardness', 'C. Chlorine residual', 'D. Conductivity'], '1) the options keep their letters: ' + JSON.stringify(r.texts[1]));
  assert.deepStrictEqual(L(4).slice(1), ['1. Rinse the bottle with the sample water', '2. Fill the bottle to the shoulder', '• Leave a small air space', '3. Label the bottle with the site and time', '• a) Site name', '• b) Collection time', '4. Cool the sample to four degrees'], '1) the steps keep their numbers: ' + JSON.stringify(r.texts[3]));
  assert.deepStrictEqual(L(5).slice(1), ['أ- غسل القارورة بماء العينة', 'ب- ملء القارورة حتى الكتف', 'ت- تبريد العينة'], '1) an Arabic list keeps its letters: ' + JSON.stringify(r.texts[4]));
  assert(/^Water Testing\nTests show whether water is safe to drink/.test(r.texts[0]), '1) a slide without numbering is read as before: ' + JSON.stringify(r.texts[0]));
  console.log('1) numbering drawn by PowerPoint read as the slide shows it: «A. Turbidity», «1. Rinse …» (a plain bullet under a step not counted), «• a) Site name», «أ- غسل …»');
  assert.strictEqual(r.lq.length, 1, '2) the lecturer\'s question: ' + JSON.stringify(r.lq)); assert.strictEqual(r.lq[0].options[r.lq[0].correct_index], 'Chlorine residual'); assert.strictEqual(r.lq[0].a_page, 'd1p3');
  console.log('2) the lecturer\'s question of the deck found, its key «Chlorine residual» from the answer slide');
  await b.close(); srv.close(); assert.deepStrictEqual(errs, []); console.log('numbered ok');
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
