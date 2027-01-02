// The hoopoe's movements: he comes to rest, answers what the student does, leaves nothing behind, gets in nobody's
// way, and stands still when he is asked to. The parts run side by side.
// Run: node test/motion.cjs <url> <outdir> [w] [h] [dark]
const { chromium } = require('playwright');
const [,, url = 'http://localhost:4173/index.html', out = '/tmp', w = '820', h = '1180', dark = '1'] = process.argv;
let bad = 0;
const lines = {};
const teller = (part) => (yes, what, more = '') => { if (!yes) bad++; (lines[part] ||= []).push(`${yes ? 'ok  ' : 'FAIL'} ${what}${more !== '' ? ` (${more})` : ''}`); };
const moving = (p) => p.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length);
// Every part back where the drawing puts it.
const atRest = (p) => p.evaluate(() => [...document.querySelectorAll('.hero .plume,.hero .nod,.hero .skull,.hero .trunk,.hero .gaze,.hero .jaw,.hero .gust')].filter((e) => { const m = getComputedStyle(e).transform; return m !== 'none' && m !== 'matrix(1, 0, 0, 1, 0, 0)'; }).length);
const quiet = async (p, ms) => { const end = Date.now() + ms; while (Date.now() < end) { if (!(await moving(p))) return true; await p.waitForTimeout(60); } return false; };
const later = (p, ms) => p.evaluate((d) => { const now = Date.now; Date.now = () => now() + d; }, ms);
const feather = (p, i) => p.locator('.feather').nth(i).locator('.hit').click({ force: true });
const stone = (p) => p.locator('.station:not(.done) .stone').first();
let browser;
// The days of the week are not alike, nor are the hours of a day, so it is always a Sunday afternoon here.
const toSunday = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + (7 - d.getDay()) % 7, 16, 10) - d; };
const sunday = (shift) => { const D = Date; globalThis.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(D.now() + shift); } static now() { return D.now() + shift; } }; };
const open = async (more = {}, before = null) => {
  const c = await browser.newContext({ viewport: { width: +w, height: +h }, colorScheme: dark === '1' ? 'dark' : 'light', hasTouch: true, ...more });
  const p = await c.newPage(); p.errors = []; p.on('pageerror', (e) => p.errors.push(e.message)); p.on('console', (m) => m.type() === 'error' && p.errors.push(m.text()));
  await p.addInitScript(sunday, toSunday()); if (before) await p.addInitScript(before);
  await p.goto(url); await p.waitForSelector('.hero h1'); await p.getByRole('button', { name: 'شوف مثال' }).click(); await p.waitForSelector('.station'); return p;
};
const road = async (p) => { await p.evaluate(() => { location.hash = 'path'; }); await p.waitForSelector('.road'); };

const parts = {
  // He arrives, and then nothing runs until his next movement. He answers a touch.
  async life(ok) {
    const p = await open(); ok(await moving(p) > 0, 'he arrives moving');
    ok(await quiet(p, 5200), 'nothing runs once he has arrived'); ok(await atRest(p) === 0, 'every part is back in its place', await atRest(p));
    ok(await p.evaluate(() => [...document.querySelectorAll('.hero .day,.hero .n')].every((e) => +getComputedStyle(e).opacity === 1)), 'every day can be read');
    let runs = 0; let still = 0; for (let i = 0; i < 90; i++) { if (await moving(p)) runs++; else still++; await p.waitForTimeout(90); }
    ok(runs > 0 && still > 0, 'he lives between the taps, with rests', `${runs} moving, ${still} still`);
    await quiet(p, 5000); const turn = () => p.evaluate(() => { const m = new DOMMatrix(getComputedStyle(document.querySelector('.hero .skull')).transform); return Math.atan2(m.b, m.a) * 57.3; });
    await feather(p, 6); await p.waitForTimeout(520); const back = await turn(); ok(back < -5, 'he turns to the last day of the week', `${back.toFixed(1)}°`);
    let most = 0; for (const i of [1, 5, 2, 4, 0, 3, 6, 0]) { await feather(p, i); await p.waitForTimeout(50); most = Math.max(most, Math.abs(await turn())); } for (let i = 0; i < 8; i++) { await p.waitForTimeout(60); most = Math.max(most, Math.abs(await turn())); }
    ok(most < 18, 'quick picks one after another do not twist his neck', `${most.toFixed(1)}°`);
    await p.waitForTimeout(1400); await quiet(p, 5000); ok(await atRest(p) === 0, 'and he is back to rest');
    await p.locator('.hero .bird .head').click({ force: true }); await p.waitForTimeout(80); ok(await moving(p) > 0, 'touched, he answers'); ok(!p.errors.length, 'no error', p.errors.join(' | ')); await p.context().close();
  },
  // Left alone, he goes quiet; hidden, he stops.
  async rest(ok) {
    const p = await open(); await p.waitForTimeout(3300); await later(p, 6 * 6e4); await p.waitForTimeout(6500); let late = 0; for (let i = 0; i < 60; i++) { if (await moving(p)) late++; await p.waitForTimeout(90); }
    ok(late === 0, 'five minutes without a touch, and he rests', late); await p.mouse.move(60, 400); let woke = 0; for (let i = 0; i < 80 && !woke; i++) { woke = await moving(p); await p.waitForTimeout(90); } ok(woke > 0, 'touched again, he wakes');
    await p.evaluate(() => { Object.defineProperty(document, 'hidden', { get: () => true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }); await p.waitForTimeout(3600); let dim = 0; for (let i = 0; i < 60; i++) { if (await moving(p)) dim++; await p.waitForTimeout(90); }
    ok(dim === 0, 'behind another tab he does not move', dim); await p.context().close();
  },
  // A finished station gives him a feather. Then he goes through a session with the student.
  async work(ok) {
    const p = await open(); const left = await p.locator('.station:not(.done)').count(); await p.waitForTimeout(2400); await stone(p).click();
    ok(await p.locator('.gift').count() === 1, 'a feather flies from the stone'); ok(await p.locator('.station:not(.done)').count() === left - 1, 'the station is ticked at once');
    ok(await p.evaluate(() => { const g = document.querySelector('.gift'); return g.getAttribute('aria-hidden') === 'true' && getComputedStyle(g).pointerEvents === 'none'; }), 'it is in nobody\'s way');
    await p.waitForTimeout(1500); ok(await p.locator('.gift').count() === 0, 'it is gone after it lands');
    while (await p.locator('.station:not(.done)').count() > 1) { await stone(p).click(); await p.waitForTimeout(70); }
    ok(await p.locator('.gift').count() > 1, 'several stations in a row send several'); await p.evaluate(() => scrollTo(0, 560)); await stone(p).click(); ok(await p.locator('.gift').count() > 0, 'also when he is out of sight');
    await p.waitForTimeout(2600); ok(await p.locator('.gift').count() === 0, 'none is left over'); ok(await p.locator('.hero .lid:not(.smile)').count() === 1, 'he smiles at a day that is done');
    await p.evaluate(() => document.querySelector('.toast .icon-btn')?.click()); await p.locator('.timer-card').getByRole('button', { name: 'ابدأ التركيز', exact: true }).click(); await p.waitForTimeout(700);
    const place = () => p.evaluate(() => { const b = document.querySelector('.timer-card .march').getBoundingClientRect(); const r = document.querySelector('.timer-card .walker').getBoundingClientRect(); return [(b.right - r.right) / (b.width - r.width), r.left - b.left, b.right - r.right].map((v) => +v.toFixed(3)); });
    const start = (await place())[0]; await later(p, 12.5 * 6e4); await p.waitForTimeout(1900); const mid = (await place())[0]; ok(start < 0.02 && Math.abs(mid - 0.5) < 0.04, 'he is as far as the session is', `${start} then ${mid}`);
    await later(p, 12.3 * 6e4); await p.waitForTimeout(1700); const end = await place(); ok(end[1] >= -0.5, 'and never walks off the bar', end.join(' '));
    ok(await p.evaluate(() => { const b = document.querySelector('.timer-card .walker').getBoundingClientRect(); const e = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return !e?.closest('.walker'); }), 'a tap goes through him');
    await later(p, 6e4); await p.waitForSelector('dialog .planted-one'); await p.waitForTimeout(4600); const guest = () => p.evaluate(() => { const c = document.querySelector('.planted-one .guest'); const a = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < a.length; i += 4) n += a[i] > 99; return [+getComputedStyle(c).opacity, c.style.transform, n > 800]; }); ok(JSON.stringify(await guest()) === '[1,"",true]', 'he stands by the new tree', JSON.stringify(await guest()));
    ok(await p.evaluate(() => [...document.querySelectorAll('.planted-one .growing span')].map((e) => +e.style.opacity).join()) === '0,1', 'and it is whole');
    ok(await p.evaluate(() => { const a = document.querySelector('.planted-one').getBoundingClientRect(); const b = document.querySelector('.planted-one .guest').getBoundingClientRect(); return b.left > a.left && b.right < a.right && b.bottom <= a.bottom + 1 && b.top >= a.top - 1; }), 'inside its picture'); await p.screenshot({ path: `${out}/motion-tree-${w}.png` });
    ok(!p.errors.length, 'no error', p.errors.join(' | ')); await p.context().close();
  },
  // He goes ahead on the road.
  async road(ok) {
    const p = await open(); await road(p); await p.waitForTimeout(700); await p.evaluate(() => document.querySelector('.toast .icon-btn')?.click());
    const on = () => p.evaluate(() => { const r = document.querySelector('.road-box .rover').getBoundingClientRect(); const x = r.left + r.width / 2; const y = r.bottom; const near = [...document.querySelectorAll('.road-day')].map((d) => { const n = d.querySelector('.node').getBoundingClientRect(); return [d, Math.hypot(n.left + n.width / 2 - x, n.top + 10 - y)]; }).sort((a, b) => a[1] - b[1])[0]; return { id: near[0].id, kind: near[0].className, far: Math.round(near[1]), top: Math.round(r.top), bottom: Math.round(r.bottom), up: document.querySelector('.road-box .rover').classList.contains('up') }; });
    const first = await on(); ok(first.far < 40, 'he sits on a milestone', JSON.stringify(first));
    await p.evaluate(() => { const r = document.querySelector('.road-day.exam'); scrollTo(0, r.getBoundingClientRect().top + scrollY - innerHeight / 2); }); await p.waitForTimeout(500);
    ok((await on()).up, 'he takes off when the student scrolls on'); await p.waitForTimeout(2600); const gate = await on(); ok(/exam/.test(gate.kind) && !gate.up, 'and lands on the exam gate', JSON.stringify(gate)); ok(gate.top > 40 && gate.bottom < +h, 'in sight'); await p.screenshot({ path: `${out}/motion-gate-${w}.png` });
    const wanted = await p.evaluate(() => document.querySelectorAll('.road-day')[3].id); await p.locator('button.bar').nth(3).click(); await p.waitForTimeout(3400); const asked = await on(); ok(asked.id === wanted, 'a day picked on the bars is where he goes', `${asked.id} / ${wanted}`);
    ok(await p.evaluate(() => { const r = document.querySelector('.road-box .rover').getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !e?.closest('.rover'); }), 'a tap goes through him'); const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); ok(over <= 0, 'the page is no wider', over);
    ok(await p.evaluate(() => { const r = document.querySelector('.road-box .rover').getBoundingClientRect(); return [...document.querySelectorAll('.road-body h3,.road-body p,.chip-st')].every((e) => { const b = e.getBoundingClientRect(); return b.right <= r.left + 4 || b.left >= r.right || b.bottom <= r.top || b.top >= r.bottom; }); }), 'he covers no words');
    for (const y of [0, 900, 300, 1500, 100, 700]) { await p.evaluate((t) => scrollTo(0, t), y); await p.waitForTimeout(190); }
    await p.waitForTimeout(3600); const settled = await on(); ok(!settled.up && settled.far < 40, 'after a lot of scrolling he sits somewhere', JSON.stringify(settled));
    await p.evaluate(() => scrollTo(0, 1400)); await p.waitForTimeout(260); await p.evaluate(() => { location.hash = 'today'; }); await p.waitForSelector('.hero'); await p.waitForTimeout(1800); ok(!p.errors.length, 'left in the middle of a flight, no error', p.errors.join(' | ')); await p.context().close();
  },
  async calm(ok) { const p = await open({ reducedMotion: 'reduce' }); await still(p, ok); await p.context().close(); },
  async setting(ok) {
    const p = await open(); await p.getByRole('button', { name: 'الإعدادات' }).click(); const flip = p.locator('#s-motion'); await flip.scrollIntoViewIfNeeded(); ok(await flip.isChecked(), 'the setting is on to begin with');
    await flip.click({ force: true }); await p.waitForTimeout(250); await p.screenshot({ path: `${out}/motion-setting-${w}.png` }); await p.keyboard.press('Escape'); ok(await p.evaluate(() => document.documentElement.hasAttribute('data-still')), 'the setting turns him off');
    await p.waitForTimeout(500); await p.reload(); await p.waitForSelector('.station'); ok(await p.evaluate(() => document.documentElement.hasAttribute('data-still')), 'and is remembered'); await p.waitForTimeout(400); await still(p, ok); await p.context().close();
  },
  // A browser that cannot animate shows him whole.
  async old(ok) {
    const p = await open({}, () => { delete Element.prototype.animate; delete Element.prototype.getAnimations; delete window.IntersectionObserver; delete window.ResizeObserver; });
    await p.waitForTimeout(600); ok(await atRest(p) === 0, 'his crest is open'); await stone(p).click(); await p.locator('.hero .bird .head').click({ force: true });
    await road(p); await p.evaluate(() => { const r = document.querySelector('.road-day.exam'); scrollTo(0, r.getBoundingClientRect().top + scrollY - 400); }); await p.waitForTimeout(900);
    ok(await p.evaluate(() => { const r = document.querySelector('.road-box .rover'); return !r.classList.contains('up') && getComputedStyle(r.querySelector('.sits')).visibility === 'visible'; }), 'on the road he sits'); ok(!p.errors.length, 'no error', p.errors.join(' | ')); await p.context().close();
  },
};
// Asked for less motion, by the device or by the student, he does not move at all, and everything still works.
async function still(p, ok) {
  let n = 0; for (let i = 0; i < 30; i++) { n += await p.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && (a.effect.getTiming().duration || 0) > 20 && a.effect.target.closest('.crest,.khuzama,.hoopoe,.rover,.mark')).length); await p.waitForTimeout(90); }
  await feather(p, 5); await p.locator('.hero .bird .head').click({ force: true }); await feather(p, 0); await stone(p).click(); n += await p.locator('.gift').count();
  for (let i = 0; i < 20; i++) { n += await p.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && (a.effect.getTiming().duration || 0) > 20 && a.effect.target.closest('.nod,.skull,.plume,.trunk,.gaze,.khuzama,.rover,.hoopoe,.mark')).length); await p.waitForTimeout(60); }
  ok(n === 0, 'nothing of him moves', n); ok(await atRest(p) === 0, 'his crest is open and at rest');
  await road(p); await p.evaluate(() => scrollTo(0, 1500)); await p.waitForTimeout(900); ok(await p.evaluate(() => !document.querySelector('.rover.up') && !document.querySelector('.road-box .rover').getAnimations().length), 'he stays on his milestone'); ok(!p.errors.length, 'no error', p.errors.join(' | '));
}

(async () => {
  browser = await chromium.launch();
  await Promise.all(Object.entries(parts).map(async ([name, run]) => { try { await run(teller(name)); } catch (e) { teller(name)(false, 'stopped', e.message.slice(0, 500)); } }));
  await browser.close(); for (const [name, l] of Object.entries(lines)) console.log(`-- ${name}\n${l.join('\n')}`);
  console.log(bad ? `${bad} FAILED` : 'ALL OK'); process.exit(bad ? 1 : 0);
})();
