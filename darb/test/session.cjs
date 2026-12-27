// The timer's own controls, ten more minutes tomorrow, and earlier weeks on the chart.
// Usage: node test/session.cjs <url> <shots dir> [width] [height] [dark]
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
  const wide = async (n) => { const o = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); ok(o <= 0, `${n}: no sideways scroll`); };
  await p.clock.install({ time: new Date(`${day(0)}T18:10:00`) });
  // A book with one subject, and sessions in this week and in earlier ones.
  const sun = -new Date(`${day(0)}T12:00:00`).getDay();
  await c.addInitScript(({ exam, tomorrow, today, weeks }) => {
    if (localStorage.getItem('darb:1')) return;
    const u = 1; const lec = (n, date, o = {}) => ({ id: `l${n}`, u, x: 0, kind: 'lec', lec: `l${n}`, subj: 's1', title: ['القلب', 'الرئة', 'الكبد'][n], n, o: 0, t: null, from: null, date, mins: 45, done: 0, doneOn: null, note: '', at: null, ...o });
    const ses = (i, date, mins) => ({ id: `x${i}`, u, x: 0, date, at: new Date(`${date}T17:00:00`).getTime(), mins, task: '', subj: 's1', title: '', label: 'التشريح', tree: 0, note: '', part: 0 });
    localStorage.setItem('darb:1', JSON.stringify({ v: 1, subjects: { s1: { id: 's1', u, x: 0, name: 'التشريح', tone: 1, exam, examAt: null, made: 1 } }, tasks: { l0: lec(0, today), l1: lec(1, tomorrow), l2: lec(2, weeks[1], { done: 1, doneOn: weeks[1] }) }, sessions: Object.fromEntries(weeks.map((d, i) => [`x${i}`, ses(i, d, [40, 90, 150][i])])), cards: {}, skips: {}, prefs: { name: 'سعد', u } }));
  }, { exam: day(12), tomorrow: day(1), today: day(0), weeks: [day(0), day(sun - 5), day(sun - 12)] });
  await p.goto(url); await p.waitForSelector('.station', { timeout: 8000 }); await p.clock.runFor(900);
  const time = () => p.locator('.timer-card .time').innerText();
  ok(await time() === '25:00', 'the timer starts at 25 minutes');
  await p.getByRole('button', { name: 'زد مدة تركيز' }).click(); await p.getByRole('button', { name: 'زد مدة تركيز' }).click(); ok(await time() === '35:00', 'two taps make it 35');
  await p.getByRole('button', { name: 'نقّص مدة تركيز' }).click(); ok(await time() === '30:00', 'one tap takes five off');
  await p.locator('.timer-card').scrollIntoViewIfNeeded(); await shot('s1-dial'); await wide('today');
  await p.locator('.timer-card .segment button').nth(1).click(); const rest = await time(); await p.getByRole('button', { name: 'زد مدة استراحة قصيرة' }).click(); ok(rest === '05:00' && await time() === '06:00', 'a short break moves by one minute');
  await p.locator('.timer-card .segment button').nth(0).click();
  for (let i = 0; i < 7; i++) await p.getByRole('button', { name: 'زد مدة تركيز' }).click();
  ok(await time() === '1:05:00', 'past an hour it shows the hours'); await shot('s2-hours'); await wide('hours');
  await p.locator('.scene-img .icon-btn').click(); await p.waitForSelector('.focus-panel'); await p.waitForTimeout(150); await shot('s3-focus'); 
  ok(await p.evaluate(() => { const r = document.querySelector('.focus-panel .knob').getBoundingClientRect(); const t = document.querySelector('.focus-panel').getBoundingClientRect(); return r.left >= t.left && r.right <= t.right && [...document.querySelectorAll('.focus-panel .knob > *')].every((e) => { const x = e.getBoundingClientRect(); return e.classList.contains('sr') || (x.left >= r.left - 1 && x.right <= r.right + 1); }); }), 'the dial stays inside the panel');
  await p.keyboard.press('Space'); await p.clock.runFor(1200); ok(/^1:04:5/.test(await p.locator('.focus-panel .time').innerText()), 'the space bar starts it in focus mode');
  await p.keyboard.press('Space'); await p.clock.runFor(300); ok(/متوقف/.test(await p.locator('.focus-panel .face-mode').innerText()), 'and stops it'); await p.keyboard.press('Escape');
  await p.locator('.timer-card').getByRole('button', { name: 'أنهِ الجلسة' }).click(); await p.clock.runFor(300);
  for (let i = 0; i < 8; i++) await p.getByRole('button', { name: 'نقّص مدة تركيز' }).click(); ok(await time() === '25:00', 'back at 25');
  // Away from the timer the space bar is the page's own.
  await p.evaluate(() => document.activeElement?.blur()); await p.keyboard.press('Space'); await p.clock.runFor(1200); ok(/^24:5/.test(await time()), 'the space bar starts it on the day\'s page');
  await p.goto(`${url}#stats`); await p.waitForSelector('.stat-grid'); await p.keyboard.press('Space'); await p.clock.runFor(400); ok(await p.locator('.mini .icon-btn').getAttribute('aria-label') === 'إيقاف مؤقت', 'on another page it is left alone');
  // The session ends; ten minutes on it tomorrow.
  await p.clock.runFor(25 * 6e4); await p.waitForSelector('#f-again'); await p.waitForTimeout(150); await shot('s4-finished');
  ok(/بكرة|الأحد|الاثنين|الثلاثاء|الأربعاء|الخميس|السبت|الجمعة/.test(await p.locator('label[for=f-again]').innerText()), 'the switch says when');
  await p.fill('#f-note', 'الصمام التاجي بشرفتين'); await p.locator('label[for=f-again]').click(); await p.locator('dialog .btn.go').click(); await p.clock.runFor(500);
  const again = await p.evaluate(() => Object.values(JSON.parse(localStorage.getItem('darb:1')).tasks).filter((t) => t.id.startsWith('again:')));
  ok(again.length === 1 && again[0].title === 'مراجعة القلب' && again[0].mins === 10 && again[0].date > day(0) && again[0].note === 'الصمام التاجي بشرفتين', 'one review of ten minutes, with the note in it');
  // Earlier weeks.
  await p.waitForSelector('.week'); const big = () => p.locator('.week-head .big-n').innerText(); const head = () => p.locator('.week-head h2').innerText();
  ok(await head() === 'هذا الأسبوع' && await p.getByRole('button', { name: 'الأسبوع اللي بعده' }).isDisabled(), 'the chart opens on this week');
  await p.locator('.week-head').scrollIntoViewIfNeeded(); await shot('s5-week');
  await p.getByRole('button', { name: 'الأسبوع اللي قبله' }).click(); ok(await head() === 'الأسبوع الماضي' && /1\sس\s30\sد/.test(await big()), `last week has its own total: ${await big()}`); ok(/وخلصت/.test(await p.locator('.week-head p').innerText()), 'and its lectures');
  await p.getByRole('button', { name: 'الأسبوع اللي قبله' }).click(); ok(/^من /.test(await head()), `an older week is named by its days: ${await head()}`); await shot('s6-older'); await wide('stats');
  ok(await p.getByRole('button', { name: 'الأسبوع اللي قبله' }).isDisabled(), 'it stops at the first week with a session');
  await p.getByRole('button', { name: 'الأسبوع اللي بعده' }).click(); await p.getByRole('button', { name: 'الأسبوع اللي بعده' }).click(); ok(await head() === 'هذا الأسبوع', 'and comes back');
  ok(!errs.length, `no errors on the page ${errs.join(' | ')}`);
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL OK'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('NOT OK stopped:', e.message.split('\n').slice(0, 4).join(' / ')); process.exit(1); });
