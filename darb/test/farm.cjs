// The farm on a screen: the same one on two devices, its days, its plots, the light on it, and the frond of the logo that is lit when a
// day is done. Usage: node test/farm.cjs <url> <shots dir> [width] [height] [dark]
const account = require('./account.cjs');
const [,, url, out, W, H, dark] = process.argv;
(async () => {
  const { docs, NOW, ok, items, until, device, fits, end } = await account({ url, out, W, H, dark, sunday: true });
  const flat = (s) => s.replace(/[\u00a0\s]+/g, ' ').trim(); const button = (p, name, exact = true) => p.getByRole('button', { name, exact });
  const ready = (p) => p.waitForSelector('.stage.ready', { timeout: 30000 }); const go = async (p, to) => { await p.evaluate((x) => { location.hash = x; }, to); await p.waitForSelector(`.p-${to}`); };
  const names = async (p) => (await p.locator('.plot-name').allInnerTexts()).map(flat); const day = async (p) => flat(await p.locator('.days-say').innerText()); const farm = async (p) => flat(await p.locator('.p-farm').innerText());
  const lit = (p) => p.locator('.brand .mark .frond').evaluateAll((l) => l.map((f) => +f.classList.contains('on')).join('')); const today = new Date(NOW).getUTCDay(); const closed = (p) => p.waitForSelector('dialog[open]', { state: 'detached' });

  // An empty farm, and the address it had before.
  const a = await device(); await a.evaluate(() => { location.hash = 'forest'; }); await a.waitForSelector('.p-farm'); await ready(a); ok((await names(a)).join() === 'البيت,مهامي,مادة جديدة' || (await names(a)).length === 3, 'an empty farm: the house, the own tasks and room for a subject', (await names(a)).join()); ok(!(await a.locator('.days').count()), 'and no days to walk through'); ok(await lit(a) === '1111111', 'the logo is lit whole while there is nothing to say', await lit(a)); await fits(a, 'f0-empty');

  // Another device adds subjects while this one looks at the farm: each gets its plot.
  const b = await device(); await b.locator('.hero').getByRole('button', { name: 'أضف مادة' }).click(); await b.waitForSelector('.week-line');
  for (const [i, name, n] of [[0, 'الكيمياء', 6], [1, 'الإحصاء', 7]]) { const line = b.locator('.week-line').nth(i); await line.locator('.name-in').fill(name); const c = line.locator('.how-many input'); await c.fill(String(n)); await c.blur(); }
  await button(b, 'وزّعها لي').click(); await closed(b); const lecs = () => items('tasks').filter((t) => t.kind === 'lec'); ok(await until(() => lecs().length === 13), 'two subjects on the other device', String(lecs().length));
  ok(await until(async () => { const l = await names(a); return l.length === 5 && /الكيمياء/.test(l[2]) && /الإحصاء/.test(l[3]); }, 9000), 'each gets its plot here, in the order they came', (await names(a)).join()); await ready(a); await fits(a, 'f1-plots');

  // What is finished there blooms here, and the day's frond is lit when nothing is left of it.
  await go(b, 'today'); await b.waitForSelector('.day-list .station'); ok((await lit(b))[today] === '0', 'something is left today: its frond is not lit', await lit(b)); const many = await b.locator('.day-list .station').count();
  for (let i = 0; i < many; i++) { await b.locator('.day-list .station:not(.done) .stone').first().click(); await until(() => items('tasks').filter((t) => t.done).length === i + 1); if (!i && many > 1) ok((await lit(b))[today] === '0', 'nor after the first of them'); }
  ok(await until(async () => (await lit(b))[today] === '1'), 'the day is done: its frond lights up', await lit(b)); ok(await until(async () => (await lit(a))[today] === '1'), 'on the other device too', await lit(a));
  ok(await until(async () => /أزهرت/.test(await day(a))), 'what was finished there has bloomed here', await day(a)); await b.locator('.day-list .station.done .stone').first().click(); ok(await until(async () => (await lit(b))[today] === '0'), 'taken back, its frond goes out', await lit(b));

  // The days to come, the way back, and the whole of it from its first day.
  const slide = a.locator('.days input[type=range]'); const to = (n) => slide.evaluate((e, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, v === 'max' ? e.max : v); e.dispatchEvent(new Event('input', { bubbles: true })); }, n);
  await to('max'); ok(await until(async () => /لو مشيت على دربك/.test(await day(a))), 'the days to come show what the plan brings', await day(a)); await a.waitForTimeout(300); await fits(a, 'f2-ahead');
  await button(a, 'ارجع لليوم').click(); ok(await until(async () => /^اليوم/.test(await day(a))), 'and back to today', await day(a));
  await button(a, 'شفها من أول يوم').click(); ok(await button(a, 'وقّف').count() === 1, 'it can be played'); for (let i = 0; i < 40 && await button(a, 'وقّف').count(); i++) await a.clock.runFor(400); ok(await button(a, 'شفها من أول يوم').count() === 1 && /لو مشيت/.test(await day(a)), 'to its last day', await day(a)); await button(a, 'ارجع لليوم').click();

  // A plot from near by, and the way back with the keyboard.
  await a.locator('.plot-name').nth(2).click(); const card = a.locator('.plot-card'); await card.waitFor(); ok(/الكيمياء/.test(await card.innerText()) && /من 6/.test(flat(await card.innerText())), 'a plot tells of its subject', flat(await card.innerText())); await a.waitForTimeout(500); await fits(a, 'f3-plot');
  await a.keyboard.press('Escape'); ok(await until(async () => !(await card.count()) && await a.locator('.plot-name').nth(2).evaluate((e) => e === document.activeElement)), 'Escape goes back to the whole farm, and to its name'); await a.locator('.plot-name').last().click(); await a.waitForSelector('dialog[open]'); ok(true, 'the free plot asks for a subject'); await a.keyboard.press('Escape'); await closed(a);

  // A session plants its tree, and the farm has it at once.
  await b.locator('.face-acts').getByRole('button', { name: 'ابدأ التركيز' }).click(); await b.waitForTimeout(150); await b.clock.fastForward(25 * 6e4); await b.clock.runFor(1500); ok(await until(() => items('sessions').length === 1), 'a session is kept'); await b.waitForSelector('dialog[open]'); await b.waitForTimeout(400); await fits(b, 'f4-planted');
  ok(await until(async () => /شجرة من 25 د تركيز/.test(await farm(a))), 'and its tree stands in the farm', (await farm(a)).slice(0, 120)); await b.keyboard.press('Escape'); await closed(b);

  // The light is the student's to choose, and goes along with them.
  await button(b, 'الإعدادات').click(); await b.waitForSelector('dialog[open]'); const light = b.getByRole('group', { name: 'ضوء المزرعة' }); await light.scrollIntoViewIfNeeded(); await light.getByRole('button', { name: 'غروب' }).click(); await b.waitForTimeout(150); await fits(b, 'f5-light');
  ok(await until(() => docs.get('prefs')?.prefs?.scene === 'dusk'), 'the light is kept', JSON.stringify(docs.get('prefs')?.prefs?.scene)); ok(await until(async () => await a.locator('.stage.dusk.ready').count() === 1, 20000), 'and lies on the farm of the other device'); await a.waitForTimeout(500); await fits(a, 'f6-dusk');

  // Without a connection the pictures do not come. It says so, and a tap asks for them again.
  const c = await device(); c.removeAllListeners('console'); await c.route('**/img/farm/*', (r) => r.abort()); await go(c, 'farm'); ok(await until(async () => /ما وصلت صور المزرعة/.test(await farm(c)), 20000), 'pictures that do not arrive are said'); await fits(c, 'f7-failed'); await c.unroute('**/img/farm/*'); await button(c, 'جرّب مرة ثانية').click(); await ready(c); const drawn = () => c.locator('.legend canvas').evaluateAll((l) => l.every((e) => e.getContext('2d').getImageData(80, 80, 1, 1).data[3] > 0)); ok(await until(drawn), 'and a tap brings them, the close looks too');
  await end();
})().catch((e) => { console.log('STOPPED', e.message.slice(0, 900)); process.exit(1); });
