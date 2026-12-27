// The iPad's widget and the page as one: its running clock goes on here, the page has a place for it, and the schedule is sent over from there.
// The real page code, with a stand-in for the account around it. Usage: node test/link.cjs <url> <shots dir> [width] [height] [dark]
const account = require('./account.cjs');
const [,, url, out, W, H, dark] = process.argv;
(async () => {
  const { docs, state, NOW, ok, put, min36, items, until, device, title, hash, toasts, fits, end } = await account({ url, out, W, H, dark });
  const T0 = Math.floor(+NOW / 6e4) * 6e4; const sec36 = (at) => Math.ceil(at / 1000).toString(36); const face = (p) => p.locator('.focus-view .time').innerText(); const mode = (p) => p.locator('.face-mode').first().innerText();
  const go = (p, h) => p.evaluate((x) => { location.hash = x; }, h); const timer = () => docs.get('timer')?.timer; const kept = () => items('sessions').filter((s) => s.id.startsWith('widget:') && !s.x);
  const secs = (t) => t.split(':').reduce((n, x) => n * 60 + +x, 0); const near = (a, b, d = 3) => Math.abs(a - b) <= d;
  // A session of <mins> that began <ago> minutes ago, as the widget's clock links to it.
  const run = (mins, ago, key = '0', kind = '') => `run-${mins}${kind}-${min36(ago)}-${sec36(T0 - ago * 6e4 + mins * 6e4)}-${key}`;

  // Nothing about a widget where there is none.
  const p = await device(); await p.getByRole('button', { name: 'شوف مثال' }).click(); ok(await until(() => docs.has('widget')), 'the plan is in the account'); ok(!(await p.locator('.widget-card').count()), 'without a widget the page says nothing of one');
  const first = docs.get('widget').items.find((x) => x.kind === 'study' && !x.title.startsWith('مراجعة')); await p.context().close();

  // The running clock, on a browser that has to ask the account first.
  state.slow = 700; const q = await device(`#${run(50, 12, first.id)}`); ok(!(await q.locator('.focus-view').count()), 'it waits for the account'); await q.waitForSelector('.focus-view'); state.slow = 0;
  ok(near(secs(await face(q)), 38 * 60, 6), 'the same clock goes on: 38 of 50 minutes are left', await face(q)); ok(await mode(q) === 'تركيز من الودجت', 'and says where it is from', await mode(q)); const on = await q.locator('.focus-view .face-task').innerText(); ok(on.startsWith(`${first.subject}: `), 'and which subject it is on', on);
  ok(await until(() => timer()?.id === `widget:s${min36(12)}`) && !!timer().task, 'it is the timer of the account now, with its lecture'); ok(await hash(q) === '#today', 'and the address is the page itself again', await hash(q)); await fits(q, 'l1-focus');
  await q.reload(); await q.waitForSelector('.station'); await q.waitForTimeout(500); ok(!(await q.locator('.focus-view').count()) && await mode(q) === 'تركيز من الودجت', 'a reload does not open it again, and it runs on');
  await go(q, run(50, 12, first.id)); await q.waitForSelector('.focus-view'); ok(!/أنهيتها/.test(await toasts(q)) && !kept().length, 'the same tap again opens the same clock');

  // Pause, once told; then the end, here.
  await q.locator('.focus-view').getByRole('button', { name: /^(وقّف|توقف|إيقاف)/ }).first().click(); ok(await until(async () => /مؤقت الودجت يمشي لحاله/.test(await toasts(q))), 'a pause says that the widget runs on', await toasts(q)); ok(await until(() => timer()?.until === 0), 'the pause is in the account');
  await fits(q, 'l2-pause'); await q.locator('.focus-view').getByRole('button', { name: /^كمّل/ }).first().click(); ok(await until(() => timer()?.until > 0), 'and it goes on');
  await q.locator('.focus-view').getByRole('button', { name: /أنه/ }).first().click(); ok(await until(async () => /وأنهِ مؤقت الودجت منه/.test(await toasts(q))), 'ended here: the widget has to be ended there', await toasts(q)); ok(await until(() => kept().length === 1 && kept()[0].part === 1 && near(kept()[0].mins, 12, 1)), 'what was studied is kept once', JSON.stringify(kept().map((s) => [s.id, s.mins])));
  if (await q.locator('.focus-view').count()) await q.keyboard.press('Escape');

  // The widget's clock is tapped once more, although the session was ended here.
  await go(q, run(50, 12, first.id)); ok(await until(async () => /هذه الجلسة أنهيتها هنا قبل/.test(await toasts(q))), 'an ended one does not start on its own', await toasts(q)); ok(!(await q.locator('.focus-view').count()), 'and nothing opens');
  await q.locator('.toast').getByRole('button', { name: 'كمّلها' }).click(); await q.waitForSelector('.focus-view'); ok(near(secs(await face(q)), 38 * 60, 60), 'but can go on at a tap', await face(q)); await q.keyboard.press('Escape'); await q.waitForSelector('.focus-view', { state: 'detached' });

  // The page's clock saw it to its end: the widget's link then shows that one, in one window.
  await go(q, `log-50-${min36(-38)}-${first.id}`); await q.waitForTimeout(400); ok(!(await q.locator('dialog[open]').count()), 'an end in the future is no session yet');
  await q.clock.setSystemTime(new Date(T0 + 39 * 6e4)); await go(q, `log-50-${min36(-38)}-${first.id}`); await q.waitForSelector('dialog[open]'); await q.waitForTimeout(1600);
  ok(await q.locator('dialog[open]').count() === 1, 'one window, also when the page saw it end too', await title(q)); await fits(q, 'l3-both-ended'); ok(kept().length === 1 && kept()[0].mins === 50 && !kept()[0].part, 'and one session, the whole of it', JSON.stringify(kept().map((s) => s.mins)));
  ok(await until(() => !timer() || !!timer().x), 'no clock is left running'); await q.keyboard.press('Escape'); await q.waitForSelector('dialog[open]', { state: 'detached' }); await q.context().close();

  // Ended here after 20 minutes, while the widget's clock ran to its end: the student says which length holds.
  for (const [button, mins] of [[/خلّها مثل ما هي/, 20], [/عدّلها إلى/, 25]]) {
    const x = await device(mins === 20 ? `#${run(25, 20, first.id)}` : ''); if (mins === 20) await x.waitForSelector('.focus-view'); const id = `widget:s${min36(20)}`; const one = () => kept().filter((s) => s.id === id);
    if (mins === 20) { await x.locator('.focus-view').getByRole('button', { name: 'أنهِ الجلسة' }).click(); ok(await until(() => one().length === 1 && near(one()[0].mins, 20, 1) && one()[0].part === 1), 'ended here after 20 minutes', JSON.stringify(one())); }
    await x.clock.setSystemTime(new Date(T0 + 6 * 6e4)); await go(x, `log-25-${min36(-5)}-${first.id}`); await x.waitForSelector('dialog[open]'); ok(await title(x) === 'جلسة من الودجت' && /ومؤقت الودجت حسبها 25\sد/.test(await x.locator('dialog[open]').innerText()), 'the widget has 25: both are told', await x.locator('dialog[open]').innerText());
    if (mins === 20) await fits(x, 'l7-other-length'); await x.getByRole('button', { name: button }).click(); await x.waitForSelector('dialog[open]', { state: 'detached' }); await x.waitForTimeout(600); ok(one().length === 1 && near(one()[0].mins, mins, 0) && !one()[0].x, `it is one session of ${mins}`, JSON.stringify(one())); await x.context().close();
  }

  // A clock that waits, a break, and one that is over by the time the page is there.
  const r = await device(`#run-25p-${min36(20)}-${(9 * 60).toString(36)}-0`); await r.waitForSelector('.focus-view'); ok(await face(r) === '09:00' && /متوقف مؤقتًا/.test(await mode(r)), 'a paused clock waits here too', `${await face(r)} ${await mode(r)}`); await r.context().close();
  const s = await device(`#${run(5, 2, '0', 'b')}`); await s.waitForSelector('.focus-view'); ok(/استراحة/.test(await mode(s)) && near(secs(await face(s)), 180, 6), 'a break is a break', `${await mode(s)} ${await face(s)}`); await s.context().close();
  const u = await device(`#${run(25, 26)}`); await u.waitForSelector('dialog[open]'); ok(await title(u) === 'جلسة من الودجت', 'one that ended on the way is asked about', await title(u)); await u.getByRole('button', { name: 'لا تسجّلها' }).click(); await u.context().close();

  // Its place on the page: linked, behind after a change, sent, up to date.
  put('link', { v: 1, refresh: 'https://claude.ai/artifact/Test-123', daily: 83, fed: 0 }); const LATER = new Date(+NOW + 36e5); const v = await device('', LATER); await v.waitForSelector('.widget-card'); const card = () => v.locator('.widget-card').innerText();
  ok(/ودجت الآيباد/.test(await card()) && /مربوط/.test(await card()) && /تغيّر جدولك/.test(await card()), 'the page has a place for it, and says that it is behind', await card());
  const a = v.locator('.widget-card a'); ok(await a.getAttribute('href') === 'https://claude.ai/artifact/Test-123' && await a.getAttribute('target') === '_blank' && (await a.innerText()).trim() === 'حدّث الودجت', 'with the way to send the schedule'); ok((await a.boundingBox()).height >= 44, 'large enough for a finger');
  const middle = (d) => d.locator('.widget-card').evaluate((e) => e.scrollIntoView({ block: 'center' })); await middle(v); await fits(v, 'l4-card'); const sent = Math.floor(await v.evaluate(() => Date.now()) / 1000); await go(v, `fed-${sent.toString(36)}`); ok(await until(async () => /وصل جدولك للودجت/.test(await toasts(v))), 'back from there it says so', await toasts(v)); ok(await until(() => docs.get('link').fed === sent * 1000), 'the account knows'); ok(await until(async () => /يوصله لحاله كل فجر/.test(await card())), 'and the card is content', await card());
  await middle(v); await fits(v, 'l5-card-sent'); await v.clock.setSystemTime(new Date(+LATER + 9 * 6e4)); await v.locator('.day-list .station:not(.done) .stone').first().click(); ok(await until(async () => /تغيّر جدولك/.test(await card()), 9000), 'a new change makes it behind again', await card());
  await go(v, 'add'); ok(await until(async () => /جدولك موجود هنا/.test(await toasts(v))) && !(await v.locator('dialog[open]').count()), 'its invitation, when there are lectures already'); await v.context().close();

  // The student's present state: linked, and no lecture yet.
  docs.clear(); put('link', { v: 1, refresh: 'https://claude.ai/artifact/Test-123', daily: 83, fed: 0 }); const w = await device('#add'); await w.waitForSelector('.hero h1'); const top = () => w.locator('.hero').innerText(); ok(await until(async () => /وش بتنجز اليوم/.test(await top()) && /أضف مهمة/.test(await top()) && /أضف مادة/.test(await top())) && !(await w.locator('dialog[open]').count()), 'its invitation leads to the choice of a task or a subject', await top()); ok(await hash(w) === '#today', 'and the address is the page itself', await hash(w));
  ok(/ينتظر محاضراتك/.test(await w.locator('.widget-card').innerText()) && !(await w.locator('.widget-card a').count()), 'the card waits for them'); await fits(w, 'l6-empty'); await w.locator('.widget-card').getByRole('button', { name: 'أضف موادي' }).click(); await w.waitForSelector('dialog[open]'); ok(await title(w) === 'ارسم دربك', 'and leads there too');
  await end();
})().catch((e) => { console.log('STOPPED', e.message.slice(0, 900)); process.exit(1); });
