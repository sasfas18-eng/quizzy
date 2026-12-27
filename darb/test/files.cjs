// Lecture files from start to end: chosen for a new subject, kept in the account, read beside the timer, made into
// cards, and removed. A stand-in plays Claude's file store.
// Usage: PDFJS=<pdfjs-dist 4.10.38 folder> node test/files.cjs <url> <shots dir> [width] [height] [dark]
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const [,, url, out, W = 1360, H = 900, dark = '0'] = process.argv; const PDFJS = process.env.PDFJS;
const p2 = (n) => String(n).padStart(2, '0'); const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
let fails = 0; const ok = (c, what, more = '') => { console.log(`${c ? 'ok ' : 'NOT OK'} ${what}${c ? '' : ` ${more}`}`); if (!c) fails++; };
const until = async (f, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return true; await new Promise((r) => { setTimeout(r, 50); }); } return false; };
const slides = (t, n, extra = '') => `<style>@page{size:254mm 142.9mm;margin:0}body{margin:0;font-family:sans-serif;direction:rtl}section{width:254mm;height:142.5mm;box-sizing:border-box;padding:12mm;break-after:page;overflow:hidden}h1{color:#1f3a63}li{font-size:6mm}</style>${Array.from({ length: n }, (_, k) => `<section>${extra || `<h1>${t}</h1><ul><li>شريحة ${k + 1}: ينقبض البطين الأيسر فيندفع الدم إلى الأبهر</li><li dir="ltr">Slide ${k + 1}: stroke volume is end diastolic volume minus end systolic volume</li></ul>`}</section>`).join('')}`;
const shim = () => {
  const err = (code) => Object.assign(new Error(code), { code }); const docs = new Map(); let next = () => {};
  const all = () => [...docs].map(([id, d]) => ({ id, exists: true, data: () => JSON.parse(d) })); const say = () => setTimeout(() => next({ metadata: { fromCache: false, hasPendingWrites: false }, docs: all() }), 5);
  const deep = (a, b) => { for (const [k, v] of Object.entries(b)) a[k] = v && typeof v === 'object' && a[k] && typeof a[k] === 'object' ? deep(a[k], v) : v; return a; };
  const col = (p) => ({ path: p, doc: (id) => ({ async set(b) { docs.set(id, JSON.stringify(b)); say(); }, async update(b) { if (!docs.has(id)) throw err('invalid_argument'); docs.set(id, JSON.stringify(deep(JSON.parse(docs.get(id)), b))); say(); } }), onSnapshot(f) { next = f; say(); return () => {}; } });
  const b64 = (blob) => new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result.split(',')[1]); f.readAsDataURL(blob); });
  window.shelfSays = null; window.shelfWait = 60;
  const kinds = {
    db: { collection: col }, user: { id: async () => 'u_test' },
    assets: { async upload(blob, o) { await new Promise((r) => { setTimeout(r, window.shelfWait); }); if (window.shelfSays) throw err(window.shelfSays); return { id: await window.__keep(await b64(blob), o.type), url: '', sizeBytes: blob.size, contentType: o.type }; }, async list() { return { assets: [], usage: await window.__usage() }; }, async delete(id) { return { deleted: await window.__toss(id) }; } },
    sample: { limits: async () => ({ images: { maxCount: 4 } }), json: async (q, o) => window.__ask(String(q), o?.images?.length || 0) },
    downloads: { save: async ({ filename, data }) => { await window.__save(filename, data.size); return { status: 'saved' }; } },
  };
  window.claude = { use: async (n) => kinds[n] || null };
};
(async () => {
  const b = await chromium.launch(); const maker = await b.newPage();
  const pdf = async (name, html) => { await maker.setContent(html); return { name, mimeType: 'application/pdf', buffer: await maker.pdf({ preferCSSPageSize: true, printBackground: true }) }; };
  const five = [await pdf('L2_Heart_sounds.pdf', slides('Heart sounds', 6)), await pdf('Lecture 1 - الدورة القلبية.pdf', slides('الدورة القلبية', 24)), await pdf('المحاضرة 3 - ضغط الدم.pdf', slides('ضغط الدم', 5))];
  await maker.setContent('<h1 style="font:60px sans-serif;padding:80px">صورة سبورة</h1>'); const shot64 = (await maker.screenshot()).toString('base64');
  const scan = await pdf('Lecture 4 - scanned.pdf', slides('', 2, `<img src="data:image/png;base64,${shot64}" style="width:100%">`)); await maker.close();
  const c = await b.newContext({ viewport: { width: +W, height: +H }, colorScheme: dark === '1' ? 'dark' : 'light', locale: 'ar-SA', isMobile: +W < 800, hasTouch: +W < 800, reducedMotion: 'reduce' });
  const kept = new Map(); const asked = []; const got = []; let cdn = true; let n = 0;
  await c.exposeFunction('__keep', (s, type) => { const id = `asset${++n}`; kept.set(id, { type, body: Buffer.from(s, 'base64') }); return id; }); await c.exposeFunction('__toss', (id) => kept.delete(id)); await c.exposeFunction('__usage', () => ({ files: kept.size, bytes: [...kept.values()].reduce((m, x) => m + x.body.length, 0), maxFiles: 100, maxBytes: 1e9 }));
  await c.exposeFunction('__ask', (q, pics) => { asked.push([q, pics]); return { cards: [{ q: 'وش ينقبض أول؟', a: 'البطين الأيسر' }, { q: 'Stroke volume?', a: 'EDV - ESV' }] }; }); await c.exposeFunction('__save', (name, size) => { got.push([name, size]); });
  await c.route('**/_blob/**', (r) => { const x = kept.get(decodeURIComponent(r.request().url().split('/_blob/')[1])); return x ? r.fulfill({ status: 200, contentType: x.type, body: x.body }) : r.fulfill({ status: 404, body: '' }); });
  await c.route(/cdn\.jsdelivr\.net|unpkg\.com/, (r) => { const m = /pdfjs-dist@4\.10\.38\/legacy\/build\/([\w.]+)/.exec(r.request().url()); return cdn && m && fs.existsSync(path.join(PDFJS, m[1])) ? r.fulfill({ status: 200, contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: fs.readFileSync(path.join(PDFJS, m[1])) }) : r.abort(); });
  await c.addInitScript(shim); const p = await c.newPage(); p.setDefaultTimeout(7000); const errs = [];
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/ERR_FAILED|404/.test(m.text())) errs.push(m.text()); });
  const shot = (name) => p.screenshot({ path: `${out}/${name}.png` }); const wide = async (what) => { const o = await p.evaluate(() => { const d = document.querySelector('dialog.reader') || [...document.querySelectorAll('dialog[open]')].pop(); return [document.documentElement.scrollWidth - document.documentElement.clientWidth, d ? d.scrollWidth - d.clientWidth : 0, d?.querySelector('.dlg-body') ? d.querySelector('.dlg-body').scrollWidth - d.querySelector('.dlg-body').clientWidth : 0]; }); ok(o.every((x) => x <= 0), `${what}: no sideways scroll`, o.join()); };
  const files = () => p.evaluate(() => Object.entries(localStorage).filter(([k, v]) => k.startsWith('darb') && v[0] === '{').flatMap(([, v]) => Object.values(JSON.parse(v).files || {})).filter((f) => !f.x));
  const drawn = () => p.evaluate(() => [...document.querySelectorAll('.sheet canvas')].filter((x) => x.width > 10).length);

  // a new subject from its files, in the afternoon, so that today still has room
  await p.clock.install({ time: new Date(`${day(0)}T16:10:00`) }); await p.goto(url); await p.waitForSelector('.hero h1'); await p.getByRole('button', { name: 'ابدأ دربك' }).click();
  await p.fill('.draft .name-in', 'الفسيولوجيا'); await p.fill('.draft input[type=date]', day(4));
  await p.setInputFiles('input[aria-label="عندي ملفات المحاضرات"]', five);
  ok(await p.inputValue('.draft textarea') === 'الدورة القلبية\nHeart sounds\nضغط الدم', 'names come from the files, in lecture order', JSON.stringify(await p.inputValue('.draft textarea')));
  ok(await p.locator('.draft .stepper input').first().inputValue() === '3', 'and so does their number'); await p.locator('.from-files').scrollIntoViewIfNeeded(); await shot('f1-draft'); await wide('the draft');
  await p.evaluate(() => { window.shelfWait = 700; }); await p.getByRole('button', { name: 'اعتمد الدرب' }).click(); await p.waitForSelector('.p-path .road');
  ok(await until(async () => /أرفع ملفاتك: 2 من 3/.test(await p.locator('.sending').innerText().catch(() => ''))), 'says how far the upload is'); await shot('f2-sending');
  ok(await until(async () => (await files()).length === 3), 'three files kept', String((await files()).length)); ok(await until(async () => /حفظت 3 ملفات مع محاضراتها/.test(await p.locator('.toasts').innerText())), 'and says so', await p.locator('.toasts').innerText());
  await p.evaluate(() => { window.shelfWait = 40; });
  // beside the timer on the first page
  await p.evaluate(() => { location.hash = 'today'; }); await p.waitForSelector('.timer-card'); const sel = p.locator('.timer-card select'); if (await sel.count()) await sel.selectOption({ index: 0 });
  ok(await until(async () => await p.locator('.timer-card .open-papers .btn').count() >= 1), 'the timer offers the lecture file'); await p.locator('.timer-card').scrollIntoViewIfNeeded(); await shot('f12-timer'); await wide('today');
  await p.locator('.timer-card .open-papers .btn').first().click(); ok(await until(async () => await drawn() >= 1), 'and opens it'); await p.locator('.read-shut').click(); await p.evaluate(() => { location.hash = 'path'; }); await p.waitForSelector('.subject button');
  // each with its own lecture
  await p.locator('.subject button').first().click(); await p.waitForSelector('.dlg .station'); ok(await p.locator('.dlg .station .meta svg').count() === 3, 'every lecture shows its file'); await shot('f3-subject'); await wide('the subject');
  await p.locator('.dlg .station-main').first().click(); await p.waitForSelector('.papers'); ok(/Lecture 1 - الدورة القلبية\.pdf/.test(await p.locator('.papers').innerText()), 'the first lecture has the first file'); await p.locator('.papers').scrollIntoViewIfNeeded(); await shot('f4-task'); await wide('the lecture');
  // reading, over the lecture's window
  await p.fill('#t-note', 'ملاحظة لم تُحفظ'); await p.locator('.paper').click(); ok(await until(async () => await drawn() >= 1), 'the file opens'); ok(/من 24/.test(await p.locator('.read-page').innerText()), 'and knows its pages'); await p.waitForTimeout(300); await shot('f5-read'); await wide('the reader');
  ok(await until(async () => /Slide 1: stroke/.test(await p.locator('.sheet-words').first().innerText())), 'its words can be copied, and read aloud', await p.locator('.sheet-words').first().innerText());
  const lit = await p.evaluate(() => { const x = document.querySelector('.sheet canvas'); const d = x.getContext('2d').getImageData(0, 0, x.width, x.height).data; let dark = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 128) dark++; return dark / (d.length / 4); }); ok(lit > 0.001 && lit < 0.5, 'the page is drawn, not blank', String(lit));
  const taken = await p.evaluate(() => { const l = [...document.querySelectorAll('.sheet-words')][0]; const r = document.createRange(); r.selectNodeContents(l); const s = getSelection(); s.removeAllRanges(); s.addRange(r); const d = new DataTransfer(); const e = new ClipboardEvent('copy', { bubbles: true, cancelable: true, clipboardData: d }); l.dispatchEvent(e); s.removeAllRanges(); return d.getData('text/plain'); }); ok(/الدورة القلبية\nشريحة 1: ينقبض البطين/.test(taken), 'Arabic is copied in its own order', JSON.stringify(taken));
  await p.fill('.read-page input', '20'); await p.keyboard.press('Enter'); ok(await until(async () => await p.inputValue('.read-page input') === '20' && await p.evaluate(() => (document.querySelectorAll('.sheet')[19].querySelector('canvas')?.width || 0) > 10)), 'jumps to a page', await p.inputValue('.read-page input'));
  ok(await drawn() < 14, 'pages far away are let go', String(await drawn()));
  const w0 = await p.locator('.sheet').nth(19).evaluate((x) => x.offsetWidth); await p.getByRole('button', { name: 'كبّر' }).click(); await p.getByRole('button', { name: 'كبّر' }).click(); const w1 = await p.locator('.sheet').nth(19).evaluate((x) => x.offsetWidth); ok(Math.abs(w1 / w0 - 1.5625) < 0.02, 'zooms in', `${w0} ${w1}`);
  ok(await until(async () => await p.inputValue('.read-page input') === '20'), 'and stays on the page', await p.inputValue('.read-page input')); await p.waitForTimeout(500); await shot('f6-zoom'); await wide('zoomed in');
  await p.keyboard.press('0'); await p.getByRole('button', { name: 'ورق داكن' }).click(); await p.waitForTimeout(400); await shot('f7-dark-paper'); await p.getByRole('button', { name: 'ورق داكن' }).click();
  // the timer beside it
  await p.locator('.read-time').click(); ok(await until(async () => /24:5\d/.test(await p.locator('.read-time').innerText())), 'the timer starts from here', await p.locator('.read-time').innerText());
  await p.getByRole('button', { name: 'نزّل الملف' }).click(); ok(await until(() => got.length === 1 && /الدورة القلبية\.pdf/.test(got[0][0])), 'the file can be taken out', JSON.stringify(got));
  ok(await until(async () => await p.locator('.reader .toast').isVisible()), 'and a message shows over the file'); await shot('f8-message'); await p.locator('.reader .toast .icon-btn').click();
  // cards from its pages
  await p.getByRole('button', { name: 'بطاقات من الصفحات' }).first().click(); await p.fill('.read-pick input >> nth=0', '2'); await p.fill('.read-pick input >> nth=1', '3'); await shot('f9-pick'); await wide('choosing pages'); await p.getByRole('button', { name: 'بطاقات منها' }).click(); await p.waitForSelector('#c-src');
  const src = await p.inputValue('#c-src'); ok(/الدورة القلبية\nشريحة 2: ينقبض البطين الأيسر فيندفع الدم إلى الأبهر/.test(src) && /Slide 3: stroke volume/.test(src) && !/شريحة 4/.test(src), 'the words of those pages are ready', src.slice(0, 200)); await shot('f10-cards');
  await p.getByRole('button', { name: 'جهّز البطاقات' }).click(); await p.waitForSelector('.ai-list'); await p.getByRole('button', { name: /أضف بطاقتين/ }).click(); ok(await p.locator('.reader').isVisible() && !await p.locator('.ai-list').count(), 'and then back to the file');
  await p.keyboard.press('Escape'); ok(await until(async () => !await p.locator('.reader').count()), 'closes'); ok(await p.inputValue('#t-note') === 'ملاحظة لم تُحفظ', 'the window under it kept what was typed'); ok(await until(async () => (await files()).find((f) => /القلبية/.test(f.name)).page === 20), 'the page is remembered', JSON.stringify((await files()).map((f) => f.page)));
  await p.locator('.paper').click(); ok(await until(async () => await p.locator('.read-page input').inputValue().catch(() => '') === '20'), 'and opens there again');
  await p.locator('.sheets').evaluate((x) => { x.scrollTop = x.scrollHeight; }); await p.waitForTimeout(300); await shot('f11-end'); ok(await p.locator('.read-page input').inputValue() === '24', 'the end is the last page'); await p.getByRole('button', { name: 'خلصت المحاضرة' }).click(); ok(await until(async () => !await p.locator('.reader').count()), 'finishing it closes the file'); await p.keyboard.press('Escape'); await p.keyboard.press('Escape');
  ok(await p.locator('dialog[open]').count() === 0, 'nothing is left open'); 
  // more files for a subject that is there already: one new lecture, one scanned; and the store says no
  await p.evaluate(() => { location.hash = 'path'; }); await p.waitForSelector('.subject button'); await p.locator('.subject button').first().click(); await p.setInputFiles('input[aria-label="الملفات"]', [scan, five[0], { name: 'virus.exe', mimeType: 'application/x-msdownload', buffer: Buffer.from('MZ') }]); await p.waitForSelector('.match'); await shot('f13-match'); await wide('matching');
  ok(await p.locator('.match select').nth(0).inputValue() === '' && /محفوظ من قبل/.test(await p.locator('.match li').nth(0).innerText()), 'a file kept before is left out', await p.locator('.match').innerText()); ok(await p.locator('.match select').nth(1).inputValue() === 'new', 'a fourth file is a new lecture'); ok(/تركت ملف واحد/.test(await p.locator('.dlg-body').innerText()), 'and what cannot be used is said');
  await p.evaluate(() => { window.shelfSays = 'quota_or_state'; }); await p.getByRole('button', { name: /احفظ ملف واحد/ }).click(); ok(await until(async () => /مساحة الملفات/.test(await p.locator('.toasts').first().innerText())), 'a full store is said plainly', await p.locator('.toasts').first().innerText()); await shot('f14-full');
  await p.evaluate(() => { window.shelfSays = null; }); await p.getByRole('button', { name: 'كمّلها' }).click(); ok(await until(async () => (await files()).length === 4), 'and the rest goes up when asked again');
  await p.waitForTimeout(200); ok(/scanned/.test(await p.locator('.dlg .stations').innerText()), 'the new lecture has its name', await p.locator('.dlg .stations').innerText());
  // scanned pages become pictures for Claude
  await p.locator('.dlg .station-main').last().click(); await p.locator('.paper').click(); await until(async () => await drawn() >= 1); await p.getByRole('button', { name: 'بطاقات من الصفحات' }).first().click(); await p.fill('.read-pick input >> nth=1', '2'); await p.getByRole('button', { name: 'بطاقات منها' }).click(); await p.getByText('صفحتين مصوّرتين').waitFor(); await shot('f15-scanned'); await p.getByRole('button', { name: 'جهّز البطاقات' }).click(); await p.waitForSelector('.ai-list'); ok(asked[asked.length - 1][1] === 2, 'scanned pages go as pictures', JSON.stringify(asked.map((x) => x[1]))); await p.keyboard.press('Escape'); await p.locator('.read-shut').click();
  // the session ends while a file is open
  await p.evaluate(() => { const s = document.querySelector('.toasts'); return s?.childElementCount; });
  // removing one, for good
  await p.getByRole('button', { name: /^احذف Lecture 4/ }).click(); await p.getByRole('button', { name: 'احذفه', exact: true }).click(); ok(await until(async () => (await files()).length === 3 && kept.size === 3), 'a file is removed for good', String(kept.size)); await p.keyboard.press('Escape'); await p.keyboard.press('Escape');
  // a file that is gone, and a reader that cannot be fetched
  const first = [...kept.keys()][0]; const saved = kept.get(first); kept.delete(first); await p.reload(); await p.waitForSelector('.p-path .road, .p-today .station'); cdn = false; const one = (await files()).find((f) => f.asset === first);
  await p.evaluate(() => { location.hash = 'path'; }); await p.waitForSelector('.subject button'); await p.locator('.subject button').first().click(); if (await p.locator('.dlg .more').count()) await p.locator('.dlg .more').first().click(); const at = ['الدورة القلبية', 'Heart sounds', 'ضغط الدم'].findIndex((t) => one.name.includes(t.replace(' ', '_')) || one.name.includes(t)); await p.locator('.dlg .station-main').nth(at).click(); await p.locator('.paper').click();
  ok(await until(async () => /ما عاد موجود/.test(await p.locator('.read-wait').innerText().catch(() => ''))), 'a missing file is said plainly', await p.locator('.reader').innerText()); await shot('f16-gone'); await p.locator('.read-shut').click(); kept.set(first, saved);
  await p.locator('.paper').click(); ok(await until(async () => /قارئ ملفات PDF/.test(await p.locator('.read-wait').innerText().catch(() => '')), 15000), 'without the reader there is still a way', await p.locator('.reader').innerText()); await shot('f17-no-reader'); cdn = true; await p.getByRole('button', { name: 'جرّب مرة ثانية' }).click(); ok(await until(async () => await drawn() >= 1), 'and it opens when asked again'); await p.locator('.read-shut').click(); await p.keyboard.press('Escape'); await p.keyboard.press('Escape');
  // the room they take, and leaving nothing behind
  await p.getByRole('button', { name: 'الإعدادات' }).click(); await p.locator('.shelf-room').scrollIntoViewIfNeeded(); ok(/3 ملفات/.test(await p.locator('.shelf-room').innerText()), 'the settings say how much room they take', await p.locator('.shelf-room').innerText()); await p.waitForTimeout(200); await shot('f18-room'); await wide('the settings');
  await p.getByRole('button', { name: 'احذف كل بياناتي' }).click(); ok(/3 ملفات لمحاضراتك، وهذه ما ترجع/.test(await p.locator('.verdict.crunch').innerText()), 'deleting everything says so', await p.locator('.verdict.crunch').innerText()); await p.getByRole('button', { name: 'احذف كل شي' }).click(); ok(await until(async () => kept.size === 0 && (await files()).length === 0), 'and takes the files too', String(kept.size));
  ok(!errs.length, 'no errors on the page', errs.slice(0, 5).join(' | ')); console.log(fails ? `${fails} FAILED` : 'ALL OK'); await b.close();
})().catch((e) => { console.log('STOPPED', String(e.stack || e).slice(0, 900)); process.exit(1); });
