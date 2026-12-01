// node claude-edition/test/run_explain_share.js <dist> — «شارك الشرح»: the lecture's explanation shared with someone who has no account and no Claude.
//  1) on the explanation page «شارك الشرح» makes ONE html file: every slide (its picture made smaller), its explanation, its questions
//  2) the file runs offline: the slide pinned on top, the idea and the points (a point lights its line on the picture), the terms, «تذكّر», the slide's questions
//     answered on the spot; next / previous / the slide list; where the reader was is kept
//  3) the owner's short link: the publish page takes the same file, puts it ENCRYPTED on the site in several files (each under 1 MB), the link opens it
//     anywhere; taken down from the list, every file of it goes and the link says so
//  4) a phone: nothing scrolls sideways
const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), os = require('os'), path = require('path'); const assert = require('assert');
const dist = process.argv[2]; const PDF = path.join(dist, 'corpus', 'cardiac.pdf'); const SHOT = process.env.QZ_SHOT;
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.pdf': 'application/pdf' };
const serve = (dir, all) => http.createServer((q, r) => { let f = path.join(dir, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'Content-Type': all || mime[path.extname(f)] || 'application/octet-stream' }); r.end(d); } }); });
const capture = () => { const orig = window.claude.use; window.claude.use = async (n) => { const r = await orig(n); if (n === 'downloads' && r) return { save: async (x) => { window.__file = { filename: x.filename, text: await x.data.text() }; return r.save(x); } }; return r; }; };
const noSideways = (p) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);

(async () => {
  const srv = serve(dist); await new Promise((ok) => srv.listen(0, ok)); const base = `http://localhost:${srv.address().port}`; const b = await chromium.launch(); const errs = [];
  const runDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qz-xshare-')); require('child_process').execFileSync('node', [path.join(__dirname, '../../scripts/build_sim_runner.mjs'), path.join(runDir, 'sim')]);
  const rsrv = serve(runDir, 'text/html'); await new Promise((ok) => rsrv.listen(0, ok)); const SIMURL = `http://localhost:${rsrv.address().port}/sim/`;
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } }); await ctx.addInitScript({ path: path.join(__dirname, 'shim.js') }); await ctx.addInitScript(capture); await ctx.addInitScript((u) => { window.QZ_SIM_URL = u; }, SIMURL);
  await ctx.addInitScript(() => { try { Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async () => { window.__wake = (window.__wake || 0) + 1; const ls = []; return { addEventListener: (n, f) => ls.push(f), release: async () => { window.__wakeOff = (window.__wakeOff || 0) + 1; ls.forEach((f) => f()); } }; } } }); } catch (_) { /* no such thing */ } });      // (the screen kept on: counted)
  const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(base + '/#/files'); await p.waitForSelector('#file', { state: 'attached', timeout: 20000 }); assert.strictEqual(await p.locator('#qz-boot').count(), 0, '0) the site\'s loading screen leaves with the first page'); await p.setInputFiles('#file', PDF); await p.waitForSelector('tbody tr a.fexplain', { timeout: 30000 });
  await p.click('tbody tr a[href^="#/files/"]'); await p.click('#explain-lecture'); await p.waitForSelector('.xidea', { timeout: 20000 }); await p.waitForSelector('.xready.all', { timeout: 30000 });
  const N = await p.locator('.xdot').count();
  // 1) the file
  await p.click('#x-share'); await p.waitForSelector('#xs-file', { timeout: 60000 }); const msg = await p.textContent('#xs-msg'); assert(/جاهز/.test(msg) && !/بدون شرح/.test(msg), '1) every slide explained: ' + msg);
  assert(await p.locator('#xs-publish').count() === 1, '1) the owner is shown the short-link way'); assert.strictEqual(await p.getAttribute('#xs-publish', 'href'), SIMURL + 'publish.html');
  await p.click('#xs-file'); await p.waitForSelector('#xs-done'); const file = await p.evaluate(() => window.__file);
  assert(file && /- شرح\.html$/.test(file.filename) && file.text.startsWith('<!doctype html>'), '1) one html file: ' + (file && file.filename));
  assert(!/<script[^>]+src=|<link[^>]+href=|<img[^>]+src="?https?:/i.test(file.text), '1) the file loads nothing from anywhere');
  const data = JSON.parse(file.text.match(/window\.QSIM_FILE = (\{[^\n]*\});\n/)[1]);
  assert(/window\.QSIM_FILE = (\{[\s\S]*\});\nQSIM\.boot\(\);/.test(file.text), '1) the file is read by every publish page, also one opened before this version (the exam\'s data right before QSIM.boot)');
  assert.strictEqual(data.kind, 'explain'); assert.strictEqual(data.slides.length, N, '1) every slide'); assert(data.slides.every((s) => s.x && s.x.idea), '1) each with its explanation');
  const pics = data.slides.filter((s) => /^data:image\/jpeg;base64,/.test(s.img)).length; assert(pics >= 1, '1) the slides\' pictures: ' + pics);
  console.log(`1) «شارك الشرح»: one file «${file.filename}» (${Math.round(file.text.length / 1024)} KB): ${N} slides, ${pics} pictures, every slide explained; the owner is shown the short link`);
  // 1b) MADE IN THE BACKGROUND: another level asked, the window closed («كمّل بالخلفية»), the student gone to another page - a pill there shows it, a notice says
  // it is ready and opens it (the file ready to download); the explanation page left behind did not stop it
  await p.click('.modal button:has-text("إغلاق")'); await p.click('.xlevels button:has-text("بعمق")'); await p.evaluate(() => { window.__llmLat = 250; });
  await p.click('#x-share'); await p.waitForSelector('#xs-bg'); await p.click('#xs-bg'); assert.strictEqual(await p.locator('.modal').count(), 0, '1b) the window closes');
  await p.evaluate(() => { location.hash = '#/files'; }); await p.waitForSelector('#jobs-bar .jobpill:has-text("ملف شرح")', { timeout: 20000 });
  assert(await p.evaluate(() => window.__wake >= 1), '1b) the screen kept on while it is made');
  const pill = await p.textContent('#jobs-bar .jobpill'); assert(/يجهّز ملف شرح .*%/.test(pill), '1b) a pill on the other page: ' + pill);
  await p.waitForSelector('#bg-open', { timeout: 90000 }); await p.evaluate(() => { window.__llmLat = 0; }); await p.waitForFunction(() => !document.querySelector('#jobs-bar .jobpill'), null, { timeout: 5000 });      // (the pill gone once it is ready)
  await p.waitForFunction(() => window.__wakeOff >= 1, null, { timeout: 10000 });      // (let go once nothing is made)
  await p.click('#bg-open'); await p.waitForSelector('#xs-file', { timeout: 20000 }); assert(/جاهز/.test(await p.textContent('#xs-msg')), '1b) the notice opens it ready');
  await p.click('.modal button:has-text("إغلاق")');
  console.log(`1b) made in the background: the window closed, the student on another page - a pill there («${pill.trim()}»), a notice when ready that opens it; the screen kept on meanwhile, let go after`);
  // 2) the file, offline
  const fpath = path.join(os.tmpdir(), 'qz-xshare-test.html'); fs.writeFileSync(fpath, file.text);
  const fctx = await b.newContext({ offline: true, viewport: { width: 1024, height: 768 } }); const f = await fctx.newPage(); f.on('pageerror', (e) => errs.push('file: ' + e.message));
  await f.goto('file://' + fpath); await f.waitForSelector('.xpl .xidea'); assert.strictEqual(await f.getAttribute('html', 'dir'), 'rtl', '2) right to left');
  assert(/شرح المحاضرة/.test(await f.title()), '2) the page is titled: ' + await f.title());
  // the SITE'S design: its stylesheet (paper colour, the brand's green) and its fonts, all inside the file
  const look = await f.evaluate(async () => { await document.fonts.ready; const b = getComputedStyle(document.body); return { bg: b.backgroundColor, font: b.fontFamily, plex: document.fonts.check('16px "IBM Plex Sans Arabic"', 'شرح'), kufi: document.fonts.check('700 16px "Reem Kufi"', 'شرح'), tag: getComputedStyle(document.querySelector('.xtag')).color, qsim: !!document.querySelector('.qsim') }; });
  assert(look.bg === 'rgb(251, 246, 234)' && /IBM Plex Sans Arabic/.test(look.font) && look.plex && look.kufi && look.tag === 'rgb(15, 93, 80)' && !look.qsim, '2) the site\'s own design and fonts, not the simulator\'s: ' + JSON.stringify(look));
  assert.strictEqual(await f.locator('.xgrid .xslide.card').count(), 1, '2) the slide beside its explanation, as on the site');
  const first = data.slides.findIndex((s) => s.img); for (let i = 0; i < first; i++) await f.click('#qs-xnext');
  await f.waitForFunction(() => { const im = document.querySelector('.ximg img'); return im && im.complete && im.naturalWidth > 0; });
  const pts = await f.locator('.xpoints li').count(); assert(pts >= 1, '2) the points'); assert(await f.locator('.xidea').count() === 1, '2) the idea');
  const withBox = data.slides[first].boxes.length; await f.hover('.xpoints li >> nth=0');
  const lit = await f.locator('.xhl, .xslide .lit').count(); assert(lit >= 1 || !withBox, '2) a point lights its line');
  assert.strictEqual(await f.locator('.xdot').count(), N, '2) one dot per slide in the strip');
  const sq = data.slides.findIndex((s) => s.x.questions.length); if (sq >= 0) { await f.click(`.xdot >> nth=${sq}`); await f.click('.xq >> nth=0 >> .xopt >> nth=0'); await f.waitForSelector('.xwhy'); assert(await f.locator('.xopt.right').count() >= 1, '2) the right answer shown'); }
  await f.click('.xdot >> nth=0'); await f.click('#x-understood'); assert.strictEqual(await f.textContent('.xdot.cur'), String(data.slides[1].p), '2) «فهمتها، التالي» goes on');
  await f.reload(); await f.waitForSelector('.xpl .xidea'); assert.strictEqual(await f.textContent('.xdot.cur'), String(data.slides[1].p), '2) where the reader was is kept'); assert.strictEqual(await f.locator('.xdot.ok').count(), 1, '2) and what they understood');
  await f.click('#qs-xprev'); assert(await f.isDisabled('#qs-xprev'), '2) no slide before the first');
  await f.click('#qs-xtheme'); assert.strictEqual(await f.getAttribute('html', 'data-theme'), 'dark', '2) light or dark, as the site'); if (SHOT) await f.screenshot({ path: SHOT + '-explain-dark.png' }); await f.click('#qs-xtheme');
  assert.strictEqual(await f.locator('#qs-xvoice').count(), 0, '2) no read-aloud button (not asked for)');
  if (SHOT) await f.screenshot({ path: SHOT + '-explain-file.png' });
  console.log(`2) the file runs offline: the site's own explanation page (its design and fonts), the slide with its picture, ${pts} points (a point lights its line${withBox ? ' on the picture' : ''}), questions answered on the spot, the slide list, kept after a reload`);
  await fctx.close();
  // 3) the short link: the publish page takes the file (a fake GitHub), several files, the link opens it, taken down
  const gh = { puts: [] }; const edir = path.join(runDir, 'sim', 'e'); const git = require('./gh_git.js')(edir, { race: true });
  const ghRoute = async (route) => { const req = route.request(); const u = new URL(req.url()); if ((req.headers()['authorization'] || '') !== 'Bearer good-token') return route.fulfill({ status: 401, body: '{"message":"Bad credentials"}' });
    const g = git.handle(req, u); if (g) return route.fulfill(g);
    if (u.pathname === '/repos/sasfas18-eng/quizzy' && req.method() === 'GET') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ permissions: { push: true } }) });
    const m = u.pathname.match(/^\/repos\/sasfas18-eng\/quizzy\/contents\/share\/sim\/e\/([a-z0-9]+(?:\.i?\d+)?\.json)$/); if (!m) return route.fulfill({ status: 404, body: '{}' }); const fp = path.join(edir, m[1]);
    if (req.method() === 'PUT' && !gh.raced && gh.puts.length === 2) { gh.raced = true; return route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ message: 'gh-pages is at 3d26beb3 but expected 1d6697b7' }) }); }      // (GitHub answering before the branch moved: tried again)
    if (req.method() === 'PUT') { const body = JSON.parse(req.postData()); const buf = Buffer.from(body.content, 'base64'); assert(buf.length < 1024 * 1024, 'each file under 1 MB: ' + buf.length); fs.mkdirSync(edir, { recursive: true }); fs.writeFileSync(fp, buf); gh.puts.push(m[1]); return route.fulfill({ status: 201, contentType: 'application/json', body: '{}' }); }
    if (req.method() === 'GET') return fs.existsSync(fp) ? route.fulfill({ status: 200, contentType: 'application/json', body: '{"sha":"s1"}' }) : route.fulfill({ status: 404, body: '{}' });
    if (req.method() === 'DELETE') { if (fs.existsSync(fp)) fs.unlinkSync(fp); return route.fulfill({ status: 200, body: '{}' }); }
    return route.fulfill({ status: 405, body: '{}' }); };
  const octx = await b.newContext({ viewport: { width: 820, height: 1180 } }); await octx.route('https://api.github.com/**', ghRoute); await octx.addInitScript(() => { window.QSIM_PART = 60000; });      // (small parts here, to put it in several files)
  const o = await octx.newPage(); o.on('pageerror', (e) => errs.push('publish: ' + e.message)); o.on('dialog', (d) => d.accept());
  await o.goto(SIMURL + 'publish.html'); await o.waitForSelector('#pub-token'); await o.fill('#pub-token', 'good-token'); await o.click('#pub-save'); await o.waitForSelector('#pub-file', { state: 'attached' });
  await o.setInputFiles('#pub-file', fpath); await o.waitForSelector('#pub-ready', { timeout: 60000 }); assert(/شريحة · شرح/.test(await o.textContent('#pub')), '3) the publish page says what it is');
  const short = await o.inputValue('#pub-link'); assert(/#e\.[a-z0-9]{4,16}\.[A-Za-z0-9_-]{16,32}$/.test(short), '3) a short link: ' + short);
  assert(gh.raced, '3) a «branch is at … but expected …» answer was met'); const parts = gh.puts.filter((x) => /\.i?\d+\.json$/.test(x)).length, picFiles = gh.puts.filter((x) => /\.i\d+\.json$/.test(x)).length; assert(parts >= 2 && picFiles >= 1 && /^[a-z0-9]+\.json$/.test(gh.puts[gh.puts.length - 1]), '3) in several files (the slides\' pictures beside the words), the link\'s own file last: ' + gh.puts.join(' '));
  const mainSize = fs.statSync(path.join(edir, gh.puts[gh.puts.length - 1])).size, picSize = gh.puts.filter((x) => /\.i\d+\.json$/.test(x)).reduce((a, x) => a + fs.statSync(path.join(edir, x)).size, 0);
  const stored = fs.readdirSync(edir).map((x) => fs.readFileSync(path.join(edir, x), 'utf8')).join(''); assert(!/idea|questions|Cardiac|data:image/.test(stored), '3) on GitHub it is noise (encrypted)');
  const sctx = await b.newContext({ viewport: { width: 390, height: 844 } }); const s = await sctx.newPage(); s.on('pageerror', (e) => errs.push('short: ' + e.message));
  await s.route(/\/e\/[a-z0-9]+\.json/, async (r) => { await new Promise((res) => setTimeout(res, 900)); await r.continue(); });      // (a slow phone: the loading screen is seen)
  await s.goto(short); await s.waitForSelector('#qz-load svg .ck'); const ld = await s.evaluate(() => { const b = document.getElementById('qz-load'), r = b.getBoundingClientRect(); return { name: b.querySelector('.wm').textContent, st: b.querySelector('.st').textContent, full: r.width === innerWidth && r.height === innerHeight }; });
  assert(ld.name === 'كويزي' && /يفتح/.test(ld.st) && ld.full, '3) a link opening: كويزي\'s loading screen over the page ' + JSON.stringify(ld)); await s.unroute(/\/e\/[a-z0-9]+\.json/);
  await s.waitForSelector('.xpl .xidea', { timeout: 20000 }); assert.strictEqual(await s.locator('#qz-load').count(), 0, '3) gone once the explanation is there'); assert.strictEqual(await s.locator('.xdot').count(), N, '3) the link opens the whole explanation');
  await s.waitForSelector('.ximg img', { timeout: 20000 });      // (the words first, from the link's own file; the slide's picture read beside it)
  assert(await s.evaluate(async () => { await document.fonts.ready; return getComputedStyle(document.body).backgroundColor === 'rgb(251, 246, 234)' && document.fonts.check('16px "IBM Plex Sans Arabic"', 'شرح'); }), '3) in the site\'s design (its stylesheet read by the link\'s page)');
  // 4) a phone
  assert(await noSideways(s), '4) nothing sideways on a phone'); if (SHOT) await s.screenshot({ path: SHOT + '-explain-phone.png' });
  const lid = gh.puts[gh.puts.length - 1].replace('.json', ''); fs.writeFileSync(path.join(edir, lid + '.i99.json'), '{}'); fs.writeFileSync(path.join(edir, 'zz9other.json'), '{}');      // (a file a cut-off try left; another link's)
  await o.reload(); await o.waitForSelector('[id^=pub-del-]'); await o.click('[id^=pub-del-]'); await o.waitForFunction(() => !document.querySelector('[id^=pub-del-]'));
  assert.deepStrictEqual(fs.readdirSync(edir), ['zz9other.json'], '3) every file of it taken down - the one left behind too - and nothing else');
  assert(git.raced && git.takedowns.length === 1 && git.takedowns[0].length === parts + 2, '3) in ONE commit (made again when the branch had moved)'); fs.unlinkSync(path.join(edir, 'zz9other.json'));
  assert(/انحذف/.test(await o.textContent('#pub-gone')), '3) it says it is gone');
  const gone = await sctx.newPage(); await gone.goto(short); await gone.waitForSelector('#qs-message'); await gone.waitForFunction(() => /not on the site/.test(document.querySelector('#qs-message').textContent)); await gone.close();
  console.log(`3) the short link: the publish page took the file, ENCRYPTED in ${parts + 1} files (each under 1 MB) - the words ${Math.round(mainSize / 1024)} KB read first, the pictures ${Math.round(picSize / 1024)} KB beside them; opens anywhere with no account (كويزي's loading screen first, gone when it is there); taken down in one commit: every file gone (one a cut-off try left too), the link says so`);
  console.log('4) a phone: nothing scrolls sideways');
  await sctx.close(); await octx.close();
  assert.deepStrictEqual(errs, []); await b.close(); srv.close(); rsrv.close(); console.log('explain share ok');
})().catch((e) => { console.error(e); process.exit(1); });
