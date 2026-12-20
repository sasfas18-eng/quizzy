// node claude-edition/test/run_explain_share.js <dist> — «شارك الشرح»: the lecture's explanation shared with someone who has no account and no Claude.
//  1) on the explanation page «شارك الشرح» makes ONE html file: every slide (its picture made smaller, where its lines are on it), its explanation - not its
//     questions (the owner: the shared explanation is the site's explanation put in the slide)
//  2) the file runs offline: EACH SLIDE IS ONE PAGE, the slide itself, with the site's explanation written inside it under the line it explains - every point
//     of it there, and all of it inside the slide's page, never a second page (every slide checked); the idea, «تذكّر», the terms in it too; a point pressed
//     lights its line on the picture; next / previous / the slide list; where the reader was is kept; «كبّر الشريحة»
//  2b) «احفظ الشرح كله PDF»: the print window (Chromium prints it to a real PDF here) - one page per slide, each all of it inside its page, as on the screen
//  3) the owner's short link: the publish page takes the same file, puts it ENCRYPTED on the site in several files (each under 1 MB), the link opens it
//     anywhere; taken down from the list, every file of it goes and the link says so
//  4) a phone: nothing scrolls sideways (also with the PDF laid out); the PDF from a short link has the pictures from their own files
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
  assert(data.slides.every((s) => !('questions' in s.x) && typeof s.fig === 'boolean'), '1) the slides\' questions are not shared; whether a slide\'s picture is a figure is');
  const pics = data.slides.filter((s) => /^data:image\/jpeg;base64,/.test(s.img)).length; assert(pics >= 1, '1) the slides\' pictures: ' + pics);
  console.log(`1) «شارك الشرح»: one file «${file.filename}» (${Math.round(file.text.length / 1024)} KB): ${N} slides, ${pics} pictures, every slide explained; the owner is shown the short link`);
  // 2) the file, offline
  const fpath = path.join(os.tmpdir(), 'qz-xshare-test.html'); fs.writeFileSync(fpath, file.text);
  const fctx = await b.newContext({ offline: true, viewport: { width: 1024, height: 768 } }); const f = await fctx.newPage(); f.on('pageerror', (e) => errs.push('file: ' + e.message));
  await f.goto('file://' + fpath); await f.waitForSelector('#qs-xslide .qxs-ar'); assert.strictEqual(await f.getAttribute('html', 'dir'), 'rtl', '2) right to left');
  assert(/شرح المحاضرة/.test(await f.title()), '2) the page is titled: ' + await f.title());
  // the SITE'S design: its stylesheet (paper colour, the brand's green) and its fonts, all inside the file
  const look = await f.evaluate(async () => { await document.fonts.ready; const b = getComputedStyle(document.body); return { bg: b.backgroundColor, font: b.fontFamily, plex: document.fonts.check('16px "IBM Plex Sans Arabic"', 'شرح'), kufi: document.fonts.check('700 16px "Reem Kufi"', 'شرح'), tag: getComputedStyle(document.querySelector('.qxs-fx .k')).color, qsim: !!document.querySelector('.qsim') }; });
  assert(look.bg === 'rgb(251, 246, 234)' && /IBM Plex Sans Arabic/.test(look.font) && look.plex && look.kufi && look.tag === 'rgb(15, 93, 80)' && !look.qsim, '2) the site\'s own design and fonts, not the simulator\'s: ' + JSON.stringify(look));
  assert.strictEqual(await f.locator('.qxs').count(), 1, '2) one page: the slide'); assert.strictEqual(await f.locator('.xexp, .xcheck, .xq, .xpoints').count(), 0, '2) no explanation beside it, no questions');
  assert.strictEqual(await f.locator('.xdot').count(), N, '2) one dot per slide in the strip');
  // EVERY slide: its page has the slide's own shape; every point of its explanation, the idea, «تذكّر» and the terms are in it; all of it inside the page
  let onPic = 0, pinned = 0;
  for (let i = 0; i < N; i++) { await f.click(`.xdot >> nth=${i}`); const sl = data.slides[i];
    if (sl.img && sl.boxes.length) await f.waitForSelector('#qs-xslide.pic');
    await f.waitForFunction((p) => { const fr = document.getElementById('qs-xslide'); return fr && fr.querySelector('.qxs-sig').textContent.includes('الشريحة ' + p); }, sl.p);
    const got = await f.evaluate(() => { const fr = document.getElementById('qs-xslide'), body = fr.querySelector('.qxs-body'), inn = fr.querySelector('.qxs-in'), R = fr.getBoundingClientRect(); const a = parseFloat(getComputedStyle(fr).getPropertyValue('--a'));
      const out = [...fr.querySelectorAll('.qxs-ar, .qxs-fx p')].filter((e) => { const r = e.getBoundingClientRect(); return r.top < R.top - 1 || r.bottom > R.bottom + 1; }).length;
      return { pic: fr.classList.contains('pic'), fits: inn.offsetHeight <= body.clientHeight, out, shape: Math.abs(R.width / R.height - a) < 0.02, text: fr.textContent.replace(/[^\p{L}\p{N}]+/gu, ''), pins: fr.querySelectorAll('.qxs-pin').length }; });
    const flat = (t) => String(t).replace(/[^\p{L}\p{N}]+/gu, '');      // (the letters only: a quotation's bullet is left out on the page)
    assert(got.fits && !got.out && got.shape, `2) slide ${sl.p}: all of it inside its one page, in the slide's shape ` + JSON.stringify({ fits: got.fits, out: got.out, shape: got.shape }));
    assert(sl.x.points.every((p) => got.text.includes(flat(p.ar).slice(0, 40))) && got.text.includes(flat(sl.x.idea).slice(0, 30)), `2) slide ${sl.p}: every point of its explanation and its idea, in the slide`);
    assert((sl.x.remember || []).every((r) => got.text.includes(flat(r).slice(0, 30))) && (sl.x.terms || []).every((t) => got.text.includes(flat(t.en))), `2) slide ${sl.p}: «تذكّر» and its terms`);
    if (got.pic) onPic++; pinned += got.pins; }
  const first = data.slides.findIndex((s) => s.img && s.boxes.length); assert(first >= 0 && onPic >= 1, '2) a slide with the places of its lines: the explanation on the slide\'s own picture');
  await f.click(`.xdot >> nth=${first}`); await f.waitForSelector('#qs-xslide.pic .qxs-ar[data-u]'); await f.click('#qs-xslide .qxs-ar[data-u] >> nth=0');
  assert(await f.locator('#qs-xslide.focus .qxs-mark').count() >= 1, '2) a point pressed: its line lit on the picture'); await f.click('#qs-xslide .qxs-ar[data-u] >> nth=0'); assert.strictEqual(await f.locator('.qxs-mark').count(), 0, '2) pressed again: as it was');
  const pts = await f.locator('#qs-xslide .qxs-ar[data-u]').count();
  await f.click('#qs-xzoom'); assert(await f.evaluate(() => { const r = document.getElementById('qs-xslide').getBoundingClientRect(); return document.querySelector('.qxs-stage.big') && r.width <= innerWidth + 1 && r.height <= innerHeight + 1 && r.width > innerWidth * 0.8; }), '2) «كبّر الشريحة»: the whole screen');
  await f.keyboard.press('Escape'); assert.strictEqual(await f.locator('.qxs-stage.big').count(), 0, '2) and back');
  await f.click('.xdot >> nth=0'); await f.click('#x-understood'); assert.strictEqual(await f.textContent('.xdot.cur'), String(data.slides[1].p), '2) «فهمتها، التالي» goes on');
  await f.reload(); await f.waitForSelector('#qs-xslide .qxs-ar'); assert.strictEqual(await f.textContent('.xdot.cur'), String(data.slides[1].p), '2) where the reader was is kept'); assert.strictEqual(await f.locator('.xdot.ok').count(), 1, '2) and what they understood');
  await f.click('#qs-xprev'); assert(await f.isDisabled('#qs-xprev'), '2) no slide before the first');
  await f.click('#qs-xtheme'); assert.strictEqual(await f.getAttribute('html', 'data-theme'), 'dark', '2) light or dark, as the site'); if (SHOT) await f.screenshot({ path: SHOT + '-explain-dark.png' }); await f.click('#qs-xtheme');
  assert.strictEqual(await f.locator('#qs-xvoice').count(), 0, '2) no read-aloud button (not asked for)');
  if (SHOT) await f.screenshot({ path: SHOT + '-explain-file.png' });
  // «احفظ الشرح كله PDF»: the browser's print window (here: printed to a PDF by Chromium itself) - every slide one page, as it is on the screen
  await f.evaluate(() => { window.print = () => { window.__printed = (window.__printed || 0) + 1; }; }); await f.click('#qs-xpdf'); await f.waitForFunction(() => window.__printed === 1, null, { timeout: 60000 });
  assert(await f.isVisible('#qs-xpdf-tip') && /PDF/.test(await f.textContent('#qs-xpdf-tip')), '2b) it says what to choose in the print window');
  assert.strictEqual(await f.locator('.qxs-print .qxs').count(), N, '2b) every slide laid out for the paper'); assert.strictEqual(await f.locator('[id="qs-xslide"]').count(), 1, '2b) the page\'s own slide is still the only one with its id');
  const pdfBuf = await f.pdf({ preferCSSPageSize: true }), pdfPages = (pdfBuf.toString('latin1').match(/\/Type\s*\/Page(?!s)/g) || []).length; assert.strictEqual(pdfPages, N, '2b) the PDF: one page per slide, never more');
  await f.emulateMedia({ media: 'print' });
  const paper = await f.evaluate(() => ({ main: getComputedStyle(document.querySelector('main')).display, fr: [...document.querySelectorAll('.qxs-print .qxs')].map((fr) => { const body = fr.querySelector('.qxs-body'), inn = fr.querySelector('.qxs-in'); return { fits: inn.offsetHeight <= body.clientHeight, pic: fr.classList.contains('pic'), sig: fr.querySelector('.qxs-sig').textContent, text: fr.textContent.replace(/[^\p{L}\p{N}]+/gu, '') }; }) }));
  await f.emulateMedia({ media: 'screen' });
  assert(paper.main === 'none' && paper.fr.every((x) => x.fits), '2b) on paper only the slides, each all inside its page: ' + JSON.stringify(paper.fr.map((x) => x.fits)));
  data.slides.forEach((sl, i) => { const x = paper.fr[i], flat = (s) => String(s).replace(/[^\p{L}\p{N}]+/gu, ''); assert(x.sig.includes('الشريحة ' + sl.p) && sl.x.points.every((pt) => x.text.includes(flat(pt.ar).slice(0, 40))) && x.text.includes(flat(sl.x.idea).slice(0, 30)), `2b) page ${i + 1} of the PDF: slide ${sl.p} with all of its explanation`); });
  await f.click('#qs-xpdf'); await f.waitForFunction(() => window.__printed === 2); assert.strictEqual(await f.locator('.qxs-print').count(), 1, '2b) pressed again: printed at once, laid out once');
  const said2b = `2b) «احفظ الشرح كله PDF»: the PDF has ${pdfPages} pages - each slide one page with all of its explanation (${paper.fr.filter((x) => x.pic).length} on the slide's own picture), as on the screen; it says to choose «Save as PDF»`;
  console.log(`2) the file runs offline in the site's design and fonts: each of the ${N} slides one page with its explanation inside it (${onPic} on the slide's own picture, ${pts} points on the first; ${pinned} numbered), all of it inside the page; a point lights its line; no questions; the slide list, «كبّر», kept after a reload`);
  console.log(said2b);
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
  const stored = fs.readdirSync(edir).map((x) => fs.readFileSync(path.join(edir, x), 'utf8')).join(''); assert(!/"idea"|"questions"|"slides"|Cardiac|data:image/.test(stored), '3) on GitHub it is noise (encrypted)');      // (the data's own keys, in quotes: a 4-letter word turns up in 1 MB of random base64 by chance - «idea» did, once)
  const sctx = await b.newContext({ viewport: { width: 390, height: 844 } }); const s = await sctx.newPage(); s.on('pageerror', (e) => errs.push('short: ' + e.message));
  await s.route(/\/e\/[a-z0-9]+\.json/, async (r) => { await new Promise((res) => setTimeout(res, 900)); await r.continue().catch(() => { /* let go already: the unroute below, once the loading screen was seen */ }); });      // (a slow phone: the loading screen is seen)
  await s.goto(short); await s.waitForSelector('#qz-load svg .ck'); const ld = await s.evaluate(() => { const b = document.getElementById('qz-load'), r = b.getBoundingClientRect(); return { name: b.querySelector('.wm').textContent, st: b.querySelector('.st').textContent, full: r.width === innerWidth && r.height === innerHeight }; });
  assert(ld.name === 'كويزي' && /يفتح/.test(ld.st) && ld.full, '3) a link opening: كويزي\'s loading screen over the page ' + JSON.stringify(ld)); await s.unroute(/\/e\/[a-z0-9]+\.json/);
  await s.waitForSelector('#qs-xslide .qxs-ar', { timeout: 20000 }); assert.strictEqual(await s.locator('#qz-load').count(), 0, '3) gone once the explanation is there'); assert.strictEqual(await s.locator('.xdot').count(), N, '3) the link opens the whole explanation');
  await s.waitForSelector('#qs-xslide.pic', { timeout: 20000 });      // (the words first, from the link's own file - the slide written out; its picture read beside it, then the slide itself)
  assert(await s.evaluate(async () => { await document.fonts.ready; return getComputedStyle(document.body).backgroundColor === 'rgb(251, 246, 234)' && document.fonts.check('16px "IBM Plex Sans Arabic"', 'شرح'); }), '3) in the site\'s design (its stylesheet read by the link\'s page)');
  // 4) a phone
  assert(await noSideways(s), '4) nothing sideways on a phone'); if (SHOT) await s.screenshot({ path: SHOT + '-explain-phone.png' });
  await s.click('#qs-xzoom'); assert(await s.evaluate(() => { const r = document.getElementById('qs-xslide').getBoundingClientRect(); return r.height > r.width && r.width <= innerWidth + 1 && r.height <= innerHeight + 1; }), '4) a phone held upright: the big slide on its side'); await s.click('#qs-xclose');
  await s.evaluate(() => { window.print = () => { window.__printed = 1; }; }); await s.click('#qs-xpdf'); await s.waitForFunction(() => window.__printed === 1, null, { timeout: 60000 });
  assert(await s.locator('.qxs-print .qxs.pic').count() >= 1 && await noSideways(s), '4) the PDF from a short link: the slides\' pictures from their own files; still nothing sideways');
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
