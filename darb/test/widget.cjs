// The iPad's widget and the page: the schedule left in the account, and what the widget's links do here.
// The real page code, with a stand-in for the account around it. Usage: node test/widget.cjs <url> <shots dir> [width] [height] [dark]
const { chromium } = require('playwright');
const [,, url, out, W = 820, H = 1180, dark = '0'] = process.argv;
const docs = new Map(); let ver = 0; const state = { slow: 0, writes: 0, left: 0 };
const deep = (a, b) => { for (const [k, v] of Object.entries(b)) a[k] = v && typeof v === 'object' && !Array.isArray(v) && a[k] && typeof a[k] === 'object' && !Array.isArray(a[k]) ? deep(a[k], v) : v; return a; };
const call = async (op, path, id, body) => {
  if (state.slow && op === 'all') await new Promise((r) => setTimeout(r, state.slow));
  if (op === 'version') return ver; if (op === 'all') return [...docs].map(([k, v]) => [k, v]);
  const data = JSON.parse(body); state.writes++; if (id === 'widget') state.left++; if (op === 'update') { if (!docs.has(id)) return { error: 'invalid_argument' }; deep(docs.get(id), data); } else docs.set(id, data); ver++; return { ok: 1 };
};
const shim = () => {
  const col = (path) => ({ path, doc: (id) => ({ async set(b) { await window.__db('set', path, id, JSON.stringify(b)); }, async update(b) { const r = await window.__db('update', path, id, JSON.stringify(b)); if (r.error) throw Object.assign(new Error(r.error), { code: r.error }); } }),
    onSnapshot(next) { let last = -1; const tick = async () => { const v = await window.__db('version'); if (v !== last) { last = v; const all = await window.__db('all', path); next({ metadata: { fromCache: false }, docs: all.map(([id, d]) => ({ id, exists: true, data: () => d })) }); } }; tick(); const t = setInterval(tick, 60); return () => clearInterval(t); } });
  const kinds = { db: { collection: col }, user: { id: async () => 'u_test' } }; window.claude = { use: async (n) => kinds[n] || null };
};
let fails = 0; const ok = (c, what, more = '') => { console.log(`${c ? 'ok ' : 'NOT OK'} ${what}${c ? '' : ` ${more}`}`); if (!c) fails++; };
const until = async (f, ms = 6000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return true; await new Promise((r) => setTimeout(r, 40)); } return false; };
const NOW = new Date(new Date().toISOString().slice(0, 10) + 'T16:10:00Z'); const min36 = (back) => Math.round((+NOW - back * 6e4) / 6e4).toString(36);
(async () => {
  const b = await chromium.launch(); const errs = [];
  const device = async (hash = '', now = NOW) => { // each time a browser that knows nothing yet, as the Claude app's may be
    const c = await b.newContext({ viewport: { width: +W, height: +H }, colorScheme: dark === '1' ? 'dark' : 'light', reducedMotion: 'reduce', locale: 'ar-SA', hasTouch: +W < 900 });
    await c.exposeFunction('__db', call); await c.addInitScript(shim);
    const p = await c.newPage(); await p.clock.install({ time: now }); p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
    await p.goto(url + hash); await p.waitForSelector('.hero h1'); return p;
  };
  const sync = (p) => until(async () => (await p.evaluate(() => document.querySelector('.sync').className)).includes('synced'));
  const title = (p) => p.locator('dialog[open] h2').innerText(); const hash = (p) => p.evaluate(() => location.hash);
  const fits = async (p, n) => { ok(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth && [...document.querySelectorAll('dialog[open], dialog[open] .dlg-body')].every((e) => e.scrollWidth <= e.clientWidth + 1)), `${n}: nothing is wider than the screen`); await p.screenshot({ path: `${out}/${n}.png` }); };
  const items = (kind) => Object.values(Object.assign({}, ...[...docs].filter(([k]) => k.startsWith(`${kind}-`)).map(([, d]) => d.items)));

  const p = await device(); ok(await sync(p), 'the page joins the account'); await p.waitForTimeout(3000); ok(!docs.has('widget') && state.writes === 0, 'someone who only looks leaves nothing in it');
  await p.getByRole('button', { name: 'شوف مثال' }).click(); ok(await until(() => docs.has('widget')), 'the schedule follows a moment after the plan');
  const feed = () => docs.get('widget'); const open = items('tasks').filter((t) => !t.done); const today = feed().days[0].day;
  ok(feed().items.length === 20 && feed().items[0].day === today && feed().items.filter((x) => x.kind === 'exam').length === 3, 'today comes first, and the three exams are in it', JSON.stringify(feed().items.map((x) => [x.kind, x.day])));
  await p.locator('.day-list .station:not(.done) .stone').first().click(); await p.evaluate(() => { Object.defineProperty(document, 'hidden', { get: () => true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  ok(await until(() => feed().items.filter((x) => x.day === today && x.kind === 'study').length < open.filter((t) => t.date === today).length, 1500), 'a tick goes along at once when the page is left');
  const writes = state.writes; await p.waitForTimeout(3200); ok(state.writes - writes <= 1, 'and then it is quiet', `${state.writes - writes}`);
  await p.evaluate(() => { delete document.hidden; });

  // A lecture, opened by a browser that has to ask the account first.
  state.slow = 900; const first = feed().items.find((x) => x.kind === 'study' && x.day > today && !x.title.startsWith('مراجعة')); const q = await device(`#open-${first.id}`);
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
  const other = feed().items.filter((x) => x.kind === 'study')[2]; await q.evaluate((h) => { location.hash = h; }, `log-25p-${min36(2)}-${other.id}-180-${min36(200)}-0-${link.slice(4)}`); await q.waitForSelector('dialog[open]');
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
  console.log(errs.length ? `PAGE ERRORS\n${errs.join('\n')}` : 'no page errors', fails || errs.length ? 'PROBLEMS' : 'ALL OK'); await b.close(); process.exit(fails || errs.length ? 1 : 0);
})().catch((e) => { console.log('STOPPED', e.message.slice(0, 900)); process.exit(1); });
