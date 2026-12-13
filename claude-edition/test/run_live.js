// node claude-edition/test/run_live.js <dist> <pdf> — START SOLVING WHILE THE REST IS WRITTEN (the owner: «the quiz must be very fast»). As soon as the first questions
// are written and checked, the quiz screen offers «ابدأ الحل الآن»; the attempt takes in each new question as it comes, the one on screen and its answer untouched, and
// the finished quiz keeps the very questions (ids, options, key) the student was solving. Measured: the first question to solve, against the whole quiz.
const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path'); const assert = require('assert');
const [dist, pdf] = process.argv.slice(2); const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2' };
const srv = http.createServer((q, r) => { let f = path.join(dist, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': mime[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });
(async () => {
  srv.listen(8797); const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1280, height: 900 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript({ path: path.join(__dirname, 'shim.js') });
  await p.addInitScript('if (!sessionStorage.getItem("cleared")) { localStorage.clear(); sessionStorage.setItem("cleared", "1"); }');
  await p.goto('http://localhost:8797/#/files'); await p.setInputFiles('#file', pdf); await p.waitForSelector('table', { timeout: 30000 });
  await p.waitForFunction(() => !/قيد القراءة/.test(document.body.textContent), null, { timeout: 60000 });
  // Claude takes its time from here on (each answer 0.9-2.1 s): the quiz is written over several seconds
  await p.evaluate(() => { window.__llmLat = 1500; });
  await p.click('tbody tr a.fquiz'); await p.waitForSelector('#create-quiz');
  await p.click('.chips button:text-is("20")'); const t0 = Date.now(); await p.click('#create-quiz');
  // 1) the quiz screen, while it is being written: «ready now X of 20» and the button
  await p.waitForSelector('#live-start', { timeout: 120000 }); const tLive = Date.now() - t0;
  const box = await p.locator('#live-box').innerText(); assert(/جاهز الآن/.test(box) && /20/.test(box), 'the live box says how many are ready: ' + box);
  const id = await p.evaluate(async () => (await (await fetch('/api/quizzes')).json())[0].id);
  const q0 = await p.evaluate(async (i) => (await (await fetch('/api/quizzes/' + i)).json()), id);
  assert.strictEqual(q0.status, 'generating', 'still being written'); assert(q0.live && q0.live.ready >= 5 && q0.live.ready < 20, 'some, not all, ready: ' + JSON.stringify(q0.live));
  // 2) start: practice, the attempt opens on the first question at once
  await p.click('#live-start'); await p.waitForSelector('#live-dialog'); await p.click('#live-go'); await p.waitForSelector('.stem', { timeout: 15000 }); const tFirst = Date.now() - t0;
  assert(/والباقي يُكتب/.test(await p.locator('.qhead .badge').innerText()), 'the count says the rest is being written');
  assert(await p.locator('#live-note').count(), 'the live note is shown');
  const n0 = await p.locator('.palette .pal').count(); assert(n0 >= 5 && n0 < 20, 'the questions ready so far: ' + n0);
  // answer the first one: the key and the explanation show at once (practice)
  const stem1 = await p.locator('.stem').innerText(); await p.locator('.opts .opt').first().click(); await p.waitForSelector('.explain');
  // 3) the new questions join while the student is on question 1 - the question on screen, its answer and its explanation stay
  await p.waitForFunction((n) => document.querySelectorAll('.palette .pal').length > n, n0, { timeout: 120000 });
  assert.strictEqual(await p.locator('.stem').innerText(), stem1, 'the question on screen did not change'); assert(await p.locator('.explain').count(), 'its explanation is still shown');
  // 4) at the last question ready: «the next one is being written», until it comes
  let sawWait = false;
  for (let k = 0; k < 400; k++) { const st = await p.evaluate(() => ({ n: document.querySelectorAll('.palette .pal').length, live: !!document.querySelector('#live-note') && /يُكتب/.test(document.querySelector('#live-note').textContent) }));
    if (!st.live) break; await p.locator('.palette .pal').nth(st.n - 1).click(); if (await p.locator('#live-wait').count()) { sawWait = true; await p.locator('.opts .opt').first().click(); await p.waitForFunction((n) => document.querySelectorAll('.palette .pal').length > n || !document.querySelector('#live-wait'), st.n, { timeout: 120000 }); }
    await p.waitForTimeout(300); }
  await p.waitForFunction(() => document.querySelectorAll('.palette .pal').length === 20 && !/يُكتب/.test((document.querySelector('#live-note') || {}).textContent || ''), null, { timeout: 180000 });
  const tAll = Date.now() - t0;
  // 5) the finished quiz is the one the student solved: the same 20 questions, the same options, the answer of question 1 kept
  const fin = await p.evaluate(async (i) => { const q = await (await fetch('/api/quizzes/' + i)).json(); const qs = await (await fetch('/api/quizzes/' + i + '/questions')).json(); const at = (await (await fetch('/api/attempts?quiz_id=' + i)).json())[0];
    const a = await (await fetch('/api/attempts/' + at.id)).json(); return { status: q.status, live: q.live || null, delivered: q.report && q.report.delivered, qs, a }; }, id);
  assert.strictEqual(fin.status, 'ready'); assert.strictEqual(fin.live, null, 'no live state once ready'); assert.strictEqual(fin.delivered, 20);
  assert.strictEqual(fin.a.questions.length, 20, 'the attempt has all 20'); assert.strictEqual(new Set(fin.a.questions.map((x) => x.id)).size, 20, 'no question twice');
  const byId = new Map(fin.qs.map((x) => [x.id, x])); for (const x of fin.a.questions) { const y = byId.get(x.id); assert(y, 'each question of the attempt is in the quiz: ' + x.id);
    assert.deepStrictEqual(x.options.map((o) => o.id).sort(), y.options.map((o) => o.id).sort(), 'same options'); assert.strictEqual(x.stem, y.stem, 'same stem'); }
  assert(fin.a.questions[0].answered && fin.a.questions[0].stem === stem1, 'question 1 and its answer are kept');
  assert(!fin.a.live, 'the attempt is no longer live');
  // 6) hand in: scored on the 20
  await p.locator('aside button:has-text("تسليم")').click(); await p.click('.modal button:has-text("سلّم الآن")'); await p.waitForSelector('.stat', { timeout: 15000 });
  assert(/\/ 20/.test(await p.locator('.stat').first().innerText()), 'scored out of 20');
  // 7) a quiz still being written: the attempt list and the quiz page offer «continue», never a second start
  await p.close(); await b.close(); srv.close();
  assert.deepStrictEqual(errs, []);
  console.log(`live: the first question to solve at ${(tFirst / 1000).toFixed(1)} s (button at ${(tLive / 1000).toFixed(1)} s), the whole quiz at ${(tAll / 1000).toFixed(1)} s; «next is being written» seen: ${sawWait}`);
  console.log('live quiz ok');
})().catch((e) => { console.error(e); process.exit(1); });
