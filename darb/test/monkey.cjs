// node test/monkey.cjs <url> <seed> <seconds> <width> <height>
// Random taps on the real page: nothing may break, nothing may be wider than the screen, no odd words.
const { chromium } = require('playwright');
(async () => {
  const [, , url, seed0, secs, w, h] = process.argv; const b = await chromium.launch(); const bad = new Map(); const note = (k, m) => { if (!bad.has(k)) bad.set(k, m); }; let taps = 0; const seen = new Set();
  await Promise.all([0, 1, 2].map(async (n) => {
    const c = await b.newContext({ viewport: { width: +w, height: +h }, reducedMotion: n === 1 ? 'no-preference' : 'reduce', isMobile: +w < 700, hasTouch: +w < 700, colorScheme: n % 2 ? 'dark' : 'light' }); if (process.env.AT) await c.clock.install({ time: new Date(process.env.AT) }); const p = await c.newPage(); const trail = [];
    p.on('pageerror', (e) => note(`error: ${e.message}`.slice(0, 160), `${trail.slice(-7).join(' > ')}\n${(e.stack || '').split('\n').slice(1, 4).join('\n')}`)); p.on('console', (m) => m.type() === 'error' && note(`console: ${m.text()}`.slice(0, 200), trail.slice(-7).join(' > '))); p.on('dialog', (d) => { note('a native dialog', d.message()); d.dismiss(); });
    await p.addInitScript(() => { window.open = () => null; HTMLAnchorElement.prototype.click = function () { if (this.hash && !this.download) location.hash = this.hash; }; });
    // The last one has an account, which now and then refuses a save, and a Claude that reads pictures.
    if (n === 2) await p.addInitScript(() => {
      const err = (code) => Object.assign(new Error(code), { code }); const cols = {}; const subs = {}; const box = (path) => (cols[path] ||= new Map()); const later = (path) => setTimeout(() => (subs[path] || []).forEach((f) => f()), 30);
      const deep = (x, y) => { for (const [k, v] of Object.entries(y)) x[k] = v && typeof v === 'object' && !Array.isArray(v) && x[k] && typeof x[k] === 'object' && !Array.isArray(x[k]) ? deep(x[k], v) : v; return x; };
      const col = (path) => ({ path, doc: (id) => ({ async set(b) { if (Math.random() < 0.05) throw err('unavailable'); box(path).set(id, JSON.parse(JSON.stringify(b))); later(path); }, async update(b) { if (Math.random() < 0.05) throw err('unavailable'); if (!box(path).has(id)) throw err('invalid_argument'); deep(box(path).get(id), JSON.parse(JSON.stringify(b))); later(path); }, async delete() { if (Math.random() < 0.05) throw err('unavailable'); box(path).delete(id); later(path); } }),
        onSnapshot(next) { const f = () => next({ metadata: { fromCache: false, hasPendingWrites: false }, docs: [...box(path)].map(([id, d]) => ({ id, exists: true, data: () => JSON.parse(JSON.stringify(d)) })) }); (subs[path] ||= []).push(f); setTimeout(f, 20); return () => { subs[path] = subs[path].filter((x) => x !== f); }; } });
      const day = (d) => new Date(Date.now() + d * 864e5).toISOString().slice(0, 10);
      const kinds = { db: { collection: col }, user: { id: async () => 'u_test' }, downloads: { save: async () => { if (Math.random() < 0.3) throw err('cancelled'); return { status: 'saved' }; } }, sample: { limits: async () => ({ images: { maxCount: 4 } }), json: async (q) => { if (Math.random() < 0.25) throw err('unavailable'); return /خطة مادة/.test(q) ? { lectures: ['المقدمة', { title: 'القوائم' }, 5, null] } : /بطاق/.test(q) ? { cards: [{ q: 'وش الربح؟', a: 'الإيراد ناقص التكلفة' }, { q: '', a: null }] } : { exams: [{ name: 'المحاسبة', date: day(14), time: '09:30', lectures: 7 }, { name: 'القانون', date: 'غدًا', time: null, lectures: null }] }; } } };
      window.claude = { use: async (x) => kinds[x] || null };
      for (const t of ['claude-share', 'claude-comment']) customElements.define(t, class extends HTMLElement { connectedCallback() { this.hidden = false; } });
    });
    p.on('filechooser', (f) => { trail.push('a file'); f.setFiles(f.isMultiple() || Math.random() < 0.5 ? { name: 't.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') } : { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(Math.random() < 0.5 ? '{"broken":' : '{"darb":1,"tasks":{"x":5}}') }).catch(() => {}); });
    await p.goto(url); await p.waitForSelector('.hero h1'); if (n) { await p.getByRole('button', { name: 'شوف مثال' }).click(); await p.waitForSelector('.station'); }
    await p.evaluate((seed) => { let s = seed; window.__r = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; }; }, +seed0 * 31 + n * 977);
    const end = Date.now() + secs * 1000;
    while (Date.now() < end) {
      const did = await p.evaluate(() => {
        const r = window.__r; const top = [...document.querySelectorAll('dialog[open]')].pop() || document.querySelector('.focus-view') || document.body;
        const l = [...top.querySelectorAll('button:not([disabled]),a[href^="#"],input:not([type=file]):not([disabled]),select,textarea,summary,[role=button]')].filter((e) => { const q = e.getBoundingClientRect(); return q.width > 0 && q.height > 0 && getComputedStyle(e).visibility !== 'hidden'; });
        if (!l.length) return 'nothing to tap'; const e = l[Math.floor(r() * l.length)]; const name = (e.getAttribute('aria-label') || e.innerText || e.id || e.tagName).trim().slice(0, 34).replace(/\s+/g, ' ');
        if (/احذف كل بياناتي/.test(name) && r() < 0.8) return 'left alone';
        if (/^(INPUT|TEXTAREA)$/.test(e.tagName) && !/checkbox|radio/.test(e.type)) {
          const set = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e), 'value').set; const d = new Date(Date.now() + Math.floor(r() * 80 - 5) * 864e5).toISOString().slice(0, 10);
          const v = e.type === 'date' ? (r() < 0.1 ? '' : d) : e.type === 'time' ? (r() < 0.2 ? '' : `${String(Math.floor(r() * 24)).padStart(2, '0')}:30`) : e.type === 'range' ? r() : e.inputMode === 'numeric' ? String(Math.floor(r() * 60)) : ['الأحياء', 'مادة طويلة الاسم جدًا جدًا جدًا عشان نشوف كيف تنكسر الأسطر', '', '12', 'Physics 101 | 60', '<b>x</b>', '٣٥', 'سؤال | جواب\nسؤال ٢ | جواب ٢'][Math.floor(r() * 8)];
          e.focus(); set.call(e, v); e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); return `${name}=${v.slice?.(0, 12) ?? v}`;
        }
        if (e.tagName === 'SELECT') { e.selectedIndex = Math.floor(r() * e.options.length); e.dispatchEvent(new Event('change', { bubbles: true })); return `${name}=${e.value}`; }
        e.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); if (e.tagName === 'A') location.hash = e.getAttribute('href'); return name;
      }).catch((e) => `lost: ${e.message.slice(0, 80)}`);
      trail.push(did); taps++; if (Math.random() < 0.06) await p.keyboard.press('Escape'); await p.waitForTimeout(8);
      if (taps % 6 === 0) { const q = await p.evaluate(() => { const o = document.documentElement; const dl = document.querySelector('dialog[open]'); const t = document.body.innerText; const wide = o.scrollWidth > o.clientWidth ? [...document.body.querySelectorAll('*')].filter((e) => { const x = e.getBoundingClientRect(); return x.width && x.left < document.querySelector('header.top').getBoundingClientRect().left - 0.5 && !e.closest('.field-bg'); }).slice(0, 5).map((e) => `${e.tagName}.${e.className?.baseVal ?? e.className} ${Math.round(e.getBoundingClientRect().left)}..${Math.round(e.getBoundingClientRect().right)}`).join('; ') : ''; return { wide, over: o.scrollWidth - o.clientWidth, dover: dl ? dl.scrollWidth - dl.clientWidth : 0, broke: /صار خطأ/.test(t), odd: (t.match(/[^\n]{0,30}(undefined|NaN|Infinity|\[object|null)[^\n]{0,30}/) || [''])[0], where: location.hash + (dl ? ` ${dl.querySelector('h2')?.innerText}` : '') }; }).catch(() => null); if (q) { if (/ /.test(q.where)) seen.add(q.where.replace(/^\S* /, '').slice(0, 22)); if (q.over > 0) note(`page wider by ${q.over} at ${q.where} [${q.wide}]`, trail.slice(-7).join(' > ')); if (q.dover > 1) note(`window wider by ${q.dover} at ${q.where}`, trail.slice(-7).join(' > ')); if (q.broke) note(`something broke at ${q.where}`, trail.slice(-9).join(' > ')); if (q.odd) note(`odd words at ${q.where}: ${q.odd}`, trail.slice(-7).join(' > ')); } }
    }
    await c.close();
  }));
  await b.close(); console.log(`${taps} taps at ${w}, windows seen: ${[...seen].join('، ')}`); for (const [k, v] of bad) console.log(`NOT OK ${k}\n    ${v}`); if (!bad.size) console.log('ALL OK');
})().catch((e) => { console.log('STOPPED', e.message.slice(0, 500)); process.exit(1); });
