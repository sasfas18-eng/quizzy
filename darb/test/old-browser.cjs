// A browser that does not know light-dark(): every colour on the page has to come out the same.
// Usage: node test/old-browser.cjs <url> <shots dir>
const { chromium } = require('playwright');
(async () => {
  const [, , url, out] = process.argv; const b = await chromium.launch(); const errs = []; const got = {};
  await Promise.all(['light', 'dark'].flatMap((scheme) => [false, true].map(async (old) => {
    const c = await b.newContext({ viewport: { width: 1200, height: 900 }, colorScheme: scheme, reducedMotion: 'reduce' }); const p = await c.newPage(); p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
    if (old) await p.addInitScript(() => { const was = CSS.supports.bind(CSS); CSS.supports = (...a) => (/light-dark/.test(a.join()) ? false : was(...a)); });
    await p.goto(url); await p.waitForSelector('.hero h1'); await p.getByRole('button', { name: 'شوف مثال' }).click(); await p.waitForSelector('.station'); await p.waitForTimeout(400);
    const all = () => p.evaluate(() => [...document.querySelectorAll('body, body *')].filter((e) => !e.closest('.toasts,.toast')).map((e) => { const s = getComputedStyle(e); return [e.tagName, String(e.className?.baseVal ?? e.className), s.color, s.backgroundColor, s.borderTopColor, s.fill, s.stroke, s.fontFamily, s.width].join('|'); }));
    const key = `${scheme}${old ? ' old' : ''}`; got[key] = await all(); if (old) { await p.screenshot({ path: `${out}/${scheme}.png` }); const kept = await p.evaluate(() => [[...document.querySelectorAll('link[rel=stylesheet]')].every((l) => l.disabled), /light-dark/.test(document.querySelector('head style')?.textContent || 'light-dark')]); if (!kept[0] || kept[1]) errs.push(`${key}: not replaced ${kept}`); }
    await p.getByRole('button', { name: scheme === 'light' ? 'الوضع الليلي' : 'الوضع النهاري' }).click(); await p.waitForTimeout(500); got[`${key} switched`] = await all(); await c.close();
  })));
  for (const s of ['light', 'dark']) for (const w of ['', ' switched']) { const a = got[s + w]; const z = got[`${s} old${w}`]; const diff = a.map((x, i) => [x, z[i]]).filter(([x, y]) => x !== y); console.log(diff.length || a.length !== z.length ? 'NOT OK' : 'ok', s + w, a.length, 'elements', diff.slice(0, 3)); if (diff.length) errs.push(s + w); }
  await b.close(); console.log(errs.length ? 'PROBLEMS ' + errs.join(' | ') : 'ALL OK');
})().catch((e) => { console.log('STOPPED', e.message.slice(0, 500)); process.exit(1); });
