// node test/dawn.cjs <url> <folder for pictures>
// A focus session that runs through 4 am, when the study day changes. And the page left open overnight.
const { chromium } = require('playwright');
(async () => {
  const [, , url, out] = process.argv; const b = await chromium.launch(); const errs = []; const ok = (n, v, more = '') => { console.log(v ? 'ok' : 'NOT OK', n, v ? '' : more); if (!v) errs.push(n); };
  const open = async (at) => { const c = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce', timezoneId: 'Asia/Riyadh' }); await c.clock.install({ time: new Date(at) }); const p = await c.newPage(); p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text())); await p.goto(url); await p.waitForSelector('.hero h1'); await p.getByRole('button', { name: 'شوف مثال' }).click(); await p.waitForSelector('.station'); return p; };
  const book = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('darb:1')));
  const line = async (p) => `${(await p.locator('.hero').innerText()).replace(/\s+/g, ' ').slice(0, 170)}`;
  await Promise.all([(async () => {
    const p = await open('2026-12-29T03:50:00+03:00'); console.log('before 4:', await line(p)); const first = p.locator('.station:not(.done)').first(); const title = (await first.locator('strong').innerText()).trim(); await first.getByRole('button', { name: /ابدأ التركيز/ }).click(); await p.clock.runFor(5000); const t0 = (await book(p)).timer; console.log('timer on:', title, JSON.stringify(t0).slice(0, 200)); await p.screenshot({ path: `${out}/1.png` });
    await p.clock.runFor(12 * 60e3); console.log('at 4:02:', await line(p).catch(() => 'full focus')); const t1 = (await book(p)).timer; ok('the timer goes on through 4', t1?.until === t0.until && !t1.x, JSON.stringify(t1).slice(0, 200)); ok('and nobody is told they missed it', !/فاتتك/.test(await line(p)), await line(p)); await p.screenshot({ path: `${out}/2.png` });
    await p.clock.runFor(15 * 60e3); await p.waitForTimeout(200); const k = await book(p); const s = Object.values(k.sessions).filter((x) => !x.x).sort((x, y) => y.at - x.at)[0]; console.log('session:', JSON.stringify(s)); ok('counted for the night it began', s?.date === '2026-12-28' && s.mins === 25, JSON.stringify(s)); await p.screenshot({ path: `${out}/3.png` }); console.log('toast:', (await p.locator('.toast').allInnerTexts()).join(' | ').replace(/\s+/g, ' '));
  })(), (async () => {
    const p = await open('2026-12-28T22:00:00+03:00'); const n = await p.locator('.station').count(); console.log('evening:', n, await line(p)); await p.clock.runFor(8 * 3600e3); await p.waitForTimeout(300); console.log('6 am:', await p.locator('.station').count(), await line(p)); ok('the morning is a new day', /29\sديسمبر/.test(await line(p)), await line(p)); await p.screenshot({ path: `${out}/4.png` });
  })()]);
  await b.close(); console.log(errs.length ? 'PROBLEMS ' + errs.join(' | ') : 'ALL OK');
})().catch((e) => { console.log('STOPPED', e.message.slice(0, 500)); process.exit(1); });
