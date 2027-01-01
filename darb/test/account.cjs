// A stand-in for the student's account, for the browser journeys: one set of documents, and any number of browsers on it. A journey
// that sets `state.read` also has someone who reads photos: it is given the words of the question, and gives the answer.
const { chromium } = require('playwright');
const deep = (a, b) => { for (const [k, v] of Object.entries(b)) a[k] = v && typeof v === 'object' && !Array.isArray(v) && a[k] && typeof a[k] === 'object' && !Array.isArray(a[k]) ? deep(a[k], v) : v; return a; };
const shim = () => {
  const col = (path) => ({ path, doc: (id) => ({ async set(b) { await window.__db('set', path, id, JSON.stringify(b)); }, async update(b) { const r = await window.__db('update', path, id, JSON.stringify(b)); if (r.error) throw Object.assign(new Error(r.error), { code: r.error }); }, async delete() { await window.__db('delete', path, id, '{}'); } }),
    onSnapshot(next) { let last = -1; const tick = async () => { const v = await window.__db('version'); if (v !== last) { last = v; const all = await window.__db('all', path); next({ metadata: { fromCache: false }, docs: all.map(([id, d]) => ({ id, exists: true, data: () => d })) }); } }; tick(); const t = setInterval(tick, 60); return () => clearInterval(t); } });
  const kinds = { db: { collection: col }, user: { id: async () => 'u_test' } }; window.claude = { use: async (n) => (n === 'sample' ? (await window.__read() ? { limits: async () => ({ images: { maxCount: 4 } }), json: async (q, o) => window.__read(String(q), !!o?.images) } : null) : kinds[n] || null) };
};
// `sunday` is for a journey that counts on a day's own time: the days of the week are not alike.
module.exports = async ({ url, out, W = 820, H = 1180, dark = '0', sunday = false }) => {
  const docs = new Map(); let ver = 0; const state = { slow: 0, lag: 0, writes: 0, left: 0, fails: 0 }; const errs = []; const b = await chromium.launch();
  const call = async (from, op, path, id, body) => {
    if (state.slow && op === 'all') await new Promise((r) => setTimeout(r, state.slow));
    if (op === 'version') return ver; if (op === 'all') return [...docs].map(([k, v]) => [k, v]);
    if (state.lag) await new Promise((r) => setTimeout(r, state.lag)); if (from.lost) return new Promise(() => {}); // each write takes its time
    const data = JSON.parse(body); state.writes++; if (id === 'widget') state.left++; if (op === 'delete') docs.delete(id); else if (op === 'update') { if (!docs.has(id)) return { error: 'invalid_argument' }; deep(docs.get(id), data); } else docs.set(id, data); ver++; return { ok: 1 };
  };
  const NOW = new Date(new Date(Date.now() + (sunday ? (7 - new Date().getUTCDay()) % 7 : 0) * 864e5).toISOString().slice(0, 10) + 'T16:10:00Z');
  const ok = (c, what, more = '') => { console.log(`${c ? 'ok ' : 'NOT OK'} ${what}${c ? '' : ` ${more}`}`); if (!c) state.fails++; };
  return {
    b, docs, state, NOW, ok, min36: (back) => Math.round((+NOW - back * 6e4) / 6e4).toString(36),
    put(id, data) { docs.set(id, data); ver++; },
    items: (kind) => Object.values(Object.assign({}, ...[...docs].filter(([k]) => k.startsWith(`${kind}-`)).map(([, d]) => d.items))),
    until: async (f, ms = 6000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return true; await new Promise((r) => setTimeout(r, 40)); } return false; },
    async device(hash = '', now = NOW) { // each time a browser that knows nothing yet, as the Claude app's may be
      const c = await b.newContext({ viewport: { width: +W, height: +H }, colorScheme: dark === '1' ? 'dark' : 'light', reducedMotion: 'reduce', locale: 'ar-SA', hasTouch: +W < 900 });
      await c.exposeFunction('__db', (...a) => call(c, ...a)); await c.exposeFunction('__read', async (q, image) => (q === undefined ? !!state.read : state.read(q, image))); await c.addInitScript(shim);
      const p = await c.newPage(); p.setDefaultTimeout(9000); await p.clock.install({ time: now }); p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
      await p.goto(url + hash); await p.waitForSelector('.hero h1'); return p;
    },
    // The page is closed. What it has sent by then still arrives, or is lost with it.
    shut: async (p, lost = false) => { p.context().lost = lost; await p.context().close(); },
    title: (p) => p.locator('dialog[open] h2').innerText(), hash: (p) => p.evaluate(() => location.hash), toasts: async (p) => (await p.locator('.toast').allInnerTexts()).join(' / '),
    fits: async (p, n) => { ok(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth && [...document.querySelectorAll('dialog[open], dialog[open] .dlg-body')].every((e) => e.scrollWidth <= e.clientWidth + 1)), `${n}: nothing is wider than the screen`); await p.screenshot({ path: `${out}/${n}.png` }); },
    async end() { console.log(errs.length ? `PAGE ERRORS\n${errs.join('\n')}` : 'no page errors', state.fails || errs.length ? 'PROBLEMS' : 'ALL OK'); await b.close(); process.exit(state.fails || errs.length ? 1 : 0); },
  };
};
