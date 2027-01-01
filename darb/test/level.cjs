// «كيف هي معك؟»: a lecture is done, the student says in one tap how it went, and its short reviews follow: the hard one tomorrow,
// the one they have down after a week. Whoever lets the question go by is left alone. The real page code, with a stand-in for the account.
// Usage: node test/level.cjs <url> <shots dir> [width] [height] [dark]
const account = require('./account.cjs');
const [,, url, out, W, H, dark] = process.argv;
(async () => {
  const { docs, NOW, ok, items, until, device, title, toasts, fits, end } = await account({ url, out, W, H, dark });
  const flat = (s) => s.replace(/[\u00a0\s]+/g, ' ').trim(); const SUN = +new Date(`${new Date(+NOW + ((7 - NOW.getUTCDay()) % 7) * 864e5).toISOString().slice(0, 10)}T09:10:00Z`); const at = (h) => new Date(SUN + h * 36e5); const iso = (n) => at(n * 24).toISOString().slice(0, 10); // a Sunday, the first day of the week
  const button = (p, name, exact = true) => p.getByRole('button', { name, exact }); const closed = (p) => p.waitForSelector('dialog[open]', { state: 'detached' }); const go = async (p, h, wait) => { await p.evaluate((x) => { location.hash = x; }, h); await p.waitForSelector(wait); }; const said = async (p) => flat(await toasts(p)); const shown = async (p) => flat(await p.locator('dialog[open]').last().innerText());
  const lecs = () => items('tasks').filter((t) => t.kind === 'lec' && !t.x).sort((a, b) => a.n - b.n); const revs = (key) => items('tasks').filter((t) => t.kind === 'rev' && !t.x && !t.done && t.refs.some((r) => r.lec === key)).map((t) => t.date).sort().join(); const first = () => lecs()[0]; const hush = () => docs.get('prefs')?.prefs.hush;
  const hide = async (p) => { await p.evaluate(() => document.querySelectorAll('.toast .icon-btn').forEach((b) => b.click())); await p.waitForTimeout(80); };

  // ---- a week of one subject, and the word after a lecture
  const p = await device('', at(0)); await p.locator('.hero').getByRole('button', { name: 'أضف مادة' }).click(); await p.waitForSelector('.week-line'); await p.locator('.week-line .name-in').first().fill('فسيولوجيا'); await p.locator('.week-line .stepper input').first().fill('4'); await button(p, 'وزّعها لي').click(); await closed(p); ok(await until(() => lecs().length === 4), 'four lectures', String(lecs().length)); await go(p, 'today', '.station'); await hide(p);
  await p.locator('.station .stone').first().click(); ok(await until(async () => /كيف المحاضرة 1 معك؟/.test(await said(p))), 'a lecture is done, and the page asks how it went', await said(p)); await fits(p, 'v1-ask'); ok(await p.locator('.toast.asks .toast-acts button').count() === 3, 'with three answers');
  ok(await until(() => hush() === 1) && !first().lv, 'until there is an answer nothing is written of it'); await button(p, 'صعبة').click();
  ok(await until(() => first().lv === 1 && first().lvOn === iso(0) && hush() === 0), 'one tap says it was hard', JSON.stringify(first())); ok(/سجّلتها صعبة عليك\. ترجع لك بكرة/.test(await said(p)), 'and it says when it comes back', await said(p)); ok(await until(() => revs(first().lec) === [iso(1), iso(3), iso(7)].join()), 'after one day, three and seven', revs(first().lec)); await fits(p, 'v2-said');
  await p.locator('.toast').getByRole('button', { name: 'تراجع' }).click(); ok(await until(() => !first().lv && revs(first().lec) === [iso(2), iso(7)].join()), 'it can be taken back, and the usual reviews return', `${first().lv} ${revs(first().lec)}`);

  // ---- in its own window
  await p.locator('.station.done .station-main').first().click(); await p.waitForSelector('.levels'); ok(await p.locator('.levels [aria-pressed=true]').count() === 0 && /كيف هي معك؟/.test(await shown(p)), 'its window has the three words too'); await p.locator('.levels').getByRole('button', { name: 'ضابطها' }).click(); ok(await until(() => first().lv === 3 && revs(first().lec) === iso(7)) && await p.locator('.levels .lv3[aria-pressed=true]').count() === 1, 'the one that is known comes back once, after a week', revs(first().lec)); await fits(p, 'v3-window');
  await p.locator('.levels').getByRole('button', { name: 'ضابطها' }).click(); ok(await until(() => !first().lv), 'a second tap takes it back'); await p.locator('.levels').getByRole('button', { name: 'صعبة' }).click(); ok(await until(() => first().lv === 1), 'and it can be changed'); await p.keyboard.press('Escape'); await closed(p);

  // ---- the subject shows which are hard, and nobody finds a test
  await go(p, 'path', '.subject button'); await p.locator('.subject button').first().click(); await p.waitForSelector('.dlg .station'); ok(await p.locator('.dlg .station .lv1').count() === 1 && await button(p, 'الصعبة عليك (1)').count() === 1, 'the subject shows which one is hard'); await button(p, 'الصعبة عليك (1)').click(); ok(await p.locator('.dlg .station').count() === 1, 'and shows only those when asked'); await fits(p, 'v4-subject'); await button(p, 'الكل').click(); ok(await p.locator('.dlg .station').count() === 4, 'and all of them again'); await p.keyboard.press('Escape'); await closed(p);

  // ---- a tablet that knows nothing of it yet
  const q = await device('', at(25)); await go(q, 'today', '.station'); ok(/مراجعة المحاضرة 1/.test(flat(await q.locator('.day-list').innerText())), 'tomorrow has the short review of the hard one'); await fits(q, 'v5-tomorrow');

  // ---- after a session of the timer, on a lecture taken before its day
  await q.locator('.station .stone').first().click(); await hide(q); await q.getByRole('button', { name: 'استبق بمحطة' }).first().click(); await q.waitForSelector('.day-list .station:not(.done)'); await hide(q); await q.locator('.timer-card').scrollIntoViewIfNeeded(); const sel = q.locator('.timer-card select'); if (await sel.count()) { const own = lecs()[1].id; await sel.selectOption(own).catch(() => sel.selectOption({ index: 1 })); }
  await q.locator('.timer-card').getByRole('button', { name: /^ابدأ/ }).first().click(); await q.clock.fastForward(25 * 6e4 + 3000); await q.waitForSelector('dialog[open]'); const fin = await shown(q); ok(/خلص/.test(fin) && !(await q.locator('dialog[open] .levels').count()), 'the session is over, and it asks nothing yet', fin.slice(0, 200));
  await q.locator('dialog[open] .switch').first().click(); ok(await q.locator('dialog[open] .levels').count() === 1, 'once the lecture is done too, it may be said there'); await q.locator('dialog[open] .levels').getByRole('button', { name: 'نص نص' }).click(); await fits(q, 'v6-finished'); await q.locator('dialog[open] .dlg-foot .btn').first().click(); await closed(q); ok(await until(() => lecs().some((t) => t.done && t.lv === 2)), 'and is kept', JSON.stringify(lecs().map((t) => [t.done ? 1 : 0, t.lv])));

  // ---- whoever lets the question go by is left alone
  await go(q, 'today', '.station'); await hide(q); const flip = async () => { const o = q.locator('.day-list .station:not(.done) .stone'); if (!await o.count()) { await q.locator('.day-list .station.done .stone').first().click(); await q.waitForTimeout(80); } await q.locator('.day-list .station:not(.done) .stone').first().click(); await q.waitForTimeout(120); };
  for (let i = 0; i < 9 && hush() !== 4; i++) await flip(); ok(await until(() => hush() === 4), 'after four without an answer it asks no more', String(hush())); await hide(q); await flip(); await q.waitForTimeout(150); ok(!/معك؟/.test(await said(q)), 'and a tick is only a tick', await said(q));
  await q.getByRole('button', { name: 'الإعدادات' }).first().click(); await q.waitForSelector('#s-ask', { state: 'attached' }); ok(!(await q.locator('#s-ask').isChecked()), 'the settings say so'); await q.locator('label:has(#s-ask)').scrollIntoViewIfNeeded(); await fits(q, 'v7-settings'); await q.locator('label:has(#s-ask)').click(); ok(await until(() => hush() === 0), 'and it can be asked again', String(hush())); ok(await title(q) !== '', 'the settings stay open');
  await end();
})().catch((e) => { console.log('STOPPED', String(e.message).slice(0, 600)); process.exit(1); });
