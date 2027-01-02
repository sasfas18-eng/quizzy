// A student's first evening, driven in a real browser. Usage: node test/e2e.cjs <url> <shots dir> [width] [height] [dark]
const { chromium } = require('playwright');
const [,, url, out, W = 1360, H = 900, dark = '0'] = process.argv;
const p2 = (n) => String(n).padStart(2, '0');
const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
let fails = 0; const ok = (c, what) => { console.log(`${c ? 'ok ' : 'NOT OK'} ${what}`); if (!c) fails++; };
(async () => {
  const b = await chromium.launch();
  const c = await b.newContext({ viewport: { width: +W, height: +H }, colorScheme: dark === '1' ? 'dark' : 'light', locale: 'ar-SA', hasTouch: +W < 800 });
  const p = await c.newPage(); const errs = [];
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  const shot = (n, full = false) => p.screenshot({ path: `${out}/${n}.png`, fullPage: full });
  const wide = async (n) => { const o = await p.evaluate(() => { const w = document.documentElement.clientWidth; return [document.documentElement.scrollWidth - w, [...document.querySelectorAll('body *')].filter((e) => { const r = e.getBoundingClientRect(); if (!(r.width && (r.right > w + 1 || r.left < -1))) return false; for (let a = e.parentElement; a; a = a.parentElement) { const s = getComputedStyle(a); if (/auto|scroll|hidden|clip/.test(s.overflowX)) return false; } return !e.closest('svg'); }).slice(0, 4).map((e) => `${e.tagName}.${e.className}`)]; }); ok(o[0] <= 0 && !o[1].length, `${n}: no sideways scroll ${o[0] > 0 || o[1].length ? JSON.stringify(o) : ''}`); };
  await p.clock.install({ time: new Date(`${day(0)}T18:10:00`) });
  await p.goto(url); await p.waitForSelector('.hero h1'); await wide('empty');
  await p.locator('.hero').getByRole('button', { name: 'أضف مادة' }).click();
  // a timetable of exams, pasted into the week's sentence: these are whole subjects
  await p.locator('#w-say').evaluate((el, text) => { const d = new DataTransfer(); d.setData('text', text); el.focus(); el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); }, `التشريح ${day(9)} 9:00 14 محاضرة\nالفسيولوجيا ${day(13)} 12 محاضرة 50 دقيقة\nعلم الأدوية ${day(17)} ١٦ محاضرة`);
  ok(await p.locator('.draft').count() === 3, 'three subjects read from the pasted timetable');
  await p.waitForTimeout(200); await shot('1-builder'); await wide('builder');
  await p.getByRole('button', { name: 'اعتمد الدرب' }).click();
  await p.waitForSelector('.road-day'); await p.clock.runFor(900); await shot('2-path'); await shot('2-path-full', true); await wide('path');
  ok(await p.locator('.subject').count() === 3, 'three subjects on the road');
  // One subject: its lectures, the first two studied before, a name for the third, and undo.
  await p.locator('.subject button').first().click(); await p.waitForSelector('.so-far'); ok(await p.locator('dialog .station').count() === 14, 'a subject lists its lectures');
  await p.getByRole('button', { name: 'خلصت بعضها؟' }).click(); await p.locator('.known').getByRole('button', { name: /زيادة/ }).click(); await p.getByRole('button', { name: 'أشّرها ووزّع الباقي' }).click();
  ok(/2 من 14/.test(await p.locator('.so-far').innerText()), 'the first two count as done');
  await p.getByRole('button', { name: 'اكتب الأسماء' }).click(); await p.fill('#l-names', '\n\nالطرف العلوي'); await p.getByRole('button', { name: 'احفظ الأسماء' }).click();
  ok(await p.locator('dialog .station strong', { hasText: 'الطرف العلوي' }).count() === 1, 'a lecture takes its name'); await wide('subject'); await p.keyboard.press('Escape');
  for (let i = 0; i < 2; i++) { await p.locator('.toast button').first().click(); await p.clock.runFor(300); if (!i) await p.evaluate(() => window.scrollTo(0, 0)); }
  await p.goto(`${url}#today`); await p.waitForSelector('.station'); await p.clock.runFor(900); await shot('3-today'); await shot('3-today-full', true); await wide('today');
  const n = await p.locator('.day-list .station').count(); ok(n > 0, `${n} stations today`);
  await p.locator('.station .icon-btn.go').first().click(); await p.clock.runFor(1500);
  ok(/24:5\d/.test(await p.locator('.time').innerText()), 'the timer counts down');
  await p.locator('.scene-img .icon-btn').click(); await p.waitForSelector('.focus-panel'); await p.waitForTimeout(150); await shot('4-focus'); await p.keyboard.press('Escape');
  ok(await p.locator('.focus-panel').count() === 0, 'Escape leaves focus mode');
  await p.clock.runFor(25 * 60 * 1000 + 2000); await p.waitForSelector('dialog[open]'); await p.waitForTimeout(150); await shot('5-finished');
  ok(/زرعت شجرة/.test(await p.locator('dialog h2').innerText()), 'the session ends with a tree');
  await p.locator('#f-tick').check(); await p.fill('#f-note', 'العضلات الباسطة في الخلف'); await p.locator('dialog .btn.go').click(); await p.clock.runFor(500);
  ok(await p.locator('.station.done').count() === 1, 'the lecture is ticked'); ok(/استراحة/.test(await p.locator('.face-mode').innerText()), 'the break has started');
  await p.getByRole('button', { name: 'أنهِ الاستراحة' }).click();
  await p.goto(`${url}#cards`); await p.waitForSelector('.empty'); await p.getByRole('button', { name: 'أضف بطاقات' }).first().click(); await p.waitForTimeout(100);
  await p.getByRole('button', { name: 'عدة بطاقات' }).click(); await p.fill('#c-many', 'كم عدد عظام الجسم؟ | 206\nأكبر عظم؟ | عظم الفخذ\nوظيفة الغضروف؟ | يخفف الاحتكاك'); await shot('6-card'); await p.locator('dialog .btn.go').click();
  await p.clock.runFor(300); await shot('7-cards'); await wide('cards'); await p.getByRole('button', { name: 'راجعها' }).click(); await p.getByRole('button', { name: 'أظهر الجواب' }).click(); await p.waitForTimeout(100); await shot('8-review');
  for (let i = 0; i < 3; i++) { if (i) await p.getByRole('button', { name: 'أظهر الجواب' }).click(); await p.locator('.grade.calm').click(); }
  ok(/ثبّتّ/.test(await p.locator('.card-end h2').innerText()), 'the review ends'); 
  await p.goto(`${url}#forest`); await p.waitForSelector('.stage.ready'); await p.waitForTimeout(200); await shot('9-farm', true); await wide('farm'); ok(await p.locator('.plot-name.subject[aria-label*="شجرة"]').count() === 1, 'the tree stands on its subject\'s field');
  await p.goto(`${url}#stats`); await p.waitForSelector('.stat-grid'); await p.waitForTimeout(100); await shot('10-stats', true); await wide('stats');
  await p.getByRole('button', { name: 'الإعدادات' }).click(); await p.waitForTimeout(100); await shot('11-settings'); await p.keyboard.press('Escape'); ok(await p.locator('dialog').count() === 0, 'Escape closes a window');
  // three days away: the missed lectures are offered back
  await p.goto(`${url}#today`); await p.clock.setFixedTime(new Date(`${day(3)}T17:00:00`)); await p.reload(); await p.waitForSelector('.late'); await p.waitForTimeout(100); await shot('12-late'); ok(/فاتتك/.test(await p.locator('.hero h1').innerText()), 'the hoopoe tells about missed lectures');
  await p.locator('.hero .btn.glass').click(); await p.waitForTimeout(150); await shot('13-preview'); await p.locator('dialog .btn.go').click(); await p.waitForTimeout(100);
  ok(await p.locator('.late').count() === 0, 'nothing is late after spreading'); await shot('14-after');
  await p.locator('.toast button').first().click(); await p.waitForTimeout(100); ok(await p.locator('.late').count() === 1, 'undo brings the old schedule back');
  await p.locator('.station-main').first().click(); await p.waitForTimeout(150); await shot('15-task'); await p.keyboard.press('Escape');
  await p.goto(`${url}#path`); await p.getByRole('button', { name: 'أيامي وطاقتي' }).click(); await p.waitForTimeout(200); await shot('16-days');
  ok(!errs.length, `no page errors ${errs.slice(0, 5).join(' | ')}`); console.log(fails ? `${fails} FAILED` : 'ALL OK'); await b.close();
})().catch((e) => { console.log('STOPPED', e.message.split('\n').slice(0, 6).join('\n')); process.exit(1); });
