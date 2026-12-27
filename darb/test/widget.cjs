// The iPad's widget and the page: the schedule left in the account, and what the widget's links do here.
// The real page code, with a stand-in for the account around it. Usage: node test/widget.cjs <url> <shots dir> [width] [height] [dark]
const account = require('./account.cjs');
const [,, url, out, W, H, dark] = process.argv;
(async () => {
  const { docs, state, NOW, ok, min36, items, until, device, title, hash, fits, end } = await account({ url, out, W, H, dark });
  const sync = (p) => until(async () => (await p.evaluate(() => document.querySelector('.sync').className)).includes('synced'));

  const p = await device(); ok(await sync(p), 'the page joins the account'); await p.waitForTimeout(3000); ok(!docs.has('widget') && state.writes === 0, 'someone who only looks leaves nothing in it');
  await p.getByRole('button', { name: 'شوف مثال' }).click(); ok(await until(() => docs.has('widget')), 'the schedule follows a moment after the plan');
  const feed = () => docs.get('widget'); const open = items('tasks').filter((t) => !t.done); const today = feed().days[0].day;
  ok(feed().items.length === 20 && feed().items[0].day === today && feed().items.filter((x) => x.kind === 'exam').length === 2 && feed().items.some((x) => x.kind === 'free'), 'today comes first, and the two exams are in it', JSON.stringify(feed().items.map((x) => [x.kind, x.day])));
  await p.locator('.day-list .station:not(.done) .stone').first().click(); await p.evaluate(() => { Object.defineProperty(document, 'hidden', { get: () => true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  ok(await until(() => feed().items.filter((x) => x.day === today && x.kind !== 'exam').length < open.filter((t) => t.date === today).length, 1500), 'a tick goes along at once when the page is left');
  const writes = state.writes; await p.waitForTimeout(3200); ok(state.writes - writes <= 1, 'and then it is quiet', `${state.writes - writes}`);
  await p.evaluate(() => { delete document.hidden; });

  // A lecture, opened by a browser that has to ask the account first.
  state.slow = 900; const first = feed().items.find((x) => x.kind !== 'exam' && x.day > today && !x.title.startsWith('مراجعة')); const q = await device(`#open-${first.id}`);
  ok(!(await q.locator('dialog[open]').count()) && /لحظة/.test(await q.locator('.hero h1').innerText()), 'it waits for the account'); await q.waitForSelector('dialog[open]');
  const named = await title(q); ok(first.title.split(' (')[0] === named, 'then the lecture opens', `${named} / ${first.title}`); ok(await hash(q) === '#today', 'and the address is the page itself again', await hash(q)); state.slow = 0; await fits(q, 'w1-open');
  await q.keyboard.press('Escape'); await q.waitForSelector('dialog[open]', { state: 'detached' }); ok((await q.locator('.pick select').evaluate((s) => s.selectedOptions[0].textContent)).includes(named), 'the timer is set to it');
  await q.reload(); await q.waitForSelector('.station'); await q.waitForTimeout(400); ok(!(await q.locator('dialog[open]').count()), 'a reload does not open it again');
  const exam = feed().items.find((x) => x.kind === 'exam'); await q.evaluate((h) => { location.hash = h; }, `open-${exam.id}`); await q.waitForSelector('dialog[open]'); ok(await title(q) === exam.subject, 'an exam opens its subject, on a page that was already open'); await q.keyboard.press('Escape'); await q.waitForSelector('dialog[open]', { state: 'detached' });
  await q.evaluate(() => { location.hash = 'forest'; }); await q.waitForSelector('.p-forest'); await q.evaluate(() => { location.hash = 'open-zzzz'; }); ok(await until(async () => /ما لقيت/.test(await q.locator('.toast').allInnerTexts().then((l) => l.join()))), 'a lecture that is gone is said so'); ok(await hash(q) === '#today', 'and the page is the day');

  // One session.
  const n = items('sessions').length; const link = `log-50-${min36(4)}-${first.id}`; await q.evaluate((h) => { location.hash = h; }, link); await q.waitForSelector('dialog[open]');
  ok(await title(q) === 'جلسة من الودجت' && /50/.test(await q.locator('dialog[open] header p').innerText()), 'a session is asked about, not kept on its own'); ok(items('sessions').length === n, 'nothing is written yet');
  ok((await q.locator('#w-0').evaluate((s) => s.selectedOptions[0].textContent)).includes(named), 'with its lecture chosen'); await fits(q, 'w2-session');
  await q.locator('dialog[open] .switch').first().click(); await q.fill('#w-note', 'أهم فكرة'); await q.getByRole('button', { name: 'سجّلها', exact: true }).click(); await q.waitForSelector('dialog[open]', { state: 'detached' });
  ok(await until(() => items('sessions').some((s) => s.id.startsWith('widget:') && s.mins === 50 && s.note === 'أهم فكرة' && !s.part && s.subj)), 'then it is in the account with its note'); const lecture = items('sessions').find((s) => s.id.startsWith('widget:')).task; ok(await until(() => items('tasks').find((t) => t.id === lecture).done > 0), 'and the lecture is ticked');
  ok(await until(async () => /انحفظت/.test((await q.locator('.toast').allInnerTexts()).join())), 'it says so'); await q.screenshot({ path: `${out}/w3-kept.png` });
  await q.evaluate((h) => { location.hash = h; }, link); await q.waitForSelector('dialog[open]'); ok(await title(q) === named && await until(async () => /مسجّلة عندك/.test((await q.locator('dialog[open] .toast').allInnerTexts()).join())), 'the same link again shows the kept one', await title(q)); await q.keyboard.press('Escape'); await q.waitForSelector('dialog[open]', { state: 'detached' });
  ok(items('sessions').filter((s) => s.id.startsWith('widget:')).length === 1, 'and keeps it once');

  // Several, of which one is known.
  const other = feed().items.filter((x) => x.kind !== 'exam')[2]; await q.evaluate((h) => { location.hash = h; }, `log-25p-${min36(2)}-${other.id}-180-${min36(200)}-0-${link.slice(4)}`); await q.waitForSelector('dialog[open]');
  ok(await title(q) === 'جلسات من الودجت' && (await q.locator('dialog[open] select').count()) === 2, 'only the two that are new are asked about'); await fits(q, 'w4-several');
  await q.selectOption('#w-1', 'no'); await q.getByRole('button', { name: 'سجّل جلسة' }).click(); ok(await until(() => items('sessions').filter((s) => s.id.startsWith('widget:') && !s.x).length === 2 && items('sessions').filter((s) => s.id.startsWith('widget:') && s.x).length === 1), 'one is kept, the other turned down'); ok(items('sessions').find((s) => s.mins === 25 && s.id.startsWith('widget:')).part === 1, 'a session ended early is a sapling');
  await q.locator('.toast').getByRole('button', { name: 'تراجع' }).click(); ok(await until(() => items('sessions').filter((s) => s.id.startsWith('widget:') && !s.x).length === 1), 'and it can be taken back');
  await q.evaluate((h) => { location.hash = h; }, `log-50-${min36(1)}-0`); await q.waitForSelector('dialog[open]'); ok(await q.locator('#w-0').inputValue() === 'free' && !(await q.locator('dialog[open] .switch').count()), 'a session without a lecture is free study'); await q.getByRole('button', { name: 'لا تسجّلها' }).click(); await q.waitForSelector('dialog[open]', { state: 'detached' }); ok(await until(() => items('sessions').filter((s) => s.id.startsWith('widget:') && !s.x).length === 1), 'and can be left out');

  // A third device whose day is already tomorrow: each of the three leaves its own schedule after a change at most, and none answers another.
  const r = await device('', new Date(+NOW + 864e5)); ok(await sync(r), 'a device that is a day ahead joins'); await r.waitForTimeout(3000); const left = state.left;
  await q.locator('.day-list .station:not(.done) .stone').first().click(); await q.waitForTimeout(6500); const after = state.left; ok(after - left >= 1 && after - left <= 3, 'a change is followed by one schedule from each at most', `${after - left}`);
  await q.waitForTimeout(3500); ok(state.left === after, 'and then all are quiet', `${state.left - after}`); await r.context().close();

  // Everything deleted: the schedule is emptied too.
  await q.getByRole('button', { name: 'الإعدادات' }).click(); await q.getByRole('button', { name: 'احذف كل بياناتي' }).click(); await q.getByRole('button', { name: 'احذف كل شي' }).click(); ok(await until(() => feed().items.length === 0 && feed().days.every((d) => !d.load)), 'when all is deleted the schedule is emptied too');
  await end();
})().catch((e) => { console.log('STOPPED', e.message.slice(0, 900)); process.exit(1); });
