// node claude-edition/test/run_automore.js <dist> <pdf> — THE COUNT ASKED IS THE COUNT GIVEN (a student: «I set a number of questions and it gives me fewer - I don't
// want that»). A run that ends short for any reason but the quota (here: the time ceiling, made tiny) goes on by itself, once, from where it stopped, before the quiz is
// shown ready: the questions it already wrote are kept as they are, only the missing ones are written. The quota still waits for «أكمل الأسئلة الناقصة» (run_quota.js).
const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path'); const assert = require('assert');
const [dist, pdf] = process.argv.slice(2); const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2' };
const srv = http.createServer((q, r) => { let f = path.join(dist, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': mime[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });
(async () => {
  srv.listen(8797); const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1280, height: 900 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript({ path: path.join(__dirname, 'shim.js') });
  await p.addInitScript('if (!sessionStorage.getItem("cleared")) { localStorage.clear(); sessionStorage.setItem("cleared", "1"); } window.QZ_CONFIG = { quizHardMs: +(sessionStorage.getItem("hardMs") || 600000) };');
  await p.goto('http://localhost:8797/?lat=1000#/files'); await p.setInputFiles('#file', pdf); await p.waitForSelector('table', { timeout: 30000 });
  await p.waitForFunction(() => !/قيد القراءة/.test(document.body.textContent), null, { timeout: 60000 });
  await p.click('tbody tr a.fquiz'); await p.waitForSelector('#create-quiz');
  // the ceiling is set only now (the reading and the analysis are not cut): the first run writes a part of the quiz in it
  await p.evaluate(() => sessionStorage.setItem('hardMs', '2700')); await p.reload(); await p.waitForSelector('#create-quiz');
  await p.click('.chips button:text-is("10")'); const t0 = Date.now(); await p.click('#create-quiz');
  const id = await p.evaluate(async () => { for (let k = 0; k < 300; k++) { const l = await (await fetch('/api/quizzes')).json(); if (l.length) return l[0].id; await new Promise((r) => setTimeout(r, 100)); } throw new Error('no quiz: ' + location.hash + ' ' + document.body.innerText.slice(100, 1500)); });
  // (the ceiling: a slot written and checked once fits in it, a slot written twice does not - the first run ends short; once the quiz goes on by itself the ceiling is
  // widened again, so that a busy machine does not cut the second run as well)
  // (watched from the page: the quiz is never «ready» with fewer than asked while it goes on)
  const seen = await p.evaluate(async (i) => { const out = []; for (let k = 0; k < 600; k++) { const q = await (await fetch('/api/quizzes/' + i)).json();
      const n = (await (await fetch('/api/quizzes/' + i + '/questions')).json()).length; out.push([q.status, n]); if (q.status === 'generating' && n > 0 && q.report) window.QZ_CONFIG.quizHardMs = 600000; /* (a report while still generating: the first run is over - its questions show live while it is written) */ if (!['generating', 'planned', 'analyzing'].includes(q.status)) break; await new Promise((r) => setTimeout(r, 150)); } return out; }, id);
  const last = seen[seen.length - 1];
  await p.waitForSelector('h2:has-text("جاهز للحل")', { timeout: 30000 }); const ms = Date.now() - t0;
  const rep = await p.evaluate(async (i) => { const q = await (await fetch('/api/quizzes/' + i)).json(); return { status: q.status, report: q.report, auto: q.auto_more }; }, id);
  const short = await p.locator('#shortfall-note, #complete-quiz').count();
  await p.close(); await b.close(); srv.close();
  assert.deepStrictEqual(errs, []);
  assert.strictEqual(last[0], 'ready', 'ready in the end: ' + JSON.stringify(last));
  const first = rep.report.stats.resumed_with;      // (the second run went on from the first one's checkpoint)
  assert(first > 0 && first < 10, 'the first run ended short (the ceiling cut it) and the quiz went on by itself: ' + JSON.stringify(rep.report.stats).slice(0, 400));
  assert(!seen.some(([s, n]) => s === 'ready' && n < 10), 'never shown ready with fewer than asked: ' + JSON.stringify(seen));
  assert.strictEqual(last[1], 10, 'the count asked: ' + last[1]);
  assert.strictEqual(short, 0, 'no «fewer than asked» note and no «complete» button');
  console.log(`count kept: the first run stopped at ${first}/10 (time ceiling), went on by itself, ready with 10/10 in ${(ms / 1000).toFixed(1)} s`);
})().catch((e) => { console.error(e); process.exit(1); });
