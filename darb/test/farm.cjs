// The farm on a screen: one land for all the work, the same on two devices. A session that ends plants its tree at once, and its window
// leads there. Then its days, the stretches of time, a tree that is tapped, the light on it, and the frond of the logo that is lit when
// a day is done. Usage: node test/farm.cjs <url> <shots dir> [width] [height] [dark]
const account = require('./account.cjs');
const [,, url, out, W, H, dark] = process.argv;
(async () => {
  const { docs, put, NOW, ok, items, until, device, fits, title, hash, end } = await account({ url, out, W, H, dark, sunday: true });
  const flat = (s) => s.replace(/[\u00a0\s]+/g, ' ').trim(); const button = (p, name, exact = true) => p.getByRole('button', { name, exact }); const read = (sel) => async (p) => flat(await p.locator(sel).innerText());
  const ready = (p) => p.waitForSelector('.stage.ready', { timeout: 30000 }); const go = async (p, to) => { await p.evaluate((x) => { location.hash = x; }, to); await p.waitForSelector(`.p-${to}`); }; const head = read('.farm-top .page-head p'); const when = read('.farm-step p'); const day = read('.days-say');
  const lit = (p) => p.locator('.brand .mark .frond').evaluateAll((l) => l.map((f) => +f.classList.contains('on')).join('')); const today = new Date(NOW).getUTCDay(); const closed = (p) => p.waitForSelector('dialog[open]', { state: 'detached' }); const stretch = (p, name) => p.locator('.farm-when').getByRole('button', { name, exact: true });

  // An empty farm, and the address it had before.
  const a = await device(); await a.evaluate(() => { location.hash = 'forest'; }); await a.waitForSelector('.p-farm'); await ready(a); ok(/تنزرع شجرتها هنا/.test(await head(a)) && await when(a).then((s) => /^هذا الشهر/.test(s)), 'an empty farm, and what makes it grow', `${await head(a)} ${await when(a)}`); ok(!(await a.locator('.days').count()), 'and no days to walk through');
  ok(await stretch(a, 'الشهر اللي قبل').isDisabled() && await stretch(a, 'الشهر اللي بعد').isDisabled(), 'there is no month before it, nor after'); ok(await lit(a) === '1111111', 'the logo is lit whole while there is nothing to say', await lit(a)); await fits(a, 'f0-empty');

  // Another device adds subjects while this one looks at the farm: it stays one land, which belongs to all of them.
  const b = await device(); await b.locator('.hero').getByRole('button', { name: 'أضف مادة' }).click(); await b.waitForSelector('.week-line');
  for (const [i, name, n] of [[0, 'الكيمياء', 6], [1, 'الإحصاء', 7]]) { const line = b.locator('.week-line').nth(i); await line.locator('.name-in').fill(name); const c = line.locator('.how-many input'); await c.fill(String(n)); await c.blur(); }
  await button(b, 'وزّعها لي').click(); await closed(b); const lecs = () => items('tasks').filter((t) => t.kind === 'lec'); ok(await until(() => lecs().length === 13), 'two subjects on the other device', String(lecs().length));
  await stretch(a, 'الأسبوع').click(); ok(await until(async () => /^هذا الأسبوع/.test(await when(a)) && await a.locator('.days').count() === 1, 9000), 'now there are days to walk through', await when(a)); ok(!/الكيمياء|الإحصاء/.test(await a.locator('.farm-top').innerText()), 'and the land is not divided among them'); await ready(a); await fits(a, 'f1-land');

  // The day's frond is lit when nothing is left of it.
  await go(b, 'today'); await b.waitForSelector('.day-list .station'); ok((await lit(b))[today] === '0', 'something is left today: its frond is not lit', await lit(b)); const many = await b.locator('.day-list .station').count();
  for (let i = 0; i < many; i++) { await b.locator('.day-list .station:not(.done) .stone').first().click(); await until(() => items('tasks').filter((t) => t.done).length === i + 1); if (!i && many > 1) ok((await lit(b))[today] === '0', 'nor after the first of them'); }
  ok(await until(async () => (await lit(b))[today] === '1'), 'the day is done: its frond lights up', await lit(b)); ok(await until(async () => (await lit(a))[today] === '1'), 'on the other device too', await lit(a));
  await b.locator('.day-list .station.done .stone').first().click(); ok(await until(async () => (await lit(b))[today] === '0'), 'taken back, its frond goes out', await lit(b));

  // The days to come, the way back, and the whole of it from its first day.
  const slide = a.locator('.days input[type=range]'); const to = (n) => slide.evaluate((e, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, v === 'max' ? e.max : v); e.dispatchEvent(new Event('input', { bubbles: true })); }, n);
  await to('max'); ok(await until(async () => /لو مشيت على دربك: تصير \d+ شجر/.test(await day(a))), 'the days to come show what the plan brings', await day(a)); await a.waitForTimeout(300); await fits(a, 'f2-ahead');
  await button(a, 'ارجع لليوم').click(); ok(await until(async () => /^اليوم/.test(await day(a))), 'and back to today', await day(a));
  await button(a, 'شفها تكبر من أول يوم').click(); ok(await button(a, 'وقّف').count() === 1, 'it can be played'); for (let i = 0; i < 40 && await button(a, 'وقّف').count(); i++) await a.clock.runFor(400); ok(await button(a, 'شفها تكبر من أول يوم').count() === 1 && /لو مشيت/.test(await day(a)), 'to its last day', await day(a)); await button(a, 'ارجع لليوم').click();

  // While a session is on, its tree grows there. When it ends the tree is planted, at once and on every device.
  await b.locator('.face-acts').getByRole('button', { name: 'ابدأ التركيز' }).click(); ok(await until(async () => /شجرة جلستك تكبر الحين/.test(await day(a))), 'the tree of the session that is on stands there already', await day(a)); await b.clock.fastForward(25 * 6e4); await b.clock.runFor(1500); ok(await until(() => items('sessions').length === 1), 'a session is kept'); await b.waitForSelector('dialog[open]'); await b.waitForTimeout(400);
  ok(/أول شجرة لك هذا الشهر/.test(await b.locator('.sown').innerText()), 'its window says that it is planted'); await fits(b, 'f3-planted'); ok(await until(async () => /^شجرة من 25 د تركيز$/.test(await head(a))), 'and it stands on the farm of the other device', await head(a));
  await button(b, 'شفها بمزرعتك').click(); await closed(b); await ready(b); ok(await hash(b) === '#farm' && /^شجرة من 25 د تركيز$/.test(await head(b)), 'one tap leads there', `${await hash(b)} ${await head(b)}`); await b.waitForTimeout(300); await fits(b, 'f4-there');

  // A tap on a tree opens its session, a tap beside it nothing.
  const spot = (p, i, up) => p.evaluate(async ([n, z]) => { const at = (f) => import(new URL(f, document.baseURI).href); const o = await at('js/orchard.js'); const { frameFor } = await at('js/land.js'); const r = document.querySelector('.stage canvas').getBoundingClientRect(); const t = o.spotAt(n); const v = frameFor(3, r.width, r.height); return [r.left + ((t.x + t.y) * o.K - v.cx) * v.s + r.width / 2, r.top + ((t.x - t.y) * o.K * o.SIN - z - v.cy) * v.s + r.height / 2]; }, [i, up]);
  await b.evaluate(() => scrollTo(0, 0)); await b.mouse.click(...await spot(b, 4, 0)); await b.waitForTimeout(150); ok(!(await b.locator('dialog[open]').count()), 'a tap on the bare land opens nothing'); await b.mouse.click(...await spot(b, 0, 1)); await b.waitForSelector('dialog[open]'); ok(await button(b, 'احذف الجلسة').count() === 1, 'a tap on a tree opens its session', await title(b));
  await button(b, 'احذف الجلسة').click(); await closed(b); ok(await until(async () => /تنزرع شجرتها هنا/.test(await head(b)) && /تنزرع شجرتها هنا/.test(await head(a))), 'without the session there is no tree', await head(b)); await button(b, 'تراجع').click(); ok(await until(async () => /^شجرة من 25/.test(await head(b)) && /^شجرة من 25/.test(await head(a))), 'taken back, it stands there again', await head(b));

  // A day, a week, a month and a year, and those before them. An older session stands in its own month.
  const last = new Date(NOW); last.setUTCDate(0); const date = last.toISOString().slice(0, 10); put('sessions-0', { items: { ...(docs.get('sessions-0')?.items || {}), before: { id: 'before', date, at: Date.parse(`${date}T15:00:00Z`), mins: 50, tree: 5, title: 'قبل', u: 1 } } });
  await stretch(a, 'الشهر').click(); ok(await until(async () => !(await stretch(a, 'الشهر اللي قبل').isDisabled())), 'now there is a month before this one'); ok(/^شجرة من 25/.test(await head(a)), 'whose tree is not counted here', await head(a)); await stretch(a, 'الشهر اللي قبل').click();
  ok(await until(async () => /^شجرة من 50 د/.test(await head(a)) && !/هذا/.test(await when(a))), 'it stands in that month', `${await head(a)} ${await when(a)}`); ok(await a.locator('.log li').count() === 1 && await stretch(a, 'الشهر اللي قبل').isDisabled(), 'and nothing was before it'); await ready(a); await a.waitForTimeout(200); await fits(a, 'f5-before'); await stretch(a, 'الشهر اللي بعد').click(); ok(await until(async () => /^هذا الشهر/.test(await when(a))), 'and back to this one', await when(a));
  await stretch(a, 'اليوم').click(); ok(await until(async () => /^اليوم/.test(await when(a)) && /^شجرة من 25/.test(await head(a)) && !(await a.locator('.days').count())), 'a day has its trees, and no days to walk through', `${await when(a)} ${await head(a)}`);

  // The light is the student's to choose, and goes along with them.
  await button(b, 'الإعدادات').click(); await b.waitForSelector('dialog[open]'); const light = b.getByRole('group', { name: 'ضوء المزرعة' }); await light.scrollIntoViewIfNeeded(); await light.getByRole('button', { name: 'غروب' }).click(); await b.waitForTimeout(150); await fits(b, 'f6-light');
  ok(await until(() => docs.get('prefs')?.prefs?.scene === 'dusk'), 'the light is kept', JSON.stringify(docs.get('prefs')?.prefs?.scene)); ok(await until(async () => await a.locator('.stage.dusk.ready').count() === 1, 20000), 'and lies on the farm of the other device'); await a.waitForTimeout(500); await fits(a, 'f7-dusk');

  // Without a connection the pictures do not come. It says so, and a tap asks for them again.
  const c = await device(); c.removeAllListeners('console'); await c.route('**/img/farm/*', (r) => r.abort()); await go(c, 'farm'); ok(await until(async () => /ما وصلت صور المزرعة/.test(await c.locator('.stage').innerText()), 20000), 'pictures that do not arrive are said'); await fits(c, 'f8-failed'); await c.unroute('**/img/farm/*'); await button(c, 'جرّب مرة ثانية').click(); await ready(c);
  const drawn = () => c.locator('.stage canvas').evaluate((e) => e.getContext('2d').getImageData(e.width / 2, e.height / 2, 1, 1).data[3] > 0); ok(await until(drawn), 'and a tap brings them');
  await end();
})().catch((e) => { console.log('STOPPED', e.message.slice(0, 900)); process.exit(1); });
