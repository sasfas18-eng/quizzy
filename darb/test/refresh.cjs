// The small page that sends the schedule to the iPad's widget at a tap, with a stand-in for the tools it calls.
// Usage: node test/refresh.cjs <url of the darb folder> <shots dir> [width] [height] [dark]
const { chromium } = require('playwright');
const [,, url, out, W = 820, H = 1180, dark = '0'] = process.argv;
let fails = 0; const ok = (c, what, more = '') => { console.log(`${c ? 'ok ' : 'NOT OK'} ${what}${c ? '' : ` ${more}`}`); if (!c) fails++; };
const NOW = new Date('2027-01-10T16:10:00Z');
// how: what the tool that starts the task does. first: what the look before it does. ends: after how many looks the run is over, and how.
const shim = ({ how, first, ends, status, blind }) => {
  if (how === 'bare') return; // a browser outside Claude
  const calls = window.calls = []; let fired = 0; let looks = 0; let runs = 0; const err = (code) => Promise.reject(Object.assign(new Error(code), { code }));
  const old = { status: 'ROUTINE_RUN_STATUS_SUCCEEDED', fired_at: '2027-01-10T01:23:04.1Z', finished_at: '2027-01-10T01:23:20Z', session_id: 'cse_old' };
  const callTool = async (server, tool, input) => {
    calls.push([server, tool, input]); await new Promise((r) => setTimeout(r, 30));
    if (tool === 'fire_trigger') { if (how === 'lost') { fired = Date.now(); runs++; return err('server_unavailable'); } if (how === 'dead') return err('upstream_error'); if (how !== 'ok') return err(how); fired = Date.now(); looks = 0; runs++; return { payload: { trigger: {}, session_id: `cse_new${runs}`, conversation_id: '' } }; }
    if (first === 'gone') return { payload: { data: [], has_more: false } }; if (first) return err(first);
    if (fired) looks++; if (fired && blind) return err('server_unavailable');
    const run = !fired ? old : { status: looks >= ends ? status : 'ROUTINE_RUN_STATUS_RUNNING', fired_at: new Date(fired + 400).toISOString(), ...(looks >= ends ? { finished_at: new Date().toISOString() } : { finished_at: null }), session_id: `cse_new${runs}` };
    return { payload: { data: [{ id: 'trig_other', last_run: old }, { id: 'TASK', last_run: run }], has_more: false } };
  };
  let right = first === 'not_in_manifest' ? 'denied' : 'prompt'; const permissions = { state: async () => right, manage: async () => { calls.push(['', 'manage']); right = 'granted'; first = ''; } };
  window.claude = { use: async (n) => (how === 'null' ? null : { mcp: { callTool }, permissions }[n] || null) };
};
(async () => {
  const b = await chromium.launch(); const errs = [];
  const visit = async (name, want, { then, ...opt } = {}) => {
    const c = await b.newContext({ viewport: { width: +W, height: +H }, colorScheme: dark === '1' ? 'dark' : 'light', reducedMotion: 'reduce', locale: 'ar-SA', hasTouch: +W < 900 });
    await c.addInitScript(shim, { how: 'ok', ends: 3, status: 'ROUTINE_RUN_STATUS_SUCCEEDED', ...opt });
    const p = await c.newPage(); await p.clock.install({ time: NOW }); p.on('pageerror', (e) => errs.push(`${name}: ${e.message}`)); p.on('console', (m) => { if (m.type() === 'error') errs.push(`${name}: ${m.text()}`); });
    await p.route('**/refresh/fonts/*', (r) => r.fulfill({ path: `${__dirname}/../fonts/${r.request().url().split('/').pop()}` }));
    await p.goto(`${url}widget/refresh/index.html`); const head = () => p.locator('#head').innerText(); const calls = (tool) => p.evaluate((t) => (window.calls || []).filter((x) => x[1] === t).length, tool);
    const look = async (tag) => { ok(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `${name}: nothing is wider than the screen`); await p.evaluate(() => document.fonts.ready); await p.screenshot({ path: `${out}/r-${tag}.png` }); };
    if (!want) { ok(await head() === 'حدّث الودجت' && await calls('fire_trigger') === 0, `${name}: nothing starts on its own`); await look('start'); await c.close(); return; }
    await p.getByRole('button', { name: 'أرسله الحين' }).click(); let seen = false;
    for (let i = 0; i < 260 && await head() !== want; i++) { if (!seen && await head() === 'في الطريق للودجت') { seen = true; if (name === 'done') { await p.clock.runFor(8000); await look('going'); ok(!(await p.locator('#go').isVisible()), 'going: it cannot be started twice'); } } await p.clock.runFor(1000); }
    ok(await head() === want, `${name}: ${want}`, await head()); await look(name); ok(await calls('fire_trigger') <= 1, `${name}: started once at most`);
    await then?.(p, await p.locator('#link').evaluate((a) => (a.hidden ? '' : a.getAttribute('href'))), calls); await c.close();
  };
  await Promise.all([
    visit('start'),
    visit('done', 'وصل جدولك للودجت', { then: async (p, link) => { const m = /^https:\/\/claude\.ai\/artifact\/PAGE#fed-([0-9a-z]+)$/.exec(link); ok(!!m && Math.abs(parseInt(m[1], 36) * 1e3 - NOW) < 6e4, 'done: the way back says when it was sent', link); } }),
    visit('failed', 'ما كمل التحديث', { status: 'ROUTINE_RUN_STATUS_FAILED', then: async (p, link, calls) => { await p.getByRole('button', { name: 'جرّب مرة ثانية' }).click(); await p.clock.runFor(500); ok(await calls('fire_trigger') === 2, 'failed: a tap starts it again'); await p.clock.runFor(40000); ok(await p.locator('#head').innerText() === 'ما ينفع من هنا' && await p.locator('#link').getAttribute('href') === 'https://claude.ai/code/CHAT', 'failed: after the second time it leads to the chat', await p.locator('#head').innerText()); } }),
    visit('slow', 'للحين يشتغل', { ends: 999 }),
    visit('ask', 'باقي موافقتك', { first: 'approval_required', then: async (p, link, calls) => ok(await calls('fire_trigger') === 0, 'ask: nothing has started') }),
    visit('ask2', 'باقي موافقتك', { how: 'approval_required' }),
    visit('off', 'باقي موافقتك', { first: 'not_in_manifest', then: async (p, link, calls) => { await p.getByRole('button', { name: 'افتح الإذن' }).click(); await p.clock.runFor(300); ok(await calls('manage') === 1 && await p.locator('#head').innerText() === 'حدّث الودجت' && await calls('fire_trigger') === 0, 'off: the place to allow it opens, and nothing starts on its own'); await p.getByRole('button', { name: 'أرسله الحين' }).click(); await p.clock.runFor(500); ok(await calls('fire_trigger') === 1, 'off: then it can be sent'); } }),
    visit('gone', 'ما ينفع من هنا', { first: 'gone' }),
    visit('policy', 'ما ينفع من هنا', { how: 'blocked_by_policy' }),
    visit('down', 'ما كمل التحديث', { first: 'server_unavailable' }),
    visit('busy', 'كثرت الطلبات', { how: 'rate_limited' }),
    visit('none', 'ما ينفع من هنا', { first: 'server_not_connected', then: async (p, link) => ok(link === 'https://claude.ai/code/CHAT', 'none: the way to the chat', link) }),
    visit('null', 'ما ينفع من هنا', { how: 'null' }),
    visit('bare', 'ما ينفع من هنا', { how: 'bare' }),
    visit('tool', 'ما كمل التحديث', { how: 'tool_error' }),
    visit('lost', 'وصل جدولك للودجت', { how: 'lost' }),
    visit('dead', 'ما كمل التحديث', { how: 'dead' }),
    visit('blind', 'للحين يشتغل', { blind: true }),
  ]);
  console.log(errs.length ? `PAGE ERRORS\n${errs.join('\n')}` : 'no page errors', fails || errs.length ? 'PROBLEMS' : 'ALL OK'); await b.close(); process.exit(fails || errs.length ? 1 : 0);
})().catch((e) => { console.log('STOPPED', e.message.slice(0, 900)); process.exit(1); });
