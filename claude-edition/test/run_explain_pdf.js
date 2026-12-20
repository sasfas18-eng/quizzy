// node claude-edition/test/run_explain_pdf.js <dist> [designed.pdf] — the lecture's explanation on its slides: «📄 الشرح PDF» in the site (it took the place of
// «شارك الشرح», the owner: the PDF is what is shared), and the page of an explanation shared by a link before that (those links still open).
//  1) the explanation page has «📄 الشرح PDF» and no «شارك الشرح»: the PDF made on the device and saved at once, one page per slide (297 mm wide, 210 for an
//     upright slide); each page, as it was laid out before being drawn: THE SLIDE ITSELF at its full width (never made smaller) with the site's explanation
//     written inside it under the line it explains - every point, the idea, «تذكّر» and the terms on it - all of it inside the page, never a second page
//  2) a link sent before (its file made here as the site made it then): offline, each slide one page with all of its explanation in it, in the site's design;
//     a point pressed lights its line on the picture; next / previous / the slide list; where the reader was is kept; «كبّر الشريحة»
//  2b) «احفظ الشرح كله PDF» in that page: downloaded at once; a device that cannot make it gets its print window (one page per slide there too)
//  3) the owner's short link: the publish page takes the file, puts it ENCRYPTED on the site in several files (each under 1 MB), the link opens it anywhere;
//     taken down from the list, every file of it goes and the link says so
//  4) a phone: nothing scrolls sideways (also with the PDF laid out); the PDF from a short link has the pictures from their own files
//  5) (with designed.pdf, make_designed_pdf.py) slides MADE IN A TEMPLATE, in the site's PDF: each slide AS IT IS - never made smaller, no stripe of another
//     colour beside it, nothing of the page's own colour between its pieces - its explanation written in its openings on its own colours: inside the white
//     boxes of a coloured slide, inside its title's box, off a bar down its side, on the full highlighter on a dark slide; «تذكّر» on the slide after all of it
const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), os = require('os'), path = require('path'); const assert = require('assert');
const dist = process.argv[2]; const PDF = path.join(dist, 'corpus', 'cardiac.pdf'); const SHOT = process.env.QZ_SHOT; const DESIGNED = process.argv[3];
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.pdf': 'application/pdf' };
const serve = (dir, all) => http.createServer((q, r) => { let f = path.join(dir, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'Content-Type': all || mime[path.extname(f)] || 'application/octet-stream' }); r.end(d); } }); });
const capture = () => { const orig = window.claude.use; window.claude.use = async (n) => { const r = await orig(n); if (n === 'downloads' && r) return { save: async (x) => {
  if (/\.pdf$/.test(x.filename)) { const u8 = new Uint8Array(await x.data.arrayBuffer()); let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); window.__pdfs = (window.__pdfs || []).concat({ filename: x.filename, type: x.data.type, b64: btoa(s) }); }
  else window.__file = { filename: x.filename, text: await x.data.text() }; return r.save(x); } }; return r; }; };
// a PDF read: its pages (each one picture over the whole page, of the slide's shape), the pictures themselves
const readPdf = (buf) => { const s = buf.toString('latin1'), boxes = [...s.matchAll(/\/Type \/Page \/Parent 2 0 R \/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)].map((m) => [+m[1], +m[2]]);
  const jpegs = [...s.matchAll(/\/Filter \/DCTDecode \/Length (\d+) >>\nstream\n/g)].map((m) => buf.subarray(m.index + m[0].length, m.index + m[0].length + +m[1]));
  return { head: s.slice(0, 5), pages: (s.match(/\/Type\s*\/Page(?!s)/g) || []).length, boxes, jpegs, ok: jpegs.every((j) => j[0] === 0xff && j[1] === 0xd8 && j[j.length - 2] === 0xff && j[j.length - 1] === 0xd9) }; };
// how much of a page's picture is كويزي's highlighter and its ink (the explanation drawn on it, not an empty page)
const inkOf = (pg, jpeg) => pg.evaluate(async (b64) => { const im = new Image(); im.src = 'data:image/jpeg;base64,' + b64; await im.decode(); const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; const g = c.getContext('2d'); g.drawImage(im, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height).data; let hl = 0, ink = 0; const near = (k, r, gg, bb) => Math.abs(d[k] - r) < 28 && Math.abs(d[k + 1] - gg) < 28 && Math.abs(d[k + 2] - bb) < 28;
  for (let k = 0; k < d.length; k += 16) { if (near(k, 255, 216, 74)) hl++; else if (near(k, 15, 93, 80)) ink++; } return { w: c.width, h: c.height, hl: hl / (d.length / 16), ink: ink / (d.length / 16) }; }, Buffer.from(jpeg).toString('base64'));
const noSideways = (p) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
// the PDF's pages as they were laid out, read when the first of them is drawn (its picture made: toBlob at .88): for each, the slide's number, whether the slide
// is whole (every piece of its picture the page's full width, the page never wider than the slide's shape), all of it inside, where its words and its note are
const paperHook = () => { const orig = HTMLCanvasElement.prototype.toBlob; HTMLCanvasElement.prototype.toBlob = function (cb, type, q) {
  if (q === 0.88 && !window.__paper) { const frs = [...document.querySelectorAll('.qxs-print .qxs')];
    if (frs.length) window.__paper = frs.map((fr) => { const R = fr.getBoundingClientRect(), a = parseFloat(fr.style.getPropertyValue('--a')), ia = parseFloat(fr.style.getPropertyValue('--ia')) || 16 / 9, pic = fr.classList.contains('pic');
      const at = (e) => { const r = e.getBoundingClientRect(); return { l: (r.left - R.left) / R.width, r: (r.right - R.left) / R.width, t: r.top - R.top, b: r.bottom - R.top }; };
      const segs = [...fr.querySelectorAll('.qxs-seg')], bands = [...fr.querySelectorAll('.qxs-ins')], card = fr.querySelector('.qxs-card'), sig = fr.querySelector('.qxs-sig');
      return { p: +((sig && sig.textContent.match(/الشريحة (\d+)/)) || [0, 0])[1], pic, whole: !pic || (segs.length > 0 && segs.every((e) => Math.abs(e.getBoundingClientRect().width - R.width) < 1) && a <= ia + 0.001),
        fits: fr.querySelector('.qxs-in').offsetHeight <= fr.querySelector('.qxs-body').clientHeight, out: [...fr.querySelectorAll('.qxs-ar, .qxs-card li, .qxs-terms li, .qxs-sig')].filter((e) => { const r = e.getBoundingClientRect(); return r.top < R.top - 1 || r.bottom > R.bottom + 1; }).length,
        words: [...fr.querySelectorAll('.qxs-ar .qxs-hl')].map(at), bands: bands.length, solid: bands.filter((e) => e.classList.contains('solid')).length, rows: !pic || bands.every((e) => /url\(/.test(e.style.getPropertyValue('--row'))),
        card: card && at(card), rem: !!fr.querySelector('.qxs-tail .qxs-sig'), text: fr.textContent.replace(/[^\p{L}\p{N}]+/gu, '') }; }); }
  return orig.call(this, cb, type, q); }; };
// rows of a page's picture that are the page's own colour made red (its last rows aside: the page's rounding)
const redOf = (pg, jpeg) => pg.evaluate(async (b64) => { const im = new Image(); im.src = 'data:image/jpeg;base64,' + b64; await im.decode(); const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; const x = c.getContext('2d'); x.drawImage(im, 0, 0);
  const px = x.getImageData(0, 0, c.width, c.height).data, rows = []; for (let y = 0; y < c.height - 8; y++) { let n = 0; for (let k = 0; k < c.width; k += 2) { const o = (y * c.width + k) * 4; if (px[o] > 200 && px[o + 1] < 60 && px[o + 2] < 60) n++; } if (n > c.width / 32) rows.push(y); } return rows; }, Buffer.from(jpeg).toString('base64'));
// AN EXPLANATION SHARED BY A LINK BEFORE: its file, made from the explanation page as «شارك الشرح» made it then (the site's explanation at this level, each slide's
// picture at most 1280 px wide and where its lines are, the site's stylesheet and fonts inside)
const legacyFile = (pg) => pg.evaluate(async () => {
  const { api } = await import('./js/core.js'); const { pageHtml, inlineSiteCss } = await import('./js/sim_core.js'); const id = decodeURIComponent(location.hash.split('/')[2]);
  const lv = { 'ببساطة': 'simple', 'بعمق': 'deep', 'للاختبار': 'exam' }[(document.querySelector('.xlevels [aria-checked="true"]') || {}).textContent] || 'simple', d = await api('GET', `/api/explain/${id}`);
  const shrink = async (blob) => { const u = URL.createObjectURL(blob); try { const im = new Image(); im.src = u; await im.decode(); const k = Math.min(1, 1280 / im.naturalWidth); const c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.72); } finally { URL.revokeObjectURL(u); } };
  const slides = []; for (const s of d.slides) { const x = await api('POST', `/api/explain/${id}/slide`, { page: s.page_no, level: lv }); const r = await api('GET', `/api/explain/${id}/image/${s.page_no}`, undefined, { raw: true }); const b = await api('GET', `/api/explain/${id}/boxes/${s.page_no}`);
    slides.push({ p: s.page_no, img: r.ok ? await shrink(await r.blob()) : '', fig: !!(b && b.pic), lines: String(s.text || '').split('\n').map((l) => l.trim()).filter((l) => l && !/^\d{1,3}$/.test(l)), boxes: (b && b.boxes) || [],
      x: x ? { idea: x.idea || '', points: (x.points || []).map((q) => ({ ar: q.ar || '', quote: q.quote || '', pic: !!q.pic })), terms: (x.terms || []).map((q) => ({ en: q.en || '', ar: q.ar || '' })), remember: x.remember || [] } : null }); }
  const link = document.querySelector('link[rel=stylesheet][href*="app.css"]'), cssUrl = link ? link.href : new URL('css/app.css', location.href).href;
  const css = await inlineSiteCss(await (await fetch(cssUrl)).text(), async (nm) => { const r = await fetch(new URL('../fonts/' + nm, cssUrl)); return r.ok ? new Uint8Array(await r.arrayBuffer()) : null; });
  const shared = { v: 1, kind: 'explain', id: 'x' + Date.now().toString(36), title: d.title, level: lv, made: new Date().toISOString().slice(0, 10), slides };
  return { filename: `${d.title} - شرح.html`, text: pageHtml(d.title, shared, 'boot', css) }; });
const flat = (t) => String(t).replace(/[^\p{L}\p{N}]+/gu, '');      // (the letters only: a quotation's bullet is left out on the page)

(async () => {
  const srv = serve(dist); await new Promise((ok) => srv.listen(0, ok)); const base = `http://localhost:${srv.address().port}`; const b = await chromium.launch(); const errs = [];
  const runDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qz-xshare-')); require('child_process').execFileSync('node', [path.join(__dirname, '../../scripts/build_sim_runner.mjs'), path.join(runDir, 'sim')]);
  const rsrv = serve(runDir, 'text/html'); await new Promise((ok) => rsrv.listen(0, ok)); const SIMURL = `http://localhost:${rsrv.address().port}/sim/`;
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } }); await ctx.addInitScript({ path: path.join(__dirname, 'shim.js') }); await ctx.addInitScript(capture); await ctx.addInitScript(paperHook); await ctx.addInitScript((u) => { window.QZ_SIM_URL = u; }, SIMURL);
  const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(base + '/#/files'); await p.waitForSelector('#file', { state: 'attached', timeout: 20000 }); assert.strictEqual(await p.locator('#qz-boot').count(), 0, '0) the site\'s loading screen leaves with the first page'); await p.setInputFiles('#file', PDF); await p.waitForSelector('tbody tr a.fexplain', { timeout: 30000 });
  await p.click('tbody tr a[href^="#/files/"]'); await p.click('#explain-lecture'); await p.waitForSelector('.xidea', { timeout: 20000 }); await p.waitForSelector('.xready.all', { timeout: 30000 });
  const N = await p.locator('.xdot').count();
  // 1) «📄 الشرح PDF», no «شارك الشرح»
  assert.strictEqual(await p.locator('#x-share').count(), 0, '1) no «شارك الشرح» in the site (the PDF took its place)'); assert(!/شارك/.test(await p.textContent('.xhead')), '1) nothing in the page\'s head says it');
  await p.click('#x-pdf'); await p.waitForSelector('#xp-out #xs-pdf-done', { timeout: 120000 }); const got = await p.evaluate(() => window.__pdfs[0]), pdfBytes = Buffer.from(got.b64, 'base64'), pdf1 = readPdf(pdfBytes);
  assert(/ - شرح\.pdf$/.test(got.filename) && got.type === 'application/pdf' && pdf1.head === '%PDF-' && pdf1.ok, '1) a PDF file: ' + got.filename);
  const pmsg = await p.textContent('#xp-msg'); assert(/جاهز/.test(pmsg) && !/بدون شرح/.test(pmsg), '1) every slide explained: ' + pmsg);
  assert(pdf1.pages === N && pdf1.jpegs.length === N && pdf1.boxes.length === N, `1) one page per slide: ${pdf1.pages} of ${N}`);
  pdf1.boxes.forEach(([w, h], i) => { assert((Math.abs(w - 841.89) < 0.1) || (Math.abs(w - 595.28) < 0.1 && h > w), `1) page ${i + 1}: 297 mm wide (210 for an upright slide): ${w}x${h}`); });
  const ink1 = await inkOf(p, pdf1.jpegs[0]); assert(Math.max(ink1.w, ink1.h) >= 2000 && ink1.hl > 0.004 && ink1.ink > 0.001, '1) the explanation drawn on the page, in كويزي\'s highlighter and ink: ' + JSON.stringify(ink1));
  assert.strictEqual(await p.locator('.qxs-print').count(), 0, '1) nothing left behind in the site'); assert(await p.evaluate(() => !document.documentElement.classList.contains('qxs-paper-on')), '1) the site\'s own printing untouched');
  // each page as it was laid out: the slide whole, all of its explanation on it (compared with the site's explanation of it)
  const file = await legacyFile(p), data = JSON.parse(file.text.match(/window\.QSIM_FILE = (\{[^\n]*\});\n/)[1]), laid = await p.evaluate(() => window.__paper);
  assert(laid && laid.length === N && data.slides.length === N && data.slides.every((s) => s.x && s.x.idea), '1) every slide laid out, each with its explanation');
  data.slides.forEach((sl) => { const fr = laid.find((f) => f.p === sl.p); assert(fr, `1) slide ${sl.p} has its page`);
    assert(fr.whole && fr.fits && !fr.out && fr.rows && fr.rem, `1) slide ${sl.p}: the slide as it is, never smaller, all of it inside its one page, «تذكّر» on it ` + JSON.stringify({ whole: fr.whole, fits: fr.fits, out: fr.out, rows: fr.rows, rem: fr.rem }));
    assert(sl.x.points.every((pt) => fr.text.includes(flat(pt.ar).slice(0, 40))) && fr.text.includes(flat(sl.x.idea).slice(0, 30)), `1) slide ${sl.p}: every point of its explanation and its idea`);
    assert((sl.x.remember || []).every((r) => fr.text.includes(flat(r).slice(0, 30))) && (sl.x.terms || []).every((tm) => fr.text.includes(flat(tm.en))), `1) slide ${sl.p}: «تذكّر» and its terms`); });
  await p.locator('#modal-root button', { hasText: 'إغلاق' }).click();
  console.log(`1) «📄 الشرح PDF» (no «شارك الشرح»): ${pdf1.pages} pages at once, ${Math.round(pdfBytes.length / 1024)} KB - each the slide as it is (${laid.filter((f) => f.pic).length} on its own picture) with all of its explanation inside it, «تذكّر» and the terms on it; drawn in كويزي's highlighter and ink (${(ink1.hl * 100).toFixed(1)}% / ${(ink1.ink * 100).toFixed(1)}% of page 1)`);
  // 2) the file, offline
  const fpath = path.join(os.tmpdir(), 'qz-xshare-test.html'); fs.writeFileSync(fpath, file.text);
  const fctx = await b.newContext({ offline: true, viewport: { width: 1024, height: 768 } }); const f = await fctx.newPage(); f.on('pageerror', (e) => errs.push('file: ' + e.message));
  await f.goto('file://' + fpath); await f.waitForSelector('#qs-xslide .qxs-ar'); assert.strictEqual(await f.getAttribute('html', 'dir'), 'rtl', '2) right to left');
  assert(/شرح المحاضرة/.test(await f.title()), '2) the page is titled: ' + await f.title());
  // the SITE'S design: its stylesheet (paper colour, the brand's green) and its fonts, all inside the file
  const look = await f.evaluate(async () => { await document.fonts.ready; const b = getComputedStyle(document.body); return { bg: b.backgroundColor, font: b.fontFamily, plex: document.fonts.check('16px "IBM Plex Sans Arabic"', 'شرح'), kufi: document.fonts.check('700 16px "Reem Kufi"', 'شرح'), tag: getComputedStyle(document.querySelector('.qxs-ar')).color, qsim: !!document.querySelector('.qsim') }; });
  assert(look.bg === 'rgb(251, 246, 234)' && /IBM Plex Sans Arabic/.test(look.font) && look.plex && look.kufi && look.tag === 'rgb(15, 93, 80)' && !look.qsim, '2) the site\'s own design and fonts, not the simulator\'s: ' + JSON.stringify(look));
  assert.strictEqual(await f.locator('.qxs').count(), 1, '2) one page: the slide'); assert.strictEqual(await f.locator('.xexp, .xcheck, .xq, .xpoints').count(), 0, '2) no explanation beside it, no questions');
  assert.strictEqual(await f.locator('.xdot').count(), N, '2) one dot per slide in the strip');
  // EVERY slide: its page has the slide's own shape; every point of its explanation, the idea, «تذكّر» and the terms are in it; all of it inside the page
  let onPic = 0, pinned = 0;
  for (let i = 0; i < N; i++) { await f.click(`.xdot >> nth=${i}`); const sl = data.slides[i];
    if (sl.img && sl.boxes.length) await f.waitForSelector('#qs-xslide.pic');
    await f.waitForFunction((p) => { const fr = document.getElementById('qs-xslide'); return fr && fr.querySelector('.qxs-sig').textContent.includes('الشريحة ' + p); }, sl.p);
    const got = await f.evaluate(() => { const fr = document.getElementById('qs-xslide'), body = fr.querySelector('.qxs-body'), inn = fr.querySelector('.qxs-in'), R = fr.getBoundingClientRect(); const a = parseFloat(getComputedStyle(fr).getPropertyValue('--a'));
      const out = [...fr.querySelectorAll('.qxs-ar, .qxs-card li, .qxs-terms li, .qxs-sig')].filter((e) => { const r = e.getBoundingClientRect(); return r.top < R.top - 1 || r.bottom > R.bottom + 1; }).length;
      const ia = parseFloat(fr.style.getPropertyValue('--ia')), segs = [...fr.querySelectorAll('.qxs-seg')];      // (the slide's picture: at the page's full width, every piece of it; the page never wider than the slide's own shape)
      const whole = !fr.classList.contains('pic') || (segs.length > 0 && segs.every((e) => Math.abs(e.getBoundingClientRect().width - R.width) < 1) && a <= ia + 0.001);
      return { pic: fr.classList.contains('pic'), fits: inn.offsetHeight <= body.clientHeight, out, whole, shape: Math.abs(R.width / R.height - a) < 0.02, text: fr.textContent.replace(/[^\p{L}\p{N}]+/gu, ''), pins: fr.querySelectorAll('.qxs-pin').length, rem: !!fr.querySelector('.qxs-tail .qxs-sig') }; });
    assert(got.fits && !got.out && got.shape && got.whole && got.rem, `2) slide ${sl.p}: all of it inside its one page, the slide never made smaller, «تذكّر» on it ` + JSON.stringify({ fits: got.fits, out: got.out, shape: got.shape, whole: got.whole, rem: got.rem }));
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
  // «احفظ الشرح كله PDF»: the PDF made on the device and downloaded at once (no print window)
  await f.evaluate(() => { window.print = () => { window.__printed = (window.__printed || 0) + 1; }; });
  const [dl] = await Promise.all([f.waitForEvent('download', { timeout: 120000 }), f.click('#qs-xpdf')]); const pdfBuf = fs.readFileSync(await dl.path()), pdf3 = readPdf(pdfBuf), pdfPages = pdf3.pages;
  await f.waitForFunction(() => !document.getElementById('qs-xpdf').disabled); assert(/تم/.test(await f.textContent('#qs-xpdf-tip')) && await f.evaluate(() => !window.__printed), '2b) downloaded, no print window: ' + await f.textContent('#qs-xpdf-tip'));
  assert(pdf3.ok && pdfPages === N && pdf3.jpegs.length === N, `2b) the PDF: one page per slide, never more (${pdfPages} of ${N})`); assert.strictEqual(await f.locator('.qxs-print').count(), 0, '2b) nothing left behind');
  const ink3 = await inkOf(f, pdf3.jpegs[0]); assert(ink3.hl > 0.004 && ink3.ink > 0.001, '2b) the explanation drawn on the page: ' + JSON.stringify(ink3));
  // a device that cannot make it (its canvas gives no picture): its print window instead, every slide one page as on the screen
  await f.evaluate(() => { HTMLCanvasElement.prototype.toBlob = function (cb) { cb(null); }; }); await f.click('#qs-xpdf'); await f.waitForFunction(() => window.__printed === 1, null, { timeout: 60000 });
  assert(/Save as PDF/.test(await f.textContent('#qs-xpdf-tip')), '2b) it says what to choose in the print window'); assert.strictEqual(await f.locator('.qxs-print .qxs').count(), N, '2b) every slide laid out for the paper');
  assert.strictEqual(await f.locator('[id="qs-xslide"]').count(), 1, '2b) the page\'s own slide is still the only one with its id');
  const printBuf = await f.pdf({ preferCSSPageSize: true }); assert.strictEqual((printBuf.toString('latin1').match(/\/Type\s*\/Page(?!s)/g) || []).length, N, '2b) printed: one page per slide, never more');
  await f.emulateMedia({ media: 'print' });
  const paper = await f.evaluate(() => ({ main: getComputedStyle(document.querySelector('main')).display, fr: [...document.querySelectorAll('.qxs-print .qxs')].map((fr) => { const body = fr.querySelector('.qxs-body'), inn = fr.querySelector('.qxs-in'); return { fits: inn.offsetHeight <= body.clientHeight, pic: fr.classList.contains('pic'), sig: fr.querySelector('.qxs-sig').textContent, text: fr.textContent.replace(/[^\p{L}\p{N}]+/gu, '') }; }) }));
  await f.emulateMedia({ media: 'screen' });
  assert(paper.main === 'none' && paper.fr.every((x) => x.fits), '2b) on paper only the slides, each all inside its page: ' + JSON.stringify(paper.fr.map((x) => x.fits)));
  data.slides.forEach((sl, i) => { const x = paper.fr[i], flat = (s) => String(s).replace(/[^\p{L}\p{N}]+/gu, ''); assert(x.sig.includes('الشريحة ' + sl.p) && sl.x.points.every((pt) => x.text.includes(flat(pt.ar).slice(0, 40))) && x.text.includes(flat(sl.x.idea).slice(0, 30)), `2b) page ${i + 1} of the paper: slide ${sl.p} with all of its explanation`); });
  const said2b = `2b) «احفظ الشرح كله PDF»: downloaded at once, ${pdfPages} pages (${Math.round(pdfBuf.length / 1024)} KB), the explanation drawn on each; a device that cannot make it: its print window, each slide one page with all of it (${paper.fr.filter((x) => x.pic).length} on the slide's own picture)`;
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
  const [sdl] = await Promise.all([s.waitForEvent('download', { timeout: 120000 }), s.click('#qs-xpdf')]); const spdf = readPdf(fs.readFileSync(await sdl.path()));
  assert(spdf.ok && spdf.pages === N && await s.evaluate(() => window.QSIM_DATA.slides.every((x) => x.img || !x.imgf)) && await noSideways(s), '4) the PDF from a short link, on a phone: every page, the slides\' pictures read from their own files first; still nothing sideways');
  const lid = gh.puts[gh.puts.length - 1].replace('.json', ''); fs.writeFileSync(path.join(edir, lid + '.i99.json'), '{}'); fs.writeFileSync(path.join(edir, 'zz9other.json'), '{}');      // (a file a cut-off try left; another link's)
  await o.reload(); await o.waitForSelector('[id^=pub-del-]'); await o.click('[id^=pub-del-]'); await o.waitForFunction(() => !document.querySelector('[id^=pub-del-]'));
  assert.deepStrictEqual(fs.readdirSync(edir), ['zz9other.json'], '3) every file of it taken down - the one left behind too - and nothing else');
  assert(git.raced && git.takedowns.length === 1 && git.takedowns[0].length === parts + 2, '3) in ONE commit (made again when the branch had moved)'); fs.unlinkSync(path.join(edir, 'zz9other.json'));
  assert(/انحذف/.test(await o.textContent('#pub-gone')), '3) it says it is gone');
  const gone = await sctx.newPage(); await gone.goto(short); await gone.waitForSelector('#qs-message'); await gone.waitForFunction(() => /not on the site/.test(document.querySelector('#qs-message').textContent)); await gone.close();
  console.log(`3) the short link: the publish page took the file, ENCRYPTED in ${parts + 1} files (each under 1 MB) - the words ${Math.round(mainSize / 1024)} KB read first, the pictures ${Math.round(picSize / 1024)} KB beside them; opens anywhere with no account (كويزي's loading screen first, gone when it is there); taken down in one commit: every file gone (one a cut-off try left too), the link says so`);
  console.log('4) a phone: nothing scrolls sideways');
  await sctx.close(); await octx.close();
  // 5) slides made in a template, in the site's PDF (the page's own colour made red: none of it may show between the slide's pieces)
  if (DESIGNED) {
    const name = path.basename(DESIGNED, '.pdf'); if (await p.locator('#modal-root .modal-bg').count()) await p.locator('#modal-root button', { hasText: 'إغلاق' }).first().click(); await p.goto(base + '/#/files');
    await p.waitForSelector('#file', { state: 'attached' }); await p.setInputFiles('#file', DESIGNED);
    const row = p.locator('tbody tr', { hasText: name }); await row.locator('a.fexplain').waitFor({ timeout: 30000 }); await row.locator('a[href^="#/files/"]').first().click();
    await p.click('#explain-lecture'); await p.waitForSelector('.xidea', { timeout: 20000 }); await p.waitForSelector('.xready.all', { timeout: 60000 }); const DN = await p.locator('.xdot').count();
    await p.addStyleTag({ content: '.qxs-print .qxs{--sbg:rgb(255,0,0)!important}' }); await p.evaluate(() => { window.__paper = null; window.__pdfs = []; });
    await p.click('#x-pdf'); await p.waitForSelector('#xp-out #xs-pdf-done', { timeout: 120000 }); const dpdf = readPdf(Buffer.from((await p.evaluate(() => window.__pdfs[0])).b64, 'base64')), dl = await p.evaluate(() => window.__paper);
    assert(dpdf.ok && dpdf.pages === DN && dl && dl.length === DN && dpdf.boxes.every(([w]) => Math.abs(w - 841.89) < 0.1), '5) the PDF: a page per slide, each 297 mm wide (a page made longer too) ' + JSON.stringify(dpdf.boxes));
    const seen = {};
    for (let i = 0; i < DN; i++) { const g = dl[i]; g.red = g.pic ? await redOf(p, dpdf.jpegs[i]) : []; seen[g.p] = g; const lastWord = Math.max(...g.words.map((w) => w.b));
      assert(g.whole && g.fits && !g.out && g.rows && !g.red.length && g.card && g.card.t >= lastWord - 1, `5) slide ${g.p}: the slide as it is, nothing between its pieces, «تذكّر» on it after its explanation ` + JSON.stringify({ whole: g.whole, fits: g.fits, out: g.out, rows: g.rows, red: g.red.slice(0, 5), card: g.card, lastWord })); }
    const S2 = seen[2], S3 = seen[3], S4 = seen[4], S5 = seen[5]; assert(S2 && S3 && S4 && S5, '5) the four slides: ' + Object.keys(seen));
    assert(S2.words.concat([S2.card]).every((w) => w.l >= 0.19 && w.r <= 0.81) && !S2.solid, '5) a coloured slide: the explanation inside its white boxes, in كويزي\'s ink ' + JSON.stringify(S2.words));
    assert(S3.words[0].l >= 0.165 && S3.words[0].r <= 0.69 && !S3.solid, '5) the idea inside the title\'s own box ' + JSON.stringify(S3.words[0]));
    assert(S4.bands >= 2 && S4.solid === S4.bands, '5) a dark slide: the full highlighter under the words ' + JSON.stringify({ bands: S4.bands, solid: S4.solid }));
    assert(S5.words.every((w) => w.l >= 0.05) && !S5.solid, '5) a bar down its side: the explanation off it ' + JSON.stringify(S5.words.map((w) => w.l)));
    console.log(`5) slides made in a template (${DN}), in the site's PDF: each as it is - never smaller, nothing between its pieces - the explanation inside a coloured slide's white boxes, inside its title's box, off a bar down its side, on the full highlighter on a dark slide; «تذكّر» on the slide after it; pages ${dpdf.boxes.map(([w, h]) => `${Math.round(w)}x${Math.round(h)}`).join(', ')}`); }
  assert.deepStrictEqual(errs, []); await b.close(); srv.close(); rsrv.close(); console.log('explain pdf ok');
})().catch((e) => { console.error(e); process.exit(1); });
