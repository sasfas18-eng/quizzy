// node claude-edition/test/run_review.js <dist> <pdf> — THE OWNER'S DETAILED REPORT: on each quiz the owner (only) sees the run in full (time, requests, drafts,
// why each was refused, what was repaired) and a button that sends the quiz to Claude (comments.sendToClaude): the request names the quiz in the page's own store
// (data/users/me/quiz_<id>) and asks for a review, repairs and a publish to the owner's link only. A student sees none of it.
const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path'); const assert = require('assert');
const [dist, pdf] = process.argv.slice(2), testDir = __dirname; const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2' };
const srv = http.createServer((q, r) => { let f = path.join(dist, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': mime[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });
(async () => { srv.listen(8798); const b = await chromium.launch();
  for (const [who, query] of [['owner', '?badjsononce'], ['student', '?notowner']]) {      // (the owner's run: its first blind check comes back broken once - tried again)
    const p = await b.newPage({ viewport: { width: 1280, height: 900 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await p.addInitScript({ path: path.join(testDir, 'shim.js') }); await p.addInitScript('if (!sessionStorage.getItem("c")) { localStorage.clear(); sessionStorage.setItem("c", "1"); }');
    if (who === 'owner') await p.addInitScript(`window.__comments = []; const iv = setInterval(() => { const c = window.claude; if (!c || c.__cm) return; c.__cm = 1; clearInterval(iv); const use = c.use.bind(c);
      c.use = async (n) => n === 'comments' ? { canSendToClaude: async () => 'available', anchorFor: async () => ({ path: 'x', x: 0, y: 0 }), sendToClaude: async (t) => { window.__comments.push(t); return { threadId: 't1', commentId: 'c1' }; } } : use(n); }, 1);`);
    await p.goto('http://localhost:8798/' + query + '#/files'); await p.setInputFiles('#file', pdf); await p.waitForSelector('table', { timeout: 30000 });
    await p.waitForFunction(() => !/قيد القراءة/.test(document.body.textContent), null, { timeout: 60000 });
    await p.click('tbody tr a.fquiz'); await p.waitForSelector('#create-quiz'); await p.click('.chips button:text-is("10")'); await p.click('#create-quiz');
    await p.waitForSelector('h2:has-text("جاهز للحل")', { timeout: 90000 });
    const n = await p.locator('#owner-review').count();
    if (who === 'student') { assert.strictEqual(n, 0, 'a student sees no detailed report'); console.log('student: no detailed report, no send button'); }
    else { assert.strictEqual(n, 1, 'the owner has the detailed report'); await p.click('#owner-review > summary'); const txt = await p.textContent('#owner-review');
      assert(/المسودات/.test(txt) && /طلبات Claude/.test(txt), 'its rows'); await p.click('#send-review'); await p.waitForFunction(() => /أُرسل/.test(document.querySelector('#review-status').textContent), null, { timeout: 10000 });
      const sent = await p.evaluate(() => window.__comments); assert.strictEqual(sent.length, 1); const t = sent[0].text; assert(/data\/users\/me\/quiz_\w+/.test(t) && /الرابطين/.test(t) && Buffer.byteLength(t) < 4096, 'the request names the quiz in the store: ' + t);
      const q = await p.evaluate(async () => { const id = location.hash.split('/')[2]; return (await (await fetch('/api/quizzes/' + id)).json()).report; });
      // its diagnostics, in a document of their own: which code made it, every request (its wait, sizes, attempt), the account's state, the refused drafts in full
      const dg = await p.evaluate(async () => { const id = location.hash.split('/')[2]; for (let i = 0; i < 50; i++) { const o = JSON.parse(localStorage.getItem('qz_shim_db') || '{}'); const d = o['data/users/u1/diag_' + id]; if (d) return d; await new Promise((r) => setTimeout(r, 100)); } return null; });
      assert(dg && dg.runs && dg.runs.length === 1, 'the run is in diag_<id>'); const run = dg.runs[0];
      assert(run.build && run.log.length > 0 && run.log.every((x) => x.length === 8 && ['first', 'normal', 'low'].includes(x[7])), 'the build and each request with its wait, sizes, attempt and class: ' + JSON.stringify(run.log[0]));
      // EVERYTHING FROM «CREATE» ON: the device, the lecture as read, the bar as it was shown, the device's events, each writing and checking request with its questions
      const ws = (run.requests || []).filter((x) => x[0] === 'w'), cs = (run.requests || []).filter((x) => x[0] === 'c');
      assert(run.device && typeof run.device.mobile === 'boolean' && run.device.ua, 'the device: ' + JSON.stringify(run.device));
      assert(run.lecture && run.lecture.pages > 0 && run.lecture.words > 0 && run.lecture.sections_planned > 0, 'the lecture as read: ' + JSON.stringify(run.lecture));
      assert(Array.isArray(run.bar) && run.bar.length >= 2 && run.bar.every((x, i) => i === 0 || x[1] >= run.bar[i - 1][1]), 'the bar as shown, never back: ' + JSON.stringify(run.bar).slice(0, 200));
      assert(Array.isArray(run.events), 'the device\'s events');
      // A PASSING FAULT IS TRIED AGAIN, AND EVERY REQUEST IS COUNTED (a comment put in the middle of a line once turned off both: the report said «0 requests», and a
      // broken answer failed at once instead of being asked again)
      assert(run.stop === 'completed' && run.log.some((x) => x[0] === 'verify' && x[6] >= 1), 'the broken blind check was asked again: ' + JSON.stringify(run.log.filter((x) => x[0] === 'verify').slice(0, 3)));
      assert(run.timing && run.timing.calls >= run.log.length, 'every request counted: ' + (run.timing && run.timing.calls) + ' for ' + run.log.length);
      assert(ws.length >= 1 && cs.length >= 1 && ws.every((x) => x.length === 6 && x[1] >= 1) && ws.reduce((n, x) => n + x[1], 0) >= run.delivered, 'each writing and checking request with its questions: ' + JSON.stringify(run.requests).slice(0, 200));
      assert(run.host && 'served' in run.host && Array.isArray(run.page_errors) && Array.isArray(run.dropped), 'the account state, the page errors, the refused drafts');
      const quizDoc = await p.evaluate(() => { const id = location.hash.split('/')[2]; return JSON.stringify(JSON.parse(localStorage.getItem('qz_shim_db'))['data/users/u1/quiz_' + id]).length; });
      console.log(`owner: diagnostics in their own document (build ${run.build}, ${run.log.length} requests, ${run.dropped.length} refused slots; ${ws.length} writing requests for ${ws.reduce((n, x) => n + x[1], 0)} questions, ${cs.length} checks; the bar in ${run.bar.length} steps; the device, the lecture, ${run.events.length} device events); the quiz document ${Math.round(quizDoc / 1024)} KB`);
      const withDraft = (q.dropped || []).filter((d) => d.draft).length; console.log(`owner: detailed report (${(txt.match(/\n/g) || []).length} lines), sent to Claude (${Buffer.byteLength(t)} bytes): ${t.split('\n')[1]}; refused slots with their draft: ${withDraft}/${(q.dropped || []).length}`); }
    assert.deepStrictEqual(errs, []); await p.close(); }
  await b.close(); srv.close(); })().catch((e) => { console.error(e); process.exit(1); });
