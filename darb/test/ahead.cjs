// Far ahead in one day: what is done never weighs on the student, in no sentence, colour or toast; and the evening before an exam.
// The real page code, with a stand-in for the account around it. Usage: node test/ahead.cjs <url> <shots dir> [width] [height] [dark]
const account = require('./account.cjs');
const [,, url, out, W, H, dark] = process.argv;
(async () => {
  const { NOW, docs, ok, items, until, device, toasts, fits, end } = await account({ url, out, W, H, dark, sunday: true });
  const DAY = 864e5; const HOUR = 36e5; const iso = (n) => new Date(+NOW + n * DAY).toISOString().slice(0, 10); const flat = (s) => s.replace(/[\u00a0\s]+/g, ' ');
  const hero = async (p) => flat(await p.locator('.hero').innerText()); const main = async (p) => flat(await p.locator('#main').innerText()); const go = async (p, h, wait) => { await p.evaluate((x) => { location.hash = x; }, h); await p.waitForSelector(wait); };
  const button = (p, name) => p.getByRole('button', { name, exact: true }); const stone = (p) => p.locator('.day-list .station:not(.done) .stone').first(); const lecs = (s) => items('tasks').filter((t) => t.kind === 'lec' && !t.x && (!s || t.subj === s)).sort((a, b) => a.n - b.n);
  const SCOLD = /زحمة|زنقة|مضغوط|فوق طاقتك|ما بقي يوم|فات/; const add = async (p, line) => { const q = p.locator('.quick input'); await q.fill(line); await q.press('Enter'); };
  const bar = (p) => p.locator('.crowd .bar').first(); const said = async (p) => flat(await bar(p).getAttribute('title')); const green = (p) => bar(p).evaluate((b) => { const all = b.querySelector('.new'); const u = all?.querySelector('u'); return u ? Math.round((u.offsetHeight / all.clientHeight) * 100) : 0; });

  // ---- six lectures where one was asked for
  const p = await device(); await go(p, 'path', '.p-path'); await button(p, 'أضف مادة').first().click(); await button(p, 'مادة كاملة أو اختبار').click(); await p.locator('.draft .name-in').fill('الأحياء'); await p.locator('.build-view .bar').first().waitFor(); await button(p, 'اعتمد الدرب').click(); await p.waitForSelector('.subject');
  await go(p, 'today', '.station'); ok(/محاضرة \(45 د\)/.test(await hero(p)), 'one lecture today', await hero(p));
  for (let i = 0; i < 6; i++) {
    if (i) { await p.locator('.end, .hero').getByRole('button', { name: 'استبق بمحطة' }).first().click(); await stone(p).waitFor(); ok(/وضعك كويس/.test(await hero(p)) && !SCOLD.test(await hero(p)), `lecture ${i + 1} is taken, and no day is too heavy`, await hero(p)); }
    await stone(p).click(); const want = i < 1 ? /وضعك كويس/ : [, /سابق بمحاضرة/, /سابق بمحاضرتين/, /سابق بـ 3/, /سابق بـ 4/, /سابق بـ 5/][i]; ok(await until(async () => want.test(await hero(p))) && !SCOLD.test(await hero(p)), `lecture ${i + 1} is done, and he is told how far ahead he is`, await hero(p));
  }
  ok(/خلّصت محطات اليوم/.test(await hero(p)), 'the day is done'); await fits(p, 'a1-six');
  await go(p, 'path', '.crowd .bar'); ok(await green(p) === 100 && /، خالص$/.test(await said(p)) && /والأخضر خلّصته/.test(await main(p)), 'the whole of the day is green on the road', `${await green(p)} ${await said(p)}`);
  ok(!(await bar(p).locator('.crunch, .full').count()) && !SCOLD.test(await main(p).then((t) => t.replace('زحمة أيامك', ''))), 'and none of it is called heavy', await main(p)); await p.locator('.crowd').scrollIntoViewIfNeeded(); await fits(p, 'a2-road');

  // ---- one more thing on such a day
  await go(p, 'today', '.station'); await p.locator('.sec-acts').getByRole('button', { name: 'أضف مهمة' }).click(); await p.waitForSelector('dialog[open] .strip'); const first = flat(await p.locator('.strip button').first().innerText()); ok(/خالص/.test(first), 'the window calls today done, not full', first); await fits(p, 'a3-window'); await p.keyboard.press('Escape'); await p.waitForSelector('dialog[open]', { state: 'detached' });
  await add(p, 'قراءة فصل | 60'); ok(await until(async () => /باقي لك اليوم مهمة \(1 س\)/.test(await hero(p))) && !SCOLD.test(await hero(p)), 'only what is left is counted', await hero(p)); ok(/أضفتها لليوم/.test(await toasts(p)) && !SCOLD.test(await toasts(p)), 'and nobody is told that the day is over its time', await toasts(p));
  ok(/سالك/.test(await p.locator('.sec-head').first().innerText()), 'the day is still clear'); await go(p, 'path', '.crowd .bar'); const part = await green(p); ok(part > 75 && part < 90 && /، باقي 1 س$/.test(await said(p)), 'on the road the hour that is left stands on the green', `${part} ${await said(p)}`); await fits(p, 'a4-more');
  await go(p, 'today', '.station'); await stone(p).click(); await until(async () => /خلّصت محطات اليوم/.test(await hero(p)));

  // ---- after all that, an exam tomorrow
  await go(p, 'path', '.p-path'); await button(p, 'أضف مادة').first().click(); await p.locator('.draft .name-in').fill('الفيزياء'); await button(p, 'لها اختبار').click(); await p.locator('.draft input[type=date]').fill(iso(1)); const count = p.locator('.draft').getByRole('textbox', { name: /عدد المحاضرات/ }); await count.fill('3'); await count.blur();
  ok(await until(async () => /سالك/.test(await p.locator('.build-view').innerText())) && !/ما بقي يوم/.test(flat(await p.locator('dialog[open]').innerText())), 'three lectures before tomorrow still have today', flat(await p.locator('.build-view').innerText())); await fits(p, 'a5-tomorrow');
  await button(p, 'اعتمد الدرب').click(); await p.waitForSelector('dialog[open]', { state: 'detached' }); ok(await until(() => { const s = Object.values(docs.get('subjects').items).find((x) => x.name === 'الفيزياء'); return s && lecs(s.id).length === 3 && lecs(s.id).every((t) => t.date === iso(0)); }), 'all of them are on today');
  await go(p, 'today', '.station:not(.done)'); ok(/بكرة اختبار الفيزياء باقي لك اليوم 2 س 15 د\./.test(await hero(p)) && !SCOLD.test(await hero(p)), 'and the word on the evening before is what is left, not what was done', await hero(p));
  const night = await device('', new Date(+NOW + 7.6 * HOUR)); await night.waitForSelector('.station'); ok(!/ما بقي يوم/.test(await main(night)) && await night.locator('.day-list .station:not(.done)').count() === 3, 'near midnight they are still his to do', await hero(night)); await fits(night, 'a6-night');
  await stone(night).click(); ok(await until(async () => /باقي لك اليوم 1 س 30 د/.test(await hero(night))) && !/ما بقي يوم/.test(await main(night)), 'one done, two to go', await hero(night));

  // ---- the days after
  const q = await device('', new Date(+NOW + 2 * DAY)); await go(q, 'path', '.p-path .subject'); const card = flat(await q.locator('.subject', { hasText: 'الأحياء' }).innerText()); ok(/6 من 10 محاضرات سابق ب/.test(card), 'two days later what he gained is still his', card);
  await end();
})().catch((e) => { console.log('STOPPED', e.message.slice(0, 900)); process.exit(1); });
