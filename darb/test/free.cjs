// No exam date anywhere: tasks alone, a subject at its own pace, a missed day, and being ahead.
// The real page code, with a stand-in for the account around it. Usage: node test/free.cjs <url> <shots dir> [width] [height] [dark]
const account = require('./account.cjs');
const [,, url, out, W, H, dark] = process.argv;
(async () => {
  const { docs, state, NOW, ok, items, until, device, title, fits, end } = await account({ url, out, W, H, dark });
  const DAY = 864e5; const hero = (p) => p.locator('.hero').innerText(); const main = (p) => p.locator('#main').innerText(); const go = async (p, h, wait) => { await p.evaluate((x) => { location.hash = x; }, h); await p.waitForSelector(wait); };
  const open = (p) => p.locator('.day-list .station:not(.done)'); const names = async (p) => (await p.locator('.day-list .station strong').allInnerTexts()).map((x) => x.replace(/\u00a0/g, ' ')); const iso = (n) => new Date(+NOW + n * DAY).toISOString().slice(0, 10);
  const lecs = () => items('tasks').filter((t) => t.kind === 'lec' && !t.x).sort((a, b) => a.n - b.n); const button = (p, name, exact = true) => p.getByRole('button', { name, exact });
  const close = async (p) => { await p.keyboard.press('Escape'); await p.waitForSelector('dialog[open]', { state: 'detached' }); };

  // ---- tasks alone
  const p = await device(); ok(/وش بتنجز اليوم/.test(await hero(p)) && /ما يحتاج موعد اختبار/.test(await hero(p)), 'the first words ask what gets done today, not for an exam', await hero(p)); await fits(p, 'r1-hello');
  const quick = p.locator('.quick input'); await quick.fill('حل الواجب | 20'); await quick.press('Enter'); await quick.fill('ترتيب الملاحظات'); await quick.press('Enter');
  ok((await names(p)).join() === 'حل الواجب,ترتيب الملاحظات', 'a task is its name and Enter', (await names(p)).join()); ok(await quick.inputValue() === '' && await quick.evaluate((e) => e === document.activeElement), 'and the line is ready for the next one');
  ok(await until(async () => /عندك اليوم مهمتين/.test(await hero(p))), 'the hoopoe counts them', await hero(p)); ok(await until(() => items('tasks').length === 2 && items('tasks').some((t) => t.mins === 20)), 'they are in the account, with their minutes');
  ok(!/اختبار/.test(await main(p)), 'no word of an exam on the day', (await main(p)).match(/.{0,30}اختبار.{0,30}/)?.[0]); await fits(p, 'r2-tasks');
  await quick.fill('   '); await quick.press('Enter'); ok((await names(p)).length === 2, 'an empty line adds nothing');
  await button(p, 'تراجع').first().click(); ok(await until(async () => (await names(p)).length === 1), 'and the last one can be taken back');
  await go(p, 'path', '.p-path .road-day'); ok(await p.locator('.road-day').count() === 1 && /عندك مهمة/.test(await main(p)) && !/اختبار|بوابة/.test(await main(p)), 'the road is there for tasks alone', (await main(p)).slice(0, 200)); await fits(p, 'r3-path');
  await go(p, 'today', '.station'); await open(p).locator('.stone').first().click(); ok(await until(async () => /خلّصت محطات اليوم/.test(await hero(p))), 'done is done'); ok(!(await button(p, 'استبق بمحطة').count()), 'with nothing ahead nothing more is offered');

  // ---- a task that was left is still to be done, and never called missed
  await quick.fill('قراءة'); await quick.press('Enter'); await until(() => items('tasks').some((t) => t.title === 'قراءة' && !t.x)); const z = await device('', new Date(+NOW + DAY)); await z.waitForSelector('.late');
  ok(/باقي لك مهمة من أمس/.test(await hero(z)) && /باقية من قبل/.test(await z.locator('.late').innerText()) && !/فات|اختبار/.test(await main(z)), 'a task left from yesterday is still to be done, not missed', (await main(z)).slice(0, 300)); await fits(z, 'r3b-left');
  await z.locator('.hero').getByRole('button', { name: 'انقلها لليوم' }).click(); ok(await until(async () => (await names(z)).join() === 'قراءة' && !(await z.locator('.late').count())), 'one button brings it to today', (await names(z)).join()); ok(/نقلتها لليوم/.test((await z.locator('.toast').allInnerTexts()).join()), 'and says so'); await open(z).locator('.stone').first().click(); await until(() => items('tasks').filter((t) => !t.x).every((t) => t.done)); await z.context().close();

  // ---- a subject without an exam
  await p.locator('.sec-acts').getByRole('button', { name: 'أضف مهمة' }).waitFor(); await go(p, 'path', '.p-path'); await button(p, 'أضف مادة').first().click(); await p.waitForSelector('dialog[open]'); await button(p, 'مادة كاملة أو اختبار').click(); await p.waitForSelector('.draft');
  ok(!(await p.locator('.draft input[type=date]').count()), 'the form shows no date'); await p.locator('.draft .name-in').fill('الكيمياء'); ok(await until(async () => await p.locator('.build-view .bar').count() > 5), 'a name is enough to see the days');
  ok(/على هالمشي تخلّصها/.test(await p.locator('.draft').innerText()), 'and when it ends'); await button(p, 'محاضرتين في اليوم').click(); ok(await button(p, 'محاضرتين في اليوم').getAttribute('aria-pressed') === 'true', 'another pace'); await fits(p, 'r4-builder');
  await button(p, 'لها اختبار').click(); ok(await p.locator('.draft input[type=date]').count() === 1, 'a date only for whoever has one'); await button(p, 'اعتمد الدرب').click(); ok(/حدّد موعد اختبار الكيمياء، أو خلّها على راحتك/.test(await p.locator('.draft').innerText()), 'which is asked for then');
  await button(p, 'على راحتي').click(); await button(p, 'اعتمد الدرب').click(); await p.waitForSelector('.subject'); const card = await p.locator('.subject').innerText(); ok(/على راحتك/.test(card) && /0 من 10/.test(card) && /تخلّصها/.test(card), 'the card says how it goes', card); ok(/على هالمشي تخلّص محاضراتك/.test(await main(p)), 'and the road when all is done');
  ok(await until(() => lecs().length === 10) && docs.size > 2 && !lecs().some((t) => t.from), 'ten lectures in the account'); const dated = lecs().map((t) => t.date); const each = (n) => dated.filter((d) => d === iso(n)).length; ok(each(1) === 2 && (each(0) === 2 || (each(0) === 1 && [4, 5].includes(new Date(iso(0)).getUTCDay()))), 'two a day (Thursday and Friday are short, and today has other tasks too)', dated.join()); await fits(p, 'r5-road');
  await p.locator('.subject button').first().click(); await p.waitForSelector('dialog[open]'); ok(/على راحتك، وتخلّصها/.test(await p.locator('dialog[open] header').innerText()), 'its window too', await p.locator('dialog[open] header').innerText()); await fits(p, 'r6-subject'); await close(p);

  // ---- a missed day, on another device: nothing is late, and looking writes nothing
  await until(() => docs.get('widget')?.items.length > 5); await p.waitForTimeout(300); const writes = state.writes; const q = await device('', new Date(+NOW + DAY)); await q.waitForSelector('.station'); ok(!/فات|تأخر|متأخر/.test(await main(q)) && !(await q.locator('.late').count()), 'after a missed day nothing is called missed', (await main(q)).slice(0, 260));
  ok((await names(q)).slice(0, 2).join() === 'المحاضرة 1,المحاضرة 2', 'today goes on where it stopped', (await names(q)).join()); ok(state.writes === writes || lecs()[0].date === iso(0), 'and only looking moves nothing in the account'); await fits(q, 'r7-next-day');
  await go(q, 'path', '.p-path .subject'); ok(!/متأخر|ناقص/.test(await main(q)), 'nor on the road'); await go(q, 'stats', '.track-list'); ok(/على راحتك/.test(await q.locator('.track-list').innerText()), 'nor in the statistics', await q.locator('.track-list').innerText()); await go(q, 'today', '.station');

  // ---- ahead
  for (let i = 0; i < 2; i++) await open(q).locator('.stone').first().click(); ok(await until(() => lecs().filter((t) => t.done).length === 2 && lecs()[2].date === iso(2)), 'the first tick writes down what had moved', lecs().map((t) => t.date).join());
  ok(/استبق بمحطة/.test(await hero(q)) && !/سابق/.test(await hero(q)), 'the day is done, and more is offered', await hero(q)); await q.locator('.hero').getByRole('button', { name: 'استبق بمحطة' }).click(); ok(await until(async () => (await names(q)).includes('المحاضرة 3')), 'the next lecture comes');
  ok(/جبت لك/.test((await q.locator('.toast').allInnerTexts()).join()), 'and it says so'); await open(q).locator('.stone').first().click(); ok(await until(async () => /وضعك كويس، سابق بمحاضرة/.test(await hero(q))), 'whoever is ahead hears it', await hero(q)); await q.waitForTimeout(700); await fits(q, 'r8-ahead');
  await q.locator('.end').getByRole('button', { name: 'استبق بمحطة' }).click(); await open(q).locator('.stone').first().click(); ok(await until(async () => /سابق بمحاضرتين/.test(await hero(q))), 'two'); await go(q, 'path', '.subject'); ok(/سابق بمحاضرتين/.test(await q.locator('.subject').innerText()) && !/مضغوط|زنقة/.test(await q.locator('.road-day').first().innerText()), 'on the road as well, and a full day that is done is not called tight', await q.locator('.road-day').first().innerText()); await fits(q, 'r9-road-ahead');
  await go(q, 'stats', '.track-list'); ok(/سابق بمحاضرتين/.test(await q.locator('.track-list').innerText()), 'and in the statistics'); await fits(q, 'r10-stats');
  const r = await device('', new Date(+NOW + 2 * DAY)); await r.waitForSelector('.hero h1'); ok(await until(async () => /وضعك كويس، سابق بمحاضرتين/.test(await hero(r)) && /لأنك سبقت/.test(await hero(r))), 'the next day is free, and it says why', await hero(r)); await fits(r, 'r11-free-day');

  // ---- taken early, not done: back to its day
  await r.locator('.hero').getByRole('button', { name: 'استبق بمحطة' }).click(); ok(await until(() => lecs()[4].date === iso(2) && lecs()[4].was === iso(3)), 'brought to today'); const s = await device('', new Date(+NOW + 3 * DAY)); await s.waitForSelector('.station'); ok((await names(s)).slice(0, 2).join() === 'المحاضرة 5,المحاضرة 6' && !(await s.locator('.late').count()), 'the day after, it is where it was', (await names(s)).join());

  // ---- an exam can be given later, and taken away
  await go(s, 'path', '.subject'); await s.locator('.subject button').first().click(); await button(s, 'عدّل المادة').click(); await s.waitForSelector('.draft'); await button(s, 'لها اختبار').click(); await s.locator('.draft input[type=date]').fill(iso(6)); await button(s, 'احفظ ووزّع').click(); await s.waitForSelector('.draft', { state: 'detached' }); await close(s);
  ok(await until(() => lecs().filter((t) => !t.done).every((t) => t.date < iso(6))) && /بوابة/.test(await main(s)), 'with an exam all of it comes before the gate', lecs().map((t) => t.date).join()); await fits(s, 'r12-dated');
  await s.locator('.subject button').first().click(); await button(s, 'عدّل المادة').click(); await s.waitForSelector('.draft'); await button(s, 'على راحتي').click(); await button(s, 'احفظ ووزّع').click(); await s.waitForSelector('.draft', { state: 'detached' }); await close(s); ok(await until(() => items('subjects').every((x) => !x.exam)) && !/بوابة/.test(await main(s)), 'and without it at its own pace again');

  // ---- several subjects pasted without a date, and one with
  await button(s, 'أضف مادة').first().click(); await button(s, 'عندي جدول، بألصقه').click(); await s.fill('#paste', `الأحياء 8 محاضرات\nالتاريخ 5 محاضرات\nالفيزياء ${iso(20)} 9 محاضرات`); await button(s, /أضف 3/, false).click(); ok(await s.locator('.draft').count() === 3 && await s.locator('.draft input[type=date]').count() === 1, 'pasted lines need no date'); await fits(s, 'r13-pasted');
  await button(s, 'اعتمد الدرب').click(); await s.waitForSelector('dialog[open]', { state: 'detached' }); ok(await s.locator('.subject').count() === 4 && /إلى آخر بوابة/.test(await main(s)), 'all four are on the road, the exam first', await s.locator('.subject').allInnerTexts().then((l) => l.join(' / '))); ok(/الفيزياء/.test(await s.locator('.subject').first().innerText()), 'the one with the exam leads'); await fits(s, 'r14-mixed');

  // ---- missed before an exam: that is still asked about
  const t = await device('', new Date(+NOW + 5 * DAY)); await t.waitForSelector('.late'); const late = await t.locator('.late').innerText(); ok(/الفيزياء/.test(late) && !/الأحياء|التاريخ|الكيمياء/.test(late), 'only what has an exam is asked about when it was missed', late); await fits(t, 'r15-late');
  await end();
})().catch((e) => { console.log('STOPPED', e.message.slice(0, 900)); process.exit(1); });
